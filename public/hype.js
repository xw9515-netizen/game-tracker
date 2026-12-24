// Hype: hold the cover of a game that is not out yet. Glowing bolts slam onto the case and are collected into a count, up to 10 per person.
// Counts start from the people following a game on IGDB, plus the hype given here. Games are only ranked against others out the same week or in the same genre.
// Every game also has a volume from 0 to 10, shown as a meter on its case and as the dial on the big picture.
/* global raw, lib, el, toast, everywhere, left, calm */
const MAX = 10, WAIT = 240, KEY = 'game-tracker-hype', TAU = Math.PI * 2, SHAPE = 'M3 11H5V9H7V7H9V5H11V3H13V1H21V3H19V5H17V7H15V9H21V11H19V13H17V15H15V17H13V19H11V21H7V23H5V19H7V15H9V13H3z';
const rnd = (a, b) => a + Math.random() * (b - a), clamp = (v) => Math.max(0, Math.min(1, v));

/* ---------- Counts and rankings ---------- */
// mine: what this person gave. dirty: not in their account yet. sent: what the account holds, already part of totals.
let store = { mine: {}, dirty: {}, uid: '' }, sent = {}, totals = {}, book = null;
try { store = { ...store, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* storage is off */ }
const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* storage is off */ } };
const given = (id) => store.mine[id] || 0;
const week = (d) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() - (t.getUTCDay() + 6) % 7); return t.toISOString().slice(0, 10); };
const GENRE = { 'Role-playing (RPG)': 'RPGs', Shooter: 'shooters', Simulator: 'sims', Platform: 'platformers', Puzzle: 'puzzle games', 'Real Time Strategy (RTS)': 'real-time strategy', 'Turn-based strategy (TBS)': 'turn-based strategy', "Hack and slash/Beat 'em up": 'hack and slash', 'Card & Board Game': 'card and board games' };
function pools() { // worked out once, until a count changes
  if (book?.raw === raw) return book;
  book = { raw, base: new Map(), weeks: new Map(), genres: new Map(), of: new Map() };
  for (const g of [...Object.values(lib), ...everywhere(raw)]) book.base.set(g.id, Math.max(g.hypes || 0, book.base.get(g.id) || 0));
  const add = (m, k, id) => m.set(k, [...(m.get(k) || []), id]);
  for (const g of raw.upcoming) { if (book.of.has(g.id) || (g.date && left(g) <= 0)) continue; book.of.set(g.id, g); if (g.date) add(book.weeks, week(g.date), g.id); for (const n of g.genres || []) add(book.genres, n, g.id); }
  return book;
}
const count = (id) => Math.max(0, (pools().base.get(id) || 0) + (totals[id] || 0) - (sent[id] || 0) + given(id));
// Volume: one step each time other people's hype doubles, up to three more as the date gets close, and one for every hype you gave. Null for a game that is out.
const NEAR = [[7, 3], [30, 2], [90, 1]];
function level(id) {
  if (typeof raw !== 'object' || !raw) return null; const g = pools().of.get(id); if (!g) return null;
  const days = g.date ? left(g) : Infinity, close = (NEAR.find((x) => days <= x[0]) || [0, 0])[1];
  return Math.min(MAX, Math.floor(Math.log2(count(id) - given(id) + 1)) + close + given(id));
}
const place = (list, id, mine) => 1 + list.filter((x) => x !== id && count(x) > mine).length;
// A place is only worth showing among a few games, and near the top.
const shown = (list, id, mine) => { if (!mine || !list || list.length < 3) return 0; const n = place(list, id, mine); return n <= 10 ? n : 0; };
const inWeek = (id, mine = count(id)) => { const b = pools(), g = b.of.get(id); return g?.date ? shown(b.weeks.get(week(g.date)), id, mine) : 0; };
function says(id) { // for the game's own page: every ranking it does well in
  const b = pools(), g = b.of.get(id); if (!g) return null;
  const n = count(id), out = [[inWeek(id), 'in its release week'], ...(g.genres || []).map((x) => [shown(b.genres.get(x), id, n), 'in ' + (GENRE[x] || x.toLowerCase() + ' games')]).sort((a, c) => a[0] - c[0])].filter((x) => x[0]);
  return { count: n, ranks: out.slice(0, 4).map(([p, where]) => '#' + p + ' ' + where) };
}

