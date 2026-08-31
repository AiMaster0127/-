/*!
 * ドパゲーム 第1弾: SNAKE
 * 共通シェル(Dopa)の Game 契約を実装したゲーム本体。
 *
 * 新要素①: 重力モード
 *   紫の「重力リンゴ」を食べると 3.5 秒だけ画面に重力がかかり、
 *   操作しないでいるとヘビが重力方向へ強制的に引っ張られる。
 *   ＝プレイヤーは重力に逆らって操作し続ける必要がある。
 * 新要素②: デイリーシード
 *   その日の YYYY-MM-DD を乱数シードにしているので、
 *   リンゴの出現順と重力リンゴの並びは同じ日なら全員共通。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa;

  var COLS = 15;
  var ROWS = 25;
  var CELLS = COLS * ROWS;

  var GRAVITY_DURATION = 3.5;   // 秒
  var GRAVITY_CHANCE = 0.28;    // 重力リンゴの出現率
  var PULL_TICKS = 2;           // 何ティック操作しないと引っ張られるか

  var DIRS = {
    up: { x: 0, y: -1 }, down: { x: 0, y: 1 },
    left: { x: -1, y: 0 }, right: { x: 1, y: 0 }
  };
  var GRAV_DIRS = ['down', 'down', 'left', 'right', 'up']; // 下方向をやや多めに

  var C = {
    board: '#0d1322',
    boardEdge: '#1d2942',
    grid: 'rgba(120,150,200,0.075)',
    head: '#8affc1',
    body1: '#3ddc97',
    body2: '#17976a',
    apple: '#ff4d6d',
    appleLight: '#ffa3b4',
    gapple: '#a78bfa',
    gappleLight: '#ddd2ff',
    gravity: '#7c3aed'
  };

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

  function lerp(a, b, t) { return a + (b - a) * t; }

  function mixColor(c1, c2, t) {
    // #rrggbb 同士の線形補間
    var a = parseInt(c1.slice(1), 16), b = parseInt(c2.slice(1), 16);
    var r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
    var g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
    var bl = Math.round(lerp(a & 255, b & 255, t));
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }

  function Snake(shell) {
    this.shell = shell;
    this.t = 0;
    this.acc = 0;
    this.cell = 10;
    this.ox = 0; this.oy = 0;
    this.snake = [];
    this.prev = [];
    this.grew = false;
    this.dead = true;
  }

  // ---------- ライフサイクル ----------

  Snake.prototype.start = function (run) {
    this.run = run;
    this.rngPos = run.rng;      // リンゴ座標用ストリーム
    this.rngType = run.rngType; // リンゴ種類 / 重力方向用ストリーム

    var cx = (COLS / 2) | 0, cy = ((ROWS / 2) | 0) + 4;
    this.snake = [
      { x: cx, y: cy }, { x: cx, y: cy + 1 }, { x: cx, y: cy + 2 }, { x: cx, y: cy + 3 }
    ];
    this.prev = this.snake.map(function (s) { return { x: s.x, y: s.y }; });
    this.dir = 'up';
    this.queue = [];
    this.grew = false;
    this.dead = false;
    this.score = 0;
    this.appleIndex = 0;
    this.lastWasGravity = false;
    this.steered = false;
    this.drift = 0;
    this.t = 0;
    this.acc = 0;
    this.gravity = { on: false, left: 0, dir: 'down' };
    this.shell.fx.setTint(null);
    this.spawnApple();
  };

  Snake.prototype.tickDuration = function () {
    var d = Math.max(0.075, 0.145 - this.score * 0.0025);
    return this.gravity.on ? d * 0.92 : d;
  };

  /** 盤面のレイアウト（HUD の下に収まるように中央寄せ） */
  Snake.prototype.layout = function (w, h) {
    // HUD（スコア＋重力ゲージ）の下に盤面が来るように上を空ける
    var topInset = h * 0.135, bottomInset = h * 0.035, side = w * 0.035;
    var cell = Math.floor(Math.min((w - side * 2) / COLS, (h - topInset - bottomInset) / ROWS));
    cell = Math.max(4, cell);
    this.cell = cell;
    this.ox = Math.round((w - cell * COLS) / 2);
    this.oy = Math.round(topInset + (h - topInset - bottomInset - cell * ROWS) / 2);
  };

  // ---------- リンゴ ----------

  /**
   * 乱数の消費回数を「1リンゴにつき固定」にしてあるので、
   * 同じ日付シードなら誰がプレイしてもリンゴの出現順が一致する。
   */
  Snake.prototype.spawnApple = function () {
    var k = this.rngPos.int(CELLS);
    var found = null;
    for (var i = 0; i < CELLS; i++) {
      var idx = (k + i) % CELLS;
      var x = idx % COLS, y = (idx / COLS) | 0;
      if (!this.occupied(x, y)) { found = { x: x, y: y }; break; }
    }
    if (!found) found = { x: 0, y: 0 };

    // 種類の抽選（1リンゴにつき必ず1回引く → 並びは全員共通）
    var roll = this.rngType.next();
    var isGravity = this.appleIndex >= 3 && !this.lastWasGravity && roll < GRAVITY_CHANCE;
    var gdir = 'down';
    if (isGravity) gdir = GRAV_DIRS[Math.floor(this.rngType.next() * GRAV_DIRS.length)] || 'down';

    this.apple = { x: found.x, y: found.y, gravity: isGravity, dir: gdir, born: this.t };
    this.lastWasGravity = isGravity;
    this.appleIndex++;
  };

  Snake.prototype.occupied = function (x, y) {
    for (var i = 0; i < this.snake.length; i++) {
      if (this.snake[i].x === x && this.snake[i].y === y) return true;
    }
    return false;
  };

  // ---------- 入力 ----------

  Snake.prototype.pushDir = function (dir) {
    var last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    var a = DIRS[dir], b = DIRS[last];
    if (!a) return;
    if (a.x === -b.x && a.y === -b.y) return; // 180度反転は無効
    if (a.x === b.x && a.y === b.y) return;   // 同じ向きは積まない
    if (this.queue.length >= 2) this.queue.shift();
    this.queue.push(dir);
    this.steered = true;
    this.shell.sfx.play('turn');
  };

  Snake.prototype.input = function (a) {
    if (this.dead) return;
    if (a.type === 'dir') {
      this.pushDir(a.dir);
    } else if (a.type === 'tap') {
      // タップした方向へ「曲がる」。進行方向と垂直な軸だけを見る。
      var w = this.shell.w, h = this.shell.h;
      var px = a.x * w, py = a.y * h;
      var head = this.snake[0];
      var hx = this.ox + (head.x + 0.5) * this.cell;
      var hy = this.oy + (head.y + 0.5) * this.cell;
      var cur = DIRS[this.queue.length ? this.queue[this.queue.length - 1] : this.dir];
      if (cur.x !== 0) this.pushDir(py < hy ? 'up' : 'down');
      else this.pushDir(px < hx ? 'left' : 'right');
    }
  };

  // ---------- 更新 ----------

  Snake.prototype.update = function (dt) {
    this.t += dt;
    if (this.dead) return;

    if (this.gravity.on) {
      this.gravity.left -= dt;
      if (this.gravity.left <= 0) {
        this.gravity.on = false;
        this.shell.fx.setTint(null);
        this.shell.sfx.play('gravityEnd');
      } else {
        // 発動中は画面の色味を変えて一目で分かるようにする
        var pulse = 0.13 + Math.sin(this.t * 9) * 0.035;
        this.shell.fx.setTint(C.gravity, pulse);
      }
    }

    this.acc += dt;
    var dur = this.tickDuration();
    var guard = 0;
    while (this.acc >= dur && !this.dead && guard++ < 4) {
      this.acc -= dur;
      this.tick();
      dur = this.tickDuration();
    }
  };

  Snake.prototype.tick = function () {
    // --- 重力の引っ張り ---
    if (this.gravity.on) {
      if (this.steered) this.drift = 0;
      else this.drift++;
      if (this.drift >= PULL_TICKS && !this.queue.length) {
        var g = DIRS[this.gravity.dir], c = DIRS[this.dir];
        var opposite = (g.x === -c.x && g.y === -c.y);
        var same = (g.x === c.x && g.y === c.y);
        if (!opposite && !same) {
          this.queue.push(this.gravity.dir);
          this.pullFx();
        }
        this.drift = 0;
      }
    }
    this.steered = false;

    if (this.queue.length) this.dir = this.queue.shift();

    // --- 移動 ---
    this.prev = this.snake.map(function (s) { return { x: s.x, y: s.y }; });
    var d = DIRS[this.dir];
    var head = { x: this.snake[0].x + d.x, y: this.snake[0].y + d.y };

    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) return this.die(head, 'wall');
    var limit = this.snake.length - 1; // 尻尾は同じティックで空くので当たらない
    for (var i = 0; i < limit; i++) {
      if (this.snake[i].x === head.x && this.snake[i].y === head.y) return this.die(head, 'self');
    }

    this.snake.unshift(head);
    this.grew = false;

    if (this.apple && head.x === this.apple.x && head.y === this.apple.y) {
      this.grew = true;
      this.eat();
    } else {
      this.snake.pop();
    }
  };

  Snake.prototype.eat = function () {
    var a = this.apple;
    var px = this.ox + (a.x + 0.5) * this.cell;
    var py = this.oy + (a.y + 0.5) * this.cell;
    this.score++;
    this.shell.setScore(this.score);

    if (a.gravity) {
      this.gravity.on = true;
      this.gravity.left = GRAVITY_DURATION;
      this.gravity.dir = a.dir;
      this.drift = 0;
      this.shell.sfx.play('gravity');
      this.shell.fx.shake(0.5);
      this.shell.fx.flash(C.gravity, 0.35, 0.3);
      this.shell.fx.ring(px, py, { color: C.gapple, from: this.cell * 0.4, to: this.cell * 6, life: 0.6, width: 4 });
      this.shell.fx.burst(px, py, {
        count: 26, colors: [C.gapple, C.gappleLight, '#ffffff'],
        speed: 300, size: 5, life: 0.7, gravity: 120
      });
      this.shell.fx.float(px, py - this.cell, 'GRAVITY!', { color: C.gappleLight, size: this.cell * 0.95, life: 1 });
    } else {
      // 取得時: 軽いシェイク + パーティクル
      this.shell.sfx.play('eat', this.score);
      this.shell.fx.shake(0.26);
      this.shell.fx.ring(px, py, { color: C.appleLight, from: this.cell * 0.3, to: this.cell * 3.2, life: 0.4, width: 3 });
      this.shell.fx.burst(px, py, {
        count: 16, colors: [C.apple, C.appleLight, '#ffd7de'],
        speed: 250, size: 4.5, life: 0.55, gravity: 420
      });
      this.shell.fx.float(px, py - this.cell * 0.6, '+1', { color: '#ffffff', size: this.cell * 0.9 });
    }
    this.spawnApple();
  };

  Snake.prototype.pullFx = function () {
    var head = this.snake[0];
    var px = this.ox + (head.x + 0.5) * this.cell;
    var py = this.oy + (head.y + 0.5) * this.cell;
    var g = DIRS[this.gravity.dir];
    this.shell.fx.burst(px, py, {
      count: 6, colors: [C.gapple, '#ffffff'], speed: 90, size: 3, life: 0.35,
      gravity: 0, angle: Math.atan2(g.y, g.x), spread: 1.1
    });
  };

  Snake.prototype.die = function (head, cause) {
    if (this.dead) return;
    this.dead = true;
    this.deadHead = head;
    this.cause = cause;
    var px = this.ox + (Math.max(0, Math.min(COLS - 1, head.x)) + 0.5) * this.cell;
    var py = this.oy + (Math.max(0, Math.min(ROWS - 1, head.y)) + 0.5) * this.cell;
    this.shell.fx.burst(px, py, {
      count: 34, colors: [C.head, C.body1, '#ffffff', C.apple],
      speed: 420, size: 6, life: 0.9, gravity: 700
    });
    this.shell.fx.ring(px, py, { color: '#ff4d6d', from: 4, to: this.cell * 8, life: 0.7, width: 5 });
    this.shell.fx.setTint(null);
    this.gravity.on = false;
    this.shell.gameOver();
  };

  // ---------- HUD / 成績 ----------

  Snake.prototype.hud = function () {
    return { gravity: this.gravity.on ? this.gravity.left / GRAVITY_DURATION : null };
  };

  Snake.prototype.stats = function () {
    return [['ヘビのながさ', this.snake.length]];
  };

  // ---------- 描画 ----------

  Snake.prototype.render = function (ctx, w, h) {
    this.layout(w, h);
    var cell = this.cell, ox = this.ox, oy = this.oy;
    var bw = cell * COLS, bh = cell * ROWS;
    var alpha = this.dead ? 1 : Math.max(0, Math.min(1, this.acc / this.tickDuration()));

    // 盤面
    ctx.save();
    roundRect(ctx, ox - 4, oy - 4, bw + 8, bh + 8, 14);
    ctx.fillStyle = C.board;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = this.gravity.on ? 'rgba(167,139,250,0.85)' : C.boardEdge;
    if (this.gravity.on) { ctx.shadowColor = C.gapple; ctx.shadowBlur = 16; }
    ctx.stroke();
    ctx.shadowBlur = 0;

    // 盤面外へはみ出さないようにクリップ
    roundRect(ctx, ox, oy, bw, bh, 10);
    ctx.clip();

    // グリッド
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 1; x < COLS; x++) { ctx.moveTo(ox + x * cell + 0.5, oy); ctx.lineTo(ox + x * cell + 0.5, oy + bh); }
    for (var y = 1; y < ROWS; y++) { ctx.moveTo(ox, oy + y * cell + 0.5); ctx.lineTo(ox + bw, oy + y * cell + 0.5); }
    ctx.stroke();

    if (this.gravity.on) this.drawGravityFlow(ctx, ox, oy, bw, bh);
    this.drawApple(ctx);
    this.drawSnake(ctx, alpha);
    ctx.restore();
  };

  /** 重力方向へ流れる矢印（どちらに引かれているか一目で分かる） */
  Snake.prototype.drawGravityFlow = function (ctx, ox, oy, bw, bh) {
    var g = DIRS[this.gravity.dir];
    var cell = this.cell;
    var span = (g.x !== 0 ? bw : bh);
    var period = cell * 2.2;
    var shift = (this.t * cell * 3.6) % period;
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.strokeStyle = C.gappleLight;
    ctx.lineWidth = Math.max(1.5, cell * 0.09);
    ctx.lineCap = 'round';
    var lanes = g.x !== 0 ? ROWS : COLS;
    for (var i = 0; i < lanes; i += 3) {
      for (var p = -period; p < span + period; p += period) {
        var d = p + shift * (g.x + g.y > 0 ? 1 : -1);
        var cx, cy;
        if (g.x !== 0) { cx = ox + (g.x > 0 ? d : bw - d); cy = oy + (i + 0.5) * cell; }
        else { cx = ox + (i + 0.5) * cell; cy = oy + (g.y > 0 ? d : bh - d); }
        var s = cell * 0.3;
        ctx.beginPath();
        if (g.x !== 0) {
          ctx.moveTo(cx - s * g.x, cy - s);
          ctx.lineTo(cx + s * g.x, cy);
          ctx.lineTo(cx - s * g.x, cy + s);
        } else {
          ctx.moveTo(cx - s, cy - s * g.y);
          ctx.lineTo(cx, cy + s * g.y);
          ctx.lineTo(cx + s, cy - s * g.y);
        }
        ctx.stroke();
      }
    }
    ctx.restore();
  };

  Snake.prototype.drawApple = function (ctx) {
    var a = this.apple;
    if (!a) return;
    var cell = this.cell;
    var cx = this.ox + (a.x + 0.5) * cell;
    var cy = this.oy + (a.y + 0.5) * cell;
    var pulse = 1 + Math.sin(this.t * (a.gravity ? 7 : 4.5)) * (a.gravity ? 0.12 : 0.07);
    var r = cell * 0.34 * pulse;

    ctx.save();
    ctx.shadowColor = a.gravity ? C.gapple : C.apple;
    ctx.shadowBlur = cell * (a.gravity ? 0.9 : 0.55);
    ctx.fillStyle = a.gravity ? C.gapple : C.apple;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    // ハイライト
    ctx.fillStyle = a.gravity ? C.gappleLight : C.appleLight;
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    if (a.gravity) {
      // 重力リンゴ: 回転するリング + 方向の矢印
      var ang = this.t * 2.4;
      ctx.strokeStyle = C.gappleLight;
      ctx.lineWidth = Math.max(1.2, cell * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.7, ang, ang + Math.PI * 1.2);
      ctx.stroke();
      var g = DIRS[a.dir], s = r * 0.55;
      ctx.beginPath();
      ctx.lineCap = 'round';
      ctx.moveTo(cx - g.x * s * 0.2 - (g.y ? s : 0), cy - g.y * s * 0.2 - (g.x ? s : 0));
      ctx.lineTo(cx + g.x * s, cy + g.y * s);
      ctx.lineTo(cx - g.x * s * 0.2 + (g.y ? s : 0), cy - g.y * s * 0.2 + (g.x ? s : 0));
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    }
    ctx.restore();
  };

  Snake.prototype.drawSnake = function (ctx, alpha) {
    var cell = this.cell, ox = this.ox, oy = this.oy;
    var n = this.snake.length;
    var size = cell * 0.86, r = cell * 0.3;

    for (var i = n - 1; i >= 0; i--) {
      var cur = this.snake[i];
      var pv = this.prev[i] || this.prev[this.prev.length - 1] || cur;
      var gx = lerp(pv.x, cur.x, alpha);
      var gy = lerp(pv.y, cur.y, alpha);
      var cx = ox + (gx + 0.5) * cell;
      var cy = oy + (gy + 0.5) * cell;

      var k = n > 1 ? i / (n - 1) : 0;
      var col = i === 0 ? C.head : mixColor(C.body1, C.body2, Math.min(1, k * 1.2));
      var sz = size;
      // 生えたての尻尾はふくらみながら出てくる
      if (this.grew && i === n - 1 && !this.dead) sz = size * (0.35 + 0.65 * alpha);
      // 死亡時は頭を赤く点滅
      if (this.dead && i === 0) col = (Math.floor(this.t * 14) % 2) ? '#ff4d6d' : C.head;

      ctx.save();
      if (i === 0) {
        ctx.shadowColor = this.gravity.on ? C.gapple : C.head;
        ctx.shadowBlur = cell * 0.7;
      }
      ctx.fillStyle = col;
      roundRect(ctx, cx - sz / 2, cy - sz / 2, sz, sz, r);
      ctx.fill();
      ctx.restore();

      if (i === 0) this.drawEyes(ctx, cx, cy, cell);
    }
  };

  Snake.prototype.drawEyes = function (ctx, cx, cy, cell) {
    var d = DIRS[this.dir];
    var ex = d.y !== 0 ? cell * 0.19 : 0;
    var ey = d.x !== 0 ? cell * 0.19 : 0;
    var fx = d.x * cell * 0.13, fy = d.y * cell * 0.13;
    var rad = cell * 0.1;
    ctx.fillStyle = '#08121a';
    for (var s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.arc(cx + fx + ex * s, cy + fy + ey * s, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  Dopa.registerGame({
    id: 'snake',
    title: 'SNAKE',
    shareName: 'Snake',
    bg: '#070a12',
    hint: 'スワイプ / タップで方向転換　PCは ↑↓←→ か WASD',
    create: function (shell) { return new Snake(shell); }
  });
})(window);
