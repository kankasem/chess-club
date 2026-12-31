import { Chess } from './vendor/chess.js';
import { act, chessFrom, outcome, sideOf, turnOf, ticking, remaining, validName, keyOf, cleanCode } from './core.js';
import { OPENINGS, openingById, bookMoves, previewMoves } from './openings.js';
import { LEVELS, loadEngine } from './bot.js';
import { pieceSVG } from './pieces.js';
import { Board } from './board.js';
import { connect } from './net.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('chess.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('chess.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
const session = {
  get(k) { try { return sessionStorage.getItem('chess.' + k); } catch { return null; } },
  set(k, v) { try { sessionStorage.setItem('chess.' + k, v); } catch { /* private mode */ } },
};
const SIDE = { w: 'White', b: 'Black' };
const token = store.get('token') || crypto.randomUUID();
store.set('token', token);

// ---------------------------------------------------------------- state
let screen = 'join', tab = 'bot', me = null, sound = store.get('sound', true);
let setup = { level: 2, color: 'w', opening: 'none', ...store.get('setup', {}) };
if (!LEVELS.some((l) => l.id === setup.level)) setup.level = 2;
let bot = store.get('botGame');              // {level,color,opening,moves,book,over,result,reason}
let mode = 'bot', gameId = null;             // which game the board shows
let net = null, link = 'off', world = { online: [], challenges: [], games: [] };
let ply = null, flip = false, hint = null, thinking = false, engineError = null, run = 0;
const known = new Set(); let firstState = true;
const over = new Set(); // finished human games already announced

const human = () => world.games.find((g) => g.id === gameId);
const cur = () => (mode === 'bot' ? bot : human());
const mySide = (g) => (mode === 'bot' ? g.color : sideOf(g, me));
const isOver = (g) => (mode === 'bot' ? g.over : g.status === 'over');

// ---------------------------------------------------------------- sound
let audio;
function click(kind) {
  if (!sound) return;
  try {
    audio ??= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    const hit = (at, f, v) => {
      const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + at;
      o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f / 2.5, t + 0.06);
      g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.1);
    };
    if (kind === 'end') [0, 0.12, 0.24].forEach((t, i) => hit(t, 520 - i * 90, 0.25));
    else { hit(0, kind === 'take' ? 260 : 380, 0.4); if (kind === 'check') hit(0.08, 620, 0.25); }
  } catch { /* no audio here */ }
}
const moveSound = (c) => { const m = c.history({ verbose: true }).at(-1); click(c.isGameOver() ? 'end' : c.inCheck() ? 'check' : m?.captured ? 'take' : 'move'); };

// ---------------------------------------------------------------- toasts
function toast(text, ...buttons) {
  const t = el('div', { className: buttons.length ? 'card' : 'card note' }, el('span', { textContent: text }));
  const close = () => t.remove();
  buttons.forEach(([label, fn, main]) => t.append(el('button', { type: 'button', textContent: label, className: main ? 'main' : '', onclick: () => { close(); fn(); } })));
  if (!buttons.length) { t.append(el('button', { type: 'button', textContent: 'OK', onclick: close })); setTimeout(close, 7000); }
  $('toasts').append(t);
  return t;
}

