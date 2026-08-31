/* ドパ2048 — ゲームループ / 入力 / UI / 共有 */
(function (D) {
  'use strict';

  var B = D.board, A = D.audio;

  /* ---------------- モード定義 ---------------- */
  var MODES = {
    classic: { key: 'classic', label: 'クラシック', timed: false, obstacles: false, base: 0,    min: 0,    interval: 0 },
    time:    { key: 'time',    label: 'タイム 3秒', timed: true,  obstacles: true,  base: 3000, min: 1200, interval: 6 },
    hard:    { key: 'hard',    label: 'ガチ 2秒',   timed: true,  obstacles: true,  base: 2000, min: 900,  interval: 5 }
  };
  var MODE_ORDER = ['time', 'hard', 'classic'];

  var ANIM_MS = 220;
  var SWIPE_MIN = 22;

  /* 時間切れのときに出す「はぁ？」リアクション */
  var QUIPS = ['はぁ？', 'うそでしょ', 'ちょ、まって', '今の無し！', '指が追いつかん', 'そっちじゃない', 'なんで？'];
  var OVER_QUIPS = ['詰みました。', 'はぁ？（盤面が）', '完全に終わりです', 'もう置けません', '無理でした'];
  var ARROW = { up: '↑', down: '↓', left: '←', right: '→' };

  var reduced = false;
  try { reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var animMs = reduced ? 1 : ANIM_MS;

  /* ---------------- 状態 ---------------- */
  var el = {};
  var renderer = null;
  var state = null;
  var mode = MODES.time;
  var daily = true;
  var dateStr = D.rng.todayJST();

  var animStart = -1e9;
  var pendingDir = null;
  var turnStart = 0;
  var limitMs = 0;
  var paused = true;
  var hiddenAt = 0;
  var lastTick = 0;
  var winShown = false;

  function $(id) { return document.getElementById(id); }

  function store(k, v) {
    try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; }
  }

  function bestKey() { return 'd2048.best.' + mode.key; }
  function getBest() { return parseInt(store(bestKey()) || '0', 10) || 0; }
  function setBest(v) { if (v > getBest()) store(bestKey(), String(v)); }

  function fmt(n) { return n.toLocaleString('ja-JP'); }

  /* ---------------- 開始 / リセット ---------------- */
  function seedText() {
    return daily ? D.rng.dailySeed(dateStr, mode.key) : D.rng.randomSeed();
  }

  function newGame() {
    state = B.createState({
      seedText: seedText(),
      obstacles: mode.obstacles,
      obstacleInterval: mode.interval
    });
    B.start(state);
    winShown = false;
    pendingDir = null;
    animStart = performance.now();
    limitMs = currentLimit();
    turnStart = performance.now();
    paused = false;
    renderer.particles.length = 0;
    renderer.floats.length = 0;
    hideOverlays();
    syncHud();
    if (typeof window.DopaShell === 'object' && window.DopaShell && window.DopaShell.gameStart) {
      try { window.DopaShell.gameStart({ game: 'drop2048', mode: mode.key, seed: state.seedText }); } catch (e) {}
    }
  }

  /* 最大タイルが育つほど制限時間を短くする */
  function currentLimit() {
    if (!mode.timed) return 0;
    var steps = Math.max(0, Math.log2(Math.max(2, state ? state.maxTile : 2)) - 6);
    return Math.max(mode.min, mode.base - 150 * steps);
  }

  /* ---------------- 1 手 ---------------- */
  function applyMove(dir, auto) {
    if (!state || state.over) return;
    var res = auto ? B.autoMove(state) : B.move(state, dir, {});
    if (!res.moved) {
      if (!auto) bump();
      return;
    }

    animStart = performance.now();
    limitMs = currentLimit();
    turnStart = performance.now();
    lastTick = 0;

    var i;
    A.move();
    for (i = 0; i < res.merges.length; i++) {
      var m = res.merges[i];
      A.merge(m.value);
      renderer.burst(m.r, m.c, D.colorFor(m.value)[0], m.value >= 128 ? 20 : 10);
      renderer.float(m.r, m.c, '+' + m.value, '#ffffff');
    }
    if (res.combo >= 3) {
      renderer.shake(4);
      banner(res.combo + ' コンボ！', 'combo');
    }
    for (i = 0; i < res.shattered.length; i++) {
      renderer.burst(res.shattered[i].r, res.shattered[i].c, '#ff5a6a', 16);
    }
    if (res.shattered.length) {
      A.shatter();
      renderer.shake(5);
      if (res.bigMerge) banner('お邪魔 ' + res.shattered.length + ' 枚 粉砕！', 'good');
    }
    if (res.block) {
      A.blockIn();
      renderer.shake(6);
      renderer.burst(res.block.r, res.block.c, '#ff5a6a', 10);
      banner('お邪魔タイル 出現', 'bad');
    }
    if (auto) {
      A.timeout();
      renderer.shake(9);
      banner(QUIPS[state.timeouts % QUIPS.length] + '　時間切れ ' + ARROW[res.dir], 'bad');
    }

    setBest(state.score);
    syncHud();

    if (state.won && !winShown) {
      winShown = true;
      A.win();
      renderer.confetti();
      setTimeout(showWin, 420);
    }
    if (state.over) setTimeout(showOver, 520);
  }

  function bump() {
    if (reduced) return;
    el.stage.classList.remove('bump');
    void el.stage.offsetWidth;
    el.stage.classList.add('bump');
  }

  /* ---------------- HUD ---------------- */
  function syncHud() {
    el.score.textContent = fmt(state.score);
    el.best.textContent = fmt(Math.max(getBest(), state.score));
    el.max.textContent = state.maxTile ? fmt(state.maxTile) : '—';
    el.moves.textContent = fmt(state.moves);
    el.timeouts.textContent = fmt(state.timeouts);
    el.smashed.textContent = fmt(state.shattered);
    el.modeChip.textContent = mode.label;
    el.seedChip.textContent = daily ? 'デイリー ' + dateStr.slice(5) : 'フリー';
    el.timerWrap.hidden = !mode.timed;
  }

  var bannerTimer = 0;
  function banner(text, kind) {
    el.banner.textContent = text;
    el.banner.className = 'banner show ' + (kind || '');
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(function () { el.banner.className = 'banner'; }, 900);
  }

  /* ---------------- ループ ---------------- */
  function loop() {
    requestAnimationFrame(loop);
    if (!state) return;
    var now = performance.now();

    var a = Math.min(1, (now - animStart) / animMs);
    var view = {
      slide: Math.min(1, a / 0.5),
      pop: Math.max(0, Math.min(1, (a - 0.5) / 0.5)),
      danger: 0
    };

    /* 保留していた入力を、スライドが終わった時点で流す */
    if (pendingDir && a >= 0.5) {
      var d = pendingDir; pendingDir = null;
      applyMove(d, false);
      return;
    }

    if (mode.timed && !paused && !state.over) {
      var rem = limitMs - (now - turnStart);
      var ratio = Math.max(0, Math.min(1, rem / limitMs));
      el.timerFill.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
      el.timerFill.classList.toggle('warn', ratio < 0.45);
      el.timerFill.classList.toggle('crit', ratio < 0.2);
      el.timerText.textContent = (Math.max(0, rem) / 1000).toFixed(1) + '秒';
      view.danger = Math.max(0, (0.45 - ratio) / 0.45);
      if (rem < 1000 && now - lastTick > 320) { lastTick = now; A.tick(); }
      if (rem <= 0) applyMove(null, true);
    } else if (mode.timed) {
      el.timerText.textContent = state.over ? '—' : '一時停止';
    }

    renderer.draw(state, view);
  }

  /* ---------------- 入力 ---------------- */
  function input(dir) {
    if (!state || state.over || paused) return;
    A.unlock();
    var a = (performance.now() - animStart) / animMs;
    if (a < 0.5) { pendingDir = dir; return; }
    applyMove(dir, false);
  }

  function bindInput() {
    var KEYS = {
      ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
      w: 'up', s: 'down', a: 'left', d: 'right',
      W: 'up', S: 'down', A: 'left', D: 'right'
    };
    window.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var dir = KEYS[e.key];
      if (!dir) return;
      e.preventDefault();
      input(dir);
    }, { passive: false });

    var sx = 0, sy = 0, tracking = false;
    var surface = el.stage;

    function down(x, y) { sx = x; sy = y; tracking = true; A.unlock(); }
    function up(x, y) {
      if (!tracking) return;
      tracking = false;
      var dx = x - sx, dy = y - sy;
      if (Math.abs(dx) < SWIPE_MIN && Math.abs(dy) < SWIPE_MIN) return;
      if (Math.abs(dx) > Math.abs(dy)) input(dx > 0 ? 'right' : 'left');
      else input(dy > 0 ? 'down' : 'up');
    }

    if (window.PointerEvent) {
      surface.addEventListener('pointerdown', function (e) { down(e.clientX, e.clientY); });
      surface.addEventListener('pointerup', function (e) { up(e.clientX, e.clientY); });
      surface.addEventListener('pointercancel', function () { tracking = false; });
    } else {
      surface.addEventListener('touchstart', function (e) {
        var t = e.changedTouches[0]; down(t.clientX, t.clientY);
      }, { passive: true });
      surface.addEventListener('touchend', function (e) {
        var t = e.changedTouches[0]; up(t.clientX, t.clientY);
      }, { passive: true });
    }
    /* 盤面の上でのスクロール・引っぱり更新を止める */
    surface.addEventListener('touchmove', function (e) { e.preventDefault(); }, { passive: false });
  }

  /* ---------------- オーバーレイ ---------------- */
  function hideOverlays() {
    el.overStart.hidden = true;
    el.overOver.hidden = true;
    el.overWin.hidden = true;
    el.overHelp.hidden = true;
  }

  function pauseFor(show) { paused = true; show.hidden = false; }

  function resume() {
    hideOverlays();
    if (state && !state.over) {
      turnStart = performance.now();
      paused = false;
    }
  }

  /* 遊び方を閉じる。スタート画面から開いた場合はスタート画面に戻す。 */
  function closeHelp() {
    var from = el.overHelp.dataset.from;
    el.overHelp.hidden = true;
    el.overHelp.dataset.from = '';
    if (from === 'start') { el.overStart.hidden = false; return; }
    resume();
  }

  function showWin() {
    pauseFor(el.overWin);
    el.winScore.textContent = fmt(state.score);
    el.winMoves.textContent = fmt(state.moves);
  }

  function showOver() {
    paused = true;
    A.over();
    renderer.shake(12);
    el.overOver.hidden = false;
    el.ovMax.textContent = fmt(state.maxTile);
    el.ovScore.textContent = fmt(state.score);
    el.ovMoves.textContent = fmt(state.moves);
    el.ovTimeouts.textContent = fmt(state.timeouts);
    el.ovSmashed.textContent = fmt(state.shattered);
    el.ovQuip.textContent = OVER_QUIPS[(state.moves + state.timeouts) % OVER_QUIPS.length];
    el.shareBox.value = buildShare();
    el.copyBtn.textContent = '共有テキストをコピー';
    el.copyBtn.classList.remove('done');
    setBest(state.score);
    if (typeof window.DopaShell === 'object' && window.DopaShell && window.DopaShell.gameOver) {
      try {
        window.DopaShell.gameOver({
          game: 'drop2048', mode: mode.key, seed: state.seedText,
          score: state.score, maxTile: state.maxTile, moves: state.moves
        });
      } catch (e) {}
    }
  }

  /* ---------------- 共有 ---------------- */
  function emojiFor(t) {
    if (!t) return '⬛';
    if (t.kind === 'block') return '✖️';
    var v = t.v;
    if (v <= 4) return '⬜';
    if (v <= 16) return '🟨';
    if (v <= 64) return '🟧';
    if (v <= 256) return '🟥';
    if (v <= 1024) return '🟪';
    return '🟦';
  }

  function boardArt() {
    var rows = [];
    for (var r = 0; r < B.SIZE; r++) {
      var line = '';
      for (var c = 0; c < B.SIZE; c++) line += emojiFor(B.at(state, r, c));
      rows.push(line);
    }
    return rows.join('\n');
  }

  function buildShare() {
    var head = 'ドパ2048（落ち物）' + (daily ? ' ' + dateStr : ' フリー') + '｜' + mode.label;
    var line1 = '最大タイル ' + fmt(state.maxTile) + '／' + fmt(state.score) + '点';
    var line2 = '⏱時間切れ ' + state.timeouts + '回　✖粉砕 ' + state.shattered + '枚';
    var parts = [head, line1];
    if (mode.timed) parts.push(line2);
    parts.push('', boardArt(), '');
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      parts.push(location.origin + location.pathname);
    }
    parts.push('#ドパゲーム #ドパ2048');
    return parts.join('\n');
  }

  function copyShare() {
    var text = el.shareBox.value;
    function done() {
      el.copyBtn.textContent = 'コピーしました！';
      el.copyBtn.classList.add('done');
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, legacy);
    } else legacy();

    function legacy() {
      el.shareBox.removeAttribute('readonly');
      el.shareBox.select();
      el.shareBox.setSelectionRange(0, text.length);
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      el.shareBox.setAttribute('readonly', '');
      if (ok) done();
      else el.copyBtn.textContent = '長押しで選択してコピーしてください';
    }
  }

  function nativeShare() {
    var text = el.shareBox.value;
    if (navigator.share) {
      navigator.share({ title: 'ドパ2048', text: text }).catch(function () {});
    } else copyShare();
  }

  /* ---------------- モード切替 ---------------- */
  function cycleMode() {
    var i = MODE_ORDER.indexOf(mode.key);
    mode = MODES[MODE_ORDER[(i + 1) % MODE_ORDER.length]];
    store('d2048.mode', mode.key);
    newGame();
  }

  function toggleDaily() {
    daily = !daily;
    store('d2048.daily', daily ? '1' : '0');
    newGame();
  }

  /* ---------------- 起動 ---------------- */
  function init() {
    [
      'stage', 'board', 'score', 'best', 'max', 'moves', 'timeouts', 'smashed',
      'timerWrap', 'timerFill', 'timerText', 'banner', 'modeChip', 'seedChip',
      'overStart', 'overOver', 'overWin', 'overHelp',
      'ovMax', 'ovScore', 'ovMoves', 'ovTimeouts', 'ovSmashed', 'ovQuip',
      'winScore', 'winMoves', 'shareBox', 'copyBtn', 'muteBtn'
    ].forEach(function (id) { el[id] = $(id); });

    var savedMode = store('d2048.mode');
    if (savedMode && MODES[savedMode]) mode = MODES[savedMode];
    var savedDaily = store('d2048.daily');
    if (savedDaily !== null && savedDaily !== undefined) daily = savedDaily !== '0';

    renderer = new D.Renderer(el.board, { reduced: reduced });
    window.addEventListener('resize', function () { renderer.resize(); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () { renderer.resize(); });

    /* スタート画面 */
    state = B.createState({ seedText: seedText(), obstacles: mode.obstacles, obstacleInterval: mode.interval });
    B.start(state);
    syncHud();
    paused = true;
    el.overStart.hidden = false;
    $('startDate').textContent = dateStr;

    bindInput();
    bindUI();
    updateMute();
    loop();
    registerSW();
  }

  function bindUI() {
    $('startBtn').addEventListener('click', function () { A.unlock(); newGame(); });
    $('restartBtn').addEventListener('click', function () { newGame(); });
    $('againBtn').addEventListener('click', function () { newGame(); });
    $('modeBtn').addEventListener('click', cycleMode);
    $('startModeBtn').addEventListener('click', function () {
      var i = MODE_ORDER.indexOf(mode.key);
      mode = MODES[MODE_ORDER[(i + 1) % MODE_ORDER.length]];
      store('d2048.mode', mode.key);
      syncHud();
    });
    $('startDailyBtn').addEventListener('click', function () {
      daily = !daily;
      store('d2048.daily', daily ? '1' : '0');
      syncHud();
    });
    $('dailyBtn').addEventListener('click', toggleDaily);
    $('helpBtn').addEventListener('click', function () {
      el.overHelp.dataset.from = 'game';
      pauseFor(el.overHelp);
    });
    $('helpClose').addEventListener('click', closeHelp);
    $('startHelpBtn').addEventListener('click', function () {
      el.overStart.hidden = true;
      el.overHelp.hidden = false;
      el.overHelp.dataset.from = 'start';
    });
    el.copyBtn.addEventListener('click', copyShare);
    $('shareBtn').addEventListener('click', nativeShare);
    $('continueBtn').addEventListener('click', resume);
    el.muteBtn.addEventListener('click', function () {
      A.setMuted(!A.isMuted());
      updateMute();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        hiddenAt = performance.now();
      } else if (hiddenAt) {
        /* 裏に回っていた分は時間切れにしない */
        turnStart += performance.now() - hiddenAt;
        hiddenAt = 0;
      }
    });
    window.addEventListener('blur', function () { if (!paused) hiddenAt = hiddenAt || performance.now(); });
    window.addEventListener('focus', function () {
      if (hiddenAt) { turnStart += performance.now() - hiddenAt; hiddenAt = 0; }
    });
  }

  function updateMute() {
    var m = A.isMuted();
    el.muteBtn.textContent = m ? '🔇' : '🔊';
    el.muteBtn.setAttribute('aria-label', m ? '音を出す' : '音を消す');
    el.muteBtn.setAttribute('aria-pressed', m ? 'true' : 'false');
  }

  function registerSW() {
    if (!('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(function () {});
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.D2048 = window.D2048 || {});
