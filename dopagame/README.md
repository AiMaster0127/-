# ドパゲーム

オフラインで遊べるブラウザゲーム集。第1弾は **Snake（重力モード + デイリーシード）**。

- HTML + CSS + Vanilla JS のみ（フレームワーク・ライブラリ・CDN 一切なし）
- 描画は Canvas 2D、効果音は Web Audio API でその場で合成（音源ファイルなし）
- **外部通信ゼロ**。全ファイルローカル完結
- PWA 対応（`manifest.json` + `sw.js`）でオフライン完全動作・ホーム画面にインストール可能
- スマホ縦画面ファースト（9:16 固定フレーム）。PC でもそのまま遊べる
- **共通シェル**と**ゲーム本体**を分離。新しいゲームは `games/` にファイルを1つ足すだけ

## 遊びかた

| 環境 | 操作 |
| --- | --- |
| スマホ | スワイプで方向転換。画面タップでも「タップした方向」へ曲がる |
| PC | `↑ ↓ ← →` または `W A S D`。`Space` でスタート/リトライ、`P`/`Esc` でポーズ、`M` でミュート |

### Snake のルール

- グリッド（15 × 25）をヘビが進み、リンゴを食べると1マス伸びる
- **リンゴは常に5個**（フィーバー中は10個）盤面に出ている
- 壁または自分の体に当たるとゲームオーバー。**スコア = 食べたリンゴの数**
- 進むほど少しずつ速くなる

#### コンボと大当り（パチンコ演出）

| 要素 | 内容 |
| --- | --- |
| コンボ | 2.2 秒以内に次を食べると継続。数字が伸びるほど効果音が重なり、画面の揺れ・ズーム・パーティクルが増える |
| 5コンボごと | 煽り文句 + 紙吹雪 + 集中線 |
| 8コンボ以上 | 画面がグリッチ（スライスずれ・二重像）し始める |
| 大当りチャージ | リンゴ10個で満タン → **フィーバー（8秒）** |
| フィーバー中 | リンゴ倍増・虹色に色相回転・残像・ストロボ・紙吹雪・キックドラムが刻まれる |
| 金リンゴ | 出現した瞬間に「激アツ」予告（サイレン + 集中線）。食べると即フィーバー |

スコアの定義は「食べたリンゴの数」のまま変えていないので、
デイリーシードでのスコア比較は演出を足しても壊れない。

#### 新要素① 重力モード

紫の**重力リンゴ**を食べると **3.5秒間だけ画面に重力**がかかる。

- 発動中は画面が紫に染まり、盤面に重力方向へ流れる矢印が出る
- **2ティック操作しないと、ヘビが重力方向へ強制的に曲げられる**（＝重力に逆らって操作し続ける必要がある）
- 重力方向と真逆を向いているときは引っ張られない（即死しないための安全弁）
- 発動中はティックが少し速くなり、緊張感が上がる

#### 新要素② デイリーシード

その日の日付（`YYYY-MM-DD`）を乱数シードにしているので、**同じ日は誰がやっても同じ盤面**になる。

- リンゴの座標は「1個につき乱数を必ず1回だけ消費」する方式（引いたマスが埋まっていたら順に隣を探す）なので、出現順が全員一致する
- 重力リンゴかどうかの並びは座標とは独立したストリームで抽選しているため、**プレイ内容に関係なく完全に同一**
- ゲームオーバー画面に「本日のスコア」と共有用テキスト（`ドパゲーム Snake 8/31 → 42点`）＋コピーボタンを表示

## 起動

```
# 0. 1ファイルだけで遊ぶ（配布・AirDrop に最適）
dopagame/snake-standalone.html をブラウザで開くだけ

# 1. そのまま開く（一番速い）
dopagame フォルダごと落として dopagame/index.html を開く

# 2. PWA（インストール・オフライン）を試す場合はローカルサーバ経由で
npx http-server dopagame -p 8080
# → http://localhost:8080/
```

`index.html` は同じフォルダの `shell/` と `games/` を相対パスで読み込むので、
**フォルダごと**置く必要がある（`index.html` 単体だと真っ黒な画面になる）。
1ファイルで完結させたい場合は `snake-standalone.html`（全 CSS/JS 埋め込み済み・約 70KB）を使う。

```bash
# 分割ファイルを編集したら再生成する
node dopagame/build-standalone.js
```

