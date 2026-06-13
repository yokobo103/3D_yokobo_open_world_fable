// Dr.よこぼ: トラ猫研究員のプロシージャルモデル + 三人称コントローラー
import * as THREE from 'three';
import { WATER_LEVEL, SPAWN_POS } from './terrain.js';

const ORANGE = 0xd98a45;
const ORANGE_DARK = 0xb56b2e;
const CREAM = 0xf3e3c8;
const COAT = 0xf2efe6;

function ykbBadgeTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#f2efe6'; ctx.fillRect(0, 0, 64, 64);
  ctx.strokeStyle = '#333'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(32, 32, 24, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#333'; ctx.font = 'bold 20px sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('YKB', 32, 33);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildYokoboModel() {
  const g = new THREE.Group();
  const furMat = new THREE.MeshLambertMaterial({ color: ORANGE });
  const furDarkMat = new THREE.MeshLambertMaterial({ color: ORANGE_DARK });
  const creamMat = new THREE.MeshLambertMaterial({ color: CREAM });
  const coatMat = new THREE.MeshLambertMaterial({ color: COAT });
  const blackMat = new THREE.MeshLambertMaterial({ color: 0x222222 });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x4a3b28 });
  const packMat = new THREE.MeshLambertMaterial({ color: 0x6b5435 });

  // ---- 胴体(白衣) ----
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.34, 6, 12), coatMat);
  body.position.y = 0.62;
  body.scale.set(1, 1, 0.85);
  body.castShadow = true;
  g.add(body);
  // 白衣の裾(スカート状)
  const hem = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.5, 12, 1, true), coatMat);
  hem.rotation.x = Math.PI;
  hem.position.y = 0.38;
  g.add(hem);
  // 胸元(オレンジの毛)
  const chest = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 10), creamMat);
  chest.position.set(0, 0.78, 0.22);
  chest.scale.set(0.8, 1.0, 0.5);
  g.add(chest);
  // YKBバッジ
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.07, 12),
    new THREE.MeshBasicMaterial({ map: ykbBadgeTexture() }));
  badge.position.set(-0.18, 0.86, 0.285);
  badge.rotation.y = -0.25;
  g.add(badge);

  // ---- 頭(大きめで可愛く) ----
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.34, 16, 14), furMat);
  skull.scale.set(1.05, 0.92, 0.95);
  skull.castShadow = true;
  head.add(skull);
  // 頬・口元
  const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), creamMat);
  muzzle.position.set(0, -0.09, 0.26);
  muzzle.scale.set(1.25, 0.8, 0.8);
  head.add(muzzle);
  // 鼻
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshLambertMaterial({ color: 0xb05a4a }));
  nose.position.set(0, -0.04, 0.4);
  head.add(nose);
  // 目
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), blackMat);
    eye.position.set(sx * 0.13, 0.05, 0.3);
    head.add(eye);
    // 丸メガネ
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.014, 6, 18), glassMat);
    lens.position.set(sx * 0.13, 0.05, 0.32);
    head.add(lens);
  }
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 5), glassMat);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.05, 0.33);
  head.add(bridge);
  // 耳
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 8), furMat);
    ear.position.set(sx * 0.2, 0.3, 0);
    ear.rotation.z = -sx * 0.35;
    head.add(ear);
    const inner = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.1, 8), creamMat);
    inner.position.set(sx * 0.195, 0.295, 0.025);
    inner.rotation.z = -sx * 0.35;
    head.add(inner);
  }
  // トラ縞(頭)
  for (let k = 0; k < 3; k++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.14), furDarkMat);
    stripe.position.set((k - 1) * 0.1, 0.3, 0.16);
    stripe.rotation.x = -0.5;
    head.add(stripe);
  }
  head.position.y = 1.22;
  g.add(head);

  // ---- 腕(白衣の袖 + 手) ----
  const arms = [];
  for (const sx of [-1, 1]) {
    const arm = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.3, 4, 8), coatMat);
    sleeve.position.y = -0.18;
    arm.add(sleeve);
    const paw = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), furMat);
    paw.position.y = -0.4;
    arm.add(paw);
    arm.position.set(sx * 0.4, 0.95, 0);
    g.add(arm);
    arms.push(arm);
  }

  // ---- 脚 ----
  const legs = [];
  for (const sx of [-1, 1]) {
    const leg = new THREE.Group();
    const limb = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 4, 8), furMat);
    limb.position.y = -0.13;
    leg.add(limb);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), creamMat);
    foot.position.set(0, -0.28, 0.04);
    foot.scale.set(1, 0.7, 1.3);
    leg.add(foot);
    leg.position.set(sx * 0.16, 0.34, 0);
    g.add(leg);
    legs.push(leg);
  }

  // ---- しっぽ(縞模様) ----
  const tail = new THREE.Group();
  const tailSegs = [];
  let ty = 0;
  for (let k = 0; k < 5; k++) {
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.085 - k * 0.008, 8, 8), k % 2 ? furDarkMat : furMat);
    seg.position.set(0, ty, -k * 0.02);
    tail.add(seg);
    tailSegs.push(seg);
    ty += 0.12;
  }
  tail.position.set(0, 0.45, -0.3);
  tail.rotation.x = 0.7;
  g.add(tail);

  // ---- バックパック ----
  const pack = new THREE.Group();
  const packBody = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.24), packMat);
  packBody.castShadow = true;
  pack.add(packBody);
  const packTop = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.4, 8), packMat);
  packTop.rotation.z = Math.PI / 2;
  packTop.position.y = 0.3;
  pack.add(packTop);
  const packBadge = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16),
    new THREE.MeshBasicMaterial({ map: ykbBadgeTexture() }));
  packBadge.position.set(0, 0, -0.125);
  packBadge.rotation.y = Math.PI;
  pack.add(packBadge);
  // ポケット類
  for (const sx of [-1, 1]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.18, 0.08), new THREE.MeshLambertMaterial({ color: 0x55432a }));
    pocket.position.set(sx * 0.24, -0.1, 0);
    pack.add(pocket);
  }
  pack.position.set(0, 0.85, -0.38);
  g.add(pack);

  // ---- 手持ちツール(マルチツール) ----
  const tool = new THREE.Group();
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.22, 6), blackMat);
  tool.add(grip);
  const toolHead = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x8899aa, metalness: 0.6, roughness: 0.4 }));
  toolHead.position.y = 0.16;
  tool.add(toolHead);
  const toolGlow = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0x55ddff }));
  toolGlow.position.y = 0.24;
  tool.add(toolGlow);
  tool.position.set(0, -0.46, 0.06);
  tool.rotation.x = 0.4;
  arms[1].add(tool);
  tool.visible = false;

  return { group: g, head, arms, legs, tail, tailSegs, tool, body };
}

