// Your reading, week by week: each week is a pile of the days you read, as tall as the time you spent.
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e };
const dayOf = k => new Date(+k.slice(0, 4), +k.slice(4, 6) - 1, +k.slice(6));
const monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x };
const short = d => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

const GOOD = 600; // seconds: a day counts towards the habit once you've read for 10 minutes
// this week, month and quarter so far: days you read, out of the days there have been since the first one recorded
export function spans(days, now = new Date()) {
  const today = new Date(now); today.setHours(0, 0, 0, 0); const by = new Map(); for (const [k, s] of days) by.set(k, (by.get(k) || 0) + s);
  const list = [...by].map(([k, s]) => [dayOf(k), s]).filter(d => d[0] <= today), read = list.filter(d => d[1] >= 60), first = read.length ? new Date(Math.min(...read.map(d => d[0]))) : today;
  return [['This week', monday(today)], ['This month', new Date(today.getFullYear(), today.getMonth(), 1)], ['This quarter', new Date(today.getFullYear(), today.getMonth() - today.getMonth() % 3, 1)]].map(([name, a]) => {
    const from = first > a ? first : a, l = list.filter(d => d[0] >= a); return { name, since: first > a ? first : null, of: Math.round((today - from) / 864e5) + 1, n: l.filter(d => d[1] >= GOOD).length, s: l.reduce((t, d) => t + d[1], 0) };
  });
}

// days: [[yyyymmdd, seconds, book title]]
export function drawRecord(box, { days, finished, dur, plural }) {
  const by = new Map(); for (const [k, s, title] of days) { if (s < 60) continue; const d = by.get(k) || { k, date: dayOf(k), s: 0, books: [] }; d.s += s; d.books.push(title); by.set(k, d) }
  const all = [...by.values()].sort((a, b) => a.k < b.k ? -1 : 1); box.hidden = !all.length; if (!all.length) return;
  const total = all.reduce((s, d) => s + d.s, 0); let run = 0, best = 0, prev = null;
  for (const d of all) { run = prev && Math.round((d.date - prev) / 864e5) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = d.date }
  const today = new Date(); today.setHours(0, 0, 0, 0); const live = Math.round((today - prev) / 864e5) <= 1 ? run : 0, year = today.getFullYear();
  const say = [`${dur(total)} over ${plural(all.length, 'day')}.`, live > 1 ? `You’ve read ${live} days in a row${live === best ? ', your longest run yet' : `; your longest run is ${best}`}.` : best > 1 && `Your longest run is ${best} days.`, finished && `${plural(finished, 'book')} finished.`].filter(Boolean).join(' ');
  const n = innerWidth <= 760 ? 12 : Math.max(12, Math.min(26, Math.round((monday(today) - monday(all[0].date)) / 6048e5) + 1)), start = monday(today); start.setDate(start.getDate() - 7 * (n - 1));
  const weeks = Array.from({ length: n }, (_, i) => { const a = new Date(start); a.setDate(a.getDate() + 7 * i); return { a, s: 0, d: [] } });
  for (const d of all) { const w = weeks[Math.round((monday(d.date) - start) / 6048e5)]; if (w) { w.d.push(d); w.s += d.s } }
  const top = Math.max(3600, ...weeks.map(w => w.s)), chart = el('div', 'weeks'), tip = el('p', 'wtip'), rest = 'Each block is a day you read. The taller it is, the longer you read.';
  chart.style.setProperty('--n', n); tip.textContent = rest; tip.setAttribute('aria-live', 'polite');
  const list = el('details', 'wlist'), ul = el('ul'); list.append(el('summary', '', 'Show as a list'), ul);
  weeks.forEach((w, i) => {
    const c = el('div', 'wk'), name = i === n - 1 ? 'This week' : 'Week of ' + short(w.a), books = [...new Set(w.d.flatMap(d => d.books))], line = `${name}: ${w.s ? `${dur(w.s)} on ${plural(w.d.length, 'day')}, ${books.join(', ')}` : 'no reading'}`;
    w.d.forEach(d => { const b = el('i'); b.style.height = d.s / top * 100 + '%'; c.prepend(b) });
    c.onpointerenter = () => tip.textContent = line; if (i === n - 1) c.classList.add('is');
    if (w.a.getDate() <= 7 || !i) c.append(el('span', '', w.a.toLocaleDateString('en-GB', { month: 'short' }) + (w.a.getMonth() === 0 && w.a.getFullYear() !== year ? ' ' + w.a.getFullYear() : '')));
    chart.append(c); if (w.s) ul.prepend(el('li', '', line));
  });
  chart.onpointerleave = () => tip.textContent = rest; chart.setAttribute('aria-hidden', 'true');
  const sum = el('table', 'wsum'), body = el('tbody'); sum.append(el('caption', '', 'A day counts once you’ve read for 10 minutes.'), body);
  for (const x of spans(days)) { const r = el('tr'), h = el('th', '', x.name); h.scope = 'row'; if (x.since) h.append(el('small', '', ' since ' + short(x.since))); r.append(h, el('td', '', `${x.n} of ${plural(x.of, 'day')}`), el('td', '', x.s >= 60 ? dur(x.s) : 'No reading yet')); body.append(r) }
  box.replaceChildren(el('h2', '', 'Your reading'), el('p', 'wsay', say), sum, chart, tip, list);
}
