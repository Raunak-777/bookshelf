// The home page: the book you're in at the top, the rest in piles below.
import * as lib from './store.js?v=4';
import { openReader as openPdf, readerOpen, closeReader as closePdf, flushReader } from './reader.js?v=4';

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
const started = b => b.status !== 'read' && b.pdf && (b.page > 1 || b.status === 'reading');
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
    const why = n === from ? `Phase ${n} has ${same.length === 1 ? 'one more book' : same.length + ' more books'}` : `Next is Phase ${n}` + (name ? ', ' + name : '');
    return { b: same[0], why };
  }
  const near = open.filter(b => cur && b.cat === cur.cat).sort(short)[0] || open.sort(short)[0];
  return near ? { b: near, why: near.cat ? 'Next in ' + near.cat : 'Next' } : null;
}

/* ---------- reading time ---------- */
let device = ''; try { device = localStorage.getItem('bk-device') || '' } catch (e) {}
if (!/^[a-z0-9]{4,12}$/.test(device)) { device = Math.random().toString(36).slice(2, 10).padEnd(6, '0'); try { localStorage.setItem('bk-device', device) } catch (e) {} }
const dayKey = d => d.getFullYear() * 1e4 + (d.getMonth() + 1) * 100 + d.getDate() + '';
const dayOf = k => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6));
const ago = n => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - n); return d };
let unsaved = false, savedAt = 0;
function addTime(id, sec, pages, on) {
  const b = byId(id); if (!b) return;
  const v = ((b.rt ??= {})[device] ??= {})[dayKey(new Date())] ??= [0, 0, 0]; v[0] += sec; v[1] += pages; v[2] += on;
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

/* ---------- covers and their colours ---------- */
const COVER = new Map();
let coverT = 0;
function cover(b) {
  if (!b.img || b.img === 'none') return '';
  const u = COVER.get(b.img);
  if (u === undefined) {
    COVER.set(b.img, '');
    lib.getFile(b.img).then(async f => { COVER.set(b.img, URL.createObjectURL(f)); later(); if (!COL[b.img]) { await learn(b.img, f); later() } }, () => { setTimeout(() => COVER.delete(b.img), 15000) });
  }
  return u || '';
}
function later() { if (coverT) return; coverT = setTimeout(() => { coverT = 0; render() }, 120) }
let COL = {}; try { COL = JSON.parse(localStorage.getItem('bk-colours-4') || '{}') } catch (e) {}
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
  COL[id] = { e: all[0].c, g: g ? `hsl(${g.h | 0} ${Math.min(60, g.s * 100) | 0}% 18%)` : '#22313b', a: far ? `hsl(${far.h | 0} 88% 64%)` : g && (g.h < 55 || g.h > 340) ? '#ffd97a' : '#ff8a1f' };
  try { localStorage.setItem('bk-colours-4', JSON.stringify(COL)) } catch (e) {}
}
const hash = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) / 4294967296 };
const tones = b => COL[b.img] || { e: [[29, 43, 74], [74, 32, 48], [38, 66, 62], [58, 52, 78]][Math.floor(hash(b.title) * 4)], g: '#22313b', a: '#ff8a1f' };

