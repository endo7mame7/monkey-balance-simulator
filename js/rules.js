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
// 下から12・6・1か所の3段。
const fir = [[12, 2.65], [6, 1.45], [1, 0]].flatMap(([count, radius], h) =>
  Array.from({ length: count }, (_, i) => {
    const a = (i / count) * 2 * Math.PI;
    return { x: radius * Math.cos(a), y: radius * Math.sin(a), h };
  }));
const rugged = [
  // 岩山（奥が頂上）
  [-1.3, 2.4, 3], [-2.25, 1.9, 2], [-0.35, 1.95, 2], [-1.3, 1.3, 1], [-2.4, 0.85, 1], [-0.3, 0.9, 1],
  // 平地
  [-1.45, 0.25, 0], [-0.4, -0.1, 0], [-2.5, -0.25, 0], [-1.6, -0.8, 0], [-2.4, -1.45, 0], [-1.4, -1.85, 0],
  [-0.85, -2.8, 0], [0.75, 0.3, 0], [1.75, 0.55, 0], [1.7, -0.55, 0],
  // くぼ地
  [-0.5, -1.15, -1], [0.55, -0.75, -1], [1.05, -1.65, -1], [0.1, -2, -2],
  // 枝の先の離れ島
  [0.95, 2.4, 3, true], [1.85, 1.8, 3, true], [2.6, 1.05, 2, true], [2.75, -0.1, 1, true],
  [2.55, -1.3, -1, true], [1.95, -2.3, 1, true], [0.95, -2.95, -1, true], [-1.9, -2.7, 0, true],
].map(([x, y, h, island = false]) => ({ x, y, h, island }));

// 中央と、放射状の7枚の葉。葉は4枚が長く（3か所）、3枚が短い（2か所）。先ほど垂れて低い。
export const FRONDS = Array.from({ length: 7 }, (_, i) => ({
  angle: (i / 7) * 2 * Math.PI - Math.PI / 2,
  slots: [1, 3, 4, 6].includes(i) ? 3 : 2,
}));
const palm = [{ x: 0, y: 0, h: 1 }, ...FRONDS.flatMap(({ angle, slots }) =>
  [[1.15, 1], [2.13, 0], [3.12, -1]].slice(0, slots).map(([radius, h]) => (
    { x: radius * Math.cos(angle), y: radius * Math.sin(angle), h })))];

// 傾き = bias（木がもともと持つ偏り）＋ Σ(重さ × 位置)
// 限界 = base − step × 猿の数 − lift × Σ(重さ × 高さ)
export const STAGES = [
  { name: 'まるい木', text: '平らで遊びやすい、基本の木', slots: round, bias: [0, 0], base: 8.4, step: 0.4, lift: 0 },
  { name: 'モミの木', text: '段差の大きい3段。上ほど一気に不安定', slots: fir, bias: [0, 0], base: 10.8, step: 0.35, lift: 0.3 },
  { name: 'でこぼこの木', text: '最初から傾いた、28か所の最難関', slots: rugged, bias: [-0.8, 1], base: 12.1, step: 0.75, lift: 0.2 },
  { name: 'ヤシの木', text: '長い葉の先ほど大きく傾く、南国の木', slots: palm, bias: [0, 0], base: 9.5, step: 0.45, lift: 0.2 },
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
  const { slots, bias } = STAGES[stage];
  let [x, y] = bias;
  for (const m of placed) {
    x += m.size * slots[m.slot].x;
    y += m.size * slots[m.slot].y;
  }
  const moment = Math.hypot(x, y);
  return { x, y, moment, ratio: moment / limit(placed, stage) };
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
