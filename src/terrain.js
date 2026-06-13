// 地形生成: シード付きシンプレックスノイズ + 高さ関数 + 地形メッシュ
import * as THREE from 'three';

export const WORLD_SIZE = 760;        // ワールドの一辺
export const WATER_LEVEL = 1.6;       // 水面の高さ
export const BASE_POS = { x: 40, z: -270 };   // YKB研究基地の中心
export const SPAWN_POS = { x: 0, z: 150 };    // プレイヤー初期位置

// ---- シード付き乱数 (mulberry32) ----
export function makeRandom(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 2D シンプレックスノイズ ----
const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [
  [1, 1], [-1, 1], [1, -1], [-1, -1],
  [1, 0], [-1, 0], [0, 1], [0, -1],
];

export function createNoise(seed) {
  const rand = makeRandom(seed);
  const perm = new Uint8Array(512);
  const p = new Uint8Array(256);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  function noise2(xin, yin) {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s), j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t), y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2;
    const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0;
    let t0 = 0.5 - x0 * x0 - y0 * y0;
    if (t0 > 0) {
      const g = GRAD[perm[ii + perm[jj]] % 8];
      t0 *= t0; n += t0 * t0 * (g[0] * x0 + g[1] * y0);
    }
    let t1 = 0.5 - x1 * x1 - y1 * y1;
    if (t1 > 0) {
      const g = GRAD[perm[ii + i1 + perm[jj + j1]] % 8];
      t1 *= t1; n += t1 * t1 * (g[0] * x1 + g[1] * y1);
    }
    let t2 = 0.5 - x2 * x2 - y2 * y2;
    if (t2 > 0) {
      const g = GRAD[perm[ii + 1 + perm[jj + 1]] % 8];
      t2 *= t2; n += t2 * t2 * (g[0] * x2 + g[1] * y2);
    }
    return 70 * n; // [-1, 1] 程度
  }

  function fbm(x, y, octaves = 4) {
    let v = 0, amp = 1, freq = 1, sum = 0;
    for (let o = 0; o < octaves; o++) {
      v += amp * noise2(x * freq, y * freq);
      sum += amp;
      amp *= 0.5; freq *= 2.05;
    }
    return v / sum;
  }

  return { noise2, fbm };
}

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// メインの高さ関数。配置・物理・描画すべてこれを参照する
export function makeHeightField(noise) {
  // 川: zに沿って蛇行する曲線 x = riverX(z)
  const riverX = (z) => 60 * Math.sin(z * 0.008) + 30 * Math.sin(z * 0.021 + 2.0);

  function getHeight(x, z) {
    let h = noise.fbm(x * 0.0042, z * 0.0042, 4) * 26
          + noise.fbm(x * 0.018, z * 0.018, 3) * 3.2
          + 6;

    // 外周は山で囲う(すり鉢型)
    const r = Math.sqrt(x * x + z * z);
    const edge = smoothstep(WORLD_SIZE * 0.36, WORLD_SIZE * 0.52, r);
    h += edge * 55 + edge * noise.fbm(x * 0.01, z * 0.01, 3) * 25;

    // 川を掘る
    const dRiver = Math.abs(x - riverX(z));
    const carve = 1 - smoothstep(6, 34, dRiver);
    h = lerp(h, WATER_LEVEL - 2.6, carve * 0.92);

    // 基地周辺は台地状に平坦化
    const dBase = Math.hypot(x - BASE_POS.x, z - BASE_POS.z);
    const baseFlat = 1 - smoothstep(34, 80, dBase);
    h = lerp(h, 14, baseFlat);

    // スポーン周辺もなだらかに
    const dSpawn = Math.hypot(x - SPAWN_POS.x, z - SPAWN_POS.z);
    const spawnFlat = 1 - smoothstep(14, 46, dSpawn);
    h = lerp(h, 7.5, spawnFlat * 0.8);

    return h;
  }

  return { getHeight, riverX };
}

// 高さと傾斜から地面の色を決める(ミニマップでも使用)
export function groundColor(h, slope, noiseVal) {
  const c = new THREE.Color();
  if (h < WATER_LEVEL + 0.45) c.setHex(0xb9a06c);          // 砂
  else if (slope > 0.78) c.setHex(0x7d7468);               // 岩肌
  else if (h > 42) c.setHex(0x8d8378);                     // 高山
  else if (h > 30) c.setHex(0x5d7a4a);                     // 高地の草
  else c.setHex(0x4e8a3d);                                 // 草原
  // ノイズで色むら
  const v = 0.92 + noiseVal * 0.14;
  c.r *= v; c.g *= v; c.b *= v;
  return c;
}

export function buildTerrainMesh(noise, heightField) {
  const seg = 220;
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = heightField.getHeight(x, z);
    pos.setY(i, h);
  }
  geo.computeVertexNormals();
  const normal = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = pos.getY(i);
    const slope = 1 - normal.getY(i);
    const nv = noise.fbm(x * 0.05, z * 0.05, 2);
    const c = groundColor(h, slope * 3.2, nv);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
