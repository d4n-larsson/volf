// The dashboard: tiles every 10 s, the charts for the chosen range every 60 s.
import * as api from "./api.js";
import { columnChart } from "./charts/columns.js";
import { lineChart } from "./charts/line.js";
import { scatterChart } from "./charts/scatter.js";
import { cheapestWindow, from } from "./cheapest.js";
import { createFlow } from "./flow.js";
import { $, el, legend, stats, table, text } from "./dom.js";
import { dateFmt, fullFmt, isoDay, localDay, monthFmt, num, ore, power, sek, timeFmt } from "./format.js";
import { baseLoad, timing } from "./insights.js";
import { applyStatic, getLang, setLang, t } from "./i18n.js";
import { clampView, stepFor, zoomAround } from "./scale.js";
import { COST, COST_PARTS, ENERGY, ENERGY_KEYS, FORECAST, PRICE, SERIES, SOURCES, STEP_S, STRINGS, TOTAL_PRICE, monthly, weekly } from "./series.js";
import { showCost, showError, showPrice, showSample, status } from "./tiles.js";

const NOW_MS = 10_000;
const RANGE_MS = 60_000;
const QUARTER_MS = 15 * 60_000;

const PAST_MS = 10 * 60_000;

let days = 1;
const showFlow = createFlow($("flow"));
let lastSample = null;
let prices = [];
// The last 400 days from /api/energy, fetched every PAST_MS: the month's and year's savings, and the months table.
let pastDays = [];
let pastFetched = 0;
// The last 7 days in 5-minute steps, fetched with pastDays: the nights' base load.
let pastNights = [];


const sum = (rows, key) => rows.reduce((n, r) => n + r[key], 0);
// A number with its sign, + included: "+10,1", "−4,3".
const signed = (v, digits) => (v > 0 ? "+" : "") + num(v, digits);
const pct = (part, whole) => (whole > 0 ? `${num((100 * part) / whole, 0)} %` : "–");
// A zoomed window [fromMs, toMs] of the time charts, or null for the whole range.
let view = null;
// The chart to give keyboard focus back to after a keyboard zoom redraws it.
let focusAfter = null;

// The range's history window, and the price chart's, which runs on to the end of tomorrow.
function windows() {
  const to = Date.now(), from = to - days * 864e5;
  const end = new Date(to);
  end.setHours(0, 0, 0, 0);
  end.setDate(end.getDate() + 2);
  const tomorrow = new Date(end);
  tomorrow.setDate(tomorrow.getDate() - 1);
  const today = new Date(tomorrow);
  today.setDate(today.getDate() - 1);
  return {
    history: [from, to],
    prices: [from, end.getTime()],
    tomorrow: [tomorrow.getTime(), end.getTime()],
    today: [today.getTime(), tomorrow.getTime()],
  };
}

function setView(v) {
  view = v ? clampView(v, windows().prices) : null;
  $("reset-zoom").hidden = !view;
  refreshRange();
}

// Zooming for the chart with this id, whose window is shown: drag, + and −, Escape.
function zoomFor(id, shown) {
  return {
    onZoom: (from, to) => {
      if (from === null) focusAfter = id;
      setView(from === null ? null : [from, to]);
    },
    zoomBy: (factor, atMs) => {
      focusAfter = id;
      setView(zoomAround(shown, atMs, factor, windows().prices));
    },
  };
}

async function refreshNow() {
  const [sample, today] = await Promise.allSettled([api.latest(), api.energy(1)]);
  if (sample.status === "fulfilled") {
    lastSample = sample.value;
    showSample(lastSample);
    showFlow(lastSample);
  }
  else showError(sample.reason);
  if (today.status === "fulfilled") showCost(today.value.at(-1));
  showPrice(prices);
}

