/*!
 * ドパゲーム シェル: core.js
 * ゲーム共通シェル本体。ゲームの登録・ループ・状態遷移・スコア保存・
 * 演出のタイミング（スロー演出など）を担当する。
 *
 * ゲーム側は下記の「Game 契約」を実装して Dopa.registerGame() するだけでよい。
 *
 *   Dopa.registerGame({
 *     id: 'snake', title: 'SNAKE', hint: '操作説明',
 *     create: function (shell) { return new MyGame(shell); }
 *   });
 *
 *   game.start(run)          // run = { rng, seed, dateKey }
 *   game.update(dt)          // dt 秒（timeScale 適用後）
 *   game.render(ctx, w, h)   // CSS ピクセル座標
 *   game.input(action)       // {type:'dir'|'tap', ...}
 *   game.hud()               // 省略可: { gravity: 0..1|null }
 *   game.stats()             // 省略可: ゲームオーバー画面に出す [ [label, value], ... ]
 *
 * シェルが提供するもの: shell.fx / shell.sfx / shell.store /
 *   shell.setScore() shell.addScore() shell.gameOver()
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  var registry = {};
  var order = [];
  Dopa.registerGame = function (def) {
    if (!def || !def.id) throw new Error('registerGame: id が必要です');
    registry[def.id] = def;
    if (order.indexOf(def.id) < 0) order.push(def.id);
    return def;
  };
  Dopa.games = function () { return order.map(function (id) { return registry[id]; }); };

  var MAX_DPR = 2.5;

  function Shell(opts) {
    var self = this;
    this.stage = opts.stage;
    this.canvas = opts.canvas;
    this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.dpr = 1;
    this.w = 0; this.h = 0;

    this.fx = new Dopa.FX();
    this.sfx = new Dopa.Sfx();
    this.ui = new Dopa.UI(this.stage);
    this.input = new Dopa.Input(this.stage, function (a) { self.onInput(a); });

    this.state = 'title';     // title | play | dying | over | pause
    this.timeScale = 1;
    this.score = 0;
    this.best = 0;
    this.today = 0;
    this.deathT = 0;
    this.overLock = 0;
    this.last = 0;
    this.def = null;
    this.game = null;
    this.run = null;

    this.ui.on('start', function () { self.startRun(); })
      .on('retry', function () { self.retry(); })
      .on('resume', function () { self.setPaused(false); })
      .on('mute', function () {
        self.sfx.unlock();
        self.ui.setMuted(self.sfx.toggleMute());
        self.sfx.play('ui');
      })
      .on('copy', function () { self.sfx.play('ui'); });

    this.ui.setMuted(this.sfx.muted);

    // リサイズ追従
    var onResize = function () { self.resize(); };
    global.addEventListener('resize', onResize);
    global.addEventListener('orientationchange', onResize);
    if (global.ResizeObserver) new ResizeObserver(onResize).observe(this.stage);

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && self.state === 'play') self.setPaused(true);
    });
  }

  /** キャンバスを DPR 対応でステージにフィットさせる */
  Shell.prototype.resize = function () {
    var r = this.stage.getBoundingClientRect();
    var w = Math.max(1, Math.round(r.width));
    var h = Math.max(1, Math.round(r.height));
    var dpr = Math.min(global.devicePixelRatio || 1, MAX_DPR);
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    // CSS 側でステージ幅に比例したタイポグラフィを組むための変数
    this.stage.style.setProperty('--stage-w', w + 'px');
    this.stage.style.setProperty('--stage-h', h + 'px');
    if (this.game && this.game.resize) this.game.resize(w, h);
  };

  /** ゲームを載せる */
  Shell.prototype.mount = function (id) {
    var def = registry[id] || registry[order[0]];
    if (!def) throw new Error('登録済みのゲームがありません');
    this.def = def;
    this.store = Dopa.storage.scope(def.id);
    this.game = def.create(this);
    this.resize();
    this.newRun();
    this.best = this.store.get('best', 0);
    this.today = this.dailyBest();
    this.state = 'title';
    this.ui.setScore(0);
    this.ui.setBest(this.best);
    this.ui.showTitle({
      title: def.title || def.id,
      seed: this.run.dateKey,
      hint: def.hint || '',
      best: this.best,
      today: this.today
    });
    this.start();
    return this;
  };

  /** 当日ぶんのベスト */
  Shell.prototype.dailyBest = function () {
    var d = this.store.get('daily', null);
    return (d && d.date === Dopa.rng.dateKey()) ? d.score : 0;
  };

  Shell.prototype.newRun = function () {
    var key = Dopa.rng.dateKey();
    this.run = {
      dateKey: key,
      seed: key,
      // 用途ごとに独立したストリームを配る（座標と種類の同期がズレない）
      rng: Dopa.rng.create(key, 'main'),
      rngType: Dopa.rng.create(key, 'type')
    };
    this.score = 0;
    this.fx.reset();
    this.timeScale = 1;
    this.game.start(this.run);
  };

  Shell.prototype.startRun = function () {
    if (this.state !== 'title' && this.state !== 'over') return;
    this.sfx.unlock();
    this.newRun();
    this.ui.hideAll();
    this.ui.setScore(0);
    this.ui.setGravity(null);
    this.state = 'play';
    this.setMood(null);
    this.sfx.play('start');
    this.fx.punch(0.08);
  };

  Shell.prototype.retry = function () {
    if (this.state === 'over' && performance.now() < this.overLock) return;
    this.startRun();
  };

  Shell.prototype.setPaused = function (p) {
    if (p && this.state === 'play') {
      this.state = 'pause';
      this.ui.showPause(true);
    } else if (!p && this.state === 'pause') {
      this.state = 'play';
      this.ui.showPause(false);
      this.last = performance.now();
    }
  };

  // ---------- ゲームから呼ばれる API ----------

  Shell.prototype.setScore = function (n) {
    this.score = n;
    this.ui.setScore(n);
  };
  Shell.prototype.addScore = function (n) { this.setScore(this.score + (n || 1)); };
  Shell.prototype.shake = function (a) { this.fx.shake(a); };
  Shell.prototype.burst = function (x, y, o) { this.fx.burst(x, y, o); };
  Shell.prototype.play = function (n, a) { this.sfx.play(n, a); };

  /** ゲームオーバー: スロー演出 → デカスコア画面 */
  Shell.prototype.gameOver = function () {
    if (this.state !== 'play') return;
    this.state = 'dying';
    this.deathT = 0;
    this.sfx.play('die');
    this.sfx.play('glitch');
    this.fx.shake(1);
    this.fx.punch(0.16);
    this.fx.kick((Math.random() - 0.5) * 0.09);
    this.fx.flash('#ff2d55', 0.55, 0.35);
    this.fx.glitch(1, 0.75);
    this.fx.smear(1, 0.7);
    this.fx.garble(16, 0.6);
    this.setMood(null);

    var isRecord = this.store.setMax('best', this.score) && this.score > 0;
    this.best = this.store.get('best', 0);

    var d = this.store.get('daily', null);
    var key = Dopa.rng.dateKey();
    if (!d || d.date !== key || this.score > d.score) {
      this.store.set('daily', { date: key, score: Math.max(this.score, (d && d.date === key) ? d.score : 0) });
    }
    this.today = this.dailyBest();
    this._pending = { isRecord: isRecord };
  };

  /** 共有テキスト（例: ドパゲーム Snake 8/31 → 42点） */
  Shell.prototype.shareText = function () {
    var name = this.def.shareName || this.def.title || this.def.id;
    return 'ドパゲーム ' + name + ' ' + Dopa.rng.shortDate() + ' → ' + this.score + '点\n#ドパゲーム';
  };

  Shell.prototype.showOver = function () {
    this.state = 'over';
    // 止まったままだと粒子が何秒も残り、その間キャンバスを描き続けることになる。
    // 少しだけ時間を進めて余韻を消し、描画を止められる状態に持っていく。
    this.timeScale = 0.5;
    this.overLock = performance.now() + 450; // 誤タップで即リトライしないように
    var lines = [['本日のスコア', this.score], ['本日のベスト', this.today], ['通算ベスト', this.best]];
    if (this.game.stats) lines = this.game.stats().concat(lines);
    this.ui.showGameOver({
      score: this.score,
      best: this.best,
      today: this.today,
      isRecord: this._pending && this._pending.isRecord,
      share: this.shareText(),
      lines: lines
    });
    this.ui.setBest(this.best);
    if (this._pending && this._pending.isRecord) {
      this.sfx.play('record');
      this.fx.flash('#ffd166', 0.28, 0.4);
    }
  };

  // ---------- 入力 ----------

  Shell.prototype.onInput = function (a) {
    this.sfx.unlock();
    if (a.type === 'mute') {
      this.ui.setMuted(this.sfx.toggleMute());
      return;
    }
    if (a.type === 'pause') {
      this.setPaused(this.state === 'play');
      return;
    }
    switch (this.state) {
      case 'title':
        this.startRun();
        break;
      case 'play':
        if (this.game.input) this.game.input(a);
        break;
      case 'pause':
        this.setPaused(false);
        break;
      case 'over':
        this.retry();
        break;
    }
  };

  // ---------- ループ ----------

  Shell.prototype.start = function () {
    var self = this;
    this.last = performance.now();
    function frame(now) {
      self.frame(now);
      global.requestAnimationFrame(frame);
    }
    global.requestAnimationFrame(frame);
  };

  Shell.prototype.frame = function (now) {
    var real = (now - this.last) / 1000;
    this.last = now;
    if (real > 0.05) real = 0.05;   // タブ復帰時などの巨大 dt を抑制

    if (this.state === 'play') {
      this.timeScale = 1;
      this.game.update(real);
      var hud = this.game.hud ? this.game.hud() : null;
      this.ui.setGravity(hud ? hud.gravity : null);
    } else if (this.state === 'dying') {
      // スロー演出: 0.35 倍速から徐々に停止し、その後スコア画面へ
      this.deathT += real;
      this.timeScale = Math.max(0, 0.35 * (1 - this.deathT / 0.6));
      if (this.game.update) this.game.update(real * this.timeScale);
      if (this.deathT >= 0.72) this.showOver();
    }

    // 粒子は完全には止めない（止まると死んで見える）
    var fxDt = this.state === 'pause' ? 0 : real * Math.max(this.timeScale, 0.15);
    this.fx.update(fxDt);

    // スコア画面で動くものが無くなったら描画を止める。
    // 下のキャンバスが毎フレーム変わらなくなるぶん、
    // スコアのカウントアップなど DOM 側の演出がなめらかになる。
    if (this.state !== 'over' || this.fxBusy()) this.render();
  };

  Shell.prototype.fxBusy = function () {
    var f = this.fx;
    return !!(f.particles.length || f.rings.length || f.texts.length || f.hypes.length ||
      f.flashes.length || f.strobe || f.trauma > 0.001 || f.glitchT > 0 || f.smearT > 0 ||
      f.linesT > 0 || f.garbleT > 0 || Math.abs(f.zoom - 1) > 0.001 || Math.abs(f.rot) > 0.0005);
  };

  Shell.prototype.render = function () {
    var ctx = this.ctx, w = this.w, h = this.h;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = (this.def && this.def.bg) || '#070a12';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    this.fx.applyCamera(ctx, w, h);
    this.game.render(ctx, w, h);
    this.fx.drawParticles(ctx);
    ctx.restore();

    this.fx.drawOverlays(ctx, w, h);
    this.fx.post(ctx, this.canvas, w, h, this.dpr);   // 残像・グリッチ
  };

  /**
   * 画面全体の「気分」を切り替える（CSS 側のアニメーションを効かせる）。
   * 例: shell.setMood('fever') / shell.setMood(null)
   */
  Shell.prototype.setMood = function (name) {
    var cl = this.stage.classList;
    ['mood-fever', 'mood-gravity', 'mood-hot'].forEach(function (c) { cl.remove(c); });
    if (name) cl.add('mood-' + name);
  };

  /** 起動 */
  Dopa.boot = function (opts) {
    opts = opts || {};
    var stage = document.getElementById(opts.stageId || 'stage');
    var canvas = document.getElementById(opts.canvasId || 'game');
    var id = opts.game;
    try {
      var q = new URLSearchParams(global.location.search).get('game');
      if (q && registry[q]) id = q;
    } catch (e) {}
    var shell = new Shell({ stage: stage, canvas: canvas });
    Dopa.shell = shell;
    return shell.mount(id);
  };

  Dopa.Shell = Shell;
})(window);
