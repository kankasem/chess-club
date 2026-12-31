// Static files plus the live lobby: usernames, challenges, room codes and games.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync, writeFile } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { act, newGame, keyOf, validName, roomCode, cleanCode, TIME_CONTROLS, CHALLENGE_TTL, ROOM_TTL } from './public/core.js';

const PORT = process.env.PORT || 3000;
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const DATA = process.env.DATA_FILE || path.join(ROOT, '..', 'data.json');
const DAY = 864e5;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = path.join(ROOT, url === '/' ? 'index.html' : url);
    if (!file.startsWith(ROOT + path.sep) || !TYPES[path.extname(file)]) throw 0;
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)], 'cache-control': url.startsWith('/engine/') ? 'public, max-age=604800' : 'no-cache', 'x-content-type-options': 'nosniff' });
    res.end(body);
  } catch { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found'); }
});

// ---- state. players: key -> {name, token, seen}; sockets: key -> Set
let players = new Map(), games = new Map();
const challenges = new Map(), sockets = new Map();
try {
  const d = JSON.parse(readFileSync(DATA, 'utf8'));
  players = new Map(d.players); games = new Map(d.games);
} catch { /* first run */ }
let saving = null;
function save() {
  saving ??= setTimeout(() => {
    saving = null;
    writeFile(DATA, JSON.stringify({ players: [...players], games: [...games] }), (e) => e && console.error('Could not save:', e.message));
  }, 1000);
}

const online = (k) => sockets.has(k);
const mine = (c, k) => keyOf(c.from) === k || (c.to && keyOf(c.to) === k);
function viewFor(k) {
  return {
    type: 'state', now: Date.now(), me: players.get(k).name,
    online: [...sockets.keys()].filter((x) => x !== k).slice(0, 100).map((x) => players.get(x).name),
    challenges: [...challenges.values()].filter((c) => mine(c, k)),
    games: [...games.values()].filter((g) => g.players.includes(k) && (g.status === 'active' || Date.now() - g.updated < 6e5)),
  };
}
const send = (k, msg) => { const s = JSON.stringify(msg); for (const w of sockets.get(k) || []) w.send(s); };
const push = (...keys) => new Set(keys).forEach((k) => online(k) && send(k, viewFor(k)));
let presence = null;
const pushAll = () => { presence ??= setTimeout(() => { presence = null; push(...sockets.keys()); }, 150); };

function start(c, joiner) {
  const g = newGame({ id: randomUUID(), from: c.from, to: joiner, color: c.color, tc: c.tc, now: Date.now() });
  games.set(g.id, g); challenges.delete(c.id); save(); push(...g.players);
  return { gameId: g.id };
}
function addChallenge(me, a, extra) {
  if ([...challenges.values()].filter((c) => keyOf(c.from) === me).length >= 5) throw new Error('You already have five open invitations. Cancel one first.');
  const c = { from: players.get(me).name, to: null, code: null, tc: Object.hasOwn(TIME_CONTROLS, a.tc) ? a.tc : 'none', color: ['w', 'b'].includes(a.color) ? a.color : 'r', at: Date.now(), ...extra };
  challenges.set(c.id, c);
  return c;
}