/* ---------- the page you're on ---------- */
let pdfjs = null;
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
    // a very large scan is not worth loading just for a preview: its cover is shown instead
    const cached = await lib.hasFile(b.pdf);
    if (!cached && !(await lib.fileSize(b.pdf) < 60e6)) return null;
    const f = await lib.getFile(b.pdf); if (f.size > 150e6) return null;
    if (!pdfjs) { pdfjs = await import('../viewer/build/pdf.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../viewer/build/pdf.worker.mjs', import.meta.url).href }
    const at = p => new URL('../viewer/web/' + p, import.meta.url).href;
    const task = pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()), wasmUrl: at('wasm/'), iccUrl: at('iccs/'), cMapUrl: at('cmaps/'), cMapPacked: true, standardFontDataUrl: at('standard_fonts/') });
    try {
      const doc = await task.promise, p = await doc.getPage(Math.min(n, doc.numPages)), v = p.getViewport({ scale: 1200 / p.getViewport({ scale: 1 }).width });
      const x = byId(b.id); if (x && x.total !== doc.numPages) { x.total = doc.numPages; save() }
      const c = document.createElement('canvas'); c.width = v.width; c.height = v.height;
      await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
      blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85));
    } finally { task.destroy() }
    const old = await lib.cacheGet('page-key:' + b.pdf); if (old && old !== key) lib.cacheDel(old);
    lib.cacheSet(key, blob); lib.cacheSet('page-key:' + b.pdf, key);
  }
  const url = URL.createObjectURL(blob); pageCache.set(key, url); return url;
}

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
  const showCover = () => { pg.className = 'pg cov'; const c = cover(b); pg.replaceChildren(c ? img(c) : el('p', '', b.title)) };
  if (cur) {
    const key = b.pdf + ':' + page, known = pageCache.get('page:' + key);
    heroFor = key;
    if (known) pg.append(img(known));
    else { pg.append(el('p', '', `Opening page ${page}…`)); pagePicture(b).then(u => { if (heroFor !== key || !pg.isConnected) return; u ? pg.replaceChildren(img(u)) : showCover() }, () => pg.isConnected && showCover()) }
  } else { heroFor = ''; showCover() }
  const t = el('div', 'txt'), a = el('div'), who = rec(b).who, left = len(b) - page;
  a.append(el('h1', b.title.length > 34 ? 'long' : '', b.title), el('p', 'by', [b.author, who && 'recommended by ' + who].filter(Boolean).join(', ')),
    btn('go', cur ? 'Keep reading page ' + page : 'Start reading', () => read(b.id)));
  const tm = timing(b);
  if (len(b)) a.append(el('span', 'left', cur ? (left > 0 ? plural(left, 'page') + ' left' + (tm.left ? ', ' + leftFor(tm) : '') : 'Last page') : plural(len(b), 'page')));
  if (tm.by) a.append(el('p', 'pace', `At this pace, you’ll finish on ${onDay(tm.by)}.`));
  else if (cur && !tm.left && left > 0) a.append(el('p', 'pace', 'Time left appears here after about 20 minutes of reading.'));
  t.append(a);
  const low = el('div'), others = books.filter(x => x !== cur && started(x)).sort((p, q) => (q.t?.p || 0) - (p.t?.p || 0)).slice(0, 3);
  if (cur && nx) {
    const n = el('div', 'nx'), c = cover(nx.b), p = el('div'); if (c) n.append(img(c));
    p.append(el('span', '', nx.why), el('b', '', nx.b.title), el('span', '', [nx.b.author, len(nx.b) && plural(len(nx.b), 'page')].filter(Boolean).join(', ')), el('br'), btn('st', 'Look at this one', () => openCard(nx.b.id))); n.append(p); low.append(n);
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
const about = b => [b.title, b.author, len(b) && plural(len(b), 'page'), b.cat, rec(b).who && 'recommended by ' + rec(b).who].filter(Boolean).join(', ');

/* ---------- drawing the piles ---------- */
const PX = .17, TALL = 345, THIN = 60;
let done = false, who = '', find = '', cols = 0;
const columns = () => innerWidth <= 760 ? 1 : Math.max(2, Math.min(6, Math.floor((innerWidth * .94 + 26) / 172)));
const thick = b => Math.max(21, (len(b) || 220) * PX);
function split(list) { // one tall pile becomes several of about the same height
  const total = list.reduce((s, b) => s + thick(b), 0), n = Math.ceil(total / TALL), out = [[]]; let h = 0;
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
    if (cols > 1) { pile.style.gridColumn = lab.style.gridColumn = i + 1 }
    p.l.forEach(b => pile.append(slab(b))); cols > 1 ? f.append(pile, lab) : f.append(lab, pile);
  });
  return f;
}
function slab(b) {
  const h = thick(b), c = tones(b).e, light = (c[0] * .299 + c[1] * .587 + c[2] * .114) > 140, fs = Math.min(19, Math.max(13, h * .33)), e = btn('bk', null, () => openCard(b.id));
  e.style.cssText = `--h:${h}px;--w:${84 + hash(b.title) * 12}%;--x:${hash(b.author + b.title) * 5}%;--c:rgb(${c});--t:${light ? '#111' : '#fff'};--f:${fs}px;--l:${Math.max(1, Math.min(3, Math.floor((h - 3) / (fs * 1.04))))}`;
  e.append(el('span', '', b.title)); e.title = b.title; e.dataset.id = b.id;
  if (b.page > 1 && b.status !== 'read') { const m = el('em', '', b.page); m.style.setProperty('--p', Math.max(0, Math.min(h - 13, h * b.page / (len(b) || b.page))) + 'px'); m.setAttribute('aria-label', 'you are on page ' + b.page); e.append(m) }
  return e;
}
function dim() {
  const q = find.trim().toLowerCase(); let first = null;
  document.querySelectorAll('#floors [data-id]').forEach(e => { const b = byId(e.dataset.id), hit = (!who || rec(b).who === who) && (!q || (b.title + ' ' + b.author + ' ' + b.cat).toLowerCase().includes(q)); e.classList.toggle('dim', !hit); if (hit && !first) first = e });
  $('#floors .quiet')?.remove(); if (!first && (q || who)) $('#floors').prepend(el('p', 'quiet', q ? `No book here matches “${find.trim()}”.` : 'None here.'));
  return first;
}
function mark() { document.querySelectorAll('.bk.on').forEach(e => e.classList.remove('on')); if (cardId) document.querySelector(`.bk[data-id="${cardId}"]`)?.classList.add('on') }
$('#find').oninput = e => { find = e.target.value; dim() };
$('#find').onkeydown = e => { if (e.key === 'Enter') { const f = dim(); if (f && find.trim()) { f.scrollIntoView({ block: 'center' }); openCard(f.dataset.id) } } };
let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => { if (books.length && columns() !== cols) renderPiles() }, 150) });

