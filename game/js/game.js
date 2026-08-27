/* ============================================================
   FORT BATTLE — 2D バトルロイヤル (建築あり)
   Vanilla JS / Canvas
   ============================================================ */
(() => {
'use strict';

// ---------- Setup ----------
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const miniCanvas = document.getElementById('minimap');
const miniCtx = miniCanvas.getContext('2d');
miniCanvas.width = 160; miniCanvas.height = 160;

let VW = 0, VH = 0;
function resize() {
  VW = canvas.width = window.innerWidth;
  VH = canvas.height = window.innerHeight;
}
window.addEventListener('resize', resize);
resize();

// ---------- Constants ----------
const WORLD = 3200;          // world is WORLD x WORLD
const TILE = 40;             // building grid size
const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => performance.now();

// ---------- Weapon definitions ----------
const WEAPONS = {
  pistol:  { name: 'ピストル', dmg: 22, rate: 320, spread: 0.05, speed: 12, mag: 12, reload: 1100, range: 620, rarity: 'common', auto: false, pellets: 1 },
  ar:      { name: 'アサルト', dmg: 18, rate: 130, spread: 0.06, speed: 15, mag: 30, reload: 1900, range: 780, rarity: 'rare', auto: true, pellets: 1 },
  smg:     { name: 'サブマシンガン', dmg: 13, rate: 75, spread: 0.10, speed: 14, mag: 32, reload: 1600, range: 560, rarity: 'rare', auto: true, pellets: 1 },
  shotgun: { name: 'ショットガン', dmg: 11, rate: 750, spread: 0.22, speed: 13, mag: 6, reload: 2300, range: 360, rarity: 'epic', auto: false, pellets: 7 },
  sniper:  { name: 'スナイパー', dmg: 95, rate: 1400, spread: 0.006, speed: 26, mag: 5, reload: 2600, range: 1400, rarity: 'legendary', auto: false, pellets: 1 },
};
const RARITY_KEYS = { common: 'common', rare: 'rare', epic: 'epic', legendary: 'legendary' };

// ---------- Game State ----------
let state = 'menu';   // menu | playing | over
let player, bots, bullets, walls, loot, particles;
let camera = { x: 0, y: 0 };
let storm, aliveCount, abstractAlive, kills, startTime, lastPhaseChange;
let keys = {}, mouse = { x: 0, y: 0, worldX: 0, worldY: 0, down: false, rdown: false };

// ---------- Storm phases: radius shrinks each phase ----------
const STORM_PHASES = [
  { wait: 20000, shrink: 18000, radius: 1500, dps: 1 },
  { wait: 16000, shrink: 16000, radius: 1000, dps: 2 },
  { wait: 14000, shrink: 14000, radius: 620,  dps: 4 },
  { wait: 12000, shrink: 12000, radius: 340,  dps: 6 },
  { wait: 10000, shrink: 10000, radius: 150,  dps: 8 },
  { wait: 10000, shrink: 10000, radius: 40,   dps: 12 },
];

// ============================================================
//  INIT
// ============================================================
function initGame() {
  bullets = []; walls = []; loot = []; particles = [];
  kills = 0;
  startTime = now();

  // Player spawn near center-ish
  player = {
    x: WORLD / 2 + rand(-200, 200),
    y: WORLD / 2 + rand(-200, 200),
    r: 15, angle: 0, hp: 100, maxHp: 100, shield: 0, maxShield: 100,
    speed: 3.1, materials: 60, alive: true,
    weapons: [ mkGun('pistol') ],
    cur: 0, lastShot: 0, reloadEnd: 0, lastBuild: 0,
    hitFlash: 0,
  };

  // Bots (real AI enemies)
  bots = [];
  const numBots = 16;
  for (let i = 0; i < numBots; i++) {
    let bx, by;
    do { bx = rand(200, WORLD - 200); by = rand(200, WORLD - 200); }
    while (dist(bx, by, player.x, player.y) < 500);
    bots.push(mkBot(bx, by, i));
  }

  // Abstract "players" that die over the match to reach 100 total
  aliveCount = 100;
  abstractAlive = 100 - bots.length - 1; // minus real bots minus player

  // Loot chests + floor guns
  spawnLoot();

  // Storm
  storm = {
    phase: -1,
    cx: rand(WORLD * 0.35, WORLD * 0.65),
    cy: rand(WORLD * 0.35, WORLD * 0.65),
    radius: WORLD,          // current radius
    fromRadius: WORLD, toRadius: WORLD,
    fromX: 0, toX: 0, fromY: 0, toY: 0,
    nextCx: 0, nextCy: 0,
    state: 'wait',          // wait | shrink
    timer: STORM_PHASES[0].wait,
    dps: 0,
  };
  storm.cx = storm.cx; storm.cy = storm.cy;
  advanceStorm(true);

  lastPhaseChange = now();
}

function mkGun(type) {
  const d = WEAPONS[type];
  return { type, ammo: d.mag, reserve: d.mag * 3, ...d };
}

function mkBot(x, y, id) {
  const guns = ['pistol', 'smg', 'ar', 'shotgun'];
  const g = guns[randInt(0, guns.length - 1)];
  return {
    id, x, y, r: 15, angle: rand(0, Math.PI * 2),
    hp: 100, shield: randInt(0, 50), alive: true,
    speed: rand(1.8, 2.6), gun: mkGun(g),
    state: 'wander', target: null,
    wanderT: 0, wx: x, wy: y,
    lastShot: 0, reactT: rand(180, 420),
    hitFlash: 0, buildCooldown: 0,
  };
}

function spawnLoot() {
  const guns = Object.keys(WEAPONS);
  // Weapon loot
  for (let i = 0; i < 40; i++) {
    const t = guns[randInt(0, guns.length - 1)];
    loot.push({ type: 'gun', gun: t, x: rand(120, WORLD - 120), y: rand(120, WORLD - 120), r: 12 });
  }
  // Shield potions
  for (let i = 0; i < 30; i++)
    loot.push({ type: 'shield', amount: randInt(25, 50), x: rand(120, WORLD - 120), y: rand(120, WORLD - 120), r: 11 });
  // Health
  for (let i = 0; i < 24; i++)
    loot.push({ type: 'health', amount: randInt(20, 40), x: rand(120, WORLD - 120), y: rand(120, WORLD - 120), r: 11 });
  // Ammo / materials
  for (let i = 0; i < 40; i++)
    loot.push({ type: 'mats', amount: randInt(30, 60), x: rand(120, WORLD - 120), y: rand(120, WORLD - 120), r: 11 });
  // Natural obstacles (trees/rocks) = walls with high hp
  for (let i = 0; i < 60; i++) {
    walls.push({
      x: Math.round(rand(2, WORLD / TILE - 2)) * TILE,
      y: Math.round(rand(2, WORLD / TILE - 2)) * TILE,
      hp: 200, maxHp: 200, natural: true,
    });
  }
}

// ============================================================
//  STORM
// ============================================================
function advanceStorm(first) {
  storm.phase++;
  if (storm.phase >= STORM_PHASES.length) {
    // final: keep tiny, high dps
    storm.state = 'shrink';
    storm.timer = 99999;
    return;
  }
  const p = STORM_PHASES[storm.phase];
  // set new center inside current safe zone
  const ang = rand(0, Math.PI * 2);
  const maxOff = Math.max(0, storm.radius - p.radius);
  const off = rand(0, maxOff * 0.6);
  storm.nextCx = clamp(storm.cx + Math.cos(ang) * off, p.radius, WORLD - p.radius);
  storm.nextCy = clamp(storm.cy + Math.sin(ang) * off, p.radius, WORLD - p.radius);

  storm.state = 'wait';
  storm.timer = p.wait;
  storm.dps = 0;
  storm.pendingRadius = p.radius;
  storm.pendingDps = p.dps;
  storm.shrinkDur = p.shrink;
}

function updateStorm(dt) {
  storm.timer -= dt;
  if (storm.state === 'wait') {
    if (storm.timer <= 0) {
      // begin shrinking
      storm.state = 'shrink';
      storm.fromRadius = storm.radius;
      storm.toRadius = storm.pendingRadius;
      storm.fromX = storm.cx; storm.fromY = storm.cy;
      storm.toX = storm.nextCx; storm.toY = storm.nextCy;
      storm.timer = storm.shrinkDur;
      storm.shrinkTotal = storm.shrinkDur;
      storm.dps = storm.pendingDps;
    }
  } else if (storm.state === 'shrink') {
    const t = 1 - clamp(storm.timer / storm.shrinkTotal, 0, 1);
    storm.radius = storm.fromRadius + (storm.toRadius - storm.fromRadius) * t;
    storm.cx = storm.fromX + (storm.toX - storm.fromX) * t;
    storm.cy = storm.fromY + (storm.toY - storm.fromY) * t;
    if (storm.timer <= 0) advanceStorm(false);
  }
}

// ============================================================
//  INPUT
// ============================================================
// Map physical key codes -> logical actions (IME / layout independent)
function moveAction(code) {
  if (code === 'KeyW' || code === 'ArrowUp') return 'up';
  if (code === 'KeyS' || code === 'ArrowDown') return 'down';
  if (code === 'KeyA' || code === 'ArrowLeft') return 'left';
  if (code === 'KeyD' || code === 'ArrowRight') return 'right';
  if (code === 'ShiftLeft' || code === 'ShiftRight') return 'dash';
  return null;
}
window.addEventListener('keydown', e => {
  const code = e.code;
  const mv = moveAction(code);
  if (mv) keys[mv] = true;
  if (state !== 'playing') return;
  if (code === 'Space') { e.preventDefault(); tryBuild(); }
  if (code === 'KeyR') reload();
  const m = /^Digit([1-5])$/.exec(code);
  if (m) switchWeapon(+m[1] - 1);
  // prevent arrow keys / space from scrolling the page
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
});
window.addEventListener('keyup', e => {
  const mv = moveAction(e.code);
  if (mv) keys[mv] = false;
});

canvas.addEventListener('mousemove', e => {
  const rect = canvas.getBoundingClientRect();
  mouse.x = e.clientX - rect.left;
  mouse.y = e.clientY - rect.top;
});
canvas.addEventListener('mousedown', e => {
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) { mouse.rdown = true; if (state === 'playing') tryBuild(); }
});
window.addEventListener('mouseup', e => {
  if (e.button === 0) mouse.down = false;
  if (e.button === 2) mouse.rdown = false;
});
canvas.addEventListener('contextmenu', e => e.preventDefault());

// ============================================================
//  PLAYER ACTIONS
// ============================================================
function curGun() { return player.weapons[player.cur]; }

function switchWeapon(i) {
  if (i < player.weapons.length) { player.cur = i; renderInventory(); }
}

function reload() {
  const g = curGun();
  if (!g || g.ammo >= g.mag || g.reserve <= 0 || now() < player.reloadEnd) return;
  player.reloadEnd = now() + g.reload;
  setTimeout(() => {
    if (state !== 'playing') return;
    const need = g.mag - g.ammo;
    const take = Math.min(need, g.reserve);
    g.ammo += take; g.reserve -= take;
    renderInventory();
  }, g.reload);
}

function playerShoot() {
  const g = curGun();
  if (!g) return;
  const t = now();
  if (t < player.reloadEnd) return;
  if (t - player.lastShot < g.rate) return;
  if (g.ammo <= 0) { reload(); return; }
  player.lastShot = t;
  g.ammo--;
  const baseAng = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);
  for (let p = 0; p < g.pellets; p++) {
    const a = baseAng + rand(-g.spread, g.spread);
    bullets.push(mkBullet(player.x, player.y, a, g, 'player'));
  }
  addRecoilParticles(player.x, player.y, baseAng);
  if (g.ammo <= 0) reload();
  renderInventory();
}

