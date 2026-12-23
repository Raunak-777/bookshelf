// The home page: the book you're in at the top, the rest in piles below.
import * as lib from './store.js?v=9';
import { openReader as openPdf, readerOpen, readerBook, closeReader as closePdf, flushReader, offerPage, findInBook, readerBack } from './reader.js?v=9';
import { applyMarks, refit, mergeMarks, textUnder, uid } from './marks.js?v=9';
import { openDoc, picture, harvest, outline, cutting } from './pages.js?v=9';
import * as words from './search.js?v=9';
import { showNotebook, drawNotebook, marksOf } from './notebook.js?v=9';
import { drawRecord } from './record.js?v=9';

const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; if (fn) b.onclick = fn; return b };
const img = src => { const i = new Image(); i.alt = ''; i.src = src; return i };

/* ---------- books ---------- */
const STATUS = { want: 'To read', reading: 'Reading', read: 'Finished' };
const CATS = ['Fundamental', 'Technical', 'Systematic', 'Options', 'Chess', 'Business & mindset'];
const newId = () => 'b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const ID = /^[A-Za-z0-9_-]{8,80}$/;
function clean(b) {
  const c = {
    title: String(b.title || 'Untitled').slice(0, 200), author: String(b.author || '').slice(0, 200), pages: b.pages > 0 ? Math.round(b.pages) : null,
    status: STATUS[b.status] ? b.status : 'want', rating: Math.max(0, Math.min(5, b.rating | 0)), review: String(b.review || '').slice(0, 4000),
    gr: /^\d{1,15}$/.test(b.gr || '') ? b.gr : '', img: b.img === 'none' || ID.test(b.img || '') ? b.img : '', pdf: ID.test(b.pdf || '') ? b.pdf : '',
    pdfName: String(b.pdfName || '').slice(0, 200), rec: String(b.rec || '').slice(0, 200), cat: String(b.cat || '').trim().slice(0, 40), src: /^[a-f0-9]{32}$/.test(b.src || '') ? b.src : '',
    page: b.page > 0 ? b.page | 0 : 0, hl: Array.isArray(b.hl) ? b.hl.filter(x => x && typeof x === 'object').slice(0, 5000) : [],
    id: /^[A-Za-z0-9_-]{6,40}$/.test(b.id || '') ? b.id : newId(),
    t: b.t && typeof b.t === 'object' ? { m: +b.t.m || 0, p: +b.t.p || 0, h: +b.t.h || 0 } : undefined,
  };
  if (b.hd && typeof b.hd === 'object') { const hd = Object.fromEntries(Object.entries(b.hd).filter(([k, t]) => k.length < 80 && t > 0).slice(-5000)); if (Object.keys(hd).length) c.hd = hd } // highlights removed, and when
  if (b.y && c.page) c.y = Math.max(-1, Math.min(1, +b.y || 0)); // how far down that page
  if (b.peek && c.status === 'want') c.peek = 1; // looked into, not started
  if (b.total > 0) c.total = b.total | 0; // pages in the PDF itself, known once it has been opened
  const rt = cleanTime(b.rt); if (rt) c.rt = rt;
  for (const k of ['cover', 'v', 'col', 'font', 'motif', 'scn', 'finish']) if (b[k] !== undefined) c[k] = b[k]; // the old 3D shelf's settings
  return c;
}
function cleanTime(rt) {
  const out = {};
  if (rt && typeof rt === 'object') for (const d of Object.keys(rt).sort()) if (/^[a-z0-9]{4,12}$/.test(d)) for (const k of Object.keys(rt[d] || {}).sort()) if (/^\d{8}$/.test(k) && Array.isArray(rt[d][k])) (out[d] ??= {})[k] = [0, 1, 2].map(i => Math.max(0, Math.round(+rt[d][k][i] * 10) / 10 || 0));
  return Object.keys(out).length ? out : null;
}
let books = [];
const byId = id => books.find(b => b.id === id);
const len = b => b.total || b.pages || 0;
const plural = (n, w) => n.toLocaleString('en-IN') + ' ' + w + (n === 1 ? '' : 's');
const started = b => b.pdf && (b.status === 'reading' || b.status === 'want' && b.page > 1 && !b.peek);
// "Zerodha · Phase 0: Foundations" -> who, phase number, phase name
function rec(b) {
  const [who, ...rest] = (b.rec || '').split(' · '), m = rest.join(' · ').match(/^Phase\s*(\d+)\s*:?\s*(.*)$/i) || (b.rec || '').match(/^Phase\s*(\d+)\s*:?\s*(.*)$/i);
  return { who: /^Phase\s*\d/i.test(who) ? '' : who.trim(), n: m ? +m[1] : null, name: m ? m[2].trim() : '' };
}
const catNames = all => { const used = new Set(books.map(b => b.cat).filter(Boolean)); return [...CATS.filter(c => all || used.has(c)), ...[...used].filter(c => !CATS.includes(c)).sort()] };
function currentBook() {
  return books.filter(started).sort((a, b) => (b.status === 'reading') - (a.status === 'reading') || (b.t?.p || 0) - (a.t?.p || 0))[0] || null;
}
function nextBook(cur) {
  const open = books.filter(b => b !== cur && b.status !== 'read' && !started(b) && b.pdf), short = (a, b) => len(a) - len(b);
  const plan = open.filter(b => rec(b).n != null), from = cur ? rec(cur).n : null;
  const ahead = plan.filter(b => from == null || rec(b).n >= from), pool = ahead.length ? ahead : plan;
  if (pool.length) {
    const n = Math.min(...pool.map(b => rec(b).n)), same = pool.filter(b => rec(b).n === n).sort(short), name = rec(same[0]).name;
    const by = rec(same[0]).who, why = `Next in ${by ? by + '’s' : 'your'} reading plan: ${name || 'Phase ' + n}`;
    return { b: same[0], why };
  }
  const books1 = open.filter(b => len(b) >= THIN && b.img), near = open.filter(b => cur && b.cat === cur.cat).sort(short)[0] || books1.sort(short)[0] || open.sort(short)[0]; // a proper book before a transcript
  return near ? { b: near, why: near.cat ? 'Next in ' + near.cat : 'Next' } : null;
}

/* ---------- reading time ---------- */
let device = ''; try { device = localStorage.getItem('bk-device') || '' } catch (e) {}
if (!/^[a-z0-9]{4,12}$/.test(device)) { device = Math.random().toString(36).slice(2, 10).padEnd(6, '0'); try { localStorage.setItem('bk-device', device) } catch (e) {} }
const dayKey = d => d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate() + '';
const dayOf = k => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6));
const ago = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d };
const BEGUN = 120; // seconds of reading before a book you've opened counts as started
let unsaved = false, savedAt = 0;
function addTime(id, sec, pages, on) {
  const b = byId(id); if (!b) return;
  const v = ((b.rt ??= {})[device] ??= {})[dayKey(new Date())] ??= [0, 0, 0]; v[0] += sec; v[1] += pages; v[2] += on;
  if (b.status === 'want' && days(b).reduce((s, x) => s + x[1], 0) >= BEGUN) { b.status = 'reading'; delete b.peek }
  unsaved = true; if (Date.now() - savedAt > 60000) saveTime();
}
function saveTime() { if (unsaved) { savedAt = Date.now(); save() } }
// every day read, all devices together: [day, seconds, pages, seconds on those pages]
function days(b) { const m = {}; for (const d of Object.values(b.rt || {})) for (const [k, v] of Object.entries(d)) { const x = m[k] ??= [k, 0, 0, 0]; v.forEach((n, i) => x[i + 1] += n) } return Object.values(m).sort((p, q) => p[0] - q[0]) }
function timing(b) {
  const l = days(b), sum = i => l.reduce((s, x) => s + x[i], 0), read = sum(1), pages = sum(2), on = sum(3), rate = pages >= 10 && on >= 1200 ? on / pages : 0;
  const t = { read, rate, sure: on >= 3600, left: 0, by: null }, to = len(b) - (b.page || 1);
  if (rate && b.status !== 'read' && len(b) && to > 0) {
    t.left = to * rate;
    const from = ago(13), late = l.filter(x => dayOf(x[0]) >= from && x[1] >= 60);
    if (late.length > 1) { // days off count too: this is your pace, not your best day
      const span = Math.max(3, Math.round((ago(0) - dayOf(late[0][0])) / 864e5) + 1), n = Math.ceil(t.left / (late.reduce((s, x) => s + x[1], 0) / span));
      if (n <= 365) t.by = ago(-n);
    }
  }
  return t;
}
const dur = s => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + m % 60 + ' min' : '') };
const rough = s => { const m = s / 60; if (m < 55) return Math.max(5, Math.round(m / 5) * 5) + ' minutes'; const h = Math.round(m / 30) / 2; return h === 1 ? 'an hour' : (h % 1 ? Math.floor(h) + '½' : h) + ' hours' };
const leftFor = t => (t.sure ? 'about ' : 'roughly ') + rough(t.left);
const onDay = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) });
function weekTime() { const from = dayKey(ago((new Date().getDay() + 6) % 7)); return books.reduce((s, b) => s + days(b).reduce((n, x) => n + (x[0] >= from ? x[1] : 0), 0), 0) }
// the page left half-read, so its time isn't lost when you come back to it
const carryOf = b => { try { const c = JSON.parse(localStorage.getItem('bk-carry') || 'null'); return c && c.id === b.id && c.page === Math.max(1, b.page || 1) ? c.ms : 0 } catch (e) { return 0 } };

