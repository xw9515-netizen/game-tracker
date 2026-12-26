// Turns the flat covers on the site into real boxes. One shared 3D renderer paints each box when it comes near the screen.
// If 3D is not available, the flat covers simply stay.
import { stateOf } from './state.js';
/* global lookup, setup, iHave, detail, themes, colorsOf */
const root = document.documentElement, calm = matchMedia('(prefers-reduced-motion: reduce)'), REST = { angle: 0, out: 0, lift: 0 }, TURNED = .34; // boxes in lists face straight ahead; only the big one on a game page is turned
const touch = matchMedia('(hover: none)').matches; // phones and tablets: draw less ahead, keep less in memory, and never draw during a scroll
let scrolled = 0; if (touch) addEventListener('scroll', () => { scrolled = performance.now(); }, { capture: true, passive: true });
const still = async () => { for (let i = 0; i < 12 && performance.now() - scrolled < 120; i++) await new Promise((ok) => setTimeout(ok, 60)); };
const done = new Map(), stood = new Map(); // finished pictures by game, so redrawing the page does not repaint them. The small ones of cases standing on a shelf are kept apart, so they never push a card's out
const kept = (box) => (box.dataset.turn ? stood : done).get(keyOf(box));
const remember = (box, v, k = keyOf(box)) => { const m = box.dataset.turn ? stood : done; m.delete(k); m.set(k, v); if (m.size > (box.dataset.turn ? 160 : touch ? 48 : 140)) m.delete(m.keys().next().value); };
// data-turn: the case stands turned by that much, to show its spine, and data-w says how wide its picture is.
const sizeOf = (box) => Math.round(+box.dataset.w || box.clientWidth), keyOf = (box) => box.dataset.id + '@' + sizeOf(box) + setup.consoles.join() + (setup.ps || []).join() + (box.dataset.as || '') + (box.dataset.ps || '') + (box.dataset.card || '') + (setup.news || '') + (setup.badges || '') + setup.services.join() + (box.dataset.turn ? 't' + box.dataset.turn : '') + ampKey(lookup(box.dataset.id));
const near = new Set(), queue = []; let kit, busy = 0;
// How far a box is from the screen, so the ones about to be seen are built first.
const away = (box) => { const b = box.getBoundingClientRect(); return Math.max(0, -b.bottom, b.top - innerHeight) + Math.max(0, -b.right, b.left - innerWidth); };
const canvasIn = (box) => { let c = box.querySelector('canvas'); if (!c) { c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); box.append(c); } return c; };
// Make the card exactly as big as the case in it, and keep the service label below a console's own banner.
const place = (box, seat) => { for (const k in seat) box.style.setProperty(k, seat[k]); };
const seatIn = (f) => { if (!f || !kit) return null; const out = {}, r = kit.frame(f), set = (k, v) => { out[k] = v; }, pc = (n) => (n * 100).toFixed(2) + '%';
  set('--shape', (r.w / r.h).toFixed(4)); set('--cw', pc(1 / r.w)); set('--cx', pc(-r.x / r.w)); set('--cy', pc(-r.y / r.h)); set('--chip', pc(f.clear)); if (f.edge) { set('--rr', pc(f.edge.r / f.w)); set('--rb', pc(f.edge.t / f.h)); } return out; };
// A turned case is placed by its left edge and by its lowest corner, which stands on the shelf.
const seatTurned = (f, a) => { const r = kit.turned(f, a); return { '--l': (-r.l).toFixed(4), '--b': r.b.toFixed(4) }; };
// It throws a little shadow on the case before it. The shadow is drawn into the picture once, so nothing is blurred while the page moves.
const cast = (c) => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); const x = c.getContext('2d'), k = c.width / 100; x.clearRect(0, 0, c.width, c.height); x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 3.4 * k; x.shadowOffsetX = -2.4 * k; x.drawImage(o, 0, 0); x.restore(); };
function reuse(box) {
  const pic = kept(box); if (!pic) return false; const key = keyOf(box);
  if (box.shown && box.shown !== key && box.classList.contains('real')) melt(box); // another picture of the same case: the old one fades off it
  const c = canvasIn(box); c.width = pic.width; c.height = pic.height; c.getContext('2d').drawImage(pic, 0, 0); place(box, pic.seat); box.classList.add('real'); box.shown = key; box.amp = ampNow(box); return true;
}
/* ---------- Finished pictures stay on the device, so a second visit draws nothing in 3D ---------- */
const BUILD = '6bda6855d2', SHELF = 'cases-' + BUILD, keeps = BUILD[0] !== '_' && 'caches' in window; // only on the public site, where each release has its own stamp
const drawer = keeps ? caches.open(SHELF).then(async (c) => { for (const n of await caches.keys()) if (n.startsWith('cases-') && n !== SHELF) caches.delete(n); const k = await c.keys(); if (k.length > 260) k.slice(0, k.length - 160).forEach((x) => c.delete(x)); return c; }).catch(() => null) : null;
// Everything that changes how a case looks is in its name. The countdown sticker makes it change once a day.
const nameOf = (box) => { const g = lookup(box.dataset.id), s = stateOf(g); return './case-picture?' + encodeURIComponent([keyOf(box), devicePixelRatio, g.title, g.poster, g.esrb, g.platforms, g.ps, g.services, g.date, news(g) ? [s.kind, s.big, s.now, s.was] : '', box.dataset.turn ? [g.logo, g.hero || g.wide] : '', box.dataset.card ? [g.now || g.price] : ''].join('|')); };
async function recall(box) {
  try { const c = await drawer, hit = c && await c.match(nameOf(box)); if (!hit) return false;
    const pic = await createImageBitmap(await hit.blob()); pic.seat = JSON.parse(hit.headers.get('x-seat')); remember(box, pic); return box.isConnected && reuse(box); } catch { return false; }
}
function store(name, pic) { if (!keeps) return; pic.toBlob(async (b) => { try { if (b) await (await drawer)?.put(name, new Response(b, { headers: { 'content-type': b.type, 'x-seat': JSON.stringify(pic.seat) } })); } catch { /* no room: it is drawn again next time */ } }, 'image/webp', .92); }
// One platform: that platform's real case. Several: the shared case, with a cut-out logo sticker for each platform.
// Games on sale, on the way, or out in the last 60 days also get a small sticker in the top corner.
const news = (g) => { const s = stateOf(g).kind; return s === 'sale' || s === 'wait' || (s === 'out' && Date.now() - new Date(g.date + 'T00:00:00') < 60 * 864e5); };
// A case follows your hype for its game: { s, mine }. s is how loud its sticker speaks, as loud as its title (see tone() in hype.js),
// and mine is what you gave, 0 to 10, which turns the sticker's type and the plastic of the case purple. Any game can be hyped, so every case has one.
const ampOf = (g) => { const t = window.hype?.tone?.(g.id); if (t != null) return { s: Math.round(t * 20) / 20, mine: window.hype.mine(g.id) || 0 };
  const s = stateOf(g); return { s: s.kind === 'out' ? (s.big === 'TODAY' ? 1 : .5) : s.kind === 'sale' ? .5 : .15, mine: 0 }; }; // hype.js never arrived
