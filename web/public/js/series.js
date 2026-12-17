// What is plotted, and in which color (names in the chosen language). The order is the palette's fixed order (validated for color
// vision deficiency in light and dark); every chart uses the same color for the same thing.
import { isoDay, localDay } from "./format.js";
import { t } from "./i18n.js";

export const SERIES = [
  { key: "pv_w", get name() { return t("solar"); }, color: "var(--s1)" },
  { key: "load_w", get name() { return t("house"); }, color: "var(--s2)" },
  { key: "grid_w", get name() { return t("grid"); }, color: "var(--s3)" },
  { key: "battery_w", get name() { return t("battery"); }, color: "var(--s4)" },
];

// The spot price: its own thing, so the next palette slot.
export const PRICE = { get name() { return t("spotPrice"); }, color: "var(--s5)" };
// What a kWh costs in all (spot price, markups, tax, grid fee, VAT): the slot after it.
export const TOTAL_PRICE = { get name() { return t("yourPrice"); }, color: "var(--s6)" };
// Expected solar power: a lighter step of Solar's blue (Nord has six hues to spare, and a tint of
// its own thing reads as "expected solar").
export const FORECAST = { get name() { return t("forecastName"); }, color: "var(--s7)" };
// Solar strings, parts of Solar: two steps of its blue, the first the stronger.
export const STRINGS = [1, 2, 3, 4].map((n) => ({
  key: `pv${n}_kwh`,
  get name() { return t("stringN", { n }); },
  color: n % 2 ? "var(--pv1)" : "var(--pv2)",
}));

// Column charts: up above zero, down (when given) below it, in SERIES colors.
export const ENERGY = [
  { up: "pv_kwh", get upName() { return t("solar"); }, color: "var(--s1)" },
  { up: "load_kwh", get upName() { return t("house"); }, color: "var(--s2)" },
  { up: "import_kwh", get upName() { return t("gridImport"); }, down: "export_kwh", get downName() { return t("gridExport"); }, color: "var(--s3)" },
  { up: "discharge_kwh", get upName() { return t("batteryDischarge"); }, down: "charge_kwh", get downName() { return t("batteryChargeKwh"); }, color: "var(--s4)" },
];

// Grid money in the grid's color: import cost up, export earnings down.
export const COST = [
  { up: "import_sek", get upName() { return t("importCost"); }, down: "export_sek", get downName() { return t("exportEarnings"); }, color: "var(--s3)" },
];

export const ENERGY_KEYS = ["pv_kwh", "load_kwh", "import_kwh", "export_kwh", "charge_kwh", "discharge_kwh"];
// The import cost's parts as the bills name them, then the totals.
export const COST_PARTS = [
  { key: "spot_sek", name: "spotPrice" },
  { key: "supplier_sek", name: "supplierMarkup" },
  { key: "energy_tax_sek", name: "energyTax" },
  { key: "grid_fee_sek", name: "gridFee" },
  { key: "vat_sek", name: "vat" },
];
export const COST_KEYS = [...COST_PARTS.map((p) => p.key), "import_sek", "export_sek", "net_sek"];
const VALUE_KEYS = ["self_kwh", "battery_used_kwh", "without_sek", "saved_sek", "stored_kwh", "stored_sek"];
const DAY_KEYS = [...ENERGY_KEYS, ...COST_KEYS, ...VALUE_KEYS, "unpriced_quarters"];

// Where the house's energy came from, in the colors of its sources.
export const SOURCES = [
  { up: "solar_direct_kwh", get upName() { return t("fromSolar"); }, color: "var(--s1)" },
  { up: "battery_used_kwh", get upName() { return t("fromBattery"); }, color: "var(--s4)" },
  { up: "grid_used_kwh", get upName() { return t("fromGrid"); }, color: "var(--s3)" },
];

// History bucket size per range in days: about 300 points each.
export const STEP_S = { 1: 300, 7: 1800, 30: 7200, 90: 21600 };

// Daily rows summed per calendar month, keyed "2026-12", with the import cost split as the two
// bills split it: the supplier's (spot, markup and their VAT) and the grid's (fee, tax and their
// VAT), and the number of days with data.
export function monthly(rows) {
  const out = new Map();
  for (const r of rows) {
    const month = r.day.slice(0, 7);
    const acc = out.get(month) ?? Object.fromEntries([["month", month], ["days", 0], ["supplier_bill_sek", 0], ["grid_bill_sek", 0], ...DAY_KEYS.map((k) => [k, 0])]);
    const supplier = r.spot_sek + r.supplier_sek, grid = r.energy_tax_sek + r.grid_fee_sek;
    const vatShare = supplier + grid > 0 ? supplier / (supplier + grid) : 0;
    acc.supplier_bill_sek += supplier + r.vat_sek * vatShare;
    acc.grid_bill_sek += grid + r.vat_sek * (1 - vatShare);
    acc.days += 1;
    for (const k of DAY_KEYS) acc[k] += r[k];
    out.set(month, acc);
  }
  return [...out.values()];
}

// Daily rows summed per week (Monday first), keyed by the Monday: the keys given, by default
// the energy and money of /api/energy.
export function weekly(rows, sumKeys = DAY_KEYS) {
  const out = new Map();
  for (const r of rows) {
    const d = localDay(r.day);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const day = isoDay(d);
    const acc = out.get(day) ?? Object.fromEntries([["day", day], ...sumKeys.map((k) => [k, 0])]);
    for (const k of sumKeys) acc[k] += r[k];
    out.set(day, acc);
  }
  return [...out.values()];
}