// where you were before a jump became your place, on this device, for two weeks
let WAS = {}; try { WAS = JSON.parse(localStorage.getItem('bk-was') || '{}') } catch (e) {}
function setWas(id, w) { if (w) WAS[id] = { page: w.page, y: w.y || 0, at: Date.now() }; else delete WAS[id]; for (const k in WAS) if (Date.now() - WAS[k].at > 12096e5) delete WAS[k]; try { localStorage.setItem('bk-was', JSON.stringify(WAS)) } catch (e) {} }
const wasOn = b => { const w = WAS[b.id]; return w && Date.now() - w.at < 12096e5 && Math.abs(w.page - b.page) > 2 ? w : null };

/* ---------- covers and their colours ---------- */
const COVER = new Map();
let coverT = 0;
// a book without a cover uses its own first page, once it's on this device
const coverKey = b => b.img && b.img !== 'none' ? b.img : !b.img && b.pdf ? 'front:' + b.pdf : '';
function cover(b) {
  const k = coverKey(b); if (!k) return '';
  const u = COVER.get(k);
  if (u === undefined) {
    COVER.set(k, '');
    (k === b.img ? lib.getFile(k) : lib.cacheGet(k)).then(async f => { if (!f) return; COVER.set(k, URL.createObjectURL(f)); later(); if (!COL[k]) { await learn(k, f); later() } }, () => { setTimeout(() => COVER.delete(k), 15000) });
  }
  return u || '';
}
function later() { if (coverT) return; coverT = setTimeout(() => { coverT = 0; render() }, 120) }
let COL = {}; try { COL = JSON.parse(localStorage.getItem('bk-colours-5') || '{}') } catch (e) {}
const hsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2; let h = 0; if (d) h = x === r ? ((g - b) / d) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4; return [(h * 60 + 360) % 360, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l] };
// from a cover: the edge colour (its main colour), the room colour (its strongest hue, darkened) and a button colour (a second hue)
async function learn(id, file) {
  let i; try { i = await createImageBitmap(file) } catch (e) { return }
  const c = document.createElement('canvas'); c.width = 24; c.height = 36;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, 24, 36);
  const d = x.getImageData(0, 0, 24, 36).data, m = {};
  for (let k = 0; k < d.length; k += 4) { const p = [d[k], d[k + 1], d[k + 2]], o = m[p.map(v => v >> 5)] ??= [0, 0, 0, 0, 0]; p.forEach((v, j) => o[j] += v); o[3]++; o[4] += 1 + (Math.max(...p) - Math.min(...p)) / 70 }
  const all = Object.values(m).map(o => ({ c: [0, 1, 2].map(j => Math.round(o[j] / o[3])), n: o[3], w: o[4] })).sort((a, b) => b.w - a.w);
  all.forEach(o => { const [h, s, l] = hsl(...o.c); Object.assign(o, { h, s, l, v: o.n * s * (l > .12 && l < .8 ? 1 : 0) * (s > .22 ? 1 : 0) * (h > 12 && h < 70 ? .25 : 1) }) }); // browns and olives turn up in most photos, so they count for less
  // shades of one hue count together, so a small green picture beats a few brown shadows
  const bins = {}; all.filter(o => o.v > 0).forEach(o => { const q = bins[Math.floor(((o.h + 15) % 360) / 30)] ??= { v: 0, x: 0, y: 0, s: 0 }; q.v += o.v; q.x += o.v * Math.cos(o.h * Math.PI / 180); q.y += o.v * Math.sin(o.h * Math.PI / 180); q.s += o.v * o.s });
  const hue = Object.values(bins).map(q => ({ v: q.v, h: (Math.atan2(q.y, q.x) * 180 / Math.PI + 360) % 360, s: q.s / q.v })).sort((a, b) => b.v - a.v), g = hue[0], far = g && hue.find(o => { const q = Math.abs(o.h - g.h); return Math.min(q, 360 - q) > 55 && o.s > .4 });
  const second = all.slice(1).find(o => o.n > 20 && Math.hypot(...o.c.map((v, j) => v - all[0].c[j])) > 110); // a second colour for the band on the spine
  COL[id] = { e: all[0].c, b: second?.c || all[0].c.map(v => Math.round(v > 128 ? v * .72 : v + (255 - v) * .22)), g: g ? `hsl(${g.h | 0} ${Math.min(60, g.s * 100) | 0}% 18%)` : '#22313b', a: far ? `hsl(${far.h | 0} 88% 64%)` : g && (g.h < 55 || g.h > 340) ? '#ffd97a' : '#ff8a1f' };
  try { localStorage.setItem('bk-colours-5', JSON.stringify(COL)) } catch (e) {}
}
const hash = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 };
const tones = b => COL[coverKey(b)] || { e: [[29, 43, 74], [74, 32, 48], [38, 66, 62], [58, 52, 78]][Math.floor(hash(b.title) * 4)], g: '#22313b', a: '#ff8a1f' };

/* ---------- the page you're on ---------- */
const pageCache = new Map(), pageWork = new Map();
function pagePicture(b) { // asked for on every redraw, made once
  const n = Math.max(1, b.page || 1), key = 'page:' + b.pdf + ':' + n;
  if (pageCache.has(key)) return Promise.resolve(pageCache.get(key));
  if (!pageWork.has(key)) { const w = drawPage(b, n, key); pageWork.set(key, w); w.catch(() => {}).then(() => pageWork.delete(key)) }
  return pageWork.get(key);
}
async function drawPage(b, n, key) {
  let blob = await lib.cacheGet(key);
  if (!blob) {
    const { doc, failed, close } = await openDoc(await lib.openSource(b.pdf));
    try { setTotal(b.id, doc.numPages); blob = await Promise.race([picture(doc, n), failed]) } finally { close() }
    const old = await lib.cacheGet('page-key:' + b.pdf); if (old && old !== key) lib.cacheDel(old);
    lib.cacheSet(key, blob); lib.cacheSet('page-key:' + b.pdf, key);
  }
  const url = URL.createObjectURL(blob); pageCache.set(key, url); return url;
}
// the PDF's own page count replaces the printed one: it's what your place and the time left are measured in
const settled = () => ['saved', 'local'].includes(lib.getStatus());
function setTotal(id, n) { const x = byId(id); if (x && n && x.total !== n) { x.total = n; save(); later() } }

// the picture starts where your screen did, when you stopped part-way down the page
function shot(u, b, box) { const i = img(u), y = Math.max(0, b.y || 0); if (y > .02) i.onload = () => { i.style.top = -Math.max(0, Math.min(y * i.offsetHeight, i.offsetHeight - box.clientHeight)) + 'px' }; return i }

