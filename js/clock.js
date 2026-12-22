// Counts reading, not just an open book.
// - The clock stops 3 minutes after the last scroll, click, key or page turn.
// - If a page is turned within a minute of coming back, the wait was reading: up to 8 minutes of it counts.
// - A page counts towards your speed once, when you go on to the next one after at least 8 seconds on it.
export const IDLE = 3 * 60e3, TURN = 8 * 60e3, SKIM = 8e3;

// onTime(seconds read, pages finished, seconds spent on those pages)
export function readingClock({ page = 1, carry = 0, now = Date.now, onTime }) {
  let running = false, last = 0, credited = 0, cur = page, dwell = carry, owed = 0, owedAt = 0;
  const seen = new Set();
  const add = ms => { if (ms > 0) { dwell += ms; onTime(ms / 1000, 0, 0) } };
  const settle = () => { const g = Math.min(now() - last, IDLE); add(g - credited); credited = Math.max(credited, g) };
  const mark = () => { const gap = now() - last; settle(); if (gap > IDLE) { owed = Math.min(gap, TURN) - IDLE; owedAt = now() } last = now(); credited = 0 };
  return {
    start() { if (!running) { running = true; last = now(); credited = 0; owed = 0 } },
    stop() { if (running) { settle(); running = false } },
    tick() { if (running) settle() },
    active() { if (running && now() - last > 1000) mark() },
    turn(p, spread) {
      if (p === cur) return;
      if (running) { mark(); if (owed && now() - owedAt < 60e3) add(owed); owed = 0 }
      const step = p - cur;
      if ((step === 1 || step === 2) && dwell >= SKIM) { onTime(0, seen.has(cur) ? 0 : spread && step === 2 ? 2 : 1, dwell / 1000); seen.add(cur) }
      cur = p; dwell = 0;
    },
    left() { return { page: cur, ms: Math.round(dwell) } }, // the unfinished page, carried into the next sitting
  };
}
