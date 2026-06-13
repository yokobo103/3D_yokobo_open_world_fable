// ワールド構築: 空・光・水・植生・資源・YKB研究基地・昼夜サイクル
import * as THREE from 'three';
import {
  WORLD_SIZE, WATER_LEVEL, BASE_POS, SPAWN_POS,
  makeRandom, createNoise, makeHeightField, buildTerrainMesh,
} from './terrain.js';

function ykbLogoTexture(bg = '#f5f1e6', fg = '#2a2a2a') {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = fg; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(64, 64, 48, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = fg;
  ctx.font = 'bold 38px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('YKB', 64, 66);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class World {
  constructor(scene, seed = 20260612) {
    this.scene = scene;
    this.seed = seed;
    this.rand = makeRandom(seed + 7);
    this.noise = createNoise(seed);
    const hf = makeHeightField(this.noise);
    this.getHeight = hf.getHeight;
    this.riverX = hf.riverX;

    this.colliders = [];      // {x, z, r} 円柱コリジョン
    this.harvestables = [];   // 採集対象ノード
    this.pickups = [];        // 落ちているアイテム
    this.placed = [];         // 設置物(たき火など)
    this.campfires = [];
    this.timeOfDay = 0.46;    // 0=0時, 0.5=正午。約11時スタート
    this.dayLength = 480;     // 1日=8分
    this.day = 1;
    this.towerPlaced = false;

    this.buildSky();
    this.buildTerrain();
    this.buildWater();
    this.buildVegetation();
    this.buildBase();
    this.buildRuins();
  }

  // ---------- 環境 ----------
  buildSky() {
    this.sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -60; sc.right = 60; sc.top = 60; sc.bottom = -60;
    sc.near = 1; sc.far = 400;
    this.scene.add(this.sun, this.sun.target);

    this.hemi = new THREE.HemisphereLight(0xbdd8ff, 0x5a6d48, 1.2);
    this.scene.add(this.hemi);
    this.ambient = new THREE.AmbientLight(0xffffff, 0.25);
    this.scene.add(this.ambient);

    this.scene.fog = new THREE.Fog(0xbfd8e8, 90, 480);
    this.scene.background = new THREE.Color(0x9cc8e8);

    // 太陽・月の見た目
    this.sunBall = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff4c0, fog: false }));
    this.moonBall = new THREE.Mesh(
      new THREE.SphereGeometry(10, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xdfe8ff, fog: false }));
    this.scene.add(this.sunBall, this.moonBall);

    // 星空
    const starGeo = new THREE.BufferGeometry();
    const starPos = [];
    for (let i = 0; i < 700; i++) {
      const th = this.rand() * Math.PI * 2, ph = Math.acos(this.rand() * 0.9);
      const r = 900;
      starPos.push(r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th));
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo,
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, transparent: true, opacity: 0, fog: false, sizeAttenuation: false }));
    this.scene.add(this.stars);

    // 雲(ビルボード風の平たい球)
    this.clouds = new THREE.Group();
    const cloudMat = new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 26; i++) {
      const puff = new THREE.Group();
      const n = 2 + Math.floor(this.rand() * 4);
      for (let k = 0; k < n; k++) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(8 + this.rand() * 10, 10, 8), cloudMat);
        m.position.set((k - n / 2) * 10 + this.rand() * 6, this.rand() * 4, this.rand() * 8);
        m.scale.y = 0.45;
        puff.add(m);
      }
      puff.position.set((this.rand() - 0.5) * 1400, 130 + this.rand() * 70, (this.rand() - 0.5) * 1400);
      this.clouds.add(puff);
    }
    this.scene.add(this.clouds);
  }

  buildTerrain() {
    this.terrain = buildTerrainMesh(this.noise, { getHeight: this.getHeight });
    this.scene.add(this.terrain);
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.waterMat = new THREE.MeshStandardMaterial({
      color: 0x2e7fb8, transparent: true, opacity: 0.72,
      roughness: 0.15, metalness: 0.1,
    });
    this.water = new THREE.Mesh(geo, this.waterMat);
    this.water.position.y = WATER_LEVEL;
    this.scene.add(this.water);
  }

  // ---------- 植生と資源 ----------
  scatter(count, fn, { minH = WATER_LEVEL + 0.8, maxH = 40, maxR = WORLD_SIZE * 0.42, avoidBase = 40 } = {}) {
    let placedCount = 0, guard = 0;
    while (placedCount < count && guard++ < count * 40) {
      const x = (this.rand() - 0.5) * maxR * 2;
      const z = (this.rand() - 0.5) * maxR * 2;
      if (Math.hypot(x, z) > maxR) continue;
      if (Math.hypot(x - BASE_POS.x, z - BASE_POS.z) < avoidBase) continue;
      if (Math.hypot(x - SPAWN_POS.x, z - SPAWN_POS.z) < 8) continue;
      const h = this.getHeight(x, z);
      if (h < minH || h > maxH) continue;
      fn(x, h, z);
      placedCount++;
    }
  }

  buildVegetation() {
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6e4a2f });
    const leafMatA = new THREE.MeshLambertMaterial({ color: 0x3f7d2e });
    const leafMatB = new THREE.MeshLambertMaterial({ color: 0x59913f });
    const leafMatC = new THREE.MeshLambertMaterial({ color: 0x2e6b46 });
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a8378 });
    const bushMat = new THREE.MeshLambertMaterial({ color: 0x3c6e33 });
    const berryMat = new THREE.MeshLambertMaterial({ color: 0xe04a5a, emissive: 0x401016 });
    const crystalMat = new THREE.MeshStandardMaterial({
      color: 0x3fc8ff, emissive: 0x1888cc, emissiveIntensity: 0.55,
      roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.92,
    });
    const glowPlantMat = new THREE.MeshStandardMaterial({
      color: 0x7be8d8, emissive: 0x2a9a8a, emissiveIntensity: 0.8,
    });

    // 木
    this.scatter(170, (x, h, z) => {
      const g = new THREE.Group();
      const type = this.rand();
      const s = 0.8 + this.rand() * 0.9;
      const trunkH = (type < 0.5 ? 3.2 : 2.4) * s;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.34 * s, trunkH, 6), trunkMat);
      trunk.position.y = trunkH / 2;
      trunk.castShadow = true;
      g.add(trunk);
      if (type < 0.5) {
        // 針葉樹
        for (let k = 0; k < 3; k++) {
          const cone = new THREE.Mesh(
            new THREE.ConeGeometry((1.8 - k * 0.45) * s, 2.2 * s, 7),
            k % 2 ? leafMatA : leafMatC);
          cone.position.y = trunkH + k * 1.25 * s;
          cone.castShadow = true;
          g.add(cone);
        }
      } else {
        // 広葉樹
        const n = 2 + Math.floor(this.rand() * 3);
        for (let k = 0; k < n; k++) {
          const blob = new THREE.Mesh(new THREE.IcosahedronGeometry((1.2 + this.rand() * 0.8) * s, 0),
            this.rand() < 0.5 ? leafMatB : leafMatA);
          blob.position.set((this.rand() - 0.5) * 1.6 * s, trunkH + 0.8 * s + this.rand() * 1.2 * s, (this.rand() - 0.5) * 1.6 * s);
          blob.castShadow = true;
          g.add(blob);
        }
      }
      g.position.set(x, h - 0.15, z);
      g.rotation.y = this.rand() * Math.PI * 2;
      this.scene.add(g);
      this.colliders.push({ x, z, r: 0.55 * s });
      this.harvestables.push({
        kind: 'tree', name: '木', x, z, y: h, r: 2.6, mesh: g,
        loot: { wood: 2 + Math.floor(this.rand() * 2) }, time: 1.4, alive: true, respawn: 90,
      });
    });

    // 岩
    this.scatter(90, (x, h, z) => {
      const s = 0.7 + this.rand() * 1.4;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), rockMat);
      rock.position.set(x, h + s * 0.25, z);
      rock.rotation.set(this.rand() * 3, this.rand() * 3, this.rand() * 3);
      rock.castShadow = true;
      this.scene.add(rock);
      this.colliders.push({ x, z, r: s * 0.8 });
      this.harvestables.push({
        kind: 'rock', name: '岩', x, z, y: h, r: 2.4, mesh: rock,
        loot: { stone: 2, scrap: this.rand() < 0.25 ? 1 : 0 }, time: 1.6, alive: true, respawn: 120,
      });
    });

    // 青色鉱石クラスター
    this.crystalNodes = [];
    this.scatter(46, (x, h, z) => {
      const g = new THREE.Group();
      const n = 3 + Math.floor(this.rand() * 4);
      for (let k = 0; k < n; k++) {
        const len = 0.7 + this.rand() * 1.6;
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.18 + this.rand() * 0.16, len, 5), crystalMat);
        c.position.set((this.rand() - 0.5) * 0.9, len * 0.45, (this.rand() - 0.5) * 0.9);
        c.rotation.set((this.rand() - 0.5) * 0.7, this.rand() * 3, (this.rand() - 0.5) * 0.7);
        c.castShadow = true;
        g.add(c);
      }
      const light = new THREE.PointLight(0x44ccff, 0.0, 7);
      light.position.y = 0.8;
      g.add(light);
      g.userData.glow = light;
      g.position.set(x, h, z);
      this.scene.add(g);
      const node = {
        kind: 'ore', name: '青色鉱石', x, z, y: h, r: 2.4, mesh: g,
        loot: { ore: 1 + Math.floor(this.rand() * 2) }, time: 1.8, alive: true, respawn: 150,
      };
      this.harvestables.push(node);
      this.crystalNodes.push(node);
    }, { avoidBase: 50 });

    // ベリーの茂み / 繊維草
    this.scatter(110, (x, h, z) => {
      const isBerry = this.rand() < 0.5;
      const g = new THREE.Group();
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 + this.rand() * 0.4, 0), bushMat);
      bush.position.y = 0.45;
      bush.scale.y = 0.75;
      g.add(bush);
      if (isBerry) {
        for (let k = 0; k < 5; k++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), berryMat);
          b.position.set((this.rand() - 0.5) * 1.0, 0.4 + this.rand() * 0.5, (this.rand() - 0.5) * 1.0);
          g.add(b);
        }
      }
      g.position.set(x, h, z);
      this.scene.add(g);
      this.harvestables.push({
        kind: isBerry ? 'berry' : 'bush', name: isBerry ? 'ベリーの茂み' : '繊維草',
        x, z, y: h, r: 2.0, mesh: g,
        loot: isBerry ? { berry: 2 + Math.floor(this.rand() * 2) } : { fiber: 2 + Math.floor(this.rand() * 2) },
        time: 1.0, alive: true, respawn: 70,
      });
    });

    // 夜に光る植物(雰囲気用)
    this.scatter(40, (x, h, z) => {
      const g = new THREE.Group();
      const n = 2 + Math.floor(this.rand() * 3);
      for (let k = 0; k < n; k++) {
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.8, 5), glowPlantMat);
        stem.position.set((this.rand() - 0.5) * 0.5, 0.4, (this.rand() - 0.5) * 0.5);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), glowPlantMat);
        bulb.position.copy(stem.position); bulb.position.y = 0.85;
        g.add(stem, bulb);
      }
      g.position.set(x, h, z);
      this.scene.add(g);
    });
  }

  // ---------- YKB研究基地 ----------
  buildBase() {
    const g = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.5 });
    const dark = new THREE.MeshStandardMaterial({ color: 0x3a4248, roughness: 0.6 });
    const glow = new THREE.MeshStandardMaterial({ color: 0x57d8ff, emissive: 0x2aa8dd, emissiveIntensity: 1.2 });
    const logoMat = new THREE.MeshStandardMaterial({ map: ykbLogoTexture(), roughness: 0.6 });

    const baseY = 14;
    // 円形プラットフォーム
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(30, 33, 2.5, 32), white);
    plat.position.y = baseY - 1.0;
    plat.receiveShadow = true;
    g.add(plat);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(30, 0.35, 8, 48), glow);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = baseY + 0.3;
    g.add(rim);

    // 研究タワー群
    const towerSpec = [
      { x: -14, z: -10, h: 26, r: 3.2 },
      { x: 12, z: -14, h: 34, r: 2.6 },
      { x: 16, z: 6, h: 20, r: 3.8 },
      { x: -6, z: 12, h: 16, r: 2.2 },
    ];
    for (const t of towerSpec) {
      const tower = new THREE.Group();
      let y = 0;
      const floors = 3 + Math.floor(this.rand() * 2);
      for (let f = 0; f < floors; f++) {
        const hh = t.h / floors;
        const rr = t.r * (1 - f * 0.16);
        const seg = new THREE.Mesh(new THREE.CylinderGeometry(rr * 0.92, rr, hh, 12), f % 2 ? white : dark);
        seg.position.y = y + hh / 2;
        seg.castShadow = true;
        tower.add(seg);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rr * 0.98, 0.14, 6, 24), glow);
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y + hh;
        tower.add(ring);
        y += hh;
      }
      // 頂部ドームとアンテナ
      const domeR = t.r * 0.55;
      const dome = new THREE.Mesh(new THREE.SphereGeometry(domeR, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
      dome.position.y = y;
      tower.add(dome);
      const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 5), dark);
      ant.position.y = y + 2.5;
      tower.add(ant);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8), glow);
      tip.position.y = y + 5;
      tower.add(tip);
      tower.position.set(t.x, baseY, t.z);
      g.add(tower);
      this.colliders.push({ x: BASE_POS.x + t.x, z: BASE_POS.z + t.z, r: t.r + 0.4 });
    }

    // メインドーム
    const bigDome = new THREE.Mesh(new THREE.SphereGeometry(9, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), white);
    bigDome.position.set(-2, baseY, -2);
    bigDome.castShadow = true;
    g.add(bigDome);
    const doorway = new THREE.Mesh(new THREE.BoxGeometry(3.4, 4.2, 1.2), dark);
    doorway.position.set(-2, baseY + 2.1, 7);
    g.add(doorway);
    this.colliders.push({ x: BASE_POS.x - 2, z: BASE_POS.z - 2, r: 9.4 });

    // YKBサインボード
    const sign = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 0.5), logoMat);
    sign.position.set(-2, baseY + 13, -2);
    g.add(sign);

    // 信号タワー用の台座(クエスト目標)
    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.8, 16), dark);
    pedestal.position.set(0, baseY + 0.4, 20);
    g.add(pedestal);
    const pedRing = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.18, 6, 32), glow);
    pedRing.rotation.x = Math.PI / 2;
    pedRing.position.set(0, baseY + 0.85, 20);
    g.add(pedRing);
    this.pedestalPos = new THREE.Vector3(BASE_POS.x, baseY + 0.8, BASE_POS.z + 20);
    this.pedestalRing = pedRing;

    g.position.set(BASE_POS.x, 0, BASE_POS.z);
    this.scene.add(g);
    this.baseGroup = g;
    this.baseLight = new THREE.PointLight(0x66ddff, 0, 60);
    this.baseLight.position.set(BASE_POS.x, baseY + 18, BASE_POS.z);
    this.scene.add(this.baseLight);
  }

  // 廃墟・物資コンテナ(スクラップ入手先)
  buildRuins() {
    const crateMat = new THREE.MeshStandardMaterial({ color: 0x9a7b3f, roughness: 0.8 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x6a7077, roughness: 0.5, metalness: 0.5 });
    this.scatter(26, (x, h, z) => {
      const isCrate = this.rand() < 0.6;
      if (isCrate) {
        const s = 0.8 + this.rand() * 0.5;
        const crate = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
        crate.position.set(x, h + s / 2, z);
        crate.rotation.y = this.rand() * 3;
        crate.castShadow = true;
        this.scene.add(crate);
        this.harvestables.push({
          kind: 'crate', name: '物資コンテナ', x, z, y: h, r: 2.2, mesh: crate,
          loot: { scrap: 2, ration: this.rand() < 0.3 ? 1 : 0 }, time: 1.2, alive: true, respawn: 999999,
        });
      } else {
        const wreck = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 0), metalMat);
        wreck.position.set(x, h + 0.4, z);
        wreck.rotation.set(this.rand() * 3, this.rand() * 3, this.rand() * 3);
        wreck.scale.y = 0.5;
        this.scene.add(wreck);
        this.harvestables.push({
          kind: 'wreck', name: '機械の残骸', x, z, y: h, r: 2.2, mesh: wreck,
          loot: { scrap: 2 + Math.floor(this.rand() * 2), fuelCell: 0 }, time: 1.5, alive: true, respawn: 999999,
        });
      }
    }, { avoidBase: 45 });
  }

  // ---------- 設置 ----------
  placeCampfire(x, z) {
    const h = this.getHeight(x, z);
    const g = new THREE.Group();
    const stoneMat = new THREE.MeshLambertMaterial({ color: 0x6f6a60 });
    for (let k = 0; k < 7; k++) {
      const a = (k / 7) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.55, 0.1, Math.sin(a) * 0.55);
      g.add(st);
    }
    const logMat = new THREE.MeshLambertMaterial({ color: 0x5a3a22 });
    for (let k = 0; k < 3; k++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.7, 5), logMat);
      log.rotation.z = Math.PI / 2.4;
      log.rotation.y = k * 2.1;
      log.position.y = 0.18;
      g.add(log);
    }
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff9a30, transparent: true, opacity: 0.95 });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.85, 7), flameMat);
    flame.position.y = 0.55;
    g.add(flame);
    const light = new THREE.PointLight(0xff8c3a, 1.6, 16, 1.2);
    light.position.y = 1.0;
    g.add(light);
    g.position.set(x, h, z);
    this.scene.add(g);
    const fire = { x, z, y: h, mesh: g, flame, light };
    this.campfires.push(fire);
    return fire;
  }

  placeTower() {
    const p = this.pedestalPos;
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.35, metalness: 0.7 });
    const glow = new THREE.MeshStandardMaterial({ color: 0x66e0ff, emissive: 0x33bbee, emissiveIntensity: 1.6 });
    // 三脚
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 5, 6), metal);
      leg.position.set(Math.cos(a) * 1.1, 2.2, Math.sin(a) * 1.1);
      leg.rotation.z = Math.cos(a) * 0.32;
      leg.rotation.x = -Math.sin(a) * 0.32;
      g.add(leg);
    }
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 9, 8), metal);
    mast.position.y = 6.5;
    g.add(mast);
    for (let k = 0; k < 3; k++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7 - k * 0.18, 0.07, 6, 18), glow);
      ring.rotation.x = Math.PI / 2;
      ring.position.y = 7.5 + k * 1.4;
      g.add(ring);
    }
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 10), glow);
    tip.position.y = 11.2;
    g.add(tip);
    // 救助信号ビーム
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 1.6, 300, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x88e8ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
    beam.position.y = 160;
    g.add(beam);
    this.towerBeam = beam;
    g.position.copy(p);
    this.scene.add(g);
    this.towerPlaced = true;
    const light = new THREE.PointLight(0x66e0ff, 3, 50);
    light.position.copy(p).y += 11;
    this.scene.add(light);
  }

  // ---------- コリジョン ----------
  resolveCollisions(pos, radius = 0.4) {
    for (const c of this.colliders) {
      const dx = pos.x - c.x, dz = pos.z - c.z;
      const d = Math.hypot(dx, dz);
      const min = c.r + radius;
      if (d < min && d > 0.0001) {
        pos.x = c.x + (dx / d) * min;
        pos.z = c.z + (dz / d) * min;
      }
    }
  }

  nearestHarvestable(pos, maxDist = 3.0) {
    let best = null, bestD = maxDist;
    for (const h of this.harvestables) {
      if (!h.alive) continue;
      const d = Math.hypot(pos.x - h.x, pos.z - h.z);
      if (d < bestD + h.r - 2.0 && d < h.r + 1.0) {
        if (!best || d < bestD) { best = h; bestD = d; }
      }
    }
    return best;
  }

  depleteHarvestable(h) {
    h.alive = false;
    h.mesh.visible = false;
    h.respawnAt = performance.now() / 1000 + h.respawn;
  }

  // ---------- 更新 ----------
  isNight() {
    const t = this.timeOfDay;
    return t < 0.23 || t > 0.77;
  }

  clockText() {
    const mins = Math.floor(this.timeOfDay * 24 * 60);
    return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  }

  update(dt, playerPos, elapsed) {
    // 時刻
    const prev = this.timeOfDay;
    this.timeOfDay = (this.timeOfDay + dt / this.dayLength) % 1;
    if (prev > 0.5 && this.timeOfDay < 0.5 && prev > this.timeOfDay) this.day++;

    // 太陽の位置: t=0.5で真上
    const ang = (this.timeOfDay - 0.25) * Math.PI * 2;
    const sunDir = new THREE.Vector3(Math.cos(ang) * 0.5, Math.sin(ang), 0.35).normalize();
    this.sun.position.copy(playerPos).addScaledVector(sunDir, 120);
    this.sun.target.position.copy(playerPos);
    this.sunBall.position.copy(playerPos).addScaledVector(sunDir, 800);
    this.moonBall.position.copy(playerPos).addScaledVector(sunDir, -820);

    const dayF = THREE.MathUtils.smoothstep(sunDir.y, -0.12, 0.25); // 0=夜 1=昼
    const duskF = 1 - Math.abs(sunDir.y) * 4; // 朝夕で1に近づく
    const dusk = THREE.MathUtils.clamp(duskF, 0, 1);

    this.sun.intensity = 0.1 + dayF * 2.6;
    this.sun.color.setHSL(0.12 - dusk * 0.06, 0.5 + dusk * 0.4, 0.75 - dusk * 0.18);
    this.hemi.intensity = 0.25 + dayF * 1.0;
    this.ambient.intensity = 0.08 + dayF * 0.22;

    const daySky = new THREE.Color(0x8ec4e8), duskSky = new THREE.Color(0xe8946a), nightSky = new THREE.Color(0x0b1226);
    const sky = nightSky.clone().lerp(daySky, dayF).lerp(duskSky, dusk * 0.55 * Math.max(dayF, 0.2));
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.scene.fog.near = 60 + dayF * 40;
    this.scene.fog.far = 260 + dayF * 240;

    this.stars.material.opacity = 1 - dayF;
    this.waterMat.color.setHex(0x2e7fb8).lerp(new THREE.Color(0x0c2034), 1 - dayF);

    // 夜は鉱石と基地が光る
    const glowI = (1 - dayF);
    for (const n of this.crystalNodes) {
      if (n.mesh.userData.glow) n.mesh.userData.glow.intensity = n.alive ? glowI * 1.4 : 0;
    }
    this.baseLight.intensity = glowI * 2.2;

    // 雲をゆっくり流す
    this.clouds.position.x = (elapsed * 1.2) % 400 - 200;

    // たき火アニメ
    for (const f of this.campfires) {
      f.flame.scale.setScalar(0.9 + Math.sin(elapsed * 9 + f.x) * 0.15);
      f.light.intensity = 1.4 + Math.sin(elapsed * 7 + f.z) * 0.3;
    }

    // 信号タワーのビーム
    if (this.towerBeam) {
      this.towerBeam.material.opacity = 0.22 + Math.sin(elapsed * 2.5) * 0.08;
      this.towerBeam.rotation.y = elapsed * 0.4;
    }
    if (this.pedestalRing) {
      this.pedestalRing.scale.setScalar(1 + Math.sin(elapsed * 3) * 0.06);
    }

    // 資源リスポーン
    const now = performance.now() / 1000;
    for (const h of this.harvestables) {
      if (!h.alive && h.respawnAt && now > h.respawnAt && h.respawn < 999990) {
        h.alive = true;
        h.mesh.visible = true;
        h.respawnAt = 0;
      }
    }

    // 鉱石をキラキラ回す
    for (const n of this.crystalNodes) {
      if (n.alive) n.mesh.rotation.y = Math.sin(elapsed * 0.6 + n.x) * 0.08;
    }
  }

  nearCampfire(pos, dist = 5) {
    return this.campfires.some(f => Math.hypot(pos.x - f.x, pos.z - f.z) < dist);
  }

  distToBase(pos) {
    return Math.hypot(pos.x - BASE_POS.x, pos.z - BASE_POS.z);
  }

  distToPedestal(pos) {
    return Math.hypot(pos.x - this.pedestalPos.x, pos.z - this.pedestalPos.z);
  }
}