function mkBullet(x, y, a, g, owner) {
  return {
    x: x + Math.cos(a) * 18, y: y + Math.sin(a) * 18,
    vx: Math.cos(a) * g.speed, vy: Math.sin(a) * g.speed,
    dmg: g.dmg, owner, life: g.range / g.speed, r: 3,
  };
}

function tryBuild() {
  const t = now();
  if (t - player.lastBuild < 220) return;
  if (player.materials < 10) return;
  // place wall on grid in front of player
  const gx = Math.round((player.x + Math.cos(player.angle) * TILE * 1.1) / TILE) * TILE;
  const gy = Math.round((player.y + Math.sin(player.angle) * TILE * 1.1) / TILE) * TILE;
  if (gx < 0 || gy < 0 || gx > WORLD || gy > WORLD) return;
  if (walls.some(w => w.x === gx && w.y === gy)) return;
  walls.push({ x: gx, y: gy, hp: 100, maxHp: 150, natural: false, built: true, buildAnim: 1 });
  player.materials -= 10;
  player.lastBuild = t;
  updateHUD();
}

// ============================================================
//  UPDATE
// ============================================================
function updatePlayer(dt) {
  let dx = 0, dy = 0;
  if (keys['up']) dy -= 1;
  if (keys['down']) dy += 1;
  if (keys['left']) dx -= 1;
  if (keys['right']) dx += 1;
  const len = Math.hypot(dx, dy) || 1;
  let sp = player.speed * (keys['dash'] ? 1.6 : 1);
  const nx = player.x + (dx / len) * sp * (dt / 16.6);
  const ny = player.y + (dy / len) * sp * (dt / 16.6);
  if (!collidesWall(nx, player.y, player.r)) player.x = clamp(nx, player.r, WORLD - player.r);
  if (!collidesWall(player.x, ny, player.r)) player.y = clamp(ny, player.r, WORLD - player.r);

  player.angle = Math.atan2(mouse.worldY - player.y, mouse.worldX - player.x);

  if (mouse.down) {
    const g = curGun();
    if (g && g.auto) playerShoot();
    else if (g && !g.auto) { if (!player._clickHeld) { playerShoot(); player._clickHeld = true; } }
  } else player._clickHeld = false;

  // Loot pickup
  for (let i = loot.length - 1; i >= 0; i--) {
    const l = loot[i];
    if (dist(l.x, l.y, player.x, player.y) < player.r + l.r + 4) {
      pickupLoot(l);
      loot.splice(i, 1);
    }
  }

  // Storm damage
  if (dist(player.x, player.y, storm.cx, storm.cy) > storm.radius) {
    player.hp -= storm.dps * (dt / 1000);
    document.getElementById('storm-warning').classList.remove('hidden');
    if (player.hp <= 0) killPlayer();
  } else {
    document.getElementById('storm-warning').classList.add('hidden');
  }
  if (player.hitFlash > 0) player.hitFlash -= dt;
}

