// Opening PDFs outside the reader: a picture of a page, the page count, and the words on every page.
import { tidy } from './marks.js?v=8';

let pdfjs = null;
const at = p => new URL('../viewer/web/' + p, import.meta.url).href;
async function load() {
  if (!pdfjs) { pdfjs = await import('../viewer/build/pdf.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = new URL('../viewer/build/pdf.worker.mjs', import.meta.url).href }
  return pdfjs;
}
// Hands PDF.js the parts of the file it asks for, from this device or from Drive, so a large book
// is never held in memory whole. lib is the PDF.js that will use it (the reader has its own).
export function transport(lib, src, name, onFail) {
  const t = new lib.PDFDataRangeTransport(src.size, null, false, name || null);
  t.requestDataRange = (b, e) => { src.read(b, Math.min(e, src.size)).then(u => t.onDataRange(b, u), x => onFail?.(x)) };
  return t;
}
export const RANGE = { rangeChunkSize: 1 << 18, disableStream: true };
export async function openDoc(src) {
  const lib = await load(); let fail; const failed = new Promise((_, r) => fail = r); failed.catch(() => {});
  const task = lib.getDocument({ range: transport(lib, src, '', fail), ...RANGE, disableAutoFetch: true, isEvalSupported: false, wasmUrl: at('wasm/'), iccUrl: at('iccs/'), cMapUrl: at('cmaps/'), cMapPacked: true, standardFontDataUrl: at('standard_fonts/') });
  task.onPassword = () => fail(new Error('locked'));
  const close = () => task.destroy().catch(() => {});
  try { return { doc: await Promise.race([task.promise, failed]), failed, close } } catch (e) { close(); throw e }
}
export async function picture(doc, n, width = 1200, quality = .85) {
  const p = await doc.getPage(Math.max(1, Math.min(n, doc.numPages))), v = p.getViewport({ scale: width / p.getViewport({ scale: 1 }).width }), c = document.createElement('canvas');
  c.width = v.width; c.height = v.height;
  await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', quality)); c.width = 0; p.cleanup(); return blob;
}
// the PDF's own list of chapters: [{ title, page, deep }], deep = one level down
export async function outline(doc) {
  let list = await doc.getOutline().catch(() => null); if (!list?.length) return [];
  if (list.length < 4 && list.some(x => x.items?.length > 2)) list = list.flatMap(x => x.items?.length ? x.items : [x]); // the whole book under one heading
  const flat = list.flatMap(x => [[x, false], ...(x.items || []).map(y => [y, true])]).slice(0, 400), out = [];
  for (const [x, deep] of flat) try {
    const d = typeof x.dest === 'string' ? await doc.getDestination(x.dest) : x.dest; if (!d) continue;
    const n = Number.isInteger(d[0]) ? d[0] + 1 : await doc.getPageIndex(d[0]) + 1; if (tidy(x.title)) out.push({ title: tidy(x.title).slice(0, 160), page: n, ...(deep && { deep }) });
  } catch (e) {}
  return out.map((c, i) => [c, i]).sort((a, b) => a[0].page - b[0].page || a[1] - b[1]).map(x => x[0]);
}
// a picture of one highlighted area, for books that are scans and so have no words to show
export async function cutting(doc, h) {
  const p = await doc.getPage(h.pageIndex + 1), one = p.getViewport({ scale: 1 }), a = one.convertToViewportPoint(h.rect[0], h.rect[3]), b = one.convertToViewportPoint(h.rect[2], h.rect[1]);
  const x = Math.max(0, Math.min(a[0], b[0]) - 6), y = Math.max(0, Math.min(a[1], b[1]) - 5), w = Math.min(one.width - x, Math.abs(b[0] - a[0]) + 12), t = Math.min(one.height - y, Math.abs(b[1] - a[1]) + 10), k = Math.min(4, 1200 / w), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(t * k); await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: p.getViewport({ scale: k, offsetX: -x * k, offsetY: -y * k }) }).promise;
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .85)); p.cleanup(); return blob;
}
// every page's words, and any highlights already inside the PDF (made in Edge, Acrobat or Preview)
export async function harvest(doc, wait) {
  const pages = [], marks = [];
  for (let n = 1; n <= doc.numPages; n++) {
    if (wait && await wait()) return null;
    const p = await doc.getPage(n);
    try { pages.push(tidy((await p.getTextContent()).items.map(i => (i.str || '') + (i.hasEOL ? '\n' : '')).join(''))) } catch (e) { pages.push('') }
    try {
      for (const a of await p.getAnnotations()) if (a.subtype === 'Highlight') {
        const text = tidy(a.overlaidText), note = tidy(a.contentsObj?.str);
        if (text || note) marks.push({ pageIndex: n - 1, rect: a.rect, color: a.color ? Array.from(a.color) : null, text, note, own: true });
      }
    } catch (e) {}
    p.cleanup();
  }
  return { pages, marks };
}