const ops = {
  challenge(me, a) {
    const to = keyOf(String(a.to || ''));
    if (to === me) throw new Error('That is your own username.');
    if (!players.has(to)) throw new Error('Nobody here uses that username.');
    if (!online(to)) throw new Error(`${players.get(to).name} is not online right now.`);
    if ([...challenges.values()].some((c) => c.to && keyOf(c.from) === me && keyOf(c.to) === to)) throw new Error('You have already challenged them.');
    addChallenge(me, a, { id: randomUUID(), to: players.get(to).name });
    push(me, to);
  },
  room(me, a) {
    let code; do code = roomCode(); while (challenges.has(code));
    addChallenge(me, a, { id: code, code });
    push(me);
    return { code };
  },
  join(me, a) {
    const c = challenges.get(cleanCode(a.code));
    if (!c?.code) throw new Error('No open room has that code. Check it with your friend.');
    if (keyOf(c.from) === me) throw new Error('That is your own room. Send the code to a friend.');
    return start(c, players.get(me).name);
  },
  answer(me, a) {
    const c = challenges.get(a.id);
    if (!c?.to || keyOf(c.to) !== me) throw new Error('That challenge is no longer open.');
    if (a.accept) return start(c, c.to);
    challenges.delete(c.id);
    send(keyOf(c.from), { type: 'notice', text: `${c.to} declined your challenge.` });
    push(me, keyOf(c.from));
  },
  cancel(me, a) {
    const c = challenges.get(a.id);
    if (!c || keyOf(c.from) !== me) return;
    challenges.delete(c.id);
    push(me, ...(c.to ? [keyOf(c.to)] : []));
  },
  act(me, a) {
    const g = games.get(a.gameId);
    if (!g) throw new Error('That game no longer exists.');
    games.set(g.id, act(g, me, a.action || {}, Date.now()));
    save(); push(...g.players);
  },
};

function login(ws, { name, token }) {
  if (!validName(name)) throw new Error('Use 2 to 16 letters, numbers, - or _.');
  if (typeof token !== 'string' || token.length < 16 || token.length > 64) throw new Error('Bad sign-in.');
  const k = keyOf(name), p = players.get(k);
  if (p && p.token !== token) {
    const e = new Error('That username is taken. Try another.'); e.code = 'taken'; throw e;
  }
  leave(ws);
  players.set(k, { name: p?.name || name, token, seen: Date.now() });
  ws.key = k;
  sockets.set(k, (sockets.get(k) || new Set()).add(ws));
  save(); push(k); pushAll();
  return { name: players.get(k).name };
}
function leave(ws) {
  const set = sockets.get(ws.key);
  if (!set) return;
  set.delete(ws);
  if (!set.size) { sockets.delete(ws.key); players.get(ws.key).seen = Date.now(); }
  ws.key = null; pushAll();
}

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', (ws) => {
  ws.alive = true; ws.count = 0;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => leave(ws));
  ws.on('message', (raw) => {
    if (++ws.count > 100) return ws.close(1008, 'Too many messages');
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    const a = m.args && typeof m.args === 'object' ? m.args : {};
    try {
      let r;
      if (m.op === 'login') r = login(ws, a);
      else if (!ws.key) throw new Error('Choose a username first.');
      else if (Object.hasOwn(ops, m.op)) r = ops[m.op](ws.key, a);
      else throw new Error('Unknown request.');
      ws.send(JSON.stringify({ type: 'reply', id: m.id, data: r || {} }));
    } catch (e) { ws.send(JSON.stringify({ type: 'reply', id: m.id, error: e.message, code: e.code })); }
  });
});

setInterval(() => { // clocks
  const now = Date.now();
  for (const g of games.values()) if (g.clock && g.status === 'active') {
    try { games.set(g.id, act(g, g.white, { type: 'flag' }, now)); save(); push(...g.players); } catch { /* time left */ }
  }
}, 500);
setInterval(() => { // dead sockets and old records
  const now = Date.now();
  for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.count = 0; ws.ping(); } }
  for (const c of challenges.values()) if (now - c.at > (c.code ? ROOM_TTL : CHALLENGE_TTL)) { challenges.delete(c.id); push(keyOf(c.from), c.to ? keyOf(c.to) : ''); }
  for (const g of games.values()) if (now - g.updated > (g.status === 'active' ? 14 : 1) * DAY) games.delete(g.id);
  for (const [k, p] of players) if (!online(k) && now - p.seen > 30 * DAY) players.delete(k);
}, 20000);

server.listen(PORT, () => console.log(`Chess club open at http://localhost:${PORT}`));
