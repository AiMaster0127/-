/* =========================================================
   ドパゲーム : DOPA DASH  —  無限スコア・エンドレスランナー
   本体ロジック。共通シェル（/shell/）の上に載るだけで、
   スコア・ベスト・シード・演出・共有はシェル側が担当する。

   ■ 無限性の設計
     speed(d) = BASE * (1 + d/9000)^0.5   … 距離の関数 = 上限なし
     距離の関数なので フレームレートに依存せず、
     同じシードなら必ず同じ障害物列 = 全員同条件で競える。
   ========================================================= */
(function (global) {
  'use strict';

  var W = 540, H = 960;
  var GY = 700;                   // 地面の高さ
  var PX = 150;                   // 自機の画面X
  var PW = 44, PH = 54;

  var BASE   = 430;               // 初速 px/s
  var GRAV   = 3400;
  var JUMP_V = 1150;
  var HOLD_G = 1700;              // 長押し中の弱い重力
  var HOLD_T = 0.22;
  var JUMP2  = 980;               // 2段ジャンプ
  var COYOTE = 0.09;
  var BUFFER = 0.13;

  // 自機の色は背景パレットに依存させない（どのステージでも必ず視認できる）
  var P_TOP = '#ffffff', P_MID = '#16e0ff', P_BOT = '#ff2e63';
  var INK   = 'rgba(5,6,12,.85)';

  var NEAR_PAD   = 40;            // ニアミス判定の余白（攻める価値が出る広さ）
  var COMBO_TIME = 2.2;           // ニアミスが途切れるまでの猶予

  /* ---------- 小道具 ---------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function hsl(c, a) {
    return a == null || a >= 1
      ? 'hsl(' + c[0].toFixed(1) + ',' + c[1].toFixed(1) + '%,' + c[2].toFixed(1) + '%)'
      : 'hsla(' + c[0].toFixed(1) + ',' + c[1].toFixed(1) + '%,' + c[2].toFixed(1) + '%,' + a + ')';
  }
  function lerpC(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function shiftH(c, d) { return [(c[0] + d) % 360, c[1], c[2]]; }
  // 決定論的な擬似ノイズ（背景の形を毎フレーム同じにするため）
  function nz(i) { var x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); }

  function speedAt(d) { return BASE * Math.pow(1 + d / 9000, 0.5); }

  /* ---------- ステージ（無限に世界が変わる） ---------- */
  var PAL = [
    { n: 'DAWN',   jp: '夜明け',
      t: [232, 55, 10], m: [268, 60, 26], b: [22, 85, 58],
      g: [230, 45, 9],  a: [45, 100, 62], s: [240, 45, 17], st: [45, 100, 88] },
    { n: 'NEON',   jp: '電飾街',
      t: [258, 70, 8],  m: [285, 80, 20], b: [190, 90, 45],
      g: [265, 55, 8],  a: [320, 100, 62], s: [270, 60, 15], st: [190, 100, 80] },
    { n: 'SUNSET', jp: '黄昏',
      t: [250, 50, 11], m: [330, 70, 30], b: [35, 95, 60],
      g: [300, 40, 9],  a: [50, 100, 65], s: [320, 45, 18], st: [40, 100, 85] },
    { n: 'VOID',   jp: '虚空',
      t: [230, 40, 4],  m: [250, 55, 11], b: [200, 65, 20],
      g: [235, 40, 5],  a: [190, 100, 60], s: [240, 45, 10], st: [200, 100, 90] },
    { n: 'MAGMA',  jp: '溶岩',
      t: [8, 60, 6],    m: [350, 70, 20], b: [30, 100, 52],
      g: [8, 60, 7],    a: [45, 100, 60], s: [5, 65, 13], st: [30, 100, 78] },
    { n: 'GLITCH', jp: '電脳',
      t: [186, 55, 6],  m: [163, 70, 16], b: [104, 72, 34],
      g: [190, 50, 6],  a: [85, 100, 58], s: [172, 60, 12], st: [120, 100, 80] },
    { n: 'PRISM',  jp: '極彩',
      t: [280, 60, 8],  m: [205, 80, 24], b: [318, 80, 48],
      g: [290, 50, 7],  a: [60, 100, 66], s: [262, 60, 14], st: [300, 100, 85] }
  ];

  // 100 / 500 / 1000 / 2500 / 5000 / 10000 / 20000 … 以降は倍々（天井なし）
  var THRESH = (function () {
    var a = [0, 100, 500, 1000, 2500, 5000, 10000, 20000];
    for (var i = 0; i < 40; i++) a.push(a[a.length - 1] * 2);
    return a;
  })();

  function palAt(i) {
    var p = PAL[i % PAL.length];
    var loop = Math.floor(i / PAL.length);
    var d = loop * 47;
    return {
      n: p.n, jp: p.jp, loop: loop,
      t: shiftH(p.t, d), m: shiftH(p.m, d), b: shiftH(p.b, d),
      g: shiftH(p.g, d), a: shiftH(p.a, d), s: shiftH(p.s, d), st: shiftH(p.st, d)
    };
  }

  /* =========================================================
     ゲーム本体
     ========================================================= */
  var G = {

    /* ---------------- 初期化 ---------------- */
    init: function (api) {
      this.stars = [];
      for (var i = 0; i < 70; i++) {
        this.stars.push({ x: Math.random() * W, y: Math.random() * (GY - 60),
                          r: 0.6 + Math.random() * 2.1, p: 0.25 + Math.random() * 0.5,
                          tw: Math.random() * 6.28 });
      }
      this.lines = [];
      for (i = 0; i < 18; i++) this.lines.push({ y: Math.random() * H, o: Math.random(), l: 0.4 + Math.random() });

      this.vig = null;
      this.reset(api, true);
    },

    /* ---------------- ラン開始 ---------------- */
    reset: function (api, attract) {
      this.attract = !!attract;
      this.dist = 0;
      this.speed = BASE;
      this.py = GY - PH;
      this.vy = 0;
      this.onGround = true;
      this.jumps = 0;
      this.holdT = 0;
      this.coyote = 0;
      this.buffer = 0;
      this.dead = false;
      this.deadVX = 0; this.rot = 0; this.vrot = 0;
      this.squash = 1;
      this.dustT = 0;
      this.trail = [];

      this.obs = [];
      this.nextX = W + 420;         // 最初の障害物までは余裕を持たせる（0秒で事故らない）
      this.lastType = '';

      this.combo = 0;
      this.comboT = 0;
      this.mult = 1;
      this.maxCombo = 0;
      this.nearCount = 0;
      this.perfectCount = 0;

      this.stageI = 0;
      this.pal = palAt(0);
      this.palFrom = palAt(0);
      this.palTo = palAt(0);
      this.palT = 1;

      this.t = 0;
      api.hud.combo = 0; api.hud.mult = 1; api.hud.comboRatio = 0;
      api.hud.speedMul = 1;
      api.hud.stage = 'STAGE 1 ・ ' + this.pal.n;
    },

    start: function (api) { this.reset(api, false); },

    /* ---------------- 入力 ---------------- */
    press: function (api) {
      if (this.attract || this.dead) return;
      this.buffer = BUFFER;
      this.tryJump(api);
    },
    release: function () { this.holdT = 0; },

    tryJump: function (api) {
      if (this.onGround || this.coyote > 0) {
        this.vy = -JUMP_V;
        this.onGround = false;
        this.coyote = 0;
        this.jumps = 1;
        this.holdT = HOLD_T;
        this.buffer = 0;
        this.squash = 1.35;
        api.sfx.play('jump');
        api.fx.burst(PX + PW / 2, GY, {
          count: 10, speed: 260, size: 5, life: .34, gravity: 500,
          angle: -Math.PI / 2, spread: 2.4, colors: [hsl(this.pal.a), '#fff']
        });
        api.fx.ring(PX + PW / 2, GY, { color: hsl(this.pal.a), speed: 520, width: 5, life: .26, scaleX: 2.1, r0: 6 });
      } else if (this.jumps < 2) {
        this.vy = -JUMP2;
        this.jumps = 2;
        this.holdT = HOLD_T * 0.7;
        this.buffer = 0;
        this.squash = 1.3;
        this.vrot = -16;
        api.sfx.play('jump2');
        api.fx.burst(PX + PW / 2, this.py + PH, {
          count: 16, speed: 330, size: 5, life: .4, gravity: 420,
          angle: Math.PI / 2, spread: 2.2,
          colors: [hsl(this.pal.a), '#fff', hsl(this.pal.st)]
        });
        api.fx.ring(PX + PW / 2, this.py + PH / 2, { color: '#fff', speed: 700, width: 4, life: .25 });
      }
    },

    /* ---------------- 更新 ---------------- */
    update: function (dt, api) {
      this.t += dt;

      // 色のトランジション
      if (this.palT < 1) {
        this.palT = Math.min(1, this.palT + dt / 0.9);
        var k = this.palT * this.palT * (3 - 2 * this.palT);
        this.pal = {
          n: this.palTo.n, jp: this.palTo.jp, loop: this.palTo.loop,
          t: lerpC(this.palFrom.t, this.palTo.t, k), m: lerpC(this.palFrom.m, this.palTo.m, k),
          b: lerpC(this.palFrom.b, this.palTo.b, k), g: lerpC(this.palFrom.g, this.palTo.g, k),
          a: lerpC(this.palFrom.a, this.palTo.a, k), s: lerpC(this.palFrom.s, this.palTo.s, k),
          st: lerpC(this.palFrom.st, this.palTo.st, k)
        };
      }

      // ---- 死亡演出中 ----
      if (this.dead) {
        this.vy += GRAV * 0.8 * dt;
        this.py += this.vy * dt;
        this.rot += this.vrot * dt;
        this.deadVX -= this.deadVX * 2 * dt;
        return;
      }

      // ---- タイトル（アトラクト）: 世界だけ流す = 起動0秒 ----
      if (this.attract) {
        this.speed = BASE * 0.72;
        this.dist += this.speed * dt;
        this.py = GY - PH + Math.sin(this.t * 7) * 3;
        this.emitDust(dt, api, 0.5);
        return;
      }

      // ---- 速度（無限に上がり続ける） ----
      this.speed = speedAt(this.dist);
      this.dist += this.speed * dt;
      var mul = this.speed / BASE;
      api.hud.speedMul = mul;

      // ---- スコア = 生存距離（天井なし） ----
      api.addScore(this.speed * dt / 10);

      // ---- 物理 ----
      var g = (this.holdT > 0 && api.held && this.vy < 0) ? HOLD_G : GRAV;
      if (this.holdT > 0) this.holdT -= dt;
      this.vy += g * dt;
      this.py += this.vy * dt;

      var px0 = this.dist + PX, px1 = px0 + PW;
      var overPit = this.pitUnder(px0 + 6, px1 - 6);

      if (this.py >= GY - PH && !overPit) {
        if (!this.onGround) {
          this.squash = 0.68;
          api.sfx.play('land');
          api.fx.burst(PX + PW / 2, GY, {
            count: 9, speed: 230, size: 4, life: .3, gravity: 700,
            angle: -Math.PI / 2, spread: 2.8, colors: [hsl(this.pal.a, .9), '#fff']
          });
          if (this.vy > 1400) api.fx.shake(3.5);
        }
        this.py = GY - PH;
        this.vy = 0;
        this.onGround = true;
        this.jumps = 0;
        this.coyote = COYOTE;
        this.rot = 0; this.vrot = 0;
        if (this.buffer > 0) this.tryJump(api);
      } else {
        if (this.onGround) this.coyote = COYOTE;
        this.onGround = false;
        this.coyote -= dt;
        this.rot += this.vrot * dt;
        this.vrot -= this.vrot * 3 * dt;
      }
      if (this.buffer > 0) this.buffer -= dt;
      this.squash += (1 - this.squash) * Math.min(1, dt * 13);

      // 穴に落下 → ミス
      if (this.py > GY + 130) { this.kill(api, 'pit'); return; }

      // ---- 障害物の生成・更新 ----
      this.spawn(api);
      this.scan(api, px0, px1);

      // ---- コンボ減衰（攻め続けないと落ちる） ----
      if (this.combo > 0) {
        this.comboT -= dt;
        if (this.comboT <= 0) {
          this.combo = 0; this.mult = 1;
          api.hud.combo = 0; api.hud.mult = 1; api.hud.comboRatio = 0;
        } else {
          api.hud.comboRatio = this.comboT / COMBO_TIME;
        }
      }

      // ---- ステージ進行 ----
      var tgt = this.stageI;
      while (tgt + 1 < THRESH.length && api.score >= THRESH[tgt + 1]) tgt++;
      if (tgt !== this.stageI) { this.stageI = tgt; this.enterStage(api); }

      // ---- 走るほど濃くなる演出 ----
      this.emitDust(dt, api, 1);
      if (mul > 1.35) {
        this.speedDustT = (this.speedDustT || 0) + dt;
        var iv = 0.05 / Math.min(3, mul - 0.3);
        while (this.speedDustT > iv) {
          this.speedDustT -= iv;
          api.fx.burst(W + 20, Math.random() * GY, {
            count: 1, speed: 40, size: 2 + Math.random() * 2.5, life: .5,
            gravity: 0, drag: 0, vx: -this.speed * (0.7 + Math.random() * .8), streak: true,
            colors: [hsl(this.pal.st, .8), hsl(this.pal.a, .7)]
          });
        }
      }
    },

    emitDust: function (dt, api, k) {
      if (!this.onGround) return;
      this.dustT += dt;
      var iv = 0.055;
      while (this.dustT > iv) {
        this.dustT -= iv;
        api.fx.burst(PX + 4, GY - 3, {
          count: 1, speed: 90 * k, size: 3.5, life: .34, gravity: 250,
          angle: Math.PI, spread: 1.1, vx: -this.speed * 0.22,
          colors: [hsl(this.pal.a, .55), hsl(this.pal.st, .5)]
        });
      }
    },

    /* ---------------- ステージ突入演出 ---------------- */
    enterStage: function (api) {
      this.palFrom = this.pal;
      this.palTo = palAt(this.stageI);
      this.palT = 0;

      var name = 'STAGE ' + (this.stageI + 1) + ' ・ ' + this.palTo.n +
                 (this.palTo.loop > 0 ? ' ∞' + (this.palTo.loop + 1) : '');
      api.hud.stage = name;

      api.sfx.play('stage');
      api.flash(hsl(this.palTo.a), 0.55, 0.45);
      api.fx.shake(11);
      api.fx.text(W / 2, 430, name, { size: 40, color: '#fff', life: 1.5, vy: -34 });
      api.fx.text(W / 2, 478, this.palTo.jp, { size: 26, color: hsl(this.palTo.a), life: 1.5, vy: -28 });
      api.fx.ring(W / 2, 430, { color: hsl(this.palTo.a), speed: 1500, width: 12, life: .55 });
      api.fx.burst(W / 2, 430, {
        count: 46, speed: 720, size: 8, life: 1.0, gravity: 500,
        colors: ['#fff', hsl(this.palTo.a), hsl(this.palTo.st)]
      });
    },

    /* =========================================================
       障害物
       ========================================================= */
    spawn: function (api) {
      var guard = 0;
      while (this.nextX < this.dist + W + 360 && guard++ < 24) {
        var x = this.nextX;
        var sp = speedAt(x);
        var tier = x < 3200 ? 0 : x < 11000 ? 1 : x < 28000 ? 2 : 3;

        var types = [['spike', 34], ['block', 22]];
        if (tier >= 1) types.push(['tall', 12], ['pit', 14]);
        if (tier >= 2) types.push(['bar', 9], ['thread', 15]);
        if (tier >= 3) types.push(['cluster', 18]);
        if (this.lastType === 'pit') types = [['spike', 40], ['block', 26]];
        var type = api.weighted(types);

        var o = { type: type, boxes: [], graze: false, minD: 999, done: false, hit: false,
                  x: x, w: 0, pit: null, born: this.t };
        var after = 1;

        if (type === 'spike') {
          o.boxes.push({ x: x, y: GY - 54, w: 36, h: 54 });
          o.w = 36;
        } else if (type === 'block') {
          o.boxes.push({ x: x, y: GY - 92, w: 62, h: 92 });
          o.w = 62;
        } else if (type === 'tall') {
          o.boxes.push({ x: x, y: GY - 158, w: 46, h: 158 });
          o.w = 46; after = 1.5;
        } else if (type === 'bar') {
          o.boxes.push({ x: x, y: GY - 470, w: 130, h: 140 });
          o.w = 130; after = 1.05;
        } else if (type === 'thread') {
          o.boxes.push({ x: x, y: GY - 470, w: 152, h: 140 });
          o.boxes.push({ x: x + 56, y: GY - 54, w: 36, h: 54 });
          o.w = 152; after = 1.3;
        } else if (type === 'pit') {
          var pw = clamp(sp * 0.30, 105, 300);
          o.pit = { x: x, w: pw };
          o.w = pw; after = 1.4;
        } else { // cluster : 一飛びで抜ける連続スパイク（ニアミス連鎖の見せ場）
          var n = tier >= 3 ? api.int(2, 3) : 2;
          var inner = sp * 0.24;
          for (var i = 0; i < n; i++) o.boxes.push({ x: x + i * (inner + 36), y: GY - 54, w: 36, h: 54 });
          o.w = (n - 1) * (inner + 36) + 36;
          after = 1.45;
        }

        this.obs.push(o);
        this.lastType = type;

        var gapT = 0.94 - 0.44 * (x / (x + 52000));
        this.nextX = x + o.w + sp * gapT * api.range(0.92, 1.5) * after;
      }
    },

    pitUnder: function (a, b) {
      for (var i = 0; i < this.obs.length; i++) {
        var p = this.obs[i].pit;
        if (p && b > p.x && a < p.x + p.w) return true;
      }
      return false;
    },

    /* ---------------- 当たり判定 & ニアミス ---------------- */
    scan: function (api, px0, px1) {
      // 判定は少しだけ甘く（理不尽さを消す）
      var a = { x: px0 + 5, y: this.py + 4, w: PW - 10, h: PH - 8 };

      for (var i = this.obs.length - 1; i >= 0; i--) {
        var o = this.obs[i];
        var right = (o.pit ? o.pit.x + o.pit.w : o.x + o.w);
        if (right < this.dist - 200) { this.obs.splice(i, 1); continue; }
        if (o.x > px1 + 420) continue;

        if (o.pit) {
          // 穴の上を低く掠める = ニアミス
          if (!o.done && px1 > o.pit.x && px0 < o.pit.x + o.pit.w) {
            var clr = (GY - (this.py + PH));
            if (clr < 120) { o.graze = true; o.minD = Math.min(o.minD, clr * 0.28); }
          }
        } else {
          for (var b = 0; b < o.boxes.length; b++) {
            var x2 = o.boxes[b];
            var dx = Math.max(x2.x - (a.x + a.w), a.x - (x2.x + x2.w));
            var dy = Math.max(x2.y - (a.y + a.h), a.y - (x2.y + x2.h));
            if (dx < 0 && dy < 0) { o.hit = true; this.kill(api, o.type); return; }
            var d = Math.hypot(Math.max(0, dx), Math.max(0, dy));
            if (d < NEAR_PAD) { o.graze = true; o.minD = Math.min(o.minD, d); }
          }
        }

        // 通過し切った瞬間にボーナス確定
        if (!o.done && right < px0) {
          o.done = true;
          if (o.graze && !o.hit) this.award(api, o);
        }
      }
    },

    award: function (api, o) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      this.nearCount++;
      this.comboT = COMBO_TIME;
      this.mult = 1 + this.combo * 0.3;

      var d = o.minD, base, label, col;
      if (d < 9)       { base = 90; label = 'PERFECT'; col = '#ffd23f'; this.perfectCount++; }
      else if (d < 18) { base = 60; label = 'GREAT';   col = '#16e0ff'; }
      else             { base = 35; label = 'NICE';    col = '#ffffff'; }

      var pts = Math.round(base * this.mult);
      api.addScore(pts);

      api.hud.combo = this.combo;
      api.hud.mult = this.mult;
      api.hud.comboRatio = 1;

      api.sfx.play('near', { level: this.combo - 1 });
      if (label === 'PERFECT') api.sfx.play('perfect');

      var y = this.py + PH / 2;
      api.fx.text(PX + 130, y - 26, label, { size: label === 'PERFECT' ? 40 : 32, color: col, life: .8, vy: -110 });
      api.fx.text(PX + 130, y + 16, '+' + pts, { size: 30, color: '#fff', life: .8, vy: -80 });
      if (this.combo >= 2) {
        api.fx.text(PX + 130, y + 52, '×' + this.mult.toFixed(1), { size: 26, color: '#ff2e63', life: .7, vy: -60 });
      }
      api.fx.ring(PX + PW / 2, y, { color: col, speed: 900 + this.combo * 40, width: 7, life: .34 });
      api.fx.burst(PX + PW / 2, y, {
        count: 12 + Math.min(30, this.combo * 3), speed: 520, size: 6, life: .55, gravity: 340,
        colors: [col, '#fff', hsl(this.pal.st)]
      });
      api.flash(col, 0.1 + Math.min(0.3, this.combo * 0.03), 0.22);
      api.fx.shake(4 + Math.min(12, this.combo * 0.9));
    },

    /* ---------------- ミス ---------------- */
    kill: function (api, cause) {
      if (this.dead) return;
      this.dead = true;
      this.deadVX = -300;
      this.vy = cause === 'pit' ? 200 : -640;
      this.vrot = -11;

      var cx = PX + PW / 2, cy = this.py + PH / 2;
      api.fx.burst(cx, cy, {
        count: 54, speed: 780, size: 9, life: .95, gravity: 1500,
        colors: ['#ff2e63', '#ff7a3d', '#fff', hsl(this.pal.a)]
      });
      api.fx.burst(cx, cy, { count: 22, speed: 1200, size: 5, life: .6, gravity: 300, streak: true,
        colors: ['#fff', '#ff2e63'] });
      api.fx.ring(cx, cy, { color: '#ff2e63', speed: 1800, width: 14, life: .5 });
      api.die();
    },

    /* ---------------- ゲームオーバー画面の1行 ---------------- */
    summary: function () {
      return '最高コンボ ×' + (1 + this.maxCombo * 0.3).toFixed(1) +
             '（' + this.maxCombo + '連）　ニアミス ' + this.nearCount + '回' +
             '　PERFECT ' + this.perfectCount +
             '　到達 STAGE ' + (this.stageI + 1);
    },

    /* =========================================================
       描画
       ========================================================= */
    draw: function (g, api) {
      var p = this.pal;
      var mul = this.speed / BASE;
      var cam = this.dist;

      /* --- 空 --- */
      var sky = g.createLinearGradient(0, 0, 0, GY);
      sky.addColorStop(0, hsl(p.t));
      sky.addColorStop(0.58, hsl(p.m));
      sky.addColorStop(1, hsl(p.b));
      g.fillStyle = sky;
      g.fillRect(0, 0, W, GY);

      /* --- 太陽 --- */
      var sunY = 336 + Math.sin(this.t * 0.4) * 6;
      var sg = g.createRadialGradient(400, sunY, 8, 400, sunY, 175);
      sg.addColorStop(0, hsl(p.st, 0.95));
      sg.addColorStop(0.22, hsl(p.a, 0.55));
      sg.addColorStop(1, hsl(p.a, 0));
      g.fillStyle = sg;
      g.fillRect(180, sunY - 190, 420, 380);
      g.fillStyle = hsl(p.st, 0.9);
      g.beginPath(); g.arc(400, sunY, 40, 0, 6.2832); g.fill();

      /* --- 星 / 浮遊粒子 --- */
      for (var i = 0; i < this.stars.length; i++) {
        var s = this.stars[i];
        var sx = ((s.x - cam * s.p * 0.12) % W + W) % W;
        g.globalAlpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(this.t * 3 + s.tw));
        g.fillStyle = hsl(p.st);
        g.fillRect(sx, s.y, s.r, s.r);
      }
      g.globalAlpha = 1;

      /* --- 遠景シルエット --- */
      this.layer(g, cam, 0.11, 220, 90, 190, hsl(p.s, 0.85), 0);
      this.layer(g, cam, 0.26, 140, 46, 118, hsl(p.s), 1);

      /* --- スピードライン（速いほど濃い） --- */
      if (mul > 1.12) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        var al = Math.min(0.5, (mul - 1.12) * 0.42);
        for (i = 0; i < this.lines.length; i++) {
          var L = this.lines[i];
          var lx = W - (((cam * (1.4 + L.o) + L.o * 900) % (W + 400)));
          var len = 60 + L.l * 190 * mul;
          g.globalAlpha = al * (0.4 + L.l * 0.6);
          g.fillStyle = i % 3 === 0 ? hsl(p.a) : hsl(p.st);
          g.fillRect(lx, L.y % GY, len, 2 + L.l * 2);
        }
        g.restore();
      }

      /* --- 地面 --- */
      var gg = g.createLinearGradient(0, GY, 0, H);
      gg.addColorStop(0, hsl([p.g[0], p.g[1], p.g[2] + 12]));
      gg.addColorStop(1, hsl([p.g[0], p.g[1], Math.max(2, p.g[2] - 4)]));
      g.fillStyle = gg;
      g.fillRect(0, GY, W, H - GY);

      // 流れるシェブロン
      g.save();
      g.globalAlpha = 0.16;
      g.fillStyle = hsl(p.a);
      var step = 92, off = cam % step;
      for (var cx = -off - step; cx < W + step; cx += step) {
        g.beginPath();
        g.moveTo(cx, GY + 36); g.lineTo(cx + 34, GY + 36);
        g.lineTo(cx + 14, GY + 92); g.lineTo(cx - 20, GY + 92);
        g.closePath(); g.fill();
      }
      g.restore();

      /* --- 穴（地面をくり抜く） --- */
      var pits = [];
      for (i = 0; i < this.obs.length; i++) {
        var o = this.obs[i];
        if (!o.pit) continue;
        var x0 = o.pit.x - cam, x1 = x0 + o.pit.w;
        if (x1 < -20 || x0 > W + 20) continue;
        pits.push([x0, x1]);
        var pgd = g.createLinearGradient(0, GY, 0, H);
        pgd.addColorStop(0, 'rgba(0,0,0,.98)');
        pgd.addColorStop(1, 'rgba(0,0,0,.75)');
        g.fillStyle = pgd;
        g.fillRect(x0, GY, x1 - x0, H - GY);
        g.fillStyle = hsl(p.a, 0.85);
        g.fillRect(x0 - 5, GY, 5, 26);
        g.fillRect(x1, GY, 5, 26);
      }

      /* --- 地面のハイライト線（穴の部分は描かない） --- */
      g.save();
      g.shadowColor = hsl(p.a); g.shadowBlur = 22;
      g.fillStyle = hsl([p.a[0], p.a[1], Math.min(92, p.a[2] + 22)]);
      var segX = 0;
      pits.sort(function (u, v) { return u[0] - v[0]; });
      for (i = 0; i <= pits.length; i++) {
        var end = i < pits.length ? pits[i][0] : W;
        if (end > segX) g.fillRect(segX, GY - 4, end - segX, 5);
        if (i < pits.length) segX = Math.max(segX, pits[i][1]);
      }
      g.restore();

      /* --- 障害物 --- */
      for (i = 0; i < this.obs.length; i++) this.drawObs(g, this.obs[i], cam, p);

      /* --- 自機 --- */
      this.drawPlayer(g, p, mul);

      /* --- コンボオーラ --- */
      if (this.combo >= 3 && !this.dead) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        var au = Math.min(0.42, this.combo * 0.045) * (0.7 + 0.3 * Math.sin(this.t * 22));
        var ag = g.createRadialGradient(PX + PW / 2, this.py + PH / 2, 10, PX + PW / 2, this.py + PH / 2, 190);
        ag.addColorStop(0, 'rgba(255,46,99,' + au + ')');
        ag.addColorStop(1, 'rgba(255,46,99,0)');
        g.fillStyle = ag;
        g.fillRect(PX - 190, this.py - 190, 420, 420);
        // 画面フチの発光
        g.globalAlpha = au * 0.9;
        var eg = g.createLinearGradient(0, 0, 0, H);
        eg.addColorStop(0, 'rgba(255,46,99,.6)');
        eg.addColorStop(0.5, 'rgba(255,46,99,0)');
        eg.addColorStop(1, 'rgba(255,46,99,.6)');
        g.fillStyle = eg;
        g.fillRect(0, 0, W, H);
        g.restore();
      }

      /* --- ビネット（速いほど締まる） --- */
      if (!this.vig) {
        this.vig = g.createRadialGradient(W / 2, H / 2, H * 0.30, W / 2, H / 2, H * 0.78);
        this.vig.addColorStop(0, 'rgba(0,0,0,0)');
        this.vig.addColorStop(1, 'rgba(0,0,0,1)');
      }
      g.globalAlpha = clamp(0.22 + (mul - 1) * 0.22, 0.2, 0.62);
      g.fillStyle = this.vig;
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;

      /* --- 高速域の色被り --- */
      if (mul > 1.9) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = Math.min(0.16, (mul - 1.9) * 0.09);
        g.fillStyle = hsl(p.a);
        g.fillRect(0, 0, W, H);
        g.restore();
      }
    },

    /* ---------------- 背景レイヤ ---------------- */
    layer: function (g, cam, par, step, h0, h1, color, kind) {
      var ox = (cam * par) % step;
      var i0 = Math.floor(cam * par / step);
      g.fillStyle = color;
      for (var k = -1; k <= W / step + 1; k++) {
        var idx = i0 + k;
        var x = k * step - ox;
        var n = nz(idx), n2 = nz(idx * 3.1 + 7);
        var h = h0 + n * (h1 - h0);
        var w = step * (0.5 + n2 * 0.42);
        if (kind === 0) {
          g.beginPath();
          g.moveTo(x, GY);
          g.lineTo(x + w * 0.5, GY - h);
          g.lineTo(x + w, GY);
          g.closePath(); g.fill();
        } else {
          g.fillRect(x, GY - h, w, h);
          if (n2 > 0.55) g.fillRect(x + w * 0.3, GY - h - 26 * n, 4, 26 * n);
        }
      }
    },

    /* ---------------- 障害物の絵 ---------------- */
    drawObs: function (g, o, cam, p) {
      if (o.pit) return;
      var hot = o.graze && !o.done;
      for (var b = 0; b < o.boxes.length; b++) {
        var x = o.boxes[b], sx = x.x - cam;
        if (sx > W + 40 || sx + x.w < -40) continue;

        g.save();
        g.shadowColor = hot ? '#fff' : hsl(p.a);
        g.shadowBlur = hot ? 26 : 14;

        var grd = g.createLinearGradient(sx, x.y, sx, x.y + x.h);
        grd.addColorStop(0, hsl([p.a[0], p.a[1], Math.min(88, p.a[2] + 18)]));
        grd.addColorStop(1, hsl([p.a[0], p.a[1], Math.max(18, p.a[2] - 26)]));
        g.fillStyle = grd;

        if (o.type === 'spike' || o.type === 'cluster') {
          g.beginPath();
          g.moveTo(sx, x.y + x.h);
          g.lineTo(sx + x.w / 2, x.y);
          g.lineTo(sx + x.w, x.y + x.h);
          g.closePath(); g.fill();
          g.shadowBlur = 0; g.strokeStyle = INK; g.lineWidth = 3.5;
          g.lineJoin = 'round'; g.stroke();
          g.fillStyle = 'rgba(255,255,255,.55)';
          g.beginPath();
          g.moveTo(sx + x.w / 2, x.y);
          g.lineTo(sx + x.w * 0.62, x.y + x.h * 0.42);
          g.lineTo(sx + x.w * 0.38, x.y + x.h * 0.42);
          g.closePath(); g.fill();
        } else {
          var r = 6;
          g.beginPath();
          g.moveTo(sx + r, x.y);
          g.arcTo(sx + x.w, x.y, sx + x.w, x.y + x.h, r);
          g.arcTo(sx + x.w, x.y + x.h, sx, x.y + x.h, r);
          g.arcTo(sx, x.y + x.h, sx, x.y, r);
          g.arcTo(sx, x.y, sx + x.w, x.y, r);
          g.closePath(); g.fill();
          g.shadowBlur = 0; g.strokeStyle = INK; g.lineWidth = 3.5;
          g.lineJoin = 'round'; g.stroke();
          g.fillStyle = 'rgba(255,255,255,.32)';
          g.fillRect(sx + 5, x.y + 5, x.w - 10, 5);
          g.fillStyle = 'rgba(0,0,0,.28)';
          for (var yy = x.y + 18; yy < x.y + x.h - 8; yy += 16) g.fillRect(sx + 7, yy, x.w - 14, 4);
        }
        g.restore();
      }
    },

    /* ---------------- 自機 ---------------- */
    drawPlayer: function (g, p, mul) {
      var cx = PX + PW / 2 + (this.dead ? this.deadVX * 0.06 : 0);
      var cy = this.py + PH / 2;

      // 残像
      this.trail.push({ x: cx, y: cy, r: this.rot });
      if (this.trail.length > 9) this.trail.shift();
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (var i = 0; i < this.trail.length - 1; i++) {
        var t = this.trail[i], k = i / this.trail.length;
        g.globalAlpha = k * k * 0.4 * Math.min(1.4, mul);
        g.fillStyle = P_MID;
        var s = PW * (0.5 + k * 0.42);
        g.save(); g.translate(t.x - (this.trail.length - i) * 5, t.y); g.rotate(t.r);
        g.fillRect(-s / 2, -s / 2, s, s * (PH / PW) * 0.8);
        g.restore();
      }
      g.restore();

      var sq = this.squash, w = PW / sq, h = PH * sq;

      g.save();
      g.translate(cx, cy);
      g.rotate(this.rot);

      g.shadowColor = '#fff';
      g.shadowBlur = 22 + Math.min(28, this.combo * 3);

      var pg = g.createLinearGradient(0, -h / 2, 0, h / 2);
      pg.addColorStop(0, P_TOP);
      pg.addColorStop(0.42, P_MID);
      pg.addColorStop(1, P_BOT);
      g.fillStyle = pg;

      var r = 12;
      g.beginPath();
      g.moveTo(-w / 2 + r, -h / 2);
      g.arcTo(w / 2, -h / 2, w / 2, h / 2, r);
      g.arcTo(w / 2, h / 2, -w / 2, h / 2, r);
      g.arcTo(-w / 2, h / 2, -w / 2, -h / 2, r);
      g.arcTo(-w / 2, -h / 2, w / 2, -h / 2, r);
      g.closePath(); g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = INK; g.lineWidth = 3.5; g.lineJoin = 'round'; g.stroke();

      // バイザー
      g.fillStyle = 'rgba(6,8,16,.9)';
      g.fillRect(-w * 0.16, -h * 0.16, w * 0.52, h * 0.2);
      g.fillStyle = this.dead ? '#ff2e63' : '#fff';
      g.fillRect(w * 0.06, -h * 0.12, w * 0.2, h * 0.11);
      g.restore();
    }
  };

  /* =========================================================
     起動
     ========================================================= */
  function boot() {
    global.DOPA = global.DopaShell.create({
      id: 'dopadash',
      width: W, height: H,
      title: 'DOPA DASH',
      subtitle: '無限スコア・エンドレス',
      unit: 'm',
      hint: 'タップ／スペースでジャンプ・長押しで高く<br>' +
            '空中でもう1回タップ＝2段ジャンプ<br>' +
            '<b style="color:#ff2e63">ギリ回避（ニアミス）で加点＆倍率アップ</b>',
      shareText: function (scoreStr, api) {
        var s = 'ドパゲーム DOPA DASH → ' + scoreStr + 'm';
        if (G.maxCombo > 0) s += '（最高 ×' + (1 + G.maxCombo * 0.3).toFixed(1) + ' コンボ）';
        return s + '\n#ドパゲーム #DOPADASH ' + api.dailyKey;
      },
      game: G
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);
