// Rules for human games, shared by the Node server and the browser. No I/O here.
import { Chess } from './vendor/chess.js';

export const keyOf = (name) => name.toLowerCase();
export const validName = (n) => typeof n === 'string' && /^[A-Za-z0-9_-]{2,16}$/.test(n);
export const TIME_CONTROLS = {
  none: null,
  '3+2': { base: 180000, inc: 2000 },
  '5+0': { base: 300000, inc: 0 },
  '10+0': { base: 600000, inc: 0 },
  '15+10': { base: 900000, inc: 10000 },
};
export const CHALLENGE_TTL = 10 * 60 * 1000;
export const ROOM_TTL = 60 * 60 * 1000;

const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export function roomCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => LETTERS[b % LETTERS.length]).join('');
}
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

export function chessFrom(moves) {
  const c = new Chess();
  for (const m of moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
  return c;
}

export function newGame({ id, from, to, color, tc, now }) {
  const side = color === 'w' || color === 'b' ? color : Math.random() < 0.5 ? 'w' : 'b';
  const [white, black] = side === 'w' ? [from, to] : [to, from];
  const t = Object.hasOwn(TIME_CONTROLS, tc) ? TIME_CONTROLS[tc] : null;
  return {
    id, white, black, players: [keyOf(white), keyOf(black)], tc: t ? tc : 'none',
    moves: [], status: 'active', result: null, reason: null, draw: null,
    clock: t ? { w: t.base, b: t.base, at: now } : null, updated: now,
  };
}

export const sideOf = (g, name) => (g.players[0] === keyOf(name) ? 'w' : g.players[1] === keyOf(name) ? 'b' : null);
export const turnOf = (g) => (g.moves.length % 2 ? 'b' : 'w');
// Each side makes its first move free; the clock runs from move two.
export const ticking = (g) => !!g.clock && g.status === 'active' && g.moves.length >= 2;

export function remaining(g, side, now) {
  if (!g.clock) return Infinity;
  const used = ticking(g) && turnOf(g) === side ? Math.max(0, now - g.clock.at) : 0;
  return Math.max(0, g.clock[side] - used);
}

export function outcome(c) {
  if (c.isCheckmate()) return [c.turn() === 'w' ? '0-1' : '1-0', 'checkmate'];
  if (c.isStalemate()) return ['1/2-1/2', 'stalemate'];
  if (c.isInsufficientMaterial()) return ['1/2-1/2', 'insufficient material'];
  if (c.isThreefoldRepetition()) return ['1/2-1/2', 'threefold repetition'];
  if (c.isDrawByFiftyMoves()) return ['1/2-1/2', 'the fifty-move rule'];
  return null;
}

const win = (side) => (side === 'w' ? '1-0' : '0-1');
const other = (s) => (s === 'w' ? 'b' : 'w');
const end = (g, result, reason) => Object.assign(g, { status: 'over', result, reason, draw: null });

function flagged(g, c, loser) {
  const bareKing = c.board().flat().filter((p) => p && p.color !== loser).length === 1;
  return bareKing ? end(g, '1/2-1/2', 'timeout against a lone king') : end(g, win(other(loser)), 'timeout');
}

/** Returns the next game state, or throws an Error with a message fit to show. */
export function act(game, name, action, now) {
  const me = sideOf(game, name);
  if (!me) throw new Error('You are not playing in this game.');
  if (game.status !== 'active') throw new Error('This game is already over.');
  const g = structuredClone(game);
  g.updated = now;
  const turn = turnOf(g);
  switch (action.type) {
    case 'move': {
      if (turn !== me) throw new Error('It is not your turn.');
      const c = chessFrom(g.moves);
      if (g.clock) {
        const left = remaining(g, me, now);
        if (left <= 0) return flagged(g, c, me);
        g.clock[me] = left + (g.moves.length >= 2 ? TIME_CONTROLS[g.tc].inc : 0);
        g.clock.at = now;
      }
      const u = String(action.uci || '');
      if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)) throw new Error('That move is not legal.');
      try { c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); }
      catch { throw new Error('That move is not legal.'); }
      g.moves.push(u);
      if (g.draw && g.draw !== me) g.draw = null; // moving on declines the offer
      const o = outcome(c);
      return o ? end(g, ...o) : g;
    }
    case 'resign': return end(g, win(other(me)), 'resignation');
    case 'draw':
      if (g.draw === other(me)) return end(g, '1/2-1/2', 'agreement');
      g.draw = me;
      return g;
    case 'decline':
      if (g.draw === other(me)) g.draw = null;
      return g;
    case 'flag':
      if (!ticking(g) || remaining(g, turn, now) > 0) throw new Error('There is still time on the clock.');
      return flagged(g, chessFrom(g.moves), turn);
    default: throw new Error('Unknown action.');
  }
}
