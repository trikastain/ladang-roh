(() => {
  "use strict";

  // =====================================================================
  // LADANG ROH — platformer farming sim wuxia
  // HTML5 Canvas + vanilla JS. Player sprites CC0 (SpriteCanvas),
  // background CC0 (Wikimedia Commons), audio from sfxbrew.
  // =====================================================================

  const W = 960, H = 540;
  const GROUND_Y = 430;
  const WORLD_W = 3800;
  const CAVE_X0 = 2700, CAVE_X1 = 3700;
  const GOAL = 600;
  const SEAL_DEFS = [
    { x: 395, y: 228, size: 88, glyph: "leaf", type: "grass", need: 3, label: "Rumput Pedang" },
    { x: 655, y: 228, size: 88, glyph: "coin", type: "lotus", need: 3, label: "Teratai Roh" },
    { x: 915, y: 228, size: 88, glyph: "flame", type: "gourd", need: 3, label: "Buah Sembilan" },
  ];
  const SEAL_NUM = ["I", "II", "III"];
  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  const fmt = (n) => Math.floor(n).toLocaleString("id-ID");
  const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
  const smooth = (t) => t * t * (3 - 2 * t);

  // ------------------------------------------------------------------ assets
  const SHEETS = {
    pIdle:   ["sprites/player/swordsman-idle", 0.62],
    pRun:    ["sprites/player/swordsman-run", 0.62],
    pJump:   ["sprites/player/swordsman-jump", 0.62],
    pAttack: ["sprites/player/swordsman-attack", 0.62],
    pHurt:   ["sprites/player/swordsman-hurt", 0.62],
    pDeath:  ["sprites/player/swordsman-death", 0.62],
  };

  const sheetCache = {};
  const sheetPromise = (key) => {
    if (sheetCache[key]) return sheetCache[key];
    const [path, scale] = SHEETS[key];
    const img = new Image();
    img.src = "assets/" + path + ".png";
    const pr = fetch("assets/" + path + ".json")
      .then((r) => r.json())
      .then((data) => {
        const frames = Object.keys(data.frames).map((k) => {
          const f = data.frames[k].frame;
          return { x: f.x, y: f.y, w: f.w, h: f.h };
        });
        const p = data.frames[Object.keys(data.frames)[0]].pivot || { x: 0.5, y: 1 };
        return {
          key, img, frames, scale,
          pivot: { x: p.x * frames[0].w, y: p.y * frames[0].h },
        };
      });
    const full = pr.then((s) => { img.decode?.().catch(() => {}); return s; });
    sheetCache[key] = full;
    return full;
  };

  const BG = new Image();
  BG.src = "assets/img/bg.jpg";

  const sheetsReady = Promise.all(Object.keys(SHEETS).map(sheetPromise)).then(() => BG.decode?.().catch(() => {}));

  // ------------------------------------------------------------------ audio
  const Audio = {
    ctx: null, master: null, sfxGain: null, musicGain: null, ready: false,
    buffers: {}, music: null, musicGainNode: null, muted: false,
    volumes: { music: 0.42, sfx: 0.85 },
    files: {
      jump: "assets/audio/jump.mp3", land: "assets/audio/land.mp3", hit: "assets/audio/hit.mp3",
      pickup: "assets/audio/pickup.mp3", energy: "assets/audio/energy.mp3", ui: "assets/audio/ui.mp3",
      bell: "assets/audio/bell.mp3", gong: "assets/audio/gong.mp3", clear: "assets/audio/stageclear.mp3",
      step: ["assets/audio/step-01.mp3", "assets/audio/step-02.mp3", "assets/audio/step-03.mp3", "assets/audio/step-04.mp3"],
      water: "assets/audio/energy.mp3", hoe: "assets/audio/land.mp3", plant: "assets/audio/pickup.mp3",
      harvest: "assets/audio/pickup.mp3", buy: "assets/audio/ui.mp3", seal: "assets/audio/gong.mp3",
    },
    init() {
      if (this.ctx) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.volumes.sfx;
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0;
      this.musicGain.connect(this.master);
      this.ready = true;
    },
    async load() {
      this.init();
      const entries = Object.entries(this.files);
      const list = [];
      for (const [name, src] of entries) {
        (Array.isArray(src) ? src : [src]).forEach((s) => list.push([name, s]));
      }
      await Promise.all(list.map(async ([name, src]) => {
        try {
          const res = await fetch(src);
          if (!res.ok) throw new Error("http " + res.status);
          const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
          if (!this.buffers[name]) this.buffers[name] = [];
          this.buffers[name].push(buf);
        } catch (e) { /* missing track: silent degrade */ }
      }));
      try {
        const res = await fetch("assets/audio/music_main.mp3");
        const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
        this.music = buf;
      } catch (e) {}
      this.applyVolumes();
      if (this.music) this.playMusic();
    },
    applyVolumes() {
      if (!this.ctx) return;
      const m = parseFloat(localStorage.getItem("lr-music") || "0.42");
      const s = parseFloat(localStorage.getItem("lr-sfx") || "0.85");
      this.volumes.music = isNaN(m) ? 0.42 : m;
      this.volumes.sfx = isNaN(s) ? 0.85 : s;
      this.muted = localStorage.getItem("lr-muted") === "1";
      this.musicGain.gain.setTargetAtTime(this.muted ? 0 : this.volumes.music, this.ctx.currentTime, 0.3);
      this.sfxGain.gain.setTargetAtTime(this.muted ? 0 : this.volumes.sfx, this.ctx.currentTime, 0.05);
    },
    playMusic() {
      if (!this.ctx || !this.music) return;
      if (this.musicSource) { try { this.musicSource.stop(); } catch (e) {} }
      const src = this.ctx.createBufferSource();
      src.buffer = this.music;
      src.loop = true;
      src.connect(this.musicGain);
      src.start(0);
      this.musicSource = src;
    },
    sfx(name, vol = 1, rate = 1) {
      if (!this.ready || !this.ctx || this.muted) return;
      const pool = this.buffers[name];
      if (!pool || !pool.length) return;
      const src = this.ctx.createBufferSource();
      src.buffer = pick(pool);
      src.playbackRate.value = rate;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(g); g.connect(this.sfxGain);
      src.start(0);
    },
    resume() {
      if (this.ctx && this.ctx.state === "suspended") this.ctx.resume();
    },
    toggleMute() {
      this.muted = !this.muted;
      localStorage.setItem("lr-muted", this.muted ? "1" : "0");
      if (this.ctx) this.applyVolumes();
      return this.muted;
    },
  };

  // ------------------------------------------------------------------ state
  const SAVE_KEY = "ladang-roh-save";
  const defaultSave = () => ({ stones: 0, stock: { grass: 6, lotus: 2, gourd: 0, jade: 0 }, harvested: 0, best: 0, counts: { grass: 0, lotus: 0, gourd: 0, jade: 0 }, seals: [false, false, false], upgrades: {}, herbSeen: {} });
  let save = loadSave();

  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return defaultSave();
      const s = JSON.parse(raw);
      return {
        stones: s.stones || 0,
        stock: Object.assign({ grass: 6, lotus: 2, gourd: 0, jade: 0 }, s.stock || {}),
        harvested: s.harvested || 0,
        best: s.best || 0,
        upgrades: s.upgrades || {},
        herbSeen: s.herbSeen || {},
        counts: Object.assign({ grass: 0, lotus: 0, gourd: 0, jade: 0 }, s.counts || {}),
        seals: Array.isArray(s.seals) ? s.seals.slice(0, 3).concat([false, false, false]).slice(0, 3) : [false, false, false],
      };
    } catch (e) { return defaultSave(); }
  }
  const persist = () => {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  };

  const SEASONS = [
    { key: "semi", name: "Semi", color: "#a8d977", length: 120 },
    { key: "panen", name: "Panen", color: "#f0c86a", length: 120 },
    { key: "gugur", name: "Gugur", color: "#e8a05a", length: 120 },
    { key: "dingin", name: "Dingin", color: "#9ad8e8", length: 120 },
  ];

  const cropIcon = (kind, c1, c2) => {
    const svg = (inner) => `<svg viewBox="0 0 24 24">${inner}</svg>`;
    switch (kind) {
      case "flower":
        return svg(`<circle cx="12" cy="12" r="2.2" fill="${c2}" stroke="none"/><g fill="${c1}"><circle cx="12" cy="4.8" r="3.1"/><circle cx="18.3" cy="8.4" r="3.1"/><circle cx="15.6" cy="17.6" r="3.1"/><circle cx="8.4" cy="17.6" r="3.1"/><circle cx="5.7" cy="8.4" r="3.1"/></g>`);
      case "fruit":
        return svg(`<path d="M12 21V8" stroke="${c2}" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="14" r="6.2" fill="${c1}" stroke="none"/><path d="M12 8.2c-3-3-6.2-1.8-6.2 1.2 3.2 0 5.4-1.4 6.2-2.4z" fill="${c2}" stroke="none"/>`);
      case "grain":
        return svg(`<path d="M12 21V6" stroke="${c2}" stroke-width="2" stroke-linecap="round"/><path d="M12 8c-4.2-1.2-6.4 1-6.4 4.4 4.2 0 6.4-2.2 6.4-4.4zM12 12.4c-4.2-1.2-6.4 1-6.4 4.4 4.2 0 6.4-2.2 6.4-4.4zM12 16.8c-4.2-1.2-6.4 1-6.4 4.4 4.2 0 6.4-2.2 6.4-4.4z" fill="${c1}" stroke="none"/>`);
      case "root":
        return svg(`<path d="M12 21V8" stroke="${c2}" stroke-width="2" stroke-linecap="round"/><path d="M12 8c-5.2 0-8.4 4.4-6.2 8.6 3.1 0 5.2-2.2 6.2-5.2 1 3 3.1 5.2 6.2 5.2 2.2-4.2-1-8.6-6.2-8.6z" fill="${c1}" stroke="none"/>`);
      case "herb":
        return svg(`<path d="M8 21V9M12 21V5M16 21V10" stroke="${c2}" stroke-width="2" stroke-linecap="round"/><path d="M8 9c-3.2-1.2-4.4-3.4-3.2-5.6 3.2 0 4.4 2.4 3.2 5.6zM12 6.5c-3.2-1.2-4.4-3.4-3.2-5.6 3.2 0 4.4 2.4 3.2 5.6zM16 9c-3.2-1.2-4.4-3.4-3.2-5.6 3.2 0 4.4 2.4 3.2 5.6z" fill="${c1}" stroke="none"/>`);
      case "mushroom":
        return svg(`<path d="M12 21v-4" stroke="${c2}" stroke-width="2" stroke-linecap="round"/><path d="M5.5 15c0-4.4 3-7.6 6.5-7.6s6.5 3.2 6.5 7.6c-3.2 2.2-6.5 2.2-6.5 0-3 2.2-6.5 2.2-6.5 0z" fill="${c1}" stroke="none"/><circle cx="9.6" cy="12.6" r="1.3" fill="#fff" stroke="none"/><circle cx="14.2" cy="14.8" r="1" fill="#fff" stroke="none"/>`);
      default:
        return svg(`<path d="M12 21V8" stroke="${c2}" stroke-width="2" stroke-linecap="round"/><path d="M12 11c-4 0-6-3-5-6 4 0 6 3 5 6zM12 15c-4 0-6-3-5-6 4 0 6 3 5 6z" fill="${c1}" stroke="none"/>`);
    }
  };

  const CROPS = {
    grass: {
      name: "Rumput Pedang", short: "Pedang", price: 70, time: 18, value: 55,
      desc: "Daun runcing pucat untuk seni menyabit.",
      ink: "#a8c977", leaf: "#7f9f55", glow: "#e6f0b0",
      season: 0, shape: "blades",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 21V8M12 11c-4.5 0-7-3.5-7-8 4.5 0 7 3 7 8zM12 9c4.5 0 7-3.5 7-8-4.5 0-7 3-7 8z"/></svg>',
    },
    lotus: {
      name: "Teratai Roh", short: "Teratai", price: 170, time: 34, value: 160,
      desc: "Teras roh yang mekar di genangan air.",
      ink: "#e7a7c4", leaf: "#8f7fb0", glow: "#bfe8ff",
      season: 1, shape: "water",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 21c-5.5-3.8-7.5-9-4.5-13.5C11 12 12 15 12 17c0-2 1-5 4.5-9.5C19.5 8 22 13.2 16 18c-3 2.2-6.6 2-9 .5z"/><circle cx="12" cy="17" r="1.2" fill="currentColor" stroke="none"/></svg>',
    },
    gourd: {
      name: "Buah Sembilan", short: "Sembilan", price: 320, time: 52, value: 330,
      desc: "Laji beruang sembilan buah kecil.",
      ink: "#9fc9a0", leaf: "#5f8f63", glow: "#d9ffd9",
      season: 2, shape: "vine",
      icon: '<svg viewBox="0 0 24 24"><path d="M12 3c-4 0-7 3.4-7 8 0 4.6 3 8 7 8s7-3.4 7-8c0-4.6-3-8-7-8z"/><path d="M12 3c0-2 1-3.2 3-3.8"/><path d="M16.2 6.2c2 .4 3.2 1.9 3.3 3.8-1.9.1-3.1-1-3.3-2.6z"/></svg>',
    },
    jade: {
      name: "Melati Kendi", short: "Melati", price: 520, time: 78, value: 620,
      desc: "Memar purba yang mekar di bawah meterai.",
      ink: "#b9e3c6", leaf: "#4f8f6a", glow: "#d8fff0",
      season: 3, shape: "jasmine",
      icon: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="4.8" r="2.7"/><circle cx="19.2" cy="8.4" r="2.7"/><circle cx="16.2" cy="17.2" r="2.7"/><circle cx="7.8" cy="17.2" r="2.7"/><circle cx="4.8" cy="8.4" r="2.7"/></svg>',
    },

    bawang: {
      name: "Bawang Abi", short: "Abi", price: 90, time: 14, value: 80,
      desc: "Bawang roh bertunas putih untuk bumbu penyembuhan.",
      ink: "#d8c48a", leaf: "#7f9f55", glow: "#f2e6b8",
      icon: cropIcon("root", "#c9b48a", "#7f9f55"),
      season: 0, shape: "root", height: 26,
    },
    teh: {
      name: "Teh Roh", short: "Teh", price: 120, time: 22, value: 110,
      desc: "Teh daun hijau yang menyedot energi siapa yang meminumnya.",
      ink: "#a8d9a0", leaf: "#5f9a63", glow: "#e6ffd0",
      icon: cropIcon("herb", "#5f9a63", "#a8d9a0"),
      season: 0, shape: "herb", height: 34,
    },
    mawar: {
      name: "Mawar Awan", short: "Awan", price: 180, time: 30, value: 160,
      desc: "Mawar pucat yang mekar di bawah awan pegangan.",
      ink: "#f2d6e0", leaf: "#8a7f9f", glow: "#ffd9e8",
      icon: cropIcon("flower", "#f2c6d6", "#f7e3ea"),
      season: 0, shape: "flower", height: 40, petal: "#f2c6d6",
    },
    jamur: {
      name: "Jamur Sinar", short: "Sinar", price: 150, time: 26, value: 140,
      desc: "Jamur biru yang memancar cahaya di lembah senja.",
      ink: "#9fe8ff", leaf: "#6f7f8f", glow: "#cfefff",
      icon: cropIcon("mushroom", "#7fa8c9", "#cfefff"),
      season: 0, shape: "mushroom", height: 34, cap: "#7fa8c9",
    },
    jagung: {
      name: "Jagung Peri", short: "Peri", price: 220, time: 34, value: 210,
      desc: "Tujuh mata jagung bersegar yang manisnya seperti bintang.",
      ink: "#e8d98a", leaf: "#6f8f4a", glow: "#fff2b0",
      icon: cropIcon("grain", "#f0d878", "#6f8f4a"),
      season: 1, shape: "grain", height: 46, grain: "#f0d878",
    },
    semangka: {
      name: "Semangka Mas", short: "Mas", price: 260, time: 42, value: 260,
      desc: "Semangka raksasa dengan daging merah bercahaya.",
      ink: "#7cc46a", leaf: "#5f8f4a", glow: "#e6ffcf",
      icon: cropIcon("fruit", "#e85a6a", "#5f8f4a"),
      season: 1, shape: "fruit", height: 48, fruit: "#e85a6a",
    },
    tomat: {
      name: "Tomat Perak", short: "Perak", price: 160, time: 20, value: 150,
      desc: "Tomat berbentuk daun yang berkuas di saat senja.",
      ink: "#d8d8e8", leaf: "#6f8f4a", glow: "#e8e8ff",
      icon: cropIcon("fruit", "#c8c8e8", "#6f8f4a"),
      season: 1, shape: "fruit", height: 30, fruit: "#c8c8e8",
    },
    melatiPanas: {
      name: "Melati Panas", short: "Panas", price: 240, time: 36, value: 230,
      desc: "Melati semerbak yang tumbuh di bawah terik matahari.",
      ink: "#ffd9e8", leaf: "#8f6f8f", glow: "#ffd0e0",
      icon: cropIcon("flower", "#f7a8c0", "#ffd9e8"),
      season: 1, shape: "flower", height: 44, petal: "#f7a8c0",
    },
    padi: {
      name: "Padi Emas", short: "Emas", price: 300, time: 48, value: 300,
      desc: "Balung padi berbutir emas yang dipanen saat gugur.",
      ink: "#e8d08a", leaf: "#8a8a4a", glow: "#fff2b0",
      icon: cropIcon("grain", "#e8c86a", "#8a8a4a"),
      season: 2, shape: "grain", height: 52, grain: "#e8c86a",
    },
    pinang: {
      name: "Pinang Manis", short: "Manis", price: 280, time: 44, value: 280,
      desc: "Tangan pinang berbuah manis dengan biji keemasan.",
      ink: "#d8c88a", leaf: "#5f8f63", glow: "#f0e0b0",
      icon: cropIcon("fruit", "#d8a85a", "#5f8f63"),
      season: 2, shape: "fruit", height: 50, fruit: "#d8a85a",
    },
    cengkeh: {
      name: "Cengkeh", short: "Cengkeh", price: 250, time: 38, value: 240,
      desc: "Kuncup bunga keras yang meneduh harumnya.",
      ink: "#c8b08a", leaf: "#6f5f4f", glow: "#e8d8b8",
      icon: cropIcon("flower", "#b88a5a", "#e8d8b8"),
      season: 2, shape: "flower", height: 42, petal: "#b88a5a",
    },
    kamboja: {
      name: "Kamboja Gugur", short: "Gugur", price: 220, time: 32, value: 220,
      desc: "Kamboja merah yang mekar menjelang musim berubah.",
      ink: "#e89aa8", leaf: "#7f5f6f", glow: "#ffc8d0",
      icon: cropIcon("flower", "#d86a8a", "#e89aa8"),
      season: 2, shape: "flower", height: 40, petal: "#d86a8a",
    },
    terong: {
      name: "Terong Beku", short: "Beku", price: 260, time: 36, value: 260,
      desc: "Terong ungu yang tumbuh di bawah sinar bulan.",
      ink: "#9a8ad8", leaf: "#5f6f8f", glow: "#d8c8ff",
      icon: cropIcon("fruit", "#7a5ab8", "#5f6f8f"),
      season: 3, shape: "fruit", height: 42, fruit: "#7a5ab8",
    },
    kopi: {
      name: "Kopi Salju", short: "Salju", price: 290, time: 40, value: 280,
      desc: "Biji kopi putih seperti salju yang menyimpan panas.",
      ink: "#d8d8c8", leaf: "#6f8f6a", glow: "#f0f0e0",
      icon: cropIcon("fruit", "#e8e8d8", "#6f8f6a"),
      season: 3, shape: "fruit", height: 40, fruit: "#e8e8d8",
    },
    ganggang: {
      name: "Ganggang Salju", short: "Biru", price: 220, time: 30, value: 220,
      desc: "Ganggang biru yang tumbuh di danau membeku.",
      ink: "#8ad8e8", leaf: "#5f8f9f", glow: "#c8f0ff",
      icon: cropIcon("herb", "#5f8f9f", "#8ad8e8"),
      season: 3, shape: "herb", height: 36,
    },
    mutiara: {
      name: "Mutiara Salju", short: "Mutiara", price: 320, time: 34, value: 300,
      desc: "Bunga berbiji mutiara yang mekar saat salju turun.",
      ink: "#e8f0ff", leaf: "#8f9faf", glow: "#ffffff",
      icon: cropIcon("flower", "#d8e8ff", "#ffffff"),
      season: 3, shape: "flower", height: 42, petal: "#d8e8ff",
    },

    jahe: { name: "Jahe Roh", short: "Jahe", price: 110, time: 20, value: 115, herbal: true,
      desc: "Rimpang hangat yang dipercaya tradisional untuk menghangatkan badan.",
      ink: "#f0c98a", leaf: "#7f9f55", glow: "#ffe2b0", season: 0, shape: "root", height: 30,
      icon: cropIcon("root", "#e0b070", "#7f9f55") },
    kunyit: { name: "Kunyit Giok", short: "Kunyit", price: 130, time: 24, value: 135, herbal: true,
      desc: "Kunyit kuning cerah; bumbu dapur dan bahan jamu tradisional.",
      ink: "#f5c542", leaf: "#6f9a3f", glow: "#fff0a0", season: 0, shape: "root", height: 28,
      icon: cropIcon("root", "#f0b030", "#6f9a3f") },
    kumis: { name: "Kumis Kucing", short: "Kumis", price: 100, time: 18, value: 105, herbal: true,
      desc: "Bunga ungu di sepanjang ruas batang; diseduh sebagai teh herbal tradisional.",
      ink: "#c9a0e8", leaf: "#5f8f4a", glow: "#e8d8ff", season: 0, shape: "herb", height: 46,
      icon: cropIcon("herb", "#6f9a5f", "#c9a0e8") },
    temulawak: { name: "Temulawak Emas", short: "Temulawak", price: 180, time: 30, value: 185, herbal: true,
      desc: "Rimpang kuning-jingga yang sering menjadi bahan jamu tradisional.",
      ink: "#f2b84b", leaf: "#8a9a3f", glow: "#ffe49a", season: 1, shape: "root", height: 32,
      icon: cropIcon("root", "#f2a830", "#8a9a3f") },
    sereh: { name: "Sereh Angin", short: "Sereh", price: 150, time: 26, value: 150, herbal: true,
      desc: "Batang wangi untuk minuman hangat dan bumbu masakan.",
      ink: "#c8e08a", leaf: "#7fa84a", glow: "#f0ffc0", season: 1, shape: "herb", height: 56,
      icon: cropIcon("herb", "#7fa84a", "#c8e08a") },
    pegagan: { name: "Pegagan Hijau", short: "Pegagan", price: 170, time: 28, value: 175, herbal: true,
      desc: "Herba kecil yang merambat rapat di tanah lembap.",
      ink: "#9ee0a0", leaf: "#4f9a5f", glow: "#d0ffd8", season: 1, shape: "herb", height: 22,
      icon: cropIcon("herb", "#4f9a5f", "#9ee0a0") },
    kencur: { name: "Kencur Kabut", short: "Kencur", price: 200, time: 34, value: 210, herbal: true,
      desc: "Rimpang kecil beraroma tajam, sering dipakai dalam jamu.",
      ink: "#e8d8b0", leaf: "#8f9f5a", glow: "#fff4d0", season: 2, shape: "root", height: 26,
      icon: cropIcon("root", "#d8c08a", "#8f9f5a") },
    sambiloto: { name: "Sambiloto Pahit", short: "Sambiloto", price: 260, time: 40, value: 270, herbal: true,
      desc: "Daun sangat pahit yang dipercaya tradisional dalam berbagai ramuan.",
      ink: "#a8d86a", leaf: "#5f8f3a", glow: "#e0ffb0", season: 2, shape: "herb", height: 44,
      icon: cropIcon("herb", "#5f8f3a", "#a8d86a") },
    lengkuas: { name: "Lengkuas Api", short: "Lengkuas", price: 230, time: 36, value: 240, herbal: true,
      desc: "Rimpang pucat beraroma pedas; bumbu rendang dan ramuan tradisional.",
      ink: "#f0d0b0", leaf: "#6f8f4f", glow: "#ffe8d0", season: 2, shape: "root", height: 30,
      icon: cropIcon("root", "#e8c0a0", "#6f8f4f") },
    brotowali: { name: "Brotowali Biru", short: "Brotowali", price: 280, time: 44, value: 300, herbal: true,
      desc: "Batang pahit kebiruan yang dipakai dalam ramuan tradisional.",
      ink: "#8ac8f0", leaf: "#4f7f9f", glow: "#c8ecff", season: 3, shape: "herb", height: 50,
      icon: cropIcon("herb", "#4f7f9f", "#8ac8f0") },
    meniran: { name: "Meniran Salju", short: "Meniran", price: 240, time: 36, value: 250, herbal: true,
      desc: "Herba kecil yang tumbuh rapat; dikenal dalam ramuan tradisional.",
      ink: "#e0f0e8", leaf: "#6f9f8a", glow: "#f4fff8", season: 3, shape: "herb", height: 26,
      icon: cropIcon("herb", "#6f9f8a", "#e0f0e8") },
    sirih: { name: "Sirih Embun", short: "Sirih", price: 260, time: 38, value: 280, herbal: true,
      desc: "Daun berbentuk jantung yang lazim dalam tradisi sirih nusantara.",
      ink: "#b8e0a0", leaf: "#4f8a4f", glow: "#e0ffd0", season: 3, shape: "herb", height: 40,
      icon: cropIcon("herb", "#4f8a4f", "#b8e0a0") },

    jamurLentera: { name: "Jamur Lentera Giok", short: "Lentera", price: 120, time: 22, value: 125, cave: true,
      desc: "Tudung hijau giok yang memancarkan cahaya lembut di kegelapan gua.",
      ink: "#9ff0c0", leaf: "#5f9f7f", glow: "#c8ffe4", cap: "#5fbf8f", shape: "mushroom", height: 34,
      icon: cropIcon("mushroom", "#5fbf8f", "#c8ffe4") },
    jamurApi: { name: "Jamur Api Abadi", short: "Api", price: 150, time: 26, value: 150, cave: true,
      desc: "Jamur merah menyala yang hangat disentuh, konon tak pernah padam.",
      ink: "#ff9a6a", leaf: "#a04a3a", glow: "#ffd0a0", cap: "#e0553a", shape: "mushroom", height: 40,
      icon: cropIcon("mushroom", "#e0553a", "#ffd0a0") },
    jamurBulan: { name: "Jamur Bulan Sabit", short: "Bulan", price: 170, time: 30, value: 175, cave: true,
      desc: "Tudung pucat melengkung seperti bulan sabit; tumbuh saat malam.",
      ink: "#eef4ff", leaf: "#8f9fb8", glow: "#ffffff", cap: "#dfe9ff", shape: "mushroom", height: 36,
      icon: cropIcon("mushroom", "#dfe9ff", "#8f9fb8") },
    jamurKabut: { name: "Jamur Kabut Hitam", short: "Kabut", price: 210, time: 34, value: 210, cave: true,
      desc: "Jamur ungu gelap yang menyerap kabut sekitarnya.",
      ink: "#b08ad8", leaf: "#4a3a6a", glow: "#d8b8ff", cap: "#5a3f8a", shape: "mushroom", height: 44,
      icon: cropIcon("mushroom", "#5a3f8a", "#b08ad8") },
    jamurNaga: { name: "Jamur Naga Pasir", short: "Naga", price: 240, time: 38, value: 250, cave: true,
      desc: "Tudung cokelat berpasir yang dipercaya memberi kekuatan naga bumi.",
      ink: "#e0c08a", leaf: "#7a5a3a", glow: "#f5deb0", cap: "#b58a52", shape: "mushroom", height: 46,
      icon: cropIcon("mushroom", "#b58a52", "#e0c08a") },
    jamurEmbun: { name: "Jamur Embun Biru", short: "Embun", price: 260, time: 40, value: 270, cave: true,
      desc: "Tetesan embun biru yang jatuh dari tudungnya tiap pagi.",
      ink: "#8ad8ff", leaf: "#3f7aa0", glow: "#c8f0ff", cap: "#3f9fd8", shape: "mushroom", height: 42,
      icon: cropIcon("mushroom", "#3f9fd8", "#8ad8ff") },
    jamurUlar: { name: "Jamur Ular Emas", short: "Ular", price: 300, time: 44, value: 310, cave: true,
      desc: "Tudung kuning keemasan berbintik; diburu para pemurni tenaga dalam.",
      ink: "#ffd86a", leaf: "#9a7a2a", glow: "#fff0a0", cap: "#e8b82a", shape: "mushroom", height: 48,
      icon: cropIcon("mushroom", "#e8b82a", "#ffd86a") },
    jamurTapak: { name: "Jamur Tapak Iblis", short: "Tapak", price: 340, time: 48, value: 360, cave: true,
      desc: "Tudung merah tua bergaris hitam; sangat beracun bila dimakan mentah.",
      ink: "#c0405a", leaf: "#5a1f2a", glow: "#ff9aa8", cap: "#8a1f2f", shape: "mushroom", height: 50,
      icon: cropIcon("mushroom", "#8a1f2f", "#c0405a") },
    jamurSalju: { name: "Jamur Salju Gua", short: "Salju", price: 380, time: 52, value: 400, cave: true,
      desc: "Jamur putih berkilau seperti salju yang tak pernah mencair di dalam gua.",
      ink: "#ffffff", leaf: "#a8b8c8", glow: "#f0f8ff", cap: "#f4f8ff", shape: "mushroom", height: 46,
      icon: cropIcon("mushroom", "#f4f8ff", "#a8b8c8") },
    jamurTujuh: { name: "Jamur Tujuh Bintang", short: "Bintang", price: 420, time: 60, value: 440, cave: true,
      desc: "Jamur berbintik tujuh; kabarnya hanya tumbuh di tempat yang paling gelap.",
      ink: "#ffe0a0", leaf: "#6a4a7a", glow: "#fff4c8", cap: "#c04a7a", shape: "mushroom", height: 54,
      icon: cropIcon("mushroom", "#c04a7a", "#ffe0a0") },
  };
  const TOOL_HOE = 1, TOOL_WATER = 2, TOOL_HARVEST = 101, TOOL_FERT = 100;
  const BASE_SEED_KEYS = ["grass", "lotus", "gourd", "jade", "bawang", "teh", "mawar", "jamur", "jagung", "semangka", "tomat", "melatiPanas", "padi", "pinang", "cengkeh", "kamboja", "terong", "kopi", "ganggang", "mutiara"];
  const HERBAL_KEYS = ["jahe", "kunyit", "kumis", "temulawak", "sereh", "pegagan", "kencur", "sambiloto", "lengkuas", "brotowali", "meniran", "sirih"];
  const CAVE_KEYS = ["jamurLentera", "jamurApi", "jamurBulan", "jamurKabut", "jamurNaga", "jamurEmbun", "jamurUlar", "jamurTapak", "jamurSalju", "jamurTujuh"];
  const SEED_KEYS = [...BASE_SEED_KEYS, ...HERBAL_KEYS, ...CAVE_KEYS];
  // Pupuk: mempercepat tumbuh (speed) dan menambah hasil (yield). Satu pupuk per tanaman.
  const FERT = {
    kompos:  { name: "Kompos Daun",        price: 60,  speed: 0.25, yield: 0,    color: "#8a6a3a", desc: "Pupuk dasar. Tanaman tumbuh 25% lebih cepat." },
    kandang: { name: "Pupuk Kandang",      price: 110, speed: 0.15, yield: 0.10, color: "#9a7a4a", desc: "Tumbuh 15% lebih cepat, hasil +10%." },
    npk:     { name: "NPK Super",          price: 180, speed: 0.5,  yield: 0,    color: "#c8b060", desc: "Pupuk kimia kuat. Tumbuh 50% lebih cepat." },
    herbal:  { name: "Kompos Herbal",      price: 200, speed: 0.3,  yield: 0.25, color: "#6fb36a", desc: "Dari ampas herbal. Tumbuh 30% cepat, hasil +25%." },
    roh:     { name: "Pupuk Bioaktif Roh", price: 420, speed: 0.6,  yield: 0.4,  color: "#9fe8ff", desc: "Sari roh pegunungan. Tumbuh 60% cepat, hasil +40%." },
  };
  const FERT_KEYS = Object.keys(FERT);
  const RACUN = { name: "Racun Hama", price: 40, desc: "Membunuh semua hama di ladang. Tekan X saat bermain." };
  // Peningkatan permanen: sekali beli, berlaku di semua permainan.
  const UPGRADES = {
    gayung:    { name: "Gayung Roh",         price: 400, desc: "Menyiram 3 petak sekaligus." },
    orang:     { name: "Orang-orangan Sawah", price: 350, desc: "Hama datang setengah lebih jarang." },
    lumbung:   { name: "Lumbung Roh",        price: 500, desc: "Hasil panen Batu Roh +15%." },
    sprinkler: { name: "Penyiram Otomatis",  price: 900, desc: "Semua tanaman tersiram otomatis tiap 25 detik." },
  };

  // ------------------------------------------------------------------ level
  const pit = { x: 1180, w: 110 };
  const groundSegments = [
    { x: 0, w: pit.x, y: GROUND_Y },
    { x: pit.x + pit.w, y: GROUND_Y, w: WORLD_W - (pit.x + pit.w) },
  ];
  const terraces = [
    { x: 1320, w: 400, y: 360 },   // top surface y
    { x: 1800, w: 340, y: 300 },
  ];
  const platforms = terraces.map((t) => ({ x: t.x, y: t.y, w: t.w, h: 60 }));

  const plots = [];
  const addPlot = (x, surface, w, row) => {
    plots.push({
      x, w, surface, row, soil: "grass", crop: null, seedTimer: 0,
      anim: 0, wateredFlash: 0,
    });
  };
  // ground row
  [340, 470, 600, 730, 860, 990].forEach((x) => addPlot(x, GROUND_Y, 110, 0));
  // terrace A (360)
  [1350, 1470, 1590].forEach((x) => addPlot(x, 360, 92, 1));
  // terrace B (300)
  [1840, 1980].forEach((x) => addPlot(x, 300, 100, 2));
  // ladang gua di dalam (lantai gua)
  [2860, 3000, 3140, 3280, 3420, 3560].forEach((x) => addPlot(x, GROUND_Y, 110, 0));

  const shop = { x: 2240, w: 210, y: GROUND_Y, npcX: 2340 };
  const altar = { x: 2470, w: 140, y: GROUND_Y };

  const player = {
    x: 200, y: GROUND_Y - 66, vy: 0, vx: 0, w: 26, h: 66,
    dir: 1, onGround: true, facing: 1, anim: "idle", animT: 0,
    attackT: 0, attackCd: 0, invuln: 0, step: 0, footT: 0,
    safeX: 200, coyote: 0, jumpBuf: 0,
  };

  let state = "title"; // title | play | paused | seal | won
  let time = 0, camX = 0, camY = 0, shake = 0;
  let runTime = 0, audioLoaded = false;
  let stones = save.stones;
  let tool = TOOL_HOE;
  let message = "", messageT = 0, messageColor = "#efe6cf";
  let toast = "", toastT = 0;
  let harvestedTotal = save.harvested;
  let runStart = 0;
  let sealProgress = 0;
  let winTimer = 0;
  let pests = [];
  let pestTimer = 14;
  let particles = [];
  let floats = [];
  let pickups = [];
  let banner = "", bannerT = 0;
  let season = 0, seasonT = 0;
  let skyTime = 0;
  let shakeT = 0;
  let fertSel = 0, sprinkT = 25;
  const keys = Object.create(null);

  // ------------------------------------------------------------------ dom
  const el = (id) => document.getElementById(id);
  const screenEl = el("screen");
  const shopScreen = el("shop-screen");
  const victoryScreen = el("victory-screen");
  const pauseScreen = el("pause-screen");
  const shopList = el("shop-list");
  const shopStonesEl = el("shop-stones");
  const victoryText = el("victory-text");
  const victoryStats = el("victory-stats");

  const titlePanel = screenEl.querySelector(".title-panel");
  function showOnly(node) {
    screenEl.hidden = false;
    [titlePanel, shopScreen, victoryScreen, pauseScreen].forEach((n) => { n.hidden = n !== node; });
  }
  function hideScreens() { screenEl.hidden = true; }
  const showTitle = () => { showOnly(titlePanel); };
  const showShop = () => { showOnly(shopScreen); renderShop(); };
  const showVictory = () => {
    const mins = Math.floor(runTime / 60);
    const secs = Math.floor(runTime % 60);
    victoryText.textContent = "Tiga meterai telah terbangun. Ladangmu kini menjadi tempat perkebunan roh yang hidup.";
    victoryStats.innerHTML = `
      <div class="stat"><span class="v">${fmt(stones)}</span><span class="k">Batu Roh</span></div>
      <div class="stat"><span class="v">${fmt(save.harvested)}</span><span class="k">Panen</span></div>
      <div class="stat"><span class="v">${mins}m ${String(secs).padStart(2, "0")}s</span><span class="k">Waktu</span></div>
      <div class="stat"><span class="v">${Object.keys(save.herbSeen).length}/${HERBAL_KEYS.length}</span><span class="k">Herbal</span></div>`;
    save.best = Math.max(save.best, stones);
    persist();
    showOnly(victoryScreen);
  };
  const showPause = () => { showOnly(pauseScreen); };

  function setMessage(txt, color = "#efe6cf", dur = 2.2) {
    message = txt; messageColor = color; messageT = dur;
  }
  function setToast(txt, dur = 1.6) {
    toast = txt; toastT = dur;
  }

  // ------------------------------------------------------------------ input
  const keyDown = (code) => {
    Audio.resume();
    if (code === "Space") player.jumpBuf = 0.12;

    if (state === "title" || state === "won") {
      if (code === "Enter" || code === "Space" || code === "KeyR") startGame();
      return;
    }
    if (state === "paused") {
      if (code === "Escape" || code === "KeyP" || code === "Enter") resumeGame();
      return;
    }
    if (state === "seal") {
      if (code === "Enter" || code === "Space" || code === "KeyR") startGame();
      return;
    }
    if (state === "shop") {
      if (code === "Escape" || code === "KeyE" || code === "KeyB") closeShop();
      return;
    }
    if (state !== "play") return;

    if (code === "Escape" || code === "KeyP") { pauseGame(); return; }
    if (code === "KeyM") { Audio.toggleMute(); setToast(Audio.muted ? "SUARA DIMATIKAN" : "SUARA DILALAKKAN"); return; }
    if (code === "KeyR") { startGame(); return; }
    if (code === "KeyB") { openShop(); return; }
    if (code === "KeyQ") { cycleFert(); return; }
    if (code === "KeyX") { useRacun(); return; }
    if (code === "Digit8") { tool = TOOL_FERT; setToolTip(`Pupuk — ${FERT[FERT_KEYS[fertSel]].name} (Q ganti)`); return; }
    if (code === "KeyE") { useTool(); return; }
    if (code === "KeyJ" || code === "KeyK") { attack(); return; }
    if (code === "Digit1") { tool = TOOL_HOE; setToolTip("Bajakan — membajak tanah"); }
    if (code === "Digit2") { tool = TOOL_WATER; setToolTip("Gangguan — menyiram sawah"); }
    if (code === "Digit7") { tool = TOOL_HARVEST; setToolTip("Panen — memetik buah matang"); }
    if (code === "Digit3" || code === "Digit4" || code === "Digit5" || code === "Digit6") {
      const qi = Number(code.slice(5)) - 3;
      const key = quickSeeds[qi];
      if (key) {
        tool = 3 + SEED_KEYS.indexOf(key);
        setToolTip(`${CROPS[key].name} — benih ${save.stock[key] || 0} (${seasonLabel(CROPS[key])})`);
      }
    }
  };
  window.addEventListener("keydown", (e) => {
    if (e.code === "Tab") return;
    keys[e.code] = true;
    if (!e.repeat) keyDown(e.code);
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(e.code)) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => { keys[e.code] = false; });
  window.addEventListener("blur", () => { for (const k in keys) keys[k] = false; });

  function setToolTip(txt) { toast = txt; toastT = 1.6; }

  const distToShop = () => Math.abs(player.x - shop.npcX);

  let shopTab = "seeds";
  const TABS = [
    { key: "seeds", label: "Benih" },
    { key: "herbal", label: "Herbal" },
    { key: "gua", label: "Gua" },
    { key: "pupuk", label: "Pupuk & Obat" },
    { key: "alat", label: "Peralatan" },
  ];
  const BAG_ICON = '<svg viewBox="0 0 24 24"><path d="M6.5 9h11l1.2 11.5H5.3z"/><path d="M9 9c0-3.5 1.4-4.8 3-4.8s3 1.3 3 4.8"/><path d="M9.5 14h5"/></svg>';
  const STAR_ICON = '<svg viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.3 6-5.4-3.1-5.4 3.1 1.3-6L3.4 9.3l6-.7z"/></svg>';

  function spend(n) { stones -= n; save.stones = stones; persist(); }
  function openShop() {
    if (state !== "play") return;
    state = "shop";
    showShop();
  }
  function closeShop() {
    if (state !== "shop") return;
    state = "play";
    hideScreens();
  }
  function showShopTab(key) { shopTab = key; renderShop(); }

  function addRow(o) {
    const row = document.createElement("div");
    row.className = "shop-item";
    row.style.setProperty("--c", o.color || "#d9b36c");
    row.title = o.title || "";
    row.innerHTML = `
      <div class="name-row"><span class="icon">${o.icon}</span><span class="name">${o.name}</span><span class="btns"></span></div>
      <div class="sub">${o.sub}</div>` + (o.desc ? `<div class="desc">${o.desc}</div>` : "");
    const holder = row.querySelector(".btns");
    (o.buttons || []).forEach((b) => {
      const btn = document.createElement("button");
      btn.className = "mini";
      btn.textContent = b.label;
      btn.disabled = !!b.disabled;
      btn.addEventListener("click", b.onClick);
      holder.appendChild(btn);
    });
    shopList.appendChild(row);
  }

  function renderShop() {
    shopStonesEl.textContent = fmt(stones);
    const tabsEl = el("shop-tabs");
    tabsEl.innerHTML = "";
    TABS.forEach((t) => {
      const b = document.createElement("button");
      b.className = "shop-tab" + (t.key === shopTab ? " active" : "");
      b.textContent = t.label;
      b.addEventListener("click", () => showShopTab(t.key));
      tabsEl.appendChild(b);
    });
    const planted = plots.filter((p) => p.crop).length;
    const growing = plots.filter((p) => p.crop && p.crop.progress < 1).length;
    const ready = plots.filter((p) => p.crop && p.crop.progress >= 1).length;
    el("shop-summary").innerHTML =
      `Musim: <b>${SEASONS[season].name}</b> · Petak dibajak: <b>${plots.filter((p) => p.soil !== "grass").length}</b> · berisi: <b>${planted}</b> ` +
      `(${growing} tumbuh, ${ready} matang) · Total panen: <b>${fmt(save.harvested)}</b>`;
    shopList.innerHTML = "";
    const subEl = el("shop-sub");

    if (shopTab === "seeds") {
      subEl.innerHTML = "<em>Batu Roh</em> untuk benih. 20 jenis untuk empat musim — beli, lalu klik yang sudah kamu miliki.";
      BASE_SEED_KEYS.forEach(renderSeedRow);
    } else if (shopTab === "herbal") {
      const seen = Object.keys(save.herbSeen).length;
      subEl.innerHTML = `Koleksi herbal: <b>${seen}/${HERBAL_KEYS.length}</b>. Panen sekali untuk membuka nama dan kegunaan tradisional tiap tanaman.`;
      HERBAL_KEYS.forEach(renderSeedRow);
    } else if (shopTab === "gua") {
      subEl.innerHTML = "Jamur gua tumbuh sepanjang musim. Ladang gua ada di dalam gua di sebelah timur (lewat mulut gua).";
      CAVE_KEYS.forEach(renderSeedRow);
    } else if (shopTab === "pupuk") {
      subEl.innerHTML = "Pupuk dipakai di petak yang sedang tumbuh (tombol 8 lalu E, ganti dengan Q). Racun Hama dipakai dengan X.";
      FERT_KEYS.forEach((k) => {
        const f = FERT[k];
        const stock = save.stock[k] || 0;
        const selected = FERT_KEYS[fertSel] === k;
        addRow({
          color: f.color, icon: BAG_ICON, name: f.name, title: f.desc, desc: f.desc,
          sub: `<span class="cost">${f.price} 🪙</span><span class="stock">Stok ${stock}</span>` + (selected ? `<span style="color:#bfe8a8">● dipakai</span>` : ""),
          buttons: [
            { label: "+1", disabled: stones < f.price, onClick: () => buyStock(k, f.price, f.name) },
            { label: "Pakai", disabled: stock <= 0 && !selected, onClick: () => selectFert(k) },
          ],
        });
      });
      const rs = save.stock.racun || 0;
      addRow({
        color: "#cfe8ff", icon: BAG_ICON, name: RACUN.name, desc: RACUN.desc,
        sub: `<span class="cost">${RACUN.price} 🪙</span><span class="stock">Stok ${rs}</span>`,
        buttons: [{ label: "+1", disabled: stones < RACUN.price, onClick: () => buyStock("racun", RACUN.price, RACUN.name) }],
      });
    } else if (shopTab === "alat") {
      subEl.innerHTML = "Peningkatan permanen: sekali beli, berlaku di setiap permainan.";
      Object.keys(UPGRADES).forEach((k) => {
        const u = UPGRADES[k];
        const owned = !!save.upgrades[k];
        addRow({
          color: "#f0d49a", icon: STAR_ICON, name: u.name, desc: u.desc,
          sub: `<span class="cost">${u.price} 🪙</span><span class="stock">${owned ? "Dimiliki" : "Belum dimiliki"}</span>`,
          buttons: [{ label: owned ? "Dimiliki" : "Beli", disabled: owned || stones < u.price, onClick: () => buyUpgrade(k) }],
        });
      });
    }
  }

  function renderSeedRow(key) {
    const c = CROPS[key];
    const stock = save.stock[key] || 0;
    const seen = !!save.herbSeen[key];
    const hidden = c.herbal && !seen;
    const name = hidden ? "Herbal misterius" : c.name;
    const desc = hidden ? "Panen sekali untuk membuka catatan tanaman ini." : c.desc;
    addRow({
      color: c.ink, icon: c.icon, name, title: desc, desc,
      sub: `<span style="color:${c.cave ? "#c9a0e8" : SEASONS[c.season].color}">● ${seasonLabel(c)}</span><span class="cost">${c.price} 🪙</span><span class="stock">Stok ${stock}</span>`,
      buttons: [
        stock > 0
          ? { label: "Pakai", onClick: () => selectSeed(key) }
          : { label: "Beli", disabled: stones < c.price, onClick: () => buySeed(key) },
        { label: "+1", disabled: stones < c.price, onClick: () => buySeed(key) },
      ],
    });
  }

  const seasonLabel = (c) => (c.cave ? "Sepanjang musim" : "Musim " + SEASONS[c.season].name);
  function selectSeed(key) {
    const idx = SEED_KEYS.indexOf(key);
    if (idx < 0) return;
    tool = 3 + idx;
    quickSeeds = [key, ...quickSeeds.filter((k) => k !== key)].slice(0, 4);
    Audio.sfx("ui", 0.5);
    setToast(`${CROPS[key].name} dipilih — ${seasonLabel(CROPS[key])}`);
    renderShop();
  }
  function selectFert(key) {
    fertSel = FERT_KEYS.indexOf(key);
    Audio.sfx("ui", 0.5);
    setToast(`${FERT[key].name} dipilih — stok ${save.stock[key] || 0}`);
    renderShop();
  }
  function buyStock(key, price, label) {
    if (stones < price) { setToast("Batu Roh kurang"); return; }
    spend(price);
    save.stock[key] = (save.stock[key] || 0) + 1;
    persist();
    Audio.sfx("buy", 0.9);
    setMessage(`${label} dibeli — stok ${save.stock[key]}`, "#cfe8ff", 2);
    renderShop();
  }
  function buySeed(key) { buyStock(key, CROPS[key].price, CROPS[key].name); }
  function buyUpgrade(key) {
    const u = UPGRADES[key];
    if (save.upgrades[key]) return;
    if (stones < u.price) { setToast("Batu Roh kurang"); return; }
    spend(u.price);
    save.upgrades[key] = true;
    persist();
    Audio.sfx("buy", 0.9);
    setMessage(`${u.name} terpasang`, "#cfe8ff", 2.2);
    renderShop();
  }

  // ------------------------------------------------------------------ items
  function cycleFert() {
    fertSel = (fertSel + 1) % FERT_KEYS.length;
    const k = FERT_KEYS[fertSel];
    setToast(`${FERT[k].name} dipilih — stok ${save.stock[k] || 0}`);
  }
  function applyFert(p) {
    const k = FERT_KEYS[fertSel];
    if (!p.crop) { setMessage("Tanam dulu sebelum memupuk", "#d9d2b8", 1.6); return; }
    if (p.crop.progress >= 1) { setMessage("Tanaman sudah matang", "#d9d2b8", 1.6); return; }
    if (p.crop.fert) { setMessage("Petak ini sudah dipupuk", "#d9d2b8", 1.6); return; }
    if ((save.stock[k] || 0) <= 0) { setMessage(`${FERT[k].name} habis — beli di Pupuk & Obat`, "#f0b9a8", 2.2); return; }
    save.stock[k]--;
    p.crop.fert = k;
    addParticles(p.x + p.w / 2, p.surface - 20, 10, [FERT[k].color, "#c8f0a0"], { speed: 90, size: 2.5, life: 0.5, up: 40 });
    Audio.sfx("plant", 0.6);
    setMessage(`${CROPS[p.crop.type].name} dipupuk — ${FERT[k].name}`, "#d9f0c0", 2);
    persist();
  }
  function useRacun() {
    if (state !== "play") return;
    if ((save.stock.racun || 0) <= 0) { setToast("Racun Hama habis — beli di Pupuk & Obat"); return; }
    if (!pests.length) { setToast("Tidak ada hama di ladang"); return; }
    save.stock.racun--;
    persist();
    for (const pt of pests) addParticles(pt.x, pt.y, 10, ["#cfe8ff", "#9fc4e0"], { speed: 140, size: 2, life: 0.4 });
    pests = [];
    Audio.sfx("hit", 0.6, 1.3);
    setToast("Racun Hama menyebar — hama musnah");
  }
  function waterPlot(p) {
    const targets = save.upgrades.gayung
      ? plots.filter((q) => q.crop && Math.abs((q.x + q.w / 2) - (p.x + p.w / 2)) <= 170)
      : [p];
    for (const q of targets) { q.crop.water = 100; q.wateredFlash = 0.5; }
  }
  const yieldOf = (crop) => {
    let m = 1;
    if (crop.fert) m += FERT[crop.fert].yield;
    if (save.upgrades.lumbung) m += 0.15;
    return Math.round(CROPS[crop.type].value * m);
  };

  // ------------------------------------------------------------------ actions
  function targetPlot() {
    let best = null, bestD = 1e9;
    for (const p of plots) {
      const cx = p.x + p.w / 2;
      const cy = p.surface - 34;
      const d = Math.hypot(cx - player.x, cy - (player.y + player.h / 2));
      if (d < 190 && d < bestD) { best = p; bestD = d; }
    }
    return best;
  }

  function useTool() {
    const p = targetPlot();
    if (!p) { setMessage("Hadap atau dekatkan diri ke sebuah petak sawah", "#e8c98a", 1.8); return; }

    if (tool === TOOL_HOE) {
      if (p.soil === "grass") {
        p.soil = "tilled";
        Audio.sfx("hoe", 0.9);
        addParticles(p.x + p.w / 2, p.surface - 12, 10, ["#6b4a2f", "#8a6240"], { speed: 120, size: 3, life: 0.5 });
        setMessage("Tanah dibajak — siap ditanam", "#dfe6c8", 1.6);
        shake = Math.max(shake, 3);
      } else {
        setMessage("Lahan sudah terbajak", "#b9c4a0", 1.4);
      }
      return;
    }

    if (tool === TOOL_WATER) {
      if (!p.crop) { setMessage("Tidak ada tanaman di petak ini", "#cfd6c0", 1.5); return; }
      waterPlot(p);
      Audio.sfx("water", 0.7, 1.1);
      for (let i = 0; i < 12; i++) {
        particles.push({
          x: p.x + p.w / 2 + rand(-30, 30), y: p.surface - 14 - rand(0, 18),
          vx: rand(-40, 40), vy: rand(-90, -30), life: rand(0.3, 0.6), max: 0.6,
          color: pick(["#bfe9ff", "#8fd0f0", "#e8f7ff"]), size: rand(1.5, 3.5), grav: 220,
        });
      }
      setMessage(`${CROPS[p.crop.type].name} disiram`, "#cfe8ff", 1.4);
      return;
    }

    if (tool === TOOL_HARVEST) {
      if (!p.crop) { setMessage("Petak ini kosong", "#c9c2ab", 1.4); return; }
      if (p.crop.progress < 1) { setMessage(`${CROPS[p.crop.type].name} belum matang`, "#e6d9a8", 1.6); return; }
      harvestCrop(p);
      return;
    }

    if (tool === TOOL_FERT) { applyFert(p); return; }

    // seeds 3..22
    const key = SEED_KEYS[tool - 3];
    const c = CROPS[key];
    if (!c.cave && c.season !== season) {
      setMessage(`${c.name} hanya ditanam di musim ${SEASONS[c.season].name}`, "#e6d9a8", 2);
      return;
    }
    if (p.soil === "grass") { setMessage("Bajakan dulu tanahnya", "#e0cfa0", 1.6); return; }
    if (p.crop) { setMessage(`Sudah berternaman: ${CROPS[p.crop.type].name}`, "#d9d2b8", 1.6); return; }
    if ((save.stock[key] || 0) <= 0) { setMessage(`Benih ${c.name} habis — beli di tengkulak`, "#f0b9a8", 2.2); return; }
    save.stock[key]--;
    p.crop = { type: key, progress: 0, water: 100, planted: time, time: CROPS[key].time };
    p.soil = "crop";
    Audio.sfx("plant", 0.8);
    addParticles(p.x + p.w / 2, p.surface - 16, 8, ["#d8c49a", "#b9a377"], { speed: 90, size: 2.5, life: 0.45 });
    setMessage(`${c.name} ditanam — sekitar ${fmt(c.time)} detik`, "#d9e8c0", 2);
    persist();
  }

  function harvestCrop(p) {
    const c = CROPS[p.crop.type];
    const gain = yieldOf(p.crop);
    stones += gain;
    if (c.herbal && !save.herbSeen[p.crop.type]) {
      save.herbSeen[p.crop.type] = true;
      setMessage(`Koleksi herbal baru: ${c.name}`, "#bfe8a8", 2.6);
    }
    harvestedTotal++;
    save.harvested = harvestedTotal;
    save.stones = stones;
    save.counts = save.counts || {};
    save.counts[p.crop.type] = (save.counts[p.crop.type] || 0) + 1;
    persist();
    const cx = p.x + p.w / 2;
    addFloat(cx, p.surface - 96, `+${gain}`, "#ffe6a8", 24);
    addParticles(cx, p.surface - 30, 18, [c.glow, "#fff6d8", "#ffffff"], { speed: 220, size: 3, life: 0.7, grav: 120 });
    Audio.sfx("harvest", 0.95);
    Audio.sfx("pickup", 0.5, 1.25);
    shake = Math.max(shake, 4);
    p.crop = null;
    p.soil = "tilled";
    checkSeals();
  }

  function checkSeals() {
    if (state !== "play") return;
    let all = true;
    SEAL_DEFS.forEach((def, i) => {
      if (save.seals[i]) return;
      if ((save.counts[def.type] || 0) >= def.need) {
        save.seals[i] = true;
        banner = `METERAI ${SEAL_NUM[i]} TERBANGUN — ${def.label.toUpperCase()}`;
        bannerT = 2.8;
        Audio.sfx("seal", 0.9);
      }
      if (!save.seals[i]) all = false;
    });
    persist();
    if (all) beginSealSequence();
  }

  function beginSealSequence() {
    if (state !== "play") return;
    state = "seal";
    winTimer = 2.6;
    banner = "TIGA METERAI TERBANGKAN";
    bannerT = 2.6;
    Audio.sfx("seal", 1);
    Audio.sfx("gong", 0.9);
    save.stones = stones;
    persist();
  }

  // ------------------------------------------------------------------ combat / pests
  function attack() {
    if (player.attackT > 0 || player.attackCd > 0) return;
    player.attackT = 0.34;
    player.attackCd = 0.42;
    Audio.sfx("hit", 0.75, 1.15);
    shake = Math.max(shake, 5);
    addParticles(player.x + player.dir * 26, player.y + 30, 8, ["#fff2c0", "#ffe6a0"], { speed: 160, size: 2.5, life: 0.3 });
    for (const pt of pests) {
      if (Math.hypot(pt.x - player.x, pt.y - (player.y + 34)) < 110 && Math.sign(pt.x - player.x) === player.dir) {
        pt.dead = true;
        addFloat(pt.x, pt.y - 10, "!", "#ffffff", 16);
        addParticles(pt.x, pt.y, 10, ["#e8f7ff", "#bfe8ff"], { speed: 140, size: 2, life: 0.35 });
      }
    }
    pests = pests.filter((p) => !p.dead);
  }

  function spawnPest() {
    const candidates = plots.filter((p) => p.crop && p.crop.progress > 0.15);
    if (!candidates.length) return;
    const p = pick(candidates);
    const x = p.x + p.w / 2 + rand(-40, 40);
    const y = p.surface - rand(40, 90);
    pests.push({ x, y, vx: 0, vy: 0, dead: false, flap: rand(0, 6), target: null, phase: rand(0, 6) });
  }

  // ------------------------------------------------------------------ update
  function updatePlayer(dt) {
    const left = keys.ArrowLeft || keys.KeyA;
    const right = keys.ArrowRight || keys.KeyD;
    const move = (right ? 1 : 0) - (left ? 1 : 0);

    if (move !== 0) {
      player.dir = move;
      player.facing = move;
    }

    const target = move * 275;
    const accel = player.onGround ? 2600 : 1500;
    player.vx += (target - player.vx) * Math.min(1, accel * dt);
    if (move === 0) player.vx *= Math.exp(-14 * dt);

    if (player.jumpBuf > 0 && (player.onGround || player.coyote > 0)) {
      player.vy = -700;
      player.onGround = false;
      player.jumpBuf = 0;
      player.coyote = 0;
      Audio.sfx("jump", 0.7, 1.15);
      addParticles(player.x, player.y + player.h - 4, 8, ["#d8d2bd", "#a8a490"], { speed: 110, size: 2.5, life: 0.35 });
    }
    player.jumpBuf = Math.max(0, player.jumpBuf - dt);
    player.coyote = player.onGround ? 0.1 : Math.max(0, player.coyote - dt);

    player.vy += 2300 * dt;
    if (!keys.Space && !keys.KeyW && !keys.ArrowUp && player.vy < -280) player.vy = -280;

    const prevBottom = player.y + player.h;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    const bottom = player.y + player.h;
    const boxLeft = player.x - player.w / 2;
    const boxRight = player.x + player.w / 2;

    // solids: ground segments + terraces (land only when falling onto a surface)
    player.onGround = false;
    const solids = groundSegments.concat(platforms);
    for (const s of solids) {
      if (boxRight > s.x && boxLeft < s.x + s.w && prevBottom <= s.y + 0.6 && bottom >= s.y) {
        player.y = s.y - player.h;
        player.vy = 0;
        player.onGround = true;
      }
    }

    if (player.x < 40) { player.x = 40; player.vx = 0; }
    if (player.x > WORLD_W - 40) { player.x = WORLD_W - 40; player.vx = 0; }
    if (player.onGround) player.safeX = player.x;

    if (player.y > H + 140) {
      player.x = clamp(player.safeX, 120, 1000);
      player.y = GROUND_Y - player.h;
      player.vy = 0; player.vx = 0;
      Audio.sfx("hit", 0.7, 0.9);
      setMessage("Kamu jatuh ke celah — kembali ke tepian", "#f0c9a8", 2);
      addParticles(player.x, GROUND_Y - 20, 16, ["#8a8070", "#5c5648"], { speed: 160, size: 3, life: 0.5 });
    }

    player.attackT = Math.max(0, player.attackT - dt);
    player.attackCd = Math.max(0, player.attackCd - dt);

    if (player.onGround && Math.abs(player.vx) > 40) {
      player.footT -= dt;
      if (player.footT <= 0) {
        player.footT = 0.34;
        Audio.sfx("step", 0.22, rand(1.1, 1.3));
        addParticles(player.x + player.dir * 12, player.y + player.h - 6, 3, ["#6f6757"], { speed: 60, size: 2, life: 0.3 });
      }
    }

    player.animT += dt;
    if (player.attackT > 0) player.anim = "attack";
    else if (!player.onGround) player.anim = "jump";
    else if (Math.abs(player.vx) > 30) player.anim = "run";
    else player.anim = "idle";
  }

  function updateCrops(dt) {
    for (const p of plots) {
      if (!p.crop) continue;
      p.anim += dt;
      p.wateredFlash = Math.max(0, p.wateredFlash - dt);
      const c = p.crop;
      c.water = Math.max(0, c.water - 3.4 * dt);
      const rate = (c.water > 18 ? 1 : 0.12) * (1 + (c.fert ? FERT[c.fert].speed : 0));
      c.progress = Math.min(1, c.progress + (dt / c.time) * rate);
      if (c.progress >= 1 && !c.mature) {
        c.mature = true;
        addFloat(p.x + p.w / 2, p.surface - 110, "MATANG", "#ffe6a8", 18);
      }
    }
  }

  function updatePests(dt) {
    pestTimer -= dt;
    if (pestTimer <= 0 && pests.length < 3 && state === "play") {
      spawnPest();
      pestTimer = rand(17, 30) * (save.upgrades.orang ? 2 : 1);
    }
    for (const pt of pests) {
      if (pt.dead) continue;
      pt.flap += dt * 14;
      let best = null, bd = 1e9;
      for (const p of plots) {
        if (!p.crop || p.crop.progress <= 0) continue;
        const cx = p.x + p.w / 2, cy = p.surface - 40;
        const d = Math.hypot(cx - pt.x, cy - pt.y);
        if (d < bd) { bd = d; best = p; }
      }
      if (best) {
        const tx = best.x + best.w / 2, ty = best.surface - 46;
        const dx = tx - pt.x, dy = ty - pt.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        pt.x += (dx / d) * 34 * dt;
        pt.y += (dy / d) * 34 * dt;
        pt.vx = dx / d * 34;
        if (bd < 26) {
          best.crop.water = Math.max(0, best.crop.water - 26);
          pt.dead = true;
          addParticles(pt.x, pt.y, 8, ["#cfe8ff", "#9fc4e0"], { speed: 90, size: 2, life: 0.35 });
        }
      }
    }
    pests = pests.filter((p) => !p.dead);
  }

  function addParticles(x, y, count, colors, opt = {}) {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2), sp = rand(opt.speed ?? 80, (opt.speed ?? 80) * 1.8);
      particles.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (opt.up ?? 0),
        life: rand(opt.life ?? 0.4, (opt.life ?? 0.4) * 1.6), max: opt.life ?? 0.4,
        color: pick(colors), size: rand(opt.size ?? 2, (opt.size ?? 2) * 1.6), grav: opt.grav ?? 420,
      });
    }
  }
  const addFloat = (x, y, text, color, size = 20) => {
    floats.push({ x, y, text, color, size, life: 1.1, max: 1.1 });
  };

  function updateFx(dt) {
    for (const p of particles) {
      p.life -= dt;
      p.vy += p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    particles = particles.filter((p) => p.life > 0);
    for (const f of floats) { f.life -= dt; f.y -= 26 * dt; }
    floats = floats.filter((f) => f.life > 0);
    shake = Math.max(0, shake - dt * 26);
    if (messageT > 0) messageT -= dt;
    if (toastT > 0) toastT -= dt;
    if (bannerT > 0) bannerT -= dt;
  }

  function update(dt) {
    time += dt;
    if (state === "play") {
      seasonT += dt;
      if (seasonT >= SEASONS[season].length) {
        season = (season + 1) % SEASONS.length;
        seasonT = 0;
        banner = `MUSIM ${SEASONS[season].name.toUpperCase()}`;
        bannerT = 2.6;
        Audio.sfx("gong", 0.6);
      }
    }
    if (bannerT > 0) bannerT -= dt;
    skyTime += dt;
    if (state === "play" && save.upgrades.sprinkler) {
      sprinkT -= dt;
      if (sprinkT <= 0) {
        sprinkT = 25;
        for (const p of plots) if (p.crop) { p.crop.water = 100; p.wateredFlash = 0.5; }
        setToast("Penyiram otomatis membasahi ladang");
      }
    }
    if (state === "play" || state === "title") {
      if (state === "play") updatePlayer(dt);
      updateCrops(dt);
      updatePests(dt);
    }
    if (state === "seal") {
      winTimer -= dt;
      sealProgress = clamp(1 - winTimer / 2.6, 0, 1);
      if (winTimer <= 0) { state = "won"; showVictory(); }
    }
    updateFx(dt);

    const camTarget = clamp(player.x - W / 2 + player.dir * 46, 0, WORLD_W - W);
    camX = damp(camX, camTarget, 7, dt);
  }

  // ------------------------------------------------------------------ drawing helpers
  const roundRect = (x, y, w, h, r) => {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  };

  function drawText(txt, x, y, size, color, align = "center", weight = 700, shadow = true) {
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    ctx.font = `${weight} ${size}px Georgia, "Times New Roman", serif`;
    if (shadow) {
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillText(txt, x + 1, y + 1);
    }
    ctx.fillStyle = color;
    ctx.fillText(txt, x, y);
  }

  // ------------------------------------------------------------------ terrain (static plate)
  let terrainCanvas = null;
  function drawCaveLayer(g) {
    const x0 = CAVE_X0, x1 = CAVE_X1;
    // rock mass with gradient fade at the entrance
    const fade = g.createLinearGradient(x0 - 90, 0, x0, 0);
    fade.addColorStop(0, "rgba(16,13,20,0)");
    fade.addColorStop(1, "rgba(16,13,20,1)");
    g.fillStyle = fade;
    g.fillRect(x0 - 90, 0, 90, H);
    const rock = g.createLinearGradient(0, 0, 0, GROUND_Y);
    rock.addColorStop(0, "#1a1622");
    rock.addColorStop(0.6, "#25202d");
    rock.addColorStop(1, "#2e2838");
    g.fillStyle = rock;
    g.fillRect(x0, 0, WORLD_W - x0, GROUND_Y);
    // ceiling outcrops and stalactites
    for (let x = x0; x < WORLD_W; x += 46) {
      const L = 40 + ((x * 37) % 90);
      g.fillStyle = "rgba(10,8,14,0.8)";
      g.beginPath();
      g.moveTo(x, 0); g.lineTo(x + 22, L); g.lineTo(x + 44, 0); g.closePath(); g.fill();
    }
    // rock blocks and cracks
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 2;
    for (let y = 120; y < GROUND_Y - 10; y += 70) {
      g.beginPath(); g.moveTo(x0, y); g.lineTo(WORLD_W, y + ((y * 3) % 18) - 9); g.stroke();
    }
    g.fillStyle = "rgba(70,60,90,0.18)";
    for (let i = 0; i < 24; i++) {
      const x = x0 + ((i * 97) % (x1 - x0));
      const y = 140 + ((i * 53) % 220);
      g.beginPath(); g.ellipse(x, y, 26 + (i % 3) * 8, 12, 0.3, 0, Math.PI * 2); g.fill();
    }
    // glowing fungus lights on the walls
    const glows = ["rgba(120,255,190,", "rgba(160,200,255,", "rgba(255,160,120,", "rgba(220,150,255,"];
    for (let i = 0; i < 28; i++) {
      const x = x0 + 30 + ((i * 131) % (x1 - x0 - 60));
      const y = 170 + ((i * 71) % 180);
      const col = glows[i % glows.length];
      const rg = g.createRadialGradient(x, y, 0, x, y, 46);
      rg.addColorStop(0, col + "0.35)");
      rg.addColorStop(1, col + "0)");
      g.fillStyle = rg;
      g.fillRect(x - 46, y - 46, 92, 92);
      g.fillStyle = col + "0.9)";
      g.beginPath(); g.arc(x, y, 2.5, 0, Math.PI * 2); g.fill();
    }
    // cave floor over the grass lip
    const floor = g.createLinearGradient(0, GROUND_Y, 0, H);
    floor.addColorStop(0, "#2a2533");
    floor.addColorStop(1, "#0d0b10");
    g.fillStyle = floor;
    g.fillRect(x0, GROUND_Y - 8, WORLD_W - x0, H - GROUND_Y + 8);
    g.fillStyle = "#3a3445";
    g.fillRect(x0, GROUND_Y - 8, WORLD_W - x0, 3);
    g.fillStyle = "rgba(0,0,0,0.3)";
    for (let x = x0 + 20; x < WORLD_W - 20; x += 60) {
      g.beginPath(); g.ellipse(x, GROUND_Y + 20 + ((x * 13) % 30), 14, 4, 0, 0, Math.PI * 2); g.fill();
    }
    // stone entrance arch at the mouth
    g.fillStyle = "#4a4256";
    g.fillRect(x0 - 12, 0, 22, GROUND_Y);
    g.fillStyle = "#2f2a38";
    g.fillRect(x0 + 10, 0, 14, GROUND_Y);
    g.fillStyle = "#4a4256";
    g.fillRect(x0 - 12, 0, 60, 26);
  }

  const prerenderTerrain = () => {
    const c = document.createElement("canvas");
    c.width = WORLD_W;
    c.height = H;
    const g = c.getContext("2d");

    for (const seg of groundSegments) {
      const earth = g.createLinearGradient(0, GROUND_Y, 0, H);
      earth.addColorStop(0, "#4b3a28");
      earth.addColorStop(0.35, "#33271a");
      earth.addColorStop(1, "#14100c");
      g.fillStyle = earth;
      g.fillRect(seg.x, GROUND_Y, seg.w, H - GROUND_Y);

      // grass lip
      g.fillStyle = "#596b39";
      g.fillRect(seg.x, GROUND_Y - 8, seg.w, 12);
      g.fillStyle = "#71874a";
      g.fillRect(seg.x, GROUND_Y - 8, seg.w, 4);
      g.fillStyle = "rgba(30,38,20,0.35)";
      for (let x = seg.x + 8; x < seg.x + seg.w - 10; x += 26) {
        g.fillRect(x, GROUND_Y - 4, 10, 3);
      }

      // soil texture + stones
      g.strokeStyle = "rgba(0,0,0,0.16)";
      g.lineWidth = 2;
      for (let y = GROUND_Y + 26; y < H - 10; y += 34) {
        g.beginPath();
        g.moveTo(seg.x + 10, y);
        g.bezierCurveTo(seg.x + seg.w * 0.35, y - 8, seg.x + seg.w * 0.7, y + 8, seg.x + seg.w - 14, y - 2);
        g.stroke();
      }
      for (let i = 0; i < 26; i++) {
        const x = seg.x + ((i * 137) % seg.w);
        const y = GROUND_Y + 26 + ((i * 71) % (H - GROUND_Y - 40));
        g.fillStyle = i % 3 === 0 ? "rgba(120,110,90,0.20)" : "rgba(0,0,0,0.14)";
        g.beginPath();
        g.ellipse(x, y, 6 + (i % 5) * 3, 3 + (i % 4) * 2, 0, 0, Math.PI * 2);
        g.fill();
      }
    }

    // pit: darkness, ragged rim, hanging grass
    const pitGrad = g.createLinearGradient(0, GROUND_Y, 0, H);
    pitGrad.addColorStop(0, "#0a0806");
    pitGrad.addColorStop(0.5, "#17100b");
    pitGrad.addColorStop(1, "#050403");
    g.fillStyle = pitGrad;
    g.beginPath();
    g.moveTo(pit.x, GROUND_Y - 6);
    g.lineTo(pit.x + pit.w, GROUND_Y - 6);
    g.lineTo(pit.x + pit.w - 10, GROUND_Y + 40);
    g.lineTo(pit.x + pit.w - 26, GROUND_Y + 96);
    g.lineTo(pit.x + 18, GROUND_Y + 120);
    g.lineTo(pit.x - 8, GROUND_Y + 70);
    g.closePath();
    g.fill();
    g.fillStyle = "rgba(0,0,0,0.6)";
    g.fillRect(pit.x - 6, GROUND_Y - 10, pit.w + 12, 16);
    // rim stones
    g.fillStyle = "#5b5142";
    g.beginPath(); g.ellipse(pit.x - 4, GROUND_Y - 2, 16, 9, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(pit.x + pit.w + 2, GROUND_Y - 4, 18, 10, 0, 0, Math.PI * 2); g.fill();
    // hanging grass
    g.strokeStyle = "#4c5a33";
    g.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const x = pit.x + 10 + i * 8;
      g.beginPath();
      g.moveTo(x, GROUND_Y + 2);
      g.quadraticCurveTo(x - 4, GROUND_Y + 24 + (i % 3) * 10, x - 8, GROUND_Y + 34 + (i % 4) * 12);
      g.stroke();
    }

    // terraces
    for (const t of terraces) {
      const stone = g.createLinearGradient(0, t.y, 0, GROUND_Y);
      stone.addColorStop(0, "#6d6252");
      stone.addColorStop(0.2, "#51483c");
      stone.addColorStop(1, "#2b251d");
      g.fillStyle = stone;
      g.fillRect(t.x, t.y, t.w, GROUND_Y - t.y);
      // top surface
      g.fillStyle = "#5c6d3c";
      g.fillRect(t.x - 4, t.y - 8, t.w + 8, 14);
      g.fillStyle = "#74894e";
      g.fillRect(t.x - 4, t.y - 8, t.w + 8, 5);
      // block lines
      g.strokeStyle = "rgba(0,0,0,0.28)";
      g.lineWidth = 2;
      for (let x = t.x + 34; x < t.x + t.w; x += 68) {
        g.beginPath(); g.moveTo(x, t.y + 6); g.lineTo(x - 12, GROUND_Y); g.stroke();
      }
      for (let y = t.y + 46; y < GROUND_Y - 8; y += 46) {
        g.beginPath(); g.moveTo(t.x, y); g.lineTo(t.x + t.w, y + 4); g.stroke();
      }
      // support rocks
      for (let i = 0; i < 6; i++) {
        const x = t.x + 30 + i * ((t.w - 60) / 5);
        g.fillStyle = "rgba(20,17,13,0.55)";
        g.beginPath(); g.ellipse(x, GROUND_Y - 6, 22, 12, 0, 0, Math.PI * 2); g.fill();
      }
      // bushes on the terrace
      for (let i = 0; i < 5; i++) {
        const x = t.x + 40 + i * ((t.w - 80) / 4);
        g.fillStyle = "rgba(38,58,34,0.9)";
        g.beginPath(); g.arc(x, t.y - 16, 16, Math.PI, 0); g.fill();
        g.fillStyle = "rgba(70,96,52,0.9)";
        g.beginPath(); g.arc(x - 6, t.y - 20, 11, Math.PI, 0); g.fill();
      }
    }

    // front path
    for (const seg of groundSegments) {
      const path = g.createLinearGradient(0, 470, 0, H);
      path.addColorStop(0, "rgba(120,96,66,0.35)");
      path.addColorStop(1, "rgba(60,46,30,0.25)");
      g.fillStyle = path;
      g.fillRect(seg.x, 472, seg.w, H - 472);
      g.strokeStyle = "rgba(40,30,18,0.20)";
      g.lineWidth = 2;
      for (let x = seg.x + 30; x < seg.x + seg.w - 20; x += 58) {
        g.beginPath(); g.ellipse(x, 500 + ((x * 7) % 30), 12, 4, 0, 0, Math.PI * 2); g.stroke();
      }
    }

    // scattered bushes and rocks along the ground
    const decor = [
      [120, 424, 26, 18], [240, 426, 18, 12], [1080, 424, 24, 16], [1360, 424, 20, 14],
      [1760, 426, 28, 18], [2100, 424, 22, 14], [2360, 426, 26, 16], [2620, 424, 24, 15],
      [330, 428, 14, 9], [760, 430, 16, 10], [1500, 428, 14, 9], [2060, 430, 16, 10],
    ];
    for (const [x, y, rx, ry] of decor) {
      g.fillStyle = "rgba(24,32,20,0.55)";
      g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "rgba(64,88,46,0.85)";
      g.beginPath(); g.arc(x - 4, y - 4, rx * 0.55, Math.PI, 0); g.fill();
    }

    // ---- shop hut
    const hx = 2150;
    g.fillStyle = "#2a2118";
    g.fillRect(hx - 6, GROUND_Y - 12, 236, 16);
    // walls
    g.fillStyle = "#6b4a30";
    g.fillRect(hx, 330, 220, 100);
    g.fillStyle = "rgba(0,0,0,0.14)";
    for (let x = hx + 26; x < hx + 220; x += 52) g.fillRect(x, 330, 10, 100);
    // roof
    g.fillStyle = "#3d3a33";
    g.beginPath();
    g.moveTo(hx - 18, 334);
    g.lineTo(hx + 110, 266);
    g.lineTo(hx + 238, 334);
    g.closePath();
    g.fill();
    g.fillStyle = "#4d4739";
    g.beginPath();
    g.moveTo(hx - 18, 334);
    g.lineTo(hx + 110, 266);
    g.lineTo(hx + 110, 342);
    g.lineTo(hx - 18, 342);
    g.closePath();
    g.fill();
    // roof tiles
    g.strokeStyle = "rgba(0,0,0,0.35)";
    g.lineWidth = 2;
    for (let i = 1; i < 6; i++) {
      const yy = 300 + i * 14;
      g.beginPath();
      g.moveTo(hx - 18 + i * 3, 334 - i * 14);
      g.quadraticCurveTo(hx + 110, 258 + i * 6, hx + 238 - i * 3, 334 - i * 14);
      g.stroke();
    }
    // door
    g.fillStyle = "#332116";
    g.fillRect(hx + 92, 372, 52, 58);
    g.fillStyle = "#7d5a38";
    g.fillRect(hx + 96, 376, 44, 50);
    g.fillStyle = "#c9a15a";
    g.beginPath(); g.arc(hx + 136, 404, 3, 0, Math.PI * 2); g.fill();
    // window
    g.fillStyle = "#ffd98a";
    g.fillRect(hx + 34, 352, 44, 38);
    g.fillStyle = "rgba(255,240,190,0.9)";
    g.fillRect(hx + 38, 356, 36, 30);
    g.strokeStyle = "#3b2a1c";
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(hx + 56, 352); g.lineTo(hx + 56, 390); g.moveTo(hx + 34, 371); g.lineTo(hx + 78, 371); g.stroke();
    // sign
    g.fillStyle = "#7d5a38";
    g.fillRect(hx + 84, 306, 116, 30);
    g.fillStyle = "#e8d7b0";
    g.font = "700 16px Georgia, serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("TENGKULAK", hx + 142, 321);
    // lantern by the door
    g.fillStyle = "#ffd98a";
    g.beginPath(); g.arc(hx + 206, 352, 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = "rgba(255,200,110,0.25)";
    g.beginPath(); g.arc(hx + 206, 352, 26, 0, Math.PI * 2); g.fill();

    // ---- altar with three niches
    const ax = 2470;
    g.fillStyle = "#5b5346";
    g.fillRect(ax - 62, 350, 124, 80);
    g.fillStyle = "#6f6554";
    g.fillRect(ax - 66, 342, 132, 16);
    g.fillStyle = "#3a342a";
    for (let i = 0; i < 3; i++) {
      const nx = ax - 36 + i * 36;
      g.beginPath(); g.arc(nx, 372, 12, Math.PI, 0); g.fill();
      g.strokeStyle = "rgba(0,0,0,0.4)"; g.lineWidth = 2;
      g.beginPath(); g.arc(nx, 372, 12, 0, Math.PI); g.stroke();
    }
    g.fillStyle = "#8a6a4a";
    g.fillRect(ax - 4, 300, 8, 56);
    g.fillStyle = "#c8452f";
    g.fillRect(ax - 30, 276, 60, 30);
    g.fillStyle = "#f0d9b0";
    g.font = "700 18px Georgia, serif";
    g.textAlign = "center";
    g.fillText("道", ax, 296);

    // ---- fence near the farm
    g.strokeStyle = "#6b5136";
    g.lineWidth = 5;
    for (const fx of [1030, 1050, 1070]) {
      g.beginPath(); g.moveTo(fx, GROUND_Y - 46); g.lineTo(fx, GROUND_Y); g.stroke();
    }
    g.beginPath(); g.moveTo(1024, GROUND_Y - 42); g.lineTo(1076, GROUND_Y - 42); g.stroke();
    g.beginPath(); g.moveTo(1024, GROUND_Y - 22); g.lineTo(1076, GROUND_Y - 22); g.stroke();

    drawCaveLayer(g);
    terrainCanvas = c;
  };

  // ------------------------------------------------------------------ world drawing
  let S = {};
  let fogSprite = null;
  let vignette = null;
  let bgCanvas = null;

  const makeFog = () => {
    const c = document.createElement("canvas");
    c.width = 512; c.height = 512;
    const g = c.getContext("2d");
    const rg = g.createRadialGradient(256, 256, 0, 256, 256, 256);
    rg.addColorStop(0, "rgba(226,232,225,0.55)");
    rg.addColorStop(0.55, "rgba(226,232,225,0.18)");
    rg.addColorStop(1, "rgba(226,232,225,0)");
    g.fillStyle = rg; g.fillRect(0, 0, 512, 512);
    return c;
  };
  const makeVignette = () => {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d");
    const rg = g.createRadialGradient(W / 2, H / 2, 180, W / 2, H / 2, 720);
    rg.addColorStop(0, "rgba(0,0,0,0)");
    rg.addColorStop(1, "rgba(0,0,0,0.55)");
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    return c;
  };

  function prepareBackground() {
    if (!BG.complete || !BG.naturalWidth) return;
    // panoramic 5.33:1 strip from the middle band of the photo, scaled to 2880x540
    bgCanvas = document.createElement("canvas");
    bgCanvas.width = 2880;
    bgCanvas.height = 540;
    const g = bgCanvas.getContext("2d");
    g.drawImage(BG, 0, 240, 1920, 440, 0, 0, 2880, 540);
    g.filter = "saturate(0.9) contrast(1.06) brightness(1.02)";
    const tint = g.createLinearGradient(0, 0, 0, 540);
    tint.addColorStop(0, "rgba(10,18,24,0.22)");
    tint.addColorStop(0.55, "rgba(10,18,24,0.05)");
    tint.addColorStop(1, "rgba(8,12,10,0.24)");
    g.fillStyle = tint;
    g.fillRect(0, 0, 2880, 540);
    g.filter = "none";
    const glow = g.createRadialGradient(1440, 420, 40, 1440, 420, 900);
    glow.addColorStop(0, "rgba(214,180,120,0.14)");
    glow.addColorStop(1, "rgba(214,180,120,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, 2880, 540);
  }

  function drawBackground() {
    if (!bgCanvas) return;
    const par = 0.22;
    const ox = -camX * par;
    const tw = 960;
    for (let i = -1; i < 3; i++) {
      ctx.drawImage(bgCanvas, Math.round(ox + i * tw), 0, tw, 540);
    }
    // three seals, glowing as each is awakened
    const seals = SEAL_DEFS.map((def, i) => {
      const done = !!save.seals[i];
      const got = save.counts[def.type] || 0;
      const glow = done ? 1 : clamp(got / Math.max(1, def.need), 0, 0.55);
      return { x: def.x, y: def.y, size: def.size, glyph: def.glyph, glow };
    });
    for (const s of seals) {
      const driftX = Math.sin(skyTime * 0.22 + s.x) * 3;
      const driftY = Math.cos(skyTime * 0.17 + s.y) * 2;
      drawSeal(s.x + driftX, s.y + driftY, s.size, s.glyph, 0.18 + s.glow * 0.75);
    }
    // mist in front of the seals
    if (fogSprite) {
      for (let i = 0; i < 3; i++) {
        ctx.globalAlpha = 0.16 + i * 0.05;
        const w = 620 - i * 90;
        ctx.drawImage(fogSprite, (i * 380 - camX * 0.05) % (W + 700) - 350, 120 + i * 90, w, w * 0.62);
      }
      ctx.globalAlpha = 1;
    }
  }

  function drawSeal(x, y, size, glyph, glow, aura = true) {
    if (aura) {
      const auraGrad = ctx.createRadialGradient(x, y, size * 0.1, x, y, size * 1.5);
      auraGrad.addColorStop(0, `rgba(226,92,66,${0.26 * glow})`);
      auraGrad.addColorStop(0.55, `rgba(180,60,50,${0.10 * glow})`);
      auraGrad.addColorStop(1, "rgba(180,60,50,0)");
      ctx.fillStyle = auraGrad;
      ctx.beginPath(); ctx.arc(x, y, size * 1.5, 0, Math.PI * 2); ctx.fill();
    }

    ctx.save();
    const lit = clamp(glow / 0.93, 0, 1);
    ctx.globalAlpha = 0.38 + 0.62 * lit;
    ctx.translate(x, y);
    ctx.rotate(-0.035);
    // body
    ctx.fillStyle = "#b03a28";
    roundRect(-size / 2, -size / 2, size, size, 9);
    ctx.fill();
    ctx.strokeStyle = "rgba(240,210,160,0.85)";
    ctx.lineWidth = 2;
    roundRect(-size / 2 + 5, -size / 2 + 5, size - 10, size - 10, 6);
    ctx.stroke();
    // inner field
    ctx.fillStyle = "rgba(90,22,18,0.55)";
    roundRect(-size / 2 + 10, -size / 2 + 10, size - 20, size - 20, 5);
    ctx.fill();
    // glyph
    ctx.fillStyle = "#f7e3bd";
    ctx.strokeStyle = "#f7e3bd";
    ctx.lineWidth = Math.max(2, size * 0.045);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const u = size / 100;
    if (glyph === "leaf") {
      ctx.beginPath();
      ctx.moveTo(0, -22 * u);
      ctx.bezierCurveTo(18 * u, -12 * u, 16 * u, 12 * u, 0, 24 * u);
      ctx.bezierCurveTo(-16 * u, 12 * u, -18 * u, -12 * u, 0, -22 * u);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -18 * u); ctx.lineTo(0, 18 * u); ctx.stroke();
    } else if (glyph === "coin") {
      ctx.beginPath(); ctx.arc(0, 0, 20 * u, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-11 * u, 0); ctx.lineTo(11 * u, 0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -11 * u); ctx.lineTo(0, 11 * u); ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -24 * u);
      ctx.bezierCurveTo(14 * u, -10 * u, 16 * u, 6 * u, 6 * u, 20 * u);
      ctx.bezierCurveTo(2 * u, 26 * u, -4 * u, 24 * u, -6 * u, 18 * u);
      ctx.bezierCurveTo(-16 * u, 10 * u, -14 * u, -8 * u, 0, -24 * u);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawTerrain() {
    if (terrainCanvas) ctx.drawImage(terrainCanvas, -Math.round(camX), 0);
  }

  // ------------------------------------------------------------------ plots & crops
  let currentTarget = null;
  function drawPlots() {
    currentTarget = state === "play" ? targetPlot() : null;
    for (const p of plots) drawPlot(p);
  }

  function drawPlot(p) {
    const cx = p.x + p.w / 2;
    const top = p.surface - 60;
    // ground shadow
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.beginPath(); ctx.ellipse(cx, p.surface + 2, p.w / 2 + 6, 6, 0, 0, Math.PI * 2); ctx.fill();

    const tilled = p.soil === "tilled" || p.soil === "crop";
    // bed wall
    const bg = ctx.createLinearGradient(0, top, 0, p.surface);
    if (p.soil === "grass") {
      bg.addColorStop(0, "#5f7340");
      bg.addColorStop(1, "#46542e");
    } else {
      bg.addColorStop(0, "#6a4b31");
      bg.addColorStop(1, "#46301f");
    }
    ctx.fillStyle = bg;
    roundRect(p.x + 2, top, p.w - 4, 60, 6);
    ctx.fill();

    // planting cap on top of the bed — crops emerge from here
    const capTop = top + 2, capH = 18;
    if (tilled) {
      ctx.fillStyle = "#5b422c";
      roundRect(p.x + 8, capTop, p.w - 16, capH, 4);
      ctx.fill();
      // furrows across the cap
      ctx.strokeStyle = "rgba(30,20,12,0.35)";
      ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const yy = capTop + 5.5 + i * 4;
        const inset = 14 + ((i * 17) % 22);
        const len = p.w - inset * 2 - (i % 2) * 16;
        ctx.beginPath();
        ctx.moveTo(p.x + inset, yy);
        ctx.quadraticCurveTo(p.x + inset + len / 2, yy + 3, p.x + inset + len, yy - 1);
        ctx.stroke();
      }
      // clods so the bed reads as tilled earth, not planks
      ctx.fillStyle = "rgba(38,25,15,0.28)";
      for (let i = 0; i < 8; i++) {
        const cxx = p.x + 18 + ((i * 37) % (p.w - 44));
        const cyy = capTop + 3 + ((i * 13) % 12);
        ctx.beginPath(); ctx.ellipse(cxx, cyy, 3.2, 2, 0.5, 0, Math.PI * 2); ctx.fill();
      }
      // cap highlight
      ctx.fillStyle = "rgba(210,170,120,0.14)";
      ctx.fillRect(p.x + 12, capTop + 2, p.w - 24, 2);
    } else {
      // grass-covered bed: green cap with tufts and soil patches
      ctx.fillStyle = "#6f8446";
      roundRect(p.x + 8, capTop, p.w - 16, capH, 4);
      ctx.fill();
      ctx.fillStyle = "#7f9552";
      roundRect(p.x + 8, capTop, p.w - 16, 6, 4);
      ctx.fill();
      ctx.strokeStyle = "#93a85f";
      ctx.lineWidth = 2;
      for (let i = 0; i < 7; i++) {
        const bx = p.x + 14 + i * ((p.w - 28) / 6);
        const bh = 5 + ((i * 7) % 7);
        ctx.beginPath();
        ctx.moveTo(bx, capTop + 4);
        ctx.lineTo(bx - 2.5, capTop + 4 - bh);
        ctx.moveTo(bx + 2, capTop + 4);
        ctx.lineTo(bx + 4, capTop + 4 - bh + 1);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(59,42,26,0.35)";
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.ellipse(p.x + 24 + i * 26, capTop + 12, 8, 3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // front face shading below the cap
    const faceTop = capTop + capH + 3;
    ctx.fillStyle = "rgba(0,0,0,0.13)";
    ctx.fillRect(p.x + 10, faceTop, p.w - 20, p.surface - 14 - faceTop);

    // rim
    ctx.fillStyle = tilled ? "#4a3826" : "#7c914e";
    ctx.fillRect(p.x - 2, p.surface - 10, p.w + 4, 10);
    ctx.fillStyle = tilled ? "#5d4630" : "#8fa85c";
    ctx.fillRect(p.x - 2, p.surface - 10, p.w + 4, 3);

    if (tilled) {
      // wooden board frame around the bed
      ctx.strokeStyle = "rgba(38,26,16,0.55)";
      ctx.lineWidth = 3;
      roundRect(p.x + 2, top + 1, p.w - 4, 58, 5);
      ctx.stroke();
      ctx.strokeStyle = "rgba(196,158,112,0.28)";
      ctx.lineWidth = 1.5;
      roundRect(p.x + 5.5, top + 4.5, p.w - 11, 53, 3.5);
      ctx.stroke();
    }

    if (p.crop) {
      drawCrop(p);
      if (p.crop.fert) {
        ctx.fillStyle = FERT[p.crop.fert].color;
        ctx.beginPath(); ctx.arc(p.x + p.w - 10, top + 9, 4, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (p.wateredFlash > 0) {
      ctx.globalAlpha = p.wateredFlash * 0.30;
      ctx.fillStyle = "#9fd8ff";
      roundRect(p.x + 6, top + 2, p.w - 12, 56, 4);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    if (p === currentTarget) {
      ctx.save();
      ctx.strokeStyle = "rgba(255,224,150,0.85)";
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.lineDashOffset = -skyTime * 18;
      roundRect(p.x - 6, top - 8, p.w + 12, 76, 10);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawGenericCrop(c, cx, base, prog, def) {
    const sway = Math.sin(skyTime * 2.1 + cx * 0.045) * (1.2 + prog * 1.6);
    const h = (def.height || 44) * (0.55 + 0.45 * prog);
    const leaf = def.leaf;
    const ink = def.ink;
    const glow = def.glow;
    const shape = def.shape || "herb";

    ctx.strokeStyle = leaf;
    ctx.lineWidth = 3.5;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(cx, base);
    ctx.quadraticCurveTo(cx + 3 + sway * 0.5, base - h * 0.62, cx + sway, base - h);
    ctx.stroke();

    const leafCount = shape === "herb" ? 3 : 4;
    for (let i = 0; i < leafCount; i++) {
      const t = 0.2 + i * 0.17;
      const ly = base - h * t;
      const side = i % 2 ? 1 : -1;
      const lx = cx + side * (7 + prog * 7) + sway * 0.8;
      ctx.globalAlpha = i % 2 ? 0.98 : 0.82;
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 9 + prog * 4, 4.5 + prog * 1.8, side * 0.65, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "rgba(15,25,15,0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    const tipX = cx + sway;
    const tipY = base - h;

    if (shape === "flower") {
      const petal = def.petal || ink;
      if (prog < 0.35) {
        ctx.fillStyle = petal;
        ctx.beginPath();
        ctx.ellipse(tipX, tipY - 2, 5 + prog * 4, 9 + prog * 8, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const grow = clamp((prog - 0.3) / 0.6, 0, 1);
        const n = 5;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 - Math.PI / 2;
          const px = tipX + Math.cos(a) * (5 + grow * 5);
          const py = tipY + Math.sin(a) * (4 + grow * 4);
          ctx.fillStyle = i % 2 ? petal : glow;
          ctx.beginPath();
          ctx.ellipse(px, py, 5 + grow * 2, 8 + grow * 3, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 3.5 + grow * 2, 0, Math.PI * 2);
        ctx.fill();
        if (prog > 0.9) {
          ctx.globalAlpha = 0.16 + 0.06 * Math.sin(skyTime * 2.6);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(tipX, tipY, 30 + grow * 6, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    } else if (shape === "fruit") {
      const fruit = def.fruit || ink;
      const grow = clamp((prog - 0.15) / 0.85, 0, 1);
      const fr = 6 + grow * (def.height || 44) * 0.16;
      ctx.fillStyle = fruit;
      ctx.beginPath();
      ctx.arc(tipX, tipY - 4, fr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,25,20,0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = leaf;
      ctx.beginPath();
      ctx.ellipse(tipX + 3, tipY - 10, 6, 3, -0.5, 0, Math.PI * 2);
      ctx.fill();
      if (grow > 0.45) {
        const sx = cx - 14 - prog * 6;
        const sy = base - h * 0.62;
        ctx.strokeStyle = leaf;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(cx, base);
        ctx.quadraticCurveTo(cx - 8, base - h * 0.4, sx, sy + fr * 0.8);
        ctx.stroke();
        ctx.fillStyle = fruit;
        ctx.beginPath();
        ctx.arc(sx, sy, fr * 0.72, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      if (prog > 0.9) {
        ctx.globalAlpha = 0.14 + 0.05 * Math.sin(skyTime * 2.4);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (shape === "grain") {
      const grain = def.grain || ink;
      const grow = clamp((prog - 0.1) / 0.9, 0, 1);
      const earH = (def.height || 44) * 0.62 * grow;
      for (let i = 0; i < 6; i++) {
        const t = i / 5;
        const gy = tipY + earH * (0.1 + t * 0.85);
        const spread = 3 + t * 9;
        for (const side of [-1, 1]) {
          ctx.fillStyle = i % 2 ? grain : ink;
          ctx.beginPath();
          ctx.ellipse(tipX + side * spread, gy, 4 + grow * 1.5, 7 + grow * 4, side * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.strokeStyle = def.glow;
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 4; i++) {
        const gy = tipY - earH * (0.2 + i * 0.18);
        ctx.beginPath();
        ctx.moveTo(tipX, gy);
        ctx.lineTo(tipX + 6, gy - 10);
        ctx.stroke();
      }
      if (prog > 0.9) {
        ctx.globalAlpha = 0.15 + 0.05 * Math.sin(skyTime * 2.2);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(tipX, tipY, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (shape === "root") {
      const grow = clamp(prog / 0.8, 0, 1);
      const bulbY = base - 10 - grow * 4;
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.ellipse(cx, bulbY, 10 + grow * 5, 12 + grow * 4, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = "rgba(30,25,15,0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.strokeStyle = leaf;
      ctx.lineWidth = 2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 4, bulbY + 8);
        ctx.quadraticCurveTo(cx + i * 10, base + 2, cx + i * 14, base + 4);
        ctx.stroke();
      }
      if (prog > 0.9) {
        ctx.globalAlpha = 0.16 + 0.05 * Math.sin(skyTime * 2.4);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, bulbY, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (shape === "mushroom") {
      const cap = def.cap || ink;
      const grow = clamp((prog - 0.1) / 0.9, 0, 1);
      const capY = tipY - 8 - grow * 4;
      ctx.strokeStyle = leaf;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX, capY);
      ctx.stroke();
      ctx.fillStyle = cap;
      ctx.beginPath();
      ctx.ellipse(tipX, capY, 12 + grow * 6, 8 + grow * 5, 0, Math.PI, 0);
      ctx.fill();
      ctx.strokeStyle = "rgba(20,25,20,0.35)";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = glow;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(tipX - 3, capY - 2, 2, 0, Math.PI * 2);
      ctx.arc(tipX + 5, capY + 2, 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else {
      const n = 3;
      for (let i = 0; i < n; i++) {
        const sx = cx + (i - 1) * 9 + sway * (0.4 + i * 0.2);
        const sh = h * (0.75 + (i % 2) * 0.25);
        ctx.strokeStyle = i % 2 ? leaf : ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(sx, base);
        ctx.quadraticCurveTo(sx + (i - 1) * 3, base - sh * 0.6, sx + sway, base - sh);
        ctx.stroke();
        ctx.fillStyle = i % 2 ? leaf : ink;
        for (let k = 0; k < 3; k++) {
          const ly = base - sh * (0.25 + k * 0.2);
          ctx.beginPath();
          ctx.ellipse(sx + (k % 2 ? 6 : -6) + sway, ly, 5, 2.6, 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
        if (prog > 0.7) {
          ctx.fillStyle = def.petal || glow;
          ctx.beginPath();
          ctx.arc(sx + sway, base - sh - 3, 2.5 + prog * 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      if (prog > 0.9) {
        ctx.globalAlpha = 0.14 + 0.05 * Math.sin(skyTime * 2.4);
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, base - h, 28, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  function drawCrop(p) {
    const c = p.crop;
    if (!c) return;
    const cx = p.x + p.w / 2;
    const base = p.surface - 58;
    const prog = c.progress;
    const sway = Math.sin(skyTime * 2.1 + cx * 0.045) * 1.8;
    const def = CROPS[c.type];

    if (c.type === "grass") {
      const h = 7 + prog * 46;
      ctx.strokeStyle = def.leaf;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      for (let i = -2; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * 5, base);
        ctx.quadraticCurveTo(cx + i * 7 + sway, base - h * 0.62, cx + i * 10 + sway * 1.6, base - h * (0.82 + 0.06 * Math.abs(i)));
        ctx.stroke();
      }
      if (prog > 0.72) {
        ctx.globalAlpha = clamp((prog - 0.72) / 0.28, 0, 1) * 0.9;
        ctx.strokeStyle = def.glow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(cx - 4, base);
        ctx.quadraticCurveTo(cx - 6 + sway, base - h * 0.7, cx - 9 + sway * 1.5, base - h * 0.95);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      if (prog > 0.9) {
        ctx.fillStyle = def.glow;
        ctx.globalAlpha = 0.20 + 0.08 * Math.sin(skyTime * 4);
        ctx.beginPath(); ctx.arc(cx, base - h - 6, 22, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (c.type === "lotus") {
      const h = 10 + prog * 34;
      ctx.strokeStyle = "#4f7f4a";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(cx, base); ctx.quadraticCurveTo(cx + 4, base - h * 0.6, cx + sway, base - h); ctx.stroke();
      // pads
      ctx.fillStyle = "#5d8a4f";
      ctx.beginPath(); ctx.ellipse(cx - 18, base + 2, 18, 7, -0.3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 16, base, 15, 6, 0.4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#6f9c5b";
      ctx.beginPath(); ctx.ellipse(cx - 20, base + 1, 10, 4, -0.3, 0, Math.PI * 2); ctx.fill();
      const bloomY = base - h - 4;
      if (prog < 0.45) {
        // bud
        ctx.fillStyle = "#d99ab8";
        ctx.beginPath(); ctx.ellipse(cx + sway, bloomY, 6, 12, 0.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#c98aa9"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx + sway, bloomY - 12); ctx.lineTo(cx + sway - 4, bloomY - 22); ctx.stroke();
      } else {
        const open = clamp((prog - 0.45) / 0.55, 0, 1);
        ctx.save();
        ctx.translate(cx + sway, bloomY);
        ctx.scale(1, 0.7 + open * 0.3);
        const petals = 7;
        for (let i = 0; i < petals; i++) {
          const a = (i / petals) * Math.PI * 2;
          ctx.save();
          ctx.rotate(a);
          ctx.fillStyle = i % 2 ? "#f2c6d6" : "#e7a7c4";
          ctx.beginPath();
          ctx.ellipse(0, -12 - open * 6, 7, 12 + open * 5, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.fillStyle = "#ffe08a";
        ctx.beginPath(); ctx.arc(0, 0, 5 + open * 2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        if (prog > 0.9) {
          ctx.globalAlpha = 0.22 + 0.08 * Math.sin(skyTime * 3);
          ctx.fillStyle = "#bfe8ff";
          ctx.beginPath(); ctx.arc(cx + sway, bloomY, 30, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
      }
    } else if (c.type === "gourd") {
      const h = 12 + prog * 40;
      // vine
      ctx.strokeStyle = "#4f7a45";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, base);
      ctx.bezierCurveTo(cx - 14, base - h * 0.5, cx + 18, base - h * 0.8, cx + 8 + sway, base - h - 14);
      ctx.stroke();
      // leaves
      ctx.fillStyle = "#5f8f52";
      ctx.beginPath(); ctx.ellipse(cx - 16, base - h * 0.45, 12, 6, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx + 14, base - h * 0.7, 11, 5, 0.7, 0, Math.PI * 2); ctx.fill();
      // gourds
      if (prog < 0.55) {
        ctx.fillStyle = "#7fa86a";
        ctx.beginPath(); ctx.ellipse(cx + 4 + sway, base - h - 10, 9, 14, 0.3, 0, Math.PI * 2); ctx.fill();
      } else {
        const n = 9;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + 0.4;
          const gx = cx + 6 + Math.cos(a) * (16 + (i % 3) * 5);
          const gy = base - h - 16 + Math.sin(a) * (10 + (i % 2) * 8);
          ctx.fillStyle = i % 3 === 0 ? "#c9a86a" : "#7fa86a";
          ctx.beginPath(); ctx.arc(gx, gy, 5 + (i % 2), 0, Math.PI * 2); ctx.fill();
        }
        ctx.globalAlpha = 0.18 + 0.06 * Math.sin(skyTime * 3);
        ctx.fillStyle = "#d9ffd9";
        ctx.beginPath(); ctx.arc(cx, base - h - 20, 26, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      }
    } else if (c.type === "jade") {
      const h = 14 + prog * 46;
      ctx.strokeStyle = "#3f6f4c";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, base);
      ctx.bezierCurveTo(cx - 18, base - h * 0.4, cx + 16, base - h * 0.7, cx + sway, base - h - 10);
      ctx.stroke();
      // jade leaves
      for (let i = 0; i < 4; i++) {
        const ly = base - h * (0.25 + i * 0.16);
        const lx = cx + (i % 2 ? 16 : -16) + Math.sin(i + skyTime) * 3;
        ctx.fillStyle = i % 2 ? "#4f9b6a" : "#3f8358";
        ctx.beginPath(); ctx.ellipse(lx, ly, 12, 6, i % 2 ? 0.7 : -0.7, 0, Math.PI * 2); ctx.fill();
      }
      // flowers
      const fc = base - h - 14;
      if (prog > 0.5) {
        const n = 5;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          ctx.fillStyle = i % 2 ? "#e8f7ee" : "#cdebd9";
          ctx.beginPath();
          ctx.ellipse(cx + Math.cos(a) * 8, fc + Math.sin(a) * 6, 5, 8, a, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "#ffe08a";
        ctx.beginPath(); ctx.arc(cx + sway, fc, 4, 0, Math.PI * 2); ctx.fill();
        if (prog > 0.9) {
          ctx.globalAlpha = 0.16 + 0.06 * Math.sin(skyTime * 2.6);
          ctx.fillStyle = "#d8fff0";
          ctx.beginPath(); ctx.arc(cx + sway, fc, 34, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 1;
        }
      } else {
        ctx.fillStyle = "#cfe8d8";
        ctx.beginPath(); ctx.ellipse(cx + sway, fc, 5, 9, 0.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    if (c.type !== "grass" && c.type !== "lotus" && c.type !== "gourd" && c.type !== "jade") {
      drawGenericCrop(c, cx, base, prog, def);
    }
  }

  // ------------------------------------------------------------------ actors
  function drawPlayer() {
    const key = player.anim === "attack" ? "pAttack" : player.anim === "jump" ? "pJump" : player.anim === "run" ? "pRun" : "pIdle";
    const sheet = S[key];
    if (!sheet) return;
    let idx = 0;
    if (player.anim === "run") idx = Math.floor(player.animT * 12) % sheet.frames.length;
    else if (player.anim === "attack") idx = Math.floor((0.34 - player.attackT) * 18) % sheet.frames.length;
    else if (player.anim === "jump") idx = sheet.frames.length > 1 ? Math.floor(player.animT * 8) % 2 : 0;
    else idx = Math.floor(player.animT * 5) % sheet.frames.length;
    const f = sheet.frames[idx];
    const feetY = player.y + player.h;
    const air = player.onGround ? 1 : 0.78;

    ctx.fillStyle = `rgba(0,0,0,${0.30 * air})`;
    ctx.beginPath();
    ctx.ellipse(player.x, feetY + 3, 20 * air, 6 * air, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(player.x, feetY);
    if (player.dir < 0) ctx.scale(-1, 1);
    ctx.drawImage(
      sheet.img,
      f.x, f.y, f.w, f.h,
      -sheet.pivot.x * sheet.scale, -sheet.pivot.y * sheet.scale,
      f.w * sheet.scale, f.h * sheet.scale
    );
    ctx.restore();
  }

  function drawAttackArc() {
    if (player.attackT <= 0) return;
    const a = clamp(player.attackT / 0.34, 0, 1);
    ctx.save();
    ctx.translate(player.x, player.y + 34);
    ctx.scale(player.dir, 1);
    const g = ctx.createLinearGradient(0, -60, 0, 60);
    g.addColorStop(0, `rgba(255,255,255,${0.9 * a})`);
    g.addColorStop(0.5, `rgba(255,230,160,${0.55 * a})`);
    g.addColorStop(1, "rgba(255,230,160,0)");
    ctx.strokeStyle = g;
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(0, 0, 74, -0.85, 0.85);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 54, -0.6, 0.6);
    ctx.stroke();
    ctx.restore();
  }

  function drawPests() {
    for (const pt of pests) {
      if (pt.dead) continue;
      const wing = Math.sin(pt.flap) * 0.55;
      const g = ctx.createRadialGradient(pt.x, pt.y, 0, pt.x, pt.y, 24);
      g.addColorStop(0, "rgba(200,240,255,0.30)");
      g.addColorStop(1, "rgba(200,240,255,0)");
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, 24, 0, Math.PI * 2); ctx.fill();

      ctx.save();
      ctx.fillStyle = "#e6f3ff";
      ctx.beginPath(); ctx.ellipse(pt.x - 4, pt.y, 6, 4 + wing * 4, -0.5, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(pt.x + 4, pt.y, 6, 4 + wing * 4, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#93a7b4";
      ctx.fillRect(pt.x - 1.5, pt.y - 4, 3, 8);
      ctx.restore();
    }
  }

  function drawShopNPC() {
    const x = shop.npcX;
    const feet = GROUND_Y;
    const bob = Math.sin(skyTime * 2) * 2;
    ctx.fillStyle = "rgba(0,0,0,0.30)";
    ctx.beginPath(); ctx.ellipse(x, feet + 2, 24, 7, 0, 0, Math.PI * 2); ctx.fill();

    // robe
    ctx.fillStyle = "#4b4b58";
    ctx.beginPath();
    ctx.moveTo(x - 17, feet - 44 + bob);
    ctx.lineTo(x + 17, feet - 44 + bob);
    ctx.lineTo(x + 13, feet - 4);
    ctx.lineTo(x - 13, feet - 4);
    ctx.closePath();
    ctx.fill();
    // hood
    ctx.fillStyle = "#2f2f3a";
    ctx.beginPath();
    ctx.arc(x, feet - 56 + bob, 16, Math.PI, 0);
    ctx.lineTo(x + 16, feet - 44 + bob);
    ctx.lineTo(x - 16, feet - 44 + bob);
    ctx.closePath();
    ctx.fill();
    // face shadow
    ctx.fillStyle = "#1b1b22";
    ctx.beginPath(); ctx.arc(x - 2, feet - 52 + bob, 8, 0, Math.PI * 2); ctx.fill();
    // lantern
    const lx = x + 24, ly = feet - 46 + bob;
    const lg = ctx.createRadialGradient(lx, ly, 0, lx, ly, 26);
    lg.addColorStop(0, "rgba(255,214,140,0.55)");
    lg.addColorStop(1, "rgba(255,214,140,0)");
    ctx.fillStyle = lg;
    ctx.beginPath(); ctx.arc(lx, ly, 26, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#ffd98a";
    ctx.fillRect(lx - 5, ly - 7, 10, 14);
    ctx.fillStyle = "#6b4a2a";
    ctx.fillRect(lx - 7, ly - 10, 14, 4);
    ctx.fillRect(lx - 7, ly + 5, 14, 4);

    if (state === "play" && distToShop() < 210) {
      ctx.save();
      ctx.globalAlpha = 0.75 + 0.25 * Math.sin(skyTime * 6);
      drawText("E: bicara", x, feet - 108 + bob, 13, "#ffe6a8");
      ctx.restore();
    }
    if (state === "shop") {
      ctx.save();
      ctx.strokeStyle = "rgba(255,224,150,0.9)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(x, feet - 60, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  }

  function drawParticles() {
    for (const pt of particles) {
      const a = clamp(pt.life / pt.max, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.4 + a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloats() {
    for (const f of floats) {
      ctx.globalAlpha = clamp(f.life / f.max, 0, 1);
      drawText(f.text, f.x, f.y, f.size, f.color, "center", 700);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ HUD
  function drawToolIcon(kind, cx, cy, cropKey) {
    ctx.save();
    ctx.translate(cx, cy);
    if (kind === 1) {
      // bajakan
      ctx.strokeStyle = "#d8c9a8";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-2, 16); ctx.lineTo(2, -12); ctx.stroke();
      ctx.fillStyle = "#a9b4c0";
      ctx.beginPath();
      ctx.moveTo(2, -12); ctx.lineTo(-10, -18); ctx.lineTo(-8, -8); ctx.closePath(); ctx.fill();
    } else if (kind === 2) {
      // gangguan
      ctx.fillStyle = "#9fb8c9";
      ctx.beginPath();
      ctx.moveTo(-9, -8); ctx.lineTo(9, -8); ctx.lineTo(7, 12); ctx.lineTo(-7, 12);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#cfe3ee"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(9, -6); ctx.lineTo(17, -14); ctx.stroke();
      ctx.fillStyle = "#bfe8ff";
      ctx.beginPath(); ctx.arc(18, -18, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(14, -24, 2.5, 0, Math.PI * 2); ctx.fill();
    } else if (kind === TOOL_HARVEST) {
      // panen
      ctx.strokeStyle = "#c9a86a";
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-14, 14); ctx.lineTo(10, -14); ctx.stroke();
      ctx.strokeStyle = "#e8d7b0";
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(8, -10, 12, -1.2, 1.1); ctx.stroke();
    } else if (kind === TOOL_FERT) {
      // pupuk: karung
      ctx.fillStyle = "#a8875a";
      ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(10, -4); ctx.lineTo(12, 14); ctx.lineTo(-12, 14); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#6b4a2f"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-6, -4); ctx.quadraticCurveTo(0, -12, 6, -4); ctx.stroke();
      ctx.fillStyle = "#6fb36a";
      ctx.beginPath(); ctx.arc(0, 4, 3, 0, Math.PI * 2); ctx.fill();
    } else {
      // benih
      const c = cropKey ? CROPS[cropKey] : CROPS.grass;
      ctx.fillStyle = "#6b4a2f";
      ctx.beginPath(); ctx.ellipse(0, 12, 9, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = c.leaf;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(0, 10); ctx.lineTo(0, -2); ctx.stroke();
      ctx.fillStyle = c.ink;
      ctx.beginPath(); ctx.ellipse(-5, -5, 5, 3, -0.6, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(5, -7, 5, 3, 0.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  let quickSeeds = ["grass", "lotus", "gourd", "jade"];
  function hotbarMeta() {
    return [
      { kind: TOOL_HOE, label: "Bajakan" },
      { kind: TOOL_WATER, label: "Penyiram" },
      ...quickSeeds.map((key) => ({ kind: 3 + SEED_KEYS.indexOf(key), crop: key, label: CROPS[key].name })),
      { kind: TOOL_FERT, label: "Pupuk", fert: true },
      { kind: TOOL_HARVEST, label: "Panen" },
    ];
  }

  function drawHUD() {
    if (state === "title") return;
    // top scrim
    const scrim = ctx.createLinearGradient(0, 0, 0, 150);
    scrim.addColorStop(0, "rgba(5,7,6,0.62)");
    scrim.addColorStop(1, "rgba(5,7,6,0)");
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, 150);

    // stones panel
    roundRect(18, 16, 322, 104, 12);
    ctx.fillStyle = "rgba(6,9,8,0.62)";
    ctx.fill();
    ctx.strokeStyle = "rgba(217,179,108,0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // gem
    ctx.fillStyle = "#d9b36c";
    ctx.beginPath();
    ctx.moveTo(46, 38); ctx.lineTo(58, 48); ctx.lineTo(46, 60); ctx.lineTo(34, 48);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = "rgba(255,240,200,0.7)";
    ctx.beginPath(); ctx.moveTo(42, 44); ctx.lineTo(48, 48); ctx.lineTo(42, 52); ctx.closePath(); ctx.fill();

    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "700 26px Georgia, serif";
    ctx.fillStyle = "#f3e9cf";
    ctx.fillText(fmt(stones), 68, 46);
    const numW = ctx.measureText(fmt(stones)).width;
    ctx.font = "600 12px Georgia, serif";
    ctx.fillStyle = "#d9b36c";
    const goalText = "Batu Roh";
    ctx.fillText(goalText, 68 + numW + 10, 48);

    // progress
    roundRect(30, 77, 200, 12, 6);
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.fill();
    const nextSeal = SEAL_DEFS.find((def, i) => !save.seals[i]);
    const gotNext = nextSeal ? (save.counts[nextSeal.type] || 0) : 0;
    const ratio = nextSeal ? clamp(gotNext / Math.max(1, nextSeal.need), 0, 1) : 1;
    if (ratio > 0) {
      const bg = ctx.createLinearGradient(30, 0, 200, 0);
      bg.addColorStop(0, "#a97b3c");
      bg.addColorStop(1, "#f0d49a");
      ctx.fillStyle = bg;
      roundRect(30, 77, 170 * ratio, 12, 6);
      ctx.fill();
    }
    if (nextSeal) {
      ctx.font = "600 9px system-ui, sans-serif";
      ctx.fillStyle = "rgba(239,230,207,0.72)";
      ctx.fillText(`${nextSeal.label.toUpperCase()} ${gotNext}/${nextSeal.need}`, 206, 83);
    }
    const sealsDone = save.seals.filter(Boolean).length;
    SEAL_DEFS.forEach((def, i) => {
      drawSeal(34 + i * 30, 102, 26, def.glyph, save.seals[i] ? 1 : 0.15, false);
    });
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.fillStyle = "rgba(239,230,207,0.78)";
    ctx.fillText(`METERAI ${sealsDone}/3`, 128, 102);

    // season chip
    const sc = SEASONS[season];
    roundRect(W - 232, 16, 214, 48, 12);
    ctx.fillStyle = "rgba(6,9,8,0.62)";
    ctx.fill();
    ctx.strokeStyle = "rgba(217,179,108,0.28)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = sc.color;
    ctx.beginPath();
    ctx.arc(W - 211, 38, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "700 13px Georgia, serif";
    ctx.fillStyle = "#f3e9cf";
    ctx.fillText(`MUSIM ${sc.name.toUpperCase()}`, W - 194, 34);
    const nextSc = SEASONS[(season + 1) % SEASONS.length];
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillStyle = "rgba(239,230,207,0.62)";
    ctx.fillText(`→ ${nextSc.name} dalam ${Math.max(0, Math.ceil(sc.length - seasonT))}s`, W - 194, 52);

    // tool bar
    const TOOL_META = hotbarMeta();
    const slotW = 66, gap = 8, n = TOOL_META.length;
    const totalW = n * slotW + (n - 1) * gap;
    const startX = (W - totalW) / 2;
    const slotY = 452;
    roundRect(startX - 14, slotY - 14, totalW + 28, 88, 14);
    ctx.fillStyle = "rgba(6,9,8,0.66)";
    ctx.fill();
    ctx.strokeStyle = "rgba(217,179,108,0.22)";
    ctx.stroke();

    TOOL_META.forEach((t, i) => {
      const x = startX + i * (slotW + gap);
      const selected = tool === t.kind;
      if (selected) {
        ctx.fillStyle = "rgba(217,179,108,0.16)";
        roundRect(x - 3, slotY - 3, slotW + 6, 76, 10);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,224,150,0.95)";
        ctx.lineWidth = 2;
        roundRect(x - 3, slotY - 3, slotW + 6, 76, 10);
        ctx.stroke();
        ctx.lineWidth = 1;
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.035)";
        roundRect(x - 3, slotY - 3, slotW + 6, 76, 10);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.08)";
        ctx.stroke();
      }

      ctx.font = "600 10px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(239,230,207,0.55)";
      ctx.fillText(String(i + 1), x + 6, slotY + 12);

      if (t.crop) {
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(239,230,207,0.6)";
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.fillText("x" + (save.stock[t.crop] || 0), x + slotW - 6, slotY + 12);
      }

      if (t.fert) {
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(239,230,207,0.6)";
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.fillText("x" + (save.stock[FERT_KEYS[fertSel]] || 0), x + slotW - 6, slotY + 12);
      }
      if (t.crop && (save.stock[t.crop] || 0) === 0) ctx.globalAlpha = 0.35;
      if (t.fert && (save.stock[FERT_KEYS[fertSel]] || 0) === 0) ctx.globalAlpha = 0.35;
      drawToolIcon(t.kind, x + slotW / 2, slotY + 38, t.crop);
      ctx.globalAlpha = 1;
    });

    // selected slot is highlighted in the bar; the toast carries its name

    // message / toast
    if (messageT > 0) {
      const a = clamp(messageT, 0, 1);
      ctx.font = "600 16px Georgia, serif";
      const tw = ctx.measureText(message).width + 34;
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(6,9,8,0.78)";
      roundRect(W / 2 - tw / 2, 138, tw, 34, 17);
      ctx.fill();
      ctx.strokeStyle = "rgba(217,179,108,0.35)";
      ctx.stroke();
      ctx.fillStyle = messageColor;
      ctx.fillText(message, W / 2, 157);
      ctx.globalAlpha = 1;
    }
    if (toastT > 0) {
      const a = clamp(toastT, 0, 1);
      ctx.globalAlpha = a * 0.95;
      ctx.font = "600 12px system-ui, sans-serif";
      ctx.fillStyle = "#f0d9a8";
      ctx.fillText(toast, W / 2, 184);
      ctx.globalAlpha = 1;
    }

    // banner
    if (bannerT > 0) {
      const a = clamp(bannerT / 0.4, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(8,10,9,0.82)";
      roundRect(W / 2 - 300, 122, 600, 54, 8);
      ctx.fill();
      ctx.strokeStyle = "rgba(217,179,108,0.7)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.lineWidth = 1;
      drawText(banner, W / 2, 149, 23, "#ffe6a8");
      ctx.globalAlpha = 1;
    }

    // seal flash
    if (state === "seal") {
      const fl = ctx.createRadialGradient(W / 2, H / 2, 60, W / 2, H / 2, 620);
      fl.addColorStop(0, `rgba(255,190,120,${0.18 * sealProgress})`);
      fl.addColorStop(1, "rgba(255,120,80,0)");
      ctx.fillStyle = fl;
      ctx.fillRect(0, 0, W, H);
    }

    // mute hint
    ctx.textAlign = "right";
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillStyle = "rgba(239,230,207,0.6)";
    ctx.fillText(Audio.muted ? "SUARA MATI (M)" : "M: bunyi", W - 18, H - 12);
  }

  // ------------------------------------------------------------------ main loop
  function render() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawTerrain();
    drawPlots();
    drawShopNPC();
    drawPests();
    drawPlayer();
    drawAttackArc();
    drawParticles();
    drawFloats();
    drawHUD();
    if (vignette) ctx.drawImage(vignette, 0, 0);
  }

  let lastTs = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (!lastTs) lastTs = ts;
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    dt = Math.min(dt, 0.05);

    if (state === "play") {
      update(dt);
      runTime += dt;
    } else if (state === "seal") {
      update(dt);
    } else if (state === "title") {
      time += dt;
      updateFx(dt);
    } else if (state === "paused" || state === "shop" || state === "won") {
      updateFx(dt);
    }
    render();
  }

  function hideScreensAll() {
    screenEl.hidden = true;
  }

  function startGame() {
    hideScreensAll();
    state = "play";
    stones = save.stones;
    runTime = 0;
    season = 0; seasonT = 0; banner = ""; bannerT = 0;
    player.x = 200;
    player.y = GROUND_Y - player.h;
    player.vx = 0; player.vy = 0; player.safeX = 200;
    player.dir = 1; player.anim = "idle"; player.animT = 0;
    player.attackT = 0; player.attackCd = 0; player.jumpBuf = 0;
    tool = TOOL_HOE;
    camX = 0;
    pests = []; particles = []; floats = [];
    pestTimer = 12;
    sprinkT = 25;
    banner = "TANAM · SIRAM · PANEN";
    bannerT = 2.6;
    message = ""; messageT = 0;
    for (const p of plots) { p.crop = null; p.soil = "grass"; p.wateredFlash = 0; }
    save.seals = [false, false, false];
    save.counts = { grass: 0, lotus: 0, gourd: 0, jade: 0 };
    persist();
    Audio.init();
    if (!audioLoaded) { audioLoaded = true; Audio.load(); }
    Audio.sfx("ui", 0.5);
  }

  function pauseGame() {
    if (state !== "play") return;
    state = "paused";
    showPause();
  }
  function resumeGame() {
    if (state !== "paused") return;
    state = "play";
    hideScreens();
  }

  // ------------------------------------------------------------------ UI wiring
  document.querySelectorAll("[data-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      Audio.init();
      if (!audioLoaded) { audioLoaded = true; Audio.load(); }
      const a = btn.dataset.action;
      if (a === "start" || a === "restart") startGame();
      else if (a === "resume") resumeGame();
      else if (a === "title") { state = "title"; showTitle(); camX = 0; }
      else if (a === "close-shop") closeShop();
    });
  });
  window.addEventListener("pointerdown", () => {
    Audio.init();
    if (!audioLoaded) { audioLoaded = true; Audio.load(); }
  }, { passive: true });

  // ------------------------------------------------------------------ boot
  (async function boot() {
    try {
      await sheetsReady;
      for (const k of Object.keys(SHEETS)) S[k] = await sheetPromise(k);
      prerenderTerrain();
      prepareBackground();
      fogSprite = makeFog();
      vignette = makeVignette();
    } catch (err) {
      console.error("boot failed", err);
    }
    showTitle();
    requestAnimationFrame(frame);
  })();

  // ------------------------------------------------------------------ debug hook (inert during play)
  window.__farm = {
    get state() { return state; },
    get stones() { return stones; },
    get stock() { return save.stock; },

    get harvested() { return save.harvested; },
    get tool() { return tool; },
    player, plots, pests,
    start: startGame,
    setStones: (v) => { stones = v; },
    setTool: (t) => { tool = t; },
    toolFor: (key) => 3 + SEED_KEYS.indexOf(key),
    setSeason: (i) => { season = ((i % 4) + 4) % 4; seasonT = 0; },
    setSeasonT: (t) => { seasonT = t; },
    setStock: (key, n) => { save.stock[key] = n; },
    grant: (n = 99) => { SEED_KEYS.forEach((k) => { save.stock[k] = n; }); },
    season: () => ({ index: season, name: SEASONS[season].name, t: seasonT }),
    banner: () => ({ text: banner, t: bannerT }),
    plantAll: () => {
      plots.forEach((p, i) => {
        if (!p.crop) {
          p.soil = "tilled";
          p.crop = { type: SEED_KEYS[i % SEED_KEYS.length], progress: 0, water: 100, time: CROPS[SEED_KEYS[i % SEED_KEYS.length]].time };
        }
      });
    },
    ripen: (secs = 100) => {
      for (const p of plots) if (p.crop) p.crop.progress = Math.min(1, p.crop.progress + secs);
    },
    harvestAll: () => {
      for (const p of plots) if (p.crop && p.crop.progress >= 1) harvestCrop(p);
    },
    goTo: (x, surface) => {
      player.x = x;
      player.y = (surface || GROUND_Y) - player.h;
      player.vx = 0; player.vy = 0;
    },
    useTool, attack, openShop, closeShop,
    save: () => persist(),
  };
})();
