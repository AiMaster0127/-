/*!
 * ドパゲーム 第1弾: SNAKE（ドーパミン仕様）
 * 共通シェル(Dopa)の Game 契約を実装したゲーム本体。
 *
 * 新要素①: 重力モード
 *   紫の「重力リンゴ」を食べると数秒だけ画面に重力がかかり、
 *   操作しないでいるとヘビが重力方向へ強制的に引っ張られる。
 * 新要素②: デイリーシード
 *   その日の YYYY-MM-DD を乱数シードにしているので、
 *   リンゴの出現順と種類の並びは同じ日なら全員共通。
 * 演出: リンゴは常に複数個。コンボ・チャージ・大当り（フィーバー）で
 *   画面がバグったように暴れる。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa;

  var COLS = 15;
  var ROWS = 25;
  var CELLS = COLS * ROWS;

  var APPLES_NORMAL = 5;        // 盤面に出しておくリンゴの数
  var APPLES_FEVER = 10;        // フィーバー中はもっと出す
  var COMBO_WINDOW = 2.2;       // 秒: この間に次を食べるとコンボ継続
  var CHARGE_MAX = 10;          // リンゴ何個で大当りか
  var FEVER_TIME = 8;           // フィーバー継続秒数
  var GRAVITY_DURATION = 3.5;
  var GRAVITY_CHANCE = 0.22;
  var GOLDEN_CHANCE = 0.06;
  var PULL_TICKS = 2;

  var DIRS = {
    up: { x: 0, y: -1 }, down: { x: 0, y: 1 },
    left: { x: -1, y: 0 }, right: { x: 1, y: 0 }
  };
  var GRAV_DIRS = ['down', 'down', 'left', 'right', 'up'];

  // パチンコ的な煽り文句
  var HYPE = ['激アツ', 'チャンス', 'ドパドパ', '確定', 'アツい', '継続'];
  var COMBO_WORDS = ['ナイス', 'すごい', 'やば', '止まらん', '神', 'ドーパミン'];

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
    golden: '#ffd166',
    goldenLight: '#fff3c4',
    gravity: '#7c3aed'
  };
  var PARTY = ['#ff4d6d', '#ffd166', '#3ddc97', '#8ad4ff', '#a78bfa', '#ffffff'];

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
    this.apples = [];
    this.grew = false;
    this.dead = true;
  }

  // ---------- ライフサイクル ----------

  Snake.prototype.start = function (run) {
    this.run = run;
    this.rngPos = run.rng;
    this.rngType = run.rngType;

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
    this.fever = { on: false, left: 0, beat: 0 };
    this.combo = 0;
    this.comboT = 0;
    this.maxCombo = 0;
    this.charge = 0;
    this.hotT = 0;
    this.apples = [];
    this.shell.fx.setTint(null);
    this.shell.setMood(null);
    this.shell.ui.setCombo(0);
    this.shell.ui.setCharge(0, false);
    this.fillApples();
  };

  Snake.prototype.tickDuration = function () {
    var d = Math.max(0.075, 0.145 - this.score * 0.002);
    if (this.gravity.on) d *= 0.92;
    return d;
  };

  Snake.prototype.layout = function (w, h) {
    var topInset = h * 0.165, bottomInset = h * 0.035, side = w * 0.035;
    var cell = Math.floor(Math.min((w - side * 2) / COLS, (h - topInset - bottomInset) / ROWS));
    cell = Math.max(4, cell);
    this.cell = cell;
    this.ox = Math.round((w - cell * COLS) / 2);
    this.oy = Math.round(topInset + (h - topInset - bottomInset - cell * ROWS) / 2);
  };

  // ---------- リンゴ ----------

  Snake.prototype.targetApples = function () {
    return this.fever.on ? APPLES_FEVER : APPLES_NORMAL;
  };

  Snake.prototype.fillApples = function () {
    var want = this.targetApples();
    var guard = 0;
    while (this.apples.length < want && guard++ < 40) this.spawnApple();
  };

  /**
   * 乱数の消費回数を「1リンゴにつき固定」にしてあるので、
   * 同じ日付シードなら誰がプレイしてもリンゴの出現順と種類が一致する。
   */
  Snake.prototype.spawnApple = function () {
    var k = this.rngPos.int(CELLS);
    var found = null;
    for (var i = 0; i < CELLS; i++) {
      var idx = (k + i) % CELLS;
      var x = idx % COLS, y = (idx / COLS) | 0;
      if (!this.occupied(x, y)) { found = { x: x, y: y }; break; }
    }
    if (!found) return;

    var roll = this.rngType.next();
    var type = 'normal', gdir = 'down';
    if (this.appleIndex >= 3 && !this.lastWasGravity && roll < GRAVITY_CHANCE) {
      type = 'gravity';
      gdir = GRAV_DIRS[Math.floor(this.rngType.next() * GRAV_DIRS.length)] || 'down';
    } else if (this.appleIndex >= 6 && roll > 1 - GOLDEN_CHANCE) {
      type = 'golden';
    }

    this.apples.push({ x: found.x, y: found.y, type: type, dir: gdir, born: this.t });
    this.lastWasGravity = (type === 'gravity');
    this.appleIndex++;

    if (type === 'golden') this.announceHot();
  };

  Snake.prototype.occupied = function (x, y) {
    var i;
    for (i = 0; i < this.snake.length; i++) {
      if (this.snake[i].x === x && this.snake[i].y === y) return true;
    }
    for (i = 0; i < this.apples.length; i++) {
      if (this.apples[i].x === x && this.apples[i].y === y) return true;
    }
    return false;
  };

  /** 金リンゴ出現＝激アツ予告 */
  Snake.prototype.announceHot = function () {
    if (this.dead) return;
    var fx = this.shell.fx;
    this.hotT = 1.1;
    this.shell.setMood('hot');
    this.shell.sfx.play('siren');
    fx.hype(HYPE[0], { color: C.golden, sub: '金リンゴ出現', life: 1.1 });
    fx.speedLines(C.golden, 0.8);
    fx.flash(C.golden, 0.3, 0.3);
    fx.shake(0.35);
    fx.glitch(0.5, 0.3);
  };

  // ---------- 入力 ----------

  Snake.prototype.pushDir = function (dir) {
    var last = this.queue.length ? this.queue[this.queue.length - 1] : this.dir;
    var a = DIRS[dir], b = DIRS[last];
    if (!a) return;
    if (a.x === -b.x && a.y === -b.y) return;
    if (a.x === b.x && a.y === b.y) return;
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
    var fx = this.shell.fx;

    if (this.hotT > 0) this.hotT -= dt;

    // コンボの時間切れ
    if (this.combo > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) {
        this.combo = 0;
        this.shell.ui.setCombo(0);
      }
    }

    if (this.gravity.on) {
      this.gravity.left -= dt;
      if (this.gravity.left <= 0) {
        this.gravity.on = false;
        this.shell.sfx.play('gravityEnd');
        if (!this.fever.on) { fx.setTint(null); this.shell.setMood(null); }
      } else if (!this.fever.on) {
        var pulse = 0.13 + Math.sin(this.t * 9) * 0.035;
        fx.setTint(C.gravity, pulse);
      }
    }

    if (this.fever.on) {
      this.fever.left -= dt;
      // 虹色にぐるぐる回るティント＋残像で「壊れてる」見た目にする
      fx.setTint('hsl(' + ((this.t * 420) % 360) + ',100%,55%)', 0.17 + Math.sin(this.t * 14) * 0.05);
      fx.smear(0.8, 0.2);
      this.fever.beat -= dt;
      if (this.fever.beat <= 0) {
        this.fever.beat = 0.21;
        this.shell.sfx.play('kick');
        fx.confetti(this.shell.w, 6, PARTY);
        fx.punch(0.02);
        if (Math.random() < 0.35) fx.glitch(0.35, 0.16);
      }
      if (this.fever.left <= 0) this.endFever();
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

    this.prev = this.snake.map(function (s) { return { x: s.x, y: s.y }; });
    var d = DIRS[this.dir];
    var head = { x: this.snake[0].x + d.x, y: this.snake[0].y + d.y };

    if (head.x < 0 || head.y < 0 || head.x >= COLS || head.y >= ROWS) return this.die(head);
    var limit = this.snake.length - 1;
    for (var i = 0; i < limit; i++) {
      if (this.snake[i].x === head.x && this.snake[i].y === head.y) return this.die(head);
    }

    this.snake.unshift(head);
    this.grew = false;

    var hit = -1;
    for (i = 0; i < this.apples.length; i++) {
      if (this.apples[i].x === head.x && this.apples[i].y === head.y) { hit = i; break; }
    }
    if (hit >= 0) {
      this.grew = true;
      this.eat(this.apples.splice(hit, 1)[0]);
      this.fillApples();
    } else {
      this.snake.pop();
    }
  };

  // ---------- 食べたときの大騒ぎ ----------

  Snake.prototype.eat = function (a) {
    var fx = this.shell.fx, sfx = this.shell.sfx;
    var px = this.ox + (a.x + 0.5) * this.cell;
    var py = this.oy + (a.y + 0.5) * this.cell;
    var cell = this.cell;

    this.score++;
    this.shell.setScore(this.score);

    // コンボ
    this.combo++;
    this.comboT = COMBO_WINDOW;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.shell.ui.setCombo(this.combo);

    // 大当りチャージ
    if (!this.fever.on) {
      this.charge++;
      this.shell.ui.setCharge(this.charge / CHARGE_MAX, false);
    }

    var lv = Math.min(20, this.combo);
    var col = a.type === 'gravity' ? [C.gapple, C.gappleLight, '#ffffff']
      : a.type === 'golden' ? [C.golden, C.goldenLight, '#ffffff']
        : [C.apple, C.appleLight, '#ffd7de'];

    // 基本の当たり演出（コンボが乗るほど激しく）
    sfx.play('eat', this.combo);
    fx.shake(0.22 + lv * 0.022);
    fx.punch(0.045 + lv * 0.007);
    fx.kick((Math.random() - 0.5) * (0.008 + lv * 0.002));
    fx.ring(px, py, { color: col[1], from: cell * 0.3, to: cell * (3 + lv * 0.4), life: 0.4, width: 3 });
    fx.burst(px, py, {
      count: 16 + lv * 4, colors: col.concat(this.fever.on ? PARTY : []),
      speed: 260 + lv * 22, size: 4.5 + lv * 0.2, life: 0.6, gravity: 420
    });
    fx.float(px, py - cell * 0.6, '+1', { color: '#ffffff', size: cell * (0.9 + lv * 0.05), spin: true });

    if (this.combo >= 3) {
      fx.float(px, py - cell * 1.8, '×' + this.combo, {
        color: C.golden, size: cell * (0.8 + lv * 0.06), life: 0.9, spin: true
      });
    }
    if (this.combo > 0 && this.combo % 5 === 0) {
      fx.hype(COMBO_WORDS[(this.combo / 5 - 1) % COMBO_WORDS.length] + '!', {
        color: PARTY[(this.combo / 5) % PARTY.length], sub: this.combo + ' COMBO', life: 0.7, scale: 0.8
      });
      fx.speedLines('#ffffff', 0.4);
      fx.confetti(this.shell.w, 24, PARTY);
      sfx.play('bell', this.combo);
    }
    if (this.combo >= 8) fx.glitch(0.25 + lv * 0.02, 0.2);
    if (this.fever.on) {
      fx.confetti(this.shell.w, 14, PARTY);
      fx.strobeFor(PARTY, 0.25, 20, 0.22);
    }

    if (a.type === 'gravity') this.startGravity(a, px, py);
    if (a.type === 'golden') { this.charge = CHARGE_MAX; this.shell.ui.setCharge(1, false); }

    if (!this.fever.on && this.charge >= CHARGE_MAX) this.startFever();
  };

  Snake.prototype.startGravity = function (a, px, py) {
    var fx = this.shell.fx;
    this.gravity.on = true;
    this.gravity.left = GRAVITY_DURATION;
    this.gravity.dir = a.dir;
    this.drift = 0;
    this.shell.sfx.play('gravity');
    if (!this.fever.on) this.shell.setMood('gravity');
    fx.shake(0.55);
    fx.punch(0.09);
    fx.flash(C.gravity, 0.4, 0.3);
    fx.glitch(0.6, 0.35);
    fx.ring(px, py, { color: C.gapple, from: this.cell * 0.4, to: this.cell * 7, life: 0.6, width: 4 });
    fx.hype('GRAVITY', { color: C.gappleLight, sub: '逆らえ！', life: 0.7, scale: 0.75 });
  };

  /** 大当り（フィーバー） */
  Snake.prototype.startFever = function () {
    var fx = this.shell.fx, sfx = this.shell.sfx;
    this.fever.on = true;
    this.fever.left = FEVER_TIME;
    this.fever.beat = 0;
    this.charge = 0;
    this.shell.setMood('fever');
    this.shell.ui.setCharge(1, true);
    this.shell.ui.banner('大当り', 'FEVER TIME');

    sfx.play('jackpot');
    sfx.play('siren');
    sfx.play('riser');

    fx.flash('#ffffff', 0.85, 0.5);
    fx.shake(1);
    fx.punch(0.28);
    fx.kick((Math.random() - 0.5) * 0.12);
    fx.glitch(1, 0.8);
    fx.smear(1, 0.8);
    fx.garble(20, 0.7);
    fx.speedLines(C.golden, 1.1);
    fx.strobeFor(PARTY, 1.2, 18, 0.35);
    fx.confetti(this.shell.w, 160, PARTY);
    this.fillApples();
  };

  Snake.prototype.endFever = function () {
    this.fever.on = false;
    this.shell.ui.setCharge(0, false);
    this.shell.ui.banner(null);
    this.shell.sfx.play('feverEnd');
    this.shell.fx.setTint(this.gravity.on ? C.gravity : null, 0.14);
    this.shell.setMood(this.gravity.on ? 'gravity' : null);
    this.shell.fx.flash('#ffffff', 0.3, 0.3);
    // 余ったリンゴは通常数まで戻す
    this.apples.length = Math.min(this.apples.length, APPLES_NORMAL);
  };

  Snake.prototype.pullFx = function () {
    var head = this.snake[0];
    var px = this.ox + (head.x + 0.5) * this.cell;
    var py = this.oy + (head.y + 0.5) * this.cell;
    var g = DIRS[this.gravity.dir];
    this.shell.fx.burst(px, py, {
      count: 8, colors: [C.gapple, '#ffffff'], speed: 110, size: 3.5, life: 0.35,
      gravity: 0, angle: Math.atan2(g.y, g.x), spread: 1.1
    });
  };

  Snake.prototype.die = function (head) {
    if (this.dead) return;
    this.dead = true;
    var px = this.ox + (Math.max(0, Math.min(COLS - 1, head.x)) + 0.5) * this.cell;
    var py = this.oy + (Math.max(0, Math.min(ROWS - 1, head.y)) + 0.5) * this.cell;
    var fx = this.shell.fx;
    fx.burst(px, py, {
      count: 48, colors: [C.head, C.body1, '#ffffff', C.apple],
      speed: 460, size: 6.5, life: 0.9, gravity: 700
    });
    fx.ring(px, py, { color: '#ff4d6d', from: 4, to: this.cell * 9, life: 0.7, width: 5 });
    fx.setTint(null);
    this.gravity.on = false;
    this.fever.on = false;
    this.shell.ui.setCombo(0);
    this.shell.ui.setCharge(0, false);
    this.shell.ui.banner(null);
    this.shell.gameOver();
  };

  // ---------- HUD / 成績 ----------

  Snake.prototype.hud = function () {
    return { gravity: this.gravity.on ? this.gravity.left / GRAVITY_DURATION : null };
  };

  Snake.prototype.stats = function () {
    return [['最大コンボ', '×' + this.maxCombo], ['ヘビのながさ', this.snake.length]];
  };

  // ---------- 描画 ----------

  Snake.prototype.render = function (ctx, w, h) {
    this.layout(w, h);
    var cell = this.cell, ox = this.ox, oy = this.oy;
    var bw = cell * COLS, bh = cell * ROWS;
    var alpha = this.dead ? 1 : Math.max(0, Math.min(1, this.acc / this.tickDuration()));

    if (this.fever.on || this.hotT > 0) this.drawSunburst(ctx, w, h);

    ctx.save();
    roundRect(ctx, ox - 4, oy - 4, bw + 8, bh + 8, 14);
    ctx.fillStyle = C.board;
    ctx.fill();
    ctx.lineWidth = this.fever.on ? 4 : 2;
    if (this.fever.on) {
      ctx.strokeStyle = 'hsl(' + ((this.t * 420) % 360) + ',100%,65%)';
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = 26;
    } else if (this.gravity.on) {
      ctx.strokeStyle = 'rgba(167,139,250,0.85)';
      ctx.shadowColor = C.gapple; ctx.shadowBlur = 16;
    } else {
      ctx.strokeStyle = C.boardEdge;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    roundRect(ctx, ox, oy, bw, bh, 10);
    ctx.clip();

    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var x = 1; x < COLS; x++) { ctx.moveTo(ox + x * cell + 0.5, oy); ctx.lineTo(ox + x * cell + 0.5, oy + bh); }
    for (var y = 1; y < ROWS; y++) { ctx.moveTo(ox, oy + y * cell + 0.5); ctx.lineTo(ox + bw, oy + y * cell + 0.5); }
    ctx.stroke();

    // 盤面の中にも薄く放射を入れて、フィーバー中の密度を上げる
    if (this.fever.on) this.drawSunburst(ctx, w, h, 0.8);
    if (this.gravity.on) this.drawGravityFlow(ctx, ox, oy, bw, bh);
    for (var i = 0; i < this.apples.length; i++) this.drawApple(ctx, this.apples[i]);
    this.drawSnake(ctx, alpha);
    ctx.restore();
  };

  /** 背景の回転する放射（フィーバー・激アツ用） */
  Snake.prototype.drawSunburst = function (ctx, w, h, mul) {
    mul = mul == null ? 1 : mul;
    var cx = w / 2, cy = h * 0.5, r = Math.hypot(w, h);
    var spin = this.t * (this.fever.on ? 1.1 : 0.5);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(spin);
    for (var i = 0; i < 16; i++) {
      ctx.fillStyle = this.fever.on
        ? 'hsla(' + ((this.t * 300 + i * 22) % 360) + ',100%,60%,' + (0.10 * mul) + ')'
        : 'rgba(255,209,102,' + (0.09 * mul) + ')';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, r, (i / 16) * Math.PI * 2, (i / 16) * Math.PI * 2 + Math.PI / 16);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  };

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

  Snake.prototype.drawApple = function (ctx, a) {
    var cell = this.cell;
    var cx = this.ox + (a.x + 0.5) * cell;
    var cy = this.oy + (a.y + 0.5) * cell;
    var golden = a.type === 'golden', grav = a.type === 'gravity';
    var speed = golden ? 9 : grav ? 7 : 4.5;
    var pulse = 1 + Math.sin(this.t * speed + a.x + a.y) * (golden ? 0.18 : grav ? 0.12 : 0.07);
    var r = cell * 0.34 * pulse;
    var main = golden ? C.golden : grav ? C.gapple : C.apple;
    var light = golden ? C.goldenLight : grav ? C.gappleLight : C.appleLight;

    ctx.save();
    ctx.shadowColor = main;
    ctx.shadowBlur = cell * (golden ? 1.3 : grav ? 0.9 : 0.55);
    ctx.fillStyle = main;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.35, r * 0.28, 0, Math.PI * 2);
    ctx.fill();

    if (golden) {
      // 金リンゴ: きらめく四方向の光
      var ang = this.t * 3;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1.2, cell * 0.06);
      ctx.lineCap = 'round';
      for (var i = 0; i < 4; i++) {
        var th = ang + (i / 4) * Math.PI * 2;
        var len = r * (1.5 + Math.sin(this.t * 8 + i) * 0.35);
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(th) * r * 0.8, cy + Math.sin(th) * r * 0.8);
        ctx.lineTo(cx + Math.cos(th) * len, cy + Math.sin(th) * len);
        ctx.stroke();
      }
    } else if (grav) {
      var a2 = this.t * 2.4;
      ctx.strokeStyle = C.gappleLight;
      ctx.lineWidth = Math.max(1.2, cell * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.7, a2, a2 + Math.PI * 1.2);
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
      var col;
      if (this.fever.on) col = 'hsl(' + ((this.t * 420 + i * 24) % 360) + ',100%,65%)';
      else col = i === 0 ? C.head : mixColor(C.body1, C.body2, Math.min(1, k * 1.2));

      var sz = size;
      if (this.grew && i === n - 1 && !this.dead) sz = size * (0.35 + 0.65 * alpha);
      if (this.dead && i === 0) col = (Math.floor(this.t * 14) % 2) ? '#ff4d6d' : C.head;
      // コンボ中は体がわずかに脈打つ
      if (this.combo >= 5 && !this.dead) sz *= 1 + Math.sin(this.t * 18 - i * 0.5) * 0.05;

      ctx.save();
      if (i === 0) {
        ctx.shadowColor = this.fever.on ? col : (this.gravity.on ? C.gapple : C.head);
        ctx.shadowBlur = cell * (this.fever.on ? 1.1 : 0.7);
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
