// The reader. PDF.js draws the pages inside a same-origin iframe; everything around them (contents, find, size, paper,
// highlights, notes, your place) is the site's own and lives here. PDF.js's own toolbar is hidden by css/reader.css.
// openReader({ id, title, source, page, y, highlights, room, accent, look, scan, onPlace, onMarks, onTime, onReady, onError, onClose, onGesture, onLeave })
// - source: { size, kept, read(from, to) } from store.js
// - page, y: your place. y is how far down the page the top of the screen was (0 = the top of the page, -0.1 = a little above it)
// - look: { page, rect?, find? } opens there to look something up, without moving your place
// - onPlace(page, y, before): your place moved. before = the place it replaced, when that was by a jump
// - onMarks({ set, gone }): highlights added or changed, and the names (uid) of ones you removed.
//   Only pressing Remove ever removes one: PDF.js drops highlights for a moment while it redraws a page.
import { readingClock } from './clock.js?v=9';
import { uid, original, tidy, textUnder } from './marks.js?v=9';
import { transport, RANGE, outline } from './pages.js?v=9';

const HIGHLIGHT = 9, NONE = 0; // AnnotationEditorType in pdf.js
const VIEWER = new URL('../viewer/web/viewer.html', import.meta.url).href;
const INKS = { Yellow: '#FFFF98', Green: '#53FFBC', Blue: '#80EBFF', Pink: '#FFCBE6', Red: '#FF4F5F' }; // the viewer's own set
const PAPERS = { white: 'White', cream: 'Cream', night: 'Night' }, LEVELS = [1, 1.15, 1.3, 1.5, 1.75, 2, 2.4];
const SETTLE = 4e3, READ = 12e3; // ms on a page before it's your place; ms that count as reading it after a jump
const $ = s => document.querySelector(s);
const plain = v => JSON.parse(JSON.stringify(v, (k, x) => ArrayBuffer.isView(x) ? Array.from(x) : x)); // typed arrays survive JSON
const recall = (k, or) => { try { return localStorage.getItem(k) || or } catch (e) { return or } }, remember = (k, v) => { try { localStorage.setItem(k, v) } catch (e) {} };
const button = (text, fn, cls) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = text; if (cls) b.className = cls; b.onclick = fn; return b };
const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e };
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const slim = matchMedia('(max-width:760px),(max-height:500px)'); // phones, either way up: the bars lie over the page and get out of the way

let current = null, paper = recall('bk-paper', 'white'); if (!PAPERS[paper]) paper = 'white';
export const readerOpen = () => !!current;
export const readerBook = () => current?.id;
export const closeReader = () => current?.close();
export const flushReader = () => current?.flush();
export const offerPage = n => current?.offer(n); // another device has read on: offer to go there
export const findInBook = () => current?.find();
export const readerBack = () => current?.back(); // Esc: closes what's open over the page; false when there's nothing

