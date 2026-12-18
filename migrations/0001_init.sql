-- Frost Fire snowmaking. Times are epoch milliseconds (INTEGER). Positions are fractions (0-1) of public/map.jpg.

CREATE TABLE crew (
  email TEXT PRIMARY KEY COLLATE NOCASE,   -- the email they sign in with (Cloudflare Access)
  display_name TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE hydrants (
  id TEXT PRIMARY KEY,
  n INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT '',
  trail TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT 'Air & water',
  notes TEXT NOT NULL DEFAULT '',
  x REAL NOT NULL,
  y REAL NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL DEFAULT ''
);

CREATE TABLE guns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL DEFAULT '',
  x REAL NOT NULL,
  y REAL NOT NULL,
  hydrant TEXT NOT NULL DEFAULT '',        -- hydrants.id it is hooked up to, or ''
  moved INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL DEFAULT ''
);

-- One row per check or gun move. Never edited, so offline phones can replay safely (INSERT OR IGNORE by id).
CREATE TABLE log (
  id TEXT PRIMARY KEY,
  t INTEGER NOT NULL,                      -- when it happened on the phone
  kind TEXT NOT NULL CHECK (kind IN ('check', 'move')),
  hid TEXT NOT NULL DEFAULT '',
  hydrant TEXT NOT NULL DEFAULT '',        -- hydrant name at the time
  status TEXT NOT NULL DEFAULT '',
  gun TEXT NOT NULL DEFAULT '',
  gun_name TEXT NOT NULL DEFAULT '',
  stage TEXT NOT NULL DEFAULT '',
  wb TEXT NOT NULL DEFAULT '',
  psi TEXT NOT NULL DEFAULT '',
  q TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  by_name TEXT NOT NULL DEFAULT '',
  by_email TEXT NOT NULL DEFAULT '',
  received_at INTEGER NOT NULL
);
CREATE INDEX log_t ON log (t DESC);
CREATE INDEX log_hid ON log (hid, t DESC);
