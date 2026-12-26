let context = null;
let muted = localStorage.getItem('fourcolor-muted') === '1';

function audio() {
  if (!context) context = new AudioContext();
  if (context.state === 'suspended') context.resume();
  return context;
}

function tone({ freq, duration, type = 'triangle', gain = 0.05, delay = 0 }) {
  if (muted) return;
  const ctx = audio();
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.value = Math.max(260, freq);
  amp.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
  amp.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + delay + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(ctx.currentTime + delay);
  osc.stop(ctx.currentTime + delay + duration + 0.02);
}

export function isMuted() {
  return muted;
}

export function setMuted(value) {
  muted = Boolean(value);
  localStorage.setItem('fourcolor-muted', muted ? '1' : '0');
}

export function playTick() {
  tone({ freq: 880, duration: 0.06, type: 'square', gain: 0.03 });
}

export function playUnlock() {
  tone({ freq: 660, duration: 0.09, type: 'triangle', gain: 0.05 });
  tone({ freq: 990, duration: 0.11, type: 'triangle', gain: 0.045, delay: 0.07 });
  tone({ freq: 1320, duration: 0.14, type: 'sine', gain: 0.04, delay: 0.14 });
}

export function playReject() {
  tone({ freq: 420, duration: 0.08, type: 'square', gain: 0.035 });
  tone({ freq: 360, duration: 0.1, type: 'square', gain: 0.03, delay: 0.07 });
}

export function playCrack() {
  tone({ freq: 740, duration: 0.05, type: 'square', gain: 0.04 });
  tone({ freq: 520, duration: 0.07, type: 'sawtooth', gain: 0.03, delay: 0.04 });
  tone({ freq: 980, duration: 0.08, type: 'triangle', gain: 0.035, delay: 0.09 });
  tone({ freq: 610, duration: 0.12, type: 'square', gain: 0.025, delay: 0.15 });
}
