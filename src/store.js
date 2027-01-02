'use strict';
/* Offline store for LightweightBaby.
   Everything is written to this device first (IndexedDB) and works without internet.
   When online, changes are exchanged with the owner's Firestore database.
   If two devices changed the same record, both changes are merged against the last version they shared. */
(() => {
const C = window.LWB_CONFIG || {}, AK = 'lwb-auth', KEY = 'users', COLS = ['sessions', 'days', 'kv'];
const get = k => { try { return JSON.parse(localStorage.getItem(k)) } catch { return null } };
const save = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch {} };
const copy = o => o == null ? null : JSON.parse(JSON.stringify(o));
const canon = o => JSON.stringify(o ?? null, (k, v) => v && typeof v == 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a < b ? -1 : 1)) : v);
const same = (a, b) => canon(a) === canon(b), isObj = o => o && typeof o == 'object' && !Array.isArray(o);

/* ---------- merging ---------- */
const keyOf = l => { for (const k of ['id', 'x']) if (l.length && l.every(x => isObj(x) && x[k] != null) && new Set(l.map(x => x[k])).size == l.length) return k };
function merge(base, mine, theirs) {
  if (same(mine, theirs) || same(theirs, base)) return copy(mine);
  if (same(mine, base)) return copy(theirs);
  if (mine == null) return copy(theirs);            // deleted here, changed there: keep the data
  if (theirs == null) return copy(mine);
  if (isObj(mine) && isObj(theirs)) {
    const b = isObj(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge(b[k], mine[k], theirs[k]);
      if (v != null || mine[k] === null || theirs[k] === null) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [], k = keyOf([...mine]) || keyOf([...theirs]);
    if (k && (!mine.length || keyOf(mine) == k) && (!theirs.length || keyOf(theirs) == k) && (!b.length || keyOf(b) == k)) {
      const f = (l, id) => l.find(x => x[k] == id), out = [];
      for (const x of mine) { const t = f(theirs, x[k]), o = f(b, x[k]); if (!t && o && same(o, x)) continue; out.push(t ? merge(o, x, t) : copy(x)) }
      theirs.forEach((t, i) => { if (f(mine, t[k])) return; const o = f(b, t[k]); if (o && same(o, t)) return;
        const p = i ? out.findIndex(x => x[k] == theirs[i - 1][k]) : -1; out.splice(i ? (p < 0 ? out.length : p + 1) : 0, 0, copy(t)) });
      return out;
    }
    if (b.length <= mine.length && b.length <= theirs.length && [...mine, ...theirs].every(isObj)) {
      const out = b.map((x, i) => merge(x, mine[i], theirs[i])), extra = theirs.slice(b.length);
      return [...out, ...copy(extra), ...copy(mine.slice(b.length)).filter(x => !extra.some(y => same(x, y)))];
    }
  }
  return copy(mine);
}

/* ---------- this device ---------- */
const M = new Map(), subs = {}; let idb, cursor = null, loaded = false;
const open = () => new Promise((ok, no) => { const r = indexedDB.open('lwb', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('meta') };
  r.onsuccess = () => { idb = r.result; idb.onclose = () => { idb = null }; idb.onversionchange = () => { idb.close(); idb = null }; ok(idb) }; r.onerror = () => no(r.error) });
async function tx(fn, mode = 'readwrite') {
  for (let n = 0; ; n++) try {
    if (!idb) await open();
    return await new Promise((ok, no) => { const t = idb.transaction(['docs', 'meta'], mode), out = fn(t.objectStore('docs'), t.objectStore('meta')); t.oncomplete = () => ok(out); t.onerror = t.onabort = () => no(t.error) });
  } catch (e) { idb = null; if (n) throw e }          // iOS can drop the connection while the app sleeps
}
async function load() {
  let k, v, c, u; await tx((d, m) => { k = d.getAllKeys(); v = d.getAll(); c = m.get('cursor'); u = m.get('uid') }, 'readonly');
  M.clear(); k.result.forEach((p, i) => M.set(p, v.result[i])); cursor = c.result || null; loaded = true; return u.result;
}
const wipe = async () => { M.clear(); cursor = null; await tx((d, m) => { d.clear(); m.clear() }); for (const k of ['lwb-warm', 'barline-pending', 'barline-rest']) save(k, null) };
const chan = window.BroadcastChannel ? new BroadcastChannel('lwb') : null;
if (chan) chan.onmessage = async () => { if (!loaded || !auth) return; await settle(); await load(); COLS.forEach(emit); label() };
function emit(c) { const f = subs[c]; if (!f || !cursor) return;
  f({ metadata: { fromCache: false }, docs: [...M].filter(([p, d]) => p.startsWith(c + '/') && d.v != null).map(([p, d]) => ({ id: p.slice(c.length + 1), data: () => d.v })) }) }
async function write(p, v) {
  const d = M.get(p) || { v: null, b: null, ut: null }, n = { ...d, v: copy(v), d: true };
  if (same(n.v, n.b)) n.d = false;
  await tx(s => { s.put(n, p) }); M.set(p, n); chan?.postMessage(1); label(); soon();
}
/* the app holds a change for half a second before writing it; other devices' changes wait for that */
const holding = () => (get('barline-pending') || []).length > 0;
async function settle() { for (let i = 0; holding() && i < 40; i++) await new Promise(r => setTimeout(r, 100)); if (holding()) throw Error('busy') }

/* ---------- sign-in ---------- */
let auth = get(AK), needIn = false;
async function post(url, body, token) {
  const c = new AbortController, t = setTimeout(() => c.abort(), 20000);
  try { const r = await fetch(url, { method: 'POST', signal: c.signal, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({})); if (!r.ok) { const x = (Array.isArray(j) ? j[0] : j).error || {}; throw Object.assign(Error(x.message || 'http ' + r.status), { status: r.status, code: x.status }) } return j } finally { clearTimeout(t) }
}
async function signIn(email, password) {
  const r = await post('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + C.apiKey, { email, password, returnSecureToken: true });
  const old = await load().catch(() => null); if (old && old != r.localId) await wipe();
  auth = { uid: r.localId, email: r.email, rt: r.refreshToken, id: r.idToken, exp: Date.now() + r.expiresIn * 1000 }; save(AK, auth); needIn = false;
  await tx((d, m) => { m.put(auth.uid, 'uid') });
}
async function token() {
  if (auth.exp - Date.now() > 90000) return auth.id;
  try { const r = await post('https://securetoken.googleapis.com/v1/token?key=' + C.apiKey, { grant_type: 'refresh_token', refresh_token: auth.rt });
    auth = { ...auth, rt: r.refresh_token, id: r.id_token, exp: Date.now() + r.expires_in * 1000 }; save(AK, auth); return auth.id;
  } catch (e) { if (e.status == 400 || e.status == 403) needIn = true; throw e }
}

/* ---------- exchange with Firestore ---------- */
const root = () => `projects/${C.projectId}/databases/(default)/documents`, api = m => `https://firestore.googleapis.com/v1/${root()}${m}`;
const did = p => p.replace('/', '~'), pid = n => n.split('/').pop().replace('~', '/');
let busy = false, again = false, err = null, timer, backoff = 0, fresh = false;   // fresh: this page has the newest log
/* look back a little for writes that landed out of order; once that has been checked, ask only for newer ones, so an idle app costs one read */
const BACK = C.overlap || 120000; let movedAt = 0, settled = null;
async function pull() {
  const from = cursor, began = Date.now(), exact = from && settled == from;
  let since = !from ? '1970-01-01T00:00:00Z' : exact ? from : new Date(Date.parse(from) - BACK).toISOString(), after = null;
  for (;;) {
    const q = { structuredQuery: { from: [{ collectionId: 'log' }], where: { fieldFilter: { field: { fieldPath: 't' }, op: exact ? 'GREATER_THAN' : 'GREATER_THAN_OR_EQUAL', value: { timestampValue: since } } },
      orderBy: [{ field: { fieldPath: 't' }, direction: 'ASCENDING' }, { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }], limit: 300, ...(after ? { startAt: { values: after, before: false } } : {}) } };
    const rows = (await post(api(`/${KEY}/${auth.uid}:runQuery`), q, await token())).filter(r => r.document).map(r => r.document);
    await settle();
    const put = new Map, ch = new Set; let cur = cursor;
    for (const r of rows) { const p = pid(r.name), d = M.get(p), t = r.fields.t.timestampValue; if (!cur || Date.parse(t) > Date.parse(cur)) cur = t;
      if (d?.ut == r.updateTime) continue;
      const theirs = JSON.parse(r.fields.j.stringValue), v = d?.d ? merge(d.b, d.v, theirs) : theirs, n = { v, b: theirs, ut: r.updateTime, d: !same(v, theirs) };
      if (!same(d?.v, v)) ch.add(p.split('/')[0]); put.set(p, n) }
    const first = !cursor, more = rows.length == 300; if (!more && !cur) cur = '1970-01-01T00:00:00Z';
    for (const [p, n] of put) M.set(p, n);                 // no waiting between the merge and this line
    if (!more || !first) cursor = cur;
    const cu = cursor; await tx((s, m) => { for (const [p, n] of put) s.put(n, p); if (cu) m.put(cu, 'cursor') });
    if (put.size) chan?.postMessage(1);
    if (!more) { if (cursor != from) movedAt = Date.now(); else if (began - movedAt > BACK) settled = cursor; (first ? COLS : [...ch]).forEach(emit); return }
    if (!first) ch.forEach(emit);
    const l = rows.at(-1); after = [{ timestampValue: l.fields.t.timestampValue }, { referenceValue: l.name }];
  }
}
async function push() {
  for (;;) {
    const list = [...M].filter(([, d]) => d.d).slice(0, 100); if (!list.length) return true;
    const writes = list.map(([p, d]) => ({ update: { name: `${root()}/${KEY}/${auth.uid}/log/${did(p)}`, fields: { j: { stringValue: JSON.stringify(d.v ?? null) } } },
      updateTransforms: [{ fieldPath: 't', setToServerValue: 'REQUEST_TIME' }], currentDocument: d.ut ? { updateTime: d.ut } : { exists: false } }));
    const sent = list.map(([, d]) => d.v); let r;
    try { r = await post(api(':commit'), { writes }, await token()) } catch (e) { if (e.code == 'FAILED_PRECONDITION' || e.code == 'ALREADY_EXISTS' || e.code == 'ABORTED') return false; throw e }
    const put = list.map(([p], i) => { const now = M.get(p), n = { ...now, b: sent[i], ut: r.writeResults[i].updateTime, d: !same(now.v, sent[i]) }; M.set(p, n); return [p, n] });
    await tx(s => { for (const [p, n] of put) s.put(n, p) }); label();
  }
}
async function sync() {
  if (!auth || !loaded || needIn) return label();
  if (busy) { again = true; return }
  if (navigator.onLine === false) { err = 'offline'; return label() }
  busy = true;
  try { let ok = false; for (let i = 0; i < 6 && !ok; i++) { await pull(); ok = await push() } if (!ok) throw Error('conflict'); err = null; backoff = 0; fresh = true }
  catch (e) { err = e.message == 'busy' ? null : e.status ? 'server' : 'offline'; if (e.status) console.warn('sync', e.status, e.message); backoff = Math.min((backoff || 4000) * 2, 60000); clearTimeout(timer); timer = setTimeout(sync, backoff) }
  busy = false; label(); if (again) { again = false; soon() }
}
const soon = () => { clearTimeout(timer); timer = setTimeout(sync, 400) };

/* ---------- what the app sees ---------- */
const waiting = () => [...M.values()].filter(d => d.d).length + (get('barline-pending') || []).filter(([p]) => !M.get(p)?.d).length;
function status() { const n = waiting(), c = n == 1 ? '1 change' : n + ' changes';
  if (needIn) return { t: `Sign in again to sync. ${n ? c + ' saved on this device' : 'Your log is saved on this device'}`, s: 'in' };
  if (n) return { t: err || navigator.onLine === false ? `Not synced yet: ${c} saved on this device` : 'Syncing…', s: err || navigator.onLine === false ? 'wait' : 'go' };
  return { t: err || navigator.onLine === false ? 'All synced. You’re offline' : 'All synced', s: 'ok' } }
function label() { const s = status(); document.querySelectorAll('[data-sync]').forEach(e => { const v = e.dataset.sync == 'all' || s.s == 'wait' || s.s == 'in' ? s.t : ''; if (e.textContent != v) e.textContent = v; e.dataset.s = s.s }) }
const db = { collection: c => ({ onSnapshot(f) { subs[c] = f; emit(c) } }), doc: p => ({ set: v => write(p, v), delete: () => write(p, null) }) };
let boot; const start = () => boot ??= (async () => { if (!auth) return null; const u = await load(); if (u && u != auth.uid) await wipe(); navigator.storage?.persist?.(); soon(); return db })();
const downloads = { async save({ filename, data }) {
  const f = new File([data], filename, { type: filename.endsWith('json') ? 'application/json' : 'text/csv' });
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }) } catch (e) { if (e.name != 'AbortError') throw e } return }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000) } };
window.claude = { use: async n => n == 'db' ? start() : n == 'downloads' ? downloads : null };