export class Player {
  constructor(scene, world) {
    this.world = world;
    this.pos = new THREE.Vector3(SPAWN_POS.x, 0, SPAWN_POS.z);
    this.pos.y = world.getHeight(this.pos.x, this.pos.z);
    this.vel = new THREE.Vector3();
    this.yaw = Math.PI;            // モデルの向き
    this.onGround = true;

    this.hp = 100; this.maxHp = 100;
    this.stamina = 100; this.maxStamina = 100;
    this.hunger = 100; this.maxHunger = 100;
    this.level = 1;
    this.xp = 0;
    this.dead = false;

    this.inventory = { scanner: 1, multitool: 1, ration: 1 };
    this.hotbarIndex = 1;
    this.lightOn = false;

    this.swingT = -1;   // ツール振りアニメ
    this.walkT = 0;

    const m = buildYokoboModel();
    this.model = m;
    this.group = new THREE.Group();
    this.group.add(m.group);
    scene.add(this.group);

    // 携帯ライト
    this.torch = new THREE.PointLight(0xffd9a0, 0, 14, 1.4);
    this.torch.position.set(0, 1.6, 0.4);
    this.group.add(this.torch);

    this.group.position.copy(this.pos);
  }

  has(id, n = 1) { return (this.inventory[id] || 0) >= n; }
  add(id, n = 1) { this.inventory[id] = (this.inventory[id] || 0) + n; }
  remove(id, n = 1) {
    if (!this.has(id, n)) return false;
    this.inventory[id] -= n;
    if (this.inventory[id] <= 0) delete this.inventory[id];
    return true;
  }

  gainXp(n) {
    this.xp += n;
    const need = this.level * 60;
    if (this.xp >= need) {
      this.xp -= need;
      this.level++;
      this.maxHp += 10;
      this.hp = this.maxHp;
      return true;
    }
    return false;
  }

  swing() { this.swingT = 0; }

