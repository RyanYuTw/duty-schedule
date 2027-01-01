ALTER TABLE members ADD COLUMN character_json TEXT NOT NULL DEFAULT '{}';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN character_prompt TEXT NOT NULL DEFAULT '';