const ampKey = (g) => { if (!g) return ''; const a = ampOf(g); return ((setup.news || 'sticker') === 'sticker' && news(g) ? '~' + a.s : '') + (a.mine ? '^' + a.mine : ''); };
// The hype a case is drawn for now.
const ampNow = (box) => { const g = lookup(box.dataset.id); return g ? ampOf(g) : null; };
// Hype is known a moment after the page: no sticker is printed before then, so none is printed twice.
const hyped = new Promise((ok) => { if (window.hype) return ok(); addEventListener('hype', ok, { once: true }); setTimeout(ok, 3000); });
// data-as names the console whose case to use: the section's own console, or the preferred one. The stickers still name every platform.
// d: what a box says about itself (its game, and the console and model whose case it comes in). The spine gets its title logo only where it will be seen.
// data-card: the game is a download, and comes as the card of the shop named there instead of a case. A card has nothing loose inside and no spine.
const makeOf = (d, size, back, kind = 'still', plain) => { const found = lookup(d.id); if (!found) return null; const g = d.as ? { ...found, platforms: [d.as], ...(d.ps ? { ps: [d.ps] } : {}) } : found; // data-ps: the PlayStation model you own
  return kit.build(g, kind, null, Object.assign([], { all: g.platforms, mine: setup.consoles, back, loose: back && !d.card, card: d.card ? { shop: d.card, price: found.now || found.price || '' } : null, spine: !d.card && !!(back || d.turn || kind === 'spread'), marks: !plain && (setup.badges || 'sticker') === 'sticker' ? 'cut' : null, services: !plain && (setup.badges || 'sticker') === 'sticker' ? servicesOf(g) : [], badges: d.as && found.platforms.length > 1 ? found.platforms : null, tone: 'solid', skin: 'line', paper: !plain && (setup.news || 'sticker') === 'sticker' && news(g) ? 'words' : null, amp: ampOf(found), bolts: !plain && (!!back || kind === 'spread') }), back || kind === 'spread' ? 1 : Math.min(1, Math.max(.45, size * Math.min(devicePixelRatio, 2) / 900))); };
const make = (box, back, kind, plain) => makeOf(box.dataset, sizeOf(box), back, kind, plain);
// For the sheet on My page: the same case as on a card, to turn by hand.
window.caseToTurn = async (id, as, ps, card) => { if (!await need() || gone()) return null; const item = await makeOf({ id, as, ps, card, turn: '1' }, 420); return item && { draw: (canvas, angle) => { if (kit && !kit.lost()) kit.paint(canvas, item, { angle }); }, end: () => kit?.free(item) }; };
async function work() {
  if (busy > (touch ? 0 : 1)) return; busy++; // two at a time, because most of the wait is for pictures
  await hyped;
  while (queue.length) {
    await window.arriving; // nothing is drawn while one page gives way to another
    if (touch) await still();
    let first = 0, least = Infinity; queue.forEach((b, i) => { const d = away(b) + (b.dataset.turn ? .5 : 0); if (d < least) { least = d; first = i; } }); // of two on screen, a card comes before a case on a shelf
    const box = queue.splice(first, 1)[0]; if (!box) continue; // the other worker took the last one while this one waited
    if (!box.isConnected || !near.has(box) || (!box.hit && (reuse(box) || await recall(box)))) continue;
    if (!await need()) { box.classList.add('flat'); continue; } if (!box.isConnected || !near.has(box)) continue;
    if (gone()) { box.classList.add('flat'); continue; }
    try { const item = await make(box); if (!item) { box.classList.add('flat'); continue; } await kit?.ready(item); if (!kit) continue; let mine = true; // false once a hit has taken the case over: the hit lets go of it when it has landed
      if (box.isConnected && sizeOf(box) && (!box.dataset.turn || box.offsetWidth)) {
        const turn = +box.dataset.turn || 0, seat = turn ? seatTurned(item.front, turn) : seatIn(item.front), name = nameOf(box), key = keyOf(box), redo = box.classList.contains('real'), bare = box.shown === 'plain', to = ampNow(box), from = box.hit; box.hit = null;
        const hit = !!(from && to && item.amp && !turn && !calm.matches && !away(box) && from.mine !== to.mine); // your hype for it changed: the case is drawn as it was, and the change lands on it
        place(box, seat); const c = canvasIn(box); if (redo && (bare || !hit)) melt(box); if (hit) item.amp.show(from, from, 0);
        kit.paint(c, item, turn ? { angle: turn, out: 0, lift: 0, sharp: 3, ground: 0, glow: 0 } : REST); if (gone()) { c.remove(); box.classList.add('flat'); continue; }
        if (turn) cast(c); box.classList.remove('flat'); box.classList.add('real'); box.shown = key; box.amp = to;
        if (!calm.matches && !away(box) && !redo) (turn ? c : box).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
        const keep = () => { const copy = document.createElement('canvas'); copy.width = c.width; copy.height = c.height; copy.seat = seat; copy.getContext('2d').drawImage(c, 0, 0); remember(box, copy, key); if (item.drawn) store(name, copy); };
        // The tenth, given from elsewhere on the page, is struck onto the card, and the card takes the hit when the bolt has come down. One given in hype mode was struck there already: `dyed` says the case comes back from that.
        const boom = hit && to.mine >= 10 && from.mine < 10 && from.dyed == null && !!strike(box, box.getBoundingClientRect(), c, (o) => kit.paint(o, item, { ...REST, ground: 0, glow: 0 }));
        if (hit) { mine = false; land(box, c, item, from, to, (bare ? 150 : 0) + (boom ? FALL : 0)).then((whole) => { if (whole) keep(); kit.free(item); }); } else keep();
      } else box.hit = null;
      if (mine) kit.free(item); } catch (e) { box.classList.add('flat'); console.error(e); }
    await new Promise((ok) => setTimeout(ok, touch ? 30 : 12)); // let the page and the graphics chip breathe between boxes
  }
  busy--;
}
// If the browser takes 3D away, the plain covers show right away, and we keep trying to get it back.
let fixing = false;
const rest = (ms) => new Promise((ok) => setTimeout(ok, ms));
// The 3D code and graphics start only when something has to be drawn.
let starting = null; const need = () => starting ||= start().then((k) => { kit = k; return true; }).catch((e) => { console.error(e); root.classList.remove('shelf'); return false; });
async function start() { const { createBoxes } = await import('./boxes.js'); for (let i = 0; ; i++) { try { return await createBoxes(); } catch (e) { root.classList.remove('shelf'); if (i > 30) throw e; await rest(10000); } } }
function gone() {
  if (!kit) return true; if (!kit.lost()) return false;
  if (!fixing) { fixing = true; (async () => { await rest(4000); try { if (kit.lost()) { kit.end(); kit = null; kit = await start(); } root.classList.add('shelf'); for (const box of near) { box.classList.remove('flat'); if (!box.classList.contains('real')) queue.push(box); } } catch (e) { console.error(e); } fixing = false; work(); })(); }
  return true;
}
setInterval(gone, 3000);
const eye = new IntersectionObserver((list) => {
  for (const x of list) {
    if (x.isIntersecting) { near.add(x.target); if (!x.target.classList.contains('real') && !reuse(x.target)) queue.push(x.target); }
    else { near.delete(x.target); x.target.hit = null; if (x.target !== live?.box) { x.target.querySelector('canvas')?.remove(); x.target.classList.remove('real'); } }
  }
  work(); work();
}, { rootMargin: touch ? '450px 200px' : '1000px 700px' });
const seen = new Set(); // a Set, so boxes of a page that is kept aside can be watched again when it returns
function scan() {
  for (const box of seen) if (!box.isConnected) { near.delete(box); eye.unobserve(box); seen.delete(box); }
  document.querySelectorAll('#main [data-id].box, #main [data-id].cover, #main [data-id].spn').forEach((box) => {
    if (seen.has(box)) return; seen.add(box); if (box.classList.contains('cover')) return spin(box);
    const b = box.getBoundingClientRect(); if (b.top < innerHeight && b.bottom > 0 && b.left < innerWidth) reuse(box);
    eye.observe(box);
  });
}

