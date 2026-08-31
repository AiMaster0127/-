/*!
 * ドパゲーム シェル: fx.js
 * 「ジュース感」担当。全ゲームから使える演出のかたまり。
 *   カメラ（シェイク / ズームパンチ / 回転キック）
 *   パーティクル / 紙吹雪 / 衝撃波リング / フローティングテキスト
 *   フラッシュ / ストロボ / 画面ティント / 集中線 / デカ文字
 *   ポストエフェクト（残像スメア / スライスグリッチ / 二重像）
 * 座標は canvas の CSS ピクセル空間（shell が DPR を吸収済み）。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  var GARBLE = 'アイウエオカキクケコサシスセソタチツテトナニヌネノ0123456789ABCDEF#$%&@!?×÷█▓▒░';

  function FX() {
    this.trauma = 0;
    this.shakeMax = 30;
    this.particles = [];
    this.rings = [];
    this.texts = [];
    this.flashes = [];
    this.hypes = [];
    this.tint = null;
    this.ox = 0; this.oy = 0;

    // カメラ
    this.zoom = 1;
    this.rot = 0;

    // ポストエフェクト
    this.glitchT = 0; this.glitchDur = 0; this.glitchAmt = 0;
    this.smearT = 0; this.smearDur = 0; this.smearAmt = 0;

    // 全画面演出
    this.strobe = null;
    this.linesT = 0; this.linesDur = 0; this.linesColor = '#fff';
    this.garbleT = 0; this.garbleDur = 0; this.garbleN = 0;

    this.maxParticles = 900;
    this._frame = 0;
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
    this.hypes.length = 0;
    this.tint = null;
    this.ox = this.oy = 0;
    this.zoom = 1; this.rot = 0;
    this.glitchT = this.smearT = this.linesT = this.garbleT = 0;
    this.strobe = null;
  };

  // ---------- カメラ ----------

  FX.prototype.shake = function (amount) {
    if (this.reduced) amount *= 0.3;
    this.trauma = Math.min(1, this.trauma + amount);
  };

  /** ズームパンチ（0.06 くらいで気持ちいい） */
  FX.prototype.punch = function (amount) {
    if (this.reduced) amount *= 0.3;
    this.zoom = Math.min(1.35, this.zoom + amount);
  };

  /** 回転キック（ラジアン） */
  FX.prototype.kick = function (amount) {
    if (this.reduced) return;
    this.rot += amount;
  };

  // ---------- 粒子まわり ----------

  FX.prototype.burst = function (x, y, opts) {
    opts = opts || {};
    var n = opts.count || 14;
    var colors = opts.colors || ['#ffffff'];
    var speed = opts.speed || 240;
    var spread = opts.spread == null ? Math.PI * 2 : opts.spread;
    var angle0 = opts.angle == null ? 0 : opts.angle;
    if (this.particles.length > this.maxParticles) {
      this.particles.splice(0, this.particles.length - this.maxParticles);
    }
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
        square: opts.square !== false,
        rot: opts.confetti ? Math.random() * Math.PI : 0,
        vrot: opts.confetti ? (Math.random() - 0.5) * 22 : 0,
        wide: !!opts.confetti
      });
    }
  };

  /** 上から降ってくる紙吹雪 */
  FX.prototype.confetti = function (w, count, colors) {
    for (var i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * w, y: -10 - Math.random() * 60,
        vx: (Math.random() - 0.5) * 90, vy: 120 + Math.random() * 260,
        life: 0, max: 1.6 + Math.random() * 1.2,
        size: 5 + Math.random() * 7,
        color: colors[(Math.random() * colors.length) | 0],
        grav: 130, drag: 0.4, square: true,
        rot: Math.random() * Math.PI, vrot: (Math.random() - 0.5) * 16, wide: true
      });
    }
  };

  FX.prototype.ring = function (x, y, opts) {
    opts = opts || {};
    this.rings.push({
      x: x, y: y, life: 0,
      max: opts.life || 0.42,
      from: opts.from || 4, to: opts.to || 90,
      color: opts.color || '#ffffff',
      width: opts.width || 3
    });
  };

  FX.prototype.flash = function (color, alpha, dur) {
    this.flashes.push({ color: color || '#ffffff', a: alpha == null ? 0.5 : alpha, life: 0, max: dur || 0.25 });
  };

  FX.prototype.float = function (x, y, text, opts) {
    opts = opts || {};
    this.texts.push({
      x: x, y: y, text: text, life: 0,
      max: opts.life || 0.8,
      color: opts.color || '#ffffff',
      size: opts.size || 22,
      vy: opts.vy == null ? -70 : opts.vy,
      spin: opts.spin ? (Math.random() - 0.5) * 0.5 : 0
    });
  };

  /** 画面中央にデカ文字（「激アツ」「大当り」など） */
  FX.prototype.hype = function (text, opts) {
    opts = opts || {};
    this.hypes.push({
      text: text, life: 0, max: opts.life || 0.9,
      color: opts.color || '#ffd166',
      sub: opts.sub || null,
      angle: opts.angle == null ? -0.06 : opts.angle,
      scale: opts.scale || 1
    });
  };

  FX.prototype.setTint = function (color, alpha) {
    this.tint = color ? { color: color, alpha: alpha == null ? 0.15 : alpha } : null;
  };

  /** 色が入れ替わり続けるストロボ */
  FX.prototype.strobeFor = function (colors, dur, hz, alpha) {
    if (this.reduced) return;
    this.strobe = { colors: colors, t: 0, dur: dur, hz: hz || 14, alpha: alpha == null ? 0.3 : alpha };
  };

  /** 集中線 */
  FX.prototype.speedLines = function (color, dur) {
    if (this.reduced) return;
    this.linesColor = color || '#ffffff';
    this.linesDur = dur || 0.5;
    this.linesT = this.linesDur;
  };

  /** 画面が壊れたようなスライスずれ + 二重像 */
  FX.prototype.glitch = function (amount, dur) {
    if (this.reduced) return;
    this.glitchAmt = Math.max(this.glitchAmt, amount);
    this.glitchDur = dur || 0.3;
    this.glitchT = this.glitchDur;
  };

  /** 残像（フィーバー中の飽和した見た目をつくる） */
  FX.prototype.smear = function (amount, dur) {
    if (this.reduced) return;
    this.smearAmt = amount;
    this.smearDur = dur || 0.3;
    this.smearT = this.smearDur;
  };

  /** 文字化けノイズ */
  FX.prototype.garble = function (n, dur) {
    if (this.reduced) return;
    this.garbleN = n;
    this.garbleDur = dur || 0.35;
    this.garbleT = this.garbleDur;
  };

  // ---------- 更新 ----------

  FX.prototype.update = function (dt) {
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    var s = this.trauma * this.trauma * this.shakeMax;
    if (s > 0.01) {
      this.ox = (Math.random() * 2 - 1) * s;
      this.oy = (Math.random() * 2 - 1) * s;
    } else {
      this.ox = this.oy = 0;
    }

    // カメラのばね戻し
    var k = Math.min(1, dt * 11);
    this.zoom += (1 - this.zoom) * k;
    this.rot += (0 - this.rot) * k;

    var i, p;
    for (i = this.particles.length - 1; i >= 0; i--) {
      p = this.particles[i];
      p.life += dt;
      if (p.life >= p.max) { this.particles.splice(i, 1); continue; }
      var d = Math.max(0, 1 - p.drag * dt);
      p.vx *= d; p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.vrot) p.rot += p.vrot * dt;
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
    for (i = this.hypes.length - 1; i >= 0; i--) {
      this.hypes[i].life += dt;
      if (this.hypes[i].life >= this.hypes[i].max) this.hypes.splice(i, 1);
    }
    for (i = this.flashes.length - 1; i >= 0; i--) {
      this.flashes[i].life += dt;
      if (this.flashes[i].life >= this.flashes[i].max) this.flashes.splice(i, 1);
    }
    if (this.strobe) {
      this.strobe.t += dt;
      if (this.strobe.t >= this.strobe.dur) this.strobe = null;
    }
    this.glitchT = Math.max(0, this.glitchT - dt);
    this.smearT = Math.max(0, this.smearT - dt);
    this.linesT = Math.max(0, this.linesT - dt);
    this.garbleT = Math.max(0, this.garbleT - dt);
  };

  // ---------- 描画 ----------

  /** ゲーム描画の前に呼ぶ。ctx.save() 済みであること */
  FX.prototype.applyCamera = function (ctx, w, h) {
    if (this.zoom !== 1 || this.rot !== 0) {
      ctx.translate(w / 2, h / 2);
      ctx.rotate(this.rot);
      ctx.scale(this.zoom, this.zoom);
      ctx.translate(-w / 2, -h / 2);
    }
    if (this.ox || this.oy) ctx.translate(this.ox, this.oy);
  };
  FX.prototype.applyShake = FX.prototype.applyCamera; // 旧名

  FX.prototype.drawParticles = function (ctx) {
    var i;
    ctx.save();
    for (i = 0; i < this.rings.length; i++) {
      var r = this.rings[i];
      var rk = r.life / r.max;
      var rad = r.from + (r.to - r.from) * (1 - Math.pow(1 - rk, 3));
      ctx.globalAlpha = (1 - rk) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width * (1 - rk * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      var a = 1 - p.life / p.max;
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      var sz = p.size * (0.4 + a * 0.8);
      if (p.rot) {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillRect(-sz / 2, -sz / 4, sz, p.wide ? sz * 0.5 : sz);
        ctx.restore();
      } else if (p.square) {
        ctx.fillRect(p.x - sz / 2, p.y - sz / 2, sz, sz);
      } else {
        ctx.beginPath(); ctx.arc(p.x, p.y, sz / 2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    for (i = 0; i < this.texts.length; i++) {
      var t = this.texts[i];
      var tk = t.life / t.max;
      ctx.save();
      ctx.globalAlpha = tk < 0.15 ? tk / 0.15 : 1 - Math.pow((tk - 0.15) / 0.85, 2);
      ctx.translate(t.x, t.y);
      if (t.spin) ctx.rotate(t.spin * tk);
      var pop = tk < 0.2 ? 0.6 + (tk / 0.2) * 0.55 : 1.15 - tk * 0.15;
      ctx.scale(pop, pop);
      ctx.font = '900 ' + t.size + 'px system-ui, -apple-system, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, t.size * 0.16);
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  };

  /** 最前面のレイヤ（ティント / ストロボ / フラッシュ / 集中線 / デカ文字 / ノイズ） */
  FX.prototype.drawOverlays = function (ctx, w, h) {
    var i;
    ctx.save();

    if (this.tint && this.tint.alpha > 0.001) {
      ctx.globalAlpha = this.tint.alpha;
      ctx.fillStyle = this.tint.color;
      ctx.fillRect(0, 0, w, h);
    }

    if (this.strobe) {
      var s = this.strobe;
      var idx = Math.floor(s.t * s.hz) % s.colors.length;
      ctx.globalAlpha = s.alpha * (1 - s.t / s.dur);
      ctx.fillStyle = s.colors[idx];
      ctx.fillRect(0, 0, w, h);
    }

    for (i = 0; i < this.flashes.length; i++) {
      var f = this.flashes[i];
      ctx.globalAlpha = f.a * (1 - f.life / f.max);
      ctx.fillStyle = f.color;
      ctx.fillRect(0, 0, w, h);
    }

    // 集中線
    if (this.linesT > 0) {
      var lk = this.linesT / this.linesDur;
      ctx.globalAlpha = lk * 0.55;
      ctx.strokeStyle = this.linesColor;
      var cx = w / 2, cy = h / 2, rmax = Math.hypot(w, h);
      for (i = 0; i < 40; i++) {
        var ang = (i / 40) * Math.PI * 2 + (1 - lk) * 0.4;
        var inner = rmax * (0.30 + Math.random() * 0.18);
        ctx.lineWidth = 1 + Math.random() * 5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner);
        ctx.lineTo(cx + Math.cos(ang) * rmax, cy + Math.sin(ang) * rmax);
        ctx.stroke();
      }
    }

    // デカ文字
    for (i = 0; i < this.hypes.length; i++) {
      var hy = this.hypes[i];
      var hk = hy.life / hy.max;
      var inScale = hk < 0.18 ? 0.3 + (hk / 0.18) * 0.95 : 1.25 - Math.min(0.25, (hk - 0.18) * 0.6);
      ctx.save();
      ctx.globalAlpha = hk > 0.75 ? (1 - hk) / 0.25 : 1;
      ctx.translate(w / 2, h * 0.42);
      ctx.rotate(hy.angle + Math.sin(hk * 40) * 0.02);
      ctx.scale(inScale * hy.scale, inScale * hy.scale);
      var size = w * 0.19;
      ctx.font = '900 ' + size + 'px system-ui, -apple-system, "Hiragino Kaku Gothic ProN", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = size * 0.16;
      ctx.strokeStyle = '#000';
      ctx.strokeText(hy.text, 0, 0);
      ctx.fillStyle = hy.color;
      ctx.fillText(hy.text, 0, 0);
      if (hy.sub) {
        ctx.font = '900 ' + (size * 0.32) + 'px system-ui, sans-serif';
        ctx.lineWidth = size * 0.06;
        ctx.strokeText(hy.sub, 0, size * 0.72);
        ctx.fillText(hy.sub, 0, size * 0.72);
      }
      ctx.restore();
    }

    // 文字化けノイズ
    if (this.garbleT > 0) {
      ctx.globalAlpha = 0.5 + Math.random() * 0.4;
      ctx.font = '900 ' + (w * 0.055) + 'px ui-monospace, Menlo, Consolas, monospace';
      ctx.textAlign = 'left';
      for (i = 0; i < this.garbleN; i++) {
        var str = '';
        for (var c = 0; c < 3 + ((Math.random() * 7) | 0); c++) {
          str += GARBLE.charAt((Math.random() * GARBLE.length) | 0);
        }
        ctx.fillStyle = ['#ff3b6b', '#3ddc97', '#8ad4ff', '#ffffff'][(Math.random() * 4) | 0];
        ctx.fillText(str, Math.random() * w * 0.85, Math.random() * h);
      }
    }

    ctx.restore();
  };

  /**
   * ポストエフェクト。canvas 自身を読み直して重ねる。
   * ctx の変換は DPR スケールのみが入っている前提。
   */
  FX.prototype.post = function (ctx, canvas, w, h, dpr) {
    if (this.smearT <= 0 && this.glitchT <= 0) return;
    this._frame++;
    ctx.save();

    // 残像: 少し拡大した自分自身を加算合成
    // キャンバスの読み直しは重いので 2 フレームに 1 回だけ（見た目はほぼ同じ）
    if (this.smearT > 0 && (this._frame & 1) === 0) {
      var sk = this.smearT / this.smearDur;
      var gscale = 1 + 0.035 * this.smearAmt;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.30 * this.smearAmt * sk;
      ctx.drawImage(canvas,
        0, 0, canvas.width, canvas.height,
        -w * (gscale - 1) / 2, -h * (gscale - 1) / 2, w * gscale, h * gscale);
    }

    // グリッチ: 二重像 + 横スライスのずれ
    if (this.glitchT > 0) {
      var k = this.glitchT / this.glitchDur;
      var amt = this.glitchAmt * k;
      var d = 2 + amt * 14;

      // 二重像は大きめのグリッチのときだけ（毎フレーム全画面コピーは高い）
      if (amt > 0.3) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.24 * k;
        ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, -d, 0, w, h);
        ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, d, 0, w, h);
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      var bands = 2 + ((Math.random() * 4) | 0);
      for (var i = 0; i < bands; i++) {
        var sy = Math.random() * h;
        var sh = 6 + Math.random() * (h * 0.09);
        var dx = (Math.random() - 0.5) * amt * 90;
        ctx.drawImage(canvas,
          0, sy * dpr, canvas.width, sh * dpr,
          dx, sy, w, sh);
      }
    }
    ctx.restore();
  };

  Dopa.FX = FX;
})(window);