const WHY = { INVALID_LOGIN_CREDENTIALS: 'That email or password isn’t right.', EMAIL_NOT_FOUND: 'That email or password isn’t right.', INVALID_PASSWORD: 'That email or password isn’t right.', INVALID_EMAIL: 'Check the email address.', USER_DISABLED: 'This account is turned off in Firebase.' };
function login(el) {
  el.innerHTML = `<form class="login"><img src="logo/icon.webp" alt=""><h1>LightweightBaby</h1><p class="dim">Sign in once on this device. After that it works without internet.</p>
<label>Email<input name="email" type="email" autocomplete="username" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="go full">Sign in</button><p class="err" role="alert"></p></form>`;
  const f = el.querySelector('form'), e = f.querySelector('.err'), b = f.querySelector('button'); if (auth?.email) f.email.value = auth.email;
  f.onsubmit = async ev => { ev.preventDefault(); b.disabled = true; e.textContent = ''; b.textContent = 'Signing in…';
    try { await signIn(f.email.value.trim(), f.password.value); location.reload() }
    catch (x) { b.disabled = false; b.textContent = 'Sign in'; e.textContent = !C.apiKey ? 'The app isn’t connected to its database yet.' : WHY[x.message?.split(' ')[0]] || (/TOO_MANY/.test(x.message) ? 'Too many tries. Wait a few minutes.' : x.status ? 'Sign-in didn’t work. Try again.' : 'You need internet to sign in.') } };
}
async function signOut() { const n = waiting(); if (!confirm(n ? `${n} changes are not synced yet and would be lost. Sign out anyway?` : 'Sign out on this device? Your log stays in your account.')) return; auth = null; save(AK, null); await wipe(); chan?.postMessage(1); location.reload() }
/* exercise numbers never change: the ones here stay, the file only adds what is missing and still free */
const addNos = (here, file) => { const l = here.list || [], has = new Set(l.flatMap(x => [x.id, x.n])); return { ...here, list: [...l, ...(file.list || []).filter(x => !has.has(x.id) && !has.has(x.n))] } };
/* a backup file from either version of the app; anything already here and not in the file stays */
function restore() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try {
  const d = JSON.parse(await i.files[0].text()); if (!isObj(d.sessions) || !isObj(d.days) || !isObj(d.kv)) throw 0;
  const old = d.kv.archive?.days || {}, all = COLS.flatMap(c => Object.entries(d[c]).filter(([k, v]) => /^[\w.:-]{1,200}$/.test(k) && isObj(v) && !(c == 'days' && same(old[k], v))).map(([k, v]) => [c + '/' + k, v]));
  if (!confirm(`Restore ${Object.keys(d.sessions).length} workouts and ${Object.keys(d.days).length} days from this file? Where both have the same entry, the file wins.`)) return;
  await settle(); const put = all.map(([p, v]) => { const o = M.get(p) || { b: null, ut: null }; if (p == 'kv/numbers' && o.v) v = addNos(o.v, v); const n = { ...o, v }; n.d = !same(v, o.b); return [p, n] });
  await tx(s => { for (const [p, n] of put) s.put(n, p) }); for (const [p, n] of put) M.set(p, n); COLS.forEach(emit); chan?.postMessage(1); label(); soon(); LWB.toast?.('Your log is restored');
} catch { alert('That file isn’t a LightweightBaby backup.') } }; i.click() }

window.LWB = { login, signOut, restore, sync, status, label, merge, get email() { return auth?.email }, get needIn() { return needIn }, get fresh() { return fresh } };
addEventListener('online', () => { backoff = 0; sync() }); addEventListener('offline', () => { err = 'offline'; label() });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync() });
setInterval(() => { if (!document.hidden && !err) sync() }, 30000);
new MutationObserver(label).observe(document.getElementById('app'), { childList: true });

/* ---------- offline copy of the app itself, and updates ---------- */
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(r => {
  let had = !!navigator.serviceWorker.controller; const idle = () => document.hidden && !holding() && !get('barline-rest'), swap = () => { if (r.waiting && idle()) r.waiting.postMessage('go') };
  document.addEventListener('visibilitychange', () => { document.hidden ? swap() : r.update().catch(() => {}) });
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && document.hidden) location.reload(); had = true });
}).catch(() => {});
})();
