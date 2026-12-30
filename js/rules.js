// ゲームのルール。描画には依存しない。

export const PLAYERS = [
  { name: 'P1', color: '#d9382e', mark: 'circle' },
  { name: 'P2', color: '#2f6fd0', mark: 'triangle' },
  { name: 'P3', color: '#f2b705', mark: 'square' },
  { name: 'P4', color: '#8a4bbf', mark: 'star' },
];

export const SIZE_NAMES = { 1: '小', 2: '中', 3: '大' };

const ring = (count, radius) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i * 2 * Math.PI) / count;
    return { x: radius * Math.cos(a), y: radius * Math.sin(a) };
  });

// x は右、y は奥。
export const SLOTS = [{ x: 0, y: 0 }, ...ring(6, 1), ...ring(12, 2)];

export const limit = (count) => 8.4 - 0.4 * count;

// 重さ1が3/6、2が2/6、3が1/6。
export function drawSize(rng = Math.random) {
  const r = rng() * 6;
  return r < 3 ? 1 : r < 5 ? 2 : 3;
}

export function balance(placed) {
  let x = 0;
  let y = 0;
  for (const m of placed) {
    x += m.size * SLOTS[m.slot].x;
    y += m.size * SLOTS[m.slot].y;
  }
  const moment = Math.hypot(x, y);
  return { x, y, moment, ratio: placed.length ? moment / limit(placed.length) : 0 };
}

export function createGame(players, first, rng = Math.random) {
  return {
    players,
    turn: first ?? Math.floor(rng() * players),
    current: drawSize(rng),
    next: drawSize(rng),
    placed: [],
    status: 'playing', // playing | fallen | full
    loser: null,
  };
}

export const nextPlayer = (state) => (state.turn + 1) % state.players;

export const canPlace = (state, slot) =>
  state.status === 'playing' && slot in SLOTS && !state.placed.some((m) => m.slot === slot);

// 新しい状態を返す。置けない場所なら null。
export function place(state, slot, rng = Math.random) {
  if (!canPlace(state, slot)) return null;
  const placed = [...state.placed, { slot, player: state.turn, size: state.current }];
  if (balance(placed).moment > limit(placed.length) + 1e-9) {
    return { ...state, placed, status: 'fallen', loser: state.turn };
  }
  if (placed.length === SLOTS.length) return { ...state, placed, status: 'full' };
  return { ...state, placed, turn: nextPlayer(state), current: state.next, next: drawSize(rng) };
}

// 保存データが壊れていないかを確かめる。
export function isValidState(s) {
  const size = (n) => [1, 2, 3].includes(n);
  const player = (n) => Number.isInteger(n) && n >= 0 && n < s.players;
  return !!s && [2, 3, 4].includes(s.players) && player(s.turn) && size(s.current) && size(s.next) &&
    ['playing', 'fallen', 'full'].includes(s.status) && (s.status !== 'fallen' || player(s.loser)) &&
    Array.isArray(s.placed) &&
    s.placed.every((m) => m && Number.isInteger(m.slot) && m.slot in SLOTS && player(m.player) && size(m.size)) &&
    new Set(s.placed.map((m) => m.slot)).size === s.placed.length;
}
