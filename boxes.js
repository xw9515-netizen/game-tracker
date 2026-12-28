// Draws games as physical copies. One shared 3D renderer paints every card, so a page of covers stays light.
import * as T from 'three';
import { stateOf } from './state.js';
import { SERVICE } from './services.js';
import { dress } from './skins.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
const W = 1.3, H = 1.95, D = .17;
const ROUND = .05; // how round the corners of a case are: small enough for the spine's print to run as long as the cover's
const around = (w, h, r, n = 9) => { const out = []; [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => { for (let i = 0; i <= n; i++) { const a = (q + i / n) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); out.push([sx * (w / 2 - r) + c * r, sy * (h / 2 - r) + s * r, c, s]); } }); return out; };
// A slab with round corners and softly worn edges.
const slab = (w, h, d, r = ROUND, soft = .024, steps = 5) => { const edge = around(w, h, r), n = edge.length, pos = [], nor = [], idx = [];
  const rings = [1, -1].flatMap((side) => Array.from({ length: steps + 1 }, (_, i) => { const t = (side > 0 ? 1 - i / steps : i / steps) * Math.PI / 2; return [side, t]; }));
  for (const [side, t] of rings) for (const [x, y, a, b] of edge) { const c = Math.cos(t), o = soft * (1 - c); pos.push(x - a * o, y - b * o, side * (d / 2 - soft + soft * Math.sin(t))); nor.push(a * c, b * c, side * Math.sin(t)); }
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < n; i++) { const a = j * n + i, b = j * n + (i + 1) % n; idx.push(a, a + n, b, b, a + n, b + n); }
  for (const [ring, side] of [[0, 1], [rings.length - 1, -1]]) { const mid = pos.length / 3; pos.push(0, 0, side * d / 2); nor.push(0, 0, side); for (let i = 0; i < n; i++) { const a = ring * n + i, b = ring * n + (i + 1) % n; side > 0 ? idx.push(mid, a, b) : idx.push(mid, b, a); } }
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); geo.setIndex(idx); return geo; };
// A printed sheet cut to the same corners.
// The top left part of a leaf, w2 wide and h2 tall, with a picture of its own laid across it. Its outer corner is round as the leaf's is.
const leafPart = (w, h, w2, h2, r = ROUND - .0275) => { const x1 = -w / 2 + w2, y0 = h / 2 - h2, cut = (pts, inside, cross) => { const out = []; pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], ia = inside(a); if (ia) out.push(a); if (ia !== inside(b)) out.push(cross(a, b)); }); return out; };
  let pts = around(w, h, r).map(([x, y]) => [x, y]);
  pts = cut(pts, (p) => p[0] <= x1, (a, b) => [x1, a[1] + (b[1] - a[1]) * (x1 - a[0]) / (b[0] - a[0])]); pts = cut(pts, (p) => p[1] >= y0, (a, b) => [a[0] + (b[0] - a[0]) * (y0 - a[1]) / (b[1] - a[1]), y0]);
  const mid = [pts.reduce((n, p) => n + p[0], 0) / pts.length, pts.reduce((n, p) => n + p[1], 0) / pts.length], pos = [], nor = [], uv = [], idx = [];
  [mid, ...pts].forEach(([x, y], i) => { pos.push(x, y, 0); nor.push(0, 0, 1); uv.push((x + w / 2) / w2, (y - y0) / h2); if (i) idx.push(0, i, i % pts.length + 1); });
  const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); return geo; };
const leaf = (w, h, r = ROUND - .0275) => { const edge = around(w, h, r), pos = [0, 0, 0], nor = [0, 0, 1], uv = [.5, .5], idx = []; edge.forEach(([x, y], i) => { pos.push(x, y, 0); nor.push(0, 0, 1); uv.push(x / w + .5, y / h + .5); idx.push(0, i + 1, (i + 1) % edge.length + 1); }); const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); return geo; };
const LOOK = { PlayStation: ['#0c3f9f', '#0a4fc4', 'playstation'], Xbox: ['#0d5f0d', '#107C10', 'xbox'], Switch: ['#a3000d', '#E60012', 'nintendoswitch'], 'Switch 2': ['#a3000d', '#E60012', 'switch2'], PC: ['#15171c', '#23262e', 'windows'], Mac: ['#15171c', '#23262e', 'apple'], Linux: ['#15171c', '#23262e', 'steamdeck'] };
// A picture is unpacked before it is handed on, away from the page's own work: the first thing drawn with it would otherwise stop to do that.
const pics = {}, pic = (u) => u ? pics[u] ||= new Promise((ok) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => { if (i.decode) i.decode().then(() => ok(i), () => ok(i)); else ok(i); }; i.onerror = () => ok(null); i.src = u; }) : Promise.resolve(null);
const sheet = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };
const cover = (x, img, l, t, w, h, fy = .5) => { if (!img) { x.fillStyle = '#23262e'; x.fillRect(l, t, w, h); return; } const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k; x.drawImage(img, (img.width - sw) / 2, (img.height - sh) * fy, sw, sh, l, t, w, h); };
let marks = null;
const loadMarks = () => marks ||= fetch('./logos.svg').then((r) => r.text()).then((t) => { const d = new DOMParser().parseFromString(t, 'image/svg+xml'), o = {}; d.querySelectorAll('symbol').forEach((s) => { const p = s.querySelector('path'), m = p.getAttribute('transform').match(/-?[\d.]+/g).map(Number); o[s.id] = { path: new Path2D(p.getAttribute('d')), rule: p.getAttribute('fill-rule') || 'nonzero', x: m[0], y: m[1], k: m[2], w: Number(s.getAttribute('viewBox').split(' ')[2]) }; if (s.id === 'switch2') { const d = p.getAttribute('d'), i = d.indexOf(' M312.8'); if (i > 0) o[s.id].parts = [new Path2D(d.slice(0, i)), new Path2D(d.slice(i + 1))]; } }); return o; }); // the Switch 2 logo also comes apart, into its symbol and its 2
const stamp = (x, m, l, t, size, ink = '#fff') => { x.save(); x.translate(l, t); x.scale(size / 24, size / 24); x.translate(m.x, m.y); x.scale(m.k, m.k); x.fillStyle = ink; x.fill(m.path, m.rule); x.restore(); return m.w * size / 24; };
const print = (img, look, name, m) => sheet(1000, 1524, (x, w, h) => { cover(x, img, 0, 128, w, h - 128, .4); x.fillStyle = look[1]; x.fillRect(0, 0, w, 128); const a = stamp(x, m[look[2]], 44, 28, 72); x.fillStyle = '#fff'; x.font = '600 50px "Instrument Sans"'; x.textBaseline = 'middle'; x.fillText(name, 44 + a + 26, 66); });
const spineArt = (title, look, m, tint) => sheet(136, 1524, (x, w, h) => { x.fillStyle = tint || look[1]; x.fillRect(0, 0, w, h); if (m) { const k = m[look[2]], s = Math.min(76, 96 * 24 / k.w); stamp(x, k, (w - k.w * s / 24) / 2, 40, s); } x.translate(w / 2, m ? 170 : 90); x.rotate(Math.PI / 2); x.fillStyle = '#fff'; x.textBaseline = 'middle'; let z = 66; do { x.font = `700 ${z}px "Instrument Sans"`; z -= 2; } while (x.measureText(title).width > h - 260 && z > 24); x.fillText(title, 0, 4); });
// Several platforms on one box. Related consoles share a colour, so Switch and Switch 2 sit together, and so do PC, Mac and Linux.
const FAMILY = [['PlayStation', '#0a4fc4', ['PlayStation']], ['Xbox', '#107C10', ['Xbox']], ['Nintendo', '#E60012', ['Switch', 'Switch 2']], ['Computer', '#4a5160', ['PC', 'Mac', 'Linux']]];
export const families = (platforms, first = []) => FAMILY.map(([name, color, all]) => ({ name, color, on: all.filter((p) => platforms.includes(p)) })).filter((f) => f.on.length).sort((a, b) => b.on.some((p) => first.includes(p)) - a.on.some((p) => first.includes(p)));
const row = (x, m, on, l, t, w, h, gap = 34, align = 'center') => { const wide = (z) => on.reduce((n, p) => n + m[LOOK[p][2]].w * z / 24, 0) + gap * (on.length - 1); let z = h; while (wide(z) > w && z > 20) z -= 2; let a = align === 'left' ? l : align === 'right' ? l + w - wide(z) : l + (w - wide(z)) / 2; for (const p of on) a += stamp(x, m[LOOK[p][2]], a, t + (h - z) / 2, z) + gap; };
const BAND = 196;
// blocks: [{ color, on }], drawn left to right. Each block is as wide as the logos it holds.
const bandPrint = (img, blocks, m, align) => sheet(1000, 1524, (x, w, h) => { cover(x, img, 0, BAND, w, h - BAND, .3); const n = blocks.reduce((k, b) => k + b.on.length + .35, 0); let l = 0; for (const b of blocks) { const bw = (b.on.length + .35) / n * w; x.fillStyle = b.color; x.fillRect(l, 0, bw + 1, BAND); const pad = align === 'right' ? 30 : align ? 44 : 26; row(x, m, b.on, l + pad, 38, bw - pad * 2, 120, align === 'left' ? 46 : 26, align); l += bw; } });
const blockSpine = (title, blocks, m, base = '#20242c', ink = '#fff') => sheet(136, 1524, (x, w, h) => { x.fillStyle = base; x.fillRect(0, 0, w, h); let t = 0; for (const b of blocks) for (const p of b.on) { x.fillStyle = b.color; x.fillRect(0, t, w, 121); row(x, m, [p], 16, t + 22, w - 32, 76); t += 120; } x.translate(w / 2, t + 40); x.rotate(Math.PI / 2); x.fillStyle = ink; x.textBaseline = 'middle'; let z = 44; do { x.font = `600 ${z}px "Instrument Sans"`; z -= 2; } while (x.measureText(title).width > h - t - 90 && z > 24); x.fillText(title, 0, 4); });
// Any CSS colour as hex, since three.js cannot read oklch().
const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const hex = (css) => { dot.fillStyle = css; dot.fillRect(0, 0, 1, 1); return '#' + [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n.toString(16).padStart(2, '0')).join(''); };
// ---- Blended console colours ----
// Mixing green into red directly gives brown. So the consoles are ordered by hue (green, sky, blue, red) and the blend walks around the
// colour wheel at an even brightness: green to teal to blue to violet to red. No step passes through grey or brown.
const FLOW = [['Xbox', .57, .19, 145, ['Xbox']], ['Computer', .66, .14, 228, ['PC', 'Mac', 'Linux']], ['PlayStation', .52, .2, 262, ['PlayStation']], ['Nintendo', .59, .23, 385, ['Switch', 'Switch 2']]];
const rgbOf = (L, C, H) => { const a = C * Math.cos(H * Math.PI / 180), b = C * Math.sin(H * Math.PI / 180), l = (L + .3963 * a + .2158 * b) ** 3, m = (L - .1056 * a - .0639 * b) ** 3, s = (L - .0895 * a - 1.2915 * b) ** 3; return [4.0767 * l - 3.3077 * m + .231 * s, -1.2685 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s]; };
const paintOf = (L, C, H) => { let c = C; while (c > 0 && rgbOf(L, c, H).some((v) => v < -.002 || v > 1.002)) c -= .004; return '#' + rgbOf(L, c, H).map((v) => { v = Math.min(1, Math.max(0, v)); v = v <= .0031 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - .055; return Math.round(v * 255).toString(16).padStart(2, '0'); }).join(''); };
export const flow = (platforms) => FLOW.flatMap(([name, L, C, H, all]) => all.filter((p) => platforms.includes(p)).map((p) => ({ p, L, C, H })));
// Colour at u (0 to 1). Each logo sits on a patch of its own true colour, and the blending happens between logos.
const flowAt = (list, u) => { const n = list.length, x = Math.min(n - 1, Math.max(0, u * n - .5)), i = Math.min(n - 2, Math.floor(x)); if (n === 1) return paintOf(list[0].L, list[0].C, list[0].H); const a = list[i], b = list[i + 1]; let t = Math.min(1, Math.max(0, (x - i - .22) / .56)); t = t * t * (3 - 2 * t); let to = b.H, lift = 0; if (b.H - a.H > 180) { to -= 360; lift = .2 * Math.sin(Math.PI * t); } return paintOf(a.L + (b.L - a.L) * t + lift, a.C + (b.C - a.C) * t, a.H + (to - a.H) * t); };
const flowFill = (x, list, x0, y0, x1, y1) => { const g = x.createLinearGradient(x0, y0, x1, y1); for (let i = 0; i <= 64; i++) g.addColorStop(i / 64, flowAt(list, i / 64)); return g; };
const flowMarks = (x, m, list, l, t, w, h) => list.forEach((q, i) => row(x, m, [q.p], l + w / list.length * i + 8, t, w / list.length - 16, h));
// ---- One soft glow per logo ----
// Each colour fades out to the dark sign, never into its neighbour, so there is no mixed colour in between.
const tint = (c, a) => c + Math.round(Math.min(1, Math.max(0, a)) * 255).toString(16).padStart(2, '0');
const soft = (x, c, cx, cy, rx, ry, a = 1, hold = 0) => { x.save(); x.translate(cx, cy); x.scale(rx, ry); const g = x.createRadialGradient(0, 0, 0, 0, 0, 1); for (let i = 0; i <= 24; i++) { const t = i / 24, q = Math.max(0, (t - hold) / (1 - hold)); g.addColorStop(t, tint(c, a * (Math.exp(-q * q * 4) - .0183) / .9817)); } x.fillStyle = g; x.fillRect(-1, -1, 2, 2); x.restore(); };
const spots = (list, w, cap = w * .3) => { const cell = Math.min(w / list.length, cap), l = (w - cell * list.length) / 2; return { cell, at: list.map((q, i) => ({ ...q, x: l + cell * (i + .5), c: paintOf(q.L, q.C, q.H) })) }; };
const GLOW = {
  hush: (x, w, h, { cell, at }) => at.forEach((q) => soft(x, q.c, q.x, h * 1.12, cell * .7, h * 1.02, .62, .1)),
  line: (x, w, h, { cell, at }) => at.forEach((q) => { soft(x, q.c, q.x, h * 1.05, cell * .62, h * .7, .4); soft(x, q.c, q.x, h - 6, cell * .42, 9, 1, .35); }),
  wake: (x, w, h, { cell, at }) => at.forEach((q) => soft(x, q.c, q.x, h * 1.12, cell * .74, h * 1.16, .9, .12)),
  lamp: (x, w, h, { cell, at }) => at.forEach((q) => soft(x, q.c, q.x, h / 2, cell * .74, h * .95, 1, .16)),
  ink: (x, w, h, { cell, at }) => at.forEach((q, k) => { let n = 11 + k * 97 + q.p.length * 13; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
    soft(x, q.c, q.x, h / 2, cell * .56, h * .74, 1, .26);
    for (let i = 0; i < 46; i++) { const a = rnd() * Math.PI * 2, d = .2 + rnd() * .3, z = .16 + rnd() * .2; soft(x, q.c, q.x + Math.cos(a) * d * cell * .82, h / 2 + Math.sin(a) * d * h * 1.15, cell * z, cell * z * .95, .1 + rnd() * .24); } }),
  rise: (x, w, h, { cell, at }) => at.forEach((q) => { soft(x, q.c, q.x, h * 1.06, cell * .72, h * 1.25, 1, .22); soft(x, '#ffffff', q.x, h * 1.02, cell * .26, h * .14, .5); }),
  spill: (x, w, h, { cell, at }) => at.forEach((q) => soft(x, q.c, q.x, h * .62, cell * .74, h * 1.05, 1, .16)),
};
// The thin line of light on smaller lids: th is the lid height, logo is how much of it the logos fill, deep is how thick it is.
for (const k of ['slim', 'slimmer', 'flush', 'wide', 'snug', 'inset', 'match', 'pop', 'night', 'snow', 'jet']) GLOW[k] = GLOW.line;
// near is the space each logo gets, so they stay together however wide the lid is. hug makes the lid only as wide as its logos.
const LOW = { th: .125, logo: .74, deep: .38, near: .172, rim: .014, narrow: .1 };
const LID = { match: LOW, pop: LOW, night: LOW, snow: LOW, jet: LOW, wide: { th: .16, logo: .7, deep: .42, near: .2 }, snug: { th: .16, logo: .7, deep: .42, near: .2, hug: true }, inset: { th: .15, logo: .7, deep: .8, near: .2, flush: true }, slim: { th: .185, logo: .66, deep: .5 }, slimmer: { th: .145, logo: .76, deep: .36 }, flush: { th: .165, logo: .66, deep: .8 } };
// A tab that grows out of the case: rounded on top, with a small curve where it meets the box.
const tabGeo = (w, h, depth, { r = .045, flare = .03, slant = 0 } = {}) => { const s = new T.Shape(), a = w / 2; s.moveTo(-a - flare - slant, -.03); s.lineTo(-a - flare - slant, 0); s.quadraticCurveTo(-a - slant, 0, -a - slant * .8, flare); s.lineTo(-a, h - r); s.quadraticCurveTo(-a, h, -a + r, h); s.lineTo(a - r, h); s.quadraticCurveTo(a, h, a, h - r); s.lineTo(a + slant * .8, flare); s.quadraticCurveTo(a + slant, 0, a + flare + slant, 0); s.lineTo(a + flare + slant, -.03); s.closePath(); const b = .007, g = new T.ExtrudeGeometry(s, { depth: depth - b * 2, bevelEnabled: true, bevelSize: b, bevelThickness: b, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, -(depth - b * 2) / 2); return g; };
const gloss = (map, o) => new T.MeshPhysicalMaterial({ map, roughness: .4, clearcoat: 1, clearcoatRoughness: .05, ...o });
const mesh = (g, m, x = 0, y = 0, z = 0, cast = true) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; return o; };
// Soft creases for the shrink-wrap: long pulls from the corners and seams, plus a few small ones.
const creases = () => sheet(700, 1050, (x, w, h) => {
  x.fillStyle = '#808080'; x.fillRect(0, 0, w, h); let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const pull = (a, b, c, d, s) => { for (const [o, col] of [[0, '#fff'], [s * .8, '#000']]) { x.strokeStyle = col; x.globalAlpha = .25 + rnd() * .35; x.lineWidth = s; x.filter = `blur(${s * .55}px)`; x.beginPath(); x.moveTo(a + o, b + o); x.quadraticCurveTo((a + c) / 2 + rnd() * 50 - 25, (b + d) / 2 + rnd() * 50 - 25, c + o, d + o); x.stroke(); } };
  for (const [cx, cy, sx, sy] of [[0, 0, 1, 1], [w, 0, -1, 1], [0, h, 1, -1], [w, h, -1, -1]]) for (let i = 0; i < 9; i++) { const t = rnd() * 1.5, l = 90 + rnd() * 260; pull(cx + sx * rnd() * 30, cy + sy * rnd() * 30, cx + sx * Math.cos(t) * l, cy + sy * Math.sin(t) * l, 3 + rnd() * 6); }
  for (let i = 0; i < 26; i++) { const edge = rnd() < .5, a = edge ? (rnd() < .5 ? 0 : w) : rnd() * w, b = edge ? rnd() * h : (rnd() < .5 ? 0 : h), l = 40 + rnd() * 120; pull(a, b, a + (edge ? (a ? -l : l) : rnd() * 40 - 20), b + (edge ? rnd() * 40 - 20 : (b ? -l : l)), 2 + rnd() * 4); }
  x.filter = 'none'; x.globalAlpha = 1;
});

// ---- What is inside the box: a disc, a Switch game card, or both ----
const NIGHT = '#1f2a78', RIM = '#3a3d44', LINING = '#1b1d22', CARDS = ['Switch', 'Switch 2'];
// Each platform's own colour, for logos printed on white.
const BRAND = { Xbox: '#107c10', PC: '#0078d4', Mac: '#1d1d1f', Linux: '#6246ea', PlayStation: '#0a4fc4', Switch: '#e60012', 'Switch 2': '#e60012' };
const wrap = (x, text, max, limit) => { const out = ['']; for (const word of text.split(' ')) { const next = (out.at(-1) + ' ' + word).trim(); if (x.measureText(next).width > max && out.at(-1)) out.push(word); else out[out.length - 1] = next; } return out.length <= limit ? out : null; };
const fitText = (x, text, max, limit, big, small) => { for (let z = big; z > small; z -= 3) { x.font = `700 ${z}px "Instrument Sans"`; const l = wrap(x, text, max, limit); if (l && l.every((q) => x.measureText(q).width <= max)) return { l, z }; } x.font = `700 ${small}px "Instrument Sans"`; const l = wrap(x, text, max, 9).slice(0, limit); l[l.length - 1] += '…'; return { l, z: small }; };
// Consoles you own are bright; the others are still listed, but dim.
const marksRow = (x, m, on, mine, cx, y, h, gap, max, ink = '#fff') => { let z = h; const wide = () => on.reduce((n, p) => n + m[LOOK[p][2]].w * z / 24, 0) + gap * (on.length - 1); while (wide() > max && z > 18) z -= 2; let l = cx - wide() / 2; for (const p of on) { x.globalAlpha = !mine.length || mine.includes(p) ? 1 : .42; l += stamp(x, m[LOOK[p][2]], l, y + (h - z) / 2, z, ink) + gap; } x.globalAlpha = 1; };
const arcText = (x, text, cx, cy, rad, max) => { let z = 84; const spread = () => { x.font = `700 ${z}px "Instrument Sans"`; return x.measureText(text).width / rad; }; while (spread() > max && z > 34) z -= 2; let t = text; while (spread() > max && t.length > 4) { t = t.slice(0, -2); text = t + '…'; } let a = -spread() / 2; x.textAlign = 'center'; x.textBaseline = 'middle'; for (const ch of text) { const w = x.measureText(ch).width / rad; x.save(); x.translate(cx, cy); x.rotate(a + w / 2); x.fillText(ch, 0, -rad); x.restore(); a += w; } };
const legal = (x, g, w) => { const t = ('© ' + (g.date || '').slice(0, 4) + '  ' + g.title + '.  All rights reserved.  Unauthorised copying prohibited.  ').toUpperCase(); x.save(); x.translate(w / 2, w / 2); x.font = '500 15px "Instrument Sans"'; x.fillStyle = 'rgba(255,255,255,.85)'; x.textAlign = 'center'; x.textBaseline = 'middle'; const rad = w / 2 - 20, step = [...t].map((c) => (x.measureText(c).width + 1.4) / rad), all = step.reduce((a, b) => a + b, 0); let a = Math.min(all, 2.6) / 2; [...t].forEach((c, k) => { if (a < -1.3) return; x.save(); x.rotate(a - step[k] / 2); x.fillText(c, 0, rad); x.restore(); a -= step[k]; }); x.restore(); };
// The printed side: full-colour art to the edge, with shade only behind the words.
const discArt = (art, g, on, mine, m, how) => sheet(900, 900, (x, w) => { cover(x, art, 0, 0, w, w, .4); x.fillStyle = '#fff';
  const shade = (y0, y1, a) => { const f = x.createLinearGradient(0, y0, 0, y1); for (let i = 0; i <= 8; i++) { const t = i / 8; f.addColorStop(t, `rgba(6,8,16,${(a * (1 - t * t * (3 - 2 * t))).toFixed(3)})`); } x.fillStyle = f; x.fillRect(0, Math.min(y0, y1), w, Math.abs(y1 - y0)); };
  shade(w, w - 170, .5); legal(x, g, w); if (how === 'plain') { shade(0, 250, .5); marksRow(x, m, on, [], w / 2, 62, 60, 26, 330); return; }
  shade(0, 400, .72); x.fillStyle = '#fff'; if (how === 'arc' || how === 'both') { arcText(x, g.title, w / 2, w / 2, 368, 2.1); if (how === 'both') marksRow(x, m, on, mine, 428, 176, 70, 20, 385); else marksRow(x, m, on, mine, w / 2, 170, 78, 34, 460); return; }
  shade(w, 480, .72); x.fillStyle = '#fff'; const cx = w / 2 + 50; marksRow(x, m, on, mine, cx, 150, 84, 34, 480); const { l, z } = fitText(x, g.title, 540, 2, 92, 48); x.textAlign = 'center'; x.textBaseline = 'middle'; l.forEach((q, i) => x.fillText(q, cx, 690 + (i - (l.length - 1) / 2) * z * 1.08)); });
// Light on a disc falls in wedges that stay still while the disc turns.
const wedges = (stops) => sheet(700, 700, (x, w) => { const c = x.createConicGradient(0, w / 2, w / 2); stops.forEach(([t, q]) => c.addColorStop(t, q)); x.fillStyle = c; x.fillRect(0, 0, w, w); });
const GLOSS = [[0, '#000'], [.07, '#000'], [.12, '#4a4d55'], [.15, '#6d7078'], [.18, '#3c4048'], [.24, '#000'], [.57, '#000'], [.62, '#4a4d55'], [.65, '#6d7078'], [.68, '#3c4048'], [.74, '#000'], [1, '#000']];
const MIRROR = [[0, '#8d939d'], [.06, '#c9ced6'], [.1, '#e7b9c4'], [.125, '#f1e2b0'], [.15, '#bfe8c8'], [.175, '#b5d4f3'], [.2, '#d3c1ee'], [.25, '#7d838d'], [.4, '#aeb4bd'], [.5, '#8d939d'], [.56, '#c9ced6'], [.6, '#e7b9c4'], [.625, '#f1e2b0'], [.65, '#bfe8c8'], [.675, '#b5d4f3'], [.7, '#d3c1ee'], [.75, '#7d838d'], [.9, '#aeb4bd'], [1, '#8d939d']];
// Game cards, measured from Nintendo's own drawing: dark grey for Switch, red for Switch 2.
const CARD = { Switch: { body: '#3b3e41', dark: '#1c1e20', code: 'LA-H-' }, 'Switch 2': { body: '#ea1420', dark: '#a50710', code: 'LB-' } };
// A game on both consoles gets one red card, with both logos in the banner and a slash between them.
const BOTH = 'Switch and Switch 2', oneCard = (l) => l.length > 1 ? [BOTH] : l;
CARD[BOTH] = CARD['Switch 2'];
const cardFace = (art, g, p, m) => sheet(590, 850, (x) => { const k = CARD[p], rr = (l, t, w, h, r, f) => { x.fillStyle = f; x.beginPath(); x.roundRect(l, t, w, h, r); x.fill(); };
  rr(200, 38, 190, 40, 8, k.dark); rr(37, 45, 516, 728, 26, k.dark); x.save(); x.beginPath(); x.roundRect(45, 52, 500, 714, 20); x.clip(); x.fillStyle = '#e60012'; x.fillRect(45, 52, 500, 140); cover(x, art, 45, 192, 500, 574, art ? keep(art, 500 / 574) : .3); // a slim banner, so a 3:4 cover shows almost whole
  x.fillStyle = '#fff'; const logo = (q, cx, z) => { const mark = m[LOOK[q][2]]; stamp(x, mark, cx - mark.w * z / 48, 126 - z / 2, z); };
  if (p === BOTH) { logo('Switch', 170, 84); logo('Switch 2', 418, 84); x.strokeStyle = '#fff'; x.lineWidth = 7; x.lineCap = 'round'; x.beginPath(); x.moveTo(290, 80); x.lineTo(250, 172); x.stroke(); } else logo(p, 295, 96); x.restore(); // only the logo, no words
  x.fillStyle = k.dark; x.beginPath(); x.moveTo(236, 780); x.lineTo(354, 780); x.lineTo(295, 822); x.closePath(); x.fill(); });