function pickupLoot(l) {
  if (l.type === 'gun') {
    const existing = player.weapons.find(w => w.type === l.gun);
    if (existing) { existing.reserve += existing.mag * 2; }
    else if (player.weapons.length < 5) { player.weapons.push(mkGun(l.gun)); }
    else { player.weapons[player.cur] = mkGun(l.gun); }
    renderInventory();
    popText(l.x, l.y, WEAPONS[l.gun].name, '#ffcc33');
  } else if (l.type === 'shield') {
    player.shield = clamp(player.shield + l.amount, 0, player.maxShield);
    popText(l.x, l.y, '+' + l.amount + ' シールド', '#3498db');
  } else if (l.type === 'health') {
    player.hp = clamp(player.hp + l.amount, 0, player.maxHp);
    popText(l.x, l.y, '+' + l.amount + ' HP', '#2ecc71');
  } else if (l.type === 'mats') {
    player.materials += l.amount;
    popText(l.x, l.y, '+' + l.amount + ' 資材', '#c49a6c');
  }
  updateHUD();
}

function updateBots(dt) {
  for (const b of bots) {
    if (!b.alive) continue;
    if (b.hitFlash > 0) b.hitFlash -= dt;
    const dPlayer = dist(b.x, b.y, player.x, player.y);
    const seesPlayer = player.alive && dPlayer < 460 && lineClear(b.x, b.y, player.x, player.y);

    if (seesPlayer) { b.state = 'fight'; b.target = player; }
    else if (b.state === 'fight' && dPlayer > 620) b.state = 'wander';

    // Move toward storm center if outside, else behaviour
    const inStorm = dist(b.x, b.y, storm.cx, storm.cy) > storm.radius - 40;

    let mvx = 0, mvy = 0;
    if (inStorm) {
      const a = Math.atan2(storm.cy - b.y, storm.cx - b.x);
      mvx = Math.cos(a); mvy = Math.sin(a);
    } else if (b.state === 'fight') {
      // strafe & keep mid distance
      const a = Math.atan2(player.y - b.y, player.x - b.x);
      b.angle = a;
      if (dPlayer > 260) { mvx = Math.cos(a); mvy = Math.sin(a); }
      else if (dPlayer < 160) { mvx = -Math.cos(a); mvy = -Math.sin(a); }
      else { mvx = Math.cos(a + Math.PI / 2) * (Math.sin(now() / 500 + b.id) > 0 ? 1 : -1); mvy = Math.sin(a + Math.PI / 2) * (Math.sin(now() / 500 + b.id) > 0 ? 1 : -1); }
      botShoot(b, dt);
    } else {
      // wander
      b.wanderT -= dt;
      if (b.wanderT <= 0) {
        b.wx = clamp(b.x + rand(-300, 300), 50, WORLD - 50);
        b.wy = clamp(b.y + rand(-300, 300), 50, WORLD - 50);
        b.wanderT = rand(1500, 3500);
      }
      const a = Math.atan2(b.wy - b.y, b.wx - b.x);
      b.angle = a;
      if (dist(b.x, b.y, b.wx, b.wy) > 20) { mvx = Math.cos(a); mvy = Math.sin(a); }
    }

    const nx = b.x + mvx * b.speed * (dt / 16.6);
    const ny = b.y + mvy * b.speed * (dt / 16.6);
    if (!collidesWall(nx, b.y, b.r)) b.x = clamp(nx, b.r, WORLD - b.r);
    if (!collidesWall(b.x, ny, b.r)) b.y = clamp(ny, b.r, WORLD - b.r);

    // Storm damage on bots
    if (dist(b.x, b.y, storm.cx, storm.cy) > storm.radius) {
      b.hp -= storm.dps * (dt / 1000) * 1.5;
      if (b.hp <= 0) killBot(b, false);
    }
  }
}