function drawHistory(hist, stepS, range) {
  const stepMs = stepS * 1000;
  const kw = SERIES.map((s) => {
    const base = s.key.slice(0, -2);
    return {
      ...s,
      get: (r) => r[s.key] / 1000,
      lo: (r) => r[`${base}_min_w`] / 1000,
      hi: (r) => r[`${base}_max_w`] / 1000,
    };
  });
  lineChart($("power"), hist, kw, {
    label: t("powerOverTime"),
    range,
    valueFmt: (v) => `${num(v, 2)} kW`,
    rangeFmt: (lo, hi) => `${num(lo, 2)}–${num(hi, 2)}`,
    stepMs,
    ...zoomFor("power", range),
  });
  lineChart($("soc"), hist, [{ name: t("batteryCharge"), color: "var(--s4)", get: (r) => r.soc }], {
    label: t("batteryOverTime"),
    range,
    height: 160, yMin: 0, yMax: 100,
    valueFmt: (v) => `${v} %`,
    stepMs,
    ...zoomFor("soc", range),
  });
  table($("power-table"), [t("colTime"), ...["colSolar", "colHouse", "colGrid", "colBattery"].map((k) => `${t(k)} kW`), t("colSoc")],
    hist.toReversed().map((r) => [fullFmt.format(r.ms), ...SERIES.map((s) => num(r[s.key] / 1000, 2)), String(r.soc)]));
}

// The price chart runs from the range's start to the end of tomorrow (unless zoomed), so tomorrow's prices show.
function drawPrices(range, bands) {
  const lines = [
    { ...PRICE, get: (r) => r.sek_per_kwh * 100 },
    { ...TOTAL_PRICE, get: (r) => r.total_sek_per_kwh * 100 },
  ];
  lineChart($("price"), prices, lines, {
    label: t("priceOverTime"),
    range,
    height: 200,
    valueFmt: (v) => `${num(v, 1)} öre`,
    stepMs: QUARTER_MS,
    steps: true,
    marker: Date.now(),
    emptyText: t("noPrices"),
    bands,
    ...zoomFor("price", range),
  });
  table($("price-table"), [t("colFrom"), t("colSpot"), t("colTotal")],
    prices.toReversed().map((p) => [fullFmt.format(p.ms), num(p.sek_per_kwh * 100, 2), num(p.total_sek_per_kwh * 100, 2)]));
}

const kwhOf = (rows, [from, to]) => rows.filter((r) => r.ms >= from && r.ms < to).reduce((sum, r) => sum + r.pv_w / 4000, 0);

// Forecast against actual solar, over the price chart's window, and today's and tomorrow's totals.
// todayRow: today's /api/energy row (none before the day's first quarter hour), for today's actual kWh.
// snow: SMHI's latest snow depth near the house, or undefined.
function drawSolar(forecastRows, hist, histStepS, range, aheadRows, todayRow, snow) {
  const w = windows();
  const has = aheadRows.length > 0;
  $("solar-note").hidden = has;
  $("solar-stats").hidden = !has;
  if (has) {
    const actual = todayRow ? todayRow.pv_kwh : 0;
    stats($("solar-stats"), [
      { label: t("solarToday"), value: `${num(actual)} kWh`, sub: t("todayVsForecast", { actual: num(actual), forecast: num(kwhOf(aheadRows, w.today)) }) },
      { label: t("solarTomorrow"), value: `${num(kwhOf(aheadRows, w.tomorrow))} kWh`, sub: t("tomorrowForecast") },
      snow
        ? { label: t("snowDepth"), value: `${num(snow.depth_m * 100, 0)} cm`, sub: t(snow.depth_m > 0 ? "snowNote" : "noSnow", { station: snow.station_name }) }
        : { label: t("snowDepth"), value: "–", sub: t("noSnowData") },
    ]);
  }
  lineChart($("solar"), forecastRows, [
    { ...FORECAST, get: (r) => r.pv_w / 1000 },
    { ...SERIES[0], rows: hist, steps: false, stepMs: histStepS * 1000, get: (r) => r.pv_w / 1000 },
  ], {
    label: t("solarForecast"),
    range,
    height: 200,
    valueFmt: (v) => `${num(v, 2)} kW`,
    stepMs: QUARTER_MS,
    steps: true,
    marker: Date.now(),
    ...zoomFor("solar", range),
  });
}

