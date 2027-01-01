// 本機 SQLite：首次啟動時依序執行 drizzle migrations，再匯入 data/*.json；
// 之後啟動只補跑新增的 migrations，進度記在 PRAGMA user_version。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { createClient, type InStatement } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import journal from "../drizzle/meta/_journal.json";

const root = join(import.meta.dir, "..");
/** 有 private/data（不進 Git 的真實資料）就優先匯入，否則用 data/ 的虛構範例 */
const dataDir = [join(root, "private/data"), join(root, "data")].find((dir) => existsSync(dir)) ?? join(root, "data");
/** 加入升級機制前建立的資料庫沒有版本號，已套用到第 9 個 migration（0009） */
const BASELINE = 9;
const TABLES = [
  "members", "settings", "holidays", "overrides",
  "checklist_items", "prompt_usage", "account_mappings", "audit_log",
];

type Value = string | number | null;
interface Dump { columns: string[]; rows: Array<Record<string, Value>> }

/** 從第 from 個之後的 migrations，最後記下版本號 */
async function migrationStatements(from: number): Promise<InStatement[]> {
  const out: InStatement[] = [];
  for (const { tag } of journal.entries.slice(from)) {
    const text = await Bun.file(join(root, "drizzle", `${tag}.sql`)).text();
    out.push(...text.split("--> statement-breakpoint").map((s) => s.trim()).filter(Boolean));
  }
  out.push(`PRAGMA user_version = ${journal.entries.length}`);
  return out;
}

async function initialStatements(): Promise<InStatement[]> {
  const out = await migrationStatements(0);
  for (const table of TABLES) {
    const { columns, rows } = (await Bun.file(join(dataDir, `${table}.json`)).json()) as Dump;
    const sql = `INSERT INTO ${table} (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")})`;
    out.push(...rows.map((row) => ({ sql, args: columns.map((c) => row[c] ?? null) })));
  }
  return out;
}

export async function openDb() {
  const path = process.env.DB_PATH ?? join(root, "local.db");
  const client = createClient({ url: `file:${path}` });
  const existing = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'members'");
  if (existing.rows.length === 0) {
    await client.batch(await initialStatements(), "write"); // 單一交易，失敗會全部還原
    console.log(`已建立資料庫並匯入資料：${path}`);
  } else {
    const version = Number((await client.execute("PRAGMA user_version")).rows[0]?.[0]) || BASELINE;
    if (version < journal.entries.length) {
      await client.batch(await migrationStatements(version), "write");
      console.log(`已升級資料庫：${path}`);
    }
  }
  return drizzle(client);
}
