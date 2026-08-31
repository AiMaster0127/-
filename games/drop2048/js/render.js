/* ドパ2048 — Canvas 2D 描画・アニメーション・パーティクル */
(function (D) {
  'use strict';

  var SIZE = 4;

  /* タイルの配色。値 → [背景, 文字, 発光] */
  var COLORS = {
    2:    ['#39435a', '#d9e2f2', null],
    4:    ['#465475', '#e8eefb', null],
    8:    ['#d4813f', '#1d1305', null],
    16:   ['#e0723a', '#20120a', null],
    32:   ['#e15639', '#fff3ee', null],
    64:   ['#df3d43', '#fff0f1', null],
    128:  ['#f0bd47', '#2b1e03', 'rgba(240,189,71,.45)'],
    256:  ['#f3b032', '#2b1e03', 'rgba(243,176,50,.5)'],
    512:  ['#f5a11d', '#2b1a02', 'rgba(245,161,29,.55)'],
    1024: ['#79d167', '#0f2409', 'rgba(121,209,103,.55)'],
    2048: ['#39c6d8', '#03222a', 'rgba(57,198,216,.7)'],
    4096: ['#a578ee', '#190a33', 'rgba(165,120,238,.65)'],
    8192: ['#f062c0', '#2a0620', 'rgba(240,98,192,.65)']
  };
  var HIGH = ['#f062c0', '#2a0620', 'rgba(240,98,192,.7)'];

  function colorFor(v) { return COLORS[v] || HIGH; }

  function roundRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); return; }
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  var easeOut = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeBack = function (t) { return 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); };

  function Renderer(canvas, opts) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.reduced = !!(opts && opts.reduced);
    this.particles = [];
    this.floats = [];
    this.shakeUntil = 0;
    this.shakePower = 0;
    this.S = 0;
    this.pad = 0; this.gap = 0; this.cell = 0;
    this.resize();
  }

  Renderer.prototype.resize = function () {
    var c = this.canvas;
    var rect = c.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    var css = Math.max(1, Math.round(rect.width));
    c.width = Math.round(css * dpr);
    c.height = Math.round(css * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.S = css;
    this.pad = css * 0.030;
    this.gap = css * 0.024;
    this.cell = (css - this.pad * 2 - this.gap * (SIZE - 1)) / SIZE;
  };

  Renderer.prototype.cellX = function (c) { return this.pad + c * (this.cell + this.gap); };
  Renderer.prototype.cellY = function (r) { return this.pad + r * (this.cell + this.gap); };

  Renderer.prototype.shake = function (power) {
    if (this.reduced) return;
    this.shakePower = Math.max(this.shakePower, power);
    this.shakeUntil = Math.max(this.shakeUntil, performance.now() + 260);
  };

  Renderer.prototype.burst = function (r, c, color, count) {
    if (this.reduced) count = Math.min(count, 6);
    var cx = this.cellX(c) + this.cell / 2;
    var cy = this.cellY(r) + this.cell / 2;
    for (var i = 0; i < count; i++) {
      var a = Math.random() * Math.PI * 2;
      var sp = 0.6 + Math.random() * 2.6;
      this.particles.push({
        x: cx, y: cy,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.8,
        life: 1, decay: 0.016 + Math.random() * 0.02,
        size: this.cell * (0.05 + Math.random() * 0.09),
        color: color, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.3
      });
    }
  };

  Renderer.prototype.confetti = function () {
    var cols = ['#39c6d8', '#f0bd47', '#79d167', '#f062c0', '#ffffff'];
    var n = this.reduced ? 24 : 130;
    for (var i = 0; i < n; i++) {
      this.particles.push({
        x: Math.random() * this.S,
        y: -Math.random() * this.S * 0.4,
        vx: (Math.random() - 0.5) * 2.4,
        vy: 1.2 + Math.random() * 2.6,
        life: 1, decay: 0.005 + Math.random() * 0.006,
        size: this.S * (0.008 + Math.random() * 0.016),
        color: cols[i % cols.length],
        rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4
      });
    }
  };

  Renderer.prototype.float = function (r, c, text, color) {
    this.floats.push({
      x: this.cellX(c) + this.cell / 2,
      y: this.cellY(r) + this.cell / 2,
      text: text, color: color || '#ffffff',
      life: 1, decay: 0.018
    });
  };

  Renderer.prototype.step = function () {
    var i, p;
    for (i = this.particles.length - 1; i >= 0; i--) {
      p = this.particles[i];
      p.x += p.vx; p.y += p.vy;
      p.vy += 0.075; p.vx *= 0.995;
      p.rot += p.vr;
      p.life -= p.decay;
      if (p.life <= 0 || p.y > this.S + 60) this.particles.splice(i, 1);
    }
    for (i = this.floats.length - 1; i >= 0; i--) {
      p = this.floats[i];
      p.y -= 0.9; p.life -= p.decay;
      if (p.life <= 0) this.floats.splice(i, 1);
    }
  };

  /* view = { slide:0..1, pop:0..1, danger:0..1 } */
  Renderer.prototype.draw = function (state, view) {
    var ctx = this.ctx, S = this.S, cell = this.cell;
    var now = performance.now();

    ctx.save();
    ctx.clearRect(0, 0, S, S);

    if (now < this.shakeUntil) {
      var k = (this.shakeUntil - now) / 260;
      var amp = this.shakePower * k * k;
      ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);
    } else {
      this.shakePower = 0;
    }

    /* 盤面の下地 */
    roundRect(ctx, 0, 0, S, S, S * 0.045);
    ctx.fillStyle = '#1a1f2b';
    ctx.fill();

    /* 残り時間が減ると盤面の縁が赤く脈打つ */
    if (view.danger > 0) {
      ctx.save();
      roundRect(ctx, 1.5, 1.5, S - 3, S - 3, S * 0.043);
      ctx.strokeStyle = 'rgba(255,90,106,' + (0.25 + view.danger * 0.65).toFixed(3) + ')';
      ctx.lineWidth = 3 + view.danger * 4;
      ctx.stroke();
      ctx.restore();
    }

    /* 空きマス */
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) {
        roundRect(ctx, this.cellX(c), this.cellY(r), cell, cell, cell * 0.16);
        ctx.fillStyle = '#242b39';
        ctx.fill();
      }
    }

    var sp = easeOut(Math.min(1, view.slide));
    var i;

    /* 合体で消えるタイル（吸収先まで滑ってからフェード） */
    for (i = 0; i < state.ghosts.length; i++) this.drawTile(state.ghosts[i], sp, 1, 1 - view.pop);
    /* 生きているタイル */
    for (i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      var scale = 1;
      if (t.spawned) scale = view.pop <= 0 ? 0 : easeBack(view.pop);
      else if (t.merged) scale = 1 + 0.20 * Math.sin(Math.PI * Math.min(1, view.pop));
      this.drawTile(t, sp, scale, 1);
    }

    this.step();

    for (i = 0; i < this.particles.length; i++) {
      var p = this.particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life));
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
      ctx.restore();
    }

    for (i = 0; i < this.floats.length; i++) {
      var f = this.floats[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, f.life);
      ctx.fillStyle = f.color;
      ctx.font = '700 ' + (cell * 0.30).toFixed(1) + 'px ui-rounded, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(0,0,0,.6)';
      ctx.shadowBlur = 6;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  };

  Renderer.prototype.drawTile = function (t, slide, scale, alpha) {
    var ctx = this.ctx, cell = this.cell;
    var r = t.fromR + (t.r - t.fromR) * slide;
    var c = t.fromC + (t.c - t.fromC) * slide;
    var x = this.cellX(c), y = this.cellY(r);
    var cx = x + cell / 2, cy = y + cell / 2;
    var s = Math.max(0, scale);

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-cx, -cy);

    if (t.kind === 'block') {
      roundRect(ctx, x, y, cell, cell, cell * 0.16);
      ctx.fillStyle = '#2b303d';
      ctx.fill();
      ctx.strokeStyle = '#ff5a6a';
      ctx.lineWidth = Math.max(2, cell * 0.045);
      ctx.setLineDash([cell * 0.10, cell * 0.07]);
      ctx.stroke();
      ctx.setLineDash([]);

      /* × 印（マス中央） */
      var m = cell * 0.26;
      ctx.strokeStyle = '#ff7d89';
      ctx.lineWidth = Math.max(3, cell * 0.075);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - m, cy - m); ctx.lineTo(cx + m, cy + m);
      ctx.moveTo(cx + m, cy - m); ctx.lineTo(cx - m, cy + m);
      ctx.stroke();

      /* 残り手数は右上のバッジに逃がす（× と重ねない） */
      var bx = x + cell * 0.775, by = y + cell * 0.225, br = cell * 0.165;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fillStyle = '#12151c';
      ctx.fill();
      ctx.strokeStyle = t.life <= 2 ? '#ffd34d' : '#3a4354';
      ctx.lineWidth = Math.max(1.5, cell * 0.022);
      ctx.stroke();
      ctx.fillStyle = t.life <= 2 ? '#ffd34d' : '#9aa6bd';
      ctx.font = '800 ' + (cell * 0.20).toFixed(1) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(t.life), bx, by + cell * 0.008);
      ctx.restore();
      return;
    }

    var col = colorFor(t.v);
    if (col[2]) { ctx.shadowColor = col[2]; ctx.shadowBlur = cell * 0.28; }
    roundRect(ctx, x, y, cell, cell, cell * 0.16);
    ctx.fillStyle = col[0];
    ctx.fill();
    ctx.shadowBlur = 0;

    var txt = String(t.v);
    var f = cell * (txt.length >= 5 ? 0.26 : txt.length === 4 ? 0.32 : txt.length === 3 ? 0.38 : 0.46);
    ctx.fillStyle = col[1];
    ctx.font = '800 ' + f.toFixed(1) + 'px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, cy + cell * 0.02);
    ctx.restore();
  };

  D.Renderer = Renderer;
  D.colorFor = colorFor;
})(window.D2048 = window.D2048 || {});