// ---------------------------------------------------------------- board
const board = new Board($('board'), (uci) => (mode === 'bot' ? botUserMove(uci) : humanMove(uci)));
let previewRun = 0;
async function preview() {
  const id = ++previewRun, o = openingById(setup.opening), c = new Chess();
  if (!o) { paintLobbyBoard(c, null, setup.color === 'b'); return; }
  const white = o.side === 'b';
  for (const san of [null, ...previewMoves(o.id)]) {
    let last = null;
    if (san) { const m = c.move(san); last = [m.from, m.to]; }
    paintLobbyBoard(c, last, !white);
    await wait(san ? 260 : 60);
    if (id !== previewRun || screen === 'game') return;
  }
}
function paintLobbyBoard(chess, last, f) {
  board.set({ chess, last, flip: f });
  const o = openingById(setup.opening);
  name('top', ''); name('bottom', screen === 'lobby' && tab === 'bot' ? (o ? o.name : 'Bot’s choice of opening') : '');
}
function name(id, text, taken = '', clock = null) {
  const p = $(id); p.children[0].textContent = text; p.children[1].innerHTML = taken; p.children[2].hidden = clock === null;
}
function takenHTML(chess, side) { // what `side` has captured
  const n = { p: 8, n: 2, b: 2, r: 2, q: 1 }, val = { p: 1, n: 3, b: 3, r: 5, q: 9 }, foe = side === 'w' ? 'b' : 'w';
  const count = { w: { ...n }, b: { ...n } }; let diff = 0;
  chess.board().flat().forEach((p) => { if (p && p.type !== 'k') { count[p.color][p.type]--; diff += p.color === side ? val[p.type] : -val[p.type]; } });
  return Object.keys(n).map((t) => pieceSVG(foe, t).repeat(Math.max(0, count[foe][t]))).join('') + (diff > 0 ? `<i>+${diff}</i>` : '');
}

// ---------------------------------------------------------------- render
function show(s) {
  screen = s; document.body.dataset.screen = s;
  $('join').hidden = s !== 'join'; $('lobby').hidden = s !== 'lobby'; $('game').hidden = s !== 'game';
  $('who').hidden = !me; $('who').textContent = me ? `${me} (change)` : '';
  if (s === 'lobby') renderLobby();
  if (s === 'game') renderGame(); else preview();
}
const pick = (group, value, label, checked, on) => {
  const i = el('input', { type: 'radio', name: group, value, checked, onchange: () => on(value) });
  return el('label', { className: 'pick' }, i, label);
};
function renderSetup() {
  store.set('setup', setup);
  const l = LEVELS.find((x) => x.id === setup.level);
  $('levelNote').textContent = l.note;
  const o = openingById(setup.opening);
  $('openNote').textContent = o ? o.about : setup.opening === 'surprise' ? 'A random opening from this list. You find out which as it plays.' : 'The bot works out its own first moves.';
}
function renderOpenings() {
  const side = setup.color === 'w' ? 'b' : setup.color === 'b' ? 'w' : null;
  const o = openingById(setup.opening);
  if (o && side && o.side !== side) setup.opening = 'none';
  const choose = (v) => { setup.opening = v; renderSetup(); preview(); };
  const chip = (v, n) => pick('opening', v, n, setup.opening === v, choose);
  const group = (s) => OPENINGS.filter((x) => x.side === s).map((x) => chip(x.id, x.name));
  $('openLegend').textContent = side ? `Opening the bot plays as ${SIDE[side]}` : 'Opening the bot plays';
  $('openings').replaceChildren(chip('none', 'Bot decides'), chip('surprise', 'Surprise me'),
    ...(side ? group(side) : [el('h3', { textContent: 'Bot takes White, you get Black' }), ...group('w'), el('h3', { textContent: 'Bot takes Black, you get White' }), ...group('b')]));
}
function buildSetup() {
  $('levels').replaceChildren(...LEVELS.map((l) => pick('level', l.id, l.name, l.id === setup.level, () => { setup.level = l.id; renderSetup(); })));
  $('colors').replaceChildren(...[['w', 'White'], ['r', 'Random'], ['b', 'Black']].map(([v, n]) => pick('color', v, n, v === setup.color, () => { setup.color = v; renderOpenings(); renderSetup(); preview(); })));
  renderOpenings(); renderSetup();
}
function renderLobby() {
  $('tabBot').setAttribute('aria-selected', tab === 'bot'); $('tabHuman').setAttribute('aria-selected', tab === 'human');
  $('botPane').hidden = tab !== 'bot'; $('humanPane').hidden = tab !== 'human';
  $('resumeBot').hidden = !bot || bot.over;
  const off = link !== 'on';
  $('netNote').hidden = !off; $('netNote').textContent = link === 'connecting' ? 'Connecting to the other players…' : off ? link : '';
  document.querySelectorAll('#chal button,#roomJoin button,#mkRoom').forEach((b) => { b.disabled = off; });

  const cards = [];
  for (const g of world.games.filter((x) => x.status === 'active')) {
    const s = sideOf(g, me), foe = s === 'w' ? g.black : g.white;
    cards.push(el('div', { className: 'card' }, el('span', { textContent: `Game with ${foe}. ${turnOf(g) === s ? 'Your move.' : 'Their move.'}` }), el('button', { type: 'button', className: 'main', textContent: 'Open', onclick: () => openHuman(g.id) })));
  }
  for (const c of world.challenges.filter((x) => keyOf(x.from) === keyOf(me || ''))) {
    const cancel = el('button', { type: 'button', textContent: 'Cancel', onclick: () => tryNet(() => net.cancel(c.id)) });
    if (c.code) {
      const copy = el('button', { type: 'button', className: 'main', textContent: net.links ? 'Copy link' : 'Copy code' });
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(net.links ? `${location.href.split('#')[0]}#room-${c.code}` : c.code); copy.textContent = 'Copied'; }
        catch { copy.textContent = 'Copy it by hand'; }
      };
      cards.push(el('div', { className: 'card' }, el('span', {}, 'Waiting for a friend to enter ', el('div', { className: 'code', textContent: c.code })), copy, cancel));
    } else cards.push(el('div', { className: 'card' }, el('span', { textContent: `Waiting for ${c.to} to answer` }), cancel));
  }
  $('live').replaceChildren(...cards);
  const names = world.online;
  $('online').replaceChildren(...(off || !names ? [] : names.length
    ? ['Online now', ...names.slice(0, 30).map((n) => el('button', { type: 'button', textContent: n, onclick: () => { $('opp').value = n; $('chal').requestSubmit(); } }))]
    : ['Nobody else is online yet. Create a room and send a friend the code.']));
}

