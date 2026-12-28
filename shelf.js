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
const canvasIn = (box) => { let c = box.querySelector('canvas:not(.fx)'); if (!c) { c = document.createElement('canvas'); c.setAttribute('aria-hidden', 'true'); box.insertBefore(c, box.querySelector('canvas.sp')); } return c; };
// On a game's page two more pictures lie with the case's, each exactly as big: the shadow on the floor under it ('gr'), and its sparks over it ('sp').
const layerIn = (box, cls, below) => { let c = box.querySelector('canvas.' + cls); if (!c) { c = document.createElement('canvas'); c.className = 'fx ' + cls; c.setAttribute('aria-hidden', 'true'); if (below) box.insertBefore(c, canvasIn(box)); else box.append(c); } return c; };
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
const BUILD = '6e0c16a100', SHELF = 'cases-' + BUILD, keeps = BUILD[0] !== '_' && 'caches' in window; // only on the public site, where each release has its own stamp
const drawer = keeps ? caches.open(SHELF).then(async (c) => { for (const n of await caches.keys()) if (n.startsWith('cases-') && n !== SHELF) caches.delete(n); const k = await c.keys(); if (k.length > 260) k.slice(0, k.length - 160).forEach((x) => c.delete(x)); return c; }).catch(() => null) : null;
// Everything that changes how a case looks is in its name. The countdown sticker makes it change once a day.
const nameOf = (box) => { const g = lookup(box.dataset.id), s = stateOf(g); return './case-picture?' + encodeURIComponent([keyOf(box), devicePixelRatio, g.title, g.poster, g.esrb, g.platforms, g.ps, g.services, g.date, news(g) ? [s.kind, s.big, s.now, s.was] : '', box.dataset.turn ? [g.logo, g.hero || g.wide] : ''].join('|')); };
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
  return kit.build(g, kind, null, Object.assign([], { all: g.platforms, mine: setup.consoles, back, loose: back && !d.card, card: d.card ? { shop: d.card } : null, spine: !d.card && !!(back || d.turn || kind === 'spread'), marks: !plain && (setup.badges || 'sticker') === 'sticker' ? 'cut' : null, services: !plain && (setup.badges || 'sticker') === 'sticker' ? servicesOf(g) : [], badges: d.as && found.platforms.length > 1 ? found.platforms : null, tone: 'solid', skin: 'line', paper: !plain && (setup.news || 'sticker') === 'sticker' && news(g) ? 'words' : null, amp: ampOf(found) }), back || kind === 'spread' ? 1 : Math.min(1, Math.max(.45, size * Math.min(devicePixelRatio, 2) / 900))); };
