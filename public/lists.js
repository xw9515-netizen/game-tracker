// My page: every list is a row of the same cards as the rest of the site. Over the cards stands a small shelf of the same cases, spines out.
// The shelf is the row's index: tap a case, or slide along the shelf, and the row goes to that game. The list's name folds the cards away, and the shelf stays.
// Also the tabs that show one console's games, and the sheet that says which lists a game is on and which version of it you have.
// Every case here is drawn by shelf.js, the same way as on any card.
const EASE = 'cubic-bezier(.2,.8,.2,1)';

/* ---------- Which versions a game comes in, and which you have ---------- */
// Each version in the order it is offered, with its mark and, where it has one, its wordmark.
const K = { PS5: { mark: 'playstation', logo: 'ps5' }, PS4: { mark: 'playstation', logo: 'ps4' }, Xbox: { mark: 'xbox', logo: 'series' }, 'Switch 2': { mark: 'switch2' }, Switch: { mark: 'nintendoswitch' }, PC: { mark: 'windows' } };
const about = (id) => ({ ...lib[id], ...whole(id), lists: lib[id]?.lists || [], own: lib[id]?.own || [] });
function versions(g) {
  const p = (g.platforms || []).filter((x) => iHave(x)), from = p.length ? p : g.platforms || [];
  const l = from.flatMap((x) => x === 'PlayStation' ? psMine(g) : COMPUTER.includes(x) ? ['PC'] : [x]);
  return Object.keys(K).filter((x) => l.includes(x));
}
const vName = (v) => v === 'Xbox' ? 'Series X|S' : v; // versions go by the console's model
const rowsOf = () => setup.lists || [];
const known = (id) => (setup.lists || []).some((l) => l.id === id);

/* ---------- Moving things ---------- */
const glide = (n, from, to, ms = 280) => calm.matches ? Promise.resolve() : (n.style.overflow = 'hidden', n.animate([from, to], { duration: ms, easing: EASE }).finished.catch(() => {}).then(() => { if (!n.getAnimations().some((a) => a.playState === 'running')) n.style.overflow = ''; }));
const enter = (n) => glide(n, { height: 0, opacity: 0, marginTop: 0 }, { height: n.offsetHeight + 'px', opacity: 1 });
const exit = async (n) => { if (!n.isConnected) return n.remove(); const h = n.offsetHeight; n.inert = true; await glide(n, { height: h + 'px', opacity: 1 }, { height: 0, opacity: 0, marginTop: 0 }, 240); n.remove(); };
// Whatever changes inside, the box grows or shrinks to fit instead of jumping.
const grow = (box, act) => { if (calm.matches || !box.isConnected) return act(); const a = box.offsetHeight; act(); const b = box.offsetHeight; if (a !== b) glide(box, { height: a + 'px' }, { height: b + 'px' }, 300); };
// Things in a line slide to their new places instead of jumping there.
function slide(rail, act) {
  if (calm.matches || !rail.isConnected) return act();
  const was = new Map([...rail.children].map((n) => [n, n.getBoundingClientRect().left])); act();
  for (const n of rail.children) { const a = was.get(n), d = a == null ? 0 : a - n.getBoundingClientRect().left; if (Math.abs(d) > 1) n.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 320, easing: EASE }); }
}
// Something that comes and goes opens from nothing and closes to nothing, and the page around it follows.
const SHUT = { height: 0, opacity: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0 };
function reveal(n, on, ms = 300) {
  if ((n.want ?? !n.hidden) === on) return; n.want = on; n.getAnimations().forEach((a) => a.cancel());
  if (calm.matches || !n.isConnected) { n.hidden = !on; return; }
  if (on) { n.hidden = false; glide(n, SHUT, { height: n.offsetHeight + 'px', opacity: 1 }, ms); return; }
  n.style.overflow = 'hidden'; n.animate([{ height: n.offsetHeight + 'px', opacity: 1 }, SHUT], { duration: ms * .8, easing: EASE, fill: 'forwards' }).finished.then((a) => { n.hidden = true; n.style.overflow = ''; a.cancel(); }, () => {});
}

