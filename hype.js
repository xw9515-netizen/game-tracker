// Hype: hold the cover of any game. Glowing bolts slam onto the case and are collected into a count, up to 10 per person. The tenth comes down as a strike.
// Counts start from the server's estimate of how many people follow a game (see starts() in server.js), plus the hype given here. Games are only ranked against others out the same week or in the same genre.
// The dials show what you gave a game, 0 to 10, and its title gets louder with it.
/* global raw, lib, el, toast, everywhere, left, calm, beyond, beyondAt */
const MAX = 10, WAIT = 240, KEY = 'game-tracker-hype', TAU = Math.PI * 2, SHAPE = 'M3 11H5V9H7V7H9V5H11V3H13V1H21V3H19V5H17V7H15V9H21V11H19V13H17V15H15V17H13V19H11V21H7V23H5V19H7V15H9V13H3z';
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v) => Math.max(0, Math.min(1, v));

/* ---------- Counts and rankings ---------- */
// mine: what this person gave. dirty: not in their account yet. sent: what the account holds, already part of totals.
let store = { mine: {}, dirty: {}, uid: '' }, sent = {}, totals = {}, book = null;
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* storage is off */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage is off */ } };
const given = (id) => store.mine[id] || 0;
// Where a game's hype starts: `crowd`, the server's estimate. A copy saved before there was one, and a game found by searching, know only their follows on IGDB:
// `lift` reads those on the same scale, from the table the server sends along (raw.lift, made by curve() and read as readAs() reads it there).
const lift = (v) => { const t = raw?.lift; if (!(v > 0) || !t?.length) return v || 0; const end = t[t.length - 1]; if (v <= t[0][0]) return Math.max(1, Math.round(t[0][1] * v / t[0][0])); if (v >= end[0]) return Math.round(end[1] * v / end[0]);
  const i = t.findIndex((r) => r[0] > v), [a, b] = t[i - 1], [c, d] = t[i]; return Math.round(Math.exp(Math.log(b) + (Math.log(d) - Math.log(b)) * (Math.log(v) - Math.log(a)) / (Math.log(c) - Math.log(a)))); };
const first = (g) => g.crowd ?? lift(g.base ?? g.hypes ?? 0);
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 3 }), brief = (n) => (n < 10000 ? n.toLocaleString('en-US') : short.format(n)); // 9,412, then 18.2K and 1.66M
const week = (d) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7); return t.toISOString().slice(0, 10); };
const GENRE = { 'Role-playing (RPG)': 'RPGs', Shooter: 'shooters', Simulator: 'sims', Platform: 'platformers', Puzzle: 'puzzle games', 'Real Time Strategy (RTS)': 'real-time strategy', 'Turn-based strategy (TBS)': 'turn-based strategy', "Hack and slash/Beat 'em up": 'hack and slash', 'Card & Board Game': 'card and board games' };
function pools() { // worked out once, until a count changes
  if (book?.raw === raw && book.lib === lib && book.at === beyondAt) return book; // saving a game makes a new library, so that is noticed too, and so is a game met in a search
  book = { raw, lib, at: beyondAt, base: new Map(), weeks: new Map(), genres: new Map(), of: new Map() };
  // Where a game starts. Today's lists know best; a saved copy only speaks for a game that has left them.
  for (const g of Object.values(lib)) book.base.set(g.id, first(g));
  const fresh = new Set(); for (const g of everywhere(raw)) { const n = first(g); book.base.set(g.id, fresh.has(g.id) ? Math.max(n, book.base.get(g.id)) : n); fresh.add(g.id); }
  const add = (m, k, id) => m.set(k, [...(m.get(k) || []), id]);
  // Every game can be hyped: the ones on the way, the ones that are out, and anything you saved.
  for (const g of [...everywhere(raw), ...Object.values(lib)]) { if (book.of.has(g.id)) continue; book.of.set(g.id, g); if (g.date) add(book.weeks, week(g.date), g.id); for (const n of g.genres || []) add(book.genres, n, g.id); }
  // A game found by searching (see `beyond` in index.html) can be hyped like any other, from where the catalog says it starts. It is given no place:
  // the page does not know the other games of its week, only the few on the lists.
  for (const g of beyond.values()) { if (!fresh.has(g.id)) book.base.set(g.id, first(g)); if (!book.of.has(g.id)) book.of.set(g.id, g); }
  return book;
}
const count = (id) => Math.max(0, (pools().base.get(id) || 0) + (totals[id] || 0) - (sent[id] || 0) + given(id));
// What you gave a game, 0 to 10. Null only for a game the page does not know.
const mine = (id) => typeof raw === 'object' && raw && pools().of.has(id) ? given(id) : null;
// How loud its title speaks, 0 to 1. A close date and a crowd give a game on its way a start of up to half, and a game that is out starts at half.
// The rest is yours, so ten from you is always the loudest. On the day it comes out a game is at its loudest for everyone.
const NEAR = [[7, 3], [30, 2], [90, 1]], CROWDS = [5, 31, 180], isOut = (g) => !!g.off || g.hours != null || (!!g.date && left(g) < 0);
function tone(id) {
  if (mine(id) == null) return null; const g = pools().of.get(id), days = g.date ? left(g) : Infinity; if (days === 0) return 1;
  const close = (NEAR.find((x) => days <= x[0]) || [0, 0])[1], others = count(id) - given(id), crowd = CROWDS.filter((x) => others >= lift(x)).length, start = isOut(g) ? .5 : Math.min(.5, .15 + close * .09 + crowd * .04);
  return start + (1 - start) * given(id) / MAX;
}
const place = (list, id, mine) => 1 + list.filter((x) => x !== id && count(x) > mine).length;
// A place is only worth showing among a few games, and near the top.
const shown = (list, id, mine) => { if (!mine || !list || list.length < 3 || !list.includes(id)) return 0; const n = place(list, id, mine); return n <= 10 ? n : 0; };
const inWeek = (id, mine = count(id)) => { const b = pools(), g = b.of.get(id); return g?.date ? shown(b.weeks.get(week(g.date)), id, mine) : 0; };
function says(id) { // for the game's own page: every ranking it does well in
  const b = pools(), g = b.of.get(id); if (!g) return null;
  const n = count(id), out = [[inWeek(id), 'in its release week'], ...(g.genres || []).map((x) => [shown(b.genres.get(x), id, n), 'in ' + (GENRE[x] || x.toLowerCase() + ' games')]).sort((a, c) => a[0] - c[0])].filter((x) => x[0]);
  const from = Math.min(n, b.base.get(id) || 0);
  return { count: n, start: from, here: n - from, by: g.by || (from ? ['IGDB'] : []), ranks: out.slice(0, 4).map(([p, where]) => '#' + p + ' ' + where) };
}