const insertArt = (g, on, mine, m, h = 1524, bg = '#121845') => sheet(1000, Math.round(h), (x, w, h) => { x.fillStyle = bg; x.fillRect(0, 0, w, h); x.fillStyle = bg === '#c9cdd4' ? '#17181c' : '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; const one = on.length < 2 ? 90 : 0, { l, z } = fitText(x, g.title, w - 130, 2, 94, 56); l.forEach((q, i) => x.fillText(q, w / 2, h - 490 + one + (i - (l.length - 1) / 2) * z * 1.08));
  x.font = '500 52px "Instrument Sans"'; x.fillStyle = bg === '#c9cdd4' ? '#3d4048' : 'rgba(255,255,255,.8)'; x.fillText(dateOf(g), w / 2, h - 325 + one);
  if (one) return; const rows = on.length > 4 ? [on.slice(0, Math.ceil(on.length / 2)), on.slice(Math.ceil(on.length / 2))] : [on]; rows.forEach((q, i) => marksRow(x, m, q, mine, w / 2, h - (rows.length > 1 ? 269 : 234) + i * 122, 92, 62, w - 160)); });
// ---- The printed back ----
// Laid out like real ones: pictures on top, a white panel of facts below. Only facts we have are printed, so there is no age rating.
const para = (x, text, l, t, w, lines, step) => { const all = wrap(x, text, w, 999); if (all.length > lines && lines > 0) all[lines - 1] = all[lines - 1].replace(/\W*\s\S*$/, '') + '…'; all.slice(0, Math.max(0, lines)).forEach((q, i) => x.fillText(q, l, t + i * step)); return Math.min(all.length, lines); };
const box = (x, l, t, w, h, head) => { x.strokeStyle = '#111'; x.lineWidth = 3; x.strokeRect(l + 1.5, t + 1.5, w - 3, h - 3); if (head) { x.fillStyle = '#111'; x.fillRect(l, t, w, 42); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 22px "Instrument Sans"'; x.letterSpacing = '1.5px'; x.fillText(head, l + w / 2, t + 22); x.letterSpacing = '0px'; } x.textAlign = 'left'; x.textBaseline = 'alphabetic'; };
const headline = (g, info) => { const one = ((info?.about || '').match(/^.{12,}?[.!?](?=\s|$)/) || [''])[0].replace(/\.$/, ''); return one && one.length < 96 ? one : g.title; };
const factBoxes = (x, g, on, mine, m, t, h) => { // release date, platforms, barcode
  const s = stateOf(g), d = g.date ? new Date(g.date + 'T00:00:00Z') : null, say = (o) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...o }).toUpperCase();
  box(x, 30, t, 300, h); x.fillStyle = '#111'; x.fillRect(30, t, 152, h); x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillStyle = '#fff'; if (d) { x.font = '700 34px "Instrument Sans"'; x.fillText(say({ month: 'short' }), 106, t + h * .24); x.font = '700 92px "Instrument Sans"'; x.fillText(say({ day: 'numeric' }), 106, t + h * .62); } else { x.font = '700 40px "Instrument Sans"'; x.fillText('SOON', 106, t + h / 2); }
  x.fillStyle = '#111'; x.textAlign = 'left'; x.font = '700 36px "Instrument Sans"'; x.fillText(d ? say({ year: 'numeric' }) : 'No date', 198, t + h * .26); x.font = '500 24px "Instrument Sans"'; const wait = s.kind === 'wait' ? [s.big, s.word === 'DAY TO GO' ? 'day to go' : 'days to go'] : d && s.kind === 'out' ? [s.big === 'TODAY' ? 'Out' : 'Out', s.big === 'TODAY' ? 'today' : 'now'] : d ? ['On', 'sale'] : ['yet', '']; wait.forEach((q, i) => x.fillText(q, 198, t + h * .55 + i * 30));
  box(x, 345, t, 325, h, 'PLAYS ON'); const rows = on.length > 3 ? [on.slice(0, Math.ceil(on.length / 2)), on.slice(Math.ceil(on.length / 2))] : [on], z = rows.length > 1 ? 50 : 66, mid = t + 42 + (h - 42) / 2; rows.forEach((q, i) => marksRow(x, m, q, mine, 507, mid - z / 2 + (i - (rows.length - 1) / 2) * (z + 16), z, 26, 280, '#111'));
  box(x, 685, t, 285, h, { s: 'STEAM', x: 'XBOX STORE', i: 'IGDB' }[String(g.id)[0]] || 'GAME'); x.save(); x.beginPath(); x.rect(705, t + 56, 245, h - 98); x.clip(); bars(x, 705, t + 56, 256, h - 98, String(g.id)); x.restore(); x.fillStyle = '#111'; x.textAlign = 'center'; x.font = MONO(24, 500); x.fillText(String(g.id).toUpperCase().slice(0, 14), 827, t + h - 20); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; };
const makers = (info) => [...new Set([info?.developer, info?.publisher].filter(Boolean))].join('  /  ');
const backArt = (g, info, art, shots, on, mine, m, h0, bg, cards) => sheet(1500, Math.round(h0 * 1.5), (x) => { x.scale(1.5, 1.5); const w = 1000, h = h0, white = '#f5f5f3', line = headline(g, info); x.fillStyle = bg; x.fillRect(0, 0, w, h);
  const big = (text, cx, y, max, z0, rows, color = '#fff') => { const { l, z } = fitText(x, text, max, rows, z0, 26); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = color; l.forEach((q, i) => x.fillText(q, cx, y + (i - (l.length - 1) / 2) * z * 1.12)); x.textAlign = 'left'; x.textBaseline = 'alphabetic'; };
  const pictures = [...shots]; const boxH = cards ? 215 : 188, t = h - 30 - boxH;
  if (cards && shots.length > 2 && h > 1350) { // Switch: a mosaic of pictures between two bands
    const top = Math.round(h * .565), b1 = 118, b2 = 116, r1 = Math.round((top - b1 - b2) / 2), r2 = top - b1 - b2 - r1, gap = 5, at = (n) => pictures[n % pictures.length]; big(g.title, w / 2, b1 / 2, w - 80, 56, 1);
    cover(x, at(0), 0, b1, 610, r1 - gap); cover(x, at(1), 610 + gap, b1, 390 - gap, (r1 - gap * 2) / 2); cover(x, at(2), 610 + gap, b1 + r1 / 2, 390 - gap, r1 / 2 - gap);
    if (line !== g.title) big(line, w / 2, b1 + r1 + b2 / 2 - 2, w - 90, 38, 2); else big(makers(info) || dateOf(g), w / 2, b1 + r1 + b2 / 2 - 2, w - 90, 38, 1);
    const y = b1 + r1 + b2; cover(x, at(3), 0, y, 370, r2 / 2 - gap / 2); cover(x, at(4), 0, y + r2 / 2 + gap / 2, 370, r2 / 2 - gap / 2); cover(x, at(5) === at(0) ? art : at(5), 370 + gap, y, 630 - gap, r2);
    x.fillStyle = white; x.fillRect(0, top, w, h - top); const cols = [['PLAYERS', (info?.players || []).slice(0, 3).join(', ')], ['GENRE', (info?.genres || []).slice(0, 3).join(', ')], ['MADE BY', info?.developer || info?.publisher]].filter((q) => q[1]), cw = 940 / Math.max(1, cols.length); cols.forEach(([k, v], i) => { box(x, 30 + i * cw, top + 28, cw + (i < cols.length - 1 ? 3 : 0), 128, k); big(v, 30 + (i + .5) * cw, top + 114, cw - 30, 27, 2, '#111'); });
    const p = top + (cols.length ? 180 : 28), ph = t - 20 - p; box(x, 30, p, 940, ph, 'ABOUT THE GAME'); x.fillStyle = '#111'; x.font = '500 25px "Instrument Sans"'; para(x, info?.about || '', 50, p + 80, 900, Math.floor((ph - 62) / 33), 33);
    return factBoxes(x, g, on, mine, m, t, boxH);
  }
  // Disc cases: one big picture, a headline, a strip of three pictures, then the panel.
  const top = Math.round(h * .575), sh = shots.length ? 172 : 0; cover(x, art, 0, 0, w, top, .3); const f = x.createLinearGradient(0, top * .38, 0, top); for (let i = 0; i <= 10; i++) { const q = i / 10; f.addColorStop(q, `rgba(5,6,10,${(.94 * q * q * (3 - 2 * q)).toFixed(3)})`); } x.fillStyle = f; x.fillRect(0, top * .38, w, top * .62 + 1);
  big(line === g.title ? line : line.toUpperCase(), w / 2, top - sh - 78, w - 90, line === g.title ? 64 : 42, 2); const n = Math.min(3, shots.length), cw = (940 - 14 * (n - 1)) / Math.max(1, n); shots.slice(0, 3).forEach((q, i) => { const l = 30 + i * (cw + 14); cover(x, q, l, top - sh - 20, cw, sh); x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 3; x.strokeRect(l, top - sh - 20, cw, sh); });
  x.fillStyle = white; x.fillRect(0, top, w, h - top); let l = 30, y = top + 22; x.font = '600 23px "Instrument Sans"'; x.textBaseline = 'middle'; for (const q of [...(info?.players || []).slice(0, 3), ...(info?.genres || []).slice(0, 3)]) { const a = x.measureText(q).width + 34; if (l + a > 970) break; x.fillStyle = '#111'; x.beginPath(); x.roundRect(l, y, a, 46, 9); x.fill(); x.fillStyle = '#fff'; x.fillText(q, l + 17, y + 24); l += a + 10; } x.textBaseline = 'alphabetic'; if (l > 30) y += 66;
  const who = makers(info); if (who) { x.fillStyle = '#111'; const z = fitText(x, who, 940, 1, 34, 22); x.fillText(z.l[0], 30, y + 32); y += 52; }
  x.fillStyle = '#2a2a2d'; x.font = '500 23px "Instrument Sans"'; para(x, info?.about || '', 30, y + 24, 940, Math.floor((t - 14 - y) / 30), 30); factBoxes(x, g, on, mine, m, t, boxH); });