/* ---------- One console at a time ---------- */
// The tabs over the lists. A game stands under the version you said you have, and until you say, under every console it is on.
let only = null, drawn = 0; // the console that is showing: kept for this visit
const under = (g) => g.own.length ? g.own : versions(g);
const tabs = el('div', { class: 'sorts spans ls-tabs', role: 'group', 'aria-label': 'Console', hidden: '' });
function drawTabs(all) {
  const count = Object.fromEntries(Object.keys(K).map((v) => [v, 0])); all.forEach((g) => under(g).forEach((v) => { count[v]++; }));
  const fave = setup.prefer === 'PlayStation' ? PS : COMPUTER.includes(setup.prefer) ? ['PC'] : [setup.prefer];
  const have = Object.keys(K).filter((v) => count[v]).sort((a, b) => fave.includes(b) - fave.includes(a)); // your favorite comes first
  if (only && !count[only]) only = null;
  const want = have.length > 1 ? [['', 'All', all.length], ...have.map((v) => [v, vName(v), count[v]])] : [], old = new Map([...tabs.children].filter((b) => !b.leaving).map((b) => [b.dataset.v, b])), fresh = [];
  const now = want.map(([v, name, n]) => { let b = old.get(v); old.delete(v); if (!b) { b = el('button', { 'data-v': v, onclick: () => choose(v || null) }, name, el('small')); fresh.push(b); } b.lastChild.textContent = n; b.setAttribute('aria-pressed', String((only || '') === v)); return b; });
  const live = tabs.isConnected && !tabs.hidden && !calm.matches, gone = [...old.values()], gen = ++drawn;
  // A tab that goes fades first, then the others close the gap. A new one fades in.
  const settle = () => { slide(tabs, () => { gone.forEach((b) => b.remove()); if (gen === drawn) now.forEach((b, i) => { if (tabs.children[i] !== b) tabs.insertBefore(b, tabs.children[i] || null); }); }); if (live && gen === drawn) fresh.forEach((b) => b.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: EASE })); };
  if (live && gone.length) { gone.forEach((b) => { b.leaving = true; b.inert = true; }); Promise.all(gone.map((b) => b.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.9)' }], { duration: 160, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {}))).then(settle); } else settle();
  reveal(tabs, want.length > 0);
}
function choose(v) {
  if (only === v) return; only = v; rows.forEach((r) => { r.home = true; }); update();
  tabs.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
}

/* ---------- The shelf over a list ---------- */
// A case on a shelf is turned by TURN, so its spine faces you and its front leans away. The rest are sizes of that view, in widths of a case's picture:
// how wide and how tall a turned case is at most, and how wide its spine.
const TURN = 1.15, FULL = .373, TALL = 1.219, SPINE = .075;
const widthNow = () => Math.min(108, Math.max(88, Math.round(innerWidth * .085 / 4) * 4)); // of a case's picture: small on a phone, a little bigger on a wide screen
const sized = new ResizeObserver((l) => l.forEach((x) => x.target.shelf?.fit()));
class Shelf {
  constructor(row) {
    this.row = row; this.items = []; this.pitch = 0; this.over = 0; this.cw = 0; this.at = 0; this.to = null; this.raf = 0; this.span = '';
    this.track = el('div', { class: 'ls-track' }); this.lit = el('i'); this.plank = el('div', { class: 'ls-plank' }, this.lit);
    const n = this.node = el('div', { class: 'ls-shelf', 'aria-hidden': 'true', hidden: '' }, this.track, this.plank); n.shelf = this; sized.observe(n);
    // A tap goes to the case under it. Sliding along the shelf goes through the cases one after another.
    let down = null;
    n.onpointerdown = (e) => { if (!e.button) down = { x: e.clientX, y: e.clientY, id: e.pointerId, slid: false }; };
    n.onpointermove = (e) => { const d = down; if (!d || e.pointerId !== d.id) return; const dx = Math.abs(e.clientX - d.x); if (!d.slid && dx > 6 && dx > Math.abs(e.clientY - d.y)) { d.slid = true; try { n.setPointerCapture(d.id); } catch { /* the finger has gone */ } } if (d.slid) this.go(this.under(e.clientX)); };
    n.onpointerup = (e) => { const d = down; down = null; if (d && !d.slid && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) this.go(this.under(e.clientX)); };
    n.onpointercancel = () => { down = null; };
  }
  get live() { return this.items.filter((c) => !c.gone); }
  under(x) { return Math.max(0, Math.min(this.live.length - 1, Math.floor((x - this.track.getBoundingClientRect().left) / (this.pitch || 1)))); }
  // Which games stand here, in order, each in the case its card comes in. Cases that left fade away, new ones fade in, and the rest slide to their new places.
  set(games) {
    const cw = widthNow(), old = new Map(this.live.map((c) => [c.key, c])), fresh = [], show = this.node.isConnected && !this.node.hidden && !calm.matches;
    const now = games.map((g) => { const [as0, ps0] = caseAs(g, 'mine', only), peg = pegOf(g, as0, ps0), as = peg ? peg.as : as0, ps = peg ? peg.ps : ps0, key = [g.id, as, ps, cw, peg?.shop].join('|'), had = old.get(key); old.delete(key); if (had) return had;
      const c = { id: g.id, key, node: el('div', { class: 'spn', 'data-id': g.id, 'data-as': as, 'data-ps': ps, 'data-card': peg?.shop, 'data-turn': TURN, 'data-w': cw, title: g.title }) }; fresh.push(c); return c; });
    // A case that changes consoles is drawn again: the old one stays under the new one until that has had time to appear.
    const again = new Set(fresh.map((c) => c.id)), gone = [...old.values()], swapped = new Set(gone.map((c) => c.id));
    gone.forEach((c) => { c.gone = true; const swap = again.has(c.id); if (!show) return c.node.remove(); c.node.animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: swap ? 1 : .8 }], { duration: swap ? 300 : 200, delay: swap ? 320 : 0, easing: 'ease-in', fill: 'forwards' }).finished.then(() => c.node.remove(), () => c.node.remove()); });
    this.items = [...now, ...(show ? gone : [])]; this.cw = cw;
    // New cases go in where they belong. The ones already standing are only moved if their order changed.
    let ref = null; for (let i = now.length - 1; i >= 0; i--) { const n = now[i].node; if (n.parentNode !== this.track || (ref && !(n.compareDocumentPosition(ref) & Node.DOCUMENT_POSITION_FOLLOWING))) this.track.insertBefore(n, ref); ref = n; }
    this.lay(); if (show) fresh.forEach((c) => { if (!swapped.has(c.id)) c.node.animate([{ opacity: 0, scale: .8 }, { opacity: 1, scale: 1 }], { duration: 300, easing: EASE }); });
  }
  // The cases stand side by side while there is room, and closer together as the list grows, down to little more than their spines.
  // A list too long even for that is longer than the shelf, and moves along as the row of cards does.
  lay() {
    const n = this.node, cw = this.cw || widthNow(), full = FULL * cw, live = this.live, V = this.plank.clientWidth;
    n.style.setProperty('--w', cw); n.style.setProperty('--sw', Math.ceil(full) + 'px'); n.style.setProperty('--sh', Math.round(TALL * cw) + 'px'); n.style.setProperty('--spw', (SPINE * cw).toFixed(1) + 'px');
    if (!V) return;
    this.pitch = Math.max(SPINE * cw + 2.5, Math.min(full + 3, live.length > 1 ? (V - full) / (live.length - 1) : full + 3));
    this.over = Math.max(0, (live.length - 1) * this.pitch + full - V); n.classList.toggle('long', this.over > 0);
    live.forEach((c, i) => { const x = (i * this.pitch).toFixed(1) + 'px'; if (c.x !== x) c.node.style.setProperty('--x', c.x = x); });
    this.mark();
  }
  fit() { if (this.node.hidden || !this.plank.clientWidth) return; if (this.cw && this.cw !== widthNow()) return this.row.again(); this.row.measure(); this.lay(); }
  // The cases whose cards are showing stand a little higher, and the edge of the shelf is lit under them.
  mark() {
    const r = this.row, live = this.live; let a = -1, z = -1, p = 0;
    if (r.on && r.spots.length) { const s = r.rail.scrollLeft, v = r.wide; p = r.max > 0 ? Math.min(1, Math.max(0, s / r.max)) : 0; r.spots.forEach(([l, w], i) => { if (i < live.length && l + w * .6 > s && l + w * .4 < s + v) { if (a < 0) a = i; z = i; } }); }
    const shift = this.over ? Math.round(this.over * p) : 0, span = [a, z, this.pitch.toFixed(1), live.length, shift].join('|'); if (span === this.span) return; this.span = span;
    live.forEach((c, i) => { const on = i >= a && i <= z; if (c.cur !== on) c.node.classList.toggle('cur', c.cur = on); });
    this.track.style.transform = shift ? `translateX(${-shift}px)` : '';
    const s = this.lit.style; s.opacity = a < 0 ? 0 : 1; if (a >= 0) { s.transform = `translateX(${(a * this.pitch - shift).toFixed(1)}px)`; s.width = ((z - a) * this.pitch + (z === live.length - 1 ? FULL * this.cw : this.pitch)).toFixed(1) + 'px'; }
  }
  // Brings the row of cards to a game. A folded list opens there.
  go(i) { const r = this.row; if (!r.on) return toggle(r.id, i); this.seek(i); }
  seek(i, now) {
    const r = this.row, s = r.spots; if (!s[i]) return; const rail = r.rail, to = Math.max(0, Math.min(r.max, s[i][0] - s[0][0]));
    if (now || calm.matches) { this.to = null; rail.scrollLeft = to; return this.mark(); }
    if (this.to == null) this.at = rail.scrollLeft; this.to = to; if (!this.raf) { this.last = performance.now() - 16; this.raf = requestAnimationFrame((t) => this.step(t)); }
  }
  step(t) {
    this.raf = 0; if (this.to == null) return; const rail = this.row.rail, e = 1 - Math.exp(-13 * Math.min(.05, (t - this.last) / 1000)); this.last = t;
    this.at += (this.to - this.at) * e; if (Math.abs(this.to - this.at) < .6) { rail.scrollLeft = this.to; this.to = null; return; }
    rail.scrollLeft = this.at; this.raf = requestAnimationFrame((x) => this.step(x));
  }
  stop() { this.to = null; } // a finger on the cards takes over
  end() { sized.unobserve(this.node); this.to = null; }
}

