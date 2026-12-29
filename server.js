// Game tracker: no dependencies, Node 20+. Run with: node server.js
const http = require('http'), fs = require('fs'), path = require('path');
const DIR = __dirname, PORT = process.env.PORT || 4321, LIB = path.join(DIR, 'data', 'library.json');
try { process.loadEnvFile(path.join(DIR, '.env')); } catch { /* no .env yet: Steam import stays off */ }

const HOUR = 3600e3, cache = new Map();
async function cached(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  try { const value = await load(); cache.set(key, { at: Date.now(), value }); return value; }
  catch (e) { if (hit) return hit.value; throw e; } // old data beats none
}
async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ' };
const text = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m, k) => ENT[k]).trim();
// Also treats III and 3 as the same number, since stores disagree.
const ROMAN = { ii: 2, iii: 3, iv: 4, vi: 6, vii: 7, viii: 8, ix: 9 };
const key = (t) => t.replace(/[™®©℠]/g, '').replace(/\b(ii|iii|iv|vi|vii|viii|ix)\b/gi, (n) => ROMAN[n.toLowerCase()]).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/* ---------- Steam store ---------- */
async function steamSearch(params, count) {
  const j = await getJSON(`https://store.steampowered.com/search/results/?query&start=0&count=${count}&category1=998&infinite=1&cc=us&l=english&${params}`);
  return j.results_html.split('<a href=').slice(1).map((row) => {
    const g = (re) => (row.match(re) || [])[1];
    const appid = Number(g(/data-ds-appid="(\d+)"/));
    if (!appid) return null;
    return { appid, title: text(g(/class="title">(.*?)</) || ''), dateText: text(g(/search_released[^>]*>\s*([\s\S]*?)\s*</) || ''),
      off: Number(g(/data-discount="(\d+)"/) || 0), was: g(/discount_original_price">([^<]+)</) || null, now: g(/discount_final_price[^"]*">([^<]+)</) || null };
  }).filter(Boolean);
}
async function steamDetails(ids) {
  const out = {};
  for (let i = 0; i < ids.length; i += 50) {
    const q = { ids: ids.slice(i, i + 50).map((appid) => ({ appid })), context: { language: 'english', country_code: 'US' }, data_request: { include_assets: true, include_release: true, include_platforms: true, include_reviews: true } };
    const j = await getJSON('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=' + encodeURIComponent(JSON.stringify(q)));
    for (const it of j.response.store_items || []) out[it.appid] = it;
  }
  return out;
}
const FULL_DATE = /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/;
// What players on Steam say of a game: the share of its reviews that recommend it, once there are enough of them to mean something.
const steamReview = (d) => { const r = d?.reviews?.summary_filtered; return r?.review_count >= 20 ? { review: { by: 'Steam', pct: r.percent_positive, n: r.review_count } } : {}; };
function steamGame(row, d) {
  const a = d?.assets, art = (f) => (a && f ? 'https://shared.akamai.steamstatic.com/store_item_assets/' + a.asset_url_format.replace('${FILENAME}', f) : null);
  return { id: 's' + row.appid, appid: row.appid, title: row.title,
    date: FULL_DATE.test(row.dateText) ? new Date(row.dateText + ' UTC').toISOString().slice(0, 10) : null, dateText: row.dateText || 'To be announced',
    poster: art(a?.library_capsule_2x || a?.library_capsule), hero: art(a?.library_hero || a?.main_capsule_2x || a?.main_capsule), wide: art(a?.header),
    platforms: [d?.platforms?.windows !== false && 'PC', d?.platforms?.mac && 'Mac', d?.platforms?.steamos_linux && 'Linux'].filter(Boolean), price: row.off ? null : row.now, off: row.off, was: row.was, now: row.now, url: `https://store.steampowered.com/app/${row.appid}/`, ...steamReview(d) };
}
/* ---------- Steam's weekly charts: what moved ---------- */
// Trending now wants movement, not size: the same few games are played the most every week, and that says nothing new. Steam keeps two weekly charts that each give
// a game's place the week before: the most played games and the best sellers. A game is moving when it stands clearly higher than a week ago (a fifth or more, and
// at least three places), or was not on the chart then. The climb is the ratio of the two places, so 21 to 16 near the top weighs about what 120 to 92 does lower down.
// Only games that are out count: a pre-order belongs with the games on the way. And a climb up the best sellers only counts at full price: a discount sells a game
// by itself, in a big sale nearly every old favourite climbs, and On sale has those. More people playing counts either way.
async function steamMovers() {
  const q = { country_code: 'US', context: { language: 'english', country_code: 'US' }, page_start: 0, page_count: 100 }, was = (r, off) => (r.last_week_rank > 0 ? r.last_week_rank : off), by = new Map();
  const [played, sold] = await Promise.all([getJSON('https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/'), getJSON('https://api.steampowered.com/IStoreTopSellersService/GetWeeklyTopSellers/v1/?country_code=US&input_json=' + encodeURIComponent(JSON.stringify(q)))]);
  for (const r of played.response?.ranks || []) { const last = was(r, 150), gain = Math.log(last / r.rank); if (gain >= .2 && last - r.rank >= 3) by.set(r.appid, { appid: r.appid, players: Math.min(1, gain) }); }
  for (const r of sold.response?.ranks || []) { const last = was(r, 200), gain = Math.log(last / r.rank) / 2; if (r.item?.type === 0 && gain >= .25 && last - r.rank >= 5) by.set(r.appid, { ...by.get(r.appid), appid: r.appid, sales: Math.min(1, gain), first: !!r.first_top100 }); }
  const d = await steamDetails([...by.keys()]), now = Date.now() / 1000, day = (secs) => new Date(secs * 1000).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric' });
  return [...by.values()].map((m) => (d[m.appid]?.best_purchase_option?.discount_pct > 0 ? { ...m, sales: 0 } : m))
    .filter((m) => (m.players || m.sales) && d[m.appid]?.type === 0 && d[m.appid].release?.steam_release_date <= now && !d[m.appid].release.is_coming_soon)
    .map((m) => ({ ...m, score: (m.players || 0) + .6 * (m.sales || 0), game: steamGame({ appid: m.appid, title: text(d[m.appid].name || ''), dateText: day(d[m.appid].release.steam_release_date), off: 0, was: null, now: null }, d[m.appid]) }))
    .sort((a, b) => b.score - a.score);
}
/* ---------- Game Pass ---------- */
const SIGL = { all: 'fdd9e2a7-0fee-49f6-ad69-4354098401ff', soon: '095bda36-f5cd-43f2-9ee1-0a72f371fb96', added: 'f13cf6b4-57e6-4459-89df-6aec18cf0538', leaving: '393f05bf-e596-4ef6-9487-6d4fa0eab987' };
async function gamePass(list) {
  const ids = (await getJSON(`https://catalog.gamepass.com/sigls/v2?id=${SIGL[list]}&language=en-us&market=US`)).map((x) => x.id).filter(Boolean);
  const out = [];
  for (let i = 0; i < ids.length; i += 100) {
    const j = await getJSON(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${ids.slice(i, i + 100).join(',')}&market=US&languages=en-us`);
    for (const p of j.Products || []) {
      if (p.ProductType !== 'Game') continue; // an add-on or a season pass is not a game
      const l = p.LocalizedProperties[0], when = p.MarketProperties[0]?.OriginalReleaseDate || '';
      const img = (...kinds) => { for (const k of kinds) { const f = l.Images.find((x) => x.ImagePurpose === k); if (f) return 'https:' + f.Uri.replace(/^https?:/, ''); } return null; };
      const day = when.slice(0, 10), today = new Date().toISOString().slice(0, 10);
      const real = list === 'soon' ? day >= today && day < '2100' : day < '2100'; // Microsoft uses year 9998 or a past day for "no date yet"
      out.push({ id: 'x' + p.ProductId, title: text(l.ProductTitle).replace(/[™®]/g, '').replace(/\s*\(Game Preview\)$/i, ''), date: real ? day : null, dateText: real ? '' : 'Date to be announced',
        poster: img('Poster') && img('Poster') + '?w=600', hero: img('SuperHeroArt', 'TitledHeroArt') && img('SuperHeroArt', 'TitledHeroArt') + '?w=1920', wide: null,
        platforms: ['Xbox'], esrb: esrbOf((p.MarketProperties[0]?.ContentRatings || []).filter((c) => c.RatingSystem === 'ESRB').map((c) => c.RatingId)), gamePass: true, url: `https://www.xbox.com/en-US/games/store/game/${p.ProductId}` });
    }
  }
  return out;
}

/* ---------- IGDB: PlayStation, Switch and everything else (needs TWITCH_* in .env) ---------- */
const PLAT = { 6: 'PC', 14: 'Mac', 3: 'Linux', 48: 'PlayStation', 167: 'PlayStation', 49: 'Xbox', 169: 'Xbox', 130: 'Switch', 508: 'Switch 2' };
// PlayStation is one family: each game says which of its models it is on, PS4, PS5 or both, and the setup says which of them you play on.
const psOf = (ids) => [ids.includes(48) && 'PS4', ids.includes(167) && 'PS5'].filter(Boolean), psAll = (...l) => ['PS4', 'PS5'].filter((p) => l.some((x) => x?.includes(p)));
const ORDER = ['PC', 'Mac', 'Linux', 'Xbox', 'PlayStation', 'Switch', 'Switch 2'];
const plats = (...lists) => { const all = new Set(lists.flat()); return ORDER.filter((p) => all.has(p)); };
const igdbReady = () => !!(process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET);
let token = null, line = Promise.resolve();
async function igdbToken() {
  if (token && token.until > Date.now()) return token.value;
  const r = await fetch('https://id.twitch.tv/oauth2/token', { method: 'POST', signal: AbortSignal.timeout(20000), body: new URLSearchParams({ client_id: process.env.TWITCH_CLIENT_ID.trim(), client_secret: process.env.TWITCH_CLIENT_SECRET.trim(), grant_type: 'client_credentials' }) });
  if (!r.ok) throw new Error(`Twitch refused the key (${r.status}). Check TWITCH_CLIENT_ID and TWITCH_CLIENT_SECRET in .env`);
  const j = await r.json(); token = { value: j.access_token, until: Date.now() + (j.expires_in - 3600) * 1000 }; return token.value;
}
// One request at a time, 300 ms apart: IGDB allows 4 a second.
function igdb(endpoint, body) {
  const run = async () => {
    for (let go = 0; ; go++) {
      const r = await fetch('https://api.igdb.com/v4/' + endpoint, { method: 'POST', body, signal: AbortSignal.timeout(20000), headers: { 'Client-ID': process.env.TWITCH_CLIENT_ID.trim(), Authorization: 'Bearer ' + await igdbToken() } });
      await new Promise((ok) => setTimeout(ok, 300));
      if (r.status === 401 && !go) { token = null; continue; }
      if (!r.ok) throw new Error(`IGDB answered ${r.status}`);
      return r.json();
    }
  };
  const p = line.then(run); line = p.catch(() => {}); return p;
}
// ESRB letters only, and only when a source lists one. RP means "Rating Pending".
const ESRB = { E: 'E', E10: 'E10+', 'E10+': 'E10+', T: 'T', M: 'M', AO: 'AO', EC: 'EC', RP: 'RP' };
const esrbOf = (letters) => { const l = letters.map((x) => ESRB[String(x || '').toUpperCase().replace(/^ESRB:/, '')]).filter(Boolean); return l.find((x) => x !== 'RP') || l[0] || null; };
const igdbRating = (g) => esrbOf((g?.age_ratings || []).filter((a) => a.organization === 1).map((a) => a.rating_category?.rating));
const RATED = 'age_ratings.organization,age_ratings.rating_category.rating';
const igdbArt = (x, size) => (x?.image_id ? `https://images.igdb.com/igdb/image/upload/t_${size}/${x.image_id}.jpg` : null);
// The wide picture that lies behind a game's page and runs down the spine of its case. IGDB files logos, covers and icons under artworks too, so the kind is looked at:
// key art without lettering first (2), then other artwork (1, and any without a kind), concept art (4) and old artwork (15), then a screenshot, and key art with the title on it (3) last.
const keyArt = (g) => { const a = g.artworks || [], of = (t) => a.find((x) => (x.artwork_type || 1) === t); return [2, 1, 4, 15].map(of).find(Boolean) || g.screenshots?.[0] || of(3) || null; };
// A game no shop counts reviews for can still have them on IGDB: the critics' average first, then its own members'.
const igdbReview = (g) => (g.aggregated_rating_count >= 3 ? { review: { by: 'critics', pct: Math.round(g.aggregated_rating), n: g.aggregated_rating_count } } : g.rating_count >= 20 ? { review: { by: 'IGDB', pct: Math.round(g.rating), n: g.rating_count } } : {});
function igdbGame(g) {
  const today = new Date().toISOString().slice(0, 10), console_ = (d) => ['PlayStation', 'Switch', 'Switch 2'].includes(PLAT[d.platform]);
  const near = (g.release_dates || []).filter(console_), us = near.filter((d) => ['north_america', 'worldwide'].includes(d.release_region?.region)), pool = us.length ? us : near;
  const exact = pool.filter((d) => /^[A-Z][a-z]{2} \d{1,2}, \d{4}$/.test(d.human || '') && d.date).map((d) => new Date(d.date * 1000).toISOString().slice(0, 10)).sort();
  const date = exact.find((d) => d >= today) || null, loose = pool.find((d) => d.human && !/^[A-Z][a-z]{2} \d{1,2},/.test(d.human));
  return { id: 'i' + g.id, title: g.name, date, dateText: date ? '' : !loose || loose.human === 'TBD' ? 'To be announced' : loose.human,
    poster: igdbArt(g.cover, 'cover_big_2x'), hero: igdbArt(keyArt(g), '1080p'), wide: igdbArt(g.screenshots?.[0], 'screenshot_big'),
    platforms: plats((g.platforms || []).map((p) => PLAT[p]).filter(Boolean)), ps: psOf(g.platforms || []), hypes: g.hypes || 0, rated: g.total_rating_count || 0, genres: (g.genres || []).map((x) => x.name), esrb: igdbRating(g), url: g.url, ...igdbReview(g) };
}
async function igdbSoon() {
  if (!igdbReady()) return [];
  const now = Math.floor(Date.now() / 1000), fields = 'fields ' + RATED + ',name,url,hypes,genres.name,platforms,cover.image_id,artworks.image_id,artworks.artwork_type,screenshots.image_id,release_dates.date,release_dates.human,release_dates.platform,release_dates.release_region.region;';
  const dated = await igdb('games', `${fields} where platforms = (48,167,130,508) & release_dates.date > ${now} & first_release_date > ${now} & cover != null & hypes > 0; sort hypes desc; limit 150;`);
  const open = await igdb('games', `${fields} where platforms = (48,167,130,508) & first_release_date = null & cover != null & hypes > 5; sort hypes desc; limit 40;`);
  return [...dated, ...open].map(igdbGame);
}
// Trending: the new and upcoming games people care about right now. Seven lists that IGDB keeps are blended: hours watched on Twitch, Steam's best sellers,
// pages looked up on IGDB, Steam's busiest games, games marked as being played or wanted on IGDB, and Steam's most wishlisted upcoming games.
// A game's place in each list counts, not the raw number, so no list can drown the others: each adds weight / (12 + place). The sum is divided by the weight of
// the lists the game could be on at all (a console game cannot be a Steam best seller), and counts for less the further the game is from its release.
// To get in, a game has to be in the top 40 of two lists, or of one if people already follow it. Figures older than 10 days are left out.
const SIGNAL = { 34: 1, 9: .9, 1: .8, 5: .7, 3: .6, 10: .6, 2: .5 }, LIVE = [1, 5, 9, 34];
async function igdbTrending(now, fields, only) {
  const day = 86400, tops = [], games = [], prim = {}, types = Object.keys(SIGNAL), rank = {};
  for (const t of LIVE) tops.push(...await igdb('popularity_primitives', `fields game_id; where popularity_type = ${t}; sort value desc; limit 500;`));
  const ids = [...new Set(tops.map((x) => x.game_id))];
  for (let i = 0; i < ids.length; i += 400) games.push(...await igdb('games', `${fields.replace(';', ',game_type;')} where id = (${ids.slice(i, i + 400).join(',')}) & ${only} & game_type = (0,1,2,4,8,9,10,11) & (first_release_date > ${now - 120 * day} | first_release_date = null); limit 500;`));
  for (let i = 0; i < games.length; i += 200) for (let off = 0; ; off += 500) {
    const rows = await igdb('popularity_primitives', `fields game_id,popularity_type,value,calculated_at; where game_id = (${games.slice(i, i + 200).map((g) => g.id).join(',')}) & popularity_type = (${types.join(',')}); limit 500; offset ${off};`);
    for (const r of rows) (prim[r.game_id] ||= {})[r.popularity_type] = r;
    if (rows.length < 500) break;
  }
  for (const t of types) rank[t] = new Map(games.filter((g) => prim[g.id]?.[t] && now - prim[g.id][t].calculated_at < 10 * day).sort((a, b) => prim[b.id][t].value - prim[a.id][t].value).map((g, i) => [g.id, i + 1]));
  const out = (g) => g.first_release_date && g.first_release_date <= now, near = (g) => g.first_release_date && g.first_release_date > now - 120 * day && g.first_release_date < now + 60 * day, pc = (g) => (g.platforms || []).some((p) => [6, 14, 3].includes(p));
  const fits = (g, t) => t === '1' || t === '2' ? true : t === '34' || t === '3' ? out(g) : t === '9' ? pc(g) : t === '5' ? pc(g) && out(g) : pc(g) && !out(g); // which lists could say anything about this game
  return games.map((g) => {
    const parts = types.filter((t) => rank[t].has(g.id) && (near(g) || LIVE.includes(+t))), sum = parts.reduce((s, t) => s + SIGNAL[t] / (12 + rank[t].get(g.id)), 0);
    const norm = types.filter((t) => rank[t].size && (fits(g, t) || parts.includes(t))).reduce((s, t) => s + SIGNAL[t], 0) || 1, d = g.first_release_date ? (g.first_release_date - now) / day : null;
    const heat = d == null ? .75 : d <= 0 ? (d > -30 ? 1 : 1 - .4 * (-d - 30) / 90) : d <= 14 ? 1 : d <= 60 ? 1 - .3 * (d - 14) / 46 : .6, strong = parts.filter((t) => rank[t].get(g.id) <= 40).length;
    const lead = +[...parts].sort((a, b) => SIGNAL[b] / (12 + rank[b].get(g.id)) - SIGNAL[a] / (12 + rank[a].get(g.id)))[0] || 0; // the list that speaks loudest for it
    return { g: { ...g, lead }, score: sum / norm * heat, ok: strong >= 2 || (strong === 1 && ((g.hypes || 0) >= 15 || (g.total_rating_count || 0) >= 20)) };
  }).filter((r) => r.ok).sort((a, b) => b.score - a.score).slice(0, 80).map((r) => r.g);
}
// Popular: most marked as being played. Released: the last 60 days. Rising: the games of the trending blend that are already out.
// Recent: the past year, the most followed games first. Asked for in steps, so a short range has enough games too.
async function igdbCharts() {
  if (!igdbReady()) return { trending: [], rising: [], popular: [], released: [], recent: [] };
  const now = Math.floor(Date.now() / 1000), day = 86400, fields = 'fields ' + RATED + ',name,url,platforms,cover.image_id,artworks.image_id,artworks.artwork_type,screenshots.image_id,first_release_date,hypes,total_rating_count,aggregated_rating,aggregated_rating_count,rating,rating_count,release_dates.date,release_dates.human,release_dates.platform,release_dates.release_region.region;';
  const only = 'cover != null & version_parent = null & (themes = null | themes != (42)) & platforms = (6,14,3,48,167,49,169,130,508)';
  const ranked = async (type, extra) => { const top = await igdb('popularity_primitives', `fields game_id,value; where popularity_type = ${type}; sort value desc; limit 400;`), ids = [...new Set(top.map((x) => x.game_id))]; if (!ids.length) return []; const l = await igdb('games', `${fields} where id = (${ids.join(',')}) & ${only}${extra}; limit 400;`); return l.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).slice(0, 40); };
  const tidy = (g) => { const x = { ...igdbGame(g), ...(g.lead ? { lead: g.lead } : {}) }, first = g.first_release_date; return first && first <= now ? { ...x, date: new Date(first * 1000).toISOString().slice(0, 10), dateText: '' } : x; };
  let blend = await igdbTrending(now, fields, only).catch((e) => { console.error('Trending blend failed: ' + e.message); return []; });
  if (blend.length < 8) blend = await ranked(1, ` & (first_release_date > ${now - 180 * day} | (first_release_date = null & hypes > 40)) & hypes > 8`); // not enough to go on: the most looked up on IGDB, as before
  const trending = blend.slice(0, 30), rising = blend.filter((g) => g.first_release_date && g.first_release_date <= now).slice(0, 24);
  const popular = await ranked(3, ` & first_release_date <= ${now}`);
  const released = await igdb('games', `${fields} where ${only} & first_release_date > ${now - 60 * day} & first_release_date <= ${now} & hypes > 5; sort hypes desc; limit 60;`);
  const recent = [], steps = [0, 14, 31, 92, 183, 365];
  for (let i = 1; i < steps.length; i++) recent.push(...await igdb('games', `${fields} where ${only} & first_release_date > ${now - steps[i] * day} & first_release_date <= ${now - steps[i - 1] * day} & hypes > 3; sort hypes desc; limit 40;`));
  recent.sort((a, b) => (b.hypes || 0) - (a.hypes || 0));
  return { trending: trending.map(tidy), rising: rising.map(tidy), popular: popular.map(tidy), recent: recent.map(tidy), released: released.map(tidy).sort((a, b) => b.date.localeCompare(a.date)) };
}
// Microsoft's shop knows a Game Pass game's name, date and box art, and nothing else. IGDB knows the rest (every console it is on, its genres, how many follow it),
// so each is looked up there: by its Microsoft product number where IGDB has it, else by its exact name among the games IGDB lists for Xbox or PC.
// Of several games with one name, the one that came out closest to Microsoft's date is taken.
async function igdbForPass(list) {
  if (!igdbReady() || !list.length) return {};
  const now = Math.floor(Date.now() / 1000), fields = 'fields ' + RATED + ',name,url,platforms,genres.name,cover.image_id,artworks.image_id,artworks.artwork_type,screenshots.image_id,first_release_date,hypes,total_rating_count,aggregated_rating,aggregated_rating_count,rating,rating_count,release_dates.date,release_dates.human,release_dates.platform,release_dates.release_region.region;';
  const tidy = (g) => { const x = igdbGame(g), first = g.first_release_date; return first && first <= now ? { ...x, date: new Date(first * 1000).toISOString().slice(0, 10), dateText: '' } : x; };
  const ext = await igdb('external_games', `fields game,uid; where external_game_source = (11,54) & uid = (${list.map((g) => `"${g.id.slice(1).replace(/[^\w]/g, '')}"`).join(',')}); limit 500;`), gameOf = new Map(ext.map((r) => [r.uid, r.game])), out = {};
  const known = gameOf.size ? await igdb('games', `${fields} where id = (${[...new Set(gameOf.values())].join(',')}); limit 500;`) : [];
  for (const g of list) { const x = known.find((k) => k.id === gameOf.get(g.id.slice(1))); if (x?.cover) out[g.id] = tidy(x); }
  const rest = list.filter((g) => !out[g.id] && g.title), named = rest.length ? await igdb('games', `${fields} where (${rest.map((g) => `name ~ "${g.title.replace(/["\\]/g, '')}"`).join(' | ')}) & platforms = (6,49,169) & cover != null & version_parent = null; limit 500;`) : [];
  for (const g of rest) { const want = g.date ? Date.parse(g.date) / 1000 : null, far = (x) => (want && x.first_release_date ? Math.abs(x.first_release_date - want) : 4e9 - (x.total_rating_count || 0));
    const x = named.filter((k) => key(k.name) === key(g.title)).sort((a, b) => far(a) - far(b))[0]; if (x) out[g.id] = tidy(x); }
  return out;
}
async function igdbPlatforms(appids) {
  if (!igdbReady() || !appids.length) return {};
  const rows = await igdb('external_games', `fields uid,game.slug,game.platforms,game.hypes,game.total_rating_count,game.genres.name,${RATED.replaceAll('age_ratings', 'game.age_ratings')}; where external_game_source = 1 & uid = (${appids.map((a) => `"${Number(a)}"`).join(',')}); limit 500;`), out = {};
  for (const x of rows) out[x.uid] = { platforms: plats(out[x.uid]?.platforms || [], (x.game?.platforms || []).map((p) => PLAT[p]).filter(Boolean)), ps: psAll(out[x.uid]?.ps, psOf(x.game?.platforms || [])), hypes: Math.max(out[x.uid]?.hypes || 0, x.game?.hypes || 0), rated: Math.max(out[x.uid]?.rated || 0, x.game?.total_rating_count || 0), gid: !out[x.uid]?.gid || (x.game?.hypes || 0) > (out[x.uid].hypes || 0) ? x.game?.id : out[x.uid].gid, slug: !out[x.uid]?.gid || (x.game?.hypes || 0) > (out[x.uid].hypes || 0) ? x.game?.slug : out[x.uid].slug, genres: out[x.uid]?.genres?.length ? out[x.uid].genres : (x.game?.genres || []).map((y) => y.name), esrb: out[x.uid]?.esrb || igdbRating(x.game) };
  return out;
}
/* ---------- Where a game's hype starts ---------- */
// Before anyone here adds theirs, a game's hype is an estimate of how many people follow it. Three public counts go into it: the followers of its Steam page,
// how often its English Wikipedia article was read in the last 60 days, and the people following it on IGDB (or, for a game that is out, its ratings there: see HEARD). Steam's count is taken as it is. The other two are
// first read as "as followed as the Steam game standing at the same place", among the games on the way that have both counts (see curve()). What a game has is
// then averaged, each count weighing the same. So a game no store counts for, as most console games, still starts from Wikipedia and IGDB, and a quiet Steam
// page does not sink a game the rest of the internet is reading about.

