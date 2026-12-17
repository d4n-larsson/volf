// What the data says you could act on: the base load, and what the timing of your use costs.
import { isoDay, localDay } from "./format.js";

const QUARTER_MS = 15 * 60_000;

// The house's base load in W: from 01 to 05 each night, the low end (10th percentile) of the
// 5-minute steps' lowest readings, and the median over the nights (rows from /api/history at a
// 300 s step); null before the first night. Not the steps' averages: a load that cycles every few
// minutes (a water heater on its thermostat) lifts every 5-minute average far above what is always on.
export function baseLoad(rows) {
  const nights = new Map();
  for (const r of rows) {
    const d = new Date(r.ms);
    if (d.getHours() < 1 || d.getHours() >= 5 || r.load_min_w == null) continue;
    const k = isoDay(d);
    if (!nights.has(k)) nights.set(k, []);
    nights.get(k).push(r.load_min_w);
  }
  const lows = [...nights.values()].map((v) => v.sort((a, b) => a - b)[Math.floor((v.length - 1) * 0.1)]).sort((a, b) => a - b);
  if (!lows.length) return null;
  const m = lows.length >> 1;
  return lows.length % 2 ? lows[m] : (lows[m - 1] + lows[m]) / 2;
}

// What you paid per kWh against the price of using power evenly over each day (the mean of its
// quarter hours' full price, up to now), in kr/kWh, and what the timing cost in kr (below 0: saved).
// Only days whose prices cover them from midnight count. Null without such a day.
// ponytail: import_kwh includes quarters without a price, which import_sek leaves out; rare.
export function timing(daily, prices, now = Date.now()) {
  const days = new Map();
  for (const p of prices) {
    if (p.ms >= now) continue;
    const k = isoDay(new Date(p.ms));
    const a = days.get(k) ?? { sum: 0, n: 0, first: p.ms, last: p.ms };
    a.sum += p.total_sek_per_kwh;
    a.n += 1;
    a.first = Math.min(a.first, p.ms);
    a.last = Math.max(a.last, p.ms);
    days.set(k, a);
  }
  let kwh = 0, paid = 0, even = 0;
  for (const d of daily) {
    const a = days.get(d.day);
    if (!a || d.import_kwh <= 0) continue;
    const start = localDay(d.day), next = new Date(start);
    next.setDate(next.getDate() + 1);
    if (a.first !== start.getTime() || a.last + QUARTER_MS < Math.min(next.getTime(), now)) continue;
    kwh += d.import_kwh;
    paid += d.import_sek;
    even += (d.import_kwh * a.sum) / a.n;
  }
  return kwh > 0 ? { paid: paid / kwh, even: even / kwh, kr: paid - even } : null;
}
