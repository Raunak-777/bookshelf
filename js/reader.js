// The reader: the full PDF.js viewer in a same-origin iframe.
// openReader({title, data, page, highlights, onPage, onHighlights, onClose})
// - data: the PDF as an ArrayBuffer / Uint8Array
// - page: the page to open at (1-based)
// - highlights: an array saved earlier by onHighlights
// onPage(n) and onHighlights(list) are called whenever they change; on close both are flushed.

import { readingClock } from './clock.js?v=4';

const HIGHLIGHT = 9; // AnnotationEditorType.HIGHLIGHT in pdf.js
const VIEWER = new URL('../viewer/web/viewer.html', import.meta.url).href;

// typed arrays -> plain arrays, so a highlight survives JSON
const plain = v => JSON.parse(JSON.stringify(v, (k, x) => ArrayBuffer.isView(x) ? Array.from(x) : x));

function collect(app) {
  const s = app.pdfDocument?.annotationStorage?.serializable;
  if (!s || !s.map) return [];
  const out = [];
  for (const v of s.map.values()) {
    if (!v || v.annotationType !== HIGHLIGHT || v.deleted || v.annotationElementId) continue;
    const h = plain(v);
    delete h.id; delete h.isClone; delete h.popupRef; delete h.structTreeParentId;
    out.push(h);
  }
  out.sort((a, b) => a.pageIndex - b.pageIndex || (b.rect?.[3] ?? 0) - (a.rect?.[3] ?? 0));
  return out;
}

let current = null;

export function readerOpen() { return !!current; }

export function openReader(o) {
  if (current) current.close();
  const box = document.getElementById('rdM');
  const frameWrap = document.getElementById('rFrame');
  document.getElementById('rTitle').textContent = o.title || '';
  box.hidden = false;

  const iframe = document.createElement('iframe');
  iframe.title = 'PDF reader';
  iframe.setAttribute('allow', 'clipboard-write');
  frameWrap.replaceChildren(iframe);

  let app = null, lastPage = o.page || 1, lastHL = JSON.stringify(o.highlights || []), timer = null, beat = null, closed = false;
  const clock = readingClock({ page: lastPage, carry: o.carry || 0, onTime: (s, p, on) => o.onTime?.(s, p, on) });
  const seen = () => { if (!shown || closed) return; document.hidden ? clock.stop() : clock.start() };
  let shown = false;
  document.addEventListener('visibilitychange', seen);

  const onLoaded = e => {
    if (e.detail?.source !== iframe.contentWindow) return;
    document.removeEventListener('webviewerloaded', onLoaded);
    const opts = iframe.contentWindow.PDFViewerApplicationOptions;
    opts.set('defaultUrl', '');
    opts.set('disableHistory', true);
    opts.set('viewOnLoad', 1);               // don't jump to the viewer's own remembered page
    opts.set('enableScripting', false);
    opts.set('enableHighlightFloatingButton', true); // a "Highlight" button appears on selected text
    opts.set('isEvalSupported', false);
  };
  document.addEventListener('webviewerloaded', onLoaded);

  const checkHL = () => {
    if (!app || closed && !app.pdfDocument) return;
    let list;
    try { list = collect(app) } catch (e) { return }
    const j = JSON.stringify(list);
    if (j !== lastHL) { lastHL = j; o.onHighlights?.(list) }
  };

  iframe.addEventListener('load', async () => {
    const w = iframe.contentWindow;
    app = w.PDFViewerApplication;
    await app.initializedPromise;
    const bus = app.eventBus;
    bus.on('pagesinit', () => {
      // put the saved highlights back; each page's editor layer picks up its own as it renders
      const storage = app.pdfDocument.annotationStorage;
      (o.highlights || []).forEach((h, i) => {
        const id = 'bkhl_' + i;
        storage.setValue(id, { ...h, id, isClone: true });
      });
      storage.resetModified();
      const n = Math.min(Math.max(1, o.page || 1), app.pagesCount || 1);
      app.pdfViewer.currentPageNumber = n;
    });
    // the first page is on screen: the placeholder can go
    bus.on('pagerendered', () => { if (!shown && !closed) { shown = true; seen(); beat = setInterval(clock.tick, 10000); o.onReady?.(app.pagesCount) } });
    bus.on('pagechanging', ({ pageNumber }) => {
      if (pageNumber && pageNumber !== lastPage) { lastPage = pageNumber; clock.turn(pageNumber, app.pdfViewer.spreadMode > 0); o.onPage?.(pageNumber) }
    });
    for (const ev of ['editingstateschanged', 'annotationeditormodechanged', 'switchannotationeditormode'])
      bus.on(ev, () => { clearTimeout(checkHL.t); checkHL.t = setTimeout(checkHL, 600) });
    timer = setInterval(checkHL, 4000);
    for (const ev of ['pointermove', 'pointerdown', 'wheel', 'touchmove', 'keydown', 'scroll']) w.addEventListener(ev, clock.active, { capture: true, passive: true });
    // clicks while reading also keep the Google sign-in fresh
    if (o.onGesture) w.addEventListener('click', o.onGesture, true);
    // keyboard: Esc in the viewer (with nothing selected) goes back to the shelf
    w.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !w.document.querySelector('.editToolbar, #findbar:not(.hidden), dialog[open]') && !app.pdfViewer?.annotationEditorUIManager?.hasSelection) close();
    });
    try {
      const data = o.data instanceof Uint8Array ? o.data : new Uint8Array(o.data);
      await app.open({ data, filename: (o.title || 'book') + '.pdf' });
    } catch (e) {
      console.error(e);
      if (!closed) o.onError?.(e);
    }
  }, { once: true });

  iframe.src = VIEWER + '#zoom=page-width';

  function close() {
    if (closed) return;
    closed = true;
    try { checkHL() } catch (e) {}
    clock.stop();
    clearInterval(timer); clearInterval(beat);
    document.removeEventListener('visibilitychange', seen);
    document.removeEventListener('webviewerloaded', onLoaded);
    try { app?.close?.() } catch (e) {}
    frameWrap.replaceChildren();
    box.hidden = true;
    current = null;
    o.onClose?.({ page: lastPage, left: clock.left() });
  }
  const flush = () => { clock.tick(); try { checkHL() } catch (e) {} };
  current = { close, flush };
  return current;
}

export function closeReader() { current?.close() }
export function flushReader() { current?.flush() }