// Energy per solar string per day (or week), and each one's share: only strings that produced.
function drawStrings(daily) {
  const byWeek = days > 31;
  const keys = STRINGS.map((s) => s.key);
  const rows = byWeek ? weekly(daily, keys) : daily;
  const active = STRINGS.filter((s) => rows.some((r) => r[s.key] > 0));
  $("strings-title").textContent = t("stringsPer", { per: t(byWeek ? "week" : "day") });
  legend($("strings-legend"), active, "key");
  const total = (r) => active.reduce((sum, s) => sum + r[s.key], 0);
  const share = (r, s) => (total(r) > 0 ? (100 * r[s.key]) / total(r) : 0);
  columnChart($("strings"), active.length ? rows : [], active.map((s) => ({ up: s.key, upName: s.name, color: s.color })), {
    label: t("stringsPer", { per: t(byWeek ? "week" : "day") }), byWeek,
    valueFmt: (v) => `${num(v, 2)} kWh`,
    tipRows: (r) => active.map((s) => ({ color: s.color, name: s.name, value: `${num(r[s.key], 2)} kWh`, detail: t("shareOf", { pct: num(share(r, s), 0) }) })),
    emptyText: t("noStrings"),
  });
  table($("strings-table"),
    [t(byWeek ? "colWeekOf" : "colDay"), ...active.map((s, i) => t("colStringKwh", { n: STRINGS.indexOf(s) + 1 })), ...active.map((s) => t("colStringShare", { n: STRINGS.indexOf(s) + 1 }))],
    rows.toReversed().map((r) => [r.day, ...active.map((s) => num(r[s.key], 2)), ...active.map((s) => num(share(r, s), 0))]));
}

// Efficiency and cycles over the battery's life, its state of health, and its cells' temperature
// over the window (a band from the coolest to the warmest cell) and per day.
function drawBattery(health, hist, histStepS, range) {
  const temps = health.days.filter((d) => d.temp_min != null);
  const lo = Math.min(...temps.map((d) => d.temp_min)), hi = Math.max(...temps.map((d) => d.temp_max));
  const latest = hist.findLast((r) => r.cell_min_c != null);
  stats($("battery-stats"), [
    { label: t("efficiency"), value: `${num(health.efficiency * 100, 1)} %`, sub: t("efficiencyNote", { out: num(health.discharge_kwh), in: num(health.charge_kwh) }) },
    health.capacity_kwh > 0
      ? { label: t("cycles"), value: num(health.cycles, 1), sub: t("cyclesNote", { kwh: num(health.capacity_kwh) }) }
      : { label: t("cycles"), value: "–", sub: t("cyclesUnknown") },
    { label: t("soh"), value: health.soh != null ? `${health.soh} %` : "–", sub: t("sohNote") },
    {
      label: t("cellTemp"),
      value: latest ? `${num(latest.cell_min_c, 1)}–${num(latest.cell_max_c, 1)} °C` : "–",
      sub: temps.length ? t("tempNote", { min: num(lo, 1), max: num(hi, 1) }) : "",
    },
  ]);
  // The axis fits the temperatures: 0 °C means nothing here. The line is the coolest cell, as
  // FoxCloud shows it; the band reaches the warmest.
  const seen = hist.flatMap((r) => (r.cell_min_c != null ? [r.cell_min_c, r.cell_max_c] : []));
  const cells = { name: t("cellTemp"), color: "var(--s4)", get: (r) => r.cell_min_c, lo: (r) => r.cell_min_c, hi: (r) => r.cell_max_c };
  lineChart($("battery-temp"), hist, [cells], {
    label: t("batteryTemp"),
    range,
    height: 160,
    yMin: seen.length ? Math.floor(Math.min(...seen)) - 1 : undefined,
    yMax: seen.length ? Math.ceil(Math.max(...seen)) + 1 : undefined,
    valueFmt: (v) => `${num(v, 1)} °C`,
    rangeFmt: (a, b) => `${num(a, 1)}–${num(b, 1)}`,
    stepMs: histStepS * 1000,
    emptyText: t("noCellTemps"),
    ...zoomFor("battery-temp", range),
  });
  const opt = (v) => (v == null ? "–" : num(v, 1));
  table($("battery-table"), [t("colDay"), t("colTempMin"), t("colTempMax"), t("colSocMin"), t("colSocMax")],
    health.days.toReversed().map((d) => [d.day, opt(d.temp_min), opt(d.temp_max), String(d.soc_min), String(d.soc_max)]));
}

