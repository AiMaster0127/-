/*!
 * ドパゲーム シェル: fx.js
 * 「ジュース感」担当。画面シェイク / パーティクル / 衝撃波リング /
 * フラッシュ / 画面ティント / フローティングテキスト。
 * 座標は canvas の CSS ピクセル空間（shell が DPR を吸収済み）。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  function FX() {
    this.trauma = 0;          // 0..1 シェイク量（二乗して使う）
    this.shakeMax = 26;
    this.particles = [];
    this.rings = [];
    this.texts = [];
    this.flashes = [];
    this.tint = null;         // {color, alpha}
    this.ox = 0; this.oy = 0; // 現在のシェイクオフセット
    this.reduced = false;
    try {
      this.reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) {}
  }

  FX.prototype.reset = function () {
    this.trauma = 0;
    this.particles.length = 0;
    this.rings.length = 0;
    this.texts.length = 0;
    this.flashes.length = 0;
    this.tint = null;
    this.ox = this.oy = 0;
  };

  /** 画面を揺らす（0.0〜1.0 程度） */
  FX.prototype.shake = function (amount) {
    if (this.reduced) amount *= 0.3;
    this.trauma = Math.min(1, this.trauma + amount);
  };

  /** パーティクルを撒く */
  FX.prototype.burst = function (x, y, opts) {
    opts = opts || {};
    var n = opts.count || 14;
    var colors = opts.colors || ['#ffffff'];
    var speed = opts.speed || 240;
    var spread = opts.spread == null ? Math.PI * 2 : opts.spread;
    var angle0 = opts.angle == null ? 0 : opts.angle;
    if (this.particles.length > 420) this.particles.splice(0, this.particles.length - 420);
    for (var i = 0; i < n; i++) {
      var a = angle0 + (spread >= Math.PI * 2 ? Math.random() * Math.PI * 2 : (Math.random() - 0.5) * spread);
      var s = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 0, max: (opts.life || 0.55) * (0.6 + Math.random() * 0.7),
        size: (opts.size || 4) * (0.5 + Math.random()),
        color: colors[(Math.random() * colors.length) | 0],
        grav: opts.gravity == null ? 520 : opts.gravity,
        drag: opts.drag == null ? 1.9 : opts.drag,
        square: opts.square !== false
      });
    }
  };

  /** 衝撃波リング */
  FX.prototype.ring = function (x, y, opts) {
    opts = opts || {};
    this.rings.push({
      x: x, y: y, life: 0,
      max: opts.life || 0.42,
      from: opts.from || 4,
      to: opts.to || 90,
      color: opts.color || '#ffffff',
      width: opts.width || 3
    });
  };

  /** 一瞬の全画面フラッシュ */
  FX.prototype.flash = function (color, alpha, dur) {
    this.flashes.push({ color: color || '#ffffff', a: alpha == null ? 0.5 : alpha, life: 0, max: dur || 0.25 });
  };

  /** ふわっと上がるテキスト（+1 など） */
  FX.prototype.float = function (x, y, text, opts) {
    opts = opts || {};
    this.texts.push({
      x: x, y: y, text: text, life: 0,
      max: opts.life || 0.8,
      color: opts.color || '#ffffff',
      size: opts.size || 22,
      vy: opts.vy == null ? -70 : opts.vy
    });
  };

  /** 画面全体の色味（重力モードなどの状態表現）。null で解除 */
  FX.prototype.setTint = function (color, alpha) {
    this.tint = color ? { color: color, alpha: alpha == null ? 0.15 : alpha } : null;
  };

  FX.prototype.update = function (dt) {
    // シェイク減衰
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    var s = this.trauma * this.trauma * this.shakeMax;
    if (s > 0.01) {
      this.ox = (Math.random() * 2 - 1) * s;
      this.oy = (Math.random() * 2 - 1) * s;
    } else {
      this.ox = this.oy = 0;
    }

    var i, p;
    for (i = this.particles.length - 1; i >= 0; i--) {
      p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); continue; }
      var d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
    for (i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life += dt;
      if (this.rings[i].life >= this.rings[i].max) this.rings.splice(i, 1);
    }
    for (i = this.texts.length - 1; i >= 0; i--) {
      var t = this.texts[i];
      t.life += dt;
      t.y += t.vy * dt;
      t.vy *= Math.max(0, 1 - 2.2 * dt);
      if (t.life >= t.max) this.texts.splice(i, 1);
    }
    for (i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].life += dt;
      if (this.flashes[i].life >= this.flashes[i].max) this.flashes.splice(i, 1);
    }
  };

  /** ゲーム描画の前に呼ぶ（シェイク適用）。ctx.save() 済みであること */
  FX.prototype.applyShake = function (ctx) {
    if (this.ox || this.oy) ctx.translate(this.ox, this.oy);
  };

  /** ゲームの上に重ねる粒子系 */
  FX.prototype.drawParticles = function (ctx) {
    var i, p;
    ctx.save();
    for (i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      var k = r.life / r.max;
      var rad = r.from + (r.to - r.from) * (1 - Math.pow(1 - k, 3));
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - k * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (i = 0; i < this.particles.length; i++) {
      p = this.particles[i];
      var a = 1 - p.life / p.max;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      var sz = p.size * (0.4 + a * 0.8);
      if (p.square) ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      else { ctx.beginPath(); ctx.arc(p.x, p.y, sz / 2, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < this.texts.length; i++) {
      var t = this.texts[i];
      var tk = t.life / t.max;
      ctx.globalAlpha = tk < 0.15 ? tk / 0.15 : 1 - Math.pow((tk - 0.15) / 0.85, 2);
      ctx.font = '900 ' + t.size + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,0.55)';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
    }
    ctx.restore();
  };

  /** 最前面の色レイヤ（ティント + フラッシュ） */
  FX.prototype.drawOverlays = function (ctx, w, h) {
    ctx.save();
    if (this.tint && this.tint.alpha > 0.001) {
      ctx.globalAlpha = this.tint.alpha;
      ctx.fillStyle = this.tint.color;
      ctx.fillRect(0, 0, w, h);
    }
    for (var i = 0; i < this.flashes.length; i++) {
      var f = this.flashes[i];
      ctx.globalAlpha = f.a * (1 - f.life / f.max);
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  };

  Dopa.FX = FX;
})(window);
