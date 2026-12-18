# Frost Fire snowmaking

Snowmaking map and check log for Frost Fire Park. The crew taps a hydrant to log a check (status, valve stage, wet bulb, water psi, snow quality, notes), drags snow guns onto the hydrants they're running on, and everyone sees the same map and log. It works on phones with no signal: checks and gun moves wait on the phone and sync when it reconnects.

- **Stack:** Cloudflare Pages (plain HTML/JS, no build step) · Pages Functions API · D1 (SQLite) · Cloudflare Access (email one-time PIN). Same pattern as Bluestem CRM.
- **Who can get in:** anyone whose email is on the Access policy. No Claude or GitHub account needed. They type their email, get a 6-digit code, and stay signed in for the session length you set.
- **Offline:** a service worker keeps the page, script and map images on the phone. Open the app once with signal on each phone (and "Add to Home Screen"), then it opens without signal.

## Files
- `public/` the app: `index.html`, `app.js`, `sw.js` (offline), `map.jpg` (trail map, **add this**), `layout.jpg` (KLJ infrastructure layout, shown as a reference).
- `functions/api/state.ts` returns hydrants, guns and the newest 2,000 log rows. `functions/api/sync.ts` applies a phone's queued changes (safe to replay).
- `migrations/0002_seed_hydrants.sql` seeds Aidan's 25 pins (H-1 to H-25, at their spots on the trail map) and H-26 to H-33 parked along the bottom edge for someone to drag into place.

## Before the first deploy
Put the trail map image at `public/map.jpg`. It must be the same image Aidan's map used (pins are stored as fractions of its width and height), or the 25 seeded pins will be off.

## First-time deploy
1. `npm install`, then `npx wrangler login`
2. `npx wrangler d1 create frost-fire-snowmaking`, then paste the `database_id` into `wrangler.toml`.
3. `npm run db:migrate:remote`
4. `npx wrangler pages project create frost-fire-snowmaking --production-branch main`, then `npm run deploy`.
5. In **Zero Trust → Access → Applications**, add a **Self-hosted** application named "Frost Fire snowmaking" with hostnames `frost-fire-snowmaking.pages.dev` and `*.frost-fire-snowmaking.pages.dev` (plus a custom domain if you add one). Set **Session duration** to 1 month so crew aren't asked to sign in on the hill. Add one policy:
   - **Crew**: action Allow, include Emails, list each crew member's email. Login method: One-time PIN.
6. Copy the application's **AUD tag** (its Overview tab) into `ACCESS_AUD` in `wrangler.toml` (the team domain is already the Bluestem one). Then `npm run deploy` again.
7. Check that signed out, `frost-fire-snowmaking.pages.dev` shows the Cloudflare login, and that after signing in the header says "signed in as …".

## Adding crew
1. Add their email to the Access **Crew** policy.
2. Optional, to show a proper name in the log instead of the start of their email:
   ```bash
   npx wrangler d1 execute frost-fire-snowmaking --remote --command "INSERT INTO crew (email, display_name) VALUES ('EMAIL', 'NAME')"
   ```
   To remove someone, take them off the policy (and optionally `UPDATE crew SET active = 0 WHERE email = 'EMAIL'`).

## Local development
```bash
npm install
cp .dev.vars.example .dev.vars        # local-only login as dev@example.com
npm run db:migrate:local
npm run dev                           # http://127.0.0.1:8788
npm test                              # end-to-end smoke test against a fresh local DB
```

## Data
Log rows are never edited, so a phone that was offline can resend them safely. Download the log as CSV from the page (filters apply). For a full export: `npx wrangler d1 export frost-fire-snowmaking --remote --output backup.sql`.
