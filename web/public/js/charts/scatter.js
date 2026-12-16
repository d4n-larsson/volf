// Points of two measures (one dot per row), with an optional straight line through them, and a
// tooltip per dot (hover, focus, or a tap that stays until a tap elsewhere).
import { empty, svg, text } from "../dom.js";
import { num } from "../format.js";
import { niceTicks, tickDecimals } from "../scale.js";
import { frame, tooltip } from "./frame.js";

const MARGIN = { t: 12, r: 16, b: 36, l: 48 };
const HEIGHT = 260;

// rows; x(row) and y(row) place a dot; line: {a, b} draws y = a + b·x; xLabel names the x axis;
// heading(row) and tipRows(row) fill the tooltip.
export function scatterChart(plot, rows, { x, y, color, line, xLabel, label, heading, tipRows, emptyText }) {
  // A chart in a hidden tab has no width: it is drawn when its tab opens.
  if (!plot.clientWidth) return;
  if (!rows.length) return empty(plot, emptyText);
  const m = MARGIN;
  const xs = rows.map(x), ys = rows.map(y);
  const xTicks = niceTicks(Math.min(...xs), Math.max(...xs), 6);
  const yTicks = niceTicks(Math.min(0, ...ys), Math.max(...ys));
  const { root, width, y: py } = frame(plot, HEIGHT, m, yTicks, undefined, label);
  const x0 = xTicks[0], x1 = xTicks.at(-1);
  const px = (v) => m.l + ((v - x0) / (x1 - x0)) * (width - m.l - m.r);
  const xd = tickDecimals(xTicks);
  for (const tk of xTicks) {
    text(svg("text", { x: px(tk), y: HEIGHT - 20, "text-anchor": "middle" }, root), num(tk, xd));
  }
  text(svg("text", { x: m.l + (width - m.l - m.r) / 2, y: HEIGHT - 4, "text-anchor": "middle" }, root), xLabel);
  if (line) {
    svg("line", { x1: px(x0), y1: py(line.a + line.b * x0), x2: px(x1), y2: py(line.a + line.b * x1), stroke: color, "stroke-width": 2, "stroke-opacity": 0.5 }, root);
  }
  const tip = tooltip(plot);
  let shown = null;
  rows.forEach((r) => {
    const g = svg("g", { tabindex: 0 }, root);
    const cx = px(x(r)), cy = py(y(r));
    const dot = svg("circle", { cx, cy, r: 4, fill: color, stroke: "var(--surface)", "stroke-width": 2 }, g);
    svg("circle", { cx, cy, r: 12, fill: "transparent" }, g);
    const show = () => {
      if (shown) shown.setAttribute("r", 4);
      shown = dot;
      dot.setAttribute("r", 6);
      tip.show(cx, heading(r), tipRows(r));
    };
    const hide = () => { dot.setAttribute("r", 4); tip.hide(); };
    g.addEventListener("pointerenter", show);
    g.addEventListener("pointerleave", (ev) => { if (ev.pointerType !== "touch") hide(); });
    g.addEventListener("focus", show);
    g.addEventListener("blur", hide);
  });
  plot.replaceChildren(root, plot.querySelector(".tip"));
}
