// Lines over time with a crosshair tooltip (pointer, or focus and arrow keys), an optional band
// from each step's lowest to highest value, and zooming: drag across the plot, or + and − on a
// focused chart (Escape goes back).
import { empty, svg, text } from "../dom.js";
import { dateFmt, fullFmt, timeFmt } from "../format.js";
import { t } from "../i18n.js";
import { timeTicks } from "../scale.js";
import { frame, ticksFor, tooltip } from "./frame.js";

const MARGIN = { t: 12, r: 64, b: 28, l: 48 };
// Under this width (a phone) the lines' end labels give their room to the plot; the legend names them.
const NARROW_PX = 520;
const DRAG_PX = 8;
let clipIds = 0;

// rows: [{ms, ...}]; series: [{name, color, get(row), lo?(row), hi?(row)}]; range: [fromMs, toMs],
// the x axis, so missing data shows as missing. A gap over 2.5 steps breaks the lines. steps: each
// value holds for its interval (ms to ms + stepMs), drawn as a step line. A series may bring its
// own rows, steps and stepMs (a forecast beside measurements). A row whose value is null (not
// measured then) is left out, so the line breaks there. marker: a time to mark ("now").
// bands: [{from, to, label}] marks stretches of time behind the lines (the cheapest hours).
// rangeFmt(lo, hi) words a band in the tooltip. onZoom(fromMs, toMs) asks for a window,
// onZoom(null) for none; zoomBy(factor, atMs) for one scaled around a time.
export function lineChart(plot, rows, series, {
  range, height = 260, yMin, yMax, yFmt, valueFmt, rangeFmt, label, stepMs, steps = false, marker, bands = [],
  onZoom, zoomBy, emptyText = t("noSamples"),
}) {
  // A chart in a hidden tab has no width: it is drawn when its tab opens.
  if (!plot.clientWidth) return;
  const lines = series
    .map((s) => ({
      ...s,
      own: s.rows != null,
      rows: (s.rows ?? rows).filter((r) => s.get(r) != null && (!s.lo || (s.lo(r) != null && s.hi(r) != null))),
      steps: s.steps ?? steps,
      stepMs: s.stepMs ?? stepMs,
    }))
    .filter((s) => s.rows.length);
  if (!lines.length) return empty(plot, emptyText);
  const primary = lines.find((s) => !s.own) ?? lines[0];
  const narrow = plot.clientWidth < NARROW_PX;
  const m = narrow ? { ...MARGIN, r: 16 } : MARGIN;
  const values = lines.flatMap((s) => s.rows.flatMap((r) => (s.lo ? [s.get(r), s.lo(r), s.hi(r)] : [s.get(r)])));
  const { root, width, y } = frame(plot, height, m, ticksFor(values, yMin, yMax), yFmt, label);
  const [t0, t1] = range;
  const plotW = width - m.l - m.r;
  const x = (ms) => m.l + ((ms - t0) / (t1 - t0)) * plotW;

  const { ticks, daily } = timeTicks(t0, t1, plotW);
  for (const tk of ticks) {
    text(svg("text", { x: x(tk), y: height - 8, "text-anchor": "middle" }, root), (daily ? dateFmt : timeFmt).format(tk));
  }

  // Data stays inside the plot: a step that began before the window is cut at its edge.
  const clipId = `clip-${++clipIds}`;
  svg("rect", { x: m.l, y: 0, width: plotW, height: height - m.b }, svg("clipPath", { id: clipId }, root));
  const data = svg("g", { "clip-path": `url(#${clipId})` }, root);
  // Bands that touch keep a gap between them; a label that would run into the one before it is left out.
  let labelEnd = -Infinity;
  for (const b of bands.toSorted((p, q) => p.from - q.from)) {
    if (b.to <= t0 || b.from >= t1) continue;
    const bx = x(Math.max(b.from, t0)) + 1, bw = x(Math.min(b.to, t1)) - bx - 1;
    svg("rect", { x: bx, y: m.t, width: Math.max(bw, 1), height: height - m.t - m.b, fill: "var(--s6)", "fill-opacity": 0.12 }, data);
    const half = (b.label.length * 6) / 2 + 4, mid = bx + bw / 2;
    if (bw > 40 && mid - half > labelEnd) {
      text(svg("text", { x: mid, y: height - m.b - 6, "text-anchor": "middle" }, data), b.label);
      labelEnd = mid + half;
    }
  }
  const gapAt = (s, i) => i > 0 && s.rows[i].ms - s.rows[i - 1].ms > s.stepMs * 2.5;

  for (const s of lines.filter((s) => s.lo)) {
    let d = "", seg = [];
    const close = () => {
      if (!seg.length) return;
      d += "M" + seg.map((r) => `${x(r.ms).toFixed(1)},${y(s.hi(r)).toFixed(1)}`).join("L");
      d += "L" + seg.toReversed().map((r) => `${x(r.ms).toFixed(1)},${y(s.lo(r)).toFixed(1)}`).join("L") + "Z";
      seg = [];
    };
    s.rows.forEach((r, i) => { if (gapAt(s, i)) close(); seg.push(r); });
    close();
    svg("path", { d, fill: s.color, "fill-opacity": 0.12, stroke: "none" }, data);
  }

  for (const s of lines) {
    let d = "";
    s.rows.forEach((r, i) => {
      const px = x(r.ms).toFixed(1), py = y(s.get(r)).toFixed(1);
      if (i === 0 || gapAt(s, i)) d += `${i > 0 && s.steps ? `H${x(s.rows[i - 1].ms + s.stepMs).toFixed(1)}` : ""}M${px},${py}`;
      else d += s.steps ? `H${px}V${py}` : `L${px},${py}`;
    });
    if (s.steps) d += `H${x(s.rows.at(-1).ms + s.stepMs).toFixed(1)}`;
    svg("path", { d, fill: "none", stroke: s.color, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, data);
  }

  endLabels(root, lines, x, y, t0, t1, valueFmt, narrow);

  if (marker >= t0 && marker <= t1) {
    svg("line", { x1: x(marker), x2: x(marker), y1: m.t, y2: height - m.b, stroke: "var(--ink-2)", "stroke-width": 1 }, root);
    text(svg("text", { x: x(marker) + 4, y: m.t + 8 }, root), t("nowMarker"));
  }

  const cross = svg("line", { y1: m.t, y2: height - m.b, stroke: "var(--axis)", "stroke-width": 1, visibility: "hidden" }, root);
  const pick = svg("rect", { y: m.t, height: height - m.t - m.b, fill: "var(--ink-2)", "fill-opacity": 0.12, visibility: "hidden" }, root);
  const hit = svg("rect", { x: m.l, y: 0, width: plotW, height, fill: "transparent", tabindex: 0, class: "hit" }, root);
  plot.replaceChildren(root);
  const tip = tooltip(plot);

  const toPx = (ev) => (ev.clientX - root.getBoundingClientRect().left) * (width / root.clientWidth);
  const msAt = (px) => t0 + Math.min(Math.max((px - m.l) / plotW, 0), 1) * (t1 - t0);
  const prows = primary.rows;
  const nearest = (px) => {
    const ms = msAt(px);
    let lo = 0, hi = prows.length - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (prows[mid].ms < ms) lo = mid; else hi = mid; }
    if (primary.steps) return prows[hi].ms <= ms ? hi : lo;
    return Math.abs(prows[lo].ms - ms) < Math.abs(prows[hi].ms - ms) ? lo : hi;
  };
  let focused = prows.length - 1;
  const show = (i) => {
    focused = i;
    const r = prows[i], at = primary.steps ? r.ms + primary.stepMs / 2 : r.ms, cx = x(at);
    cross.setAttribute("x1", cx);
    cross.setAttribute("x2", cx);
    cross.setAttribute("visibility", "visible");
    const heading = fullFmt.format(r.ms) + (primary.steps ? `–${timeFmt.format(r.ms + primary.stepMs)}` : "");
    tip.show(cx, heading, lines.map((s) => {
      const row = s === primary ? r : rowAt(s, at);
      return {
        color: s.color, name: s.name, value: row ? valueFmt(s.get(row)) : "–",
        detail: row && s.lo && rangeFmt ? rangeFmt(s.lo(row), s.hi(row)) : undefined,
      };
    }));
  };
  const hide = () => { cross.setAttribute("visibility", "hidden"); tip.hide(); };

  let dragFrom = null;
  hit.addEventListener("pointerdown", (ev) => {
    if (!onZoom || ev.button !== 0) return;
    dragFrom = toPx(ev);
    hit.setPointerCapture(ev.pointerId);
  });
  hit.addEventListener("pointermove", (ev) => {
    const px = toPx(ev);
    if (dragFrom !== null && Math.abs(px - dragFrom) > DRAG_PX) {
      hide();
      const a = Math.max(Math.min(dragFrom, px), m.l), b = Math.min(Math.max(dragFrom, px), m.l + plotW);
      pick.setAttribute("x", a);
      pick.setAttribute("width", b - a);
      pick.setAttribute("visibility", "visible");
    } else if (dragFrom === null) {
      show(nearest(px));
    }
  });
  hit.addEventListener("pointerup", (ev) => {
    const px = toPx(ev);
    if (dragFrom === null) {
      if (ev.pointerType === "touch") show(nearest(px));
      return;
    }
    const from = dragFrom;
    dragFrom = null;
    pick.setAttribute("visibility", "hidden");
    if (Math.abs(px - from) > DRAG_PX) onZoom(msAt(Math.min(from, px)), msAt(Math.max(from, px)));
    else if (ev.pointerType === "touch") show(nearest(px));
  });
  hit.addEventListener("pointercancel", () => { dragFrom = null; pick.setAttribute("visibility", "hidden"); });
  // A finger lifted also leaves: then the tooltip stays until a tap elsewhere.
  hit.addEventListener("pointerleave", (ev) => { if (dragFrom === null && ev.pointerType !== "touch") hide(); });
  hit.addEventListener("focus", () => show(focused));
  hit.addEventListener("blur", hide);
  hit.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowLeft") show(Math.max(0, focused - 1));
    else if (ev.key === "ArrowRight") show(Math.min(prows.length - 1, focused + 1));
    else if (zoomBy && (ev.key === "+" || ev.key === "=")) zoomBy(0.5, prows[focused].ms);
    else if (zoomBy && ev.key === "-") zoomBy(2, prows[focused].ms);
    else if (onZoom && ev.key === "Escape") onZoom(null);
    else return;
    ev.preventDefault();
  });
}

