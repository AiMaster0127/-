/*!
 * ドパゲーム シェル: storage.js
 * localStorage の薄いラッパ（プライベートモード等で例外が出ても落ちない）。
 * キーは "dopa.<game>.<name>" で名前空間を切る。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});
  var PREFIX = 'dopa.';
  var mem = {}; // localStorage が使えない環境のフォールバック

  function available() {
    try {
      var k = PREFIX + '__t';
      global.localStorage.setItem(k, '1');
      global.localStorage.removeItem(k);
      return true;
    } catch (e) {
      return false;
    }
  }
  var ok = available();

  function get(key, fallback) {
    var full = PREFIX + key;
    try {
      var raw = ok ? global.localStorage.getItem(full) : mem[full];
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function set(key, value) {
    var full = PREFIX + key;
    var raw = JSON.stringify(value);
    try {
      if (ok) global.localStorage.setItem(full, raw);
      else mem[full] = raw;
    } catch (e) {
      mem[full] = raw;
    }
    return value;
  }

  /** 既存値より大きければ更新。更新したら true を返す（＝自己ベスト更新） */
  function setMax(key, value) {
    var cur = get(key, 0);
    if (typeof cur !== 'number' || value > cur) {
      set(key, value);
      return true;
    }
    return false;
  }

  Dopa.storage = {
    enabled: ok,
    get: get,
    set: set,
    setMax: setMax,
    /** ゲームIDごとのビュー */
    scope: function (gameId) {
      return {
        get: function (k, f) { return get(gameId + '.' + k, f); },
        set: function (k, v) { return set(gameId + '.' + k, v); },
        setMax: function (k, v) { return setMax(gameId + '.' + k, v); }
      };
    }
  };
})(window);
