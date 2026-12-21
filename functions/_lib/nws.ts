// Weather from the National Weather Service (free, public, no key).
// First choice is the Walhalla Municipal Airport station (K96D), a few miles from Frost Fire;
// if it has no fresh reading, the nearest other stations are tried (Langdon KD55 and so on).
const LAT = 48.9112, LON = -98.0668;
export const PRIMARY_STATION = "K96D";
const STALE_MS = 2 * 3600_000;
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
const cToF = (c: number | null) => (c === null ? null : (c * 9) / 5 + 32);

/** Stull (2011) wet bulb from air temperature (°C) and relative humidity (%). Good to about ±1 °C for RH 5–99%. */
export function wetBulbC(t: number, rh: number): number {
  return (
    t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) + Math.atan(t + rh) - Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035
  );
}

export interface Reading {
  station: string;
  at: number;
  tempF: number | null;
  rh: number;
  wbF: number | null;
  windMph: number | null;
  gustMph: number | null;
  windDir: string;
}

async function get(url: string) {
  const r = await fetch(url, { headers: UA, cf: { cacheTtl: 120 } } as RequestInit);
  if (!r.ok) throw new Error(`Weather service answered ${r.status}`);
  return r.json<any>();
}

function toReading(sid: string, o: any): Reading | null {
  const tC = num(o.temperature), rh = num(o.relativeHumidity), at = Date.parse(o.timestamp);
  if (tC === null || rh === null || !at || Date.now() - at > STALE_MS) return null;
  const dir = num(o.windDirection);
  return {
    station: sid,
    at,
    tempF: round1(cToF(tC)),
    rh: Math.round(rh),
    wbF: round1(cToF(wetBulbC(tC, rh))),
    windMph: round1(toMph(o.windSpeed)),
    gustMph: round1(toMph(o.windGust)),
    windDir: dir === null ? "" : COMPASS[Math.round(dir / 22.5) % 16],
  };
}

/** Newest usable reading. "latest" sometimes comes back with no temperature or humidity,
 *  so fall back to the station's last few observations before giving up on it. */
async function latest(sid: string): Promise<Reading | null> {
  try {
    const r = toReading(sid, (await get(`https://api.weather.gov/stations/${sid}/observations/latest`)).properties);
    if (r) return r;
  } catch {}
  try {
    const list = (await get(`https://api.weather.gov/stations/${sid}/observations?limit=6`)).features ?? [];
    for (const f of list) {
      const r = toReading(sid, f.properties);
      if (r) return r;
    }
  } catch {}
  return null;
}

/** Every usable Walhalla reading from the last few hours, newest first, from two feeds:
 *  aviationweather.gov (the station's own METAR reports, usually posted within minutes) and the
 *  weather service's observation list (often 25-40 min late, and some entries come through blank). */
export async function walhallaReadings(): Promise<Reading[]> {
  const out = new Map<number, Reading>();
  try {
    const list = await (await fetch(`https://aviationweather.gov/api/data/metar?ids=${PRIMARY_STATION}&format=json&hours=3`, { headers: UA })).json<any[]>();
    for (const m of Array.isArray(list) ? list : []) {
      const r = fromMetar(m);
      if (r) out.set(r.at, r);
    }
  } catch {}
  try {
    const list = (await get(`https://api.weather.gov/stations/${PRIMARY_STATION}/observations?limit=12`)).features ?? [];
    for (const f of list) {
      const r = toReading(PRIMARY_STATION, f.properties);
      // Same report in both feeds: keep the first (METAR) copy.
      if (r && ![...out.keys()].some((t) => Math.abs(t - r.at) < 180_000)) out.set(r.at, r);
    }
  } catch {}
  return [...out.values()].sort((a, b) => b.at - a.at);
}

function fromMetar(m: any): Reading | null {
  const t = typeof m?.temp === "number" ? m.temp : null, td = typeof m?.dewp === "number" ? m.dewp : null;
  const at = typeof m?.obsTime === "number" ? m.obsTime * 1000 : Date.parse(m?.reportTime ?? "");
  if (t === null || td === null || !at || Date.now() - at > STALE_MS) return null;
  const rh = Math.min(100, Math.max(1, 100 * Math.exp((17.625 * td) / (243.04 + td)) / Math.exp((17.625 * t) / (243.04 + t))));
  const kt = (v: any) => (typeof v === "number" ? round1(v * 1.15078) : null);
  // Calm wind comes through as 0 kt from 0°: leave the direction blank rather than call it north.
  const dir = typeof m.wdir === "number" && m.wspd ? m.wdir : null;
  return {
    station: PRIMARY_STATION,
    at,
    tempF: round1(cToF(t)),
    rh: Math.round(rh),
    wbF: round1(cToF(wetBulbC(t, rh))),
    windMph: kt(m.wspd) ?? 0,
    gustMph: kt(m.wgst),
    windDir: dir === null ? "" : COMPASS[Math.round(dir / 22.5) % 16],
  };
}

/** Walhalla first (freshest of both feeds), then the nearest stations that have a fresh temperature and humidity. */
export async function currentWeather(): Promise<Reading> {
  const w = await walhallaReadings();
  if (w.length) return w[0];
  const first = await latest(PRIMARY_STATION);
  if (first) return first;
  const pt = await get(`https://api.weather.gov/points/${LAT},${LON}`);
  const st = await get(pt.properties.observationStations);
  const ids: string[] = (st.features ?? []).map((f: any) => f.properties.stationIdentifier).filter((s: string) => s !== PRIMARY_STATION).slice(0, 4);
  for (const sid of ids) {
    const r = await latest(sid);
    if (r) return r;
  }
  throw new Error("No nearby weather station has a reading right now");
}

export async function saveReading(db: D1Database, r: Reading) {
  const label = r.station === PRIMARY_STATION ? "Walhalla K96D" : `NWS ${r.station}`;
  await db
    .prepare(
      `INSERT OR IGNORE INTO weather (id, t, temp_f, rh, wb_f, wind_mph, gust_mph, wind_dir, source, notes, by_name, by_email, received_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'auto', '', ?)`,
    )
    .bind(`auto-${r.station}-${r.at}`, r.at, s(r.tempF), s(r.rh), s(r.wbF), s(r.windMph), s(r.gustMph), r.windDir, label, Date.now())
    .run();
}
const s = (v: number | null) => (v === null ? "" : String(v));