// A series' row at a time: the step holding it, or the nearest within one and a half steps.
function rowAt(s, ms) {
  let best = null;
  for (const r of s.rows) {
    if (s.steps ? r.ms <= ms && ms < r.ms + s.stepMs : Math.abs(r.ms - ms) <= s.stepMs * 1.5 && (!best || Math.abs(r.ms - ms) < Math.abs(best.ms - ms))) {
      best = r;
      if (s.steps) break;
    }
  }
  return best;
}

// A dot at each line's end inside the window, named there (one series: its value) unless narrow.
// Labels that would collide are left out; the legend still names every line.
function endLabels(root, lines, x, y, t0, t1, valueFmt, narrow) {
  const ends = lines
    .map((s) => {
      const last = s.rows.at(-1), ms = s.steps ? last.ms + s.stepMs : last.ms;
      return { s, last, ms, y: y(s.get(last)) };
    })
    .filter((e) => e.ms >= t0 && e.ms <= t1)
    .sort((a, b) => a.y - b.y);
  let prev = -Infinity;
  for (const e of ends) {
    svg("circle", { cx: x(e.ms), cy: e.y, r: 4, fill: e.s.color, stroke: "var(--surface)", "stroke-width": 2 }, root);
    if (narrow || (lines.length > 1 && e.y - prev < 13)) continue;
    text(svg("text", { x: x(e.ms) + 10, y: e.y + 4 }, root), lines.length > 1 ? e.s.name : valueFmt(e.s.get(e.last)));
    prev = e.y;
  }
}
