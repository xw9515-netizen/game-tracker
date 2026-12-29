// Builds the catalog the search box reads on the public copy of the site, which has no server to ask: about 50,000 games from IGDB, as plain files in data/catalog/.
// Run with: node build-catalog.js. No server is needed: it borrows server.js's way of asking IGDB (and so the keys in .env), and takes about two minutes.
//   index.json     when it was built, how many games and how many find files there are
//   find/<k>.json  the search index, 10,000 games a file, the best known first: [id, title, date, platform bits, cover, hero, other names, hype, ESRB rating, subscription bits, logo]
//                  (what a card and its case show, so a result needs no second file; a row stops at its last value that is not empty)
//   more/<n>.json  all that a game's page needs, for the games whose id is n * 128 up to n * 128 + 127, and the games it is like (sm), which Recommended for you reads
const fs = require('fs'), path = require('path'), S = require('./server.js');
const OUT = path.join(__dirname, 'data', 'catalog'), TMP = OUT + '.tmp', OLD = OUT + '.old', PER = 10000, SHARD = 128, gone = (dir) => fs.rmSync(dir, { recursive: true, force: true });

// Which games: on a platform the site knows, with a cover, not another edition of a game that is already in, and not erotic (theme 42).
// A game proper (main game, standalone expansion, remake, remaster, expanded game, port) gets in when it is on a console, or when anyone at all has rated it or is waiting for it.
// An add-on (types 1 and 2) only when a few people have, or thousands of costume packs would bury the games.
const RULE = 'platforms = (6,14,3,48,167,49,169,130,508) & cover != null & version_parent = null & (themes = null | themes != (42))'
  + ' & ((game_type = (0,4,8,9,10,11) & (platforms = (48,167,49,169,130,508) | total_rating_count > 0 | hypes > 0)) | (game_type = (1,2) & (total_rating_count > 4 | hypes > 4)))';
// Everything is asked for in one go, so the site's own readers (keyArt, shopsOf, wideLogo, igdbRating) can be handed each row as it comes.
const FIELDS = 'name,url,hypes,total_rating_count,first_release_date,game_type,genres.name,platforms,cover.image_id,artworks.image_id,artworks.artwork_type,artworks.width,artworks.height,screenshots.image_id,'
  + 'release_dates.date,release_dates.human,release_dates.platform,release_dates.release_region.region,' + S.RATED + ',summary,game_modes.name,involved_companies.developer,involved_companies.publisher,involved_companies.company.name,'
  + 'videos.video_id,websites.url,websites.type,external_games.url,external_games.external_game_source,alternative_names.name,similar_games';
// One bit a platform, so a search row carries them all in one number. PS4 and PS5 are kept apart, because the setup asks which of the two you play on.
const BIT = { 6: 1, 14: 2, 3: 4, 49: 8, 169: 8, 48: 16, 167: 32, 130: 64, 508: 128 }, SV = { 'Game Pass': 1, 'PS Plus': 2 };
// IGDB's summaries carry a few stray characters: quotes and dashes left in an old Windows encoding, tabs, and marks that cannot be seen.
const QUOTE = { '\u0091': '\u2018', '\u0092': '\u2019', '\u0093': '\u201c', '\u0094': '\u201d', '\u0096': '\u2013', '\u0097': '\u2014' };
const tidyText = (t) => (t || '').replace(/[\u0091-\u0097]/g, (c) => QUOTE[c] || '').replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(/[\u200b-\u200d\u2028\u2029\ufeff]/g, '').trim();
const DAY = /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/, ymd = (secs) => new Date(secs * 1000).toISOString().slice(0, 10), last = (u) => (u || '').split('/').pop(), pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const full = (v) => v != null && v !== '' && v !== 0 && (typeof v !== 'object' || Object.keys(v).length > 0);