// Both outside counts are slow to gather, so they are kept in data/crowd.json, read from there, and fetched behind the scenes. A page is never kept waiting for them:
// it gets what is known, and a snapshot of the site (build-pages.js) waits until nothing is left to fetch.
// Steam gives a follower count one game at a time, and turns a hurried caller away for many minutes (about forty answers at one every three seconds were
// enough on 28 Dec 2026). So one is asked for every ten seconds, and again after a week; when Steam refuses anyway, the line rests, then goes on more slowly
// (see fillCrowd()). Wikipedia turns away a caller it does not know after about ten requests a minute (see wikiViews()).
const CROWD = path.join(DIR, 'data', 'crowd.json'), DAY = 24 * HOUR, UA = { 'user-agent': 'game-release-tracker/1.0' }, nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
let crowd = { steam: {}, wiki: null }; try { crowd = { ...crowd, ...JSON.parse(fs.readFileSync(CROWD, 'utf8')) }; } catch { /* none kept yet */ }
const waitingFor = [], askedAt = new Map(); let filling = false, reading = false, resting = false;
const keepCrowd = () => { try { fs.mkdirSync(path.dirname(CROWD), { recursive: true }); fs.writeFileSync(CROWD + '.tmp', JSON.stringify(crowd)); fs.renameSync(CROWD + '.tmp', CROWD); } catch (e) { console.error('Follower counts were not saved:', e.message); } };
// One answer from Steam: { n } is a count, { none } its error page with nothing wrong on the line, { busy } a refusal (429) or no answer at all.
async function steamFollowers(appid) {
  askedAt.set(String(appid), Date.now());
  try {
    const r = await fetch(`https://steamcommunity.com/games/${Number(appid)}/memberslistxml/?xml=1&p=99999`, { headers: UA, signal: AbortSignal.timeout(20000) });
    if (!r.ok) return { busy: true, refused: r.status === 429 };
    const m = (await r.text()).match(/<memberCount>(\d+)<\/memberCount>/); return m ? { n: +m[1] } : { none: true };
  } catch { return { busy: true }; }
}
// The line of games to ask Steam about. pace: the gap between two questions. It starts at ten seconds, grows by half each time Steam refuses (up to a minute),
// comes back down a little after every 50 answers in a row, and is kept with the counts, so a restart does not hurry again.
async function fillCrowd() {
  if (filling) return; filling = true; let done = 0, clean = 0, rest = 5 * 60e3, pace = Math.min(Math.max(crowd.pace || 10e3, 10e3), 60e3);
  try {
    while (waitingFor.length) {
      const id = waitingFor[0]; let a = await steamFollowers(id);
      if (a.none) { // The error page: is it this game, or Steam turning us away? A game whose count is known tells. Steam's servers hold an answer for five minutes, so one not asked for lately is picked.
        const known = Object.keys(crowd.steam).filter((k) => crowd.steam[k].n != null && !crowd.steam[k].miss && k !== String(id)), old = (k) => askedAt.get(k) || 0;
        const sure = known.sort((x, y) => old(x) - old(y))[0] || 1091500;
        await nap(pace); const check = await steamFollowers(sure); if (check.n == null) a = { busy: true, refused: !!(check.none || check.refused) };
      }
      if (a.busy) {
        if (a.refused && !resting) { pace = crowd.pace = Math.min(Math.round(pace * 1.5), 60e3); console.log(`Steam is turning follower lookups away: resting, then one every ${pace / 1000} s (${waitingFor.length} to go)`); }
        resting = true; clean = 0; await nap(rest); rest = Math.min(rest * 1.5, 20 * 60e3); continue;
      }
      if (resting) console.log('Steam answers again');
      resting = false; rest = 5 * 60e3; if (++clean % 50 === 0 && pace > 10e3) pace = crowd.pace = Math.max(10e3, Math.round(pace * .9));
      crowd.steam[id] = a.n != null ? { n: a.n, at: Date.now() } : { n: crowd.steam[id]?.n ?? null, at: Date.now(), miss: true }; // none: no such page, or a slip. What was known stays, and it is asked for again in a day.
      waitingFor.shift(); if (++done % 20 === 0) keepCrowd(); await nap(pace);
    }
  } finally { filling = false; resting = false; keepCrowd(); }
}
// What is known now. A game with no count yet, or an old one, takes its place in the line: new games first.
function followers(appids) {
  const out = {}, now = Date.now(), late = [];
  for (const id of appids) { const c = crowd.steam[id]; if (c?.n != null) out[id] = c.n; if (waitingFor.includes(id)) continue; if (!c) waitingFor.push(id); else if (now - c.at > (c.miss ? 1 : 7) * DAY) late.push(id); }
  waitingFor.push(...late); if (waitingFor.length) fillCrowd().catch((e) => console.error('Follower counts:', e.message));
  return out;
}
// How often each game's English Wikipedia article was read in the last 60 days. The article is found through Wikidata, which files a game under its IGDB name and its Steam number.
// Wikipedia is asked eight times a minute at most, and a refusal is waited out: all the games take about five minutes.
async function wikiViews(list) {
  const parts = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n)), page = {}, views = {}, forwards = new Set();
  const ask = async (url, o = {}) => { for (let go = 0; ; go++) { const r = await fetch(url, { ...o, headers: { ...UA, ...o.headers }, signal: AbortSignal.timeout(30000) }); if (r.ok) return r.json(); if (r.status !== 429 || go > 3) throw new Error(`${new URL(url).host} answered ${r.status}`); await nap(90e3 * (go + 1)); } };
  for (const [prop, k] of [['P5794', 'slug'], ['P1733', 'appid']]) for (const p of parts([...new Set(list.map((g) => g[k]).filter(Boolean).map((v) => String(v).replace(/[^\w-]/g, '')))], 200)) {
    const query = `SELECT ?k ?page WHERE { VALUES ?k { ${p.map((v) => `"${v}"`).join(' ')} } ?item wdt:${prop} ?k . ?page schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }`;
    const j = await ask('https://query.wikidata.org/sparql', { method: 'POST', headers: { accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ query }) });
    for (const x of j.results.bindings) page[k + ':' + x.k.value] ||= decodeURIComponent(x.page.value.split('/wiki/')[1] || '');
    await nap(1000);
  }
  const of = (g) => page['slug:' + g.slug] || page['appid:' + g.appid] || null;
  for (const p of parts([...new Set(list.map(of).filter(Boolean))], 40)) for (let more = {}, go = 0; go < 10; go++) { // an answer can come in several pieces
    const j = await ask('https://en.wikipedia.org/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', prop: 'pageviews', pvipdays: 60, redirects: 1, titles: p.join('|'), ...more })), q = j.query || {};
    // A title that only forwards to another article (an expansion sent on to its game, say) is left out: those readers came for the other thing.
    const plain = Object.fromEntries((q.normalized || []).map((x) => [x.to, x.from])); for (const x of q.redirects || []) forwards.add(plain[x.from] || x.from);
    for (const x of Object.values(q.pages || {})) if (x.pageviews) { const days = views[plain[x.title] || x.title] ||= {}; for (const d in x.pageviews) if (x.pageviews[d] != null) days[d] = x.pageviews[d]; }
    await nap(7500); if (!j.continue) break; more = j.continue;
  }
  const out = {}; for (const g of list) { const d = !forwards.has(of(g)) && views[of(g)]; if (d) out[g.id] = Object.values(d).reduce((a, b) => a + b, 0); }
  return out;
}
// What is known now. The numbers are fetched again after three days, or after one when games have joined the lists, and at once when many have.
function readers(list) {
  const w = crowd.wiki, now = Date.now(), seen = new Set(w?.asked || []), fresh = list.filter((g) => !seen.has(g.id)).length;
  if (!reading && now - (w?.tried || 0) > HOUR && (!w?.at || now - w.at > 3 * DAY || fresh > list.length / 10 || (fresh && now - w.at > DAY))) {
    reading = true;
    wikiViews(list).then((views) => { crowd.wiki = { at: Date.now(), asked: list.map((g) => g.id), views }; }, (e) => { console.error('Wikipedia views:', e.message); crowd.wiki = { ...(crowd.wiki || { at: 0, asked: [], views: {} }), tried: Date.now() }; }).finally(() => { reading = false; keepCrowd(); });
  }
  return w?.views || {};
}
// A table that reads one count as another. Where a value stands among the games that have both counts, it is given what stands at the same place on the other side:
// the game in the middle by Wikipedia views is read as the game in the middle by Steam followers. Between two rows a value falls in proportion (in logs), and
// past either end it shrinks or grows in proportion to the row at that end.
const ROWS = [0, .05, .1, .2, .3, .4, .5, .6, .7, .8, .9, .95, 1];
function curve(pairs) {
  const at = (l, p) => { const i = p * (l.length - 1), lo = Math.floor(i); return l[lo] + (l[Math.min(lo + 1, l.length - 1)] - l[lo]) * (i - lo); }, up = (a, b) => a - b;
  const xs = pairs.map((p) => Math.log(p[0])).sort(up), ys = pairs.map((p) => Math.log(p[1])).sort(up), out = [];
  for (const k of ROWS) { const x = +Math.exp(at(xs, k)).toFixed(1), y = Math.round(Math.exp(at(ys, k))); if (out.length && x <= out.at(-1)[0]) out.at(-1)[1] = Math.round(Math.sqrt(out.at(-1)[1] * y)); else out.push([x, y]); }
  return out;
}
function readAs(table, v) {
  if (!(v > 0) || !table?.length) return 0;
  if (v <= table[0][0]) return Math.max(1, Math.round(table[0][1] * v / table[0][0]));
  if (v >= table.at(-1)[0]) return Math.round(table.at(-1)[1] * v / table.at(-1)[0]);
  const i = table.findIndex((r) => r[0] > v), [a, b] = table[i - 1], [c, d] = table[i];
  return Math.round(Math.exp(Math.log(b) + (Math.log(d) - Math.log(b)) * (Math.log(v) - Math.log(a)) / (Math.log(c) - Math.log(a))));
}
// The tables of 28 December 2026, used while fewer than 40 games on the way have both counts (the follower counts are still being fetched, or a source is down).
const USUAL = { wiki: [[532, 4013], [2017.5, 5753], [2975.1, 9325], [4817.2, 20268], [7014.2, 24655], [11841.6, 31778], [13465, 36718], [20749.7, 42378], [39429.6, 61342], [80342.3, 72274], [104763.3, 109807], [126577.7, 145768], [181961, 546098]], follows: [[4, 752], [6, 2272], [9, 3862], [10, 8396], [12.2, 18033], [16, 27195], [25, 35163], [31, 42073], [43, 53687], [57.2, 72195], [82, 106269], [127, 137314], [469, 546098]] };
// A game that is out has ratings on IGDB where one on the way has follows, and most older games (Minecraft, for one) have no follows at all. So ratings are read
// as follows, by a table of the same kind, made on 29 December 2026 from the 5,336 games that have both. A game is taken to have the larger of the two.
const HEARD = [[1, 1], [9, 2], [20, 3], [33, 5], [60, 8], [152, 19], [325, 37], [1240, 149], [5616, 1584]], asFollows = (ratings) => readAs(HEARD, ratings);
// pool: the games on the way, which the tables are made from. all: every game that gets a start. signs(g): its counts, { steam, wiki, follows }, 0 for one it has not got.
function starts(pool, all, signs) {
  const table = (k) => { const p = pool.map(signs).filter((s) => s.steam && s[k]).map((s) => [s[k], s.steam]); return p.length >= 40 ? curve(p) : USUAL[k]; }, wiki = table('wiki'), follows = table('follows'), out = new Map();
  for (const g of all) {
    const s = signs(g), parts = [s.steam && ['Steam', s.steam], s.wiki && ['Wikipedia', readAs(wiki, s.wiki)], s.follows && ['IGDB', readAs(follows, s.follows)]].filter(Boolean);
    if (parts.length) out.set(g.id, { n: Math.max(1, Math.round(Math.exp(parts.reduce((a, p) => a + Math.log(p[1]), 0) / parts.length))), by: parts.map((p) => p[0]) });
  }
  return { out, lift: follows };
}
async function igdbDetail(id) {
  if (!igdbReady()) return {};
  const [g] = await igdb('games', `fields summary,genres.name,game_modes.name,involved_companies.developer,involved_companies.publisher,involved_companies.company.name,screenshots.image_id,videos.video_id,videos.name; where id = ${Number(id)};`);
  if (!g) return {};
  const who = (k) => (g.involved_companies || []).filter((c) => c[k]).map((c) => c.company?.name).filter(Boolean).slice(0, 2).join(', '), v = (g.videos || []).find((x) => /^[\w-]{11}$/.test(x.video_id)), about = g.summary || '';
  return { about: about.length > 420 ? about.slice(0, 420).replace(/\s+\S*$/, '') + '…' : about, developer: who('developer'), publisher: who('publisher'), genres: (g.genres || []).map((x) => x.name), players: (g.game_modes || []).map((x) => x.name), price: null, score: null,
    shots: (g.screenshots || []).slice(0, 12).map((x) => ({ small: igdbArt(x, 'screenshot_med'), full: igdbArt(x, '1080p') })), trailer: null, youtube: v?.video_id || null };
}

