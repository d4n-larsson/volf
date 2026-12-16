// Columns per day (or week): a group of signed columns per row, one tooltip per group.
import { empty, svg, text } from "../dom.js";
import { dateFmt, localDay } from "../format.js";
import { t } from "../i18n.js";
import { frame, ticksFor, tooltip } from "./frame.js";

const MARGIN = { t: 12, r: 16, b: 28, l: 48 };
const HEIGHT = 260;
const GAP = 2;

// A column from base to end with a 4px rounded data end and a square base.
export function barPath(x, w, base, end) {
  const h = Math.abs(end - base);
  if (h < 0.5) return "";
  const r = Math.min(4, w / 2, h), dir = end < base ? 1 : -1;
  return `M${x},${base}V${end + dir * r}Q${x},${end} ${x + r},${end}H${x + w - r}Q${x + w},${end} ${x + w},${end + dir * r}V${base}Z`;
}

// rows: [{day, ...}]; cols: [{up, upName, down?, downName?, color}]: r[up] above zero, r[down] below.
// valueFmt formats a value for the tooltip; tipRows(r), when given, replaces the tooltip's rows.
export function columnChart(plot, rows, cols, { label, byWeek, valueFmt, tipRows, emptyText }) {
  // A chart in a hidden tab has no width: it is drawn when its tab opens.
  if (!plot.clientWidth) return;
  if (!rows.length) return empty(plot, emptyText);
  const m = MARGIN;
  const values = rows.flatMap((r) => cols.flatMap((c) => (c.down ? [r[c.up], -r[c.down]] : [r[c.up]])));
  const { root, width, y } = frame(plot, HEIGHT, m, ticksFor(values), undefined, label);
  const slot = (width - m.l - m.r) / rows.length;
  const bw = Math.max(1, Math.min(24, (slot * 0.8 - GAP * (cols.length - 1)) / cols.length));
  const groupW = bw * cols.length + GAP * (cols.length - 1);
  const labelEvery = Math.ceil(70 / slot);
  const tip = tooltip(plot);
  let shown = null;

  rows.forEach((r, i) => {
    const center = m.l + slot * (i + 0.5);
    const g = svg("g", { tabindex: 0 }, root);
    cols.forEach((c, j) => {
      const bx = center - groupW / 2 + j * (bw + GAP);
      svg("path", { d: barPath(bx, bw, y(0), y(r[c.up])), fill: c.color }, g);
      if (c.down) svg("path", { d: barPath(bx, bw, y(0), y(-r[c.down])), fill: c.color }, g);
    });
    svg("rect", { x: m.l + slot * i, y: m.t, width: slot, height: HEIGHT - m.t - m.b, fill: "transparent" }, g);
    if (i % labelEvery === 0) {
      text(svg("text", { x: center, y: HEIGHT - 8, "text-anchor": "middle" }, root), dateFmt.format(localDay(r.day)));
    }
    const date = dateFmt.format(localDay(r.day));
    const heading = byWeek ? t("weekOf", { date }) : date;
    const show = () => {
      if (shown) shown.style.opacity = 1;
      shown = g;
      g.style.opacity = 0.8;
      tip.show(center, heading, tipRows ? tipRows(r) : cols.flatMap((c) => [
        { color: c.color, name: c.upName, value: valueFmt(r[c.up]) },
        ...(c.down ? [{ color: c.color, name: c.downName, value: valueFmt(r[c.down]) }] : []),
      ]));
    };
    const hide = () => { g.style.opacity = 1; tip.hide(); };
    g.addEventListener("pointerenter", show);
    // A finger lifted also leaves: then the tooltip stays until a tap elsewhere.
    g.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch") hide(); });
    g.addEventListener("focus", show);
    g.addEventListener("blur", hide);
  });
  plot.replaceChildren(root, plot.querySelector(".tip"));
}
