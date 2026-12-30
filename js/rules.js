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
    return { x: radius * Math.cos(a), y: radius * Math.sin(a), h: 0 };
  });

// x は右、y は奥、h は高さの段（くぼ地は負）。
const round = [{ x: 0, y: 0, h: 0 }, ...ring(6, 1), ...ring(12, 2)];
const terraced = round.map((s) => ({ ...s, h: s.y > 0.43 ? 2 : s.y > -0.43 ? 1 : 0 }));
const rugged = [
  // 岩山
  [-0.9, 1.2, 1], [-1.9, 1.1, 1], [-1.3, 2.1, 2], [-0.2, 2, 1], [0.05, 0.75, 1],
  // 平地
  [-1, 0.15, 0], [-2, 0.05, 0], [0, -0.3, 0], [-0.9, -0.9, 0], [-1.9, -1, 0], [-0.4, -1.85, 0], [-1.45, -1.85, 0], [1.1, 0.35, 0],
  // くぼ地
  [0.9, -0.8, -1], [1.15, -1.85, -1],
  // 枝の先の離れ島
  [1.35, 1.75, 2], [2.3, 1.2, 1], [2.4, -0.2, 0], [2, -1.25, 0],
].map(([x, y, h]) => ({ x, y, h }));

// 限界 = base − step × 猿の数 − lift × Σ(重さ × 高さ)
export const STAGES = [
  { name: 'まるい木', text: '平らで遊びやすい、基本の木', slots: round, base: 8.4, step: 0.4, lift: 0 },
  { name: 'だんだんの木', text: '奥ほど高い3段。高い所ほど不安定', slots: terraced, base: 9.2, step: 0.2, lift: 0.2 },
  { name: 'でこぼこの木', text: '岩山・くぼ地・離れ島の難しい木', slots: rugged, base: 9.2, step: 0.35, lift: 0.2 },
];

const MIN_LIMIT = 0.4;

export function limit(placed, stage) {
  const { slots, base, step, lift } = STAGES[stage];
  const raised = placed.reduce((sum, m) => sum + m.size * slots[m.slot].h, 0);
  return Math.max(MIN_LIMIT, base - step * placed.length - lift * raised);
}

// 重さ1が3/6、2が2/6、3が1/6。
export function drawSize(rng = Math.random) {
  const r = rng() * 6;
  return r < 3 ? 1 : r < 5 ? 2 : 3;
}

export function balance(placed, stage) {
  const { slots } = STAGES[stage];
  let x = 0;
  let y = 0;
  for (const m of placed) {
    x += m.size * slots[m.slot].x;
    y += m.size * slots[m.slot].y;
  }
  const moment = Math.hypot(x, y);
  return { x, y, moment, ratio: placed.length ? moment / limit(placed, stage) : 0 };
}

export function createGame(players, stage, first, rng = Math.random) {
  return {
    players,
    stage,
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
  state.status === 'playing' && slot in STAGES[state.stage].slots && !state.placed.some((m) => m.slot === slot);

// 新しい状態を返す。置けない場所なら null。
export function place(state, slot, rng = Math.random) {
  if (!canPlace(state, slot)) return null;
  const placed = [...state.placed, { slot, player: state.turn, size: state.current }];
  if (balance(placed, state.stage).moment > limit(placed, state.stage) + 1e-9) {
    return { ...state, placed, status: 'fallen', loser: state.turn };
  }
  if (placed.length === STAGES[state.stage].slots.length) return { ...state, placed, status: 'full' };
  return { ...state, placed, turn: nextPlayer(state), current: state.next, next: drawSize(rng) };
}

// 保存データが壊れていないかを確かめる。
export function isValidState(s) {
  const size = (n) => [1, 2, 3].includes(n);
  const player = (n) => Number.isInteger(n) && n >= 0 && n < s.players;
  return !!s && [2, 3, 4].includes(s.players) && Number.isInteger(s.stage) && s.stage in STAGES && player(s.turn) && size(s.current) && size(s.next) &&
    ['playing', 'fallen', 'full'].includes(s.status) && (s.status !== 'fallen' || player(s.loser)) &&
    Array.isArray(s.placed) &&
    s.placed.every((m) => m && Number.isInteger(m.slot) && m.slot in STAGES[s.stage].slots && player(m.player) && size(m.size)) &&
    new Set(s.placed.map((m) => m.slot)).size === s.placed.length;
}
