// One job: the things that live in the arena — player, enemies, bullets,
// embers, particles and floating score text — and how each one updates.
// All art is drawn from code in render.js; this file only moves things.
import { clamp, dist2, angleTo, range, pick } from './random.js';

export const ARENA = { w: 1280, h: 720, top: 64, bottom: 712, left: 8, right: 1272 };

export const ENEMY_KINDS = {
  moth:    { name: 'Gloom Moth',     hp: 2, speed: 62,  radius: 20, score: 100, color: '#8f7bff', eye: '#ffe9a8' },
  crawler: { name: 'Shade Crawler',  hp: 1, speed: 118, radius: 14, score: 150, color: '#5ee6a8', eye: '#fff3c4' },
  snuffer: { name: 'Wisp Snuffer',   hp: 3, speed: 48,  radius: 18, score: 250, color: '#ff7ad9', eye: '#ffe9a8' },
  matriarch: { name: 'Gloom Matriarch', hp: 90, speed: 34, radius: 52, score: 2000, color: '#c9a0ff', eye: '#ff5d5d' },
};

export function createPlayer() {
  return {
    x: 640, y: 420, vx: 0, vy: 0, radius: 17,
    aim: 0, fireCd: 0, invuln: 0, speed: 300,
    lantern: 1, // 0..1, the keeper's own light radius
    alive: true,
  };
}

export function spawnEnemy(rng, kind, x, y, wave) {
  const base = ENEMY_KINDS[kind];
  const hpBonus = kind === 'matriarch' ? Math.floor(wave / 5) * 20 : Math.floor(wave / 4);
  return {
    kind, name: base.name, x, y,
    vx: 0, vy: 0, hp: base.hp + hpBonus, maxHp: base.hp + hpBonus,
    speed: base.speed * (1 + Math.min(0.5, wave * 0.03)),
    radius: base.radius, score: base.score,
    color: base.color, eye: base.eye,
    flap: rng() * Math.PI * 2, shootCd: range(rng, 1.5, 3),
    touchCd: 0, spawnT: 0, wobble: rng() * Math.PI * 2,
    boss: kind === 'matriarch',
  };
}

export function spawnBullet(x, y, angle, speed = 640) {
  return { x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, radius: 5, life: 0.9, damage: 1 };
}

export function spawnEmber(rng, x, y, value = 25) {
  const a = rng() * Math.PI * 2;
  return { x, y, vx: Math.cos(a) * 60, vy: Math.sin(a) * 60, value, radius: 8, life: 9, bob: rng() * 6 };
}

export function spawnParticles(list, x, y, color, n, speed = 160) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.3 + Math.random() * 0.9);
    list.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
      life: 0.4 + Math.random() * 0.5, maxLife: 0.9,
      size: 2 + Math.random() * 4, color,
    });
  }
}

export function addFloater(list, x, y, text, color = '#ffd67a', size = 18) {
  list.push({ x, y, text, color, size, life: 1.1, maxLife: 1.1 });
}

export function updatePlayer(p, input, dt, audio) {
  const a = input.axis();
  const target = { x: a.x * p.speed, y: a.y * p.speed };
  p.vx += (target.x - p.vx) * Math.min(1, dt * 12);
  p.vy += (target.y - p.vy) * Math.min(1, dt * 12);
  p.x = clamp(p.x + p.vx * dt, ARENA.left + p.radius, ARENA.right - p.radius);
  p.y = clamp(p.y + p.vy * dt, ARENA.top + p.radius, ARENA.bottom - p.radius);
  p.aim = angleTo(p.x, p.y, input.mouse.x, input.mouse.y);
  if (p.fireCd > 0) p.fireCd -= dt;
  if (p.invuln > 0) p.invuln -= dt;
  return p;
}

export function playerShoot(p, bullets, particles, audio) {
  if (p.fireCd > 0) return false;
  p.fireCd = 0.16;
  const spread = (Math.random() - 0.5) * 0.05;
  bullets.push(spawnBullet(p.x + Math.cos(p.aim) * 22, p.y + Math.sin(p.aim) * 22, p.aim + spread));
  spawnParticles(particles, p.x + Math.cos(p.aim) * 26, p.y + Math.sin(p.aim) * 26, '#ffd67a', 2, 90);
  audio.shoot();
  return true;
}

