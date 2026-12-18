import type { Actor, Env } from "../_lib/auth";
import { json } from "../_lib/http";
import { readState } from "../_lib/state";

export const onRequestGet: PagesFunction<Env, string, { actor: Actor }> = async (ctx) => json(await readState(ctx.env, ctx.data.actor));
