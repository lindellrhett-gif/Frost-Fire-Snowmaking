-- Weather checks, logged before a gun round: wet bulb and wind, so the crew can see how they changed since the last check.
CREATE TABLE weather (
  id TEXT PRIMARY KEY,
  t INTEGER NOT NULL,                      -- when it was logged on the phone
  temp_f TEXT NOT NULL DEFAULT '',
  rh TEXT NOT NULL DEFAULT '',             -- relative humidity %
  wb_f TEXT NOT NULL DEFAULT '',           -- wet bulb °F
  wind_mph TEXT NOT NULL DEFAULT '',
  gust_mph TEXT NOT NULL DEFAULT '',
  wind_dir TEXT NOT NULL DEFAULT '',       -- compass, e.g. NW
  source TEXT NOT NULL DEFAULT '',         -- e.g. "NWS KD55 6:15 AM" or "crew gauge"
  notes TEXT NOT NULL DEFAULT '',
  by_name TEXT NOT NULL DEFAULT '',
  by_email TEXT NOT NULL DEFAULT '',
  received_at INTEGER NOT NULL
);
CREATE INDEX weather_t ON weather (t DESC);

-- Which way a gun is pointed when it is checked (compass, e.g. NW).
ALTER TABLE log ADD COLUMN aim TEXT NOT NULL DEFAULT '';
-- Wind at the time of a check (filled in automatically from the latest weather reading).
ALTER TABLE log ADD COLUMN wind_mph TEXT NOT NULL DEFAULT '';
ALTER TABLE log ADD COLUMN wind_dir TEXT NOT NULL DEFAULT '';
