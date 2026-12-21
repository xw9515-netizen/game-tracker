// Finds the strongest colour on a cover, and a second one that is clearly different. Works in OKLCH so every hue ends up equally readable.
function readColors(img) {
  const c = document.createElement('canvas'), W = 48, H = 72; c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, W, H);
  const px = x.getImageData(0, 0, W, H).data, bins = Array.from({ length: 24 }, () => ({ w: 0, a: 0, b: 0, c: 0 })), lin = (v) => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  for (let i = 0; i < px.length; i += 4) {
    const r = lin(px[i]), g = lin(px[i + 1]), b = lin(px[i + 2]), l = Math.cbrt(.4122 * r + .5363 * g + .0815 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b);
    const L = .2105 * l + .7936 * m - .0041 * s, A = 1.978 * l - 2.4286 * m + .4506 * s, B = .0259 * l + .7828 * m - .8087 * s, C = Math.hypot(A, B);
    if (L < .22 || L > .96 || C < .035) continue;
    const n = bins[Math.floor(((Math.atan2(B, A) * 180 / Math.PI + 360) % 360) / 15) % 24], w = C ** 1.5; n.w += w; n.a += A * w; n.b += B * w; n.c += C * w;
  }
  const around = (i) => bins[i].w + .5 * (bins[(i + 1) % 24].w + bins[(i + 23) % 24].w), hue = (n) => (Math.atan2(n.b, n.a) * 180 / Math.PI + 360) % 360, order = bins.map((n, i) => i).filter((i) => bins[i].w).sort((a, b) => around(b) - around(a));
  if (!order.length || around(order[0]) < 1.2) return null; // a grey cover keeps the normal look
  const one = bins[order[0]], h = hue(one), gap = (i) => { const d = Math.abs(hue(bins[i]) - h); return Math.min(d, 360 - d); }, two = bins[order.find((i) => gap(i) > 45 && around(i) > around(order[0]) * .12) ?? order[0]];
  const pick = (n) => Math.min(.16, Math.max(.07, n.c / n.w));
  return { h: h.toFixed(1), c: pick(one).toFixed(3), h2: hue(two).toFixed(1), c2: pick(two).toFixed(3), tint: Math.min(.038, pick(one) * .3).toFixed(3) };
}