/* ---------- The tab on top of each case ---------- */
const bolt = () => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + SHAPE + '"/></svg>'; return t.content.firstChild; };
const meter = () => el('i', { class: 'vol' }, ...Array.from({ length: MAX }, (_, i) => el('i', { style: '--i:' + i })));
function tab(b) {
  const id = b.dataset.hy, n = count(id), r = inWeek(id), lv = level(id) || 0, key = [n, r, given(id) > 0, lv].join(); if (b.dataset.at === key) return; b.dataset.at = key;
  b.setAttribute('aria-label', (n === 1 ? '1 hype' : n + ' hypes') + ', volume ' + lv + ' of ' + MAX + (r ? ', number ' + r + ' in its release week' : '') + '. Press Enter to add one.'); b.classList.toggle('gave', given(id) > 0);
  b.classList.toggle('long', n > 99);
  // The meter is kept and only its steps change, so a new level lights up one step after the other.
  if (!b.firstChild) b.append(el('span', { class: 'hy-at' }), el('span', { class: 'hy-ask' }, 'Hold to hype'), meter());
  b.firstChild.replaceChildren(...[bolt(), el('b', {}, n ? n.toLocaleString('en-US') : 'Hype'), r ? el('em', {}, '#' + r) : null, r ? el('small', {}, 'release week') : null].filter(Boolean));
  [...b.lastChild.children].forEach((e, i) => e.classList.toggle('on', i < lv)); b.lastChild.classList.toggle('max', lv >= MAX);
}
const tabs = () => { if (raw) document.querySelectorAll('#main .hy').forEach(tab); };
const changed = () => { book = null; tabs(); dispatchEvent(new Event('hype')); };
// From a dial: one tap gives one hype, and undoing takes it back. Answers what you have given now, or null when nothing changed.
function give(id, by) {
  if (open || down || typeof raw !== 'object' || !raw || !pools().of.has(id)) return null;
  const n = Math.max(0, Math.min(MAX, given(id) + by)); if (n === given(id)) return null;
  if (n) store.mine[id] = n; else delete store.mine[id]; store.dirty[id] = 1; keep(); changed(); push(); return n;
}