function botShoot(b, dt) {
  const g = b.gun;
  const t = now();
  if (t - b.lastShot < g.rate + b.reactT) return;
  b.lastShot = t;
  if (g.ammo <= 0) { g.ammo = g.mag; return; } // instant reload for bots
  g.ammo--;
  const a = Math.atan2(player.y - b.y, player.x - b.x) + rand(-g.spread * 2.2, g.spread * 2.2);
  for (let p = 0; p < g.pellets; p++) {
    const pa = a + rand(-g.spread, g.spread);
    bullets.push(mkBullet(b.x, b.y, pa, g, b));
  }
}

function updateBullets(dt) {
  const step = dt / 16.6;
  for (let i = bullets.length - 1; i >= 0; i--) {
    const bl = bullets[i];
    bl.x += bl.vx * step; bl.y += bl.vy * step;
    bl.life -= step;
    let dead = bl.life <= 0 || bl.x < 0 || bl.y < 0 || bl.x > WORLD || bl.y > WORLD;

    // Wall collision
    if (!dead) {
      for (const w of walls) {
        if (bl.x > w.x - TILE / 2 && bl.x < w.x + TILE / 2 && bl.y > w.y - TILE / 2 && bl.y < w.y + TILE / 2) {
          w.hp -= bl.dmg;
          spawnParticles(bl.x, bl.y, 3, '#caa46a');
          if (w.hp <= 0) {
            spawnParticles(w.x, w.y, 10, w.natural ? '#4a7' : '#caa46a');
            walls.splice(walls.indexOf(w), 1);
          }
          dead = true; break;
        }
      }
    }

    // Hit player
    if (!dead && bl.owner !== 'player' && player.alive && dist(bl.x, bl.y, player.x, player.y) < player.r) {
      damagePlayer(bl.dmg);
      spawnParticles(bl.x, bl.y, 5, '#ff5566');
      dead = true;
    }
    // Hit bots
    if (!dead && bl.owner === 'player') {
      for (const b of bots) {
        if (b.alive && dist(bl.x, bl.y, b.x, b.y) < b.r) {
          damageBot(b, bl.dmg);
          spawnParticles(bl.x, bl.y, 5, '#ffdd55');
          dead = true; break;
        }
      }
    }

    if (dead) bullets.splice(i, 1);
  }
}