// A game that is out shows the day it first came out anywhere. One still on its way shows its next day on our platforms, the North American one if IGDB tells them apart
// (as igdbGame() does), or else what little is known ("Q2 2027").
function dateOf(g, today) {
  if (g.first_release_date && ymd(g.first_release_date) <= today) return ymd(g.first_release_date);
  const ours = (g.release_dates || []).filter((d) => S.PLAT[d.platform]), us = ours.filter((d) => ['north_america', 'worldwide'].includes(d.release_region?.region)), pool = us.length ? us : ours;
  const next = pool.filter((d) => DAY.test(d.human || '') && d.date).map((d) => ymd(d.date)).sort().find((d) => d >= today), loose = pool.find((d) => d.human && !DAY.test(d.human));
  return next || (!loose || loose.human === 'TBD' ? '' : loose.human);
}
// The other names a game is looked for by ("GTA V", "BotW"): only ones that any keyboard can type, and none with a | in it, since that is what joins them.
// IGDB also files the name of a game's program here. Those are left out: "game.exe" alone would answer for 300 games.
function otherNames(g) {
  const seen = new Set([S.key(g.name)]), out = [];
  for (const a of g.alternative_names || []) {
    const n = (a.name || '').trim(), k = S.key(n);
    if (n.length >= 2 && n.length <= 40 && /^[\x20-\x7e]+$/.test(n) && !n.includes('|') && !/\.(exe|bat|cmd)$/i.test(n) && k && !seen.has(k)) { seen.add(k); out.push(n); }
  }
  return out.slice(0, 4).join('|');
}
// All that a game's page shows, read the way the server reads it (see igdbGame and igdbDetail). Short keys, and no key for what a game does not have: there are 50,000 of these.
// hy is where its hype starts, counted in follows on IGDB: its follows, or its ratings read as follows when that comes to more (most older games have no follows).
function record(g, today, pass, plus) {
  const k = S.key(g.name), about = tidyText(g.summary), m = (g.platforms || []).reduce((n, p) => n | BIT[p], 0), who = (f) => (g.involved_companies || []).filter((c) => c[f]).map((c) => c.company?.name).filter(Boolean).slice(0, 2).join(', ');
  const all = { t: g.name, d: dateOf(g, today), m, c: g.cover?.image_id, h: S.keyArt(g)?.image_id, w: g.screenshots?.[0]?.image_id, e: S.igdbRating(g),
    g: (g.genres || []).map((x) => x.name), u: last(g.url), s: S.shopsOf(g), l: last(S.wideLogo(g)).replace(/\.png$/, ''), a: about.length > 420 ? about.slice(0, 420).replace(/\s+\S*$/, '') + '…' : about,
    dv: who('developer'), pb: who('publisher'), pl: (g.game_modes || []).map((x) => x.name), sh: (g.screenshots || []).slice(0, 8).map((x) => x.image_id),
    y: (g.videos || []).find((v) => /^[\w-]{11}$/.test(v.video_id))?.video_id, sv: [pass.has(k) && (m & 9) && 'Game Pass', plus.has(k) && (m & 48) && 'PS Plus'].filter(Boolean), hy: Math.max(g.hypes || 0, S.asFollows(g.total_rating_count)) }; // matched on the title alone, so a namesake on another machine is not marked
  return Object.fromEntries(Object.entries(all).filter(([, v]) => full(v)));
}
// One page of games, by id and not by offset: a game added halfway cannot shift the pages, and IGDB does not slow down as it goes deeper.
// A page that fails is asked for again after a pause, and smaller, since a timeout mostly means the rows were too heavy. Only the status is printed, never the request.
async function page(after) {
  for (let go = 1, limit = 500; ; go++, limit = Math.max(50, limit >> 1)) {
    try { return await S.igdb('games', `fields ${FIELDS}; where ${RULE} & id > ${after}; sort id asc; limit ${limit};`); }
    catch (e) {
      const status = (String(e?.message).match(/\b\d{3}\b/) || ['no answer'])[0];
      if (go === 5) throw new Error(`IGDB failed five times on the games after id ${after} (${status})`);
      console.log(`  the games after id ${after} failed (${status}), asking again`); await pause(3000 * go);
    }
  }
}