/* ---------- drawing the top ---------- */
let heroFor = '';
function renderHero() {
  const cur = currentBook(), nx = nextBook(cur), b = cur || nx?.b, now = $('#now');
  if (!b) {
    heroFor = ''; const d = el('div', 'none');
    if (books.length) d.append(el('h1', '', 'Nothing waiting to be read'), el('p', '', 'Every book with a PDF is finished. Add another, or attach a PDF to one below.'), btn('go', 'Add a book', () => openForm(null)));
    else d.append(el('h1', '', 'No books here yet'), el('p', '', 'Add a folder of PDFs and they’ll be stacked below, each as thick as its page count.'), btn('go', 'Add books from a folder', pickFolder), btn('', 'Add one book', () => openForm(null)));
    now.replaceChildren(d); $('#foot').hidden = true; return;
  }
  const k = tones(b), root = document.documentElement.style; root.setProperty('--g', k.g); root.setProperty('--a', k.a);
  const pg = btn('pg', null, () => read(b.id)), page = Math.max(1, b.page || 1);
  pg.setAttribute('aria-label', cur ? `Keep reading ${b.title}, page ${page}` : 'Start reading ' + b.title);
  const showCover = () => { pg.className = 'pg cov'; const c = cover(b); pg.replaceChildren(c ? img(c) : el('p', '', '')); if (!c && !cur) pagePicture(b).then(u => { if (u && pg.isConnected) { pg.className = 'pg'; pg.replaceChildren(img(u)) } }, () => {}) };
  if (cur) {
    const key = b.pdf + ':' + page, known = pageCache.get('page:' + key);
    heroFor = key;
    if (known) pg.append(shot(known, b, pg));
    else { pg.append(el('p', '', `Opening page ${page}…`)); pagePicture(b).then(u => { if (heroFor !== key || !pg.isConnected) return; u ? pg.replaceChildren(shot(u, b, pg)) : showCover() }, () => pg.isConnected && showCover()) }
  } else { heroFor = ''; showCover() }
  const t = el('div', 'txt'), a = el('div'), who = rec(b).who, left = len(b) - page;
  a.append(el('h1', b.title.length > 34 ? 'long' : '', b.title), el('p', 'by', [b.author, who && 'recommended by ' + who].filter(Boolean).join(', ')),
    btn('go', cur ? 'Keep reading page ' + page : 'Start reading', () => read(b.id)));
  const tm = timing(b);
  if (len(b)) a.append(el('span', 'left', cur ? (left > 0 ? plural(left, 'page') + ' left' + (tm.left ? ', ' + leftFor(tm) : '') : 'Last page') : plural(len(b), 'page')));
  if (tm.by) a.append(el('p', 'pace', `At this pace, you’ll finish on ${onDay(tm.by)}.`));
  else if (cur && !tm.left && left > 0) a.append(el('p', 'pace', 'Time left appears here after about 20 minutes of reading.'));
  const w = cur && wasOn(b); if (w) { const p = el('p', 'pace', `Before this you were on page ${w.page}. `); p.append(btn('', 'Go back to it', () => { b.page = w.page; b.y = w.y; setWas(b.id); commit(); $('#now .go').focus() })); a.append(p) }
  t.append(a);
  const low = el('div'), others = books.filter(x => x !== cur && started(x)).sort((p, q) => (q.t?.p || 0) - (p.t?.p || 0)).slice(0, 3);
  if (cur && nx) {
    const n = el('div', 'nx'), c = cover(nx.b), p = el('div'); if (c) n.append(img(c));
    p.append(el('span', '', nx.why), el('b', '', nx.b.title), el('span', '', [nx.b.author, len(nx.b) && plural(len(nx.b), 'page')].filter(Boolean).join(', ')), el('br'), btn('st', 'Look at this one', () => openCard(nx.b.id))); n.append(p); low.append(n);
  }
  if (!cur) { // nothing started yet: a short one from each of three other categories
    const seen = new Set([b.cat]), pick = books.filter(x => x !== b && x.pdf && x.status !== 'read' && len(x) >= THIN).sort((p, q) => len(p) - len(q)).filter(x => !seen.has(x.cat) && seen.add(x.cat)).slice(0, 3);
    if (pick.length) { const d = el('div', 'or'); pick.forEach(x => { const c = cover(x), k = btn('', null, () => openCard(x.id)); k.append(c ? img(c) : el('i', '', x.title), el('span', '', x.cat || x.title)); k.setAttribute('aria-label', x.title); d.append(k) }); low.append(el('p', '', 'Or start with one of these:'), d) }
  }
  if (others.length) { const p = el('p', 'also'); p.style.marginTop = '20px'; p.append(el('span', '', 'Also started:')); others.forEach(x => p.append(btn('', `${x.title}, page ${Math.max(1, x.page)}`, () => read(x.id)))); low.append(p) }
  t.append(low); now.replaceChildren(pg, t);

  const rest = books.filter(x => x !== b), order = catNames(), strip = $('#strip');
  rest.sort((p, q) => ((order.indexOf(p.cat) + 99) % 99) - ((order.indexOf(q.cat) + 99) % 99));
  const wk = weekTime(); $('#week').textContent = wk >= 60 ? `You’ve read for ${dur(wk)} this week` : '';
  $('#foot').hidden = rest.length < 6;
  const base = `Your other ${rest.length} books`; $('#say').textContent = base;
  strip.replaceChildren(...rest.map(x => { const s = btn('sl', null, () => openCard(x.id)), c = cover(x); s.tabIndex = -1; if (c) s.style.backgroundImage = `url(${c})`; else s.append(el('i', '', x.title)); s.onpointerenter = () => $('#say').textContent = about(x); return s }));
  strip.onpointerleave = () => $('#say').textContent = base;
}

/* ---------- something you marked ---------- */
let turn = 0;
function renderQuote() {
  const box = $('#quote'), found = books.flatMap(b => marksOf(b).filter(h => h.text?.length >= 50 && h.text.length <= 420 && !h.text.includes('\0')).map(h => ({ b, h }))), yours = found.filter(x => !x.h.own), all = yours.length ? yours : found; // marks that came inside a PDF may be someone else's
  $('#notesBtn').hidden = !books.some(b => marksOf(b).length); box.hidden = !all.length; if (!all.length) return;
  const { b, h } = all[(Math.floor(Date.now() / 864e5) * 7 + turn) % all.length], q = el('blockquote', h.text.length > 200 ? 'long' : '', h.text), by = el('p'), acts = el('div');
  by.append(el('span', '', h.own ? 'Marked in ' : 'You marked this in '), btn('', `${b.title}, page ${h.pageIndex + 1}`, () => read(b.id, { page: h.pageIndex + 1, rect: h.rect })));
  if (all.length > 1) acts.append(btn('', 'Show another', () => { turn++; renderQuote(); $('#quote div button').focus({ preventScroll: true }) })); acts.append(btn('', 'All your highlights', () => openNotes()));
  box.replaceChildren(q, by, acts);
}
const about = b => [b.title, b.author, len(b) && plural(len(b), 'page'), b.cat, rec(b).who && 'recommended by ' + rec(b).who].filter(Boolean).join(', ');

