/* ドパ2048 — 盤面ロジック（DOM/Canvas に一切依存しない純ロジック）
 *
 * タイルの種類:
 *   'num'   … 通常の数字タイル。同じ値どうしで合体して倍になる。
 *   'block' … お邪魔タイル（×）。盤面と一緒に滑るが、何とも合体しない。
 *             タイル上の残り手数が 0 になると自壊する。
 *             さらに BIG_MERGE 以上の合体が起きた手番では、盤上の × を全部粉砕する。
 */
(function (D) {
  'use strict';

  var SIZE = 4;
  var WIN_VALUE = 2048;
  var BIG_MERGE = 128;      /* これ以上の合体で × を一掃 */
  var BLOCK_LIFE = 8;       /* × の寿命（手数） */
  var SHATTER_BONUS = 50;   /* × 1 枚粉砕あたりの加点 */

  var VECT = {
    up:    { dr: -1, dc: 0 },
    down:  { dr: 1,  dc: 0 },
    left:  { dr: 0,  dc: -1 },
    right: { dr: 0,  dc: 1 }
  };
  var DIRS = ['up', 'down', 'left', 'right'];

  function createState(opts) {
    var seedText = opts.seedText;
    return {
      size: SIZE,
      tiles: [],
      ghosts: [],          /* 合体で消えたタイル。アニメ中だけ描く */
      nextId: 1,
      score: 0,
      moves: 0,
      timeouts: 0,         /* 時間切れ回数 */
      shattered: 0,        /* 粉砕した × の枚数 */
      blocksSpawned: 0,
      maxTile: 0,
      over: false,
      won: false,
      seedText: seedText,
      obstacles: !!opts.obstacles,
      obstacleInterval: opts.obstacleInterval || 6,
      movesSinceBlock: 0,
      spawnRng: D.rng.makeStream(seedText, 'spawn'),
      chaosRng: D.rng.makeStream(seedText, 'chaos')
    };
  }

  function at(state, r, c) {
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      if (t.r === r && t.c === c) return t;
    }
    return null;
  }

  function emptyCells(state) {
    var grid = {}, out = [];
    for (var i = 0; i < state.tiles.length; i++) grid[state.tiles[i].r * SIZE + state.tiles[i].c] = 1;
    for (var r = 0; r < SIZE; r++) {
      for (var c = 0; c < SIZE; c++) if (!grid[r * SIZE + c]) out.push({ r: r, c: c });
    }
    return out;
  }

  function addTile(state, r, c, v, kind) {
    var t = {
      id: state.nextId++,
      r: r, c: c,
      fromR: r, fromC: c,
      v: v,
      kind: kind || 'num',
      life: kind === 'block' ? BLOCK_LIFE : 0,
      spawned: true,
      merged: false
    };
    state.tiles.push(t);
    if (t.kind === 'num' && v > state.maxTile) state.maxTile = v;
    return t;
  }

  /* 数字タイルを 1 枚。9 割が 2、1 割が 4（本家準拠）。spawnRng だけを消費する。 */
  function spawnNumber(state) {
    var cells = emptyCells(state);
    if (!cells.length) return null;
    var v = state.spawnRng.next() < 0.9 ? 2 : 4;
    var cell = cells[state.spawnRng.int(cells.length)];
    return addTile(state, cell.r, cell.c, v, 'num');
  }

  function spawnBlock(state) {
    var cells = emptyCells(state);
    if (!cells.length) return null;
    var cell = cells[state.spawnRng.int(cells.length)];
    state.blocksSpawned++;
    return addTile(state, cell.r, cell.c, 0, 'block');
  }

  function start(state) {
    spawnNumber(state);
    spawnNumber(state);
    return state;
  }

  /* 指定方向のライン走査順を作る。手前（進行方向の壁側）から並べる。 */
  function lines(dir) {
    var out = [], i, j, line;
    for (i = 0; i < SIZE; i++) {
      line = [];
      for (j = 0; j < SIZE; j++) {
        if (dir === 'left')  line.push({ r: i, c: j });
        if (dir === 'right') line.push({ r: i, c: SIZE - 1 - j });
        if (dir === 'up')    line.push({ r: j, c: i });
        if (dir === 'down')  line.push({ r: SIZE - 1 - j, c: i });
      }
      out.push(line);
    }
    return out;
  }

  /* 実際に盤面が動くかどうかだけを判定（副作用なし） */
  function canMove(state, dir) {
    var grid = buildGrid(state);
    var ls = lines(dir), li, k;
    for (li = 0; li < ls.length; li++) {
      var line = ls[li];
      var seen = 0, prev = null;
      for (k = 0; k < line.length; k++) {
        var t = grid[line[k].r * SIZE + line[k].c];
        if (!t) continue;
        if (seen !== k) return true;                 /* 前に詰められる = 動く */
        if (prev && prev.kind === 'num' && t.kind === 'num' && prev.v === t.v) return true;
        prev = t;
        seen++;
      }
    }
    return false;
  }

  function anyMove(state) {
    for (var i = 0; i < DIRS.length; i++) if (canMove(state, DIRS[i])) return true;
    return false;
  }

  function validDirs(state) {
    var out = [];
    for (var i = 0; i < DIRS.length; i++) if (canMove(state, DIRS[i])) out.push(DIRS[i]);
    return out;
  }

  function buildGrid(state) {
    var grid = {};
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      grid[t.r * SIZE + t.c] = t;
    }
    return grid;
  }

  /* 1 手進める。動かなかった場合は { moved:false } を返し、状態は変えない。 */
  function move(state, dir, meta) {
    if (state.over) return { moved: false };
    if (!canMove(state, dir)) return { moved: false };

    var grid = buildGrid(state);
    var result = {
      moved: true,
      dir: dir,
      gained: 0,
      merges: [],        /* {r,c,value} 合体が起きた位置 */
      shattered: [],     /* {r,c} 粉砕された × の位置 */
      spawned: null,
      block: null,
      auto: !!(meta && meta.auto),
      bigMerge: false,
      combo: 0
    };

    var i, t;
    for (i = 0; i < state.tiles.length; i++) {
      t = state.tiles[i];
      t.fromR = t.r; t.fromC = t.c;
      t.merged = false;
      t.spawned = false;
    }
    state.ghosts = [];

    var ls = lines(dir);
    var removed = {};

    for (var li = 0; li < ls.length; li++) {
      var line = ls[li];
      var target = 0;
      var prev = null;

      for (var k = 0; k < line.length; k++) {
        var cur = grid[line[k].r * SIZE + line[k].c];
        if (!cur) continue;

        var mergeable = prev &&
          prev.kind === 'num' && cur.kind === 'num' &&
          prev.v === cur.v && !prev.merged;

        if (mergeable) {
          /* cur を prev に吸収させる。prev の位置は動かさない。 */
          prev.v *= 2;
          prev.merged = true;
          result.gained += prev.v;
          result.combo++;
          result.merges.push({ r: prev.r, c: prev.c, value: prev.v });
          if (prev.v >= BIG_MERGE) result.bigMerge = true;
          if (prev.v > state.maxTile) state.maxTile = prev.v;
          if (prev.v >= WIN_VALUE) state.won = true;

          cur.r = prev.r; cur.c = prev.c;   /* 吸収先まで滑ってから消える */
          removed[cur.id] = true;
          state.ghosts.push(cur);
          /* prev は使い切ったので、次のタイルとは合体させない */
        } else {
          var dst = line[target];
          cur.r = dst.r; cur.c = dst.c;
          target++;
          prev = cur;
        }
      }
    }

    state.tiles = state.tiles.filter(function (x) { return !removed[x.id]; });
    state.score += result.gained;
    state.moves++;

    /* --- お邪魔タイルの寿命処理 --- */
    var survivors = [];
    for (i = 0; i < state.tiles.length; i++) {
      t = state.tiles[i];
      if (t.kind !== 'block') { survivors.push(t); continue; }
      if (result.bigMerge) {
        /* デカい合体でまとめて粉砕 */
        result.shattered.push({ r: t.r, c: t.c });
        continue;
      }
      t.life--;
      if (t.life <= 0) {
        result.shattered.push({ r: t.r, c: t.c });
        continue;
      }
      survivors.push(t);
    }
    if (result.shattered.length) {
      state.shattered += result.shattered.length;
      var bonus = result.shattered.length * SHATTER_BONUS;
      state.score += bonus;
      result.gained += bonus;
    }
    state.tiles = survivors;

    /* --- 補充 --- */
    result.spawned = spawnNumber(state);

    if (state.obstacles) {
      state.movesSinceBlock++;
      if (state.movesSinceBlock >= state.obstacleInterval) {
        state.movesSinceBlock = 0;
        result.block = spawnBlock(state);
      }
    }

    if (result.auto) state.timeouts++;

    if (!anyMove(state)) state.over = true;
    return result;
  }

  /* 時間切れ時の自動スライド。必ず「実際に動く方向」から選ぶので空振りしない。 */
  function autoMove(state) {
    var dirs = validDirs(state);
    if (!dirs.length) { state.over = true; return { moved: false, dir: null }; }
    var dir = dirs[state.chaosRng.int(dirs.length)];
    return move(state, dir, { auto: true });
  }

  D.board = {
    SIZE: SIZE,
    WIN_VALUE: WIN_VALUE,
    BIG_MERGE: BIG_MERGE,
    BLOCK_LIFE: BLOCK_LIFE,
    DIRS: DIRS,
    VECT: VECT,
    createState: createState,
    start: start,
    move: move,
    autoMove: autoMove,
    canMove: canMove,
    anyMove: anyMove,
    validDirs: validDirs,
    emptyCells: emptyCells,
    at: at
  };
})(window.D2048 = window.D2048 || {});
