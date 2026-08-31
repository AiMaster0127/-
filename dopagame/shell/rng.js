/*!
 * ドパゲーム シェル: rng.js
 * 決定論的な擬似乱数（mulberry32）と「デイリーシード」ユーティリティ。
 * 同じシードなら誰がどの端末でやっても同じ数列になる。
 */
(function (global) {
  'use strict';
  var Dopa = global.Dopa || (global.Dopa = {});

  /** 文字列 -> 32bit シード（xmur3） */
  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 16), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return h >>> 0;
    };
  }

  /** 32bit シード -> 乱数生成器（mulberry32） */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * シード文字列から乱数オブジェクトを作る。
   * salt を変えると同じ日付でも独立した数列になる（座標用/種類用など）。
   */
  function create(seedStr, salt) {
    var seeder = hashSeed(String(seedStr) + '|' + (salt || ''));
    var next = mulberry32(seeder());
    return {
      seed: String(seedStr),
      /** 0 <= x < 1 */
      next: next,
      /** 0 <= n < max の整数 */
      int: function (max) { return Math.floor(next() * max); },
      /** min <= x < max の実数 */
      range: function (min, max) { return min + next() * (max - min); },
      /** 配列からひとつ */
      pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
      /** p の確率で true */
      chance: function (p) { return next() < p; }
    };
  }

  /** ローカル日付の YYYY-MM-DD */
  function dateKey(d) {
    d = d || new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + day;
  }

  /** 共有テキスト用の M/D */
  function shortDate(d) {
    d = d || new Date();
    return (d.getMonth() + 1) + '/' + d.getDate();
  }

  Dopa.rng = {
    create: create,
    dateKey: dateKey,
    shortDate: shortDate,
    mulberry32: mulberry32
  };
})(window);
