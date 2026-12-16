// What every chart shares: the SVG with its y grid, and the tooltip.
import { el, svg, text } from "../dom.js";
import { num } from "../format.js";
import { niceTicks, tickDecimals } from "../scale.js";

// An SVG as wide as plot, with gridlines and labels for yTicks (yFmt, or as many decimals as the
// step needs); y maps a value to its pixel row.
export function frame(plot, height, margin, yTicks, yFmt, label) {
  const decimals = tickDecimals(yTicks);
  const fmt = yFmt ?? ((v) => num(v, decimals));
  const width = plot.clientWidth;
  const root = svg("svg", { viewBox: `0 0 ${width} ${height}`, height, role: "img", "aria-label": label });
  const lo = yTicks[0], hi = yTicks.at(-1);
  const y = (v) => margin.t + (1 - (v - lo) / (hi - lo)) * (height - margin.t - margin.b);
  for (const t of yTicks) {
    svg("line", {
      x1: margin.l, x2: width - margin.r, y1: y(t), y2: y(t),
      stroke: t === 0 ? "var(--axis)" : "var(--grid)", "stroke-width": 1, "shape-rendering": "crispEdges",
    }, root);
    text(svg("text", { x: margin.l - 8, y: y(t) + 4, "text-anchor": "end" }, root), fmt(t));
  }
  return { root, width, y };
}

export const ticksFor = (values, min, max) => niceTicks(min ?? Math.min(0, ...values), max ?? Math.max(0, ...values));

// One tooltip per plot: a heading, then a row per series (value first, its detail, then its name).
// It stays inside the plot, and a tap outside the plot hides it (a touch leaves no hover to end).
export function tooltip(plot) {
  const tip = plot.querySelector(".tip") ?? el("div", { class: "tip", role: "status" }, plot);
  if (!plot.dataset.tapAway) {
    plot.dataset.tapAway = "1";
    document.addEventListener("pointerdown", (ev) => {
      if (!plot.contains(ev.target)) plot.querySelector(".tip")?.style.setProperty("display", "none");
    });
  }
  return {
    show(x, heading, rows) {
      tip.replaceChildren();
      text(el("div", { class: "when" }, tip), heading);
      for (const r of rows) {
        const row = el("div", { class: "row" }, tip);
        el("span", { class: "lkey", style: `background:${r.color}` }, row);
        text(el("strong", {}, row), r.value);
        if (r.detail) text(el("span", { class: "detail" }, row), r.detail);
        text(el("span", {}, row), r.name);
      }
      tip.style.display = "block";
      const w = tip.offsetWidth, max = plot.clientWidth;
      const left = x + 14 + w > max ? x - 14 - w : x + 14;
      tip.style.left = `${Math.max(0, Math.min(left, max - w))}px`;
      tip.style.top = "8px";
    },
    hide() {
      tip.style.display = "none";
    },
  };
}
