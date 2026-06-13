// 効果音・環境音: すべてWebAudioでプロシージャル生成(外部アセット不使用)
export class Sfx {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.ambient = null;
    this.enabled = true;
  }

  init() {
    if (this.ctx) return;
    this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startAmbient();
  }

  // 風の環境音(フィルタ付きノイズ)
  startAmbient() {
    const ctx = this.ctx;
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.05;
    src.connect(filter).connect(g).connect(this.master);
    src.start();
    this.windGain = g;
    this.windFilter = filter;

    // ゆらぎLFO
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 120;
    lfo.connect(lfoG).connect(filter.frequency);
    lfo.start();
  }

  setNight(isNight) {
    if (!this.ctx) return;
    // 夜は風を弱く低く
    this.windGain.gain.setTargetAtTime(isNight ? 0.03 : 0.055, this.ctx.currentTime, 2);
    this.windFilter.frequency.setTargetAtTime(isNight ? 260 : 420, this.ctx.currentTime, 2);
  }

  tone({ freq = 440, freqEnd, dur = 0.15, type = 'sine', vol = 0.3, delay = 0 }) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  noise({ dur = 0.1, vol = 0.2, freq = 1200, type = 'bandpass', delay = 0 }) {
    if (!this.ctx || !this.enabled) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const len = Math.ceil(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t0);
  }

  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'step':
        this.noise({ dur: 0.07, vol: 0.08, freq: 700, type: 'lowpass' });
        break;
      case 'jump':
        this.tone({ freq: 300, freqEnd: 520, dur: 0.18, type: 'triangle', vol: 0.15 });
        break;
      case 'swing':
        this.noise({ dur: 0.12, vol: 0.12, freq: 2000 });
        break;
      case 'hit':
        this.noise({ dur: 0.08, vol: 0.25, freq: 900 });
        this.tone({ freq: 180, freqEnd: 90, dur: 0.1, type: 'square', vol: 0.1 });
        break;
      case 'pickup':
        this.tone({ freq: 660, dur: 0.08, type: 'sine', vol: 0.2 });
        this.tone({ freq: 990, dur: 0.12, type: 'sine', vol: 0.2, delay: 0.07 });
        break;
      case 'craft':
        this.tone({ freq: 520, dur: 0.1, type: 'triangle', vol: 0.2 });
        this.tone({ freq: 780, dur: 0.1, type: 'triangle', vol: 0.2, delay: 0.1 });
        this.tone({ freq: 1040, dur: 0.18, type: 'triangle', vol: 0.2, delay: 0.2 });
        break;
      case 'eat':
        this.noise({ dur: 0.1, vol: 0.15, freq: 500, type: 'lowpass' });
        this.noise({ dur: 0.1, vol: 0.15, freq: 600, type: 'lowpass', delay: 0.15 });
        break;
      case 'scan':
        this.tone({ freq: 880, freqEnd: 1760, dur: 0.5, type: 'sine', vol: 0.18 });
        this.tone({ freq: 1760, dur: 0.15, type: 'sine', vol: 0.12, delay: 0.5 });
        break;
      case 'quest':
        this.tone({ freq: 523, dur: 0.12, type: 'triangle', vol: 0.25 });
        this.tone({ freq: 659, dur: 0.12, type: 'triangle', vol: 0.25, delay: 0.12 });
        this.tone({ freq: 784, dur: 0.25, type: 'triangle', vol: 0.25, delay: 0.24 });
        break;
      case 'levelup':
        [523, 659, 784, 1047].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.18, type: 'square', vol: 0.1, delay: i * 0.09 }));
        break;
      case 'hitDrone':
        this.noise({ dur: 0.1, vol: 0.3, freq: 1500 });
        this.tone({ freq: 240, freqEnd: 120, dur: 0.12, type: 'sawtooth', vol: 0.12 });
        break;
      case 'droneDie':
        this.noise({ dur: 0.35, vol: 0.3, freq: 800, type: 'lowpass' });
        this.tone({ freq: 400, freqEnd: 60, dur: 0.4, type: 'sawtooth', vol: 0.15 });
        break;
      case 'droneSpawn':
        this.tone({ freq: 140, freqEnd: 220, dur: 0.6, type: 'sawtooth', vol: 0.08 });
        break;
      case 'playerHurt':
        this.tone({ freq: 220, freqEnd: 110, dur: 0.2, type: 'square', vol: 0.2 });
        break;
      case 'place':
        this.noise({ dur: 0.15, vol: 0.2, freq: 400, type: 'lowpass' });
        this.tone({ freq: 330, dur: 0.12, type: 'triangle', vol: 0.15, delay: 0.05 });
        break;
      case 'victory':
        [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) =>
          this.tone({ freq: f, dur: i === 6 ? 0.6 : 0.16, type: 'triangle', vol: 0.22, delay: i * 0.16 }));
        break;
      case 'death':
        [392, 330, 262, 196].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.3, type: 'triangle', vol: 0.18, delay: i * 0.25 }));
        break;
      case 'nyabit':
        this.tone({ freq: 1100, dur: 0.07, type: 'sine', vol: 0.15 });
        this.tone({ freq: 1400, dur: 0.09, type: 'sine', vol: 0.15, delay: 0.08 });
        break;
    }
  }
}
