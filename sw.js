// Lets the site open without a connection. It keeps copies of the site's own files only: your books and shelf
// are stored by js/store.js, and requests to Google never pass through here.
const SITE = 'site-1', VIEWER = 'viewer-6.5.438'; // change VIEWER when viewer/ is updated
const CORE = ['./', 'manifest.webmanifest', 'viewer/web/viewer.html', 'viewer/web/viewer.css', 'viewer/web/viewer.mjs', 'viewer/build/pdf.mjs', 'viewer/build/pdf.worker.mjs', 'viewer/web/locale/locale.json'];
const isViewer = url => url.pathname.includes('/viewer/');

self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(Promise.all(CORE.map(async p => { const u = new URL(p, self.registration.scope), c = await caches.open(isViewer(u) ? VIEWER : SITE); if (!(await c.match(u))) await c.add(u) })).catch(() => {})) });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k !== SITE && k !== VIEWER).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(self.registration.scope)) return;
  e.respondWith(isViewer(url) ? kept(e.request) : latest(e.request, url));
});
// the files the page had already loaded before this worker was running
self.addEventListener('message', e => { if (e.data?.keep) e.waitUntil(Promise.all(e.data.keep.map(async h => {
  const u = new URL(h, self.registration.scope); if (u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const c = await caches.open(isViewer(u) ? VIEWER : SITE); if (!(await c.match(u))) await c.add(u);
}).map(p => p.catch(() => {})))) });
// the PDF viewer never changes between its own versions, so its copy is used at once
async function kept(req) {
  const c = await caches.open(VIEWER), hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit;
  const r = await fetch(req); if (r.ok) c.put(req, r.clone()); return r;
}
// everything else comes from the network whenever there is one, so an update is never held back
async function latest(req, url) {
  const c = await caches.open(SITE);
  try {
    const r = await fetch(req.mode === 'navigate' ? req.url : req, { cache: 'no-cache' });
    if (r.ok) { await c.put(req, r.clone()); if (url.searchParams.has('v')) for (const k of await c.keys()) if (new URL(k.url).pathname === url.pathname && k.url !== req.url) c.delete(k) }
    return r;
  } catch (x) { const hit = await c.match(req) || (req.mode === 'navigate' && await c.match(self.registration.scope)); if (hit) return hit; throw x }
}