function damagePlayer(d) {
  if (player.shield > 0) {
    const absorbed = Math.min(player.shield, d);
    player.shield -= absorbed; d -= absorbed;
  }
  player.hp -= d;
  player.hitFlash = 160;
  updateHUD();
  if (player.hp <= 0) killPlayer();
}

function damageBot(b, d) {
  if (b.shield > 0) { const a = Math.min(b.shield, d); b.shield -= a; d -= a; }
  b.hp -= d; b.hitFlash = 120;
  if (b.hp <= 0) killBot(b, true);
}

function killBot(b, byPlayer) {
  if (!b.alive) return;
  b.alive = false;
  spawnParticles(b.x, b.y, 18, '#ff4466');
  // Drop loot
  loot.push({ type: 'gun', gun: b.gun.type, x: b.x, y: b.y, r: 12 });
  loot.push({ type: 'mats', amount: randInt(30, 50), x: b.x + rand(-20, 20), y: b.y + rand(-20, 20), r: 11 });
  if (Math.random() < 0.5) loot.push({ type: 'shield', amount: 25, x: b.x + rand(-20, 20), y: b.y + rand(-20, 20), r: 11 });
  if (byPlayer) { kills++; popText(b.x, b.y, 'ELIMINATED', '#ff3b5c'); }
  aliveCount--;
  updateHUD();
  checkVictory();
}

function killPlayer() {
  if (!player.alive) return;
  player.alive = false;
  aliveCount--;
  spawnParticles(player.x, player.y, 24, '#ff4466');
  endGame(false);
}

// Abstract players dying over time to drain 100 -> real fight
function drainAbstract(dt) {
  if (abstractAlive <= 0) return;
  // die faster as storm shrinks
  const rate = 0.0009 * (1 + storm.phase * 0.5);
  if (Math.random() < rate * dt) {
    abstractAlive--; aliveCount--;
    updateHUD();
    checkVictory();
  }
}

