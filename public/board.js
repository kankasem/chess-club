// The board: draws a position, animates pieces, and turns taps, drags and keys into moves.
import { pieceSVG } from './pieces.js';
const FILES = 'abcdefgh';
const NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };

export class Board {
  constructor(el, onMove) {
    Object.assign(this, { el, onMove, flip: false, pieces: new Map(), sel: null, legal: [], chess: null, movable: null });
    el.innerHTML = '<div class="squares"></div><div class="pieces"></div><div class="promo" hidden></div>';
    [this.sqEl, this.pcEl, this.promo] = el.children;
    this.btn = {};
    for (let i = 0; i < 64; i++) {
      const b = document.createElement('button');
      b.type = 'button'; b.tabIndex = i ? -1 : 0;
      this.sqEl.append(b);
    }
    this.label();
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.drag(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', () => this.drop());
    this.sqEl.addEventListener('click', (e) => { if (e.detail === 0 && e.target.dataset.sq) this.tap(e.target.dataset.sq); });
    this.sqEl.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 }[e.key];
      if (e.key === 'Escape') this.select(null);
      if (!d) return;
      e.preventDefault(); e.stopPropagation();
      const all = [...this.sqEl.children], i = all.indexOf(e.target), j = i + d;
      if (j < 0 || j > 63 || (Math.abs(d) === 1 && j >> 3 !== i >> 3)) return;
      all[i].tabIndex = -1; all[j].tabIndex = 0; all[j].focus();
    });
  }
  label() {
    [...this.sqEl.children].forEach((b, i) => {
      const r = i >> 3, f = i % 8;
      const sq = this.flip ? FILES[7 - f] + (r + 1) : FILES[f] + (8 - r);
      b.dataset.sq = sq; this.btn[sq] = b;
      b.dataset.shade = (r + f) % 2 ? 'dark' : 'light';
      b.dataset.rank = f === 0 ? sq[1] : ''; b.dataset.file = r === 7 ? sq[0] : '';
    });
  }
  xy(sq) { const f = FILES.indexOf(sq[0]), r = 8 - sq[1]; return this.flip ? [7 - f, 7 - r] : [f, r]; }
  place(el, sq) { const [x, y] = this.xy(sq); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; }

  /** chess: position to show. movable: colour the viewer may move now, or null. */
  set({ chess, flip = false, movable = null, last = null, hint = null }) {
    const same = this.chess && this.chess.fen() === chess.fen() && this.movable === movable;
    if (flip !== this.flip) { this.flip = flip; this.label(); }
    this.chess = chess; this.movable = movable;
    this.legal = movable && chess.turn() === movable ? chess.moves({ verbose: true }) : [];
    this.el.classList.toggle('live', !!movable);
    const want = new Map(chess.board().flat().filter(Boolean).map((p) => [p.square, p.color + p.type]));
    const next = new Map(), spare = [];
    for (const [sq, p] of this.pieces) if (want.get(sq) === p.kind) { next.set(sq, p); want.delete(sq); } else spare.push(p);
    for (const [sq, kind] of want) {
      let i = spare.findIndex((p) => p.kind === kind);
      let p;
      if (i >= 0) p = spare.splice(i, 1)[0];
      else { p = { kind, el: document.createElement('div') }; p.el.className = 'piece'; p.el.innerHTML = pieceSVG(kind[0], kind[1]); this.place(p.el, sq); this.pcEl.append(p.el); }
      next.set(sq, p);
    }
    spare.forEach((p) => p.el.remove());
    this.pieces = next;
    for (const [sq, p] of next) if (this.dragging?.p !== p) this.place(p.el, sq);
    const check = chess.inCheck() ? chess.findPiece({ type: 'k', color: chess.turn() })[0] : null;
    for (const [sq, b] of Object.entries(this.btn)) {
      b.classList.toggle('last', !!last && last.includes(sq));
      b.classList.toggle('hint', !!hint && hint.includes(sq));
      b.classList.toggle('check', sq === check);
      const p = next.get(sq);
      b.setAttribute('aria-label', sq + (p ? `, ${p.kind[0] === 'w' ? 'white' : 'black'} ${NAMES[p.kind[1]]}` : ''));
    }
    if (!same) { this.promo.hidden = true; this.drop(); this.select(null); }
  }
  select(sq) {
    this.sel = sq;
    const to = new Set(sq ? this.legal.filter((m) => m.from === sq).map((m) => m.to) : []);
    for (const [s, b] of Object.entries(this.btn)) {
      b.classList.toggle('sel', s === sq);
      b.classList.toggle('to', to.has(s));
      b.classList.toggle('take', to.has(s) && this.pieces.has(s));
    }
  }
  own(sq) { return this.legal.length && this.pieces.get(sq)?.kind[0] === this.movable; }
  tap(sq) {
    if (this.sel && this.sel !== sq && this.go(this.sel, sq)) return;
    this.select(this.own(sq) && this.sel !== sq ? sq : null);
  }
  go(from, to) {
    const ms = this.legal.filter((m) => m.from === from && m.to === to);
    if (!ms.length) return false;
    this.select(null);
    if (ms[0].promotion) this.ask(from, to); else this.onMove(from + to);
    return true;
  }
  ask(from, to) {
    const [x, y] = this.xy(to);
    this.promo.replaceChildren(...['q', 'n', 'r', 'b'].map((t) => {
      const b = document.createElement('button');
      b.type = 'button'; b.setAttribute('aria-label', 'Promote to ' + NAMES[t]); b.innerHTML = pieceSVG(this.movable, t);
      b.onclick = () => { this.promo.hidden = true; this.onMove(from + to + t); };
      return b;
    }));
    this.promo.style.left = x * 12.5 + '%';
    this.promo.style.top = y < 4 ? '0' : '50%';
    this.promo.hidden = false; this.promo.firstChild.focus();
  }
  at(e) {
    const r = this.sqEl.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || y < 0 || x > 7 || y > 7) return null;
    return this.sqEl.children[y * 8 + x].dataset.sq;
  }
  down(e) {
    if (e.button || e.target.closest('.promo') || !this.legal.length) return;
    this.promo.hidden = true;
    const sq = this.at(e), was = this.sel;
    if (!sq) return;
    if (was && was !== sq && this.go(was, sq)) return;
    if (!this.own(sq)) return this.select(null);
    this.select(sq);
    this.dragging = { p: this.pieces.get(sq), sq, x: e.clientX, y: e.clientY, was, moved: false };
    this.el.setPointerCapture(e.pointerId);
  }
  drag(e) {
    const d = this.dragging;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 5) return;
    d.moved = true; d.p.el.classList.add('held');
    const [x, y] = this.xy(d.sq), s = this.sqEl.clientWidth / 8;
    d.p.el.style.transform = `translate(${x * s + dx}px,${y * s + dy}px)`;
    const over = this.at(e);
    for (const [k, b] of Object.entries(this.btn)) b.classList.toggle('over', k === over && b.classList.contains('to'));
  }
  up(e) {
    const d = this.dragging;
    if (!d) return;
    this.drop();
    const to = this.at(e);
    if (d.moved) { if (!to || to === d.sq || !this.go(d.sq, to)) this.select(null); }
    else if (d.was === d.sq) this.select(null);
  }
  drop() {
    const d = this.dragging;
    if (!d) return;
    this.dragging = null; d.p.el.classList.remove('held');
    for (const [sq, p] of this.pieces) if (p === d.p) this.place(p.el, sq);
    Object.values(this.btn).forEach((b) => b.classList.remove('over'));
  }
}
