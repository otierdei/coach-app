-- "Update prices" button (23.12.2026): one row per start of the price run, so a double tap never starts two
CREATE TABLE IF NOT EXISTS fin_run (
  at INTEGER PRIMARY KEY,
  done INTEGER
);