/* ---------- The tab on top of each case ---------- */
const bolt = () => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + SHAPE + '"/></svg>'; return t.content.firstChild; };
function tab(b) {
  const id = b.dataset.hy, n = count(id), r = inWeek(id), me = given(id), key = [n, r, me].join(); if (b.dataset.at === key) return; b.dataset.at = key;
  b.setAttribute('aria-label', (n === 1 ? '1 hype' : n.toLocaleString('en-US') + ' hypes') + (r ? ', number ' + r + ' in its release week' : '') + (me ? ', ' + me + ' of ' + MAX + ' from you' : '') + '. Press Enter to add one.'); b.classList.toggle('gave', me > 0);
  // The count, and at the far end how much of it is yours. A place always says what it is a place in.
  if (!b.firstChild) b.append(el('small', { class: 'hy-rank' }), el('span', { class: 'hy-at' }), el('span', { class: 'hy-ask' }, 'Hold to hype'));
  b.firstChild.replaceChildren(...(r ? [el('b', {}, '#' + r), ' in its release week'] : [])); b.firstChild.hidden = !r;
  const old = +b.dataset.me || 0, first = b.dataset.me === undefined, you = me || old ? el('em', { class: 'hy-me' }, (me || old) + '/' + MAX) : null; b.dataset.me = me;
  b.children[1].replaceChildren(bolt(), el('b', {}, n ? brief(n) : 'Hype'), ...(you ? [you] : []));
  if (you && me !== old) { const live = !first && !still() && !!b.offsetParent; // your share comes, changes and goes without a jump
    if (!me) { if (live) you.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: 'forwards' }).finished.then(() => you.remove(), () => you.remove()); else you.remove(); }
    else if (live) you.animate([{ opacity: 0, translate: '0 5px' }, { opacity: 1, translate: '0 0' }], { duration: 220, easing: 'ease-out' }); }
}
const tabs = () => { if (raw) document.querySelectorAll('#main .hy, #page .hy').forEach(tab); };
// `id`: the game you gave to just now, so its stickers can land the change. Left out when hype changed some other way (the crowd's count, another device of yours).
const changed = (id) => { book = null; tabs(); dispatchEvent(Object.assign(new Event('hype'), { game: id })); };
// From a dial: one tap gives one hype, and undoing takes it back. Answers what you have given now, or null when nothing changed.
function give(id, by) {
  if (open || down || typeof raw !== 'object' || !raw || !pools().of.has(id)) return null;
  const n = Math.max(0, Math.min(MAX, given(id) + by)); if (n === given(id)) return null;
  if (n) store.mine[id] = n; else delete store.mine[id]; store.dirty[id] = 1; keep(); changed(id); push(); return n;
}

/* ---------- Glow is painted once into small pictures, then stamped. Live blur would heat up a phone. ---------- */
let art = null;
const paint = (s, f) => { const c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'); x.translate(s / 2, s / 2); f(x); return c; };
const cut = (r) => { const p = new Path2D(), k = r / 10.6; p.addPath(new Path2D(SHAPE), new DOMMatrix([k, 0, 0, k, -12 * k, -12 * k])); return p; };
// A bolt at white heat in its purple light, as a picture s px wide. The bolt takes up 58% of it and the light the rest.
const hot = (s) => paint(s, (x) => { const k = s / 240, p = cut(62 * k); x.lineJoin = 'miter'; x.shadowColor = '#8A1CFF'; x.shadowBlur = 50 * k; x.strokeStyle = x.fillStyle = '#B45CFF'; x.lineWidth = 20 * k; x.stroke(p); x.fill(p); x.shadowBlur = 16 * k; x.shadowColor = '#fff'; x.strokeStyle = x.fillStyle = '#FBF5FF'; x.lineWidth = 7 * k; x.stroke(p); x.fill(p); });
const ready = () => art ||= {
  tube: paint(240, (x) => { const p = cut(66); x.lineJoin = 'miter'; x.fillStyle = 'rgba(33,6,71,.88)'; x.fill(p); x.shadowColor = '#8A1CFF'; x.shadowBlur = 44; x.strokeStyle = '#9327FF'; x.lineWidth = 17; x.stroke(p); x.shadowBlur = 18; x.strokeStyle = '#C27BFF'; x.lineWidth = 10; x.stroke(p); x.shadowBlur = 0; x.strokeStyle = '#F8F0FF'; x.lineWidth = 4.6; x.stroke(p); }),
  hot: hot(240),
  halo: paint(256, (x) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 128); g.addColorStop(0, 'rgba(190,110,255,.95)'); g.addColorStop(.28, 'rgba(147,39,255,.55)'); g.addColorStop(.62, 'rgba(110,20,240,.16)'); g.addColorStop(1, 'rgba(90,0,220,0)'); x.fillStyle = g; x.fillRect(-128, -128, 256, 256); }),
};
const stamp = (x, im, cx, cy, r, a = 0, o = 1) => { if (o <= 0 || r <= 0) return; x.globalAlpha = Math.min(1, o); const s = r * (im === art.halo ? 2 : 240 / 62); x.translate(cx, cy); if (a) x.rotate(a); x.drawImage(im, -s / 2, -s / 2, s, s); if (a) x.rotate(-a); x.translate(-cx, -cy); x.globalAlpha = 1; };
const ribbon = (x, pts, w, col) => { const L = [], R = [], N = pts.length - 1; for (let i = 0; i <= N; i++) { const q = pts[i], n = pts[Math.min(i + 1, N)], m = pts[Math.max(i - 1, 0)], a = Math.atan2(n[1] - m[1], n[0] - m[0]) + Math.PI / 2, k = w * (1 - i / N), c = Math.cos(a) * k, d = Math.sin(a) * k; L.push([q[0] + c, q[1] + d]); R.unshift([q[0] - c, q[1] - d]); } x.fillStyle = col; x.beginPath(); for (const q of [...L, ...R]) x.lineTo(q[0], q[1]); x.closePath(); x.fill(); };
const beam = (x, pts, w) => { x.globalCompositeOperation = 'lighter'; ribbon(x, pts, w * 2, 'rgba(110,20,255,.28)'); ribbon(x, pts, w * 1.15, 'rgba(147,39,255,.6)'); ribbon(x, pts, w * .62, 'rgba(199,125,255,.85)'); ribbon(x, pts, w * .26, '#fff'); x.globalCompositeOperation = 'source-over'; };
const jag = (x, a, b, w) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = Math.max(3, Math.round(d / 22)), nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, pts = [a]; for (let i = 1; i < m; i++) { const t = i / m, o = rnd(-9, 9); pts.push([a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + ny * o]); } pts.push(b); for (const [c, k] of [['rgba(138,28,255,.45)', 4.5], ['rgba(235,210,255,.95)', 1.3]]) { x.beginPath(); pts.forEach((p) => x.lineTo(p[0], p[1])); x.strokeStyle = c; x.lineWidth = w * k; x.lineJoin = 'round'; x.stroke(); } };