/* ---------- Shops: each game's own page in the stores that sell it ---------- */
const SHOP = { Steam: /^https:\/\/store\.steampowered\.com\/app\/\d+/, Xbox: /^https:\/\/www\.(xbox|microsoft)\.com\//, PlayStation: /^https:\/\/store\.playstation\.com\//, Nintendo: /^https:\/\/www\.nintendo\.(com|co\.uk)\//, Epic: /^https:\/\/(store|www)\.epicgames\.com\//, GOG: /^https:\/\/www\.gog\.com\// };
const SITE = { 13: 'Steam', 22: 'Xbox', 23: 'PlayStation', 24: 'Nintendo', 16: 'Epic', 17: 'GOG' }, SELLER = { 1: 'Steam', 11: 'Xbox', 36: 'PlayStation', 26: 'Epic', 5: 'GOG' };
function shopsOf(g) {
  const out = {}, add = (k, u) => { if (k && !out[k] && SHOP[k].test(u || '')) out[k] = u; };
  for (const w of g?.websites || []) add(SITE[w.type], w.url);
  for (const x of g?.external_games || []) add(SELLER[x.external_game_source], x.url);
  return out;
}
// Takes our game ids and answers { id: { Steam: url, ... } }. Steam and Xbox games are matched on their exact product number.
async function shopLinks(ids) {
  const out = {}, put = (id, links) => { out[id] = { ...links, ...out[id] }; }, some = (c) => ids.filter((x) => x[0] === c).map((x) => x.slice(1));
  const parts = (l) => Array.from({ length: Math.ceil(l.length / 100) }, (_, i) => l.slice(i * 100, i * 100 + 100)), want = ['websites.url', 'websites.type', 'external_games.url', 'external_games.external_game_source'];
  for (const a of some('s')) put('s' + a, { Steam: `https://store.steampowered.com/app/${Number(a)}/` });
  if (!igdbReady()) return out;
  for (const p of parts(some('i').map(Number))) for (const g of await igdb('games', `fields ${want.join()}; where id = (${p.join()}); limit 500;`)) put('i' + g.id, shopsOf(g));
  for (const [c, source] of [['s', 1], ['x', 11]]) for (const p of parts(some(c))) for (const x of await igdb('external_games', `fields uid,${want.map((w) => 'game.' + w).join()}; where external_game_source = ${source} & uid = (${p.map((u) => `"${u}"`).join()}); limit 500;`)) put(c + x.uid, shopsOf(x.game));
  return out;
}

// The game's own title logo, for the spine of its case. The widest one wins, because a spine is one long line. Of two as wide, the one in colour is chosen before white, white before black, and old logos come last.
const wideLogo = (g) => { const l = (g?.artworks || []).filter((a) => [5, 6, 7, 13].includes(a.artwork_type) && a.width && a.height).map((a) => [Math.min(6, a.width / a.height) + ({ 7: .5, 6: -.4, 13: -3 }[a.artwork_type] || 0), a.image_id]).sort((a, b) => b[0] - a[0])[0]; return l ? `https://images.igdb.com/igdb/image/upload/t_720p/${l[1]}.png` : null; };
async function gameLogos(ids) {
  const out = {}; if (!igdbReady()) return out;
  const some = (c) => ids.filter((x) => x[0] === c).map((x) => x.slice(1)), parts = (l) => Array.from({ length: Math.ceil(l.length / 100) }, (_, i) => l.slice(i * 100, i * 100 + 100)), want = ['image_id', 'artwork_type', 'width', 'height'].map((f) => 'artworks.' + f), put = (id, g) => { const u = wideLogo(g); if (u) out[id] = u; };
  for (const p of parts(some('i').map(Number))) for (const g of await igdb('games', `fields ${want.join()}; where id = (${p.join()}); limit 500;`)) put('i' + g.id, g);
  for (const [c, source] of [['s', 1], ['x', 11]]) for (const p of parts(some(c))) for (const x of await igdb('external_games', `fields uid,${want.map((w) => 'game.' + w).join()}; where external_game_source = ${source} & uid = (${p.map((u) => `"${u}"`).join()}); limit 500;`)) put(c + x.uid, x.game);
  return out;
}

// Steam's own library logo, for a Steam game IGDB has no logo for. Only its first bytes are read, to see that it is there: Steam has it under this name for games whose pictures are not filed under a hash.
async function steamLogos(appids) {
  const out = {}; let i = 0;
  const next = async () => { while (i < appids.length) { const id = appids[i++], u = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${id}/logo.png`;
    try { const r = await fetch(u, { headers: { range: 'bytes=0-7' }, signal: AbortSignal.timeout(10000) }); if (r.ok && Buffer.from(await r.arrayBuffer()).toString('latin1', 1, 4) === 'PNG') out['s' + id] = u; } catch { /* no logo for this one */ } } };
  await Promise.all(Array.from({ length: 8 }, next)); return out;
}

/* ---------- PS Plus ---------- */
async function psPlus() {
  const r = await fetch('https://www.playstation.com/en-us/ps-plus/games/', { signal: AbortSignal.timeout(20000), headers: { 'accept-language': 'en-US' } });
  if (!r.ok) throw new Error(`playstation.com answered ${r.status}`);
  const names = [...(await r.text()).matchAll(/module-name="PS Plus Games List"[^>]*data-dtm-label="([^"]+)"/g)].map((m) => text(m[1]).replace(/\s*\(?PS4\)?(\s*(&|and)\s*\(?PS5\)?)?\s*$|\s*\(?PS5\)?\s*$/i, ''));
  if (names.length < 50) throw new Error('the PS Plus page changed');
  return names;
}

/* ---------- Your Steam library (optional, needs .env) ---------- */
async function ownedGames() {
  const { STEAM_API_KEY: k, STEAM_ID: id } = process.env;
  if (!k || !id) return { connected: false, games: [] };
  const j = await getJSON(`https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(k)}&steamid=${encodeURIComponent(id)}&include_appinfo=1&include_played_free_games=1`);
  const all = j.response.games || [], top = all.slice().sort((a, b) => (b.rtime_last_played || 0) - (a.rtime_last_played || 0)).slice(0, 60);
  const d = await steamDetails(top.map((g) => g.appid));
  return { connected: true, total: all.length, ids: all.map((g) => g.appid), games: top.map((g) => ({ ...steamGame({ appid: g.appid, title: g.name, dateText: '' }, d[g.appid]), hours: Math.round(g.playtime_forever / 6) / 10, last: g.rtime_last_played || 0 })) };
}

/* ---------- One game's detail page ---------- */
const web = (u) => (/^https:\/\//.test(u || '') ? u : null);
let shopsNow = {}; // the links the lists already have, so a game's page need not ask again
async function gameDetail(id) {
  const [d, shops] = await Promise.all([detailOf(id), shopsNow[id] ? shopsNow : shopLinks([id]).catch(() => ({}))]);
  return { ...d, shops: shops[id] || {} };
}
async function detailOf(id) {
  if (id[0] === 'i') return igdbDetail(id.slice(1));
  if (id[0] === 's') {
    const d = (await getJSON(`https://store.steampowered.com/api/appdetails?appids=${id.slice(1)}&cc=us&l=english`))?.[id.slice(1)]?.data;
    if (!d) return {};
    return { about: text(d.short_description || ''), developer: (d.developers || []).join(', '), publisher: (d.publishers || []).join(', '), genres: (d.genres || []).map((g) => g.description),
      players: (d.categories || []).map((c) => c.description).filter((c) => /^(Single-player|Multi-player|Co-op|Online Co-op|PvP|MMO)$/.test(c)),
      price: d.is_free ? 'Free' : d.price_overview?.final_formatted || null, score: d.metacritic?.score || null, esrb: esrbOf([d.ratings?.esrb?.rating]),
      shots: (d.screenshots || []).slice(0, 12).map((x) => ({ small: web(x.path_thumbnail), full: web(x.path_full) })).filter((x) => x.small && x.full),
      trailer: d.movies?.[0] && web(d.movies[0].hls_h264) ? { src: web(d.movies[0].hls_h264), still: web(d.movies[0].thumbnail), name: d.movies[0].name } : null };
  }
  const p = (await getJSON(`https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds=${id.slice(1)}&market=US&languages=en-us`)).Products?.[0], l = p?.LocalizedProperties?.[0];
  if (!l) return {};
  const v = l.CMSVideos?.find((x) => web(x.HLS)), url = (i) => 'https:' + i.Uri.replace(/^https?:/, '');
  const about = l.ShortDescription || l.ProductDescription || '';
  return { about: text(about.length > 420 ? about.slice(0, 420).replace(/\s+\S*$/, '') + '…' : about), developer: l.DeveloperName || '', publisher: l.PublisherName || '', genres: (p.Properties?.Categories || []).filter((c) => c !== 'Other'), players: [], price: null, score: null,
    shots: l.Images.filter((i) => i.ImagePurpose === 'Screenshot').slice(0, 12).map((i) => ({ small: url(i) + '?w=600', full: url(i) + '?w=1920' })),
    trailer: v ? { src: v.HLS, still: v.PreviewImage?.Uri ? url(v.PreviewImage) + '?w=1280' : null, name: v.Caption || 'Trailer' } : null };
}

/* ---------- Put it together ---------- */
async function allData() {
  const problems = [];
  const safe = (name, p, empty) => p.catch((e) => { console.error(name, e.message); problems.push(name); return empty; });
  const [soon, sale, gpSoon, gpAll, owned, igdbList, plusList, charts, gpNew, gpOut, moved] = await Promise.all([
    safe('Steam upcoming games', cached('soon', 6 * HOUR, async () => { const r = await steamSearch('filter=popularwishlist', 100), d = await steamDetails(r.map((x) => x.appid)); return r.map((x, i) => ({ ...steamGame(x, d[x.appid]), rank: i })); }), []),
    safe('Steam sales', cached('sale', HOUR, async () => { const r = (await steamSearch('specials=1&filter=topsellers', 50)).filter((x) => x.off), d = await steamDetails(r.map((x) => x.appid)); return r.map((x) => steamGame(x, d[x.appid])); }), []),
    safe('Upcoming Game Pass games', cached('gpSoon', 6 * HOUR, () => gamePass('soon')), []),
    safe('Game Pass catalog', cached('gpAll', 24 * HOUR, () => gamePass('all')), []),
    safe('Your Steam library', cached('owned', HOUR, ownedGames), { connected: false, games: [], failed: true }),
    safe('PlayStation and Switch games from IGDB', cached('igdb', 6 * HOUR, igdbSoon), []),
    safe('PS Plus games', cached('psplus', 24 * HOUR, psPlus), []),
    safe('Trending and popular games from IGDB', cached('charts4', 6 * HOUR, igdbCharts), { trending: [], rising: [], popular: [], released: [], recent: [] }),
    safe('New Game Pass games', cached('gpNew', 6 * HOUR, () => gamePass('added')), []),
    safe('Games leaving Game Pass', cached('gpOut', 6 * HOUR, () => gamePass('leaving')), []),
    safe('Steam charts', cached('moved', 3 * HOUR, steamMovers), []),
  ]);
  const appids = [...new Set([...soon, ...sale, ...moved].map((g) => g.appid))].sort((a, b) => a - b), passes = [...new Map([...gpNew, ...gpOut].map((g) => [g.id, g])).values()];
  const passInfo = problems.some((p) => p.includes('IGDB')) ? {} : await safe('Game Pass games on IGDB', cached('gpInfo:' + passes.map((g) => g.id).sort().join(), 24 * HOUR, () => igdbForPass(passes)), {});
  const extra = problems.some((p) => p.includes('IGDB')) ? {} : await safe('Extra platforms from IGDB', cached('plat:' + appids.join(), 24 * HOUR, () => igdbPlatforms(appids)), {});
  const pass = new Set(gpAll.map((g) => key(g.title))), coming = new Map(gpSoon.map((g) => [key(g.title), g])), mine = new Set(owned.ids || []);
  const onIgdb = new Map(igdbList.map((g) => [key(g.title), g]));
  const plus = new Set(plusList.map(key));
  const mark = (g) => { const k = key(g.title), x = coming.get(k), gp = !!x || pass.has(k); return { ...g, esrb: g.esrb || extra[g.appid]?.esrb || x?.esrb || onIgdb.get(k)?.esrb || null, gamePass: gp, hypes: Math.max(g.hypes || 0, extra[g.appid]?.hypes || 0, onIgdb.get(k)?.hypes || 0), rated: Math.max(g.rated || 0, extra[g.appid]?.rated || 0), genres: [g.genres, extra[g.appid]?.genres, onIgdb.get(k)?.genres].find((l) => l?.length) || [], ps: psAll(g.ps, extra[g.appid]?.ps, onIgdb.get(k)?.ps), services: [gp && 'Game Pass', plus.has(k) && 'PS Plus'].filter(Boolean), platforms: plats(g.platforms, x ? ['Xbox'] : [], extra[g.appid]?.platforms || [], onIgdb.get(key(g.title))?.platforms || []), date: g.date || x?.date || null, owned: mine.has(g.appid), gid: extra[g.appid]?.gid || (g.id[0] === 'i' ? +g.id.slice(1) : onIgdb.get(k)?.id ? +onIgdb.get(k).id.slice(1) : undefined) }; };
  const steamSoon = soon.map(mark), have = new Map(steamSoon.map((g) => [key(g.title), g]));
  const gpOnly = gpSoon.filter((g) => !have.has(key(g.title))).map(mark), known = new Set([...have.keys(), ...gpOnly.map((g) => key(g.title))]);
  const upcoming = [...steamSoon, ...gpOnly, ...igdbList.filter((g) => !known.has(key(g.title)) && known.add(key(g.title))).map(mark)].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
  // Use the version we already have when there is one, so a game keeps its price and one bookmark.
  const listed = new Map([...sale.map(mark), ...upcoming].map((g) => [key(g.title), g])), chart = (l) => l.map((g) => { const x = listed.get(key(g.title)); return x ? { ...x, date: x.date || g.date, rated: Math.max(x.rated || 0, g.rated || 0) } : mark(g); });
  // A game that comes from a chart or from Game Pass and is already on a list keeps that version, so it stays one game with one bookmark: the one with a price
  // first, then IGDB's from the charts, then Steam's from this week's movers.
  const twin = new Map([...charts.recent, ...charts.released, ...charts.popular, ...charts.trending].map((g) => [key(g.title), g])), steamBy = new Map(moved.map((m) => [key(m.game.title), m.game]));
  const same = (title) => { const k = key(title); return listed.get(k) || (twin.has(k) ? chart([twin.get(k)])[0] : steamBy.has(k) ? mark(steamBy.get(k)) : null); };
  // Trending now: the new releases people are watching and looking up (IGDB's blend, the ones that are out) and the games that moved on Steam's weekly charts, turn about.
  // Each says in a word or two why it is there.
  const LEAD = { 34: 'Big on Twitch', 9: 'Top seller', 5: 'Many players', 3: 'Many players', 1: 'Looked up a lot', 2: 'Looked up a lot', 10: 'Looked up a lot' }, lately = Date.now() - 45 * 864e5;
  const steamUp = moved.slice(0, 24).map((m) => ({ ...(same(m.game.title) || mark(m.game)), why: (m.players || 0) >= .6 * (m.sales || 0) ? 'More players' : m.first ? 'New best seller' : 'Selling fast' }));
  const newUp = (charts.rising || []).map((g) => ({ ...chart([g])[0], why: Date.parse(g.date) > lately ? 'New release' : LEAD[g.lead] || 'Looked up a lot' })), movers = [];
  for (let i = 0; i < Math.max(newUp.length, steamUp.length); i++) for (const g of [newUp[i], steamUp[i]]) if (g && !movers.some((x) => x.id === g.id || key(x.title) === key(g.title))) movers.push(g);
  // Game Pass, just added and leaving soon: the version a list already has, else IGDB's (see igdbForPass), else Microsoft's own.
  const onPass = (g) => ({ ...g, gamePass: true, services: [...new Set(['Game Pass', ...(g.services || [])])] });
  const passOne = (g) => { const x = passInfo[g.id]; return onPass(same(g.title) || (x && (same(x.title) || mark({ ...x, platforms: plats(x.platforms, ['Xbox']) }))) || mark(g)); };
  const lists = { upcoming, trending: chart(charts.trending), popular: chart(charts.popular), released: chart(charts.released), recent: chart(charts.recent), sale: sale.map(mark), pass: gpSoon.map((g) => have.get(key(g.title)) || mark(g)).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')),
    movers: movers.slice(0, 30), added: gpNew.map(passOne), leaving: gpOut.map((g) => ({ ...passOne(g), leaving: true })) };
  const ids = [...new Set(Object.values(lists).flat().map((g) => g.id))].sort();
  const shops = await safe('Store links from IGDB', cached('shops:' + ids.join(), 24 * HOUR, () => shopLinks(ids)), {});
  shopsNow = shops;
  const titles = await safe('Title logos from IGDB', cached('logos:' + ids.join(), 24 * HOUR, () => gameLogos(ids)), {});
  const bare = ids.filter((x) => x[0] === 's' && !titles[x]).map((x) => x.slice(1)), own = await safe('Title logos from Steam', cached('logos-steam:' + bare.join(), 24 * HOUR, () => steamLogos(bare)), {});
  // Every game gets a starting hype, see starts().
  const appOf = (g) => g.appid || +(shops[g.id]?.Steam?.match(/\/app\/(\d+)/)?.[1] || 0) || null, slugOf = (g) => (g.id[0] === 'i' && g.url?.match(/igdb\.com\/games\/([\w-]+)/)?.[1]) || extra[g.appid]?.slug || null; // a game listed from Steam is known to IGDB by its Steam number
  const everyone = [...new Map(Object.values(lists).flat().map((g) => [g.id, g])).values()], onSteam = followers([...new Set(everyone.map(appOf).filter(Boolean))]);
  const named = everyone.map((g) => ({ id: g.id, slug: slugOf(g), appid: appOf(g) })).filter((x) => x.slug || x.appid);
  const read = readers(named);
  const start = starts(upcoming, everyone, (g) => ({ steam: onSteam[appOf(g)] || 0, wiki: read[g.id] || 0, follows: Math.max(g.hypes || 0, asFollows(g.rated)) })), from = (g) => { const b = start.out.get(g.id); return b ? { crowd: b.n, by: b.by } : {}; };
  // What players say. Steam's own games carry it already; one listed from IGDB or Game Pass is looked up by its Steam number, and keeps the critics' figure when Steam has none.
  const unread = [...new Set(everyone.filter((g) => !g.appid && appOf(g)).map(appOf))].sort((a, b) => a - b), said = unread.length ? await safe('Steam reviews', cached('reviews:' + unread.join(), 12 * HOUR, () => steamDetails(unread)), {}) : {};
  for (const k in lists) lists[k] = lists[k].map(({ rated, lead, ...g }) => ({ ...g, shops: shops[g.id] || {}, logo: titles[g.id] || own[g.id] || null, ...(g.appid ? {} : steamReview(said[appOf(g)])), ...from(g) }));
  return { ...lists, lift: start.lift, igdb: igdbReady(), owned: { connected: owned.connected, failed: !!owned.failed, total: owned.total || 0, games: owned.games }, problems, updated: new Date().toISOString() };
}

const readLib = () => { try { return JSON.parse(fs.readFileSync(LIB, 'utf8')); } catch { return {}; } };
const send = (res, code, body, type = 'application/json; charset=utf-8') => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
const FIELDS = ['id', 'appid', 'title', 'date', 'dateText', 'poster', 'hero', 'wide', 'platforms', 'ps', 'gamePass', 'services', 'price', 'esrb', 'url', 'logo', 'lists', 'own', 'digital', 'crowd', 'by', 'base', 'wished', 'gid']; // crowd: where a game's hype starts, and `by` the counts it came from, kept for a game that is on no list. base and wished: the same from before 28 December 2026, on a smaller scale
// Which lists a game is on, which versions of it you have, and whether yours is a download.
const OWN = ['PS5', 'PS4', 'Xbox', 'Switch 2', 'Switch', 'PC'], tidy = (g) => ({ ...g, lists: Array.isArray(g.lists) ? g.lists.filter((x) => /^[a-z0-9]{4,12}$/.test(x)).slice(0, 30) : null, own: Array.isArray(g.own) ? OWN.filter((x) => g.own.includes(x)) : null, digital: g.digital === true ? true : null });
const SETUP = path.join(DIR, 'data', 'setup.json'), SERVICES = ['Game Pass', 'PS Plus'];
const readSetup = () => { try { return JSON.parse(fs.readFileSync(SETUP, 'utf8')); } catch { return { consoles: [], services: [], chosen: false }; } };
const readBody = async (req) => { let raw = ''; for await (const c of req) { raw += c; if (raw.length > 400000) throw new Error('Too large'); } return JSON.parse(raw); };

const server = http.createServer(async (req, res) => {
  try {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) return send(res, 403, { error: 'Local use only' });
    const { pathname } = new URL(req.url, 'http://localhost');
    if (pathname === '/api/games') return send(res, 200, await allData());
    if (pathname === '/api/crowd') return send(res, 200, { waiting: waitingFor.filter((id) => !crowd.steam[id]).length + (reading ? 1 : 0), refreshing: waitingFor.filter((id) => crowd.steam[id]).length, resting, reading, followers: Object.values(crowd.steam).filter((c) => c.n != null).length, articles: Object.keys(crowd.wiki?.views || {}).length }); // how far the counts have come. waiting: games with no count yet, which a snapshot of the site waits for. refreshing: counts being fetched again, usable meanwhile. resting: Steam is turning lookups away and the line is waiting. reading: Wikipedia's numbers are being fetched
    if (pathname === '/api/setup' && req.method === 'GET') return send(res, 200, readSetup());
    if (pathname === '/api/setup' && req.method === 'POST') {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only' });
      const b = await readBody(req), pick = (all, l) => all.filter((x) => Array.isArray(l) && l.includes(x));
      const next = { consoles: pick(ORDER, b.consoles), ps: pick(['PS5', 'PS4'], b.ps), services: pick(SERVICES, b.services), titles: b.titles !== false, dates: b.dates !== false }; const how = (v) => ['sticker', 'text', 'off'].includes(v) ? v : 'sticker';
      next.prefer = ORDER.includes(b.prefer) && (!next.consoles.length || next.consoles.includes(b.prefer)) ? b.prefer : ''; next.hidden = (Array.isArray(b.hidden) ? b.hidden : []).filter((g) => /^[sxi][A-Za-z0-9]{1,20}$/.test(g?.id || '')).slice(0, 500).map((g) => Object.fromEntries(FIELDS.filter((f) => g[f] != null).map((f) => [f, g[f]]))); next.lists = (Array.isArray(b.lists) ? b.lists : []).filter((l) => /^[a-z0-9]{4,12}$/.test(l?.id || '') && typeof l.name === 'string' && l.name.trim()).slice(0, 30).map((l) => ({ id: l.id, name: l.name.trim().slice(0, 40) })); next.news = how(b.news); next.badges = how(b.badges); next.chosen = !!readSetup().chosen || next.consoles.length + next.services.length > 0; if (b.v === 2) next.v = 2; // lists that stand on their own, see upgraded() in index.html
      fs.mkdirSync(path.dirname(SETUP), { recursive: true }); fs.writeFileSync(SETUP, JSON.stringify(next, null, 1));
      return send(res, 200, next);
    }
    if (pathname === '/api/library' && req.method === 'GET') return send(res, 200, readLib());
    if (pathname === '/api/library' && req.method === 'POST') {
      if (!/^application\/json/.test(req.headers['content-type'] || '')) return send(res, 415, { error: 'JSON only' });
      let raw = ''; for await (const c of req) { raw += c; if (raw.length > 20000) return send(res, 413, { error: 'Too large' }); }
      const asked = JSON.parse(raw), saved = asked.saved, game = tidy(asked.game || {}), lib = readLib();
      if (!/^[sxi][A-Za-z0-9]{1,20}$/.test(game?.id || '')) return send(res, 400, { error: 'Bad game' });
      if (saved) lib[game.id] = Object.fromEntries(FIELDS.filter((f) => game[f] != null).map((f) => [f, game[f]])); else delete lib[game.id];
      fs.mkdirSync(path.dirname(LIB), { recursive: true }); fs.writeFileSync(LIB + '.tmp', JSON.stringify(lib, null, 1)); fs.renameSync(LIB + '.tmp', LIB);
      return send(res, 200, lib);
    }
    // The search catalog, made now and then by build-catalog.js: the page reads the same files the public copy carries. A group of games that has no file is an empty one.
    const part = pathname === '/api/find/index' ? 'index.json' : pathname.match(/^\/api\/(find|more)\/(\d{1,7})$/)?.slice(1).join('/').concat('.json');
    if (part) { const file = path.join(DIR, 'data', 'catalog', part); return fs.existsSync(file) ? send(res, 200, fs.readFileSync(file)) : part.startsWith('more/') ? send(res, 200, {}) : send(res, 404, { error: 'No catalog yet. Run: node build-catalog.js' }); }
    const one = pathname.match(/^\/api\/game\/(s\d{1,10}|x[A-Z0-9]{12}|i\d{1,9})$/);
    if (one) return send(res, 200, await cached('game:' + one[1], 6 * HOUR, () => gameDetail(one[1])));
    if (pathname === '/logos.svg') return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'logos.svg')), 'image/svg+xml');
    const mark = { '/favicon.svg': 'image/svg+xml', '/icon-180.png': 'image/png', '/icon-192.png': 'image/png', '/icon-512.png': 'image/png', '/manifest.webmanifest': 'application/manifest+json' }[pathname]; // the app's icon and name
    if (mark) return send(res, 200, fs.readFileSync(path.join(DIR, 'public', pathname.slice(1))), mark);
    if (['/boxes.js', '/state.js', '/skins.js', '/services.js', '/color.js', '/hype.js', '/shelf.js', '/lists.js', '/find.js', '/account.js', '/firebase-config.js'].includes(pathname)) return send(res, 200, fs.readFileSync(path.join(DIR, 'public', pathname.slice(1))), 'text/javascript; charset=utf-8');
    if (pathname === '/inside' || pathname === '/labels' || pathname === '/cases' || pathname === '/stickers') return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'inside.html')), 'text/html; charset=utf-8');
    if (pathname === '/platforms' || pathname === '/tabs' || pathname === '/blend' || pathname === '/glow') return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'platforms.html')), 'text/html; charset=utf-8');
    if (pathname === '/covers') return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'covers.html')), 'text/html; charset=utf-8');
    if (pathname === '/looks') return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'looks.html')), 'text/html; charset=utf-8');
    if (pathname === '/') return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'index.html')), 'text/html; charset=utf-8');
    send(res, 404, { error: 'Not found' });
  } catch (e) { console.error(e.message); send(res, 500, { error: 'Something went wrong on the server' }); }
});
// Run as a program, it serves the site. Asked for by another script (build-catalog.js), it only lends its ways of reading the game databases.
if (require.main === module) server.listen(PORT, '127.0.0.1', () => console.log(`Game tracker: http://localhost:${PORT}`));
module.exports = { igdb, igdbReady, asFollows, igdbGame, igdbArt, igdbRating, keyArt, shopsOf, wideLogo, gamePass, psPlus, key, PLAT, ORDER, plats, psOf, RATED };
