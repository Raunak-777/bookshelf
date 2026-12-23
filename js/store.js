// Where the shelf lives.
// With a Google client ID in config.js: your Google Drive (a "My Bookshelf" folder with your PDFs,
// covers and one data file, bookshelf-data.json). A copy is kept in this browser so the shelf opens
// instantly and works offline; changes sync to Drive in the background.
// Without a client ID: this browser only (IndexedDB).
import { CONFIG } from './config.js';
import { mergeMarks } from './marks.js?v=5';

const DATA_NAME = 'bookshelf-data.json';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3';

const CLIENT_ID = globalThis.__BOOKSHELF_TEST_CLIENT_ID__ || CONFIG.googleClientId; // the test hook is for dev/drive-test.html
export const mode = CLIENT_ID ? 'drive' : 'local';

/* ---------- a tiny IndexedDB wrapper ---------- */
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open('bookshelf', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('files') };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function idb(store, op, ...a) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, op.startsWith('get') ? 'readonly' : 'readwrite'), q = t.objectStore(store)[op](...a);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
  });
}
const kvGet = k => idb('kv', 'get', k).catch(() => undefined);
const kvSet = (k, v) => idb('kv', 'put', v, k).catch(() => {});

/* ---------- status, for the little sync indicator ---------- */
let statusFn = () => {}, changeFn = () => {};
let status = mode === 'drive' ? 'signin' : 'local';
const setStatus = s => { if (s !== status) { status = s; statusFn(s) } };
export function onStatus(fn) { statusFn = fn; fn(status) }
export function onRemoteChange(fn) { changeFn = fn }
export const getStatus = () => status;

/* ---------- the shelf document and merging ---------- */
// doc = { v:1, books:[book...], removed:{id:time} }
// every book carries t:{m,p,h}: when its details (m), page (p) and highlights (h) last changed
const now = () => Date.now();
const GROUPS = { p: ['page', 'y'], h: ['hl', 'hd'] };
const pick = (b, keys) => keys.map(k => JSON.stringify(b[k] ?? null)).join('|');
const metaOf = b => { const { t, page, y, hl, hd, rt, ...rest } = b; return JSON.stringify(Object.keys(rest).sort().map(k => [k, rest[k]])) };

let doc = { v: 1, books: [], removed: {} };
let snap = new Map(); // id -> {m,p,h} strings as last saved, to see what changed

function snapshot() {
  snap = new Map(doc.books.map(b => [b.id, { m: metaOf(b), p: pick(b, GROUPS.p), h: pick(b, GROUPS.h) }]));
}

function stamp(books) {
  const t = now(), ids = new Set();
  for (const b of books) {
    ids.add(b.id);
    b.t = { m: 0, p: 0, h: 0, ...(b.t || {}) };
    const s = snap.get(b.id);
    if (!s) { if (doc.removed[b.id]) b.t.m = Math.max(t, doc.removed[b.id] + 1); // put back after being deleted: newer than the deletion, so it stays
      b.t.m = b.t.m || t; b.t.p = b.t.p || t; b.t.h = b.t.h || t; continue }
    if (s.m !== metaOf(b)) b.t.m = t;
    if (s.p !== pick(b, GROUPS.p)) b.t.p = t;
    if (s.h !== pick(b, GROUPS.h)) b.t.h = t;
  }
  const removed = { ...doc.removed };
  for (const id of snap.keys()) if (!ids.has(id)) removed[id] = t;
  for (const id of ids) delete removed[id];
  return { v: 1, books, removed };
}

