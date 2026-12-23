// Finding words inside the books kept on this device. Each book's words are read once and stored here (never sent anywhere).
import * as lib from './store.js?v=6';

const mem = new Map(), marks = new Map(), known = new Set(); // by pdf id: words (only once you search), highlights found inside the PDF, and which books have been read
const plain = s => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-');
export const has = id => known.has(id);
export const marksIn = id => marks.get(id) || [];
export const ready = books => books.every(b => !known.has(b.pdf) || mem.has(b.pdf));
export async function put(id, d) {
  known.add(id); marks.set(id, d.marks); if (blank(d.pages)) markScan(id); if (mem.size) mem.set(id, { pages: d.pages, low: d.pages.map(plain) });
  await lib.cacheSet('marks:' + id, d.marks); await lib.cacheSet('text:' + id, { pages: d.pages });
}
let loading = Promise.resolve();
const queue = fn => loading = loading.then(fn).catch(() => 0);
// which books have been read, and their highlights: small, so it's done when the page opens
export const load = ids => queue(async () => {
  const saved = new Set(await lib.cacheKeys()); let n = 0; for (const id of ids) if (saved.has('scan:' + id)) scans.add(id);
  for (const id of ids) if (!known.has(id) && saved.has('text:' + id)) { marks.set(id, await lib.cacheGet('marks:' + id) || []); known.add(id); n++ }
  return n;
});
export const loadText = ids => queue(async () => { for (const id of ids) if (known.has(id) && !mem.has(id)) { const d = await lib.cacheGet('text:' + id), pages = d?.pages || []; mem.set(id, { pages, low: pages.map(plain) }) } });
// A book whose pages are pictures has no words to find.
const scans = new Set(), blank = pages => pages.length > 0 && pages.reduce((n, p) => n + p.length, 0) / pages.length < 12;
export const isScan = id => scans.has(id);
export function markScan(id) { if (scans.has(id)) return; scans.add(id); lib.cacheSet('scan:' + id, 1) }

const front = (d, i) => i < Math.max(4, d.low.length * .035) || /\b(copyright|all rights reserved|isbn)\b/.test(d.low[i]); // title page, contents and so on
const snip = (d, i, p, n) => { const s = d.pages[i], a = Math.max(0, p - 70), z = Math.min(s.length, p + n + 110); return { page: i + 1, before: (a ? '…' : '') + s.slice(a, p).replace(a ? /^\S*\s/ : /^/, ''), match: s.slice(p, p + n), after: s.slice(p + n, z).replace(z < s.length ? /\s\S*$/ : /$/, '') + (z < s.length ? '…' : '') } };
// Every page with the phrase, best first: { b, total, pages, hits(n) }. If no page has the exact phrase, loose = pages
// that have all the words, in any order.
export function find(books, query) {
  const q = plain(query.trim().replace(/\s+/g, ' ')); if (q.length < 3) return { loose: false, list: [] };
  const run = test => books.flatMap(b => {
    const d = mem.get(b.pdf); if (!d) return []; const on = []; let total = 0;
    d.low.forEach((t, i) => { const r = test(t); if (r) { total += r.n; on.push({ i, ...r }) } }); if (!on.length) return [];
    const best = [...on].sort((x, y) => front(d, x.i) - front(d, y.i) || (x.p < 40) - (y.p < 40) || y.n - x.n || x.i - y.i);
    return [{ b, total, pages: on.length, hits: n => (n >= on.length ? on : best.slice(0, n).sort((x, y) => x.i - y.i)).map(x => snip(d, x.i, x.p, x.len)) }];
  }).sort((x, y) => y.total - x.total);
  const list = run(t => { let n = 0, p = t.indexOf(q), first = p; while (p >= 0) { n++; if (first < 40 && p >= 40) first = p; p = t.indexOf(q, p + q.length) } // the start of a page is often just its heading
    return n && { n, p: first, len: q.length } });
  const parts = q.split(' ').filter(w => w.length > 2); if (list.length || parts.length < 2) return { loose: false, list };
  return { loose: true, list: run(t => { if (!parts.every(w => t.includes(w))) return 0; const w = parts.reduce((a, b) => b.length > a.length ? b : a); let at = t.indexOf(w), near = 1e9; for (let p = at; p >= 0; p = t.indexOf(w, p + 1)) { const far = Math.max(...parts.map(x => { const a = t.lastIndexOf(x, p), b = t.indexOf(x, p); return Math.min(a < 0 ? 1e9 : p - a, b < 0 ? 1e9 : b - p) })); if (far < near) { near = far; at = p } } return { n: 1, p: at, len: w.length } }), parts };
}
