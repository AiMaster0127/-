/* =========================================================
   ドパゲーム 共通シェル : fx.js
   パーティクル / 画面シェイク / ポップテキスト / リング
   キャンバス上に描く軽量エフェクト層。依存ゼロ。
   ========================================================= */
(function (global) {
  'use strict';

  var MAX_PARTS = 620;

  function DopaFX() {
    this.parts  = [];
    this.texts  = [];
    this.rings  = [];
    this.shakeX = 0;
    this.shakeY = 0;
    this.shakeAmt = 0;
    this.shakeRot = 0;
    this._t = 0;
  }

  /* ---------- 画面シェイク（加算式・自然減衰） ---------- */
  DopaFX.prototype.shake = function (amount) {
    this.shakeAmt = Math.min(46, this.shakeAmt + amount);
  };

  /* ---------- パーティクル ---------- */
  DopaFX.prototype.burst = function (x, y, o) {
    o = o || {};
    var n      = o.count  != null ? o.count  : 14;
    var spd    = o.speed  != null ? o.speed  : 320;
    var spread = o.spread != null ? o.spread : Math.PI * 2;
    var angle  = o.angle  != null ? o.angle  : 0;
    var size   = o.size   != null ? o.size   : 6;
    var life   = o.life   != null ? o.life   : 0.55;
    var grav   = o.gravity!= null ? o.gravity: 900;
    var drag   = o.drag   != null ? o.drag   : 1.4;
    var colors = o.colors || [o.color || '#fff'];
    var streak = !!o.streak;

    for (var i = 0; i < n; i++) {
      if (this.parts.length >= MAX_PARTS) this.parts.shift();
      var a = angle + (Math.random() - 0.5) * spread;
      var s = spd * (0.35 + Math.random() * 0.9);
      this.parts.push({
        x: x + (Math.random() - 0.5) * (o.jitter || 0),
        y: y + (Math.random() - 0.5) * (o.jitter || 0),
        vx: Math.cos(a) * s + (o.vx || 0),
        vy: Math.sin(a) * s + (o.vy || 0),
        g: grav, drag: drag,
        sz: size * (0.5 + Math.random()),
        life: life * (0.6 + Math.random() * 0.8), max: 1,
        c: colors[(Math.random() * colors.length) | 0],
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 16,
        streak: streak
      });
      this.parts[this.parts.length - 1].max = this.parts[this.parts.length - 1].life;
    }
  };

  /* ---------- 拡がるリング ---------- */
  DopaFX.prototype.ring = function (x, y, o) {
    o = o || {};
    this.rings.push({
      x: x, y: y,
      r: o.r0 != null ? o.r0 : 8,
      vr: o.speed != null ? o.speed : 620,
      w: o.width != null ? o.width : 7,
      life: o.life != null ? o.life : 0.4, max: o.life != null ? o.life : 0.4,
      c: o.color || '#fff',
      sx: o.scaleX != null ? o.scaleX : 1
    });
  };

  /* ---------- 浮かぶテキスト ---------- */
  DopaFX.prototype.text = function (x, y, str, o) {
    o = o || {};
    this.texts.push({
      x: x, y: y, s: str,
      vy: o.vy != null ? o.vy : -150,
      vx: o.vx || 0,
      size: o.size != null ? o.size : 30,
      c: o.color || '#fff',
      life: o.life != null ? o.life : 0.85, max: o.life != null ? o.life : 0.85,
      pop: o.pop !== false,
      skew: o.skew != null ? o.skew : -0.14,
      shadow: o.shadow !== false
    });
  };

  /* ---------- 更新 ---------- */
  DopaFX.prototype.update = function (dt) {
    this._t += dt;
    var i, p;

    for (i = this.parts.length - 1; i >= 0; i--) {
      p = this.parts[i];
      p.life -= dt;
      if (p.life <= 0) { this.parts.splice(i, 1); continue; }
      var d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.vy += p.g * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (i = this.rings.length - 1; i >= 0; i--) {
      var r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) { this.rings.splice(i, 1); continue; }
      r.r += r.vr * dt;
      r.vr *= Math.max(0, 1 - 2.2 * dt);
    }
    for (i = this.texts.length - 1; i >= 0; i--) {
      var t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) { this.texts.splice(i, 1); continue; }
      t.x += t.vx * dt;
      t.y += t.vy * dt;
      t.vy *= Math.max(0, 1 - 1.9 * dt);
    }

    // シェイク
    this.shakeAmt *= Math.pow(0.0016, dt); // 約1/60秒ごとに強めに減衰
    if (this.shakeAmt < 0.12) this.shakeAmt = 0;
    var a = this.shakeAmt;
    this.shakeX = (Math.random() - 0.5) * a * 2;
    this.shakeY = (Math.random() - 0.5) * a * 2;
    this.shakeRot = (Math.random() - 0.5) * a * 0.0016;
  };

  /* ---------- 描画（加算合成） ---------- */
  DopaFX.prototype.draw = function (g) {
    var i;
    g.save();
    g.globalCompositeOperation = 'lighter';

    for (i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      var k = r.life / r.max;
      g.globalAlpha = k * k;
      g.strokeStyle = r.c;
      g.lineWidth = Math.max(1, r.w * k);
      g.beginPath();
      if (r.sx !== 1) {
        g.save(); g.translate(r.x, r.y); g.scale(r.sx, 1);
        g.arc(0, 0, r.r, 0, Math.PI * 2); g.restore();
      } else {
        g.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      }
      g.stroke();
    }

    for (i = 0; i < this.parts.length; i++) {
      var p = this.parts[i];
      var k2 = p.life / p.max;
      g.globalAlpha = Math.min(1, k2 * 1.6);
      g.fillStyle = p.c;
      if (p.streak) {
        var len = Math.min(46, Math.hypot(p.vx, p.vy) * 0.045);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(Math.atan2(p.vy, p.vx));
        g.fillRect(-len, -p.sz * k2 * 0.5, len + p.sz, Math.max(1, p.sz * k2));
        g.restore();
      } else {
        var s = p.sz * (0.35 + k2 * 0.65);
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillRect(-s * 0.5, -s * 0.5, s, s);
        g.restore();
      }
    }
    g.restore();

    // テキストは通常合成（可読性優先）
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (i = 0; i < this.texts.length; i++) {
      var t = this.texts[i];
      var k3 = t.life / t.max;
      var grow = t.pop ? (1 + (1 - k3) * 0.25) * (k3 > 0.86 ? (1.9 - k3) : 1) : 1;
      g.globalAlpha = Math.min(1, k3 * 2.4);
      g.save();
      g.translate(t.x, t.y);
      g.transform(1, 0, t.skew, 1, 0, 0);
      g.scale(grow, grow);
      g.font = '900 ' + t.size + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
      if (t.shadow) {
        g.lineWidth = Math.max(3, t.size * 0.16);
        g.strokeStyle = 'rgba(0,0,0,.55)';
        g.lineJoin = 'round';
        g.strokeText(t.s, 0, 0);
      }
      g.fillStyle = t.c;
      g.fillText(t.s, 0, 0);
      g.restore();
    }
    g.restore();
  };

  DopaFX.prototype.clear = function () {
    this.parts.length = 0;
    this.texts.length = 0;
    this.rings.length = 0;
    this.shakeAmt = 0;
  };

  global.DopaFX = DopaFX;
})(window);
