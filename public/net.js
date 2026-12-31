// Two ways to reach other players behind one interface:
//   serverNet: this project's own Node server over a WebSocket
//   sharedNet: the shared store of a published Claude artifact
// Both offer login, challenge, room, join, answer, cancel, act and call
// on.state({me, online, challenges, games}), on.notice(text), on.link(bool).
// Every game carries `skew`: add it to Date.now() to read its clock.
import { act, newGame, keyOf, roomCode, cleanCode, CHALLENGE_TTL, ROOM_TTL } from './core.js';

const err = (msg, code) => Object.assign(new Error(msg), { code, ours: true });
export const connect = (on) => (window.claude?.use ? sharedNet(on) : serverNet(on));

function serverNet(on) {
  const waiting = new Map();
  let ws, seq = 0, creds = null, tries = 0;
  const open = () => new Promise((res, rej) => {
    ws = new WebSocket(new URL('ws', location.href.split(/[?#]/)[0]).href.replace(/^http/, 'ws'));
    ws.onopen = () => { tries = 0; res(); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'reply') { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w?.rej(err(m.error, m.code)) : w?.res(m.data); }
      else if (m.type === 'notice') on.notice(m.text);
      else if (m.type === 'state') { const skew = m.now - Date.now(); m.games.forEach((g) => { g.skew = skew; }); on.state(m); }
    };
    ws.onclose = () => {
      rej(err('Could not reach the game server.', 'offline'));
      for (const w of waiting.values()) w.rej(err('The connection dropped. Try again.', 'offline'));
      waiting.clear();
      if (!creds) return;
      on.link(false);
      setTimeout(() => open().then(() => ask('login', creds)).then(() => on.link(true)).catch(() => {}), Math.min(15000, 500 * 2 ** tries++));
    };
  });
  const ask = (op, args) => new Promise((res, rej) => {
    if (ws?.readyState !== 1) return rej(err('You are offline. Reconnecting now.', 'offline'));
    waiting.set(++seq, { res, rej }); ws.send(JSON.stringify({ id: seq, op, args }));
  });
  return {
    links: true,
    async login(name, token) {
      if (ws?.readyState !== 1) await open();
      const r = await ask('login', { name, token });
      creds = { name: r.name, token };
      return r;
    },
    challenge: (a) => ask('challenge', a), room: (a) => ask('room', a), join: (code) => ask('join', { code }),
    answer: (id, accept) => ask('answer', { id, accept }), cancel: (id) => ask('cancel', { id }),
    act: (gameId, action) => ask('act', { gameId, action }),
  };
}

function sharedNet(on) {
  let db, room, uid, me = null, key, stop = [];
  const got = { inbox: [], outbox: [], games: [] };
  const ready = { };
  const seenAt = new Map(); // game id -> {at, skew}
  const wrap = async (p) => {
    try { return await p; } catch (e) {
      if (e.ours || !e.code) throw e;
      if (e.code === 'invalid_argument') throw err('This page is view-only for you, so you can only play the bot. Ask its owner to invite you as an editor.', 'offline');
      if (e.code === 'quota_exceeded') throw err('This page has run out of storage for games.', 'offline');
      throw err('Could not reach the other players. Try again in a moment.', 'offline');
    }
  };
  const online = () => (room ? [...new Set(room.peers().filter((p) => !p.sameTab).map((p) => p.presence.name).filter((n) => typeof n === 'string' && /^[\w-]{2,16}$/.test(n) && keyOf(n) !== key))] : null);
  const emit = () => {
    if (!me) return;
    const now = Date.now();
    const live = (c) => c.status !== 'declined' && now - c.at < (c.code ? ROOM_TTL : CHALLENGE_TTL);
    on.state({ me, online: online(), challenges: [...got.inbox, ...got.outbox].filter(live), games: got.games.filter((g) => g.status === 'active' || now - g.updated < 6e5) });
  };
  const watch = (slot, q, after) => {
    stop.push(q.onSnapshot((s) => {
      got[slot] = s.docs.map((d) => ({ ...d.data(), id: d.id })).filter((d) => d.from || d.moves);
      after?.(); ready[slot] = true; emit();
    }, () => on.link(false)));
  };
  // Clocks: devices disagree on the time, so count from when a move reached this device.
  const skewGames = () => got.games.forEach((g) => {
    if (!g.clock) { g.skew = 0; return; }
    const old = seenAt.get(g.id);
    if (!old || old.at !== g.clock.at) {
      const lag = g.clock.at - Date.now();
      seenAt.set(g.id, { at: g.clock.at, skew: ready.games ? lag : Math.max(0, lag) });
    }
    g.skew = seenAt.get(g.id).skew;
  });
  const claim = async (ref) => {
    const r = await ref.acquire({ holder: uid + Math.random(), ttlMs: 4000 });
    if (!r.acquired) throw err('Someone else just got there. Try again.');
    return (await ref.get()).data() || {};
  };
  const begin = async (c, joiner) => {
    const g = newGame({ id: 'g-' + c.id + '-' + c.at, from: c.from, to: joiner, color: c.color, tc: c.tc, now: Date.now() });
    await db.doc('games/' + g.id).set(g);
    await db.doc('challenges/' + c.id).delete();
    return { gameId: g.id };
  };
  const post = async (id, a, extra) => {
    if (got.outbox.filter((c) => c.status !== 'declined').length >= 5) throw err('You already have five open invitations. Cancel one first.');
    await db.doc('challenges/' + id).set({ from: me, fromKey: key, to: null, toKey: null, code: null, tc: a.tc, color: a.color, at: Date.now(), status: 'open', ...extra });
  };
  return {
    links: false,
    login: (name, token) => wrap((async () => {
      db ??= await window.claude.use('db');
      if (!db) throw err('Playing people needs you to be signed in to Claude.', 'offline');
      const user = await window.claude.use('user');
      uid = (await user?.id()) || token;
      const k = keyOf(name), ref = db.doc('players/' + k), cur = await ref.get();
      let rec = cur.data();
      if (rec?.owner && rec.owner !== uid) throw err('That username is taken. Try another.', 'taken');
      if (!rec?.owner) {
        rec = await claim(ref);
        if (rec.owner && rec.owner !== uid) throw err('That username is taken. Try another.', 'taken');
        if (!rec.owner) { rec = { name, owner: uid }; await ref.set(rec); }
      }
      stop.forEach((f) => f()); stop = [];
      me = rec.name; key = k; ready.games = false;
      Object.assign(got, { inbox: [], outbox: [], games: [] });
      const cs = db.collection('challenges');
      watch('inbox', cs.where('toKey', '==', key));
      watch('outbox', cs.where('fromKey', '==', key), () => {
        for (const c of got.outbox) if (c.status === 'declined') { on.notice(`${c.to} declined your challenge.`); db.doc('challenges/' + c.id).delete().catch(() => {}); }
      });
      watch('games', db.collection('games').where('players', 'array-contains', key), skewGames);
      if (!room) {
        room = await window.claude.use('room');
        if (room) room.onPeers(emit, () => { room = null; emit(); });
      }
      room?.presence({ name: me }).catch(() => {});
      return { name: me };
    })()),
    challenge: (a) => wrap((async () => {
      const k = keyOf(a.to);
      if (k === key) throw err('That is your own username.');
      const p = await db.doc('players/' + k).get();
      if (!p.data()?.owner) throw err('Nobody here uses that username.');
      if (got.outbox.some((c) => c.toKey === k && c.status === 'open' && Date.now() - c.at < CHALLENGE_TTL)) throw err('You have already challenged them.');
      await post(crypto.randomUUID(), a, { to: p.data().name, toKey: k });
    })()),
    room: (a) => wrap((async () => { const code = roomCode(); await post(code, a, { code }); return { code }; })()),
    join: (raw) => wrap((async () => {
      const code = cleanCode(raw), none = 'No open room has that code. Check it with your friend.';
      if (code.length !== 5) throw err(none);
      const ref = db.doc('challenges/' + code), c = (await ref.get()).data();
      if (!c?.code || Date.now() - c.at > ROOM_TTL) throw err(none);
      if (c.fromKey === key) throw err('That is your own room. Send the code to a friend.');
      const held = await claim(ref);
      if (!held.code) throw err(none);
      return begin({ ...held, id: code }, me);
    })()),
    answer: (id, accept) => wrap((async () => {
      const ref = db.doc('challenges/' + id), c = (await ref.get()).data();
      if (!c?.from || c.toKey !== key) throw err('That challenge is no longer open.');
      if (accept) return begin({ ...c, id }, me);
      await ref.update({ status: 'declined' });
    })()),
    cancel: (id) => wrap(db.doc('challenges/' + id).delete()),
    act: (gameId, action) => wrap((async () => {
      const g = got.games.find((x) => x.id === gameId);
      if (!g) throw err('That game no longer exists.');
      const { skew, ...next } = act(g, me, action, Date.now() + g.skew);
      if (next.clock && next.clock.at !== g.clock.at) next.clock.at = Date.now();
      await db.doc('games/' + gameId).set(next);
    })()),
  };
}