function render() { if (!ready || readerOpen()) return; books.forEach(cover); renderHero(); renderPiles(); if (cardId) byId(cardId) ? openCard(cardId, true) : closeCard() }
function save() { unsaved = false; lib.saveBooks(books) }
function commit() { save(); render() }

/* ---------- one book, pulled out ---------- */
let cardId = null, cardFrom = null;
function openCard(id, keep) {
  const b = byId(id), c = $('#card'); if (!b) return;
  if (!keep) cardFrom = document.activeElement;
  cardId = id; const src = cover(b), y = c.scrollTop, had = keep && c.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  const kids = [btn('x', 'Put it back', closeCard)];
  if (src) kids.push(img(src));
  kids.push(el('h2', '', b.title), el('p', '', [b.author, len(b) && plural(len(b), 'page')].filter(Boolean).join(', ')));
  if (b.rec) kids.push(el('p', '', 'Recommended by ' + b.rec.replace(' · ', ', ')));
  if (b.cat) kids.push(el('p', '', b.cat));
  if (b.hl.length) kids.push(el('p', '', plural(b.hl.length, 'highlight')));
  const tm = timing(b);
  if (tm.read >= 60) kids.push(el('p', '', `You’ve read this for ${dur(tm.read)}` + (tm.rate ? `, about ${tm.rate < 90 ? Math.round(tm.rate / 5) * 5 + ' seconds' : (Math.round(tm.rate / 30) / 2 + ' minutes')} a page` : '')));
  if (tm.left) kids.push(el('p', '', leftFor(tm).replace(/^./, c => c.toUpperCase()) + ' left' + (tm.by ? `. At this pace, you’ll finish on ${onDay(tm.by)}.` : '')));
  const l = el('label', '', 'Status'), s = el('select'); s.dataset.k = 'st'; Object.entries(STATUS).forEach(([k, v]) => s.add(new Option(v, k, false, k === b.status))); s.onchange = () => { b.status = s.value; commit() }; l.append(s); kids.push(l);
  if (b.status === 'read') { const r = el('div', 'stars'); for (let i = 1; i <= 5; i++) { const x = btn(i <= b.rating ? 'on' : '', '★', () => { b.rating = b.rating === i ? 0 : i; commit() }); x.dataset.k = 'r' + i; x.setAttribute('aria-label', plural(i, 'star')); x.setAttribute('aria-pressed', i === b.rating); r.append(x) } kids.push(r) }
  if (b.review) kids.push(el('p', '', b.review));
  kids.push(b.pdf ? btn('go', b.page > 1 && b.status !== 'read' ? 'Keep reading page ' + b.page : b.status === 'read' ? 'Open again' : 'Start reading', () => read(b.id)) : btn('go', 'Attach a PDF to read it', () => openForm(b.id)), btn('ed', 'Edit details', () => openForm(b.id)));
  c.replaceChildren(...kids); c.inert = false; c.classList.add('on'); c.scrollTop = keep ? y : 0; mark();
  if (had) c.querySelector(`[data-k="${had}"]`)?.focus(); else if (!keep) c.querySelector('.x').focus({ preventScroll: true });
}
function closeCard() { const id = cardId, c = $('#card'); cardId = null; c.classList.remove('on'); c.inert = true; mark(); (document.querySelector(`#floors [data-id="${id}"]`) || (cardFrom?.isConnected ? cardFrom : null))?.focus({ preventScroll: true }); cardFrom = null }
document.addEventListener('pointerdown', e => { if (cardId && !e.target.closest('#card,.bk,.sl,.thin,dialog,#rdM,#toast')) closeCard() });