// What solar and the battery saved over the range, this month and this year, how self-sufficient
// the house was, and where its power came from per day (or week).
function drawValue(daily) {
  const byWeek = days > 31;
  const rows = (byWeek ? weekly(daily) : daily).map((r) => ({
    ...r,
    solar_direct_kwh: r.self_kwh - r.battery_used_kwh,
    grid_used_kwh: Math.max(r.load_kwh - r.self_kwh, 0),
  }));
  const month = isoDay(new Date()).slice(0, 7);
  const used = sum(rows, "pv_kwh") - sum(rows, "export_kwh");
  stats($("value-stats"), [
    {
      label: t("saved"), value: sek(sum(rows, "saved_sek")),
      sub: t(Math.abs(sum(rows, "stored_kwh")) >= 0.1 ? "savedNoteStored" : "savedNote", {
        without: num(sum(rows, "without_sek"), 2), kwh: signed(sum(rows, "stored_kwh"), 1), kr: signed(sum(rows, "stored_sek"), 2),
      }),
    },
    { label: t("thisMonth"), value: sek(sum(pastDays.filter((d) => d.day.startsWith(month)), "saved_sek")), sub: t("thisYear", { saved: num(Math.round(sum(pastDays.filter((d) => d.day.startsWith(month.slice(0, 4))), "saved_sek")) || 0, 0) }) },
    { label: t("selfSufficiency"), value: pct(sum(rows, "self_kwh"), sum(rows, "load_kwh")), sub: t("selfSufficiencyNote", { self: num(sum(rows, "self_kwh")), load: num(sum(rows, "load_kwh")) }) },
    { label: t("selfConsumption"), value: pct(used, sum(rows, "pv_kwh")), sub: t("selfConsumptionNote", { used: num(Math.max(used, 0)), pv: num(sum(rows, "pv_kwh")) }) },
  ]);
  columnChart($("value"), rows, SOURCES, {
    label: t("valueTitle"), byWeek,
    valueFmt: (v) => `${num(v)} kWh`,
    tipRows: (r) => [
      ...SOURCES.map((c) => ({ color: c.color, name: c.upName, value: `${num(r[c.up])} kWh` })),
      { color: "transparent", name: t("storedRow"), value: `${signed(r.stored_kwh, 1)} kWh · ${signed(r.stored_sek, 2)} kr` },
      { color: "transparent", name: t("savedRow"), value: sek(r.saved_sek) },
    ],
    emptyText: t("noValue"),
  });
  table($("value-table"),
    [t(byWeek ? "colWeekOf" : "colDay"), t("colLoad"), t("colFromSolar"), t("colFromBattery"), t("colFromGrid"), t("colSelfSufficiency"), t("colWithoutSek"), t("colNetSek"), t("colStoredSek"), t("colSavedSek")],
    rows.toReversed().map((r) => [
      r.day, num(r.load_kwh), num(r.solar_direct_kwh), num(r.battery_used_kwh), num(r.grid_used_kwh),
      r.load_kwh > 0 ? num((100 * r.self_kwh) / r.load_kwh, 0) : "–", num(r.without_sek, 2), num(r.net_sek, 2), signed(r.stored_sek, 2), num(r.saved_sek, 2),
    ]));
}