const make = (box, back, kind, plain) => makeOf(box.dataset, sizeOf(box), back, kind, plain);
// For the sheet on My page: the same case as on a card, to turn by hand.
window.caseToTurn = async (id, as, ps, card) => { if (!await need() || gone()) return null; const item = await makeOf({ id, as, ps, card, turn: '1' }, 420); return item && { draw: (canvas, angle) => { if (kit && !kit.lost()) kit.paint(canvas, item, { angle }); }, end: () => kit?.free(item) }; };
async function work() {
  if (busy > (touch ? 0 : 1)) return; busy++; // two at a time, because most of the wait is for pictures
  await hyped;
  while (queue.length) {
    await window.arriving; // nothing is drawn while one page gives way to another
    { const since = performance.now() - landedAt; if (since < 140) await rest(140 - since); } // nor in the same breath as its landing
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
  document.querySelectorAll('#main [data-id].box, #page [data-id].box, #page [data-id].cover, #main [data-id].spn').forEach((box) => {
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
const melt = (box) => { const c = box.querySelector('canvas:not(.fx)'); if (!c?.width || calm.matches) return; const g = c.cloneNode(); g.getContext('2d').drawImage(c, 0, 0); c.after(g);
  for (const a of c.getAnimations()) { const e = a.effect; if (!e?.getKeyframes) continue; const b = g.animate(e.getKeyframes(), e.getTiming()); if (a.startTime != null) b.startTime = a.startTime; else { b.pause(); b.currentTime = a.currentTime; } } // (it moves as the picture it was copied from does: a case on a game's page breathes)
  g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {}).then(() => g.remove()); };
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

/* ---------- A hyped case lets off sparks ----------
   On a game's page your hype shows as what the case lets off. For as long as it stands there, sparks leave its edges and short arcs of light run along them.
   It never stops, whatever your hype. What grows with each hype is how strong it is: with one, the arcs are short, thin and faint and the sparks few;
   each one more makes the arcs longer, thicker and brighter, brings them closer together and throws more sparks further, and from three on forks of light leap away from the case.
   They are drawn in a picture of their own that lies over the case's, with room round it for what leaps away, and never on the cover: the middle of the case is cut out of that picture.
   Nothing is drawn while nothing is in the air, and nothing is let off while the case is out of sight or the page is in the background. */
const FALLS = 520, GRAIN = 2.5, ROOM = 44, EDGE = 20; // how fast a spark falls, px/s². How far apart the points of a case's outline are, px. How much room the sparks' picture has round the case's on each side, and how far in from its edge they begin to fade, px.
function sparksOn(canvas, seenBy) { // seenBy(seen): told when the case comes into sight and when it goes out of it
  const x = canvas.getContext('2d'), rnd = (a, b) => a + Math.random() * (b - a), secs = () => performance.now() / 1000, ctl = new AbortController();
  let W = 0, H = 0, q = 1, ring = [], hole = null, fade = [], u = 1, level = 0, on = false, seen = true, raf = 0, timer = 0, last = 0, flash = 0, nextArc = 0, nextOne = 0, sparks = [], arcs = [], dead = false;
  const at = (i) => ring[((Math.round(i) % ring.length) + ring.length) % ring.length], pick = () => Math.floor(Math.random() * ring.length), k = () => (level - 1) / 9;
  const can = () => on && seen && !dead && ring.length > 8 && !document.hidden && !calm.matches, awake = () => can() && level > 0;
  // pts: the case's edges in its picture, in widths of the picture (see edges in boxes.js). w: how wide the picture is on the page, px.
  // What is kept of them is the line round the case as it is seen: a point every GRAIN px, each with the way out from it. u: how big the case is, which the sparks are sized by.
  const shape = (pts, w) => {
    if (!(w > 0) || dead) return; const ww = w + 2 * ROOM, h = w / .8 + 2 * ROOM, s = Math.min(devicePixelRatio || 1, 2, Math.sqrt(1.2e6 / (ww * h)));
    if (ww !== W || s !== q) { W = ww; H = h; q = s; canvas.width = Math.round(ww * s); canvas.height = Math.round(h * s);
      Object.assign(canvas.style, { width: ww + 'px', height: h + 'px', aspectRatio: 'auto', left: `calc(var(--cx) - ${ROOM}px)`, top: `calc(var(--cy) - ${ROOM}px)` }); // (it lies round the case's picture, ROOM px wider on each side)
      const strip = (x0, y0, x1, y1, r) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); return [g, r]; };
      fade = [strip(0, 0, 0, EDGE, [0, 0, W, EDGE]), strip(0, H, 0, H - EDGE, [0, H - EDGE, W, EDGE]), strip(0, 0, EDGE, 0, [0, 0, EDGE, H]), strip(W, 0, W - EDGE, 0, [W - EDGE, 0, EDGE, H])]; }
    const p = pts.map((o) => ({ x: o.x * w + ROOM, y: o.y * w + ROOM })).sort((a, b) => a.x - b.x || a.y - b.y), cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x), lo = [], up = [];
    for (const o of p) { while (lo.length > 1 && cross(lo[lo.length - 2], lo[lo.length - 1], o) <= 0) lo.pop(); lo.push(o); }
    for (let i = p.length - 1; i >= 0; i--) { const o = p[i]; while (up.length > 1 && cross(up[up.length - 2], up[up.length - 1], o) <= 0) up.pop(); up.push(o); }
    lo.pop(); up.pop(); const hull = lo.concat(up); if (hull.length < 3) return;
    const mx = hull.reduce((n, o) => n + o.x, 0) / hull.length, my = hull.reduce((n, o) => n + o.y, 0) / hull.length, out = []; let top = Infinity, low = -Infinity;
    hull.forEach((a, i) => { const b = hull[(i + 1) % hull.length], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy); top = Math.min(top, a.y); low = Math.max(low, a.y); if (l < .01) return;
      let nx = dy / l, ny = -dx / l; if (nx * ((a.x + b.x) / 2 - mx) + ny * ((a.y + b.y) / 2 - my) < 0) { nx = -nx; ny = -ny; }
      for (let d = 0; d < l; d += GRAIN) out.push({ x: a.x + dx * d / l, y: a.y + dy * d / l, nx, ny }); });
    ring = out; u = Math.max(.8, Math.min(1.5, (low - top) / 300));
    hole = new Path2D(); hole.rect(0, 0, W, H); ring.forEach((o, i) => { const px = o.x - o.nx * 3.5 * u, py = o.y - o.ny * 3.5 * u; if (i) hole.lineTo(px, py); else hole.moveTo(px, py); }); hole.closePath(); // (the rim of the case is left in the picture, the cover inside it is not)
    if (awake() && !raf && !timer) wait();
  };
  /* --- what the case lets off --- */
  const emit = (i, n, v0, v1, spread, l0, l1) => { if (sparks.length > 110 || !ring.length) return; const p = at(i), base = Math.atan2(p.ny, p.nx), s = Math.max(0, k());
    for (let j = 0; j < n; j++) { const a = base + rnd(-spread, spread), hot = Math.random() < .1 + .2 * s, v = rnd(v0, v1) * u * (hot ? 1.25 : 1);
      sparks.push({ x: p.x + p.nx * 1.5, y: p.y + p.ny * 1.5, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (p.ny > .5 ? 0 : 30 * u), age: 0, life: rnd(l0, l1) * (hot ? 1.35 : 1), w: (hot ? rnd(2, 2.7) : rnd(1, 1.6)) * Math.sqrt(u) * mix(.85, 1.15, s), hot }); } };
  // (wide, lit: how thick and how bright an arc is drawn, which grows with hype)
  const tongue = (i, len, s = 1) => arcs.push({ kind: 'tongue', i, len, born: secs(), life: rnd(.17, .24), next: 0, pts: null, wide: mix(.72, 1.2, s), lit: mix(.7, 1, s) });
  // An arc runs a little way along the edge and throws sparks from one of its ends. Now and then a fork of it leaps away from the case.
  const crackle = () => { const s = k(), i0 = pick(), len = Math.max(4, Math.round(mix(20, 78, s) * rnd(.75, 1.25) * u / GRAIN));
    arcs.push({ kind: 'rim', i0, len, amp: mix(2.4, 7, s) * u, born: secs(), life: rnd(.22, .32), next: 0, pts: null, wide: mix(.72, 1.2, s), lit: mix(.62, 1, s) });
    const end = i0 + (Math.random() < .5 ? 0 : len); emit(end, Math.round(mix(1, 5, s)), 70, mix(170, 290, s), .85, .28, mix(.5, .66, s));
    if (level >= 3 && Math.random() < mix(.02, .5, s)) tongue(end, mix(13, 32, s) * u, s); };
  // What a change of hype lets off at once: sparks from all round the case as it grows, and a few that fall from its foot as it goes down.
  const burst = (L) => { const groups = 3 + Math.round(L / 2.5), turn = Math.random(); for (let g = 0; g < groups; g++) emit(Math.floor((((g + turn + rnd(-.22, .22)) / groups + 1) % 1) * ring.length), Math.max(1, Math.round(1.5 + L * .5)), 150, 300 + L * 34, .72, .3, .48 + L * .035);
    flash = Math.min(1, .4 + L * .06); if (L >= 6) for (let j = 0; j < (L >= 9 ? 2 : 1); j++) tongue(pick(), (12 + L * 1.8) * u, k()); };
  const fizzle = () => { const foot = []; ring.forEach((p, i) => { if (p.ny > .7) foot.push(i); }); for (let j = 0; j < 5 && foot.length; j++) emit(foot[Math.floor(Math.random() * foot.length)], 1, 25, 85, 1, .3, .55); };
  /* --- when: there is always something in the air, and the gaps close as hype grows --- */
  const gapArc = () => mix(520, 190, k()) * rnd(.6, 1.4), gapOne = () => mix(400, 60, k()) * rnd(.4, 1.6); // ms from one arc to the next, and from one loose spark to the next
  const due = (t) => { if (!awake()) return; let n = 0;
    while (t >= nextArc && n++ < 3) { crackle(); if (level >= 7 && Math.random() < (level - 6) * .14) crackle(); nextArc = Math.max(nextArc, t - 200) + gapArc(); }
    while (t >= nextOne && n++ < 8) { emit(pick(), 1, 40, mix(120, 250, k()), .9, .3, mix(.5, .7, k())); nextOne = Math.max(nextOne, t - 200) + gapOne(); } };
  const busy = () => sparks.length > 0 || arcs.length > 0 || flash > .01, wipe = () => { x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, canvas.width, canvas.height); };
  const kick = () => { clearTimeout(timer); timer = 0; if (!raf && !dead) { last = performance.now(); raf = requestAnimationFrame(frame); } };
  // Nothing is in the air: it waits for the next thing to be let off, and draws nothing until then.
  const wait = () => { clearTimeout(timer); timer = 0; if (awake()) timer = setTimeout(() => { timer = 0; kick(); }, Math.max(0, Math.min(nextArc, nextOne) - performance.now())); };
  const frame = (t) => { raf = 0; if (dead) return; if (!canvas.isConnected) return end(); const dt = Math.min(.05, Math.max(.001, (t - last) / 1000)); last = t; due(t); step(dt); draw();
    if (busy()) raf = requestAnimationFrame(frame); else { wipe(); wait(); } };
  const step = (dt) => { const t = secs(), slow = Math.exp(-2.6 * dt); for (const p of sparks) { p.vy += FALLS * u * dt; p.vx *= slow; p.vy *= slow; p.x += p.vx * dt; p.y += p.vy * dt; p.age += dt; }
    sparks = sparks.filter((p) => p.age < p.life && p.y < H + 4 && p.x > -4 && p.x < W + 4); arcs = arcs.filter((a) => t - a.born < a.life); flash = Math.max(0, flash - dt * 4.2); };
  /* --- drawing --- */
  // A jagged line: n steps, pinned at both ends, each point up to amp off the straight way.
  const jag = (n, amp) => { const o = new Float32Array(n + 1), go = (a, b, by) => { if (b - a < 2) return; const m = (a + b) >> 1; o[m] = (o[a] + o[b]) / 2 + rnd(-1, 1) * by; go(a, m, by * .6); go(m, b, by * .6); }; go(0, n, amp); return o; };
  const arc = (a, t) => { const age = (t - a.born) / a.life;
    if (!a.pts || t >= a.next) { a.next = t + rnd(.04, .07); a.dim = rnd(.55, 1); const pts = []; // it jumps to a new shape every few frames, as lightning does
      if (a.kind === 'rim') { const o = jag(a.len, a.amp); for (let j = 0; j <= a.len; j++) { const p = at(a.i0 + j), d = .6 + Math.abs(o[j]); pts.push([p.x + p.nx * d, p.y + p.ny * d]); } a.branch = null; }
      else { const p = at(a.i), n = 6, o = jag(n, a.len * .22), sx = -p.ny, sy = p.nx; for (let j = 0; j <= n; j++) { const f = j / n * a.len; pts.push([p.x + p.nx * f + sx * o[j], p.y + p.ny * f + sy * o[j]]); }
        const m = pts[3], turn = Math.atan2(p.ny, p.nx) + (Math.random() < .5 ? -1 : 1) * rnd(.5, .9), bl = a.len * .45, bx = Math.cos(turn), by = Math.sin(turn); a.branch = [m, [m[0] + bx * bl * .5 + rnd(-2, 2), m[1] + by * bl * .5 + rnd(-2, 2)], [m[0] + bx * bl, m[1] + by * bl]]; }
      a.pts = pts; }
    const al = (age < .15 ? age / .15 : 1 - ((age - .15) / .85) ** 2) * a.dim * a.lit, wd = u * a.wide; if (!(al > 0)) return;
    // a wide faint line, a narrower one, and a thin bright one: the light is soft and spreads out, with a hot middle
    const run = (pts, s) => { x.beginPath(); pts.forEach((p, j) => { if (j) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); x.strokeStyle = `rgba(147,39,255,${(al * .2 * s).toFixed(3)})`; x.lineWidth = 7 * s * wd; x.stroke(); x.strokeStyle = `rgba(194,123,255,${(al * .5 * s).toFixed(3)})`; x.lineWidth = 3 * s * wd; x.stroke(); x.strokeStyle = `rgba(251,245,255,${(al * .95).toFixed(3)})`; x.lineWidth = 1.25 * s * wd; x.stroke(); };
    x.lineJoin = 'miter'; run(a.pts, 1); if (a.branch) run(a.branch, .7); x.lineJoin = 'round'; };
  const draw = () => { const t = secs(); x.setTransform(q, 0, 0, q, 0, 0); x.clearRect(0, 0, W, H); if (!hole) return; x.save(); x.clip(hole, 'evenodd'); x.globalCompositeOperation = 'lighter'; x.lineCap = 'round'; x.lineJoin = 'round';
    if (flash > .01) { x.beginPath(); ring.forEach((p, i) => { if (i) x.lineTo(p.x, p.y); else x.moveTo(p.x, p.y); }); x.closePath(); x.strokeStyle = `rgba(160,70,255,${(flash * .3).toFixed(3)})`; x.lineWidth = 7 * u; x.stroke(); x.strokeStyle = `rgba(251,245,255,${(flash * .75).toFixed(3)})`; x.lineWidth = 1.4 * u; x.stroke(); }
    for (const a of arcs) arc(a, t);
    for (const p of sparks) { // a streak, bright at its head and fading along its tail: it flickers, and dims as it dies
      const age = p.age / p.life, a = (1 - age) ** 1.5 * (Math.random() < .12 ? .35 : 1), v = Math.hypot(p.vx, p.vy) || 1, len = Math.max(3, Math.min(p.hot ? 28 : 18, v * .06)), x0 = p.x - p.vx / v * len, y0 = p.y - p.vy / v * len, g = x.createLinearGradient(x0, y0, p.x, p.y);
      g.addColorStop(0, 'rgba(160,70,255,0)'); g.addColorStop(.5, `rgba(194,123,255,${(a * .6).toFixed(3)})`); g.addColorStop(1, age < .5 ? `rgba(251,245,255,${a.toFixed(3)})` : `rgba(222,184,255,${a.toFixed(3)})`);
      x.beginPath(); x.moveTo(x0, y0); x.lineTo(p.x, p.y); x.strokeStyle = `rgba(160,70,255,${(a * .15).toFixed(3)})`; x.lineWidth = p.w * 3.2; x.stroke(); x.strokeStyle = g; x.lineWidth = p.w; x.stroke();
      if (p.hot && age < .6) { x.fillStyle = `rgba(251,245,255,${(a * .9).toFixed(3)})`; x.beginPath(); x.arc(p.x, p.y, p.w * .8, 0, TAU); x.fill(); } }
    x.restore(); x.globalCompositeOperation = 'destination-out'; for (const [g, r] of fade) { x.fillStyle = g; x.fillRect(r[0], r[1], r[2], r[3]); } x.globalCompositeOperation = 'source-over'; }; // (what nears the edge of the picture fades out there, so nothing is ever cut off)
  /* --- what the page tells it --- */
  // run(true): the case stands on its page. run(false): it has left, and takes what was in the air with it.
  const run = (go) => { if (dead) return; if (!go) { on = false; cancelAnimationFrame(raf); raf = 0; clearTimeout(timer); timer = 0; sparks = []; arcs = []; flash = 0; wipe(); return; }
    if (on) return; on = true; const t = performance.now(); nextArc = t + 420; nextOne = t + 260; wait(); };
  // set(n, how): your hype for the game is n now. how: 'up' or 'down' when you have just changed it, which the case answers at once.
  const set = (n, how) => { level = Math.max(0, Math.min(10, Math.round(n) || 0)); if (!can()) return; if (how === 'up' && level) burst(level); else if (how === 'down') fizzle();
    if (level) { const t = performance.now(); nextArc = Math.min(Math.max(nextArc, t), t + gapArc()); nextOne = Math.min(Math.max(nextOne, t), t + gapOne()); } kick(); };
  const rouse = () => { if (!awake()) return; const t = performance.now(); nextArc = Math.max(nextArc, t + 200); nextOne = Math.max(nextOne, t + 100); if (!raf) wait(); };
  const eye = new IntersectionObserver((l) => { seen = l[l.length - 1].isIntersecting; if (seen) rouse(); else { clearTimeout(timer); timer = 0; } seenBy?.(seen); }); eye.observe(canvas);
  document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); timer = 0; } else rouse(); }, { signal: ctl.signal });
  const end = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); clearTimeout(timer); eye.disconnect(); ctl.abort(); };
  return { shape, set, run, end };
}

