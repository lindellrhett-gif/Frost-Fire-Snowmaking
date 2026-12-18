import type { Actor, Env } from "../_lib/auth";
import { HttpError, json } from "../_lib/http";

// Frost Fire Park (base area). Weather comes from the National Weather Service: free, public, no key.
const LAT = 48.9112, LON = -98.0668;
const UA = { "User-Agent": "frost-fire-snowmaking (snowmaking log)", Accept: "application/geo+json" };
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

type Q = { value: number | null; unitCode?: string } | undefined;
const num = (q: Q) => (q && typeof q.value === "number" && Number.isFinite(q.value) ? q.value : null);
const toMph = (q: Q) => {
  const v = num(q);
  if (v === null) return null;
  return /m_s-1/.test(q?.unitCode ?? "") ? v * 2.23694 : v * 0.621371; // NWS sends km/h unless it says m/s
};
const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

/** Stull (2011) wet bulb from air temperature (°C) and relative humidity (%). Good to about ±1 °C for RH 5–99%. */
export function wetBulbC(t: number, rh: number): number {
  return (
    t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035
  );
}
const cToF = (c: number | null) => (c === null ? null : (c * 9) / 5 + 32);

async function get(url: string) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtl: 120 } } as RequestInit);
  if (!r.ok) throw new HttpError(502, `Weather service answered ${r.status}`);
  return r.json<any>();
}

/** Latest observation from the nearest NWS station that has a temperature and humidity. */
export const onRequestGet: PagesFunction<Env, string, { actor: Actor }> = async () => {
  const pt = await get(`https://api.weather.gov/points/${LAT},${LON}`);
  const st = await get(pt.properties.observationStations);
  const ids: string[] = (st.features ?? []).map((f: any) => f.properties.stationIdentifier).slice(0, 4);
  for (const sid of ids) {
    let o: any;
    try {
      o = (await get(`https://api.weather.gov/stations/${sid}/observations/latest`)).properties;
    } catch {
      continue;
    }
    const tC = num(o.temperature), rh = num(o.relativeHumidity);
    if (tC === null || rh === null) continue;
    const dir = num(o.windDirection);
    return json({
      station: sid,
      at: Date.parse(o.timestamp) || Date.now(),
      tempF: round1(cToF(tC)),
      rh: Math.round(rh),
      wbF: round1(cToF(wetBulbC(tC, rh))),
      windMph: round1(toMph(o.windSpeed)),
      gustMph: round1(toMph(o.windGust)),
      windDir: dir === null ? "" : COMPASS[Math.round(dir / 22.5) % 16],
    });
  }
  throw new HttpError(502, "No nearby weather station has a reading right now");
};
