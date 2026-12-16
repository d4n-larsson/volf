// The cheapest stretch of quarter hours. No DOM: tested by web/test.

const QUARTER_MS = 15 * 60_000;

// The unbroken run of `quarters` consecutive quarter hours in rows ([{ms, ...}], in time order)
// with the lowest average value(row): {from, to, avg}, the earliest of equals; null when no run
// that long exists.
export function cheapestWindow(rows, quarters, value) {
  let best = null, sum = 0, start = 0;
  for (let i = 0; i < rows.length; i++) {
    if (i > 0 && rows[i].ms - rows[i - 1].ms !== QUARTER_MS) { start = i; sum = 0; }
    sum += value(rows[i]);
    if (i - start + 1 > quarters) sum -= value(rows[i - quarters]);
    if (i - start + 1 >= quarters) {
      const avg = sum / quarters;
      if (!best || avg < best.avg - 1e-12) best = { from: rows[i - quarters + 1].ms, to: rows[i].ms + QUARTER_MS, avg };
    }
  }
  return best;
}

// The start of the quarter hour ms falls in (quarters start on the clock in Sweden: :00, :15, ...).
export const quarterStart = (ms) => Math.floor(ms / QUARTER_MS) * QUARTER_MS;

// The rows from the quarter now falls in until `end` (exclusive): what is left to choose from.
export function from(rows, nowMs, end) {
  const start = quarterStart(nowMs);
  return rows.filter((r) => r.ms >= start && r.ms < end);
}
