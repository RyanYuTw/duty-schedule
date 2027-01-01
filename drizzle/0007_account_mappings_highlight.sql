CREATE TABLE account_mappings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_key TEXT NOT NULL,
  account_key_normalized TEXT NOT NULL,
  account_label TEXT NOT NULL DEFAULT '',
  member_id INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX account_mappings_key_idx ON account_mappings (account_key_normalized);
--> statement-breakpoint
CREATE INDEX account_mappings_member_idx ON account_mappings (member_id);
