// Boot + game loop + screen flow. One job: wire input, audio, world and
// render together, and run the frame loop at the display's refresh rate.
import { createGame, startGame, update } from './world.js';
import { render } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 20261202) || 20261202;

const g = createGame(seed);
g.audio = createAudio();
const input = createInput(canvas);

// Exposed for automated play-tests: window.__game lets a test drive and
// inspect the live game without touching its code.
window.__game = g;
window.__errors = [];
window.addEventListener('error', (e) => window.__errors.push(String(e.message || e.error)));

let last = performance.now();
let shotStaged = false;

if (params.get('shot')) {
  shotStaged = stageShot(g, params.get('shot'));
  if (shotStaged) {
    // A staged shot is a live game: let it breathe a moment (particles,
    // flicker, drift) before the screenshot lands.
    g.shotMode = true;
    document.getElementById('hint').style.display = 'none';
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
  last = now;

  // Screen flow keys — instant restarts, same-frame controls.
  if (input.consume('enter')) {
    g.audio.unlock();
    if (g.mode === 'title' || g.mode === 'over') startGame(g);
  }
  if (input.consume('r')) {
    g.audio.unlock();
    if (g.mode === 'over' || g.mode === 'playing' || g.mode === 'paused') startGame(g);
  }
  if (input.consume('p')) {
    if (g.mode === 'playing') g.mode = 'paused';
    else if (g.mode === 'paused') g.mode = 'playing';
  }
  if (input.consume('m')) g.muted = g.audio.toggleMute();
  if (input.consume('escape') && g.mode === 'paused') g.mode = 'playing';

  // Click to start from the title / game-over screens.
  if (input.mouse.down && (g.mode === 'title' || g.mode === 'over')) {
    g.audio.unlock();
    startGame(g);
    input.mouse.down = false;
  }
  if (input.mouse.down) g.audio.unlock();

  update(g, input, dt);
  render(ctx, g);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
