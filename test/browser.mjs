// Two real browsers against the real server: node test/browser.mjs people|bot|shared [screenshot dir]
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const part = process.argv[2], out = process.argv[3] || '/tmp', PORT = { people: 3457, bot: 3458, shared: 3459 }[part], DATA = `${out}/test-${part}.json`, URL_ = `http://localhost:${PORT}/`;
rmSync(DATA, { force: true });
const srv = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT, DATA_FILE: DATA }, stdio: 'inherit' });
await new Promise((r) => setTimeout(r, 700));
const browser = await chromium.launch(), errors = [];
const open = async (name, opts = {}, hash = '') => {
  const p = await (await browser.newContext({ viewport: { width: 1200, height: 800 }, ...opts })).newPage();
  p.setDefaultTimeout(6000);
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  await p.goto(URL_ + hash, { waitUntil: 'domcontentloaded' });
  if (name) { await p.fill('#name', name); await p.click('#join button'); }
  return p;
};
// A stand-in for the artifact's db, user and room, shared by every page of this run.
const docs = new Map(), pages = new Map();
const tell = () => { for (const p of pages.keys()) p.evaluate(() => window.__poke?.()).catch(() => {}); };
async function openShared(name) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } }), p = await ctx.newPage();
  p.setDefaultTimeout(6000); p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  pages.set(p, null);
  await p.exposeFunction('__db', (op, path, data) => {
    if (op === 'get') return docs.get(path) ?? null;
    if (op === 'all') return [...docs].filter(([k]) => k.startsWith(path + '/')).map(([k, v]) => [k.slice(path.length + 1), v]);
    if (op === 'set') docs.set(path, data);
    if (op === 'update') docs.set(path, { ...docs.get(path), ...data });
    if (op === 'delete') docs.delete(path);
    if (op === 'here') { pages.set(p, data); }
    if (op === 'peers') return [...pages].filter(([, v]) => v).map(([q, v]) => ({ sameTab: q === p, presence: v }));
    tell();
  });
  await p.addInitScript((uid) => {
    const subs = new Set(); window.__poke = () => subs.forEach((f) => f());
    const snap = (id, d) => ({ id, exists: !!d, data: () => d ?? undefined, metadata: { fromCache: false } });
    const query = (path, fs = []) => ({
      where: (f, op, v) => query(path, [...fs, [f, op, v]]),
      onSnapshot(next) { let was; const f = async () => { const r = (await window.__db('all', path)).filter(([, d]) => fs.every(([k, op, v]) => (op === '==' ? d[k] === v : d[k]?.includes(v)))); const j = JSON.stringify(r); if (j !== was) { was = j; next({ docs: r.map(([id, d]) => snap(id, d)) }); } }; subs.add(f); f(); return () => subs.delete(f); },
    });
    const doc = (path) => ({ get: async () => snap(path.split('/').at(-1), await window.__db('get', path)), set: (d) => window.__db('set', path, d), update: (d) => window.__db('update', path, d), delete: () => window.__db('delete', path), acquire: async () => ({ acquired: true }) });
    let peers = []; const caps = {
      db: { doc, collection: (p) => query(p) }, user: { id: async () => uid },
      room: { peers: () => peers, presence: (d) => window.__db('here', '', d), onPeers: (h) => { subs.add(async () => { const n = await window.__db('peers'); if (JSON.stringify(n) !== JSON.stringify(peers)) { peers = n; h({}); } }); } },
    };
    window.claude = { use: async (n) => caps[n] ?? null };
  }, 'u-' + name);
  await p.goto(URL_, { waitUntil: 'domcontentloaded' }); await p.fill('#name', name); await p.click('#join button'); await p.click('#tabHuman');
  return p;
}
const sq = (p, s) => p.locator(`.squares [data-sq=${s}]`);
const mv = async (p, a, b) => { for (const s of [a, b]) { const r = await sq(p, s).boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); } };
const status = (p, t) => p.locator('#status', { hasText: t }).waitFor();
const step = async (n, f) => { await f(); console.log('ok', n); };
try {
  if (part === 'people') {
  const a = await open('Ann'), b = await open('Bob');
  await step('taken username is refused', async () => { const c = await open('ann'); await c.locator('#joinError', { hasText: 'taken' }).waitFor(); });
  await step('challenge by username, play to mate', async () => {
    await a.click('#tabHuman'); await a.selectOption('#hcolor', 'w'); await a.fill('#opp', 'bob'); await a.click('#chal button');
    await a.screenshot({ path: `${out}/human.png` });
    await b.locator('#toasts .main').click();
    await status(a, 'Your move'); await status(b, 'Waiting for Ann');
    const ms = [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']];
    for (const [i, m] of ms.entries()) { const p = i % 2 ? b : a; await status(p, 'Your move'); await mv(p, ...m); }
    await status(b, 'You won'); await status(a, 'Bob won');
    await a.screenshot({ path: `${out}/mate.png` });
  });
  await step('rematch swaps colours; resign', async () => {
    await a.click('text=Rematch'); await b.locator('#toasts .main').click();
    await status(b, 'Your move');
    await a.click('text=Resign'); await a.click('text=Really resign?'); await status(b, 'You won');
  });
  await step('room code by link; draw; refresh keeps the game', async () => {
    await a.click('text=Back to lobby'); await a.click('#mkRoom');
    const code = await a.locator('.code').textContent(); assert.match(code, /^[A-Z0-9]{5}$/);
    await a.screenshot({ path: `${out}/room.png` });
    const c = await open('Cat', {}, `#room-${code}`);
    await a.locator('#game:not([hidden])').waitFor(); await c.locator('#game:not([hidden])').waitFor();
    await c.reload({ waitUntil: 'domcontentloaded' }); await c.locator('#live .main').first().click();
    await c.click('text=Offer draw'); await a.click('#offer .main'); await status(c, 'Draw');
  });
  await step('typed room code; wrong code explained', async () => {
    await b.click('text=Back to lobby'); await b.click('#tabHuman'); await b.fill('#code', 'zzzzz'); await b.click('#roomJoin button'); await b.locator('#humanError', { hasText: 'No open room' }).waitFor();
    await a.click('text=Back to lobby'); await a.click('#mkRoom');
    await b.fill('#code', (await a.locator('.code').textContent()).toLowerCase()); await b.click('#roomJoin button'); await b.locator('#game:not([hidden])').waitFor();
  });
  }
  if (part === 'bot') {
  const d = await open('Dee');
  await step('bot plays the chosen opening at top level, then thinks', async () => {
    await d.click('text=Extremely good'); await d.click('text=Caro-Kann'); await d.waitForTimeout(1500);
    await d.screenshot({ path: `${out}/lobby.png` });
    await d.click('text=Start game');
    const move = async (m, n) => { await status(d, 'Your move'); await mv(d, ...m); await d.locator('#moves button').nth(n).waitFor(); };
    await move(['e2', 'e4'], 1); await move(['d2', 'd4'], 3);
    assert.deepEqual((await d.locator('#moves button').allTextContents()).slice(0, 4), ['e4', 'c6', 'd4', 'd5']);
    await move(['h2', 'h4'], 5); // out of book: Stockfish must answer
    assert.match(await d.textContent('#sub'), /thinks for itself/);
    await status(d, 'Your move'); await d.click('text=Hint'); await d.locator('.squares .hint').first().waitFor();
    await d.screenshot({ path: `${out}/bot.png` });
    await d.click('text=Take back'); assert.equal(await d.locator('#moves button').count(), 4);
  });
  await step('bot as White opens; drag works', async () => {
    await d.click('text=Back to lobby'); await d.click('#colors >> text=Black'); await d.click('text=London System'); await d.click('text=Start game');
    await status(d, 'Your move');
    const f = await sq(d, 'd7').boundingBox(), t = await sq(d, 'd5').boundingBox(), h = f.width / 2;
    await d.mouse.move(f.x + h, f.y + h); await d.mouse.down(); await d.mouse.move(t.x + h, t.y + h, { steps: 5 }); await d.mouse.up();
    await d.locator('#moves button').nth(2).waitFor();
    assert.deepEqual(await d.locator('#moves button').allTextContents(), ['d4', 'd5', 'Bf4']);
  });
  await step('phone width has no sideways scroll', async () => {
    const m = await open('', { viewport: { width: 360, height: 760 } });
    await m.screenshot({ path: `${out}/phone-join.png` });
    await m.fill('#name', 'Pho'); await m.click('#join button'); await m.locator('#botPane').waitFor(); await m.waitForTimeout(500);
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await m.screenshot({ path: `${out}/phone-lobby.png`, fullPage: true });
    await m.click('text=Start game'); await status(m, 'Your move');
    assert.ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await m.screenshot({ path: `${out}/phone-game.png` });
  });
  }
  if (part === 'shared') {
    const a = await openShared('Ann'), b = await openShared('Bob');
    await step('shared: challenge, decline, accept', async () => {
      await a.locator('#online button', { hasText: 'Bob' }).waitFor();
      await a.selectOption('#hcolor', 'w'); await a.fill('#opp', 'BOB'); await a.click('#chal button');
      await b.click('#toasts >> text=Decline'); await a.locator('#toasts', { hasText: 'Bob declined' }).waitFor();
      await a.fill('#opp', 'bob'); await a.click('#chal button'); await b.locator('#toasts .main').click();
    });
    await step('shared: play to mate on the clock', async () => {
      for (const [i, m] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']].entries()) { const p = i % 2 ? b : a; await status(p, 'Your move'); await mv(p, ...m); }
      await status(b, 'You won'); await status(a, 'Bob won');
      assert.match(await a.locator('#top time').textContent(), /^(10:00|9:5\d)$/);
    });
    await step('shared: room code', async () => {
      await a.click('text=Back to lobby'); await b.click('text=Back to lobby'); await a.click('#mkRoom');
      await b.fill('#code', await a.locator('.code').textContent()); await b.click('#roomJoin button');
      await status(a, 'Your move'); await status(b, 'Waiting for Ann');
      assert.equal([...docs.keys()].filter((k) => k.startsWith('challenges/')).length, 0);
    });
    await step('shared: taken name', async () => { docs.set('players/zed', { name: 'Zed', owner: 'x' }); await a.click('#who'); await a.fill('#name', 'zed'); await a.click('#join button'); await a.locator('#joinError', { hasText: 'taken' }).waitFor(); });
  }
  await (await open('')).screenshot({ path: `${out}/join.png` });
  assert.deepEqual(errors, []); console.log('no page errors');
} finally { await browser.close(); srv.kill(); }
