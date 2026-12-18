import type { Actor, Env } from "../_lib/auth";
import { HttpError, json } from "../_lib/http";
import { currentWeather, saveReading } from "../_lib/nws";

/** Latest reading (Walhalla K96D first). Also saved to the weather log, so it fills in even if the 15-minute job is late. */
export const onRequestGet: PagesFunction<Env, string, { actor: Actor }> = async (ctx) => {
  try {
    const r = await currentWeather();
    ctx.waitUntil(saveReading(ctx.env.DB, r).catch(() => {}));
    return json(r);
  } catch (e) {
    throw new HttpError(502, (e as Error).message);
  }
};