export function _merge(a, b) { return merge(a, b) }
function merge(a, b) {
  if (!b) return a;
  if (!a) return b;
  const removed = { ...a.removed };
  for (const [id, t] of Object.entries(b.removed || {})) removed[id] = Math.max(removed[id] || 0, t);
  const order = [], byId = new Map();
  const add = x => { if (!byId.has(x.id)) order.push(x.id); const y = byId.get(x.id); byId.set(x.id, y ? mergeBook(y, x) : x) };
  a.books.forEach(add); b.books.forEach(add);
  const books = [];
  for (const id of order) {
    const x = byId.get(id), last = Math.max(x.t?.m || 0, x.t?.p || 0, x.t?.h || 0);
    if (removed[id] && removed[id] >= last) continue;
    delete removed[id];
    books.push(x);
  }
  return { v: 1, books, removed };
}
function mergeBook(x, y) {
  const tx = x.t || {}, ty = y.t || {};
  const base = (ty.m || 0) > (tx.m || 0) ? { ...y } : { ...x };
  base.t = { m: Math.max(tx.m || 0, ty.m || 0) };
  for (const [g, keys] of Object.entries(GROUPS)) {
    const src = (ty[g] || 0) > (tx[g] || 0) ? y : x;
    keys.forEach(k => base[k] = src[k]);
    base.t[g] = Math.max(tx[g] || 0, ty[g] || 0);
  }
  // highlights made on two devices are both kept, whichever was saved last
  const k = mergeMarks(x, y); base.hl = k.hl; if (Object.keys(k.hd).length) base.hd = k.hd; else delete base.hd;
  const rt = mergeTime(x.rt, y.rt); if (rt) base.rt = rt;
  return base;
}
// equal whatever order the fields or books are in, so two devices don't keep re-saving the same shelf
const canon = v => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, canon(v[k])])) : v;
const byId = v => JSON.stringify(canon(Array.isArray(v) ? [...v].sort((a, b) => a.id < b.id ? -1 : 1) : { ...v, books: byId(v.books) }));
const same = (a, b) => byId(a) === byId(b);
// reading time: rt = { device: { day: [seconds, pages, seconds on those pages] } }. Each device only ever adds to its own
// numbers, so the larger one is the newer one, and devices sit side by side.
export function mergeTime(a, b) {
  if (!a || !b) return a || b;
  const out = {};
  for (const d of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = a[d] || {}, y = b[d] || {}; out[d] = {};
    for (const k of [...new Set([...Object.keys(x), ...Object.keys(y)])].sort()) out[d][k] = [0, 1, 2].map(i => Math.max(x[k]?.[i] || 0, y[k]?.[i] || 0));
  }
  return out;
}

/* ---------- Google sign-in (Google Identity Services, token flow) ---------- */
let token = null, tokenExp = 0, tokenClient = null, pendingToken = null;
function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.onload = res; s.onerror = () => rej(new Error('Could not load Google sign-in'));
    document.head.append(s);
  });
}
async function initGis() {
  await loadGis();
  if (tokenClient) return;
  tokenClient = google.accounts.oauth2.initTokenClient({
    client_id: CLIENT_ID,
    scope: SCOPE,
    callback: r => {
      const p = pendingToken; pendingToken = null;
      if (r.error || !r.access_token) { p?.rej(new Error(r.error || 'sign-in failed')); return }
      if (!google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) { p?.rej(new Error('Drive access was not allowed')); return }
      token = r.access_token; tokenExp = now() + (r.expires_in - 60) * 1000;
      try { localStorage.setItem('bk-token', JSON.stringify({ token, tokenExp })); localStorage.setItem('bk-consented', '1') } catch (e) {}
      p?.res(token);
    },
    error_callback: e => { const p = pendingToken; pendingToken = null; p?.rej(new Error(e?.type || 'sign-in closed')) },
  });
}
// must be called from a click or tap: Google opens a small window
function requestToken() {
  return new Promise((res, rej) => {
    pendingToken = { res, rej };
    let consented = false; try { consented = !!localStorage.getItem('bk-consented') } catch (e) {}
    tokenClient.requestAccessToken({ prompt: consented ? '' : 'consent' });
  });
}
const tokenValid = () => token && now() < tokenExp;

class AuthError extends Error {}
async function api(url, opt = {}, retry = true) {
  if (!tokenValid()) { setStatus('signin'); throw new AuthError('signed out') }
  const r = await fetch(url, { ...opt, headers: { ...(opt.headers || {}), Authorization: 'Bearer ' + token } });
  if (r.status === 401) { token = null; setStatus('signin'); throw new AuthError('token expired') }
  if ((r.status === 429 || r.status >= 500) && retry) { await new Promise(s => setTimeout(s, 1500)); return api(url, opt, false) }
  if (!r.ok) throw new Error('Drive error ' + r.status + ': ' + (await r.text()).slice(0, 200));
  return r;
}
const q = s => encodeURIComponent(s);

