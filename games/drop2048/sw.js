/* ドパ2048 — Service Worker（完全オフライン動作）
 * アセットを更新したら CACHE のバージョンを上げること。 */
'use strict';

var CACHE = 'drop2048-v1';

var CORE = [
  './',
  './index.html',
  './style.css',
  './manifest.webmanifest',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './js/rng.js',
  './js/board.js',
  './js/render.js',
  './js/audio.js',
  './js/main.js'
];

/* 共通シェル（/shell/）。存在しない環境でもインストールを失敗させない。 */
var OPTIONAL = [
  '../../shell/shell.css',
  '../../shell/shell.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* CORE は 1 つでも欠けたらインストール失敗にする（中途半端なオフラインを避ける） */
      return cache.addAll(CORE).then(function () {
        /* OPTIONAL は個別に試し、失敗は握りつぶす */
        return Promise.all(OPTIONAL.map(function (url) {
          return cache.add(url).catch(function () {});
        }));
      });
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k === CACHE ? null : caches.delete(k);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;

  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;

  /* ページ遷移はネット優先 → 落ちていればキャッシュの index.html */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        return res;
      }).catch(function () {
        return caches.match(req).then(function (hit) {
          return hit || caches.match('./index.html');
        });
      })
    );
    return;
  }

  /* 静的アセットはキャッシュ優先 */
  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
        }
        return res;
      });
    })
  );
});

self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
