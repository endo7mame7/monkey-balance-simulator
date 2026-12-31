// 効果音はすべてその場で合成する。BGM は audio/ の mp3 をループ再生する。
// スマホのスピーカーは低音がほとんど出ないので、主な成分を 250Hz 以上に置く。
let ctx = null;
let out = null;
let on = true;
let silent = null;

export const setSound = (value) => {
  on = value;
  updateMusic();
};

// BGM。値は1周の秒数（tools/make_bgm.py が作る曲の長さ）。
const TRACKS = { calm: (32 * 4 * 60) / 138, tense: (24 * 4 * 60) / 156 };
// 曲の前後には、反対側の端と同じ音が余白として付いている。余白の中で折り返すので継ぎ目が出ない。
const LOOP_PAD = 0.5;
const loaded = {};
let wanted = null;
let current = null; // 鳴っている曲 { name, source, gain }
let starting = null; // 読み込み中の曲の名前

function load(name) {
  loaded[name] ??= fetch(`audio/${name}.mp3`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`BGM: ${r.status}`))))
    // 古い Safari は Promise を返さないため、コールバックで受け取る。
    .then((data) => new Promise((resolve, reject) => { ctx.decodeAudioData(data, resolve, reject); }))
    .catch((e) => {
      delete loaded[name]; // 次の機会に読み直す
      throw e;
    });
  return loaded[name];
}

// 流す曲を決める。null で止める。restart なら同じ曲でも頭から始める。
export function setMusic(name, restart = false) {
  wanted = name;
  if (restart) fadeOut();
  updateMusic();
}

function fadeOut(seconds = 0.35) {
  if (!current) return;
  const { source, gain } = current;
  const t = ctx.currentTime;
  gain.gain.cancelScheduledValues(t);
  gain.gain.setTargetAtTime(0, t, seconds / 4);
  source.stop(t + seconds);
  current = null;
}

async function updateMusic() {
  if (!ctx) return; // 最初の操作のときに unlock から呼ばれる
  const name = on ? wanted : null;
  if (current && current.name !== name) fadeOut();
  if (!name || current || starting === name) return;
  starting = name;
  try {
    const buffer = await load(name);
    if (starting !== name) return;
    starting = null;
    if (current || !on || wanted !== name) return updateMusic();
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = LOOP_PAD / 2;
    source.loopEnd = LOOP_PAD / 2 + TRACKS[name];
    source.connect(gain).connect(ctx.destination);
    source.start(0, LOOP_PAD);
    current = { name, source, gain };
    load('tense').catch(() => {}); // 切り替えで待たせないよう先に読む
  } catch (e) {
    // 曲がなくてもゲームは続ける。
    if (starting === name) starting = null;
    console.warn(e);
  }
}

// 古い iOS 用。無音の音声を流している間は、消音スイッチが入っていても効果音が出る。
function silentAudio() {
  const samples = 4000;
  const bytes = new Uint8Array(44 + samples).fill(128, 44);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true); view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, samples, true);
  const a = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
  a.loop = true;
  return a;
}

const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// スマホでは、操作の中で呼ばないと音が出ない。画面を切り替えて止まった後の復帰も兼ねる。
export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || !on) return;
  if (navigator.audioSession) {
    // iPhone の消音モードでも鳴らす。
    try { navigator.audioSession.type = 'playback'; } catch { /* 未対応なら既定のまま */ }
  } else if (isIOS) {
    silent ??= silentAudio();
    if (silent.paused) silent.play().catch(() => {});
  }
  if (!ctx) {
    ctx = new AC();
    out = ctx.createDynamicsCompressor();
    out.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  updateMusic();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    silent?.pause();
    ctx?.suspend().catch(() => {});
  } else if (ctx) {
    unlock(); // 断られても、次の操作で復帰する
  }
});

// 準備が終わる前に鳴らそうとした音は、準備ができ次第鳴らす。古くなった音は捨てる。
function whenReady(play) {
  if (!on || !ctx) return;
  if (ctx.state === 'running') return play();
  const asked = performance.now();
  ctx.resume().then(() => { if (on && performance.now() - asked < 400) play(); }).catch(() => {});
}

const tone = (from, to, length, { type = 'sine', gain = 0.4, delay = 0 } = {}) => whenReady(() => {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + length);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + length + 0.02);
});

const noise = (length, frequency, gain) => whenReady(() => {
  const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * length), ctx.sampleRate);
  const d = buffer.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ctx.createBufferSource();
  const f = ctx.createBiquadFilter();
  const g = ctx.createGain();
  s.buffer = buffer;
  f.type = 'lowpass';
  f.frequency.value = frequency;
  g.gain.value = gain;
  s.connect(f).connect(g).connect(out);
  s.start();
});

// 鳴き声。大きい猿ほど低い。
function cry(size, delay) {
  const voice = { 1: 1500, 2: 950, 3: 430 }[size];
  for (const i of size === 3 ? [0, 1, 2] : [0, 1]) {
    tone(voice, voice * 1.35, 0.1, { type: size === 3 ? 'square' : 'triangle', gain: size === 3 ? 0.22 : 0.45, delay: delay + i * 0.13 });
  }
}

export const sfx = {
  select: () => tone(620, 930, 0.1, { type: 'triangle', gain: 0.45 }),
  // 包みから出てくる音。大ザルは「ドスン」と響く。
  reveal(size) {
    if (size === 3) noise(0.3, 900, 1);
    cry(size, 0.03);
  },
  // 仮置き。小さい猿は軽く、大ザルは葉がきしむ。
  preview(size) {
    if (size === 1) return tone(820, 1240, 0.08, { type: 'triangle', gain: 0.4 });
    if (size === 2) return tone(560, 760, 0.11, { type: 'triangle', gain: 0.45 });
    tone(360, 270, 0.14, { type: 'triangle', gain: 0.6 });
    for (let i = 0; i < 3; i++) tone(300 + i * 30, 250 + i * 35, 0.09, { type: 'sawtooth', gain: 0.18, delay: 0.1 + i * 0.09 });
  },
  // 着地音のあとに鳴き声。
  land(size) {
    noise(0.12, 1800 - size * 300, 0.5 + size * 0.15);
    tone(620 - size * 90, 260, 0.18, { type: 'triangle', gain: 0.6 });
    cry(size, 0.14);
  },
  creak() {
    for (let i = 0; i < 5; i++) tone(330 + i * 35, 260 + i * 45, 0.11, { type: 'sawtooth', gain: 0.22, delay: 0.5 + i * 0.13 });
  },
  crash() {
    noise(1, 2600, 1);
    tone(480, 110, 0.6, { type: 'triangle', gain: 0.7 });
  },
  result: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.24, { type: 'triangle', gain: 0.45, delay: i * 0.11 })),
};