/* ---------- When a game's hype changes, its stickers are printed again ---------- */
// A case that shows an older picture is drawn again where it stands, or let go if it is far from the screen.
const again = (box) => { if (near.has(box)) { if (!queue.includes(box)) queue.push(box); work(); } else { box.querySelector('canvas')?.remove(); box.classList.remove('real'); } };
// Hype you gave lands on the case: its plastic is dyed further, and its sticker takes a hit, pumping once as a ring leaves it. Any other change (the crowd's, or yours from another device) is printed quietly.
const fresh = new Map(), gave = (id) => performance.now() - (fresh.get(String(id)) ?? -1e9) < 4000;
const hits = (box, yours) => { const to = ampNow(box); return !!(yours && to && box.amp && box.amp.mine !== to.mine && !box.dataset.turn && !calm.matches && !away(box)); };
// A turn on hover gives way to whatever else draws the case: a hit, or the case without its stickers.
const unturn = (box) => { for (const x of [...turning]) if (x.box === box) { turning.delete(x); if (x.item) kit.free(x.item); if (live === x) live = null; } };
// On a card the case is drawn again for every frame of the hit. Answers whether it ran to its end.
function land(box, c, item, from, to, wait) {
  box.landing = true; unturn(box);
  return new Promise((ok) => { let t0 = 0;
    const end = (whole) => { box.landing = false; ok(whole); setTimeout(() => { if (box.isConnected && box.shown && box.shown !== 'plain' && box.shown !== keyOf(box)) tuned(); }, 0); }; // its hype may have changed again meanwhile
    const tick = (now) => {
      if (!c.isConnected || !near.has(box) || !kit || kit.lost() || (plain?.box === box && plain.up)) return end(false);
      t0 ||= now + wait; const p = touch && performance.now() - scrolled < 120 ? 1 : Math.max(0, Math.min(1, (now - t0) / item.amp.time)); // a phone that scrolls gets the end of it at once
      if (p > 0) { item.amp.show(from, to, p); kit.paint(c, item, REST); }
      if (p < 1) requestAnimationFrame(tick); else end(true);
    };
    requestAnimationFrame(tick); });
}
let tuning = 0;
function tuned() {
  if (window.hyping) { tuning = setTimeout(tuned, 400); return; } // not while a finger is still giving
  big?.restick?.();
  for (const box of seen) { if (!box.isConnected || box.classList.contains('cover') || !box.classList.contains('real') || !box.shown || box.landing || box.hit || box.shown === keyOf(box) || (plain?.box === box && plain.up)) continue; // one that is landing a change, or waiting to, takes in what came meanwhile itself
    if (hits(box, gave(box.dataset.id))) { box.hit = box.amp; again(box); } else if (!reuse(box)) again(box); }
}
addEventListener('hype', (e) => { if (e.game != null) fresh.set(String(e.game), performance.now()); big?.restick?.(); clearTimeout(tuning); tuning = setTimeout(tuned, 400); });

/* ---------- In hype mode the case shows without its stickers ---------- */
// Called with no second word while the finger is still going down, so the case is ready in time. It stays a real case for as long as the mode is up,
// because its plastic is dyed further with every hype as it is given (see caseHype).
let plain = null;
const unplain = () => { const me = plain; plain = null; if (!me) return; cancelAnimationFrame(me.raf); if (me.item) { kit?.free(me.item); me.item = null; } };
// The drawing with stickers and the one without melt into each other.
const melt = (box) => { const c = box.querySelector('canvas'); if (!c?.width || calm.matches) return; const g = c.cloneNode(); g.getContext('2d').drawImage(c, 0, 0); c.after(g); g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => g.remove()); };
window.plainCase = (box, on) => {
  if (on === false) { const me = plain; if (me?.box !== box) return; const up = me.up, dyed = me.at; unplain(); // the sticker comes back onto the case as it is dyed now, and what you gave lands on it
    if (up && box.isConnected && box.classList.contains('real')) { box.shown = 'plain'; if (hits(box, true)) { box.hit = { ...box.amp, dyed }; again(box); } else if (!reuse(box)) again(box); } return; }
  if (!box.classList.contains('real')) return;
  if (plain?.box !== box) {
    unplain(); const me = plain = { box, on: false, up: false, item: null, at: 0, to: null, raf: 0, last: 0 }; // at: how far the plastic is dyed, to: your hype now, once it has changed
    (async () => { if (!await need() || gone()) return; if (on === undefined) await rest(100); if (plain !== me || (!me.on && !box.matches(':active') && on === undefined)) { if (plain === me && !me.on) plain = null; return; }
      const item = await make(box, false, 'still', true); if (!item) return; if (plain !== me) return kit.free(item); me.item = item; me.show(); })().catch((e) => console.error(e));
    me.paint = () => { const a = { s: 0, mine: me.at }; me.item.amp.show(a, a, 1); kit.paint(canvasIn(box), me.item, REST); };
    me.show = () => { if (!me.on || me.up || !me.item || !box.isConnected) return; me.up = true; unturn(box); melt(box); me.at = box.amp?.mine ?? me.item.amp.now().mine; me.to ??= me.at; me.paint(); if (me.to !== me.at) me.dye(); }; // it starts dyed as the picture it takes the place of
    // The dye glides after your hype, so a case held for ten turns purple in one long move. A phone draws it every other frame.
    me.dye = () => { if (me.raf || !me.up) return; me.last = 0; me.raf = requestAnimationFrame(me.step); };
    me.step = (now) => { me.raf = 0; if (plain !== me || !me.up || !me.item || !box.isConnected || !kit || kit.lost()) return;
      if (touch && me.last && now - me.last < 28) { me.raf = requestAnimationFrame(me.step); return; }
      const dt = me.last ? Math.min(.05, (now - me.last) / 1000) : .016; me.last = now; me.at = calm.matches || Math.abs(me.to - me.at) < .03 ? me.to : me.at + (me.to - me.at) * (1 - Math.exp(-dt * 8));
      me.paint(); if (me.at !== me.to) me.raf = requestAnimationFrame(me.step); };
  }
  if (on) { letGo(); plain.on = true; plain.show(); }
};
// Your hype for the game changed while its case is in hype mode: n of ten now.
window.caseHype = (box, n) => { const me = plain; if (me?.box !== box) return; me.to = n; me.dye?.(); };

