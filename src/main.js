// Dr.よこぼ サバイバル - メインループ
import * as THREE from 'three';
import { World } from './world.js';
import { Player } from './player.js';
import { Nyabit } from './nyabit.js';
import { EnemyManager } from './enemies.js';
import { QuestManager } from './quests.js';
import { UI } from './ui.js';
import { Sfx } from './audio.js';
import { ITEMS, HOTBAR_ORDER } from './items.js';
import { SPAWN_POS } from './terrain.js';

const SAVE_KEY = 'yokobo-survival-save-v1';

class Game {
  constructor() {
    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.1, 2000);

    this.sfx = new Sfx();
    this.world = new World(this.scene);
    this.player = new Player(this.scene, this.world);
    this.nyabit = new Nyabit(this.scene);
    this.enemies = new EnemyManager(this.scene, this.world, this.sfx);

    this.flags = { scanned: false };
    this.totalCollected = {};   // 累計採集数(クエスト判定用)
    this.pickups = [];           // ドロップ品
    this.scanPings = [];

    this.camYaw = Math.PI;       // カメラ角
    this.camPitch = 0.22;
    this.camDist = 5.2;

    this.input = { keys: {}, mouseDown: false };
    this.touchMode = matchMedia('(hover: none), (pointer: coarse)').matches;
    this.touchMove = { id: null, active: false, x: 0, y: 0 };
    this.touchLook = { id: null, x: 0, y: 0 };
    this.harvestTarget = null;
    this.harvestProgress = 0;
    this.started = false;
    this.victory = false;
    this.stepTimer = 0;
    this.saveTimer = 0;
    this.elapsed = 0;

    this.ui = new UI(this);
    this.quests = new QuestManager(this);

