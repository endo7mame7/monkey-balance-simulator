import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS, balance, canPlace, createGame, drawSize, isValidState, limit, place } from '../js/rules.js';

const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
const game = (over) => ({ ...createGame(2, 0, seq(0)), ...over });

test('置き場所は19か所で、位置は重複しない', () => {
  assert.equal(SLOTS.length, 19);
  assert.equal(new Set(SLOTS.map((s) => `${s.x.toFixed(3)},${s.y.toFixed(3)}`)).size, 19);
});

test('大きさの出る確率は 3:2:1', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((n) => drawSize(() => n / 6)), [1, 1, 1, 2, 2, 3]);
});

test('傾きは重さ×位置の合計。反対側に同じ重さを置くと釣り合う', () => {
  const b = balance([{ slot: 7, size: 3 }]);
  near(b.x, 6); near(b.y, 0); near(b.moment, 6); near(b.ratio, 6 / 8);
  near(balance([{ slot: 7, size: 3 }, { slot: 13, size: 3 }]).moment, 0);
});

test('1手目はどこに何を置いても倒れない', () => {
  for (const size of [1, 2, 3]) for (const slot of SLOTS.keys()) {
    assert.equal(place(game({ current: size }), slot).status, 'playing');
  }
});

test('限界を超えたら置いた人の負け', () => {
  const s = game({ turn: 1, current: 3, placed: [{ slot: 7, player: 0, size: 3 }] });
  const r = place(s, 8);
  assert.equal(r.status, 'fallen');
  assert.equal(r.loser, 1);
  assert.equal(canPlace(r, 0), false);
});

test('ちょうど限界なら倒れない', () => {
  // 11匹目で限界 4.0。既存10匹は釣り合い、外側(距離2)に重さ2で M=4。
  const placed = [1, 4, 2, 5, 3, 6, 8, 14, 9, 15].map((slot) => ({ slot, player: 0, size: 1 }));
  near(limit(11), 4);
  assert.equal(place(game({ placed, current: 2 }), 7).status, 'playing');
  assert.equal(place(game({ placed, current: 3 }), 7).status, 'fallen');
});

test('次の猿が次の人に配られ、手番が一周する', () => {
  let s = createGame(3, 2, seq(0, 0.99));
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
  const placed = SLOTS.map((_, slot) => ({ slot, player: 0, size: 1 })).slice(1);
  assert.equal(place(game({ placed }), 0).status, 'full');
});

test('壊れた保存データを見分ける', () => {
  assert.equal(isValidState(JSON.parse(JSON.stringify(place(game(), 3)))), true);
  for (const bad of [null, {}, game({ players: 9 }), game({ current: 7 }), game({ placed: [{ slot: 50, player: 0, size: 1 }] })]) {
    assert.equal(!!isValidState(bad), false);
  }
});
