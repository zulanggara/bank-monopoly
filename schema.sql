CREATE TABLE IF NOT EXISTS docs (
  path   TEXT PRIMARY KEY,
  col    TEXT NOT NULL,
  id     TEXT NOT NULL,
  data   TEXT,              -- NULL = sudah dihapus
  seq    INTEGER NOT NULL,  -- nomor urut perubahan, dipakai untuk sinkronisasi
  holder TEXT,
  until  INTEGER
);
CREATE INDEX IF NOT EXISTS docs_col_seq ON docs (col, seq);
CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL);
INSERT OR IGNORE INTO meta (k, v) VALUES ('seq', 0);
