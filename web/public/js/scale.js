// Axis ticks. No DOM: tested by web/test.

// Round tick values (1, 2 or 5 times a power of ten) covering min..max in about n steps.
export function niceTicks(min, max, n = 5) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / n, mag = 10 ** Math.floor(Math.log10(raw)), f = raw / mag;
  const step = (f >= 7.5 ? 10 : f >= 3.5 ? 5 : f >= 1.5 ? 2 : 1) * mag;
  const out = [];
  for (let v = Math.floor(min / step) * step; v <= Math.ceil(max / step) * step + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

const HOURS = [1, 2, 3, 6, 12, 24, 48, 168, 336];

// Time ticks on whole hours or local midnights within t0..t1 (ms), at least minPx apart over widthPx.
// daily tells the caller to label dates rather than times.
export function timeTicks(t0, t1, widthPx, minPx = 80) {
  const hours = HOURS.find((h) => (widthPx * h * 36e5) / (t1 - t0) >= minPx) ?? HOURS.at(-1);
  const ticks = [];
  const t = new Date(t0);
  t.setHours(0, 0, 0, 0);
  while (t.getTime() <= t1) {
    if (t.getTime() >= t0) ticks.push(t.getTime());
    if (hours < 24) t.setHours(t.getHours() + hours); else t.setDate(t.getDate() + hours / 24);
  }
  return { ticks, daily: hours >= 24 };
}

// Decimals that tell ticks apart: 0 for steps of 1 or more, 1 for 0.5, 2 for 0.05, ...
export function tickDecimals(ticks) {
  if (ticks.length < 2) return 0;
  return Math.max(0, -Math.floor(Math.log10(ticks[1] - ticks[0]) + 1e-9));
}

export const MIN_STEP_S = 10;
export const MIN_VIEW_MS = 10 * 60_000;
const POINTS = 300;

// History's step for a window: about 300 points, never under the 10 s the inverter is read at.
export function stepFor(spanMs) {
  return Math.max(MIN_STEP_S, Math.ceil(spanMs / 1000 / POINTS));
}

// The window [from, to] made to fit inside bounds and to span at least MIN_VIEW_MS, in whole
// milliseconds (the API takes integers).
export function clampView([from, to], [lo, hi]) {
  const span = Math.round(Math.min(Math.max(to - from, MIN_VIEW_MS), hi - lo));
  const start = Math.round(Math.min(Math.max(from + (to - from) / 2 - span / 2, lo), hi - span));
  return [start, start + span];
}

// The window scaled by factor (under 1 zooms in) around atMs, kept inside bounds.
export function zoomAround(view, atMs, factor, bounds) {
  const [from, to] = view;
  return clampView([atMs - (atMs - from) * factor, atMs + (to - atMs) * factor], bounds);
}