/* ---------- A row: a list's name, its shelf, and under it the same cards as everywhere else on the site ---------- */
let open = new Set(['library', 'watchlist']); try { const v = localStorage.getItem('game-tracker-open'); if (v != null) open = new Set(v.split(',').filter(Boolean).map((x) => x === 'all' ? 'library' : x)); } catch { /* storage is off */ }
const keepOpen = () => { try { localStorage.setItem('game-tracker-open', [...open].join()); } catch { /* storage is off */ } };
const root = el('section', { id: 'lists', 'aria-label': 'Your lists' }, tabs), rows = new Map();
// Everything in your preferences that changes how a card looks. When it changes, the cards are made again.
const looks = () => [setup.titles, setup.dates, setup.news, setup.badges, setup.consoles, setup.ps, setup.prefer, setup.services].join('|');
const MOST = 40; // cards in a list's row on a phone; the rest are a tap away
// What an empty list says. The lists that a tap on Add fills say which games land there.
const hint = (id) => { const first = rowsOf()[0], out = (listLike('library') || first)?.id === id, soon = (listLike('watchlist') || first)?.id === id; return out && soon ? 'Add any game and it lands here.' : out ? 'Add a game that is out and it lands here.' : soon ? 'Add a game that is not out yet and it lands here.' : 'Tap the tick on a game you added to put it here.'; };

