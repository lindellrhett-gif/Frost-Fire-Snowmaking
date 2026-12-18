const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Block cross-site writes (CSRF). The browser sends the Access login cookie with any request to this
 * domain, so another site could otherwise make a signed-in teammate's browser POST here.
 * Scripts and agents send neither Origin nor Sec-Fetch-Site, so they are unaffected.
 * Returns [status, message] when the request must be refused, or null when it may go on.
 */
export function checkSameOrigin(request: Request): [number, string] | null {
  if (SAFE_METHODS.has(request.method)) return null;
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return [403, "Cross-site requests are not allowed"];
  }
  const origin = request.headers.get("origin");
  if (origin) {
    let host: string | null = null;
    try {
      host = new URL(origin).host;
    } catch {
      host = null;
    }
    if (host !== new URL(request.url).host) return [403, "Cross-site requests are not allowed"];
  }
  const length = request.headers.get("content-length");
  const hasBody = request.body !== null && (length === null ? request.headers.has("transfer-encoding") || request.headers.has("content-type") : length !== "0");
  if (hasBody) {
    const type = (request.headers.get("content-type") ?? "").toLowerCase();
    if (!type.startsWith("application/json")) return [415, "Send the request body as application/json"];
  }
  return null;
}