// Outdoor (SMHI, hourly), the battery's cells and the inverter on one °C axis that fits them.
const OUTDOOR = { get name() { return t("outdoors"); }, color: "var(--s1)" };
// The forecast: a lighter step of the outdoor blue, as the solar forecast is of Solar's.
const OUTDOOR_FORECAST = { get name() { return t("outdoorForecast"); }, color: "var(--s7)" };
const CELLS = { get name() { return t("battery"); }, color: "var(--s4)" };
const INVERTER = { get name() { return t("inverterTemp"); }, color: "var(--s5)" };
function drawTemps(hist, weather, histStepS, range) {
  const seen = [...weather.measured, ...weather.forecast].map((r) => r.temp_c).concat(hist.flatMap((r) => [r.cell_min_c, r.cell_max_c, r.inverter_c])).filter((v) => v != null);
  lineChart($("temps"), hist, [
    { ...CELLS, get: (r) => r.cell_min_c, lo: (r) => r.cell_min_c, hi: (r) => r.cell_max_c },
    { ...OUTDOOR, rows: weather.measured, stepMs: 3600_000, get: (r) => r.temp_c },
    { ...OUTDOOR_FORECAST, rows: weather.forecast, stepMs: 3600_000, get: (r) => r.temp_c },
    { ...INVERTER, get: (r) => r.inverter_c },
  ], {
    label: t("tempsTitle"),
    range,
    height: 200,
    yMin: seen.length ? Math.floor(Math.min(...seen)) - 1 : undefined,
    yMax: seen.length ? Math.ceil(Math.max(...seen)) + 1 : undefined,
    valueFmt: (v) => `${num(v, 1)} °C`,
    rangeFmt: (a, b) => `${num(a, 1)}–${num(b, 1)}`,
    stepMs: histStepS * 1000,
    marker: Date.now(),
    ...zoomFor("temps", range),
  });
}

// The house's use against the outdoor temperature: kWh per degree colder from the fitted line, the
// whole days as dots, every day in the table.
// twoDays and w: today's and tomorrow's prices and their windows, for what tomorrow's use may cost.
function drawHeating(h, twoDays, w) {
  const full = h.days.filter((d) => d.full && d.temp_avg != null);
  const today = h.days.find((d) => d.day === isoDay(new Date()));
  const f = h.fit;
  const ahead = h.forecast.find((d) => d.day === isoDay(new Date(w.tomorrow[0])) && d.hours >= 20);
  const tomorrowPrices = twoDays.filter((p) => p.ms >= w.tomorrow[0] && p.ms < w.tomorrow[1]);
  const kwh = f && ahead ? Math.max(0, f.kwh_at_zero - f.kwh_per_degree * ahead.temp_avg) : null;
  const price = tomorrowPrices.length >= 92 ? tomorrowPrices.reduce((n, p) => n + p.total_sek_per_kwh, 0) / tomorrowPrices.length : null;
  const temp = ahead ? num(ahead.temp_avg, 1) : "";
  stats($("heating-stats"), [
    f
      ? { label: t("perDegree"), value: `${num(f.kwh_per_degree, 1)} kWh`, sub: t("perDegreeNote", { days: f.days, r2: num(f.r2, 2) }) }
      : { label: t("perDegree"), value: "–", sub: t("fitPending", { n: full.length }) },
    { label: t("atZero"), value: f ? `${num(f.kwh_at_zero, 0)} kWh` : "–", sub: t("atZeroNote") },
    { label: t("outdoorToday"), value: today?.temp_avg != null ? `${num(today.temp_avg, 1)} °C` : "–", sub: t("outdoorNote", { station: h.station || "–" }) },
    !ahead
      ? { label: t("tomorrowUse"), value: "–", sub: t("noTempForecast") }
      : kwh == null
        ? { label: t("tomorrowUse"), value: "–", sub: t("tomorrowUsePending", { temp }) }
        : { label: t("tomorrowUse"), value: `≈ ${num(kwh, 0)} kWh`, sub: price == null ? t("tomorrowUseNote", { temp }) : t("tomorrowUseCost", { temp, kr: num(kwh * price, 0) }) },
  ]);
  scatterChart($("heating"), full, {
    x: (d) => d.temp_avg,
    y: (d) => d.load_kwh,
    color: "var(--s2)",
    line: f ? { a: f.kwh_at_zero, b: -f.kwh_per_degree } : null,
    xLabel: t("xTemp"),
    label: t("heatingTitle"),
    heading: (d) => dateFmt.format(localDay(d.day)),
    tipRows: (d) => [
      { color: "var(--s2)", name: t("use"), value: `${num(d.load_kwh)} kWh` },
      { color: "transparent", name: t("outdoorTemp"), value: `${num(d.temp_avg, 1)} °C` },
      { color: "transparent", name: t("degreeDays"), value: num(d.degree_days, 1) },
    ],
    emptyText: t("noHeating"),
  });
  const opt = (v, digits) => (v == null ? "–" : num(v, digits));
  table($("heating-table"), [t("colDay"), t("colOutdoor"), t("colDegreeDays"), t("colLoad"), t("colFullDay")],
    h.days.toReversed().map((d) => [d.day, opt(d.temp_avg, 1), opt(d.degree_days, 1), num(d.load_kwh), t(d.full ? "yes" : "no")]));
}


