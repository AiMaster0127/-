/* ドパ2048 — WebAudio による効果音（外部アセット / CDN 不使用）
 * AudioContext はユーザー操作後に初めて生成する（自動再生ポリシー対策）。 */
(function (D) {
  'use strict';

  var ctx = null;
  var muted = false;
  try { muted = localStorage.getItem('d2048.muted') === '1'; } catch (e) {}

  function ensure() {
    if (muted) return null;
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    var a = ensure();
    if (!a) return;
    var t0 = a.currentTime;
    var osc = a.createOscillator();
    var g = a.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.13, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(a.destination);
    osc.start(t0); osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, gain, hp) {
    var a = ensure();
    if (!a) return;
    var n = Math.floor(a.sampleRate * dur);
    var buf = a.createBuffer(1, n, a.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    var src = a.createBufferSource();
    src.buffer = buf;
    var f = a.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = hp || 900;
    var g = a.createGain();
    g.gain.value = gain || 0.16;
    src.connect(f); f.connect(g); g.connect(a.destination);
    src.start();
  }

  var api = {
    unlock: function () { ensure(); },
    isMuted: function () { return muted; },
    setMuted: function (v) {
      muted = !!v;
      try { localStorage.setItem('d2048.muted', muted ? '1' : '0'); } catch (e) {}
      if (muted && ctx) { try { ctx.suspend(); } catch (e) {} }
      else ensure();
    },
    move:   function () { tone(180, 0.06, 'triangle', 0.06, 150); },
    merge:  function (v) {
      /* 値が大きいほど高い音 */
      var step = Math.min(12, Math.max(0, Math.log2(v) - 2));
      tone(240 * Math.pow(1.09, step), 0.16, 'triangle', 0.14);
      tone(480 * Math.pow(1.09, step), 0.10, 'sine', 0.06);
    },
    blockIn:  function () { tone(90, 0.28, 'sawtooth', 0.10, 62); noise(0.14, 0.08, 500); },
    shatter:  function () { noise(0.26, 0.20, 1400); tone(320, 0.14, 'square', 0.05, 90); },
    timeout:  function () { tone(420, 0.30, 'sawtooth', 0.13, 120); },
    tick:     function () { tone(1180, 0.035, 'square', 0.05); },
    win: function () {
      var f = [523, 659, 784, 1047, 1319];
      for (var i = 0; i < f.length; i++) (function (hz, k) {
        setTimeout(function () { tone(hz, 0.34, 'triangle', 0.13); }, k * 95);
      })(f[i], i);
    },
    over: function () {
      var f = [392, 330, 262, 196];
      for (var i = 0; i < f.length; i++) (function (hz, k) {
        setTimeout(function () { tone(hz, 0.36, 'sine', 0.13); }, k * 130);
      })(f[i], i);
    }
  };

  D.audio = api;
})(window.D2048 = window.D2048 || {});