/* ---------- reading ---------- */
let opening = null;
const morph = fn => document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches ? document.startViewTransition(fn).updateCallbackDone : fn();
async function read(id) {
  const b = byId(id); if (!b || !b.pdf || opening) return; opening = id;
  const k = tones(b), pic = pageCache.get('page:' + b.pdf + ':' + Math.max(1, b.page || 1)), h = $('#rHold'), hi = h.querySelector('img'), msg = $('#rMsg');
  if (cardId) closeCard();
  await morph(() => {
    $('#rdM').style.setProperty('--rg', k.g); $('#rTitle').textContent = b.title; $('#rFrame').replaceChildren(); h.classList.remove('off'); msg.textContent = '';
    hi.hidden = !pic; if (pic) hi.src = pic; hi.style.viewTransitionName = pic ? 'page' : ''; const pg = $('.pg'); if (pg) pg.style.viewTransitionName = 'none';
    $('#rdM').hidden = false; $('#hero').inert = $('#piles').inert = true; $('#rClose').focus();
  });
  if (opening !== id) return;
  let blob;
  try { if (!(await lib.hasFile(b.pdf))) msg.textContent = 'Getting the book from Google Drive…'; else if (!pic) msg.textContent = 'Opening…'; blob = await lib.getFile(b.pdf) }
  catch (e) { if (opening === id) msg.textContent = lib.getStatus() === 'signin' ? 'Your Google sign-in ran out. Sign in again at the top right, then open the book.' : 'This book didn’t open. Check your connection and try again.'; return }
  if (opening !== id) return;
  const data = await blob.arrayBuffer(); if (opening !== id) return;
  openPdf({
    title: b.title, data, page: b.page || 1, highlights: b.hl || [], carry: carryOf(b),
    onTime: (s, p, on) => addTime(id, s, p, on),
    onReady: n => { h.classList.add('off'); const x = byId(id); if (x && n && x.total !== n) { x.total = n; save() } },
    onError: () => { hi.hidden = true; msg.textContent = 'This PDF is damaged or locked, so it can’t be shown.' },
    onPage: n => { const x = byId(id); if (x && x.page !== n) { x.page = n; save() } },
    onHighlights: l => { const x = byId(id); if (x) { x.hl = l; save() } },
    onGesture: () => lib.gesture(),
    onClose: ({ left }) => { try { localStorage.setItem('bk-carry', JSON.stringify({ id, ...left })) } catch (e) {} saveTime(); done1(); lib.flush() },
  });
}
function done1() { opening = null; $('#rdM').hidden = true; $('#hero').inert = $('#piles').inert = false; $('#rHold img').style.viewTransitionName = ''; render(); $('#now .go')?.focus({ preventScroll: true }) }
function stopReading() { if (readerOpen()) closePdf(); else if (opening) done1() }
$('#rClose').onclick = stopReading;
addEventListener('pagehide', () => { flushReader(); saveTime(); lib.flush() });
addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { flushReader(); saveTime(); lib.flush() } });
addEventListener('keydown', e => { if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return; if (!$('#rdM').hidden) stopReading(); else if (cardId) closeCard() });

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
  $('#catList').replaceChildren(...catNames(true).map(c => new Option(c, c))); syncFiles(); $('#formM').showModal();
}
function syncFiles() {
  $('#fPdfSum').textContent = draft.pdf ? (draft.pdfName || 'Attached') + (draft.page > 1 ? ', page ' + draft.page : '') : 'None attached'; $('#fPdfUp').textContent = draft.pdf ? 'Replace' : 'Attach'; $('#fPdfOff').hidden = !draft.pdf;
  const c = cover(draft), has = draft.img && draft.img !== 'none'; $('#fOc').hidden = !c; if (c) $('#fOc').src = c; $('#fOcSum').textContent = has ? '' : 'None'; $('#fOcUp').textContent = has ? 'Replace' : 'Upload'; $('#fOcOff').hidden = !has;
}
const pick = s => () => { const f = $(s); f.value = ''; f.click() };
$('#fPdfUp').onclick = pick('#fPdfFile'); $('#fOcUp').onclick = pick('#fOcFile');
$('#fPdfOff').onclick = () => { draft.pdf = draft.pdfName = ''; draft.page = 0; draft.hl = []; delete draft.total; syncFiles() };
$('#fOcOff').onclick = () => { draft.img = ''; syncFiles() };
async function upload(button, work) { const d = draft; $('#fSave').disabled = button.disabled = true; try { await work(d) } catch (e) { toast(e?.message || 'The upload didn’t finish. Try again.') } $('#fSave').disabled = button.disabled = false; if (d === draft) syncFiles() }
$('#fPdfFile').onchange = e => { const f = e.target.files[0]; if (!f) return; if (!/pdf$/i.test(f.type) && !/\.pdf$/i.test(f.name)) return toast('That isn’t a PDF file.');
  upload($('#fPdfUp'), async d => { const id = await lib.putFile(f.type === 'application/pdf' ? f : new Blob([f], { type: 'application/pdf' }), { name: f.name, onProgress: p => $('#fPdfUp').textContent = Math.round(p * 100) + '%' }), had = d.pdf; d.pdf = id; d.pdfName = f.name; d.src = ''; delete d.total; if (had) { d.page = 0; d.hl = [] } if (!$('#fTitle').value.trim()) $('#fTitle').value = f.name.replace(/\.pdf$/i, '').replace(/_+/g, ' ') }) };
