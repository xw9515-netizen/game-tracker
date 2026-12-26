// Optional Google sign-in. Saved games and setup are always kept here first; when signed in, a copy is synced to the person's account.
import config from './firebase-config.js';
const SDK = 'https://www.gstatic.com/firebasejs/12.7.0/', LINK = 'game-tracker-account';
const json = { method: 'POST', headers: { 'content-type': 'application/json' } };
const linked = (v) => { try { if (v === undefined) return localStorage.getItem(LINK); if (v) localStorage.setItem(LINK, v); else localStorage.removeItem(LINK); } catch { /* storage is off */ } return null; };
const post = async (u, b) => { const r = await fetch(u, { ...json, body: JSON.stringify(b) }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); };
// The account returns fields in its own order, and leaves out what was never set.
const plain = (x) => Array.isArray(x) ? x.map(plain) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().filter((k) => x[k] != null && x[k] !== '' && !(Array.isArray(x[k]) && !x[k].length)).map((k) => [k, plain(x[k])])) : x;
const same = (a, b) => JSON.stringify(plain(a || {})) === JSON.stringify(plain(b || {}));

// cloud: { watch(cb), signIn(), signOut(), listen(uid, cb, fail), put(uid, change), DROP }
export async function connect(cloud) {
  while (!raw) await new Promise((r) => setTimeout(r, 100)); // the page's own data comes first
  let user = null, stop = null, turn = Promise.resolve(), trouble = false, known = false;
  const redraw = () => { button(); if (view === 'mine' && !route.game && !route.list && !find.trim()) draw(); fillQuick(); };
  const failed = () => { if (!trouble) { trouble = true; redraw(); } };
  const put = (change) => { if (user) cloud.put(user.uid, change).then(() => { if (trouble) { trouble = false; redraw(); } }, failed); };

  // What the account holds is what this page shows. The first time here, games already saved on this device are added to it instead.
  async function take(uid, found) {
    if (user?.uid !== uid) return;
    const fresh = typeof upgraded === 'function'; // lists that stand on their own, see upgraded() in index.html
    if (fresh) { await modernize(); if (user?.uid !== uid) return; } // this device's own copy is brought up to date first, so the two are compared like for like
    const first = linked() !== uid; let theirs = found?.library || {};
    // An account from before then is brought up to date from its own copy, in one write.
    if (fresh && found && found.setup?.v !== 2) {
      const up = upgraded(found.setup || setup, theirs), library = Object.fromEntries(up.moved.map((g) => [g.id, g]));
      await cloud.put(uid, { setup: up.setup, ...(up.moved.length ? { library } : {}) });
      theirs = { ...theirs, ...library }; found = { ...found, setup: up.setup, library: theirs };
    }
    // Lists made on this device before signing in are added to the account's own. One the account already has, by id or by name, is that same list,
    // and a starting list that holds nothing new is left out.
    const had = found?.setup?.lists || [], low = (l) => l.name.trim().toLowerCase(), twin = (l) => had.find((t) => t.id === l.id) || had.find((t) => low(t) === low(l));
    const news = Object.entries(lib).filter(([id]) => !theirs[id]), start = (l) => fresh && STARTING.some(([id]) => id === l.id);
    const mine = first && found?.setup ? setup.lists || [] : [], added = mine.filter((l) => !twin(l) && (!start(l) || news.some(([, g]) => (g.lists || []).includes(l.id)))), as = Object.fromEntries(mine.map((l) => [l.id, (twin(l) || l).id]));
    if (added.length) found = { ...found, setup: { ...found.setup, lists: [...had, ...added] } };
    const extra = first || !found ? Object.fromEntries(news.map(([id, g]) => [id, { ...g, lists: [...new Set((g.lists || []).map((x) => as[x] || x))] }])) : {};
    if (first || !found) {
      const change = { ...(Object.keys(extra).length ? { library: extra } : {}), ...(!found?.setup ? { setup } : added.length ? { setup: found.setup } : {}) };
      if (Object.keys(change).length) await cloud.put(uid, change);
      linked(uid);
    }
    let changed = false;
    for (const [id, game] of Object.entries({ ...extra, ...theirs })) if (!lib[id] || !same({ l: lib[id].lists, o: lib[id].own, d: !!lib[id].digital }, { l: game.lists, o: game.own, d: !!game.digital })) { lib = await post('/api/library', { game: { ...game, id }, saved: true }); changed = true; }
    if (!first && found) for (const id of Object.keys(lib)) if (!theirs[id]) { lib = await post('/api/library', { game: { id }, saved: false }); changed = true; }
    if (found?.setup && !same(found.setup, setup)) { setup = await post('/api/setup', found.setup); changed = true; }
    trouble = false;
    if (changed) { tailor(); showTitles(); featured = null; draw(); } button();
  }

  function button() {
    const old = $('#who').firstElementChild, inn = !!user; if (old.classList.contains('in') === inn) return; // the player, see player() in index.html
    const face = player(inn); old.replaceWith(face);
    if (!calm.matches) face.animate([{ opacity: 0, scale: .6 }, { opacity: 1, scale: 1 }], { duration: 220, easing: 'ease-out' });
  }
  async function enter() {
    try { await cloud.signIn(); } catch (e) {
      const c = e?.code || ''; if (/popup-closed|cancelled-popup|user-cancelled/.test(c)) return;
      alert(/popup-blocked/.test(c) ? 'Your browser blocked the Google window. Allow pop-ups for this site, then try again.' : /unauthorized-domain/.test(c) ? 'This address is not allowed to use sign-in yet. Add it in Firebase under Authentication, Settings, Authorized domains.' : 'Sign-in did not work. Check your connection, then try again.');
    }
  }
  async function leave() {
    const uid = user.uid; await turn; await Promise.race([window.hype?.flush(), new Promise((r) => setTimeout(r, 4000))]);
    try { await cloud.signOut(); } catch { alert('Your latest changes have not reached your account yet. Check your connection, then sign out again.'); return; }
    window.hype?.forget(); linked(''); // On the public site the browser may be shared, so nothing of this person's stays behind.
    if (window.noServer) { ['game-tracker-library', 'game-tracker-setup'].forEach((k) => localStorage.removeItem(k)); }
    location.reload(); return uid;
  }

  window.account = {
    saved: (id) => put({ library: { [id]: lib[id] || cloud.DROP } }),
    setup: () => put({ setup }),
    user: () => user, known: () => known, trouble: () => trouble, enter, leave,
  };
  cloud.watch((u) => {
    stop?.(); stop = null; user = u; known = true; trouble = false; redraw();
    if (u) stop = cloud.listen(u.uid, (found) => { turn = turn.then(() => take(u.uid, found)).catch(failed); }, failed);
  });
}

