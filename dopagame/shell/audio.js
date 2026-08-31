/*!
 * ドパゲーム シェル: audio.js
 * Web Audio API で効果音をその場で合成する（音源ファイル不要・通信ゼロ）。
 * AudioContext は最初のユーザー操作で生成し、モバイルの自動再生制限を回避する。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  function Sfx() {
    this.ctx = null;
    this.master = null;
    this.muted = !!Dopa.storage.get('muted', false);
    this.noiseBuf = null;
  }

  Sfx.prototype._ensure = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    var AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      this.ctx = new AC();
    } catch (e) {
      return null;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    // 音を大量に重ねても割れないようにリミッターを噛ませる
    var comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 12;
    comp.ratio.value = 12;
    comp.attack.value = 0.003;
    comp.release.value = 0.18;
    this.master.connect(comp);
    comp.connect(this.ctx.destination);
    return this.ctx;
  };

  /** 最初のタップ/キー入力から呼ぶ（音の解禁） */
  Sfx.prototype.unlock = function () { this._ensure(); };

  Sfx.prototype.setMuted = function (m) {
    this.muted = !!m;
    Dopa.storage.set('muted', this.muted);
    if (this.master) {
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.55, t, 0.02);
    }
    return this.muted;
  };

  Sfx.prototype.toggleMute = function () { return this.setMuted(!this.muted); };

  /** 単発のオシレータ音 */
  Sfx.prototype.tone = function (o) {
    var ctx = this._ensure();
    if (!ctx || this.muted) return;
    var t0 = ctx.currentTime + (o.delay || 0);
    var dur = o.dur || 0.12;
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = o.type || 'square';
    osc.frequency.setValueAtTime(o.freq, t0);
    if (o.to) {
      if (o.slide === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.to), t0 + dur);
      else osc.frequency.linearRampToValueAtTime(Math.max(1, o.to), t0 + dur);
    }
    var vol = (o.vol == null ? 0.3 : o.vol);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.02, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    if (o.detune) osc.detune.value = o.detune;
    gain.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  };

  /** ノイズ（爆発・ヒット用） */
  Sfx.prototype.noise = function (o) {
    o = o || {};
    var ctx = this._ensure();
    if (!ctx || this.muted) return;
    if (!this.noiseBuf) {
      var len = Math.floor(ctx.sampleRate * 0.5);
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    var t0 = ctx.currentTime + (o.delay || 0);
    var dur = o.dur || 0.2;
    var src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    var filt = ctx.createBiquadFilter();
    filt.type = o.filter || 'bandpass';
    filt.frequency.setValueAtTime(o.freq || 1200, t0);
    if (o.to) filt.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + dur);
    filt.Q.value = o.q == null ? 1 : o.q;
    var gain = ctx.createGain();
    var vol = o.vol == null ? 0.25 : o.vol;
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filt); filt.connect(gain); gain.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  };

  /** 音階を並べて鳴らす（ファンファーレ用） */
  Sfx.prototype.arp = function (freqs, step, o) {
    o = o || {};
    for (var i = 0; i < freqs.length; i++) {
      this.tone({
        type: o.type || 'square', freq: freqs[i], dur: o.dur || 0.11,
        vol: o.vol == null ? 0.22 : o.vol, delay: (o.delay || 0) + i * step
      });
    }
  };

  /** 名前つきプリセット */
  Sfx.prototype.play = function (name, arg) {
    switch (name) {
      case 'eat': {
        // 連続で食べるほど音程が上がる（コンボの気持ちよさ）
        var step = Math.min(24, arg || 0);
        var base = 620 * Math.pow(2, step / 19);
        this.tone({ type: 'square', freq: base, to: base * 1.5, dur: 0.09, vol: 0.28, slide: 'exp' });
        this.tone({ type: 'triangle', freq: base * 2, to: base * 3, dur: 0.07, vol: 0.14, delay: 0.02, slide: 'exp' });
        // コンボが乗るほど音を重ねる（うるさいほど気持ちいい）
        if (step >= 3) this.play('coin', step);
        if (step >= 6) this.tone({ type: 'sawtooth', freq: base * 0.5, to: base, dur: 0.12, vol: 0.12, slide: 'exp' });
        if (step >= 9) this.play('bell', step);
        if (step >= 12) this.play('kick');
        break;
      }
      case 'coin': {
        var c = 988 * Math.pow(2, Math.min(12, arg || 0) / 24);
        this.tone({ type: 'square', freq: c, dur: 0.05, vol: 0.16 });
        this.tone({ type: 'square', freq: c * 1.5, dur: 0.14, vol: 0.16, delay: 0.05 });
        break;
      }
      case 'bell': {
        var b = 1568 * Math.pow(2, Math.min(12, arg || 0) / 30);
        this.tone({ type: 'triangle', freq: b, dur: 0.3, vol: 0.14 });
        this.tone({ type: 'triangle', freq: b * 1.5, dur: 0.24, vol: 0.09, delay: 0.01 });
        break;
      }
      case 'kick':
        this.tone({ type: 'sine', freq: 180, to: 42, dur: 0.16, vol: 0.34, slide: 'exp' });
        this.noise({ freq: 2400, to: 400, dur: 0.05, vol: 0.12, q: 0.6 });
        break;
      case 'siren': {
        // 上下に揺れるサイレン（パチンコの予告音）
        var n = 5;
        for (var i = 0; i < n; i++) {
          this.tone({ type: 'sawtooth', freq: 760, to: 1240, dur: 0.11, vol: 0.13, delay: i * 0.22, slide: 'exp' });
          this.tone({ type: 'sawtooth', freq: 1240, to: 760, dur: 0.11, vol: 0.13, delay: i * 0.22 + 0.11, slide: 'exp' });
        }
        break;
      }
      case 'riser':
        this.tone({ type: 'sawtooth', freq: 180, to: 2400, dur: 0.9, vol: 0.16, slide: 'exp' });
        this.noise({ freq: 300, to: 6000, dur: 0.9, vol: 0.14, q: 0.8 });
        break;
      case 'jackpot':
        // 大当りファンファーレ
        this.arp([523, 659, 784, 1046, 1318, 1568, 2093], 0.07, { vol: 0.24 });
        this.arp([392, 523, 659, 784, 1046, 1318, 1568], 0.07, { vol: 0.16, type: 'triangle', delay: 0.02 });
        this.noise({ freq: 5000, to: 600, dur: 0.7, vol: 0.2, q: 0.4, delay: 0.45 });
        this.tone({ type: 'square', freq: 2093, dur: 0.5, vol: 0.22, delay: 0.5 });
        this.tone({ type: 'square', freq: 1568, dur: 0.5, vol: 0.18, delay: 0.5 });
        break;
      case 'glitch':
        this.noise({ freq: 3000, to: 200, dur: 0.16, vol: 0.2, q: 3, filter: 'bandpass' });
        this.tone({ type: 'square', freq: 90 + Math.random() * 600, to: 60, dur: 0.12, vol: 0.14 });
        break;
      case 'gravity':
        this.tone({ type: 'sawtooth', freq: 180, to: 70, dur: 0.5, vol: 0.22, slide: 'exp' });
        this.tone({ type: 'square', freq: 900, to: 300, dur: 0.28, vol: 0.12, slide: 'exp' });
        this.noise({ freq: 900, to: 180, dur: 0.45, vol: 0.14, q: 0.7 });
        break;
      case 'gravityEnd':
        this.tone({ type: 'triangle', freq: 300, to: 760, dur: 0.22, vol: 0.16, slide: 'exp' });
        break;
      case 'die':
        this.tone({ type: 'square', freq: 320, to: 48, dur: 0.75, vol: 0.3, slide: 'exp' });
        this.tone({ type: 'sawtooth', freq: 160, to: 34, dur: 0.9, vol: 0.18, slide: 'exp', delay: 0.03 });
        this.noise({ freq: 1600, to: 120, dur: 0.5, vol: 0.2, q: 0.5 });
        break;
      case 'start':
        this.tone({ type: 'square', freq: 523, dur: 0.09, vol: 0.2 });
        this.tone({ type: 'square', freq: 659, dur: 0.09, vol: 0.2, delay: 0.08 });
        this.tone({ type: 'square', freq: 988, dur: 0.16, vol: 0.22, delay: 0.16 });
        break;
      case 'record':
        this.tone({ type: 'triangle', freq: 784, dur: 0.11, vol: 0.24 });
        this.tone({ type: 'triangle', freq: 1046, dur: 0.11, vol: 0.24, delay: 0.1 });
        this.tone({ type: 'triangle', freq: 1318, dur: 0.28, vol: 0.26, delay: 0.2 });
        break;
      case 'ui':
        this.tone({ type: 'square', freq: 880, to: 1180, dur: 0.05, vol: 0.14, slide: 'exp' });
        break;
      case 'feverEnd':
        this.arp([1568, 1318, 1046, 784], 0.06, { vol: 0.16, type: 'triangle' });
        break;
      case 'turn':
        this.tone({ type: 'triangle', freq: 420, dur: 0.035, vol: 0.06 });
        break;
    }
  };

  Dopa.Sfx = Sfx;
})(window);