/* ---------- drawing the piles ---------- */
const small = () => innerWidth <= 760, THIN = 60;
let done = false, who = '', find = '', cols = 0;
const columns = () => small() ? 2 : Math.max(2, Math.min(6, Math.floor((innerWidth * .94 + 26) / 172)));
const thick = b => small() ? Math.max(34, (len(b) || 220) * .14) : Math.max(25, (len(b) || 220) * .18);
function split(list) { // one tall pile becomes several of about the same height
  const total = list.reduce((s, b) => s + thick(b), 0), n = Math.ceil(total / 365), out = [[]]; let h = 0;
  for (const b of list) { if (out.length < n && h + thick(b) / 2 > total / n * out.length) out.push([]); out.at(-1).push(b); h += thick(b) }
  return out;
}
function renderPiles() {
  $('#piles').hidden = !books.length; if (!books.length) return;
  const nDone = books.filter(b => b.status === 'read').length; if (done && !nDone) done = false;
  $('#phead').textContent = done ? 'What you’ve finished' : 'What’s left to read';
  const names = [...new Set(books.map(b => rec(b).who).filter(Boolean))].slice(0, 5); if (who && !names.includes(who)) who = '';
  const mk = (t, on, fn) => { const b = btn('', t, () => { fn(); renderPiles(); [...$('#who').children].find(x => x.textContent === t)?.focus() }); b.setAttribute('aria-pressed', on); return b };
  $('#who').replaceChildren(mk('All books', !who && !done, () => { who = ''; done = false }), ...names.map(n => mk(n + '’s picks', who === n, () => { who = n })), ...(nDone ? [mk(`Finished (${nDone})`, done, () => { done = !done; who = '' })] : []));
  const list = books.filter(b => (b.status === 'read') === done), top = currentBook(), order = l => [...l].sort((a, b) => (b === top) - (a === top) || thick(a) - thick(b));
  const phases = new Map(), piles = [], floors = $('#floors'); floors.replaceChildren(); cols = columns();
  const stack = list.filter(b => !len(b) || len(b) >= THIN || rec(b).n != null), thin = list.filter(b => !stack.includes(b));
  if (!done) stack.forEach(b => { const r = rec(b); if (r.n != null) { const p = phases.get(r.n) || { name: r.name, l: [] }; p.name ||= r.name; p.l.push(b); phases.set(r.n, p) } });
  const add = (group, name, sub, l) => split(order(l)).forEach((x, i) => piles.push({ group, name, sub: i ? 'continued' : sub, l: x }));
  [...phases].sort((a, b) => a[0] - b[0]).forEach(([n, p]) => add(0, p.name || 'Phase ' + n, p.name ? 'Phase ' + n : '', p.l));
  const rest = stack.filter(b => done || rec(b).n == null);
  [...catNames(), ''].forEach(c => { const l = rest.filter(b => b.cat === c); if (l.length) add(1, c || 'No category', '', l) });
  for (const g of [0, 1]) { const p = piles.filter(x => x.group === g); const rows = Math.ceil(p.length / cols), per = Math.ceil(p.length / rows); for (let i = 0; i < p.length; i += per) floors.append(floor(p.slice(i, i + per), Math.max(per, Math.min(cols, 3)))) }
  if (thin.length) { const t = el('div', 'thin'); t.append(el('span', '', 'Too thin to stack:'), ...thin.map(b => { const e = btn('', `${b.title}, ${plural(len(b), 'page')}`, () => openCard(b.id)); e.dataset.id = b.id; return e })); floors.append(t) }
  dim(); mark();
}
function floor(ps, n) {
  const f = el('section', 'floor'); f.style.setProperty('--n', n);
  ps.forEach((p, i) => {
    const pile = el('div', 'pile'), lab = el('div', 'lab'), sum = p.l.reduce((s, b) => s + len(b), 0);
    lab.append(el('h3', '', p.name), el('p', '', [p.sub, sum && plural(sum, 'page')].filter(Boolean).join(', ')));
    pile.style.gridColumn = lab.style.gridColumn = i + 1;
    p.l.forEach(b => pile.append(slab(b))); f.append(lab, pile);
  });
  return f;
}
function slab(b) {
  let h = thick(b); const { e: c, b: band = c.map(v => Math.round(v > 128 ? v * .72 : v + (255 - v) * .22)) } = tones(b), lum = c.reduce((s, v, i) => s + [.2126, .7152, .0722][i] * ((v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), 0), light = lum > .179, e = btn('bk', null, () => openCard(b.id));
  // the largest title size that fits this spine, then the author if there's room under it
  const wide = Math.min(270, innerWidth * .94 / cols * .84) - 37, lines = f => Math.ceil(b.title.length * f * (small() ? .4 : .45) * 1.12 / wide); h = Math.max(h, Math.min(66, lines(14) * 14 * 1.04 + 5)); // a thin book with a long title is a little thicker than its pages
  let fs = Math.min(small() ? 17 : 19, Math.max(14, h * .33));
  while (fs > 14 && lines(fs) > Math.max(1, Math.floor((h - 3) / (fs * 1.04)))) fs = Math.max(14, fs - .5);
  const by = b.author && !small() && h >= 27 + fs * 1.04 * lines(fs);
  e.style.cssText = `--h:${h}px;--w:${84 + hash(b.title) * 12}%;--x:${hash(b.author + b.title) * 5}%;--c:rgb(${c});--b:rgb(${band});--t:${light ? '#000' : '#fff'};--f:${fs}px;--l:${Math.max(1, Math.min(4, Math.floor((h - (by ? 24 : 3)) / (fs * 1.04))))}`;
  e.append(el('span', '', b.title)); if (by) e.append(el('small', '', b.author)); e.title = b.title; e.dataset.id = b.id;
  if (started(b) && b.page > 1) { const m = el('em', '', b.page); m.style.setProperty('--p', Math.max(0, Math.min(h - 13, h * b.page / (len(b) || b.page))) + 'px'); m.setAttribute('aria-label', 'you are on page ' + b.page); e.append(m) }
  return e;
}
function dim() {
  const q = find.trim().toLowerCase(); let first = null;
  document.querySelectorAll('#floors [data-id]').forEach(e => { const b = byId(e.dataset.id), hit = (!who || rec(b).who === who) && (!q || (b.title + ' ' + b.author + ' ' + b.cat).toLowerCase().includes(q)); e.classList.toggle('dim', !hit); if (hit && !first) first = e });
  $('#floors .quiet')?.remove(); const inside = searchInside(); if (!first && !inside && (q || who)) $('#floors').prepend(el('p', 'quiet', q ? `Nothing here matches “${find.trim()}”.` : 'None here.'));
  return first;
}
// the same search, inside the pages of the books on this device
let askedFor = '', shownBooks = 12; const opened = new Map();
let BIG = new Set(); try { BIG = new Set(JSON.parse(localStorage.getItem('bk-big') || '[]')) } catch (e) {} // books too large to keep on a device
const tooBig = id => { if (!BIG.has(id)) { BIG.add(id); try { localStorage.setItem('bk-big', JSON.stringify([...BIG])) } catch (e) {} } };
function searchInside() {
  const box = $('#inside'), q = find.trim(); if (q.length > 2 && !words.ready(books)) { words.loadText(pdfs()).then(() => { if (words.ready(books)) dim() }); return 1 } // the words are read from this device the first time you search
  box.hidden = q.length < 3; if (box.hidden) return 0; if (askedFor !== q) { askedFor = q; shownBooks = 12; opened.clear() }
  const { loose, list: got, parts } = words.find(books, q), able = books.filter(b => b.pdf && !words.isScan(b.pdf)), scans = books.filter(b => b.pdf && words.isScan(b.pdf)), known = able.filter(b => words.has(b.pdf)).length, total = got.reduce((s, x) => s + x.total, 0), head = el('p', 'ih');
  const titled = books.filter(b => (b.title + ' ' + b.author).toLowerCase().includes(q.toLowerCase())), tops = el('div', 'it'); // books by name come first
  titled.slice(0, 8).forEach(b => { const c = cover(b), k = btn('', null, () => openCard(b.id)), t = el('span'); t.append(el('b', '', b.title), b.author); k.append(c ? img(c) : el('i'), t); tops.append(k) });
  head.append(el('span', '', (loose && total ? `No page has “${q}” word for word. ${plural(total, 'page')} in ${plural(got.length, 'book')} ${total === 1 ? 'has' : 'have'} all of those words.` : total ? `“${q}” appears ${total === 1 ? 'once' : total.toLocaleString('en-IN') + ' times'} in ${plural(got.length, 'book')}.` : known ? `“${q}” isn’t on any page searched.` : 'Pages can be searched once a book is on this device.') + (known && known < able.length ? ` ${known} of ${able.length} books can be searched so far.` : '')));
  if (able.some(b => !words.has(b.pdf) && !BIG.has(b.pdf))) head.append(btn('', 'Put every book on this device', keepAll));
  const note = scans.length ? el('p', 'iscan', `${scans.length === 1 ? 'One book is a scan' : scans.length + ' books are scans'}, with no words to search: ${scans.map(b => b.title).join(', ')}.`) : null;
  box.replaceChildren(...(titled.length ? [tops] : []), head, ...got.slice(0, shownBooks).map(({ b, total, pages, hits }) => {
    const s = el('section'), most = opened.get(b.id) || 3; s.append(el('h3', '', b.title));
    for (const h of hits(most)) { const r = btn('ir', null, () => read(b.id, { page: h.page, find: loose ? parts : q })), t = el('span'); t.append(h.before, el('mark', '', h.match), h.after); r.append(el('b', '', 'Page ' + h.page), t); s.append(r) }
    if (pages > most) { const m = btn('imore', `Show ${Math.min(20, pages - most)} more of the ${pages} pages in this book`, () => { const n = s.querySelectorAll('.ir').length; opened.set(b.id, most < 20 ? 20 : most + 40); searchInside(); box.querySelectorAll('section')[got.findIndex(x => x.b === b)]?.querySelectorAll('.ir')[n]?.focus({ preventScroll: true }) }); m.textContent = `Show more of the ${pages} pages in this book`; s.append(m) } return s;
  }), ...(got.length > shownBooks ? [btn('imore', `Show ${plural(got.length - shownBooks, 'more book')}`, () => { shownBooks = 1e3; searchInside() })] : []), ...(note ? [note] : [])); return total + titled.length;
}
function mark() { document.querySelectorAll('.bk.on').forEach(e => e.classList.remove('on')); if (cardId) document.querySelector(`.bk[data-id="${cardId}"]`)?.classList.add('on') }
let findT = 0; $('#find').oninput = e => { find = e.target.value; clearTimeout(findT); findT = setTimeout(dim, 120) };
$('#find').onkeydown = e => { if (e.key === 'Enter') { const f = dim(); if (f && find.trim()) openCard(f.dataset.id) } };
let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (books.length && columns() !== cols) renderPiles() }, 150) });

function renderRecord() { const list = books.flatMap(b => days(b).map(d => [d[0], d[1], b.title])); drawRecord($('#record'), { days: list, finished: books.filter(b => b.status === 'read').length, dur, plural }) }
function render() { if (!ready || readerOpen()) return; books.forEach(cover); renderHero(); renderQuote(); renderPiles(); renderRecord(); document.querySelector('meta[name=theme-color]').content = getComputedStyle($('#hero')).backgroundColor; if (!$('#notes').hidden) drawNotebook(book$); if (cardId) byId(cardId) ? openCard(cardId, true) : closeCard() }
const cuts = new Map();
async function cut(b, h) { // the picture of a highlight with no words
  const k = 'cut:' + b.pdf + ':' + uid(h); if (cuts.has(k)) return cuts.get(k); if (!b.pdf || h.lost) throw 0; let f = await lib.cacheGet(k);
  if (!f) { const d = await openDoc(await lib.openSource(b.pdf)); try { f = await Promise.race([cutting(d.doc, h), d.failed]) } finally { d.close() } lib.cacheSet(k, f) }
  const u = URL.createObjectURL(f); cuts.set(k, u); return u;
}
const book$ = { cut, books: () => books, toast, look: (id, look) => read(id, look), change: (id, c) => { const b = byId(id); if (b) { applyMarks(b, c); commit() } } };
function save() { unsaved = false; lib.saveBooks(books) }
function commit() { save(); render() }

