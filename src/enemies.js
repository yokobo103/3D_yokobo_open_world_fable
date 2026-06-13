// 野生化した警備ドローン: 夜になると現れてプレイヤーを襲う
import * as THREE from 'three';

function buildDroneModel() {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x3c4148, roughness: 0.4, metalness: 0.5 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff3a2a });

  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), bodyMat);
  body.scale.set(1, 0.7, 1);
  g.add(body);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), eyeMat);
  eye.position.set(0, 0, 0.28);
  g.add(eye);
  g.userData.eye = eye;

  const rotors = [];
  for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const armMesh = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.06), bodyMat);
    armMesh.position.set(sx * 0.32, 0.1, sz * 0.32);
    armMesh.rotation.y = Math.atan2(sz, sx);
    g.add(armMesh);
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.01, 0.05), bodyMat);
    rotor.position.set(sx * 0.44, 0.16, sz * 0.44);
    g.add(rotor);
    rotors.push(rotor);
  }
  g.userData.rotors = rotors;
  // 下部のトゲ(攻撃ユニット)
  const spike = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.25, 6), bodyMat);
  spike.rotation.x = Math.PI;
  spike.position.y = -0.3;
  g.add(spike);
  return g;
}

export class EnemyManager {
  constructor(scene, world, sfx) {
    this.scene = scene;
    this.world = world;
    this.sfx = sfx;
    this.drones = [];
    this.spawnTimer = 0;
    this.maxDrones = 3;
    this.killed = 0;
  }

  spawn(playerPos) {
    const a = Math.random() * Math.PI * 2;
    const d = 26 + Math.random() * 14;
    const x = playerPos.x + Math.cos(a) * d;
    const z = playerPos.z + Math.sin(a) * d;
    const y = this.world.getHeight(x, z) + 2.4;
    const mesh = buildDroneModel();
    mesh.position.set(x, y, z);
    this.scene.add(mesh);
    this.drones.push({
      mesh, hp: 3, atkCd: 0, hitFlash: 0,
      vel: new THREE.Vector3(), state: 'hunt',
    });
  }

  // プレイヤーの攻撃判定
  tryHit(playerPos, playerYaw) {
    for (const d of this.drones) {
      const dp = d.mesh.position.clone().sub(playerPos);
      const dist = dp.length();
      if (dist > 2.8) continue;
      const fwd = new THREE.Vector3(Math.sin(playerYaw), 0, Math.cos(playerYaw));
      dp.y = 0; dp.normalize();
      if (fwd.dot(dp) < 0.25 && dist > 1.2) continue;
      d.hp--;
      d.hitFlash = 0.18;
      // ノックバック
      const kb = dp.multiplyScalar(2.5);
      d.vel.add(kb);
      this.sfx?.play('hitDrone');
      return d;
    }
    return null;
  }

  update(dt, player, onDrop, elapsed) {
    const night = this.world.isNight();
    const safe = this.world.nearCampfire(player.pos, 7) || this.world.distToBase(player.pos) < 45;

    // スポーン管理(夜のみ・安全圏外)
    if (night && !safe && this.drones.length < this.maxDrones) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawn(player.pos);
        this.spawnTimer = 12 + Math.random() * 10;
        this.sfx?.play('droneSpawn');
      }
    }

    for (let i = this.drones.length - 1; i >= 0; i--) {
      const d = this.drones[i];
      const p = d.mesh.position;

      // 死亡
      if (d.hp <= 0) {
        this.scene.remove(d.mesh);
        this.drones.splice(i, 1);
        this.killed++;
        onDrop(p.clone());
        this.sfx?.play('droneDie');
        continue;
      }

      // 朝になったら/離れすぎたら退散
      const distP = p.distanceTo(player.pos);
      if ((!night && Math.random() < dt * 0.5) || distP > 80) {
        p.y += dt * 18;
        if (p.y > this.world.getHeight(p.x, p.z) + 40) {
          this.scene.remove(d.mesh);
          this.drones.splice(i, 1);
        }
        continue;
      }

      // 追跡(たき火・基地の安全圏には入らない)
      const targetSafe = this.world.nearCampfire(player.pos, 7) || this.world.distToBase(player.pos) < 45;
      const dir = player.pos.clone().setY(player.pos.y + 1.0).sub(p);
      const dist = dir.length();
      dir.normalize();
      if (!targetSafe && dist > 1.4) {
        d.vel.addScaledVector(dir, dt * 6);
      } else if (targetSafe) {
        d.vel.addScaledVector(dir, -dt * 4); // 後退
      }
      d.vel.multiplyScalar(Math.pow(0.25, dt)); // 減衰
      const sp = d.vel.length();
      if (sp > 5.5) d.vel.multiplyScalar(5.5 / sp);
      p.addScaledVector(d.vel, dt);

      // 地形より下に行かない
      const minY = this.world.getHeight(p.x, p.z) + 1.2;
      if (p.y < minY) p.y = minY;
      p.y += Math.sin(elapsed * 3 + i * 2) * dt * 0.6; // ふわふわ

      // 攻撃
      d.atkCd -= dt;
      if (!targetSafe && dist < 1.7 && d.atkCd <= 0) {
        player.hp = Math.max(0, player.hp - 7);
        d.atkCd = 1.6;
        this.sfx?.play('playerHurt');
        // 突進の反動
        d.vel.addScaledVector(dir, -3);
      }

      // 見た目
      d.mesh.lookAt(player.pos.x, p.y, player.pos.z);
      for (const r of d.mesh.userData.rotors) r.rotation.y += dt * 30;
      if (d.hitFlash > 0) {
        d.hitFlash -= dt;
        d.mesh.userData.eye.scale.setScalar(1.8);
      } else {
        d.mesh.userData.eye.scale.setScalar(1 + Math.sin(elapsed * 6) * 0.15);
      }
    }
  }

  nearestDist(pos) {
    let best = Infinity;
    for (const d of this.drones) best = Math.min(best, d.mesh.position.distanceTo(pos));
    return best;
  }
}
