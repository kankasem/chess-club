// Stockfish in a web worker, dressed up as five opponents.
export const LEVELS = [
  { id: 1, name: 'Easy', note: 'Misses threats and hangs pieces. Good for learning.', depth: 2, lines: 14, temp: 190, blunder: 0.12 },
  { id: 2, name: 'Casual', note: 'Sees simple tactics but often picks a so-so move.', depth: 3, lines: 8, temp: 110, blunder: 0.04 },
  { id: 3, name: 'Club', note: 'Engine rating capped at 1800. Punishes loose pieces.', elo: 1800, ms: 250 },
  { id: 4, name: 'Expert', note: 'Engine rating capped at 2300. Few people beat it.', elo: 2300, ms: 700 },
  { id: 5, name: 'Extremely good', note: 'Stockfish 19 with no limits. Stronger than any human.', ms: 1800 },
];

const cp = (s) => (s.mate !== undefined ? (s.mate > 0 ? 3000 - s.mate : -3000 - s.mate) : s.cp);

/** Weighted pick: small mistakes are likely, big ones rarer, scaled by `temp` centipawns. */
export function pickLine(lines, temp, rnd = Math.random) {
  const best = Math.max(...lines.map(cp));
  const w = lines.map((l) => Math.exp((cp(l) - best) / temp));
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lines.length; i++) if ((r -= w[i]) <= 0) return lines[i].move;
  return lines[0].move;
}

/** `io` is {post(line), listen(fn)}, so tests can run the same code on the Node build. */
export class Engine {
  constructor(io) {
    this.io = io; this.wait = null; this.queue = Promise.resolve();
    io.listen((d) => String(d).split('\n').forEach((l) => this.wait?.(l)));
  }
  until(test, cmds, onLine) {
    return new Promise((res) => {
      this.wait = (l) => { onLine?.(l); if (test(l)) { this.wait = null; res(l); } };
      cmds.forEach((c) => this.io.post(c));
    });
  }
  async init() {
    await this.until((l) => l.startsWith('uciok'), ['uci']);
    await this.until((l) => l.startsWith('readyok'), ['setoption name Hash value 32', 'isready']);
  }
  newGame() { return this.run(() => this.until((l) => l.startsWith('readyok'), ['ucinewgame', 'isready'])); }
  run(fn) { const p = this.queue.then(fn); this.queue = p.catch(() => {}); return p; }

  /** moves: UCI history. legal: UCI legal moves. Resolves with a UCI move. */
  best(moves, legal, level) {
    return this.run(async () => {
      if (level.blunder && Math.random() < level.blunder) return legal[Math.floor(Math.random() * legal.length)];
      const found = new Map();
      const cmds = [
        `setoption name MultiPV value ${level.lines || 1}`,
        `setoption name UCI_LimitStrength value ${level.elo ? 'true' : 'false'}`,
        ...(level.elo ? [`setoption name UCI_Elo value ${level.elo}`] : []),
        `position startpos${moves.length ? ' moves ' + moves.join(' ') : ''}`,
        level.depth ? `go depth ${level.depth}` : `go movetime ${level.ms}`,
      ];
      const last = await this.until((l) => l.startsWith('bestmove'), cmds, (l) => {
        const m = l.match(/ multipv (\d+) .*?score (cp|mate) (-?\d+).*? pv (\S+)/);
        if (m) found.set(m[1], { [m[2]]: +m[3], move: m[4] });
      });
      return level.lines && found.size ? pickLine([...found.values()], level.temp) : last.split(' ')[1];
    });
  }
}

function workerIO(js, wasm, ms) {
  return new Promise((res, rej) => {
    const w = new Worker(js + '#' + encodeURIComponent(wasm));
    const fail = (e) => { clearTimeout(t); w.terminate(); rej(e instanceof Error ? e : new Error('The chess engine could not start.')); };
    const t = setTimeout(fail, ms);
    w.onerror = fail;
    let listener = null;
    w.onmessage = (e) => listener?.(e.data);
    const eng = new Engine({ post: (l) => w.postMessage(l), listen: (f) => { listener = f; } });
    eng.init().then(() => { clearTimeout(t); res(eng); }, fail);
  });
}

let loading = null;
/** Loads once. A failed load can be tried again. */
export function loadEngine() {
  loading ??= (async () => {
    const js = new URL('./engine/stockfish-19-lite-single.js', import.meta.url).href;
    const wasm = js.replace(/\.js$/, '.wasm');
    try { return await workerIO(js, wasm, 20000); } catch { /* some hosts only allow blob: workers */ }
    const blob = async (u, type) => {
      const r = await fetch(u);
      if (!r.ok) throw new Error('The chess engine could not be downloaded.');
      return URL.createObjectURL(new Blob([await r.arrayBuffer()], { type }));
    };
    return workerIO(await blob(js, 'text/javascript'), await blob(wasm, 'application/wasm'), 30000);
  })().catch((e) => { loading = null; throw e; });
  return loading;
}
