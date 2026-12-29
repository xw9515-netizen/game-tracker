// Makes a copy of the site that needs no server, for GitHub Pages, in dist/.
// Run `node server.js` first, then `node build-pages.js`. It takes a snapshot of the public game lists.
// Your keys, saved games, setup and Steam library are never included: on the public page those are kept in each visitor's own browser.
const fs = require('fs'), path = require('path'), DIR = __dirname, OUT = path.join(DIR, 'dist'), FROM = 'http://localhost:' + (process.env.PORT || 4321);
// The pages are read from public/, or from a copy of it named in PUB: a build takes minutes, and work on public/ can go on meanwhile.
const PUB = process.env.PUB || path.join(DIR, 'public');
const LISTS = ['upcoming', 'trending', 'released', 'recent', 'popular', 'sale', 'pass', 'movers', 'added', 'leaving'];
const get = async (u) => { const r = await fetch(FROM + u); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
const write = (f, s) => { fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true }); fs.writeFileSync(path.join(OUT, f), s); };
const SHIM = `<script>
/* No server here: lists come from files, and your games and setup stay in this browser. */
window.noServer = true;
(() => {
  const real = window.fetch.bind(window), FIELDS = ['id', 'appid', 'title', 'date', 'dateText', 'poster', 'hero', 'wide', 'platforms', 'ps', 'gamePass', 'services', 'price', 'esrb', 'url', 'logo', 'lists', 'own', 'digital', 'crowd', 'by', 'base', 'wished', 'gid'];
  const read = (k, or) => { try { return JSON.parse(localStorage.getItem(k)) || or; } catch { return or; } };
  const answer = (x) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
  const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return answer(v); } catch { return new Response('{}', { status: 507 }); } };
  window.fetch = async (u, o = {}) => {
    if (typeof u !== 'string' || !u.startsWith('/api/')) return real(u, o);
    const b = o.method === 'POST' ? JSON.parse(o.body) : null;
    if (u === '/api/games') return real('./api/games.json');
    if (u.startsWith('/api/game/')) return real('./api/game/' + u.slice(10) + '.json');
    if (u.startsWith('/api/find/') || u.startsWith('/api/more/')) return real('.' + u + '.json').then((r) => r.status === 404 && u[5] === 'm' ? answer({}) : r); // the search catalog; a group of games with no file is an empty one
    if (u === '/api/library') { const lib = read('game-tracker-library', {}); if (!b) return answer(lib); if (b.saved) lib[b.game.id] = Object.fromEntries(FIELDS.filter((f) => b.game[f] != null).map((f) => [f, b.game[f]])); else delete lib[b.game.id]; return keep('game-tracker-library', lib); }
    if (u === '/api/setup') { const old = read('game-tracker-setup', { consoles: [], services: [], chosen: false }); if (!b) return answer(old); return keep('game-tracker-setup', { ...b, prefer: !b.consoles.length || b.consoles.includes(b.prefer) ? b.prefer || '' : '', chosen: old.chosen || b.consoles.length + b.services.length > 0 }); }
    return real(u, o);
  };
})();
</script>
`;
(async () => {
  // Steam's follower counts and Wikipedia's reader counts come slowly (see fillCrowd and wikiViews in server.js). The snapshot waits for them, so every game starts from all its numbers.
  // CROWD_WAIT says how many minutes at most (150 unless given; 0 takes what is known now).
  await get('/api/games'); for (let i = 0, most = (process.env.CROWD_WAIT === undefined ? 150 : +process.env.CROWD_WAIT) * 6; ; i++) { const c = await get('/api/crowd'); if (!c.waiting) break; if (i >= most) { console.log(`not waited for: ${c.waiting} games still without a follower count`); break; } if (i % 6 === 0) console.log(`waiting for follower and reader counts: ${c.waiting} to go`); await new Promise((ok) => setTimeout(ok, 10000)); }
  const d = await get('/api/games'), ids = new Set();
  const clean = Object.fromEntries(LISTS.map((k) => [k, (d[k] || []).map(({ owned, ...g }) => { ids.add(g.id); return g; })]));
  fs.rmSync(OUT, { recursive: true, force: true });
  write('api/games.json', JSON.stringify({ ...clean, lift: d.lift, igdb: d.igdb, updated: d.updated, problems: [], owned: { connected: false, failed: false, total: 0, games: [] } }));
  let ok = 0; const missed = [];
  for (const id of ids) { try { write(`api/game/${id}.json`, JSON.stringify(await get('/api/game/' + id))); ok++; } catch { missed.push(id); } }
  // The search catalog is copied as it is. It is only rebuilt now and then (node build-catalog.js), so these files rarely change between two copies of the site.
  const CAT = path.join(DIR, 'data', 'catalog'); let found = 0;
  if (fs.existsSync(path.join(CAT, 'index.json'))) { write('api/find/index.json', fs.readFileSync(path.join(CAT, 'index.json'))); for (const d of ['find', 'more']) for (const f of fs.readdirSync(path.join(CAT, d))) if (/^\d+\.json$/.test(f)) { write(`api/${d}/${f}`, fs.readFileSync(path.join(CAT, d, f))); found++; } }
  const local = (s) => s.replace(/(["'])\/(boxes|state|shelf|lists|find|skins|color|account|services|hype)\.js\1/g, '$1./$2.js$1').replace(/(["'])\/logos\.svg/g, '$1./logos.svg');
  // Saved case pictures are thrown away whenever the drawing code changes.
  const stamp = require('crypto').createHash('sha1').update(['boxes.js', 'skins.js', 'services.js', 'state.js', 'shelf.js'].map((f) => fs.readFileSync(path.join(PUB, f), 'utf8')).join('')).digest('hex').slice(0, 10);
  for (const f of ['boxes.js', 'state.js', 'shelf.js', 'lists.js', 'find.js', 'skins.js', 'services.js', 'color.js', 'hype.js', 'account.js', 'firebase-config.js']) write(f, local(fs.readFileSync(path.join(PUB, f), 'utf8')).replace('__BUILD__', stamp));
  write('logos.svg', fs.readFileSync(path.join(PUB, 'logos.svg')));
  for (const f of ['favicon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest']) write(f, fs.readFileSync(path.join(PUB, f)));
  write('index.html', local(fs.readFileSync(path.join(PUB, 'index.html'), 'utf8')).replace('</title>\n', '</title>\n' + SHIM));
  write('.nojekyll', '');
  console.log(`${ids.size} games, ${ok} game pages, ${missed.length} missing`, missed.slice(0, 10).join(' '), found ? `· search catalog: ${found} files` : '· no search catalog (node build-catalog.js makes one)');
})();
