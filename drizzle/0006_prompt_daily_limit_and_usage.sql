ALTER TABLE settings ADD COLUMN prompt_daily_limit INTEGER NOT NULL DEFAULT 20;
--> statement-breakpoint
CREATE TABLE prompt_usage (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  actor_source TEXT NOT NULL DEFAULT 'self_selected',
  member_id INTEGER,
  member_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX prompt_usage_date_idx ON prompt_usage (date);
