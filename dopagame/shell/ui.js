/*!
 * ドパゲーム シェル: ui.js
 * HUD / タイトル / ポーズ / ゲームオーバー画面の DOM をシェル側で生成する。
 * これにより新しいゲームを追加しても HTML を書く必要がない。
 * ゲームオーバー画面は「スコアがデカく映える」ことを最優先のレイアウトにしている。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function UI(stage) {
    this.stage = stage;
    this.cb = {};                 // onStart / onRetry / onResume / onMute
    this._scoreAnim = null;
    this._build();
  }

  UI.prototype.on = function (name, fn) { this.cb[name] = fn; return this; };
  UI.prototype._fire = function (name, arg) { if (this.cb[name]) this.cb[name](arg); };

  UI.prototype._build = function () {
    var self = this;

    // ---------- HUD ----------
    var hud = el('div', 'hud');
    var top = el('div', 'hud-top');

    var scoreBox = el('div', 'hud-score');
    scoreBox.appendChild(el('span', 'hud-label', 'SCORE'));
    this.elScore = el('span', 'hud-value', '0');
    scoreBox.appendChild(this.elScore);

    var rightBox = el('div', 'hud-right');
    var bestBox = el('div', 'hud-best');
    bestBox.appendChild(el('span', 'hud-label', 'BEST'));
    this.elBest = el('span', 'hud-best-value', '0');
    bestBox.appendChild(this.elBest);

    this.btnMute = el('button', 'icon-btn');
    this.btnMute.type = 'button';
    this.btnMute.setAttribute('aria-label', '効果音のオン/オフ');
    this.btnMute.addEventListener('click', function (e) {
      e.stopPropagation();
      self._fire('mute');
    });

    rightBox.appendChild(bestBox);
    rightBox.appendChild(this.btnMute);
    top.appendChild(scoreBox);
    top.appendChild(rightBox);

    // コンボ表示
    this.elCombo = el('div', 'combo');
    this.elComboN = el('b', 'combo-n', '0');
    this.elCombo.appendChild(el('span', 'combo-x', '\u00d7'));
    this.elCombo.appendChild(this.elComboN);
    this.elCombo.appendChild(el('span', 'combo-label', 'COMBO'));

    // 大当りチャージ
    this.chargeWrap = el('div', 'charge');
    this.chargeWrap.appendChild(el('span', 'charge-label', '\u5927\u5f53\u308a\u307e\u3067'));
    var ctrack = el('div', 'charge-track');
    this.chargeFill = el('i', 'charge-fill');
    ctrack.appendChild(this.chargeFill);
    this.chargeWrap.appendChild(ctrack);

    // 重力モードのゲージ
    this.gravWrap = el('div', 'grav');
    this.gravWrap.appendChild(el('span', 'grav-label', '⬇ GRAVITY'));
    var track = el('div', 'grav-track');
    this.gravFill = el('i', 'grav-fill');
    track.appendChild(this.gravFill);
    this.gravWrap.appendChild(track);

    // コンボ（左）とチャージ（右）は同じ行に並べて重ならないようにする
    var row2 = el('div', 'hud-row2');
    row2.appendChild(this.elCombo);
    row2.appendChild(this.chargeWrap);

    hud.appendChild(top);
    hud.appendChild(row2);
    hud.appendChild(this.gravWrap);
    this.stage.appendChild(hud);

    // 大当りバナー
    this.elBanner = el('div', 'banner');
    this.elBannerMain = el('b', 'banner-main', '');
    this.elBannerSub = el('span', 'banner-sub', '');
    this.elBanner.appendChild(this.elBannerMain);
    this.elBanner.appendChild(this.elBannerSub);
    this.stage.appendChild(this.elBanner);

    // ---------- タイトル ----------
    var t = el('div', 'screen screen-title');
    t.appendChild(el('div', 'brand', 'ドパゲーム'));
    this.elGameTitle = el('h1', 'game-title', 'GAME');
    t.appendChild(this.elGameTitle);
    this.elSeed = el('div', 'seed-line', '');
    t.appendChild(this.elSeed);
    this.btnStart = el('button', 'btn btn-primary', 'スタート');
    this.btnStart.type = 'button';
    this.btnStart.addEventListener('click', function (e) { e.stopPropagation(); self._fire('start'); });
    t.appendChild(this.btnStart);
    this.elTitleHint = el('p', 'hint', '');
    t.appendChild(this.elTitleHint);
    this.elTitleStats = el('div', 'stat-row', '');
    t.appendChild(this.elTitleStats);
    t.addEventListener('click', function () { self._fire('start'); });
    this.scrTitle = t;
    this.stage.appendChild(t);

    // ---------- ポーズ ----------
    var p = el('div', 'screen screen-pause');
    p.appendChild(el('div', 'pause-title', 'PAUSE'));
    p.appendChild(el('p', 'hint', 'タップ / Space で再開'));
    p.addEventListener('click', function () { self._fire('resume'); });
    this.scrPause = p;
    this.stage.appendChild(p);

    // ---------- ゲームオーバー（動画のオチ用: スコアを最大に） ----------
    var o = el('div', 'screen screen-over');
    var card = el('div', 'over-card');
    card.appendChild(el('div', 'over-label', 'SCORE'));
    this.elOverScore = el('div', 'over-score', '0');
    card.appendChild(this.elOverScore);
    this.elBadge = el('div', 'over-badge', 'NEW RECORD!');
    card.appendChild(this.elBadge);

    this.elOverStats = el('div', 'over-stats');
    card.appendChild(this.elOverStats);

    var share = el('div', 'share');
    this.elShare = el('div', 'share-text', '');
    share.appendChild(this.elShare);
    this.btnCopy = el('button', 'btn btn-ghost', 'テキストをコピー');
    this.btnCopy.type = 'button';
    this.btnCopy.addEventListener('click', function (e) {
      e.stopPropagation();
      self.copyShare();
    });
    share.appendChild(this.btnCopy);
    card.appendChild(share);

    this.btnRetry = el('button', 'btn btn-primary btn-retry', 'もう一度');
    this.btnRetry.type = 'button';
    this.btnRetry.addEventListener('click', function (e) { e.stopPropagation(); self._fire('retry'); });
    card.appendChild(this.btnRetry);
    card.appendChild(el('p', 'hint', 'タップ / Space でリトライ'));

    o.appendChild(card);
    o.addEventListener('click', function () { self._fire('retry'); });
    this.scrOver = o;
    this.stage.appendChild(o);
  };

  // ---------- 表示更新 ----------

  UI.prototype.setScore = function (n) {
    if (this.elScore.textContent !== String(n)) {
      this.elScore.textContent = n;
      // スコアが増えた瞬間にポップさせる
      this.elScore.classList.remove('pop');
      void this.elScore.offsetWidth;
      this.elScore.classList.add('pop');
    }
  };

  UI.prototype.setBest = function (n) { this.elBest.textContent = n; };

  // 絵文字はフォント依存で崩れるので SVG で描く
  var SPK = '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'
    + '<path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" stroke="none"/>';
  var ICON_ON = SPK + '<path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
  var ICON_OFF = SPK + '<path d="M17 9.5l4 5"/><path d="M21 9.5l-4 5"/></svg>';

  UI.prototype.setMuted = function (muted) {
    this.btnMute.innerHTML = muted ? ICON_OFF : ICON_ON;
    this.btnMute.classList.toggle('off', !!muted);
  };

  /** コンボ表示。0 で非表示 */
  UI.prototype.setCombo = function (n) {
    if (!n || n < 2) {
      this.elCombo.classList.remove('on');
      return;
    }
    this.elComboN.textContent = n;
    this.elCombo.classList.add('on');
    this.elCombo.classList.toggle('hot', n >= 8);
    this.elCombo.classList.remove('bump');
    void this.elCombo.offsetWidth;
    this.elCombo.classList.add('bump');
  };

  /** 大当りチャージ: 0..1。fever=true でフィーバー中の見た目に */
  UI.prototype.setCharge = function (ratio, fever) {
    this.chargeFill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, ratio)).toFixed(3) + ')';
    this.chargeWrap.classList.toggle('full', ratio >= 1);
    this.chargeWrap.classList.toggle('fever', !!fever);
  };

  /** 画面中央の大バナー。text=null で消す */
  UI.prototype.banner = function (text, sub) {
    if (!text) {
      this.elBanner.classList.remove('show');
      return;
    }
    this.elBannerMain.textContent = text;
    this.elBannerSub.textContent = sub || '';
    this.elBanner.classList.remove('show');
    void this.elBanner.offsetWidth;
    this.elBanner.classList.add('show');
  };

  /** 重力ゲージ: 0..1 の残量。null で非表示 */
  UI.prototype.setGravity = function (ratio) {
    if (ratio == null) {
      this.gravWrap.classList.remove('on');
      return;
    }
    this.gravWrap.classList.add('on');
    this.gravFill.style.transform = 'scaleX(' + Math.max(0, Math.min(1, ratio)).toFixed(3) + ')';
  };

  UI.prototype.hideAll = function () {
    this.setCombo(0);
    this.banner(null);
    this.scrTitle.classList.remove('show');
    this.scrOver.classList.remove('show');
    this.scrPause.classList.remove('show');
    this.stage.classList.remove('state-over');
    this.stage.classList.remove('overlay-on');
  };

  UI.prototype.showTitle = function (info) {
    this.hideAll();
    this.elGameTitle.textContent = info.title;
    this.elSeed.innerHTML = 'DAILY SEED <b>' + info.seed + '</b>';
    this.elTitleHint.textContent = info.hint || '';
    this.elTitleStats.innerHTML =
      '<span>BEST <b>' + info.best + '</b></span><span>本日のベスト <b>' + info.today + '</b></span>';
    this.scrTitle.classList.add('show');
    this.stage.classList.add('overlay-on');
  };

  UI.prototype.showPause = function (show) {
    this.scrPause.classList.toggle('show', show !== false);
    this.stage.classList.toggle('overlay-on', show !== false);
  };

  /**
   * ゲームオーバー画面。スコアはカウントアップして「決まる」ように見せる。
   * info: {score, best, today, isRecord, share, lines:[[label,value]...]}
   */
  UI.prototype.showGameOver = function (info) {
    var self = this;
    this.hideAll();
    this.stage.classList.add('state-over');
    this.elBadge.classList.toggle('show', !!info.isRecord);
    this.elShare.textContent = info.share;
    this.btnCopy.textContent = 'テキストをコピー';
    this.btnCopy.classList.remove('done');

    var rows = info.lines || [];
    this.elOverStats.innerHTML = rows.map(function (r) {
      return '<div class="stat"><span>' + r[0] + '</span><b>' + r[1] + '</b></div>';
    }).join('');

    this.scrOver.classList.add('show');
    this.stage.classList.add('overlay-on');

    // カウントアップ演出
    if (this._scoreAnim) cancelAnimationFrame(this._scoreAnim);
    var target = info.score, t0 = performance.now(), dur = Math.min(700, 160 + target * 22);
    this.elOverScore.classList.remove('hit');
    function step(now) {
      var k = Math.min(1, (now - t0) / dur);
      var v = Math.round(target * (1 - Math.pow(1 - k, 3)));
      self.elOverScore.textContent = v;
      if (k < 1) self._scoreAnim = requestAnimationFrame(step);
      else {
        self._scoreAnim = null;
        self.elOverScore.classList.add('hit');
      }
    }
    this.elOverScore.textContent = '0';
    this._scoreAnim = requestAnimationFrame(step);
  };

  /** 共有テキストをクリップボードへ（非セキュアコンテキスト用のフォールバック付き） */
  UI.prototype.copyShare = function () {
    var text = this.elShare.textContent;
    var self = this;
    function done(okFlag) {
      self.btnCopy.textContent = okFlag ? 'コピーしました！' : '長押しでコピーしてね';
      self.btnCopy.classList.toggle('done', okFlag);
      self._fire('copy', okFlag);
      setTimeout(function () {
        self.btnCopy.textContent = 'テキストをコピー';
        self.btnCopy.classList.remove('done');
      }, 1800);
    }
    if (global.navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallback(text)); });
    } else {
      done(fallback(text));
    }
    function fallback(str) {
      try {
        var ta = document.createElement('textarea');
        ta.value = str;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var okFlag = document.execCommand('copy');
        document.body.removeChild(ta);
        return okFlag;
      } catch (e) {
        return false;
      }
    }
  };

  Dopa.UI = UI;
})(window);