const BAND_HOURS = 3;
const yours = (r) => r.total_sek_per_kwh;

// The rest of today's and tomorrow's prices out of the two days' (from /api/prices).
function split(twoDays, w) {
  return {
    today: from(twoDays, Date.now(), w.today[1]),
    tomorrow: twoDays.filter((p) => p.ms >= w.tomorrow[0] && p.ms < w.tomorrow[1]),
  };
}

// The cheapest BAND_HOURS of the rest of today and of tomorrow, as bands for the price chart.
function cheapestBands(twoDays, w) {
  const { today, tomorrow } = split(twoDays, w);
  return [today, tomorrow]
    .map((rows) => cheapestWindow(rows, BAND_HOURS * 4, yours))
    .filter(Boolean)
    .map((b) => ({ from: b.from, to: b.to, label: t("bandLabel", { n: BAND_HOURS }) }));
}

// The cheapest unbroken 1, 2, 3 and 4 hours of the rest of today and of tomorrow, at your price.
function drawCheapest(twoDays, w) {
  const { today, tomorrow } = split(twoDays, w);
  fillCheapest($("cheapest-today"), today, t("noneLeft"));
  fillCheapest($("cheapest"), tomorrow, t("tomorrowPending"));
}

function fillCheapest(list, rows, none) {
  list.replaceChildren();
  const found = [1, 2, 3, 4].map((h) => [h, cheapestWindow(rows, h * 4, yours)]).filter(([, w]) => w);
  if (!found.length) {
    text(el("li", {}, list), none);
    return;
  }
  for (const [h, w] of found) {
    const li = el("li", {}, list);
    text(el("div", { class: "span" }, li), `${t("hoursN", { n: h })} · ${timeFmt.format(w.from)}–${timeFmt.format(w.to)}`);
    text(el("div", { class: "avg" }, li), t("avgPrice", { price: num(w.avg * 100, 1) }));
  }
}

