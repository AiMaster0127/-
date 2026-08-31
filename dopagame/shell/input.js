/*!
 * ドパゲーム シェル: input.js
 * キーボード / スワイプ / タップ を共通アクションに正規化して shell に流す。
 *   { type:'dir',  dir:'up'|'down'|'left'|'right' }
 *   { type:'tap',  x, y }   x,y はステージ内の 0..1 正規化座標
 *   { type:'confirm' } / { type:'pause' } / { type:'mute' }
 * 追加ゲームは「向き」と「タップ座標」だけ見ればよい。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  // ボタン等の UI 部品の上での操作はゲーム入力にしない
  // （コピーやミュートを押しただけでリトライされるのを防ぐ）
  function isUI(t) {
    return !!(t && t.closest && t.closest('button, a, input, textarea, .share-text'));
  }

  var KEYMAP = {
    ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
    KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
    Up: 'up', Down: 'down', Left: 'left', Right: 'right'
  };

  function Input(el, handler) {
    this.el = el;
    this.handler = handler;
    this.threshold = 22;   // スワイプ判定距離(px)
    this.tapSlop = 14;     // これ以下の移動はタップ扱い
    this.sx = 0; this.sy = 0; this.moved = false; this.active = false;
    this._bind();
  }

  Input.prototype._emit = function (a) { this.handler(a); };

  Input.prototype._norm = function (clientX, clientY) {
    var r = this.el.getBoundingClientRect();
    return {
      x: r.width ? (clientX - r.left) / r.width : 0.5,
      y: r.height ? (clientY - r.top) / r.height : 0.5
    };
  };

  Input.prototype._bind = function () {
    var self = this;

    global.addEventListener('keydown', function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var code = e.code || e.key;
      var dir = KEYMAP[code];
      if (dir) {
        e.preventDefault();
        self._emit({ type: 'dir', dir: dir, src: 'key' });
        return;
      }
      if (code === 'Space' || code === 'Enter' || code === 'NumpadEnter') {
        e.preventDefault();
        self._emit({ type: 'confirm' });
      } else if (code === 'KeyP' || code === 'Escape') {
        self._emit({ type: 'pause' });
      } else if (code === 'KeyM') {
        self._emit({ type: 'mute' });
      }
    }, { passive: false });

    // --- タッチ（スワイプ + タップ） ---
    var opts = { passive: false };
    this.el.addEventListener('touchstart', function (e) {
      if (isUI(e.target)) { self.active = false; return; }
      var t = e.changedTouches[0];
      self.sx = t.clientX; self.sy = t.clientY;
      self.moved = false; self.active = true;
      e.preventDefault();
    }, opts);

    this.el.addEventListener('touchmove', function (e) {
      if (!self.active) return;
      e.preventDefault();
      var t = e.changedTouches[0];
      var dx = t.clientX - self.sx, dy = t.clientY - self.sy;
      if (Math.abs(dx) < self.threshold && Math.abs(dy) < self.threshold) return;
      // 指を離す前でも方向転換できるようにする（反応が速く感じる）
      self._emit({ type: 'dir', dir: Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'), src: 'swipe' });
      self.sx = t.clientX; self.sy = t.clientY;
      self.moved = true;
    }, opts);

    this.el.addEventListener('touchend', function (e) {
      if (!self.active) return;
      self.active = false;
      e.preventDefault();
      var t = e.changedTouches[0];
      var dx = t.clientX - self.sx, dy = t.clientY - self.sy;
      if (!self.moved && Math.abs(dx) < self.tapSlop && Math.abs(dy) < self.tapSlop) {
        var n = self._norm(t.clientX, t.clientY);
        self._emit({ type: 'tap', x: n.x, y: n.y });
      }
    }, opts);

    this.el.addEventListener('touchcancel', function () { self.active = false; }, opts);

    // --- マウス（PCでもタップ操作を使えるように） ---
    this.el.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || isUI(e.target)) return;
      var n = self._norm(e.clientX, e.clientY);
      self._emit({ type: 'tap', x: n.x, y: n.y });
    });

    // iOS のダブルタップズーム抑制
    this.el.addEventListener('dblclick', function (e) { e.preventDefault(); });
    this.el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  Dopa.Input = Input;
})(window);