/* ---------- The tenth hype: a bolt strikes the case ---------- */
// A big bolt comes straight down on the middle of the case. The case flashes and dips, a ring in its shape leaves it, the light behind it swells, and eight small bolts fly out.
// All of it is laid over the page for that one moment and moved by the browser alone, so nothing is drawn again for it frame by frame.
// Hype mode draws the same with its other bolts (see struck() in hype.js): what changes here changes there.
// r: where the case is on the screen. pic: its picture. alone(canvas): draws the case by itself into a canvas that lies exactly over that picture, for the flash.
// Answers a function that draws the flash again, for a case that has turned meanwhile, or null when nothing was struck.
const FALL = 170; let striking = null;
function strike(box, r, pic, alone) {
  const paintBolt = window.hype?.bolt, W = r.width, H = r.height; if (striking || !paintBolt || calm.matches || !(W > 0) || !box.isConnected) return null;
  if (Math.min(r.top + H, innerHeight) - Math.max(r.top, 0) < H * .3 || r.left + W < 0 || r.left > innerWidth) return null; // too little of the case is on the screen
  const q = Math.min(devicePixelRatio, 2), cx = r.left + W / 2, cy = r.top + H / 2, far = Math.max(260, H * 1.1), big = W * 1.25, small = W * .32;
  // One strip of the page, as wide as the page: what flies past its sides is cut off there, so the page never gets wider.
  const top = Math.max(0, cy + scrollY - far - big), low = Math.min(document.documentElement.scrollHeight, cy + scrollY + Math.max(H * .75 + 40, W * 1.05 + small)), x0 = cx + scrollX, y0 = cy + scrollY - top;
  const layer = document.createElement('div'), me = striking = { anims: [], timer: 0 }; layer.className = 'strike'; layer.setAttribute('aria-hidden', 'true'); layer.style.top = top + 'px'; layer.style.height = low - top + 'px';
  const put = (tag, cls, l, t, w, h) => { const n = document.createElement(tag); n.className = cls; Object.assign(n.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' }); layer.append(n); return n; };
  const play = (n, frames, o) => me.anims.push(n.animate(frames, o));
  // From the back: the light, the ring, the flash, the bolt, and the small bolts.
  const glow = put('i', 'sk-glow', x0 - W / 2, y0 - H / 2, W, H), ring = put('i', 'sk-ring', x0 - W / 2, y0 - H / 2, W, H); glow.style.borderRadius = ring.style.borderRadius = W * .06 + 'px';
  const p = pic.getBoundingClientRect(), b = box.getBoundingClientRect(), flash = put('canvas', 'sk-flash', p.left + scrollX, p.top + scrollY - top, p.width, p.height); flash.style.transformOrigin = `${b.left + b.width / 2 - p.left}px ${b.top + b.height / 2 - p.top}px`; // it dips with the case, about the same point
  const copy = (src, size) => { const c = put('canvas', 'sk-bolt', x0 - size / 2, y0 - size / 2, size, size); c.width = c.height = src.width; c.getContext('2d').drawImage(src, 0, 0); return c; };
  const bolt = copy(paintBolt(Math.round(big * q)), big), bit = paintBolt(Math.round(small * q)), bits = Array.from({ length: 8 }, () => copy(bit, small));
  document.body.append(layer);
  // The flash is the case's own shape in white: the case drawn alone, with only its shape kept.
  const glint = () => { if (striking !== me) return; try { alone(flash); const x = flash.getContext('2d'); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#FBF5FF'; x.fillRect(0, 0, flash.width, flash.height); x.globalCompositeOperation = 'source-over'; } catch (e) { console.error(e); } };
  glint();
  const d = H * .053, px = (v) => v.toFixed(1) + 'px', dip = [{ translate: '0 0', scale: '1', rotate: '0deg' }, { translate: '0 ' + px(d), scale: '.96', rotate: '1.6deg', offset: .2, easing: 'ease-out' }, { translate: '0 ' + px(-d * .46), scale: '1.02', rotate: '-1deg', offset: .5 }, { translate: '0 ' + px(d * .15), scale: '1', rotate: '0deg', offset: .75 }, { translate: '0 0', scale: '1', rotate: '0deg' }], dipped = { duration: 560, delay: FALL, easing: 'ease-out' };
  play(bolt, [{ opacity: 1, transform: `translateY(${px(-far)}) scale(1.1)`, easing: 'cubic-bezier(.6,0,1,.6)' }, { opacity: 1, transform: 'translateY(-6px) scale(1.1)', offset: .42, easing: 'ease-out' }, { opacity: 0, transform: 'translateY(0px) scale(1.7)' }], { duration: FALL / .42 });
  play(flash, [{ opacity: 0 }, { opacity: .85, offset: .14 }, { opacity: 0 }], { duration: 420, delay: FALL - 10, easing: 'ease-out' }); play(flash, dip, dipped); play(box, dip, dipped);
  play(ring, [{ opacity: .95, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(1.46)' }], { duration: 600, delay: FALL, easing: 'cubic-bezier(.1,.6,.3,1)' });
  play(glow, [{ opacity: 0, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.1)', offset: .25 }, { opacity: 0, transform: 'scale(1)' }], { duration: 640, delay: FALL, easing: 'ease-out' });
  bits.forEach((n, i) => { const a = (i * 45 + 22) * Math.PI / 180, to = W * (.72 + i % 3 * .134); play(n, [{ opacity: 1, transform: 'translate(0px,0px) scale(.5) rotate(0deg)' }, { opacity: 1, offset: .55 }, { opacity: 0, transform: `translate(${px(Math.cos(a) * to)},${px(Math.sin(a) * to)}) scale(1.05) rotate(${(i % 2 ? 1 : -1) * 50}deg)` }], { duration: 640 + i * 18, delay: FALL + i * 10, easing: 'cubic-bezier(.1,.7,.3,1)' }); });
  // It ends by itself, and at once when the page changes or the row its case stands in is scrolled away under it.
  const end = () => { if (striking !== me) return; striking = null; clearTimeout(me.timer); removeEventListener('scroll', moved, true); removeEventListener('hashchange', end); for (const a of me.anims) a.cancel(); layer.remove(); };
  const moved = (e) => { if (e.target !== document && e.target.contains?.(box)) end(); };
  addEventListener('scroll', moved, { capture: true, passive: true }); addEventListener('hashchange', end); me.timer = setTimeout(end, FALL + 900);
  return glint;
}

/* ---------- The box on a game page: drag it all the way round ---------- */
let big = null;
async function spin(box) {
  const me = big = { box, angle: big?.box.dataset.id === box.dataset.id ? big.angle : TURNED, to: null, speed: 0, grab: null }; me.to = me.angle;
  const landed = landing?.id === box.dataset.id ? landing : null; landing = null; if (landed) { me.angle = TURNED + 1.5; me.to = TURNED; }
  if (!await need() || !box.isConnected) return;
  if (!landed) { await window.arriving; if (!box.isConnected) return; } // the change of page goes first: building a case in the middle of it holds it up
  let item; try { item = await (landed?.item || make(box, true)); } catch (e) { console.error(e); } if (!item) return;
  await kit?.ready(item); if (!kit) return;
  const draw = () => { kit.paint(canvasIn(box), item, { angle: me.angle }); me.glint?.(); };
  // Where the case itself is on the screen, turned as it is now: its picture has room round it for its light and its shadow.
  const where = () => { const c = canvasIn(box).getBoundingClientRect(), t = kit.turned(item.front, me.angle); return { left: c.left + t.l * c.width, top: c.top + t.t * c.width, width: (t.r - t.l) * c.width, height: (t.b - t.t) * c.width }; };
  me.draw = draw; if (!box.isConnected) return kit.free(item); draw(); if (gone()) { canvasIn(box).remove(); box.style.visibility = ''; return; } box.classList.add('real'); box.tabIndex = 0; box.setAttribute('role', 'img'); box.setAttribute('aria-label', lookup(box.dataset.id).title + ' box. Drag it, or use the left and right arrow keys, to turn it around.'); if (landed) box.style.visibility = 'hidden'; scatter(box, item, landed?.from, landed?.ready); if (landed) { await landed.ready; box.style.visibility = ''; }
  let run = false, last = 0;
  const go = () => { if (!run) { run = true; last = performance.now(); requestAnimationFrame(tick); } };
  const tick = (t) => { const dt = Math.min((t - last) / 1000, .033); last = t; if (!box.isConnected) { kit.free(item); return; }
    const d = me.to - me.angle, pull = me.grab ? 22 : 6; me.speed += (d * pull * pull - 2 * pull * me.speed) * dt; me.angle += me.speed * dt; if (Math.abs(d) < .0008 && Math.abs(me.speed) < .004) { me.angle = me.to; me.speed = 0; run = false; } draw(); if (run) requestAnimationFrame(tick); };
  if (landed) { go(); canvasIn(box).animate([{ transform: 'translateX(-70vw)' }, {}], { duration: 720, easing: 'cubic-bezier(.16,.9,.25,1)' }); }
  const turnTo = (a) => { me.to = a; if (calm.matches) { me.angle = a; me.speed = 0; draw(); } else go(); };
  // The case follows the game's hype. Hype you give lands with a hit. A change never cuts into one that is still landing: it waits, and all that came in meanwhile is taken in one move.
  let hitting = false; me.restick = () => {
    const tag = item.amp, g = lookup(box.dataset.id), to = g && ampOf(g); if (!tag || !to || hitting || !box.isConnected) return;
    const from = tag.now(); if (from.s === to.s && from.mine === to.mine) return;
    if (calm.matches || from.mine === to.mine || !gave(g.id)) { melt(box); tag.show(to, to, 1); draw(); return; }
    hitting = true; let t0 = 0, lag = 0;
    // The tenth is struck onto the case, and the case takes the hit when the bolt has come down. If the case turns meanwhile, the flash is drawn again to fit.
    if (to.mine >= 10 && from.mine < 10 && !gone()) { let at = me.angle; const redo = strike(box, where(), canvasIn(box), (c) => kit.paint(c, item, { angle: me.angle, ground: 0, glow: 0 })); if (redo) { lag = FALL; me.glint = () => { if (me.angle !== at) { at = me.angle; redo(); } }; } }
    const beat = (now) => { if (!box.isConnected) return; t0 ||= now + lag; const p = Math.max(0, Math.min(1, (now - t0) / tag.time)); if (p > 0) { tag.show(from, to, p); if (!run) draw(); } if (p < 1) return requestAnimationFrame(beat); hitting = false; me.restick(); };
    requestAnimationFrame(beat);
  };
  // Your bolts come onto the case once it stands there, one after the other. A change of hype waits for them.
  if (item.amp?.arm) { if (calm.matches || !item.amp.now().mine) { item.amp.arm(1); draw(); } else { hitting = true; let t0 = 0;
    const come = (now) => { if (!box.isConnected) return; t0 ||= now + (landed ? 460 : 180); const p = Math.max(0, Math.min(1, (now - t0) / item.amp.time)); item.amp.arm(p); if (!run) draw(); if (p < 1) return requestAnimationFrame(come); hitting = false; me.restick(); };
    requestAnimationFrame(come); } }
  box.addEventListener('keydown', (e) => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) { e.preventDefault(); turnTo(me.to + d * Math.PI / 4); } });
  box.addEventListener('dragstart', (e) => e.preventDefault());
  box.addEventListener('pointerdown', (e) => { if (e.button) return; me.grab = { x: e.clientX, from: me.to, was: e.clientX, v: 0, t: e.timeStamp }; box.setPointerCapture(e.pointerId); box.classList.add('held'); });
  box.addEventListener('pointermove', (e) => { const h = me.grab; if (!h) return; const dt = Math.max(1, e.timeStamp - h.t); h.v = h.v * .6 + (e.clientX - h.was) / dt * .4; h.was = e.clientX; h.t = e.timeStamp; turnTo(h.from + (e.clientX - h.x) / box.clientWidth * Math.PI); });
  const drop = (e) => { const h = me.grab; if (!h) return; me.grab = null; box.classList.remove('held'); if (!calm.matches && e.timeStamp - h.t < 80) turnTo(me.to + Math.max(-1.6, Math.min(1.6, h.v * .9))); }; // a flick carries on a little
  box.addEventListener('pointerup', drop); box.addEventListener('pointercancel', drop);
  detail(box.dataset.id).then((d) => item.back?.(d)).then(() => { if (box.isConnected) draw(); }).catch(() => {});
}

/* ---------- The disc and game cards, loose on the game page ---------- */
// Drag or throw them. They bounce off the edges of the window. Arrow keys move the one that has focus.
let front = 5;
function scatter(box, item, from, ready) {
  const game = box.closest('.game'), text = box.nextElementSibling, all = []; if (!game || !item.loose) return;
  const px = box.clientWidth / 1.3 * .82, zero = () => { const b = game.getBoundingClientRect(); return { x: b.left, y: b.top }; };
  const home = (i) => { // beside the cover on a phone, in the empty space above the title on a wide screen
    const o = zero(), c = box.getBoundingClientRect(), t = text.getBoundingClientRect(), W = game.clientWidth, phone = innerWidth <= 760, p = all[i], r = p.h / 2, before = all.slice(0, i).reduce((n, q) => n + (phone ? q.h * .7 : q.w * .72), 0);
    if (phone) return { x: (c.right - o.x + W) / 2 + (i % 2 ? 10 : 2), y: c.top - o.y + 26 + r + before };
    const high = t.top - o.y - r - 18; return { x: W - 56 - p.w / 2 - before, y: Math.max(84 + r * .7, Math.min(high, c.top - o.y + r)) + (i % 2 ? 14 : 0) };
  };
  item.loose.forEach((piece, i) => {
    const node = document.createElement('div'), canvas = document.createElement('canvas'); node.className = 'loose' + (piece.name === 'disc' ? ' round' : ''); node.tabIndex = 0; node.setAttribute('role', 'img'); node.setAttribute('aria-label', lookup(box.dataset.id).title + ' ' + piece.name + '. Drag it, or move it with the arrow keys.');
    const w = piece.w * px, h = piece.h * px; node.style.width = w + 'px'; node.style.height = h + 'px'; canvas.style.width = canvas.style.height = 1.5 * px + 'px'; node.append(canvas); game.append(node);
    const p = { piece, node, canvas, w, h, vx: 0, vy: 0, vr: 0, tx: 0, ty: 0, k: 1, rot: 0, rest: [-.22, .16, -.12][i % 3], grab: null, home: null, moved: false }; all.push(p); p.home = home(i);
    const o = zero(), f = from?.[i], c = box.getBoundingClientRect();
    if (f) { p.x = f.x - o.x; p.y = f.y - o.y; p.k = f.px / px; } else if (calm.matches) { p.x = p.home.x; p.y = p.home.y; p.rot = p.rest; } else { p.x = c.left + c.width / 2 - o.x; p.y = c.top + c.height / 2 - o.y; p.k = .6; p.rot = 1.6; }
  });
  const show = (p) => { p.node.style.transform = `translate(${p.x - p.w / 2}px,${p.y - p.h / 2}px) scale(${p.k})`; const key = [p.rot, p.tx, p.ty].map((v) => v.toFixed(3)).join(); if (key !== p.key) { p.key = key; kit.loose(p.canvas, p.piece, p); } };
  let run = false, last = 0; const go = () => { if (!run) { run = true; last = performance.now(); requestAnimationFrame(tick); } };
  const tick = (now) => {
    const dt = Math.min((now - last) / 1000, .033); last = now; run = false; if (!box.isConnected) return; const o = zero();
    for (const p of all) {
      let busy = true;
      if (p.grab) { p.vx *= Math.exp(-9 * dt); p.vy *= Math.exp(-9 * dt); }
      else if (p.home) { const s = 7.5; for (const [a, v, to] of [['x', 'vx', p.home.x], ['y', 'vy', p.home.y], ['rot', 'vr', p.rest]]) { p[v] += ((to - p[a]) * s * s - 1.7 * s * p[v]) * dt; p[a] += p[v] * dt; } busy = Math.hypot(p.home.x - p.x, p.home.y - p.y) > .3 || Math.hypot(p.vx, p.vy) > 3 || Math.abs(p.vr) > .01; }
      else { const slow = Math.exp(-1.9 * dt), L = p.w / 2, R = game.clientWidth - p.w / 2, U = Math.max(0, -o.y) + p.h / 2, B = innerHeight - o.y - p.h / 2; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.vx *= slow; p.vy *= slow; p.vr *= slow;
        if (p.x < L || p.x > R) { p.x = Math.max(L, Math.min(R, p.x)); p.vr += p.vy * .004 * (p.x === L ? 1 : -1); p.vx *= -.6; } if (p.y < U || p.y > B) { p.y = Math.max(U, Math.min(B, p.y)); p.vr += p.vx * .004 * (p.y === U ? -1 : 1); p.vy *= -.6; }
        busy = Math.hypot(p.vx, p.vy) > 5 || Math.abs(p.vr) > .03; }
      const lean = (v) => Math.max(-.55, Math.min(.55, v / 2600)), ease = 1 - Math.exp(-9 * dt), k = p.grab ? 1.06 : 1; p.ty += (lean(p.vx) - p.ty) * ease; p.tx += (lean(p.vy) - p.tx) * ease; p.k += (k - p.k) * ease;
      if (Math.abs(p.tx) + Math.abs(p.ty) > .004 || Math.abs(k - p.k) > .002) busy = true; else { p.tx = p.ty = 0; p.k = k; }
      show(p); if (busy) run = true;
    }
    if (run) requestAnimationFrame(tick);
  };
  for (const p of all) {
    const n = p.node; n.addEventListener('dragstart', (e) => e.preventDefault());
    n.addEventListener('pointerdown', (e) => { if (e.button) return; const o = zero(); p.grab = { dx: p.x + o.x - e.clientX, dy: p.y + o.y - e.clientY, x: e.clientX, y: e.clientY, t: e.timeStamp }; p.home = null; p.moved = true; p.vx = p.vy = p.vr = 0; n.setPointerCapture(e.pointerId); n.classList.add('held'); n.style.zIndex = ++front; go(); });
    n.addEventListener('pointermove', (e) => { const h = p.grab; if (!h) return; const o = zero(), dt = Math.max(1, e.timeStamp - h.t) / 1000, dx = e.clientX - h.x, dy = e.clientY - h.y, arm = -(-h.dx * dy + h.dy * dx) / (p.w * p.h / 4); p.x = e.clientX + h.dx - o.x; p.y = e.clientY + h.dy - o.y; p.rot += arm * .3; p.vx = p.vx * .5 + dx / dt * .5; p.vy = p.vy * .5 + dy / dt * .5; p.vr = Math.max(-12, Math.min(12, p.vr * .5 + arm / dt * .35)); h.x = e.clientX; h.y = e.clientY; h.t = e.timeStamp; go(); });
    const drop = (e) => { const h = p.grab; if (!h) return; p.grab = null; n.classList.remove('held'); if (calm.matches || e.timeStamp - h.t > 90) p.vx = p.vy = p.vr = 0; const v = Math.hypot(p.vx, p.vy), most = 3200; if (v > most) { p.vx *= most / v; p.vy *= most / v; } go(); }; n.addEventListener('pointerup', drop); n.addEventListener('pointercancel', drop);
    n.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const at = p.home || { x: p.x, y: p.y }; p.rest = p.home ? p.rest : p.rot; p.home = { x: Math.max(p.w / 2, Math.min(game.clientWidth - p.w / 2, at.x + d[0] * 32)), y: Math.max(p.h / 2, at.y + d[1] * 32) }; p.moved = true; if (calm.matches) Object.assign(p, { x: p.home.x, y: p.home.y, vx: 0, vy: 0 }); go(); });
    show(p);
  }
  const again = () => { if (!box.isConnected) { removeEventListener('resize', again); return; } all.forEach((p, i) => { if (!p.moved) { p.home = home(i); if (calm.matches) { p.x = p.home.x; p.y = p.home.y; } } else if (!p.grab) p.x = Math.min(p.x, game.clientWidth - p.w / 2); }); go(); };
  addEventListener('resize', again); detail(box.dataset.id).then(() => ready).then(() => requestAnimationFrame(again)).catch(() => {}); if (ready) ready.then(go); else go();
}

/* ---------- Click a box: it opens, the picture inside becomes the game page, and the game slides in ---------- */
let landing = null, prep = null, busyOpening = false;
const drop2 = (p) => { p?.item.then((i) => i && kit.free(i)).catch(() => {}); p?.page.then((i) => i && kit.free(i)).catch(() => {}); };
function prepare(box) { const id = box.dataset.id; if (prep?.id === id) return prep; drop2(prep); detail(id).catch(() => {}); colorsOf(lookup(id)); const item = make(box, false, 'spread'), page = item.then(() => new Promise((ok) => setTimeout(ok, 30))).then(() => make(box, true)); item.catch(() => {}); page.catch(() => {}); return prep = { id, item, page }; }
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); }, swing = (t) => { t = Math.max(0, Math.min(1, t)); return (1 - Math.cos(t * Math.PI)) / 2; }, mix = (a, b, t) => a + (b - a) * t;
const within = (ms, p) => Promise.race([p, new Promise((ok) => setTimeout(ok, ms))]).catch(() => {});
// Where a picture lands when it fills a frame, cropped the way both the case and the page crop it.
const fill = (img, f) => { const k = Math.max(f.w / img.naturalWidth, f.h / img.naturalHeight), w = img.naturalWidth * k, h = img.naturalHeight * k; return { x: f.x + (f.w - w) / 2, y: f.y + (f.h - h) * .25, w, h }; };
async function openUp(box, href) {
  busyOpening = true; const from = canvasIn(box).getBoundingClientRect(), start = live?.box === box ? { ...live.now } : { ...REST }, mine = prepare(box), id = box.dataset.id; prep = null;
  const div = (name) => { const n = document.createElement(name === 'canvas' ? name : 'div'); if (name !== 'canvas') n.className = name; return n; };
  // From back to front: the dark page, the picture, the empty case, the disc and cards, and the box while it opens.
  const layer = div('opening'), dim = div('dim'), paper = div('sheet'), film = div('film'), shade = div('shade'), shell = div('canvas'), game = div('canvas'), canvas = div('canvas'); layer.setAttribute('aria-hidden', 'true'); layer.append(dim, paper, shell, game, canvas); shell.style.opacity = game.style.opacity = paper.style.opacity = 0;
  let skip = false, item, page, opened, ready = new Promise((ok) => { opened = ok; }); const hurry = () => { skip = true; }; layer.addEventListener('click', hurry); layer.addEventListener('wheel', (e) => e.preventDefault(), { passive: false }); const key = (e) => { if (e.key === 'Escape') hurry(); }; addEventListener('keydown', key);
  document.body.append(layer);
  try {
    const img = new Image(); img.alt = '';
    [item, page] = await Promise.all([mine.item, mine.page, within(touch ? 250 : 900, colorsOf(lookup(id)))]); letGo();
    img.src = item.src || ''; await within(2500, img.decode()); const pic = img.naturalWidth > 0;
    if (themes[id]) { layer.classList.add('themed'); for (const k in themes[id]) layer.style.setProperty('--' + k, themes[id][k]); } // the page's own colours from the start
    const s = item.sheet, size = Math.min(innerWidth * .84 / s.w, innerHeight * .66 / s.h), probe = { x: 0, y: 0, w: 1000 }, unit = kit.spot(probe, 1, s.y).x - kit.spot(probe, 0, s.y).x, w = size / unit * 1000, mid = kit.spot({ x: 0, y: 0, w }, 0, s.y), to = { x: innerWidth / 2 - mid.x, y: innerHeight * .5 - mid.y, w }, view = { x: from.left, y: from.top, w: from.width };
    const p1 = kit.spot(to, -s.w / 2, s.y + s.h / 2), p2 = kit.spot(to, s.w / 2, s.y - s.h / 2), wide = document.documentElement.clientWidth, tall = Math.min(innerHeight * .78, 720), A = { x: p1.x, y: p1.y, w: p2.x - p1.x, h: p2.y - p1.y }, B = { x: 0, y: 0, w: wide, h: tall };
    let seats = null, frames = []; const cut = (o) => `polygon(${s.edge.map((q) => q[o] + '% ' + q[o + 1] + '%').join(',')})`; // the picture starts in the shape of the open case
    if (pic) { // draw everything once before anything moves, so nothing has to load halfway
      const a = fill(img, A), b = fill(img, { ...B, h: tall - 3 }); paper.append(img, film, shade); film.style.background = item.tint; Object.assign(paper.style, { width: wide + 'px', height: tall + 'px' }); Object.assign(img.style, { width: b.w + 'px', height: b.h + 'px' });
      // The frame and the picture in it grow together. Worked out step by step ahead of time, so the browser can play it smoothly even while the page loads.
      const steps = Array.from({ length: 41 }, (_, i) => { const t = i / 40, p = 1 - (1 - t) ** 3.2, m = (q) => mix(A[q], B[q], p), n = (q) => mix(a[q], b[q], p), sx = m('w') / wide, sy = m('h') / tall, k = n('w') / b.w;
        return [`translate(${m('x')}px,${m('y')}px) scale(${sx},${sy})`, `translate(${(n('x') - m('x')) / sx}px,${(n('y') - m('y')) / sy}px) scale(${k / sx},${k / sy})`, `translate(${n('x') - a.x * n('w') / a.w}px,${n('y') - a.y * n('w') / a.w}px) scale(${n('w') / a.w})`]; });
      frames = [paper, img, shell].map((n, i) => { n.style.transform = steps[0][i]; return [n, steps.map((x) => ({ transform: x[i] }))]; });
      paper.style.clipPath = cut(0);
      item.show('case'); kit.stage(shell, item, { open: 1, view: to }); item.show('game'); kit.stage(game, item, { open: 1, view: to }); seats = item.seats.map((n) => kit.seatOf(to, n)); item.show('all');
    }
    kit.stage(canvas, item, { ...start, out: 0, view, ground: 1 }); canvasIn(box).style.visibility = 'hidden'; await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    // The box flies in and opens. The camera keeps pushing in until the end, so the picture can carry on at the same speed.
    await new Promise((ok) => { let t = 0, last = performance.now(); const T = touch ? .56 : .82, tick = (now) => { t += Math.min((now - last) / 1000, .034); last = now; if (skip) return ok(); const q = Math.min(1, t / T), a = smooth(t / .5), o = swing((t - .16) / (T - .16)), z = 1 - .07 * (1 - q * q) * a, cx = innerWidth / 2, cy = innerHeight / 2, at = { x: mix(view.x, to.x, a), y: mix(view.y, to.y, a) - Math.sin(a * Math.PI) * 24, w: mix(view.w, to.w, a) }; dim.style.opacity = a;
      kit.stage(canvas, item, { angle: mix(start.angle, 0, a) + Math.sin(o * Math.PI) * .12, lift: mix(start.lift, 0, a), open: o, ground: 1 - smooth(t / .2), view: { x: cx - (cx - at.x) * z, y: cy - (cy - at.y) * z, w: at.w * z } }); if (q < 1) requestAnimationFrame(tick); else ok(); }; requestAnimationFrame(tick); });
    const whole = pic && !skip;
    if (!box.isConnected) { kit.free(page); return; }
    const nav = document.querySelector('body>header'), bar = getComputedStyle(nav).position === 'fixed'; // on phones the nav is the bar that floats over everything: it stays as it is
    let grown = null; layer.style.pointerEvents = 'none'; if (!bar) nav.style.opacity = 0; document.documentElement.classList.add('opening-now');
    if (whole) { // The picture leaves the case and grows into the top of the page, while the case fades off it.
      dim.style.opacity = paper.style.opacity = shell.style.opacity = game.style.opacity = 1; canvas.style.opacity = 0; const o = { duration: touch ? 440 : 620, fill: 'forwards' }, soft = { ...o, easing: 'ease-in-out' };
      grown = Promise.all(frames.map(([n, k]) => n.animate(k, o).finished)); paper.animate([{ clipPath: cut(0) }, { clipPath: cut(2) }], { duration: 300, easing: 'ease-out', fill: 'forwards' }); shell.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'ease-out', fill: 'forwards' }); film.animate([{ opacity: 1 }, { opacity: 0 }], soft); shade.animate([{ opacity: 0 }, { opacity: 1 }], soft);
      await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    }
    // The page loads underneath at the same time. Its words, cover, disc and cards sit above the growing picture and move in right away.
    landing = { id, item: page, from: whole ? seats : null, ready };
    await new Promise((ok) => { addEventListener('hashchange', ok, { once: true }); location.hash = href; });
    const rise = (n, i, y = 26) => n.animate([{ opacity: 0, transform: y ? `translateY(${y}px)` : 'none' }, {}], { duration: 460, delay: i * 45, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' });
    document.querySelectorAll('.game .intro > div:last-child > *').forEach((n, i) => rise(n, i + 1)); document.querySelectorAll('.game > .back').forEach((n) => rise(n, 1, 0)); if (!bar) { rise(nav, 1, 0); nav.style.opacity = ''; } document.querySelectorAll('.game > .facts, .game ~ section').forEach((n) => rise(n, 5));
    await new Promise((ok) => requestAnimationFrame(ok)); game.remove(); canvas.remove(); opened();
    const wash = document.querySelector('.game .wash img'), same = wash ? within(1200, wash.decode()) : null;
    if (whole) { await within(1500, grown); await same; await new Promise((ok) => requestAnimationFrame(ok)); } // the page underneath now looks exactly the same
    else await within(500, layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, easing: 'ease-out', fill: 'forwards' }).finished);
  } catch (e) { console.error(e); if (location.hash !== href) location.hash = href; }
  finally { opened(); layer.remove(); removeEventListener('keydown', key); document.querySelector('body>header').style.opacity = ''; document.documentElement.classList.remove('opening-now'); canvasIn(box).style.visibility = ''; if (item) kit.free(item); busyOpening = false; }
}

/* ---------- One gentle turn on hover ---------- */
let live = null, last = 0, awake = false;
const wake = () => { if (!awake) { awake = true; last = performance.now(); requestAnimationFrame(step); } };
function step(t) {
  const dt = Math.min((t - last) / 1000, .033), pull = 6.5; last = t; let moving = false;
  for (const x of [...turning]) {
    if (!x.item) continue; let far = 0;
    for (const p in x.now) { const d = x.to[p] - x.now[p]; x.speed[p] += (d * pull * pull - 2 * pull * x.speed[p]) * dt; x.now[p] += x.speed[p] * dt; far = Math.max(far, Math.abs(d), Math.abs(x.speed[p]) * .2); }
    if (!x.box.isConnected) { kit.free(x.item); turning.delete(x); continue; }
    if (far > .0008) { moving = true; kit.paint(canvasIn(x.box), x.item, x.now); }
    else if (x !== live) { kit.paint(canvasIn(x.box), x.item, REST); kit.free(x.item); turning.delete(x); }
  }
  awake = moving; if (moving) requestAnimationFrame(step);
}
const turning = new Set();
function hold(box, lean) {
  if (!kit) return; if (box?.landing || (plain?.box === box && plain.up)) return letGo(); // not under a hit, and not in hype mode
  if (live?.box !== box) {
    letGo(); if (!box?.classList.contains('real')) return;
    live = [...turning].find((x) => x.box === box);
    if (!live) { const x = live = { box, item: null, now: { ...REST }, to: { ...REST }, speed: { angle: 0, out: 0, lift: 0 } }; turning.add(x); Promise.resolve(make(box)).then((item) => { if (!item || !turning.has(x)) { turning.delete(x); if (item) kit.free(item); return; } x.item = item; wake(); }).catch(() => turning.delete(x)); }
  }
  if (live) { live.to = { angle: 0, out: 1, lift: .02 }; wake(); }
}
function letGo() { if (live) { live.to = { ...REST }; live = null; wake(); } }

try {
  root.classList.add('shelf');
  const main = document.getElementById('main');
  main.addEventListener('click', (e) => { const a = e.target.closest('.box.real a'); if (!a || !kit || calm.matches || a.parentElement.dataset.card || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); if (!busyOpening) openUp(a.parentElement, a.getAttribute('href')); });
  let soonest; main.addEventListener('pointerover', (e) => { const box = e.target.closest('.box.real'); clearTimeout(soonest); if (box && !box.dataset.card && kit && !calm.matches && !busyOpening && e.pointerType === 'mouse') soonest = setTimeout(() => { if (box.isConnected && !busyOpening) prepare(box); }, 160); });
  main.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || calm.matches) return; const box = e.target.closest('[data-id].box'); if (!box) return letGo(); const b = box.getBoundingClientRect(); hold(box, (e.clientX - b.left) / b.width - .5); });
  main.addEventListener('pointerleave', letGo);
  main.addEventListener('focusin', (e) => { const box = e.target.closest('[data-id].box'); if (box && !calm.matches && e.target.matches(':focus-visible')) hold(box, 0); });
  main.addEventListener('focusout', letGo);
  new MutationObserver(scan).observe(main, { childList: true, subtree: true }); scan();
  // Get the opening animation ready once the page is quiet.
  const warm = () => { if (kit) return; if (queue.length || busy || document.hidden || performance.now() - scrolled < 1500) return setTimeout(warm, 1500); need(); }; setTimeout(warm, 3000);
  let soon; addEventListener('resize', () => { clearTimeout(soon); soon = setTimeout(() => { if (big?.box.isConnected) big.draw?.(); for (const box of near) { box.classList.remove('real'); if (!reuse(box)) queue.push(box); } work(); }, 200); });
} catch (e) { console.error(e); root.classList.remove('shelf'); }
