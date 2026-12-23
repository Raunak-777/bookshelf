// Highlights: telling them apart, joining two devices' lists, reading their text, and exporting them.
// A highlight is what PDF.js saves (page, shape, colour) plus: text, note, at (made), m (last changed).

// The shape comes back from PDF.js exactly as it was saved, so it names the highlight on every device.
export const uid = h => h.pageIndex + ':' + (h.rect || []).map(n => Math.round(n)).join(',');
// The viewer may hand a restored highlight back a hair larger or smaller. This finds the saved one it came from, so
// it keeps its name: otherwise it would look like one highlight removed and another made. saved = Map of uid -> highlight
export function original(h, saved, taken = new Set()) {
  const k = uid(h); if (saved.has(k) && !taken.has(k)) return k;
  let best = '', least = 6; // points; lines of text are further apart than this
  for (const [n, o] of saved) if (o.pageIndex === h.pageIndex && !taken.has(n) && o.rect && h.rect) { const d = Math.max(...o.rect.map((v, i) => Math.abs(v - h.rect[i]))); if (d < least) { least = d; best = n } }
  return best;
}
export const inOrder = (a, b) => a.pageIndex - b.pageIndex || (b.rect?.[3] ?? 0) - (a.rect?.[3] ?? 0) || (uid(a) < uid(b) ? -1 : 1);

function newer(a, b) {
  const x = (a.m || 0) - (b.m || 0) || (a.text ? 1 : 0) - (b.text ? 1 : 0) || (JSON.stringify(a) >= JSON.stringify(b) ? 1 : -1);
  const [win, lose] = x > 0 ? [a, b] : [b, a], out = { ...win };
  for (const k of ['text', 'at', 'm']) if (!out[k] && lose[k]) out[k] = lose[k]; // an older version of the site drops these
  if (out.note === undefined && lose.note) out.note = lose.note;
  return out;
}
// Both devices' highlights are kept. hd = { uid: when it was removed } stops a removed one coming back.
export function mergeMarks(x, y) {
  const hd = {}, all = new Map();
  for (const s of [x.hd, y.hd]) for (const [k, t] of Object.entries(s || {})) hd[k] = Math.max(hd[k] || 0, t);
  for (const h of [...(x.hl || []), ...(y.hl || [])]) { const k = uid(h), o = all.get(k); all.set(k, o ? newer(o, h) : h) }
  const hl = [];
  for (const [k, h] of all) { if (hd[k] >= (h.m || 0)) continue; delete hd[k]; hl.push(h) }
  return { hl: hl.sort(inOrder), hd };
}
// what the reader changed, put onto the book
export function applyMarks(b, { set = [], gone = [] }) {
  const t = Date.now(), list = new Map((b.hl || []).map(h => [uid(h), h])), hd = { ...(b.hd || {}) };
  for (const k of gone) if (list.delete(k)) hd[k] = t;
  for (const h of set) { const k = uid(h), o = list.get(k); const x = { ...o, ...h, at: o?.at || h.at || t, m: t }; if (!h.lost) delete x.lost; list.set(k, x); delete hd[k] }
  b.hl = [...list.values()].sort(inOrder); if (Object.keys(hd).length) b.hd = hd; else delete b.hd;
}

// A book given a different PDF keeps every highlight. One whose words aren't in the same place in the new file is
// marked lost: it's listed with its words and note, but not drawn on the page. The original PDF brings it back.
export async function refit(doc, hl, total) {
  const bare = s => tidy(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), out = [];
  for (const h of hl) {
    let fits = doc.numPages === total;
    if (h.text && h.pageIndex < doc.numPages) try { const a = bare(await textUnder(await doc.getPage(h.pageIndex + 1), h)), b = bare(h.text); fits = a === b || a.length > 6 && (b.includes(a) || a.includes(b)) && Math.min(a.length, b.length) > .7 * Math.max(a.length, b.length) } catch (e) { fits = false } else if (h.text) fits = false;
    if (fits === !!h.lost) { const { lost, ...x } = h; out.push(fits ? x : { ...x, lost: true }) } // only the ones that change
  }
  return out;
}

export const tidy = s => String(s || '').normalize('NFKC').replace(/\u00ad/g, '').replace(/(\p{L})-\s*\n\s*(?=\p{Ll})/gu, '$1').replace(/\s+/g, ' ').trim();

// The words under a highlight, for ones saved before their text was kept.
let ruler = null;
export async function textUnder(page, h) {
  const q = h.quadPoints || [], boxes = [];
  for (let i = 0; i + 7 < q.length; i += 8) { const xs = [q[i], q[i + 2], q[i + 4], q[i + 6]], ys = [q[i + 1], q[i + 3], q[i + 5], q[i + 7]]; boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]) }
  if (!boxes.length) return '';
  ruler ??= document.createElement('canvas').getContext('2d'); ruler.font = '100px serif';
  const { items } = await page.getTextContent(); let out = '';
  for (const it of items) {
    if (!it.str) { if (it.hasEOL && out) out += '\n'; continue }
    const [, , , d, x, y] = it.transform, mid = y + Math.abs(d) * .3, row = boxes.filter(b => mid > b[1] && mid < b[3] && x < b[2] && x + it.width > b[0]);
    if (row.length) {
      const k = it.width / (ruler.measureText(it.str).width || 1); let at = 0;
      for (const c of it.str) { const w = ruler.measureText(c).width * k, m = x + at + w / 2; if (row.some(b => m >= b[0] - .5 && m <= b[2] + .5)) out += c; at += w }
    }
    if (it.hasEOL && out) out += '\n';
  }
  return tidy(out);
}

export function toMarkdown(books, listOf) {
  const out = [];
  for (const b of books) {
    const l = listOf(b).filter(h => h.text || h.note); if (!l.length) continue;
    out.push(`# ${b.title}` + (b.author ? `\n${b.author}` : ''));
    for (const h of l) out.push((h.text ? `> ${h.text}\n>\n> Page ${h.pageIndex + 1}` : `Page ${h.pageIndex + 1}`) + (h.note ? `\n\n${h.note}` : ''));
  }
  return out.join('\n\n') + '\n';
}
