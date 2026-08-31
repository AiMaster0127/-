/* ドパ2048 — デイリーシード & 乱数ストリーム
 *
 * 設計メモ:
 *   タイルの出現順を「全員共通」にするため、乱数を 2 本のストリームに分ける。
 *     spawnRng … タイル / お邪魔タイルの抽選だけが消費する。日付シードのみに依存し、
 *                プレイの速さや時間切れの有無に一切影響されない。
 *     chaosRng … 時間切れ時の自動スライド方向など「手番に依存しない揺らぎ」が消費する。
 *   こう分けておかないと、時間切れの回数が人によって違うだけで出現順がズレてしまう。
 */
(function (D) {
  'use strict';

  /* 文字列 → 128bit の種。cyrb128 */
  function cyrb128(str) {
    var h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
    for (var i = 0, k; i < str.length; i++) {
      k = str.charCodeAt(i);
      h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
      h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
      h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
      h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
    }
    h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
    h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
    h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
    h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
    return [
      (h1 ^ h2 ^ h3 ^ h4) >>> 0,
      (h2 ^ h1) >>> 0,
      (h3 ^ h1) >>> 0,
      (h4 ^ h1) >>> 0
    ];
  }

  /* 32bit 種 → [0,1) を返す関数。mulberry32 */
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 名前付きストリームを作る。同じ label なら常に同じ列。 */
  function makeStream(seedText, label) {
    var h = cyrb128(seedText + '#' + label);
    var next = mulberry32(h[0] ^ h[3]);
    return {
      next: next,
      /* 0..n-1 の整数 */
      int: function (n) { return Math.floor(next() * n) % n; },
      /* 配列から 1 つ */
      pick: function (arr) { return arr[Math.floor(next() * arr.length) % arr.length]; }
    };
  }

  /* JST（UTC+9）基準の YYYY-MM-DD。日付の境界を全員で揃えるため。 */
  function todayJST(now) {
    var d = now ? new Date(now) : new Date();
    return new Date(d.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  }

  /* デイリーの種文字列。モードごとに別系列にして、同じモードなら全員同じ並びにする。 */
  function dailySeed(dateStr, mode) {
    return 'drop2048|' + dateStr + '|' + mode;
  }

  /* フリープレイ用の使い捨て種 */
  function randomSeed() {
    return 'free|' + Date.now().toString(36) + '|' + Math.random().toString(36).slice(2, 10);
  }

  D.rng = {
    cyrb128: cyrb128,
    mulberry32: mulberry32,
    makeStream: makeStream,
    todayJST: todayJST,
    dailySeed: dailySeed,
    randomSeed: randomSeed
  };
})(window.D2048 = window.D2048 || {});
