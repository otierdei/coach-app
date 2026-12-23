-- Finance page (23.12.2026): amounts live here, NOT in docs, because docs are cached on the phone and mirrored to Drive.
CREATE TABLE IF NOT EXISTS fin_data (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  version INTEGER NOT NULL,
  updated_at TEXT,
  data TEXT NOT NULL
);
-- the one passkey (Face ID) that may open the page; public key only
CREATE TABLE IF NOT EXISTS fin_cred (
  slot INTEGER PRIMARY KEY CHECK (slot = 1),
  id TEXT NOT NULL,
  spki TEXT NOT NULL,
  counter INTEGER NOT NULL DEFAULT 0,
  created TEXT
);
-- single use challenges
CREATE TABLE IF NOT EXISTS fin_chal (
  c TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  exp INTEGER NOT NULL
);
