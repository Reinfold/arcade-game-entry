// One job: the game itself — state, waves, braziers, collisions, scoring.
// Lanternfall: you are the Keeper of the Last Light. Three braziers hold back
// the dark. Gloom Moths, Shade Crawlers and Wisp Snuffers come to snuff them.
// Keep the braziers lit, keep your lanterns (lives), survive the waves.
import { makeRng, clamp, dist2, range, pick } from './random.js';
import {
  ARENA, createPlayer, spawnEnemy, playerShoot, updatePlayer, updateEnemy,
  damageEnemy, hurtPlayer, endGame, spawnParticles, addFloater, spawnEmber,
} from './entities.js';

export const BRAZIER_SPOTS = [
  { x: 150, y: 600, name: 'West Brazier' },
  { x: 1130, y: 600, name: 'East Brazier' },
  { x: 640, y: 130, name: 'North Brazier' },
];

export function createGame(seed = 20261202) {
  const rng = makeRng(seed);
  let best = 0;
  try { best = Number(localStorage.getItem('lanternfall-best') || 0) || 0; } catch { best = 0; }
  const g = {
    rng,
    mode: 'title', // title | playing | paused | over
    time: 0,
    score: 0, best,
    lives: 3,
    wave: 0,
    kills: 0,
    combo: 0, comboTimer: 0, comboMult: 1,
    player: createPlayer(),
    enemies: [], bullets: [], ebullets: [], embers: [],
    particles: [], floaters: [],
    braziers: BRAZIER_SPOTS.map((b) => ({ ...b, flame: 100, lit: true, flicker: rng() * 6 })),
    boss: null,
    spawnQueue: [], spawnTimer: 0, waveState: 'idle', // idle | spawning | fighting | clear
    waveClearT: 0, banner: null, bannerT: 0,
    shake: 0, flash: 0,
    deathReason: '', overReason: '',
    audio: null, // set by main.js
    stats: { shots: 0, hits: 0 },
    muted: false,
  };
  return g;
}

export function startGame(g) {
  g.mode = 'playing';
  g.score = 0; g.lives = 3; g.wave = 0; g.kills = 0;
  g.combo = 0; g.comboTimer = 0; g.comboMult = 1;
  g.player = createPlayer();
  g.enemies = []; g.bullets = []; g.ebullets = []; g.embers = [];
  g.particles = []; g.floaters = [];
  g.braziers = BRAZIER_SPOTS.map((b) => ({ ...b, flame: 100, lit: true, flicker: g.rng() * 6 }));
  g.boss = null;
  g.shake = 0; g.flash = 0; g.deathReason = ''; g.overReason = '';
  g.stats = { shots: 0, hits: 0 };
  nextWave(g);
}

function buildWave(g, wave) {
  // Escalating, readable patterns: moths always, crawlers from wave 2,
  // snuffers from wave 3, the Matriarch every 5th wave.
  const q = [];
  const moths = 4 + wave * 2;
  const crawlers = wave >= 2 ? 1 + wave : 0;
  const snuffers = wave >= 3 ? Math.floor(wave / 2) : 0;
  for (let i = 0; i < moths; i++) q.push('moth');
  for (let i = 0; i < crawlers; i++) q.push('crawler');
  for (let i = 0; i < snuffers; i++) q.push('snuffer');
  // Shuffle with the seeded rng so waves read as patterns, not clumps.
  for (let i = q.length - 1; i > 0; i--) {
    const j = Math.floor(g.rng() * (i + 1));
    [q[i], q[j]] = [q[j], q[i]];
  }
  if (wave % 5 === 0) q.unshift('matriarch');
  return q;
}

export function nextWave(g) {
  g.wave += 1;
  g.spawnQueue = buildWave(g, g.wave);
  g.spawnTimer = 0.4;
  g.waveState = 'spawning';
  g.banner = g.wave % 5 === 0
    ? `WAVE ${g.wave} — THE GLOOM MATRIARCH AWAKENS`
    : `WAVE ${g.wave}`;
  g.bannerT = 2.2;
  g.audio?.waveHorn();
  if (g.wave % 5 === 0) g.audio?.bossRoar();
}