/* ---------- The layer that shows it, laid over the page around one case ---------- */
const num = el('b'), pos = el('i'), mineAt = el('small'), where = el('small', {}, 'release week'), sign = el('span', { class: 'hy-ic' }, bolt()), tube = el('div', { class: 'hy-tube' }, ...Array.from({ length: MAX }, (_, i) => el('u', { style: '--i:' + i }))), cells = [...tube.children];
const panel = el('div', { class: 'hy-panel' }, el('p', {}, sign, num, pos), el('div', { class: 'hy-two' }, mineAt, where), tube);
// A long count is set smaller, so it never runs into the place beside it. It is measured with every digit as an 8, so the size holds still while the count ticks.
const fit = () => { const text = num.textContent, p = num.parentElement; num.style.fontSize = ''; num.textContent = text.replace(/\d/g, '8'); const room = p.clientWidth - sign.offsetWidth - 7 - (pos.offsetWidth ? pos.offsetWidth + 8 : 0); if (room > 0 && num.offsetWidth > room) num.style.fontSize = Math.max(13, Math.floor(parseFloat(getComputedStyle(p).fontSize) * room / num.offsetWidth)) + 'px'; num.textContent = text; };
const show = (v) => { num.textContent = v.toLocaleString('en-US'); fit(); };
const tip = el('p', { role: 'status' }), acts = el('div', { class: 'hy-acts' }, tip);
// One mode, five round buttons in an arc over the finger: hold the bolt for more, add one, take one off, start over, done.
// While the finger is still down you slide onto one. Once it has lifted they stay where they are, to tap or to hold.
const PAUSE = 650, PAD = { reset: [-86, -44, 'Reset', '<path d="M5.800 15.100A7.200 7.200 0 1 0 7.500 7.500L4.400 10.300"/><path d="M4.400 5.200v5.100h5.100"/>'], less: [-34, -84, 'Remove one', '<path d="M5.500 12h13"/>'], hold: [0, 0, 'Hold for more', '<path d="' + SHAPE + '"/>'], add: [34, -84, 'Add one', '<path d="M12 5.500v13M5.500 12h13"/>'], done: [86, -44, 'Done', '<path d="M5 12.600l4.500 4.500L19 7.400"/>'] };
const key5 = (k) => { const [x, y, name, art] = PAD[k], t = document.createElement('template'); t.innerHTML = `<button type="button" class="hy-${k}" data-do="${k}" aria-label="${name}" title="${name}" style="--dx:${x}px;--dy:${y}px;--i:${Math.abs(x) > 60 ? 2 : x ? 1 : 0}"><svg viewBox="0 0 24 24" aria-hidden="true">${art}</svg></button>`; return t.content.firstChild; };
const keys5 = Object.fromEntries(Object.keys(PAD).map((k) => [k, key5(k)])), pad = el('div', { class: 'hy-pad' }, ...Object.values(keys5));
const canvas = el('canvas', { 'aria-hidden': 'true' }), layer = el('div', { class: 'hy-layer', role: 'group', 'aria-label': 'Hype', hidden: '' }, canvas, panel, acts, pad), f = canvas.getContext('2d');
document.body.append(layer);
const SPOT = [[.8, -.8], [-.9, -.42], [.94, .2], [-.74, .84], [.2, -.95], [-.96, .22], [.76, .78], [-.6, -.9], [.98, -.34], [.02, .5]], T = .12, OVER = 180, FALL = .17; // FALL: how long the strike of the tenth takes to come down
let box = null, id = '', w = 0, h = 0, X0 = 0, n = 0, got = 0, base = 0, open = false, on = false, down = false, keys = false, wait = 0, press = 0, ending = 0, held = 0, at = null, block = 0, was = 0;
let zone = '', bye = false, rep = 0, spot = null, home = null, sunk = 0; // zone: the button the finger is on, spot: where it went down, home: the same while it has not let go, sunk: how far under the finger the bolt had to go
let raf = 0, last = 0, heat = 0, sc = 1, vs = 0, px = 0, vx = 0, py = 0, vy = 0, squash = false, stars = [], bits = [], rings = [], arcs = [], arcT = 0, ghosts = [], tally = 0, boom = -1, dip = -1, seen = 0, jy = 0, js = 1, jr = 0; // boom and dip: seconds since the strike of the tenth landed, for the light and for the case. jy, js, jr: where that knocks the case
const still = () => calm.matches;
// Points are measured from the middle of the case.
const local = (e) => { const a = e.getBoundingClientRect(), b = layer.getBoundingClientRect(); return [a.left - b.left + a.width / 2 - w / 2, a.top - b.top + a.height / 2 - h / 2]; };
const kick = (a, b, z) => { if (still()) return; vx += a; vy += b; vs += z; };
const spray = (X, Y, m, v) => { if (still()) return; for (let i = 0; i < m; i++) { const a = rnd(0, TAU), q = rnd(.35, 1) * v; bits.push({ x: X, y: Y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, t: 0, l: rnd(.18, .42), w: rnd(1.2, 2.6) }); } };
const ring = (x, y, r, l = .3, w = 5) => rings.push({ x, y, r, l, w, t: 0 }), flash = (x, y, r, l = .22) => rings.push({ x, y, r, l, t: 0, flash: 1 });
const again = (e, c) => { e.classList.remove(c); void e.offsetWidth; e.classList.add(c); };
const roll = (e, t) => { if (e.textContent === t) return; e.textContent = t; if (!still() && t) e.animate([{ transform: 'translateY(75%) scale(1.25)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'cubic-bezier(.2,1.3,.4,1)' }); };

// Where the case lies when nothing pushes it around. A press squashes it and bolts knock it about, and what is laid over it must not follow that.
const calmly = (b, fn) => { const s = b.style, k = [s.translate, s.rotate, s.scale]; s.translate = s.rotate = s.scale = ''; const out = fn(); [s.translate, s.rotate, s.scale] = k; return out; };
const lie = (b) => calmly(b, () => b.getBoundingClientRect());
function lay(r) { // the layer goes exactly over the case
  const wide = document.documentElement.clientWidth; w = r.width; h = r.height;
  layer.style.left = r.left + scrollX + 'px'; layer.style.top = r.top + scrollY + 'px'; layer.style.width = w + 'px'; layer.style.height = h + 'px';
  const L = Math.max(0, r.left - 260), R = Math.min(wide, r.right + 260), q = Math.min(devicePixelRatio, 2), H = h + OVER * 2; X0 = L - r.left;
  canvas.width = Math.round((R - L) * q); canvas.height = Math.round(H * q); Object.assign(canvas.style, { left: X0 + 'px', top: -OVER + 'px', width: R - L + 'px', height: H + 'px' });
}
function spread(r) { // the numbers sit right on top of the case and the line of help right under it, both kept on the screen
  const wide = document.documentElement.clientWidth, nav = document.querySelector('body>header'), floor = getComputedStyle(nav).position === 'fixed' ? nav.getBoundingClientRect().top - 6 : innerHeight - 12; // on phones the nav floats at the bottom
  const slide = (e, y) => { const W = e.offsetWidth, a = r.left + (w - W) / 2; e.style.left = Math.max(8, Math.min(wide - W - 8, a)) - r.left + 'px'; e.style.top = y + 'px'; };
  slide(panel, Math.max(-88, 8 - r.top)); slide(acts, Math.min(h + 10, floor - r.top - acts.offsetHeight));
  // The panel starts as exactly the tab, and grows from there.
  const t = calmly(box, () => box.querySelector('.hy')?.getBoundingClientRect()), L = r.left + panel.offsetLeft, U = r.top + panel.offsetTop;
  if (t) panel.style.setProperty('--tab', `${t.top - U}px ${L + panel.offsetWidth - t.right}px ${U + panel.offsetHeight - t.bottom}px ${t.left - L}px`);
}
// The case can change under the layer: its real shape arrives late, or the page above it grows. The layer goes with it, so the numbers never leave the case.
function follow() {
  if (!box?.isConnected || layer.hidden) return; const r = lie(box);
  if (Math.abs(r.left + scrollX - parseFloat(layer.style.left)) < .5 && Math.abs(r.top + scrollY - parseFloat(layer.style.top)) < .5 && Math.abs(r.width - w) < .5 && Math.abs(r.height - h) < .5) return;
  lay(r); if (open) spread(r); run();
}
const watch = new ResizeObserver(() => follow());
function seat(b) { // lay the layer over this case
  if (box && box !== b) { box.style.translate = box.style.rotate = box.style.scale = ''; sc = 1; px = py = vx = vy = vs = 0; } clearTimeout(ending); ghosts = []; rings = []; bits = []; boom = dip = -1; jy = jr = 0; js = 1;
  if (box !== b) { watch.disconnect(); watch.observe(b); watch.observe(b.closest('#page') || main); }
  box = b; id = b.dataset.id; lay(lie(b)); layer.hidden = false;
}
function begin() { // the numbers grow out of the tab, and the line of help takes the place of the title
  open = true; clearInterval(tally); n = got = given(id); base = count(id) - n; was = inWeek(id);
  pos.textContent = was ? '#' + was : ''; show(base + got); where.style.visibility = was ? '' : 'hidden'; cells.forEach((e, i) => e.classList.toggle('f', i < n)); share();
  spread(lie(box));
  void layer.offsetWidth; layer.classList.add('live'); box.parentElement.classList.add('hyping'); window.plainCase?.(box, true);
}
const share = () => { mineAt.textContent = 'You ' + n + '/' + MAX; for (const k in keys5) keys5[k].setAttribute('aria-disabled', k === 'done' ? false : k === 'less' || k === 'reset' ? !n : n >= MAX); };
const say = (t) => { if (tip.textContent === t) return; tip.textContent = t; if (!still() && t) tip.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 170, easing: 'ease-out' }); };
// Bolts still on the case shrink away one after the other, and the layer goes only when everything has faded.
const fizz = () => { stars.filter((q) => q.go === undefined && q.t >= T).forEach((q, i) => ghosts.push({ x: q.x, y: q.y, r: q.r, a: q.a, t: -i * .025 })); stars = []; };
const shut = () => { clearTimeout(ending); ending = setTimeout(() => { if (!open && !down && !raf) layer.hidden = true; }, 420); };
function record() { if (given(id) === n) return; if (n) store.mine[id] = n; else delete store.mine[id]; store.dirty[id] = 1; keep(); book = null; window.caseHype?.(box, n); } // the case is dyed as far as you have given
function more() { // one more bolt slams onto the case. The tenth is a strike: far bigger, and straight down onto the middle of it
  if (n >= MAX) return false;
  n++; record(); share(); const [u, v] = SPOT[n - 1], d = Math.hypot(u, v), b = n === MAX, hit = b && !still();
  if (n >= MAX - 1 && !still()) art.big ||= hot(Math.round(Math.min(640, Math.max(240, w * 1.4 * Math.min(devicePixelRatio, 2))))); // its picture is made a hype early, so the strike waits for nothing
  stars.push(hit ? { i: n - 1, x: 0, y: 0, dx: 0, dy: -1, r: 25, a: 0, t: T - FALL, big: true, hit: true } : { i: n - 1, x: u * w * .48, y: v * h * .48, dx: u / d, dy: v / d, r: b ? 25 : 13 + n * 7 % 4, a: rnd(-.3, .3), t: 0, big: b }); navigator.vibrate?.(b ? 40 : 12); run(); return true;
}
// The tenth has come down. The case flashes and dips, a ring in its shape leaves it, the light behind it swells, and eight small bolts fly out.
// The page does the same to a case outside hype mode (see strike() in shelf.js): what changes here changes there.
// All of it keeps true time (`wall`), where the rest of this scene has a clock of its own that runs ahead.
function struck(q) {
  dip = boom = 0; spray(q.x, q.y, 12, 520);
  rings.push({ wall: 1, after: 1, x: q.x, y: q.y, r: w * .36, t: 0, l: .24 }, { wall: 1, plate: 1, t: 0, l: .42 }, { wall: 1, frame: 1, t: 0, l: .6 });
  for (let i = 0; i < 8; i++) { const a = (i * 45 + 22) * Math.PI / 180; rings.push({ wall: 1, fly: 1, x: q.x, y: q.y, cos: Math.cos(a), sin: Math.sin(a), far: w * (.72 + i % 3 * .134), turn: (i % 2 ? 1 : -1) * .87, t: -i * .01, l: .64 + i * .018 }); }
}
// How the case takes it: knocked down and a little askew, back up past where it lay, and home. Each step is [when, how far down, how big, how many degrees]; t is seconds since the strike landed.
const DIP = [[0, 0, 1, 0], [.2, 1, .96, 1.6], [.5, -.46, 1.02, -1], [.75, .15, 1, 0], [1, 0, 1, 0]];
const dipAt = (t) => { const p = 1 - (1 - clamp(t / .56)) ** 1.6; let i = 1; while (i < DIP.length - 1 && DIP[i][0] < p) i++; const a = DIP[i - 1], b = DIP[i], k = (p - a[0]) / (b[0] - a[0]); return [1, 2, 3].map((j) => a[j] + (b[j] - a[j]) * k); };
function less() { // the last one comes off again: its bolt if that is still around, otherwise the count gives it back
  if (!n) return false;
  n--; record(); share(); cells[n].classList.remove('f'); tube.classList.remove('over'); navigator.vibrate?.(10);
  const k = stars.findIndex((q) => q.i === n);
  if (k >= 0) { const q = stars.splice(k, 1)[0]; if (q.go === undefined && q.t >= T) ghosts.push({ x: q.x, y: q.y, r: q.r, a: q.a, t: 0 }); }
  else if (got > n) { got = n; clearInterval(tally); show(base + got); again(num, 'hit'); rank(); }
  const p = local(cells[n]); flash(p[0], p[1], 26, .2); spray(p[0], p[1], 5, 190); run(); return true;
}
function pour() { // while the finger stays on the bolt: one, a breath, then faster and faster
  if (n >= MAX) { wait = 0; say('You gave all ' + MAX); return collect(); }
  more(); held++; wait = setTimeout(pour, n >= MAX ? 480 : held === 1 ? PAUSE : Math.max(100, 240 - held * 16));
}
const collect = () => { const l = stars.filter((q) => q.go === undefined && q.leave === undefined); l.forEach((q, i) => { q.leave = i * .07; }); run(); };
function showPad(at) { // the bolt goes under the finger, the other four in an arc above it
  const a = layer.getBoundingClientRect(), wide = document.documentElement.clientWidth, c = at || [a.left + w / 2, a.top + h * .66];
  // Near an edge of the screen the arc slides sideways and lifts a little, so the bolt can stay where the finger is.
  const cx = Math.max(119, Math.min(wide - 119, c[0])), sx = cx - c[0], lift = 16 * clamp((Math.abs(sx) - 30) / 15);
  // The arc stays under the numbers. A press too high on the case gets its bolt a little lower instead.
  const y = Math.max(a.top + panel.offsetTop + panel.offsetHeight + 113 + lift, c[1]); sunk = at ? y - c[1] : 0;
  for (const k in keys5) if (k !== 'hold') { keys5[k].style.setProperty('--dx', PAD[k][0] + sx + 'px'); keys5[k].style.setProperty('--dy', PAD[k][1] - lift + 'px'); }
  pad.style.left = c[0] - a.left + 'px'; pad.style.top = y - a.top + 'px'; if (!pad.classList.contains('on')) { void pad.offsetWidth; pad.classList.add('on'); } // already out: it glides over
}
const zoneAt = (x, y) => { // which button a point is on. Where the finger went down counts as the bolt until it has really moved away, and further when the bolt could not be put under it.
  const off = home ? Math.hypot(x - home[0], y - home[1]) : 1e9; if (off < (sunk > 12 ? 40 : 22)) return 'hold';
  let to = '', far = 37; for (const k in keys5) { const r = keys5[k].getBoundingClientRect(), d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2); if (d < far) { far = d; to = k; } }
  return to || (off < 40 ? 'hold' : '');
};
const pop = (b) => { if (!still()) b.animate([{ scale: 1.5 }, {}], { duration: 300, easing: 'cubic-bezier(.2,1.5,.4,1)' }); }; // it pops, and comes back
const idle = () => n >= MAX ? 'You gave all ' + MAX : 'Hold the bolt for more';
function into(z, first) { // the finger came onto a button, or went down on it. Adding and removing go again and again for as long as it stays.
  zone = z; clearTimeout(wait); clearTimeout(rep); wait = rep = 0; for (const k in keys5) keys5[k].classList.toggle('over', k === z);
  const again2 = (act, none) => { const go = () => { if (!act()) return say(none); pop(keys5[z]); rep = setTimeout(go, 520); }; if (first) go(); else rep = setTimeout(go, 140); }; // a tap acts at once; sliding onto it waits a moment, so passing over does nothing
  if (z === 'hold') { if (n >= MAX) say('You gave all ' + MAX); else { say('Keep holding for more'); if (first) pour(); else wait = setTimeout(pour, 280); } }
  else if (z === 'add') { say('Add one'); again2(more, 'You gave all ' + MAX); }
  else if (z === 'less') { say('Remove one'); again2(less, 'Nothing to remove'); }
  else if (z === 'reset') say(n ? 'Let go to reset' : 'Nothing to reset');
  else if (z === 'done') say('Let go to finish');
  else say(idle());
}
function slide(x, y) { const z = zoneAt(x, y); if (z !== zone) into(z); } // the finger moved while it is down
function start(b, key, from) { // from: the button a press began on, when it did not begin on the cover
  if (down) return; if (open && b !== box) finish(0); if (!open && !stars.length && (layer.hidden || b === box)) seat(b);
  down = true; keys = !!key; held = 0; zone = ''; bye = false; clearTimeout(lull); lull = 0; if (open || b === box) clearTimeout(ending); ready();
  const go = () => { if (!open) { seat(b); begin(); } on = true; window.hyping = true; if (!from) { squash = !still(); home = key ? null : spot; showPad(home); if (n >= MAX) kick(130, 0, 0); } into(from || 'hold', true); run(); if (key && !from) keys5[n >= MAX ? 'done' : 'add'].focus({ preventScroll: true }); }; // from the keyboard, the buttons are where you go on
  if (from) { home = null; return go(); }
  window.plainCase?.(b); // get the case without stickers ready while the finger is still down
  if (key) return go();
  press = setTimeout(() => { if (box !== b) return; squash = !still(); run(); }, 90); wait = setTimeout(go, WAIT); // a tap or a scroll never gets this far
}
function stop() {
  if (!down) return; down = squash = false; clearTimeout(wait); clearTimeout(press); clearTimeout(rep); wait = rep = 0; window.hyping = false; const pick = zone; zone = ''; home = null; for (const k in keys5) keys5[k].classList.remove('over');
  linger();
  if (open) { block = performance.now(); if (on) { on = false; if (pick === 'reset' && n) return reset(); if (pick === 'done') bye = true; say(bye ? '' : idle()); if (stars.length) collect(); } if (!stars.length) finish(bye ? 0 : undefined); } else shut();
  run();
}
// It closes on Done, on a tap elsewhere, when the cover leaves the screen, and by itself once it has been left alone for a little while (see linger()).
function finish(ms, now) {
  clearTimeout(ending); if (!open || on || ms === undefined) return;
  const end = () => {
    clearTimeout(lull); lull = 0;
    if (layer.contains(document.activeElement)) box.querySelector('.hy')?.focus({ preventScroll: true });
    fizz(); open = false; shut(); layer.classList.remove('live'); pad.classList.remove('on'); box.parentElement?.classList.remove('hyping'); window.plainCase?.(box, false); changed(id);
    const b = box.isConnected && box.querySelector('.hy'); if (b && !now) { const p = local(b); flash(p[0], p[1], 80, .3); spray(p[0], p[1], 10, 260); run(); }
    if (store.dirty[id]) { push(); if (window.account && !window.account.user() && n && !told) { told = true; toast('Sign in to make your hype count'); } }
  };
  if (ms) ending = setTimeout(end, ms); else end();
}
let told = false;
// Left alone, hype mode goes away after IDLE. Anything done in it starts the wait again: it never leaves under a finger, while bolts are still on their way, or while the keyboard is in it.
const IDLE = 4000; let lull = 0;
function linger() { clearTimeout(lull); lull = 0; if (open && !down) lull = setTimeout(() => { lull = 0; if (!open || down || on) return; if (stars.length || layer.contains(document.activeElement)) return linger(); finish(0); }, IDLE); }
function reset() {
  if (on || !n) return; let c = got; fizz(); n = got = 0; record(); share(); cells.forEach((e) => e.classList.remove('f')); tube.classList.remove('over'); clearInterval(tally); if (still() || !c) show(base); else tally = setInterval(() => { show(base + --c); if (!c) { clearInterval(tally); again(num, 'hit'); } }, 32); rank(); say(idle()); finish(); run();
}
function rank() { const r = inWeek(id, base + got); if (r && r !== was) { roll(pos, '#' + r); if (!was || r < was) { const p = local(pos); flash(p[0], p[1], 52, .24); spray(p[0], p[1], 14, 320); } } if (!r) pos.textContent = ''; where.style.visibility = r ? '' : 'hidden'; was = r; fit(); }
function land() { clearInterval(tally); got++; tube.classList.remove('over'); show(base + got); again(num, 'hit'); rank(); }

function scene(dt, wall) {
  let moving = false; const aim = on ? .38 + .62 * n / MAX : stars.length ? .5 : squash ? .3 : 0; heat += (aim - heat) * (1 - Math.exp(-(aim > heat ? 16 : 7) * dt)); if (heat < .01) heat = 0;
  const body = () => { f.translate(px, py + jy); f.rotate((px * .22 + jr) * Math.PI / 180); f.scale(sc * js, sc * js); };
  let swell = 0; if (boom >= 0) { boom += wall; if (boom >= .64) boom = -1; else { swell = boom < .16 ? 1 - (1 - boom / .16) ** 2 : (1 - (boom - .16) / .48) ** 2; moving = true; } }
  if (heat) { // the glow is behind the case, so the shape of the case is cut out of it
    f.save(); f.scale(1, 1.3); stamp(f, art.halo, 0, 0, (w * .76 + heat * 75) * (1 + .22 * swell), 0, heat); f.restore();
    f.save(); body(); f.globalCompositeOperation = 'destination-out'; f.beginPath(); f.roundRect(-w / 2, -h / 2, w, h, w * .085); f.fill(); f.restore(); moving = true;
  }
  f.save(); body(); const stuck = stars.filter((q) => q.go === undefined && q.t >= T);
  if (on && !still() && stuck.length > 1) { // lightning jumps between the bolts once there are a few
    arcT -= dt; if (arcT <= 0) { arcT = .055; arcs = []; for (let i = 0; i < Math.min(4, stuck.length >> 1); i++) { const a = stuck[Math.floor(rnd(0, stuck.length))], z = stuck[Math.floor(rnd(0, stuck.length))]; if (a !== z) arcs.push([[a.x, a.y], [z.x, z.y]]); } }
    f.globalCompositeOperation = 'lighter'; for (const [a, z] of arcs) jag(f, a, z, .6 + n * .08); f.globalCompositeOperation = 'source-over'; moving = true;
  }
  for (const q of stuck) { const e = clamp((q.t - T) / .2); if (e < 1) moving = true; stamp(f, art.tube, q.x, q.y, q.r * (1 + .7 * (1 - e) ** 2), q.a); if (e < 1) { f.globalCompositeOperation = 'lighter'; stamp(f, art.halo, q.x, q.y, (q.big ? 120 : 62) * (1 - e * .4), 0, (1 - e) ** 1.5); f.globalCompositeOperation = 'source-over'; } }
  for (let i = ghosts.length; i--;) { const q = ghosts[i]; q.t += dt; moving = true; const e = clamp(q.t / .2); if (e >= 1) { ghosts.splice(i, 1); spray(q.x, q.y, 4, 150); continue; } stamp(f, art.tube, q.x, q.y, q.r * (1 + .25 * Math.sin(Math.min(1, e * 2) * Math.PI)) * (1 - e * e), q.a + e * .5, 1 - e * e); }
  f.restore();
  for (let i = stars.length; i--;) { const q = stars[i];
    if (q.go === undefined) { const old = q.t; q.t += q.hit && old < T ? wall : dt;
      if (q.t < T && q.hit) { moving = true; const far = Math.max(260, h * 1.1), R = w * .36, pt = (t) => [q.x, q.y - (1 - clamp((t - T + FALL) / FALL) ** 2.4) * far], p = pt(q.t), pts = []; for (let j = 0; j <= 10; j++) pts.push(pt(q.t - j * .011)); beam(f, pts, R * .4); stamp(f, art.big, p[0], p[1], R); } // the strike falls faster and faster, upright, with its light trailing behind
      else if (q.t < T) { moving = true; const pt = (t) => { const e = 1 - clamp(t / T); return [q.x + q.dx * e * 340, q.y + q.dy * e * 340]; }, p = pt(q.t), pts = []; for (let j = 0; j <= 10; j++) pts.push(pt(q.t - j * .009)); beam(f, pts, q.r * .9); stamp(f, art.hot, p[0], p[1], q.r * (1 + .7 * (1 - q.t / T)), q.a + (T - q.t) * 20); }
      else if (old < T) { const p = q.big ? 1.8 : 1; moving = true; if (q.hit) struck(q); else { kick(-q.dx * 230 * p, -q.dy * 230 * p, -1.6 * p); spray(q.x, q.y, q.big ? 22 : 9, q.big ? 560 : 360); ring(q.x, q.y, q.big ? 130 : 46, q.big ? .34 : .22, q.big ? 7 : 4); }
        const c = cells[q.i], s = local(c); c.classList.add('f'); flash(s[0], s[1], 30, .2); spray(s[0], s[1], 4, 170); if (q.big) { tube.classList.add('over'); cells.forEach((e) => { const a = local(e); spray(a[0], a[1], 3, 300); }); } }
      if (q.leave !== undefined) { moving = true; if (q.t >= T + .07) q.go = -.02 - q.leave; }
    } else { moving = true; q.go += dt; if (q.go < 0) { stamp(f, art.tube, q.x, q.y, q.r * (1 + .12 * Math.sin(q.go * 60)), q.a); continue; }
      const L = .28, to = local(sign), mx = q.x + (q.x < 0 ? -1 : 1) * 46, my = q.y + (q.y > to[1] ? 16 : -10), pt = (t) => { const u = clamp(t / L), e = u * u * (2.3 * u - 1.3), z = 1 - e; return [z * z * q.x + 2 * z * e * mx + e * e * to[0], z * z * q.y + 2 * z * e * my + e * e * to[1]]; }, p = pt(q.go);
      if (q.go >= L) { stars.splice(i, 1); ring(to[0], to[1], 26, .2, 3); flash(to[0], to[1], 34, .18); spray(to[0], to[1], 6, 240); land(); if (!stars.length && !on) { if (n >= MAX || held > 2) { ring(to[0], to[1], 150, .42, 6); spray(to[0], to[1], 20, 440); } if (!down) finish(bye ? 450 : undefined); } continue; }
      const pts = []; for (let j = 0; j <= 10; j++) pts.push(pt(q.go - j * .012)); if (q.go > .1) beam(f, pts, q.r * .8); stamp(f, art.hot, p[0], p[1], q.r * (1 - .35 * clamp(q.go / L)), q.a + q.go * 14); } }
  f.globalCompositeOperation = 'lighter';
  for (let i = rings.length; i--;) { const q = rings[i]; q.t += q.wall ? wall : dt; const e = q.t / q.l; if (e >= 1) { rings.splice(i, 1); continue; } if (e < 0) continue; // one that starts a moment later
    if (q.after) { stamp(f, art.big, q.x, q.y, q.r * (1 + .55 * e), 0, 1 - e); continue; } // what is left of the strike grows and fades
    if (q.plate) { f.save(); body(); f.globalAlpha = .85 * (e < .14 ? e / .14 : (1 - (e - .14) / .86) ** 2); f.fillStyle = '#FBF5FF'; f.beginPath(); f.roundRect(-w / 2, -h / 2, w, h, w * .05); f.fill(); f.restore(); continue; } // the flash, over the whole cover
    if (q.frame) { const o = 1 + .46 * (1 - (1 - e) ** 3), W = w * o, H = h * o; f.beginPath(); f.roundRect(-W / 2, -H / 2, W, H, w * .06 * o); f.strokeStyle = `rgba(160,70,255,${.4 * (1 - e)})`; f.lineWidth = 11; f.stroke(); f.strokeStyle = `rgba(232,208,255,${.95 * (1 - e)})`; f.lineWidth = 2.2 * o; f.stroke(); continue; } // the ring, in the shape of the case
    if (q.fly) { const u = 1 - (1 - e) ** 3, d = q.far * u; stamp(f, art.hot, q.x + q.cos * d, q.y + q.sin * d, w * (.04 + .045 * u), q.turn * u, e < .55 ? 1 : 1 - (e - .55) / .45); continue; } // a small bolt on its way out
    if (q.flash) { stamp(f, art.halo, q.x, q.y, q.r, 0, .8 * (1 - e) ** 1.6); continue; } const o = 1 - (1 - e) ** 3; f.beginPath(); f.arc(q.x, q.y, q.r * o, 0, TAU); f.strokeStyle = `rgba(147,39,255,${.6 * (1 - e)})`; f.lineWidth = q.w * 2.4 * (1 - e); f.stroke(); f.strokeStyle = `rgba(240,220,255,${1 - e})`; f.lineWidth = q.w * .7 * (1 - e); f.stroke(); }
  f.lineCap = 'round'; for (let i = bits.length; i--;) { const q = bits[i]; q.t += dt; const e = q.t / q.l; if (e >= 1) { bits.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-4 * dt); q.vy *= Math.exp(-4 * dt); f.beginPath(); f.moveTo(q.x, q.y); f.lineTo(q.x - q.vx * .045, q.y - q.vy * .045); f.strokeStyle = `rgba(147,39,255,${.7 * (1 - e)})`; f.lineWidth = q.w * 3; f.stroke(); f.strokeStyle = `rgba(245,230,255,${1 - e})`; f.lineWidth = q.w; f.stroke(); }
  f.globalCompositeOperation = 'source-over'; return moving || bits.length > 0 || rings.length > 0;
}
function frame(t) {
  raf = 0; const dt = Math.min(Math.max(0, (t - last) / 1000), .034), wall = t - seen > 100 ? .016 : Math.max(0, (t - seen) / 1000); last = seen = t; // dt is the scene's own clock: run() sets `last` back before every frame, so it runs ahead of the wall clock, and everything here is timed to that. `wall` is true time, for the strike
  if (!box?.isConnected) { stars = []; ghosts = []; bits = []; rings = []; boom = dip = -1; jy = jr = 0; js = 1; down = on = window.hyping = false; clearTimeout(wait); clearTimeout(rep); if (open) finish(0, true); layer.hidden = true; return; }
  const q = Math.min(devicePixelRatio, 2); f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, canvas.width, canvas.height); f.setTransform(q, 0, 0, q, (w / 2 - X0) * q, (h / 2 + OVER) * q);
  const goal = squash ? .95 : 1; vs += ((goal - sc) * 1100 - vs * 30) * dt; sc += vs * dt; vx += (-px * 1100 - vx * 30) * dt; px += vx * dt; vy += (-py * 1100 - vy * 30) * dt; py += vy * dt;
  const rest = Math.abs(sc - goal) < .002 && Math.abs(vs) < .02 && Math.abs(px) + Math.abs(py) < .1 && Math.abs(vx) + Math.abs(vy) < 2; if (rest) { sc = goal; px = py = vx = vy = vs = 0; }
  if (dip >= 0) { dip += wall; if (dip >= .56) { dip = -1; jy = jr = 0; js = 1; } else { const [y, k, r] = dipAt(dip); jy = y * h * .053; js = k; jr = r; } }
  const s = box.style, home = rest && goal === 1 && dip < 0; s.translate = home ? '' : `${px}px ${py + jy}px`; s.rotate = home ? '' : px * .22 + jr + 'deg'; s.scale = home ? '' : sc * js;
  if (scene(dt, wall) || !rest || dip >= 0) run(); else if (!open && !down) shut();
}
const run = () => { if (!raf && art) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };

/* ---------- Tap opens the game, hold gives hype ---------- */
const main = document.getElementById('main'), mains = [main, document.getElementById('page')].filter(Boolean), onBoth = (...a) => mains.forEach((m) => m.addEventListener(...a)), coverOf = (e) => { const b = e.target.closest?.('.box'); return b?.querySelector('.hy') && e.target.closest('.box a') ? b : null; };
onBoth('pointerdown', (e) => { const b = coverOf(e); if (!b || e.button || !e.isPrimary || document.documentElement.classList.contains('paging')) return; at = spot = [e.clientX, e.clientY]; start(b); });
addEventListener('pointermove', (e) => { if (lull && e.pointerType === 'mouse' && pad.contains(e.target)) linger(); if (on && !keys) slide(e.clientX, e.clientY); if (at && down && !on && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10) { at = null; stop(); } }, { passive: true });
for (const x of ['pointerup', 'pointercancel', 'blur']) addEventListener(x, () => { at = null; if (x !== 'pointerup') zone = ''; if (!keys) stop(); });
// A press that begins on one of the five buttons. From the keyboard a button acts once.
pad.addEventListener('pointerdown', (e) => { const k = e.target.closest('button')?.dataset.do; if (!k || e.button || !e.isPrimary || !open || down) return; e.preventDefault(); at = null; spot = [e.clientX, e.clientY]; start(box, false, k); });
pad.addEventListener('click', (e) => { const k = e.target.closest('button')?.dataset.do; if (!k || e.detail || !open || down) return; if (k === 'done') return finish(0); if (k === 'reset') return reset(); if (!(k === 'less' ? less() : more())) say(k === 'less' ? 'Nothing to remove' : 'You gave all ' + MAX); else say(idle()); collect(); linger(); });
pad.addEventListener('contextmenu', (e) => e.preventDefault());
layer.addEventListener('keydown', linger); layer.addEventListener('focusout', linger);
document.addEventListener('pointerdown', (e) => { if (open && !on && !layer.contains(e.target) && !box.contains(e.target)) finish(0); }, true);
// Lifting the finger after a hold, and every tap in hype mode, must not open the game page.
onBoth('click', (e) => { const b = e.target.closest?.('.box'); if (b && b === box && e.target.closest('a') && (open || performance.now() - block < 400)) { e.preventDefault(); e.stopPropagation(); } }, true);
onBoth('contextmenu', (e) => { if (down || (open && box.contains(e.target))) e.preventDefault(); });
onBoth('dragstart', (e) => { if (coverOf(e)) e.preventDefault(); });
onBoth('click', (e) => { const b = e.target.closest('.hy'); if (!b) return; if (e.detail === 0) { start(b.parentElement, true); stop(); } else ask(b); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) finish(0); });
addEventListener('scroll', () => { if (!open || down) return; const b = box.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) finish(0, true); }, { passive: true });
addEventListener('scroll', (e) => { if (open && e.target !== document && e.target.contains?.(box)) { stop(); finish(0, true); } }, { capture: true, passive: true });
addEventListener('resize', () => { if (open && Math.abs(box.clientWidth - w) > 2) { stop(); finish(0, true); } else follow(); });
addEventListener('hashchange', () => { if (open) { stop(); finish(0, true); } });