> `file://` で直接開いた場合、ゲームは完全に動作しますが Service Worker だけはブラウザ仕様で登録されません（自動で判定してスキップします）。インストール可否を確認したいときは http(s) で配信してください。

## ファイル構成

```
dopagame/
├── index.html            … 起動のみ。HUD や各画面の DOM はシェルが生成する
├── snake-standalone.html … 全部を1枚に埋め込んだ配布用（build-standalone.js で生成）
├── build-standalone.js   … 単体HTMLのビルドスクリプト
├── manifest.json         … PWA マニフェスト
├── sw.js                 … Service Worker（全ファイル precache → キャッシュ優先）
├── icons/                … アイコン（PNG / SVG）
├── shell/                … ★ 全ゲーム共通シェル
│   ├── core.js           … ゲーム登録・メインループ・状態遷移・スコア保存・スロー演出
│   ├── ui.js             … HUD / タイトル / ポーズ / ゲームオーバー（デカスコア・共有テキスト）
│   ├── fx.js             … 画面シェイク・パーティクル・衝撃波・フラッシュ・画面ティント
│   ├── audio.js          … Web Audio 合成の効果音
│   ├── input.js          … キーボード / スワイプ / タップ を共通アクションへ正規化
│   ├── rng.js            … 決定論的乱数（mulberry32）+ デイリーシード
│   ├── storage.js        … localStorage（ハイスコア・当日ベスト・ミュート設定）
│   └── shell.css         … 9:16 ステージ・HUD・各画面のデザイン
└── games/
    └── snake/snake.js    … ★ Snake 本体（ゲーム固有のロジックだけ）
```

シェルは `window.Dopa` 名前空間の**クラシックスクリプト**として読み込む（ES Modules を使わない）。
これにより `file://` で直接開いても CORS エラーにならず、ビルド工程も不要。

---

## 新しいゲームを `/games/` に追加する手順

### 1. ファイルを作る

`games/<id>/<id>.js` を作り、以下のテンプレートから書き始める。

```js
(function (global) {
  'use strict';
  var Dopa = global.Dopa;

  function MyGame(shell) {
    this.shell = shell;          // シェルの機能はすべてここから使う
  }

  // 1プレイの開始。run = { rng, rngType, seed, dateKey }
  MyGame.prototype.start = function (run) {
    this.run = run;
    this.t = 0;
    // 盤面の初期化…
  };

  // dt 秒（ゲームオーバー時のスロー演出が適用済み）
  MyGame.prototype.update = function (dt) {
    this.t += dt;
    // 当たり判定などで死んだら:  this.shell.gameOver();
  };

  // 描画。w, h は CSS ピクセルのステージサイズ
  MyGame.prototype.render = function (ctx, w, h) {
    ctx.fillStyle = '#3ddc97';
    ctx.fillRect(w / 2 - 20, h / 2 - 20, 40, 40);
  };

  // 入力: {type:'dir', dir:'up'|'down'|'left'|'right'} / {type:'tap', x, y}（x,y は 0..1）
  MyGame.prototype.input = function (a) { /* … */ };

  // 任意: HUD の追加表示（重力ゲージ）。0..1 か null
  MyGame.prototype.hud = function () { return { gravity: null }; };

  // 任意: ゲームオーバー画面に出す追加の行
  MyGame.prototype.stats = function () { return [['レベル', 3]]; };

  Dopa.registerGame({
    id: 'mygame',                  // フォルダ名と揃える
    title: 'MY GAME',              // タイトル画面の表示
    shareName: 'MyGame',           // 共有テキストに載る名前
    bg: '#070a12',                 // 背景色
    hint: 'スワイプで操作',         // タイトル画面の操作説明
    create: function (shell) { return new MyGame(shell); }
  });
})(window);
```

### 2. `index.html` に1行足す

```html
<script src="games/mygame/mygame.js"></script>
```

### 3. `sw.js` の `ASSETS` に足して、`CACHE` のバージョンを上げる

```js
var CACHE = 'dopagame-v2';           // ← 上げる（上げないと古いキャッシュが残る）
var ASSETS = [ …, './games/mygame/mygame.js' ];
```

### 4. 単体HTMLを作り直す（配布用が必要なら）

```bash
node dopagame/build-standalone.js   # FILES に追加したゲームを足してから実行
```