// Enemy steering: each kind hunts differently. Moths drift at the player,
// crawlers zigzag fast, snuffers keep range and shoot, the Matriarch lumbers
// in and bursts radial bolts.
export function updateEnemy(e, g, dt) {
  e.spawnT += dt;
  e.flap += dt * 10;
  e.wobble += dt * 3;
  if (e.touchCd > 0) e.touchCd -= dt;
  const p = g.player;
  const ang = angleTo(e.x, e.y, p.x, p.y);
  const d = Math.sqrt(dist2(e.x, e.y, p.x, p.y));
  let steer = ang, speed = e.speed;
  if (e.kind === 'moth') {
    // Moths are torn: half the time they veer toward the nearest lit brazier.
    const b = nearestBrazier(g, e.x, e.y);
    if (b && b.flame > 5 && Math.sin(e.wobble) > 0.2) {
      steer = angleTo(e.x, e.y, b.x, b.y);
      speed = e.speed * 0.9;
    }
    e.vx = Math.cos(steer + Math.sin(e.wobble) * 0.5) * speed;
    e.vy = Math.sin(steer + Math.sin(e.wobble) * 0.5) * speed;
  } else if (e.kind === 'crawler') {
    const zig = Math.sin(e.wobble * 2.2) * 0.9;
    e.vx = Math.cos(ang + zig) * speed;
    e.vy = Math.sin(ang + zig) * speed;
  } else if (e.kind === 'snuffer') {
    const want = 260;
    const dir = d > want + 30 ? 1 : d < want - 30 ? -1 : 0;
    const strafe = Math.sin(e.wobble * 0.8);
    e.vx = Math.cos(ang) * speed * dir + Math.cos(ang + Math.PI / 2) * strafe * 40;
    e.vy = Math.sin(ang) * speed * dir + Math.sin(ang + Math.PI / 2) * strafe * 40;
    e.shootCd -= dt;
    if (e.shootCd <= 0 && d < 520 && e.spawnT > 0.8) {
      e.shootCd = range(Math.random, 2.2, 3.4);
      g.ebullets.push({
        x: e.x, y: e.y,
        vx: Math.cos(ang) * 210, vy: Math.sin(ang) * 210,
        radius: 7, life: 4,
      });
    }
  } else if (e.kind === 'matriarch') {
    e.vx = Math.cos(ang) * speed;
    e.vy = Math.sin(ang) * speed;
    e.shootCd -= dt;
    if (e.shootCd <= 0 && e.spawnT > 1) {
      e.shootCd = 2.6;
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + e.wobble;
        g.ebullets.push({ x: e.x, y: e.y, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, radius: 8, life: 5 });
      }
      if (g.enemies.length < 14) {
        g.enemies.push(spawnEnemy(Math.random, 'moth', e.x + 70, e.y, g.wave));
        g.enemies.push(spawnEnemy(Math.random, 'moth', e.x - 70, e.y, g.wave));
      }
    }
  }
  e.x += e.vx * dt;
  e.y += e.vy * dt;
  e.x = clamp(e.x, ARENA.left + e.radius, ARENA.right - e.radius);
  e.y = clamp(e.y, ARENA.top + e.radius, ARENA.bottom - e.radius);
}

export function nearestBrazier(g, x, y) {
  let best = null, bd = Infinity;
  for (const b of g.braziers) {
    const d = dist2(x, y, b.x, b.y);
    if (d < bd) { bd = d; best = b; }
  }
  return best;
}

export function damageEnemy(e, dmg, g) {
  e.hp -= dmg;
  if (e.hp <= 0) {
    const mult = g.comboMult;
    const nearBrazier = g.braziers.some((b) => b.flame < 30 && dist2(e.x, e.y, b.x, b.y) < 150 * 150);
    const value = e.score * mult * (nearBrazier ? 2 : 1);
    g.score += value;
    g.kills += 1;
    g.combo = Math.min(40, g.combo + 1);
    g.comboTimer = 3;
    g.comboMult = 1 + Math.floor(g.combo / 5);
    addFloater(g.floaters, e.x, e.y - 10, `+${value}`, nearBrazier ? '#ff9d5c' : '#ffd67a', nearBrazier ? 22 : 18);
    if (nearBrazier) addFloater(g.floaters, e.x, e.y - 34, 'LAST-LIGHT x2', '#ff9d5c', 15);
    spawnParticles(g.particles, e.x, e.y, e.color, e.boss ? 46 : 16, e.boss ? 260 : 170);
    spawnParticles(g.particles, e.x, e.y, '#ffd67a', 8, 120);
    if (e.boss) {
      g.shake = Math.max(g.shake, 14);
      addFloater(g.floaters, 640, 300, 'THE MATRIARCH FALLS!', '#ffe9a8', 30);
    }
    // Embers: the score pickups that keep the loop moving.
    const n = e.boss ? 8 : e.kind === 'snuffer' ? 3 : 2;
    for (let i = 0; i < n; i++) g.embers.push(spawnEmber(Math.random, e.x, e.y));
    return true;
  }
  return false;
}

export function hurtPlayer(g, reason) {
  const p = g.player;
  if (p.invuln > 0 || g.mode !== 'playing') return;
  g.lives -= 1;
  g.combo = 0; g.comboMult = 1; g.comboTimer = 0;
  p.invuln = 2.2;
  g.shake = Math.max(g.shake, 12);
  g.flash = 0.45;
  g.deathReason = reason;
  g.audio.hurt();
  addFloater(g.floaters, p.x, p.y - 30, reason, '#ff6b6b', 20);
  spawnParticles(g.particles, p.x, p.y, '#ff6b6b', 22, 220);
  if (g.lives <= 0) endGame(g, 'Your lantern is spent.');
}

export function endGame(g, why) {
  g.mode = 'over';
  g.overReason = why;
  g.best = Math.max(g.best, g.score);
  try { localStorage.setItem('lanternfall-best', String(g.best)); } catch { /* storage may be blocked */ }
  g.audio.gameOver();
}
