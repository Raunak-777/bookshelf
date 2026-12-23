// Everything you've marked, across all your books, as something to read.
import { toMarkdown, inOrder, uid } from './marks.js?v=9';
import { marksIn } from './search.js?v=9';

const $ = s => document.querySelector(s);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e };
const btn = (cls, text, fn) => { const b = el('button', cls, text); b.type = 'button'; if (fn) b.onclick = fn; return b };

// your highlights plus any that were already inside the PDF; one marked in both places is listed once
export function marksOf(b) {
  const mine = b.hl.map(h => ({ ...h, key: uid(h) })), text = new Set(mine.map(h => h.pageIndex + h.text));
  return [...mine, ...(b.pdf ? marksIn(b.pdf) : []).filter(h => !text.has(h.pageIndex + h.text))].sort(inOrder);
}
let only = '', words = '', writing = null, ctx = null;
export function showNotebook(c, id = '') { ctx = c; only = id; words = ''; writing = null; $('#nFind').value = ''; draw(); $('#notes').scrollTop = 0 }
export function drawNotebook(c) { ctx = c; if (!writing) draw() }

const colour = h => h.color ? `rgb(${h.color.map(Math.round)})` : 'rgb(255,240,150)';
function draw() {
  const all = ctx.books().map(b => ({ b, l: marksOf(b) })).filter(x => x.l.length).sort((x, y) => (y.b.t?.h || 0) - (x.b.t?.h || 0)); if (only && !all.some(x => x.b.id === only)) only = '';
  const q = words.trim().toLowerCase(), hit = (b, h) => !q || (h.text + ' ' + (h.note || '') + ' ' + b.title).toLowerCase().includes(q);
  const show = all.filter(x => !only || x.b.id === only).map(x => ({ b: x.b, l: x.l.filter(h => hit(x.b, h)) })).filter(x => x.l.length);
  $('#nAll').hidden = !all.length;
  const tab = (id, text, n) => { const b = btn('', text, () => { only = id; writing = null; draw(); $('#notes').scrollTop = 0 }); b.append(el('span', '', n)); b.setAttribute('aria-pressed', only === id); return b };
  $('#nBooks').replaceChildren(...(all.length > 1 ? [tab('', 'All books', all.reduce((s, x) => s + x.l.length, 0)), ...all.map(x => tab(x.b.id, x.b.title, x.l.length))] : []));
  if (!all.length) { const d = el('div', 'nnone'); d.append(el('h2', '', 'Nothing marked yet'), el('p', '', 'While you read, select a line and choose the highlighter. It’s collected here with its page, so you can find it again without opening the book.')); return $('#nList').replaceChildren(d) }
  if (!show.length) return $('#nList').replaceChildren(el('p', 'nnone', `Nothing you’ve marked mentions “${words.trim()}”.`));
  $('#nList').replaceChildren(...show.map(({ b, l }) => { const s = el('section'); s.append(el('h2', '', b.title), el('p', 'nby', b.author), ...l.map(h => passage(b, h))); return s }));
}
function passage(b, h) {
  const a = el('article'), body = el('div'), acts = el('div', 'nacts'), open = btn('npage', 'Page ' + (h.pageIndex + 1), () => ctx.look(b.id, { page: h.pageIndex + 1, rect: h.rect }));
  open.setAttribute('aria-label', `Open ${b.title} at page ${h.pageIndex + 1}`); open.disabled = !b.pdf || !!h.lost;
  const p = el('p', 'ntext'); if (h.text) { const m = el('mark', '', h.text); m.style.setProperty('--m', colour(h)); p.append(m) } else { // a scan, or not read yet: show a picture of the place itself
    const i = el('span', 'ncut'); i.style.setProperty('--m', colour(h)); p.append(i);
    ctx.cut(b, h).then(u => { const m = new Image(); m.src = u; m.alt = `The marked part of page ${h.pageIndex + 1}`; i.append(m) }, () => i.replaceWith(el('span', 'nwait', `Marked on page ${h.pageIndex + 1}. Open the page to see it.`)));
  }
  body.append(p);
  if (writing === h.key && !h.own) {
    const f = el('form', 'nedit'), t = el('textarea'); t.value = h.note || ''; t.rows = 3; t.setAttribute('aria-label', 'Your note'); t.maxLength = 4000;
    const save = el('button', 'go', 'Save note'); save.type = 'submit'; f.append(t, save, btn('', 'Cancel', () => { writing = null; draw() }));
    f.onsubmit = e => { e.preventDefault(); writing = null; ctx.change(b.id, { set: [{ ...strip(h), note: t.value.trim() }] }) }; t.onkeydown = e => { if (e.key === 'Escape') { e.stopPropagation(); writing = null; draw() } else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) f.requestSubmit() };
    body.append(f); requestAnimationFrame(() => t.focus());
  } else {
    if (h.note) body.append(el('p', 'nnote', h.note)); if (h.lost) body.append(el('p', 'nold', 'From this book’s earlier PDF.'));
    if (h.text) acts.append(btn('', 'Copy', () => navigator.clipboard.writeText(`“${h.text}”\n${b.title}${b.author ? ', ' + b.author : ''}, page ${h.pageIndex + 1}`).then(() => ctx.toast('Copied with its book and page.'), () => ctx.toast('Your browser didn’t allow copying.'))));
    if (!h.own) acts.append(btn('', h.note ? 'Edit note' : 'Add a note', () => { writing = h.key; draw() }), btn('', 'Remove', () => { ctx.change(b.id, { gone: [h.key] }); ctx.toast('Highlight removed.', () => ctx.change(b.id, { set: [strip(h)] })) }));
    else acts.append(el('span', '', 'Marked in the PDF itself'));
    body.append(acts);
  }
  a.append(open, body); return a;
}
const strip = ({ key, own, ...h }) => h;
$('#nFind').oninput = e => { words = e.target.value; writing = null; draw() };
$('#nSave').onclick = () => {
  const list = ctx.books().filter(b => !only || b.id === only), a = el('a'); a.href = URL.createObjectURL(new Blob([toMarkdown(list, marksOf)], { type: 'text/markdown' }));
  a.download = (only ? list[0].title.replace(/[^\p{L}\p{N} ]+/gu, '').slice(0, 60) + ' highlights' : 'My highlights') + '.md'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
