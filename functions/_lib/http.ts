export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}
export function error(status: number, message: string): Response {
  return json({ error: message }, status);
}
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
