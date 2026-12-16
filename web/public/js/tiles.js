// The "now" tiles and the status line, from the latest sample.
import { HttpError } from "./api.js";
import { $, text } from "./dom.js";
import { num, power, sek, timeFmt } from "./format.js";
import { t } from "./i18n.js";

const STALE_S = 120;

// Under 20 W either way counts as idle, as in the flow diagram: the inverter's own noise.
const IDLE_W = 20;
const direction = (w, up, down) => t(Math.abs(w) < IDLE_W ? "idle" : w > 0 ? up : down);

export function showSample(s) {
  text($("t-pv"), power(s.pv_w));
  text($("t-pv-sub"), t("lifetime", { kwh: num(s.pv_kwh, 0) }));
  text($("t-load"), power(s.load_w));
  text($("t-grid"), power(s.grid_w));
  text($("t-grid-sub"), direction(s.grid_w, "importing", "exporting"));
  text($("t-soc"), `${s.soc} %`);
  text($("t-bat-sub"), Math.abs(s.battery_w) < IDLE_W ? t("idle") : `${direction(s.battery_w, "discharging", "charging")} ${power(s.battery_w)}`);
  const age = (Date.now() - s.ms) / 1000;
  status(age > STALE_S ? t("stale", { min: Math.round(age / 60) }) : t("updated", { time: timeFmt.format(s.ms) }), age > STALE_S);
}

export function showError(e) {
  if (e instanceof HttpError && e.status === 404) status(t("waiting"), true);
  else status(t("unreachable"), true);
}

export function status(message, bad = false) {
  text($("status"), message);
  $("status").classList.toggle("bad", bad);
}

// The price tile: the interval now falls in (prices: [{ms, sek_per_kwh}], 15-minute intervals).
export function showPrice(prices, now = Date.now()) {
  const i = prices.findLastIndex((p) => p.ms <= now);
  if (i < 0 || now - prices[i].ms >= 15 * 60_000) {
    text($("t-price"), "–");
    text($("t-price-sub"), t("noPriceNow"));
    return;
  }
  text($("t-price"), `${num(prices[i].sek_per_kwh * 100, 0)} öre`);
  const next = prices[i + 1];
  text($("t-price-sub"), next ? t("perKwhNext", { price: num(next.sek_per_kwh * 100, 0), time: timeFmt.format(next.ms) }) : t("perKwh"));
}

// The cost tile from today's row of /api/energy (none before the day's first quarter hour).
export function showCost(today) {
  if (!today) {
    text($("t-cost"), "–");
    text($("t-cost-sub"), " ");
    return;
  }
  text($("t-cost"), sek(today.net_sek));
  text($("t-cost-sub"), t("importExport", { import: sek(today.import_sek), export: sek(today.export_sek) }));
}