function checkVictory() {
  if (!player.alive) return;
  const realAlive = bots.filter(b => b.alive).length;
  if (abstractAlive <= 0 && realAlive === 0) {
    aliveCount = 1;
    updateHUD();
    endGame(true);
  }
}

// ============================================================
//  COLLISION / VISION
// ============================================================
function collidesWall(x, y, r) {
  for (const w of walls) {
    const cx = clamp(x, w.x - TILE / 2, w.x + TILE / 2);
    const cy = clamp(y, w.y - TILE / 2, w.y + TILE / 2);
    if (dist(x, y, cx, cy) < r) return true;
  }
  return false;
}

function lineClear(x1, y1, x2, y2) {
  // sample a few points along the line vs walls
  const steps = 12;
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
    for (const w of walls) {
      if (x > w.x - TILE / 2 && x < w.x + TILE / 2 && y > w.y - TILE / 2 && y < w.y + TILE / 2) return false;
    }
  }
  return true;
}

// ============================================================
//  PARTICLES / FX
// ============================================================
function spawnParticles(x, y, n, color) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(1, 5);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(200, 500), max: 500, color, size: rand(2, 4), text: null });
  }
}
function addRecoilParticles(x, y, a) {
  for (let i = 0; i < 3; i++) {
    const sp = rand(3, 7);
    particles.push({ x: x + Math.cos(a) * 20, y: y + Math.sin(a) * 20, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 120, max: 120, color: '#ffcf6b', size: rand(2, 3) });
  }
}
function popText(x, y, text, color) {
  particles.push({ x, y, vx: 0, vy: -0.6, life: 900, max: 900, color, text, size: 14 });
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * (dt / 16.6); p.y += p.vy * (dt / 16.6);
    if (!p.text) { p.vx *= 0.92; p.vy *= 0.92; }
    p.life -= dt;
    if (p.life <= 0) particles.splice(i, 1);
  }
}

// ============================================================
//  RENDER
// ============================================================
function render() {
  // Camera
  camera.x = clamp(player.x - VW / 2, 0, WORLD - VW);
  camera.y = clamp(player.y - VH / 2, 0, WORLD - VH);
  if (WORLD < VW) camera.x = (WORLD - VW) / 2;
  if (WORLD < VH) camera.y = (WORLD - VH) / 2;

  // world -> screen mouse
  mouse.worldX = mouse.x + camera.x;
  mouse.worldY = mouse.y + camera.y;

  ctx.clearRect(0, 0, VW, VH);

  // Ground
  ctx.save();
  ctx.translate(-camera.x, -camera.y);
  drawGround();

  // Loot
  for (const l of loot) drawLoot(l);

  // Walls
  for (const w of walls) drawWall(w);

  // Bots
  for (const b of bots) if (b.alive) drawEntity(b, '#e0554f', false);

  // Bullets
  ctx.fillStyle = '#fff29a';
  for (const bl of bullets) {
    ctx.beginPath();
    ctx.arc(bl.x, bl.y, bl.r, 0, Math.PI * 2);
    ctx.fill();
    // trail
    ctx.strokeStyle = 'rgba(255,240,150,0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bl.x, bl.y); ctx.lineTo(bl.x - bl.vx * 1.5, bl.y - bl.vy * 1.5); ctx.stroke();
  }

  // Player
  if (player.alive) drawEntity(player, '#39b6ff', true);

  // Particles
  drawParticles();

  // Build preview
  drawBuildPreview();

  ctx.restore();

  // Storm overlay (screen space via world coords)
  drawStorm();

  drawMinimap();
}

function drawGround() {
  // grass base
  ctx.fillStyle = '#2f4a2c';
  ctx.fillRect(0, 0, WORLD, WORLD);
  // grid
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  const startX = Math.floor(camera.x / TILE) * TILE;
  const startY = Math.floor(camera.y / TILE) * TILE;
  for (let x = startX; x < camera.x + VW; x += TILE) {
    ctx.beginPath(); ctx.moveTo(x, camera.y); ctx.lineTo(x, camera.y + VH); ctx.stroke();
  }
  for (let y = startY; y < camera.y + VH; y += TILE) {
    ctx.beginPath(); ctx.moveTo(camera.x, y); ctx.lineTo(camera.x + VW, y); ctx.stroke();
  }
  // border
  ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, WORLD, WORLD);
}

