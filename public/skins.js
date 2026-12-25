// What a sticker is made of. Takes a flat sticker picture and lights it as a real surface: the light comes from above, a little to the left, like on the cases.
// Sizes are in case units (a cover is about 1.3 wide), so small and large stickers get the same material.
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const LIGHT = [-.3, -.68, .67];
const rand = (t) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
const N = 128, grain = (() => { const r = rand('grain'), a = new Float32Array(N * N); for (let i = 0; i < a.length; i++) a[i] = r(); return a; })();
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), g = (p, q) => grain[(q & (N - 1)) * N + (p & (N - 1))]; return (g(i, j) * (1 - a) + g(i + 1, j) * a) * (1 - b) + (g(i, j + 1) * (1 - a) + g(i + 1, j + 1) * a) * b - .5; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const soft = (c, r) => { const o = canvas(c.width, c.height), x = o.getContext('2d', { willReadFrequently: true }), far = c.width * 2; x.shadowColor = '#000'; x.shadowBlur = r * 2; x.shadowOffsetX = far; x.drawImage(c, -far, 0); return x.getImageData(0, 0, c.width, c.height).data; };
// How far each corner of the shape reaches toward the bottom left, where a sticker starts to come loose.
const reach = (a, w, h) => { let m = -1e9; for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (a[(y * w + x) * 4 + 3] > 128) m = Math.max(m, y - x); return m; };
export const SKINS = {
  paper: { tint: [.965, .95, .915], thick: .00035, edge: .0022, close: true },
  vinyl: { tint: [.95, .955, .965], thick: .0012, edge: .0032 },
  peel: { tint: [.915, .91, .9], thick: .001, edge: .003 },
  worn: { tint: [.945, .92, .865], thick: .001, edge: .0036 },
};
export function dress(src, ppu, name, seed = '') {
  const S = SKINS[name], w = src.width, h = src.height, out = canvas(w, h), x = out.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
  const img = x.getImageData(0, 0, w, h), d = img.data, near = soft(src, S.edge * ppu), H = new Float32Array(w * h), r = rand(name + seed), ox = r() * 90, oy = r() * 90;
  const far = reach(d, w, h) / ppu / Math.SQRT2, curl = Math.min(.2, w / ppu * .36);
  const folds = name === 'worn' ? [0, 1].map((i) => { const a = i ? -.5 + r() * .5 : .9 + r() * .5, nx = Math.cos(a), ny = Math.sin(a); return { nx, ny, c: (w * (.25 + r() * .5) * nx + h * (.3 + r() * .4) * ny) / ppu }; }) : [];
  const dots = name === 'vinyl' ? [0, 1, 2].map(() => ({ x: (.15 + r() * .7) * w / ppu, y: (.2 + r() * .6) * h / ppu, q: .011 + r() * .012 })) : [];
  const lift = new Float32Array(name === 'peel' ? w * h : 0);
  for (let y = 0, i = 0; y < h; y++) for (let q = 0; q < w; q++, i++) {
    if (!near[i * 4 + 3]) continue; const X = q / ppu, Y = y / ppu; let z = step(.42, .98, near[i * 4 + 3] / 255) * S.thick;
    if (name === 'paper') z += noise((X + ox) * 130, (Y + oy) * 130) * .0003 + noise((X + oy) * 75 + (Y + ox) * 40, (Y + oy) * 75 - (X + ox) * 40) * .00028 + noise((X + ox) * 8, (Y + oy) * 8) * .0004;
    if (name === 'vinyl') { z += noise((X + ox) * 6, (Y + oy) * 6) * .004; for (const b of dots) { const t = 1 - ((X - b.x) ** 2 + (Y - b.y) ** 2) / (b.q * b.q); if (t > 0) z += t * t * .0011; } }
    if (name === 'peel') { const t = Math.max(0, 1 - (far - (Y - X) / Math.SQRT2) / curl); lift[i] = t; z += t * t * .055 + noise((X + ox) * 7, (Y + oy) * 7) * .001; }
    if (name === 'worn') { z += noise((X + ox) * 10, (Y + oy) * 10) * .0028 + noise((X + ox) * 120, (Y + oy) * 120) * .0003; for (const f of folds) { const e = X * f.nx + Y * f.ny - f.c + noise(X * 16 + ox, Y * 16) * .02; z += .0016 * Math.exp(-Math.abs(e) / .008); } }
    H[i] = z;
  }
  const flat = LIGHT[2];
  for (let y = 0, i = 0; y < h; y++) for (let q = 0; q < w; q++, i++) {
    const p = i * 4; if (!d[p + 3]) continue; const X = q / ppu, Y = y / ppu;
    const sx = (H[y * w + Math.min(w - 1, q + 1)] - H[y * w + Math.max(0, q - 1)]) * ppu / 2, sy = (H[Math.min(h - 1, y + 1) * w + q] - H[Math.max(0, y - 1) * w + q]) * ppu / 2;
    const len = Math.hypot(sx, sy, 1), lit = clamp((-sx * LIGHT[0] - sy * LIGHT[1] + flat) / len / flat, .5, 1.22);
    const dark = 1 - (d[p] * .3 + d[p + 1] * .59 + d[p + 2] * .11) / 255; let ink = 1, add = 0, wear = 0;
    if (name === 'paper') ink = 1 + dark * .5 * Math.max(0, noise((X + ox) * 60, (Y + oy) * 60) + .1); // ink soaks in unevenly
    if (name === 'vinyl') { const e = (X * .5 + Y) * 1 / (h / ppu) + sx * .5 + sy * 1.1; add = 62 * (step(.16, .3, e) - step(.44, .62, e)) + 150 * step(.13, .3, -sy) * .5; } // a window's reflection, bent by the surface
    if (name === 'peel') { const t = lift[i]; ink = 1 - .3 * Math.exp(-(((t - .16) / .13) ** 2)) * step(0, .05, t); add = 40 * step(.3, .6, t) * (1 - step(.7, 1, t)); }
    if (name === 'worn') { const n = noise((X + ox) * 70, (Y + oy) * 70) + noise((X + ox) * 150, (Y + oy) * 150) * .5; for (const f of folds) { const e = Math.abs(X * f.nx + Y * f.ny - f.c + noise(X * 16 + ox, Y * 16) * .02); wear = Math.max(wear, (1 - step(.001, .008, e)) * step(-.1, .2, n)); } wear = Math.max(wear, step(.42, .55, n) * .7); ink = 1 - .16 * step(.02, .4, noise((X + ox) * 7, (Y + oy) * 7) + .1) - .12 * (1 - near[p + 3] / 255); }
    for (let k = 0; k < 3; k++) { let v = d[p + k]; if (name === 'paper' || name === 'worn') v = 20 + v * .922; if (wear) v += (232 - v) * wear * .85; if (ink > 1) v += (255 - v) * (ink - 1) * .35; else v *= ink; d[p + k] = clamp(v * S.tint[k] * lit + add, 0, 255); }
  }
  x.putImageData(img, 0, 0);
  // The shadow: dark and tight where it is stuck down, wider and softer where it has come loose.
  const m = .075, sh = canvas(Math.ceil(w + m * 2 * ppu), Math.ceil(h + m * 2 * ppu)), s = sh.getContext('2d'), away = sh.width * 3;
  const cast = (c, blur, dark, dx, dy) => { s.shadowColor = `rgba(0,0,0,${dark})`; s.shadowBlur = blur * ppu; s.shadowOffsetX = away + dx * ppu; s.shadowOffsetY = dy * ppu; s.drawImage(c, m * ppu - away, m * ppu); };
  if (S.close) { cast(src, .011, .1, .0008, .0026); cast(src, .003, .26, .0005, .0013); } // thin paper, pressed flat: little more than a line of shade under its lower edge
  else { cast(src, .03, .26, .003, .009); cast(src, .009, .6, .0015, .0045); }
  if (name === 'peel') { const c = canvas(w, h), y = c.getContext('2d'); y.drawImage(src, 0, 0); y.globalCompositeOperation = 'destination-in'; const e = far * ppu * Math.SQRT2, k = curl * ppu * Math.SQRT2, cx = w / 2, cy = cx + e, l = y.createLinearGradient(cx - k / 2 * -1, cy - k / 2, cx, cy); l.addColorStop(0, 'rgba(0,0,0,0)'); l.addColorStop(1, '#000'); y.fillStyle = l; y.fillRect(0, 0, w, h); cast(c, .06, .85, -.004, .05); cast(c, .03, .75, -.002, .034); cast(c, .015, .5, 0, .02); }
  return { map: out, shadow: sh, m };
}
