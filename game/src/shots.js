// One job: staged screenshot states. Every staged state is built with the
// same spawn functions live play uses, and the render loop keeps running, so
// each screenshot is a real render of the game's own code — never a mock.
// The game reads ?shot=<name>&seed=<n>; main.js calls stageShot before the
// first frame. All four shots are gameplay (never the title screen).
import { spawnEnemy, spawnEmber, spawnParticles, addFloater } from './entities.js';
import { range } from './random.js';

// Staged floaters must still be on screen when the shutter lands (~2.6 s
// after load), so give them a long life instead of the live game's 1.1 s.
function holdFloaters(g) {
  for (const f of g.floaters) { f.life = 3.5; f.maxLife = 3.5; }
}

function base(g, { score, lives, wave, combo, comboMult }) {
  g.mode = 'playing';
  g.score = score; g.lives = lives; g.wave = wave;
  g.combo = combo; g.comboMult = comboMult; g.comboTimer = 3;
  g.waveState = 'fighting';
  g.spawnQueue = [];
  g.enemies = []; g.bullets = []; g.ebullets = []; g.embers = [];
  g.particles = []; g.floaters = [];
  g.player.x = 640; g.player.y = 430;
  g.player.aim = -0.5;
  g.player.invuln = 0;
  g.boss = null;
  g.banner = null; g.bannerT = 0;
}

function placeMoths(g, positions) {
  for (const [x, y, kind] of positions) {
    const e = spawnEnemy(g.rng, kind, x, y, g.wave);
    e.flap = g.rng() * 6;
    g.enemies.push(e);
    if (e.boss) g.boss = e;
  }
}

function scatterEmbers(g, n, cx, cy) {
  for (let i = 0; i < n; i++) {
    const m = spawnEmber(g.rng, cx + range(g.rng, -160, 160), cy + range(g.rng, -120, 120));
    m.vx = range(g.rng, -30, 30); m.vy = range(g.rng, -30, 30);
    g.embers.push(m);
  }
}

function fireBurst(g, n, angle, spread) {
  for (let i = 0; i < n; i++) {
    const a = angle + (i - (n - 1) / 2) * spread;
    g.bullets.push({
      x: g.player.x + Math.cos(a) * 40, y: g.player.y + Math.sin(a) * 40,
      vx: Math.cos(a) * 640, vy: Math.sin(a) * 640, radius: 5, life: 0.9, damage: 1,
    });
  }
}

export function stageShot(g, name) {
  if (name === 'cover') {
    // Wave 6, the Matriarch is in, the arena is full, combo is hot.
    base(g, { score: 12480, lives: 2, wave: 6, combo: 27, comboMult: 6 });
    g.boss = null;
    g.braziers[0].flame = 82; g.braziers[1].flame = 22; g.braziers[2].flame = 64;
    g.braziers.forEach((b) => { b.lit = b.flame > 0; });
    placeMoths(g, [
      [760, 250, 'matriarch'],
      [420, 240, 'moth'], [520, 190, 'moth'], [880, 300, 'moth'], [980, 220, 'moth'],
      [300, 380, 'crawler'], [1020, 420, 'crawler'], [430, 520, 'crawler'],
      [350, 300, 'snuffer'], [940, 500, 'snuffer'],
      [600, 180, 'moth'], [700, 560, 'moth'], [240, 500, 'moth'],
    ]);
    scatterEmbers(g, 7, 640, 430);
    fireBurst(g, 3, -0.5, 0.12);
    spawnParticles(g.particles, 760, 250, '#c9a0ff', 18, 200);
    spawnParticles(g.particles, 520, 190, '#8f7bff', 10, 150);
    addFloater(g.floaters, 520, 170, '+200', '#ffd67a', 20);
    addFloater(g.floaters, 700, 540, '+150', '#ffd67a', 16);
    addFloater(g.floaters, 1130, 540, 'LAST-LIGHT x2', '#ff9d5c', 15);
    g.banner = 'WAVE 6 — THE GLOOM MATRIARCH AWAKENS';
    g.bannerT = 5;
    holdFloaters(g);
    return true;
  }
  if (name === 'ember') {
    // Wave 3: the Keeper rekindles the West Brazier while moths close in.
    base(g, { score: 4860, lives: 3, wave: 3, combo: 11, comboMult: 3 });
    g.player.x = 210; g.player.y = 540;
    g.player.aim = 0.35;
    g.braziers[0].flame = 24; g.braziers[1].flame = 71; g.braziers[2].flame = 88;
    g.braziers.forEach((b) => { b.lit = b.flame > 0; });
    placeMoths(g, [
      [330, 430, 'moth'], [420, 620, 'moth'], [300, 300, 'crawler'],
      [520, 480, 'moth'], [700, 600, 'crawler'], [900, 350, 'moth'],
    ]);
    scatterEmbers(g, 9, 210, 540);
    fireBurst(g, 2, 0.35, 0.1);
    spawnParticles(g.particles, 150, 590, '#ffb347', 14, 90);
    addFloater(g.floaters, 150, 520, 'BRAZIER REKINDLED!', '#ffb347', 20);
    addFloater(g.floaters, 150, 496, '+50', '#ffd67a', 16);
    holdFloaters(g);
    return true;
  }
  if (name === 'swarm') {
    // Wave 4: a dense swarm closes on the Keeper from every side.
    base(g, { score: 7320, lives: 2, wave: 4, combo: 19, comboMult: 4 });
    g.braziers[0].flame = 58; g.braziers[1].flame = 64; g.braziers[2].flame = 47;
    g.braziers.forEach((b) => { b.lit = b.flame > 0; });
    placeMoths(g, [
      [420, 220, 'moth'], [560, 180, 'moth'], [720, 200, 'moth'], [860, 240, 'moth'],
      [380, 420, 'crawler'], [900, 430, 'crawler'], [480, 580, 'crawler'], [820, 580, 'crawler'],
      [330, 330, 'moth'], [950, 330, 'moth'], [830, 170, 'snuffer'],
      [280, 560, 'moth'], [1000, 560, 'moth'], [560, 500, 'moth'], [730, 500, 'moth'],
    ]);
    scatterEmbers(g, 5, 640, 430);
    fireBurst(g, 5, -1.2, 0.22);
    spawnParticles(g.particles, 560, 180, '#8f7bff', 10, 150);
    spawnParticles(g.particles, 860, 240, '#5ee6a8', 8, 150);
    addFloater(g.floaters, 560, 160, '+100', '#ffd67a', 18);
    addFloater(g.floaters, 860, 220, '+150', '#ffd67a', 18);
    holdFloaters(g);
    return true;
  }
  if (name === 'over') {
    // Game over: the final score is the whole point of the frame.
    g.mode = 'over';
    g.score = 18340; g.wave = 7; g.kills = 96; g.lives = 0;
    g.best = 18340;
    g.stats = { shots: 412, hits: 289 };
    g.overReason = 'The last brazier went dark.';
    g.braziers[0].flame = 0; g.braziers[1].flame = 0; g.braziers[2].flame = 0;
    g.braziers.forEach((b) => { b.lit = false; });
    g.enemies = []; g.bullets = []; g.ebullets = []; g.embers = [];
    g.player.x = 640; g.player.y = 430;
    return true;
  }
  return false;
}
