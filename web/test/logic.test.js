// The client's pure logic: node --test (from web/: npm test). No dependencies.
import assert from "node:assert/strict";
import { test } from "node:test";
import { barPath } from "../public/js/charts/columns.js";
import { niceTicks, tickDecimals, timeTicks } from "../public/js/scale.js";
import { monthly, weekly } from "../public/js/series.js";
import { baseLoad, timing } from "../public/js/insights.js";

test("niceTicks covers the range in round steps", () => {
  assert.deepEqual(niceTicks(-7.3, 9.1), [-8, -6, -4, -2, 0, 2, 4, 6, 8, 10]);
  assert.deepEqual(niceTicks(0, 100), [0, 20, 40, 60, 80, 100]);
  assert.deepEqual(niceTicks(0, 0), [-1, -0.5, 0, 0.5, 1]);
});

test("timeTicks: hours for a day, local midnights for a week", () => {
  const t0 = new Date(2026, 11, 1, 13, 35).getTime();
  const day = timeTicks(t0, t0 + 864e5, 900);
  assert.equal(day.daily, false);
  assert.ok(day.ticks.every((t) => t >= t0 && new Date(t).getMinutes() === 0));
  const week = timeTicks(t0, t0 + 7 * 864e5, 900);
  assert.equal(week.daily, true);
  assert.equal(week.ticks.length, 7);
  assert.ok(week.ticks.every((t) => new Date(t).getHours() === 0));
});

test("weekly sums days into their Monday", () => {
  const day = (d, pv) => ({ day: d, pv_kwh: pv, load_kwh: 1, import_kwh: 0, export_kwh: 0, charge_kwh: 0, discharge_kwh: 0 });
  // 2026-12-13 is a Sunday, 2026-12-14 a Monday.
  const w = weekly([day("2026-12-12", 1), day("2026-12-13", 2), day("2026-12-14", 4)]);
  assert.deepEqual(w.map((r) => [r.day, r.pv_kwh, r.load_kwh]), [["2026-12-07", 3, 2], ["2026-12-14", 4, 1]]);
});

test("barPath draws nothing for zero and rounds only the data end", () => {
  assert.equal(barPath(0, 10, 100, 100), "");
  assert.match(barPath(0, 10, 100, 50), /^M0,100V54Q0,50 4,50H6Q10,50 10,54V100Z$/);
  assert.match(barPath(0, 10, 100, 150), /^M0,100V146Q0,150 4,150H6Q10,150 10,146V100Z$/);
});

test("tickDecimals shows what tells ticks apart", () => {
  assert.equal(tickDecimals([0, 20, 40]), 0);
  assert.equal(tickDecimals([0, 0.5, 1]), 1);
  assert.equal(tickDecimals([0, 0.05, 0.1]), 2);
  assert.equal(tickDecimals([0, 2, 4]), 0);
});

test("weekly also sums money and unpriced quarters", () => {
  const day = (d, net, unpriced) => ({ day: d, pv_kwh: 0, load_kwh: 0, import_kwh: 0, export_kwh: 0, charge_kwh: 0, discharge_kwh: 0, self_kwh: 0, battery_used_kwh: 0, without_sek: 0, saved_sek: net, spot_sek: net, supplier_sek: 0, energy_tax_sek: 0, grid_fee_sek: 0, vat_sek: 0, import_sek: net, export_sek: 0, net_sek: net, unpriced_quarters: unpriced });
  const w = weekly([day("2026-12-14", 1.5, 0), day("2026-12-15", 2.25, 3)]);
  assert.deepEqual(w.map((r) => [r.day, r.net_sek, r.unpriced_quarters]), [["2026-12-14", 3.75, 3]]);
});

test("both languages have every text, and t fills placeholders", async () => {
  const { STRINGS, setLang, t } = await import("../public/js/i18n.js");
  assert.deepEqual(Object.keys(STRINGS.en).sort(), Object.keys(STRINGS.sv).sort());
  assert.equal(t("updated", { time: "14:15" }), "Uppdaterad 14:15");
  setLang("en");
  assert.equal(t("unpriced", { n: 3 }), "3 quarter hours with grid energy but no known price are left out.");
  setLang("xx");
  assert.equal(t("solar"), "Sol");
});

test("zoom: steps follow the window, views stay inside the range", async () => {
  const { stepFor, clampView, zoomAround, MIN_VIEW_MS } = await import("../public/js/scale.js");
  assert.equal(stepFor(864e5), 288);
  assert.equal(stepFor(60 * 60_000), 12);
  assert.equal(stepFor(15 * 60_000), 10);
  const bounds = [0, 864e5];
  assert.deepEqual(clampView([100, 200], bounds), [0, MIN_VIEW_MS]);
  assert.deepEqual(clampView([432e5, 432e5 + 1000], bounds), [432e5 + 500 - MIN_VIEW_MS / 2, 432e5 + 500 + MIN_VIEW_MS / 2]);
  assert.deepEqual(clampView([-1000, 864e5 + 1000], bounds), bounds);
  assert.deepEqual(zoomAround([0, 864e5], 432e5, 0.5, bounds), [216e5, 648e5]);
  assert.deepEqual(zoomAround([216e5, 648e5], 432e5, 4, bounds), bounds);
  assert.ok(clampView([1000.4, 864e4 + 0.7], bounds).every(Number.isInteger));
});

