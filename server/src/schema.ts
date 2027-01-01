import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// 輪值人員。gender 僅供湯圓角色生成，API 不回傳、不顯示於畫面。
export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  // 暱稱；空字串＝未設定，畫面改顯示姓名
  nickname: text("nickname").notNull().default(""),
  gender: text("gender", { enum: ["m", "f"] }).notNull().default("m"),
  color: text("color").notNull().default("#f8f2e4"),
  accessory: text("accessory").notNull().default("cap"),
  // 已停用（原為文字描述調整造形的設定），保留欄位以相容匯出資料
  characterJson: text("character_json").notNull().default("{}"),
  characterPrompt: text("character_prompt").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  active: integer("active").notNull().default(1),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 輪值推算設定（單列 id=1）。skip_weekends 欄位語意為「跳過週末（星期六）、週日（星期日）」，
// API 以 skipSatSun 暴露。
export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  startDate: text("start_date").notNull().default("2027-01-04"),
  startMemberId: integer("start_member_id"),
  skipWeekends: integer("skip_weekends").notNull().default(1),
  holidaysSeeded: integer("holidays_seeded").notNull().default(0),
  holidaysSyncedAt: integer("holidays_synced_at", { mode: "timestamp_ms" }),
  holidaysSyncRequestedAt: integer("holidays_sync_requested_at", { mode: "timestamp_ms" }),
  holidaysSyncNote: text("holidays_sync_note").notNull().default(""),
  // 已停用，保留欄位以相容匯出資料
  promptDailyLimit: integer("prompt_daily_limit").notNull().default(20),
  // 湯圓造形季節：auto 依台灣月份（11–2 月冬季、3–10 月夏季），或手動指定 summer/winter
  outfitSeasonMode: text("outfit_season_mode", { enum: ["auto", "summer", "winter"] }).notNull().default("auto"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 假日/節慶/補班覆寫。source: google（同步）/ seed（2027 種子）/ manual（手動覆寫，優先於同步）
 // kind: holiday（放假跳過）/ festival（節慶僅標示）/ workday（照常上班/補班，強制輪值）
export const holidays = sqliteTable("holidays", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  label: text("label").notNull().default(""),
  source: text("source", { enum: ["google", "seed", "manual"] }).notNull().default("manual"),
  kind: text("kind", { enum: ["holiday", "festival", "workday"] }).notNull().default("holiday"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 指定/覆寫某日值日人員
export const overrides = sqliteTable("overrides", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull().unique(),
  memberId: integer("member_id").notNull(),
  createdBy: text("created_by").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const checklistItems = sqliteTable("checklist_items", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  groupLabel: text("group_label").notNull().default(""),
  text: text("text").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  active: integer("active").notNull().default(1),
});


// 已停用（原為 AI 解析計次），保留資料表以相容匯出資料。
export const promptUsage = sqliteTable("prompt_usage", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  date: text("date").notNull(),
  actorName: text("actor_name").notNull(),
  actorSource: text("actor_source", { enum: ["platform", "self_selected"] }).notNull().default("self_selected"),
  memberId: integer("member_id"),
  memberName: text("member_name").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 登入帳號對應：平台登入識別（穩定 ID 優先，其次名稱）→ 輪值人員，
// 命中時自動強調該人員（月曆/場景/順序）。同一帳號只能對應一位人員
// （normalized 唯一），同一人員可被多個帳號對應。僅擁有者可維護。
export const accountMappings = sqliteTable("account_mappings", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountKey: text("account_key").notNull(),
  accountKeyNormalized: text("account_key_normalized").notNull(),
  accountLabel: text("account_label").notNull().default(""),
  memberId: integer("member_id").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 操作紀錄：誰、何時、做了什麼、變更前後（姓名快照，刪除人員不影響歷史）
export const auditLog = sqliteTable("audit_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  actorName: text("actor_name").notNull(),
  actorSource: text("actor_source", { enum: ["platform", "self_selected"] }).notNull().default("self_selected"),
  actionType: text("action_type").notNull(),
  summary: text("summary").notNull(),
  beforeText: text("before_text").notNull().default(""),
  afterText: text("after_text").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});
