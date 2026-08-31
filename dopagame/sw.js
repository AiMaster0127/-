/*!
 * ドパゲーム Service Worker
 * 全ファイルを precache して、以後はキャッシュ優先で返す（完全オフライン動作）。
 * ゲームを追加したら ASSETS にファイルを足して CACHE のバージョンを上げること。
 */
var CACHE = 'dopagame-v1';

var ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './shell/shell.css',
  './shell/rng.js',
  './shell/storage.js',
  './shell/audio.js',
  './shell/fx.js',
  './shell/input.js',
  './shell/ui.js',
  './shell/core.js',
  './games/snake/snake.js',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // 1 つ失敗しても全体が落ちないように個別に入れる
      return Promise.all(ASSETS.map(function (url) {
        return c.add(new Request(url, { cache: 'reload' })).catch(function () {});
      }));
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
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 外部通信は行わない設計

  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () {
        // オフラインでの画面遷移は index.html にフォールバック
        if (req.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'offline' });
      });
    })
  );
});