class Row {
  constructor(l) {
    this.id = l.id; this.name = l.name; this.games = []; this.shown = []; this.spots = []; this.wide = 0; this.max = 0; this.on = open.has(l.id); this.gen = 0; this.filled = false; this.home = false;
    this.count = el('small'); this.label = el('span', {}, l.name);
    this.head = el('button', { class: 'ls-name', 'aria-expanded': String(this.on), onclick: () => toggle(this.id) }, this.label, arrow(), this.count);
    this.more = el('button', { class: 'ls-more', 'aria-label': 'Options for ' + l.name, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => rowMenu(e.currentTarget, this) }, dots());
    this.rail = el('div', { class: 'rail', 'data-id': 'list-' + l.id }); this.note = el('p', { class: 'ls-note' });
    this.view = el('div', { class: 'ls-view' }, this.rail, this.note); this.view.hidden = !this.on;
    this.node = el('div', { class: 'ls-row none', 'data-list': l.id }); this.shelf = new Shelf(this);
    this.node.append(el('div', { class: 'ls-head' }, el('h2', {}, this.head), this.more), this.shelf.node, this.view);
    let tick = 0; this.rail.addEventListener('scroll', () => { tick ||= requestAnimationFrame(() => { tick = 0; this.shelf.mark(); }); }, { passive: true });
    for (const k of ['pointerdown', 'wheel', 'touchstart']) this.rail.addEventListener(k, () => this.shelf.stop(), { passive: true });
  }
  // Which games are on this list, in order.
  set(games) {
    this.games = games; this.count.textContent = games.length || '';
    this.shown = games.slice(0, touch ? MOST : Infinity);
    this.note.textContent = only ? 'No ' + vName(only) + ' games here.' : 'No games yet. ' + hint(this.id);
    // The shelf holds the same games as the cards. An empty list has none, and the row's height follows.
    this.shelf.set(this.shown); reveal(this.shelf.node, games.length > 0); if (games.length) this.shelf.lay();
    if (!this.on) this.node.classList.toggle('none', !games.length);
    return this.fill();
  }
  // Cards that left fade away, the rest slide together, and new ones fade in. The row's height follows.
  async fill() {
    if (!this.on) return;
    const gen = ++this.gen, rail = this.rail, live = this.filled && rail.isConnected && !calm.matches, stamp = looks() + '|' + (only || ''), show = this.shown, fresh = [], home = this.home; this.home = false;
    const old = new Map([...rail.children].filter((n) => n.dataset.game && !n.leaving).map((n) => [n.dataset.game, n]));
    // A card whose case changes is made again, and fades in where the old one was.
    const want = show.map((g) => { const sig = g.own.join() + '|' + (lib[g.id]?.digital ? 'd' : '') + '|' + stamp, n = old.get(g.id); old.delete(g.id); if (n?.dataset.sig === sig) return n; const c = card(g, 'mine', only); c.dataset.game = g.id; c.dataset.sig = sig; if (n) n.replaceWith(c); fresh.push(c); return c; });
    const gone = [...old.values()]; gone.forEach((n) => { n.leaving = true; n.inert = true; });
    // Only a card you can see is worth waiting for while it fades: one pushed off the far end just goes.
    const box = live && gone.length ? rail.getBoundingClientRect() : null, fade = !box ? [] : gone.filter((n) => { const r = n.getBoundingClientRect(); return r.right > Math.max(0, box.left) && r.left < Math.min(innerWidth, box.right) && r.bottom > 0 && r.top < innerHeight; });
    if (fade.length) await Promise.all(fade.map((n) => n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {})));
    const act = () => {
      gone.forEach((n) => n.remove()); if (gen !== this.gen) return;
      let ref = rail.firstChild; for (const n of want) { while (ref?.leaving) ref = ref.nextSibling; if (ref === n) ref = ref.nextSibling; else rail.insertBefore(n, ref); }
      if (this.games.length > show.length) { this.tail ||= el('a', { class: 'rest', href: '#/list/l-' + this.id }); this.tail.replaceChildren('See all ' + this.games.length, arrow()); rail.append(this.tail); } else this.tail?.remove();
      const none = !this.games.length; if (live && none && !this.node.classList.contains('none')) this.note.animate([{ opacity: 0 }, { opacity: 1 }], 260); this.node.classList.toggle('none', none);
      if (home) { this.shelf.stop(); rail.scrollLeft = 0; } // another console's games start from the first one
    };
    if (!live) act(); else { grow(this.view, () => slide(rail, act)); if (gen === this.gen) fresh.forEach((n) => n.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EASE })); }
    this.filled = true; this.measure(); this.shelf.mark();
  }
  // Where each card stands along the row, so the shelf can tell which ones are showing without asking the page again on every move.
  measure() {
    const rail = this.rail; if (!this.on || !rail.isConnected) { this.spots = []; return; }
    this.spots = [...rail.children].filter((n) => n.dataset.game && !n.leaving).map((n) => [n.offsetLeft - (n.offsetParent === rail ? 0 : rail.offsetLeft), n.offsetWidth]); this.wide = rail.clientWidth; this.max = rail.scrollWidth - this.wide; this.shelf.span = '';
  }
  // The size of the cases changed with the window: they are set out again.
  again() { this.shelf.set(this.shown); this.measure(); this.shelf.lay(); }
  // The cards are let go while the list is closed or the page is away, and made again when they are wanted.
  clear() { this.gen++; this.rail.replaceChildren(); this.filled = false; this.spots = []; this.shelf.span = ''; }
}
// Folding and unfolding: the cards open under the shelf, or close up to it. `at` opens the list on that game.
function toggle(id, at) {
  const r = rows.get(id); if (!r) return; r.on = !r.on; if (r.on) open.add(id); else open.delete(id); keepOpen(); r.head.setAttribute('aria-expanded', String(r.on));
  const v = r.view, was = v.hidden ? 0 : v.offsetHeight; v.getAnimations().forEach((x) => x.cancel());
  if (r.on) {
    v.hidden = false; v.inert = false; r.fill(); r.measure(); if (at != null) r.shelf.seek(at, true); r.shelf.mark();
    if (!calm.matches) glide(v, { height: was + 'px', opacity: was ? 1 : 0 }, { height: v.offsetHeight + 'px', opacity: 1 }, 340);
    return;
  }
  v.inert = true; r.shelf.stop(); r.spots = []; r.shelf.span = ''; r.shelf.mark();
  const done = (a) => { if (r.on) return; v.hidden = true; v.style.overflow = ''; a?.cancel(); r.clear(); r.node.classList.toggle('none', !r.games.length); };
  if (calm.matches) return done();
  v.style.overflow = 'hidden'; v.animate([{ height: was + 'px', opacity: 1 }, { height: 0, opacity: 0 }], { duration: 280, easing: EASE, fill: 'forwards' }).finished.then(done, () => {});
}