/* ---------- The case on a game's page breathes ----------
   It rises a little and sinks again, very slowly, for as long as it stands there. Its shadow stays on the floor, and grows a little lighter while the case is up:
   the shadow is a picture of its own under the case's (see `under` in boxes.js). The browser moves the pictures by itself, so nothing is drawn again for it. */
const BREATH = 5600, SHADE = .34; // ms for one breath, up and down. How much lighter the shadow is when the case is all the way up.
const riseOf = (box) => Math.max(4, Math.min(9, box.clientHeight * .021)); // px a case of that size rises
function breatheIn(box) {
  const up = riseOf(box), o = { duration: BREATH / 2, direction: 'alternate', iterations: Infinity, easing: 'cubic-bezier(.37,0,.63,1)' }, t = document.timeline.currentTime;
  const all = [...box.querySelectorAll('canvas:not(.gr)')].map((c) => c.animate([{ translate: '0 0' }, { translate: '0 ' + (-up).toFixed(1) + 'px' }], o)), g = box.querySelector('canvas.gr'); if (g) all.push(g.animate([{ opacity: 1 }, { opacity: 1 - SHADE }], o));
  for (const a of all) a.startTime = t; return all; // (all of them start in the same moment, so they keep in step)
}
// How many px a breathing case is up just now. Where it stands is always asked without that: its place on the page does not move.
const upOf = (box) => big?.box === box && big.breath ? -(parseFloat(String(getComputedStyle(canvasIn(box)).translate).split(' ')[1]) || 0) : 0;

/* ---------- The box on a game page: drag it all the way round ---------- */
let big = null;
async function spin(box) {
  const old = big, was = big?.box.dataset.id === box.dataset.id ? big : null, me = big = { box, angle: was ? was.angle : TURNED, to: null, speed: 0, grab: null, item: null, pieces: null }; me.to = me.angle;
  if (old) { old.live?.(false); old.fx?.end(); } // (what the last page's case had running ends with it)
  const flown = fly?.id === box.dataset.id && !fly.stood && (fly.phase === 'in' || fly.phase === 'rest') ? fly : null; if (flown) me.angle = me.to = TURNED; // its case is in the air, on its way here
  if (!await need() || !box.isConnected) return;
  if (!flown) { await window.arriving; if (!box.isConnected) return; } // the change of page goes first: building a case in the middle of it holds it up
  let item; try { item = await (flown && held?.id === box.dataset.id ? held.item : keepCase(dataOf(box))); } catch (e) { console.error(e); } if (!item || !kit) return; // (the case that flies in is the page's own from then on)
  if (flown) await flown.rested; // nothing is drawn here until that one has come to rest in this place: then the two change places
  if (!box.isConnected || !kit) return;
  if (!flown) tuneTo(item, box.dataset.id);
  // Its shadow on the floor is a picture of its own under the case's, and its sparks are one over it (see the two sections above).
  // Out of sight it neither breathes nor lets anything off.
  const under = layerIn(box, 'gr', true), fx = me.fx = sparksOn(layerIn(box, 'sp'), (seen) => { me.seen = seen; for (const a of me.breath || []) { if (seen) a.play(); else a.pause(); } }); if (big !== me) return fx.end();
  const draw = () => { me.fade = null; const c = canvasIn(box); kit.paint(c, item, { angle: me.angle, under }); fx.shape(kit.edges(item.front, me.angle), c.clientWidth); me.glint?.(); };
  // Where the case itself is on the screen, turned as it is now: its picture has room round it for its light and its shadow.
  const where = () => { const c = canvasIn(box).getBoundingClientRect(), t = kit.turned(item.front, me.angle); return { left: c.left + t.l * c.width, top: c.top + t.t * c.width, width: (t.r - t.l) * c.width, height: (t.b - t.t) * c.width }; };
  me.draw = draw; draw(); if (gone()) { canvasIn(box).remove(); return; } box.classList.add('real'); box.tabIndex = 0; box.setAttribute('role', 'img'); box.setAttribute('aria-label', lookup(box.dataset.id).title + ' box. Drag it, or use the left and right arrow keys, to turn it around.');
  // The case stands on its page: it breathes, and lets off its sparks. live(false) stills it for a case that takes to the air, and answers how many px it was up just then.
  me.live = (on) => { if (!on) { const up = upOf(box); for (const a of me.breath || []) a.cancel(); me.breath = null; fx.run(false); return up; }
    if (big !== me || !box.isConnected) return 0; if (!me.breath && !calm.matches) { me.breath = breatheIn(box); if (me.seen === false) for (const a of me.breath) a.pause(); } fx.run(true); return 0; };
  fx.set(item.amp?.now().mine || 0);
  me.item = item; me.pieces = scatter(box, item, flown ? 'home' : was?.pieces); if (flown && fly === flown && fly.phase === 'rest') settle();
  if (!fly) me.live(true);
  for (const m of item.more || []) m.then((print) => print && sharpen(me, print)).catch((e) => console.error(e));
  let run = false, last = 0;
  const go = () => { if (!run) { run = true; last = performance.now(); requestAnimationFrame(tick); } };
  const tick = (t) => { const dt = Math.max(0, Math.min((t - last) / 1000, .033)); last = t; if (!box.isConnected) return;
    const d = me.to - me.angle, pull = me.grab ? 22 : 6; me.speed += (d * pull * pull - 2 * pull * me.speed) * dt; me.angle += me.speed * dt; if (Math.abs(d) < .0008 && Math.abs(me.speed) < .004) { me.angle = me.to; me.speed = 0; run = false; } draw(); if (run) requestAnimationFrame(tick); };
  const turnTo = (a) => { me.to = a; if (calm.matches) { me.angle = a; me.speed = 0; draw(); } else go(); };
  if (box.dataset.turnIn) { delete box.dataset.turnIn; if (!calm.matches) { me.angle = me.to + .9; me.speed = 0; draw(); go(); } } // another version of the game takes the last one's place (see recase): it turns in
  // The case follows the game's hype. Hype you give lands with a hit. A change never cuts into one that is still landing: it waits, and all that came in meanwhile is taken in one move.
  let hitting = false; me.restick = () => {
    const tag = item.amp, g = lookup(box.dataset.id), to = g && ampOf(g); if (!tag || !to || hitting || !box.isConnected) return;
    const from = tag.now(); if (from.s === to.s && from.mine === to.mine) return;
    if (calm.matches || from.mine === to.mine || !gave(g.id)) { melt(box); tag.show(to, to, 1); draw(); fx.set(to.mine); return; }
    hitting = true; let t0 = 0, lag = 0, told = false;
    // The tenth is struck onto the case, and the case takes the hit when the bolt has come down. If the case turns meanwhile, the flash is drawn again to fit.
    if (to.mine >= 10 && from.mine < 10 && !gone()) { let at = me.angle; const redo = strike(box, where(), canvasIn(box), (c) => kit.paint(c, item, { angle: me.angle, ground: 0, glow: 0 })); if (redo) { lag = FALL; me.glint = () => { if (me.angle !== at) { at = me.angle; redo(); } }; } }
    const beat = (now) => { if (!box.isConnected) return; t0 ||= now + lag; const p = Math.max(0, Math.min(1, (now - t0) / tag.time)); if (p > 0) { if (!told) { told = true; fx.set(to.mine, to.mine > from.mine ? 'up' : 'down'); } tag.show(from, to, p); if (!run) draw(); } if (p < 1) return requestAnimationFrame(beat); hitting = false; me.restick(); }; // (the sparks answer in the moment the hit lands)
    requestAnimationFrame(beat);
  };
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
// Where they lie on the page, and how big: beside the cover on a phone, in the empty space above the title on a wide screen. (x, y) are from the top left corner of the page's .game.
// LANE: how much of a game shows beside its case on a wide screen, for each px that the case's place is wide (the page's styles have the same number).
const LANE = .27, wide = () => innerWidth > 760;
function lay(box, item) {
  const game = box.closest('.game'), px = box.clientWidth / 1.3 * .82, sizes = item.loose.map((p) => ({ w: p.w * px, h: p.h * px }));
  const home = (i) => { const o = game.getBoundingClientRect(), c = box.getBoundingClientRect(), W = game.clientWidth, p = sizes[i], r = p.h / 2, before = sizes.slice(0, i).reduce((n, q) => n + q.h * .7, 0);
    if (!wide()) return { x: (c.right - o.left + W) / 2 + (i % 2 ? 10 : 2), y: c.top - o.top + 26 + r + before };
    // On a wide screen the words stand beside the case. The game lies where it takes none of their room: half out of the case's right side, as if slid out of it, level with the middle of the case.
    // The case stands in front of the rest of it (see .tuck). Two lie one above the other.
    const v = spotOf(box), t = kit.turned(item.front, TURNED), at = sizes.length > 1 ? [.31, .77, .5][i % 3] : .5;
    return { x: v.x + t.r * v.w - o.left + c.width * LANE - p.w / 2, y: v.y + (t.t + (t.b - t.t) * at) * v.w - o.top }; };
  return { game, px, sizes, home, tilt: (i) => [-.22, .16, -.12][i % 3] };
}
// from: 'home' puts them in their places at once (the case that flew in has just left them there), a list puts each where the page had it before it was drawn again.
// Otherwise they come out from behind the cover: on a wide screen sideways, out of its right side. Answers the pieces.
function scatter(box, item, from) {
  const all = []; if (!box.closest('.game') || !item.loose) return all;
  const L = lay(box, item), game = L.game, px = L.px, home = L.home, zero = () => { const b = game.getBoundingClientRect(); return { x: b.left, y: b.top }; };
  item.loose.forEach((piece, i) => {
    const node = document.createElement('div'), canvas = document.createElement('canvas'); node.className = 'loose' + (piece.name === 'disc' ? ' round' : ''); node.tabIndex = 0; node.setAttribute('role', 'img'); node.setAttribute('aria-label', lookup(box.dataset.id).title + ' ' + piece.name + '. Drag it, or move it with the arrow keys.');
    const { w, h } = L.sizes[i]; node.style.width = w + 'px'; node.style.height = h + 'px'; canvas.style.width = canvas.style.height = 1.5 * px + 'px'; node.append(canvas); game.append(node);
    const p = { piece, node, canvas, w, h, vx: 0, vy: 0, vr: 0, tx: 0, ty: 0, k: 1, rot: 0, rest: L.tilt(i), grab: null, home: home(i), moved: false }; all.push(p);
    const o = zero(), f = Array.isArray(from) ? from[i] : null, c = box.getBoundingClientRect(); node.classList.toggle('tuck', wide() && !f?.moved);
    if (f) { p.x = f.x; p.y = f.y; p.rot = f.rot; if (f.moved) { p.moved = true; p.home = f.home; p.rest = f.rest; } } else if (from === 'home' || calm.matches) { p.x = p.home.x; p.y = p.home.y; p.rot = p.rest; } else if (wide()) { p.x = c.left + c.width / 2 - o.x; p.y = p.home.y; p.rot = p.rest - .7; } // (on a wide screen it slides out sideways from behind the case)
      else { p.x = c.left + c.width / 2 - o.x; p.y = c.top + c.height / 2 - o.y; p.k = .6; p.rot = 1.6; }
  });
  const show = (p) => { p.node.style.transform = `translate(${p.x - p.w / 2}px,${p.y - p.h / 2}px) scale(${p.k})`; const key = [p.rot, p.tx, p.ty].map((v) => v.toFixed(3)).join(); if (key !== p.key) { p.key = key; p.fade = null; kit.loose(p.canvas, p.piece, p); } };
  let run = false, last = 0; const go = () => { if (!run) { run = true; last = performance.now(); requestAnimationFrame(tick); } };
  // (A frame's time can be older than the clock was when the frame was asked for, if the page was busy in between: a step is never less than nothing. A step back in time blew a piece up to the size of the screen.)
  const tick = (now) => {
    const dt = Math.max(0, Math.min((now - last) / 1000, .033)); last = now; run = false; if (!box.isConnected) return; const o = zero();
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
    n.addEventListener('pointerdown', (e) => { if (e.button) return; const o = zero(); p.grab = { dx: p.x + o.x - e.clientX, dy: p.y + o.y - e.clientY, x: e.clientX, y: e.clientY, t: e.timeStamp }; p.home = null; p.moved = true; p.vx = p.vy = p.vr = 0; n.setPointerCapture(e.pointerId); n.classList.add('held'); n.classList.remove('tuck'); n.style.zIndex = ++front; go(); });
    n.addEventListener('pointermove', (e) => { const h = p.grab; if (!h) return; const o = zero(), dt = Math.max(1, e.timeStamp - h.t) / 1000, dx = e.clientX - h.x, dy = e.clientY - h.y, arm = -(-h.dx * dy + h.dy * dx) / (p.w * p.h / 4); p.x = e.clientX + h.dx - o.x; p.y = e.clientY + h.dy - o.y; p.rot += arm * .3; p.vx = p.vx * .5 + dx / dt * .5; p.vy = p.vy * .5 + dy / dt * .5; p.vr = Math.max(-12, Math.min(12, p.vr * .5 + arm / dt * .35)); h.x = e.clientX; h.y = e.clientY; h.t = e.timeStamp; go(); });
    const drop = (e) => { const h = p.grab; if (!h) return; p.grab = null; n.classList.remove('held'); if (calm.matches || e.timeStamp - h.t > 90) p.vx = p.vy = p.vr = 0; const v = Math.hypot(p.vx, p.vy), most = 3200; if (v > most) { p.vx *= most / v; p.vy *= most / v; } go(); }; n.addEventListener('pointerup', drop); n.addEventListener('pointercancel', drop);
    n.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const at = p.home || { x: p.x, y: p.y }; p.rest = p.home ? p.rest : p.rot; p.home = { x: Math.max(p.w / 2, Math.min(game.clientWidth - p.w / 2, at.x + d[0] * 32)), y: Math.max(p.h / 2, at.y + d[1] * 32) }; p.moved = true; n.classList.remove('tuck'); if (calm.matches) Object.assign(p, { x: p.home.x, y: p.home.y, vx: 0, vy: 0 }); go(); });
    show(p);
  }
  const again = () => { if (!box.isConnected) { removeEventListener('resize', again); return; } all.forEach((p, i) => { p.node.classList.toggle('tuck', wide() && !p.moved); if (!p.moved) { p.home = home(i); if (calm.matches) { p.x = p.home.x; p.y = p.home.y; } } else if (!p.grab) p.x = Math.min(p.x, game.clientWidth - p.w / 2); }); go(); };
  addEventListener('resize', again); detail(box.dataset.id).then(() => requestAnimationFrame(again)).catch(() => {}); go(); return all;
}

