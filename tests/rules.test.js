import test from 'node:test';
import assert from 'node:assert/strict';
import { STAGES, balance, canPlace, createGame, drawSize, isValidState, limit, place } from '../js/rules.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const game = (over) => ({ ...createGame(2, 0, 0, seq(0)), ...over });

test('どのステージも猿どうしが重ならない間隔がある', () => {
  assert.deepEqual(STAGES.map((s) => s.slots.length), [19, 19, 28, 19]);
  for (const { slots, name } of STAGES) {
    slots.forEach((a, i) => slots.slice(i + 1).forEach((b) => {
      assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > (a.h === b.h ? 0.95 : 0.75), `${name} ${JSON.stringify([a, b])}`);
    }));
  }
});

test('高い所に置くと限界が下がり、くぼ地に置くと上がる', () => {
  const at = (h) => limit([{ slot: STAGES[2].slots.findIndex((s) => s.h === h), size: 3 }], 2);
  near(at(0) - at(3), 0.2 * 3 * 3);
  near(at(-1) - at(0), 0.2 * 3);
});

test('限界は0以下にならない', () => {
  assert.ok(limit(STAGES[1].slots.map((_, slot) => ({ slot, size: 3 })), 1) > 0);
});

test('大きさの出る確率は 3:2:1', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => drawSize(() => n / 6)), [1, 1, 1, 2, 2, 3]);
});

test('傾きは重さ×位置の合計。反対側に同じ重さを置くと釣り合う', () => {
  const b = balance([{ slot: 7, size: 3 }], 0);
  near(b.x, 6); near(b.y, 0); near(b.moment, 6); near(b.ratio, 6 / 8);
  near(balance([{ slot: 7, size: 3 }, { slot: 13, size: 3 }], 0).moment, 0);
});

test('1手目はどこに何を置いても倒れない', () => {
  for (const stage of STAGES.keys()) for (const size of [1, 2, 3]) for (const slot of STAGES[stage].slots.keys()) {
    assert.equal(place(game({ stage, current: size }), slot).status, 'playing');
  }
});

test('限界を超えたら置いた人の負け', () => {
  const s = game({ turn: 1, current: 3, placed: [{ slot: 7, player: 0, size: 3 }] });
  const r = place(s, 8);
  assert.equal(r.status, 'fallen');
  assert.equal(r.loser, 1);
  assert.equal(canPlace(r, 0), false);
});

test('でこぼこの木は、猿がいなくても傾いている', () => {
  const b = balance([], 2);
  assert.ok(b.x < 0 && b.y > 0 && b.ratio > 0.05 && b.ratio < 0.3);
  assert.equal(balance([], 0).ratio, 0);
});

test('ちょうど限界なら倒れない', () => {
  // 11匹目で限界 4.0。既存10匹は釣り合い、外側(距離2)に重さ2で M=4。
  const placed = [1, 4, 2, 5, 3, 6, 8, 14, 9, 15].map((slot) => ({ slot, player: 0, size: 1 }));
  near(limit([...placed, { slot: 7, size: 2 }], 0), 4);
  assert.equal(place(game({ placed, current: 2 }), 7).status, 'playing');
  assert.equal(place(game({ placed, current: 3 }), 7).status, 'fallen');
});

test('次の猿が次の人に配られ、手番が一周する', () => {
  let s = createGame(3, 0, 2, seq(0, 0.99));
  assert.deepEqual([s.current, s.next], [1, 3]);
  s = place(s, 0, seq(0.6));
  assert.deepEqual([s.turn, s.current, s.next], [0, 3, 2]);
});

test('埋まった場所や範囲外には置けず、元の状態も変わらない', () => {
  const s = place(game(), 0);
  const before = JSON.stringify(s);
  assert.equal(place(s, 0), null);
  assert.equal(place(s, 19), null);
  place(s, 1);
  assert.equal(JSON.stringify(s), before);
});

test('19匹置けたら満席で終了', () => {
  const placed = STAGES[0].slots.map((_, slot) => ({ slot, player: 0, size: 1 })).slice(1);
  assert.equal(place(game({ placed }), 0).status, 'full');
});

test('壊れた保存データを見分ける', () => {
  assert.equal(isValidState(JSON.parse(JSON.stringify(place(game(), 3)))), true);
  for (const bad of [null, {}, game({ players: 9 }), game({ stage: STAGES.length }), game({ current: 7 }), game({ placed: [{ slot: 50, player: 0, size: 1 }] })]) {
    assert.equal(!!isValidState(bad), false);
  }
});
