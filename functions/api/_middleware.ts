import { AuthError, authenticate, type Actor, type Env } from "../_lib/auth";
import { error, HttpError } from "../_lib/http";
import { checkSameOrigin } from "../_lib/origin";

/** Every /api request: identify the caller, then turn thrown errors into clean JSON responses. */
export const onRequest: PagesFunction<Env, string, { actor: Actor }> = async (ctx) => {
  try {
    const refused = checkSameOrigin(ctx.request);
    if (refused) return error(...refused);
    ctx.data.actor = await authenticate(ctx.request, ctx.env);
    return await ctx.next();
  } catch (e) {
    if (e instanceof AuthError) return error(401, e.message);
    if (e instanceof HttpError) return error(e.status, e.message);
    console.error(e);
    return error(500, "Something went wrong on the server. Try again.");
  }
};
