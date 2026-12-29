// Search that reaches every game, not only the few hundred on the site's lists.
// The public copy of the site has no server to ask, so the catalog is read as plain files: about 50,000 games from IGDB (build-catalog.js makes them).
//   /api/find/index   how many parts the search index has
//   /api/find/<k>     one part of it, 10,000 games, the best known first. A row holds all that a card and its case show:
//                     [id, title, date, platform bits, cover, hero, other names, hype, ESRB rating, subscription bits, logo]
//   /api/more/<n>     the rest of what a game's page shows, for the games whose id is n * 128 up to n * 128 + 127
// Nothing is fetched until the search box is first used, or a game that is on no list is opened by its address.
// This file knows nothing of the page: it answers with games in the shape the lists use, and the page decides what to show.
const IMG = 'https://images.igdb.com/igdb/image/upload/', art = (id, size, ext = 'jpg') => (id ? IMG + 't_' + size + '/' + id + '.' + ext : '');
const get = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });

/* ---------- Reading a title the way people type it ---------- */
// Lower case, no accents, "&" as "and", no apostrophes or full stops (so "Baldur's" is "baldurs" and "S.T.A.L.K.E.R." is "stalker"), everything else a space.
const fold = (s) => { let t = String(s).toLowerCase(); if (/[^\x00-\x7f]/.test(t)) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return t.replace(/&/g, ' and ').replace(/['\u2019\u2018`.]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); };
// A numbered game is found by either way of writing its number: "Baldur's Gate III" by "baldurs gate 3".
const ROMAN = { ii: '2', iii: '3', iv: '4', v: '5', vi: '6', vii: '7', viii: '8', ix: '9', x: '10', xi: '11', xii: '12', xiii: '13', xiv: '14', xv: '15', xvi: '16' }, DIGIT = Object.fromEntries(Object.entries(ROMAN).map(([r, d]) => [d, r]));
// What is kept for each game, so a search is a few plain string tests:
//   h  " title\n" and then its numbers the other way round (" 3"); every word has a space before it, and the line break marks where the title ends
//   a  its other names, the same way (" gta 5 gta v")
//   c  the title with no spaces, for a word typed as one that the title writes as two ("spiderman")
const NUMBERED = /(^| )(\d{1,2}|[ivx]{1,5})( |$)/;
// Two ways of writing one title read the same: "Baldur's Gate 3" and "Baldur's Gate III".
const same = (title) => fold(title).split(' ').map((w) => ROMAN[w] || w).join(' ');
const shelve = (title, names) => { const t = fold(title), nums = NUMBERED.test(t) ? t.split(' ').map((w) => ROMAN[w] || DIGIT[w]).filter(Boolean).join(' ') : ''; return [' ' + t + '\n' + (nums ? ' ' + nums : ''), names ? ' ' + fold(names) : '', t.replaceAll(' ', '')]; };
const asked = (q) => { const tokens = fold(q).split(' ').filter(Boolean); if (!tokens.length) return null; const phrase = tokens.join(' '), other = tokens.map((t) => DIGIT[t] || t).join(' '); return { tokens, heads: tokens.map((t) => ' ' + t), phrases: other === phrase ? [phrase] : [phrase, other], joined: tokens.join('') }; };
// How well a game answers what was typed: 0 it is the title, 1 the title starts with it, 2 every word typed starts a word of the title,
// 3 it was found through another name or inside a word, -1 not at all.
function grade(Q, h, a, c) {
  for (const p of Q.phrases) if (h.startsWith(p, 1)) return h.charCodeAt(1 + p.length) === 10 ? 0 : 1;
  let cls = 2;
  for (let i = 0; i < Q.heads.length; i++) {
    if (h.includes(Q.heads[i])) continue;
    const t = Q.tokens[i];
    if ((a && a.includes(Q.heads[i])) || ((t.length >= 4 || t.charCodeAt(0) > 127) && c.includes(t))) { cls = 3; continue; }
    return Q.tokens.length > 1 && Q.joined.length >= 4 && c.includes(Q.joined) ? 3 : -1;
  }
  return cls;
}
// Where a match stands among the answers, lowest first. The best known games come first, and a weaker match has to be that much better known to pass
// a stronger one: the title itself all but always leads. A game on a console you do not play on is held back the same way.
const WEIGHT = [.05, 1, 2.5, 6], place = (cls, at, mine) => (at + 20) * WEIGHT[cls] * (mine ? 1 : 3);

/* ---------- The search index ---------- */
let parts = [], count = 0, per = 10000, loading = null, failed = false, failedAt = 0; const spot = new Map(); // spot: id -> [part, row]
const done = () => count > 0 && parts.filter(Boolean).length === count;
const tell = () => dispatchEvent(new Event('catalog'));
function warm() {
  if (loading || (failed && Date.now() - failedAt < 10000)) return loading; // after a failure it is asked for again, but not on every key
  failed = false;
  return loading = get('/api/find/index').then((x) => {
    count = x.parts;
    return Promise.all(Array.from({ length: count }, (_, k) => get('/api/find/' + k).then((rows) => {
      const h = new Array(rows.length), a = new Array(rows.length), c = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) { const r = rows[i]; [h[i], a[i], c[i]] = shelve(r[1], r[6]); spot.set(r[0], [k, i]); }
      if (k === 0) per = Math.max(rows.length, 1);
      parts[k] = { rows, h, a, c }; tell();
    })));
  }).catch(() => { failed = true; failedAt = Date.now(); loading = null; tell(); });
}
// The platforms in a row's bits, as the lists name them, and in their order.
const BITS = [[1, 'PC'], [2, 'Mac'], [4, 'Linux'], [8, 'Xbox'], [48, 'PlayStation'], [64, 'Switch'], [128, 'Switch 2']];
const day = (d) => /^\d{4}-\d\d-\d\d$/.test(d || '');
// A game as the lists hold one. `hypes` is where its hype starts; `base` says the same to a saved copy, which keeps no `hypes`.
const record = (id, title, d, m, cover, hero, hy, e, sv, logo) => ({ id: 'i' + id, title, date: day(d) ? d : '', dateText: day(d) ? '' : d || '', poster: art(cover, 'cover_big_2x'), hero: art(hero, '1080p'), wide: '',
  platforms: BITS.filter(([b]) => m & b).map(([, p]) => p), ...(m & 48 ? { ps: [m & 16 && 'PS4', m & 32 && 'PS5'].filter(Boolean) } : {}), esrb: e || '',
  services: [sv & 1 && 'Game Pass', sv & 2 && 'PS Plus'].filter(Boolean), gamePass: !!(sv & 1), hypes: hy || 0, base: hy || 0, logo: art(logo, '720p', 'png'), url: '' });
const rowGames = new Map();
const fromRow = (r) => { let g = rowGames.get(r[0]); if (!g) rowGames.set(r[0], g = record(r[0], r[1], r[2], r[3], r[4], r[5], r[7], r[8], r[9] || 0, r[10])); return g; };

/* ---------- The rest of a game ---------- */
const shards = new Map(), SHARD = 128, num = (id) => (/^i\d{1,9}$/.test(id) ? +id.slice(1) : null);
const more = (n) => { const k = Math.floor(n / SHARD); let p = shards.get(k); if (!p) { p = get('/api/more/' + k).then((all) => all || {}); shards.set(k, p); p.catch(() => shards.delete(k)); } return p.then((all) => all[n] || null); };
const wholes = new Map();
// Everything the lists would say about a game: what its row says, and what only its page needs (a wide picture, its IGDB page, its shops, its genres),
// and the numbers of the games it is like (similar), which Recommended for you goes by.
function need(id) {
  const n = num(id); if (n == null) return Promise.resolve(null);
  let p = wholes.get(id); if (p) return p;
  p = more(n).then((x) => x && { ...record(n, x.t, x.d, x.m, x.c, x.h, x.hy, x.e, (x.sv || []).reduce((b, s) => b | (s === 'Game Pass' ? 1 : s === 'PS Plus' ? 2 : 0), 0), x.l),
    wide: art(x.w, 'screenshot_big'), url: x.u ? 'https://www.igdb.com/games/' + x.u : '', shops: x.s || {}, genres: x.g || [], similar: x.sm || [], whole: true });
  wholes.set(id, p); p.catch(() => wholes.delete(id)); return p;
}
// The same answer /api/game/<id> gives for a game on the lists.
const detail = (id) => { const n = num(id); return n == null ? Promise.resolve(null) : more(n).then((x) => x && { about: x.a || '', developer: x.dv || '', publisher: x.pb || '', genres: x.g || [], players: x.pl || [], price: null, score: null,
  shots: (x.sh || []).map((s) => ({ small: art(s, 'screenshot_med'), full: art(s, '1080p') })), trailer: null, youtube: x.y || null, shops: x.s || {}, esrb: x.e || '' }); };

window.catalog = {
  warm, need, detail, fold, same,
  // ready: the best known games can be searched. done: all of them can. failed: the files did not load.
  state: () => ({ ready: !!parts[0], done: done(), failed }),
  // A judge for the page's own games, so they are matched and ranked exactly like the catalog's: (title, id) -> [how well, where it stands], or null.
  // A game the catalog does not have stands where a fairly well known one would: the lists only hold games people are looking at now.
  judge(q, mine = () => true) { const Q = asked(q); return (title, id, g) => { if (!Q) return null; const [h, , c] = shelve(title), cls = grade(Q, h, '', c); if (cls < 0) return null; const at = spot.get(num(id)); return [cls, place(cls, at ? at[0] * per + at[1] : 300, mine(g))]; }; },
  // The games that answer `q`, best first: [{ id, cls, at, game }]. `mask` holds the platform bits of the consoles you play on (0 for all of them).
  search(q, mask = 0, limit = 80) {
    const Q = asked(q), hits = []; if (!Q || Q.joined.length < 2) return hits;
    for (let k = 0; k < parts.length; k++) { const p = parts[k]; if (!p) continue;
      for (let i = 0; i < p.rows.length; i++) { const cls = grade(Q, p.h[i], p.a[i], p.c[i]); if (cls >= 0) hits.push([place(cls, k * per + i, !mask || (p.rows[i][3] & mask) > 0), k, i, cls]); } }
    hits.sort((x, y) => x[0] - y[0]);
    return hits.slice(0, limit).map(([at, k, i, cls]) => ({ id: 'i' + parts[k].rows[i][0], cls, at, game: fromRow(parts[k].rows[i]) }));
  },
  // A game the index holds, by its id, without asking for any file.
  game(id) { const at = spot.get(num(id)); return at ? fromRow(parts[at[0]].rows[at[1]]) : null; },
};
tell();
