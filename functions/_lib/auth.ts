import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

export interface Env {
  DB: D1Database;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  APP_TIMEZONE: string;
  /** "1" only in local .dev.vars. Never set in production. */
  DEV_AUTH?: string;
}

export interface Actor {
  email: string;
  name: string;
}

export class AuthError extends Error {}

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
function jwks(teamDomain: string) {
  let set = jwksCache.get(teamDomain);
  if (!set) {
    set = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, set);
  }
  return set;
}

/**
 * Works out who is calling. In production every request must carry the JWT that Cloudflare Access
 * adds after a crew member signs in with their email. Who may sign in is set by the Access policy;
 * the crew table only gives them a display name (otherwise the part of the email before the @).
 */
export async function authenticate(request: Request, env: Env): Promise<Actor> {
  let email: string | undefined;
  if (env.DEV_AUTH === "1") {
    email = request.headers.get("X-Dev-User") || "dev@example.com";
  } else {
    if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || env.ACCESS_AUD.startsWith("PASTE")) throw new AuthError("Access is not configured on this deployment");
    const token = request.headers.get("Cf-Access-Jwt-Assertion");
    if (!token) throw new AuthError("Sign in through Cloudflare Access");
    try {
      const { payload } = await jwtVerify(token, jwks(env.ACCESS_TEAM_DOMAIN), {
        issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
        audience: env.ACCESS_AUD,
      });
      email = (payload as JWTPayload & { email?: string }).email;
    } catch {
      throw new AuthError("Your sign-in could not be verified. Sign in again.");
    }
    if (!email) throw new AuthError("This sign-in has no email");
  }
  const row = await env.DB.prepare("SELECT display_name, active FROM crew WHERE email = ?").bind(email).first<{ display_name: string; active: number }>();
  if (row && !row.active) throw new AuthError("You are no longer on the snowmaking crew list");
  return { email, name: row?.display_name || email.split("@")[0] };
}