/* ---------- one book, pulled out ---------- */
let cardId = null, cardFrom = null, ended = '';
function openCard(id, keep) {
  const b = byId(id), c = $('#card'); if (!b) return;
  if (!keep) cardFrom = document.activeElement;
  cardId = id; const src = cover(b), y = c.scrollTop, had = keep && c.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const kids = [btn('x', 'Put it back', closeCard)]; c.style.setProperty('--panel', `color-mix(in oklab, ${tones(b).g} 72%, #000)`); const cta = el('div', 'cta');
  if (src) kids.push(img(src));
  kids.push(el('h2', '', b.title), el('p', '', [b.author, len(b) && plural(len(b), 'page')].filter(Boolean).join(', ')));
  if (b.rec) kids.push(el('p', '', 'Recommended by ' + b.rec.replace(' · ', ', ')));
  if (b.cat) kids.push(el('p', '', b.cat));
  const marks = marksOf(b); if (marks.length) { const m = marks.find(h => !h.own && h.text?.length > 30); if (m) kids.push(el('blockquote', '', m.text.length > 180 ? m.text.slice(0, 180).replace(/\s\S*$/, '') + '…' : m.text)); kids.push(btn('lk', marks.length === 1 ? 'Your highlight' : `All ${marks.length} highlights`, () => { closeCard(); openNotes(b.id) })) }
  const tm = timing(b);
  if (tm.read >= 60) kids.push(el('p', '', `You’ve read this for ${dur(tm.read)}` + (tm.rate ? `, about ${tm.rate < 90 ? Math.round(tm.rate / 5) * 5 + ' seconds' : (Math.round(tm.rate / 30) / 2 + ' minutes')} a page` : '')));
  if (tm.left) kids.push(el('p', '', leftFor(tm).replace(/^./, c => c.toUpperCase()) + ' left' + (tm.by ? `. At this pace, you’ll finish on ${onDay(tm.by)}.` : '')));
  const l = el('label', '', 'Status'), s = el('select'); s.dataset.k = 'st'; Object.entries(STATUS).forEach(([k, v]) => s.add(new Option(v, k, false, k === b.status))); s.onchange = () => { b.status = s.value; if (b.status === 'want' && b.page > 1) b.peek = 1; else delete b.peek; commit() }; l.append(s); kids.push(l);
  if (b.status === 'read') { const r = el('div', 'stars'); for (let i = 1; i <= 5; i++) { const x = btn(i <= b.rating ? 'on' : '', '★', () => { b.rating = b.rating === i ? 0 : i; commit() }); x.dataset.k = 'r' + i; x.setAttribute('aria-label', plural(i, 'star')); x.setAttribute('aria-pressed', i === b.rating); r.append(x) } kids.push(r) }
  if (b.review) kids.push(el('p', '', b.review));
  if (b.pdf) kids.push(insideOf(b));
  if (b.pdf && lib.mode === 'drive') { const k = btn('lk', here.has(b.pdf) ? 'On this device. Remove it' : fetching.has(b.pdf) ? 'Downloading…' : 'Keep on this device', () => here.has(b.pdf) ? unkeep(b) : keepBook(b)); k.dataset.k = 'keep'; k.disabled = fetching.has(b.pdf); kids.push(k) }
  if (ended === id && b.status !== 'read') cta.append(el('p', 'end', 'You’ve reached the end of this one.'), btn('go', 'Mark it finished', () => { b.status = 'read'; ended = ''; commit(); $('#card .stars button')?.focus() }), btn('ed', 'Keep reading page ' + b.page, () => read(b.id)));
  else cta.append(b.pdf ? btn('go', b.status === 'read' ? (reread(b) ? 'Read it again' : 'Open at page ' + b.page) : started(b) ? 'Keep reading page ' + Math.max(1, b.page) : b.page > 1 ? 'Open at page ' + b.page : 'Start reading', () => read(b.id)) : btn('go', 'Attach a PDF to read it', () => openForm(b.id)), btn('ed', 'Edit details', () => openForm(b.id)));
  kids.push(cta); c.replaceChildren(...kids); c.inert = false; c.classList.add('on'); c.scrollTop = keep ? y : 0; mark();
  if (had) c.querySelector(`[data-k="${had}"]`)?.focus(); else if (!keep) c.querySelector('.x').focus({ preventScroll: true });
}
// what's in a book, from its own list of chapters: something to choose by
const tocs = new Map();
function insideOf(b) {
  const box = el('details', 'toc'), id = b.pdf; box.hidden = true; box.open = tocOpen; box.ontoggle = () => tocOpen = box.open; box.append(el('summary', '', 'What’s in it'));
  const fill = l => { const top = l.filter(c => !c.deep && !/^(cover( page)?|title( page)?|acknowledge?ments?.*|about the authors?|copyright.*|contents|table of contents|half.?title.*|dedication|index)$/i.test(c.title)); if (top.length < 3) return; const ol = el('ol'); top.slice(0, 60).forEach(c => { const li = el('li'), k = btn('', c.title, () => read(b.id, { page: c.page })); li.append(k); ol.append(li) }); box.append(ol); box.hidden = false };
  if (tocs.has(id)) fill(tocs.get(id)); else getToc(b).then(l => { if (l && box.isConnected) fill(l) }, () => {}); return box;
}
let tocOpen = true;
async function getToc(b) {
  const k = 'toc:' + b.pdf; let l = await lib.cacheGet(k); if (!l) { await rest(500); if (cardId !== b.id) return; const d = await openDoc(await lib.openSource(b.pdf)); try { l = await Promise.race([outline(d.doc), d.failed]) } finally { d.close() } lib.cacheSet(k, l) } tocs.set(b.pdf, l); return l;
}
function closeCard() { const id = cardId, c = $('#card'); cardId = null; c.classList.remove('on'); c.inert = true; mark(); (document.querySelector(`#floors [data-id="${id}"]`) || (cardFrom?.isConnected ? cardFrom : null))?.focus({ preventScroll: true }); cardFrom = null }
document.addEventListener('pointerdown', e => { if (cardId && !e.target.closest('#card,.bk,.sl,.thin,dialog,#rdM,#notes,#toast')) closeCard() });

/* ---------- reading ---------- */
let opening = null;
const morph = fn => document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(fn).updateCallbackDone : fn();
const shade = () => { const r = !$('#rdM').hidden, n = !$('#notes').hidden; $('#hero').inert = $('#main').inert = r || n; $('#notes').inert = r; document.body.classList.toggle('still', r || n) };
const reread = b => b.status === 'read' && (b.page < 2 || b.page >= len(b) - 2); // finished: opens at the start, unless you're part-way through it again
// look = { page, rect or find }: open there to check something, keeping your saved page
async function read(id, look, again) {
  const b = byId(id); if (!b || !b.pdf || opening) return; opening = id; if (!again) go('#read/' + id);
  const begun = started(b), at = reread(b) ? 1 : b.page || 1, y = reread(b) ? 0 : b.y || 0, k = tones(b), pic = !look && !reread(b) && pageCache.get('page:' + b.pdf + ':' + Math.max(1, b.page || 1)), h = $('#rHold'), hi = h.querySelector('img'), msg = $('#rMsg');
  if (cardId) closeCard();
  await morph(() => {
    $('#rdM').style.setProperty('--rg', k.g); $('#rTitle').textContent = b.title; $('#rFrame').replaceChildren(); h.classList.remove('off'); msg.textContent = '';
    hi.hidden = !pic; if (pic) hi.src = pic; hi.style.transform = y > .02 ? `translateY(${-y * 100}%)` : ''; hi.style.viewTransitionName = pic ? 'page' : ''; const pg = $('.pg'); if (pg) pg.style.viewTransitionName = 'none';
    $('#rdM').hidden = false; shade(); $('#rdM').focus();
  });
  if (opening !== id) return;
  let source; const slow = setTimeout(() => { if (opening === id && !pic) msg.textContent = here.has(b.pdf) ? 'Opening…' : 'Getting the book from Google Drive…' }, 400);
  const trouble = () => lib.getStatus() === 'signin' ? 'Your Google sign-in ran out. Sign in at the top right and the book will open.' : navigator.onLine ? 'This book didn’t open. Close it and try again.' : 'You’re offline and this book isn’t on this device yet. Open it once while connected and it will stay here.';
  try { source = await lib.openSource(b.pdf) } catch (e) { clearTimeout(slow); if (opening === id) { hi.hidden = true; msg.textContent = trouble(); if (lib.getStatus() === 'signin') retry = () => { opening = null; read(id, look, true) } } return }
  if (opening !== id) return clearTimeout(slow); if (source.size > lib.KEEP) tooBig(b.pdf);
  openPdf({
    id, title: b.title, source, look, page: at, y, scan: words.isScan(b.pdf) ? true : words.has(b.pdf) ? false : undefined, onScan: () => words.markScan(b.pdf), highlights: b.hl || [], carry: carryOf(b), room: k.g, accent: k.a,
    onTime: (s, p, on) => addTime(id, s, p, on),
    onReady: n => { clearTimeout(slow); h.classList.add('off'); setTotal(id, n); if (!source.kept && source.size <= lib.KEEP) setTimeout(() => source.keep?.().catch(() => {}), 1500) },
    onError: (e, open) => { clearTimeout(slow); if (open) return toast('Some pages couldn’t be fetched. Check your connection.'); hi.hidden = true; h.classList.remove('off'); msg.textContent = /Invalid|password/i.test(e?.name + e?.message) ? 'This PDF is damaged or locked, so it can’t be shown.' : trouble() },
    onPlace: (n, y, before) => { const x = byId(id); if (!x) return; if (x.page === n && Math.abs((x.y || 0) - y) < .01) return; if (before) setWas(id, before); else if (WAS[id] && Math.abs(WAS[id].page - n) < 2) setWas(id); x.page = n; x.y = y; if (x.status === 'want' && !begun && n > 1) x.peek = 1; save() },
    onMarks: c => { const x = byId(id); if (x) { applyMarks(x, c); save() } },
    onGesture: () => lib.gesture(), onLeave: leave,
    onClose: ({ left, end }) => { if (left) try { localStorage.setItem('bk-carry', JSON.stringify({ id, ...left })) } catch (e) {} ended = end ? id : ''; saveTime(); done1(); lib.flush(); if (end && byId(id)?.status !== 'read' && $('#notes').hidden) openCard(id); tidyUp() },
  });
}
let retry = null;
function done1() { opening = null; retry = null; $('#rdM').hidden = true; shade(); $('#rHold img').style.viewTransitionName = ''; render(); if ($('#notes').hidden) $('#now .go')?.focus({ preventScroll: true }) }
function stopReading() { if (readerOpen()) closePdf(); else if (opening) done1() }
addEventListener('pagehide', () => { flushReader(); saveTime(); lib.flush() });
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { flushReader(); saveTime(); lib.flush() } else fresh() });
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return;
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && readerOpen()) { e.preventDefault(); return findInBook() }
  if (e.key === 'Escape') { if (readerOpen() && readerBack()) return; if (!$('#rdM').hidden || !$('#notes').hidden) leave(); else if (cardId) closeCard() }
  else if (e.key === '/' && !e.target.closest('input,textarea,select') && $('#rdM').hidden) { const f = $('#notes').hidden ? $('#find') : $('#nFind'); if (f.offsetParent) { e.preventDefault(); f.focus(); f.scrollIntoView({ block: 'center' }) } }
});

