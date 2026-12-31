import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Chess } from '../public/vendor/chess.js';
import { newGame, act, remaining } from '../public/core.js';
import { OPENINGS, bookFor, bookMoves, previewMoves } from '../public/openings.js';

const mk = (tc = 'none') => newGame({ id: 'x', from: 'Ann', to: 'Bob', color: 'w', tc, now: 0 });
const play = (g, ms) => ms.reduce((s, uci, i) => act(s, i % 2 ? 'bob' : 'ann', { type: 'move', uci }, i * 1000), g);

test('every opening line is legal and previews to the right side', () => {
  assert.equal(new Set(OPENINGS.map((o) => o.id)).size, OPENINGS.length);
  for (const o of OPENINGS) {
    for (const l of o.lines) { const c = new Chess(); for (const s of l.split(' ')) assert.doesNotThrow(() => c.move(s), `${o.name}: ${l} @ ${s}`); }
    assert.ok(bookFor(o.id).size > 5); assert.ok(previewMoves(o.id).length);
    if (o.side === 'w') assert.ok(bookMoves(o.id, new Chess()).length);
  }
});
test('scholar’s mate ends the game', () => {
  const g = play(mk(), ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']);
  assert.deepEqual([g.status, g.result, g.reason], ['over', '1-0', 'checkmate']);
  assert.throws(() => act(g, 'Bob', { type: 'resign' }, 9), /over/);
});
test('rejects wrong turn, illegal moves and strangers', () => {
  assert.throws(() => act(mk(), 'Bob', { type: 'move', uci: 'e7e5' }, 0), /turn/);
  assert.throws(() => act(mk(), 'Ann', { type: 'move', uci: 'e2e5' }, 0), /legal/);
  assert.throws(() => act(mk(), 'Zed', { type: 'resign' }, 0), /not playing/);
});
test('draw offers', () => {
  const g = act(mk(), 'Ann', { type: 'draw' }, 0);
  assert.equal(act(g, 'Ann', { type: 'draw' }, 0).status, 'active');
  assert.equal(act(g, 'Bob', { type: 'draw' }, 0).result, '1/2-1/2');
  assert.equal(act(g, 'Bob', { type: 'decline' }, 0).draw, null);
});
test('clock, increment and flag', () => {
  const g = play(mk('3+2'), ['e2e4', 'e7e5', 'g1f3']);
  assert.equal(g.clock.w, 181000);
  assert.equal(remaining(g, 'b', 12000), 170000);
  assert.throws(() => act(g, 'Ann', { type: 'flag' }, 5000), /still time/);
  assert.equal(act(g, 'Ann', { type: 'flag' }, 200000).result, '1-0');
});
