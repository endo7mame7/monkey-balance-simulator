// 効果音はすべて Web Audio で合成する。
let ctx = null;
let on = true;

export const setSound = (value) => { on = value; };

// スマホでは、最初の操作の中で呼ばないと音が出ない。
export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

function tone(from, to, length, { type = 'sine', gain = 0.2, delay = 0 } = {}) {
  if (!on || ctx?.state !== 'running') return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + length + 0.02);
}

function noise(length, frequency, gain) {
  if (!on || ctx?.state !== 'running') return;
  const buffer = ctx.createBuffer(1, ctx.sampleRate * length, ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = buffer;
  f.type = 'lowpass';
  f.frequency.value = frequency;
  g.gain.value = gain;
  s.connect(f).connect(g).connect(ctx.destination);
  s.start();
}

export const sfx = {
  select: () => tone(520, 760, 0.09, { gain: 0.12 }),
  land(size) {
    tone(260 - size * 50, 70, 0.2, { gain: 0.35 });
    tone(1150 - size * 200, 1500 - size * 220, 0.11, { type: 'triangle', gain: 0.12, delay: 0.08 });
  },
  creak() {
    for (let i = 0; i < 5; i++) tone(95 + i * 9, 70 + i * 12, 0.11, { type: 'sawtooth', gain: 0.07, delay: 0.25 + i * 0.13 });
  },
  crash() {
    noise(0.9, 700, 0.9);
    tone(130, 35, 0.7, { gain: 0.5 });
  },
  result: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, { type: 'triangle', gain: 0.16, delay: i * 0.11 })),
};