test("cheapestWindow finds the lowest unbroken run, earliest of equals", async () => {
  const { cheapestWindow } = await import("../public/js/cheapest.js");
  const q = 15 * 60_000;
  const rows = [5, 1, 2, 9, 1, 1, 7].map((v, i) => ({ ms: i * q, v }));
  const v = (r) => r.v;
  assert.deepEqual(cheapestWindow(rows, 1, v), { from: 1 * q, to: 2 * q, avg: 1 });
  assert.deepEqual(cheapestWindow(rows, 2, v), { from: 4 * q, to: 6 * q, avg: 1 });
  assert.deepEqual(cheapestWindow(rows, 3, v), { from: 0, to: 3 * q, avg: 8 / 3 });
  assert.equal(cheapestWindow(rows, 8, v), null);
  // A missing quarter breaks a run.
  const gap = [{ ms: 0, v: 1 }, { ms: 2 * q, v: 1 }, { ms: 3 * q, v: 3 }];
  assert.deepEqual(cheapestWindow(gap, 2, v), { from: 2 * q, to: 4 * q, avg: 2 });
});

test("flow: speed follows power, words follow direction", async () => {
  const { duration, doing } = await import("../public/js/flow.js");
  assert.equal(duration(100), 2.97);
  assert.equal(duration(6000), 0.9);
  assert.equal(duration(-20000), 0.6);
  assert.equal(doing("grid", 800), "importing");
  assert.equal(doing("grid", -800), "exporting");
  assert.equal(doing("battery", -500), "charging");
  assert.equal(doing("battery", 5), "idle");
  assert.equal(doing("house", -700), "using");
});

test("cheapest: what is left of today starts at the current quarter", async () => {
  const { from, quarterStart, cheapestWindow } = await import("../public/js/cheapest.js");
  const q = 15 * 60_000;
  assert.equal(quarterStart(7 * q + 61_000), 7 * q);
  const rows = [9, 1, 1, 8, 2, 2, 2, 9].map((v, i) => ({ ms: i * q, v }));
  const left = from(rows, 3 * q + 5, 8 * q);
  assert.deepEqual(left.map((r) => r.v), [8, 2, 2, 2, 9]);
  // The 1 1 at the start has passed: the cheapest half hour now is 2 2.
  assert.deepEqual(cheapestWindow(left, 2, (r) => r.v), { from: 4 * q, to: 6 * q, avg: 2 });
});

test("monthly splits the import cost into the supplier's and the grid's bill", () => {
  const zero = { pv_kwh: 0, load_kwh: 0, import_kwh: 0, export_kwh: 0, charge_kwh: 0, discharge_kwh: 0, import_sek: 0, export_sek: 0, net_sek: 0,
    self_kwh: 0, battery_used_kwh: 0, without_sek: 0, saved_sek: 0, unpriced_quarters: 0 };
  const day = (d, spot) => ({ ...zero, day: d, import_kwh: 10, spot_sek: spot, supplier_sek: 1, energy_tax_sek: 3, grid_fee_sek: 2, vat_sek: (spot + 6) / 4 });
  const m = monthly([day("2026-11-30", 4), day("2026-12-01", 4), day("2026-12-02", 0)]);
  assert.deepEqual(m.map((r) => [r.month, r.days, r.import_kwh]), [["2026-11", 1, 10], ["2026-12", 2, 20]]);
  assert.equal(m[0].supplier_bill_sek, 6.25);
  assert.equal(m[0].grid_bill_sek, 6.25);
  assert.ok(Math.abs(m[1].supplier_bill_sek - (6.25 + 1.25)) < 1e-9);
  assert.ok(Math.abs(m[1].grid_bill_sek - (6.25 + 6.25)) < 1e-9);
});

test("baseLoad: the low end of each night's 5-minute lows from 01 to 05, the median over nights", () => {
  const at = (d, h, m, w) => ({ ms: new Date(2026, 11, d, h, m).getTime(), load_min_w: w });
  assert.equal(baseLoad([]), null);
  assert.equal(baseLoad([at(16, 23, 0, 100), at(17, 0, 30, 100), at(17, 5, 0, 100)]), null);
  // Ten steps a night: the 10th percentile is the lowest; a heater cycling on lifts none of the lows.
  const night = (d, lows) => lows.map((w, i) => at(d, 1 + (i >> 2), (i % 4) * 15, w));
  const rows = [...night(17, [700, 650, 720, 6000, 690, 710, 705, 640, 715, 6400]), ...night(18, [800, 780, 790, 810, 820, 805, 795, 785, 815, 800]), ...night(19, [600, 610, 620, 630, 640, 650, 660, 670, 680, 690])];
  assert.equal(baseLoad(rows), 640);
  assert.equal(baseLoad(night(17, [700, 650])), 650);
});

test("timing compares what you paid with using power evenly over each fully priced day", () => {
  const day = (d) => new Date(2026, 11, d).getTime();
  const quarters = (d, n, price) => Array.from({ length: n }, (_, i) => ({ ms: day(d) + i * 9e5, total_sek_per_kwh: price(i) }));
  const prices = [...quarters(15, 96, () => 9), ...quarters(16, 96, (i) => (i < 48 ? 1 : 3)), ...quarters(17, 40, () => 2)];
  const now = day(17) + 40 * 9e5;
  const d16 = { day: "2026-12-16", import_kwh: 10, import_sek: 15 }, d17 = { day: "2026-12-17", import_kwh: 5, import_sek: 12 };
  assert.deepEqual(timing([d16], prices, now), { paid: 1.5, even: 2, kr: -5 });
  // Today counts with its prices up to now.
  const both = timing([d16, d17], prices, now);
  assert.ok(Math.abs(both.even - 2) < 1e-9 && Math.abs(both.paid - 27 / 15) < 1e-9 && Math.abs(both.kr + 3) < 1e-9);
  // A day whose prices start after midnight (the range's first day) is left out.
  assert.equal(timing([{ day: "2026-12-15", import_kwh: 4, import_sek: 40 }], prices.slice(10), now), null);
  const daily = [d16];
  assert.equal(timing(daily, []), null);
});