  update(dt, input, camYaw, elapsed) {
    if (this.dead) return;
    const w = this.world;

    // ---- 移動入力(カメラ基準) ----
    let mx = 0, mz = 0;
    if (input.keys['KeyW']) mz -= 1;
    if (input.keys['KeyS']) mz += 1;
    if (input.keys['KeyA']) mx -= 1;
    if (input.keys['KeyD']) mx += 1;
    const moving = (mx !== 0 || mz !== 0);

    const inWater = this.pos.y < WATER_LEVEL + 0.1;
    const wantSprint = input.keys['ShiftLeft'] && moving && this.stamina > 1 && !inWater;
    let speed = wantSprint ? 7.2 : 4.0;
    if (inWater) speed *= 0.45;
    if (this.hunger <= 0) speed *= 0.6;

    if (moving) {
      const ang = Math.atan2(mx, mz) + camYaw;
      const dirX = Math.sin(ang), dirZ = Math.cos(ang);
      this.pos.x += dirX * speed * dt;
      this.pos.z += dirZ * speed * dt;
      // モデルをなめらかに進行方向へ
      const target = Math.atan2(dirX, dirZ);
      let dy = target - this.yaw;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      this.yaw += dy * Math.min(1, dt * 12);
      this.walkT += dt * (wantSprint ? 13 : 8.5);
    }

    // ---- スタミナ・満腹度 ----
    if (wantSprint) this.stamina = Math.max(0, this.stamina - 14 * dt);
    else this.stamina = Math.min(this.maxStamina, this.stamina + 9 * dt);
    this.hunger = Math.max(0, this.hunger - dt * (100 / 420)); // 7分で空腹に
    if (this.hunger <= 0) this.hp = Math.max(0, this.hp - 1.2 * dt);
    else if (this.hunger > 30 && this.hp < this.maxHp && w.nearCampfire(this.pos)) {
      this.hp = Math.min(this.maxHp, this.hp + 2.5 * dt); // たき火の近くで回復
    }

    // ---- ジャンプ・重力 ----
    const groundY = w.getHeight(this.pos.x, this.pos.z);
    if (input.keys['Space'] && this.onGround && this.stamina > 4) {
      this.vel.y = 7.2;
      this.onGround = false;
      this.stamina -= 4;
    }
    this.vel.y -= 22 * dt;
    this.pos.y += this.vel.y * dt;
    if (this.pos.y <= groundY) {
      this.pos.y = groundY;
      this.vel.y = 0;
      this.onGround = true;
    }

    // ---- コリジョン ----
    w.resolveCollisions(this.pos, 0.45);

    // ---- ツール振りアニメ ----
    if (this.swingT >= 0) {
      this.swingT += dt * 3.5;
      if (this.swingT > 1) this.swingT = -1;
    }

    // ---- モデルアニメーション ----
    const m = this.model;
    this.group.position.copy(this.pos);
    m.group.rotation.y = this.yaw;

    if (moving) {
      const s = Math.sin(this.walkT);
      m.legs[0].rotation.x = s * 0.7;
      m.legs[1].rotation.x = -s * 0.7;
      if (this.swingT < 0) {
        m.arms[0].rotation.x = -s * 0.55;
        m.arms[1].rotation.x = s * 0.55;
      }
      m.group.position.y = Math.abs(Math.cos(this.walkT)) * 0.06;
      m.tail.rotation.x = 0.7 + Math.sin(this.walkT * 0.5) * 0.15;
    } else {
      m.legs[0].rotation.x *= 0.85;
      m.legs[1].rotation.x *= 0.85;
      if (this.swingT < 0) {
        m.arms[0].rotation.x *= 0.85;
        m.arms[1].rotation.x *= 0.85;
      }
      m.group.position.y = Math.sin(elapsed * 2) * 0.015; // 呼吸
      m.tail.rotation.x = 0.7 + Math.sin(elapsed * 1.4) * 0.22;
      m.tail.rotation.z = Math.sin(elapsed * 0.9) * 0.25;
    }
    // しっぽの先をくねらせる
    m.tailSegs.forEach((seg, i) => {
      seg.position.x = Math.sin(elapsed * 2 + i * 0.7) * 0.02 * i;
    });
    // 振りアニメ(右腕)
    if (this.swingT >= 0) {
      const t = this.swingT;
      m.arms[1].rotation.x = -Math.sin(t * Math.PI) * 1.8;
    }
    // 頭をカメラ方向にちょっと向ける
    m.head.rotation.y = THREE.MathUtils.clamp(
      ((camYaw - this.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.5, 0.5) * 0.5;

    this.torch.intensity = this.lightOn ? 1.5 : 0;

    if (this.hp <= 0 && !this.dead) this.dead = true;
  }

  setToolVisible(v) { this.model.tool.visible = v; }
}