/* ---------- The hint: the count says "Hold to hype" for a moment. Once per visit, until they have done it ---------- */
const ask = (b) => { if (open) return; again(b, 'asks'); setTimeout(() => b.classList.remove('asks'), 2600); };
const eye = new IntersectionObserver((l) => { const x = l.find((q) => q.isIntersecting); if (!x) return; eye.disconnect(); setTimeout(() => { if (x.target.isConnected && !Object.keys(store.mine).length) ask(x.target); hinted = true; }, 900); }, { threshold: 1, rootMargin: '0px 0px -30% 0px' });
let hinted = Object.keys(store.mine).length > 0, watched = null;
const look = () => { tabs(); if (hinted || watched?.isConnected) return; watched = document.querySelector('#main .hy, #page .hy'); if (watched) { eye.disconnect(); eye.observe(watched); } };
{ const w = new MutationObserver(look); mains.forEach((m) => w.observe(m, { childList: true, subtree: true })); } look();

/* ---------- Shared counts, for people who are signed in ---------- */
let cloud = null, line = Promise.resolve();
function push() {
  return line = line.then(async () => { const u = window.account?.user(); if (!cloud || !u || store.uid !== u.uid) return;
    for (const k of Object.keys(store.dirty)) { const v = given(k), old = sent[k] || 0; try { await cloud.give(u.uid, k, v); } catch (e) { console.warn('Hype is kept on this device for now:', e.code || e); return; }
      sent[k] = v; totals[k] = Math.max(0, (totals[k] || 0) + v - old); if (given(k) === v) delete store.dirty[k]; keep(); }
    changed(); });
}
function join(c) {
  cloud = c.hype; if (!cloud) return;
  cloud.totals().then((t) => { totals = t; if (!open) changed(); }).catch((e) => console.warn('Shared hype is not available yet:', e.code || e));
  c.watch(async (u) => {
    if (!u) { sent = {}; return; }
    try { const theirs = await cloud.mine(u.uid), first = store.uid !== u.uid; sent = { ...theirs };
      for (const k of new Set([...Object.keys(theirs), ...Object.keys(store.mine)])) { const a = theirs[k] || 0, b = given(k); if (first ? b > a : store.dirty[k]) store.dirty[k] = 1; else { delete store.dirty[k]; if (a) store.mine[k] = a; else delete store.mine[k]; } }
      store.uid = u.uid; keep(); if (!open) changed(); push();
    } catch (e) { console.warn('Shared hype is not available yet:', e.code || e); }
  });
}
window.hype = { says, mine, tone, level: mine, give, join, fresh: () => changed(), flush: () => push(), forget: () => { try { localStorage.removeItem(KEY); } catch { /* storage is off */ } }, bolt: hot,
  count: (id) => (mine(id) == null ? null : count(id)), given: () => Object.keys(store.mine).filter((id) => store.mine[id] > 0) }; // count: a game's hype as its card shows it. given: the games you gave hype to
dispatchEvent(new Event('hype')); // the dials were drawn before this file arrived