export function openReader(o) {
  if (current) current.close();
  const box = $('#rdM'), top = $('#rTop'); $('#rTitle').textContent = o.title || '';
  const iframe = document.createElement('iframe');
  iframe.title = 'The book’s pages'; iframe.setAttribute('allow', 'clipboard-write');
  $('#rFrame').replaceChildren(iframe);

  let app = null, pv = null, bus = null, shown = false, placed = false, closed = false, timer = 0, beat = 0, checkT = 0, picked = ''; // picked: the last words selected
  let sel = null, pressing = 0, marking = false, last = ''; // sel: where the selected words are; last: the newest highlight, for Cmd+Z
  let place = { page: o.page || 1, y: o.y || 0 }, page = o.look?.page || place.page, looking = !!o.look && Math.abs(o.look.page - place.page) > 1;
  let quiet = false, since = Date.now(), reads = 0, turns = 0, settleT = 0, landed = 0, chapters = [], drawing = false, scan = !!o.scan;
  const known = new Map(o.highlights.filter(h => !h.lost).map(h => [uid(h), h]));
  const clock = readingClock({ page, carry: looking ? 0 : o.carry || 0, onTime: (s, p, on) => o.onTime?.(s, p, on) });
  const seen = () => { if (!shown || closed) return; document.hidden ? clock.stop() : clock.start() };
  document.addEventListener('visibilitychange', seen);
  const root = () => iframe.contentDocument?.documentElement, count = () => app?.pagesCount || 0;

  /* ---------- a quiet note in the corner: messages with something to press ---------- */
  const strip = $('#rBack'); let stripT = 0, kind = '';
  function bar(name = '', text = '', ...kids) { clearTimeout(stripT); kind = name; strip.replaceChildren(...(text ? [make('span', '', text)] : []), ...kids); strip.hidden = !name }
  const brief = ms => { stripT = setTimeout(() => bar(), ms) };

  /* ---------- your place ---------- */
  const view = n => pv?.getPageView(n - 1), pad = () => slim.matches && !box.classList.contains('bare') ? top.offsetHeight : 0;
  const spot = () => { const v = view(page)?.div; return v ? Math.max(-1, Math.min(1, Math.round((pv.container.scrollTop + pad() - v.offsetTop) / v.offsetHeight * 1000) / 1000)) : 0 };
  function land(n, y = 0) { // goes to a spot on a page
    if (!pv) return; n = Math.max(1, Math.min(n, count())); landed = Date.now(); pv.currentPageNumber = n;
    const v = view(n).div; pv.container.scrollTop = v.offsetTop + y * v.offsetHeight - pad(); column();
  }
  function save() { if (!shown || looking) return; const y = spot(); if (page === place.page && Math.abs(y - place.y) < .01) return; place = { page, y }; o.onPlace?.(page, y) }
  const settle = () => { clearTimeout(settleT); settleT = setTimeout(save, SETTLE) };
  function adopt() { // you've read on from where you jumped to, or said so: this is your place now, and the old one is still offered
    const before = place; looking = false; turns = 0; place = { page, y: spot() }; o.onPlace?.(page, place.y, before);
    bar('moved', `Your place is now page ${page}.`, button('Back to page ' + before.page, () => { land(before.page, before.y); place = before; looking = false; o.onPlace?.(before.page, before.y); bar() }));
  }
  function wander() { looking = true; reads = 0; bar('look', '', button('Back to page ' + place.page, () => { quiet = true; looking = false; land(place.page, place.y); setTimeout(() => quiet = false, 200); bar() }), button('Keep my place here', adopt)) }
  function turned(n) {
    if (!n || n === page) return;
    const step = n - page, stay = Date.now() - since; since = Date.now(); page = n; where(); clock.turn(n, pv.spreadMode > 0); if (!shown || quiet) return;
    if (looking) {
      if (Math.abs(n - place.page) < 2) { looking = false; bar() }
      else { reads = Math.abs(step) > 2 ? 0 : step > 0 && stay >= READ ? reads + 1 : reads; if (reads > 2) adopt() }
    } else if (Math.abs(n - place.page) > 2) wander();
    else if (kind === 'moved' && ++turns > 5) bar();
    settle();
  }
  const jump = (n, y) => { land(n, y); iframe.contentWindow?.focus() };

  /* ---------- size ---------- */
  // On a phone the page's own margins are cut off, so the words fill the width.
  let trim = null, fit = 0, level = +recall('bk-size-s', 1) || 1;
  async function measure() {
    const ends = [[], []], sizes = [], from = Math.max(1, page - 3);
    await Promise.all([...Array(8).keys()].map(i => from + i).filter(n => n <= count()).map(async n => {
      const p = await app.pdfDocument.getPage(n), [x0, , x1] = p.view, items = (await p.getTextContent()).items.filter(i => i.str?.trim() && !i.transform[1] && i.width > 0); if (items.length < 8 || p.rotate) return;
      ends[n % 2].push([Math.min(...items.map(i => i.transform[4])), Math.max(...items.map(i => i.transform[4] + i.width))].map(x => (x - x0) / (x1 - x0)));
      for (const i of items) if (i.str.length > 20) sizes.push(Math.abs(i.transform[3]));
    }).map(p => p.catch(() => {})));
    const mid = l => l.sort((a, b) => a - b)[l.length >> 1], sides = ends.filter(l => l.length); if (!sides.length) return { l: 0, r: 1, body: 0 };
    return { l: Math.max(0, Math.min(.25, ...sides.map(s => mid(s.map(e => e[0]))))), r: Math.min(1, Math.max(.75, ...sides.map(s => mid(s.map(e => e[1]))))), body: mid(sizes) || 0 };
  }
  function resize(keep = true) {
    if (!slim.matches || !trim || !pv) return; const y = spot(), v = view(page), w = v.viewport.rawDims.pageWidth * 96 / 72;
    fit = (pv.container.clientWidth - 24) / ((trim.r - trim.l) * w); if (trim.body) fit = Math.max(pv.container.clientWidth / w, Math.min(fit, 21 / (trim.body * 96 / 72))); // no need for huge words when it's held sideways
    pv.currentScale = fit * level; if (keep) land(page, y); column();
  }
  function column() { // lines the words up with the screen
    if (!slim.matches || !trim || !fit) return; const v = view(page).div, c = pv.container, wide = (trim.r - trim.l) * v.offsetWidth;
    c.scrollLeft = v.offsetLeft + trim.l * v.offsetWidth - Math.max(12, (c.clientWidth - wide) / 2);
  }
  function size(by) {
    if (!pv) return; if (!slim.matches || !trim) return by > 0 ? app.zoomIn() : app.zoomOut();
    const i = LEVELS.findIndex(l => l >= level - .01), n = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, i + by))]; level = n; remember('bk-size-s', n); resize();
  }
  let sizeT = 0; const resized = () => { clearTimeout(sizeT); sizeT = setTimeout(() => { if (!closed && shown) { box.classList.toggle('slim', slim.matches); slim.matches && !trim ? measure().then(t => { trim = t; resize() }) : resize() } }, 200) };
  addEventListener('resize', resized);

  /* ---------- the bars get out of the way on a phone ---------- */
  function bare(on) { if (on && (!slim.matches || !$('#rFind').hidden || !$('#rToc').hidden || !$('#rMark').hidden || drawing)) return; box.classList.toggle('bare', on) }
  let lastTop = 0, run = 0, handAt = 0; // handAt: when someone last scrolled by hand, so the reader moving the page itself never hides the bars
  function scrolled() {
    const t = pv.container.scrollTop, d = t - lastTop; lastTop = t; if (Date.now() - landed < 500 || Date.now() - handAt > 3000) { run = 0; if (Date.now() - landed >= 500) settle(); return }
    settle(); run = Math.sign(d) === Math.sign(run) ? run + d : d; if (run > 30) bare(true); else if (run < -160) bare(false);
  }

  /* ---------- where you are ---------- */
  const rail = $('#rRail');
  function where() {
    const n = count(); $('#rFoot').hidden = !n; if (!n) return;
    const i = chapters.findLastIndex(c => c.page <= page), c = chapters[i], end = (chapters[i + 1]?.page || n + 1) - 1, left = end - page;
    $('#rWhere').textContent = c ? c.title : `Page ${page} of ${n}`;
    $('#rLeft').textContent = c && chapters.length > 1 ? (left > 0 ? `${left} ${left === 1 ? 'page' : 'pages'} left in this chapter` : 'Last page of this chapter') : n - page > 0 ? `${n - page} left` : 'Last page';
    rail.style.setProperty('--at', page / n);
  }
  function ticks() {
    const n = count(); if (!n) return;
    const mk = (cls, p) => { const e = make('i', cls); e.style.left = (p - 1) / n * 100 + '%'; return e };
    rail.replaceChildren(...chapters.slice(1).map(c => mk('ch', c.page)), ...[...known.values()].map(h => { const e = mk('hl', h.pageIndex + 1); if (h.color) e.style.background = `rgb(${h.color})`; return e }));
  }
  rail.onclick = e => { const r = rail.getBoundingClientRect(); jump(Math.ceil((e.clientX - r.left) / r.width * count()) || 1) };

  /* ---------- contents ---------- */
  let toc = null; const tocBox = $('#rToc');
  const findToc = () => outline(app.pdfDocument).then(l => { if (closed) return; toc = l; const main = l.filter(c => !c.deep); chapters = main.filter((c, i) => main[i + 1]?.page !== c.page); ticks(); where(); if (!tocBox.hidden) drawToc() });
  function drawToc() {
    const f = make('form'), i = make('input'), l = make('label', '', 'Go to page'); i.inputMode = 'numeric'; i.value = page; i.autocomplete = 'off'; l.append(i, make('span', '', 'of ' + count())); const go = button('Go'); go.type = 'submit'; f.append(l, go);
    f.onsubmit = e => { e.preventDefault(); const n = parseInt(i.value, 10); if (n > 0) { showToc(false); jump(n) } };
    const at = toc?.findLastIndex(c => c.page <= page), list = make('ol'); (toc || []).forEach((c, k) => { const b = button('', () => { showToc(false); jump(c.page) }); b.append(make('span', '', c.title), make('i', '', c.page)); if (c.deep) b.className = 'deep'; if (k === at) b.setAttribute('aria-current', 'true'); const li = make('li'); li.append(b); list.append(li) });
    tocBox.replaceChildren(f, toc?.length ? list : make('p', '', toc ? 'This PDF has no list of chapters.' : 'Reading the list of chapters…')); tocBox.querySelector('[aria-current]')?.scrollIntoView({ block: 'center' });
  }
  function showToc(on) { tocBox.hidden = !on; $('#rTocB').setAttribute('aria-expanded', on); if (on) { showMark(); drawToc(); tocBox.querySelector('input').focus({ preventScroll: true }) } }
  $('#rTocB').onclick = () => app && shown && showToc(tocBox.hidden);

  /* ---------- finding words in this book ---------- */
  const findBar = $('#rFind'), findIn = $('#rFindIn'), findSay = $('#rFindSay'); let findT = 0, asked = null;
  const seek = (type, back = false) => { const q = asked || findIn.value.trim(); if (!q.length) { findSay.textContent = ''; bus.dispatch('findbarclose', { source: iframe.contentWindow }); return } bus.dispatch('find', { source: iframe.contentWindow, type, query: q, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: back, matchDiacritics: false }) };
  function openFind(q) {
    if (!shown && !q) return; showToc(false); showMark(); findBar.hidden = false; bare(false); $('#rFindB').setAttribute('aria-expanded', true); asked = Array.isArray(q) ? q : null;
    if (q) findIn.value = Array.isArray(q) ? q.join(' ') : q; else { findIn.focus(); findIn.select() } if (scan) findSay.textContent = 'This book is a scan, so its words can’t be searched.';
  }
  function closeFind() { if (findBar.hidden) return; findBar.hidden = true; $('#rFindB').setAttribute('aria-expanded', false); bus?.dispatch('findbarclose', { source: iframe.contentWindow }); iframe.contentWindow?.focus() }
  $('#rFindB').onclick = () => findBar.hidden ? openFind() : closeFind(); $('#rFindX').onclick = closeFind;
  $('#rFindN').onclick = () => seek('again'); $('#rFindP').onclick = () => seek('again', true);
  findIn.oninput = () => { asked = null; clearTimeout(findT); if (!scan) findT = setTimeout(() => seek(''), 300) }; findBar.onsubmit = e => { e.preventDefault(); clearTimeout(findT); if (!scan) seek('again') };
  findBar.hidden = true; findIn.value = findSay.textContent = '';
  const found = ({ matchesCount: m, state }) => { if (scan || !findIn.value.trim()) return; if (m?.total) findSay.textContent = `${m.current} of ${m.total}`; else if (state === 1) findSay.textContent = 'Not in this book'; if (slim.matches) setTimeout(() => { const s = iframe.contentDocument?.querySelector('.textLayer .highlight.selected'); if (s && s.getBoundingClientRect().top < pad() + 20) { landed = Date.now(); pv.container.scrollTop -= pad() + 60 } }, 250) };

  /* ---------- display: size, paper, drawing ---------- */
  const look = $('#rView'); const hideView = () => { try { look.hidePopover() } catch (e) {} };
  const setPaper = p => { paper = p; remember('bk-paper', p); if (root()) root().dataset.paper = p; look.querySelectorAll('[data-paper]').forEach(b => b.setAttribute('aria-pressed', b.dataset.paper === p)) };
  look.onclick = e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.paper) setPaper(b.dataset.paper); else if (b.dataset.size) size(+b.dataset.size); else { hideView(); if (!shown) return; if (b.dataset.do === 'draw') draw(true); else if (b.dataset.do === 'print') iframe.contentWindow.print(); else bus.dispatch('download', { source: iframe.contentWindow }) } };
  setPaper(paper);
  function draw(on) {
    drawing = on; lit(); if (on) { showMark(); showToc(false); bar('draw', 'Drag across the lines you want to mark.', button('Cancel', () => draw(false))) } else if (kind === 'draw') bar();
    if (on) pv.annotationEditorMode = { mode: HIGHLIGHT }; else { putDown(); if (!sheetBusy()) iframe.contentWindow.focus() }
  }
  // the highlighter goes down after one mark. The viewer may still be busy picking it up, so this makes sure
  function putDown(calm = 0) { clearTimeout(downT); if (closed || drawing) return; if (pv.annotationEditorMode !== NONE) { calm = 0; pv.annotationEditorMode = { mode: NONE } } if (calm < 4) downT = setTimeout(putDown, 150, calm + 1) }
  let downT = 0;

  /* ---------- the five colours ---------- */
  // They're always in the top bar, faint. Selecting words lights them up (on a phone they appear along the bottom), and pressing one marks the words.
  const inks = $('#rInks'), inkNow = () => { const i = recall('bk-ink', ''); return INKS[i] ? i : 'Yellow' };
  function lit() { inks.classList.toggle('on', !!sel || drawing); inks.classList.toggle('none', scan && !drawing); [...inks.children].forEach(b => b.setAttribute('aria-pressed', drawing && b.dataset.ink === inkNow())) }
  function selected() { // the words may be let go just as a colour is pressed, so a press keeps hold of them
    const s = iframe.contentDocument?.getSelection(), r = s?.rangeCount && !s.isCollapsed ? s.getRangeAt(0) : null, inText = n => (n.nodeType === 1 ? n : n.parentElement)?.closest('.textLayer');
    const now = r && (inText(r.startContainer) || inText(r.endContainer)) && tidy(s.toString()) ? r.cloneRange() : null; if (!now && Date.now() - pressing < 800) return; sel = now; lit();
  }
  function parts(r) { // one piece for each page the words are on
    const d = iframe.contentDocument, l = [...d.querySelectorAll('.textLayer')].filter(x => r.intersectsNode(x)); if (l.length === 1 && l[0].contains(r.commonAncestorContainer)) return [r];
    return l.map(x => { const w = d.createTreeWalker(x, NodeFilter.SHOW_TEXT), t = []; while (w.nextNode()) if (r.intersectsNode(w.currentNode)) t.push(w.currentNode); if (!t.length) return null; const p = d.createRange(), a = t[0], z = t[t.length - 1]; p.setStart(a, a === r.startContainer ? r.startOffset : 0); p.setEnd(z, z === r.endContainer ? r.endOffset : z.length); return p }).filter(p => p && tidy(p.toString()));
  }
  async function ink(name) {
    if (!shown || marking) return; if (drawing) { remember('bk-ink', name); lit(); return }
    const r = sel; if (!r?.startContainer.isConnected || !r.endContainer.isConnected) { if (!kind) { bar('hint', 'Select some words first, then press a colour.'); brief(4000) } return }
    remember('bk-ink', name); marking = true; showMark(); const s = iframe.contentDocument.getSelection(), all = parts(r); let done = 0;
    for (const p of all) {
      const n = known.size; picked = tidy(p.toString()); s.removeAllRanges(); s.addRange(p); bus.dispatch('editingaction', { source: iframe.contentWindow, name: 'highlightSelection' });
      for (let i = 0; i < 60 && known.size === n && !closed; i++) { await new Promise(f => setTimeout(f, 16)); if (!closed) check() } if (closed) return; if (known.size > n) done++;
    }
    marking = false; pressing = 0; s.removeAllRanges(); sel = null; draw(false); iframe.contentWindow.focus(); if (done < all.length || !done) { bar('hint', 'Those words couldn’t be marked. Try selecting them again.'); brief(6000) }
  }
  inks.replaceChildren(...Object.entries(INKS).map(([name, hex], i) => { const b = button('', () => ink(name)); b.dataset.ink = name; b.style.setProperty('--ink', hex); b.title = `${name} (${i + 1})`; b.setAttribute('aria-label', name); b.setAttribute('aria-keyshortcuts', i + 1); return b }));
  inks.onpointerdown = () => { if (sel) pressing = Date.now() }; inks.onmousedown = e => e.preventDefault(); // the page keeps the focus, and with it the selection

  /* ---------- highlights ---------- */
  const storage = () => app.pdfDocument.annotationStorage, saved = () => { try { return storage().serializable?.map || new Map() } catch (e) { return new Map() } };
  const raw = ({ text, note, at, m, lost, ...h }, id) => ({ ...h, id, isClone: true });
  const tell = h => o.onMarks?.({ set: [h], gone: [] }), change = (k, c) => { const h = { ...known.get(k), ...c }; known.set(k, h); tell(h); mend(h.pageIndex + 1); return h };
  // anything new in the viewer is a highlight you've just made. It's kept at once, and the highlighter is put down again
  function check() {
    if (!shown || !app?.pdfDocument) return; let made = '';
    for (const v of saved().values()) {
      if (!v || v.annotationType !== HIGHLIGHT || v.deleted || v.annotationElementId) continue; const h = plain(v); if (original(h, known)) continue;
      for (const x of ['id', 'isClone', 'popup', 'popupRef', 'comment', 'structTreeParentId']) delete h[x];
      made = uid(h); h.text = ''; known.set(made, h); tell(h); words(made, picked);
    }
    if (!made) return; last = made; if (inkNow() !== 'Yellow') colour(made, inkNow()); ticks(); if (!marking) draw(false);
  }
  function words(k, sel) { // the words under it, from its shape; the selection has better spacing when it's the same words
    const h = known.get(k); app.pdfDocument.getPage(h.pageIndex + 1).then(p => textUnder(p, h)).then(t => { if (!t || !known.has(k) || known.get(k).text) return; if (sel.length < t.length * 1.3 && sel.length > t.length * .7 && sel.includes(t.slice(8, 24))) t = sel; change(k, { text: t }); if (open === k) $('#rMark q')?.replaceChildren(t) }).catch(() => {});
  }
  const inViewer = k => { const one = new Map([[k, known.get(k)]]); for (const [id, v] of saved()) if (v?.annotationType === HIGHLIGHT && original(plain(v), one)) return [id, storage().getRawValue(id)]; return [] };
  function colour(k, name) {
    const [id, e] = inViewer(k), c = rgb(INKS[name]); if (e?.updateParams) e.updateParams(iframe.contentWindow.pdfjsLib.AnnotationEditorParamsType.HIGHLIGHT_COLOR, INKS[name]); else if (e) storage().setValue(id, { ...e, color: c });
    change(k, { color: c }); ticks();
  }
  function remove(k) {
    const h = known.get(k), [id, e] = inViewer(k); showMark(); if (e?.remove) e.remove(); else if (id) storage().remove(id);
    known.delete(k); o.onMarks?.({ set: [], gone: [k] }); ticks(); mend(h.pageIndex + 1);
    bar('gone', h.note ? 'Highlight and its note removed.' : 'Highlight removed.', button('Undo', async () => {
      bar(); known.set(k, h); tell(h); ticks(); // (onceAdded would take the focus and pick the highlighter up)
      const id = 'bkback_' + Date.now(), layer = view(h.pageIndex + 1)?.annotationEditorLayer?.annotationEditorLayer;
      if (layer) { const e = await layer.deserialize(raw(h, id)); e.onceAdded = () => {}; layer.addOrRebuild(e) } else storage().setValue(id, raw(h, id)); mend(h.pageIndex + 1);
    })); brief(10000);
  }
  // a small sheet for one highlight: its note, colour, and removing it. Notes are saved as you type
  const sheet = $('#rMark'); let open = '', writeT = 0, write = null;
  function showMark(k = '') {
    if (write) { clearTimeout(writeT); write() } write = null; const was = open; open = k; sheet.hidden = !k; for (const x of [was, k]) if (x) mend(+x.split(':')[0] + 1); if (!k) return;
    bare(false); showToc(false); const h = known.get(k), t = make('textarea'), row = make('div', 'inks'), acts = make('div', 'racts'); t.value = h.note || ''; t.rows = 2; t.maxLength = 4000; t.placeholder = 'Add a note'; t.setAttribute('aria-label', 'Your note on this highlight');
    const keep = () => { write = null; const v = t.value.trim(); if (known.has(k) && (known.get(k).note || '') !== v) change(k, { note: v }) }; t.oninput = () => { write = keep; clearTimeout(writeT); writeT = setTimeout(keep, 500) }; t.onfocus = () => sheet.classList.add('writing'); t.onblur = () => sheet.classList.remove('writing');
    const paint = () => row.replaceChildren(...Object.entries(INKS).map(([name, hex]) => { const b = button('', () => { colour(k, name); remember('bk-ink', name); paint(); row.children[Object.keys(INKS).indexOf(name)].focus() }); b.style.setProperty('--ink', hex); b.setAttribute('aria-label', name); b.setAttribute('aria-pressed', String(known.get(k).color) === String(rgb(hex))); return b })); paint();
    if (h.text) acts.append(button('Copy', e => navigator.clipboard.writeText(`“${known.get(k).text}”\n${o.title}, page ${h.pageIndex + 1}`).then(() => e.target.textContent = 'Copied', () => {})));
    acts.append(button('Remove', () => remove(k)), button('Done', () => { showMark(); iframe.contentWindow.focus() }, 'go'));
    const q = make('q', '', h.text || `Marked on page ${h.pageIndex + 1}`); sheet.replaceChildren(q, t, row, acts); sheet.setAttribute('aria-label', 'Highlight on page ' + (h.pageIndex + 1));
  }
  const boxesOf = h => { const q = h.quadPoints || [], l = []; for (let i = 0; i + 7 < q.length; i += 8) { const xs = [q[i], q[i + 2], q[i + 4], q[i + 6]], ys = [q[i + 1], q[i + 3], q[i + 5], q[i + 7]]; l.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]) } return l.length ? l : [h.rect] };
  function under(e) { // the highlight at a tap or click
    const d = e.target.closest?.('.page'), v = d && view(+d.dataset.pageNumber); if (!v) return ''; const r = d.getBoundingClientRect(), [x, y] = v.viewport.convertToPdfPoint(e.clientX - r.left - d.clientLeft, e.clientY - r.top - d.clientTop);
    const hit = [...known].filter(([, h]) => h.pageIndex === v.id - 1 && boxesOf(h).some(b => x > b[0] - 2 && x < b[2] + 2 && y > b[1] - 2 && y < b[3] + 2)); return hit.sort((a, b) => a[1].rect[3] - a[1].rect[1] - (b[1].rect[3] - b[1].rect[1]))[0]?.[0] || '';
  }
  // on the page: a mark beside a highlight that has a note, and an outline round the one that's open
  function mend(n) {
    const v = view(n); if (!v?.div) return; v.div.querySelectorAll('.bk-note,.bk-open').forEach(x => x.remove()); const { width: w, height: t } = v.viewport;
    for (const [k, h] of known) if (h.pageIndex === n - 1 && (h.note || k === open)) for (const [cls, r] of [...(h.note ? [['bk-note', h.rect]] : []), ...(k === open ? (h.quadPoints?.length ? boxesOf(h) : [h.rect]).map(b => ['bk-open', b]) : [])]) {
      const a = v.viewport.convertToViewportPoint(r[0], r[3]), b = v.viewport.convertToViewportPoint(r[2], r[1]), i = iframe.contentDocument.createElement('i'), s = i.style; i.className = cls;
      s.left = Math.min(a[0], b[0]) / w * 100 + '%'; s.top = Math.min(a[1], b[1]) / t * 100 + '%'; s.width = Math.abs(b[0] - a[0]) / w * 100 + '%'; s.height = Math.abs(b[1] - a[1]) / t * 100 + '%'; v.div.append(i);
    }
  }

  // highlights that are part of the PDF turn brown with the page at night, so they're coloured in again on top
  async function own(n) {
    const v = view(n), l = await v?.pdfPage?.getAnnotations().catch(() => null); if (!l || closed || !v.div) return; v.div.querySelectorAll('.bk-own').forEach(x => x.remove());
    for (const a of l) if (a.subtype === 'Highlight' && a.color) for (const b of boxesOf({ quadPoints: a.quadPoints, rect: a.rect })) {
      const p = v.viewport.convertToViewportPoint(b[0], b[3]), q = v.viewport.convertToViewportPoint(b[2], b[1]), i = iframe.contentDocument.createElement('i'), { width: w, height: t } = v.viewport; i.className = 'bk-own';
      Object.assign(i.style, { background: `rgb(${Array.from(a.color)})`, left: Math.min(p[0], q[0]) / w * 100 + '%', top: Math.min(p[1], q[1]) / t * 100 + '%', width: Math.abs(q[0] - p[0]) / w * 100 + '%', height: Math.abs(q[1] - p[1]) / t * 100 + '%' }); v.div.append(i);
    }
  }

  /* ---------- starting the viewer ---------- */
  const onLoaded = e => {
    if (e.detail?.source !== iframe.contentWindow) return;
    document.removeEventListener('webviewerloaded', onLoaded);
    const opts = iframe.contentWindow.PDFViewerApplicationOptions;
    for (const [k, v] of Object.entries({ defaultUrl: '', disableHistory: true, viewOnLoad: 1, enableScripting: false, enableHighlightFloatingButton: false, enableComment: false, isEvalSupported: false, externalLinkTarget: 2 })) opts.set(k, v);
    const d = iframe.contentDocument, v = d.documentElement.style, bars = new iframe.contentWindow.CSSStyleSheet();
    bars.replaceSync('#toolbarContainer,#sidebarContainer,#viewsManager,#secondaryToolbar,.editorParamsToolbar{display:none!important}#viewerContainer{inset:0!important}'); d.adoptedStyleSheets = [...d.adoptedStyleSheets, bars]; // the viewer's own bars never show, even if the stylesheet is late or can't be fetched
    const css = n => { const l = d.createElement('link'); l.rel = 'stylesheet'; l.href = new URL('../css/reader.css?v=9', import.meta.url).href; l.onerror = () => { l.remove(); if (n < 6 && !closed) setTimeout(css, 1000 * n, n + 1) }; d.head.append(l) }; css(1);
    v.setProperty('--room', o.room); v.setProperty('--accent', o.accent); d.documentElement.dataset.paper = paper;
    d.addEventListener('selectionchange', () => { const t = tidy(d.getSelection()?.toString()); if (t && !marking) picked = t; if (!marking) selected() });
  };
  document.addEventListener('webviewerloaded', onLoaded);

  // the first page is drawn, at the right size and spot: the placeholder can go
  function show() {
    if (shown || closed || !placed || view(page)?.renderingState !== 3) return;
    shown = true; since = Date.now(); box.classList.toggle('slim', slim.matches); land(page, o.look ? 0 : place.y); toRect(); seen(); beat = setInterval(clock.tick, 10000); ticks(); where(); if (looking) wander(); else settle();
    if (!sheetBusy()) iframe.contentWindow.focus(); pv.container.focus({ preventScroll: true }); o.onReady?.(count(), app.pdfDocument); setTimeout(() => closed || findToc(), 300); if (o.look?.find && !scan) { openFind(o.look.find); seek('') } if (o.scan === undefined || scan) scanned();
  }
  const sheetBusy = () => box.contains(document.activeElement) && document.activeElement !== box && document.activeElement !== iframe;
  const toRect = () => { if (o.look?.rect) { landed = Date.now(); const v = view(page), [, y] = v.viewport.convertToViewportPoint(0, o.look.rect[3]); pv.container.scrollTop = v.div.offsetTop + y - pad() - 90 } };
  async function scanned() { // a book of pictures: say so once, since selecting does nothing
    if (o.scan === undefined) { const n = count(), at = [...new Set([page, .3, .5, .7, .85].map(x => x < 1 ? Math.ceil(n * x) : x))]; try { for (const p of at) if ((await (await app.pdfDocument.getPage(p)).getTextContent()).items.some(i => i.str?.trim())) return } catch (e) { return } scan = true; o.onScan?.() } lit();
    if (closed || recall('bk-scan-' + o.id) || looking) return; bar('scan', 'This book is a scan, so its words can’t be selected or searched.', button('Draw a highlight', () => draw(true)), button('OK', () => bar())); remember('bk-scan-' + o.id, 1);
  }

  iframe.addEventListener('load', async () => {
    const w = iframe.contentWindow, d = iframe.contentDocument; app = w.PDFViewerApplication;
    await app.initializedPromise; if (closed) return; pv = app.pdfViewer; bus = app.eventBus;
    // the viewer picks the highlighter up whenever an existing highlight gets the focus (it asks with an editId). Here that only happens by accident, just after one is made
    const way = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(pv), 'annotationEditorMode');
    Object.defineProperty(pv, 'annotationEditorMode', { configurable: true, get: () => way.get.call(pv), set: v => { if (drawing || !v.editId) way.set.call(pv, v) } });
    bus.on('pagesinit', () => { // put the saved highlights back; each page picks up its own as it's drawn
      [...known.values()].forEach((h, i) => { const id = 'bkhl_' + i; storage().setValue(id, raw(h, id)) }); storage().resetModified();
      page = Math.min(Math.max(1, page), count() || 1); pv.currentPageNumber = page; where();
    });
    bus.on('documentinit', async () => { box.classList.toggle('slim', slim.matches); if (slim.matches) { trim = await measure().catch(() => null); if (closed) return; resize(false) } land(page, o.look ? 0 : place.y); placed = true; show() });
    bus.on('pagerendered', ({ pageNumber: n }) => { show(); mend(n); own(n) });
    bus.on('pagechanging', ({ pageNumber: n }) => turned(n));
    bus.on('annotationeditormodechanged', ({ mode }) => { if (root()) root().dataset.draw = mode === HIGHLIGHT; if (mode === HIGHLIGHT && !drawing) setTimeout(() => { if (closed || marking) return; check(); if (!drawing) putDown() }, 700) });
    for (const ev of ['editingstateschanged', 'annotationeditormodechanged']) bus.on(ev, () => { clearTimeout(checkT); checkT = setTimeout(check, 120) });
    bus.on('scalechanging', ({ scale, presetValue }) => { if (root()) root().dataset.fit = !!fit && Math.abs(scale - fit) < .01; if (shown && !slim.matches) remember('bk-zoom', presetValue || Math.round(scale * 100)) });
    bus.on('updatefindmatchescount', found); bus.on('updatefindcontrolstate', found);
    timer = setInterval(check, 4000); pv.container.addEventListener('scroll', scrolled, { passive: true });
    for (const ev of ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown', 'scroll']) w.addEventListener(ev, clock.active, { capture: true, passive: true });
    if (o.onGesture) w.addEventListener('click', o.onGesture, true); // clicks while reading also keep the Google sign-in fresh
    w.addEventListener('pointerdown', hideView, true);
    // Chrome selects nothing in the viewer when a mouse drag starts on the exact middle of a letter, so then the drag is followed here
    let from = null, mine = false; const caret = (x, y) => { const r = d.caretRangeFromPoint?.(x, y); return r?.startContainer.nodeType === 3 && r.startContainer.parentElement.closest('.textLayer') ? r : null };
    w.addEventListener('pointerdown', e => { mine = false; from = e.pointerType === 'mouse' && e.button === 0 && !e.shiftKey && !drawing && e.target.closest?.('.textLayer') ? [e.clientX, e.clientY] : null }, true);
    w.addEventListener('pointermove', e => {
      if (!from || !(e.buttons & 1) || Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 8) return; const s = d.getSelection(); if (!mine && !s.isCollapsed) { from = null; return }
      const a = caret(...from), b = caret(e.clientX, e.clientY); if (a && b) { mine = true; s.setBaseAndExtent(a.startContainer, a.startOffset, b.startContainer, b.startOffset) }
    }, true);
    w.addEventListener('pointerup', () => { from = null }, true);
    for (const ev of ['touchmove', 'wheel', 'keydown']) w.addEventListener(ev, () => { handAt = Date.now() }, { capture: true, passive: true });
    d.addEventListener('click', e => { // a tap on a highlight opens it; anywhere else puts things away, or on a phone brings the bars back
      if (!shown || drawing || e.target.closest?.('a,button,.editToolbar') || tidy(d.getSelection()?.toString())) return; const k = under(e), busy = open || !tocBox.hidden;
      if (k) return showMark(k); if (busy) { showMark(); showToc(false) } else if (slim.matches) bare(!box.classList.contains('bare'));
    });
    let t0 = null; // a swipe sideways turns the page, as long as the page isn't wider than the screen
    d.addEventListener('touchstart', e => { t0 = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY, Date.now()] : null }, { passive: true });
    d.addEventListener('touchend', e => { if (!t0 || !shown || drawing || root().dataset.fit !== 'true' || tidy(d.getSelection()?.toString())) return; const c = e.changedTouches[0], x = c.clientX - t0[0], y = c.clientY - t0[1]; if (Math.abs(x) > 60 && Math.abs(x) > 2.5 * Math.abs(y) && Date.now() - t0[2] < 600) { land(page - Math.sign(x)); bare(true) } }, { passive: true });
    w.addEventListener('keydown', e => {
      const cmd = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopImmediatePropagation() };
      if (e.key === 'Escape') { stop(); if (!back()) o.onLeave?.() }
      else if (cmd && k === 'f' || k === '/' && !cmd) { stop(); openFind() }
      else if (cmd && k === 'g' || k === 'f3') { stop(); if (findBar.hidden) openFind(); else seek('again', e.shiftKey) }
      else if (cmd && k === 'z') { stop(); if (kind === 'gone') strip.querySelector('button').click(); else if (open) remove(open); else if (known.has(last)) remove(last) }
      else if (!cmd && !e.altKey && /^[1-5]$/.test(k) && (sel || drawing)) { stop(); ink(Object.keys(INKS)[k - 1]) }
      else if ((k === 'delete' || k === 'backspace') && open) { stop(); remove(open) }
      else if (k === 'f4' || cmd && k === 'o' || !cmd && /^[hrs]$/.test(k)) stop(); // the viewer's own shortcuts for things that aren't here
    }, true);
    try {
      await app.open({ range: transport(w.pdfjsLib, o.source, (o.title || 'book') + '.pdf', e => { console.warn(e); if (!closed) o.onError?.(e, shown) }), ...RANGE, disableAutoFetch: true });
    } catch (e) { console.error(e); if (!closed) o.onError?.(e, false) }
  }, { once: true });
  iframe.src = VIEWER + '#zoom=' + encodeURIComponent(slim.matches ? 'page-width' : recall('bk-zoom', 'auto')); // a comfortable size until you choose your own

  function back() {
    if (look.matches(':popover-open')) hideView(); else if (drawing) draw(false); else if (sel) { iframe.contentDocument.getSelection().removeAllRanges(); sel = null; lit() } else if (open) { showMark(); iframe.contentWindow.focus() } else if (!tocBox.hidden) { showToc(false); $('#rTocB').focus() } else if (!findBar.hidden) closeFind(); else return false;
    return true;
  }
  function close() {
    if (closed) return; showMark(); showToc(false); hideView(); try { check(); showMark() } catch (e) {} save();
    closed = true; clock.stop(); clearInterval(timer); clearInterval(beat); for (const t of [downT, checkT, settleT, findT, sizeT]) clearTimeout(t);
    document.removeEventListener('visibilitychange', seen); document.removeEventListener('webviewerloaded', onLoaded); removeEventListener('resize', resized);
    const total = count(), stay = looking;
    try { app?.close?.() } catch (e) {}
    $('#rFrame').replaceChildren(); rail.replaceChildren(); inks.className = ''; $('#rFoot').hidden = findBar.hidden = true; $('#rFindB').setAttribute('aria-expanded', false); bar(); box.classList.remove('bare'); current = null;
    o.onClose?.({ left: stay ? null : clock.left(), end: !stay && shown && total > 1 && page >= total - 1 });
  }
  bar(); showMark(); lit(); tocBox.hidden = true; box.classList.toggle('slim', slim.matches); box.classList.remove('bare');
  current = {
    id: o.id, close, back, find: openFind, flush() { clock.tick(); if (write) write(); try { check() } catch (e) {} save() },
    offer(n) { if (looking || n === page || !shown) return; bar('other', '', button(`Go to page ${n}, where another device is`, () => { quiet = true; land(n); place = { page: n, y: 0 }; quiet = false; bar() }), button('Stay here', () => { o.onPlace?.(page, spot()); bar() })) },
  };
  return current;
}