async function firebase() {
  const [{ initializeApp }, A, F] = await Promise.all(['app', 'auth', 'firestore'].map((x) => import(SDK + 'firebase-' + x + '.js')));
  const app = initializeApp(config), auth = A.getAuth(app), db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  const at = (uid) => F.doc(db, 'users', uid);
  return {
    DROP: F.deleteField(),
    watch: (cb) => A.onAuthStateChanged(auth, (u) => cb(u && { uid: u.uid, name: u.displayName, email: u.email })),
    signIn: () => { const g = new A.GoogleAuthProvider(); g.setCustomParameters({ prompt: 'select_account' }); return A.signInWithPopup(auth, g); },
    signOut: async () => { // Only once everything has been sent, and without leaving a copy in this browser.
      await Promise.race([F.waitForPendingWrites(db), new Promise((_, no) => setTimeout(no, 6000))]);
      await A.signOut(auth); await F.terminate(db).then(() => F.clearIndexedDbPersistence(db)).catch(() => {});
    },
    // Only settled answers from the server count, not this browser's own copy or changes still on their way.
    listen: (uid, cb, fail) => F.onSnapshot(at(uid), { includeMetadataChanges: true }, (s) => { if (!s.metadata.fromCache && !s.metadata.hasPendingWrites) cb(s.exists() ? s.data() : null); }, fail),
    put: (uid, change) => F.setDoc(at(uid), change, { merge: true }),
    // Hype: one shared total per game, and one private record per person of what they gave. Both change together, and the rules check that they match.
    hype: {
      totals: async () => Object.fromEntries((await F.getDocs(F.collection(db, 'hypes'))).docs.map((d) => [d.id, d.data().n])),
      mine: async (uid) => (await F.getDoc(F.doc(db, 'given', uid))).data()?.g || {},
      give: (uid, id, n) => F.runTransaction(db, async (t) => {
        const mine = F.doc(db, 'given', uid), all = F.doc(db, 'hypes', id), a = await t.get(mine), b = await t.get(all), old = a.data()?.g?.[id] || 0;
        if (old === n) return; t.set(all, { n: (b.data()?.n || 0) + n - old }); t.set(mine, { g: { [id]: n }, last: id }, { merge: true });
      }),
    },
  };
}
if (config) firebase().then((cloud) => { const c = connect(cloud); window.hype?.join(cloud); return c; }).catch((e) => console.warn('Sign-in is not available:', e));
