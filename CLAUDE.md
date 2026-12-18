# Frost Fire snowmaking

Snowmaking map, snow gun tracking and check log for Frost Fire Park. Cloudflare Pages (plain HTML/JS in `public/`, no build step), API as Pages Functions in `functions/`, D1 database (`migrations/`), behind Cloudflare Access. Same pattern as Bluestem CRM.

## Commands
- `npm run dev`: local app + API on :8788 (local D1, dev login via `.dev.vars`).
- `npm run db:migrate:local` / `npm run db:migrate:remote`.
- `npm test` (local end-to-end smoke test), `npm run typecheck`.
- `npm run deploy`: deploy `public/` and the functions to Cloudflare Pages.

## Conventions
- The page must keep working offline: every write goes through the outbox in `public/app.js` and `/api/sync`, and every sync op must be safe to replay.
- Log rows are append-only (INSERT OR IGNORE by id). Hydrants and guns are soft-deleted.
- Bump `CACHE` in `public/sw.js` when files the shell caches change shape.
- Never commit real emails, tokens or `.dev.vars`. Crew are added in the Access policy (and optionally the `crew` table with a wrangler command), not in a migration.
- Commits are authored by Rhett with no AI attribution: no Co-Authored-By trailer or "Generated with" line.
