/* =========================================================
   ドパゲーム 共通シェル : shell.js
   - 9:16 レターボックス / DPR対応キャンバス（論理 540x960）
   - 固定タイムステップのゲームループ + スローモー
   - 1タップ入力（pointer / Space / クリック）
   - 無限スコア・自己ベスト・今日のベスト（localStorage）
   - デイリーシード（JST日付 → 全員共通の乱数列）
   - 走行中の「自己ベスト更新」瞬間を自動検知して全画面で祝う
   - ゲームオーバー / 共有テキスト / 即リトライ
   このファイルはゲーム非依存。ゲーム側は game オブジェクトを渡すだけ。
   ========================================================= */
(function (global) {
  'use strict';

  /* ---------------- ユーティリティ ---------------- */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function fmt(n) { return Math.floor(n).toLocaleString('en-US'); }

  // 決定論的な高速乱数（同じシード = 同じ障害物パターン）
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function hashStr(s) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  // 日本時間の YYYY-MM-DD（全員で同じ「今日」を共有する）
  function jstDay() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }

  var REDUCED = false;
  try { REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ---------------- シェル本体 ---------------- */
  function Shell(cfg) {
    this.cfg   = cfg;
    this.W     = cfg.width  || 540;
    this.H     = cfg.height || 960;
    this.id    = cfg.id || 'dopa';
    this.game  = cfg.game;
    this.unit  = cfg.unit || '';

    this.state = 'title';
    this.score = 0;
    this.disp  = 0;
    this.time  = 0;
    this.best  = 0;
    this.dailyBest = 0;
    this.recordFired = false;
    this.dailyKey = jstDay();

    this.timeScale = 1;
    this.slowT = 0; this.slowV = 1;
    this.flashA = 0; this.flashDecay = 1;
    this.overAt = 0; this.readyAt = 0;
    this.lastT = 0;
    this.held = false;

    this.fx  = new global.DopaFX();
    this.sfx = new global.DopaAudio(this.id);

    this.hud = { combo: 0, mult: 1, comboRatio: 0, stage: '', speedMul: 1 };
    this._cache = {};

    this._loadStore();
    this._buildDOM();
    this._bind();
    this._resize();
    this._makeApi();

    if (this.game.init) this.game.init(this.api);
    this._showTitle();

    var self = this;
    this._raf = function (t) { self._frame(t); global.requestAnimationFrame(self._raf); };
    global.requestAnimationFrame(this._raf);
  }

  /* ---------------- 保存 ---------------- */
  Shell.prototype._loadStore = function () {
    try {
      this.best = parseFloat(localStorage.getItem(this.id + '.best')) || 0;
      var raw = localStorage.getItem(this.id + '.daily');
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.day === this.dailyKey) this.dailyBest = d.score || 0;
      }
    } catch (e) {}
  };
  Shell.prototype._saveStore = function () {
    try {
      localStorage.setItem(this.id + '.best', String(Math.floor(this.best)));
      localStorage.setItem(this.id + '.daily',
        JSON.stringify({ day: this.dailyKey, score: Math.floor(this.dailyBest) }));
    } catch (e) {}
  };

  /* ---------------- DOM 構築 ---------------- */
  Shell.prototype._buildDOM = function () {
    var c = this.cfg;
    document.body.classList.add('dopa-body');

    var stage = document.createElement('div');
    stage.id = 'dopa-stage';
    stage.innerHTML =
      '<div class="dopa-shake">' +
        '<canvas class="dopa-canvas"></canvas>' +
        '<div class="dopa-layer" id="dopa-hud">' +
          '<div class="d-pace"><i></i></div>' +
          '<div class="d-topbar">' +
            '<div class="d-best">BEST <b>0</b></div>' +
            '<button class="d-mute" type="button" aria-label="サウンド切替">♪</button>' +
          '</div>' +
          '<div class="d-scorewrap"><span class="d-score">0</span><span class="d-unit"></span></div>' +
          '<div class="d-combo"><span class="mult">×1.0</span><span class="lbl">COMBO</span>' +
            '<span class="bar"><i></i></span></div>' +
          '<div class="d-stage"></div>' +
          '<div class="d-speed"></div>' +
        '</div>' +
      '</div>' +
      '<div class="dopa-flash"></div>' +
      '<div class="dopa-layer" id="dopa-ui">' +
        '<div class="d-ov" id="d-title">' +
          '<div class="logo"></div><div class="sub"></div>' +
          '<div class="tapline">TAP TO START</div>' +
          '<div class="hint"></div>' +
          '<div class="seedline"></div>' +
        '</div>' +
        '<div class="d-ov" id="d-over">' +
          '<div class="dead">GAME OVER</div>' +
          '<div class="big"><span class="n">0</span><em></em></div>' +
          '<div class="newrec">自己ベスト更新!!</div>' +
          '<div class="stats">' +
            '<div class="stat best"><div class="k">自己ベスト</div><div class="v">0</div></div>' +
            '<div class="stat today"><div class="k">今日のベスト</div><div class="v">0</div></div>' +
          '</div>' +
          '<div class="detail"></div>' +
          '<div class="sharebox"></div>' +
          '<div class="btns">' +
            '<button class="d-btn primary js-copy" type="button">コピー</button>' +
            '<button class="d-btn js-share" type="button">シェア</button>' +
          '</div>' +
          '<div class="retry">TAP TO RETRY</div>' +
        '</div>' +
        '<div id="d-record"><div class="txt">NEW RECORD<small>自己ベスト更新</small></div></div>' +
        '<div id="d-toast"></div>' +
      '</div>';

    (c.mount || document.body).appendChild(stage);

    this.el = {
      stage: stage,
      shake: stage.querySelector('.dopa-shake'),
      canvas: stage.querySelector('.dopa-canvas'),
      flash: stage.querySelector('.dopa-flash'),
      pace: stage.querySelector('.d-pace'),
      paceBar: stage.querySelector('.d-pace i'),
      best: stage.querySelector('.d-best'),
      bestV: stage.querySelector('.d-best b'),
      mute: stage.querySelector('.d-mute'),
      scoreWrap: stage.querySelector('.d-scorewrap'),
      score: stage.querySelector('.d-score'),
      unit: stage.querySelector('.d-unit'),
      combo: stage.querySelector('.d-combo'),
      comboMult: stage.querySelector('.d-combo .mult'),
      comboBar: stage.querySelector('.d-combo .bar i'),
      stageName: stage.querySelector('.d-stage'),
      speed: stage.querySelector('.d-speed'),
      title: stage.querySelector('#d-title'),
      over: stage.querySelector('#d-over'),
      overBig: stage.querySelector('#d-over .big'),
      overBigN: stage.querySelector('#d-over .big .n'),
      overBigU: stage.querySelector('#d-over .big em'),
      overBest: stage.querySelector('#d-over .stat.best .v'),
      overToday: stage.querySelector('#d-over .stat.today .v'),
      overDetail: stage.querySelector('#d-over .detail'),
      shareBox: stage.querySelector('#d-over .sharebox'),
      copyBtn: stage.querySelector('.js-copy'),
      shareBtn: stage.querySelector('.js-share'),
      record: stage.querySelector('#d-record'),
      toast: stage.querySelector('#d-toast')
    };

    this.el.unit.textContent = this.unit;
    this.el.overBigU.textContent = this.unit;
    this.el.title.querySelector('.logo').textContent = c.title || '';
    this.el.title.querySelector('.sub').textContent = c.subtitle || '';
    this.el.title.querySelector('.hint').innerHTML = c.hint || '';
    this.el.title.querySelector('.seedline').textContent = '本日のシード ' + this.dailyKey + '（全員共通パターン）';
    this.el.bestV.textContent = fmt(this.best);
    this.el.mute.textContent = this.sfx.muted ? '🔇' : '♪';

    this.ctx = this.el.canvas.getContext('2d', { alpha: false });
  };

  /* ---------------- イベント ---------------- */
  Shell.prototype._bind = function () {
    var self = this;

    global.addEventListener('resize', function () { self._resize(); });
    global.addEventListener('orientationchange', function () { setTimeout(function () { self._resize(); }, 120); });

    function isUi(t) { return !!(t && t.closest && t.closest('.d-btn, .d-mute')); }

    this.el.stage.addEventListener('pointerdown', function (e) {
      if (isUi(e.target)) return;
      e.preventDefault();
      self._press();
    }, { passive: false });

    global.addEventListener('pointerup', function () { self._release(); });
    global.addEventListener('pointercancel', function () { self._release(); });

    global.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (!e.repeat) self._press();
      }
      if (e.code === 'KeyM') self._toggleMute();
    });
    global.addEventListener('keyup', function (e) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') self._release();
    });

    this.el.mute.addEventListener('click', function (e) { e.stopPropagation(); self._toggleMute(); });

    this.el.copyBtn.addEventListener('click', function (e) { e.stopPropagation(); self._copy(); });
    this.el.shareBtn.addEventListener('click', function (e) { e.stopPropagation(); self._share(); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { self.sfx.stopBgm(0.05); }
      else if (self.state === 'run') { self.lastT = 0; self.sfx.startBgm(); }
    });
  };

  Shell.prototype._toggleMute = function () {
    this.sfx.unlock();
    var m = this.sfx.toggleMute();
    this.el.mute.textContent = m ? '🔇' : '♪';
    if (!m) { this.sfx.play('ui'); if (this.state === 'run') this.sfx.startBgm(); }
  };

  /* ---------------- リサイズ ---------------- */
  Shell.prototype._resize = function () {
    var vw = global.innerWidth, vh = global.innerHeight;
    var scale = Math.min(vw / this.W, vh / this.H);
    var cw = Math.round(this.W * scale), ch = Math.round(this.H * scale);

    this.el.stage.style.width  = cw + 'px';
    this.el.stage.style.height = ch + 'px';
    this.el.stage.style.setProperty('--dopa-scale', scale);

    var dpr = clamp(global.devicePixelRatio || 1, 1, 2.5);
    this.el.canvas.width  = Math.round(cw * dpr);
    this.el.canvas.height = Math.round(ch * dpr);
    this.ctx.setTransform(this.el.canvas.width / this.W, 0, 0, this.el.canvas.height / this.H, 0, 0);
    this.ctx.imageSmoothingEnabled = true;
    this.scale = scale;
  };

  /* ---------------- 入力 ---------------- */
  Shell.prototype._press = function () {
    this.sfx.unlock();
    if (this.state === 'title') { this.start(); return; }
    if (this.state === 'over') {
      if (performance.now() >= this.readyAt) this.start();
      return;
    }
    if (this.state === 'run') {
      this.held = true;
      if (this.game.press) this.game.press(this.api);
    }
  };
  Shell.prototype._release = function () {
    if (!this.held) return;
    this.held = false;
    if (this.state === 'run' && this.game.release) this.game.release(this.api);
  };

  /* ---------------- ラン開始 / 終了 ---------------- */
  Shell.prototype.start = function () {
    this.score = 0; this.disp = 0; this.time = 0;
    this.recordFired = false;
    this.timeScale = 1; this.slowT = 0;
    this.fx.clear();
    this.hud.combo = 0; this.hud.mult = 1; this.hud.comboRatio = 0; this.hud.speedMul = 1;
    this._cache = {};

    // 同じ日は全員同じ乱数列。リトライしてもパターンは変わらない。
    this.rng = mulberry32(hashStr('dopa:' + this.id + ':' + this.dailyKey));

    this.el.title.classList.remove('on');
    this.el.over.classList.remove('on', 'ready', 'is-record');
    this.el.scoreWrap.classList.remove('is-record');
    this.el.best.classList.remove('is-record');
    this.el.pace.classList.remove('is-record');
    this.el.copyBtn.classList.remove('done');
    this.el.copyBtn.textContent = 'コピー';

    this.state = 'run';
    this.lastT = 0;
    if (this.game.start) this.game.start(this.api);
    this.sfx.setIntensity(0);
    this.sfx.startBgm();
  };

  Shell.prototype.die = function () {
    if (this.state !== 'run') return;
    this.state = 'dying';
    this.dyingT = 0;
    this.held = false;
    this.sfx.stopBgm(0.08);
    this.sfx.play('die');
    this.fx.shake(30);
    this.flash('#ff2e63', 0.85, 0.5);
  };

  Shell.prototype._showTitle = function () {
    this.state = 'title';
    this.el.title.classList.add('on');
  };

  Shell.prototype._showOver = function () {
    this.state = 'over';
    var s = Math.floor(this.score);
    var isRec = s > Math.floor(this.best);

    if (s > this.best) this.best = s;
    if (s > this.dailyBest) this.dailyBest = s;
    this._saveStore();

    this.el.overBest.textContent = fmt(this.best) + this.unit;
    this.el.overToday.textContent = fmt(this.dailyBest) + this.unit;
    this.el.bestV.textContent = fmt(this.best);
    this.el.over.classList.toggle('is-record', isRec);

    var big = this.el.overBig;
    var digits = fmt(s).replace(/[^0-9]/g, '').length;
    big.className = 'big' + (digits >= 7 ? ' sz-7' : digits >= 6 ? ' sz-6' : '');

    this.el.overDetail.textContent = (this.game.summary ? this.game.summary(this.api) : '');
    this.shareStr = (this.cfg.shareText ? this.cfg.shareText(fmt(s), this.api) : fmt(s));
    this.el.shareBox.textContent = this.shareStr;

    this.overAnim = 0;
    this.disp = 0;
    this._cache.big = null;
    this.el.overBigN.textContent = '0';
    this.el.over.classList.add('on');
    this.readyAt = performance.now() + 520;
    var self = this;
    setTimeout(function () { self.el.over.classList.add('ready'); }, 520);
    if (isRec && !this.recordFired) this._recordMoment(true);
  };

  /* ---------------- 自己ベスト更新の全画面演出 ---------------- */
  Shell.prototype._recordMoment = function (quiet) {
    this.recordFired = true;
    this.el.scoreWrap.classList.add('is-record');
    this.el.best.classList.add('is-record');
    this.el.pace.classList.add('is-record');
    this.sfx.play('record');
    this.flash('#ffd23f', 0.95, 0.7);
    this.fx.shake(24);

    var W = this.W, H = this.H;
    this.fx.burst(W / 2, H * 0.42, {
      count: 90, speed: 900, size: 12, life: 1.5, gravity: 700, drag: 0.9,
      colors: ['#ffd23f', '#fff', '#ff9d2e', '#16e0ff', '#ff2e63']
    });
    this.fx.burst(W / 2, H * 0.42, { count: 40, speed: 1300, size: 5, life: .9, gravity: 200, streak: true,
      colors: ['#fff', '#ffd23f'] });
    this.fx.ring(W / 2, H * 0.42, { color: '#ffd23f', speed: 1500, width: 16, life: .6 });

    var r = this.el.record;
    r.classList.remove('go');
    void r.offsetWidth;
    r.classList.add('go');

    if (!quiet) this.slow(0.55, 0.3);
  };

  /* ---------------- 演出ヘルパー ---------------- */
  Shell.prototype.flash = function (color, alpha, dur) {
    this.el.flash.style.background = color || '#fff';
    this.flashA = Math.max(this.flashA, (alpha == null ? 0.7 : alpha) * (REDUCED ? 0.35 : 1));
    this.flashDecay = 1 / (dur || 0.35);
  };
  Shell.prototype.slow = function (dur, scale) {
    this.slowT = Math.max(this.slowT, dur);
    this.slowV = scale == null ? 0.3 : scale;
  };
  Shell.prototype.toast = function (msg, color) {
    var t = this.el.toast;
    t.textContent = msg;
    t.style.color = color || '#16e0ff';
    t.classList.add('on');
    clearTimeout(this._toastT);
    var self = this;
    this._toastT = setTimeout(function () { t.classList.remove('on'); }, 1400);
  };

  /* ---------------- 共有 ---------------- */
  Shell.prototype._shareFull = function () {
    var url = (location.protocol === 'http:' || location.protocol === 'https:') ? location.href.split('#')[0] : '';
    return this.shareStr + (url ? '\n' + url : '');
  };
  Shell.prototype._copy = function () {
    var txt = this._shareFull(), self = this;
    function done() {
      self.sfx.play('copy');
      self.el.copyBtn.classList.add('done');
      self.el.copyBtn.textContent = 'コピーしました';
      self.toast('共有テキストをコピーしました', '#12c26a');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { self._copyFallback(txt, done); });
    } else this._copyFallback(txt, done);
  };
  Shell.prototype._copyFallback = function (txt, done) {
    try {
      var ta = document.createElement('textarea');
      ta.value = txt;
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      done();
    } catch (e) { this.toast('コピーできませんでした', '#ff2e63'); }
  };
  Shell.prototype._share = function () {
    var self = this;
    if (navigator.share) {
      navigator.share({ text: this.shareStr, title: this.cfg.title,
        url: (location.protocol.indexOf('http') === 0 ? location.href.split('#')[0] : undefined) })
        .catch(function () {});
      this.sfx.play('ui');
    } else self._copy();
  };

  /* ---------------- ゲーム側 API ---------------- */
  Shell.prototype._makeApi = function () {
    var self = this;
    var api = {
      W: this.W, H: this.H,
      ctx: this.ctx,
      fx: this.fx,
      sfx: this.sfx,
      hud: this.hud,
      unit: this.unit,
      dailyKey: this.dailyKey,
      addScore: function (n) { self.score += n; },
      random: function () { return self.rng ? self.rng() : Math.random(); },
      range: function (a, b) { return a + (self.rng ? self.rng() : Math.random()) * (b - a); },
      int: function (a, b) { return Math.floor(a + (self.rng ? self.rng() : Math.random()) * (b - a + 1)); },
      pick: function (arr) { return arr[Math.floor((self.rng ? self.rng() : Math.random()) * arr.length)]; },
      weighted: function (items) {              // [[value, weight], ...]
        var tot = 0, i;
        for (i = 0; i < items.length; i++) tot += items[i][1];
        var r = (self.rng ? self.rng() : Math.random()) * tot;
        for (i = 0; i < items.length; i++) { r -= items[i][1]; if (r <= 0) return items[i][0]; }
        return items[items.length - 1][0];
      },
      die: function () { self.die(); },
      flash: function (c, a, d) { self.flash(c, a, d); },
      slow: function (d, s) { self.slow(d, s); },
      shake: function (n) { self.fx.shake(n); },
      toast: function (m, c) { self.toast(m, c); }
    };
    Object.defineProperty(api, 'score', { get: function () { return self.score; } });
    Object.defineProperty(api, 'best',  { get: function () { return self.best; } });
    Object.defineProperty(api, 'dailyBest', { get: function () { return self.dailyBest; } });
    Object.defineProperty(api, 'time',  { get: function () { return self.time; } });
    Object.defineProperty(api, 'state', { get: function () { return self.state; } });
    Object.defineProperty(api, 'held',  { get: function () { return self.held; } });
    Object.defineProperty(api, 'recordBroken', { get: function () { return self.recordFired; } });
    this.api = api;
  };

  /* ---------------- メインループ ---------------- */
  Shell.prototype._frame = function (t) {
    if (!this.lastT) this.lastT = t;
    var raw = (t - this.lastT) / 1000;
    this.lastT = t;
    if (raw > 0.25) raw = 1 / 60;          // タブ復帰などの巨大 dt を無効化
    raw = clamp(raw, 0, 0.05);

    // スローモー
    if (this.slowT > 0) { this.slowT -= raw; this.timeScale = this.slowV; }
    else this.timeScale = 1;
    if (this.state === 'dying') this.timeScale = 0.22;

    var dt = raw * this.timeScale;

    // 物理を安定させるためのサブステップ
    var acc = dt, guard = 0;
    while (acc > 0.0001 && guard++ < 6) {
      var s = Math.min(acc, 1 / 60);
      this._step(s, raw);
      acc -= s;
    }

    this.fx.update(dt);
    this._draw();
    this._hud(raw);
  };

  Shell.prototype._step = function (dt, raw) {
    if (this.state === 'run') this.time += dt;
    if (this.game.update) this.game.update(dt, this.api);

    if (this.state === 'run' && !this.recordFired && this.best > 0 && this.score > this.best) {
      this._recordMoment(false);          // ★走行中のベスト超え = 動画のオチ
    }
    if (this.state === 'dying') {
      this.dyingT += dt;
      if (this.dyingT > 0.16) { this._showOver(); }
    }
  };

  Shell.prototype._draw = function () {
    var g = this.ctx;
    g.save();
    g.translate(this.fx.shakeX, this.fx.shakeY);
    if (this.game.draw) this.game.draw(g, this.api);
    this.fx.draw(g);
    g.restore();
  };

  /* ---------------- HUD 更新 ---------------- */
  Shell.prototype._hud = function (raw) {
    var e = this.el, c = this._cache;

    // フラッシュ減衰
    if (this.flashA > 0) {
      this.flashA = Math.max(0, this.flashA - raw * this.flashDecay);
      e.flash.style.opacity = this.flashA;
    } else if (c.flash !== 0) { e.flash.style.opacity = 0; c.flash = 0; }
    if (this.flashA > 0) c.flash = 1;

    // シェイク（HUDごと揺らす）
    var sx = this.fx.shakeX, sy = this.fx.shakeY;
    if (sx || sy || c.shk) {
      e.shake.style.transform = 'translate(' + sx.toFixed(2) + 'px,' + sy.toFixed(2) + 'px) rotate(' +
        this.fx.shakeRot.toFixed(4) + 'rad)';
      c.shk = !!(sx || sy);
    }

    var hudVisible = (this.state === 'run' || this.state === 'dying');
    if (c.hv !== hudVisible) {
      e.scoreWrap.style.opacity = hudVisible ? 1 : 0;
      e.combo.style.opacity = hudVisible ? '' : 0;
      e.stageName.style.opacity = hudVisible ? 1 : 0;
      e.speed.style.opacity = hudVisible ? 1 : 0;
      c.hv = hudVisible;
    }

    // スコアのローリング（数字が伸びる様子がクリップ映え）
    var target = (this.state === 'over') ? this._overCount(raw) : this.score;
    this.disp = lerp(this.disp, target, Math.min(1, raw * 16));
    if (Math.abs(target - this.disp) < 0.6) this.disp = target;

    var sStr = fmt(this.disp);
    if (this.state === 'over' && sStr !== c.big) {
      e.overBigN.textContent = sStr;
      c.big = sStr;
    }
    if (sStr !== c.score) {
      e.score.textContent = sStr;
      var d = sStr.replace(/[^0-9]/g, '').length;
      var cls = 'd-score' + (d >= 7 ? ' sz-7' : d >= 6 ? ' sz-6' : d >= 5 ? ' sz-5' : '');
      if (cls !== c.scls) { e.score.className = cls; c.scls = cls; }
      c.score = sStr;
    }

    // コンボ
    var h = this.hud;
    var on = h.combo > 0 && hudVisible;
    if (on !== c.con) { e.combo.classList.toggle('on', on); c.con = on; }
    if (on) {
      var mStr = '×' + h.mult.toFixed(1);
      if (mStr !== c.mult) { e.comboMult.textContent = mStr; c.mult = mStr; }
      e.comboBar.style.transform = 'scaleX(' + clamp(h.comboRatio, 0, 1).toFixed(3) + ')';
      e.comboBar.style.transformOrigin = '0 50%';
    }

    // ステージ名 / スピード
    if (h.stage !== c.stg) { e.stageName.textContent = h.stage; c.stg = h.stage; }
    var spd = hudVisible ? 'SPEED ×' + h.speedMul.toFixed(2) : '';
    if (spd !== c.spd) { e.speed.textContent = spd; c.spd = spd; }

    // 自己ベストまでのペースバー（超えたら金色）
    var pace = this.best > 0 ? clamp(this.score / this.best, 0, 1) : (this.recordFired ? 1 : 0);
    var pv = (pace * 100).toFixed(1) + '%';
    if (pv !== c.pace) { e.paceBar.style.width = pv; c.pace = pv; }

    // BGM/演出強度 = 速度感
    if (this.state === 'run') this.sfx.setIntensity(clamp((h.speedMul - 1) / 2.4, 0, 1));
  };

  Shell.prototype._overCount = function (raw) {
    // ゲームオーバー時のスコアカウントアップ（0 → スコア）
    if (this.overAnim == null) return this.score;
    this.overAnim = Math.min(1, this.overAnim + raw * 1.55);
    var k = 1 - Math.pow(1 - this.overAnim, 3);
    return this.score * k;
  };

  /* ---------------- 公開 ---------------- */
  global.DopaShell = {
    create: function (cfg) { return new Shell(cfg); },
    util: { clamp: clamp, lerp: lerp, fmt: fmt, mulberry32: mulberry32, hashStr: hashStr, jstDay: jstDay }
  };
})(window);
