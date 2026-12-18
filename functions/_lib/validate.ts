import { HttpError } from "./http";

const ID = /^[A-Za-z0-9_-]{1,40}$/;
export function id(v: unknown, what: string): string {
  if (typeof v !== "string" || !ID.test(v)) throw new HttpError(400, `Bad ${what} id`);
  return v;
}
export function text(v: unknown, max = 500): string {
  if (v === null || v === undefined) return "";
  return String(v).slice(0, max);
}
export function frac(v: unknown): number {
  const n = Number(v);
  if (!Number.isFinite(n)) throw new HttpError(400, "Bad position");
  return Math.min(1, Math.max(0, n));
}
export function int(v: unknown, fallback = 0): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? n : fallback;
}