/* ---------- A case gets the pictures that came late ----------
   The case on a game's page is built with what is on the device (see `more` in boxes.js): over a slow connection its wide picture and its logo come seconds after it.
   They are printed once it stands still, since a case in the air keeps the prints it left with. What shows of them on the page, the spine and the game beside the case,
   goes over from the old print to the new one: each picture is drawn as a mix of what it was and what it is, for FADE ms. Anything else that draws a picture meanwhile ends its mix.
   SOON: how long after a card is pressed its case waits for those pictures before it is first seen without them, ms (see pick). */
const FADE = 450, SOON = 380, copyOf = (c) => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; o.getContext('2d').drawImage(c, 0, 0); return o; };
function mixTo(owner, canvas, redraw) {
  if (calm.matches || !canvas.width || document.hidden) { redraw(); return; }
  const was = copyOf(canvas); redraw(); const now = copyOf(canvas), x = canvas.getContext('2d'), key = owner.fade = {}, t0 = performance.now(); // (after redraw: that ends any mix before this one)
  const step = (t) => { if (owner.fade !== key || !canvas.isConnected || canvas.width !== was.width || canvas.height !== was.height) return; const k = smooth((t - t0) / FADE);
    x.clearRect(0, 0, canvas.width, canvas.height); x.globalAlpha = 1 - k; x.drawImage(was, 0, 0); x.globalCompositeOperation = 'lighter'; x.globalAlpha = k; x.drawImage(now, 0, 0); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
    if (k < 1) requestAnimationFrame(step); else owner.fade = null; };
  step(t0);
}
async function sharpen(me, print) {
  while (fly) await rest(150);
  const here = () => big === me && me.box.isConnected && kit && !kit.lost(); if (!here()) return; // (the page is gone: the case gets them when it is next on one)
  let done = null; try { done = await print(); if (done) await kit.warm(me.item); } catch (e) { console.error(e); }
  if (!done || !here() || fly) return;
  if (me.grab || Math.abs(me.speed) > .01) me.draw(); else mixTo(me, canvasIn(me.box), me.draw); // (a case that is being turned is drawn anew for every frame as it is)
  for (const p of me.pieces || []) { const again = () => kit.loose(p.canvas, p.piece, p); if (p.grab) again(); else mixTo(p, p.canvas, again); }
  done.after.then(() => rest(FADE + 60)).then(() => { if (here() && !fly && !me.fade) me.draw(); }, () => {}); // (the back, if it was printed after that)
}