/* ---------- the browser's Back button ---------- */
// the reader and the highlights page each have an address, so Back closes them and a reload reopens them
const VISIT = newId(); // marks the steps made since the page loaded: only those are known to have the shelf behind them
function go(hash) { if (location.hash !== hash) history.pushState({ bk: VISIT }, '', hash) }
// Close shuts things itself, and only then tidies the address. It never waits for Back: a phone can reopen a tab at a book with nothing behind it
function leave() {
  const at = location.hash, reading = !$('#rdM').hidden, shut = () => $(reading ? '#rdM' : '#notes').hidden, tidy = () => { if (location.hash === at && shut()) history.replaceState(null, '', location.pathname + location.search + ($('#notes').hidden ? '' : '#highlights')) };
  if (reading) stopReading(); else shutNotes();
  if (history.state?.bk === VISIT) { history.back(); setTimeout(tidy, 500) } else tidy();
}
function shutNotes() { $('#notes').hidden = true; shade(); ($('#notesBtn').hidden ? $('#menuBtn') : $('#notesBtn')).focus({ preventScroll: true }) }
function follow() {
  const id = location.hash.match(/^#read\/([\w-]+)$/)?.[1], notes = location.hash === '#highlights';
  if (id !== opening) { stopReading(); if (id) read(id, null, true) }
  if (!id && notes === $('#notes').hidden) { if (notes) openNotes('', true); else shutNotes() }
}
addEventListener('popstate', follow);
$('#rClose').onclick = $('#nClose').onclick = leave;
function openNotes(id = '', again) { if (cardId) closeCard(); if (!again) go('#highlights'); $('#notes').hidden = false; shade(); showNotebook(book$, id); $('#nClose').focus({ preventScroll: true }) }
$('#notesBtn').onclick = () => openNotes();

/* ---------- books on this device ---------- */
let here = new Set(), filing = false; const fetching = new Set(), bad = new Set(), rest = ms => new Promise(r => setTimeout(r, ms));
const recard = () => { if (cardId && !readerOpen()) openCard(cardId, true) };
async function keepBook(b) {
  if (!lib.signedIn()) return toast('Sign in to Google first, at the top right.');
  fetching.add(b.pdf); recard();
  try { const s = await lib.openSource(b.pdf); if (!s.kept) { s.onProgress = p => { const k = $('#card [data-k=keep]'); if (k && cardId === b.id) k.textContent = `Downloading, ${Math.round(p * 100)}%` }; await s.keep() } here = await lib.keptFiles(); tidyUp() }
  catch (e) { toast('That download didn’t finish. Try again.') } finally { fetching.delete(b.pdf); recard() }
}
async function unkeep(b) { await lib.dropFile(b.pdf); here = await lib.keptFiles(); recard(); toast(`“${b.title}” is still in your Drive. It will download again when you open it.`) }
lib.onKept(async () => { here = await lib.keptFiles(); tidyUp() });
let missing = [];
async function keepAll() {
  if (!lib.signedIn()) return toast('Sign in to Google first, at the top right.');
  missing = []; $('#kGo').disabled = true; $('#kSay').textContent = 'Checking sizes…'; if (!$('#keepM').open) $('#keepM').showModal();
  here = await lib.keptFiles(); const want = books.filter(b => b.pdf && !here.has(b.pdf)), sizes = [];
  try { for (let i = 0; i < want.length; i += 6) sizes.push(...await Promise.all(want.slice(i, i + 6).map(b => lib.fileSize(b.pdf)))) } catch (e) { $('#kSay').textContent = 'Google Drive didn’t answer. Close this and try again.'; return }
  want.forEach((b, i) => sizes[i] > lib.KEEP && tooBig(b.pdf)); const big = want.filter((b, i) => sizes[i] > lib.KEEP), mb = sizes.filter(n => n <= lib.KEEP).reduce((s, n) => s + n, 0) / 1e6; missing = want.filter((b, i) => sizes[i] <= lib.KEEP);
  $('#kSay').textContent = missing.length ? `${plural(missing.length, 'book')}, about ${mb < 1000 ? Math.max(1, Math.round(mb)) + ' MB' : (mb / 1000).toFixed(1) + ' GB'}. They’ll then open without a connection, and you can search inside them.` + (big.length ? ` Too large to keep here: ${big.map(b => b.title).join(', ')}. ${big.length === 1 ? 'It opens' : 'They open'} from Drive.` : '') : 'Every book that fits is already here.';
  $('#kGo').disabled = !missing.length;
}
$('#keepF').onsubmit = async e => {
  e.preventDefault(); $('#keepM').close(); const list = missing; let n = 0, failed = 0; try { navigator.storage?.persist?.() } catch (x) {}
  for (const b of list) { toast(`Downloading ${++n} of ${list.length}: ${b.title}`); try { const s = await lib.openSource(b.pdf); if (!s.kept) await s.keep() } catch (x) { failed++; if (!lib.signedIn()) { toast('Your Google sign-in ran out. Sign in again and choose this once more: books already here are skipped.'); break } } }
  here = await lib.keptFiles(); render(); tidyUp(); if (lib.signedIn()) toast(failed ? `${plural(failed, 'book')} didn’t download. Choose it again to retry.` : 'Every book is on this device.');
};
// quietly, for each book here: read its words for searching, and use its first page if it has no cover
let more = false;
async function tidyUp() {
  if (filing) { more = true; return } filing = true;
  try {
    await rest(1500); here = await lib.keptFiles(); const saved = new Set(await lib.cacheKeys());
    const hold = async () => { while (readerOpen() || document.hidden) await rest(1000) };
    for (const { id, pdf } of [...books]) {
      const b = byId(id), front = 'front:' + pdf; if (!b || !pdf || !here.has(pdf) || bad.has(pdf) || (saved.has('text:' + pdf) && (b.img || saved.has(front)) && !b.hl.some(h => !h.text && !h.lost && !words.isScan(pdf)))) continue;
      await hold(); let d;
      try {
        d = await openDoc(await lib.openSource(pdf)); for (let i = 0; i < 20 && !settled(); i++) await rest(500); // a save on its way may be bringing newer details
        if (settled()) setTotal(id, d.doc.numPages);
        if (!b.img && !saved.has(front)) { await lib.cacheSet(front, await picture(d.doc, 1, 420)); COVER.delete(front); later() }
        if (!saved.has('text:' + pdf)) { const got = await harvest(d.doc, hold); if (got) await words.put(pdf, got) }
        const x = byId(id); let found = 0; for (const h of x?.hl || []) if (!h.text && !h.lost && !words.isScan(pdf)) { const t = await textUnder(await d.doc.getPage(h.pageIndex + 1), h); const now = byId(id)?.hl.find(y => uid(y) === uid(h)); if (t && now) { now.text = t; found++ } }
        if (found) save(); bad.add(pdf); if (!readerOpen()) { renderQuote(); if (find) dim(); if (!$('#notes').hidden) drawNotebook(book$) }
      } catch (e) { console.warn(e); bad.add(pdf) } finally { d?.close() }
    }
  } finally { filing = false; if (more) { more = false; tidyUp() } }
}

/* ---------- messages ---------- */
let tt = 0;
function toast(msg, undo) { $('#tMsg').textContent = msg; $('#toast').hidden = false; $('#tUndo').hidden = !undo; $('#tUndo').onclick = () => { $('#toast').hidden = true; undo?.() }; clearTimeout(tt); tt = setTimeout(() => $('#toast').hidden = true, 7000) }

/* ---------- add and edit ---------- */
let draft = null, editing = null;
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
function openForm(id) {
  const b = id && byId(id); editing = b ? id : null; draft = clean(b || {});
  $('#fHead').textContent = b ? 'Edit details' : 'Add a book'; $('#fSave').textContent = b ? 'Save changes' : 'Add book'; $('#fDelete').hidden = !b;
  $('#fTitle').value = b ? draft.title : ''; $('#fTitle').removeAttribute('aria-invalid'); $('#fAuthor').value = draft.author; $('#fPages').value = draft.pages || ''; $('#fCat').value = draft.cat; $('#fRec').value = draft.rec; $('#fReview').value = draft.review;
  $('#catList').replaceChildren(...catNames(true).map(c => new Option(c, c))); $('#fTwin').hidden = true; syncFiles(); $('#formM').showModal();
}
function syncFiles() {
  $('#fPdfSum').textContent = draft.pdf ? (draft.pdfName || 'Attached') + (draft.page > 1 ? ', page ' + draft.page : '') : 'None attached'; $('#fPdfUp').textContent = draft.pdf ? 'Replace' : 'Attach'; $('#fPdfOff').hidden = !draft.pdf;
  $('#fPdfNote').textContent = draft.note || '';
  const c = cover(draft), has = draft.img && draft.img !== 'none'; $('#fOc').hidden = !c; if (c) $('#fOc').src = c; $('#fOcSum').textContent = has ? '' : 'None'; $('#fOcUp').textContent = has ? 'Replace' : 'Upload'; $('#fOcOff').hidden = !has;
}
const pick = s => () => { const f = $(s); f.value = ''; f.click() };
$('#fPdfUp').onclick = pick('#fPdfFile'); $('#fOcUp').onclick = pick('#fOcFile');
$('#fPdfOff').onclick = () => { draft.pdf = draft.pdfName = ''; delete draft.total; delete draft.refit; syncFiles(); const n = byId(editing)?.hl.length; if (n) $('#fPdfNote').textContent = `Your ${plural(n, 'highlight')} and notes stay on this book.` };
$('#fOcOff').onclick = () => { draft.img = ''; syncFiles() };
async function upload(button, work) { const d = draft; $('#fSave').disabled = button.disabled = true; try { await work(d) } catch (e) { toast(e?.message || 'The upload didn’t finish. Try again.') } $('#fSave').disabled = button.disabled = false; if (d === draft) syncFiles() }
$('#fPdfFile').onchange = e => { const f = e.target.files[0]; if (!f) return; if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return toast('That isn’t a PDF file.');
  upload($('#fPdfUp'), async d => { const id = await lib.putFile(f.type === 'application/pdf' ? f : new Blob([f], { type: 'application/pdf' }), { name: f.name, onProgress: p => $('#fPdfUp').textContent = Math.round(p * 100) + '%' }), had = d.pdf; d.pdf = id; d.pdfName = f.name; d.src = ''; const old = byId(editing), was = old?.total; delete d.total; const g = named(f.name); if (!$('#fTitle').value.trim()) { $('#fTitle').value = g.title; $('#fAuthor').value ||= g.author } try { const x = await openDoc(await lib.openSource(id)); d.total = x.doc.numPages; $('#fPages').value ||= d.total; if (d.page > d.total) d.page = d.total; if (old?.hl.length) { d.refit = await refit(x.doc, old.hl, was); const lost = new Set([...old.hl.filter(h => h.lost).map(uid)]); d.refit.forEach(h => h.lost ? lost.add(uid(h)) : lost.delete(uid(h))); d.note = lost.size ? `${lost.size === old.hl.length ? 'Your highlights don’t' : lost.size + ' of your ' + plural(old.hl.length, 'highlight') + (lost.size === 1 ? ' doesn’t' : ' don’t')} match this PDF. They keep their words and notes on the highlights page, but won’t show in the book.` : `Your ${plural(old.hl.length, 'highlight')} ${old.hl.length === 1 ? 'fits' : 'all fit'} this PDF.` } x.close() } catch (y) {} }) };
$('#fOcFile').onchange = e => { const f = e.target.files[0]; if (f) upload($('#fOcUp'), async d => {
  const m = await createImageBitmap(f), k = Math.min(1, 500 / m.width, 750 / m.height), c = document.createElement('canvas'); c.width = m.width * k; c.height = m.height * k; c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86)), id = await lib.putFile(blob, { name: 'cover-' + ($('#fTitle').value || 'book').slice(0, 60) + '.jpg' }), url = URL.createObjectURL(blob); COVER.set(id, url); await learn(id, blob); d.img = id }) };
