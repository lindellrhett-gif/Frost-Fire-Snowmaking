// Every 15 minutes: read the Walhalla (K96D) weather station and save it to the snowmaking weather log.
import { currentWeather, saveReading, walhallaReadings } from "../../functions/_lib/nws";

interface Env {
  DB: D1Database;
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    // Save every Walhalla reading we don't have yet (not only the newest), so none get skipped.
    ctx.waitUntil(
      (async () => {
        const w = await walhallaReadings();
        if (w.length) for (const r of w) await saveReading(env.DB, r);
        else await saveReading(env.DB, await currentWeather());
      })(),
    );
  },
};