/* ---------- A game's page comes and goes ----------
   Press a case and it sinks a little. Let go, and it leaves its card at once: it flies to its place on the game's page and opens flat on the way, the lid
   to the left and the tray with the game in it to the right, while the page comes in under it. Then, with no stop between, the lid turns over and shuts as
   the tray slides in under it, and the game is left lying where the tray was.
   Back takes it all home again: the lid lifts to take the game back, and the case flies to its card. Pulling the page down does the same under the finger.
   (On a wide screen the game's place is half behind the case. There the case shuts with the game in it, the game slides out from behind it as soon as the lid is down,
   and slides back in behind it on the way home, with the lid shut.)
   One case does all of it. The one that is built when its card is pressed is the one that stands on the page afterwards, to be turned by hand. */
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); }, mix = (a, b, t) => a + (b - a) * t, part = (v) => Math.min(1, Math.max(0, v));
// AJAR: how far a lid opens to let the game in or out sideways (0 is shut, 1 flat open). SINK: how much smaller a case gets under a finger. BEAT: how long the open case is looked at, ms.
// IN, OUT: how quick the springs are on the way to a page and on the way home (bigger is quicker). LATE: the longest a page's words wait for the rest of what is on it, ms.
// GIVE: the longest a page waits for its case to be built, ms. RISE: how far its words come up as they come in, px.
const AJAR = .4, SINK = .045, BEAT = 200, IN = 13.5, OUT = 12.5, FAST = { o: 1.9, lid: 2, pc: 1.6 }, LATE = 650, GIVE = 3000, RISE = 64, TAU = Math.PI * 2;
const pageEl = document.getElementById('page'), veil = document.getElementById('veil');
// The case of the game whose page is open, and the one that a finger has just picked: { key, id, item }.
let held = null, picked = null;
const dataOf = (box) => ({ id: box.dataset.id, as: box.dataset.as, ps: box.dataset.ps, card: box.dataset.card });
const caseKey = (d) => [d.id, d.as || '', d.ps || '', d.card || '', setup.consoles.join(), (setup.ps || []).join(), setup.news || '', setup.badges || '', setup.services.join()].join('|');
const letGoOf = (h) => { h?.item.then((i) => { if (i) kit?.free(i); }, () => {}); };
function pick(d) {
  const key = caseKey(d); if (held?.key === key) return held; if (picked?.key === key) return picked; letGoOf(picked);
  const t0 = performance.now(), item = need().then((ok) => ok && !gone() ? makeOf(d, 0, true, 'spread') : null).then(async (i) => { if (i) { await kit?.ready(i); await kit?.warm(i); // drawn for the first time, it holds nothing up
      // Its wide picture and its logo may not have come yet (see `more` in boxes.js). They get until SOON after the card was pressed: on most connections that is enough,
      // and the case is first seen with them printed. One that comes later is printed once the case stands on its page (see sharpen): the case does not wait for it.
      const left = Math.max(0, SOON - (performance.now() - t0)), came = await Promise.all((i.more || []).map((m) => Promise.race([m, rest(left)]))); let any = false;
      for (const print of came) if (print && await print()) any = true; if (any) await kit?.warm(i); } return i || null; });
  item.catch(() => {}); return picked = { key, id: d.id, item };
}
const adopt = (h) => { if (h !== held) { letGoOf(held); held = h; } if (picked === h) picked = null; return h.item; }, keepCase = (d) => adopt(pick(d));
// A case that was built a while ago shows the game's hype as it is now.
const tuneTo = (item, id) => { const g = lookup(id), to = g && ampOf(g), now = item.amp?.now(); if (to && now && (now.s !== to.s || now.mine !== to.mine)) item.amp.show(to, to, 1); };

/* What is on the screen while a page comes or goes: a few numbers, and springs that move them.
   o          how far the page's words have come in, 0 to 1
   bg         how far the page's ground and picture have come in over the list
   x y w      the picture of the case: how far it is from its place on the page, and how wide it is
   lid        how far the lid is open: 0 shut, .5 standing up, 1 flat
   pc         where the game is: 0 in its seat in the tray, 1 in its place on the page
   ang        how far the case is turned
   lift out   what a case that was under the mouse brings along, and loses on the way
   sc         how far the page is scrolled, which runs back to 0 on the way out
   fade       how far a case with no card to go home to has faded (and a case whose card had no picture yet fades in with it)
   rise       how many px the page's words are below their place: they come up from there, and go down again under a finger that pulls the page */
const S = { o: 0, bg: 0, x: 0, y: 0, w: 1, lid: 0, pc: 0, ang: 0, lift: 0, out: 0, sc: 0, fade: 0, rise: 0 }, V = {}, FINE = { o: .004, bg: .004, lid: .003, pc: .003, ang: .004, lift: .0005, out: .004, fade: .004 }; // (the rest are px)
const halt = () => { for (const k in S) V[k] = 0; };
// fly: the case that is in the air. phase: 'in' on its way to the page, 'rest' there (until the page's own picture of it is drawn), 'drag' under a finger,
// 'back' let go and returning to the page, 'out' on its way home. origin: the card a page was opened from. queued: a card picked while the last page was still going home.
let fly = null, origin = null, queued = null, pending = null, drag = null;
const layer = () => { let c = document.getElementById('fly'); if (!c) { c = document.createElement('canvas'); c.id = 'fly'; c.hidden = true; c.setAttribute('aria-hidden', 'true'); document.body.append(c); } return c; };
const clearLayer = () => { const c = document.getElementById('fly'); if (!c) return; c.hidden = true; c.style.opacity = ''; c.style.position = ''; c.style.translate = ''; c.getContext('2d').clearRect(0, 0, c.width, c.height); };
const cover = () => pageEl.querySelector('.intro .cover[data-id]');
const WORDS = '.intro > div:last-child, .game > .facts, .game > .facts + div, .game ~ section'; // what a game's page is made of besides its case, its game and its picture
const GROUND = '.game > .wash'; // its picture, which comes and goes with the ground it lies on
// Each is only made more or less see-through, and the words are moved as one block, which the browser does without laying out or painting anything again.
// The words come up from below as they come in, all by the same way, and go back down under a finger: that a page can be pulled down to leave it is shown by how it came.
const dim = (n, k) => { const v = k < 1 ? k.toFixed(3) : ''; if (n.style.opacity !== v) n.style.opacity = v; };
const lower = (n, px) => { const v = Math.abs(px) > .2 ? '0px ' + px.toFixed(1) + 'px' : ''; if (n.style.translate !== v) n.style.translate = v; };
const wipe = () => { for (const n of [veil, ...pageEl.querySelectorAll(WORDS + ', ' + GROUND)]) { n.style.opacity = ''; n.style.translate = ''; } pageEl.style.pointerEvents = ''; };
// Where a picture of a case is in the window: the page's own, and a card's.
const spotOf = (box) => { const c = canvasIn(box).getBoundingClientRect(); return { x: c.left, y: c.top + upOf(box), w: c.width }; };
const seat = () => { const b = cover(); return b ? spotOf(b) : null; };
// The card a case goes home to: the one it came from, or else one on the screen that shows the same case.
const onScreen = (n) => { const b = n.getBoundingClientRect(); return b.width > 0 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth; };
// sure: the address has gone back to that list already.
function target(id, sure) {
  if (!sure && !window.underneath?.()) return null; const c = cover(), key = c && caseKey(dataOf(c));
  if (origin?.id === id && origin.box.isConnected && origin.box.closest('#main')) return origin.box;
  return [...document.querySelectorAll('#main .box.real')].find((b) => b.dataset.id === id && !b.dataset.turn && caseKey(dataOf(b)) === key && onScreen(b)) || null;
}
// How many px a unit of the case is, for each px its picture is wide.
const unitOf = (item) => { const v = { x: 0, y: 0, w: 1 }, y = (item.front.h - 1.95) / 2; return kit.spot(v, 1, y, 0).x - kit.spot(v, 0, y, 0).x; };
// Where the outer edge of the lid is in the window, for a case that is x from its place and w wide. A lid never swings out past the edge of the screen.
const edgeAt = (f, b, lid, x, w) => { const r = f.item.rim(lid); return kit.spot({ x: b.x + x - lid * f.item.span / 2 * f.unit * w, y: 0, w }, r.x, r.y, r.z).x; };
// How far the lid may open just now: where the case is still far from making room for it, it stands up, and comes down flat as the case gets there.
// (It may lean a little past the edge of the screen on the way: a lid that waited for the last px of room would open late.)
const SLACK = -36, room = (f, b) => { if (edgeAt(f, b, 1, S.x, S.w) >= SLACK) return 1; let lo = 0, hi = 1; for (let i = 0; i < 10; i++) { const m = (lo + hi) / 2; if (edgeAt(f, b, m, S.x, S.w) >= SLACK) lo = m; else hi = m; } return lo; };
// The card a case has left shows no case, and what lies on it (its hype, its buttons) fades away with it. They come back as the case comes home.
const leaveCard = (box) => { box.classList.add('gone', 'bare', 'fled'); };
const backOn = (box) => { box.classList.remove('gone', 'bare'); setTimeout(() => { if (!box.classList.contains('gone')) box.classList.remove('fled'); }, 400); };
// The case lying open: its lid on the case's own place on the page, its tray beside it where the game will stay. On a narrow screen it is a little smaller, so that both halves are on it.
function openAt(f, b) {
  const i = f.item, fr = kit.frame(i.front), m = 8, l1 = edgeAt(f, { x: 0 }, 1, 0, 1), r1 = fr.x + fr.w, w = Math.min(b.w, (innerWidth - 2 * m) / (r1 - l1));
  const lo = m - b.x - l1 * w, hi = innerWidth - m - b.x - r1 * w; return { x: Math.max(lo, Math.min(i.span * f.unit * w, hi)), y: (fr.y + fr.h / 2) * (b.w - w), w };
}
// Where the game lies on the page, for the case in the air to leave it there.
const homesOf = (box, item) => { if (!item.loose?.length || !box.closest('.game')) return []; const L = lay(box, item); return item.loose.map((_, i) => ({ ...L.home(i), k: L.px, rot: L.tilt(i), under: wide() })); };

