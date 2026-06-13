// ニャビット: プロペラで飛ぶ猫型サポートロボット
import * as THREE from 'three';

function nyabitFaceTexture(mood = 'normal') {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 96;
  const ctx = cv.getContext('2d');
  ctx.fillStyle = '#16181c';
  ctx.fillRect(0, 0, 128, 96);
  const color = mood === 'alert' ? '#ff5a4a' : '#5ae8ff';
  ctx.strokeStyle = color; ctx.fillStyle = color;
  ctx.lineWidth = 7; ctx.lineCap = 'round';
  if (mood === 'happy') {
    // にっこり目 (∩∩)
    for (const cx of [40, 88]) {
      ctx.beginPath(); ctx.arc(cx, 46, 13, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
    }
  } else if (mood === 'alert') {
    for (const cx of [40, 88]) {
      ctx.beginPath(); ctx.moveTo(cx - 11, 34); ctx.lineTo(cx + 11, 50); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx + 11, 34); ctx.lineTo(cx - 11, 50); ctx.stroke();
    }
  } else {
    // 通常: 丸目 + ω口
    for (const cx of [40, 88]) {
      ctx.beginPath(); ctx.ellipse(cx, 42, 9, 12, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(58, 66, 7, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.beginPath(); ctx.arc(70, 66, 7, 0.2, Math.PI - 0.2); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Nyabit {
  constructor(scene) {
    const g = new THREE.Group();
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xf2ede2, roughness: 0.35 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.3 });

    // ボディ
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 16), shellMat);
    body.scale.set(1, 0.92, 0.95);
    body.castShadow = true;
    g.add(body);

    // 顔ディスプレイ(前面の黒パネル)
    this.faceTexNormal = nyabitFaceTexture('normal');
    this.faceTexHappy = nyabitFaceTexture('happy');
    this.faceTexAlert = nyabitFaceTexture('alert');
    const faceMat = new THREE.MeshBasicMaterial({ map: this.faceTexNormal });
    // phi=π/2が+z方向になるので、その周りに窓を開ける
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.30, 18, 16, Math.PI / 2 - Math.PI / 3.2, Math.PI / 1.6, Math.PI / 3.4, Math.PI / 2.6), faceMat);
    face.position.z = 0.06;
    g.add(face);
    this.faceMat = faceMat;

    // 耳
    for (const sx of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.14, 8), shellMat);
      ear.position.set(sx * 0.18, 0.3, 0);
      ear.rotation.z = -sx * 0.3;
      g.add(ear);
    }

    // プロペラ
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 6), darkMat);
    mast.position.y = 0.38;
    g.add(mast);
    this.rotor = new THREE.Group();
    for (let k = 0; k < 3; k++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.015, 0.07),
        new THREE.MeshStandardMaterial({ color: 0xffb347, roughness: 0.5 }));
      blade.rotation.y = (k / 3) * Math.PI * 2;
      blade.position.x = Math.cos((k / 3) * Math.PI * 2) * 0.0;
      this.rotor.add(blade);
    }
    this.rotor.position.y = 0.46;
    g.add(this.rotor);

    // 足(小さな丸)
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
      const paw = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), shellMat);
      paw.position.set(sx * 0.17, -0.3, sz * 0.12);
      g.add(paw);
    }

    // 下部スラスター光
    const thr = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 8, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x7be8ff, transparent: true, opacity: 0.5, depthWrite: false }));
    thr.rotation.x = Math.PI;
    thr.position.y = -0.42;
    g.add(thr);
    this.thruster = thr;

    scene.add(g);
    this.group = g;
    this.pos = new THREE.Vector3();
    this.mood = 'normal';
    this.moodTimer = 0;
  }

  setMood(mood, sec = 3) {
    this.mood = mood;
    this.moodTimer = sec;
    this.faceMat.map = mood === 'happy' ? this.faceTexHappy : mood === 'alert' ? this.faceTexAlert : this.faceTexNormal;
    this.faceMat.needsUpdate = true;
  }

  update(dt, playerPos, playerYaw, elapsed) {
    if (this.moodTimer > 0) {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) this.setMood('normal', 0);
    }
    // プレイヤーの右上をふわふわ追従
    const offset = new THREE.Vector3(
      Math.sin(playerYaw + 2.2) * 1.1,
      1.9 + Math.sin(elapsed * 1.8) * 0.12,
      Math.cos(playerYaw + 2.2) * 1.1);
    const target = playerPos.clone().add(offset);
    const k = Math.min(1, dt * 3.2);
    if (this.pos.lengthSq() === 0) this.pos.copy(target);
    this.pos.lerp(target, k);
    this.group.position.copy(this.pos);

    // 進行方向に傾く + プレイヤーの方を向く
    const look = playerPos.clone(); look.y = this.pos.y - 0.4;
    this.group.lookAt(look);

    this.rotor.rotation.y += dt * 28;
    this.thruster.scale.y = 1 + Math.sin(elapsed * 12) * 0.2;
    this.thruster.material.opacity = 0.4 + Math.sin(elapsed * 9) * 0.12;
  }
}
