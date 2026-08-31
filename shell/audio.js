/* =========================================================
   ドパゲーム 共通シェル : audio.js
   WebAudio によるオシレータ合成SE + 速度連動テンポBGM
   外部音源ファイル不要 = 完全オフライン動作
   ========================================================= */
(function (global) {
  'use strict';

  var PENTA = [0, 3, 5, 7, 10];               // マイナーペンタトニック
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  function DopaAudio(storeKey) {
    this.key    = (storeKey || 'dopa') + '.muted';
    this.ctx    = null;
    this.master = null;
    this.seBus  = null;
    this.bgmBus = null;
    this.noise  = null;
    this.muted  = false;
    this.intensity = 0;
    this._step  = 0;
    this._next  = 0;
    this._timer = null;
    this._bgmOn = false;
    try { this.muted = localStorage.getItem(this.key) === '1'; } catch (e) {}
  }

  /* ---------- 初期化（初回ユーザー操作時） ---------- */
  DopaAudio.prototype.unlock = function () {
    if (!this.ctx) {
      var AC = global.AudioContext || global.webkitAudioContext;
      if (!AC) return false;
      try { this.ctx = new AC(); } catch (e) { return false; }

      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.85;
      this.master.connect(this.ctx.destination);

      this.seBus = this.ctx.createGain();
      this.seBus.gain.value = 0.9;
      this.seBus.connect(this.master);

      this.bgmBus = this.ctx.createGain();
      this.bgmBus.gain.value = 0.0;
      this.bgmBus.connect(this.master);

      // ホワイトノイズバッファ（1回だけ生成して使い回す）
      var len = Math.floor(this.ctx.sampleRate * 0.6);
      var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return true;
  };

  DopaAudio.prototype.setMuted = function (m) {
    this.muted = !!m;
    try { localStorage.setItem(this.key, this.muted ? '1' : '0'); } catch (e) {}
    if (this.master) {
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.85, t, 0.03);
    }
  };
  DopaAudio.prototype.toggleMute = function () { this.setMuted(!this.muted); return this.muted; };

  /* ---------- 汎用トーン ---------- */
  DopaAudio.prototype.tone = function (o) {
    if (!this.ctx || this.muted) return;
    var c = this.ctx, t0 = c.currentTime + (o.delay || 0);
    var dur = o.dur != null ? o.dur : 0.12;
    var osc = c.createOscillator();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.f0, t0);
    if (o.f1 != null) {
      if (o.exp !== false && o.f1 > 0 && o.f0 > 0) osc.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur);
      else osc.frequency.linearRampToValueAtTime(o.f1, t0 + dur);
    }
    var g = c.createGain();
    var vol = (o.vol != null ? o.vol : 0.3);
    var atk = o.attack != null ? o.attack : 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    var node = osc;
    if (o.cutoff) {
      var f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(o.cutoff, t0);
      if (o.cutoff1) f.frequency.exponentialRampToValueAtTime(o.cutoff1, t0 + dur);
      osc.connect(f); node = f;
    }
    node.connect(g);
    g.connect(o.bus || this.seBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  DopaAudio.prototype.hit = function (o) {
    if (!this.ctx || this.muted || !this.noise) return;
    o = o || {};
    var c = this.ctx, t0 = c.currentTime + (o.delay || 0);
    var dur = o.dur != null ? o.dur : 0.16;
    var src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = o.rate || 1;
    var f = c.createBiquadFilter();
    f.type = o.filter || 'bandpass';
    f.frequency.setValueAtTime(o.f0 || 1800, t0);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t0 + dur);
    f.Q.value = o.q != null ? o.q : 1.1;
    var g = c.createGain();
    g.gain.setValueAtTime(o.vol != null ? o.vol : 0.25, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || this.seBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  };

  /* ---------- 効果音プリセット ---------- */
  DopaAudio.prototype.play = function (name, o) {
    if (!this.ctx || this.muted) return;
    o = o || {};
    var lv = o.level || 0;   // コンボ段位など
    switch (name) {
      case 'jump':
        this.tone({ type: 'square', f0: 420, f1: 880, dur: 0.1, vol: 0.16, cutoff: 3000 });
        this.hit({ f0: 900, f1: 260, dur: 0.07, vol: 0.07 });
        break;
      case 'jump2':
        this.tone({ type: 'square', f0: 640, f1: 1320, dur: 0.11, vol: 0.16, cutoff: 4200 });
        this.tone({ type: 'triangle', f0: 1280, f1: 1900, dur: 0.09, vol: 0.1, delay: 0.02 });
        break;
      case 'land':
        this.hit({ f0: 260, f1: 90, dur: 0.09, vol: 0.11, filter: 'lowpass', q: 0.6 });
        break;
      case 'near': {
        // コンボが伸びるほど音程が上がり続ける（無限に気持ちいい）
        var deg = lv % PENTA.length, oct = Math.floor(lv / PENTA.length);
        var m = 69 + PENTA[deg] + 12 * Math.min(3, oct);
        var f = mtof(m);
        this.tone({ type: 'triangle', f0: f, dur: 0.19, vol: 0.24 });
        this.tone({ type: 'sine', f0: f * 2, dur: 0.26, vol: 0.13, delay: 0.012 });
        this.tone({ type: 'sine', f0: f * 3, dur: 0.14, vol: 0.06, delay: 0.03 });
        this.hit({ f0: 5200, f1: 2200, dur: 0.07, vol: 0.06, q: 2 });
        break;
      }
      case 'perfect':
        this.tone({ type: 'triangle', f0: mtof(88), dur: 0.28, vol: 0.2 });
        this.tone({ type: 'sine', f0: mtof(95), dur: 0.34, vol: 0.12, delay: 0.05 });
        break;
      case 'stage':
        [0, 5, 7, 12].forEach(function (n, i) {
          this.tone({ type: 'square', f0: mtof(69 + n), dur: 0.22, vol: 0.16, delay: i * 0.07, cutoff: 5200 });
          this.tone({ type: 'sine', f0: mtof(81 + n), dur: 0.3, vol: 0.09, delay: i * 0.07 });
        }, this);
        this.hit({ f0: 7000, f1: 900, dur: 0.5, vol: 0.09, q: 0.6 });
        break;
      case 'record':
        [0, 4, 7, 12, 16, 19].forEach(function (n, i) {
          this.tone({ type: 'square', f0: mtof(69 + n), dur: 0.4, vol: 0.19, delay: i * 0.075, cutoff: 6000 });
          this.tone({ type: 'triangle', f0: mtof(81 + n), dur: 0.5, vol: 0.12, delay: i * 0.075 });
        }, this);
        this.hit({ f0: 9000, f1: 700, dur: 1.1, vol: 0.12, q: 0.4 });
        break;
      case 'die':
        this.tone({ type: 'sawtooth', f0: 420, f1: 46, dur: 0.6, vol: 0.28, cutoff: 2600, cutoff1: 300 });
        this.tone({ type: 'square', f0: 210, f1: 30, dur: 0.7, vol: 0.16 });
        this.hit({ f0: 2400, f1: 120, dur: 0.42, vol: 0.24, q: 0.5 });
        break;
      case 'ui':
        this.tone({ type: 'square', f0: 880, f1: 1320, dur: 0.06, vol: 0.13 });
        break;
      case 'copy':
        this.tone({ type: 'triangle', f0: mtof(76), dur: 0.12, vol: 0.16 });
        this.tone({ type: 'triangle', f0: mtof(83), dur: 0.18, vol: 0.14, delay: 0.08 });
        break;
    }
  };

  /* =========================================================
     BGM : 16分ステップシーケンサ（先読みスケジューリング）
     intensity 0→1 で BPM・音数・厚みが増していく
     ========================================================= */
  DopaAudio.prototype.setIntensity = function (v) {
    this.intensity = Math.max(0, Math.min(1, v));
  };

  DopaAudio.prototype.startBgm = function () {
    if (!this.ctx || this._bgmOn) return;
    this._bgmOn = true;
    this._step = 0;
    this._next = this.ctx.currentTime + 0.06;
    this.bgmBus.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.25);
    var self = this;
    this._timer = setInterval(function () { self._sched(); }, 25);
  };

  DopaAudio.prototype.stopBgm = function (fade) {
    if (!this._bgmOn) return;
    this._bgmOn = false;
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
    if (this.bgmBus) this.bgmBus.gain.setTargetAtTime(0, this.ctx.currentTime, fade == null ? 0.12 : fade);
  };

  DopaAudio.prototype._sched = function () {
    if (!this.ctx || !this._bgmOn) return;
    var bpm = 118 + this.intensity * 152;             // 118 → 270 BPM
    var st  = 60 / bpm / 4;                           // 16分音符長
    var now = this.ctx.currentTime;
    var guard = 0;
    while (this._next < now + 0.12 && guard++ < 48) {
      this._note(this._step, this._next, st);
      this._step = (this._step + 1) % 32;
      this._next += st;
    }
    if (this._next < now) this._next = now + st;      // タブ復帰時のリセット
  };

  DopaAudio.prototype._note = function (s, t, st) {
    if (this.muted) return;
    var I = this.intensity;
    var bus = this.bgmBus;
    var root = 45;                                     // A2
    var i16 = s % 16;

    // --- ベース（4つ打ち） ---
    if (i16 % 4 === 0) {
      var bn = (s < 16) ? root : root + (s % 8 < 4 ? 0 : 3);
      this.tone({
        type: 'square', f0: mtof(bn), f1: mtof(bn) * 0.98, dur: st * 2.1,
        vol: 0.2 + I * 0.1, cutoff: 320 + I * 900, delay: t - this.ctx.currentTime, bus: bus, exp: false
      });
    }
    // --- キック ---
    if (i16 === 0 || i16 === 8 || (I > 0.45 && i16 === 6)) {
      this.tone({ type: 'sine', f0: 150, f1: 42, dur: 0.13, vol: 0.3, delay: t - this.ctx.currentTime, bus: bus });
    }
    // --- ハイハット（速くなるほど細かく） ---
    var hatEvery = I > 0.6 ? 1 : (I > 0.28 ? 2 : 4);
    if (i16 % hatEvery === (hatEvery > 1 ? hatEvery / 2 | 0 : 0)) {
      this.hit({ f0: 8200, dur: 0.028, vol: 0.035 + I * 0.045, q: 2.5,
                 delay: t - this.ctx.currentTime, bus: bus });
    }
    // --- アルペジオ（intensity で厚みが増す） ---
    var arp = [0, 3, 7, 10, 12, 10, 7, 3];
    if (i16 % 2 === 0 || I > 0.5) {
      var idx = (s + (s >> 4)) % arp.length;
      var m = root + 24 + arp[idx] + (I > 0.72 ? 12 : 0);
      this.tone({
        type: I > 0.5 ? 'sawtooth' : 'triangle',
        f0: mtof(m), dur: st * (I > 0.5 ? 1.1 : 1.7),
        vol: 0.055 + I * 0.075,
        cutoff: 900 + I * 5200,
        delay: t - this.ctx.currentTime, bus: bus
      });
    }
    // --- 高速域のリード ---
    if (I > 0.82 && i16 % 8 === 7) {
      this.tone({ type: 'sawtooth', f0: mtof(root + 36), f1: mtof(root + 43),
                  dur: st * 3, vol: 0.07, cutoff: 5200,
                  delay: t - this.ctx.currentTime, bus: bus });
    }
  };

  global.DopaAudio = DopaAudio;
})(window);