function paintFly() {
  const f = fly; if (!f) return;
  if (f.phase === 'out' && Math.abs(pageEl.scrollTop - S.sc) > .5) pageEl.scrollTop = Math.max(0, S.sc);
  const box = cover(), b = box && spotOf(box); if (!b) return;
  // On its way home the picture lies on the list itself, where the window is. When the list is scrolled the browser then moves the two together, and the case keeps its place over its card
  // even in a frame the browser has scrolled on before this was told. (at: where on the list. off: how far that is from the window's own top, at either end of the list.)
  const tied = f.phase === 'out' && innerWidth <= root.clientWidth, at = tied ? Math.max(0, Math.min(scrollY, root.scrollHeight - innerHeight)) : 0, off = tied ? at - scrollY : 0; // (not beside a scrollbar that takes room: the picture is as wide as the window, and would stick out past the list)
  const o = part(S.o), bg = part(S.bg); dim(veil, bg); for (const n of pageEl.querySelectorAll(GROUND)) dim(n, bg); for (const n of pageEl.querySelectorAll(WORDS)) { dim(n, o); lower(n, S.rise); }
  const cv = layer(), i = f.item, w = Math.max(1, S.w), lid = part(S.lid), view = { x: b.x + S.x - (i?.span ? lid * i.span / 2 * f.unit * w : 0), y: b.y + S.y - off, w };
  const W = innerWidth + 'px', H = innerHeight + 'px'; if (cv.style.width !== W) cv.style.width = W; if (cv.style.height !== H) cv.style.height = H; cv.style.opacity = S.fade > .004 ? (1 - part(S.fade)).toFixed(3) : ''; cv.hidden = false;
  { const pos = tied ? 'absolute' : '', move = tied ? '0px ' + at + 'px' : ''; if (cv.style.position !== pos) cv.style.position = pos; if (cv.style.translate !== move) cv.style.translate = move; }
  if (i && kit && !kit.lost()) {
    let loose = null; if (i.loose?.length) { if (!f.left) f.homes = homesOf(box, i); const g = box.closest('.game').getBoundingClientRect(); loose = f.homes.map((p) => ({ e: S.pc, x: g.left + p.x, y: g.top + p.y - off, k: p.k, rot: p.rot, under: p.under })); }
    kit.stage(cv, i, { angle: S.ang, out: S.out, lift: S.lift, open: lid, view, ground: 1 - SHADE * Math.max(0, Math.min(1, S.lift * (f.air || 0))), sharp: f.sharp, loose }); // (a case that left its page in the middle of a breath: its shadow is as light as it was there, and darkens as it comes down)
  } else if (f.pic?.width) { // until its case is built, the card's own picture flies
    const q = Math.min(devicePixelRatio, 1.5), cw = Math.round(innerWidth * q), ch = Math.round(innerHeight * q); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
    const x = cv.getContext('2d'); x.clearRect(0, 0, cw, ch); x.drawImage(f.pic, view.x * q, view.y * q, view.w * q, view.w / .8 * q);
  }
}
// Springs: every number heads for its goal and keeps the speed it has, so a change of mind half way bends the path instead of breaking it.
// goal() is asked every frame: a card can move while its case is on the way home, and what one number aims for can wait on another (a lid stays up until the game is out from under it).
// stiff: which numbers are quicker or slower than the rest.
let flying = 0, flast = 0;
const runFly = () => { if (!flying) { flast = performance.now(); flying = requestAnimationFrame(frame); } };
function stepFly(dt) {
  const f = fly, to = f.goal(dt), haste = f.hurry ? 2.2 : f.phase === 'out' && queued ? 4 : 1, h = dt / 1000; let rest = true; // (a page going home makes haste once the next card has been picked, and so does an opening that a press cuts short)
  for (const k in to) { const q = f.w * haste * (f.stiff[k] || 1), e = Math.exp(-q * h), d0 = S[k] - to[k], c = (V[k] || 0) + q * d0; let d = (d0 + c * h) * e, v = (c - q * (d0 + c * h)) * e; const fine = FINE[k] || .3; if (Math.abs(d) < fine && Math.abs(v) < fine * 40) d = v = 0; else rest = false; S[k] = to[k] + d; V[k] = v; }
  paintFly(); if (rest && fly === f && !(f.phase === 'in' && (f.ready === false || f.wait))) { const done = f.done; f.goal = null; done(); } // (a page is not there until its words are, nor while its case is still awaited)
}
function frame(t) {
  flying = 0; const f = fly; if (!f) return; const dt = Math.max(0, Math.min(34, t - flast)); flast = t;
  if (!cover() || (f.phase !== 'out' && route.game !== f.id)) return drop(); // the page went some other way
  if (f.arrived && !f.done2 && t > f.until) { drop(); root.classList.remove('paging'); window.ground?.(false); return; } // thrown home by a finger, but the address never followed: the page is shown again
  if (f.goal) stepFly(dt); else if (f.phase === 'drag') { if (drag?.dirty) { drag.dirty = false; pull(); } } else { if (f.phase === 'out' && f.card?.isConnected) carry(f); paintFly(); } // (at rest it still follows the page, until the page's own case stands there)
  if (fly === f && (f.goal || f.phase === 'rest' || (f.phase === 'out' && !f.done2))) runFly();
}
// What a finger starts takes its first step at once, so the very next frame drawn already shows it on its way.
function spring(goal, w, done, stiff = {}) { const f = fly; f.goal = goal; f.w = w; f.done = done; f.stiff = stiff; stepFly(16); if (fly === f && f.goal) runFly(); }
const restAt = (f, b) => ({ o: 1, bg: 1, x: 0, y: 0, w: b.w, lid: 0, pc: f.flat ? 0 : 1, ang: f.turn, lift: 0, out: 0, fade: 0, rise: 0 }); // the page as it rests: the case shut in its place, the game beside it

/* ---------- Opening ---------- */
function begin(box, href, byKey) {
  if (fly?.phase === 'out') { queued = { box, href, byKey }; return; } // the last page is still going home: this one opens as soon as it has
  if (fly && fly.phase !== 'rest') return;
  const d = dataOf(box); pending = { id: d.id, box, h: pick(d), byKey }; detail(d.id).catch(() => {}); colorsOf(lookup(d.id));
  if (window.goTo) window.goTo(href); else location.hash = href; pending = null; // (goTo draws the page and asks enter() for the case, all before it returns)
}
function enter(id) {
  const p = pending; pending = null; if (!p || p.id !== id || !kit || gone() || !p.box.isConnected || calm.matches) return false;
  const b = seat(); if (!b) return false; // (the game was not found: its page has no case)
  drop(); const box = p.box, c = spotOf(box), hover = live?.box === box ? live.now : REST; // the card as it is pressed, a little smaller than it rests
  const f = fly = { id, phase: 'in', card: box, item: null, pic: canvasIn(box), flat: !!box.dataset.card, turn: TURNED, sharp: 1.5, hurry: false, B: false, t: 0, all: 0, edge: 0, homes: [], left: false, bare: false, byKey: p.byKey, ready: false, wait: true, blank: !box.classList.contains('real'), keep: wide() };
  // keep: on a wide screen the game's place is half behind its case (see lay). It stays in the case until the lid is down on it, and slides out from behind the case then.
  // ready: the rest of what the page says has arrived and is in its place (see drawGame), so its words can come in with nothing left to move them. They wait for that, but not for long.
  { const go = () => { f.ready = true; }; detail(id).then(go, go); setTimeout(go, LATE); }
  // wait: its case is still being built. The picture of its card waits beside its place on the page, and the case opens there when it has come, however long that took:
  // an opening that was left out whenever the case was not built by the time the picture had got there read as a fault. But it does not wait for ever, nor once a finger is on the page:
  // late: the picture goes to the case's place as it is, and stands there until the page's own case is drawn.
  // blank: the card had no picture yet. Nothing is in the air then until the case is built, and that fades in.
  f.skip = () => { if (fly !== f || !f.wait) return; f.wait = false; if (!f.item) f.late = true; }; setTimeout(f.skip, GIVE);
  { const r = box.getBoundingClientRect(), wide = c.w ? r.width / c.w : .7, right = c.w ? (r.right - c.x) / c.w : .85; f.guess = Math.max(0, Math.min(b.w * wide * 1.03, innerWidth - 8 - b.x - right * b.w)); } // where its tray will be, until the case is built and says so itself
  f.rested = new Promise((ok) => { f.land = ok; }); window.arriving = f.rested; origin = { id, box }; adopt(p.h);
  p.h.item.then((i) => { if (fly !== f) return; f.wait = false; if (!i) { f.bare = true; return; } tuneTo(i, id); f.item = i; f.unit = i.span ? unitOf(i) : 0; if (!f.flat && !f.late && f.phase === 'in' && !f.B) V.lid = IN * .15; }, () => { if (fly === f) { f.bare = true; f.wait = false; } });
  letGo(); sinkTo(cardOf(box), 0); leaveCard(box); root.classList.add('paging'); pageEl.classList.add('flown');
  halt(); Object.assign(S, { o: 0, bg: 0, x: c.x - b.x, y: c.y - b.y, w: c.w, lid: 0, pc: 0, ang: 0, lift: hover.lift || 0, out: hover.out || 0, sc: 0, fade: f.blank ? 1 : 0, rise: RISE });
  const stiff = { bg: 1.6, o: 1.25, rise: .85, x: 1.2, lid: 1.15, ang: 1.4 }; // (the words are seen before they are all the way up, or their rising would not be)
  // It opens flat, like a book. Its lid comes down on the case's own place on the page and its tray beside it: on a phone that is where the game will stay, so nothing is over the words.
  // Then the lid turns over and shuts as the tray slides in under it. The tray goes only as fast as the lid gets out of its way, so the lid's outer edge stays where it lay.
  const goal = (dt) => { const b = seat(), i = f.item, o = f.ready ? 1 : 0, rise = o ? 0 : RISE, rest = { ...restAt(f, b), o, rise }, none = f.blank ? 1 : 0;
    if (f.flat || f.bare || f.late) return i || f.bare || f.late ? rest : { ...rest, ang: 0, fade: none }; // a download card has no lid: it flies to its place and turns, once it is a card that can be turned
    if (!f.B && i) { f.all += dt; if (S.lid > .93) f.t += dt; if (f.hurry || f.t >= BEAT || f.all > 800) { f.B = true; Object.assign(stiff, { y: .95, w: .95, lid: .95, pc: f.keep ? 1.5 : .95, x: 1.5 }); f.edge = Math.max(2, Math.min(b.x + kit.frame(i.front).x * b.w, edgeAt(f, b, part(S.lid), S.x, S.w)) - 4); } }
    if (!f.B) return i ? { o, rise, bg: 1, ...openAt(f, b), lid: room(f, b), pc: 0, ang: 0, lift: 0, out: 0, fade: 0 } : { o, rise, bg: 1, x: f.guess, y: 0, w: b.w, lid: 0, pc: 0, ang: 0, lift: 0, out: 0, fade: none };
    return { ...rest, pc: f.keep && S.lid > .03 ? 0 : rest.pc, x: Math.max(0, f.edge - edgeAt(f, b, part(S.lid), 0, S.w)), ang: TURNED * (1 - part(S.lid / .75)) }; }; // (it turns to face the way it stands on the page as its lid comes down)
  const to = goal(0); for (const k of ['x', 'y', 'w']) V[k] = (to[k] - S[k]) * IN * .5; // let go: it leaves at speed, with no slow start
  spring(goal, IN, landed, stiff); return true;
}
// The case has come to rest on the page. The page's own picture of it is drawn now (see spin), and takes its place.
// (That happens before this frame is shown, as soon as this returns. Only a case that is not built yet leaves the one in the air standing, and then it is drawn as sharp as the page's own will be.)
function landed() { const f = fly; f.phase = 'rest'; f.hurry = false; f.ready = true; halt(); Object.assign(S, restAt(f, seat())); if (f.stood || f.bare) { paintFly(); return settle(); } f.land(); queueMicrotask(() => { if (fly !== f) return; f.sharp = 2; paintFly(); runFly(); }); }
let landedAt = -1e9; // when the last page came to rest: the cards on it are drawn a moment after, not in the same breath
function settle() { const f = fly; if (!f) return; fly = null; landedAt = performance.now(); f.land?.(); wipe(); clearLayer(); pageEl.classList.remove('flown'); root.classList.remove('paging'); big?.live?.(true); } // (the page's own case stands there from now on, and breathes)