function spawnEdge(g, kind) {
  const r = g.rng;
  const side = Math.floor(r() * 4);
  let x, y;
  if (side === 0) { x = range(r, 40, 1240); y = ARENA.top + 20; }
  else if (side === 1) { x = range(r, 40, 1240); y = ARENA.bottom - 20; }
  else if (side === 2) { x = ARENA.left + 20; y = range(r, 90, 690); }
  else { x = ARENA.right - 20; y = range(r, 90, 690); }
  const e = spawnEnemy(r, kind, x, y, g.wave);
  g.enemies.push(e);
  if (e.boss) g.boss = e;
  spawnParticles(g.particles, x, y, '#8f7bff', 10, 120);
}

export function update(g, input, dt) {
  g.time += dt;
  // Staged screenshot mode: the game runs in slow motion and cannot hurt the
  // Keeper or snuff a brazier, so the composed state survives to the shutter.
  // The render loop, spawn functions and renderer are the live ones.
  const sdt = g.shotMode ? dt * 0.25 : dt;
  if (g.bannerT > 0) g.bannerT -= dt;
  if (g.shake > 0) g.shake = Math.max(0, g.shake - dt * 30);
  if (g.flash > 0) g.flash = Math.max(0, g.flash - dt * 1.4);
  if (g.comboTimer > 0) {
    g.comboTimer -= sdt;
    if (g.comboTimer <= 0) { g.combo = 0; g.comboMult = 1; }
  }
  updateParticles(g, dt);
  updateFloaters(g, dt);

  if (g.mode !== 'playing') return;

  // --- player ---
  updatePlayer(g.player, input, sdt, g.audio);
  if (input.firing()) {
    if (playerShoot(g.player, g.bullets, g.particles, g.audio)) g.stats.shots += 1;
  }

  // --- braziers: drain, rekindle, snuff ---
  for (const b of g.braziers) {
    b.flicker += sdt * 7;
    b.flame = clamp(b.flame - sdt * 0.55, 0, 100);
    const pd = dist2(g.player.x, g.player.y, b.x, b.y);
    if (pd < 110 * 110 && b.flame < 100) {
      const before = b.flame;
      b.flame = clamp(b.flame + sdt * 22, 0, 100);
      if (before < 30 && b.flame >= 30) {
        addFloater(g.floaters, b.x, b.y - 46, 'BRAZIER REKINDLED!', '#ffb347', 20);
        g.audio?.rekindle();
        g.score += 50;
        addFloater(g.floaters, b.x, b.y - 70, '+50', '#ffd67a', 16);
      }
      if (Math.random() < sdt * 6) {
        spawnParticles(g.particles, b.x + (Math.random() - 0.5) * 30, b.y - 14, '#ffb347', 1, 60);
      }
    }
    const wasLit = b.lit;
    b.lit = b.flame > 0;
    if (wasLit && !b.lit) {
      g.audio?.brazierOut();
      addFloater(g.floaters, b.x, b.y - 46, `${b.name.toUpperCase()} IS DARK!`, '#ff6b6b', 19);
      g.shake = Math.max(g.shake, 8);
    }
  }
  // All braziers dark: the light dies.
  if (g.braziers.every((b) => !b.lit)) {
    endGame(g, 'The last brazier went dark.');
    return;
  }

  // --- waves ---
  if (g.waveState === 'spawning') {
    g.spawnTimer -= sdt;
    if (g.spawnTimer <= 0 && g.spawnQueue.length > 0) {
      spawnEdge(g, g.spawnQueue.shift());
      g.spawnTimer = g.spawnQueue.length > 8 ? 0.35 : 0.6;
    }
    if (g.spawnQueue.length === 0) g.waveState = 'fighting';
  } else if (g.waveState === 'fighting' && g.enemies.length === 0) {
    g.waveState = 'clear';
    g.waveClearT = 2.4;
    const bonus = 100 * g.wave;
    g.score += bonus;
    g.braziers.forEach((b) => { b.flame = clamp(b.flame + 25, 0, 100); b.lit = b.flame > 0; });
    addFloater(g.floaters, 640, 330, `WAVE ${g.wave} CLEAR  +${bonus}`, '#ffe9a8', 26);
    g.audio?.waveClear();
  } else if (g.waveState === 'clear') {
    g.waveClearT -= sdt;
    if (g.waveClearT <= 0) nextWave(g);
  }

  // --- enemies ---
  for (const e of g.enemies) updateEnemy(e, g, sdt);
  // Moths touching a brazier snuff it fast. (Not while staging a screenshot.)
  if (!g.shotMode) {
    for (const e of g.enemies) {
      for (const b of g.braziers) {
        if (b.lit && dist2(e.x, e.y, b.x, b.y) < (e.radius + 26) * (e.radius + 26)) {
          b.flame = clamp(b.flame - sdt * 26, 0, 100);
          if (Math.random() < sdt * 8) spawnParticles(g.particles, b.x, b.y - 10, '#8f7bff', 1, 70);
        }
      }
    }
  }

  // --- bullets ---
  for (const b of g.bullets) {
    b.x += b.vx * sdt; b.y += b.vy * sdt; b.life -= sdt;
  }
  g.bullets = g.bullets.filter((b) => b.life > 0 && b.x > 0 && b.x < 1280 && b.y > ARENA.top && b.y < 720);
  for (const b of g.ebullets) {
    b.x += b.vx * sdt; b.y += b.vy * sdt; b.life -= sdt;
  }
  g.ebullets = g.ebullets.filter((b) => b.life > 0 && b.x > 0 && b.x < 1280 && b.y > ARENA.top && b.y < 720);

  // Bullet vs enemy.
  for (const b of g.bullets) {
    for (const e of g.enemies) {
      if (e.hp > 0 && dist2(b.x, b.y, e.x, e.y) < (e.radius + b.radius) * (e.radius + b.radius)) {
        b.life = 0;
        g.stats.hits += 1;
        g.audio?.hit();
        spawnParticles(g.particles, b.x, b.y, '#ffe9a8', 4, 130);
        if (damageEnemy(e, b.damage, g)) g.audio?.kill();
        break;
      }
    }
  }
  g.enemies = g.enemies.filter((e) => {
    if (e.hp <= 0) { if (e.boss) g.boss = null; return false; }
    return true;
  });

  // Enemy vs player. (Not while staging a screenshot: the Keeper stands
  // in the composed frame and the game must not hit them mid-photo.)
  const p = g.player;
  if (!g.shotMode) {
    for (const e of g.enemies) {
      if (dist2(e.x, e.y, p.x, p.y) < (e.radius + p.radius - 4) * (e.radius + p.radius - 4)) {
        hurtPlayer(g, `A ${e.name} struck you!`);
        // Knock the enemy back so one touch is one hit, and the reason is clear.
        const a = Math.atan2(e.y - p.y, e.x - p.x);
        e.x += Math.cos(a) * 46; e.y += Math.sin(a) * 46;
        if (g.mode !== 'playing') return;
      }
    }
    // Enemy bullets vs player.
    for (const b of g.ebullets) {
      if (dist2(b.x, b.y, p.x, p.y) < (b.radius + p.radius - 2) * (b.radius + p.radius - 2)) {
        b.life = 0;
        hurtPlayer(g, 'A dark bolt found you!');
        if (g.mode !== 'playing') return;
      }
    }
  }

  // --- embers: drift, magnet toward the player, collect ---
  for (const m of g.embers) {
    m.life -= sdt;
    const d2 = dist2(m.x, m.y, p.x, p.y);
    if (d2 < 130 * 130) {
      const a = Math.atan2(p.y - m.y, p.x - m.x);
      m.vx += Math.cos(a) * 500 * sdt; m.vy += Math.sin(a) * 500 * sdt;
    }
    m.vx *= (1 - sdt * 1.5); m.vy *= (1 - sdt * 1.5);
    m.x += m.vx * sdt; m.y += m.vy * sdt;
    m.bob += sdt * 4;
    if (d2 < (p.radius + m.radius + 6) * (p.radius + m.radius + 6)) {
      m.life = 0;
      g.score += m.value * g.comboMult;
      addFloater(g.floaters, m.x, m.y - 12, `+${m.value * g.comboMult}`, '#ff9d5c', 14);
      g.audio?.pickup();
      spawnParticles(g.particles, m.x, m.y, '#ff9d5c', 4, 100);
    }
  }
  g.embers = g.embers.filter((m) => m.life > 0);
}

function updateParticles(g, dt) {
  for (const pt of g.particles) {
    pt.x += pt.vx * dt; pt.y += pt.vy * dt;
    pt.vx *= (1 - dt * 2); pt.vy *= (1 - dt * 2);
    pt.life -= dt;
  }
  g.particles = g.particles.filter((pt) => pt.life > 0);
  if (g.particles.length > 420) g.particles.splice(0, g.particles.length - 420);
}

function updateFloaters(g, dt) {
  for (const f of g.floaters) { f.y -= 34 * dt; f.life -= dt; }
  g.floaters = g.floaters.filter((f) => f.life > 0);
}
