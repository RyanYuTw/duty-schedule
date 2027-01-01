CREATE TABLE holidays_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',
  kind TEXT NOT NULL DEFAULT 'holiday',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO holidays_new (id, date, label, source, kind, created_at)
  SELECT id, date, label, 'manual', 'holiday', created_at FROM holidays;
--> statement-breakpoint
DROP TABLE holidays;
--> statement-breakpoint
ALTER TABLE holidays_new RENAME TO holidays;
--> statement-breakpoint
CREATE INDEX holidays_date ON holidays (date);
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN holidays_seeded INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN holidays_synced_at INTEGER;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN holidays_sync_requested_at INTEGER;
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN holidays_sync_note TEXT NOT NULL DEFAULT '';