$('#fOcFile').onchange = e => { const f = e.target.files[0]; if (f) upload($('#fOcUp'), async d => {
  const m = await createImageBitmap(f), k = Math.min(1, 500 / m.width, 750 / m.height), c = document.createElement('canvas'); c.width = m.width * k; c.height = m.height * k; c.getContext('2d').drawImage(m, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86)), id = await lib.putFile(blob, { name: 'cover-' + ($('#fTitle').value || 'book').slice(0, 60) + '.jpg' }), url = URL.createObjectURL(blob); COVER.set(id, url); await learn(id, blob); d.img = id }) };
$('#form').onsubmit = e => {
  e.preventDefault(); const title = $('#fTitle').value.trim(), p = parseInt($('#fPages').value, 10); if (!title) { $('#fTitle').setAttribute('aria-invalid', true); return $('#fTitle').focus() }
  const edit = { title, author: $('#fAuthor').value.trim(), pages: p > 0 ? p : null, cat: $('#fCat').value.trim(), rec: $('#fRec').value.trim(), review: $('#fReview').value.trim() };
  for (const k of ['img', 'pdf', 'pdfName', 'src', 'page', 'hl', 'total']) edit[k] = draft[k];
  const i = books.findIndex(b => b.id === editing), b = clean(i < 0 ? { ...draft, ...edit } : { ...books[i], ...edit }); if (i < 0) books.push(b); else books[i] = b;
  $('#formM').close(); if (b.status !== 'read') done = false; commit(); openCard(b.id);
};
$('#fDelete').onclick = () => { const i = books.findIndex(b => b.id === editing); $('#formM').close(); if (i < 0) return; const [b] = books.splice(i, 1); closeCard(); commit(); toast(`Deleted “${b.title}”. Its PDF is still in your Drive.`, () => { books.splice(i, 0, b); commit() }) };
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
function exportShelf() { const a = el('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'bookshelf', v: 1, exported: new Date().toISOString(), books: books.map(({ t, ...b }) => b) }, null, 1)], { type: 'application/json' })); a.download = 'my-bookshelf.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Saved my-bookshelf.json. Your PDFs stay in Drive.') }
$('#impPick').onclick = pick('#impFile'); $('#impFile').onchange = e => { const f = e.target.files[0]; if (f) f.text().then(t => $('#impText').value = t) };
$('#impF').onsubmit = e => {
  e.preventDefault(); let j; try { j = JSON.parse($('#impText').value) } catch (x) { return toast('That isn’t a shelf file.') } const list = Array.isArray(j) ? j : j?.books; if (!Array.isArray(list)) return toast('There are no books in that file.');
  const before = structuredClone(books); let added = 0, updated = 0;
  list.forEach(raw => { if (!raw || typeof raw !== 'object') return; const g = { ...raw }; if (j.kind !== 'bookshelf') { g.pdf = g.img = ''; g.hl = []; delete g.id }
    const i = books.findIndex(b => (g.id && b.id === g.id) || key(b) === key(g)); if (i < 0) { books.push(clean(g)); return added++ }
    const k = books[i]; books[i] = clean({ ...k, ...g, id: k.id, pdf: g.pdf || k.pdf, pdfName: g.pdf ? g.pdfName : k.pdfName, img: g.img || k.img, hl: g.hl?.length ? g.hl : k.hl, page: g.page || k.page, rt: lib.mergeTime(k.rt, g.rt) }); updated++ });
  $('#impM').close(); $('#impText').value = ''; commit(); toast(`Shelf file: ${added} added, ${updated} updated`, restore(before));
};
function pickFolder() { if (!lib.signedIn()) return toast('Sign in to Google first, at the top right.'); pick('#dirFile')() }
let importing = false;
$('#dirFile').onchange = async e => {
  const files = [...e.target.files]; if (!files.length || importing) return; importing = true;
  try {
    const rel = f => (f.webkitRelativePath || f.name).split('/').slice(1).join('/') || f.name, named = new Map(files.map(f => [rel(f), f])), mf = named.get('bookshelf-import.json'); let list;
    if (mf) { try { list = JSON.parse(await mf.text()).books || [] } catch (x) { return toast('bookshelf-import.json couldn’t be read.') } } else list = files.filter(f => /\.pdf$/i.test(f.name)).map(f => ({ title: f.name.replace(/\.pdf$/i, '').replace(/[_\s]+/g, ' ').trim(), pdf: rel(f) }));
    if (!list.length) return toast('There are no PDFs in that folder.');
    let added = 0, skipped = 0, filled = 0; const failed = [];
    for (let n = 0; n < list.length; n++) {
      const g = list[n], x = books.find(b => (g.src && b.src === g.src) || key(b) === key(g));
      if (x) { skipped++; let f = 0; for (const k of ['cat', 'rec']) if (g[k] && !x[k]) { x[k] = clean(g)[k]; f = 1 } filled += f; continue }
      const pf = named.get(g.pdf); if (!pf) { failed.push(g.title); continue }
      const say = p => toast(`Adding ${n + 1} of ${list.length}: ${g.title}, ${Math.round(p * 100)}%`);
      try { say(0); const pdf = await lib.putFile(pf.type === 'application/pdf' ? pf : new Blob([pf], { type: 'application/pdf' }), { name: pf.name, onProgress: say }); let im = ''; const cf = g.cover && named.get(g.cover); if (cf) try { im = await lib.putFile(cf, { name: 'cover-' + g.title.slice(0, 60) + '.jpg' }) } catch (y) {}
        books.push(clean({ ...g, cover: undefined, pdf, pdfName: pf.name, img: im })); commit(); added++
      } catch (y) { failed.push(g.title); if (lib.getStatus() === 'signin') { toast('Your Google sign-in ran out. Sign in again, then add the same folder: books already added are skipped.'); return } }
    }
    if (filled) commit();
    toast([`Added ${plural(added, 'book')}`, skipped && `${skipped} already here`, filled && `${filled} given a category or recommendation`, failed.length && `${failed.length} couldn’t be added: ${failed.slice(0, 3).join(', ')}`].filter(Boolean).join('. '));
  } finally { importing = false }
};
$('#menu').onclick = e => { const d = e.target.dataset.do; if (!d) return; $('#menu').hidePopover(); ({ folder: pickFolder, gr: pick('#grFile'), import: () => $('#impM').showModal(), export: exportShelf, account: () => lib.signedIn() ? lib.signOut().then(ok => ok ? location.reload() : (gate(true), toast('Signed out. Some changes haven’t reached Drive yet, so they’re kept on this device.'))) : signIn() })[d]() };
$('#menu').addEventListener('toggle', () => { $('#acct').hidden = lib.mode !== 'drive'; $('#acct').textContent = lib.signedIn() ? 'Sign out of Google' : 'Sign in to Google' });

/* ---------- Google sign-in and saving ---------- */
const SYNC = { saving: 'Saving…', saved: 'Saved to Drive', offline: 'Offline, will save later', error: 'Not saved yet, retrying', signin: 'Sign in to save' };
let ready = false;
const gate = on => $('#gate').hidden = !on;
async function signIn() { $('#gateMsg').textContent = ''; try { await lib.signIn(); gate(false); COVER.forEach((v, k) => v || COVER.delete(k)); render() } catch (e) { const t = 'Google sign-in didn’t finish. Try again.'; $('#gate').hidden ? toast(t) : $('#gateMsg').textContent = t } }
lib.onStatus(s => { for (const c of [$('#sync'), $('#rSave')]) { c.hidden = lib.mode !== 'drive'; c.textContent = SYNC[s] || ''; c.classList.toggle('warn', s === 'signin'); c.onclick = () => lib.getStatus() === 'signin' ? signIn() : lib.flush() } });
$('#gateBtn').onclick = signIn;
document.addEventListener('click', () => lib.gesture(), true);
lib.onRemoteChange(list => { const now = new Map(books.map(b => [b.id, b.rt])); books = list.map(b => clean({ ...b, rt: lib.mergeTime(b.rt, now.get(b.id)) })); render() });

const first = await lib.start(); books = first.books.map(clean);
if (lib.mode === 'drive' && !lib.signedIn() && !first.hadData) gate(true);
ready = true; render();
