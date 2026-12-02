// One job: keyboard + mouse state, in canvas coordinates.
export function createInput(canvas) {
  const keys = new Set();
  const mouse = { x: 640, y: 300, down: false, moved: false };

  function toCanvas(e) {
    const r = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * canvas.width,
      y: ((e.clientY - r.top) / r.height) * canvas.height,
    };
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
    keys.add(e.key.toLowerCase());
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  canvas.addEventListener('mousemove', (e) => {
    const p = toCanvas(e); mouse.x = p.x; mouse.y = p.y; mouse.moved = true;
  });
  canvas.addEventListener('mousedown', (e) => {
    const p = toCanvas(e); mouse.x = p.x; mouse.y = p.y; mouse.down = true;
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  return {
    keys, mouse,
    axis() {
      let x = 0, y = 0;
      if (keys.has('a') || keys.has('arrowleft')) x -= 1;
      if (keys.has('d') || keys.has('arrowright')) x += 1;
      if (keys.has('w') || keys.has('arrowup')) y -= 1;
      if (keys.has('s') || keys.has('arrowdown')) y += 1;
      if (x !== 0 && y !== 0) { x *= 0.7071; y *= 0.7071; }
      return { x, y };
    },
    firing() { return mouse.down || keys.has(' '); },
    pressed(key) { return keys.has(key); },
    consume(key) { const had = keys.has(key); keys.delete(key); return had; },
  };
}