(async () => {
  if (!S.igdbReady()) throw new Error('the IGDB keys are missing from .env (see "Connect PlayStation and Switch games" in README.md)');
  const began = Date.now(), today = new Date().toISOString().slice(0, 10), games = [], shards = {}, missing = [], alike = new Map();
  // Subscriptions are matched on the title, as the lists on the site are. Without one of them the catalog is still worth having, so it is only reported.
  const titles = async (name, load) => { try { return new Set((await load()).map(S.key).filter(Boolean)); } catch { missing.push(name); return new Set(); } };
  const pass = await titles('Game Pass', async () => (await S.gamePass('all')).map((g) => g.title)), plus = await titles('PS Plus', S.psPlus);
  for (let after = 0, n = 1; ; n++) {
    const rows = await page(after);
    if (!rows.length) break; // a short page is not the end, a page may have been made smaller: only an empty one is
    for (const g of rows) {
      const more = record(g, today, pass, plus);
      games.push({ id: g.id, score: 3 * (g.total_rating_count || 0) + 2 * (g.hypes || 0), more, names: otherNames(g) });
      (shards[Math.floor(g.id / SHARD)] ||= {})[g.id] = more; // whole-number keys come out in rising order by themselves
      if (g.similar_games?.length) alike.set(g.id, g.similar_games);
    }
    after = rows.at(-1).id;
    if (n % 10 === 0) console.log(`page ${n}: ${games.length} games so far`);
  }
  if (!games.length) throw new Error('IGDB sent no games');
  // What a game is like: IGDB's own list of similar games, kept to the ones in this catalog that are out, so a recommendation never names a game the site cannot show.
  const isOut = new Map(games.map((x) => [x.id, /^\d{4}-\d\d-\d\d$/.test(x.more.d || '') && x.more.d <= today]));
  for (const x of games) { const sm = (alike.get(x.id) || []).filter((id) => isOut.get(id)).slice(0, 10); if (sm.length) x.more.sm = sm; }
  // The best known first, so the first file alone answers most searches: every rating counts for three, every person waiting for it for two.
  games.sort((a, b) => b.score - a.score || a.id - b.id);

  // Written beside the old catalog and swapped in by renaming at the end, so a run that fails at any point leaves the last good one whole.
  gone(TMP);
  for (const d of ['find', 'more']) fs.mkdirSync(path.join(TMP, d), { recursive: true });
  const write = (name, data) => { const s = JSON.stringify(data); fs.writeFileSync(path.join(TMP, name), s); return Buffer.byteLength(s); };
  const parts = Math.ceil(games.length / PER), size = { find: 0, more: 0 }; let big = ['', 0];
  const row = ({ id, more: r, names }) => { const x = [id, r.t, r.d || '', r.m, r.c, r.h || '', names, r.hy || 0, r.e || '', (r.sv || []).reduce((n, v) => n | SV[v], 0), r.l || '']; while (x.length > 6 && !x.at(-1)) x.pop(); return x; };
  for (let k = 0; k < parts; k++) size.find += write(`find/${k}.json`, games.slice(k * PER, (k + 1) * PER).map(row));
  for (const n in shards) { const bytes = write(`more/${n}.json`, shards[n]); size.more += bytes; if (bytes > big[1]) big = [`more/${n}.json`, bytes]; }
  write('index.json', { built: new Date().toISOString(), total: games.length, parts, shard: SHARD });
  gone(OLD); if (fs.existsSync(OUT)) fs.renameSync(OUT, OLD);
  fs.renameSync(TMP, OUT); gone(OLD);

  const have = (f) => games.filter((g) => f in g.more).length, on = (name) => games.filter((g) => g.more.sv?.includes(name)).length;
  console.log([`Catalog written to data/catalog/ in ${Math.round((Date.now() - began) / 1000)} s`,
    `  games       ${games.length}`,
    `  find files  ${parts}, ${size.find} bytes`,
    `  more files  ${Object.keys(shards).length}, ${size.more} bytes, the largest ${big[0]} with ${big[1]} bytes`,
    `  games with  a hero ${have('h')}, a logo ${have('l')}, an about ${have('a')}, shops ${have('s')}, an ESRB rating ${have('e')}, a date ${have('d')}, similar games ${have('sm')}`,
    `  services    ${['Game Pass', 'PS Plus'].map((s) => (missing.includes(s) ? `${s}: the list could not be fetched, so no game is marked` : `${s} ${on(s)}`)).join(', ')}`].join('\n'));
})().catch((e) => { gone(TMP); console.error('No catalog built: ' + e.message); process.exitCode = 1; });