/* ---------- Going back ---------- */
// The case that stands on the page leaves it: from here on it is drawn in the air, as it stands and with its game wherever it lies.
function takeOver(id) {
  const me = big, i = me?.item; if (!seat() || !i || !me.box.isConnected || me.box.dataset.id !== id || !kit || gone()) return null;
  const up = me.live?.(false) || 0, b = seat(); // it stops breathing: the case in the air starts as far up as this one was just then, over the same shadow
  const f = fly = { id, phase: 'rest', card: null, item: i, flat: !i.span, turn: me.angle, sharp: 2, hurry: false, stood: true, left: true, unit: i.span ? unitOf(i) : 0, stiff: {}, air: up > 0 ? unitOf(i) * b.w / riseOf(me.box) : 0, // (air: how much of a breath's rise one unit of lift is)
    homes: (me.pieces || []).map((p) => ({ x: p.x, y: p.y, k: p.w / p.piece.w * p.k, rot: p.rot, under: p.node.classList.contains('tuck') })) };
  f.shut = f.homes.length > 0 && f.homes.every((p) => p.under); // all of its game lies half behind it: that slides back in behind it, and the lid has no need to lift
  me.grab = null; me.to = me.angle; me.speed = 0; me.box.classList.remove('held'); halt(); Object.assign(S, restAt(f, b), { sc: pageEl.scrollTop, lift: up / (unitOf(i) * b.w) }); pageEl.classList.add('flown'); root.classList.add('paging'); paintFly(); return f; // (it stops turning where it is)
}
// Going home: the lid lifts to take the game back, then shuts, while the case flies to its card. A card can move meanwhile, and one that is gone leaves the case to fade where it is.
// The list can be scrolled while a case is on its way home. The case is carried along with its card then, and goes on closing only the distance that was left:
// a case that had to chase its card kept trailing behind it for as long as the list ran on.
const carry = (f) => { const c = spotOf(f.card), a = f.at; f.at = { card: f.card, x: c.x, y: c.y }; if (a?.card === f.card) { S.x += c.x - a.x; S.y += c.y - a.y; } return c; };
const wayHome = () => { const f = fly, b = seat(); if (!f.card?.isConnected) { f.card = target(f.id, !route.game); if (f.card) leaveCard(f.card); }
  if (!f.card) return { o: 0, bg: 0, pc: 0, lid: 0, sc: 0, fade: 1, rise: f.sink };
  const c = carry(f), x = c.x - b.x, y = c.y - b.y; if (Math.abs(S.x - x) < 5 && Math.abs(S.y - y) < 5 && Math.abs(S.w - c.w) < 5) f.card.classList.remove('bare'); // nearly there: what lies on the card comes back
  return { o: 0, bg: 0, x: f.item?.span ? Math.max(x, 2 - edgeAt(f, b, part(S.lid), 0, S.w)) : x, y, w: c.w, sc: 0, pc: 0, lid: f.flat || !f.item || f.shut ? 0 : S.pc > .3 ? AJAR : 0, ang: f.home ?? 0, lift: 0, out: 0, fade: 0, rise: f.sink }; };
function sendHome(f, done) {
  const rested = f.phase === 'rest'; f.phase = 'out'; f.done2 = done; f.arrived = false; f.hurry = false; f.wait = false; f.at = null; f.sharp = 1.5; f.home ??= Math.round(S.ang / TAU) * TAU; S.sc = pageEl.scrollTop; V.sc = 0;
  f.sink = Math.max(RISE, S.rise + 24); window.ground?.(true); // the words go down as they go, and the page's ground ends where the list does again
  pageEl.style.pointerEvents = 'none'; root.classList.add('paging'); // the list is in reach again under the leaving page, so the next card can be picked at once
  if (!f.gone) { const gone = new Promise((ok) => { f.gone = ok; }); window.arriving = gone; }
  if (rested) { const to = wayHome(); for (const k of ['x', 'y', 'w']) if (k in to) V[k] = (to[k] - S[k]) * OUT * .35; }
  spring(wayHome, OUT, () => { f.arrived = true; f.until = performance.now() + 1500; if (f.done2) finish(); else runFly(); }, FAST);
}
// Called when the address has gone back to the list under a game's page. Answers a way to end it at once, or nothing when no case can go home.
function leave(id, done) {
  let f = fly;
  if (f && f.id === id && f.phase === 'out') { f.done2 = done; if (f.arrived) finish(); return cut; } // a finger has thrown it home already
  if (f && (f.id !== id || !f.card?.isConnected)) { if (f.id !== id) drop(); f = fly; }
  if (!f) { if (!target(id, true)) return null; f = takeOver(id); if (!f) return null; }
  if (drag) drag = null;
  if (!f.card?.isConnected) { f.card = target(id, true); if (!f.card) { settleNow(f); return null; } }
  leaveCard(f.card); sendHome(f, done); return cut;
}
const settleNow = (f) => { if (fly !== f) return; if (f.stood) settle(); else drop(); };
// The case is home. cut: the page is changing again already, so it is ended where it is, and a card that was waiting to open is forgotten.
const cut = () => finish(true);
function finish(cut) {
  const f = fly; if (!f || f.phase !== 'out') return; fly = null; const c = f.card?.isConnected ? f.card : null;
  if (c) { backOn(c); if (!c.classList.contains('real') && !reuse(c)) again(c); } if (origin?.id === f.id) origin = null;
  clearLayer(); wipe(); pageEl.classList.remove('flown'); f.land?.(); f.gone?.();
  f.done2?.(); // the list is the page again
  if (f.byKey) c?.querySelector('a')?.focus({ preventScroll: true });
  if (queued) { const q = queued; queued = null; if (cut !== true) queueMicrotask(() => { if (!fly && !route.game && q.box.isConnected) begin(q.box, q.href, q.byKey); }); }
}
// Whatever is in the air is let go of at once: the page changed some other way.
function drop() {
  const f = fly; fly = null; drag = null; queued = null; if (origin) { backOn(origin.box); origin = null; } if (!f) return;
  if (f.card) backOn(f.card); f.land?.(); f.gone?.(); wipe(); pageEl.classList.remove('flown'); if (f.phase !== 'out') big?.live?.(true); // (a page that stays has its own case standing on it again)
  const c = document.getElementById('fly'); if (c && !c.hidden && !calm.matches) c.animate([{ opacity: getComputedStyle(c).opacity }, { opacity: 0 }], { duration: 160, easing: 'ease-out' }).finished.catch(() => {}).then(() => { if (!fly) clearLayer(); }); else clearLayer();
  if (f.phase === 'out') f.done2?.();
}
window.pages = { enter, leave, drop };

/* ---------- Pulling the page down puts the game back in its case, under the finger ---------- */
// From the top of the page only, and never from the things on it that are dragged themselves.
const pullable = (t) => !!route.game && !calm.matches && pageEl.scrollTop <= 0 && !!kit && (!fly ? !!big?.item && big.box.isConnected && big.box.dataset.id === route.game : fly.id === route.game && ['in', 'rest', 'back'].includes(fly.phase))
  && !t.closest?.('.loose, .shots, .trailer, .rail, a, button, input, dialog');
