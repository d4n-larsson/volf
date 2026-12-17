// voltaire's API, proxied by nginx on the same origin.

export class HttpError extends Error {
  constructor(path, status) {
    super(`${path}: ${status}`);
    this.status = status;
  }
}

async function get(path) {
  const r = await fetch(path);
  if (!r.ok) throw new HttpError(path, r.status);
  return r.json();
}

export const latest = () => get("/api/latest");
export const history = (fromMs, toMs, stepS) => get(`/api/history?from=${fromMs}&to=${toMs}&step=${stepS}`);
export const energy = (days) => get(`/api/energy?days=${days}`);
export const prices = (fromMs, toMs) => get(`/api/prices?from=${fromMs}&to=${toMs}`);
export const forecast = (fromMs, toMs) => get(`/api/forecast?from=${fromMs}&to=${toMs}`);
export const strings = (days) => get(`/api/strings?days=${days}`);
export const battery = (days) => get(`/api/battery?days=${days}`);
export const heating = (days) => get(`/api/heating?days=${days}`);
export const outdoor = (fromMs, toMs) => get(`/api/outdoor?from=${fromMs}&to=${toMs}`);
