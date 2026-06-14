// HUD / ミニマップ / クラフト / インベントリ / ダイアログ
import { ITEMS, RECIPES, HOTBAR_ORDER } from './items.js';
import { WORLD_SIZE, BASE_POS } from './terrain.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor(game) {
    this.game = game;
    this.dialogueTimer = 0;
    this.toastTimer = 0;
    this.hotbarHintTimer = 0;
    this.craftOpen = false;
    this.invOpen = false;
    this.craftIndex = 0;
    this.drawPortrait();
    this.buildHotbar();
    this.bakeMinimap();
    this.minimapCtx = $('minimap').getContext('2d');
  }

  // ---- 猫のポートレート ----
  drawPortrait() {
    const cv = $('portrait');
    const ctx = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    ctx.fillStyle = '#2c3540'; ctx.fillRect(0, 0, W, H);
    // 顔
    ctx.fillStyle = '#d98a45';
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.58, W * 0.36, H * 0.33, 0, 0, Math.PI * 2); ctx.fill();
    // 耳
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(W / 2 + sx * W * 0.13, H * 0.32);
      ctx.lineTo(W / 2 + sx * W * 0.36, H * 0.1);
      ctx.lineTo(W / 2 + sx * W * 0.38, H * 0.4);
      ctx.fill();
    }
    // 口元
    ctx.fillStyle = '#f3e3c8';
    ctx.beginPath(); ctx.ellipse(W / 2, H * 0.72, W * 0.18, H * 0.13, 0, 0, Math.PI * 2); ctx.fill();
    // 目とメガネ
    ctx.fillStyle = '#222';
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.arc(W / 2 + sx * W * 0.14, H * 0.55, W * 0.045, 0, Math.PI * 2); ctx.fill();
    }
    ctx.strokeStyle = '#4a3b28'; ctx.lineWidth = 2;
    for (const sx of [-1, 1]) {
      ctx.beginPath(); ctx.arc(W / 2 + sx * W * 0.14, H * 0.55, W * 0.1, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(W / 2 - W * 0.05, H * 0.55); ctx.lineTo(W / 2 + W * 0.05, H * 0.55); ctx.stroke();
    // 鼻
    ctx.fillStyle = '#b05a4a';
    ctx.beginPath(); ctx.arc(W / 2, H * 0.66, W * 0.03, 0, Math.PI * 2); ctx.fill();
  }

  // ---- ミニマップの地形ベイク ----
  bakeMinimap() {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 220;
    const ctx = cv.getContext('2d');
    const img = ctx.createImageData(220, 220);
    const w = this.game.world;
    const half = WORLD_SIZE / 2;
    for (let py = 0; py < 220; py++) {
      for (let px = 0; px < 220; px++) {
        const x = (px / 220 - 0.5) * WORLD_SIZE;
        const z = (py / 220 - 0.5) * WORLD_SIZE;
        const h = w.getHeight(x, z);
        let r, g, b;
        if (h < 1.6) { r = 38; g = 92; b = 140; }
        else if (h < 2.2) { r = 185; g = 160; b = 108; }
        else if (h > 42) { r = 141; g = 131; b = 120; }
        else if (h > 30) { r = 93; g = 122; b = 74; }
        else { r = 78; g = 138; b = 61; }
        const shade = 0.75 + Math.min(0.4, Math.max(0, (h - w.getHeight(x - 6, z - 6)) * 0.08));
        const idx = (py * 220 + px) * 4;
        img.data[idx] = r * shade; img.data[idx + 1] = g * shade; img.data[idx + 2] = b * shade; img.data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    this.minimapBase = cv;
  }

  worldToMap(x, z) {
    return [(x / WORLD_SIZE + 0.5) * 220, (z / WORLD_SIZE + 0.5) * 220];
  }

  updateMinimap() {
    const g = this.game;
    const ctx = this.minimapCtx;
    ctx.clearRect(0, 0, 220, 220);
    ctx.save();
    ctx.beginPath(); ctx.arc(110, 110, 108, 0, Math.PI * 2); ctx.clip();
    ctx.drawImage(this.minimapBase, 0, 0);

    // 基地マーク
    const [bx, by] = this.worldToMap(BASE_POS.x, BASE_POS.z);
    ctx.fillStyle = '#5ae8ff';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Y', bx, by + 4);
    ctx.strokeStyle = '#5ae8ff'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(bx, by, 8, 0, Math.PI * 2); ctx.stroke();

    // スキャン済みなら鉱石ノード表示
    if (g.flags.scanned) {
      ctx.fillStyle = '#4fd0ff';
      for (const n of g.world.crystalNodes) {
        if (!n.alive) continue;
        const [nx, ny] = this.worldToMap(n.x, n.z);
        ctx.fillRect(nx - 1.5, ny - 1.5, 3, 3);
      }
    }

    // たき火
    ctx.fillStyle = '#ffaa44';
    for (const f of g.world.campfires) {
      const [fx, fy] = this.worldToMap(f.x, f.z);
      ctx.beginPath(); ctx.arc(fx, fy, 3, 0, Math.PI * 2); ctx.fill();
    }

    // プレイヤー(向き付き三角)
    const [px, py] = this.worldToMap(g.player.pos.x, g.player.pos.z);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(g.camYaw + Math.PI);
    ctx.fillStyle = '#ffe066';
    ctx.beginPath();
    ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(-5, 5);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.restore();
    // 外枠
    ctx.strokeStyle = 'rgba(120,200,240,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(110, 110, 108, 0, Math.PI * 2); ctx.stroke();
  }

  // ---- ホットバー ----
  buildHotbar() {
    const bar = $('hotbar');
    bar.innerHTML = '';
    HOTBAR_ORDER.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.id = `slot-${i}`;
      slot.innerHTML = `<span class="key">${i + 1}</span><span class="icon"></span><span class="count"></span><span class="label"></span>`;
      let longPressTimer = null;
      let longPressUsed = false;
      const clearLongPress = () => {
        if (longPressTimer) clearTimeout(longPressTimer);
        longPressTimer = null;
      };
      slot.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') e.preventDefault();
        this.game.player.hotbarIndex = i;
        this.showHotbarHint();
        longPressUsed = false;
        clearLongPress();
        longPressTimer = setTimeout(() => {
          longPressUsed = true;
          this.game.useSelected();
          this.showHotbarHint('使用しました');
        }, 560);
      });
      slot.addEventListener('pointerup', (e) => {
        if (e.pointerType === 'touch') e.preventDefault();
        clearLongPress();
        if (!longPressUsed) {
          this.game.player.hotbarIndex = i;
          this.showHotbarHint();
        }
      });
      slot.addEventListener('pointerleave', clearLongPress);
      slot.addEventListener('pointercancel', clearLongPress);
      bar.appendChild(slot);
    });
  }

  showHotbarHint(text = '長押しで使用') {
    const el = $('hotbarHint');
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    this.hotbarHintTimer = 1.8;
  }

  updateHotbar() {
    const g = this.game;
    HOTBAR_ORDER.forEach((id, i) => {
      const slot = $(`slot-${i}`);
      const item = ITEMS[id];
      const n = g.player.inventory[id] || 0;
      const has = n > 0;
      slot.classList.toggle('selected', g.player.hotbarIndex === i);
      slot.classList.toggle('empty', !has);
      slot.querySelector('.icon').textContent = item.icon;
      slot.querySelector('.count').textContent = (item.stack > 1 && has) ? `x${n}` : '';
      slot.querySelector('.label').textContent = item.name;
    });
  }

  // ---- ステータスバー ----
  updateStats() {
    const p = this.game.player;
    $('hpBar').style.width = `${(p.hp / p.maxHp) * 100}%`;
    $('stBar').style.width = `${(p.stamina / p.maxStamina) * 100}%`;
    $('huBar').style.width = `${(p.hunger / p.maxHunger) * 100}%`;
    $('hpText').textContent = `${Math.ceil(p.hp)} / ${p.maxHp}`;
    $('levelText').textContent = `Lv.${p.level}`;
    $('hpBar').classList.toggle('low', p.hp < 30);
    $('huBar').classList.toggle('low', p.hunger < 25);
  }

  // ---- クエストパネル ----
  updateQuests() {
    const g = this.game;
    const q = g.quests.current;
    const panel = $('questPanel');
    if (!q) {
      panel.innerHTML = `<div class="qhead main">メインクエスト</div><div class="qitem done">✓ 救助信号を送信した!</div>
        <div class="qitem">救助シャトルの到着を待とう…</div>`;
      return;
    }
    let html = `<div class="qhead main">メインクエスト</div><div class="qitem">▶ ${q.main}</div>`;
    if (q.subs.length) {
      html += `<div class="qhead sub">目標</div>`;
      for (const s of q.subs) {
        const c = s.count(g);
        const done = s.need > 0 && c >= s.need;
        if (s.unit) html += `<div class="qitem ${done ? 'done' : ''}">・${s.text}: ${c}${s.unit}</div>`;
        else html += `<div class="qitem ${done ? 'done' : ''}">${done ? '✓' : '・'} ${s.text}  ${c} / ${s.need}</div>`;
      }
    }
    panel.innerHTML = html;
  }

  // ---- ダイアログ・トースト ----
  showDialogue(text, sec = 8) {
    $('dialogue').classList.add('show');
    $('dialogueText').textContent = text;
    this.dialogueTimer = sec;
  }

  toast(text, sec = 3.5) {
    const el = $('toast');
    el.textContent = text;
    el.classList.add('show');
    this.toastTimer = sec;
  }

  // ---- 操作プロンプト ----
  setPrompt(text, progress = -1) {
    const el = $('prompt');
    if (!text) { el.classList.remove('show'); return; }
    el.classList.add('show');
    $('promptText').innerHTML = text;
    const bar = $('promptProgress');
    if (progress >= 0) {
      bar.style.display = 'block';
      bar.firstElementChild.style.width = `${progress * 100}%`;
    } else {
      bar.style.display = 'none';
    }
  }

  // ---- クラフトメニュー ----
  toggleCraft(open = !this.craftOpen) {
    this.craftOpen = open;
    $('craftMenu').classList.toggle('show', open);
    if (open) { this.invOpen = false; $('invMenu').classList.remove('show'); this.renderCraft(); }
    this.syncMenuState();
  }

  renderCraft() {
    const g = this.game;
    const list = $('craftList');
    list.innerHTML = '';
    this.craftIndex = Math.min(this.craftIndex, Math.max(0, RECIPES.length - 1));
    RECIPES.forEach((r, i) => {
      const item = ITEMS[r.out];
      const can = Object.entries(r.cost).every(([id, n]) => g.player.has(id, n));
      const row = document.createElement('div');
      row.className = `recipe ${can ? '' : 'disabled'} ${i === this.craftIndex ? 'selected' : ''}`;
      const costText = Object.entries(r.cost)
        .map(([id, n]) => {
          const have = g.player.inventory[id] || 0;
          return `<span class="${have >= n ? 'ok' : 'ng'}">${ITEMS[id].icon}${ITEMS[id].name} ${have}/${n}</span>`;
        }).join(' ');
      row.innerHTML = `<div class="r-main"><span class="r-icon">${item.icon}</span><span class="r-name">${item.name}${r.n > 1 ? ` x${r.n}` : ''}</span></div>
        <div class="r-cost">${costText}</div><div class="r-desc">${item.desc}</div>`;
      row.addEventListener('click', () => {
        this.craftIndex = i;
        this.updateCraftSelection();
        if (can) g.craft(r);
      });
      list.appendChild(row);
    });
  }

  moveCraftSelection(delta) {
    if (!RECIPES.length) return;
    this.craftIndex = (this.craftIndex + delta + RECIPES.length) % RECIPES.length;
    this.updateCraftSelection(true);
  }

  updateCraftSelection(scroll = false) {
    const rows = [...document.querySelectorAll('#craftList .recipe')];
    rows.forEach((row, i) => row.classList.toggle('selected', i === this.craftIndex));
    if (scroll) rows[this.craftIndex]?.scrollIntoView({ block: 'nearest' });
  }

  craftSelected() {
    const recipe = RECIPES[this.craftIndex];
    if (!recipe) return;
    const can = Object.entries(recipe.cost).every(([id, n]) => this.game.player.has(id, n));
    if (!can) {
      this.toast('材料が足りません');
      return;
    }
    this.game.craft(recipe);
    this.craftIndex = Math.min(this.craftIndex, Math.max(0, RECIPES.length - 1));
    this.updateCraftSelection(true);
  }

  // ---- インベントリ ----
  toggleInv(open = !this.invOpen) {
    this.invOpen = open;
    $('invMenu').classList.toggle('show', open);
    if (open) { this.craftOpen = false; $('craftMenu').classList.remove('show'); this.renderInv(); }
    this.syncMenuState();
  }

  syncMenuState() {
    document.body.classList.toggle('menu-open', this.craftOpen || this.invOpen);
  }

  renderInv() {
    const g = this.game;
    const list = $('invList');
    list.innerHTML = '';
    const entries = Object.entries(g.player.inventory);
    if (!entries.length) {
      list.innerHTML = '<div class="inv-empty">なにも持っていない…</div>';
      return;
    }
    for (const [id, n] of entries) {
      const item = ITEMS[id];
      if (!item) continue;
      const row = document.createElement('div');
      row.className = 'inv-item';
      row.innerHTML = `<span class="r-icon">${item.icon}</span><span class="r-name">${item.name}</span><span class="inv-n">x${n}</span><div class="r-desc">${item.desc}</div>`;
      list.appendChild(row);
    }
  }

  // ---- 毎フレーム更新 ----
  update(dt) {
    const g = this.game;
    if (this.dialogueTimer > 0) {
      this.dialogueTimer -= dt;
      if (this.dialogueTimer <= 0) $('dialogue').classList.remove('show');
    }
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) $('toast').classList.remove('show');
    }
    if (this.hotbarHintTimer > 0) {
      this.hotbarHintTimer -= dt;
      if (this.hotbarHintTimer <= 0) $('hotbarHint')?.classList.remove('show');
    }
    this.updateStats();
    this.updateHotbar();
    this.updateQuests();
    this.updateMinimap();
    $('clock').textContent = g.world.clockText();
    $('dayText').textContent = `Day ${g.world.day}`;

    // 夜の警告ヴィネット
    const nightDanger = g.world.isNight() && g.enemies.nearestDist(g.player.pos) < 14;
    $('vignette').classList.toggle('danger', nightDanger || g.player.hp < 30);
  }
}