const dateOf = (g) => g.date ? new Date(g.date + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : g.dateText || 'No date yet';

// ---- Paper labels: days to go, out now, or on sale ----
const MONO = (z, b = 600) => `${b} ${z}px "IBM Plex Mono"`;
const shortDay = (g, year) => g.date ? new Date(g.date + 'T00:00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }).toUpperCase() : 'NO DATE YET';
export { stateOf };
const INK = '#26262b', RED = '#c3261d';
const grain = (x, w, h, base) => { x.fillStyle = base; x.fillRect(0, 0, w, h); for (let i = 0; i < w * h / 260; i++) { x.fillStyle = Math.random() < .5 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.3)'; x.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1); } };
const cut = (x, path) => { x.globalCompositeOperation = 'destination-in'; x.globalAlpha = 1; x.fillStyle = '#000'; x.beginPath(); path(); x.fill(); x.globalCompositeOperation = 'source-over'; };
const mono = (x, t, l, y, z, { a = 'left', max = 1e9, ink = INK, b = 600 } = {}) => { do { x.font = MONO(z, b); z -= 2; } while (x.measureText(t).width > max && z > 14); x.textAlign = a; x.textBaseline = 'middle'; x.fillStyle = ink; x.fillText(t, l, y); return x.measureText(t).width; };
const strike = (x, l, y, w, ink = INK) => { x.fillStyle = ink; x.fillRect(l - 4, y - 3, w + 8, 6); };
const dashes = (x, y, w, m = 40) => { x.strokeStyle = INK; x.lineWidth = 4; x.setLineDash([14, 11]); x.beginPath(); x.moveTo(m, y); x.lineTo(w - m, y); x.stroke(); x.setLineDash([]); };
const bars = (x, l, t, w, h, seed) => { let k = [...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7), a = l; x.fillStyle = INK; while (a < l + w - 12) { k = (k * 1103515245 + 12345) >>> 0; const b = 3 + (k >> 8) % 9; x.fillRect(a, t, b, h); a += b + 4 + (k >> 16) % 8; } };
// How each case tints the picture printed inside it.
const TINT = { PlayStation: '#7ba4ff', Xbox: '#86dc86', Switch: '#dde5ee', 'Switch 2': '#ff8580', PC: '#9a9da6' };
// The age rating, redrawn from the labels on esrb.org. The letters are shapes, not a font, so every device shows the same thing.
// Each shape is [how many pixels per unit it was measured in, where it sits, its outline]. Where shapes overlap, black and white swap.
const AGE = { E: [[1, 0, 0, 'M42 187L213 136L231 191L145 217L153 239L232 215L249 269L169 293L177 317L265 290L283 344L108 396Z']],
  T: [[1, 0, 0, 'M45 191L264 136L281 195L211 213L258 377L179 396L132 232L62 250Z']],
  M: [[1, 0, 0, 'M31 193L118 170L168 287L153 160L240 137L295 340L241 355L202 208L219 361L161 376L99 236L138 383L85 397Z']],
  AO: [[1, 0, 0, 'M61 155L135 137L278 339L206 357L189 330L117 348L117 380L47 397ZM117 213L164 287L117 298Z'], [3.276, 130, 120, 'M80 311C80 225 150 173 234 173C330 173 389 265 389 357C389 445 325 497 235 497C140 497 80 405 80 311ZM138 303C138 248 172 216 226 216C290 216 331 285 331 367C331 422 297 454 243 454C179 454 138 385 138 303Z']],
  RP: [[2.457, 0, 120, 'M71 184L230 142C300 124 352 165 374 242C388 294 383 335 358 364C392 373 414 398 426 441C440 492 455 540 466 561L483 583L365 614C347 593 338 572 330 541C318 493 311 470 303 456C295 444 282 441 253 448L302 631L199 658ZM197 241L226 233C250 227 263 245 272 282C281 322 279 350 257 356L230 364ZM400 105L555 64C640 42 695 90 718 178C742 270 712 337 632 359L585 372L633 551L528 579ZM528 161L563 152C590 145 602 163 613 200C624 240 617 270 598 274L561 284Z']] };
AGE['E10+'] = [...AGE.E, [3.276, 30 - 475 / 3.276, 290, 'M608 35H660V268H607V82C588 98 562 110 537 116V71C563 65 588 51 608 35ZM678 157C678 82 722 33 793 33C864 33 905 82 905 157C905 232 864 281 793 281C720 281 678 232 678 157ZM727 155C727 95 748 58 793 58C837 58 856 95 856 155C856 215 837 252 793 252C748 252 727 215 727 155ZM969 128H992V167H1032V188H992V228H969V188H929V167H969Z']];
const TEEN = [[3.113, 0, 20 - 859.8 / 3.113, 'M89 920H263V957H207V1061H145V957H89ZM315 920H469V953H377V973H455V1006H377V1028H473V1061H315ZM532 920H686V953H594V973H672V1006H594V1028H690V1061H532ZM741 920H800L867 997L865 965V920H924V1061H866L798 984L801 1061H741Z']];
const ESRB = [[3.276, 10, 420 - 458.6 / 3.276, 'M35 492H222V522H110V541H205V570H110V590H226V620H35ZM457 530H386C384 522 372 518 357 518C341 518 331 521 331 527C331 535 349 537 372 540C425 547 463 556 463 580C463 608 420 624 358 624C297 624 256 608 254 581H326C329 590 342 594 360 594C379 594 391 591 391 584C391 577 376 574 347 570C290 562 259 553 259 530C259 504 300 489 358 489C415 489 452 504 457 530ZM500 492H610C675 492 710 502 710 527C710 545 698 556 671 561C700 566 711 577 711 594V606C711 613 713 616 719 616V620H642C639 613 638 607 639 599C640 582 634 575 610 575H575V620H500ZM575 522V548H605C630 548 641 544 641 535C641 526 630 522 605 522ZM756 492H862C925 492 959 502 959 524C959 538 948 547 928 552C955 557 967 567 967 582C967 608 935 620 870 620H756ZM831 522V543H858C880 543 889 540 889 532C889 525 880 522 858 522ZM831 567V590H862C886 590 897 587 897 579C897 570 886 567 862 567Z']];
const AGEFONT = '700 200px "Archivo", "Arial Narrow", Arial, sans-serif';
export const ratingArt = (t) => sheet(410, 615, (x) => { x.scale(1.25, 1.25); const ink = '#1a1819';
  const cutOf = (parts, color) => { const all = new Path2D(); for (const [k, l, top, d] of parts) all.addPath(new Path2D(d), new DOMMatrix([1 / k, 0, 0, 1 / k, l, top])); x.fillStyle = color; x.fill(all, 'evenodd'); };
  const fit = (s, l, top, wide, high) => { x.save(); x.font = AGEFONT; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const m = x.measureText(s), a = m.actualBoundingBoxAscent, left = m.actualBoundingBoxLeft; x.translate(l, top); x.scale(wide / (left + m.actualBoundingBoxRight), high / (a + m.actualBoundingBoxDescent)); x.fillStyle = ink; x.fillText(s, left, a); x.restore(); };
  x.fillStyle = '#fff'; x.fillRect(0, 0, 328, 492); x.fillStyle = ink; x.fillRect(5, 5, 318, 482); x.fillStyle = '#fff'; x.fillRect(21, 23, 284, 80); x.fillRect(21, 120, 284, 293);
  if (t === 'T') cutOf(TEEN, ink); else fit({ E: 'EVERYONE', 'E10+': 'EVERYONE 10+', M: 'MATURE 17+', AO: 'ADULTS ONLY 18+', RP: 'RATING PENDING', EC: 'EARLY CHILDHOOD' }[t] || '', 28, 40, 270, 47);
  if (AGE[t]) cutOf(AGE[t], ink); else fit(t, 55, 170, 216, 190); cutOf(ESRB, '#fff'); });
const COND = (z, b = 700) => `${b} ${z}px "Barlow Condensed"`;
const tall = (x, t, l, y, z, { a = 'left', max = 1e9, ink = INK, b = 700 } = {}) => { do { x.font = COND(z, b); z -= 3; } while (x.measureText(t).width > max && z > 16); x.textAlign = a; x.textBaseline = 'alphabetic'; x.fillStyle = ink; x.fillText(t, l, y); return x.measureText(t).width; };
const monthOf = (g) => shortDay(g).split(' ')[0], dayOf = (g) => shortDay(g).split(' ')[1] || '';
const LOUD = { sale: '#d7261c', wait: '#ffd21f', out: '#16171b', tba: '#f6f4ee' }, ON = { sale: '#fff', wait: '#16171b', out: '#fff', tba: '#16171b' };
const waitWord = (s) => s.word.startsWith('DAY ') ? 'DAY' : 'DAYS';
const PAPER = {
  // Printed on a thermal label, like the one on a parcel or at a deli counter.
  thermal: (g, s) => sheet(840, 560, (x, w, h) => { grain(x, w, h, '#fbfaf7'); x.fillStyle = INK; x.fillRect(0, 0, w, 88); mono(x, s.kind === 'sale' ? 'REDUCED' : s.kind === 'out' ? 'RELEASED' : 'RELEASE DATE', 34, 46, 44, { ink: '#fff' }); mono(x, s.kind === 'sale' ? 'STEAM' : shortDay(g, true), w - 34, 46, 40, { a: 'right', ink: '#fff', b: 500, max: 400 });
    if (s.kind === 'sale') { tall(x, s.now, 28, 372, 330, { max: 560 }); x.fillStyle = INK; x.fillRect(w - 232, 126, 198, 118); tall(x, s.big, w - 133, 218, 96, { a: 'center', max: 178, ink: '#fff' }); const a = mono(x, s.was || '', w - 34, 304, 46, { a: 'right', b: 500 }); strike(x, w - 34 - a, 304, a); }
    else if (s.kind === 'wait') { const a = tall(x, s.big, 28, 372, 340, { max: 540 }); tall(x, waitWord(s), 28 + a + 26, 250, 120); tall(x, 'TO GO', 28 + a + 26, 372, 120, { max: w - a - 80 }); } else tall(x, s.kind === 'out' ? (s.big === 'TODAY' ? 'OUT TODAY' : 'OUT NOW') : 'SOON', 28, 366, 300, { max: w - 60 });
    x.fillStyle = INK; x.fillRect(28, 402, w - 56, 5); bars(x, 34, 428, 400, 100, g.id); mono(x, String(g.platforms.length === 1 ? g.platforms[0] : g.platforms.length + ' SYSTEMS').toUpperCase(), w - 34, 454, 36, { a: 'right', max: 330 }); mono(x, s.kind === 'sale' ? 'WHILE IT LASTS' : String(g.price || 'NO PRICE YET').toUpperCase(), w - 34, 506, 36, { a: 'right', max: 330, b: 500 }); cut(x, () => x.roundRect(0, 0, w, h, 26)); }),
  // A strip that seals the lid shut. Once the game is out, the seal is torn.
  seal: (g, s) => sheet(380, 780, (x, w, h) => { const sale = s.kind === 'sale', ink = sale ? '#fff' : INK, c = w / 2; grain(x, w, h, sale ? LOUD.sale : '#fbfaf7'); x.fillStyle = sale ? '#fff' : LOUD.sale; x.fillRect(16, 0, 10, h); x.fillRect(w - 26, 0, 10, h); const o = { a: 'center', max: w - 80, ink };
    if (sale) { tall(x, 'SALE', c, 190, 150, o); tall(x, s.big, c, 390, 210, o); x.fillStyle = '#fff'; x.fillRect(50, 430, w - 100, 6); tall(x, s.now, c, 570, 150, o); const a = tall(x, s.was || '', c, 670, 80, { ...o, b: 600 }); strike(x, c - a / 2, 644, a, '#fff'); }
    else if (s.kind === 'out') { tall(x, s.big === 'TODAY' ? 'OUT' : 'OUT', c, 420, 230, o); tall(x, s.big === 'TODAY' ? 'TODAY' : 'NOW', c, 590, 200, o); mono(x, shortDay(g), c, 680, 48, { a: 'center', b: 500, max: w - 90 }); }
    else { mono(x, 'SEALED', c, 110, 54, { a: 'center' }); mono(x, 'UNTIL', c, 170, 54, { a: 'center' }); tall(x, g.date ? monthOf(g) : 'DATE', c, 322, 150, o); tall(x, g.date ? dayOf(g) : 'TBA', c, 540, 260, o); x.fillStyle = INK; x.fillRect(50, 580, w - 100, 6); tall(x, s.kind === 'wait' ? s.big + ' ' + waitWord(s) : 'SOON', c, 690, 104, o); }
    if (s.kind === 'out') cut(x, () => { let k = 9; const next = () => (k = (k * 73 + 41) % 97) / 97; x.moveTo(0, 20); x.lineTo(w, 20); x.lineTo(w, 96); for (let i = 12; i >= 0; i--) x.lineTo(w * i / 12, 78 + next() * 40 + (12 - i) * 4); x.closePath(); x.moveTo(0, 262); for (let i = 0; i <= 14; i++) x.lineTo(w * i / 14, 214 + next() * 46 - i * 3); x.lineTo(w, h); x.lineTo(0, h); x.closePath(); }); }),
  stamp: (g, s, art) => sheet(620, 760, (x, w, h) => { grain(x, w, h, '#fbfaf7'); cover(x, art, 46, 46, w - 92, 440, .35); x.strokeStyle = INK; x.lineWidth = 3; x.strokeRect(46, 46, w - 92, 440); const red = s.kind === 'sale' ? LOUD.sale : INK; if (s.kind === 'sale') { tall(x, s.now, 46, 652, 190, { max: 350, ink: red }); tall(x, s.big, w - 46, 584, 92, { a: 'right', ink: red }); const a = tall(x, s.was || '', w - 46, 652, 62, { a: 'right', b: 600 }); strike(x, w - 46 - a, 632, a); } else { const a = tall(x, s.kind === 'wait' ? s.big : s.kind === 'out' ? 'OUT' : 'SOON', 46, 652, 200, { max: 400 }); tall(x, s.kind === 'wait' ? waitWord(s) : s.kind === 'out' ? (s.big === 'TODAY' ? 'TODAY' : 'NOW') : '', 46 + a + 18, 584, 84, { max: w - a - 110 }); tall(x, s.kind === 'wait' ? 'TO GO' : '', 46 + a + 18, 652, 70, { max: w - a - 110, b: 600 }); } mono(x, shortDay(g, true), 46, 700, 32, { b: 500 });
    cut(x, () => { x.rect(0, 0, w, h); const hole = (a, b) => { x.moveTo(a + 13, b); x.arc(a, b, 13, 0, 7, true); }; for (let i = 0; i <= 15; i++) { hole(i * w / 15, 0); hole(i * w / 15, h); } for (let i = 1; i < 18; i++) { hole(0, i * h / 18); hole(w, i * h / 18); } }); }),
  mark: (g, s) => sheet(760, 420, (x, w, h) => { x.strokeStyle = 'rgba(20,20,26,.86)'; x.lineWidth = 8; x.beginPath(); x.arc(208, 210, 180, 0, 7); x.stroke(); x.lineWidth = 5; x.beginPath(); x.arc(208, 210, 122, 0, 7); x.stroke(); for (let k = 0; k < 5; k++) { x.lineWidth = 9; x.beginPath(); for (let i = 0; i <= 40; i++) x[i ? 'lineTo' : 'moveTo'](396 + i * 9, 90 + k * 60 + Math.sin(i / 3.2) * 13); x.stroke(); } const c = { a: 'center', ink: 'rgba(20,20,26,.9)' }; tall(x, g.date ? shortDay(g) : 'SOON', 208, 226, 84, { ...c, max: 200 }); tall(x, g.date ? g.date.slice(0, 4) : '', 208, 284, 62, { ...c, b: 600 }); x.save(); x.fillStyle = 'rgba(20,20,26,.9)'; arcWords(x, s.kind === 'sale' ? 'STEAM  SALE' : s.kind === 'out' ? 'RELEASED' : 'COMING SOON', 208, 210, 151); x.restore(); }),
  // Everything on one small sticker, readable without pointing at it.
  note: (g, s) => sheet(640, 470, (x, w, h) => { const ink = ON[s.kind], sale = s.kind === 'sale'; grain(x, w, h, LOUD[s.kind]);
    if (s.kind === 'wait') { x.font = COND(300); const a = x.measureText(s.big).width; x.font = COND(170); const b = Math.min(w - 90 - a, x.measureText(waitWord(s)).width), l = (w - a - b - 20) / 2; tall(x, s.big, l, 262, 300, { ink }); tall(x, waitWord(s), l + a + 20, 262, 170, { max: b + 1, ink }); }
    else tall(x, sale ? s.big : s.kind === 'tba' ? 'SOON' : s.big === 'TODAY' ? 'OUT TODAY' : 'OUT NOW', w / 2, 250, 290, { a: 'center', max: w - 60, ink });
    x.fillStyle = ink; x.globalAlpha = .35; x.fillRect(34, 296, w - 68, 5); x.globalAlpha = 1;
    if (sale) { const a = tall(x, s.now, 34, 424, 158, { ink, max: 330 }), b = tall(x, s.was || '', w - 34, 424, 118, { a: 'right', ink, b: 600, max: w - a - 100 }); strike(x, w - 34 - b, 386, b, ink); }
    else tall(x, g.date ? shortDay(g) : 'NO DATE YET', w / 2, 424, 158, { a: 'center', ink, max: w - 60 });
    x.strokeStyle = '#fbfaf7'; x.lineWidth = 28; x.beginPath(); x.roundRect(0, 0, w, h, 40); x.stroke(); cut(x, () => x.roundRect(0, 0, w, h, 40)); }),
  burst: (g, s) => sheet(720, 720, (x, w, h) => { const ink = ON[s.kind], c = w / 2, o = { a: 'center', ink }; grain(x, w, h, LOUD[s.kind]); x.strokeStyle = ink; x.lineWidth = 6; x.beginPath(); x.arc(c, c, 276, 0, 7); x.stroke(); if (s.kind === 'sale') { tall(x, 'SALE', c, 208, 104, { ...o, max: 300 }); tall(x, s.big, c, 436, 250, { ...o, max: 500 }); tall(x, s.now, c, 560, 118, { ...o, max: 330 }); } else if (s.kind === 'wait') { tall(x, 'OUT IN', c, 206, 96, { ...o, max: 300 }); tall(x, s.big, c, 450, 290, { ...o, max: 490 }); tall(x, waitWord(s), c, 566, 116, o); } else { tall(x, s.kind === 'out' ? 'OUT' : 'COMING', c, 360, 230, { ...o, max: 490 }); tall(x, s.kind === 'out' ? (s.big === 'TODAY' ? 'TODAY' : 'NOW') : 'SOON', c, 540, 200, { ...o, max: 430 }); }
    cut(x, () => { const n = 26; for (let i = 0; i <= n * 2; i++) { const a = i / n * Math.PI, q = i % 2 ? 318 : 358; x.lineTo(c + Math.cos(a) * q, c + Math.sin(a) * q); } }); }),
  // Folded around the edge: the big number on the front, the date on the spine.
  fold: (g, s) => sheet(900, 380, (x, w, h) => { const ink = ON[s.kind]; grain(x, w, h, LOUD[s.kind]); if (s.kind === 'sale') { tall(x, s.big, 44, 304, 330, { max: 500, ink }); tall(x, s.now, w - 40, 186, 140, { a: 'right', ink, max: 330 }); const a = tall(x, s.was || '', w - 40, 300, 92, { a: 'right', ink, b: 600 }); strike(x, w - 40 - a, 268, a, ink); } else if (s.kind === 'wait') { const a = tall(x, s.big, 44, 304, 340, { max: 500, ink }); tall(x, waitWord(s), 44 + a + 28, 180, 140, { ink }); tall(x, shortDay(g), 44 + a + 28, 304, 120, { ink, max: w - a - 110 }); } else tall(x, s.kind === 'out' ? (s.big === 'TODAY' ? 'OUT TODAY' : 'OUT NOW') : 'COMING SOON', 44, 290, 290, { ink, max: w - 90 }); cut(x, () => { x.moveTo(0, 0); x.lineTo(w - 90, 0); x.lineTo(w, h / 2); x.lineTo(w - 90, h); x.lineTo(0, h); }); }),
  edge: (g, s) => sheet(170, 380, (x, w, h) => { grain(x, w, h, LOUD[s.kind]); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, 0, w, h); x.translate(w / 2, h / 2); x.rotate(Math.PI / 2); tall(x, s.kind === 'sale' ? 'SALE' : g.date ? shortDay(g) : 'SOON', 0, 34, 100, { a: 'center', ink: ON[s.kind], max: h - 40 }); }),
};
// ---- The release and sale sticker: cut-out words ----
// Two levels of dark text: black for the news, grey for the date and the old price. Colour only on the disc and the discount.
const WORD = { ink: '#17181f', soft: '#717682', disc: '#2459ff', sale: '#e8520c' };
// Lettering to choose from. `k` squeezes the width a little; every font is scaled so its capitals are equally tall.
export const FACES = { lilita: ['400', 'Lilita One', .92], rubik: ['800', 'Rubik', .96], archivo: ['400', 'Archivo Black', .92], anton: ['400', 'Anton', 1.06], site: ['700', 'Instrument Sans', .98], chakra: ['700', 'Chakra Petch', 1] };
const faceFont = (f, z) => `${FACES[f][0]} ${z}px "${FACES[f][1]}", "Instrument Sans", sans-serif`;
const ruler = document.createElement('canvas').getContext('2d'), capsOf = (f) => { ruler.font = faceFont(f, 100); return 72 / (ruler.measureText('H').actualBoundingBoxAscent || 72); };
// A cut line follows words smoothly, it does not wobble around every letter: soften the shape, then make its edge crisp again.
// Phones and tablets: small cases get stickers drawn at the size they are seen, which is several times less work.
const TOUCH = matchMedia('(hover: none)').matches;
const lighter = (c, w, most) => { const k = most / (c.width / w); if (k >= 1) return c; const o = document.createElement('canvas'); o.width = Math.round(c.width * k); o.height = Math.round(c.height * k); const x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, o.width, o.height); return o; };
// It is worked out on a small copy, at most 360 across, and brought back to size: the line is smooth, so nothing is lost, and softening a big picture is slow.
const smooth = (c, r) => { const k = Math.min(1, 360 / Math.max(c.width, c.height)), w = Math.max(1, Math.round(c.width * k)), h = Math.max(1, Math.round(c.height * k)), o = document.createElement('canvas'); o.width = w; o.height = h; const x = o.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.shadowColor = '#000'; x.shadowBlur = r * 2 * k; x.shadowOffsetX = w * 2; x.drawImage(c, -w * 2, 0, w, h); const d = x.getImageData(0, 0, w, h), a = d.data; for (let i = 3; i < a.length; i += 4) { const v = Math.max(0, Math.min(1, (a[i] / 255 - .44) / .12)); a[i - 3] = a[i - 2] = a[i - 1] = 255; a[i] = v * 255; } x.putImageData(d, 0, 0);
  if (k === 1) return o; const big = document.createElement('canvas'); big.width = c.width; big.height = c.height; const y = big.getContext('2d'); y.imageSmoothingQuality = 'high'; y.drawImage(o, 0, 0, big.width, big.height); return big; };
const cutout = (g, s, f = 'anton', plain = false, Q = 3) => {
  const caps = capsOf(f), K = FACES[f][2], wide = (t, z, k = K) => { ruler.font = faceFont(f, z * caps); return ruler.measureText(t).width * k; };
  const words = [], under = [], over = [], P = 22; let W = 0, H = 0;
  const say = (t, l, y, z, c = WORD.ink, k = K) => { const w = wide(t, z, k); words.push({ t, l, y, z, c, k }); W = Math.max(W, l + w); H = Math.max(H, y); return l + w; };
  const dot = (x, a, b, q, c) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, q, 0, 7); x.fill(); };
  const disc = (a, b, q) => { under.push((x) => dot(x, a, b, q + 12, '#fff')); over.push((x) => { dot(x, a, b, q, WORD.disc); x.fillStyle = 'rgba(255,255,255,.45)'; for (const t of [-1.05, 2.09]) { x.beginPath(); x.moveTo(a, b); x.arc(a, b, q, t, t + .85); x.fill(); } dot(x, a, b, q * .38, '#fff'); dot(x, a, b, q * .2, WORD.ink); }); return a + q; };
  const pad = (a, b, q) => { under.push((x) => dot(x, a, b, q + 12, '#fff')); over.push((x) => { dot(x, a, b, q, WORD.ink); const n = q * .26, f = q * .71; x.fillStyle = '#fff'; x.fillRect(a - n, b - f, n * 2, f * 2); x.fillRect(a - f, b - n, f * 2, n * 2); }); return a + q; };
  if (s.kind === 'sale') {
    const e = say(s.big.replace('%', ''), 0, 62, 86, WORD.sale) + 20, bar = (x) => { x.beginPath(); x.moveTo(e - 2, 60); x.lineTo(e + 38, 2); x.stroke(); }, rings = [[e, 14], [e + 38, 48]];
    under.push((x) => { x.strokeStyle = '#fff'; x.lineWidth = 36; bar(x); rings.forEach(([a, b]) => dot(x, a, b, 29, '#fff')); });
    over.push((x) => { x.strokeStyle = WORD.sale; x.lineWidth = 11; bar(x); rings.forEach(([a, b]) => { dot(x, a, b, 16, WORD.sale); x.strokeStyle = '#fff'; x.lineWidth = 4; x.beginPath(); x.arc(a, b, 9, 0, 7); x.stroke(); }); });
    W = Math.max(e + 54, wide(s.now || '', 48), wide('was ' + s.was, 30)); const mid = W / 2;
    if (s.now) say(s.now, mid - wide(s.now, 48) / 2, 113, 48); if (s.was) say('was ' + s.was, mid - wide('was ' + s.was, 30) / 2, 146, 30, WORD.soft);
  } else if (s.kind === 'wait') {
    under.push((x) => { x.fillStyle = '#fff'; x.beginPath(); x.roundRect(-14, -14, 74, 96, 14); x.fill(); });
    over.push((x) => { x.save(); x.translate(-16, -24); x.lineJoin = 'round'; x.strokeStyle = x.fillStyle = WORD.ink; x.lineWidth = 6; x.stroke(new Path2D('M16 24 h46 v10 q0 14 -14 24 q14 10 14 24 v10 h-46 v-10 q0 -14 14 -24 q-14 -10 -14 -24z')); x.fill(new Path2D('M27 42 h24 q-3 8 -12 13 q-9 -5 -12 -13z M37.5 55 h3 v17 h-3z M22 88 q4 -14 17 -16 q13 2 17 16z')); x.restore(); });
    const e = say(s.big, 55, 66, 92) + 10, d = shortDay(g); say(waitWord(s), e, 33, 44); say(d, e, 67, 36, WORD.soft);
  } else if (s.kind === 'out') {
    const today = s.big === 'TODAY', d = shortDay(g); let e, a, b;
    if (today) { a = disc(33, 33, 33); say('UT', a + 5, 62, 82); e = say('T', 0, 120, 62); e = pad(e + 24, 98, 23); b = say('DAY', e + 2, 120, 62); }
    else { a = disc(33, 33, 33); say('UT', a + 6, 62, 82); e = say('N', 0, 132, 82); e = pad(e + 32, 103, 31); say('W', e + 2, 132, 82); }
    const y = today ? 156 : 170; say(d, Math.max(0, (W - wide(d, 42)) / 2), y + 5, 42, WORD.soft);
  } else { say('SOON', 0, 62, 82); const t = 'NO DATE YET'; say(t, Math.max(0, (W - wide(t, 30)) / 2), 96, 30, WORD.soft); }
  const map = sheet(Math.ceil((W + P * 2) * Q), Math.ceil((H + P * 2) * Q), (x) => { x.scale(Q, Q); x.translate(P, P); x.lineJoin = x.lineCap = 'round'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    const put = (how) => words.forEach((q) => { x.save(); x.translate(q.l, q.y); x.scale(q.k, 1); x.font = faceFont(f, q.z * caps); how(q); x.restore(); });
    const base = document.createElement('canvas'); base.width = x.canvas.width; base.height = x.canvas.height; { const y = base.getContext('2d'); y.scale(Q, Q); y.translate(P, P); y.lineJoin = y.lineCap = 'round'; y.textBaseline = 'alphabetic'; under.forEach((q) => q(y)); y.strokeStyle = y.fillStyle = '#fff'; for (const l of [28, 18, 10]) { y.lineWidth = l; words.forEach((q) => { y.save(); y.translate(q.l, q.y); y.scale(q.k, 1); y.font = faceFont(f, q.z * caps); y.strokeText(q.t, 0, 0); y.fillText(q.t, 0, 0); y.restore(); }); } }
    // White vinyl: one flat sheet, a hair darker toward the bottom, with the thin edge of the material showing below it.
    const cutLine = smooth(base, 9 * Q), dye = (paint) => { const c = document.createElement('canvas'); c.width = base.width; c.height = base.height; const y = c.getContext('2d'); y.drawImage(cutLine, 0, 0); y.globalCompositeOperation = 'source-in'; y.fillStyle = paint(y); y.fillRect(0, 0, c.width, c.height); return c; };
    x.save(); x.setTransform(1, 0, 0, 1, 0, 0); if (plain) x.drawImage(cutLine, 0, 0); else { x.drawImage(dye(() => '#b9b8b3'), 0, 2.5); x.drawImage(dye((y) => { const l = y.createLinearGradient(0, 0, base.width * .3, base.height); l.addColorStop(0, '#fbfaf7'); l.addColorStop(1, '#ecebe6'); return l; }), 0, 0); } x.restore();
    put((q) => { x.fillStyle = q.c; x.fillText(q.t, 0, 0); }); over.forEach((f) => f(x)); });
  return { map, w: W + P * 2, h: H + P * 2 };
};
// ---- The release and sale sticker in the site's own lettering ----
// The words say when, and the voice says how amped the game is (amp.s, 0 to 1: see tone() in hype.js). Purple is hype and nothing else:
// purple type once you have amped the game (amp.mine), and white on purple at ten of ten.
// A sticker is a flat cut-out with a thin dark line round it, and it throws no shadow. Sizes are in px on a case 300 wide.
const AMPD = { ink: '#08070B', volt: '#9327FF', lit: '#B45CFF', ember: '#FF6A2B', white: '#FBF5FF' }, CAPH = .675, LOUDFONT = '700 40px "Anybody"';
// The purple a case is dyed with as your hype for it grows. Plastic is lit, which makes a colour lighter and pinker, so it is dyed deeper and shines a little by itself: at ten it comes out as volt.
const NEON = new T.Color('#5B10E0'), GLOWS = .55, INKED = '#6418EC';
// With hype the case lights up as well, a tenth more with each one: neon purple light comes from behind it, and falls over the edges of its cover. WASH is how much of it the spine gets.
const HALO = .24, FOOT = .19, WASH = .5;
// That light: a thin bright edge, then a long soft fall. It reaches `out` past the sides, FOOT past the foot and `up` past the top, where a tall case has less room in its picture.
// It is one small sheet of three by three pieces: the corners keep their size and the pieces between them stretch, so it fits a case of any size, turned any way. It is drawn as gradients: nothing is blurred.
const AURA = [[0, 'rgba(222,184,255,.52)'], [.05, 'rgba(198,136,255,.36)'], [.14, 'rgba(172,98,255,.27)'], [.32, 'rgba(151,71,252,.175)'], [.56, 'rgba(137,55,246,.09)'], [.8, 'rgba(127,47,241,.03)'], [1, 'rgba(120,40,238,0)']];
const halos = new Map(), haloOf = (up, out) => { const key = up.toFixed(3) + '/' + out.toFixed(3); if (halos.has(key)) return halos.get(key);
  const U = 240, R = Math.round(out * U), F = Math.round(FOOT * U), V = Math.round(up * U), r = Math.round(ROUND * U), mid = 8, cw = r * 2 + mid, ch = cw, tw = cw + R * 2, th = ch + F + V, t = sheet(tw, th, (x) => {
    const fade = (g) => { AURA.forEach(([at, c]) => g.addColorStop(at, c)); return g; };
    const side = (x0, y0, x1, y1, l, t2, w2, h2) => { x.fillStyle = fade(x.createLinearGradient(x0, y0, x1, y1)); x.fillRect(l, t2, w2, h2); };
    side(R, 0, 0, 0, 0, V + r, R, ch - r * 2); side(R + cw, 0, R * 2 + cw, 0, R + cw, V + r, R, ch - r * 2); side(0, V, 0, 0, R + r, 0, cw - r * 2, V); side(0, V + ch, 0, V + ch + F, R + r, V + ch, cw - r * 2, F);
    for (const [cx, cy, sx, sy, reach] of [[R + r, V + r, -1, -1, V], [R + cw - r, V + r, 1, -1, V], [R + r, V + ch - r, -1, 1, F], [R + cw - r, V + ch - r, 1, 1, F]]) { x.save(); x.translate(cx, cy); x.scale(sx, sy * (r + reach) / (r + R)); x.fillStyle = fade(x.createRadialGradient(0, 0, r, 0, 0, r + R)); x.fillRect(0, 0, r + R, r + R); x.restore(); }
    x.fillStyle = AURA[0][1]; x.beginPath(); x.roundRect(R, V, cw, ch, r); x.fill(); });
  t.userData.cut = { u: [0, (R + r) / tw, (R + r + mid) / tw, 1], v: [1, 1 - (V + r) / th, (F + r) / th, 0] }; halos.set(key, t); return t; };
// Purple light on a cover: it comes in over the edges, strongest at the rim, and the middle keeps its colours. A copy of the cover in that light is laid over it and shows as far as the case is dyed.
// dx and dy: how far in the light reaches from the sides, and from the top and the foot.
const BLENDS = (() => { const x = document.createElement('canvas').getContext('2d'); x.globalCompositeOperation = 'screen'; return x.globalCompositeOperation === 'screen'; })();
// The light is soft: bright only right at the rim, then a long, faint fall.
const LIGHT = [[0, .66], [.16, .4], [.42, .17], [.72, .05], [1, 0]];
const lightIn = (x, l, t, w, h, o = 1, dx = w * .46, dy = h * .34) => { if (!BLENDS) return; x.save(); x.globalCompositeOperation = 'screen'; x.globalAlpha = o;
  const side = (x0, y0, x1, y1, a, b, c, d) => { const g = x.createLinearGradient(x0, y0, x1, y1); for (const [at, much] of LIGHT) g.addColorStop(at, `rgba(178,100,255,${much})`); x.fillStyle = g; x.fillRect(a, b, c, d); };
  side(l, 0, l + dx, 0, l, t, dx, h); side(l + w, 0, l + w - dx, 0, l + w - dx, t, dx, h); side(0, t, 0, t + dy, l, t, w, dy); side(0, t + h, 0, t + h - dy, l, t + h - dy, w, dy); x.restore(); };
const inLight = (src) => canvasOf(src.width, src.height, (x, w, h) => { x.drawImage(src, 0, 0); lightIn(x, 0, 0, w, h); });
// A back cover takes the same light as one small sheet with nothing under it. The graphics chip blends it over whatever is printed there, the way the copy above is made (screen),
// so a back is not printed a second time, and one sheet does for every case: the light is as wide and as high as the cover it lies on.
let lightMap = null; const lightSheet = () => lightMap ||= sheet(384, 480, (x, w, h) => { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); lightIn(x, 0, 0, w, h); });
const WIDTHS = [[50, 'ultra-condensed'], [62.5, 'extra-condensed'], [75, 'condensed'], [87.5, 'semi-condensed'], [100, 'normal'], [112.5, 'semi-expanded'], [125, 'expanded'], [150, 'extra-expanded']];
let stretches = false; // can this browser's canvas set how wide the letters are? Where it cannot, they are squeezed and pulled instead.
const voice = (z, wd, wg) => {
  if (!stretches) { ruler.font = 'ultra-condensed 700 100px "Anybody"'; const a = ruler.measureText('HAND').width; ruler.font = 'extra-expanded 700 100px "Anybody"'; stretches = ruler.measureText('HAND').width > a * 1.5; }
  const near = stretches ? WIDTHS.reduce((p, q) => Math.abs(Math.log(wd / q[0])) < Math.abs(Math.log(wd / p[0])) ? q : p) : WIDTHS[4];
  return { font: `${near[1]} ${Math.round(wg)} ${z}px "Anybody", "Instrument Sans", sans-serif`, k: wd / near[0] };
};
const SPACED = 'letterSpacing' in ruler;
// One line of type. `put` sets it with its right end at r and its foot on y.
const typeset = (t, z, wd, wg, sp = 0) => { const v = voice(z, wd, wg), gap = SPACED ? sp * z : 0; ruler.font = v.font; ruler.letterSpacing = gap + 'px'; const w = (ruler.measureText(t).width - gap) * v.k; ruler.letterSpacing = '0px';
  return { w, h: CAPH * z, put: (x, r, y, how) => { x.save(); x.translate(r - w, y); x.scale(v.k, 1); x.font = v.font; x.letterSpacing = gap + 'px'; how(x, t); x.restore(); } }; };
// One line where every letter has its own voice: `at` says how wide and how heavy the letter at q is (0 at the start of the line, 1 at its end).
const run = (t, z, at) => { ruler.letterSpacing = '0px';
  const all = [...t].map((ch, i, a) => { const q = a.length > 1 ? i / (a.length - 1) : 1, [wd, wg] = at(q, ch), v = voice(z, wd, wg), next = a[i + 1]; ruler.font = v.font; const w = ruler.measureText(ch).width, kern = next && next !== ' ' && ch !== ' ' ? ruler.measureText(ch + next).width - w - ruler.measureText(next).width : 0; return { ch, v, w: (w + kern) * v.k }; }), w = all.reduce((n, p) => n + p.w, 0);
  return { w, h: CAPH * z, put: (x, r, y, how) => { let l = r - w; all.forEach((p, i) => { x.save(); x.translate(l, y); x.scale(p.v.k, 1); x.font = p.v.font; how(x, p.ch, i); x.restore(); l += p.w; }); } }; };
