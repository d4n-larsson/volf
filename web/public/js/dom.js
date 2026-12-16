// Small DOM builders. Text always goes in through textContent, never innerHTML.

const NS = "http://www.w3.org/2000/svg";

export const $ = (id) => document.getElementById(id);

export function el(tag, attrs = {}, parent) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

export function svg(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

export function text(parent, s) {
  parent.textContent = s;
  return parent;
}

// A legend: a key of mark class ("key" box for bars, "lkey" stroke for lines) beside each name.
export function legend(target, series, mark) {
  target.replaceChildren();
  for (const s of series) {
    const item = el("span", {}, target);
    el("span", { class: mark, style: `background:${s.color}` }, item);
    item.appendChild(document.createTextNode(s.name));
  }
}

export function table(target, head, rows) {
  const t = el("table");
  const tr = el("tr", {}, el("thead", {}, t));
  for (const h of head) text(el("th", {}, tr), h);
  const body = el("tbody", {}, t);
  for (const r of rows) {
    const row = el("tr", {}, body);
    for (const c of r) text(el("td", {}, row), c);
  }
  target.replaceChildren(t);
}

export function empty(plot, message) {
  plot.replaceChildren();
  text(el("div", { class: "empty" }, plot), message);
}

// Small figures: [{label, value, sub}], each a label above its value and a line under it.
export function stats(target, items) {
  target.replaceChildren();
  for (const s of items) {
    const box = el("div", {}, target);
    text(el("div", { class: "label" }, box), s.label);
    text(el("div", { class: "value" }, box), s.value);
    text(el("div", { class: "sub" }, box), s.sub ?? "");
  }
}