### 5. 動作確認

`index.html?game=mygame` で直接そのゲームを起動できる。
`Dopa.boot({ game: 'mygame' })` に変えればデフォルトを差し替えられる。

### シェルが提供する API（ゲームから呼べるもの）

| API | 内容 |
| --- | --- |
| `shell.setScore(n)` / `shell.addScore(n)` | スコア更新（HUD が自動でポップする） |
| `shell.gameOver()` | スロー演出 → デカスコア画面。ハイスコア保存も自動 |
| `shell.w` / `shell.h` | ステージのサイズ（CSS ピクセル） |
| `shell.fx.shake(0..1)` | 画面シェイク |
| `shell.fx.burst(x, y, opts)` | パーティクル |
| `shell.fx.ring(x, y, opts)` | 衝撃波リング |
| `shell.fx.float(x, y, text, opts)` | ふわっと上がるテキスト |
| `shell.fx.flash(color, alpha, dur)` | 全画面フラッシュ |
| `shell.fx.setTint(color, alpha)` | 画面全体の色味（状態表現。`null` で解除） |
| `shell.fx.punch(0..0.3)` | ズームパンチ |
| `shell.fx.kick(rad)` | 画面の回転キック |
| `shell.fx.hype(text, opts)` | 画面中央のデカ文字（「激アツ」など） |
| `shell.fx.confetti(w, n, colors)` | 上から降る紙吹雪 |
| `shell.fx.strobeFor(colors, dur, hz)` | 色が入れ替わるストロボ |
| `shell.fx.speedLines(color, dur)` | 集中線 |
| `shell.fx.glitch(0..1, dur)` | スライスずれ + 二重像 |
| `shell.fx.smear(0..1, dur)` | 残像（自分自身を加算合成） |
| `shell.fx.garble(n, dur)` | 文字化けノイズ |
| `shell.setMood('fever'\|'hot'\|'gravity'\|null)` | CSS 側の全画面演出を切り替え |
| `shell.ui.setCombo(n)` / `setCharge(0..1, fever)` | コンボ表示・チャージゲージ |
| `shell.ui.banner(text, sub)` | 画面中央の大バナー（`null` で消す） |
| `shell.sfx.play(name, arg)` | 効果音（`eat` / `coin` / `bell` / `kick` / `siren` / `riser` / `jackpot` / `glitch` / `gravity` / `die` / `record` / `ui` / `turn`）。`eat` は第2引数のコンボ数で音が積み上がる |
| `shell.store.get/set/setMax(key, v)` | ゲーム別 localStorage |

デイリーシードを使う場合は `run.rng`（座標など）と `run.rngType`（種類など）の
2本のストリームを用途で使い分けると、プレイ内容に左右されない並びを作れる。

---

## 演出の重さについて

派手にしたぶん描画コストが増えるので、次の手当てをしている（ソフトウェア描画のヘッドレス
Chromium での実測値。実機は GPU が効くのでこれより速い）。

| 場面 | fps |
| --- | --- |
| 通常プレイ | 61 |
| フィーバー中（リンゴ10個・紙吹雪・残像・色相回転） | 約 50 |
| スコア画面 | 60（描画を止めるため） |

- キャンバス自身を読み直す残像は 2 フレームに 1 回だけ実行する
- 二重像は大きいグリッチのときだけ描く
- スコア画面は動くものが無くなったらキャンバスの描画そのものを止める
  （下が変化しなくなるぶん、スコアのカウントアップがなめらかになる）
- 巨大テキストの発光は `filter: drop-shadow` ではなく `text-shadow` で出す

## 短尺動画向けの設計

- ステージは常に **9:16 固定**。スマホでも PC でも構図が完全に一致するので、そのまま縦動画に使える
- ゲームオーバー画面はスコアが画面幅の 38% サイズでカウントアップし、自己ベスト更新時は `NEW RECORD!` バッジが跳ねる
- 起動は HTML + CSS 1枚 + JS 8ファイル（合計 100KB 未満、画像デコードなし）。ローディング画面なしで即プレイ可能

## ブラウザ対応

Chrome / Edge / Safari / Firefox の最新版（iOS Safari 含む）。
`prefers-reduced-motion: reduce` の環境では、画面シェイクと各種アニメーションを自動で抑制する。
