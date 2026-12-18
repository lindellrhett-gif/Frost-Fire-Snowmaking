import type { Actor, Env } from "../_lib/auth";
import { HttpError, json } from "../_lib/http";
import { readState } from "../_lib/state";
import { frac, id, int, text } from "../_lib/validate";

interface Op {
  path: string; // "hydrants/<id>", "guns/<id>", "log/<id>" or "weather/<id>"
  data: Record<string, unknown> | null; // null deletes (hydrants and guns only)
}

/**
 * Applies a phone's queued changes in order, then returns the fresh state.
 * Phones queue changes while offline and send them here when they reconnect, so every op is safe to replay:
 * hydrants and guns are upserted by id, and log rows are inserted once (INSERT OR IGNORE).
 */
export const onRequestPost: PagesFunction<Env, string, { actor: Actor }> = async (ctx) => {
  const actor = ctx.data.actor;
  let body: { ops?: unknown };
  try {
    body = await ctx.request.json();
  } catch {
    throw new HttpError(400, "The request body must be JSON");
  }
  const ops = Array.isArray(body.ops) ? (body.ops as Op[]) : [];
  if (ops.length > 500) throw new HttpError(400, "Too many changes in one request");
  const now = Date.now();
  const db = ctx.env.DB;
  const stmts: D1PreparedStatement[] = [];

  for (const op of ops) {
    const [col, rawId] = String(op?.path ?? "").split("/");
    const d = op?.data;
    if (col === "hydrants") {
      const hid = id(rawId, "hydrant");
      if (d === null) {
        stmts.push(db.prepare("UPDATE hydrants SET deleted = 1, updated_at = ?, updated_by = ? WHERE id = ?").bind(now, actor.email, hid));
      } else {
        stmts.push(
          db
            .prepare(
              `INSERT INTO hydrants (id, n, name, trail, type, notes, x, y, deleted, updated_at, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
               ON CONFLICT(id) DO UPDATE SET n = excluded.n, name = excluded.name, trail = excluded.trail, type = excluded.type, notes = excluded.notes,
                 x = excluded.x, y = excluded.y, deleted = 0, updated_at = excluded.updated_at, updated_by = excluded.updated_by`,
            )
            .bind(hid, int(d.n), text(d.name, 40), text(d.trail, 80), text(d.type, 40), text(d.notes, 2000), frac(d.x), frac(d.y), now, actor.email),
        );
      }
    } else if (col === "guns") {
      const gid = id(rawId, "gun");
      if (d === null) {
        stmts.push(db.prepare("UPDATE guns SET deleted = 1, updated_by = ? WHERE id = ?").bind(actor.name, gid));
      } else {
        const hyd = text(d.hydrant, 40);
        stmts.push(
          db
            .prepare(
              `INSERT INTO guns (id, name, type, x, y, hydrant, moved, deleted, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
               ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, x = excluded.x, y = excluded.y,
                 hydrant = excluded.hydrant, moved = excluded.moved, deleted = 0, updated_by = excluded.updated_by
               WHERE excluded.moved >= guns.moved`,
            )
            .bind(gid, text(d.name, 40), text(d.type, 60), frac(d.x), frac(d.y), hyd && id(hyd, "hydrant"), int(d.moved, now), actor.name),
        );
      }
    } else if (col === "log") {
      if (!d) throw new HttpError(400, "A log entry needs data");
      const kind = d.kind === "move" ? "move" : "check";
      const t = Math.min(int(d.t, now), now + 5 * 60_000);
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO log (id, t, kind, hid, hydrant, status, gun, gun_name, stage, wb, psi, q, aim, wind_mph, wind_dir, notes, by_name, by_email, received_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            id(rawId, "log"), t, kind, text(d.hid, 40), text(d.hydrant, 40), text(d.status, 20), text(d.gun, 40), text(d.gunName, 40),
            text(d.stage, 20), text(d.wb, 10), text(d.psi, 10), text(d.q, 20), text(d.aim, 5), text(d.windMph, 10), text(d.windDir, 5), text(d.notes, 2000), actor.name, actor.email, now,
          ),
      );
    } else if (col === "weather") {
      if (!d) throw new HttpError(400, "A weather check needs data");
      const t = Math.min(int(d.t, now), now + 5 * 60_000);
      stmts.push(
        db
          .prepare(
            `INSERT OR IGNORE INTO weather (id, t, temp_f, rh, wb_f, wind_mph, gust_mph, wind_dir, source, notes, by_name, by_email, received_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            id(rawId, "weather"), t, text(d.tempF, 10), text(d.rh, 10), text(d.wbF, 10), text(d.windMph, 10), text(d.gustMph, 10),
            text(d.windDir, 5), text(d.source, 80), text(d.notes, 1000), actor.name, actor.email, now,
          ),
      );    } else {
      throw new HttpError(400, "Unknown change type");
    }
  }
  if (stmts.length) await db.batch(stmts);
  return json(await readState(ctx.env, actor));
};
