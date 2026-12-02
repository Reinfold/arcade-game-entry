// One job: every sound in the game, synthesized with WebAudio. No audio files.
// The context is created lazily on the first user gesture so headless loads
// and autoplay policies never crash the game; every call is guarded.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;

  function ensure() {
    if (ctx) return ctx;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.16;
      master.connect(ctx.destination);
    } catch { ctx = null; }
    return ctx;
  }

  function tone(freq, dur, type, vol, slideTo, delay = 0) {
    if (muted) return;
    const c = ensure();
    if (!c || !master) return;
    try {
      const t0 = c.currentTime + delay;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(master);
      o.start(t0); o.stop(t0 + dur + 0.02);
    } catch { /* sound is never worth a crash */ }
  }

  function noise(dur, vol, filterFreq, delay = 0) {
    if (muted) return;
    const c = ensure();
    if (!c || !master) return;
    try {
      const t0 = c.currentTime + delay;
      const len = Math.max(1, Math.floor(c.sampleRate * dur));
      const buf = c.createBuffer(1, len, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'lowpass'; f.frequency.value = filterFreq;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(f); f.connect(g); g.connect(master);
      src.start(t0);
    } catch { /* sound is never worth a crash */ }
  }

  return {
    unlock() { const c = ensure(); if (c && c.state === 'suspended') c.resume().catch(() => {}); },
    toggleMute() { muted = !muted; return muted; },
    shoot() { tone(880, 0.09, 'square', 0.5, 220); },
    hit() { noise(0.08, 0.4, 1800); tone(220, 0.07, 'triangle', 0.35, 90); },
    kill() { tone(520, 0.12, 'sawtooth', 0.35, 130); noise(0.14, 0.3, 900); },
    pickup() { tone(660, 0.08, 'sine', 0.5, 660); tone(990, 0.1, 'sine', 0.45, 990, 0.06); },
    hurt() { tone(160, 0.3, 'sawtooth', 0.6, 55); noise(0.25, 0.5, 500); },
    rekindle() { tone(392, 0.12, 'sine', 0.4, 392); tone(523, 0.14, 'sine', 0.4, 523, 0.08); tone(659, 0.2, 'sine', 0.35, 659, 0.16); },
    brazierOut() { tone(330, 0.5, 'triangle', 0.5, 82); },
    waveHorn() { tone(220, 0.35, 'sawtooth', 0.4, 220); tone(330, 0.35, 'sawtooth', 0.35, 330, 0.12); tone(440, 0.4, 'sawtooth', 0.3, 440, 0.24); },
    bossRoar() { tone(98, 0.6, 'sawtooth', 0.55, 49); noise(0.5, 0.35, 300); },
    gameOver() {
      tone(392, 0.3, 'triangle', 0.5, 392);
      tone(311, 0.3, 'triangle', 0.5, 311, 0.28);
      tone(233, 0.6, 'triangle', 0.5, 233, 0.56);
    },
    waveClear() { tone(523, 0.12, 'sine', 0.45, 523); tone(659, 0.12, 'sine', 0.45, 659, 0.1); tone(784, 0.22, 'sine', 0.45, 784, 0.2); },
  };
}