/* ---------- The page ---------- */
// What is coming next stands first, then games without a date, then what is already out, newest first.
const when = (g) => !g.date ? 1 : left(g) >= 0 ? 0 : 2, byDate = (a, b) => when(a) - when(b) || (when(a) === 2 ? b.date.localeCompare(a.date) : (a.date || '').localeCompare(b.date || '')) || a.title.localeCompare(b.title);
let made = null;
function update() {
  if (!raw) return;
  // The same game as on the other pages where it is listed today, and otherwise as it was when you saved it.
  const here = root.isConnected, live = new Map([...data.added, ...data.leaving, ...data.movers, ...data.recent, ...data.popular, ...data.released, ...data.trending, ...data.upcoming, ...data.sale].map((g) => [g.id, g]));
  const every = data.saved.map((g) => ({ ...(live.get(g.id) || g), lists: listsOf(g.id).map((l) => l.id), own: (lib[g.id]?.own || []).filter((x) => K[x]) })).sort(byDate), want = rowsOf();
  drawTabs(every); const all = only ? every.filter((g) => under(g).includes(only)) : every;
  for (const [id, r] of rows) if (!want.some((l) => l.id === id)) { rows.delete(id); r.shelf.end(); if (open.delete(id)) keepOpen(); if (here) exit(r.node); else r.node.remove(); }
  want.forEach((l, i) => {
    let r = rows.get(l.id); const fresh = !r; if (fresh) { if (made && !open.has(l.id)) { open.add(l.id); keepOpen(); } r = new Row(l); rows.set(l.id, r); } // a list you just made starts open
    if (r.name !== l.name) { r.name = l.name; r.label.textContent = l.name; r.more.setAttribute('aria-label', 'Options for ' + l.name); if (!calm.matches) r.label.animate([{ opacity: 0 }, {}], 260); }
    const before = want.slice(0, i).map((x) => rows.get(x.id).node).at(-1) || tabs; if (fresh) before.after(r.node);
    r.set(all.filter((g) => g.lists.includes(l.id)));
    if (fresh && here && made) enter(r.node);
  });
  if (!made) { made = maker(); root.append(made); }
  const line = document.querySelector('.me p[role=status]'); if (line && line.textContent !== meLine()) line.textContent = meLine(); // how many games are kept
}
let quiet = 0;
function node() { clearTimeout(quiet); update(); return root; }
// Once you have left the page for a while, its cards are let go. Their pictures are kept, so coming back is quick.
addEventListener('hashchange', () => { clearTimeout(quiet); quiet = setTimeout(() => { if (!root.isConnected) rows.forEach((r) => r.clear()); }, 8000); });

