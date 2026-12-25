// My page: every list is a row of the same cards as the rest of the site, and it unfolds when you tap its name. Folded, it stands as a shelf of its cases, spines out.
// Also the sheet that says which lists a game is on and which version of it you have, with the case itself in 3D.
// The 3D kit is only fetched, and its scene only made, when that sheet first opens: a list's cards never wait for it.
let T, RoomEnvironment;
const three = async () => { if (!T) [T, { RoomEnvironment }] = await Promise.all([import('three'), import('three/addons/environments/RoomEnvironment.js')]); };

const BG = '#08070B', FONT = '"Instrument Sans",system-ui,sans-serif', FAR = 30;
// Real case sizes, in decimetres. `top` is the coloured block at the head of the spine and `ink` what is printed on it.
const K = {
  PS5: { w: 1.35, h: 1.7, d: .085, shell: '#1449c9', band: .105, paper: '#f3f4f6', ink: '#0b0b0d', mark: 'playstation', logo: 'ps5' },
  PS4: { w: 1.35, h: 1.7, d: .085, shell: '#1546bd', band: .105, paper: '#0f4bbf', ink: '#fff', mark: 'playstation', logo: 'ps4' },
  Xbox: { w: 1.35, h: 1.7, d: .085, shell: '#118f14', band: .085, paper: '#107c10', ink: '#fff', mark: 'xbox', logo: 'series' },
  'Switch 2': { w: 1.04, h: 1.7, d: .068, shell: '#d8000f', band: .095, paper: '#e60012', ink: '#fff', mark: 'switch2', word: '' },
  Switch: { w: 1.04, h: 1.7, d: .066, shell: '#cfd3d9', tab: '#e60012', paper: '#e60012', ink: '#fff', mark: 'nintendoswitch' },
  PC: { w: 1.35, h: 1.9, d: .085, shell: '#15161a', band: .07, paper: '#0c0d10', ink: '#fff', mark: 'windows', word: 'PC' },
};
const TINT = { playstation: '#0b55c9', xbox: '#107c10', windows: '#0a78d0', nintendoswitch: '#e60012', switch2: '#e60012' };

/* ---------- Which versions a game comes in, and which you have ---------- */
const about = (id) => ({ ...lib[id], ...whole(id), lists: lib[id]?.lists || [], own: lib[id]?.own || [] });
function versions(g) {
  const p = (g.platforms || []).filter((x) => iHave(x)), from = p.length ? p : g.platforms || [];
  const l = from.flatMap((x) => x === 'PlayStation' ? (g.ps?.length ? g.ps : ['PS5']) : COMPUTER.includes(x) ? ['PC'] : [x]);
  return Object.keys(K).filter((x) => l.includes(x));
}
// Until you say which one you have, a game comes in your favorite console's case, or in one case for all of them.
function owned(g) {
  const all = versions(g), said = (g.own || []).filter((x) => K[x]); if (said.length) return said;
  const fave = setup.prefer === 'PlayStation' ? ['PS5', 'PS4'] : COMPUTER.includes(setup.prefer) ? ['PC'] : [setup.prefer], one = fave.find((x) => all.includes(x));
  return one ? [one] : all.length ? all : ['PC'];
}
const vName = (v) => v === 'Xbox' ? 'Series X|S' : v; // versions go by the console's model
const rowsOf = () => [{ id: 'all', name: 'My library' }, ...(setup.lists || [])];
const known = (id) => (setup.lists || []).some((l) => l.id === id);