    this.bindEvents();
    this.clock = new THREE.Clock();
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ============ 入力 ============
  bindEvents() {
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(innerWidth, innerHeight);
      this.touchMode = matchMedia('(hover: none), (pointer: coarse)').matches;
    });

    addEventListener('keydown', (e) => {
      if (e.code === 'Tab' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'ArrowDown') e.preventDefault();
      this.input.keys[e.code] = true;
      if (!this.started) return;

      if (this.ui.craftOpen) {
        if (e.code === 'ArrowUp') this.ui.moveCraftSelection(-1);
        if (e.code === 'ArrowDown') this.ui.moveCraftSelection(1);
        if (e.code === 'Enter' && !e.repeat) this.ui.craftSelected();
        if (e.code === 'KeyC') this.ui.toggleCraft(false);
        if (e.code === 'Escape') this.ui.toggleCraft(false);
        return;
      }

      if (e.code === 'KeyC') this.ui.toggleCraft();
      if (e.code === 'Tab') this.ui.toggleInv();
      if (e.code === 'Escape') { this.ui.toggleCraft(false); this.ui.toggleInv(false); }
      if (e.code === 'KeyQ') this.useSelected();
      if (e.code === 'KeyF') this.useSelected();
      if (e.code === 'Enter' && !e.repeat) this.useSelected();
      if (e.code === 'KeyR' && !e.repeat) this.primaryAction();
      // 数字キーでホットバー
      const num = parseInt(e.code.replace('Digit', ''), 10);
      if (num >= 1 && num <= HOTBAR_ORDER.length) this.player.hotbarIndex = num - 1;
    });
    addEventListener('keyup', (e) => { this.input.keys[e.code] = false; });

    addEventListener('wheel', (e) => {
      if (!this.started || this.ui.craftOpen || this.ui.invOpen) return;
      const dir = Math.sign(e.deltaY);
      this.player.hotbarIndex = (this.player.hotbarIndex + dir + HOTBAR_ORDER.length) % HOTBAR_ORDER.length;
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.started || this.player.dead || this.victory) return;
      if (document.pointerLockElement !== this.canvas) {
        this.canvas.requestPointerLock();
        return;
      }
      if (e.button === 0) this.primaryAction();
      if (e.button === 2) this.useSelected();
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== this.canvas) return;
      this.camYaw -= e.movementX * 0.0026;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + e.movementY * 0.0022, -0.4, 1.1);
    });

    document.getElementById('startBtn').addEventListener('click', () => this.startGame(false));
    const cont = document.getElementById('continueBtn');
    if (localStorage.getItem(SAVE_KEY)) cont.style.display = 'inline-block';
    cont.addEventListener('click', () => this.startGame(true));
    document.getElementById('respawnBtn').addEventListener('click', () => this.respawn());
    document.getElementById('restartBtn').addEventListener('click', () => {
      localStorage.removeItem(SAVE_KEY);
      location.reload();
    });

    this.bindTouchControls();
  }

  bindTouchControls() {
    const controls = document.getElementById('touchControls');
    const stick = document.getElementById('moveStick');
    const knob = document.getElementById('moveKnob');
    const lookPad = document.getElementById('lookPad');
    if (!controls || !stick || !knob || !lookPad) return;

    const resetMove = () => {
      this.touchMove = { id: null, active: false, x: 0, y: 0 };
      this.input.keys.KeyW = false;
      this.input.keys.KeyA = false;
      this.input.keys.KeyS = false;
      this.input.keys.KeyD = false;
      knob.style.transform = 'translate(0px, 0px)';
    };
    const setMoveFromTouch = (touch) => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = rect.width * 0.36;
      let dx = touch.clientX - cx;
      let dy = touch.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > radius) {
        dx = dx / len * radius;
        dy = dy / len * radius;
      }
      this.touchMove.x = dx / radius;
      this.touchMove.y = dy / radius;
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      const dead = 0.22;
      this.input.keys.KeyW = this.touchMove.y < -dead;
      this.input.keys.KeyS = this.touchMove.y > dead;
      this.input.keys.KeyA = this.touchMove.x < -dead;
      this.input.keys.KeyD = this.touchMove.x > dead;
    };

    stick.addEventListener('touchstart', (e) => {
      if (!this.started || this.touchMove.id !== null) return;
      e.preventDefault();
      const touch = e.changedTouches[0];
      this.touchMove.id = touch.identifier;
      this.touchMove.active = true;
      setMoveFromTouch(touch);
    }, { passive: false });
    stick.addEventListener('touchmove', (e) => {
      if (this.touchMove.id === null) return;
      for (const touch of e.changedTouches) {
        if (touch.identifier === this.touchMove.id) {
          e.preventDefault();
          setMoveFromTouch(touch);
          break;
        }
      }
    }, { passive: false });
    const endMove = (e) => {
      for (const touch of e.changedTouches) {
        if (touch.identifier === this.touchMove.id) {
          e.preventDefault();
          resetMove();
          break;
        }
      }
    };
    stick.addEventListener('touchend', endMove, { passive: false });
    stick.addEventListener('touchcancel', endMove, { passive: false });

    lookPad.addEventListener('touchstart', (e) => {
      if (!this.started || this.ui.craftOpen || this.ui.invOpen || this.touchLook.id !== null) return;
      const touch = e.changedTouches[0];
      const target = document.elementFromPoint(touch.clientX, touch.clientY);
      if (target?.closest('#moveStick, #touchActions, #hotbar, .overlay, #craftMenu, #invMenu')) return;
      e.preventDefault();
      this.touchLook = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
    }, { passive: false });
    lookPad.addEventListener('touchmove', (e) => {
      if (this.touchLook.id === null) return;
      for (const touch of e.changedTouches) {
        if (touch.identifier !== this.touchLook.id) continue;
        e.preventDefault();
        const dx = touch.clientX - this.touchLook.x;
        const dy = touch.clientY - this.touchLook.y;
        this.touchLook.x = touch.clientX;
        this.touchLook.y = touch.clientY;
        this.camYaw -= dx * 0.006;
        this.camPitch = THREE.MathUtils.clamp(this.camPitch + dy * 0.005, -0.4, 1.1);
        break;
      }
    }, { passive: false });
    const endLook = (e) => {
      for (const touch of e.changedTouches) {
        if (touch.identifier === this.touchLook.id) {
          e.preventDefault();
          this.touchLook = { id: null, x: 0, y: 0 };
          break;
        }
      }
    };
    lookPad.addEventListener('touchend', endLook, { passive: false });
    lookPad.addEventListener('touchcancel', endLook, { passive: false });

    controls.querySelectorAll('[data-touch-key]').forEach((btn) => {
      const code = btn.dataset.touchKey;
      const down = (e) => {
        if (!this.started) return;
        e.preventDefault();
        this.input.keys[code] = true;
        btn.classList.add('pressed');
      };
      const up = (e) => {
        e.preventDefault();
        this.input.keys[code] = false;
        btn.classList.remove('pressed');
      };
      btn.addEventListener('touchstart', down, { passive: false });
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
    });

    controls.querySelectorAll('[data-touch-action]').forEach((btn) => {
      btn.addEventListener('touchstart', (e) => {
        if (!this.started) return;
        e.preventDefault();
        btn.classList.add('pressed');
        const action = btn.dataset.touchAction;
        if (action === 'primary') this.primaryAction();
        if (action === 'use') this.useSelected();
        if (action === 'next') this.player.hotbarIndex = (this.player.hotbarIndex + 1) % HOTBAR_ORDER.length;
        if (action === 'craft') this.ui.toggleCraft();
        if (action === 'inv') this.ui.toggleInv();
      }, { passive: false });
      const up = (e) => {
        e.preventDefault();
        btn.classList.remove('pressed');
      };
      btn.addEventListener('touchend', up, { passive: false });
      btn.addEventListener('touchcancel', up, { passive: false });
    });
  }

  startGame(load) {
    this.sfx.init();
    if (load) this.loadGame();
    document.getElementById('title').classList.remove('show');
    document.getElementById('hud').classList.add('show');
    this.started = true;
    if (!this.touchMode) this.canvas.requestPointerLock();
  }

  // ============ アクション ============
  selectedItemId() { return HOTBAR_ORDER[this.player.hotbarIndex]; }

  primaryAction() {
    const id = this.selectedItemId();
    if (id === 'scanner' && this.player.has('scanner')) return this.doScan();
    // マルチツール: 攻撃
    this.player.swing();
    this.sfx.play('swing');
    const hit = this.enemies.tryHit(this.player.pos, this.player.yaw);
    if (hit) this.nyabit.setMood('alert', 1.5);
  }

  useSelected() {
    const p = this.player;
    const id = this.selectedItemId();
    if (!p.has(id)) return;
    const item = ITEMS[id];

    if (item.food) {
      p.remove(id);
      p.hunger = Math.min(p.maxHunger, p.hunger + item.food);
      this.sfx.play('eat');
      this.ui.toast(`${item.name}を食べた (+満腹度${item.food})`);
    } else if (id === 'repairkit') {
      if (p.hp >= p.maxHp) { this.ui.toast('HPは満タンだ'); return; }
      p.remove(id);
      p.hp = Math.min(p.maxHp, p.hp + 50);
      this.sfx.play('craft');
      this.ui.toast('修理キットでHPを50回復した');
    } else if (id === 'light') {
      p.lightOn = !p.lightOn;
      this.sfx.play('pickup');
      this.ui.toast(p.lightOn ? 'ライトON' : 'ライトOFF');
    } else if (id === 'campfire') {
      p.remove(id);
      const fx = p.pos.x + Math.sin(p.yaw) * 1.6;
      const fz = p.pos.z + Math.cos(p.yaw) * 1.6;
      this.world.placeCampfire(fx, fz);
      this.sfx.play('place');
      this.ui.toast('たき火を設置した');
    } else if (id === 'tower') {
      if (this.world.distToPedestal(p.pos) > 8) {
        this.ui.toast('基地の光る台座の近くで設置しよう');
        this.nyabit.setMood('alert', 2);
        return;
      }
      p.remove(id);
      this.world.placeTower();
      this.sfx.play('place');
    } else if (id === 'scanner') {
      this.doScan();
    }
  }

  doScan() {
    if (this.scanCooldown > 0) return;
    this.scanCooldown = 4;
    this.flags.scanned = true;
    this.sfx.play('scan');
    this.ui.toast('スキャン完了: 資源をミニマップに表示');
    this.nyabit.setMood('happy', 2);
    // スキャンリング演出
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.4, 0.7, 48),
      new THREE.MeshBasicMaterial({ color: 0x55ddff, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(this.player.pos).y += 0.3;
    this.scene.add(ring);
    this.scanPings.push({ mesh: ring, t: 0 });
  }

  craft(recipe) {
    const p = this.player;
    for (const [id, n] of Object.entries(recipe.cost)) {
      if (!p.has(id, n)) return;
    }
    for (const [id, n] of Object.entries(recipe.cost)) p.remove(id, n);
    p.add(recipe.out, recipe.n);
    this.sfx.play('craft');
    this.ui.toast(`${ITEMS[recipe.out].name}をクラフトした!`);
    if (p.gainXp(15)) { this.sfx.play('levelup'); this.ui.toast(`レベルアップ! Lv.${p.level}`); }
    this.ui.renderCraft();
    this.saveGame();
  }

  // ドローンのドロップ
  dropLoot(pos) {
    const geo = new THREE.IcosahedronGeometry(0.18, 0);
    const mat = new THREE.MeshStandardMaterial({ color: 0x9aa4ae, metalness: 0.7, roughness: 0.3 });
    const mesh = new THREE.Mesh(geo, mat);
    const y = this.world.getHeight(pos.x, pos.z) + 0.3;
    mesh.position.set(pos.x, y, pos.z);
    this.scene.add(mesh);
    this.pickups.push({ mesh, items: { scrap: 2 }, x: pos.x, z: pos.z });
  }

  // ============ 採集 ============
  updateHarvest(dt) {
    const p = this.player;
    if (this.ui.craftOpen || this.ui.invOpen || p.dead || this.victory) {
      this.ui.setPrompt(null);
      return;
    }
    const target = this.world.nearestHarvestable(p.pos, 3.0);
    if (target !== this.harvestTarget) {
      this.harvestTarget = target;
      this.harvestProgress = 0;
    }
    if (!target) {
      // 台座の近くで信号タワー所持なら案内
      if (p.has('tower') && this.world.distToPedestal(p.pos) < 8) {
        this.ui.setPrompt('<b>右クリック/Q</b> 信号タワーを設置する');
      } else {
        this.ui.setPrompt(null);
      }
      return;
    }

    const verb = { tree: '伐採', rock: '採掘', ore: '採掘', berry: '採集', bush: '採集', crate: '回収', wreck: '分解' }[target.kind] || '採集';
    if (this.input.keys['KeyE']) {
      this.harvestProgress += dt / target.time;
      // 採集中ツールを振る
      if (this.player.swingT < 0) { this.player.swing(); this.sfx.play('hit'); }
      if (this.harvestProgress >= 1) {
        this.completeHarvest(target);
        this.harvestProgress = 0;
      }
      this.ui.setPrompt(`<b>E</b> ${verb}: ${target.name}`, this.harvestProgress);
    } else {
      this.harvestProgress = Math.max(0, this.harvestProgress - dt * 2);
      this.ui.setPrompt(`<b>E</b> 長押しで${verb}: ${target.name}`, this.harvestProgress > 0 ? this.harvestProgress : -1);
    }
  }

  completeHarvest(target) {
    const p = this.player;
    const gained = [];
    for (const [id, n] of Object.entries(target.loot)) {
      if (n > 0) {
        p.add(id, n);
        this.totalCollected[id] = (this.totalCollected[id] || 0) + n;
        gained.push(`${ITEMS[id].icon}${ITEMS[id].name}x${n}`);
      }
    }
    this.world.depleteHarvestable(target);
    this.sfx.play('pickup');
    this.ui.toast(`入手: ${gained.join(' ')}`);
    if (p.gainXp(8)) { this.sfx.play('levelup'); this.ui.toast(`レベルアップ! Lv.${p.level}`); }
    this.saveGame();
  }

  // ============ 勝利・死亡 ============
  onVictory() {
    if (this.victory) return;
    this.victory = true;
    this.sfx.play('victory');
    setTimeout(() => {
      document.exitPointerLock?.();
      const stats = document.getElementById('victoryStats');
      stats.innerHTML = `生存日数: ${this.world.day}日<br>レベル: Lv.${this.player.level}<br>` +
        `撃退したドローン: ${this.enemies.killed}機<br>` +
        `採集した青色鉱石: ${this.totalCollected.ore || 0}個`;
      document.getElementById('victoryScreen').classList.add('show');
      localStorage.removeItem(SAVE_KEY);
    }, 2500);
  }

  checkDeath() {
    if (!this.player.dead || this.deathShown) return;
    this.deathShown = true;
    this.sfx.play('death');
    document.exitPointerLock?.();
    document.getElementById('deathScreen').classList.add('show');
  }

  respawn() {
    const p = this.player;
    p.dead = false;
    this.deathShown = false;
    p.hp = p.maxHp * 0.6;
    p.hunger = 50;
    p.stamina = p.maxStamina;
    // 最寄りのたき火 or スポーン地点へ
    let rx = SPAWN_POS.x, rz = SPAWN_POS.z;
    let best = Infinity;
    for (const f of this.world.campfires) {
      const d = Math.hypot(p.pos.x - f.x, p.pos.z - f.z);
      if (d < best) { best = d; rx = f.x + 1.5; rz = f.z + 1.5; }
    }
    p.pos.set(rx, this.world.getHeight(rx, rz), rz);
    for (const d of this.enemies.drones) d.atkCd = 5; // 復活直後の猶予
    document.getElementById('deathScreen').classList.remove('show');
    if (!this.touchMode) this.canvas.requestPointerLock();
    this.ui.showDialogue('だ、大丈夫かニャ!? 無理は禁物ニャよ、所長…。', 6);
  }

  // ============ セーブ ============
  saveGame() {
    if (this.victory) return;
    const data = {
      inventory: this.player.inventory,
      hp: this.player.hp, hunger: this.player.hunger,
      level: this.player.level, xp: this.player.xp, maxHp: this.player.maxHp,
      pos: { x: this.player.pos.x, z: this.player.pos.z },
      questIndex: this.quests.index,
      flags: this.flags,
      totalCollected: this.totalCollected,
      timeOfDay: this.world.timeOfDay,
      day: this.world.day,
      campfires: this.world.campfires.map(f => ({ x: f.x, z: f.z })),
    };
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); } catch { /* ignore */ }
  }

  loadGame() {
    try {
      const data = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!data) return;
      const p = this.player;
      p.inventory = data.inventory || p.inventory;
      p.hp = data.hp ?? p.hp;
      p.hunger = data.hunger ?? p.hunger;
      p.level = data.level ?? 1;
      p.xp = data.xp ?? 0;
      p.maxHp = data.maxHp ?? 100;
      p.pos.x = data.pos?.x ?? p.pos.x;
      p.pos.z = data.pos?.z ?? p.pos.z;
      p.pos.y = this.world.getHeight(p.pos.x, p.pos.z);
      this.quests.index = data.questIndex ?? 0;
      this.quests.dialogueShownFor = -1;
      this.flags = data.flags || this.flags;
      this.totalCollected = data.totalCollected || {};
      this.world.timeOfDay = data.timeOfDay ?? this.world.timeOfDay;
      this.world.day = data.day ?? 1;
      for (const f of (data.campfires || [])) this.world.placeCampfire(f.x, f.z);
    } catch (e) { console.warn('セーブデータの読み込みに失敗:', e); }
  }

  // ============ カメラ ============
  updateCamera(dt) {
    const p = this.player;
    const lookAt = p.pos.clone().add(new THREE.Vector3(0, 1.5, 0));
    const off = new THREE.Vector3(
      Math.sin(this.camYaw) * Math.cos(this.camPitch),
      Math.sin(this.camPitch),
      Math.cos(this.camYaw) * Math.cos(this.camPitch),
    ).multiplyScalar(this.camDist);
    const camPos = lookAt.clone().add(off);
    // カメラが地形にめり込まないように
    const groundY = this.world.getHeight(camPos.x, camPos.z) + 0.5;
    if (camPos.y < groundY) camPos.y = groundY;
    this.camera.position.lerp(camPos, Math.min(1, dt * 10));
    this.camera.lookAt(lookAt);
  }

  // ============ メインループ ============
  frame() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.elapsed += dt;

    if (this.started && !this.player.dead) {
      const menuOpen = this.ui.craftOpen || this.ui.invOpen;
      this.player.update(dt, menuOpen ? { keys: {} } : this.input, this.camYaw, this.elapsed);

      // 足音
      const moving = this.input.keys['KeyW'] || this.input.keys['KeyA'] || this.input.keys['KeyS'] || this.input.keys['KeyD'];
      if (moving && this.player.onGround && !menuOpen) {
        this.stepTimer -= dt;
        if (this.stepTimer <= 0) {
          this.sfx.play('step');
          this.stepTimer = this.input.keys['ShiftLeft'] ? 0.26 : 0.38;
        }
      }
      this.updateHarvest(dt);
      this.quests.update();
      this.checkDeath();
    }

    if (this.scanCooldown > 0) this.scanCooldown -= dt;

    // スキャンリング演出
    for (let i = this.scanPings.length - 1; i >= 0; i--) {
      const s = this.scanPings[i];
      s.t += dt;
      s.mesh.scale.setScalar(1 + s.t * 30);
      s.mesh.material.opacity = Math.max(0, 0.8 - s.t * 0.55);
      if (s.t > 1.6) { this.scene.remove(s.mesh); this.scanPings.splice(i, 1); }
    }

    // ドロップ品の回収
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.mesh.rotation.y += dt * 2;
      if (Math.hypot(this.player.pos.x - pk.x, this.player.pos.z - pk.z) < 1.4) {
        for (const [id, n] of Object.entries(pk.items)) {
          this.player.add(id, n);
          this.totalCollected[id] = (this.totalCollected[id] || 0) + n;
        }
        this.scene.remove(pk.mesh);
        this.pickups.splice(i, 1);
        this.sfx.play('pickup');
        this.ui.toast('スクラップを拾った');
      }
    }

    // ツール表示の切り替え
    this.player.setToolVisible(this.selectedItemId() === 'multitool');

    this.world.update(dt, this.player.pos, this.elapsed);
    this.sfx.setNight?.(this.world.isNight());
    this.nyabit.update(dt, this.player.pos, this.player.yaw, this.elapsed);
    if (this.started) {
      this.enemies.update(dt, this.player, (pos) => this.dropLoot(pos), this.elapsed);
      this.ui.update(dt);
      // オートセーブ
      this.saveTimer -= dt;
      if (this.saveTimer <= 0) { this.saveGame(); this.saveTimer = 20; }
    }
    this.updateCamera(dt);
    this.renderer.render(this.scene, this.camera);
  }
}

window.game = new Game();