// A game's voice, 0 to 1. At none every letter is narrow and light. At full each letter is wider and heavier than the one before it, like the wordmark.
const speak = (s) => (q, ch) => ch >= '0' && ch <= '9' ? [100 + 25 * s, 900] : [59.75 + s * (14.25 + 76 * q), 475 + s * (145 + 280 * q)];
const SHEETM = 7.5, EDGE = 1.3, ROOM = 20, LEAN = .3; // the sheet round the type, the dark line round the sheet, room round a sticker for the ring that leaves it, and how far a slanted edge leans (as the bolt does)
// A headline's size is set for the loudest it can get, so more hype makes a sticker wider and never taller.
const headSizes = new Map(), headSize = (t, most) => { const key = most + '|' + t; let z = headSizes.get(key); if (!z) { z = most + .5; do { z -= .5; } while (run(t, z, speak(1)).w > 152 && z > 14); headSizes.set(key, z); } return z; };
// What a sticker says, set for one voice (S): the sheet cut round its lines, and its type. x runs right from the sheet's left edge, y down from its top.
function layOf(g, s, S) {
  const M = SHEETM, d = g.date ? new Date(g.date + 'T00:00:00Z') : null, day = shortDay(g), part = (o) => d.toLocaleDateString('en-US', { timeZone: 'UTC', ...o }).toUpperCase(), rows = [];
  let W = 0, H = 0, edge = null;
  const pen = (x, t) => x.fillText(t, 0, 0), say = (line, r, y, which, a = 1) => rows.push((x, look) => { x.globalAlpha = a; x.fillStyle = look[which]; line.put(x, r, y, pen); x.globalAlpha = 1; });
  // A big line over a caption, both flush right. One cut goes round the two lines, and every corner of it is rounded, the inside one of the step too.
  const stack = (big, cap, gap = 7) => {
    const wide = Math.max(big.w, cap ? cap.w : 0), yB = M + big.h, yC = cap ? yB + gap + cap.h : yB, e = 1.5; W = wide + M * 2; H = yC + M;
    const top = e, foot = H - e, right = W - e, xT = W - big.w - M * 2 + e, xB = cap ? W - cap.w - M * 2 + e : xT, step = xT <= xB ? yB + M - e : yC - (cap ? cap.h : 0) - M + e; // step: where the wider line's sheet ends and the narrower one's goes on
    const pts = Math.abs(xT - xB) > .02 ? [[xT, top], [right, top], [right, foot], [xB, foot], [xB, step], [xT, step]] : [[xT, top], [right, top], [right, foot], [xT, foot]], n = pts.length, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    edge = new Path2D(); edge.moveTo(xT, (top + (n > 4 ? step : foot)) / 2);
    for (let i = 0; i < n; i++) { const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n]; edge.arcTo(b[0], b[1], c[0], c[1], Math.min(6, far(a, b) / 2, far(b, c) / 2)); }
    edge.closePath(); return { r: M + wide, yB, yC };
  };
  const head = (t, most) => run(t, headSize(t, most), speak(S));
  // The line under it speaks up with the headline, and is never much wider than it.
  const under = (t, big) => { const z = 13.5 + 2.5 * S, set = (v) => typeset(t, v, 72 + 20 * S, 660 + 170 * S, .035), l = set(z), most = Math.max(big.w, 122); return l.w > most ? set(Math.max(10.5, z * most / l.w)) : l; };
  const two = (big, cap) => { const at = stack(big, cap); say(big, at.r, at.yB, 'ink'); say(cap, at.r, at.yC, 'cap'); };
  if (s.kind === 'sale') { // a deeper cut is set wider
    const off = parseInt(String(s.big).replace(/\D/g, ''), 10) || 0, wd = Math.min(150, 76 + off * .9); let z = 57, big; do { z -= 1; big = typeset('\u2212' + off + '%', z, wd, 840, -.01); } while (big.w > 124 && z > 30);
    const now = s.now ? typeset(s.now, 18, 88, 860, .01) : null, was = s.was ? typeset(s.was, 14, 80, 650, .01) : null, join = now && was ? 7 : 0, wC = (now ? now.w : 0) + join + (was ? was.w : 0);
    const at = stack(big, wC ? { w: wC, h: CAPH * 18 } : null, Math.max(5, big.h * .17)), y = at.yC; say(big, at.r, at.yB, 'ink');
    if (now) say(now, at.r - (was ? was.w + join : 0), y, 'ink');
    if (was) { say(was, at.r, y, 'ink', .7); rows.push((x, look) => { x.globalAlpha = .82; x.fillStyle = look.ink; x.fillRect(at.r - was.w - 1, y - CAPH * 14 * .5 - .8, was.w + 2, 1.6); x.globalAlpha = 1; }); }
  } else if (s.kind === 'wait') {
    const n = +s.big || 1;
    if (n === 1) { const big = head('TOMORROW', 30.5); two(big, under(part({ weekday: 'short' }) + ' \u00b7 ' + day, big)); }
    else { // days for two months, then months, then years
      const months = n > 60 ? Math.round(n / 30.44) : 0, years = months >= 24 ? Math.round(n / 365.25) : 0, lead = String(years || months || n), big = head(lead + (years ? ' YEARS' : months ? ' MONTHS' : ' DAYS'), n < 10 ? 44 : 40);
      two(big, under(months ? shortDay(g, n > 300) : part({ weekday: 'short' }) + ' \u00b7 ' + day, big)); }
  } else if (s.kind === 'out') { const now = s.big === 'TODAY', big = head(now ? 'TODAY' : 'OUT NOW', now ? 40.5 : 28.5); two(big, under(now ? 'OUT NOW' : 'RELEASED ON ' + day, big)); }
  else { const big = typeset('NO DATE YET', 19, 52, 520, .04), at = stack(big, null); say(big, at.r, at.yB, 'ink'); }
  return { W, H, edge, type: (x, look) => rows.forEach((r) => r(x, look)) };
}
// A sticker's colours. It is black on white until you amp its game, then its type is purple, and at ten of ten it is white on purple. A sale is ember.
const lookOf = (s, mine) => {
  if (s.kind === 'sale') return { vinyl: AMPD.ember, ink: AMPD.ink, cap: AMPD.ink };
  if (mine >= 10) return { vinyl: AMPD.volt, ink: AMPD.white, cap: AMPD.white };
  return { vinyl: AMPD.white, ink: mine > 0 ? AMPD.volt : AMPD.ink, cap: AMPD.ink };
};
const out3 = (t) => 1 - (1 - t) ** 3, inOut = (t) => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, part01 = (v) => Math.min(1, Math.max(0, v));
// What a sticker shows at moment p (0 to 1) of a change from one hype to another (each { s, mine }). The change lands with a hit: the sticker pumps
// once, like a speaker, its letters and colours change while it does, and when hype grew one purple ring leaves it.
const HIT = 540;
const hitOf = (s, a, b, p) => {
  const from = lookOf(s, a.mine), to = lookOf(s, b.mine), same = from.vinyl === to.vinyl && from.ink === to.ink;
  if (p >= 1 || (a.s === b.s && a.mine === b.mine && same)) return { S: b.s, look: to, scale: 1, ring: 0 };
  const up = b.mine > a.mine || (b.mine === a.mine && b.s >= a.s) ? 1 : -1, hit = p < .18 ? out3(p / .18) : (1 - (p - .18) / .82) ** 2.6;
  return { S: a.s + (b.s - a.s) * out3(part01(p / .36)), look: from, next: same ? null : to, wipe: inOut(part01(p / .42)), dir: up, scale: 1 + (up > 0 ? .08 : -.045) * hit, ring: up > 0 ? part01((p - .06) / .94) : 0 };
};
// A sticker on a canvas of its own, drawn again whenever it changes: once at rest, and for every frame while a change of hype lands.
// `fit(W)` says how large a sticker W wide is on its case, as a share of the largest a sticker gets. Every game can be hyped, so every sticker keeps room for the ring.
function tagOf(g, s, Q, fit) {
  const k = Q * 1.548, room = ROOM, most = [0, .5, 1].map((S) => layOf(g, s, S));
  const c = document.createElement('canvas'); c.width = Math.ceil((Math.max(...most.map((l) => l.W)) + 2 + room * 2) * k); c.height = Math.ceil((Math.max(...most.map((l) => l.H)) + 2 + room * 2) * k);
  const x = c.getContext('2d'), map = new T.CanvasTexture(c); map.colorSpace = T.SRGBColorSpace; map.anisotropy = 8;
  // f: the voice (S), the colours (look) and, while they change, the colours they turn into (next), how far those have come (wipe) and from which side (dir), and how far the ring has gone (0 to 1)
  const paint = (f) => {
    const L = layOf(g, s, f.S), size = fit(L.W), kf = k * size;
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.clearRect(0, 0, c.width, c.height);
    x.setTransform(kf, 0, 0, kf, c.width - room * k - L.W * kf, room * k); x.lineJoin = x.lineCap = 'round'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    if (f.ring > 0 && f.ring < 1) { // the ring goes on first, so that the part of it under the sticker can be taken away again
      const e = f.ring, far = 2 + 15 * out3(e), thick = 2.8 - 2.2 * e;
      x.globalAlpha = .95 * (1 - e) ** 1.5; x.strokeStyle = AMPD.lit; x.lineWidth = far * 2; x.stroke(L.edge); x.globalAlpha = 1;
      x.globalCompositeOperation = 'destination-out'; x.lineWidth = Math.max(.01, (far - thick) * 2); x.stroke(L.edge); x.fill(L.edge); x.globalCompositeOperation = 'source-over';
    }
    x.strokeStyle = 'rgba(8,7,11,.92)'; x.lineWidth = EDGE * 2; x.stroke(L.edge);
    const face = (look) => { x.fillStyle = look.vinyl; x.fill(L.edge); L.type(x, look); };
    face(f.look);
    if (f.next) { // the new colours run in across the old ones, behind a slanted edge
      const at = f.dir > 0 ? -20 + (L.W + 40) * f.wipe : L.W + 20 - (L.W + 40) * f.wipe, far = at - f.dir * (L.W + 400), lean = (L.H / 2 + 12) * LEAN, p = new Path2D();
      p.moveTo(at + lean, -12); p.lineTo(at - lean, L.H + 12); p.lineTo(far, L.H + 12); p.lineTo(far, -12); p.closePath(); x.save(); x.clip(p); face(f.next); x.restore();
    }
    map.needsUpdate = true; return { W: L.W, H: L.H, size };
  };
  return { map, room, time: HIT, CW: c.width / k, CH: c.height / k, show: (a, b, p) => { const f = hitOf(s, a, b, p), at = paint(f); return { ...at, scale: f.scale }; } };
}
export { cutout };
const arcWords = (x, t, cx, cy, rad) => { x.font = COND(50); x.textAlign = 'center'; x.textBaseline = 'middle'; const all = [...t].reduce((n, c) => n + (x.measureText(c).width + 5) / rad, 0); let a = -all / 2; for (const c of t) { const w = (x.measureText(c).width + 5) / rad; x.save(); x.translate(cx, cy); x.rotate(a + w / 2); x.fillText(c, 0, -rad); x.restore(); a += w; } };

// ---- Games on one platform use that platform's real case ----
// Proportions are the real ones: PlayStation and Xbox 135 x 170 mm, Switch and Switch 2 about 104 x 170, PC the taller 135 x 190 DVD case.
const REAL = {
  PlayStation: { w: 1.3, h: 1.637, d: .135, shell: { color: '#0b46d0', opacity: .9 }, inside: '#0b1f5c', band: .105, paper: '#f6f7f9', ink: '#0b0b0d', words: ['ps5'], spine: '#0b46d0' },
  Xbox: { w: 1.3, h: 1.637, d: .135, shell: { color: '#12a012', opacity: .9 }, inside: '#0c3a10', words: ['series'], spine: '#107c10' },
  Switch: { w: 1.162, h: 1.9, d: .123, shell: { color: '#d9dce1', opacity: 1 }, inside: '#c9cdd4', tab: '#e60012', spine: '#e60012' },
  'Switch 2': { w: 1.162, h: 1.9, d: .123, shell: { color: '#e4000f', opacity: .92 }, inside: '#7a0a12', band: .105, mid: true, paper: '#e60012', ink: '#fff', spine: '#e60012' }, // its logo sits in the middle of the red strip
  PC: { w: 1.3, h: 1.83, d: .135, shell: { color: '#0b0c0f', opacity: 1 }, inside: '#17181c', band: .07, paper: '#0b0c0f', ink: '#fff', label: 'PC', spine: '#0b0c0f' },
};
// PS5 cases have a white band, PS4 cases a blue one. A game on both says both, and one whose model is not known is taken for PS5.
const PS4 = { words: ['ps4'], paper: '#0f4bbf', ink: '#fff' };
const realOf = (p, g) => p !== 'PlayStation' ? REAL[p] : { ...REAL[p], ...(g.ps?.length > 1 ? { words: ['ps5', 'ps4'] } : g.ps?.[0] === 'PS4' ? PS4 : {}) };
const DESK = ['PC', 'Mac', 'Linux'];
export const soloOf = (g) => { const p = g.platforms || []; return !p.length ? (String(g.id)[0] === 's' ? 'PC' : null) : p.every((q) => DESK.includes(q)) ? 'PC' : p.length === 1 && REAL[p[0]] ? p[0] : null; };
// The art decides the size. The box is cut so the whole cover fits, using the closest of these shapes when it is within 4%:
// tall Switch, Steam 2:3, IGDB 3:4, PlayStation and Xbox, and square for DLC. Anything else keeps its own shape, within reason.
const SHAPES = [.61, 2 / 3, .75, .794, 1];
const shapeOf = (img) => { if (!img) return 2 / 3; const a = img.width / img.height, near = SHAPES.reduce((p, q) => Math.abs(q - a) < Math.abs(p - a) ? q : p); return Math.abs(near / a - 1) < .04 ? near : Math.min(1.05, Math.max(.58, a)); };
// A game on one console always gets the same size case. Games on several keep the shape of their art.
// Switch and Switch 2 cases are narrower. Every case has the same thin edge all around.
const ONE = { w: 1.3, h: 1.3 / .7 }, SLIM = { w: 1.3 / .7 * .612, h: 1.3 / .7 }, EVEN = { l: .0275, r: .0275, t: .0275 };
export const NARROW = SLIM.w / ONE.w;
const sized = (k, ratio) => { let w = 1.3 - .055, h = w / ratio / (1 - (k.band || 0)); const f = Math.min(1, (1.95 - .055) / h); w *= f; h *= f; return { ...k, w: w + .055, h: h + .055 }; };
// Where a cover is trimmed to a shorter window (a cartridge's label), keep the part with the most detail, which is usually the logo.
const keep = (img, ratio) => { const have = img.width / img.height; if (have >= ratio) return .5; const c = document.createElement('canvas'); c.width = 48; c.height = 72; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 48, 72); const d = x.getImageData(0, 0, 48, 72).data, rows = []; for (let j = 0; j < 72; j++) { let e = 0; for (let i = 6; i < 42; i++) { const o = (j * 48 + i) * 4; e += Math.abs(d[o] - d[o + 4]) + Math.abs(d[o + 1] - d[o + 5]) + Math.abs(d[o + 2] - d[o + 6]); } rows.push(e); } const n = Math.min(71, Math.round(72 * have / ratio)); let best = 0, most = -1; for (let o = 0; o <= 72 - n; o++) { let e = 0; for (let j = o; j < o + n; j++) e += rows[j]; if (e > most) { most = e; best = o; } } return best / (72 - n); };
const plain = (x, title, l, t, w, h) => { x.fillStyle = '#1d1f26'; x.fillRect(l, t, w, h); x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; const f = fitText(x, title, w * .84, 5, w * .1, w * .05); f.l.forEach((q, i) => x.fillText(q, l + w / 2, t + h / 2 + (i - (f.l.length - 1) / 2) * f.z * 1.15)); x.textAlign = 'left'; };
// After the maker's symbol comes the model's own wordmark: PS5, PS4, both with a rule between them, or Series X|S. A PC case just says PC.
// Answers where the lettering ends.
const words = (x, m, k, l, mid, z, ink) => { if (!k.words) { if (!k.label) return l; x.fillStyle = ink; x.font = `700 ${Math.round(z * .83)}px "Instrument Sans"`; x.fillText(k.label, l, mid + z * .05); return l + x.measureText(k.label).width; } k.words.forEach((id, i) => { if (i) { x.fillStyle = ink; x.globalAlpha = .45; x.fillRect(l + z * .17, mid - z * .26, Math.max(2, z * .04), z * .52); x.globalAlpha = 1; l += z * .38; } l += stamp(x, m[id], l, mid - z / 2, z, ink); }); return l; };
// A cover is never cut to fit its case. It lies whole in the middle of its window, and the colours of its own edges carry on over the room that is left: above and below it, or at both sides.
// `rim` is one edge of a cover as a few soft samples along its length, made in small steps down and stretched back, which every browser can do. `ramp` is the same, fading out across: it lets the cover's edge into that colour.
const rim = (art, side, n = 9) => { const tall = side === 'l' || side === 'r', m = n * 6, a = document.createElement('canvas'), b = document.createElement('canvas'); a.width = tall ? 1 : m; a.height = tall ? m : 1; b.width = tall ? 1 : n; b.height = tall ? n : 1;
  const sw = Math.max(1, Math.round(art.width * .02)), sh = Math.max(1, Math.round(art.height * .02)), xa = a.getContext('2d'), xb = b.getContext('2d'); xa.imageSmoothingQuality = xb.imageSmoothingQuality = 'high';
  if (side === 'l') xa.drawImage(art, 0, 0, sw, art.height, 0, 0, 1, m); else if (side === 'r') xa.drawImage(art, art.width - sw, 0, sw, art.height, 0, 0, 1, m); else if (side === 't') xa.drawImage(art, 0, 0, art.width, sh, 0, 0, m, 1); else xa.drawImage(art, 0, art.height - sh, art.width, sh, 0, 0, m, 1);
  xb.drawImage(a, 0, 0, b.width, b.height); return b; };
const ramp = (r, side) => { const tall = side === 'l' || side === 'r', R = 12, c = document.createElement('canvas'); c.width = tall ? R : r.width; c.height = tall ? r.height : R; const y = c.getContext('2d'); y.drawImage(r, 0, 0, c.width, c.height); y.globalCompositeOperation = 'destination-in';
  const g = y.createLinearGradient(side === 'r' ? R : 0, side === 'b' ? R : 0, side === 'l' ? R : 0, side === 't' ? R : 0); g.addColorStop(0, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)'); y.fillStyle = g; y.fillRect(0, 0, c.width, c.height); return c; };
const SOFT = .022, SHADE = .2; // how far a cover's edge is let into the colour, as a share of the window's shorter side; and how much darker that colour gets by the window's edge
const whole = (x, art, l, t, w, h) => { const a = art.width / art.height, fw = Math.min(w, h * a), fh = fw / a, dx = (w - fw) / 2, dy = (h - fh) / 2, fl = l + dx, ft = t + dy; x.imageSmoothingQuality = 'high'; x.drawImage(art, fl, ft, fw, fh); if (dx < 1 && dy < 1) return;
  const fe = Math.min(w, h) * SOFT, shade = (x0, y0, x1, y1, rl, rt, rw, rh) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(8,7,11,0)'); g.addColorStop(1, `rgba(8,7,11,${SHADE})`); x.fillStyle = g; x.fillRect(rl, rt, rw, rh); };
  x.save(); x.beginPath(); x.rect(l, t, w, h); x.clip();
  if (dy >= 1) { const a1 = rim(art, 't'), b1 = rim(art, 'b'); x.drawImage(a1, l, t, w, dy + 1); x.drawImage(ramp(a1, 't'), l, ft, w, fe); shade(0, ft, 0, t, l, t, w, dy); x.drawImage(b1, l, ft + fh - 1, w, dy + 1); x.drawImage(ramp(b1, 'b'), l, ft + fh - fe, w, fe); shade(0, ft + fh, 0, t + h, l, ft + fh, w, dy); }
  else { const a1 = rim(art, 'l'), b1 = rim(art, 'r'); x.drawImage(a1, l, t, dx + 1, h); x.drawImage(ramp(a1, 'l'), fl, t, fe, h); shade(fl, 0, l, 0, l, t, dx, h); x.drawImage(b1, fl + fw - 1, t, dx + 1, h); x.drawImage(ramp(b1, 'r'), fl + fw - fe, t, fe, h); shade(fl + fw, 0, l + w, 0, fl + fw, t, dx, h); }
  x.restore(); };
const realFront = (art, g, k, look, m, q) => { const h = Math.round(1000 * (k.h - k.edge.t * 2) / (k.w - k.edge.l - k.edge.r)); return sheet(Math.round(1000 * q), Math.round(h * q), (x) => { x.scale(q, q); const w = 1000, b = k.band ? Math.round(h * k.band) : 0; if (art) whole(x, art, 0, b, w, h - b); else plain(x, g.title, 0, b, w, h - b);
  x.textBaseline = 'middle'; x.textAlign = 'left'; const mark = m[look];
  if (b) { x.fillStyle = k.paper; x.fillRect(0, 0, w, b); const z = b * (k.mid ? .5 : .6), a = stamp(x, mark, k.mid ? (w - mark.w * z / 24) / 2 : 40, (b - z) / 2, z, k.ink); words(x, m, k, 40 + a + z * .27, b / 2, z, k.ink); }
  else if (k.tab) { x.fillStyle = k.tab; x.fillRect(0, 0, 226, 220); const z = 140; stamp(x, mark, (226 - mark.w * z / 24) / 2, 40, z); }
  else { const f = x.createLinearGradient(0, 0, 0, 230); f.addColorStop(0, 'rgba(0,0,0,.62)'); f.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = f; x.fillRect(0, 0, w, 230); const a = stamp(x, mark, 40, 36, 84); words(x, m, k, 40 + a + 22, 78, 76, '#fff'); } }); };
// The part of a console's front that is printed in the console's own colour (the band across the top, or the Switch's tab), once more in hype purple.
// It lies over the print and shows as far as the case is dyed. A PS5's band is white paper, so it has none.
// Answers the picture, and where it lies on the print: from its left edge and from its top, as shares of the print's width and height.
const realDye = (k, look, m, q) => { const h = Math.round(1000 * (k.h - k.edge.t * 2) / (k.w - k.edge.l - k.edge.r)), b = k.band ? Math.round(h * k.band) : 0, mark = m[look];
  if (!(b ? k.paper && k.paper !== REAL.PlayStation.paper : k.tab)) return null;
  const wide = b ? 1000 : 228, tall = (b || 220) + 2; // a hair over the print's own edge, so none of its colour is left along it
  const map = sheet(Math.round(wide * q), Math.round(tall * q), (x) => { x.scale(q, q); x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillStyle = AMPD.volt; x.fillRect(0, 0, wide, tall);
    if (b) { const z = b * (k.mid ? .5 : .6), a = stamp(x, mark, k.mid ? (1000 - mark.w * z / 24) / 2 : 40, (b - z) / 2, z, '#fff'); words(x, m, k, 40 + a + z * .27, b / 2, z, '#fff'); }
    else { const z = 140; stamp(x, mark, (226 - mark.w * z / 24) / 2, 40, z); } });
  return { map, w: wide / 1000, h: tall / h }; };
// ---- A game that is only sold as a download comes as the card shops hang on a peg, not in a case ----
// Laid out as Nintendo's cards are, for every console: white stock with a hole to hang it by, a band in the console's colour
// with its logo, the cover, and along the foot the shop the game is redeemed in. head, strip and foot are shares of the card's height.
// slot: the hole a shop's peg goes through. A long slot (how wide, how tall, how far its middle is from the top edge) with a rise in the middle of its
// upper side (how wide at its foot, how wide at its top, how high), which is what the card hangs from.
const PEG = { w: 1.3, h: 1.3 / .7, d: .016, r: .045, head: .125, strip: .118, foot: .088, slot: [.44, .066, .158, .156, .088, .046] };
const FLUSH = { l: 0, r: 0, t: 0 }, STOCK = '#f7f6f2', SCRATCH = document.createElement('canvas').getContext('2d');
// How each shop signs the foot of its card, in its own artwork (logos.svg). Nintendo's and Sony's are their whole logos, the bag with the name beside it:
// [mark, how tall against the others, how far down it the line of the name runs, a second part]. The others are the shop's mark, with its name set beside it.
const PEGSHOP = { 'Nintendo eShop': ['eshop', .88, .549], 'PlayStation Store': ['psstore', 1.14, .615, 'psstore-top'], 'Microsoft Store': ['msstore'], Steam: ['steam'], 'Epic Games Store': ['epic'], GOG: ['gog'] };
const pegGeo = (w, h, d, r, [sw, sh, sy, bw, tw, bh]) => { const s = new T.Shape(), a = w / 2, b = h / 2, q = Math.PI / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.absarc(a - r, -b + r, r, -q, 0, false); s.lineTo(a, b - r); s.absarc(a - r, b - r, r, 0, q, false); s.lineTo(-a + r, b); s.absarc(-a + r, b - r, r, q, 2 * q, false); s.lineTo(-a, -b + r); s.absarc(-a + r, -b + r, r, 2 * q, 3 * q, false);
  const o = new T.Path(), y = b - sy, e = sh / 2, c = sw / 2 - e, B = bw / 2, U = tw / 2, up = y + e, top = up + bh; o.moveTo(-c, y - e); o.lineTo(c, y - e); o.absarc(c, y, e, -q, q, false);
  o.lineTo(B, up); o.bezierCurveTo(B - (B - U) * .55, up, U + (B - U) * .3, top, U * .5, top); o.lineTo(-U * .5, top); o.bezierCurveTo(-U - (B - U) * .3, top, -B + (B - U) * .55, up, -B, up); // the rise: up its right side, along its top, down its left
  o.lineTo(-c, up); o.absarc(-c, y, e, q, 3 * q, false); s.holes.push(o);
  const body = new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 10 }), face = new T.ShapeGeometry(s, 10), uv = face.attributes.uv, p = face.attributes.position; body.translate(0, 0, -d / 2);
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return { body, face }; };
// The shop's line along the foot, from l.
const pegShop = (x, m, shop, l, mid, z) => { const [id, grow, on, more] = PEGSHOP[shop] || [];
  if (grow) { const t = mid - z * grow * on; if (more) stamp(x, m[more], l, t, z * grow, '#fff'); stamp(x, m[id], l, t, z * grow, '#fff'); return; }
  const at = id ? l + stamp(x, m[id], l, mid - z / 2, z, '#fff') + z * .32 : l;
  x.fillStyle = '#fff'; x.font = `700 ${Math.round(z * .62)}px "Instrument Sans"`; x.fillText(shop || 'Digital download', at, mid + z * .04); };
// The front. `dyed`: only what is printed in the console's colour, once more in hype purple, to lie over the print as far as the card is dyed (see realDye).
const pegFront = (art, g, k, look, m, q, shop, dyed) => { const W = 1000, h = Math.round(W * k.h / k.w), hd = Math.round(h * k.head), st = Math.round(h * k.strip), ft = Math.round(h * k.foot), tone = dyed ? AMPD.volt : k.tone;
  return sheet(Math.round(W * q), Math.round(h * q), (x) => { x.scale(q, q); x.textBaseline = 'middle'; x.textAlign = 'left';
    if (!dyed) { x.fillStyle = STOCK; x.fillRect(0, 0, W, h); if (art) whole(x, art, 0, hd + st, W, h - hd - st - ft); else plain(x, g.title, 0, hd + st, W, h - hd - st - ft); } // the stock above the band is left bare: only the hole is in it
    x.fillStyle = tone; x.fillRect(0, hd, W, st); x.fillRect(0, h - ft, W, ft + 1);
    // the console's logo and its model, in the middle of the band: laid out once unseen to learn how wide they are together
    const z = st * .56, mark = m[look], gap = z * .27, lay = (y, l) => { y.textBaseline = 'middle'; const a = stamp(y, mark, l, hd + (st - z) / 2, z, '#fff'), end = words(y, m, k, l + a + gap, hd + st / 2, z, '#fff'); return end > l + a + gap ? end - l : a; };
    lay(x, (W - lay(SCRATCH, 0)) / 2); pegShop(x, m, shop, 42, h - ft / 2, ft * .5); }); };