function drawWall(w) {
  const s = TILE;
  if (w.natural) {
    // rock/tree
    ctx.fillStyle = '#3a5a34';
    ctx.beginPath(); ctx.arc(w.x, w.y, s / 2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#294420';
    ctx.beginPath(); ctx.arc(w.x, w.y, s / 3, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = '#b07a3c';
    ctx.fillRect(w.x - s / 2, w.y - s / 2, s, s);
    ctx.strokeStyle = '#7a4f22'; ctx.lineWidth = 2;
    ctx.strokeRect(w.x - s / 2, w.y - s / 2, s, s);
    // cross braces
    ctx.beginPath();
    ctx.moveTo(w.x - s / 2, w.y - s / 2); ctx.lineTo(w.x + s / 2, w.y + s / 2);
    ctx.moveTo(w.x + s / 2, w.y - s / 2); ctx.lineTo(w.x - s / 2, w.y + s / 2);
    ctx.stroke();
    // hp bar
    if (w.hp < w.maxHp) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(w.x - s / 2, w.y - s / 2 - 6, s, 4);
      ctx.fillStyle = '#2ecc71'; ctx.fillRect(w.x - s / 2, w.y - s / 2 - 6, s * (w.hp / w.maxHp), 4);
    }
  }
}

function drawEntity(e, color, isPlayer) {
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(e.x, e.y + e.r * 0.8, e.r, e.r * 0.5, 0, 0, Math.PI * 2); ctx.fill();

  // body
  ctx.fillStyle = e.hitFlash > 0 ? '#fff' : color;
  ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 2; ctx.stroke();

  // gun
  ctx.save();
  ctx.translate(e.x, e.y); ctx.rotate(e.angle);
  ctx.fillStyle = '#222';
  ctx.fillRect(e.r - 2, -3, 18, 6);
  ctx.restore();

  // health bar for bots
  if (!isPlayer) {
    const w = 30;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - w / 2, e.y - e.r - 10, w, 4);
    ctx.fillStyle = '#ff4466'; ctx.fillRect(e.x - w / 2, e.y - e.r - 10, w * (e.hp / 100), 4);
    if (e.shield > 0) {
      ctx.fillStyle = '#3498db'; ctx.fillRect(e.x - w / 2, e.y - e.r - 14, w * (e.shield / 100), 3);
    }
  } else {
    // direction pointer
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(e.x + Math.cos(e.angle) * (e.r + 6), e.y + Math.sin(e.angle) * (e.r + 6), 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawLoot(l) {
  let color = '#ffcc33', icon = '';
  if (l.type === 'gun') { color = rarityColor(WEAPONS[l.gun].rarity); icon = '🔫'; }
  else if (l.type === 'shield') { color = '#3498db'; icon = '🛡'; }
  else if (l.type === 'health') { color = '#2ecc71'; icon = '✚'; }
  else if (l.type === 'mats') { color = '#c49a6c'; icon = '🪵'; }

  ctx.save();
  const pulse = 1 + Math.sin(now() / 300 + l.x) * 0.12;
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(l.x, l.y, l.r * pulse, 0, Math.PI * 2); ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.arc(l.x, l.y, l.r * pulse * 0.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function rarityColor(r) {
  return { common: '#cfcfe0', rare: '#3fa9ff', epic: '#b76bff', legendary: '#ffcc33' }[r] || '#ccc';
}

function drawParticles() {
  for (const p of particles) {
    const alpha = clamp(p.life / p.max, 0, 1);
    if (p.text) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.font = 'bold 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(p.text, p.x, p.y);
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
  ctx.textAlign = 'left';
}

function drawBuildPreview() {
  if (player.materials < 10) return;
  const gx = Math.round((player.x + Math.cos(player.angle) * TILE * 1.1) / TILE) * TILE;
  const gy = Math.round((player.y + Math.sin(player.angle) * TILE * 1.1) / TILE) * TILE;
  if (walls.some(w => w.x === gx && w.y === gy)) return;
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#39b6ff';
  ctx.fillRect(gx - TILE / 2, gy - TILE / 2, TILE, TILE);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = '#39b6ff'; ctx.lineWidth = 2;
  ctx.strokeRect(gx - TILE / 2, gy - TILE / 2, TILE, TILE);
}

function drawStorm() {
  // Draw purple fog outside safe circle. We work in screen coords.
  const scx = storm.cx - camera.x, scy = storm.cy - camera.y;
  ctx.save();
  ctx.fillStyle = 'rgba(123,47,247,0.28)';
  ctx.beginPath();
  ctx.rect(0, 0, VW, VH);
  ctx.arc(scx, scy, storm.radius, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  // edge glow
  ctx.strokeStyle = 'rgba(180,120,255,0.9)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(scx, scy, storm.radius, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

function drawMinimap() {
  const s = miniCanvas.width / WORLD;
  miniCtx.fillStyle = '#1a2a18';
  miniCtx.fillRect(0, 0, miniCanvas.width, miniCanvas.height);
  // storm
  miniCtx.strokeStyle = '#b478ff'; miniCtx.lineWidth = 2;
  miniCtx.beginPath(); miniCtx.arc(storm.cx * s, storm.cy * s, storm.radius * s, 0, Math.PI * 2); miniCtx.stroke();
  miniCtx.fillStyle = 'rgba(123,47,247,0.15)';
  miniCtx.beginPath(); miniCtx.arc(storm.cx * s, storm.cy * s, storm.radius * s, 0, Math.PI * 2); miniCtx.fill();
  // next circle
  if (storm.state === 'wait') {
    miniCtx.strokeStyle = 'rgba(255,255,255,0.5)'; miniCtx.setLineDash([3, 3]);
    miniCtx.beginPath(); miniCtx.arc(storm.nextCx * s, storm.nextCy * s, storm.pendingRadius * s, 0, Math.PI * 2); miniCtx.stroke();
    miniCtx.setLineDash([]);
  }
  // bots
  miniCtx.fillStyle = '#ff4466';
  for (const b of bots) if (b.alive) { miniCtx.fillRect(b.x * s - 1.5, b.y * s - 1.5, 3, 3); }
  // player
  miniCtx.fillStyle = '#39b6ff';
  miniCtx.beginPath(); miniCtx.arc(player.x * s, player.y * s, 3, 0, Math.PI * 2); miniCtx.fill();
}

// ============================================================
//  HUD
// ============================================================
function updateHUD() {
  document.getElementById('hp-fill').style.width = clamp(player.hp / player.maxHp * 100, 0, 100) + '%';
  document.getElementById('shield-fill').style.width = clamp(player.shield / player.maxShield * 100, 0, 100) + '%';
  document.getElementById('alive-count').textContent = Math.max(1, aliveCount);
  document.getElementById('kill-count').textContent = kills;
  document.getElementById('mat-count').textContent = player.materials;
  // storm timer
  const secs = Math.ceil(storm.timer / 1000);
  const label = storm.state === 'wait' ? '⏳' : '🌀';
  document.getElementById('storm-timer').textContent = label + Math.max(0, secs);
}

function renderInventory() {
  const inv = document.getElementById('inventory');
  inv.innerHTML = '';
  player.weapons.forEach((w, i) => {
    const div = document.createElement('div');
    div.className = 'slot' + (i === player.cur ? ' active' : '');
    div.innerHTML = `<span class="num">${i + 1}</span>
      <span class="wname rarity-${w.rarity}">${w.name}</span>
      <span class="wammo">${w.ammo}/${w.reserve}</span>`;
    inv.appendChild(div);
  });
}

// ============================================================
//  GAME LOOP
// ============================================================
let lastT = 0;
function loop(t) {
  const dt = Math.min(40, t - lastT || 16);
  lastT = t;
  if (state === 'playing') {
    updateStorm(dt);
    updatePlayer(dt);
    updateBots(dt);
    updateBullets(dt);
    updateParticles(dt);
    drainAbstract(dt);
    render();
    // periodic HUD refresh for timers/ammo
    if (t % 4 < 2) updateHUD();
    updateHUD();
  }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// ============================================================
//  FLOW
// ============================================================
function startGame() {
  initGame();
  state = 'playing';
  document.getElementById('start-screen').classList.add('hidden');
  document.getElementById('end-screen').classList.add('hidden');
  document.getElementById('hud').classList.remove('hidden');
  renderInventory();
  updateHUD();
}

function endGame(victory) {
  state = 'over';
  const place = Math.max(1, aliveCount);
  const survived = Math.floor((now() - startTime) / 1000);
  const mm = Math.floor(survived / 60), ss = String(survived % 60).padStart(2, '0');

  const title = document.getElementById('end-title');
  const sub = document.getElementById('end-sub');
  if (victory) {
    title.textContent = 'VICTORY ROYALE';
    title.classList.remove('defeat');
    sub.textContent = '🏆 君こそが最後の1人だ！';
  } else {
    title.textContent = 'ELIMINATED';
    title.classList.add('defeat');
    sub.textContent = `#${place} でやられた…もう一度挑戦しよう`;
  }
  document.getElementById('end-kills').textContent = kills;
  document.getElementById('end-place').textContent = '#' + place;
  document.getElementById('end-time').textContent = `${mm}:${ss}`;

  setTimeout(() => {
    document.getElementById('hud').classList.add('hidden');
    document.getElementById('end-screen').classList.remove('hidden');
  }, victory ? 400 : 900);
}

document.getElementById('start-btn').addEventListener('click', startGame);
document.getElementById('restart-btn').addEventListener('click', startGame);

})();