function grab(x, y) {
  const id = route.game; let f = fly; const card = f?.card?.isConnected ? f.card : target(id); if (!card) return false;
  if (!f) f = takeOver(id); if (!f) return false; f.card = card; leaveCard(card);
  if (big) { big.grab = null; big.box.classList.remove('held'); }
  f.phase = 'drag'; f.goal = null; f.hurry = false; f.sharp = 1.5; root.classList.add('paging'); drag = { x, y, dx: 0, dy: 0, base: { ...S }, home: Math.round(S.ang / TAU) * TAU, trail: [], finger: [], dirty: false }; return true;
}
// The page follows the finger: the case comes down and shrinks to the size of its card, the lid lifts to take the game back, and the list shows through.
function pull() {
  const f = fly, d = drag; if (!f || !d || f.phase !== 'drag') return; const B = d.base, k = part(Math.max(d.dy, 0) / 240), y = d.dy < 0 ? d.dy * .25 : d.dy, c = spotOf(f.card), b = seat(); if (!b) return;
  Object.assign(S, { x: B.x + d.dx * .5, y: B.y + y, rise: B.rise + y, w: mix(B.w, c.w, smooth(k)), o: B.o * (1 - smooth(k / .7)), bg: B.bg * (1 - .72 * smooth(k)), pc: B.pc * (1 - smooth((k - .06) / .6)), ang: mix(B.ang, d.home, smooth(k / .5)),
    lid: f.flat ? 0 : Math.max(B.lid * (1 - smooth(k / .85)), f.shut ? 0 : AJAR * B.pc * smooth(k / .25) * (1 - smooth((k - .68) / .3))) });
  if (f.item?.span) S.x = Math.max(S.x, 2 - edgeAt(f, b, part(S.lid), 0, S.w));
  d.trail.push({ t: performance.now(), s: { ...S } }); if (d.trail.length > 8) d.trail.shift(); paintFly();
}
const moved = (x, y, t) => { const d = drag; if (!d) return; d.dx = x - d.x; d.dy = y - d.y; d.dirty = true; d.finger.push({ t, x, y }); if (d.finger.length > 8) d.finger.shift(); runFly(); };
// Let go: past 90 px, or with a flick, it goes home. Otherwise it springs back to the page. It keeps the speed the finger gave it.
function release(t) {
  const f = fly, d = drag; drag = null; if (!f || !d || f.phase !== 'drag') return; if (d.dirty) { drag = d; pull(); drag = null; }
  const a = d.trail[0], z = d.trail[d.trail.length - 1], dt = z && a && z.t - a.t > 8 && performance.now() - z.t < 120 ? (z.t - a.t) / 1000 : 0; halt(); if (dt) for (const k in z.s) V[k] = (z.s[k] - a.s[k]) / dt;
  // How fast the finger itself was going, from the touches of its last tenth of a second: a quick flick may have been drawn only once or twice.
  const late = d.finger.filter((p) => t - p.t < 100), p0 = late[0], p1 = late[late.length - 1], ft = p1 && p1.t - p0.t > 8 ? (p1.t - p0.t) / 1000 : 0, vy = ft ? (p1.y - p0.y) / ft : 0;
  if (ft && !dt) { V.y = vy; V.x = (p1.x - p0.x) / ft * .5; }
  if ((d.dy > 90 && vy > -200) || (vy > 700 && d.dy > 24)) { f.home = d.home; sendHome(f, null); window.goBack?.(); return; } // (the address follows, and leave() is told when it has)
  f.phase = 'back'; spring(() => { const b = seat(), rest = restAt(f, b); return { ...rest, x: f.item?.span ? Math.max(0, 2 - edgeAt(f, b, part(S.lid), 0, S.w)) : 0, lid: f.flat || f.shut ? 0 : S.pc < .72 ? AJAR : 0 }; }, IN, landed, { lid: 1.6 });
}

/* ---------- A case sinks a little under a finger ---------- */
// The whole card does, with its name: the case itself is moved by the hype that a hold gives (see hype.js), and the two must not pull at the same thing.
const sunk = new Map(), cardOf = (box) => box.closest('.card') || box; let sinking = 0, slast = 0, pressed = null;
function sinkStep(t) {
  sinking = 0; const h = Math.max(0, Math.min(34, t - slast)) / 1000, q = 30, e = Math.exp(-q * h); slast = t;
  for (const [box, s] of sunk) { if (window.hyping || !box.isConnected) s.to = 0; const d0 = s.k - s.to, c = s.v + q * d0; s.k = s.to + (d0 + c * h) * e; s.v = (c - q * (d0 + c * h)) * e;
    if (!s.to && Math.abs(s.k) < .004 && Math.abs(s.v) < .1) { sunk.delete(box); box.style.scale = ''; } else box.style.scale = (1 - SINK * s.k).toFixed(4); }
  if (sunk.size) sinking = requestAnimationFrame(sinkStep);
}
const sinkTo = (box, to) => { let s = sunk.get(box); if (!s) { if (!to) return; sunk.set(box, s = { k: 0, v: 0, to }); } s.to = to; if (!sinking) { slast = performance.now(); sinking = requestAnimationFrame(sinkStep); } };
const unpress = () => { if (!pressed) return; clearTimeout(pressed.soon); sinkTo(cardOf(pressed.box), 0); pressed = null; };

/* ---------- One gentle turn on hover ---------- */
let live = null, last = 0, awake = false;
const wake = () => { if (!awake) { awake = true; last = performance.now(); requestAnimationFrame(step); } };
function step(t) {
  const dt = Math.max(0, Math.min((t - last) / 1000, .033)), pull = 6.5; last = t; let moving = false;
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
  const mains = [document.getElementById('main'), document.getElementById('page')], main = { addEventListener: (...a) => mains.forEach((m) => m.addEventListener(...a)) }; // the lists, and a game's page
  // A tap on a case opens its game's page with the case itself. (A hold gives hype instead: hype.js takes that click away before it gets here.)
  main.addEventListener('click', (e) => { const a = e.target.closest('.box:not(.flat) a'); if (!a || !kit || calm.matches || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; e.preventDefault(); begin(a.parentElement, a.getAttribute('href'), e.detail === 0); });
  main.addEventListener('pointerdown', (e) => { const a = e.target.closest?.('.box:not(.flat) a'); if (!a || !kit || e.button || !e.isPrimary || calm.matches || (touch && performance.now() - scrolled < 120)) return; // a touch that stops a scroll presses nothing
    const box = a.parentElement; pressed = { box, x: e.clientX, y: e.clientY, soon: 0 }; sinkTo(cardOf(box), 1);
    // its case is built while the finger is still down
    if (e.pointerType !== 'mouse') pressed.soon = setTimeout(() => { if (pressed?.box === box && box.isConnected && kit && (!fly || fly.phase === 'rest')) { pick(dataOf(box)); detail(box.dataset.id).catch(() => {}); colorsOf(lookup(box.dataset.id)); } }, 70); });
  addEventListener('pointermove', (e) => { if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 8) unpress(); }, { passive: true });
  for (const k of ['pointerup', 'pointercancel', 'blur']) addEventListener(k, unpress);
  let soonest; main.addEventListener('pointerover', (e) => { const box = e.target.closest('.box.real'); clearTimeout(soonest); if (box && kit && !calm.matches && !fly && e.pointerType === 'mouse') soonest = setTimeout(() => { if (box.isConnected && !fly) { pick(dataOf(box)); detail(box.dataset.id).catch(() => {}); colorsOf(lookup(box.dataset.id)); } }, 160); });
  // A press on a page that is still opening hurries it.
  pageEl.addEventListener('pointerdown', () => { if (fly?.phase === 'in') { fly.hurry = true; fly.skip?.(); } });
  // Pulling down: a finger decides on its first move, and only a pull that is more down than sideways takes the page. The browser is told at once, or it would scroll instead.
  let touched = null;
  pageEl.addEventListener('touchstart', (e) => { touched = e.touches.length === 1 && pullable(e.target) && target(route.game) ? { id: e.touches[0].identifier, x: e.touches[0].clientX, y: e.touches[0].clientY, on: false } : null; }, { passive: true });
  pageEl.addEventListener('touchmove', (e) => { const t = touched && [...e.touches].find((q) => q.identifier === touched.id); if (!t) return;
    if (!touched.on) { const dx = t.clientX - touched.x, dy = t.clientY - touched.y; if (!(dy > 0 && dy >= Math.abs(dx) && e.cancelable && pageEl.scrollTop <= 0 && grab(touched.x, touched.y))) { touched = null; return; } touched.on = true; }
    if (e.cancelable) e.preventDefault(); moved(t.clientX, t.clientY, e.timeStamp); }, { passive: false });
  for (const k of ['touchend', 'touchcancel']) pageEl.addEventListener(k, (e) => { if (touched?.on) release(e.timeStamp); touched = null; });
  // With a mouse: from the empty part of the page.
  let moused = null;
  pageEl.addEventListener('pointerdown', (e) => { moused = e.pointerType === 'mouse' && !e.button && e.target.matches('#page, .game, .wash, .intro, .intro > div') && pullable(e.target) ? { id: e.pointerId, x: e.clientX, y: e.clientY, on: false } : null; });
  addEventListener('pointermove', (e) => { const m = moused; if (!m || e.pointerId !== m.id) return; const dx = e.clientX - m.x, dy = e.clientY - m.y;
    if (!m.on) { if (Math.hypot(dx, dy) < 6) return; if (!(dy > 0 && dy >= Math.abs(dx) && grab(m.x, m.y))) { moused = null; return; } m.on = true; getSelection()?.removeAllRanges(); }
    moved(e.clientX, e.clientY, e.timeStamp); });
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, (e) => { if (moused && e.pointerId === moused.id) { if (moused.on) release(e.timeStamp); moused = null; } });
  main.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || calm.matches) return; const box = e.target.closest('[data-id].box'); if (!box) return letGo(); const b = box.getBoundingClientRect(); hold(box, (e.clientX - b.left) / b.width - .5); });
  main.addEventListener('pointerleave', letGo);
  main.addEventListener('focusin', (e) => { const box = e.target.closest('[data-id].box'); if (box && !calm.matches && e.target.matches(':focus-visible')) hold(box, 0); });
  main.addEventListener('focusout', letGo);
  { const w = new MutationObserver(scan); mains.forEach((m) => w.observe(m, { childList: true, subtree: true })); } scan();
  // Get the opening animation ready once the page is quiet: the 3D code, and a surface big enough for a case in the air.
  const warm = () => { if (queue.length || busy || document.hidden || performance.now() - scrolled < 1500) return setTimeout(warm, 1500); need().then((ok) => { if (ok && !fly) kit?.fit?.(); }); }; setTimeout(warm, 3000);
  let soon; addEventListener('resize', () => { clearTimeout(soon); soon = setTimeout(() => { if (big?.box.isConnected) big.draw?.(); for (const box of near) { box.classList.remove('real'); if (!reuse(box)) queue.push(box); } work(); }, 200); });
} catch (e) { console.error(e); root.classList.remove('shelf'); }