// The back: the game's name, the strip you scratch to find the code, and where to enter it. `dyed`: as for the front.
const pegBack = (g, k, m, shop, dyed) => { const W = 1000, h = Math.round(W * k.h / k.w), hd = Math.round(h * k.head), ft = Math.round(h * k.foot);
  return sheet(W, h, (x) => { x.textBaseline = 'middle'; x.textAlign = 'left'; if (!dyed) { x.fillStyle = STOCK; x.fillRect(0, 0, W, h); } x.fillStyle = dyed ? AMPD.volt : k.tone; x.fillRect(0, hd, W, 14); x.fillRect(0, h - ft, W, ft + 1);
    if (dyed) return pegShop(x, m, shop, 42, h - ft / 2, ft * .5);
    x.fillStyle = '#17161b'; const f = fitText(x, g.title, W - 120, 3, 66, 40); f.l.forEach((t, i) => x.fillText(t, 60, hd + 100 + i * f.z * 1.14)); let y = hd + 100 + f.l.length * f.z * 1.14 + 46;
    x.fillStyle = '#6a6772'; x.font = '700 26px "Instrument Sans"'; x.fillText('DOWNLOAD CODE', 60, y); y += 38;
    const s = x.createLinearGradient(60, y, W - 60, y + 150); s.addColorStop(0, '#c2c5cc'); s.addColorStop(.45, '#e3e5ea'); s.addColorStop(.55, '#a4a8b1'); s.addColorStop(1, '#cfd2d8'); x.fillStyle = s; x.beginPath(); x.roundRect(60, y, W - 120, 150, 16); x.fill();
    x.save(); x.clip(); x.strokeStyle = 'rgba(255,255,255,.28)'; x.lineWidth = 2; for (let i = -150; i < W; i += 13) { x.beginPath(); x.moveTo(i, y + 150); x.lineTo(i + 150, y); x.stroke(); } x.restore(); y += 150 + 58;
    x.fillStyle = '#17161b'; x.font = '600 34px "Instrument Sans"'; x.fillText('Scratch, then enter the code in ' + (PEGSHOP[shop] ? (/^(Steam|GOG)$/.test(shop) ? '' : 'the ') + shop : 'the shop') + '.', 60, y, W - 120);
    // a bar code down by the foot, its bars taken from the game's own number
    let n = [...String(g.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7), bx = 60; const by = h - ft - 60 - 130; x.fillStyle = '#17161b'; while (bx < 420) { n = (n * 1103515245 + 12345) >>> 0; const w2 = 3 + (n >>> 28) % 4 * 3; x.fillRect(bx, by, w2, 130); n = (n * 1103515245 + 12345) >>> 0; bx += w2 + 4 + (n >>> 28) % 3 * 4; }
    pegShop(x, m, shop, 42, h - ft / 2, ft * .5); }); };
// ---- The spine, printed like the real sleeves ----
// Switch 2: a red block with the little symbol and its 2, then the game's art with the title on it. PS5: a white block with the symbol and PS5
// on its side (PS4: blue). Series X|S and PC: a dark block. Switch: red all the way down. A game on several consoles: just the art and the title.
// The title reads from top to bottom, in the game's own logo when it has one.
const canvasOf = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d', { willReadFrequently: true }), w, h); return c; };
// A game's own title logo, for its spine: whole and in its own colours, with only the empty space around it cut off.
// What is measured here decides the ground it is given. It reads on dark if most of it is light, or if light lettering runs along it inside a dark rim (a shadow or an outline, which a dark ground swallows).
// A logo that is dark, dark inside a light outline, or light in one place only (a dark title beside a bright emblem) needs a light ground.
// `ink` is the colour of the lettering that has to stand out: its light parts on dark, its dark parts on light. `one` marks a logo in a single tone, and `tone` says how light that is.
// A logo in one dark ink without colour is printed in white, as its publisher would print it on a dark spine.
export function wordmark(img) {
  const q = Math.min(1, 1000 / img.naturalWidth), w = Math.round(img.naturalWidth * q), h = Math.round(img.naturalHeight * q), src = canvasOf(w, h, (x) => x.drawImage(img, 0, 0, w, h)), p = src.getContext('2d').getImageData(0, 0, w, h).data;
  const N = 24, on = new Float64Array(N), up = new Float64Array(N), lit = [0, 0, 0, 0], dim = [0, 0, 0, 0], clear = (i) => p[i + 3] <= 90; let n = 0, s = 0, s2 = 0, hue = 0, rim = 0, rimLit = 0, l = w, r = -1, t = h, b = -1;
  for (let y = 0, i = 0; y < h; y++) for (let c = 0; c < w; c++, i += 4) if (p[i + 3] > 90) { const L = p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11, k = c * N / w | 0, to = L >= 110 ? lit : dim; n++; s += L; s2 += L * L; hue += Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]); on[k]++; if (L >= 110) up[k]++; if (!c || !y || c === w - 1 || y === h - 1 || clear(i - 4) || clear(i + 4) || clear(i - w * 4) || clear(i + w * 4)) { rim++; if (L >= 110) rimLit++; } to[0] += p[i]; to[1] += p[i + 1]; to[2] += p[i + 2]; to[3]++; if (c < l) l = c; if (c > r) r = c; if (y < t) t = y; if (y > b) b = y; }
  if (!n || n > w * h * .92) return null; // empty, or a plain rectangle
  const mean = s / n, one = Math.sqrt(Math.max(0, s2 / n - mean * mean)) < 30, white = one && mean < 135 && hue / n < 40, bw = r - l + 1, bh = b - t + 1, k = Math.min(1, 1400 / bw, 220 / bh); let used = 0, lighted = 0;
  for (let i = 0; i < N; i++) if (on[i]) { used++; if (up[i] >= on[i] * .06) lighted++; }
  const dark = white || lit[3] >= n * .5 || (rimLit < rim * .5 && lighted >= used * .6), of = dark ? lit : dim;
  const out = canvasOf(Math.max(1, Math.round(bw * k)), Math.max(1, Math.round(bh * k)), (x, W, H) => { x.imageSmoothingQuality = 'high'; x.drawImage(src, l, t, bw, bh, 0, 0, W, H); if (white) { x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); } });
  out.one = one; out.tone = white ? 255 : mean; out.ground = dark ? 'dark' : 'light'; out.ink = white || !of[3] ? (dark ? [255, 255, 255] : [20, 20, 24]) : [of[0] / of[3], of[1] / of[3], of[2] / of[3]]; return out;
}
const inked = (c, ink) => canvasOf(c.width, c.height, (x) => { x.drawImage(c, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = ink; x.fillRect(0, 0, c.width, c.height); });
const lines = {}, lineOf = (u) => u ? lines[u] ||= pic(u).then((i) => { try { return i && wordmark(i); } catch { return null; } }) : Promise.resolve(null);
// What stands at the head of each console's spine: [paper, ink, how tall the block is in spine widths, the wordmark that runs down it].
const HEAD = { 'Switch 2': ['#e60012', '#fff', 0], Switch: ['#e60012', '#fff', 0], PlayStation: ['#f6f7f9', '#0b0b0d', 2.72], Xbox: ['#34373c', '#fff', 0, '#34373c'], PC: ['#0b0c0f', '#fff', 0] };
// How far apart two colours are to the eye: mostly by how light they are, and somewhat by their hue.
const far = (a, b) => { const ya = a[0] * .3 + a[1] * .59 + a[2] * .11, yb = b[0] * .3 + b[1] * .59 + b[2] * .11, dy = ya - yb, du = a[2] - ya - b[2] + yb, dv = a[0] - ya - b[0] + yb; return Math.sqrt(dy * dy + .3 * (du * du + dv * dv)); };
// Which band of a picture goes down a spine. It is cut across the picture, as long and as thin as the spine, and it is turned to read with the title.
// Of all the bands that could be cut, the one the logo reads best on is taken: far from the logo's own colour and quiet where the logo lies, and with something to see in the rest of it.
// `pics` are tried in order: the game's wide picture, which has no lettering on it, comes before its cover, which has the title. `long`: how many times longer than wide. `ink`: the colour of the lettering. `a`, `z`: where along it the logo lies, as shares of its length.
const bandOf = (pics, long, ink, a, z) => { let best = null;
  pics.forEach((img, late) => { if (!img) return; const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, sw = 120, sh = Math.max(4, Math.round(sw * ih / iw)), row = sw + 1, size = row * (sh + 1);
    const d = canvasOf(sw, sh, (x) => x.drawImage(img, 0, 0, sw, sh)).getContext('2d').getImageData(0, 0, sw, sh).data, Y = new Float64Array(size), Y2 = new Float64Array(size), R = new Float64Array(size), B = new Float64Array(size);
    for (let y = 0; y < sh; y++) { let s = 0, q = 0, sr = 0, sb = 0; for (let c = 0; c < sw; c++) { const i = (y * sw + c) * 4, L = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11, k = (y + 1) * row + c + 1; s += L; q += L * L; sr += d[i]; sb += d[i + 2]; Y[k] = Y[k - row] + s; Y2[k] = Y2[k - row] + q; R[k] = R[k - row] + sr; B[k] = B[k - row] + sb; } }
    const look = (x0, y0, x1, y1) => { x0 = Math.round(x0); x1 = Math.min(sw, Math.max(x0 + 1, Math.round(x1))); y0 = Math.round(y0); y1 = Math.min(sh, Math.max(y0 + 1, Math.round(y1))); const n = (x1 - x0) * (y1 - y0), sum = (T) => (T[y1 * row + x1] - T[y0 * row + x1] - T[y1 * row + x0] + T[y0 * row + x0]) / n, m = sum(Y), r = sum(R), b = sum(B); return [[r, (m - r * .3 - b * .11) / .59, b], Math.sqrt(Math.max(0, sum(Y2) - m * m))]; };
    for (const part of [1, .72]) { const bw = sw * part, bh = bw / long; if (bh > sh) continue; const nx = part < 1 ? 3 : 1, ny = Math.max(1, Math.min(14, Math.round((sh - bh) / Math.max(1, bh * .5)) + 1));
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const x0 = nx > 1 ? (sw - bw) * i / (nx - 1) : 0, y0 = ny > 1 ? (sh - bh) * j / (ny - 1) : (sh - bh) / 2;
        const [under, busy] = look(x0 + bw * a, y0, x0 + bw * z, y0 + bh), [, rich] = look(x0, y0, x0 + bw, y0 + bh), edge = ny > 2 && (j === 0 || j === ny - 1) ? 6 : 0;
        const score = Math.min(far(ink, under), 110) * .3 - busy * .6 + Math.min(rich, 50) * .5 - (rich < 8 ? 25 : 0) - edge - late * 30;
        if (!best || score > best.score) best = { score, img, x: x0 * iw / sw, y: y0 * ih / sh, w: bw * iw / sw, h: bh * ih / sh }; } } });
  return best; };
const lumOf = (c) => { const v = parseInt(c.slice(1), 16); return (v >> 16) * .3 + (v >> 8 & 255) * .59 + (v & 255) * .11; };
// `pics`: the pictures its art may be cut from, see bandOf(). `dyed`: the colour to print the console's own block in, in place of its own, for a case that is dyed with hype. `pale`: how much of the purple light its art gets, which comes in over its edges as on the cover.
export const spineOf = (g, k, solo, m, pics, line, dyed, pale = 0) => { const W = 136, H2 = Math.round(W * (k.h - .055) / (k.d - .03)); return canvasOf(W, H2, (x, w, h) => {
  // The block at the head is as tall as the strip across the top of the front, so the two meet at the fold. A PS5's is taller, as on the real sleeve.
  const head = solo ? HEAD[solo] : null, ps4 = solo === 'PlayStation' && k.words?.[0] === 'ps4', paper = dyed || (ps4 ? k.paper : head?.[0]), ink = dyed ? '#fff' : ps4 ? k.ink : head?.[1], S = w / (k.d - .03), hb = !head ? 0 : head[2] ? Math.round(head[2] * w) : k.band ? Math.round(k.band * (k.h - .055) * S) : 0, flat = solo === 'Switch' || solo === 'Xbox', red = solo === 'Switch', plain = flat ? dyed || head[3] || paper : '#15121c', len = h - hb, onLight = !flat && line?.ground === 'light'; let light = 0;
  x.imageSmoothingQuality = 'high'; x.fillStyle = plain; x.fillRect(0, 0, w, h);
  // The title stands in the middle: of the whole spine on a Switch 2 sleeve, and of what is left under the block on a PS5, Series X|S or PC one. On a Switch sleeve it is plain white lettering, as on the real ones, and follows close under the logo.
  // A logo that is nearly square is let further across the spine than a long one, so it does not get too small. On a spine without art a logo in one tone that would not show against it is printed in white.
  const whole = !head || solo === 'Switch 2', title = (top) => { const from = red ? top + Math.round(w * .42) : top + Math.round(h * .03), end = whole && !red ? h - from : h * .93, room = end - from; let long, put;
    if (line && !red) { const z = Math.min(w * (.58 + .22 * Math.min(1, Math.max(0, (3 - line.width / line.height) / 1.8))) / line.height, room / line.width), art = flat && line.one && Math.abs(line.tone - lumOf(plain)) < 70 ? inked(line, '#fff') : line; long = line.width * z; put = () => x.drawImage(art, 0, -line.height * z / 2, long, line.height * z); }
    else { const t = g.title.toUpperCase(); try { x.letterSpacing = '2px'; } catch { /* older browsers */ } let z = 58; do { x.font = `700 ${z}px "Instrument Sans"`; z -= 2; } while (x.measureText(t).width > room && z > 26); long = Math.min(room, x.measureText(t).width); put = () => { x.fillStyle = '#fff'; x.textBaseline = 'middle'; x.fillText(t, 0, 4, room); }; }
    return { at: red ? from : (from + end - long) / 2, long, put }; };
  // The art is a band cut across the game's wide picture and turned a quarter, so it reads the way the title does: its left end is at the head of the spine, and its top runs along the fold to the front.
  if (!flat && len > 0) { const t = title(!head ? 0 : solo === 'PC' ? hb || 122 : hb), a = Math.max(0, (t.at - hb) / len - .03), z = Math.min(1, (t.at + t.long - hb) / len + .03), ink = line?.ink || [255, 255, 255], band = bandOf(pics, len / w, ink, a, z);
    if (band) { x.save(); x.translate(w, hb); x.rotate(Math.PI / 2); x.drawImage(band.img, band.x, band.y, band.w, band.h, 0, 0, len, w); x.restore();
      // The art is veiled until the lettering stands far enough from it: toward dark under light lettering, toward light under dark lettering, and more where the art is busy.
      // The lighter the art was, the deeper the shadow the lettering gets further down.
      const d = x.getImageData(0, Math.round(hb + len * a), w, Math.max(1, Math.round(len * (z - a)))).data, sum = [0, 0, 0]; let n = 0, y1 = 0, y2 = 0; for (let i = 0; i < d.length; i += 68) { const L = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; sum[0] += d[i]; sum[1] += d[i + 1]; sum[2] += d[i + 2]; y1 += L; y2 += L * L; n++; }
      const under = sum.map((v) => v / n), L = y1 / n, busy = Math.sqrt(Math.max(0, y2 / n - L * L)), veil = onLight ? [250, 248, 255] : [8, 7, 11]; let o = onLight ? .14 : .1;
      const inkY = ink[0] * .3 + ink[1] * .59 + ink[2] * .11, need = Math.min(150, .62 * (onLight ? 250 - inkY : inkY));
      while (o < .7 && far(ink, under.map((v, i) => v + (veil[i] - v) * o)) < need) o += .04;
      o = Math.min(.74, o + .25 * Math.min(1, Math.max(0, (busy - 24) / 50)));
      // A little of it lies over the whole spine. The rest lies only under the logo and fades out past its ends, so the art keeps its colours.
      const all = Math.min(o, .24), more = (o - all) / (1 - all), ya = hb + len * a, yz = hb + len * z, pad = w * 1.5, span = yz - ya + pad * 2, ink2 = (q) => `rgba(${veil},${q})`;
      if (onLight) { x.fillStyle = ink2(all); x.fillRect(0, hb, w, len); }
      else { light = Math.min(1, Math.max(0, (L - 100) / 90)); const v = x.createLinearGradient(0, hb, 0, h); v.addColorStop(0, ink2(all)); v.addColorStop(.8, ink2(all * .9)); v.addColorStop(1, ink2(all * .5)); x.fillStyle = v; x.fillRect(0, hb, w, len); }
      if (more > .01) { const v = x.createLinearGradient(0, ya - pad, 0, yz + pad); v.addColorStop(0, ink2(0)); v.addColorStop(pad * .5 / span, ink2(more * .4)); v.addColorStop(pad / span, ink2(more)); v.addColorStop(1 - pad / span, ink2(more)); v.addColorStop(1 - pad * .5 / span, ink2(more * .4)); v.addColorStop(1, ink2(0)); x.fillStyle = v; x.fillRect(0, Math.max(hb, ya - pad), w, Math.min(h, yz + pad) - Math.max(hb, ya - pad)); }
      if (pale) lightIn(x, 0, hb, w, len, pale, w / 2); } }
  let top = 0;
  if (head) { const mark = m[LOOK[solo][2]], down = (id, y, across) => { const q = m[id], long = across * q.w / 24; x.save(); x.translate((w + across) / 2, y); x.rotate(Math.PI / 2); stamp(x, q, 0, 0, across, ink); x.restore(); return long; };
    if (hb) { x.fillStyle = paper; x.fillRect(0, 0, w, hb); }
    if (solo === 'Switch 2' && mark.parts) { // the symbol, and the 2 under it
      const a = 74 / 268.7, b = 58 / 272.3, y = (hb - 74 - 20 - 58) / 2; x.fillStyle = ink;
      x.save(); x.translate((w - 74) / 2, y - 4.13 * a); x.scale(a, a); x.fill(mark.parts[0]); x.restore();
      x.save(); x.translate((w - 209.4 * b) / 2 - 302.6 * b, y + 74 + 20 + .4 * b); x.scale(b, b); x.fill(mark.parts[1]); x.restore(); top = hb; }
    else if (solo === 'PlayStation') { const z = 77; stamp(x, mark, (w - mark.w * z / 24) / 2, 40, z, ink); down(ps4 ? 'ps4' : 'ps5', 40 + z + 34, 68); top = hb; }
    else if (solo === 'Xbox') { const z = 92; stamp(x, mark, (w - mark.w * z / 24) / 2, 40, z, ink); top = 40 + z + 30; top += down('series', top, 66); }
    else { const z = solo === 'Switch' ? 82 : 78, y = hb ? (hb - z) / 2 : 44; stamp(x, mark, (w - mark.w * z / 24) / 2, y, z, ink); top = hb || y + z; } }
  const t = title(top); x.save(); x.translate(w / 2, t.at); x.rotate(Math.PI / 2);
  if (onLight) { x.shadowColor = 'rgba(255,255,255,.85)'; x.shadowBlur = 12; t.put(); } // light comes up round dark lettering
  else if (!flat) { x.shadowColor = `rgba(0,0,0,${.6 + .3 * light})`; x.shadowBlur = 10 + 6 * light; for (let i = Math.round(light * 2); i > 0; i--) t.put(); } // drawn again, the shadow builds up under the letters
  t.put(); x.restore(); }); };
// Lets whatever else is waiting go first: a frame that is due, a touch. (A message arrives as soon as it can, where a timer would wait some ms more each time.)
const pause = () => new Promise((ok) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); ok(); }; c.port2.postMessage(0); });
const textureOf = (c) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; };