const REASON = { '1-0': 'White wins', '0-1': 'Black wins', '1/2-1/2': 'Draw' };
function renderGame() {
  const g = cur();
  if (!g) return show('lobby');
  const side = mySide(g), full = chessFrom(g.moves), n = g.moves.length, at = ply ?? n, live = at === n;
  const chess = live ? full : chessFrom(g.moves.slice(0, at));
  const lastU = g.moves[at - 1], done = isOver(g), myTurn = !done && full.turn() === side;
  const view = flip ? (side === 'w' ? 'b' : 'w') : side;
  board.set({ chess, flip: view === 'b', movable: live && myTurn ? side : null, last: lastU ? [lastU.slice(0, 2), lastU.slice(2, 4)] : null, hint: live ? hint : null });

  const lvl = mode === 'bot' && LEVELS.find((l) => l.id === g.level);
  const foe = mode === 'bot' ? `${lvl.name} bot` : side === 'w' ? g.black : g.white;
  const away = mode === 'human' && !done && world.online && !world.online.some((x) => keyOf(x) === keyOf(foe));
  const label = { [side]: me || 'You', [side === 'w' ? 'b' : 'w']: foe + (away ? ' (away)' : '') };
  const low = view, high = view === 'w' ? 'b' : 'w';
  name('top', label[high], takenHTML(chess, high), g.clock ? 1 : null); name('bottom', label[low], takenHTML(chess, low), g.clock ? 1 : null);
  $('top').dataset.side = high; $('bottom').dataset.side = low; drawClocks();

  let status, sub = '';
  if (done) {
    const won = (g.result === '1-0' ? 'w' : g.result === '0-1' ? 'b' : null);
    status = !won ? 'Draw' : won === side ? 'You won' : `${foe} won`;
    sub = `${REASON[g.result]} by ${g.reason}.`;
    if (g.reason?.startsWith('timeout against')) sub = 'Draw: time ran out against a lone king.';
  } else if (engineError && mode === 'bot') { status = 'The bot is stuck'; sub = engineError; }
  else { status = myTurn ? (full.inCheck() ? 'You are in check' : 'Your move') : mode === 'bot' ? 'Bot is thinking' : `Waiting for ${foe}`; }
  if (mode === 'bot' && !done && !engineError) {
    const o = openingById(g.opening);
    if (o) sub = { on: g.surprise && n < 4 ? 'The bot has a surprise opening in mind.' : `The bot is playing the ${o.name}.`, done: `${o.name} played. From here the bot thinks for itself.`, off: `Your moves lead away from the ${o.name}, so the bot is thinking for itself. ${o.about}` }[g.book];
  }
  if (mode === 'human' && !done) sub = link !== 'on' ? 'Connection lost. Trying to get back in…' : g.draw === side ? 'You offered a draw.' : g.clock && n < 2 ? 'Clocks start after both sides have moved.' : '';
  if (!live) sub = 'You are looking back. Go to the latest position to play on.';
  $('status').textContent = status; $('sub').textContent = sub;

  const offered = mode === 'human' && !done && g.draw && g.draw !== side;
  $('offer').hidden = !offered;
  if (offered) $('offer').replaceChildren(el('span', { textContent: `${foe} offers a draw` }), el('button', { className: 'main', textContent: 'Accept', onclick: () => send({ type: 'draw' }) }), el('button', { textContent: 'Decline', onclick: () => send({ type: 'decline' }) }));

  const rows = [], san = full.history();
  san.forEach((s, i) => {
    if (i % 2 === 0) rows.push(el('span', { textContent: i / 2 + 1 }));
    const b = el('button', { type: 'button', textContent: s, onclick: () => go(i + 1) });
    if (at === i + 1) b.setAttribute('aria-current', 'true');
    rows.push(b);
  });
  $('moves').replaceChildren(...(rows.length ? rows : [el('p', { textContent: 'Moves appear here.' })]));
  const c = $('moves').querySelector('[aria-current]');
  if (c) $('moves').scrollTop = c.offsetTop - $('moves').offsetTop - 100;
  renderActs(g, done, myTurn);
}
function renderActs(g, done, myTurn) {
  const b = (text, fn, o = {}) => el('button', { type: 'button', textContent: text, onclick: fn, ...o });
  const sure = (text, again, fn) => b(text, (e) => { if (e.target.dataset.sure) fn(); else { e.target.dataset.sure = 1; e.target.textContent = again; setTimeout(() => { delete e.target.dataset.sure; e.target.textContent = text; }, 3500); } });
  const pgn = b('Copy PGN', async (e) => { try { await navigator.clipboard.writeText(toPGN(g)); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Copying is blocked here'; } });
  const lobby = b('Back to lobby', () => { ply = null; show('lobby'); });
  const a = [];
  if (mode === 'bot') {
    if (engineError && !done) a.push(b('Try again', () => { engineError = null; renderGame(); botTurn(); }, { className: 'main' }));
    if (done) a.push(b('Play again', () => startBot(), { className: 'main' }));
    else a.push(b(thinking === 'hint' ? 'Looking…' : 'Hint', getHint, { disabled: !myTurn || !!thinking }));
    a.push(b('Take back', takeBack, { disabled: g.moves.length < (g.color === 'w' ? 1 : 2) }));
    if (!done) a.push(sure('Resign', 'Really resign?', () => { run++; thinking = false; Object.assign(bot, { over: true, result: g.color === 'w' ? '0-1' : '1-0', reason: 'resignation' }); saveBot(); click('end'); renderGame(); }));
  } else if (done) {
    const s = sideOf(g, me);
    a.push(b('Rematch', async () => { if (await tryNet(() => net.challenge({ to: s === 'w' ? g.black : g.white, tc: g.tc, color: s === 'w' ? 'b' : 'w' }))) toast('Rematch sent. The game opens when they accept.'); }, { className: 'main' }));
  } else {
    a.push(b('Offer draw', () => send({ type: 'draw' }), { disabled: g.draw === sideOf(g, me) }), sure('Resign', 'Really resign?', () => send({ type: 'resign' })));
  }
  $('acts').replaceChildren(...a, pgn, lobby);
}
function toPGN(g) {
  const c = chessFrom(g.moves), foe = mode === 'bot' ? `Stockfish (${LEVELS.find((l) => l.id === g.level).name})` : null;
  const d = new Date(), date = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('.');
  c.setHeader('Event', 'Chess club game'); c.setHeader('Date', date);
  c.setHeader('White', mode === 'bot' ? (g.color === 'w' ? me : foe) : g.white); c.setHeader('Black', mode === 'bot' ? (g.color === 'b' ? me : foe) : g.black);
  c.setHeader('Result', g.result || '*');
  return c.pgn();
}
function go(to) {
  const n = cur()?.moves.length; if (n === undefined) return;
  const at = ply ?? n;
  const p = { first: 0, prev: at - 1, next: at + 1, last: n }[to] ?? to;
  ply = p >= n ? null : Math.max(0, p);
  renderGame();
}
const fmt = (ms) => { if (ms < 10000) return '0:0' + (Math.floor(ms / 100) / 10).toFixed(1); const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
let flagAt = 0;
function drawClocks() {
  const g = mode === 'human' && screen === 'game' ? human() : null;
  if (!g?.clock) return;
  const now = Date.now() + (g.skew || 0), turn = turnOf(g);
  for (const id of ['top', 'bottom']) {
    const s = $(id).dataset.side, t = $(id).children[2], left = remaining(g, s, now);
    t.textContent = fmt(left); t.classList.toggle('run', ticking(g) && turn === s); t.classList.toggle('low', ticking(g) && turn === s && left < 20000);
  }
  if (ticking(g) && remaining(g, turn, now) <= 0 && Date.now() - flagAt > 2000) { flagAt = Date.now(); net.act(g.id, { type: 'flag' }).catch(() => {}); }
}
setInterval(drawClocks, 100);

// ---------------------------------------------------------------- bot games
const saveBot = () => store.set('botGame', bot);
function startBot() {
  let { color, opening, level } = setup, surprise = false;
  if (color === 'r') color = openingById(opening) ? (openingById(opening).side === 'w' ? 'b' : 'w') : Math.random() < 0.5 ? 'w' : 'b';
  if (opening === 'surprise') { const list = OPENINGS.filter((o) => o.side !== color); opening = list[Math.floor(Math.random() * list.length)].id; surprise = true; }
  bot = { level, color, opening: openingById(opening) ? opening : null, surprise, moves: [], book: 'on', over: false, result: null, reason: null };
  run++; thinking = false; saveBot();
  loadEngine().then((e) => e.newGame()).catch(() => {});
  openBot();
}
function openBot() { mode = 'bot'; ply = null; flip = false; hint = null; engineError = null; show('game'); scrollTo(0, 0); botTurn(); }
function pushBot(uci) {
  bot.moves.push(uci); hint = null;
  const c = chessFrom(bot.moves), o = outcome(c);
  if (o) Object.assign(bot, { over: true, result: o[0], reason: o[1] });
  saveBot(); moveSound(c);
  if (mode === 'bot' && screen === 'game') renderGame();
}
function botUserMove(uci) { if (thinking === 'hint') { run++; thinking = false; } pushBot(uci); botTurn(); }
async function botTurn() {
  if (!bot || bot.over || thinking) return;
  const c = chessFrom(bot.moves);
  if (c.turn() === bot.color) return;
  const id = ++run, began = Date.now();
  thinking = 'move';
  try {
    let uci;
    const book = bot.opening ? bookMoves(bot.opening, c) : [];
    if (book.length) {
      bot.book = 'on';
      const m = c.move(Math.random() < 0.6 ? book[0] : book[Math.floor(Math.random() * book.length)]);
      uci = m.lan;
    } else {
      if (bot.opening && bot.book === 'on') bot.book = bot.moves.length + 1 >= openingById(bot.opening).show ? 'done' : 'off';
      if (screen === 'game' && mode === 'bot') renderGame();
      const e = await loadEngine();
      if (id !== run) return;
      uci = await e.best(bot.moves, c.moves({ verbose: true }).map((m) => m.lan), LEVELS.find((l) => l.id === bot.level));
    }
    await wait(Math.max(0, 450 - (Date.now() - began)));
    if (id !== run) return;
    thinking = false; pushBot(uci);
  } catch (e) {
    if (id !== run) return;
    thinking = false; engineError = e.message;
    if (screen === 'game' && mode === 'bot') renderGame();
  }
}
function takeBack() {
  run++; thinking = false; engineError = null; hint = null; ply = null;
  const mine = bot.color === 'w' ? 0 : 1;
  do bot.moves.pop(); while (bot.moves.length && bot.moves.length % 2 !== mine);
  Object.assign(bot, { over: false, result: null, reason: null, book: 'on' });
  saveBot(); renderGame(); botTurn();
}
async function getHint() {
  const id = ++run; thinking = 'hint'; renderGame();
  try {
    const u = await (await loadEngine()).best(bot.moves, [], { ms: 500 });
    if (id !== run) return;
    hint = [u.slice(0, 2), u.slice(2, 4)];
  } catch (e) { if (id === run) toast(e.message); }
  if (id === run) { thinking = false; if (screen === 'game' && mode === 'bot') renderGame(); }
}

// ---------------------------------------------------------------- playing people
async function tryNet(fn) {
  $('humanError').textContent = '';
  try { return (await fn()) || true; } catch (e) { if (screen === 'lobby') $('humanError').textContent = e.message; else toast(e.message); return false; }
}
function openHuman(id) { mode = 'human'; gameId = id; ply = null; flip = false; hint = null; document.querySelectorAll('.note').forEach((t) => t.remove()); show('game'); scrollTo(0, 0); }
async function send(action) { await tryNet(() => net.act(gameId, action)); if (screen === 'game') renderGame(); }
async function humanMove(uci) {
  const g = human(), i = world.games.indexOf(g);
  try { // show it at once; the reply brings the agreed state
    world.games[i] = { ...act(g, me, { type: 'move', uci }, Date.now() + (g.skew || 0)), skew: g.skew };
    moveSound(chessFrom(world.games[i].moves)); renderGame();
    await net.act(g.id, { type: 'move', uci });
  } catch (e) {
    const j = world.games.findIndex((x) => x.id === g.id);
    if (j >= 0 && world.games[j].moves.length === g.moves.length + 1 && world.games[j].moves.at(-1) === uci) world.games[j] = g;
    toast(e.message); if (screen === 'game') renderGame();
  }
}
const invites = new Map();
function onState(s) {
  const before = human();
  world = s; me = s.me;
  for (const g of s.games) {
    if (known.has(g.id)) continue;
    known.add(g.id);
    if (g.status !== 'active') { over.add(g.id); continue; }
    const s1 = sideOf(g, me), foe = s1 === 'w' ? g.black : g.white;
    const busy = screen === 'game' && cur() && !isOver(cur());
    if (firstState) tab = 'human'; else if (busy) toast(`Your game with ${foe} has started.`, ['Open it', () => openHuman(g.id), true]);
    else { openHuman(g.id); click('move'); }
  }
  firstState = false;
  const inbox = s.challenges.filter((c) => c.to && keyOf(c.to) === keyOf(me || ''));
  for (const [id, t] of invites) if (!inbox.some((c) => c.id === id)) { t.remove(); invites.delete(id); }
  for (const c of inbox) if (!invites.has(c.id)) {
    const you = c.color === 'w' ? 'you play Black' : c.color === 'b' ? 'you play White' : 'random colours';
    invites.set(c.id, toast(`${c.from} challenges you: ${c.tc === 'none' ? 'no clock' : c.tc}, ${you}`, ['Play', () => tryNet(() => net.answer(c.id, true)), true], ['Decline', () => tryNet(() => net.answer(c.id, false))]));
    click('check');
  }
  const g = human();
  if (g && before && g.moves.length > before.moves.length) { ply = null; moveSound(chessFrom(g.moves)); }
  if (g?.status === 'over' && !over.has(g.id)) { over.add(g.id); if (mode === 'human') click('end'); }
  if (screen === 'lobby') renderLobby();
  if (screen === 'game' && mode === 'human') renderGame();
}
const refresh = () => { if (screen === 'lobby') renderLobby(); else if (screen === 'game' && mode === 'human') renderGame(); };

async function signIn(name) {
  link = 'connecting';
  net ??= connect({ state: onState, notice: (t) => toast(t), link: (up) => { link = up ? 'on' : 'Connection lost. Trying to get back in…'; refresh(); } });
  try {
    const r = await net.login(name, token);
    me = r.name; link = 'on';
    const m = location.hash.match(/^#room-([A-Za-z0-9]{5})$/);
    if (m) { history.replaceState(null, '', location.href.split('#')[0]); tab = 'human'; $('code').value = m[1].toUpperCase(); if (screen === 'lobby') renderLobby(); await tryNet(() => net.join(m[1])); }
  } catch (e) {
    if (e.code === 'taken') throw e;
    link = `${e.message} You can still play the bot.`;
  }
  refresh();
}
async function enter(name) {
  $('joinError').textContent = '';
  const btn = $('join').querySelector('button'); btn.disabled = true;
  const prev = net && link === 'on' ? me : null;
  me = name; let entered = false;
  const taken = (e) => { me = prev; link = prev ? 'on' : 'off'; show('join'); $('joinError').textContent = e.message; };
  const go = () => { entered = true; store.set('name', me); session.set('name', me); show('lobby'); };
  const login = signIn(name);
  try {
    // Don't keep anyone waiting on a slow connection: the bot needs none.
    await Promise.race([login, wait(4000)]);
    if (screen === 'join') go(); else { store.set('name', me); session.set('name', me); show(screen); }
  } catch (e) { taken(e); }
  login.catch((e) => { if (entered) taken(e); });
  btn.disabled = false;
}

// ---------------------------------------------------------------- events
$('join').onsubmit = (e) => {
  e.preventDefault();
  const n = $('name').value.trim();
  if (!validName(n)) { $('joinError').textContent = 'Use 2 to 16 letters, numbers, - or _.'; return; }
  enter(n);
};
$('botPane').onsubmit = (e) => { e.preventDefault(); startBot(); };
$('resumeBot').onclick = openBot;
$('tabBot').onclick = () => { tab = 'bot'; renderLobby(); preview(); };
$('tabHuman').onclick = () => { tab = 'human'; renderLobby(); preview(); };
const terms = () => ({ tc: $('tc').value, color: $('hcolor').value });
$('chal').onsubmit = async (e) => {
  e.preventDefault();
  const to = $('opp').value.trim();
  if (!validName(to)) { $('humanError').textContent = 'Type the username of the person you want to play.'; return; }
  if (await tryNet(() => net.challenge({ to, ...terms() }))) $('opp').value = '';
};
$('roomJoin').onsubmit = async (e) => {
  e.preventDefault();
  if (await tryNet(() => net.join(cleanCode($('code').value)))) $('code').value = '';
};
$('mkRoom').onclick = () => tryNet(() => net.room(terms()));
$('flip').onclick = () => { flip = !flip; renderGame(); };
document.querySelector('.nav').onclick = (e) => { if (e.target.dataset.go) go(e.target.dataset.go); };
addEventListener('keydown', (e) => {
  if (screen !== 'game' || e.target.matches('input,select')) return;
  const k = { ArrowLeft: 'prev', ArrowRight: 'next', Home: 'first', End: 'last' }[e.key];
  if (k) { e.preventDefault(); go(k); }
});
$('sound').onclick = () => { sound = !sound; store.set('sound', sound); paintSound(); click('move'); };
const paintSound = () => { $('sound').textContent = sound ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', sound); };
$('who').onclick = () => { $('name').value = me; show('join'); $('name').select(); };

paintSound(); buildSetup();
$('name').value = session.get('name') || store.get('name', '');
show('join');
const back = session.get('name');
if (back && validName(back)) enter(back); else $('name').focus({ preventScroll: true });
