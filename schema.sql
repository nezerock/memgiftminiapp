CREATE TABLE IF NOT EXISTS users (
  telegram_id INTEGER PRIMARY KEY,
  first_name TEXT NOT NULL,
  username TEXT,
  is_admin INTEGER NOT NULL DEFAULT 0,
  banned_until INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id INTEGER NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('bug','scam','idea')),
  topic TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  image_data TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  admin_comment TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);
CREATE INDEX IF NOT EXISTS reports_by_user ON reports(telegram_id,id DESC);
CREATE TABLE IF NOT EXISTS quest (
  id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL, report_type TEXT NOT NULL,
  required_count INTEGER NOT NULL, winners_limit INTEGER NOT NULL, prizes_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quest_claims (
  quest_id INTEGER NOT NULL, telegram_id INTEGER NOT NULL, prize_rank INTEGER NOT NULL,
  claimed_at INTEGER NOT NULL, PRIMARY KEY(quest_id,telegram_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS quest_prize_rank ON quest_claims(quest_id,prize_rank);