/* ---------- Glow is painted once into small pictures, then stamped. Live blur would heat up a phone. ---------- */
let art = null;
const paint = (s, f) => { const c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'); x.translate(s / 2, s / 2); f(x); return c; };
const cut = (r) => { const p = new Path2D(), k = r / 10.6; p.addPath(new Path2D(SHAPE), new DOMMatrix([k, 0, 0, k, -12 * k, -12 * k])); return p; };
const ready = () => art ||= {
  tube: paint(240, (x) => { const p = cut(66); x.lineJoin = 'miter'; x.fillStyle = 'rgba(33,6,71,.88)'; x.fill(p); x.shadowColor = '#8A1CFF'; x.shadowBlur = 44; x.strokeStyle = '#9327FF'; x.lineWidth = 17; x.stroke(p); x.shadowBlur = 18; x.strokeStyle = '#C27BFF'; x.lineWidth = 10; x.stroke(p); x.shadowBlur = 0; x.strokeStyle = '#F8F0FF'; x.lineWidth = 4.6; x.stroke(p); }),
  hot: paint(240, (x) => { const p = cut(62); x.lineJoin = 'miter'; x.shadowColor = '#8A1CFF'; x.shadowBlur = 50; x.strokeStyle = x.fillStyle = '#B45CFF'; x.lineWidth = 20; x.stroke(p); x.fill(p); x.shadowBlur = 16; x.shadowColor = '#fff'; x.strokeStyle = x.fillStyle = '#FBF5FF'; x.lineWidth = 7; x.stroke(p); x.fill(p); }),
  halo: paint(256, (x) => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 128); g.addColorStop(0, 'rgba(190,110,255,.95)'); g.addColorStop(.28, 'rgba(147,39,255,.55)'); g.addColorStop(.62, 'rgba(110,20,240,.16)'); g.addColorStop(1, 'rgba(90,0,220,0)'); x.fillStyle = g; x.fillRect(-128, -128, 256, 256); }),
};
const stamp = (x, im, cx, cy, r, a = 0, o = 1) => { if (o <= 0 || r <= 0) return; x.globalAlpha = Math.min(1, o); const s = r * (im === art.halo ? 2 : 240 / 62); x.translate(cx, cy); if (a) x.rotate(a); x.drawImage(im, -s / 2, -s / 2, s, s); if (a) x.rotate(-a); x.translate(-cx, -cy); x.globalAlpha = 1; };
const ribbon = (x, pts, w, col) => { const L = [], R = [], N = pts.length - 1; for (let i = 0; i <= N; i++) { const q = pts[i], n = pts[Math.min(i + 1, N)], m = pts[Math.max(i - 1, 0)], a = Math.atan2(n[1] - m[1], n[0] - m[0]) + Math.PI / 2, k = w * (1 - i / N), c = Math.cos(a) * k, d = Math.sin(a) * k; L.push([q[0] + c, q[1] + d]); R.unshift([q[0] - c, q[1] - d]); } x.fillStyle = col; x.beginPath(); for (const q of [...L, ...R]) x.lineTo(q[0], q[1]); x.closePath(); x.fill(); };
const beam = (x, pts, w) => { x.globalCompositeOperation = 'lighter'; ribbon(x, pts, w * 2, 'rgba(110,20,255,.28)'); ribbon(x, pts, w * 1.15, 'rgba(147,39,255,.6)'); ribbon(x, pts, w * .62, 'rgba(199,125,255,.85)'); ribbon(x, pts, w * .26, '#fff'); x.globalCompositeOperation = 'source-over'; };
const jag = (x, a, b, w) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m = Math.max(3, Math.round(d / 22)), nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d, pts = [a]; for (let i = 1; i < m; i++) { const t = i / m, o = rnd(-9, 9); pts.push([a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + ny * o]); } pts.push(b); for (const [c, k] of [['rgba(138,28,255,.45)', 4.5], ['rgba(235,210,255,.95)', 1.3]]) { x.beginPath(); pts.forEach((p) => x.lineTo(p[0], p[1])); x.strokeStyle = c; x.lineWidth = w * k; x.lineJoin = 'round'; x.stroke(); } };