let folderId = null, dataId = null, dataVersion = null;
async function findOrCreateFolder() {
  if (folderId) return folderId;
  const cached = await kvGet('folderId');
  const name = CONFIG.driveFolder.replace(/'/g, "\\'");
  const r = await api(`${API}/files?q=${q(`name='${name}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}&fields=files(id)&spaces=drive`);
  const f = (await r.json()).files || [];
  folderId = f.find(x => x.id === cached)?.id || f[0]?.id;
  if (!folderId) {
    const c = await api(`${API}/files?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: CONFIG.driveFolder, mimeType: 'application/vnd.google-apps.folder' }) });
    folderId = (await c.json()).id;
  }
  kvSet('folderId', folderId);
  return folderId;
}
async function findData() {
  const r = await api(`${API}/files?q=${q(`name='${DATA_NAME}' and '${folderId}' in parents and trashed=false`)}&fields=files(id,version)&orderBy=modifiedTime desc`);
  const f = ((await r.json()).files || [])[0];
  if (f) { dataId = f.id; return f.version }
  return null;
}
async function pullRemote() {
  if (!dataId) await findData();
  if (!dataId) return null;
  const m = await (await api(`${API}/files/${dataId}?fields=version`)).json();
  const r = await api(`${API}/files/${dataId}?alt=media`);
  let j = null; try { j = await r.json() } catch (e) {}
  dataVersion = m.version;
  return j && Array.isArray(j.books) ? { v: 1, books: j.books, removed: j.removed || {} } : null;
}
async function remoteVersion() {
  if (!dataId) { await findData(); if (!dataId) return null }
  return (await (await api(`${API}/files/${dataId}?fields=version`)).json()).version;
}
async function pushRemote(d) {
  const body = JSON.stringify(d);
  if (!dataId) {
    const meta = { name: DATA_NAME, parents: [folderId], mimeType: 'application/json' };
    const b = 'bk' + Math.random().toString(36).slice(2);
    const multipart = `--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${b}--`;
    const r = await api(`${UPLOAD}/files?uploadType=multipart&fields=id,version`, { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body: multipart });
    const j = await r.json(); dataId = j.id; dataVersion = j.version;
  } else {
    const r = await api(`${UPLOAD}/files/${dataId}?uploadType=media&fields=version`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
    dataVersion = (await r.json()).version;
  }
}

/* ---------- syncing ---------- */
let dirty = false, pushT = 0, syncing = null, ready = false, saveGen = 0, failures = 0;

async function sync() {
  if (mode !== 'drive' || !ready) return;
  if (syncing) return syncing;
  syncing = (async () => {
    try {
      setStatus('saving');
      await findOrCreateFolder();
      const v = await remoteVersion();
      let needPush = dirty || !dataId;
      if (v && v !== dataVersion) {
        const remote = await pullRemote();
        const merged = merge(doc, remote);
        // someone else's change: hand it to the app straight away (before any other await),
        // so the app never saves an out-of-date list over it
        if (!same(merged.books, doc.books)) { doc = merged; snapshot(); changeFn(doc.books) } else doc = merged;
        if (!remote || !same(doc, remote)) needPush = true;
      }
      if (needPush) {
        const gen = saveGen;
        await pushRemote(doc);
        if (gen === saveGen) dirty = false; // a save that came in during the upload goes next time
      }
      await kvSet('doc', doc); await kvSet('dirty', dirty); await kvSet('dataVersion', dataVersion);
      failures = 0;
      setStatus(dirty ? 'saving' : 'saved');
    } catch (e) {
      if (!(e instanceof AuthError)) { console.warn(e); failures++; setStatus(navigator.onLine ? 'error' : 'offline') }
    } finally { syncing = null }
    if (dirty && status !== 'signin') schedule(failures ? Math.min(60000, 5000 * failures) : 1500);
  })();
  return syncing;
}
function schedule(ms) { clearTimeout(pushT); pushT = setTimeout(sync, ms) }

// two tabs open at once: each hears the other's changes, so neither saves over them
const tabs = globalThis.BroadcastChannel && globalThis.document ? new BroadcastChannel('bookshelf') : null;
if (tabs) tabs.onmessage = e => {
  if (!Array.isArray(e.data?.books)) return; const merged = merge(doc, e.data);
  if (!same(merged.books, doc.books)) { doc = merged; snapshot(); kvSet('doc', doc); changeFn(doc.books) } else doc = merged;
};

/* ---------- public API ---------- */

// Opens the shelf. Returns the books saved on this device (shown at once);
// the Drive copy arrives later through onRemoteChange.
export async function start() {
  const d = await kvGet('doc');
  if (d && Array.isArray(d.books)) doc = { v: 1, books: d.books, removed: d.removed || {} };
  dirty = !!(await kvGet('dirty'));
  dataVersion = (await kvGet('dataVersion')) || null;
  snapshot();
  if (mode === 'drive') {
    try { const t = JSON.parse(localStorage.getItem('bk-token') || 'null'); if (t && t.tokenExp > now()) { token = t.token; tokenExp = t.tokenExp } } catch (e) {}
    initGis().catch(e => { console.warn(e); setStatus('error') });
    if (tokenValid()) { ready = true; connect() } else setStatus('signin');
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sync(); else if (dirty) sync() });
    addEventListener('online', () => sync());
    setInterval(() => { if (document.visibilityState === 'visible') sync() }, 60000);
  }
  return { books: doc.books, hadData: !!d };
}

async function connect() {
  ready = true;
  setStatus('saving');
  try {
    await findOrCreateFolder();
    const remote = await pullRemote();
    const merged = merge(doc, remote);
    const changed = !same(merged.books, doc.books);
    doc = merged;
    if (changed) { snapshot(); changeFn(doc.books) } // before any await: see sync()
    if (!remote || !same(merged, remote)) { dirty = true; saveGen++ }
    await kvSet('doc', doc);
    await sync();
  } catch (e) {
    if (!(e instanceof AuthError)) { console.warn(e); setStatus('error') }
  }
}

// call from a click: signs in, or renews an expired sign-in
export async function signIn() {
  if (mode !== 'drive') return;
  await initGis();
  await requestToken();
  await connect();
}
// call on ordinary clicks: quietly renews the sign-in a little before it runs out
export function gesture() {
  if (mode !== 'drive' || !tokenClient || pendingToken) return;
  if (token && tokenExp - now() < 8 * 60000) requestToken().catch(() => {});
}
// signs out and, when everything has reached Drive, removes the shelf and cached PDFs from this device.
// Returns false (and keeps them) when there are changes that haven't synced yet.
export async function signOut() {
  if (mode !== 'drive') return true;
  if (dirty && tokenValid()) await sync();
  const clean = !dirty;
  try { if (token) google.accounts.oauth2.revoke(token, () => {}) } catch (e) {}
  token = null; tokenExp = 0; ready = false;
  try { localStorage.removeItem('bk-token'); localStorage.removeItem('bk-consented'); if (clean) localStorage.removeItem('bk-was') } catch (e) {}
  if (clean) { await idb('kv', 'clear').catch(() => {}); await idb('files', 'clear').catch(() => {}) }
  setStatus('signin');
  return clean;
}
export const signedIn = () => mode === 'local' || tokenValid();

// save the whole shelf; only what changed is marked newer, so devices merge cleanly
export function saveBooks(books) {
  doc = stamp(books.map(b => ({ ...b })));
  // keep the app's objects in step with the timestamps
  books.forEach((b, i) => b.t = doc.books[i].t);
  snapshot();
  kvSet('doc', doc); tabs?.postMessage(doc);
  if (mode === 'drive') { dirty = true; saveGen++; kvSet('dirty', true); if (status !== 'signin') { setStatus('saving'); schedule(1200) } }
}
export function flush() { if (mode === 'drive' && dirty) { clearTimeout(pushT); return sync() } }

// files: PDFs and cover images. Returns an id to keep on the book.
export async function putFile(blob, { name = 'file', onProgress } = {}) {
  let id;
  if (mode === 'local') id = 'loc_' + crypto.getRandomValues(new Uint32Array(3)).join('').slice(0, 24);
  else {
    if (!tokenValid()) { setStatus('signin'); throw new Error('Please sign in to Google again, then retry.') }
    await findOrCreateFolder();
    const start = await api(`${UPLOAD}/files?uploadType=resumable&fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': blob.type || 'application/octet-stream', 'X-Upload-Content-Length': String(blob.size) },
      body: JSON.stringify({ name, parents: [folderId], mimeType: blob.type || 'application/octet-stream' }),
    });
    const loc = start.headers.get('Location');
    if (!loc) throw new Error('Drive did not accept the upload.');
    id = await new Promise((res, rej) => {
      const x = new XMLHttpRequest();
      x.open('PUT', loc);
      x.setRequestHeader('Content-Type', blob.type || 'application/octet-stream');
      x.upload.onprogress = e => e.lengthComputable && onProgress?.(e.loaded / e.total);
      x.onload = () => { try { if (x.status >= 200 && x.status < 300) res(JSON.parse(x.responseText).id); else rej(new Error('Upload failed (' + x.status + ')')) } catch (e) { rej(e) } };
      x.onerror = () => rej(new Error('Upload failed. Check your connection.'));
      x.send(blob);
    });
  }
  await idb('files', 'put', blob, id).catch(() => {});
  return id;
}
// a file as a Blob: from this browser's cache, or downloaded from Drive (then cached)
const inflight = new Map();
export function getFile(id) {
  if (inflight.has(id)) return inflight.get(id);
  const p = (async () => {
    const hit = await idb('files', 'get', id).catch(() => null);
    if (hit) return hit;
    if (mode === 'local') throw new Error('This file is not in this browser.');
    const r = await api(`${API}/files/${id}?alt=media`);
    const blob = await r.blob();
    idb('files', 'put', blob, id).catch(() => {});
    return blob;
  })();
  inflight.set(id, p);
  p.finally(() => inflight.delete(id));
  return p;
}
// how big a file is in Drive, without downloading it
export async function fileSize(id) { return +(await (await api(`${API}/files/${id}?fields=size`)).json()).size }

/* ---------- opening a book a piece at a time ---------- */
export const KEEP = 150e6; // books up to this size are also kept on this device
const PIECE = 4e6, pause = ms => new Promise(r => setTimeout(r, ms)), sources = new Map();
const fromBlob = blob => ({ size: blob.size, kept: true, read: async (b, e) => new Uint8Array(await blob.slice(b, e).arrayBuffer()) });
// { size, kept, read(from, to) }. A book that isn't on this device opens straight from Drive, fetching the pages
// you look at, while the rest is saved here in the background.
export async function openSource(id) {
  const hit = await idb('files', 'get', id).catch(() => null);
  if (hit) return fromBlob(hit);
  if (mode === 'local') throw new Error('This file is not in this browser.');
  if (sources.has(id)) return sources.get(id);
  const size = await fileSize(id);
  if (!(size > PIECE)) return fromBlob(await getFile(id));
  const url = `${API}/files/${id}?alt=media`, parts = []; let whole = null, wait = null;
  const part = async (b, e) => {
    for (let tries = 0; ;) {
      if (whole) return whole.slice(b, e);
      try {
        const r = await api(url, { headers: { Range: `bytes=${b}-${e - 1}` } }), got = await r.blob();
        if (got.size === e - b) return got;
        if (got.size === size) { whole = got; continue } // the range was ignored: the whole file came back
        throw new Error('part of the file is missing');
      } catch (x) {
        if (x instanceof AuthError) { while (!tokenValid()) await pause(1000) } // carries on once signed in again
        else if (++tries > 4) throw x; else await pause(1000 * tries);
      }
    }
  };
  const src = { size, kept: false, async read(b, e) {
    const from = Math.floor(b / PIECE), to = Math.floor((e - 1) / PIECE), have = []; for (let i = from; i <= to; i++) have.push(parts[i]);
    const blob = whole ? whole.slice(b, e) : have.every(Boolean) ? new Blob(have).slice(b - from * PIECE, e - from * PIECE) : await part(b, e);
    return new Uint8Array(await blob.arrayBuffer());
  },
  // saves the whole book here; resolves when it's done
  keep(onProgress) { return wait ??= (async () => {
    for (let b = 0, i = 0; b < size && !whole; b += PIECE, i++) { parts[i] = await part(b, Math.min(b + PIECE, size)); src.done = Math.min(1, (b + PIECE) / size); src.onProgress?.(src.done) }
    whole ??= new Blob(parts, { type: 'application/pdf' }); parts.length = 0;
    await idb('files', 'put', whole, id); src.kept = true; sources.delete(id); keptFn(id);
  })().catch(e => { wait = null; sources.delete(id); throw e }) } };
  sources.set(id, src); return src;
}
let keptFn = () => {}; export function onKept(fn) { keptFn = fn }
export async function keptFiles() { return new Set(await idb('files', 'getAllKeys').catch(() => [])) }
export const dropFile = id => idb('files', 'delete', id).catch(() => {});

// small things kept on this device only, such as a picture of the page you're on
export const cacheGet = kvGet, cacheSet = kvSet, cacheDel = k => idb('kv', 'delete', k).catch(() => {}), cacheKeys = () => idb('kv', 'getAllKeys').catch(() => []);
export async function hasFile(id) { return !!(await idb('files', 'get', id).catch(() => null)) }
// moves a file to the Drive bin (recoverable there for 30 days) and drops the cached copy
export async function trashFile(id) {
  idb('files', 'delete', id).catch(() => {});
  if (mode === 'drive' && tokenValid() && !id.startsWith('loc_'))
    await api(`${API}/files/${id}?fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ trashed: true }) }).catch(() => {});
}
