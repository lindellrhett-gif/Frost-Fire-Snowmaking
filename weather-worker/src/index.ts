// Every 15 minutes: read the Walhalla (K96D) weather station and save it to the snowmaking weather log.
import { currentWeather, saveReading } from "../../functions/_lib/nws";

interface Env {
  DB: D1Database;
}

export default {
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(currentWeather().then((r) => saveReading(env.DB, r)));
  },
};