$('#form').onsubmit = e => {
  e.preventDefault(); const title = $('#fTitle').value.trim(), p = parseInt($('#fPages').value, 10); if (!title) { $('#fTitle').setAttribute('aria-invalid', true); return $('#fTitle').focus() }
  const edit = { title, author: $('#fAuthor').value.trim(), pages: p > 0 ? p : null, cat: $('#fCat').value.trim(), rec: $('#fRec').value.trim(), review: $('#fReview').value.trim() };
  for (const k of ['img', 'pdf', 'pdfName', 'src', 'page', 'total']) edit[k] = draft[k];
  const twin = editing ? null : books.find(b => key(b) === key(edit)); if (twin && $('#fTwin').hidden) { $('#fTwin').hidden = false; $('#fTwin').textContent = `“${twin.title}” is already on your shelf. Press “Add book” again if you want a second copy.`; return }
  const i = books.findIndex(b => b.id === editing), b = clean(i < 0 ? { ...draft, ...edit } : { ...books[i], ...edit }); if (i < 0) books.push(b); else { books[i] = b; if (draft.refit?.length) applyMarks(b, { set: draft.refit }) }
  $('#formM').close(); if (b.status !== 'read') done = false; commit(); openCard(b.id);
};
$('#fDelete').onclick = () => { const i = books.findIndex(b => b.id === editing); $('#formM').close(); if (i < 0) return; const [b] = books.splice(i, 1), n = b.hl.length; closeCard(); commit(); bin = [{ b, at: Date.now() }, ...bin].slice(0, 60); saveBin();
  toast(`Deleted “${b.title}”${n ? ` and its ${plural(n, 'highlight')}` : ''}. For 30 days you can put it back from Menu, Deleted books.`, () => putBack(b.id)) };
// deleted books wait here for 30 days, on this device
let bin = []; const saveBin = () => lib.cacheSet('bin', bin);
lib.cacheGet('bin').then(l => { bin = (l || []).filter(x => Date.now() - x.at < 2592e6) });
function putBack(id) {
  const x = bin.find(x => x.b.id === id); if (!x) return; bin = bin.filter(y => y !== x); const i = x.now ? books.findIndex(b => b.id === x.now) : -1;
  if (i >= 0) { const [f] = books.splice(i, 1, clean(x.b)); if (touched(f)) bin.unshift({ b: f, at: Date.now(), now: id }) } else if (!byId(id)) books.push(clean(x.b)); // it takes the place of the fresh copy, which waits here in turn if you've read any of it
  closeCard(); saveBin(); commit();
}
// starting fresh: a book is swapped for a clean copy with the same PDF, and the old one waits with the deleted books.
// A new id is what keeps the old place, highlights and reading time from coming back from another device
const timeOn = b => days(b).reduce((s, d) => s + d[1], 0), touched = b => b.page > 1 || b.status === 'reading' || b.hl.length > 0 || timeOn(b) > 0, canFresh = () => books.filter(b => b.status !== 'read' && touched(b));
function openFresh() {
  $('#frList').replaceChildren(...canFresh().map(b => { const l = el('label'), i = el('input'), t = el('span'); i.type = 'checkbox'; i.checked = true; i.value = b.id; t.append(el('b', '', b.title), [b.page > 1 && 'page ' + b.page, b.hl.length && plural(b.hl.length, 'highlight'), timeOn(b) >= 60 && dur(timeOn(b))].filter(Boolean).join(', ') || 'marked as reading'); l.append(i, t); return l }));
  $('#frGo').disabled = false; $('#freshM').showModal();
}
$('#frList').onchange = () => $('#frGo').disabled = !$('#frList :checked');
$('#freshF').onsubmit = e => {
  e.preventDefault(); const ids = new Set([...document.querySelectorAll('#frList :checked')].map(i => i.value)), old = []; $('#freshM').close(); closeCard();
  books = books.map(b => { if (!ids.has(b.id)) return b; const f = clean({ ...b, id: newId(), t: null, page: 0, y: 0, status: 'want', peek: 0, hl: [], hd: null, rt: null }); old.push({ b, at: Date.now(), now: f.id }); return f });
  bin = [...old, ...bin].slice(0, 60); saveBin(); commit(); toast(`${plural(old.length, 'book')} back at the start.`, () => old.forEach(x => putBack(x.b.id)));
};
function openBin() {
  $('#bList').replaceChildren(...bin.map(({ b, at, now }) => { const r = el('li'), t = el('span'); t.append(el('b', '', b.title), [b.author, b.hl.length && plural(b.hl.length, 'highlight'), (now ? 'as it was on ' : 'deleted ') + onDay(new Date(at))].filter(Boolean).join(', ')); r.append(t, btn('', 'Put it back', () => { putBack(b.id); if (bin.length) openBin(); else $('#binM').close(); toast(`“${b.title}” is back on the shelf.`) })); return r })); if (!$('#binM').open) $('#binM').showModal();
}
$('#addBtn').onclick = () => openForm(null);

