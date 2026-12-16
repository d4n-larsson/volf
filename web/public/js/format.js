// Number, power and time formatting in the chosen language's locale (i18n.js).
import { locale } from "./i18n.js";

export const num = (v, digits = 1) =>
  v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Magnitude only: the sign is said in words beside it ("Importing", "Charging").
export const power = (w) => (Math.abs(w) < 1000 ? `${Math.round(Math.abs(w))} W` : `${num(Math.abs(w) / 1000)} kW`);

export const sek = (v) => `${num(v, 2)} kr`;
export const ore = (sekPerKwh) => `${num(sekPerKwh * 100, 1)} öre/kWh`;

// A date formatter for the current locale, made once per locale: dateTime(opts).format(ms).
function dateTime(opts) {
  const cache = new Map();
  return {
    format(v) {
      const l = locale();
      if (!cache.has(l)) cache.set(l, new Intl.DateTimeFormat(l, opts));
      return cache.get(l).format(v);
    },
  };
}

export const timeFmt = dateTime({ hour: "2-digit", minute: "2-digit" });
export const dateFmt = dateTime({ day: "numeric", month: "short" });
export const monthFmt = dateTime({ month: "long", year: "numeric" });
export const fullFmt = dateTime({ weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// "2026-12-16" as local midnight (Date parses a bare date as UTC).
export function localDay(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function isoDay(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