function drawDays(daily) {
  const byWeek = days > 31;
  const rows = byWeek ? weekly(daily) : daily;
  const per = t(byWeek ? "week" : "day");
  $("energy-title").textContent = t("energyPer", { per });
  $("cost-title").textContent = t("costPer", { per });
  columnChart($("energy"), rows, ENERGY, {
    label: t("energyPer", { per }), byWeek,
    valueFmt: (v) => `${num(v)} kWh`,
    emptyText: t("noEnergy"),
  });
  columnChart($("cost"), rows, COST, {
    label: t("costPer", { per }), byWeek,
    valueFmt: sek,
    tipRows: (r) => [
      { color: "var(--s3)", name: t("importCost"), value: sek(r.import_sek) },
      ...COST_PARTS.map((p) => ({ color: "transparent", name: t(p.name), value: sek(r[p.key]) })),
      { color: "var(--s3)", name: t("exportEarnings"), value: sek(r.export_sek) },
      { color: "transparent", name: t("netCost"), value: sek(r.net_sek) },
    ],
    emptyText: t("noCost"),
  });
  const dayCol = t(byWeek ? "colWeekOf" : "colDay");
  table($("energy-table"),
    [dayCol, ...["colSolar", "colHouse", "colImport", "colExport", "colCharge", "colDischarge"].map((k) => t(k))],
    rows.toReversed().map((r) => [r.day, ...ENERGY_KEYS.map((k) => num(r[k]))]));
  table($("cost-table"),
    [dayCol, t("colImportKwh"), ...COST_PARTS.map((p) => t(p.name)), t("colImportSek"), t("colExportKwh"), t("colExportSek"), t("colNetSek")],
    rows.toReversed().map((r) => [
      r.day, num(r.import_kwh), ...COST_PARTS.map((p) => num(r[p.key], 2)),
      num(r.import_sek, 2), num(r.export_kwh), num(r.export_sek, 2), num(r.net_sek, 2),
    ]));
  const unpriced = rows.reduce((n, r) => n + r.unpriced_quarters, 0);
  $("cost-note").hidden = unpriced === 0;
  $("cost-note").textContent = t("unpriced", { n: unpriced });
}

// The base load of the last nights, and what the timing of the range's use cost against using
// power evenly over each day.
function drawInsights(daily) {
  const base = baseLoad(pastNights);
  const avg = prices.filter((p) => p.ms < Date.now());
  const avgPrice = avg.length ? avg.reduce((n, p) => n + p.total_sek_per_kwh, 0) / avg.length : 0;
  const tm = timing(daily, prices);
  stats($("insights"), [
    base == null
      ? { label: t("baseLoad"), value: "–", sub: t("baseLoadNone") }
      : { label: t("baseLoad"), value: power(base), sub: t("baseLoadSub", { kwh: num(base * 8.76, 0), kr: num(base * 8.76 * avgPrice, 0) }) },
    tm == null
      ? { label: t("avgPaid"), value: "–", sub: t("avgPaidNone") }
      : { label: t("avgPaid"), value: ore(tm.paid), sub: t(tm.kr > 0 ? "avgPaidCost" : "avgPaidSaved", { even: ore(tm.even), kr: num(Math.abs(tm.kr), 2) }) },
  ]);
}

// Grid energy and money per calendar month, newest first, to set beside the bills.
function drawMonths() {
  table($("months-table"),
    [t("colMonth"), t("colDays"), t("colImportKwh"), t("colSupplierBill"), t("colGridBill"), t("colImportSek"), t("colExportKwh"), t("colExportSek"), t("colNetSek")],
    monthly(pastDays).toReversed().map((r) => [
      monthFmt.format(localDay(`${r.month}-01`)), r.days, num(r.import_kwh), num(r.supplier_bill_sek, 2), num(r.grid_bill_sek, 2),
      num(r.import_sek, 2), num(r.export_kwh), num(r.export_sek, 2), num(r.net_sek, 2) + (r.unpriced_quarters ? " *" : ""),
    ]));
}

// The previous charts stay, dimmed, while the next ones load.
// The data of the last fetch, drawn again without fetching when a tab opens or the window resizes.
let last = null;

// Draws everything from the last fetch. Charts in a hidden tab skip themselves (they have no width).
function drawAll() {
  if (!last) return;
  const { hist, daily, twoDays, forecastRows, ahead, stringDays, health, heat, weather, stepS, histRange, priceRange, w } = last;
  drawHistory(hist, stepS, histRange);
  drawPrices(priceRange, cheapestBands(twoDays, w));
  drawSolar(forecastRows, hist, stepS, priceRange, ahead, daily.find((d) => d.day === isoDay(new Date())), weather.snow.at(-1));
  drawStrings(stringDays);
  drawBattery(health, hist, stepS, histRange);
  drawCheapest(twoDays, w);
  drawDays(daily);
  drawValue(daily);
  drawMonths();
  drawInsights(daily);
  drawTemps(hist, weather, stepS, priceRange);
  drawHeating(heat, twoDays, w);
}