export async function createBoxes(ratio = .8, view = { z: 5.75, y: .3, look: -.03 }) {
  const m = await loadMarks(); await Promise.all(['600 50px "Instrument Sans"', '700 66px "Instrument Sans"', '500 34px "IBM Plex Mono"', AGEFONT].map((f) => document.fonts.load(f)));
  const r = new T.WebGLRenderer({ antialias: true, alpha: true }); addEventListener('pagehide', (e) => { if (!e.persisted) { r.dispose(); r.forceContextLoss(); } }); r.setClearColor(0, 0); r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.2; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(22, ratio, .1, 40); cam.position.set(0, view.y, view.z); cam.lookAt(0, view.look, 0);
  scene.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), .02).texture; scene.environmentIntensity = .6;
  const key = new T.SpotLight('#fff4e4', 90, 0, .5, .9); key.position.set(-1.1, 6.2, 4.2); key.castShadow = true; key.shadow.mapSize.set(TOUCH ? 512 : 1024, TOUCH ? 512 : 1024); key.shadow.radius = 8; key.shadow.bias = -.0006; key.shadow.normalBias = .02; const rim = new T.SpotLight('#9dbcff', 45, 0, .6, 1); rim.position.set(3.6, 2.6, -2.4); scene.add(key, rim);
  const floor = mesh(new T.PlaneGeometry(12, 12), new T.ShadowMaterial({ opacity: .45 }), 0, -H / 2, 0, false); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  const roof = view.y + Math.tan(Math.atan((view.look - view.y) / view.z) + 11 * Math.PI / 180) * (view.z + D / 2) + H / 2; // how tall a case can stand before it leaves the top of its picture
  const half = new RoundedBoxGeometry(W, H, D / 2, 4, .024), face = new T.PlaneGeometry(W - .055, H - .055), side = new T.PlaneGeometry(D - .03, H - .055), wrapGeo = new RoundedBoxGeometry(W + .014, H + .014, D + .014, 3, .02), steelGeo = new RoundedBoxGeometry(W, H, .13, 5, .03), discGeo = new T.RingGeometry(.085, .59, 96);
  const front = (mat, map) => [mesh(face, mat(new T.MeshBasicMaterial({ map, toneMapped: false })), 0, 0, D / 2 + .0012, false), mesh(face, sheen, 0, 0, D / 2 + .0022, false)];
  const sheen = new T.MeshPhysicalMaterial({ color: '#000', roughness: .5, specularIntensity: .25, clearcoat: .55, clearcoatRoughness: .1, blending: T.AdditiveBlending, transparent: true, depthWrite: false, envMapIntensity: .5 });
  const wrinkle = creases(); wrinkle.colorSpace = T.NoColorSpace;
  const film = new T.MeshPhysicalMaterial({ color: '#000', roughness: .16, clearcoat: 1, clearcoatRoughness: .08, bumpMap: wrinkle, bumpScale: 11, clearcoatNormalScale: new T.Vector2(1, 1), blending: T.AdditiveBlending, transparent: true, depthWrite: false, envMapIntensity: 2.4 });
  const steelBump = sheet(650, 975, (x, w, h) => { x.fillStyle = '#777'; x.fillRect(0, 0, w, h); x.strokeStyle = '#eee'; x.lineWidth = 5; x.filter = 'blur(2px)'; x.strokeRect(26, 26, w - 52, h - 52); x.filter = 'none'; for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(${Math.random() < .5 ? 0 : 255},${Math.random() < .5 ? 0 : 255},128,.05)`; x.fillRect(0, Math.random() * h, w, 1); } }); steelBump.colorSpace = T.NoColorSpace;

  const halves = {}; // case shapes, shared by every box of the same size
  async function build(g, kind, platform, first = [], q = 1) {
    // The case that opens is built while it is already flying to its page. Each of its pictures takes a few ms to print, and all of them in one go would hold the flight up for that long.
    // So the browser gets a turn between one and the next, to draw a frame if one is due.
    const breath = kind === 'spread' ? pause : () => {};
    // A closed case that is never turned round shows neither its back, nor its spine, nor the wide picture printed inside, so that picture is not fetched for it.
    // A case that is drawn small, on a shelf or in the lists sheet, takes a lighter copy of it: the same picture, framed the same, so its spine gets the same band as the big case on the game's page.
    const lean = kind === 'still' && !first.back && !first.loose && !first.turn && !first.spine, big = g.hero || g.wide, far0 = kind !== 'still' || first.back || !big ? big : big.replace('/t_1080p/', '/t_720p/').replace(/([?&]w=)1920\b/, '$11280');
    // The case that flies to its page (quick) is printed with what is on the device, and does not wait for more. Over a slow connection its wide picture and its logo took seconds to come,
    // and the card that was pressed hung in the air for as long. Each print is made with whatever has come by then: a picture that the browser has kept is there before the first one.
    // What was printed without is printed again when the picture has come: see `more`.
    const quick = kind === 'spread', farP = lean && g.poster ? null : pic(far0), lineP = first.spine ? lineOf(g.logo) : null;
    let wide = null, line = null, gotW = !quick || !farP, gotL = !quick || !lineP; if (quick) { farP?.then((w) => { gotW = true; wide = w; }, () => { gotW = true; }); lineP?.then((l) => { gotL = true; line = l; }, () => { gotL = true; }); }
    const img = await pic(g.poster); if (!quick) [wide, line] = await Promise.all([farP, lineP]); if (!wide && !img) { wide = await pic(far0); gotW = true; } // (a game with no cover is printed with its wide picture, and waits for that)
    // later: what was printed before a picture of its own had come, { w: its wide picture is still to come, l: its logo, f: prints it again }. due() notes one down as it is first printed.
    const later = [], due = (q) => { const w = !!q.w && !gotW, l = !!q.l && !gotL; if (w || l) later.push({ w, l, f: q.f }); }, swap = (skin, map) => { const old = skin.map; skin.map = map; old?.dispose(); };
    const look = LOOK[platform] || LOOK.PC, group = new T.Group(), own = []; // the title logo is only fetched for a case whose spine will be seen
    const mat = (x) => { own.push(x); return x; }, geos = [];
    const lookBack = (box, w, h, d, bg, cards) => { // adds the printed back; call the result again once the details have loaded
      const on = flow(first.all || g.platforms).map((q) => q.p), tall = 1000 * (h - .055) / (w - .055), geo = leaf(w - .055, h - .055), skin = mat(new T.MeshBasicMaterial({ map: backArt(g, null, wide || img, [], on, first.mine || [], m, tall, bg, cards), toneMapped: false })), p = mesh(geo, skin, 0, 0, -d / 2 - .002, false); geos.push(geo); p.rotation.y = Math.PI; box.add(p);
      let seen = null, fresh = gotW; // seen: what it was last told, to print it again with that. fresh: it was last printed with the wide picture there
      return Object.assign(async (info = seen) => { seen = info; const shots = (await Promise.all((info?.shots || []).slice(0, 6).map((q) => pic(q.small)))).filter(Boolean); fresh = gotW; swap(skin, backArt(g, info, wide || img, shots, on, first.mine || [], m, tall, bg, cards)); }, { panel: p, stale: () => !fresh });
    };
    if (['still', 'rise', 'side', 'open', 'flip', 'spread'].includes(kind)) {
      // peg: the game comes as a download card, { shop }. A card is for one console: the one asked for, else the first of yours the game is on. It has no case to open and nothing inside.
      const peg = first.card || null, mine = first.mine || [], on = flow(first.all || g.platforms).map((q) => q.p), list = on.length ? on : ['PC'], solo0 = soloOf({ ...g, platforms: first.all || g.platforms }), one = list.find((p) => mine.includes(p)) || list[0];
      const solo = solo0 || (peg ? (DESK.includes(one) ? 'PC' : one) : null), art = img || wide; if (peg) kind = 'still';
      const k = peg ? { ...realOf(solo, g), ...PEG, edge: FLUSH, shell: { color: STOCK, opacity: 1 }, inside: STOCK, band: PEG.head + PEG.strip, mid: true, tab: null, tone: LOOK[solo][1] } : { edge: EVEN, ...(solo ? { ...realOf(solo, g), ...(CARDS.includes(solo) ? SLIM : ONE) } : { ...sized({ d: .135 }, first.shape || shapeOf(img)), shell: { color: RIM, opacity: 1 }, inside: LINING }) }, { w: bw, h: bh, d: bd } = k, discs = list.filter((p) => !CARDS.includes(p)), chips = list.filter((p) => CARDS.includes(p)), both = discs.length && chips.length;
      const shell = mat(new T.MeshPhysicalMaterial({ color: k.shell.color, roughness: .24, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: .8, transparent: k.shell.opacity < 1, opacity: k.shell.opacity, ...(peg ? { roughness: .62, clearcoat: .2, clearcoatRoughness: .5, envMapIntensity: .5 } : {}) })), inner = new T.Group(); inner.position.y = (bh - H) / 2; group.add(inner);
      // The case takes on your hype: for each one its plastic is dyed a tenth further from its own colour to neon purple, and near ten it starts to shine.
      // What is printed in the console's colour goes with it: the band or tab on the front, and the block on the spine, once that is seen.
      // It also lights up: the light behind it grows brighter, and purple light comes in over the edges of the cover and the spine, in full at ten.
      // lit: how far it is dyed, 0 to 1. shut: 1 while the case is closed, the light goes as it opens. dim: what a picture wants of the light (none on a shelf of spines).
      let lit = 0, shut = 1, dim = first.glow === false ? 0 : 1, halo = null, aim = null; const shine = () => { if (!halo) return; halo.material.opacity = lit ** .8 * shut * dim; halo.visible = halo.material.opacity > .004; };
      if (first.glow !== false) { const up = Math.max(.03, Math.min(HALO, roof - bh - .02)), out = Math.max(.05, Math.min(HALO, Math.tan(11 * Math.PI / 180) * view.z * ratio - bw / 2 - .012)), map = haloOf(up, out), cut = map.userData.cut, geo = new T.PlaneGeometry(1, 1, 3, 3), spots = geo.attributes.position, skin = mat(new T.MeshBasicMaterial({ map, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })); skin.userData.shared = true; geos.push(geo);
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) geo.attributes.uv.setXY(j * 4 + i, cut.u[i], cut.v[j]);
        halo = new T.Mesh(geo, skin); halo.matrixAutoUpdate = halo.matrixWorldAutoUpdate = false; halo.frustumCulled = false; halo.renderOrder = -1; halo.visible = false; inner.add(halo);
        // The sheet does not turn with the case. Before each picture it is laid out behind the case as the camera sees it: as wide as the case looks from there, and as tall at each side as the edge that stands there. So the light stays all the way round, and narrows to the spine.
        const P = new T.Vector3();
        aim = (camera) => { if (!halo.visible) return; inner.updateWorldMatrix(true, false);
          const m = inner.matrixWorld, e = m.elements, s = Math.hypot(e[0], e[1], e[2]), C = camera.position, ends = []; let back = Infinity;
          for (const sx of [-1, 1]) for (const sz of [-1, 1]) { P.set(sx * bw / 2, bh / 2, sz * bd / 2).applyMatrix4(m); const x = P.x, z = P.z, yt = P.y; P.set(sx * bw / 2, -bh / 2, sz * bd / 2).applyMatrix4(m); ends.push({ x, z, yt, yb: P.y }); back = Math.min(back, z); }
          const zh = back - .004 * s, q = s * (C.z - zh) / (C.z - P.set(0, 0, 0).applyMatrix4(m).z), rq = ROUND * q;
          const cast = ends.map((p) => { const t = (C.z - zh) / (C.z - p.z); return { x: C.x + (p.x - C.x) * t, yt: C.y + (p.yt - C.y) * t, yb: C.y + (p.yb - C.y) * t }; }).sort((a, b) => a.x - b.x);
          // the edge furthest to a side sets the height there; while another is passing it the lower of the two does, so nothing jumps
          const side = (a, b) => { const w = Math.min(1, Math.abs(b.x - a.x) / (.03 * s)), yt = Math.min(a.yt, b.yt), yb = Math.max(a.yb, b.yb); return { x: a.x, yt: yt + (a.yt - yt) * w, yb: yb + (a.yb - yb) * w }; };
          const L = side(cast[0], cast[1]), R = side(cast[3], cast[2]), half = (L.x + R.x) / 2, xs = [L.x - out * q, Math.min(L.x + rq, half), Math.max(R.x - rq, half), R.x + out * q];
          for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const o = i < 2 ? L : R; spots.setXYZ(j * 4 + i, xs[i], [o.yt + up * q, o.yt - rq, o.yb + rq, o.yb - FOOT * q][j], zh); }
          spots.needsUpdate = true; }; }
      const plastic = new T.Color(k.shell.color), dyes = [], dye = (n) => { const d = part01(n / 10); lit = d; shell.color.copy(plastic).lerp(NEON, d); shell.emissive.copy(NEON).multiplyScalar(GLOWS * d * d); if (d) { dyeHead?.(); dyeSpine?.(); dyeArt?.(); dyeBack?.(); } for (const q of dyes) { q.opacity = d * (q.userData.most ?? 1); q.visible = d > 0; } shine(); };
      const over = (map, o) => { const q = mat(o ? gloss(map, { transparent: true, opacity: 0, depthWrite: false, ...o }) : new T.MeshBasicMaterial({ map, toneMapped: false, transparent: true, opacity: 0, depthWrite: false })); q.visible = false; dyes.push(q); return q; };
      let dyeHead = null, dyeSpine = null, dyeArt = null, dyeBack = null; // all are printed the first time the case is dyed: most cases never are
      // The back is lit as the front is, by the one sheet of light (see lightSheet). It is laid on with the back itself: there is nothing to print.
      const lightOn = (p) => { const q = mat(new T.MeshBasicMaterial({ map: lightSheet(), toneMapped: false, transparent: true, opacity: 0, depthWrite: false, premultipliedAlpha: true, blending: T.CustomBlending, blendSrc: T.OneMinusDstColorFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor }));
        q.userData.shared = true; q.visible = false; dyes.push(q); const c = mesh(p.geometry, q, 0, 0, .0002, false); c.renderOrder = 1.2; p.add(c); };
      const half2 = peg ? null : halves[[bw, bh, bd].map((v) => v.toFixed(3)).join('/')] ||= slab(bw, bh, bd / 2), look2 = solo && LOOK[solo][2], pg = peg && pegGeo(bw, bh, bd, k.r, k.slot); if (pg) geos.push(pg.body, pg.face);
      const print = peg ? pegFront(art, g, k, look2, m, q, peg.shop) : solo ? realFront(art, g, k, look2, m, q) : sheet(Math.round(1000 * q), Math.round(1000 * q * (bh - .055) / (bw - .055)), (x, w, h) => { if (art) cover(x, art, 0, 0, w, h); else plain(x, g.title, 0, 0, w, h); });
      await breath(); // (the front is printed)
      const flat = (map, w, h, o) => { const geo = new T.PlaneGeometry(w, h); geos.push(geo); return mesh(geo, mat(new T.MeshBasicMaterial({ map, toneMapped: false, ...o })), 0, 0, 0, false); };
      const page = (map, w, h, o) => { const p = flat(map, w, h, o); p.geometry = leaf(w, h); geos.push(p.geometry); return p; };
      const faces = () => { const e = k.edge, fw = bw - e.l - e.r, fh = bh - e.t * 2, a = peg ? Object.assign(flat(print, fw, fh), { geometry: pg.face }) : page(print, fw, fh), b = mesh(a.geometry, sheen, (e.l - e.r) / 2, 0, bd / 2 + .0022, false); a.position.set((e.l - e.r) / 2, 0, bd / 2 + .0012); a.renderOrder = 1; b.renderOrder = 2;
        if (peg) dyeHead = () => { dyeHead = null; const c = mesh(a.geometry, over(pegFront(art, g, k, look2, m, q, peg.shop, true)), 0, 0, .0004, false); c.renderOrder = 1.5; a.add(c); };
        else if (solo) dyeHead = () => { dyeHead = null; const hd = realDye(k, look2, m, q); if (!hd) return; const part = leafPart(fw, fh, fw * hd.w, fh * hd.h), c = mesh(part, over(hd.map), 0, 0, .0004, false); geos.push(part); c.renderOrder = 1.5; a.add(c); };
        dyeArt = () => { dyeArt = null; const c = mesh(a.geometry, over(textureOf(inLight(print.image))), 0, 0, .0002, false); c.renderOrder = 1.2; a.add(c); };
        return [a, b]; };
      const spGeo = peg ? null : new T.PlaneGeometry(bd - .03, bh - .055), sp = peg ? null : mesh(spGeo, mat(gloss(textureOf(spineOf(g, k, solo, m, [wide, img], line)))), -bw / 2 - .0012, 0, 0, false); if (sp) { geos.push(spGeo); sp.rotation.y = -Math.PI / 2; sp.renderOrder = 1; }
      let spDye = null; const dyedSpine = () => textureOf(spineOf(g, k, solo, m, [wide, img], line, solo && !(solo === 'PlayStation' && k.paper === REAL.PlayStation.paper) ? INKED : null, WASH));
      if (sp) due({ w: 1, l: 1, f: () => { swap(sp.material, textureOf(spineOf(g, k, solo, m, [wide, img], line))); if (spDye) swap(spDye.material, dyedSpine()); } });
      await breath(); // (the spine)
      // The same spine with its block in purple and its art in that light lies over it. It is printed the first time the case is dyed, and only where the spine is seen. A PS5's block is white paper and stays.
      if (first.spine && !peg) dyeSpine = () => { dyeSpine = null; const p = spDye = mesh(spGeo, over(dyedSpine(), {}), 0, 0, .0004, false); p.renderOrder = 1.5; sp.add(p); };
      const makeDisc = (how) => { const q = new T.Group(), still = new T.Group(), R = .59, ring = (a, b, material, z, seg = 128) => { const geo = new T.RingGeometry(a, b, seg); geos.push(geo); return mesh(geo, material, 0, 0, z, false); };
        const body = new T.CylinderGeometry(R, R, .012, 128, 1, true); geos.push(body); const clear = mat(new T.MeshPhysicalMaterial({ color: '#dfe6f2', roughness: .08, clearcoat: 1, transparent: true, opacity: .34, side: T.DoubleSide, envMapIntensity: 1.4, depthWrite: false })), edge = mesh(body, clear, 0, 0, -.006, false); edge.rotation.x = Math.PI / 2;
        const print = ring(.226, .574, mat(new T.MeshBasicMaterial({ map: discArt(wide || art, g, discs, mine, m, how), toneMapped: false, side: T.DoubleSide })), 0); print.castShadow = true; due({ w: 1, f: () => swap(print.material, discArt(wide || art, g, discs, mine, m, how)) });
        const groove = mat(new T.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: .5, depthWrite: false }));
        still.add(ring(.168, .226, mat(new T.MeshBasicMaterial({ map: wedges(MIRROR), toneMapped: false })), .0004), ring(.226, .574, mat(new T.MeshBasicMaterial({ map: wedges(GLOSS), blending: T.AdditiveBlending, transparent: true, opacity: .75, depthWrite: false, toneMapped: false })), .0012));
        q.add(edge, print, ring(.074, .168, clear, .0002), ring(.574, R, clear, .0002), ring(.128, .132, groove, .0008), ring(.074, .078, groove, .0008), ring(R - .003, R, groove, .0008), still); q.userData.turn = (a) => { q.rotation.z = a; still.rotation.z = -a; }; return q; };
      const makeCard = (these = chips) => { const c = new T.Group(), [p] = oneCard(these), f = new T.Shape(), a = .295, b = .425, e = .062; f.moveTo(-a + e, -b); f.lineTo(a - e, -b); f.quadraticCurveTo(a, -b, a, -b + e); f.lineTo(a, b - e); f.quadraticCurveTo(a, b, a - e, b); f.lineTo(-a + e, b); f.quadraticCurveTo(-a, b, -a, b - e); f.lineTo(-a, -b + e); f.quadraticCurveTo(-a, -b, -a + e, -b);
          const geo = new T.ExtrudeGeometry(f, { depth: .036, bevelEnabled: true, bevelThickness: .008, bevelSize: .008, bevelOffset: -.008, bevelSegments: 3, curveSegments: 10 }); geo.translate(0, 0, -.018); geos.push(geo);
          const face = flat(cardFace(art, g, p, m), .59, .85, { transparent: true }); face.position.z = .0268; c.add(mesh(geo, mat(new T.MeshPhysicalMaterial({ color: CARD[p].body, roughness: .48, clearcoat: .25, clearcoatRoughness: .4 }))), face); return c; };
      // Clear cases show the pale tray inside through the plastic.
      const tray = () => { if (solo !== 'Switch') return []; const geo = slab(bw - .05, bh - .05, bd - .03, ROUND - .025, .01); geos.push(geo); return [mesh(geo, mat(new T.MeshStandardMaterial({ color: '#b9c0ca', roughness: .7 })), 0, 0, 0, false)]; };
      const whole = () => peg ? inner.add(mesh(pg.body, shell), ...faces()) : inner.add(...tray(), mesh(half2, shell, 0, 0, bd / 4), mesh(half2, shell, 0, 0, -bd / 4), ...faces(), sp);
      let pose = () => {}, back = null, top = bh / 2, holder = inner, extra = {}, tagShow = null; // tagShow: how the release sticker takes a change of hype, where the case has one
      if (kind === 'spread') { // The case opens flat like a book. One picture is printed across the inside, seen through tinted plastic, which is dyed with hype too.
        const tint = '#' + new T.Color(TINT[solo] || '#8f9bf0').lerp(new T.Color('#b88aff'), part01((first.amp?.mine || 0) / 10)).getHexString(), gap = .036, full = 2 * bw + gap - .055, ph = bh - .055, U = 760, mineFirst = list.filter((p) => mine.includes(p)), some = mineFirst.length ? mineFirst : list, hasDisc = some.some((p) => !CARDS.includes(p)), cards = oneCard(some.filter((p) => CARDS.includes(p)));
        const f = Math.min(1, bh / 1.75), seats = []; if (hasDisc) seats.push(cards.length ? { x: -.06, y: top - .105 - .59 * .8 * f, k: .8 * f } : { x: 0, y: 0, k: Math.min(.98, (bh - .1) / 1.18) }); cards.forEach((p) => seats.push(hasDisc ? { x: .3, y: -bh / 2 + .105 + .43 * .68 * f, k: .68 * f, card: p } : { x: 0, y: 0, k: 1.15 * f, card: p }));
        const part = (from, w, more) => sheet(Math.round(w * U), Math.round(ph * U), (x, a, b) => { cover(x, wide || art, -from * U, 0, full * U, b, .25); x.globalCompositeOperation = 'multiply'; x.fillStyle = tint; x.fillRect(0, 0, a, b); x.globalCompositeOperation = 'source-over'; const l = x.createLinearGradient(0, 0, a, b); l.addColorStop(0, 'rgba(255,255,255,.16)'); l.addColorStop(.35, 'rgba(255,255,255,0)'); l.addColorStop(1, 'rgba(0,0,0,.2)'); x.fillStyle = l; x.fillRect(0, 0, a, b); more?.(x, a, b); });
        const stale = !gotW, pw = bw - .055, dents = (x, a, b) => seats.forEach((q) => { const cx = a / 2 + q.x * U, cy = b / 2 - q.y * U; x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 34; x.shadowOffsetY = 12; x.fillStyle = 'rgba(0,0,0,.35)'; x.beginPath(); if (q.card) x.roundRect(cx - .3 * q.k * U, cy - .43 * q.k * U, .6 * q.k * U, .86 * q.k * U, 40 * q.k); else x.arc(cx, cy, .6 * q.k * U, 0, 7); x.fill(); x.restore(); }), right = part(full - pw, pw, dents);
        await breath(); // (the tray's half of the picture inside)
        const h1 = new T.Group(), h2 = new T.Group(), lid = new T.Group(), a = page(part(0, pw), pw, ph), b = flat(part(pw + .0275, gap), bd, ph), c = page(right, pw, ph), wh = bh - ROUND * 2, wallGeo = new T.BoxGeometry(.012, wh, bd); geos.push(wallGeo); { const g2 = b.geometry, u = g2.attributes.uv; g2.scale(1, wh / ph, 1); for (let i = 0; i < u.count; i++) u.setY(i, .5 + (u.getY(i) - .5) * wh / ph); }
        h1.position.set(-bw / 2, 0, -bd / 2); h2.position.set(0, 0, bd); lid.position.set(bw / 2, 0, -bd / 2); h1.add(h2); h2.add(lid); const wall = mesh(wallGeo, shell, .006, 0, bd / 2); sp.position.set(-.0012, 0, bd / 2); b.position.set(.0135, 0, bd / 2); b.rotation.y = Math.PI / 2; const spine = new T.Group(); spine.add(sp, wall, b); h1.add(spine); // as deep as the case when closed, drawn in to a narrow hinge as it opens
        a.rotation.y = Math.PI; a.position.z = -.0015; lid.add(mesh(half2, shell, 0, 0, bd / 4), ...faces(), a); c.position.z = .0015; const rear = mesh(half2, shell, 0, 0, -bd / 4); inner.add(rear, h1, c); holder = lid;
        if (stale) later.push({ w: 1, f: () => swap(a.material, part(0, pw)) }, { w: 1, f: () => swap(b.material, part(pw + .0275, gap)) }, { w: 1, f: () => swap(c.material, part(full - pw, pw, dents)) }); // (the picture inside is one picture: all of it is printed again if any of it was printed without)
        // The game lies in the tray and can leave it. Each piece has its seat there, and is drawn wherever `float` puts it between that seat and a place in the window.
        // The pieces are kept apart from the case, at the depth of the tray: the lid covers them as a lid would, and a case that turns does not take them along once they are out.
        const afloat = new T.Group(), seated = seats.map((q) => { const node = q.card ? makeCard([q.card]) : makeDisc('plain'), seat = new T.Object3D(); seat.position.set(q.x, q.y, .03); inner.add(seat); afloat.add(node); return { node, seat, k: q.k, card: !!q.card }; });
        await breath(); // (the game itself)
        const deepAt = (open) => bd + (gap - bd) * open * open * (3 - 2 * open);
        pose = (out, open = 0) => { const deep = deepAt(open); spine.scale.z = deep / bd; h2.position.z = deep; h1.rotation.y = h2.rotation.y = -open * Math.PI / 2; inner.position.x = open * (bw + gap) / 2; a.visible = b.visible = c.visible = open > .004; };
        const at = new T.Vector3(), SIDE = .56;
        // How far right the case reaches in the window, and where its top and its bottom are, turned and lifted as it is.
        const sides = (view, angle) => { const c = Math.cos(angle), sn = Math.sin(angle), up = group.position.y; let r = -1e9, t = 1e9, b = -1e9; for (const x of [-bw / 2, bw / 2]) for (const y of [-H / 2, bh - H / 2]) for (const z of [-bd / 2, bd / 2]) { const p = spot(view, x * c + z * sn, y + up, z * c - x * sn); r = Math.max(r, p.x); t = Math.min(t, p.y); b = Math.max(b, p.y); } return { r, t, b }; };
        extra = { afloat, span: bw + gap, // span: how far the tray is from where the lid lies, once the case is open flat. The tray moves over by half of it as the case opens
          // out[i] = { e, x, y, k, rot, under, over, z }: piece i is e of the way (0 to 1) from its seat to the point (x, y) of the window, where it lies k px to the unit, turned by rot.
          // under: its place is behind the case. It goes there behind the case: straight across the window from where its seat is seen,
          // at a depth that all of the case is in front of however the case is turned, so the case covers what is behind it all the way, as it does on the page.
          // over: its place is in front of the case: on its cover (see lay() in shelf.js), or wherever a hand has laid it. A shut case lets nothing out through its lid, so it gets there in two legs:
          // out of the case's right side, behind the case, until all of it is clear of the case (the first SIDE of the way), and from there to its place, in front of everything (see stage, which draws those last).
          // Where it is clear is measured from the case as this frame has it, so a case that flies or follows a finger keeps its game beside it. z: which of two that lie in front is on top.
          float: (view, angle, open, out) => seated.forEach((s, i) => { const f = out?.[i], e = f ? part01(f.e) : 0, n = s.node, u = n.userData; n.visible = open > .004 || e > .001; u.under = u.over = false; if (!n.visible) return;
            s.seat.getWorldPosition(at); let k = s.k; n.position.copy(at); const unitAt = (z) => spot(view, 1, at.y, z).x - spot(view, 0, at.y, z).x, ease = (t) => t * t * (3 - 2 * t);
            const a = spot(view, at.x, at.y, at.z), was = k * unitAt(at.z), behind = (x, y, t) => { const zb = -(bw / 2) * Math.abs(Math.sin(angle)) - bd - .05; n.position.copy(unspot(view, a.x + (x - a.x) * t, a.y + (y - a.y) * t, zb)); k = (was + (f.k - was) * t) / unitAt(zb); u.under = true; };
            if (e && f.over) { const c = sides(view, angle), half = (s.card ? .303 * Math.abs(Math.cos(f.rot)) + .433 * Math.abs(Math.sin(f.rot)) : .59) * f.k, vx = c.r + 6 + half, vy = a.y - .07 * (c.b - c.t); // (vx, vy): beside the case, all of it out
              if (e <= SIDE) behind(vx, vy, ease(e / SIDE));
              else { const t = (e - SIDE) / (1 - SIDE), m = ease(t), x = vx + (f.x - vx) * m, y = vy + (f.y - vy) * m; n.position.copy(unspot(view, x, y, at.z)); k = f.k / unitAt(at.z); u.over = true; u.at = { x, y, r: .64 * f.k + 2, shade: part01(t / .3), z: f.z || 0 }; } }
            else if (e && f.under) behind(f.x, f.y, e);
            else if (e) { const to = unspot(view, f.x, f.y, at.z); n.position.lerp(to, e); k += (f.k / unitAt(at.z) - k) * e; }
            n.rotation.set(0, u.under || u.over ? 0 : angle * (1 - e), 0); const turn = e ? f.rot * e : 0; if (u.turn) u.turn(turn); else n.rotation.z = turn; n.scale.setScalar(k); }),
          // Where the outer edge of the lid is, halfway up, for a case that faces straight ahead.
          rim: (open) => { const t = open * Math.PI / 2, deep = deepAt(open), z = -bd / 4; return { x: open * (bw + gap) / 2 - bw / 2 + bw * Math.cos(2 * t) - z * Math.sin(2 * t) - deep * Math.sin(t), y: (bh - H) / 2, z: bw * Math.sin(2 * t) + z * Math.cos(2 * t) + deep * Math.cos(t) - bd / 2 }; } };
        await breath();
        if (first.back) { back = lookBack(inner, bw, bh, bd, k.inside, CARDS.includes(solo)); lightOn(back.panel); due({ w: 1, f: () => back.stale() ? back().catch(() => {}) : null }); } // the case that opens is also the one that stands on the game's page, to be turned round
      }
      await breath();
      if (first.loose && !peg) { // the disc and cards on their own, for the game page
        const own3 = list.filter((p) => mine.includes(p)), some = own3.length ? own3 : list; extra.loose = [];
        const wrap = (node, w, h, name) => { const t = new T.Group(); t.add(node); extra.loose.push({ t, node, w, h, name }); };
        if (some.some((p) => !CARDS.includes(p))) wrap(makeDisc('plain'), 1.18, 1.18, 'disc'); oneCard(some.filter((p) => CARDS.includes(p))).forEach((p) => wrap(makeCard([p]), .606, .866, p + ' game card'));
      }
      if (kind === 'still') { whole(); back = lean ? null : peg ? (() => { const p = mesh(pg.face, mat(new T.MeshBasicMaterial({ map: pegBack(g, k, m, peg.shop), toneMapped: false })), 0, 0, -bd / 2 - .0012, false); p.rotation.y = Math.PI; inner.add(p);
          dyeBack = () => { dyeBack = null; const c = mesh(pg.face, over(pegBack(g, k, m, peg.shop, true)), 0, 0, .0004, false); c.renderOrder = 1.5; p.add(c); }; return Object.assign(async () => {}, { panel: p }); })() : lookBack(inner, bw, bh, bd, k.inside, CARDS.includes(solo)); if (back) lightOn(back.panel); if (first.turn) pose = (out) => { inner.rotation.y = -out * Math.PI; }; }
      if (!solo && first.lid) {
        const L = LID.night, tw = bw - L.narrow, pw = tw - L.rim, ph = L.th - L.rim, zf = bd * L.deep / 2, cw = Math.round(1240 * pw), ch = Math.round(cw * ph / pw), cap = L.near * 1240, some = flow(g.platforms), geo = tabGeo(tw, L.th, bd * L.deep, { r: .035, flare: .012 }), p = new T.Group(); geos.push(geo); p.position.y = top; p.add(mesh(geo, shell)); inner.add(p);
        const glow = flat(sheet(cw, ch, (x, w, h) => { x.beginPath(); x.roundRect(0, 0, w, h, 32); x.clip(); x.fillStyle = '#0f1116'; x.fillRect(0, 0, w, h); GLOW.night(x, w, h, spots(some, w, cap)); }), pw, ph, { transparent: true, depthWrite: false }), marks2 = flat(sheet(cw, ch, (x, w, h) => { const q = spots(some, w, cap), z = h * L.logo; q.at.forEach((o) => row(x, m, [o.p], o.x - q.cell / 2 + 14, (h - z) / 2, q.cell - 28, z)); }), pw, ph, { transparent: true, depthWrite: false });
        glow.position.set(0, L.th * .5, zf + .001); marks2.position.set(0, L.th * .5, zf + .003); marks2.renderOrder = 3; p.add(glow, marks2); inner.scale.setScalar(.955); inner.position.y = (bh * .955 - H) / 2;
      }
      if (g.esrb && kind !== 'open') { const w = .165, h = .2475, p = flat(ratingArt(g.esrb), w, h); p.position.set(-bw / 2 + k.edge.l + .043 + w / 2, -bh / 2 + k.edge.t + (k.foot || 0) * bh + .043 + h / 2, bd / 2 + .0032); p.renderOrder = 3; holder.add(p); }
      if (first.paper || first.marks || first.services?.length) {
        // Only the lettering these stickers use is fetched: the cut-out logos need none, the release sticker needs the site's own.
        const old = (first.paper && first.paper !== 'words') || (first.marks && first.marks !== 'cut');
        await Promise.all([...(old ? [MONO(40, 500), MONO(40, 600), COND(40), COND(40, 600)] : []), ...(first.paper === 'words' ? [first.face ? faceFont(first.face, 40) : LOUDFONT] : [])].map((f) => document.fonts.load(f)));
        const s = stateOf(g), sheetOf = (map, w, h, curl = 0) => { const geo = new T.PlaneGeometry(w, h, 12, 16), p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const v = (p.getY(i) / h + .5), u = Math.abs(p.getX(i) / w) * 2; p.setZ(i, curl > 0 ? curl * (1 - v) ** 2 : -curl * u * u); } geo.computeVertexNormals(); geos.push(geo); return mesh(geo, mat(new T.MeshStandardMaterial({ map, alphaTest: .5, roughness: .95, side: T.DoubleSide, color: '#8d8d8d', emissive: '#fff', emissiveMap: map, emissiveIntensity: .55, envMapIntensity: .6, toneMapped: false }))); }, z = bd / 2 + .008, box = new T.Group(); holder.add(box);
        // Stickers lie flat on the case, so the shadow is thin and tight, with only a faint one around it.
        const vinyl = (map, w, h) => flat(map, w, h, { transparent: true, depthWrite: false });
        const small = TOUCH && kind === 'still' && q < 1;
        // A sticker's skin. 'line': flat, with a thin dark line round it and no shadow, as the release sticker is drawn. Any other: lit as paper or vinyl, over the shadow it throws.
        const drop = (map, p, w, h, seed = g.id) => { if (first.skin === 'line') { const src = small ? lighter(map.image, w, 800) : map.image, ppu = src.width / w, r = EDGE * .0028 * 1.548 * ppu, m = Math.ceil(r) + 1, o = document.createElement('canvas'); o.width = src.width + m * 2; o.height = src.height + m * 2; const x = o.getContext('2d');
            for (let i = 0; i < 24; i++) x.drawImage(src, m + Math.cos(i / 12 * Math.PI) * r, m + Math.sin(i / 12 * Math.PI) * r); // the shape, grown by the width of the line
            x.globalCompositeOperation = 'source-in'; x.fillStyle = 'rgba(8,7,11,.92)'; x.fillRect(0, 0, o.width, o.height); x.globalCompositeOperation = 'source-over'; x.drawImage(src, m, m);
            const t = new T.CanvasTexture(o); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; p.material.map = t; map.dispose(); p.geometry = new T.PlaneGeometry(w + m * 2 / ppu, h + m * 2 / ppu); geos.push(p.geometry); return null; }
          if (first.skin) { const src = small ? lighter(map.image, w, 800) : map.image, s2 = dress(src, src.width / w, first.skin, seed), tex = (c) => { const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; return t; }; p.material.map = tex(s2.map); map.dispose(); const q = flat(tex(s2.shadow), w + s2.m * 2, h + s2.m * 2, { transparent: true, depthWrite: false }); q.position.set(p.position.x, p.position.y, p.position.z - .0009); q.rotation.z = p.rotation.z; q.renderOrder = p.renderOrder - .5; box.add(q); return q; } const src = map.image, m2 = .06, u = 700, cw = Math.ceil((w + m2 * 2) * u), ch = Math.ceil((h + m2 * 2) * u), t = sheet(cw, ch, (x) => { const far = cw * 3; x.shadowOffsetX = far; for (const [blur, dark, down] of [[.045, .3, .012], [.012, .55, .005]]) { x.shadowColor = `rgba(0,0,0,${dark})`; x.shadowBlur = blur * u; x.shadowOffsetY = down * u; x.drawImage(src, m2 * u - far, m2 * u, w * u, h * u); } }), q = flat(t, w + m2 * 2, h + m2 * 2, { transparent: true, depthWrite: false }); q.position.set(p.position.x, p.position.y, p.position.z - .0009); q.rotation.z = p.rotation.z; q.renderOrder = p.renderOrder - .5; box.add(q); return q; };
        const kindOf = first.paper, left = -bw / 2, low = -bh / 2;
        // Subscriptions: top left, under the console's strip if the case has one, one below the other.
        let down2 = top - k.edge.t - .035 - (k.band ? k.band * bh : solo ? .135 : 0); (first.services || []).filter((q) => SERVICE[q]).forEach((q, i) => {
          const v = SERVICE[q], w = .385, h = w * v.h / v.w, Q = small ? 800 : 2200, p = vinyl(sheet(Math.round(w * Q), Math.round(h * Q), (x, W2) => { x.scale(W2 / v.w, W2 / v.w); v.draw(x); }), w, h);
          p.position.set(left + k.edge.l + .035 + w / 2, down2 - h / 2, z - .001); p.renderOrder = 26 - i; p.rotation.z = [-.06, .05][i % 2]; box.add(p); drop(p.material.map, p, w, h, g.id + q); down2 -= h + .03;
        });
        if (first.marks && (!solo || first.badges) && !peg) { // Platforms as stickers. A download card is for one console, and says which. The consoles you have stand out, the others stay readable but quiet.
          const own2 = (p) => !mine.length || mine.includes(p), order = [...(first.badges || list)].sort((a, b) => own2(b) - own2(a)), n = order.length, U = 1000, how = first.marks, one = (x, p, cx, cy, z, ink, a = 1) => { const k = m[LOOK[p][2]], zz = Math.min(z, z * 1.45 * 24 / k.w); x.globalAlpha = a; stamp(x, k, cx - k.w * zz / 48, cy - zz / 2, zz, ink); x.globalAlpha = 1; };
          const across = n > 4 ? Math.ceil(n / 2) : n, down = Math.ceil(n / across);
          if (how === 'strip') { const w = across * .165 + .05, h = down * .15 + .04, p = sheetOf(sheet(Math.round(w * U), Math.round(h * U), (x, W2, H2) => { grain(x, W2, H2, '#fbfaf7'); order.forEach((q, i) => one(x, q, 25 + (i % across + .5) * 165, 20 + (Math.floor(i / across) + .5) * 150, 92, INK, own2(q) ? 1 : .34)); cut(x, () => x.roundRect(0, 0, W2, H2, 30)); }), w, h); p.position.set(left + .07 + w / 2, top - .08 - h / 2 - (k.band || 0) * bh, z); p.rotation.z = -.025; box.add(p); }
          if (how === 'dots') { // Small and along the bottom, from the age rating (which they may overlap) to the save button. A long list takes two rows.
            const Z = .165, step = .15, from = left + (g.esrb ? .245 : .13), room = 5, per = n > room ? Math.ceil(n / 2) : n;
            [...order].reverse().forEach((q, r0) => { const i = n - 1 - r0, solid = first.tone !== 'white', p = sheetOf(sheet(330, 330, (x, w) => { grain(x, w, w, '#fbfaf7'); if (solid) { x.fillStyle = BRAND[q]; x.beginPath(); x.arc(165, 165, 148, 0, 7); x.fill(); } one(x, q, 165, 165, 178, solid ? '#fff' : BRAND[q]); cut(x, () => x.arc(165, 165, 163, 0, 7)); }), Z, Z); p.position.set(from + (i % per) * step, low + .14 + (n > per ? (1 - Math.floor(i / per)) * step : 0), z + (n - i) * .0018); p.rotation.z = [-.1, .07, -.05, .1, -.07, .05, .08][i % 7]; box.add(p); }); }
          if (how === 'cut') { // Each logo cut out in its own shape, white on its brand colour. Along the bottom, from the age rating to the save button.
            { const fade = page(sheet(4, 256, (x, w, h) => { const f = x.createLinearGradient(0, 0, 0, h); f.addColorStop(0, 'rgba(8,9,12,0)'); f.addColorStop(.55, 'rgba(8,9,12,.62)'); f.addColorStop(1, 'rgba(8,9,12,.84)'); x.fillStyle = f; x.fillRect(0, 0, w, h); }), bw - .055, .62, { transparent: true, depthWrite: false }); fade.position.set(0, low + .0275 + .31, bd / 2 + .0027); fade.renderOrder = 2; holder.add(fade); }
            const Q = small ? 800 : 2200, room = bw - .055 - (g.esrb ? .21 : .05) - .3, tilt = [-.07, .05, -.05, .07], gapless = .012, run = (l) => l.reduce((t, o) => t + o.w - gapless, 0), lay = (L) => order.map((q) => { const edge = L * .37, pads = edge + .012; const mk = m[LOOK[q][2]], z2 = Math.min(L, L * 1.5 * 24 / mk.w); return { q, mk, z2, edge, w: mk.w * z2 / 24 + pads, h: z2 + pads }; });
            const sizes = [.15, .14, .13, .12], fits = sizes.find((L) => run(lay(L)) <= room), one2 = lay(fits || .125), rows = !fits ? [one2.slice(0, Math.ceil(n / 2)), one2.slice(Math.ceil(n / 2))] : [one2]; let nth = 0;
            rows.forEach((l, r0) => { let at = left + (g.esrb ? .21 : .05); l.forEach((o) => { const i = nth++, p = vinyl(sheet(Math.round(o.w * Q), Math.round(o.h * Q), (x, W2, H2) => { const s2 = o.z2 * Q / 24, mk = o.mk; x.save(); x.translate((W2 - mk.w * s2) / 2, (H2 - 24 * s2) / 2); x.scale(s2, s2); x.translate(mk.x, mk.y); x.scale(mk.k, mk.k); x.fillStyle = x.strokeStyle = BRAND[o.q]; x.lineJoin = 'round'; for (const e of [1, .5]) { x.lineWidth = o.edge * Q * e / (s2 * mk.k); x.stroke(mk.path); } x.fill(mk.path); x.fillStyle = '#fff'; x.fill(mk.path); x.restore(); }), o.w, o.h);
              p.position.set(at + o.w / 2, low + k.edge.t + .162 + (rows.length - 1 - r0) * .175, z + (n - i) * .0018); p.renderOrder = 30 - i; p.rotation.z = tilt[i % 4]; box.add(p); drop(p.material.map, p, o.w, o.h, g.id + o.q); at += o.w - gapless; }); }); }
          if (how === 'spine') { const w = .2, h = n * .155 + .05, y = top - .1 - h / 2 - (k.band || 0) * bh, p = sheetOf(sheet(400, Math.round(h * 2 * U), (x, W2, H2) => { grain(x, W2, H2, '#fbfaf7'); order.forEach((q, i) => one(x, q, 196, 50 + (i + .5) * 310, 190, INK, own2(q) ? 1 : .34)); cut(x, () => x.roundRect(0, 0, W2, H2, [0, 50, 50, 0])); }), w, h), e = sheetOf(sheet(100, 400, (x, w, h) => { grain(x, w, h, '#eceae4'); }), bd + .016, h); p.position.set(left + w / 2 - .006, y, z); e.position.set(left - .006, y, 0); e.rotation.y = -Math.PI / 2; box.add(p, e); }
          if (how === 'check') { const w = Math.max(.5, across * .18 + .08), h = down * .175 + .15, p = sheetOf(sheet(Math.round(w * U), Math.round(h * U), (x, W2, H2) => { grain(x, W2, H2, '#fbfaf7'); x.fillStyle = INK; x.fillRect(0, 0, W2, 100); tall(x, 'PLAYS ON', 34, 80, 82, { ink: '#fff', max: W2 - 60 }); order.forEach((q, i) => { const cx = W2 / 2 + (i % across - (Math.min(across, n - Math.floor(i / across) * across) - 1) / 2) * 180, cy = 192 + Math.floor(i / across) * 172; one(x, q, cx, cy, 92, INK, own2(q) ? 1 : .36); if (own2(q) && mine.length) { x.strokeStyle = LOUD.sale; x.lineWidth = 9; x.lineCap = 'round'; x.beginPath(); for (let t = 0; t <= 44; t++) { const a = -2 + t / 44 * 6.9; x[t ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * (80 + t * .22), cy + Math.sin(a) * (68 + t * .18)); } x.stroke(); } }); cut(x, () => x.roundRect(0, 0, W2, H2, 24)); }), w, h); p.position.set(left + .07 + w / 2, top - .08 - h / 2 - (k.band || 0) * bh, z); p.rotation.z = -.03; box.add(p); }
        }
        if (kindOf === 'thermal') { const p = sheetOf(PAPER.thermal(g, s), .84, .56, .02); p.position.set(bw / 2 - .4, low + .38, z); p.rotation.z = .035; box.add(p); pose = (out) => { p.rotation.x = -out * .06; p.position.z = z + out * .012; }; }
        if (kindOf === 'seal') { const w = .38, over = Math.min(bd, .12), p = sheetOf(PAPER.seal(g, s), w, .78, s.kind === 'out' ? .05 : .008), lip = sheetOf(sheet(380, 120, (x, w, h) => { grain(x, w, h, s.kind === 'sale' ? LOUD.sale : '#fbfaf7'); x.fillStyle = s.kind === 'sale' ? '#fff' : LOUD.sale; x.fillRect(16, 0, 10, h); x.fillRect(w - 26, 0, 10, h); }), w, over); p.position.set(bw / 2 - .32, top - .388, z); lip.rotation.x = -Math.PI / 2; lip.position.set(bw / 2 - .32, top + .003, bd / 2 - over / 2 + .008); box.add(p, lip); pose = (out) => { p.rotation.x = -out * (s.kind === 'out' ? .07 : .02); }; }
        if (kindOf === 'stamp') { const p = sheetOf(PAPER.stamp(g, s, wide || art), .56, .686, .012), k3 = flat(PAPER.mark(g, s), .62, .343, { transparent: true, depthWrite: false }); p.position.set(bw / 2 - .34, low + .42, z); p.rotation.z = .045; k3.position.set(bw / 2 - .66, low + .7, z + .016); k3.rotation.z = -.14; k3.renderOrder = 4; box.add(p, k3); pose = (out) => { p.rotation.z = .045 - out * .03; }; }
        if (kindOf === 'note') { const w = .46, h = .338, p = sheetOf(PAPER.note(g, s), w, h, .006); p.position.set(bw / 2 - .06 - w / 2, top - .07 - h / 2 - (k.band || 0) * bh, z); p.rotation.z = .035; box.add(p); }
        if (kindOf === 'words') { // where the logo sits in the middle of the band, the sticker goes on the art below
          const ax = bw / 2 - k.edge.r - .01, ay = top - k.edge.t - .02 - (k.mid ? (k.band || 0) * bh : 0), lean = s.kind === 'out' ? -.045 : .045;
          if (first.face) { const c = cutout(g, s, first.face, !!first.skin, small ? 2 : 3), u = Math.min(.0028, .6 * bw / c.w), w = c.w * u, h = c.h * u, p = vinyl(c.map, w, h); p.renderOrder = 30; p.position.set(ax - w / 2, ay - h / 2, z); p.rotation.z = lean; box.add(p); drop(c.map, p, w, h); } // the older cut-out lettering
          else { // the site's own: it is drawn again while a change of hype lands on it. `unit` is how large the sticker's own px are on the case, at most; a sticker wider than six tenths of its case is made smaller
            const unit = .0028 * 1.548;
            const tag = tagOf(g, s, small ? 2 : 3, (W2) => Math.min(1, .6 * bw / ((W2 + 6) * unit))), hold = new T.Group(), p = vinyl(tag.map, tag.CW * unit, tag.CH * unit); p.renderOrder = 30; hold.add(p); hold.rotation.z = lean; box.add(hold);
            // The sticker hangs from its top right corner, and turns and pumps about its own middle. Its canvas has room round it, so the plane is placed by where the sticker is on it.
            const show = (a, b, t) => { const d = tag.show(a, b, t), u = unit * d.size, w = d.W * u, h = d.H * u; hold.position.set(ax - 3 * u - w / 2, ay - 3 * u - h / 2, z); hold.scale.setScalar(d.scale); p.position.set(w / 2 - (tag.CW / 2 - tag.room) * unit, h / 2 - (tag.CH / 2 - tag.room) * unit, 0); };
            tagShow = show; }
        }
        if (kindOf === 'burst') { const p = sheetOf(PAPER.burst(g, s), .68, .68, .012); p.position.set(bw / 2 - .33, low + .4, z); box.add(p); pose = (out) => { p.rotation.z = .16 - out * .16; }; }
        if (kindOf === 'fold') { const h = .36, p = sheetOf(PAPER.fold(g, s), .86, h), e = sheetOf(PAPER.edge(g, s), bd + .016, h); p.position.set(left + .43 - .006, low + .36, z); e.position.set(left - .006, low + .36, 0); e.rotation.y = -Math.PI / 2; box.add(p, e); pose = () => {}; }
      }
      if (kind === 'rise') { whole(); const d = discs.length ? makeDisc(both ? 'both' : 'arc') : null, c = chips.length ? makeCard() : null; if (d) inner.add(d); if (c) { inner.add(c); if (both) c.scale.setScalar(.8); }
        pose = (out) => { [d, c].forEach((q) => { if (q) q.visible = out > .004; }); if (d) { d.position.set(both ? -.05 : 0, top - .675 + out * .72, both ? -.035 : 0); d.userData.turn((1 - out) * .9); } if (c) { c.position.set(both ? .36 : 0, top - .5 + out * (both ? .45 : .7), both ? .035 : 0); c.rotation.z = both ? -out * .07 : 0; } }; }
      if (kind === 'side') { whole(); const d = discs.length ? makeDisc('side') : null, c = chips.length ? makeCard() : null; if (d) inner.add(d); if (c) inner.add(c);
        pose = (out) => { [d, c].forEach((q) => { if (q) q.visible = out > .004; }); inner.position.x = -.16 * out; if (d) { d.position.set(out * .94, both ? .36 : 0, both ? -.035 : 0); d.userData.turn((1 - out) * 1.3); } if (c) c.position.set(.25 + out * .7, both ? -.52 : 0, both ? .035 : 0); }; }
      const inside = (z, flipIt) => { const g2 = new T.Group(), p = flat(insertArt(g, on, mine, m, 1000 * (bh - .055) / (bw - .055), k.inside), bw - .055, bh - .055); g2.add(p); const ds = Math.min(.95, Math.max(.45, (bh - .7) / 1.18)), cs = Math.min(1, Math.max(.6, (bh - .7) / .87)); if (discs.length) { const d = makeDisc('plain'); d.position.set(both ? -.05 : 0, top - .06 - .59 * ds, .02); d.scale.setScalar(ds); g2.add(d); } if (chips.length) { const c = makeCard(); c.scale.setScalar(both ? .62 * Math.min(1, ds + .1) : cs); c.position.set(both ? .39 : 0, top - (both ? .06 + .59 * ds + .2 : .1 + .43 * cs), .05); g2.add(c); } g2.position.z = z; if (flipIt) g2.rotation.y = Math.PI; return g2; };
      if (kind === 'open') { const door = new T.Group(), lid = new T.Group(), lining = flat(sheet(8, 8, (x, w, h) => { x.fillStyle = k.inside; x.fillRect(0, 0, w, h); }), bw - .055, bh - .055); lining.geometry = leaf(bw - .055, bh - .055); geos.push(lining.geometry); lid.add(mesh(half2, shell, 0, 0, bd / 4), ...faces(), lining); lining.rotation.y = Math.PI; lining.position.z = -.0012; lid.position.x = bw / 2; door.position.x = -bw / 2; door.add(lid); const ins = inside(.002, false); inner.add(mesh(half2, shell, 0, 0, -bd / 4), sp, door, ins);
        pose = (out) => { door.rotation.y = -out * 2.25; inner.position.x = out * .2; inner.scale.setScalar(1 - out * .08 - Math.sin(Math.min(1, Math.max(0, out)) * Math.PI) * .1); ins.visible = out > .01; }; }
      if (kind === 'flip') { whole(); inner.add(inside(-bd / 2 - .002, true)); pose = (out) => { inner.rotation.y = -out * Math.PI; }; }
      // The case follows your hype for its game. show(a, b, t): the case at moment t (0 to 1) of a change from hype a to hype b, each { s, mine }.
      // Its plastic is dyed a step further, and its release sticker takes the hit. `dyed` on a: how far the plastic is dyed already, when that is not a's own.
      // (On a game's page it lets off sparks as well, more of them with every hype: see the sparks in shelf.js.)
      const QUIETLY = { s: .15, mine: 0 }; let ampAt = first.amp || QUIETLY;
      const amp = { time: HIT, now: () => ampAt, show: (a, b, t) => { a ||= QUIETLY; b ||= QUIETLY; const from = a.dyed ?? a.mine; dye(from + (b.mine - from) * inOut(part01(t))); tagShow?.(a, b, t); ampAt = b; } };
      amp.show(ampAt, ampAt, 1);
      { const was = pose; pose = (out, open = 0) => { was(out, open); const s = 1 - part01(open * 2.5); if (s !== shut) { shut = s; shine(); } }; }
      // more: some of it was printed before its wide picture or its logo had come. For each of the two that is still to come, a promise of a way to print again what shows it,
      // or of nothing if it never came: the spine, the disc, the back, the picture inside. That is called when the case is not in the air: a print that changed as it flew would be seen to jump.
      // It answers nothing if there was nothing to print, or else { after }: the back is printed with its small pictures, which may take longer, and `after` is over when that is done.
      const reprint = async () => { const tail = []; let any = false; for (const q of later.slice()) if ((q.w && wide) || (q.l && line)) { if (wide) q.w = false; if (line) q.l = false; const t = q.f(); if (t) tail.push(t); any = true; await pause(); }
        for (let i = later.length - 1; i >= 0; i--) if (!later[i].w && !later[i].l) later.splice(i, 1); return any ? { after: Promise.all(tail) } : null; };
      const more = [farP, lineP].map((p, i) => p && later.some((q) => i ? q.l : q.w) ? p.then((v) => v ? reprint : null, () => null) : null).filter(Boolean);
      return { group, own, geos, pose, back, more, ...extra, amp, aim, lit: () => lit * shut, glows: (v) => { const d = first.glow === false ? 0 : v; if (d !== dim) { dim = d; shine(); } }, drawn: !!img, scale: 1, shift: 0, front: { w: bw, h: bh, d: bd, edge: k.edge, clear: k.band || (solo ? .11 : 0) } };
    }
    if (['band', 'split', 'fan', 'tabs', 'mould', 'cards', 'clear', 'sign', 'wave', 'melt', 'glow', 'crown', 'lamp', 'ink', 'rise', 'spill', 'hush', 'line', 'wake', 'slim', 'slimmer', 'flush', 'wide', 'snug', 'inset', 'match', 'pop', 'night', 'snow', 'jet'].includes(kind)) {
      const fam = families(g.platforms.length ? g.platforms : ['PC'], first), dark = '#20242c', every = [{ color: dark, on: fam.flatMap((f) => f.on) }];
      const plasticOf = (o) => mat(new T.MeshPhysicalMaterial({ roughness: .22, clearcoat: 1, clearcoatRoughness: .12, ...o }));
      const copy = (blocks, print, caseMat, base, ink) => { const b = new T.Group(), sp = mesh(side, mat(gloss(blockSpine(g.title, blocks, m, base, ink))), -W / 2 - .0012, 0, 0, false); sp.rotation.y = -Math.PI / 2; b.add(mesh(half, caseMat, 0, 0, D / 4), mesh(half, caseMat, 0, 0, -D / 4), ...front(mat, print), sp); return b; };
      let pose = null, scale = 1, shift = 0;
      if (kind === 'band') group.add(copy(every, bandPrint(img, every, m, 'left'), plasticOf({ color: '#2b303a' })));
      if (kind === 'split') {
        const n = fam.reduce((k, f) => k + f.on.length + .35, 0), stripes = sheet(512, 8, (x, w, h) => { let l = 0; for (const f of fam) { const bw = (f.on.length + .35) / n * w; x.fillStyle = f.color; x.fillRect(l, 0, bw + 1, h); l += bw; } });
        const striped = plasticOf({ map: stripes }), a = plasticOf({ color: fam[0].color }), z = plasticOf({ color: fam.at(-1).color });
        group.add(copy(fam, bandPrint(img, fam, m), [z, a, striped, striped, striped, striped]));
      }
      if (kind === 'fan') {
        const all = fam.map((f, i) => { const c = copy([f], bandPrint(img, [f], m, i ? 'right' : 'left'), plasticOf({ color: f.color })); group.add(c); return c; }), extra = fam.length - 1;
        scale = Math.min(1, 1.72 / (W + extra * .38)); shift = -extra * .17 * scale;
        pose = (out) => all.forEach((c, i) => c.position.set(i * (.35 + out * .05), 0, -i * .12));
      }
      if (kind === 'tabs') {
        group.add(copy(fam, sheet(1000, 1524, (x, w, h) => cover(x, img, 0, 0, w, h)), plasticOf({ color: '#2b303a' })));
        const unit = Math.min(.25, (W - .08 - (fam.length - 1) * .03) / fam.reduce((k, f) => k + f.on.length, 0)), up = []; let l = -W / 2 + .04;
        for (const f of fam) { const tw = unit * f.on.length, t = new T.Group(); t.add(mesh(new RoundedBoxGeometry(tw, .5, .035, 3, .016), plasticOf({ color: f.color })), mesh(new T.PlaneGeometry(tw - .02, .21), mat(new T.MeshPhysicalMaterial({ map: sheet(Math.round((tw - .02) * 1000), 210, (x, w, h) => { x.fillStyle = f.color; x.fillRect(0, 0, w, h); row(x, m, f.on, 14, 36, w - 28, 136, 22); }), roughness: .4, clearcoat: .6 })), 0, .135, .0182, false)); t.position.set(l + tw / 2, 0, D / 2 - .05); l += tw + .03; group.add(t); up.push(t); }
        scale = .9; pose = (out) => up.forEach((t) => { t.position.y = H / 2 - .25 + .21 + out * .035; });
      }
      if (['wave', 'melt', 'glow', 'crown'].includes(kind)) {
        const list = flow(g.platforms.length ? g.platforms : ['PC']), stripes = sheet(512, 8, (x, w, h) => { x.fillStyle = flowFill(x, list, 0, 0, w, 0); x.fillRect(0, 0, w, h); });
        const dark = plasticOf({ color: '#2b303a' }), ends = [flowAt(list, 1), flowAt(list, 0)].map((c) => plasticOf({ color: c })), blend = plasticOf({ map: stripes }), full = [...ends, blend, blend, blend, blend];
        const art = (paint) => sheet(1000, 1524, paint);
        const print = art((x, w, h) => {
          if (kind === 'crown') return cover(x, img, 0, 0, w, h);
          if (kind === 'wave') { cover(x, img, 0, BAND, w, h - BAND, .3); x.fillStyle = flowFill(x, list, 0, 0, w, 0); x.fillRect(0, 0, w, BAND); return flowMarks(x, m, list, 0, 38, w, 120); }
          if (kind === 'melt') { // The colour fades by transparency into the art, eased so there is no hard line.
            cover(x, img, 0, 110, w, h - 110, .3); const k = document.createElement('canvas'); k.width = w; k.height = 430; const y = k.getContext('2d'); y.fillStyle = flowFill(y, list, 0, 0, w, 0); y.fillRect(0, 0, w, 430); y.globalCompositeOperation = 'destination-in'; const f = y.createLinearGradient(0, 0, 0, 430); for (let i = 0; i <= 20; i++) { const q = Math.max(0, (i / 20 - .4) / .6); f.addColorStop(i / 20, `rgba(0,0,0,${1 - q * q * (3 - 2 * q)})`); } y.fillStyle = f; y.fillRect(0, 0, w, 430); x.drawImage(k, 0, 0); return flowMarks(x, m, list, 0, 34, w, 116); }
          x.fillStyle = flowFill(x, list, 0, 0, w, 0); x.fillRect(0, 0, w, h); const pad = 46; x.save(); x.beginPath(); x.roundRect(pad, BAND - 14, w - pad * 2, h - BAND + 14 - pad, 26); x.clip(); cover(x, img, pad, BAND - 14, w - pad * 2, h - BAND + 14 - pad, .3); x.restore(); flowMarks(x, m, list, 20, 32, w - 40, 118);
        });
        const box = copy([], print, kind === 'wave' ? dark : full); group.add(box);
        const spineMap = sheet(136, 1524, (x, w, h) => { x.fillStyle = flowFill(x, list, 0, 0, 0, h); x.fillRect(0, 0, w, h); x.translate(w / 2, 60); x.rotate(Math.PI / 2); x.fillStyle = '#fff'; x.textBaseline = 'middle'; let z = 70; do { x.font = `700 ${z}px "Instrument Sans"`; z -= 2; } while (x.measureText(g.title).width > h - 130 && z > 24); x.fillText(g.title, 0, 4); });
        const sp = box.children[4]; sp.material.map.dispose(); sp.material.map = spineMap;
        if (kind === 'crown') { // Tabs in the same blended plastic, each one cut from the part of the gradient it stands on.
          const n = list.length, gap = .07, tw = Math.min(.24, (W - .14 - gap * (n - 1)) / n), th = .185, depth = D * .62;
          list.forEach((q, i) => { const cx = n === 1 ? -W / 2 + .07 + tw / 2 : -W / 2 + W / n * (i + .5), geo = tabGeo(tw, th, depth), mark = mesh(new T.PlaneGeometry(tw - .035, .115), mat(new T.MeshStandardMaterial({ map: sheet(Math.round((tw - .035) * 1200), 138, (x, w, h) => row(x, m, [q.p], 0, 0, w, h)), transparent: true, emissive: '#fff', emissiveIntensity: .12 })), 0, th * .5, depth / 2 + .0015, false); geos.push(geo); const p = new T.Group(); p.add(mesh(geo, plasticOf({ color: flowAt(list, (i + .5) / n) })), mark); p.position.set(cx, H / 2, 0); group.add(p); });
          scale = .9;
        }
      }
      if (GLOW[kind]) {
        const list = flow(g.platforms.length ? g.platforms : ['PC']), lid = LID[kind] || { th: .27, logo: .56, deep: .8 }, flush = kind === 'flush' || !!lid.flush, th = lid.th, zf = flush ? D / 2 + .003 : D * lid.deep / 2, tw = flush ? W - .055 : lid.narrow ? W - lid.narrow : lid.hug ? Math.min(W - .06, list.length * lid.near + .1) : W - .06, rim = lid.rim || (LID[kind] ? .024 : .04), pw = flush ? tw : tw - rim, ph = flush ? th : th - (lid.rim || (LID[kind] ? .024 : .045)), cw = Math.round(1240 * pw), cap = lid.near ? lid.near * 1240 : undefined, ch = Math.round(cw * ph / pw), lights = [];
        const art = img || wide, seen = art && globalThis.readColors ? readColors(art) : null;
        // Case colour. Yellows and oranges stay light, because darkening them turns them brown.
        const shade = (h, c) => { const warm = h > 45 && h < 125; return { base: hex(`oklch(${warm ? .72 : .45} ${Math.min(.17, c * 1.15)} ${h})`), ink: warm ? '#17130a' : '#fff' }; };
        const night = { base: '#1f2a78', ink: '#fff' }, look2 = kind === 'match' ? (seen ? shade(+seen.h, +seen.c) : night) : kind === 'pop' ? (seen ? shade(+seen.h2, +seen.c2) : night) : kind === 'night' ? night : kind === 'snow' ? { base: '#eceef2', ink: '#14161b' } : kind === 'jet' ? { base: '#030304', ink: '#fff' } : null;
        const strip = flush ? Math.round(th / (H - .055) * 1524) : 0; const shell = plasticOf({ color: look2 ? look2.base : '#2b303a', ...(look2 ? { roughness: .3, envMapIntensity: .8 } : {}) });
        group.add(copy([], sheet(Math.round(1000 * q), Math.round(1524 * q), (x, w, h) => { x.fillStyle = '#0f1116'; x.fillRect(0, 0, w, h); if (art) return cover(x, art, 0, strip * q, w, h - strip * q, .3);
          x.fillStyle = '#1d1f26'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `600 ${Math.round(92 * q)}px "Instrument Sans"`; const rows = ['']; for (const word of g.title.split(' ')) { const next = (rows.at(-1) + ' ' + word).trim(); if (x.measureText(next).width > w * .82 && rows.at(-1)) rows.push(word); else rows[rows.length - 1] = next; } rows.forEach((l, k) => x.fillText(l, w / 2, h / 2 + (k - (rows.length - 1) / 2) * 112 * q)); }), shell, look2 ? look2.base : '#20242c', look2?.ink));
        const geo = flush ? null : tabGeo(tw, th, D * lid.deep, { r: LID[kind] ? .035 : .05, flare: .012 }), p = new T.Group(); p.position.y = flush ? H / 2 - .0275 - th : H / 2; group.add(p);
        if (geo) { geos.push(geo); p.add(mesh(geo, look2 ? shell : plasticOf({ color: '#1b1e25', roughness: .35 }))); }
        const light = (map, w, h, x, y, z, o) => { const q = mesh(new T.PlaneGeometry(w, h), mat(new T.MeshBasicMaterial({ map, transparent: true, toneMapped: false, depthWrite: false, ...o })), x, y, z, false); q.receiveShadow = false; geos.push(q.geometry); lights.push(q.material); return q; };
        p.add(light(sheet(cw, ch, (x, w, h) => { x.beginPath(); x.roundRect(0, 0, w, h, flush ? 0 : LID[kind] ? 32 : 50); x.clip(); x.fillStyle = '#0f1116'; x.fillRect(0, 0, w, h); GLOW[kind](x, w, h, spots(list, w, cap)); }), pw, ph, 0, th * .5, zf + .001));
        const mark = mesh(new T.PlaneGeometry(pw, ph), mat(new T.MeshBasicMaterial({ map: sheet(cw, ch, (x, w, h) => { const s = spots(list, w, cap), z = h * lid.logo; s.at.forEach((q) => row(x, m, [q.p], q.x - s.cell / 2 + 14, (h - z) / 2 - (kind === 'rise' ? h * .04 : 0), s.cell - 28, z)); }), transparent: true, toneMapped: false, depthWrite: false })), 0, th * .5, zf + .003, false); mark.renderOrder = 3; geos.push(mark.geometry); p.add(mark);
        if (kind === 'spill') { // The light also falls down the top of the cover.
          const fall = light(sheet(1000, 620, (x, w, h) => { const s = spots(list, w); s.at.forEach((q) => soft(x, q.c, q.x, -h * .06, s.cell * .95, h * .8, .62)); }), W - .055, .8, 0, H / 2 - .4 - .0275, D / 2 + .004); fall.renderOrder = 2; group.add(fall);
        }
        if (first.back) group.back = lookBack(group, W, H, D, '#121845');
        pose = (out) => lights.forEach((q) => q.color.setScalar(kind === 'wake' ? .34 + out * .66 : .9 + out * .3)); scale = flush ? 1 : look2 ? .955 : LID[kind] ? .94 : .9;
      }
      if (['mould', 'cards', 'clear', 'sign'].includes(kind)) {
        const t = img && globalThis.readColors ? readColors(img) : null, tone = (L, k = 1) => t ? hex(`oklch(${L} ${t.c * k} ${t.h})`) : hex(`oklch(${L} .012 265)`);
        const warm = t && t.h > 45 && t.h < 125, base = kind === 'mould' ? tone(warm ? .6 : .42, warm ? 1.1 : .85) : kind === 'clear' ? '#3a404b' : '#20242c', on = fam.flatMap((f) => f.on), z0 = D / 2;
        const caseMat = kind === 'mould' ? plasticOf({ color: base, roughness: .3 }) : kind === 'clear' ? plasticOf({ color: '#c9d3e2', transparent: true, opacity: .42, roughness: .08 }) : plasticOf({ color: '#2b303a' });
        group.add(copy([{ color: base, on }], sheet(1000, 1524, (x, w, h) => cover(x, img, 0, 0, w, h)), caseMat, base));
        // White logos with no background, so the tab itself is what you see behind them.
        const logo = (ids, w, h, gap = 60) => mesh(new T.PlaneGeometry(w, h), mat(new T.MeshStandardMaterial({ map: sheet(Math.round(w * 1200), Math.round(h * 1200), (x, W2, H2) => row(x, m, ids, 0, 0, W2, H2, gap)), transparent: true, roughness: .5, emissive: '#fff', emissiveIntensity: .12 })), 0, 0, 0, false);
        const parts = []; const add = (geo, material, mark, x, y, z, front) => { const p = new T.Group(); mark.position.set(0, y, front + .0015); p.add(mesh(geo, material), mark); p.position.set(x, H / 2, z); group.add(p); parts.push(p); geos.push(geo); return p; };
        if (kind === 'mould' || kind === 'clear') {
          const clear = kind === 'clear', gap = .07, tw = Math.min(.24, (W - .14 - gap * (on.length - 1)) / on.length), th = clear ? .2 : .185, depth = clear ? .05 : D * .62;
          const material = clear ? plasticOf({ color: t ? hex(`oklch(.8 ${t.c * .7} ${t.h})`) : '#dfe6f0', transparent: true, opacity: .5, roughness: .06, envMapIntensity: 1.6 }) : caseMat;
          on.forEach((p, i) => add(tabGeo(tw, th, depth), material, logo([p], tw - .035, .115), -W / 2 + .07 + tw / 2 + i * (tw + gap), th * .5, 0, depth / 2));
          pose = (out) => parts.forEach((p) => { p.position.y = H / 2 + (clear ? out * .025 : 0); });
        }
        if (kind === 'cards') {
          const n = on.length, step = Math.min(.27, (W - .16 - .2) / n), tw = step + .1, th = .2;
          const colors = on.map((p) => fam.find((f) => f.on.includes(p)).color);
          on.forEach((p, i) => { const q = add(tabGeo(tw, th, .022, { r: .03, flare: .012, slant: .035 }), mat(new T.MeshStandardMaterial({ color: hex(`color-mix(in oklab, ${colors[i]} 78%, #14161b)`), roughness: .75 })), logo([p], step - .05, .11), -W / 2 + .11 + tw / 2 + i * step, th * .52, z0 - .035 - i * .024, .011); q.children[1].position.x = i ? .068 : 0; });
          pose = (out) => parts.forEach((p, i) => { p.position.y = H / 2 + out * .012 * (i + 1); });
        }
        if (kind === 'sign') {
          const tw = W - .1, th = .235, glow = tone(warm ? .66 : .56, 1.15), p = add(tabGeo(tw, th, D * .8, { r: .05, flare: .015 }), plasticOf({ color: '#1b1e25', roughness: .35 }), logo(on, tw - .16, .115, 78), 0, th * .5, 0, D * .4 + .004);
          const lit = mesh(new T.PlaneGeometry(tw - .05, th - .05), mat(new T.MeshBasicMaterial({ map: sheet(1000, 156, (x, w, h) => { x.beginPath(); x.roundRect(0, 0, w, h, 34); x.clip(); const q = x.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w * .56); q.addColorStop(0, glow); q.addColorStop(1, tone(warm ? .54 : .36, 1)); x.fillStyle = q; x.fillRect(0, 0, w, h); }), transparent: true, toneMapped: false })), 0, th * .5, D * .4 + .0008, false); p.add(lit); p.children[1].renderOrder = 2;
          pose = (out) => { lit.material.color.setScalar(.86 + out * .4); };
        }
        scale = .9;
      }
      return { group, own, geos, pose, scale, shift, back: group.back };
    }
    if (kind === 'steel') {
      const art = mat(new T.MeshPhysicalMaterial({ map: sheet(866, 1300, (x, w, h) => cover(x, img || wide, 0, 0, w, h)), metalness: .72, roughness: .3, bumpMap: steelBump, bumpScale: 1.4, clearcoat: .35, clearcoatRoughness: .3, envMapIntensity: 1.7 })), steel = mat(new T.MeshStandardMaterial({ color: '#9aa1ad', metalness: 1, roughness: .28 }));
      group.add(mesh(steelGeo, [steel, mat(new T.MeshStandardMaterial({ map: spineArt(g.title, look, null, '#4d525c'), metalness: .8, roughness: .34 })), steel, steel, art, steel]));
      return { group, own };
    }
    const plastic = mat(new T.MeshPhysicalMaterial({ color: look[0], roughness: .22, clearcoat: 1, clearcoatRoughness: .12, transparent: true, opacity: .96 })), body = new T.Group();
    const spine = mesh(side, mat(gloss(spineArt(g.title, look, m))), -W / 2 - .0012, 0, 0, false); spine.rotation.y = -Math.PI / 2;
    body.add(mesh(half, plastic, 0, 0, D / 4), mesh(half, plastic, 0, 0, -D / 4), ...front(mat, print(img, look, platform, m)), spine); group.add(body);
    if (kind === 'sealed') {
      body.add(mesh(wrapGeo, film, 0, 0, 0, false));
      const n = g.date ? Math.round((new Date(g.date + 'T00:00:00') - new Date().setHours(0, 0, 0, 0)) / 864e5) : null, big = g.off ? g.now : n > 0 ? String(n) : 'NEW', small = g.off ? '-' + g.off + '%' : n > 0 ? (n === 1 ? 'day to go' : 'days to go') : g.date ? 'out now' : 'date to come';
      const s = mesh(new T.CircleGeometry(.27, 64), mat(new T.MeshPhysicalMaterial({ map: sheet(400, 400, (x, w) => { x.fillStyle = g.off ? '#C6F24E' : '#FFD84A'; x.fillRect(0, 0, w, w); x.fillStyle = '#0D0E12'; x.textAlign = 'center'; x.textBaseline = 'middle'; let z = 170; do { x.font = `700 ${z}px "Instrument Sans"`; z -= 4; } while (x.measureText(big).width > 310); x.fillText(big, w / 2, 168); x.font = '600 60px "Instrument Sans"'; x.fillText(small, w / 2, 284); }), roughness: .5, clearcoat: .5, clearcoatRoughness: .3 })), .34, -.64, D / 2 + .012); s.rotation.z = .14; body.add(s);
    }
    let disc = null;
    if (kind === 'disc') {
      disc = new T.Group(); const card = platform.startsWith('Switch');
      if (card) { const label = mat(new T.MeshPhysicalMaterial({ map: sheet(500, 640, (x, w, h) => { cover(x, img, 0, 0, w, h, .35); x.fillStyle = look[1]; x.fillRect(0, h - 90, w, 90); stamp(x, m[look[2]], 28, h - 72, 54); }), roughness: .5, clearcoat: .4 })); disc.add(mesh(new RoundedBoxGeometry(.66, .92, .06, 4, .03), mat(new T.MeshPhysicalMaterial({ color: look[1], roughness: .45, clearcoat: .4 }))), mesh(new T.PlaneGeometry(.54, .69), label, 0, .04, .0312, false)); }
      else { const lab = mat(new T.MeshPhysicalMaterial({ map: sheet(800, 800, (x, w, h) => { cover(x, wide || img, 0, 0, w, h); }), roughness: .26, metalness: .35, clearcoat: 1, iridescence: .7, iridescenceIOR: 1.6, side: T.DoubleSide })), silver = mat(new T.MeshStandardMaterial({ color: '#cfd3da', metalness: 1, roughness: .18, side: T.DoubleSide })); disc.add(mesh(discGeo, lab), mesh(new T.RingGeometry(.075, .15, 64), silver, 0, 0, .001, false), mesh(new T.RingGeometry(.585, .6, 96), silver, 0, 0, .001, false)); }
      disc.userData.card = card; group.add(disc);
    }
    return { group, disc, own };
  }
  // Every picture is drawn in a corner of one big surface. Resizing that surface for each picture made the motion stutter.
  const room = new T.Vector2(1, 1);
  // A shader program is kept once it is built. Left alone, the last case that uses one takes it along when it goes, and the next game page has to build them all over again, which holds everything up for a moment.
  const pinned = new WeakSet(); let pins = 0; const pin = () => { const all = r.info.programs; if (!all || all.length === pins) return; for (const p of all) if (!pinned.has(p)) { pinned.add(p); p.usedTimes++; } pins = all.length; };
  const shoot = (w, h, camera, canvas) => {
    if (room.x < w || room.y < h) { room.set(Math.max(room.x, w), Math.max(room.y, h)); r.setSize(room.x, room.y, false); }
    r.setViewport(0, 0, w, h); r.setScissor(0, 0, w, h); r.setScissorTest(true); r.render(scene, camera); pin(); const x = canvas.getContext('2d'); return () => { x.clearRect(0, 0, w, h); x.drawImage(r.domElement, 0, room.y - h, w, h, 0, 0, w, h); };
  };
  // angle: how far it is turned. out: how far the disc or card has slid out, 0 to 1. sharp: the most pixels drawn for each one on the page (a small picture can afford more).
  // ground: 0 leaves out the shadow on the floor, for a case that stands on something of its own.
  // glow: 0 leaves out the halo of a hyped case, for one that stands among others. A case that glows throws less of a shadow.
  // under: a canvas for the shadow on the floor, which is then left out of the case's own picture. The page can move the case over its shadow that way, as it does to let it breathe.
  // It is drawn first, with the case there to throw it but nothing of the case showing (see veil), and the case after it, lit by the same shadows.
  function paint(canvas, item, { angle = .4, out = 0, lift = 0, sharp = 2, ground = 1, glow = 1, under = null } = {}) {
    const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, sharp)), h = Math.round(w / ratio); if (!w) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const { group, disc } = item; group.rotation.set(0, angle, 0); group.position.set(0, lift, 0); group.scale.setScalar(1);
    if (item.scale) { item.pose?.(out); group.scale.setScalar(item.scale); group.position.set(item.shift, lift - H / 2 * (1 - item.scale), 0); }
    if (disc) { const c = disc.userData.card; disc.position.set((c ? .5 : .3) + out * (c ? .46 : .42), c ? .3 : 0, 0); if (!c) disc.rotation.z = -out * 1.6; group.scale.setScalar(.86); group.position.x = -.1 - out * .13; group.position.y = lift - H * .07; }
    item.glows?.(glow); floor.material.opacity = .45 * ground * (1 - .6 * (item.lit?.() || 0) * glow); scene.add(group); item.aim?.(cam);
    if (under) { if (under.width !== w || under.height !== h) { under.width = w; under.height = h; } veil(group, true); try { shoot(w, h, cam, under)(); } finally { veil(group, false); } floor.material.opacity = 0; r.shadowMap.autoUpdate = false; }
    let put; try { put = shoot(w, h, cam, canvas); } finally { r.shadowMap.autoUpdate = true; scene.remove(group); floor.material.opacity = .45; } put();
  }
  // Nothing of a case is drawn, and it hides nothing, yet it still throws its shadow: what is left of the picture is the floor with that shadow on it.
  const veil = (group, on) => group.traverse((o) => { for (const x of [].concat(o.material || [])) { const u = x.userData; if (on === !!u.veiled) continue; u.veiled = on; if (on) { u.cw = x.colorWrite; u.dw = x.depthWrite; x.colorWrite = x.depthWrite = false; } else { x.colorWrite = u.cw; x.depthWrite = u.dw; } } });
  // The same box, drawn over the whole window. `view` is where a card's own canvas would sit, so it starts exactly in place.
  // loose: where the game is, for a case whose game can leave its tray (see `float`). sharp: the most pixels drawn for each one on the page.
  function stage(canvas, item, { angle = 0, out = 0, open = 0, lift = 0, view, ground = 0, sharp = 1.5, loose }) {
    const q = Math.min(devicePixelRatio, sharp, Math.max(1, Math.sqrt(2.6e6 / (innerWidth * innerHeight)))), w = Math.round(innerWidth * q), h = Math.round(innerHeight * q); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } // (on a big window it is drawn a little less sharp while it moves: every frame of it is the whole window)
    const { group, afloat } = item; group.rotation.set(0, angle, 0); group.position.set(0, lift, 0); group.scale.setScalar(1); item.pose(out, open); item.float?.(view, angle, open, loose);
    cam.setViewOffset(view.w, view.w / ratio, -view.x, -view.y, innerWidth, innerHeight); floor.material.opacity = .45 * ground * (1 - .6 * (item.lit?.() || 0)); item.aim?.(cam);
    // What lies behind the case is drawn first and by itself, and the case over it. On the page it is a picture of its own under the case's, with no shadow of the case on it:
    // drawn together with the case here, it stood in the case's shadow, and grew lighter the moment the page's own took its place.
    // What lies in front of the case is drawn last, each piece by itself and with the shadow it throws on whatever is under it on the page (the page's styles give `.loose canvas` the same one),
    // so the case in the air and the page's own show the same thing, and one takes the other's place unseen.
    const lying = afloat ? afloat.children.filter((n) => n.visible) : [], behind = lying.filter((n) => n.userData.under), over = lying.filter((n) => n.userData.over).sort((a, b) => a.userData.at.z - b.userData.at.z); for (const n of over) n.visible = false;
    if (behind.length) { const others = lying.filter((n) => !n.userData.under && !n.userData.over); for (const n of others) n.visible = false; floor.visible = false; scene.add(afloat); shoot(w, h, cam, canvas);
      for (const n of behind) n.visible = false; for (const n of others) n.visible = true; floor.visible = true; r.autoClear = false; r.clearDepth(); }
    scene.add(group); if (afloat) scene.add(afloat); shoot(w, h, cam, canvas)(); r.autoClear = true; scene.remove(group);
    if (over.length) { const x = canvas.getContext('2d'); for (const n of lying) n.visible = false; floor.visible = false;
      for (const n of over) { const p = n.userData.at, x0 = Math.max(0, Math.floor((p.x - p.r) * q)), y0 = Math.max(0, Math.floor((p.y - p.r) * q)), x1 = Math.min(w, Math.ceil((p.x + p.r) * q)), y1 = Math.min(h, Math.ceil((p.y + p.r) * q)); if (x1 <= x0 || y1 <= y0) continue;
        n.visible = true; r.render(scene, cam); pin(); n.visible = false; x.save(); x.shadowColor = 'rgba(0,0,0,' + (.5 * p.shade).toFixed(3) + ')'; x.shadowBlur = 14 * q; x.shadowOffsetY = 10 * q; x.drawImage(r.domElement, x0, room.y - h + y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0); x.restore(); }
      floor.visible = true; }
    for (const n of lying) n.visible = true; if (afloat) scene.remove(afloat); floor.material.opacity = .45; cam.clearViewOffset(); cam.aspect = ratio; cam.updateProjectionMatrix();
  }
  // Where the case sits inside its picture when it faces straight ahead, so a card can be exactly as big as the case.
  const frame = (f) => { const v = { x: 0, y: 0, w: 1 }, a = spot(v, -f.w / 2, f.h - H / 2, f.d / 2), b = spot(v, f.w / 2, -H / 2, f.d / 2); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; };
  const spot = (view, x, y, z = 0) => { cam.updateMatrixWorld(); const v = new T.Vector3(x, y, z).project(cam); return { x: view.x + (v.x + 1) / 2 * view.w, y: view.y + (1 - v.y) / 2 * view.w / ratio }; };
  // The other way round: the point at depth z that is seen at (x, y) of the window.
  const unspot = (view, x, y, z = 0) => { cam.updateMatrixWorld(); const v = new T.Vector3((x - view.x) / view.w * 2 - 1, 1 - (y - view.y) / (view.w / ratio) * 2, .5).unproject(cam), c = cam.position; return v.sub(c).multiplyScalar((z - c.z) / v.z).add(c); };
  // A case turned by `angle`: the box around it in its picture, in widths of the picture. Cases turned to show their spines are laid out with it.
  const turned = (f, angle) => { const c = Math.cos(angle), s = Math.sin(angle), v = { x: 0, y: 0, w: 1 }, pts = []; for (const x of [-f.w / 2, f.w / 2]) for (const y of [-H / 2, f.h - H / 2]) for (const z of [-f.d / 2, f.d / 2]) pts.push(spot(v, x * c + z * s, y, z * c - x * s)); const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y); return { l: Math.min(...xs), r: Math.max(...xs), t: Math.min(...ys), b: Math.max(...ys) }; };
  // The same case as points round its edges, front and back, with its corners rounded: the page draws its outline from them, which is where a hyped case lets off its sparks.
  const edges = (f, angle) => { const c = Math.cos(angle), s = Math.sin(angle), v = { x: 0, y: 0, w: 1 }, R = Math.min(ROUND, f.w / 2, f.h / 2), pts = [];
    for (const z of [-f.d / 2, f.d / 2]) for (const [sx, sy] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) for (let a = 0; a <= 3; a++) { const t = a * Math.PI / 6, x = sx * (f.w / 2 - R + R * Math.cos(t)), y = (sy > 0 ? f.h - H / 2 - R : R - H / 2) + sy * R * Math.sin(t); pts.push(spot(v, x * c + z * s, y, z * c - x * s)); }
    return pts; };
  // One loose disc or card. The square canvas shows 1.5 units, so there is room to tilt.
  const near2 = new T.PerspectiveCamera(22, 1, .1, 20); near2.position.z = .75 / Math.tan(11 * Math.PI / 180);
  function loose(canvas, p, { rot = 0, tx = 0, ty = 0 }) {
    const w = Math.round(canvas.clientWidth * Math.min(devicePixelRatio, 2)); if (!w) return; if (canvas.width !== w) canvas.width = canvas.height = w;
    p.t.rotation.set(tx, ty, 0); if (p.node.userData.turn) p.node.userData.turn(rot); else p.node.rotation.z = rot;
    floor.visible = false; scene.add(p.t); const put = shoot(w, w, near2, canvas); scene.remove(p.t); floor.visible = true; put();
  }
  // The last few boxes are kept for a moment, so the graphics chip can reuse its programs instead of building them again for every cover.
  const old = [], drop2 = (item) => { item.own.forEach((x) => { if (!x.userData.shared) x.map?.dispose(); x.dispose(); }); item.geos?.forEach((x) => x.dispose()); };
  const free = (item) => { if (old.includes(item)) return; old.push(item); if (old.length > 3) drop2(old.shift()); };
  // The browser can take 3D away at any time. Pages ask before trusting a picture.
  const lost = () => r.getContext().isContextLost(), end = () => r.dispose();
  // The programs a case still needs are built before it is first drawn, in the background where the browser can do that. Drawing it straight away would wait for them with everything else at a standstill.
  const apart = r.extensions.has('KHR_parallel_shader_compile'), ready = (item) => apart && item?.group ? r.compileAsync(item.group, cam, scene).then(() => {}, () => {}) : Promise.resolve();
  // Its pictures are handed to the graphics chip ahead of time too, so the first frame of a case that flies does not wait for them.
  // One at a time, with a turn for the browser between them: sent all at once they held everything up for as long as the lot took.
  const warm = async (item) => { const sent = new Set(); try { for (const x of item?.own || []) for (const k of ['map', 'bumpMap', 'alphaMap']) { const t = x[k]; if (!t?.image || sent.has(t)) continue; sent.add(t); r.initTexture(t); await pause(); } } catch { /* they are sent when it is first drawn */ } };
  // The surface is made big enough for a case in the air ahead of time (see `stage`), so the first one to fly does not wait for that.
  const fit = () => { try { const q = Math.min(devicePixelRatio, 1.5, Math.max(1, Math.sqrt(2.6e6 / (innerWidth * innerHeight)))), w = Math.round(innerWidth * q), h = Math.round(innerHeight * q); if (room.x < w || room.y < h) { room.set(Math.max(room.x, w), Math.max(room.y, h)); r.setSize(room.x, room.y, false); } } catch { /* it grows when it has to */ } };
  return { lost, end, build, paint, stage, spot, frame, turned, edges, loose, free, ready, warm, fit };
}
