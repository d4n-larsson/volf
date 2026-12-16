// What the data says you could act on: the base load, and what the timing of your use costs.
import { isoDay, localDay } from "./format.js";

const QUARTER_MS = 15 * 60_000;

// The house's base load in W: each night's lowest 5-minute average from 01 to 05, the median over
// the nights (rows from /api/history at a 300 s step), or null before the first night.
export function baseLoad(rows) {
  const nights = new Map();
  for (const r of rows) {
    const d = new Date(r.ms);
    if (d.getHours() < 1 || d.getHours() >= 5 || r.load_w == null) continue;
    nights.set(isoDay(d), Math.min(nights.get(isoDay(d)) ?? Infinity, r.load_w));
  }
  const v = [...nights.values()].sort((a, b) => a - b);
  if (!v.length) return null;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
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
