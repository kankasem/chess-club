// Plays neighbouring bot levels against each other: node test/ladder.mjs [games per pair] [upper level]
import { spawn } from 'node:child_process';
import { Chess } from '../public/vendor/chess.js';
import { Engine, LEVELS } from '../public/bot.js';
const N = +process.argv[2] || 6;
async function make() {
  const p = spawn(process.execPath, [new URL('../public/engine/stockfish-19-lite-single.js', import.meta.url).pathname]);
  let buf = '';
  const e = new Engine({ post: (l) => p.stdin.write(l + '\n'), listen: (f) => p.stdout.on('data', (d) => { buf += d; const i = buf.lastIndexOf('\n'); if (i >= 0) { f(buf.slice(0, i)); buf = buf.slice(i + 1); } }) });
  await e.init(); e.kill = () => p.kill(); return e;
}
async function game(e, w, b) {
  const c = new Chess(), mv = [];
  while (!c.isGameOver() && mv.length < 240) {
    const legal = c.moves({ verbose: true }).map((m) => m.lan);
    const u = await e.best(mv, legal, mv.length % 2 ? b : w);
    c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); mv.push(u);
  }
  return c.isCheckmate() ? (c.turn() === 'b' ? 1 : 0) : 0.5;
}
// One job per game, four engines at a time. Optional second argument: only the pair with this upper level.
const only = +process.argv[3];
const jobs = [], score = new Map();
for (const hi of LEVELS.slice(1)) if (!only || hi.id === only) for (let k = 0; k < N; k++) jobs.push([hi, LEVELS[hi.id - 2], k]);
await Promise.all([0, 1, 2, 3].map(async () => {
  const e = await make();
  for (let j; (j = jobs.shift());) {
    const [hi, lo, k] = j;
    const r = k % 2 ? 1 - await game(e, lo, hi) : await game(e, hi, lo); // await first: games overlap
    score.set(hi, (score.get(hi) || 0) + r);
  }
  e.kill();
}));
for (const [hi, s] of score) console.log(`${hi.name} v ${LEVELS[hi.id - 2].name}: ${s}/${N}`);