/* ---------- bringing books in and out ---------- */
const key = b => (b.title + '|' + (b.author || '')).toLowerCase();
function csv(t) { const rows = []; let row = [], f = '', q = false; t = t.replace(/^\uFEFF/, ''); for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++ } else q = false } else f += c } else if (c === '"') q = true; else if (c === ',') { row.push(f); f = '' } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = '' } else f += c } if (f || row.length) { row.push(f); rows.push(row) } return rows }
const plain = h => new DOMParser().parseFromString(String(h || '').replace(/<br\s*\/?>/gi, '\n'), 'text/html').body.textContent.trim();
const restore = before => () => { books = before.map(clean); commit() };
function goodreads(text) {
  const rows = csv(text), head = (rows[0] || []).map(h => h.trim()), at = n => head.indexOf(n), T = at('Title'), E = at('Exclusive Shelf'); if (T < 0 || E < 0) return toast('That file isn’t a Goodreads library export.');
  const get = (r, n) => (at(n) < 0 ? '' : r[at(n)] || '').trim(), before = structuredClone(books); let added = 0, updated = 0;
  rows.slice(1).filter(r => r.length > T && r[T].trim()).forEach(r => {
    const sh = r[E].trim(), g = { title: r[T].trim().replace(/\s*\([^()]*#\s*[\d.]+[^()]*\)\s*$/, ''), author: get(r, 'Author').replace(/\s+/g, ' '), pages: parseInt(get(r, 'Number of Pages'), 10) || null, status: sh === 'read' ? 'read' : sh === 'currently-reading' ? 'reading' : 'want', rating: +get(r, 'My Rating') || 0, review: plain(get(r, 'My Review')), gr: get(r, 'Book Id') };
    const i = books.findIndex(b => (g.gr && b.gr === g.gr) || key(b) === key(g)); if (i < 0) { books.push(clean(g)); added++ } else { const b = books[i]; books[i] = clean({ ...b, ...g, pages: g.pages || b.pages, review: g.review || b.review }); updated++ }
  });
  commit(); toast(`Goodreads: ${added} added, ${updated} updated`, restore(before));
}
$('#grFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(goodreads, () => toast('That file couldn’t be read.')) };
function exportShelf() { const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'bookshelf', v: 1, exported: new Date().toISOString(), books: books.map(({ t, ...b }) => b) }, null, 1)], { type: 'application/json' })); a.download = 'my-bookshelf.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Backup saved as my-bookshelf.json. It holds everything except the PDFs, which stay in Drive.') }
$('#impPick').onclick = pick('#impFile'); $('#impFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => $('#impText').value = t) };
$('#impF').onsubmit = e => {
  e.preventDefault(); let j; try { j = JSON.parse($('#impText').value) } catch (x) { return toast('That isn’t a backup from this site.') } const list = Array.isArray(j) ? j : j?.books; if (!Array.isArray(list)) return toast('There are no books in that file.');
  const before = structuredClone(books); let added = 0, updated = 0;
  list.forEach(raw => { if (!raw || typeof raw !== 'object') return; const g = { ...raw }; if (j.kind !== 'bookshelf') { g.pdf = g.img = ''; g.hl = []; delete g.id }
    const i = books.findIndex(b => (g.id && b.id === g.id) || key(b) === key(g)); if (i < 0) { books.push(clean(g)); return added++ }
    const k = books[i]; books[i] = clean({ ...k, ...g, id: k.id, pdf: g.pdf || k.pdf, pdfName: g.pdf ? g.pdfName : k.pdfName, img: g.img || k.img, ...mergeMarks(k, clean(g)), page: g.page || k.page, rt: lib.mergeTime(k.rt, g.rt) }); updated++ });
  $('#impM').close(); $('#impText').value = ''; commit(); toast(`Backup restored: ${added} added, ${updated} updated`, restore(before));
};
// "The Zurich Axioms - Max Gunther.pdf" -> title and author
function named(file) { const s = file.replace(/\.pdf$/i, '').replace(/[_\s]+/g, ' ').trim(), i = s.lastIndexOf(' - '); return i > 0 && s.length - i < 60 ? { title: s.slice(0, i).trim(), author: s.slice(i + 3).trim() } : { title: s, author: '' } }
function pickFolder() { if (!lib.signedIn()) return toast('Sign in to Google first, at the top right.'); pick('#dirFile')() }
let importing = false;
$('#dirFile').onchange = e => bringIn([...e.target.files]);
async function bringIn(files) {
  if (!files.length || importing) return; importing = true;
  try {
    const rel = f => (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name, byName = new Map(files.map(f => [rel(f), f])), mf = byName.get('bookshelf-import.json'); let list;
    if (mf) { try { list = JSON.parse(await mf.text()).books || [] } catch (x) { return toast('bookshelf-import.json couldn’t be read.') } } else list = files.filter(f => /\.pdf$/i.test(f.name)).map(f => ({ ...named(f.name), pdf: rel(f) }));
    if (!list.length) return toast('There are no PDFs in that folder.');
    let added = 0, skipped = 0, filled = 0; const failed = [];
    for (let n = 0; n < list.length; n++) {
      const g = list[n], x = books.find(b => (g.src && b.src === g.src) || key(b) === key(g));
      if (x) { skipped++; let f = 0; for (const k of ['cat', 'rec']) if (g[k] && !x[k]) { x[k] = clean(g)[k]; f = 1 } filled += f; continue }
      const pf = byName.get(g.pdf); if (!pf) { failed.push(g.title); continue }
      const say = p => toast(`Adding ${n + 1} of ${list.length}: ${g.title}, ${Math.round(p * 100)}%`);
      try { say(0); const pdf = await lib.putFile(pf.type === 'application/pdf' ? pf : new Blob([pf], { type: 'application/pdf' }), { name: pf.name, onProgress: say }); let im = ''; const cf = g.cover && byName.get(g.cover); if (cf) try { im = await lib.putFile(cf, { name: 'cover-' + g.title.slice(0, 60) + '.jpg' }) } catch (y) {}
        let total = 0; try { const x = await openDoc(await lib.openSource(pdf)); total = x.doc.numPages; x.close() } catch (y) {}
        books.push(clean({ ...g, total, cover: undefined, pdf, pdfName: pf.name, img: im })); commit(); added++
      } catch (y) { failed.push(g.title); if (lib.getStatus() === 'signin') { toast('Your Google sign-in ran out. Sign in again, then add the same folder: books already added are skipped.'); return } }
    }
    if (filled) commit();
    toast([`Added ${plural(added, 'book')}`, skipped && `${skipped} already here`, filled && `${filled} given a category or recommendation`, failed.length && `${failed.length} couldn’t be added: ${failed.slice(0, 3).join(', ')}`].filter(Boolean).join('. '));
  } finally { importing = false; tidyUp() }
}
let over = 0; const filesIn = e => [...(e.dataTransfer?.types || [])].includes('Files') && $('#rdM').hidden && !document.querySelector('dialog[open]');
addEventListener('dragenter', e => { if (filesIn(e)) { over++; $('#drop').hidden = false } });
addEventListener('dragleave', e => { if (over && !--over) $('#drop').hidden = true });
addEventListener('dragover', e => { if (filesIn(e)) e.preventDefault() });
addEventListener('drop', e => { over = 0; $('#drop').hidden = true; if (!filesIn(e)) return; e.preventDefault(); const l = [...e.dataTransfer.files].filter(f => /\.pdf$/i.test(f.name)); if (!l.length) return toast('Only PDF files can be added.'); if (!lib.signedIn()) return toast('Sign in to Google first, at the top right.'); bringIn(l) });
$('#menu').onclick = e => { const d = e.target.dataset.do; if (!d) return; $('#menu').hidePopover(); ({ notes: () => openNotes(), add: () => openForm(null), bin: openBin, fresh: openFresh, keep: keepAll, folder: pickFolder, gr: pick('#grFile'), import: () => $('#impM').showModal(), export: exportShelf, account: () => lib.signedIn() ? lib.signOut().then(ok => ok ? location.reload() : (gate(true), toast('Signed out. Some changes haven’t reached Drive yet, so they’re kept on this device.'))) : signIn() })[d]() };
$('#menu').addEventListener('toggle', () => { $('#binB').hidden = !bin.length; $('#freshB').hidden = !canFresh().length; $('#keepAll').hidden = lib.mode !== 'drive' || !books.some(b => b.pdf); $('#acct').hidden = lib.mode !== 'drive'; $('#acct').textContent = lib.signedIn() ? 'Sign out of Google' : 'Sign in to Google' });

/* ---------- Google sign-in and saving ---------- */
const SYNC = { saving: 'Saving…', saved: 'Saved to Drive', offline: 'Offline, will save later', error: 'Not saved yet, retrying', signin: 'Sign in to save' }, SHORT = { offline: 'Offline', error: 'Not saved', signin: 'Sign in' }; // the short ones are for phones
let ready = false;
const gate = on => $('#gate').hidden = !on;
async function signIn() { $('#gateMsg').textContent = ''; try { await lib.signIn(); gate(false); retry?.(); COVER.forEach((v, k) => v || COVER.delete(k)); render() } catch (e) { const t = 'Google sign-in didn’t finish. Try again.'; $('#gate').hidden ? toast(t) : $('#gateMsg').textContent = t } }
lib.onStatus(s => { for (const c of [$('#sync'), $('#rSave')]) { c.hidden = lib.mode !== 'drive'; c.replaceChildren(el('span', 'full', SYNC[s] || ''), el('span', 'short', SHORT[s] || SYNC[s] || '')); c.classList.toggle('warn', s === 'signin'); c.classList.toggle('busy', s === 'error' || s === 'offline'); c.onclick = () => lib.getStatus() === 'signin' ? signIn() : lib.flush() } });
$('#gateBtn').onclick = signIn;
document.addEventListener('click', () => lib.gesture(), true);
lib.onRemoteChange(list => {
  const now = new Map(books.map(b => [b.id, b])), id = readerOpen() && readerBook(), was = id && byId(id)?.page;
  books = list.map(b => clean({ ...b, rt: lib.mergeTime(b.rt, now.get(b.id)?.rt) })); render(); loadWords();
  if (id && byId(id) && byId(id).page !== was) offerPage(byId(id).page);
});
const pdfs = () => books.map(b => b.pdf).filter(Boolean);
async function loadWords() { if (await words.load(pdfs()) && !readerOpen()) { renderQuote(); if (find) dim(); if (!$('#notes').hidden) drawNotebook(book$) } }
// a tab left open for days picks up a new version of the site when you come back to it
const mine = new URL(import.meta.url).searchParams.get('v'); let looked = Date.now();
async function fresh() {
  if (Date.now() - looked < 36e5) return; looked = Date.now();
  try { const v = (await (await fetch('index.html', { cache: 'no-cache' })).text()).match(/app\.js\?v=(\d+)/)?.[1]; if (v && v !== mine && !opening && !importing && !cardId && !document.querySelector('dialog[open]')) { await lib.flush(); location.reload() } } catch (e) {}
}

const first = await lib.start(); books = first.books.map(clean); here = await lib.keptFiles();
if (lib.mode === 'drive' && !lib.signedIn() && !first.hadData) gate(true);
ready = true; render(); loadWords().then(tidyUp); follow();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(r => r.active.postMessage({ keep: [location.pathname, ...performance.getEntriesByType('resource').map(e => e.name)] })).catch(() => {}); // so it opens offline from the very first visit
