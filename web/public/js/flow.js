// Where the power goes right now: solar, grid, battery and house around the inverter, with dots
// running along each line in the direction the power flows, faster the more of it.
import { svg, text } from "./dom.js";
import { power } from "./format.js";
import { t } from "./i18n.js";

// Under this the line rests: a few watts either way is the inverter's own noise.
const IDLE_W = 20;
const HUB = { x: 220, y: 125 };

// Each point, its place, where its name and value go (lx, ly, anchor), and how a sample's power
// maps to flow toward the inverter (positive) or away from it (negative).
// Icons on a 24-unit grid, drawn as strokes in the point's colour.
const ICONS = {
  solar: "M16 12a4 4 0 1 1-8 0a4 4 0 1 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  grid: "M6 22 10 3h4l4 19M3 7h18M5 7v2M19 7v2M8.5 12h7M7.3 17h9.4M10 3l2 4 2-4",
  house: "M3 11 12 3l9 8M5 9.5V21h14V9.5M10 21v-6h4v6",
  battery: "M4 7h13a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2zM22 11v2M11 9l-2 3h3l-2 3",
};

const NODES = [
  { id: "solar", color: "var(--s1)", x: 220, y: 30, lx: 252, ly: 26, anchor: "start", flow: (s) => s.pv_w },
  { id: "grid", color: "var(--s3)", x: 390, y: 125, lx: 420, ly: 168, anchor: "end", flow: (s) => s.grid_w },
  { id: "house", color: "var(--s2)", x: 220, y: 220, lx: 252, ly: 216, anchor: "start", flow: (s) => -s.load_w },
  { id: "battery", color: "var(--s4)", x: 50, y: 125, lx: 20, ly: 168, anchor: "start", flow: (s) => s.battery_w },
];

// Seconds for one dash to travel: slower for a trickle, quicker for kilowatts.
//     duration(100) is 2.97
//     duration(6000) is 0.9
export function duration(w) {
  return Math.round(Math.min(3, Math.max(0.6, 3 - 0.35 * (Math.abs(w) / 1000))) * 100) / 100;
}

// What a point is doing (an i18n key): producing, using, importing, exporting, charging, discharging.
export function doing(id, w) {
  if (Math.abs(w) < IDLE_W) return "idle";
  if (id === "solar") return "producing";
  if (id === "house") return "using";
  if (id === "grid") return w > 0 ? "importing" : "exporting";
  return w > 0 ? "discharging" : "charging";
}

// Draws the diagram in target; the returned function shows a sample (/api/latest) in it.
export function createFlow(target) {
  const root = svg("svg", { viewBox: "0 0 440 250", class: "flow", role: "img" });
  const parts = {};
  for (const n of NODES) {
    svg("line", { x1: n.x, y1: n.y, x2: HUB.x, y2: HUB.y, class: "rail" }, root);
    parts[n.id] = { dots: svg("line", { x1: n.x, y1: n.y, x2: HUB.x, y2: HUB.y, class: "dots", stroke: n.color }, root) };
  }
  svg("circle", { cx: HUB.x, cy: HUB.y, r: 9, class: "hub" }, root);
  for (const n of NODES) {
    svg("circle", { cx: n.x, cy: n.y, r: 20, class: "node", stroke: n.color }, root);
    svg("path", { d: ICONS[n.id], class: "icon", stroke: n.color, transform: `translate(${n.x - 11} ${n.y - 11}) scale(0.92)` }, root);
    parts[n.id].name = svg("text", { x: n.lx, y: n.ly, class: "name", "text-anchor": n.anchor }, root);
    parts[n.id].value = svg("text", { x: n.lx, y: n.ly + 16, class: "value", "text-anchor": n.anchor }, root);
  }
  target.replaceChildren(root);

  return function update(sample) {
    const said = [];
    for (const n of NODES) {
      const w = n.flow(sample), p = parts[n.id], state = doing(n.id, w);
      p.dots.classList.toggle("active", state !== "idle");
      p.dots.style.animationDuration = `${duration(w)}s`;
      // The dots run from the point toward the inverter; flow the other way runs them back.
      p.dots.style.animationDirection = w < 0 ? "reverse" : "normal";
      text(p.name, t(n.id) + (n.id === "battery" ? ` ${sample.soc} %` : ""));
      text(p.value, `${power(w)} · ${t(state).toLowerCase()}`);
      said.push(`${p.name.textContent}: ${p.value.textContent}`);
    }
    root.setAttribute("aria-label", said.join(", "));
  };
}