/* ---------- Pictures ---------- */
const load = (u) => u ? new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = u; }) : Promise.resolve(null);
const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d', { willReadFrequently: false }), w, h); return c; };
let symbols, tints = {};
const mark = async (id, color) => {
  symbols ||= fetch('./logos.svg').then((r) => r.text()).then((t) => Object.fromEntries([...new DOMParser().parseFromString(t, 'image/svg+xml').querySelectorAll('symbol')].map((s) => [s.id, [s.getAttribute('viewBox'), s.innerHTML]])));
  const [box, inner] = (await symbols)[id], [, , w, h] = box.split(' ');
  return tints[id + color] ||= load('data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${w * 5}" height="${h * 5}" fill="${color}" color="${color}">${inner}</svg>`));
};
// A title logo as one long line, for a spine. Empty edges go, stacked lines are set side by side, and dark logos turn white.
export function oneLine(img) {
  const q = Math.min(1, 900 / img.naturalWidth), w = Math.round(img.naturalWidth * q), h = Math.round(img.naturalHeight * q), src = paint(w, h, (x) => x.drawImage(img, 0, 0, w, h));
  const x = src.getContext('2d'), d = x.getImageData(0, 0, w, h), p = d.data, rows = new Array(h).fill(0); let light = 0, n = 0;
  for (let i = 0; i < w * h; i++) if (p[i * 4 + 3] > 90) { rows[i / w | 0]++; light += p[i * 4] * .3 + p[i * 4 + 1] * .59 + p[i * 4 + 2] * .11; n++; }
  if (!n || n > w * h * .92) return null; // empty, or a plain rectangle
  if (light / n < 135) { for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255; x.putImageData(d, 0, 0); }
  const span = (a, b) => { let l = w, r = 0; for (let y = a; y < b; y++) for (let i = 0; i < w; i++) if (p[(y * w + i) * 4 + 3] > 90) { if (i < l) l = i; if (i > r) r = i; } return { y: a, h: b - a, x: l, w: r - l + 1 }; };
  const a = rows.findIndex(Boolean), z = h - [...rows].reverse().findIndex(Boolean), full = span(a, z);
  let lines = [full];
  if (full.w / full.h < 4.2) {
    const cut = [], thin = Math.max(w * .006, Math.max(...rows) * .07); let from = -1;
    for (let y = a; y <= z; y++) { const on = y < z && rows[y] > thin; if (on && from < 0) from = y; if (!on && from >= 0) { cut.push([from, y]); from = -1; } }
    const joined = cut.reduce((l, c) => { const e = l.at(-1); if (e && c[0] - e[1] < full.h * .012) e[1] = c[1]; else l.push([...c]); return l; }, []).map((c) => span(...c)), top = Math.max(...joined.map((c) => c.h));
    const real = joined.filter((c) => c.h > top * .16 && c.w > c.h * .8); // rules and specks are left out
    if (real.length > 1 && real.length < 5) lines = real;
  }
  const H = 120, top = Math.max(...lines.map((l) => l.h)), size = lines.map((l) => { const s = Math.min(H / l.h, H / top * 1.9); return [l.w * s, l.h * s]; }), gap = H * .34, W = size.reduce((s, l) => s + l[0], 0) + gap * (lines.length - 1);
  if (W / H < 2.4) return null; // too square to read along a spine, so the plain name is used
  return paint(Math.ceil(W), H, (c) => { let at = 0; c.imageSmoothingQuality = 'high'; lines.forEach((l, i) => { c.drawImage(src, l.x, l.y, l.w, l.h, at, (H - size[i][1]) / 2, ...size[i]); at += size[i][0] + gap; }); });
}
const hue = (img) => { const c = paint(8, 8, (x) => x.drawImage(img, 0, 0, 8, 8)).getContext('2d').getImageData(0, 0, 8, 8).data; let r = 0, g = 0, b = 0, n = 0; for (let i = 0; i < 256; i += 4) { const w = Math.max(c[i], c[i + 1], c[i + 2]) - Math.min(c[i], c[i + 1], c[i + 2]) + 6; r += c[i] * w; g += c[i + 1] * w; b += c[i + 2] * w; n += w; } return [r / n, g / n, b / n].map(Math.round); };
const fit = (x, t, w, z, min) => { do x.font = `600 ${z}px ${FONT}`; while (x.measureText(t).width > w && --z > min); if (x.measureText(t).width > w) { while (t && x.measureText(t + '…').width > w) t = t.slice(0, -1); t = t.trim() + '…'; } return t; };

/* ---------- One case ---------- */
const texture = (c) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const rounded = (w, h, r) => { const s = new T.Shape(), a = w / 2; s.moveTo(-a + r, 0); s.lineTo(a - r, 0); s.quadraticCurveTo(a, 0, a, r); s.lineTo(a, h - r); s.quadraticCurveTo(a, h, a - r, h); s.lineTo(-a + r, h); s.quadraticCurveTo(-a, h, -a, h - r); s.lineTo(-a, r); s.quadraticCurveTo(-a, 0, -a + r, 0); return s; };
const GLOSS = { roughness: .62, clearcoat: .12, clearcoatRoughness: .3, envMapIntensity: .45, specularIntensity: .5 };
const shapes = {}, shells = {};
export const models = new Map(); // the same case on two lists is only drawn once
function shape(k) {
  return shapes[[k.w, k.h.toFixed(2), k.d]] ||= (() => {
    const front = new T.ShapeGeometry(rounded(k.w - .026, k.h - .026, .032), 6), uv = front.attributes.uv, at = front.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (at.getX(i) + (k.w - .026) / 2) / (k.w - .026), at.getY(i) / (k.h - .026));
    return { body: new T.ExtrudeGeometry(rounded(k.w - .016, k.h - .016, .045), { depth: k.d - .02, bevelEnabled: true, bevelSize: .008, bevelThickness: .01, bevelSegments: 2, curveSegments: 6 }).translate(0, .008, -k.d / 2 + .01), front, spine: new T.PlaneGeometry(k.d - .014, k.h - .05) };
  })();
}
function drawFront(k, img, own, ms, one, word) {
  const W = 512, H = Math.round(W * (k.h - .026) / (k.w - .026)), b = Math.round(H * (k.band || 0));
  return paint(W, H, (x) => {
    const q = Math.max(W / img.width, (H - b) / img.height), w = img.width * q, h = Math.max(H - b, img.height * q * .92); x.imageSmoothingQuality = 'high'; x.drawImage(img, (W - w) / 2, b + (H - b - h) * .22, w, h); x.textBaseline = 'middle';
    if (b) { x.fillStyle = k.paper; x.fillRect(0, 0, W, b); const z = b * .62, l = z * one.width / one.height; x.drawImage(one, 22, (b - z) / 2, l, z); if (word) x.drawImage(word, 36 + l, (b - z) / 2, z * word.width / word.height, z); else if (k.word) { x.fillStyle = k.ink; x.font = `700 ${b * .52}px ${FONT}`; x.fillText(k.word, 34 + l, b * .54); } }
    if (k.tab) { x.fillStyle = k.tab; x.fillRect(0, 0, 122, 118); const l = 76 * one.width / one.height; x.drawImage(one, (122 - l) / 2, 21, l, 76); }
    if (own.length > 1) { let l = 20; ms.forEach(([id, m]) => { const w = 38 * m.width / m.height, p = Math.max(66, w + 26); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 7; x.shadowOffsetY = 3; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(l - 4, H - 134, p + 8, 74, 24); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = TINT[id]; x.beginPath(); x.roundRect(l, H - 130, p, 66, 21); x.fill(); x.drawImage(m, l + (p - w) / 2, H - 116, w, 38); l += p + 12; }); }
  });
}
// Like a printed sleeve: the platform's block at the head, then the game's own art wrapping round with its title logo on it.
function drawSpine(k, g, ms, tone, back, logo) {
  const W = 96, H = Math.round(W * (k.h - .05) / (k.d - .014)), head = 34 + ms.length * 66;
  return paint(W, H, (x) => {
    x.imageSmoothingQuality = 'high'; const [r, gr, b] = tone, dark = (n, a = 1) => `rgba(${r * n | 0},${gr * n | 0},${b * n | 0},${a})`;
    x.fillStyle = dark(.5); x.fillRect(0, head, W, H - head);
    if (back) { const q = (H - head) / back.height * 1.02; x.drawImage(back, (W - back.width * q) / 2, head, back.width * q, back.height * q); }
    const veil = x.createLinearGradient(0, head, 0, H); veil.addColorStop(0, dark(.22, .9)); veil.addColorStop(.62, dark(.22, .72)); veil.addColorStop(1, dark(.22, .1)); x.fillStyle = veil; x.fillRect(0, head, W, H - head);
    x.fillStyle = k.paper; x.fillRect(0, 0, W, head);
    ms.forEach(([, m], i) => { const z = Math.min(50, 60 * m.height / m.width), w = z * m.width / m.height; x.drawImage(m, (W - w) / 2, 25 + i * 66 + (50 - z) / 2, w, z); });
    const room = (H - head) * .72; x.translate(W / 2, head + 46); x.rotate(Math.PI / 2); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 6;
    if (logo) { const z = Math.min(62 / logo.height, room / logo.width); x.drawImage(logo, 0, -logo.height * z / 2, logo.width * z, logo.height * z); }
    else { x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(fit(x, g.title, room, 48, 34), 0, 3); }
  });
}
const keyOf = (g) => [g.id, owned(g).join()].join('|');
function model(g) {
  const key = keyOf(g); let m = models.get(key);
  if (!m) {
    m = { users: 0, ready: null }; models.set(key, m);
    m.ready = (async () => {
      const own = owned(g), many = own.length > 1, [cover, hero, title] = await Promise.all([load(g.poster).then((i) => i || load(g.wide)), load(g.hero), load(g.logo)]);
      const img = cover || paint(300, 450, (x) => { x.fillStyle = '#2A2533'; x.fillRect(0, 0, 300, 450); x.fillStyle = '#fff'; x.textAlign = 'center'; x.fillText(fit(x, g.title, 260, 30, 16), 150, 220); });
      const k = many ? { w: 1.35, h: Math.min(2, Math.max(1.6, 1.35 * img.height / img.width)), d: .085, shell: '#6d727d', paper: '#20232b', ink: '#fff' } : K[own[0]], ids = [...new Set(own.map((o) => K[o].mark))];
      const side = await Promise.all(ids.map(async (i) => [i, await mark(i, k.ink)])), pills = many ? await Promise.all(ids.map(async (i) => [i, await mark(i, '#fff')])) : [], word = k.logo ? await mark(k.logo, k.ink) : null, tone = hue(img);
      let logo = null; try { logo = title && oneLine(title); } catch { /* the plain name is used */ }
      const s = shape(k), mats = [new T.MeshPhysicalMaterial({ map: texture(drawFront(k, img, own, pills, side[0][1], word)), ...GLOSS }), new T.MeshPhysicalMaterial({ map: texture(drawSpine(k, g, side, tone, hero, logo)), ...GLOSS })];
      shells[k.shell] ||= new T.MeshPhysicalMaterial({ color: k.shell, roughness: .32, clearcoat: .6, clearcoatRoughness: .3, envMapIntensity: .55 });
      Object.assign(m, { k, s, mats, tone });
      return m;
    })();
  }
  m.users++; return m;
}
function drop(m) { if (m && !--m.users) { for (const [k, v] of models) if (v === m) models.delete(k); m.ready.then(() => m.mats.forEach((x) => { x.map.dispose(); x.dispose(); })); } }
function build(m) {
  const g = new T.Group(), add = (geo, mat, x, y, z, turn) => { const o = new T.Mesh(geo, mat); o.position.set(x, y, z); if (turn) o.rotation.y = turn; o.receiveShadow = true; g.add(o); return o; };
  add(m.s.body, shells[m.k.shell], 0, 0, 0).castShadow = true; add(m.s.front, m.mats[0], 0, .013, m.k.d / 2 + .003); add(m.s.spine, m.mats[1], -m.k.w / 2 - .003, m.k.h / 2, 0, -Math.PI / 2);
  return g;
}