/* ---------- The layer that shows it, laid over the page around one case ---------- */
const num = el('b'), pos = el('i'), mineAt = el('small'), where = el('small', {}, 'release week'), sign = el('span', { class: 'hy-ic' }, bolt()), tube = el('div', { class: 'hy-tube' }, ...Array.from({ length: MAX }, (_, i) => el('u', { style: '--i:' + i }))), cells = [...tube.children];
const panel = el('div', { class: 'hy-panel' }, el('p', {}, sign, num, pos), el('div', { class: 'hy-two' }, mineAt, where), tube);
const tip = el('p', { role: 'status' }), undo = el('button', { onclick: () => reset() }, 'Reset'), done = el('button', { class: 'hy-done', onclick: () => finish(0) }, el('span', {}, 'Done')), acts = el('div', { class: 'hy-acts' }, tip, el('div', {}, undo, done));
// While a finger is down: a ring around it that fills until hype starts pouring, and two buttons beside it to slide onto and let go.
const RING = 650, ringOf = () => { const t = document.createElement('template'); t.innerHTML = '<svg class="hy-ring" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" pathLength="100"/></svg>'; return t.content.firstChild; };
const slides = { reset: el('b', {}, 'Reset'), done: el('b', {}, 'Done') }, orbit = el('div', { class: 'hy-orbit', 'aria-hidden': 'true' }, ringOf(), slides.reset, slides.done);
const canvas = el('canvas', { 'aria-hidden': 'true' }), layer = el('div', { class: 'hy-layer', role: 'group', 'aria-label': 'Hype', hidden: '' }, canvas, panel, acts, orbit), f = canvas.getContext('2d');
document.body.append(layer);
const SPOT = [[.8, -.8], [-.9, -.42], [.94, .2], [-.74, .84], [.2, -.95], [-.96, .22], [.76, .78], [-.6, -.9], [.98, -.34], [.02, .5]], T = .12, OVER = 180;
let box = null, id = '', w = 0, h = 0, X0 = 0, n = 0, got = 0, base = 0, open = false, on = false, down = false, keys = false, wait = 0, press = 0, ending = 0, held = 0, at = null, block = 0, was = 0;
let over = '', bye = false, near = 0, spot = null; // over: the button the finger is on, spot: where it went down
let raf = 0, last = 0, heat = 0, sc = 1, vs = 0, px = 0, vx = 0, py = 0, vy = 0, squash = false, stars = [], bits = [], rings = [], arcs = [], arcT = 0, ghosts = [], tally = 0;
const still = () => calm.matches;
// Points are measured from the middle of the case.
const local = (e) => { const a = e.getBoundingClientRect(), b = layer.getBoundingClientRect(); return [a.left - b.left + a.width / 2 - w / 2, a.top - b.top + a.height / 2 - h / 2]; };
const kick = (a, b, z) => { if (still()) return; vx += a; vy += b; vs += z; };
const spray = (X, Y, m, v) => { if (still()) return; for (let i = 0; i < m; i++) { const a = rnd(0, TAU), q = rnd(.35, 1) * v; bits.push({ x: X, y: Y, vx: Math.cos(a) * q, vy: Math.sin(a) * q, t: 0, l: rnd(.18, .42), w: rnd(1.2, 2.6) }); } };
const ring = (x, y, r, l = .3, w = 5) => rings.push({ x, y, r, l, w, t: 0 }), flash = (x, y, r, l = .22) => rings.push({ x, y, r, l, t: 0, flash: 1 });
const again = (e, c) => { e.classList.remove(c); void e.offsetWidth; e.classList.add(c); };
const roll = (e, t) => { if (e.textContent === t) return; e.textContent = t; if (!still() && t) e.animate([{ transform: 'translateY(75%) scale(1.25)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 190, easing: 'cubic-bezier(.2,1.3,.4,1)' }); };

function seat(b) { // lay the layer over this case
  if (box && box !== b) { box.style.translate = box.style.rotate = box.style.scale = ''; sc = 1; px = py = vx = vy = vs = 0; } clearTimeout(ending); ghosts = []; rings = []; bits = [];
  box = b; id = b.dataset.id; const r = b.getBoundingClientRect(), wide = document.documentElement.clientWidth; w = r.width; h = r.height;
  layer.style.left = r.left + scrollX + 'px'; layer.style.top = r.top + scrollY + 'px'; layer.style.width = w + 'px'; layer.style.height = h + 'px'; layer.hidden = false;
  const L = Math.max(0, r.left - 260), R = Math.min(wide, r.right + 260), q = Math.min(devicePixelRatio, 2), H = h + OVER * 2; X0 = L - r.left;
  canvas.width = Math.round((R - L) * q); canvas.height = Math.round(H * q); Object.assign(canvas.style, { left: X0 + 'px', top: -OVER + 'px', width: R - L + 'px', height: H + 'px' });
}
function begin() { // the numbers grow out of the tab, and the buttons take the place of the title
  // The panel starts as exactly the tab, and grows from there.
  open = true; clearInterval(tally); n = got = given(id); base = count(id) - n; was = inWeek(id); 
  num.textContent = (base + got).toLocaleString('en-US'); pos.textContent = was ? '#' + was : ''; where.style.visibility = was ? '' : 'hidden'; cells.forEach((e, i) => e.classList.toggle('f', i < n)); share();
  // Kept on the screen, also for a case at its edge.
  const r = box.getBoundingClientRect(), wide = document.documentElement.clientWidth, foot = document.querySelector('.haze'), low = innerHeight - (getComputedStyle(foot).display === 'none' ? 12 : foot.offsetHeight - 36);
  const slide = (e, x, y) => { const W = e.offsetWidth, a = r.left + (w - W) / 2; e.style.left = Math.max(8, Math.min(wide - W - 8, a)) - r.left + 'px'; e.style.top = y + 'px'; };
  slide(panel, 0, Math.max(-94, 8 - r.top)); slide(acts, 0, Math.min(h + 10, low - r.top - acts.offsetHeight));
  const t = box.querySelector('.hy')?.getBoundingClientRect(), a = layer.getBoundingClientRect(), L = a.left + panel.offsetLeft, U = a.top + panel.offsetTop;
  if (t) panel.style.setProperty('--tab', `${t.top - U}px ${L + panel.offsetWidth - t.right}px ${U + panel.offsetHeight - t.bottom}px ${t.left - L}px`);
  void layer.offsetWidth; layer.classList.add('live'); box.parentElement.classList.add('hyping'); window.plainCase?.(box, true);
}
const share = () => { mineAt.textContent = 'You ' + n + '/' + MAX; undo.disabled = !n; };
const say = (t) => { if (tip.textContent === t) return; tip.textContent = t; if (!still() && t) tip.animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 170, easing: 'ease-out' }); };
// Bolts still on the case shrink away one after the other, and the layer goes only when everything has faded.
const fizz = () => { stars.filter((q) => q.go === undefined && q.t >= T).forEach((q, i) => ghosts.push({ x: q.x, y: q.y, r: q.r, a: q.a, t: -i * .025 })); stars = []; };
const shut = () => { clearTimeout(ending); ending = setTimeout(() => { if (!open && !down && !raf) layer.hidden = true; }, 420); };
function record() { if (given(id) === n) return; if (n) store.mine[id] = n; else delete store.mine[id]; store.dirty[id] = 1; keep(); book = null; }
function step() {
  if (n >= MAX) { wait = 0; return collect(); }
  n++; held++; record(); share(); const [u, v] = SPOT[n - 1], d = Math.hypot(u, v), b = n === MAX;
  stars.push({ i: n - 1, x: u * w * .48, y: v * h * .48, dx: u / d, dy: v / d, r: b ? 25 : 13 + n * 7 % 4, a: rnd(-.3, .3), t: 0, big: b }); navigator.vibrate?.(b ? 40 : 12); run();
  wait = setTimeout(step, n >= MAX ? 480 : held === 1 ? RING : Math.max(100, 240 - held * 16));
}
const collect = () => { const l = stars.filter((q) => q.go === undefined && q.leave === undefined); l.forEach((q, i) => { q.leave = i * .07; }); run(); };
function showOrbit() { // beside the finger, a little above it, and always on the screen
  if (!spot || !on) return; const wide = document.documentElement.clientWidth, x = Math.max(82, Math.min(wide - 82, spot[0])), y = Math.max(86, spot[1]);
  orbit.style.left = spot[0] - layer.getBoundingClientRect().left + 'px'; orbit.style.top = spot[1] - layer.getBoundingClientRect().top + 'px';
  orbit.style.setProperty('--x', x - spot[0] + 'px'); orbit.style.setProperty('--y', y - spot[1] + 'px'); for (const k in slides) slides[k].classList.remove('over'); void orbit.offsetWidth; orbit.classList.add('on');
}
function slide(x, y) { // the finger moved while holding
  let to = ''; for (const k in slides) { const b = slides[k].getBoundingClientRect(); if (orbit.classList.contains('on') && x > b.left - 10 && x < b.right + 10 && y > b.top - 12 && y < b.bottom + 12) to = k; }
  if (to === over) return; over = to; for (const k in slides) slides[k].classList.toggle('over', k === over); orbit.classList.toggle('picked', !!over); clearTimeout(wait); wait = 0;
  if (over) { navigator.vibrate?.(15); say(over === 'reset' ? 'Let go to reset' : 'Let go to finish'); } else { say('Keep holding for more'); if (n < MAX) wait = setTimeout(step, 260); }
}
function start(b, key) {
  if (down) return; if (open && b !== box) finish(0); if (!open && !stars.length && (layer.hidden || b === box)) seat(b);
  down = true; keys = !!key; held = 0; over = ''; bye = false; if (open || b === box) clearTimeout(ending); clearTimeout(near); ready();
  const go = () => { if (!open) { seat(b); begin(); } if (n >= MAX) { wait = 0; say('You gave all ' + MAX); kick(130, 0, 0); return run(); } on = true; window.hyping = true; if (!key) { if (layer.classList.contains('tapping')) near = setTimeout(showOrbit, 200); else { say('Keep holding for more'); showOrbit(); } } step(); };
  window.plainCase?.(b); // get the case without stickers ready while the finger is still down
  if (open || key) { squash = !still(); return go(); }
  press = setTimeout(() => { if (box !== b) return; squash = !still(); run(); }, 90); wait = setTimeout(go, WAIT); // a tap or a scroll never gets this far
}
function stop() {
  if (!down) return; down = squash = false; clearTimeout(wait); clearTimeout(press); clearTimeout(near); wait = 0; window.hyping = false; orbit.classList.remove('on', 'picked'); const pick = over; over = '';
  if (open) { block = performance.now(); layer.classList.add('tapping'); if (on) { on = false; if (pick === 'reset') return reset(); if (pick === 'done') bye = true; say(bye ? '' : n >= MAX ? 'You gave all ' + MAX : 'Tap to add 1, or hold for more'); if (stars.length) collect(); } if (!stars.length) finish(bye ? 0 : undefined); } else shut();
  run();
}
// Nothing closes it on its own: it waits for Done, a tap elsewhere, or the cover leaving the screen.
function finish(ms, now) {
  clearTimeout(ending); if (!open || on || ms === undefined) return;
  const end = () => {
    if (layer.contains(document.activeElement)) box.querySelector('.hy')?.focus({ preventScroll: true });
    fizz(); open = false; shut(); layer.classList.remove('live', 'tapping'); box.parentElement?.classList.remove('hyping'); window.plainCase?.(box, false); changed();
    const b = box.isConnected && box.querySelector('.hy'); if (b && !now) { const p = local(b); flash(p[0], p[1], 80, .3); spray(p[0], p[1], 10, 260); run(); }
    if (store.dirty[id]) { push(); if (window.account && !window.account.user() && n && !told) { told = true; toast('Sign in to make your hype count'); } }
  };
  if (ms) ending = setTimeout(end, ms); else end();
}
let told = false;
function reset() {
  if (on || !n) return; let c = got; fizz(); n = got = 0; record(); share(); cells.forEach((e) => e.classList.remove('f')); tube.classList.remove('over'); clearInterval(tally); if (still() || !c) num.textContent = base.toLocaleString('en-US'); else tally = setInterval(() => { num.textContent = (base + --c).toLocaleString('en-US'); if (!c) { clearInterval(tally); again(num, 'hit'); } }, 32); rank(); say('Tap to add 1, or hold for more'); finish(); run(); done.focus({ preventScroll: true });
}
function rank() { const r = inWeek(id, base + got); if (r && r !== was) { roll(pos, '#' + r); if (!was || r < was) { const p = local(pos); flash(p[0], p[1], 52, .24); spray(p[0], p[1], 14, 320); } } if (!r) pos.textContent = ''; where.style.visibility = r ? '' : 'hidden'; was = r; }
function land() { clearInterval(tally); got++; tube.classList.remove('over'); num.textContent = (base + got).toLocaleString('en-US'); again(num, 'hit'); rank(); }

function scene(dt) {
  let moving = false; const aim = on ? .38 + .62 * n / MAX : stars.length ? .5 : squash ? .3 : 0; heat += (aim - heat) * (1 - Math.exp(-(aim > heat ? 16 : 7) * dt)); if (heat < .01) heat = 0;
  const body = () => { f.translate(px, py); f.rotate(px * .22 * Math.PI / 180); f.scale(sc, sc); };
  if (heat) { // the glow is behind the case, so the shape of the case is cut out of it
    f.save(); f.scale(1, 1.3); stamp(f, art.halo, 0, 0, w * .76 + heat * 75, 0, heat); f.restore();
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
    if (q.go === undefined) { const old = q.t; q.t += dt;
      if (q.t < T) { moving = true; const pt = (t) => { const e = 1 - clamp(t / T); return [q.x + q.dx * e * 340, q.y + q.dy * e * 340]; }, p = pt(q.t), pts = []; for (let j = 0; j <= 10; j++) pts.push(pt(q.t - j * .009)); beam(f, pts, q.r * .9); stamp(f, art.hot, p[0], p[1], q.r * (1 + .7 * (1 - q.t / T)), q.a + (T - q.t) * 20); }
      else if (old < T) { const p = q.big ? 1.8 : 1; moving = true; kick(-q.dx * 230 * p, -q.dy * 230 * p, -1.6 * p); spray(q.x, q.y, q.big ? 22 : 9, q.big ? 560 : 360); ring(q.x, q.y, q.big ? 130 : 46, q.big ? .34 : .22, q.big ? 7 : 4);
        const c = cells[q.i], s = local(c); c.classList.add('f'); flash(s[0], s[1], 30, .2); spray(s[0], s[1], 4, 170); if (q.big) { tube.classList.add('over'); cells.forEach((e) => { const a = local(e); spray(a[0], a[1], 3, 300); }); } }
      if (q.leave !== undefined) { moving = true; if (q.t >= T + .07) q.go = -.02 - q.leave; }
    } else { moving = true; q.go += dt; if (q.go < 0) { stamp(f, art.tube, q.x, q.y, q.r * (1 + .12 * Math.sin(q.go * 60)), q.a); continue; }
      const L = .28, to = local(sign), mx = q.x + (q.x < 0 ? -1 : 1) * 46, my = q.y + (q.y > to[1] ? 16 : -10), pt = (t) => { const u = clamp(t / L), e = u * u * (2.3 * u - 1.3), z = 1 - e; return [z * z * q.x + 2 * z * e * mx + e * e * to[0], z * z * q.y + 2 * z * e * my + e * e * to[1]]; }, p = pt(q.go);
      if (q.go >= L) { stars.splice(i, 1); ring(to[0], to[1], 26, .2, 3); flash(to[0], to[1], 34, .18); spray(to[0], to[1], 6, 240); land(); if (!stars.length && !on) { if (n >= MAX || held > 2) { ring(to[0], to[1], 150, .42, 6); spray(to[0], to[1], 20, 440); } if (!down) finish(bye ? 450 : undefined); } continue; }
      const pts = []; for (let j = 0; j <= 10; j++) pts.push(pt(q.go - j * .012)); if (q.go > .1) beam(f, pts, q.r * .8); stamp(f, art.hot, p[0], p[1], q.r * (1 - .35 * clamp(q.go / L)), q.a + q.go * 14); } }
  f.globalCompositeOperation = 'lighter';
  for (let i = rings.length; i--;) { const q = rings[i]; q.t += dt; const e = q.t / q.l; if (e >= 1) { rings.splice(i, 1); continue; } if (q.flash) { stamp(f, art.halo, q.x, q.y, q.r, 0, .8 * (1 - e) ** 1.6); continue; } const o = 1 - (1 - e) ** 3; f.beginPath(); f.arc(q.x, q.y, q.r * o, 0, TAU); f.strokeStyle = `rgba(147,39,255,${.6 * (1 - e)})`; f.lineWidth = q.w * 2.4 * (1 - e); f.stroke(); f.strokeStyle = `rgba(240,220,255,${1 - e})`; f.lineWidth = q.w * .7 * (1 - e); f.stroke(); }
  f.lineCap = 'round'; for (let i = bits.length; i--;) { const q = bits[i]; q.t += dt; const e = q.t / q.l; if (e >= 1) { bits.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.exp(-4 * dt); q.vy *= Math.exp(-4 * dt); f.beginPath(); f.moveTo(q.x, q.y); f.lineTo(q.x - q.vx * .045, q.y - q.vy * .045); f.strokeStyle = `rgba(147,39,255,${.7 * (1 - e)})`; f.lineWidth = q.w * 3; f.stroke(); f.strokeStyle = `rgba(245,230,255,${1 - e})`; f.lineWidth = q.w; f.stroke(); }
  f.globalCompositeOperation = 'source-over'; return moving || bits.length > 0 || rings.length > 0;
}
function frame(t) {
  raf = 0; const dt = Math.min(Math.max(0, (t - last) / 1000), .034); last = t;
  if (!box?.isConnected) { stars = []; ghosts = []; bits = []; rings = []; down = on = window.hyping = false; clearTimeout(wait); if (open) finish(0, true); layer.hidden = true; return; }
  const q = Math.min(devicePixelRatio, 2); f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, canvas.width, canvas.height); f.setTransform(q, 0, 0, q, (w / 2 - X0) * q, (h / 2 + OVER) * q);
  const goal = squash ? .95 : 1; vs += ((goal - sc) * 1100 - vs * 30) * dt; sc += vs * dt; vx += (-px * 1100 - vx * 30) * dt; px += vx * dt; vy += (-py * 1100 - vy * 30) * dt; py += vy * dt;
  const rest = Math.abs(sc - goal) < .002 && Math.abs(vs) < .02 && Math.abs(px) + Math.abs(py) < .1 && Math.abs(vx) + Math.abs(vy) < 2; if (rest) { sc = goal; px = py = vx = vy = vs = 0; }
  const s = box.style, home = rest && goal === 1; s.translate = home ? '' : `${px}px ${py}px`; s.rotate = home ? '' : px * .22 + 'deg'; s.scale = home ? '' : sc;
  if (scene(dt) || !rest) run(); else if (!open && !down) shut();
}
const run = () => { if (!raf && art) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };

/* ---------- Tap opens the game, hold gives hype ---------- */
const main = document.getElementById('main'), coverOf = (e) => { const b = e.target.closest?.('.box'); return b?.querySelector('.hy') && e.target.closest('.box a') ? b : null; };
main.addEventListener('pointerdown', (e) => { const b = coverOf(e); if (!b || e.button || !e.isPrimary || document.documentElement.classList.contains('opening-now')) return; at = spot = [e.clientX, e.clientY]; start(b); });
addEventListener('pointermove', (e) => { if (on && !keys) slide(e.clientX, e.clientY); if (at && down && !on && Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 10) { at = null; stop(); } }, { passive: true });
for (const x of ['pointerup', 'pointercancel', 'blur']) addEventListener(x, () => { at = null; if (x !== 'pointerup') over = ''; if (!keys) stop(); });
document.addEventListener('pointerdown', (e) => { if (open && !on && !layer.contains(e.target) && !box.contains(e.target)) finish(0); }, true);
// Lifting the finger after a hold, and every tap in hype mode, must not open the game page.
main.addEventListener('click', (e) => { const b = e.target.closest?.('.box'); if (b && b === box && e.target.closest('a') && (open || performance.now() - block < 400)) { e.preventDefault(); e.stopPropagation(); } }, true);
main.addEventListener('contextmenu', (e) => { if (down || (open && box.contains(e.target))) e.preventDefault(); });
main.addEventListener('dragstart', (e) => { if (coverOf(e)) e.preventDefault(); });
main.addEventListener('click', (e) => { const b = e.target.closest('.hy'); if (!b) return; if (e.detail === 0) { start(b.parentElement, true); stop(); } else ask(b); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) finish(0); });
addEventListener('scroll', () => { if (!open || down) return; const b = box.getBoundingClientRect(); if (b.bottom < 0 || b.top > innerHeight) finish(0, true); }, { passive: true });
addEventListener('scroll', (e) => { if (open && e.target !== document && e.target.contains?.(box)) { stop(); finish(0, true); } }, { capture: true, passive: true });
addEventListener('resize', () => { if (open && Math.abs(box.clientWidth - w) > 2) { stop(); finish(0, true); } });
addEventListener('hashchange', () => { if (open) { stop(); finish(0, true); } });

/* ---------- The hint: the count says "Hold to hype" for a moment. Once per visit, until they have done it ---------- */
const ask = (b) => { if (open) return; again(b, 'asks'); setTimeout(() => b.classList.remove('asks'), 2600); };
const eye = new IntersectionObserver((l) => { const x = l.find((q) => q.isIntersecting); if (!x) return; eye.disconnect(); setTimeout(() => { if (x.target.isConnected && !Object.keys(store.mine).length) ask(x.target); hinted = true; }, 900); }, { threshold: 1, rootMargin: '0px 0px -30% 0px' });
let hinted = Object.keys(store.mine).length > 0, watched = null;
const look = () => { tabs(); if (hinted || watched?.isConnected) return; watched = main.querySelector('.hy'); if (watched) { eye.disconnect(); eye.observe(watched); } };
new MutationObserver(look).observe(main, { childList: true, subtree: true }); look();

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
window.hype = { says, level, give, join, flush: () => push(), forget: () => { try { localStorage.removeItem(KEY); } catch { /* storage is off */ } } };
dispatchEvent(new Event('hype')); // the dials were drawn before this file arrived
