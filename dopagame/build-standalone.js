#!/usr/bin/env node
/*
 * 単体HTMLビルダー
 *   node dopagame/build-standalone.js
 * shell/ と games/ の中身を1枚の HTML に埋め込んで snake-standalone.html を作る。
 * ソースはあくまで分割されたファイル側。ゲームを足したら FILES に追記して再実行する。
 */
var fs = require('fs');
var path = require('path');
var root = __dirname;

var FILES = [
  'shell/rng.js', 'shell/storage.js', 'shell/audio.js', 'shell/fx.js',
  'shell/input.js', 'shell/ui.js', 'shell/core.js',
  'games/snake/snake.js'
];

function read(p) { return fs.readFileSync(path.join(root, p), 'utf8'); }

var css = read('shell/shell.css');
var js = FILES.map(function (f) { return '/* ===== ' + f + ' ===== */\n' + read(f); }).join('\n');
var favicon = 'data:image/svg+xml;base64,' + Buffer.from(read('icons/favicon.svg')).toString('base64');

var body = [
  '<div class="app" id="app">',
  '  <div class="stage" id="stage">',
  '    <canvas id="game"></canvas>',
  '  </div>',
  '</div>'
].join('\n');

var scripts = '<script>\n' + js + '\nDopa.boot({ game: \'snake\' });\n</scr' + 'ipt>';

// 1) 単体HTML（ダブルクリック / AirDrop 用）
fs.writeFileSync(path.join(root, 'snake-standalone.html'), [
  '<!DOCTYPE html>',
  '<html lang="ja">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no, maximum-scale=1">',
  '<title>ドパゲーム Snake</title>',
  '<meta name="theme-color" content="#05070d">',
  '<meta name="color-scheme" content="dark">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
  '<link rel="icon" href="' + favicon + '">',
  '<style>\n' + css + '\n</style>',
  '</head>',
  '<body>',
  body,
  scripts,
  '</body>',
  '</html>'
].join('\n') + '\n');

// 2) 断片版（<head> を持てないホスティング用）
fs.writeFileSync(path.join(root, '.standalone-fragment.html'), [
  '<title>ドパゲーム Snake</title>',
  '<style>\n' + css + '\n</style>',
  body,
  scripts
].join('\n') + '\n');

var size = fs.statSync(path.join(root, 'snake-standalone.html')).size;
console.log('snake-standalone.html を生成しました (' + Math.round(size / 1024) + ' KB)');