/* ---------- The one scene ---------- */
let R, scene, cam, sun, veilMap;
function stage() {
  if (R) return;
  R = new T.WebGLRenderer({ antialias: true, alpha: true }); R.setClearColor(BG, 1); R.toneMapping = T.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.setPixelRatio(1); R.setScissorTest(true);
  R.domElement.addEventListener('webglcontextrestored', () => { rows.forEach((r) => { r.shelf.snap = true; go(r.shelf); }); go(peek); });
  addEventListener('pagehide', (e) => { if (!e.persisted) { R.dispose(); R.forceContextLoss(); } });
  scene = new T.Scene(); const pm = new T.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture; scene.environmentIntensity = .8;
  cam = new T.PerspectiveCamera(17, 1, 1, 60); sun = new T.DirectionalLight('#fff3e2', 2.3); sun.castShadow = true; sun.shadow.mapSize.set(touch ? 1024 : 2048, 1024); sun.shadow.bias = -.0004; sun.shadow.normalBias = .015; sun.shadow.radius = 5; scene.add(sun, sun.target);
  veilMap = texture(paint(4, 128, (x) => { const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(8,7,11,.92)'); g.addColorStop(.88, 'rgba(8,7,11,1)'); x.fillStyle = g; x.fillRect(0, 0, 4, 128); }));
}
// Draws one group into one canvas. The renderer is as big as the largest canvas, so its size rarely changes.
function shoot(group, canvas, wide, high, u) {
  const q = Math.min(devicePixelRatio, 2), w = Math.round(wide * q), h = Math.round(high * q), W = wide / u, H = high / u;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const have = R.domElement; if (have.width < w || have.height < h) R.setSize(Math.max(have.width, w), Math.max(have.height, h), false);
  R.setViewport(0, 0, w, h); R.setScissor(0, 0, w, h);
  cam.aspect = W / H; cam.fov = 2 * Math.atan(H / 2 / FAR) * 180 / Math.PI; cam.position.set(W / 2, -H / 2, FAR); cam.updateProjectionMatrix();
  sun.position.set(W / 2 - 2.6, 4.5, 8); sun.target.position.set(W / 2, -H / 2, 0); Object.assign(sun.shadow.camera, { left: -W / 2 - 1, right: W / 2 + 1, top: 2.4, bottom: -2.4, near: 1, far: 20 }); sun.shadow.camera.updateProjectionMatrix();
  scene.children.forEach((c) => { if (c.isGroup) c.visible = c === group; });
  R.render(scene, cam); const x = canvas.getContext('2d'); x.clearRect(0, 0, w, h); x.drawImage(have, 0, have.height - h, w, h, 0, 0, w, h);
}

/* ---------- Moving things ---------- */
const busy = new Set(); let raf = 0, last = 0;
const go = (x) => { if (!x) return; busy.add(x); if (!raf) { last = performance.now() - 16; raf = requestAnimationFrame(frame); } };
function frame(t) {
  raf = 0; const e = calm.matches ? 1 : 1 - Math.exp(-11 * Math.min(.05, (t - last) / 1000 || .016)); last = t;
  for (const x of [...busy]) { busy.delete(x); if (x.step(e)) busy.add(x); }
  if (busy.size) raf = requestAnimationFrame(frame);
}
// Moves o[key] towards `to` and says whether it is still on its way.
const ease = (o, key, to, e, near = .002) => { const d = to - o[key]; if (Math.abs(d) < near) { o[key] = to; return false; } o[key] += d * e; return true; };

/* ---------- A row: a list's name, and under it the same cards as everywhere else on the site ---------- */
let open = new Set(['all']); try { const v = localStorage.getItem('game-tracker-open'); if (v != null) open = new Set(v.split(',').filter(Boolean)); } catch { /* storage is off */ }
const keepOpen = () => { try { localStorage.setItem('game-tracker-open', [...open].join()); } catch { /* storage is off */ } };
const root = el('section', { id: 'lists', 'aria-label': 'Your lists' }), rows = new Map();
// Everything in your preferences that changes how a card looks. When it changes, the cards are made again.
const looks = () => [setup.titles, setup.dates, setup.news, setup.badges, setup.consoles, setup.ps, setup.prefer, setup.services].join('|');
// Cards slide to their new places instead of jumping there.
function slide(rail, act) {
  if (calm.matches || !rail.isConnected) return act();
  const was = new Map([...rail.children].map((n) => [n, n.getBoundingClientRect().left])); act();
  for (const n of rail.children) { const a = was.get(n), d = a == null ? 0 : a - n.getBoundingClientRect().left; if (Math.abs(d) > 1) n.animate([{ transform: `translateX(${d}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
}
// Whatever changes inside, the box grows or shrinks to fit instead of jumping.
const grow = (box, act) => { if (calm.matches || !box.isConnected) return act(); const a = box.offsetHeight; act(); const b = box.offsetHeight; if (a !== b) glide(box, { height: a + 'px' }, { height: b + 'px' }, 300); };

/* ---------- A folded list: its cases stand turned on a shelf, spines out ---------- */
const TOP = .1, UNDER = .3, STEP = .3, SMALL = .66, TURN = .95, TALL = 2;
const seen = new IntersectionObserver((l) => l.forEach((x) => { const r = rows.get(x.target.dataset.list); if (r) { r.shelf.near = x.isIntersecting; if (r.shelf.near) r.shelf.show(); } }), { rootMargin: '300px 0px' });
const sized = new ResizeObserver(() => rows.forEach((r) => r.shelf.fit()));
class Shelf {
  constructor(row) {
    this.row = row; this.cases = []; this.games = []; this.w = 0; this.shown = false; this.near = false; this.drawn = '';
    this.canvas = el('canvas'); this.node = el('div', { class: 'ls-shelf', 'aria-hidden': 'true', onclick: () => toggle(row.id) }, this.canvas);
    seen.observe(row.node); sized.observe(this.node);
  }
  // The shelf is as tall as the tallest case there is, so it never changes height as its pictures arrive.
  measure() {
    const w = this.node.clientWidth; if (!w) return false;
    this.w = w; this.u = Math.min(128, Math.max(100, w / 3.72)); this.W = w / this.u; this.M = (this.row.head.getBoundingClientRect().left - this.node.getBoundingClientRect().left) / this.u;
    this.H = Math.round((TOP + TALL * SMALL + UNDER) * this.u); this.node.style.height = this.H + 'px'; return true;
  }
  fit() { const w = this.node.clientWidth; if (!w || w === this.w) return; if (!this.w) return this.show(); this.measure(); this.lay(); this.fill(); this.snap = true; go(this); }
  sig() { return this.w + '|' + this.games.filter((c) => this.wanted(c, 0)).map((c) => keyOf(c.g)).join(); }
  // A picture of games that have since changed is not shown again: the new one fades in when it is ready.
  stale() { if (this.w && this.lay() !== false && this.drawn !== this.sig()) this.node.classList.remove('ready'); }
  // Which games stand here, in order. Cases that left shrink away, new ones grow in, and the rest slide to their new places.
  set(games) {
    const old = new Map(this.cases.filter((c) => !c.gone).map((c) => [c.id, c])), now = games.map((g) => { const c = old.get(g.id); old.delete(g.id); if (c) { c.g = g; return c; } return { id: g.id, g, z: null, in: this.shown ? 0 : 1 }; });
    old.forEach((c) => { c.gone = true; }); this.cases = [...now, ...this.cases.filter((c) => c.gone && c.body)]; this.games = now;
    if (!this.row.on) { if (this.group) { this.lay(); this.fill(); go(this); } else this.show(); }
  }
  size(c) { const own = owned(c.g); return c.m?.k && c.key === keyOf(c.g) ? c.m.k : own.length > 1 ? { w: 1.35, h: 2 } : K[own[0]]; }
  lay() { if (!this.w) return false; this.games.forEach((c, i) => { c.toZ = this.M + .3 + i * STEP; c.z ??= c.toZ; }); }
  wanted(c, room) { return c.toZ - .4 < this.W + room; }
  async show() {
    if (this.row.on || !this.measure() || !this.near || !this.games.length) return;
    await three(); stage(); if (this.row.on) return;
    if (!this.group) { this.group = new T.Group(); scene.add(this.group); this.veil = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: veilMap, transparent: true, toneMapped: false })); this.veil.renderOrder = 3; this.group.add(this.veil); }
    this.lay(); this.fill(); go(this);
  }
  // Cases are made for as many games as fit across the shelf, and let go when the list opens or the page is left.
  async fill() {
    if (!this.w || !this.near || !this.group || this.row.on) return;
    this.games.forEach((c) => { if (c.m && !this.wanted(c, 6)) this.strip(c); });
    const jobs = this.games.filter((c) => this.wanted(c, .5) && c.key !== keyOf(c.g)).map(async (c) => {
      const key = c.key = keyOf(c.g), m = model(c.g); try { await m.ready; } catch { drop(m); return; }
      if (c.key !== key || c.gone) return drop(m);
      c.morph ||= new T.Vector3(1, 1, 1); const was = c.m; if (was) { c.morph.multiply(new T.Vector3(was.k.w / m.k.w, was.k.h / m.k.h, was.k.d / m.k.d)); this.bare(c); } else if (!this.shown) c.in = 1;
      c.m = m; c.body = build(m); this.group.add(c.body);
      c.twin = build(m); c.twin.children.forEach((o) => { o.castShadow = false; }); c.twin.matrixAutoUpdate = false; this.group.add(c.twin);
      if (this.shown) go(this);
    });
    if (!jobs.length) return; await Promise.all(jobs); if (this.row.on) return;
    if (!this.shown) { this.shown = true; this.lay(); this.games.forEach((c) => { c.z = c.toZ; }); this.snap = true; this.step(1); this.node.classList.add('ready'); }
    go(this);
  }
  bare(c) { if (!c.body) return; this.group.remove(c.body, c.twin); drop(c.m); c.body = c.twin = c.m = null; }
  strip(c) { this.bare(c); c.key = null; }
  rest() { this.cases.forEach((c) => this.strip(c)); this.cases = this.cases.filter((c) => !c.gone); this.shown = false; } // the last picture stays on the canvas
  step(e) {
    if (!this.w || !this.shown || this.row.on) return false; if (this.snap) { e = 1; this.snap = false; }
    const px = .5 / this.u, floor = -(TOP + TALL * SMALL), mid = -this.H / this.u / 2; let more = false;
    // The veil stands in front, so it is placed to line up with the floor from where you look.
    this.veil.position.set(this.W / 2, mid + (floor - .012 - mid) * (1 - .9 / FAR) - .17, .9); this.veil.scale.set(this.W + 4, .34, 1);
    for (const c of [...this.cases]) {
      if (!c.gone) more = ease(c, 'z', c.toZ, e, px) || more;
      if (!c.body) continue;
      more = ease(c, 'in', c.gone ? 0 : 1, e, .004) || more; for (const a of ['x', 'y', 'z']) more = ease(c.morph, a, 1, e) || more;
      if (c.gone && !c.in) { this.strip(c); this.cases.splice(this.cases.indexOf(c), 1); continue; }
      c.body.visible = c.twin.visible = c.z > -2 && c.z < this.W + 2;
      c.body.position.set(c.z, floor, 0); c.body.rotation.y = TURN; c.body.scale.copy(c.morph).multiplyScalar(SMALL * Math.max(.001, c.in)); c.body.updateMatrix(); c.body.updateMatrixWorld();
      c.twin.matrix.makeScale(1, -1, 1).setPosition(0, 2 * floor - .03, 0).multiply(c.body.matrix); c.twin.matrixWorldNeedsUpdate = true;
    }
    if (this.near) { shoot(this.group, this.canvas, this.w, this.H, this.u); this.drawn = this.sig(); }
    return more;
  }
  end() { this.rest(); if (this.group) { scene.remove(this.group); this.veil.geometry.dispose(); this.veil.material.dispose(); } seen.unobserve(this.row.node); sized.unobserve(this.node); }
}

class Row {
  constructor(l) {
    this.id = l.id; this.name = l.name; this.games = []; this.on = open.has(l.id); this.gen = 0; this.filled = false;
    this.count = el('small'); this.label = el('span', {}, l.name);
    this.head = el('button', { class: 'ls-name', 'aria-expanded': String(this.on), onclick: () => toggle(this.id) }, this.label, arrow(), this.count);
    this.more = el('button', { class: 'ls-more', 'aria-label': 'Options for ' + l.name, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => rowMenu(e.currentTarget, this) }, dots());
    this.rail = el('div', { class: 'rail', 'data-id': 'list-' + l.id });
    this.note = el('p', { class: 'ls-note' }, l.id === 'all' ? 'Quiet in here. Fix that: tap the plus on any game.' : 'Nothing here yet. Tap the tick on a game to add it.');
    this.view = el('div', { class: 'ls-view' }, this.rail, this.note); this.view.hidden = !this.on;
    this.node = el('div', { class: 'ls-row none', 'data-list': l.id }); this.shelf = new Shelf(this); this.shelf.node.hidden = this.on;
    this.fold = el('div', { class: 'ls-fold' }, this.view, this.shelf.node); this.node.append(el('div', { class: 'ls-head' }, el('h2', {}, this.head), this.more), this.fold);
  }
  // Which games are on this list, in order.
  set(games) {
    this.games = games; this.count.textContent = games.length || '';
    // A folded list has no cards to say it is empty, so its shelf comes and goes here, and the row's height follows.
    if (!this.on) { const none = !games.length; if (none !== this.node.classList.contains('none')) grow(this.fold, () => this.node.classList.toggle('none', none)); }
    this.shelf.set(games); return this.fill();
  }
  // Cards that left fade away, the rest slide together, and new ones fade in. The row's height follows.
  async fill() {
    if (!this.on) return;
    const gen = ++this.gen, rail = this.rail, live = this.filled && rail.isConnected && !calm.matches, stamp = looks(), show = this.games.slice(0, this.id === 'all' && touch ? 16 : Infinity), fresh = [];
    const old = new Map([...rail.children].filter((n) => n.dataset.game && !n.leaving).map((n) => [n.dataset.game, n]));
    const want = show.map((g) => { const sig = g.own.join() + '|' + stamp, n = old.get(g.id); old.delete(g.id); if (n?.dataset.sig === sig) return n; const c = card(g, 'mine'); c.dataset.game = g.id; c.dataset.sig = sig; if (n) n.replaceWith(c); else fresh.push(c); return c; });
    const gone = [...old.values()]; gone.forEach((n) => { n.leaving = true; n.inert = true; });
    // Only a card you can see is worth waiting for while it fades: one pushed off the far end just goes.
    const box = live && gone.length ? rail.getBoundingClientRect() : null, fade = !box ? [] : gone.filter((n) => { const r = n.getBoundingClientRect(); return r.right > Math.max(0, box.left) && r.left < Math.min(innerWidth, box.right) && r.bottom > 0 && r.top < innerHeight; });
    if (fade.length) await Promise.all(fade.map((n) => n.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.92)' }], { duration: 180, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {})));
    const act = () => {
      gone.forEach((n) => n.remove()); if (gen !== this.gen) return;
      let ref = rail.firstChild; for (const n of want) { while (ref?.leaving) ref = ref.nextSibling; if (ref === n) ref = ref.nextSibling; else rail.insertBefore(n, ref); }
      if (this.games.length > show.length) { this.tail ||= el('a', { class: 'rest', href: '#/list/mine' }); this.tail.replaceChildren('See all ' + this.games.length, arrow()); rail.append(this.tail); } else this.tail?.remove();
      const none = !this.games.length; if (live && none && !this.node.classList.contains('none')) this.note.animate([{ opacity: 0 }, { opacity: 1 }], 260); this.node.classList.toggle('none', none);
    };
    if (!live) act(); else { grow(this.view, () => slide(rail, act)); if (gen === this.gen) fresh.forEach((n) => n.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' })); }
    this.filled = true;
  }
  // The cards are let go while the list is closed or the page is away, and made again when they are wanted.
  clear() { this.gen++; this.rail.replaceChildren(); this.filled = false; }
}
// Folding and unfolding: the cards and the shelf trade places, and the row's height glides from one to the other.
function toggle(id) {
  const r = rows.get(id); if (!r) return; r.on = !r.on; if (r.on) open.add(id); else open.delete(id); keepOpen(); r.head.setAttribute('aria-expanded', String(r.on));
  const f = r.fold, v = r.view, s = r.shelf.node, a = f.offsetHeight, into = r.on ? v : s, out = r.on ? s : v, at = (n) => n.hidden ? 0 : +getComputedStyle(n).opacity, was = [at(into), at(out)]; [f, v, s].forEach((n) => n.getAnimations().forEach((x) => x.cancel()));
  if (!r.on) r.shelf.stale(); into.hidden = false; into.inert = false; out.inert = true; if (r.on) r.fill(); else { r.node.classList.toggle('none', !r.games.length); r.shelf.show(); }
  out.hidden = true; const b = f.offsetHeight; out.hidden = false;
  const done = (fade) => { if ((r.on ? v : s) !== into) return; out.hidden = true; fade?.cancel(); if (r.on) r.shelf.rest(); else r.clear(); };
  if (calm.matches) return done();
  glide(f, { height: a + 'px' }, { height: b + 'px' }, 340); into.animate([{ opacity: was[0] }, { opacity: 1 }], { duration: 300, easing: 'ease-out' });
  const fade = out.animate([{ opacity: was[1] }, { opacity: 0 }], { duration: 220, easing: 'ease-in', fill: 'forwards' }); fade.finished.then(() => done(fade), () => {});
}

/* ---------- The page ---------- */
const glide = (n, from, to, ms = 280) => calm.matches ? Promise.resolve() : (n.style.overflow = 'hidden', n.animate([from, to], { duration: ms, easing: 'cubic-bezier(.2,.8,.2,1)' }).finished.catch(() => {}).then(() => { n.style.overflow = ''; }));
const enter = (n) => glide(n, { height: 0, opacity: 0, marginTop: 0 }, { height: n.offsetHeight + 'px', opacity: 1 });
const exit = async (n) => { if (!n.isConnected) return n.remove(); const h = n.offsetHeight; n.inert = true; await glide(n, { height: h + 'px', opacity: 1 }, { height: 0, opacity: 0, marginTop: 0 }, 240); n.remove(); };
// What is coming next stands first, then games without a date, then what is already out, newest first.
const when = (g) => !g.date ? 1 : left(g) >= 0 ? 0 : 2, byDate = (a, b) => when(a) - when(b) || (when(a) === 2 ? b.date.localeCompare(a.date) : (a.date || '').localeCompare(b.date || '')) || a.title.localeCompare(b.title);
let made = null;
function update() {
  if (!raw) return;
  // The same game as on the other pages where it is listed today, and otherwise as it was when you saved it.
  const here = root.isConnected, live = new Map([...data.popular, ...data.released, ...data.trending, ...data.upcoming, ...data.sale].map((g) => [g.id, g]));
  const all = data.saved.map((g) => ({ ...(live.get(g.id) || g), lists: lib[g.id]?.lists || [], own: (lib[g.id]?.own || []).filter((x) => K[x]) })).sort(byDate), want = rowsOf();
  for (const [id, r] of rows) if (!want.some((l) => l.id === id)) { rows.delete(id); r.shelf.end(); if (open.delete(id)) keepOpen(); if (here) exit(r.node); else r.node.remove(); }
  want.forEach((l, i) => {
    let r = rows.get(l.id); const fresh = !r; if (fresh) { if (made && !open.has(l.id)) { open.add(l.id); keepOpen(); } r = new Row(l); rows.set(l.id, r); } // a list you just made starts open
    if (r.name !== l.name) { r.name = l.name; r.label.textContent = l.name; r.more.setAttribute('aria-label', 'Options for ' + l.name); if (!calm.matches) r.label.animate([{ opacity: 0 }, {}], 260); }
    const before = want.slice(0, i).map((x) => rows.get(x.id).node).at(-1); if (fresh) { if (before) before.after(r.node); else root.prepend(r.node); }
    r.set(all.filter((g) => l.id === 'all' || g.lists.includes(l.id)));
    if (fresh && here && made) enter(r.node);
  });
  if (!made) { made = maker(); root.append(made); }
}
let quiet = 0;
function node() { clearTimeout(quiet); update(); return root; }
// Once you have left the page for a while, its cards are let go. Their pictures are kept, so coming back is quick.
addEventListener('hashchange', () => { clearTimeout(quiet); quiet = setTimeout(() => { if (!root.isConnected) rows.forEach((r) => { r.clear(); r.shelf.rest(); }); }, 8000); });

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
  const menu = el('div', { class: 'menu', popover: 'auto', role: 'menu', 'aria-label': 'Options for ' + r.name }, ...(r.id === 'all' ? [pick('M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z', 'See all with dates', () => { location.hash = '#/list/mine'; })] : [
    pick('M4 20h4L19 9l-4-4L4 16zM13.500 6.500l4 4', 'Rename', () => { const head = r.node.firstChild, back = () => { f.replaceWith(head); r.head.focus({ preventScroll: true }); }, f = named(r.name, 'List name', 'Save', async (name) => { await change((s) => ({ lists: s.lists.map((l) => l.id === r.id ? { ...l, name } : l) }), null, true); back(); update(); }, back); head.replaceWith(f); if (!calm.matches) f.animate([{ opacity: 0 }, {}], 200); f.elements[0].select(); }),
    pick('M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', 'Delete list', async () => { const at = setup.lists.findIndex((l) => l.id === r.id), l = setup.lists[at]; await change((s) => ({ lists: s.lists.filter((x) => x.id !== r.id) }), null, true); update(); if (!known(r.id)) toast('Deleted ' + l.name + '. Its games stay in My library.', async () => { await change((s) => ({ lists: [...s.lists.slice(0, at), l, ...s.lists.slice(at)] }), null, true); update(); }); })]));
  popUp(menu, from);
}

/* ---------- The sheet: which lists, which version ---------- */
// The case itself, big. Drag it to turn it round.
let peek = null;
class Peek {
  constructor(canvas) { this.canvas = canvas; this.group = new T.Group(); scene.add(this.group); this.turn = 1.3; this.to = .78; this.rise = 0; this.morph = new T.Vector3(1, 1, 1);
    let grab = null; canvas.onpointerdown = (e) => { grab = [e.clientX, this.to]; canvas.setPointerCapture(e.pointerId); }; canvas.onpointermove = (e) => { if (grab) { this.to = Math.max(-.7, Math.min(1.5, grab[1] + (e.clientX - grab[0]) / 130)); go(this); } }; canvas.onpointerup = canvas.onpointercancel = () => { if (!grab) return; grab = null; this.to = this.to > 1.1 ? 1.45 : this.to < .3 ? 0 : .78; go(this); }; }
  async show(g) { const key = this.key = keyOf(g), m = model(g); try { await m.ready; } catch { return drop(m); } if (this.key !== key || this.dead) return drop(m);
    if (this.m) { const a = this.m.k, b = m.k; this.morph.multiply(new T.Vector3(a.w / b.w, a.h / b.h, a.d / b.d)); this.group.remove(this.body); drop(this.m); this.turn += .9; } this.m = m; this.body = build(m); this.group.add(this.body); go(this); }
  step(e) { if (!this.m || this.dead) return false; const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w) return true; let on = ease(this, 'turn', this.to, e * .8); on = ease(this, 'rise', 1, e) || on; for (const a of ['x', 'y', 'z']) on = ease(this.morph, a, 1, e) || on;
    const u = h / 2.24, W = w / u; this.body.position.set(W / 2, -2.12 - (1 - this.rise) * .5, 0); this.body.rotation.y = this.turn; this.body.scale.copy(this.morph); R.setClearColor('#1A1622', 1); shoot(this.group, this.canvas, w, h, u); R.setClearColor(BG, 1); this.canvas.style.opacity = this.rise; return on; }
  end() { this.dead = true; scene.remove(this.group); drop(this.m); }
}
// Whatever changes inside, the sheet grows or shrinks to fit instead of jumping.
function resize(box, act) { const a = box.offsetHeight; act(); const b = box.offsetHeight; if (a !== b && !calm.matches) box.animate([{ height: a + 'px' }, { height: b + 'px' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
function sheet(g) {
  if (document.querySelector('.ls-sheet')) return;
  const id = g.id; let kept = lib[id] ? { lists: about(id).lists, own: about(id).own } : { lists: [], own: [] };
  const now = () => lib[id] ? about(id) : { ...whole(id), ...g, lists: [], own: kept.own }, all = versions(now()), out = !g.date || left(g) > 0;
  const keep = (next) => { kept = { ...kept, ...next }; const done = put({ ...g, ...(whole(id) || {}), ...kept }, true); after(); return done; };
  const after = () => { marks(id); update(); peek?.show(now()); refresh(); };
  const row = (key, name, on, act) => el('button', { class: 'ls-check', role: 'checkbox', 'data-key': key, 'aria-checked': String(on), onclick: act }, el('span', {}, name), el('i', { 'aria-hidden': 'true' }, icon('M5 12.500l4.500 4.500L19 7.500')));
  const chips = el('div', { class: 'ls-pick', role: 'group', 'aria-label': 'Version' }, ...all.map((v) => el('button', { 'data-v': v, onclick: () => { const has = now().own; keep({ own: Object.keys(K).filter((x) => x === v ? !has.includes(v) : has.includes(x)) }); } }, ...(K[v].logo ? [svgUse(K[v].logo, vName(v))] : [svgUse(K[v].mark), vName(v)]))));
  const lists = el('div', { class: 'ls-lists' }), canvas = el('canvas', { 'aria-hidden': 'true' });
  const listRow = (l) => l.id === 'all' ? row('all', l.name, !!lib[id], () => { if (lib[id]) { put(g, false); after(); } else keep({}); })
    : row(l.id, l.name, now().lists.includes(l.id), () => { const has = now().lists.includes(l.id); keep({ lists: has ? kept.lists.filter((x) => x !== l.id) : [...kept.lists.filter(known), l.id] }); });
  function refresh() {
    const cur = now(); chips.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(cur.own.includes(b.dataset.v))));
    for (const l of rowsOf()) { const b = lists.querySelector(`[data-key="${l.id}"]`); if (!b) lists.append(listRow(l)); else b.setAttribute('aria-checked', String(l.id === 'all' ? !!lib[id] : !!lib[id] && cur.lists.includes(l.id))); }
  }
  const body = el('div', { class: 'ls-body' }, canvas, el('h2', {}, g.title), el('p', {}, nice(g, true) + (all.length === 1 ? ', ' + vName(all[0]) + ' only' : '')),
    ...(all.length > 1 ? [el('h3', {}, out ? 'Which one do you want?' : 'Which one do you have?'), chips] : []), el('h3', {}, 'Lists'), lists, maker((made) => { resize(box, refresh); keep({ lists: [...kept.lists.filter(known), made] }); }),
    el('a', { class: 'btn', href: '#/game/' + id, onclick: () => close() }, 'See the game'));
  const box = el('dialog', { class: 'ls-sheet', 'aria-label': g.title }, el('button', { class: 'ls-x', 'aria-label': 'Close', onclick: () => close() }, icon(CROSS)), body);
  let closing = false;
  const close = () => { if (closing) return; closing = true; box.classList.remove('on'); setTimeout(() => { box.close(); box.remove(); peek?.end(); peek = null; }, calm.matches ? 0 : 280); };
  box.oncancel = (e) => { e.preventDefault(); close(); }; box.onclick = (e) => { if (e.target === box) close(); }; addEventListener('hashchange', close, { once: true });
  refresh(); document.body.append(box); box.showModal(); box.offsetHeight; box.classList.add('on');
  three().then(() => { if (closing) return; stage(); peek = new Peek(canvas); peek.show(now()); })
    .catch((e) => { if (canvas.isConnected) resize(box, () => canvas.remove()); console.warn('The case is not drawn:', e); });
}

window.lists = { node, update, sheet };
// If My page was drawn before this file arrived, it is drawn again with its lists.
const redrawn = () => { if (typeof data === 'undefined' || !data) return setTimeout(redrawn, 60); if (view === 'mine' && !route.game && !route.list && !find.trim() && !root.isConnected) draw(); }; redrawn();
