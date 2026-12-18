import type { Actor, Env } from "./auth";

/** Everything a phone needs: hydrants, guns and the newest 5,000 log rows. Small enough to send whole. */
export async function readState(env: Env, actor: Actor) {
  const [h, g, l, w] = await env.DB.batch([
    env.DB.prepare("SELECT id, n, name, trail, type, notes, x, y FROM hydrants WHERE deleted = 0 ORDER BY n"),
    env.DB.prepare("SELECT id, name, type, x, y, hydrant, moved, updated_by AS 'by' FROM guns WHERE deleted = 0"),
    env.DB.prepare(
      "SELECT id, t, kind, hid, hydrant, status, gun, gun_name AS gunName, stage, wb, psi, q, aim, wind_mph AS windMph, wind_dir AS windDir, notes, by_name AS 'by' FROM log ORDER BY t DESC LIMIT 5000",
    ),
    env.DB.prepare(
      "SELECT id, t, temp_f AS tempF, rh, wb_f AS wbF, wind_mph AS windMph, gust_mph AS gustMph, wind_dir AS windDir, source, notes, by_name AS 'by' FROM weather ORDER BY t DESC LIMIT 300",
    ),
  ]);
  return { me: actor, hydrants: h.results, guns: g.results, log: l.results, weather: w.results, at: Date.now() };
}