async function refreshRange() {
  const plots = ["power", "soc", "price", "solar", "energy", "cost", "value", "heating", "temps", "strings", "battery-temp"].map($);
  plots.forEach((p) => p.classList.add("loading"));
  const w = windows();
  const histRange = view ?? w.history, priceRange = view ?? w.prices;
  const stepS = view ? stepFor(view[1] - view[0]) : STEP_S[days];
  try {
    const pastStale = Date.now() - pastFetched > PAST_MS;
    const [hist, daily, priced, twoDays, forecastRows, ahead, stringDays, health, year, heat, nights, weather] = await Promise.all([
      api.history(...histRange, stepS), api.energy(days), api.prices(...priceRange), api.prices(w.today[0], w.tomorrow[1]),
      api.forecast(...priceRange), api.forecast(w.today[0], w.tomorrow[1]), api.strings(days), api.battery(days),
      pastStale ? api.energy(400) : Promise.resolve(pastDays),
      api.heating(Math.max(days, 30)),
      pastStale ? api.history(Date.now() - 7 * 864e5, Date.now(), 300) : Promise.resolve(pastNights),
      api.outdoor(...priceRange),
    ]);
    if (pastStale) {
      pastDays = year;
      pastNights = nights;
      pastFetched = Date.now();
    }
    prices = priced;
    last = { hist, daily, twoDays, forecastRows, ahead, stringDays, health, heat, weather, stepS, histRange, priceRange, w };
    drawAll();
    showPrice(prices);
    if (focusAfter) $(focusAfter).querySelector(".hit")?.focus();
    focusAfter = null;
  } catch (e) {
    status(t("historyFailed", { error: e.message }), true);
  } finally {
    plots.forEach((p) => p.classList.remove("loading"));
  }
}

// Tabs: one view at a time, named by the address's #fragment (bookmarks and back work). The range
// buttons belong to the views with charts over time, not to the overview.
const VIEWS = ["oversikt", "pris", "energi", "sol", "batteri"];

function showView() {
  const name = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : VIEWS[0];
  for (const v of document.querySelectorAll(".view")) v.hidden = v.dataset.view !== name;
  for (const a of document.querySelectorAll(".tabs a")) {
    if (a.dataset.view === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("filters").hidden = name === "oversikt";
  drawAll();
}

function setupViews() {
  addEventListener("hashchange", showView);
  showView();
}

function setupRanges() {
  const buttons = document.querySelectorAll(".ranges button");
  for (const b of buttons) {
    b.addEventListener("click", () => {
      days = Number(b.dataset.days);
      buttons.forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
      setView(null);
    });
  }
}

// Language: the fixed text, the legends, then everything drawn from data.
function setupLanguage() {
  const buttons = document.querySelectorAll(".langs button");
  const apply = () => {
    applyStatic();
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lang === getLang())));
    legend($("power-legend"), SERIES, "lkey");
    legend($("temps-legend"), [OUTDOOR, OUTDOOR_FORECAST, CELLS, INVERTER], "lkey");
    legend($("energy-legend"), SERIES, "key");
    legend($("price-legend"), [PRICE, TOTAL_PRICE], "lkey");
    legend($("solar-legend"), [FORECAST, SERIES[0]], "lkey");
    legend($("value-legend"), SOURCES.map((c) => ({ name: c.upName, color: c.color })), "key");
  };
  for (const b of buttons) {
    b.addEventListener("click", () => {
      setLang(b.dataset.lang);
      apply();
      if (lastSample) showFlow(lastSample);
      refreshNow();
      refreshRange();
    });
  }
  apply();
}

setupLanguage();
setupRanges();
setupViews();
$("reset-zoom").addEventListener("click", () => setView(null));
let resizeTimer;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(drawAll, 200);
});
refreshNow();
refreshRange();
setInterval(refreshNow, NOW_MS);
setInterval(refreshRange, RANGE_MS);