/* ---------- Making, renaming and deleting lists ---------- */
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (n) => (n % 36).toString(36)).join('');
// A button that opens into a field for a name.
function maker(then) {
  const box = el('div', { class: 'ls-make' }), swap = (n) => { const h = box.offsetHeight; box.replaceChildren(n); if (box.isConnected) { glide(box, { height: h + 'px' }, { height: box.offsetHeight + 'px' }, 220); if (!calm.matches) n.animate([{ opacity: 0, transform: 'translateY(6px)' }, {}], 220); } };
  const start = () => el('button', { class: 'ls-new', onclick: () => { const f = named('', 'Name your list', 'Create', async (name) => { const id = newId(); swap(start()); await change((s) => ({ lists: [...(s.lists || []), { id, name }] }), null, true); update(); if (known(id)) then?.(id); }, () => { swap(start()); box.firstChild.focus({ preventScroll: true }); }); swap(f); f.elements[0].focus(); } }, icon('M12 5v14M5 12h14'), 'New list');
  box.append(start()); return box;
}
function named(value, hint, go, done, cancel) {
  const field = el('input', { type: 'text', maxlength: '40', placeholder: hint, 'aria-label': hint, enterkeyhint: 'done', autocomplete: 'off', value });
  return el('form', { class: 'ls-form', onsubmit: (e) => { e.preventDefault(); const name = field.value.trim(); if (name) done(name); else field.focus(); }, onkeydown: (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } } }, field, el('button', { class: 'btn', type: 'submit' }, go), el('button', { class: 'ls-more', type: 'button', 'aria-label': 'Cancel', onclick: cancel }, icon(CROSS)));
}
function rowMenu(from, r) {
  if (from === shut.from && Date.now() - shut.at < 400) { shut.from = null; return; }
  const pick = (i, text, act) => el('button', { role: 'menuitem', onclick: () => { menu.hidePopover(); act(); } }, icon(i), text);
  // A list takes the games that are only on it with it when it goes. Undo brings back the list and those games.
  const drop = async () => {
    const at = setup.lists.findIndex((l) => l.id === r.id), l = setup.lists[at]; if (!l) return;
    const lone = Object.values(lib).filter((g) => { const on = listsOf(g.id); return on.length === 1 && on[0].id === l.id; }), seen = (l) => l.forEach((g) => marks(g.id));
    await change((s) => ({ lists: s.lists.filter((x) => x.id !== l.id) }), null, true); if (known(l.id)) return;
    lone.forEach((g) => put(g, false)); update(); seen(lone);
    toast('Deleted ' + l.name + (lone.length ? ' and the ' + (lone.length === 1 ? 'game' : lone.length + ' games') + ' only on it.' : '.'), async () => {
      await change((s) => ({ lists: [...s.lists.slice(0, at), l, ...s.lists.slice(at)] }), null, true); if (!known(l.id)) return;
      lone.forEach((g) => put({ ...g, lists: [...new Set([...(g.lists || []), l.id])] }, true)); update(); seen(lone);
    });
  };
  const menu = el('div', { class: 'menu', popover: 'auto', role: 'menu', 'aria-label': 'Options for ' + r.name },
    pick('M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z', 'See all with dates', () => { location.hash = '#/list/l-' + r.id; }),
    pick('M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4', 'Rename', () => { const head = r.node.firstChild, back = () => { f.replaceWith(head); r.head.focus({ preventScroll: true }); }, f = named(r.name, 'List name', 'Save', async (name) => { await change((s) => ({ lists: s.lists.map((l) => l.id === r.id ? { ...l, name } : l) }), null, true); back(); update(); }, back); head.replaceWith(f); if (!calm.matches) f.animate([{ opacity: 0 }, {}], 200); f.elements[0].select(); }),
    pick('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 'Delete list', drop));
  popUp(menu, from);
}

/* ---------- The sheet: which lists, which version ---------- */
// The case itself, big, the same one as on the game's card. Drag it to turn it round.
function turner(canvas, lost) {
  const me = { turn: 1.5, to: .62, item: null, key: null, dead: false }; let raf = 0, last = 0, grab = null;
  const tick = (t) => { raf = 0; if (me.dead || !me.item || !canvas.isConnected) return; const e = calm.matches ? 1 : 1 - Math.exp(-9 * Math.min(.05, (t - last) / 1000)); last = t; const d = me.to - me.turn, on = Math.abs(d) > .003; me.turn = on ? me.turn + d * e : me.to; me.item.draw(canvas, me.turn); if (on) raf = requestAnimationFrame(tick); };
  const go = () => { if (!raf) { last = performance.now() - 16; raf = requestAnimationFrame(tick); } };
  canvas.onpointerdown = (e) => { grab = [e.clientX, me.to]; canvas.setPointerCapture(e.pointerId); };
  canvas.onpointermove = (e) => { if (grab) { me.to = Math.max(-.7, Math.min(1.5, grab[1] + (e.clientX - grab[0]) / 110)); go(); } };
  canvas.onpointerup = canvas.onpointercancel = () => { if (!grab) return; grab = null; me.to = me.to > 1.05 ? 1.4 : me.to < .25 ? 0 : .62; go(); }; // it settles facing you, turned a little, or spine out
  me.show = async (g) => {
    const [as0, ps0] = caseAs(g, 'mine'), peg = pegOf(g, as0, ps0), as = peg ? peg.as : as0, ps = peg ? peg.ps : ps0, key = [g.id, as, ps, peg?.shop].join('|'); if (key === me.key) return; me.key = key;
    let item = null; try { item = await window.caseToTurn?.(g.id, as, ps, peg?.shop); } catch (e) { console.warn('The case is not drawn:', e); }
    if (me.dead || me.key !== key) return item?.end(); if (!item) return lost();
    if (me.item) { me.item.end(); me.turn += .9; if (!calm.matches) canvas.animate([{ opacity: .35 }, { opacity: 1 }], 260); } // another version turns in
    me.item = item; canvas.style.opacity = 1; go();
  };
  me.end = () => { me.dead = true; me.item?.end(); };
  return me;
}
// Whatever changes inside, the sheet grows or shrinks to fit instead of jumping.
function resize(box, act) { const a = box.offsetHeight; act(); const b = box.offsetHeight; if (a !== b && !calm.matches) box.animate([{ height: a + 'px' }, { height: b + 'px' }], { duration: 260, easing: EASE }); }
// On a wide screen (a computer, a tablet, a phone that is unfolded) a game's lists open in a small box beside the button they were asked from, with no picture of the case in it: the case is right there on the page.
// On a phone there is no room for that beside a button: there they open in a sheet, with the case on it.
const ROOMY = matchMedia('(min-width:601px)'), inSight = (n) => { const b = n.getBoundingClientRect(); return b.width > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; };
// The button the box opens beside: the one that was pressed, or else the game's own button on the page in front.
const buttonFor = (id, from) => from?.isConnected && inSight(from) ? from : [...(route.game ? document.getElementById('page') : document).querySelectorAll(`[data-keep="${id}"], [data-save="${id}"]`)].find(inSight) || null;
let popShut = {};
// It opens under its button, or over it where there is more room, and never reaches past the window: what does not fit is scrolled inside it.
// Whatever else is pressed closes it, and so does the page moving under it. done: called once it has closed.
function popBy(box, from, done) {
  box.tabIndex = -1; document.body.append(box); box.showPopover(); from.setAttribute('aria-expanded', 'true');
  const b = from.getBoundingClientRect(), w = box.offsetWidth, h = box.offsetHeight, below = innerHeight - 12 - (b.bottom + 8), above = b.top - 8 - 12, wide = innerWidth;
  // Under its button, or over it where there is more room (there it stands on the button, and grows upward). One that is too tall for both goes beside the button, where the whole window's height is its own.
  const side = h <= Math.max(below, above) ? null : b.right + 8 + w <= innerWidth - 12 ? b.right + 8 : b.left - 8 - w >= 12 ? b.left - 8 - w : null;
  if (side !== null) { const top = Math.max(12, Math.min(b.top, innerHeight - 12 - h)); box.style.left = side + 'px'; box.style.top = top + 'px'; box.style.maxHeight = innerHeight - 12 - top + 'px'; }
  else { box.style.left = Math.max(12, Math.min(innerWidth - w - 12, b.left)) + 'px';
    if (h <= below || below >= above) { box.style.top = b.bottom + 8 + 'px'; box.style.maxHeight = Math.max(160, below) + 'px'; } else { box.style.bottom = innerHeight - (b.top - 8) + 'px'; box.style.maxHeight = Math.max(160, above) + 'px'; } }
  box.querySelector('[aria-checked=true], button')?.focus({ preventScroll: true });
  const typing = () => box.contains(document.activeElement) && document.activeElement.matches('input'), shut = () => { if (box.matches(':popover-open')) box.hidePopover(); };
  const moved = (e) => { if (e.target instanceof Node && box.contains(e.target) || typing()) return; shut(); }, sized = () => { if (innerWidth !== wide) shut(); }; // (a keyboard that comes up for a list's name moves the page, and must not close it)
  addEventListener('scroll', moved, { capture: true, passive: true }); addEventListener('resize', sized); addEventListener('hashchange', shut);
  box.addEventListener('focusout', (e) => { if (e.relatedTarget instanceof Node && !box.contains(e.relatedTarget)) shut(); });
  // A press on its own button closes it, like a press anywhere else, and must not open it again. (pressed: when that button was last pressed. A finger leaves no :hover or :active to tell by.)
  let pressed = 0; const down = (e) => { pressed = e.target instanceof Node && from.contains(e.target) ? Date.now() : 0; }; addEventListener('pointerdown', down, true);
  box.addEventListener('beforetoggle', (e) => { if (e.newState === 'closed') popShut = { from: Date.now() - pressed < 1500 || from.matches(':active, :hover') ? from : null, at: Date.now() }; });
  box.addEventListener('toggle', (e) => { if (e.newState !== 'closed') return; removeEventListener('pointerdown', down, true); removeEventListener('scroll', moved, { capture: true }); removeEventListener('resize', sized); removeEventListener('hashchange', shut); from.setAttribute('aria-expanded', 'false'); setTimeout(() => box.remove(), 240); done(); });
}
function sheet(g, from) {
  if (document.querySelector('.ls-sheet, .ls-pop:popover-open')) return;
  const by = ROOMY.matches ? buttonFor(g.id, from) : null; if (by && by === popShut.from && Date.now() - popShut.at < 400) { popShut.from = null; return; } // (that same press has just closed it)
  const id = g.id, on = () => listsOf(id).map((l) => l.id); let kept = { lists: on(), own: lib[id] ? about(id).own : [], digital: !!lib[id]?.digital }, peek = null, recased = false, relisted = false;
  const now = () => lib[id] ? { ...about(id), lists: on() } : { ...whole(id), ...g, lists: [], own: kept.own, digital: kept.digital }, all = versions(now()), out = !g.date || left(g) > 0;
  // A game is kept while it is on a list: taken off its last one, it is let go. Saying which version you have of a game on no list puts it on the list that suits it.
  const keep = (next) => {
    kept = { lists: on(), own: kept.own, digital: kept.digital, ...next }; if (!kept.lists.length && (next.own?.length || next.digital) && homeFor(g)) kept.lists = [homeFor(g).id];
    const look = 'digital' in next || 'own' in next; if (look) recased = recased || 'digital' in next || download(now()); // the pages behind the sheet still show the game the old way (which version you have only shows on a download's card there)
    const done = kept.lists.length ? put({ ...g, ...(whole(id) || {}), ...kept, digital: kept.digital || null }, true) : lib[id] ? put(g, false) : Promise.resolve(true); after(); if (look) { relisted = true; recase(id); } return done; // (a game's page that is open on it shows the change at once)
  };
  const after = () => { marks(id); update(); peek?.show(now()); refresh(); };
  const row = (key, name, on, act) => el('button', { class: 'ls-check', role: 'checkbox', 'data-key': key, 'aria-checked': String(on), onclick: act }, el('span', {}, name), el('i', { 'aria-hidden': 'true' }, icon('M5 12.500l4.500 4.500L19 7.500')));
  const chips = el('div', { class: 'ls-pick', role: 'group', 'aria-label': 'Version' }, ...all.map((v) => el('button', { 'data-v': v, onclick: () => { const has = now().own; keep({ own: Object.keys(K).filter((x) => x === v ? !has.includes(v) : has.includes(x)) }); } }, ...(K[v].logo ? [svgUse(K[v].logo, vName(v))] : [svgUse(K[v].mark), vName(v)]))));
  // A console game comes on a disc or a game card unless you say yours is a download: then it is shown as the shop's download card. A game that is only on computers is always one.
  const hard = all.filter((v) => v !== 'PC'), solid = !hard.some((v) => /^Switch/.test(v)) ? ['Disc', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5'] : hard.every((v) => /^Switch/.test(v)) ? ['Game card', 'M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M9.500 7h5'] : ['Physical', 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8'];
  const format = hard.length && !onlyDownload(now()) ? el('div', { class: 'ls-pick ls-form', role: 'group', 'aria-label': 'Format' }, ...[[solid[0], solid[1], false], ['Download', 'M12 4v11M7.500 10.500 12 15l4.500-4.500M5 19.500h14', true]].map(([name, path, d]) => el('button', { 'data-d': d ? '1' : '', onclick: () => keep({ digital: d }) }, icon(path), name))) : null;
  const lists = el('div', { class: 'ls-lists' });
  const listRow = (l) => row(l.id, l.name, now().lists.includes(l.id), () => { const has = on(); keep({ lists: has.includes(l.id) ? has.filter((x) => x !== l.id) : [...has, l.id] }); });
  function refresh() {
    const cur = now(); chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(cur.own.includes(b.dataset.v))));
    format?.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(!!b.dataset.d === !!cur.digital)));
    for (const l of rowsOf()) { const b = lists.querySelector(`[data-key="${l.id}"]`); if (!b) lists.append(listRow(l)); else b.setAttribute('aria-checked', String(cur.lists.includes(l.id))); }
  }
  const which = all.length > 1 ? [el('h3', {}, out ? 'Which one do you want?' : 'Which one do you have?'), chips] : [], make = maker((made) => { resize(box, refresh); keep({ lists: [...on(), made] }); if (by && !box.contains(document.activeElement)) box.focus({ preventScroll: true }); }); // (the field for its name is gone: the keyboard stays in the box)
  // A game that changed between case and card, or to another version, is drawn again wherever it shows. My page's lists have done so already, and so has a game's page.
  const shown = () => { if (route.game ? recased && route.game !== id : route.list ? relisted : recased && route.view !== 'mine') draw(); };
  let box; if (by) { box = el('div', { class: 'ls-pop', popover: 'auto', role: 'dialog', 'aria-label': 'Lists for ' + g.title }, ...which, format, which.length || format ? el('h3', {}, 'Lists') : null, lists, make); refresh(); return popBy(box, by, shown); } // (with nothing over them, the lists need no name)
  const canvas = el('canvas', { 'aria-hidden': 'true' });
  const body = el('div', { class: 'ls-body' }, canvas, el('h2', {}, g.title), el('p', {}, nice(g, true) + (all.length === 1 ? ', ' + vName(all[0]) + ' only' : '')),
    ...which, format, el('h3', {}, 'Lists'), lists, make, el('a', { class: 'btn', href: '#/game/' + id, onclick: () => close() }, 'See the game'));
  box = el('dialog', { class: 'ls-sheet', 'aria-label': g.title }, el('button', { class: 'ls-x', 'aria-label': 'Close', onclick: () => close() }, icon(CROSS)), body);
  let closing = false;
  const close = () => { if (closing) return; closing = true; box.classList.remove('on'); setTimeout(() => { box.close(); box.remove(); peek?.end(); peek = null; }, calm.matches ? 0 : 280); shown(); };
  box.oncancel = (e) => { e.preventDefault(); close(); }; box.onclick = (e) => { if (e.target === box) close(); }; addEventListener('hashchange', close, { once: true });
  refresh(); document.body.append(box); box.showModal(); box.offsetHeight; box.classList.add('on');
  peek = turner(canvas, () => { if (canvas.isConnected) resize(box, () => canvas.remove()); }); peek.show(now());
}

window.lists = { node, update, sheet };
// If My page was drawn before this file arrived, it is drawn again with its lists.
const redrawn = () => { if (typeof data === 'undefined' || !data) return setTimeout(redrawn, 60); if (view === 'mine' && !route.game && !route.list && !find.trim() && !root.isConnected) draw(); }; redrawn();
