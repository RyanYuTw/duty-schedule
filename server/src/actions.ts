// 值日生輪值表 actions。
// - 輪值依設定推算（起始日/起始人員/跳過週末（星期六）、週日（星期日）/假日清單），指定覆寫優先。
// - 所有寫入都寫入 audit_log（操作者、時間、動作、變更前後姓名快照）。
// - 操作者身分：優先平台登入身分（協作者姓名/擁有者），無平台身分時
//   要求自選身分（須為輪值人員姓名），並在紀錄標明 self_selected。
// - gender 僅供湯圓角色生成，API 只回傳 style（short/long），不回傳性別標籤。
import { defineAction, z, type ActionsModule, type Ctx, type SpaceDb } from "@hatch/space-sdk";
import { and, asc, desc, eq, gte, like, lte, ne, or } from "drizzle-orm";
import { CHECKLIST_NOTICE, OWNER_NAME } from "./owner";
import * as schema from "./schema";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const dateStr = z.string().regex(DATE_RE, "日期格式需為 YYYY-MM-DD");
const actorArg = z.string().trim().max(40).optional();

// ---------- 日期工具（以 UTC 正午避免時區偏移） ----------
function parseDate(s: string): Date {
  const [y = 1970, m = 1, d = 1] = s.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
function fmtDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
function addDays(s: string, n: number): string {
  const dt = parseDate(s);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fmtDate(dt);
}
function weekday(s: string): number {
  return parseDate(s).getUTCDay(); // 0=日
}

// ---------- 種子資料（空資料庫首次啟動時的虛構範例） ----------
const SEED_MEMBERS: Array<{ name: string; gender: "m" | "f"; color: string; accessory: string }> = [
  { name: "湯小圓", gender: "m", color: "#e3a008", accessory: "cap" },
  { name: "芝小麻", gender: "m", color: "#4a90c4", accessory: "glasses" },
  { name: "花小生", gender: "m", color: "#4da167", accessory: "headphones" },
  { name: "紅小豆", gender: "m", color: "#e07b39", accessory: "scarf" },
  { name: "抹小茶", gender: "f", color: "#ef8fb0", accessory: "bow" },
  { name: "芋小泥", gender: "f", color: "#9b7ec8", accessory: "flower" },
  { name: "桂小花", gender: "f", color: "#d94f70", accessory: "star" },
  { name: "酒小釀", gender: "f", color: "#3aa79c", accessory: "clip" },
  { name: "糯小米", gender: "m", color: "#c2452d", accessory: "tie" },
];

const SEED_CHECKLIST: Array<{ group: string; text: string }> = [
  { group: "茶水間", text: "清洗水槽" },
  { group: "茶水間", text: "處理廚餘" },
  { group: "茶水間", text: "擦拭桌面" },
  { group: "", text: "收集垃圾並更換垃圾袋" },
  { group: "", text: "整理會議室桌椅" },
  { group: "", text: "整理回收物" },
];

// 2027 年國定假日種子（2027-01-01 自 Google 行事曆「台灣的節慶假日」查證；
// 同步成功後由 google 來源取代）
const SEED_HOLIDAYS: Array<{ date: string; label: string }> = [
  { date: "2027-01-01", label: "中華民國開國紀念日/元旦" },
  { date: "2027-02-04", label: "農曆春節假日" },
  { date: "2027-02-05", label: "農曆除夕" },
  { date: "2027-02-06", label: "農曆春節" },
  { date: "2027-02-07", label: "農曆春節假日" },
  { date: "2027-02-08", label: "農曆春節假日" },
  { date: "2027-02-09", label: "農曆春節補假" },
  { date: "2027-02-10", label: "農曆春節假日補假" },
  { date: "2027-02-28", label: "和平紀念日" },
  { date: "2027-03-01", label: "和平紀念日補假" },
  { date: "2027-04-04", label: "兒童節" },
  { date: "2027-04-05", label: "清明節" },
  { date: "2027-04-06", label: "兒童節補假" },
  { date: "2027-04-30", label: "勞動節補假" },
  { date: "2027-05-01", label: "勞動節" },
  { date: "2027-06-09", label: "端午節" },
  { date: "2027-09-15", label: "中秋節" },
  { date: "2027-10-10", label: "中華民國國慶日" },
  { date: "2027-10-11", label: "中華民國國慶日補假" },
  { date: "2027-10-25", label: "台灣光復節" },
  { date: "2027-12-24", label: "行憲紀念日補假" },
  { date: "2027-12-25", label: "行憲紀念日" },
  { date: "2027-12-31", label: "中華民國開國紀念日/元旦補假" },
];

type Db = SpaceDb<typeof schema>;

async function ensureSeed(db: Db): Promise<void> {
  const existing = await db.select({ id: schema.members.id }).from(schema.members).limit(1);
  if (existing.length > 0) {
    // 既有資料補種 2027 國定假日（僅一次，flag 防重複；手動刪除後不回填）
    const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
    if (cfg && cfg.holidaysSeeded === 0) {
      const now = new Date();
      for (const h of SEED_HOLIDAYS) {
        await db.insert(schema.holidays).values({ date: h.date, label: h.label, source: "seed", kind: "holiday", createdAt: now });
      }
      await db.update(schema.settings).set({ holidaysSeeded: 1 }).where(eq(schema.settings.id, 1));
    }
    return;
  }
  const now = new Date();
  let firstId: number | null = null;
  for (let i = 0; i < SEED_MEMBERS.length; i++) {
    const m = SEED_MEMBERS[i];
    if (!m) continue;
    const [row] = await db
      .insert(schema.members)
      .values({ name: m.name, gender: m.gender, color: m.color, accessory: m.accessory, sortOrder: i, active: 1, createdAt: now, updatedAt: now })
      .returning({ id: schema.members.id });
    if (i === 0 && row) firstId = row.id;
  }
  await db.insert(schema.settings).values({
    id: 1,
    startDate: "2027-01-04",
    startMemberId: firstId,
    skipWeekends: 1,
    holidaysSeeded: 1,
    outfitSeasonMode: "auto",
    updatedAt: now,
  });
  for (const h of SEED_HOLIDAYS) {
    await db.insert(schema.holidays).values({ date: h.date, label: h.label, source: "seed", kind: "holiday", createdAt: now });
  }
  for (let i = 0; i < SEED_CHECKLIST.length; i++) {
    const item = SEED_CHECKLIST[i];
    if (!item) continue;
    await db.insert(schema.checklistItems).values({
      groupLabel: item.group,
      text: item.text,
      sortOrder: i,
      active: 1,
    });
  }
}

// ---------- 操作者身分 ----------
interface Actor { name: string; source: "platform" | "self_selected" }

async function resolveActor(ctx: Ctx, db: Db, actorName?: string): Promise<Actor> {
  const v = ctx.viewer;
  if (v?.source === "peer" && v.name) return { name: v.name, source: "platform" };
  if (v && "onBehalfOf" in v && v.onBehalfOf?.name) return { name: v.onBehalfOf.name, source: "platform" };
  if (v?.isOwner) return { name: OWNER_NAME, source: "platform" };
  const name = actorName?.trim();
  if (!name) throw new Error("請先選擇操作者身分（我是誰）再進行操作");
  const rows = await db.select({ name: schema.members.name }).from(schema.members);
  if (!rows.some((r) => r.name === name)) throw new Error("操作者身分須從輪值人員清單中選擇");
  return { name, source: "self_selected" };
}

function viewerInfo(ctx: Ctx): {
  name: string | null;
  source: "platform" | "none";
  isOwner: boolean;
  accountId: string | null;
} {
  const v = ctx.viewer;
  if (v?.source === "peer") return { name: v.name ?? null, source: "platform", isOwner: false, accountId: v.museId };
  if (v && "onBehalfOf" in v && v.onBehalfOf) {
    return { name: v.onBehalfOf.name ?? null, source: "platform", isOwner: false, accountId: v.onBehalfOf.museId };
  }
  if (v?.isOwner) {
    return {
      name: OWNER_NAME,
      source: "platform",
      isOwner: true,
      accountId: v.source === "local" ? v.userId : null,
    };
  }
  return { name: null, source: "none", isOwner: false, accountId: null };
}

// ---------- 登入帳號對應（自動強調） ----------
// 對應鍵以平台穩定 ID 為準（peer/onBehalfOf 的 museId、擁有者的 userId），
// 名稱僅作備援比對；比對時 ID 優先於名稱，避免同名誤配。
function normalizeAccountKey(key: string): string {
  return key.trim().toLowerCase();
}

/** 目前登入者的候選對應鍵：[穩定 ID..., 名稱...]，依優先序 */
function viewerAccountCandidates(ctx: Ctx): string[] {
  const v = ctx.viewer;
  const ids: string[] = [];
  const names: string[] = [];
  if (v?.source === "peer") {
    ids.push(v.museId);
    if (v.name) names.push(v.name);
  } else if (v && "onBehalfOf" in v && v.onBehalfOf) {
    ids.push(v.onBehalfOf.museId);
    if (v.onBehalfOf.name) names.push(v.onBehalfOf.name);
  } else if (v?.isOwner) {
    if (v.source === "local") ids.push(v.userId, v.ownerUserId);
    names.push(OWNER_NAME);
  }
  return [...new Set([...ids, ...names].map(normalizeAccountKey).filter(Boolean))];
}

/** 操作紀錄不露完整帳號識別（紀錄全員可查），只留頭尾遮罩 */
function maskAccountKey(key: string): string {
  const k = key.trim();
  if (k.length <= 6) return k;
  return `${k.slice(0, 4)}…${k.slice(-2)}`;
}

async function matchAccountMapping(
  db: Db,
  ctx: Ctx,
): Promise<{ memberId: number; accountLabel: string } | null> {
  const candidates = viewerAccountCandidates(ctx);
  if (candidates.length === 0) return null;
  const rows = await db.select().from(schema.accountMappings);
  for (const candidate of candidates) {
    const hit = rows.find((r) => r.accountKeyNormalized === candidate);
    if (hit) return { memberId: hit.memberId, accountLabel: hit.accountLabel };
  }
  return null;
}

/** 從人員相關的操作紀錄整理出曾出現的姓名與暱稱，包含已刪除或改過名的人 */
function memberNamesInAudit(rows: Array<{ actionType: string; summary: string; beforeText: string; afterText: string }>): string[] {
  const names = new Set<string>();
  for (const r of rows) {
    if (!["create_member", "update_member", "delete_member", "swap_members"].includes(r.actionType)) continue;
    for (const name of [...r.beforeText.split("、"), ...r.afterText.split("、")]) names.add(name.trim());
    const nicknames = /暱稱 (.+?)(?: → (.+?))?(?:、順序|；|$)/.exec(r.summary);
    for (const name of nicknames?.slice(1) ?? []) if (name) names.add(name);
  }
  names.delete("");
  return [...names];
}

async function writeAudit(
  db: Db,
  actor: Actor,
  actionType: string,
  summary: string,
  beforeText = "",
  afterText = "",
): Promise<void> {
  await db.insert(schema.auditLog).values({
    actorName: actor.name,
    actorSource: actor.source,
    actionType,
    summary,
    beforeText,
    afterText,
    createdAt: new Date(),
  });
}

function taipeiToday(): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

// ---------- 湯圓造形季節 ----------
// 冬季＝針織毛帽＋圍巾；夏季＝彩色身體＋輕便配件。自動模式依台灣月份：
// 11–2 月冬季、3–10 月夏季；手動模式由擁有者在設定頁指定。
type OutfitSeason = "summer" | "winter";
type OutfitSeasonMode = "auto" | OutfitSeason;

function outfitSeasonInfo(mode: OutfitSeasonMode): {
  mode: OutfitSeasonMode;
  effective: OutfitSeason;
  source: "auto" | "manual";
  month: number;
} {
  const month = Number(taipeiToday().slice(5, 7));
  const autoEffective: OutfitSeason = month >= 11 || month <= 2 ? "winter" : "summer";
  return {
    mode,
    effective: mode === "auto" ? autoEffective : mode,
    source: mode === "auto" ? "auto" : "manual",
    month,
  };
}

function outfitSeasonModeLabel(mode: OutfitSeasonMode): string {
  return mode === "auto" ? "自動（依月份）" : mode === "summer" ? "夏季" : "冬季";
}

function outfitSeasonLabel(season: OutfitSeason): string {
  return season === "summer" ? "夏季造形" : "冬季造形";
}

// ---------- 輪值推算 ----------
interface RosterContext {
  activeMembers: Array<typeof schema.members.$inferSelect>;
  startDate: string;
  startIndex: number;
  skipSatSun: boolean;
  holidayLabels: Map<string, string>;
  festivalLabels: Map<string, string>;
  workdaySet: Set<string>;
  overrideMap: Map<string, number>;
}

async function loadRoster(db: Db): Promise<RosterContext> {
  const all = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
  const activeMembers = all.filter((m) => m.active === 1);
  const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
  // 手動排在最後：同一天也有同步資料時，顯示手動填的名稱
  const holidayRows = (await db.select().from(schema.holidays))
    .sort((a, b) => Number(a.source === "manual") - Number(b.source === "manual"));
  const overrideRows = await db.select().from(schema.overrides);
  let startIndex = 0;
  if (cfg?.startMemberId != null) {
    const idx = activeMembers.findIndex((m) => m.id === cfg.startMemberId);
    if (idx >= 0) startIndex = idx;
  }
  return {
    activeMembers,
    startDate: cfg?.startDate ?? "2027-01-04",
    startIndex,
    skipSatSun: (cfg?.skipWeekends ?? 1) === 1,
    holidayLabels: new Map(
      holidayRows.filter((h) => h.kind === "holiday").map((h) => [h.date, h.label || "國定假日"]),
    ),
    festivalLabels: new Map(
      holidayRows.filter((h) => h.kind === "festival").map((h) => [h.date, h.label]),
    ),
    workdaySet: new Set(holidayRows.filter((h) => h.kind === "workday").map((h) => h.date)),
    overrideMap: new Map(overrideRows.map((o) => [o.date, o.memberId])),
  };
}

function isDutyDay(rc: RosterContext, date: string): boolean {
  if (date < rc.startDate) return false;
  // 手動覆寫優先：照常上班/補班日強制輪值
  if (rc.workdaySet.has(date)) return true;
  if (rc.holidayLabels.has(date)) return false;
  // 跳過週末（星期六）、週日（星期日）；國定假日/手動假日亦跳過，手動補班覆寫可強制輪值
  if (rc.skipSatSun) {
    const wd = weekday(date);
    if (wd === 0 || wd === 6) return false;
  }
  return true;
}

function nonDutyReason(rc: RosterContext, date: string): string {
  if (isDutyDay(rc, date)) return "";
  const holiday = rc.holidayLabels.get(date);
  if (holiday && !rc.workdaySet.has(date)) return holiday;
  const wd = weekday(date);
  if (rc.skipSatSun && wd === 6) return "週末";
  if (rc.skipSatSun && wd === 0) return "週日";
  if (date < rc.startDate) return "輪值尚未開始";
  return "";
}

/** 推算某日值日人員 id（不含覆寫）；非輪值日回傳 null */
function computedMemberId(rc: RosterContext, date: string): number | null {
  const n = rc.activeMembers.length;
  if (n === 0 || !isDutyDay(rc, date)) return null;
  let count = 0;
  let cur = rc.startDate;
  // 上限約 30 年，避免異常設定造成無窮迴圈
  for (let i = 0; i < 366 * 30 && cur <= date; i++) {
    if (isDutyDay(rc, cur)) count++;
    if (cur === date) break;
    cur = addDays(cur, 1);
  }
  const idx = (rc.startIndex + count - 1) % n;
  return rc.activeMembers[idx]?.id ?? null;
}

function effectiveMemberId(rc: RosterContext, date: string): number | null {
  const ov = rc.overrideMap.get(date);
  if (ov != null) return ov;
  return computedMemberId(rc, date);
}

function nextDuty(rc: RosterContext, fromDate: string, inclusive: boolean): { date: string; memberId: number } | null {
  let cur = inclusive ? fromDate : addDays(fromDate, 1);
  for (let i = 0; i < 366; i++) {
    const mid = effectiveMemberId(rc, cur);
    if (mid != null && (isDutyDay(rc, cur) || rc.overrideMap.has(cur))) return { date: cur, memberId: mid };
    cur = addDays(cur, 1);
  }
  return null;
}

// ---------- 湯圓角色 ----------
// 預設動作只從睜眼待命池指派（不含 nap），沒有成員以打盹為固定動作；
// 順序與 client tangyuan.tsx 的 AWAKE_ACTION_KEYS 一致（id 6 → 看書）。
const DEFAULT_AWAKE_ACTION_KEYS = ["wave", "jump", "spin", "tea", "stretch", "book", "sway", "clap"] as const;
function defaultActionKey(memberId: number): string {
  const idx = ((memberId - 1) % DEFAULT_AWAKE_ACTION_KEYS.length + DEFAULT_AWAKE_ACTION_KEYS.length) % DEFAULT_AWAKE_ACTION_KEYS.length;
  return DEFAULT_AWAKE_ACTION_KEYS[idx] ?? "wave";
}

const nicknameArg = z.string().trim().max(10, "暱稱最多 10 個字").optional();

/** 姓名與暱稱都不能和別人的姓名或暱稱相同，否則畫面上分不出是誰 */
function assertUniqueLabels(others: Array<{ name: string; nickname: string }>, name: string, nickname: string): void {
  if (others.some((m) => m.name === name)) throw new Error("已有同名人員");
  if (others.some((m) => m.nickname === name)) throw new Error("這個姓名已是其他人員的暱稱");
  if (nickname && others.some((m) => m.name === nickname || m.nickname === nickname)) {
    throw new Error("這個暱稱已是其他人員的姓名或暱稱");
  }
}

const memberOut = z.object({
  id: z.number(),
  name: z.string(),
  nickname: z.string(),
  /** 畫面顯示用：有暱稱用暱稱，否則用姓名 */
  displayName: z.string(),
  style: z.enum(["short", "long"]),
  color: z.string(),
  accessory: z.string(),
  sortOrder: z.number(),
  active: z.boolean(),
  character: z.object({
    action: z.string(),
    expression: z.string(),
    speed: z.string(),
  }),
});

function toMemberOut(m: typeof schema.members.$inferSelect) {
  return {
    id: m.id,
    name: m.name,
    nickname: m.nickname,
    displayName: m.nickname || m.name,
    style: (m.gender === "f" ? "long" : "short") as "short" | "long",
    color: m.color,
    accessory: m.accessory,
    sortOrder: m.sortOrder,
    active: m.active === 1,
    character: {
      action: defaultActionKey(m.id),
      // 打盹只是偶爾出現的狀態，預設表情保持睜眼微笑
      expression: "smile",
      speed: "normal",
    },
  };
}

const okResponse = z.object({ ok: z.literal(true) });

export const Actions = {
  ensureSeed: defineAction({
    description: "首次載入時建立使用者提供的輪值順序、預設設定與清潔流程（僅在資料為空時執行）。",
    request: z.object({}),
    response: okResponse,
    async handler(ctx): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      return { ok: true };
    },
  }),

  getState: defineAction({
    description: "取得輪值表完整狀態：人員、設定、假日、指定月份每日值日、今日與下一位、清潔流程項目清單。",
    request: z.object({
      today: dateStr,
      month: z.string().regex(/^\d{4}-\d{2}$/),
    }),
    response: z.object({
      members: z.array(memberOut),
      settings: z.object({
        startDate: z.string(),
        startMemberId: z.number().nullable(),
        skipSatSun: z.boolean(),
        outfitSeasonMode: z.enum(["auto", "summer", "winter"]),
        effectiveOutfitSeason: z.enum(["summer", "winter"]),
        outfitSeasonSource: z.enum(["auto", "manual"]),
        outfitSeasonMonth: z.number(),
      }),
      holidays: z.array(
        z.object({
          id: z.number(),
          date: z.string(),
          label: z.string(),
          source: z.enum(["google", "seed", "manual"]),
          kind: z.enum(["holiday", "festival", "workday"]),
        }),
      ),
      holidaySync: z.object({
        syncedAt: z.string().nullable(),
        note: z.string(),
        stale: z.boolean(),
      }),
      monthDays: z.array(
        z.object({
          date: z.string(),
          weekday: z.number(),
          memberId: z.number().nullable(),
          computedMemberId: z.number().nullable(),
          isDutyDay: z.boolean(),
          isOverride: z.boolean(),
          reason: z.string(),
          holidayLabel: z.string(),
          festivalLabel: z.string(),
          isWorkdayOverride: z.boolean(),
        }),
      ),
      todayInfo: z.object({
        date: z.string(),
        memberId: z.number().nullable(),
        isDutyDay: z.boolean(),
        isOverride: z.boolean(),
        reason: z.string(),
        nextDate: z.string().nullable(),
        nextMemberId: z.number().nullable(),
      }),
      checklist: z.array(
        z.object({
          id: z.number(),
          groupLabel: z.string(),
          text: z.string(),
          sortOrder: z.number(),
        }),
      ),
      checklistNotice: z.string(),
      viewer: z.object({
        name: z.string().nullable(),
        source: z.enum(["platform", "none"]),
        isOwner: z.boolean(),
        // 目前登入者自己的穩定識別（供設定頁對照/填入對應表）；無平台身分時為 null
        accountId: z.string().nullable(),
      }),
      // 依登入帳號對應命中的自動強調人員；未命中為 null（前端改用自選身分備援）
      highlight: z.object({
        memberId: z.number().nullable(),
        source: z.enum(["account", "none"]),
      }),
      // 對應表全表僅回傳給擁有者（設定頁維護用）；其他人只拿到自己的 highlight 結果
      accountMappings: z.array(
        z.object({
          id: z.number(),
          accountKey: z.string(),
          accountLabel: z.string(),
          memberId: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const rc = await loadRoster(db);
      const allMembers = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
      const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const holidayRows = await db.select().from(schema.holidays).orderBy(asc(schema.holidays.date));

      const [y = 2027, mo = 1] = args.month.split("-").map(Number);
      const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
      const monthDays = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const date = `${args.month}-${String(d).padStart(2, "0")}`;
        const duty = isDutyDay(rc, date);
        monthDays.push({
          date,
          weekday: weekday(date),
          memberId: effectiveMemberId(rc, date),
          computedMemberId: computedMemberId(rc, date),
          isDutyDay: duty,
          isOverride: rc.overrideMap.has(date),
          reason: duty ? "" : nonDutyReason(rc, date),
          holidayLabel: rc.holidayLabels.get(date) ?? "",
          festivalLabel: rc.festivalLabels.get(date) ?? "",
          isWorkdayOverride: rc.workdaySet.has(date),
        });
      }

      const todayDuty = isDutyDay(rc, args.today);
      const next = nextDuty(rc, args.today, false);
      const items = await db
        .select()
        .from(schema.checklistItems)
        .where(eq(schema.checklistItems.active, 1))
        .orderBy(asc(schema.checklistItems.sortOrder), asc(schema.checklistItems.id));
      const season = outfitSeasonInfo(cfg?.outfitSeasonMode ?? "auto");
      return {
        members: allMembers.map(toMemberOut),
        settings: {
          startDate: cfg?.startDate ?? "2027-01-04",
          startMemberId: cfg?.startMemberId ?? null,
          skipSatSun: (cfg?.skipWeekends ?? 1) === 1,
          outfitSeasonMode: season.mode,
          effectiveOutfitSeason: season.effective,
          outfitSeasonSource: season.source,
          outfitSeasonMonth: season.month,
        },
        holidays: holidayRows.map((h) => ({ id: h.id, date: h.date, label: h.label, source: h.source, kind: h.kind })),
        holidaySync: {
          syncedAt: cfg?.holidaysSyncedAt ? cfg.holidaysSyncedAt.toISOString() : null,
          note: cfg?.holidaysSyncNote ?? "",
          stale:
            !cfg?.holidaysSyncedAt ||
            Date.now() - cfg.holidaysSyncedAt.getTime() > 20 * 60 * 60 * 1000,
        },
        monthDays,
        todayInfo: {
          date: args.today,
          memberId: effectiveMemberId(rc, args.today),
          isDutyDay: todayDuty,
          isOverride: rc.overrideMap.has(args.today),
          reason: todayDuty ? "" : nonDutyReason(rc, args.today),
          nextDate: next?.date ?? null,
          nextMemberId: next?.memberId ?? null,
        },
        checklist: items.map((item) => ({
          id: item.id,
          groupLabel: item.groupLabel,
          text: item.text,
          sortOrder: item.sortOrder,
        })),
        checklistNotice: CHECKLIST_NOTICE,
        viewer: viewerInfo(ctx),
        highlight: await (async () => {
          const hit = await matchAccountMapping(db, ctx);
          // 對應的人員已被刪除時不強調（刪除人員時也會清對應，此為保險）
          const valid = hit && allMembers.some((m) => m.id === hit.memberId) ? hit : null;
          return {
            memberId: valid?.memberId ?? null,
            source: (valid ? "account" : "none") as "account" | "none",
          };
        })(),
        accountMappings: ctx.viewer?.isOwner
          ? (await db.select().from(schema.accountMappings).orderBy(asc(schema.accountMappings.id))).map(
              (r) => ({ id: r.id, accountKey: r.accountKey, accountLabel: r.accountLabel, memberId: r.memberId }),
            )
          : [],
      };
    },
  }),

  swapMembers: defineAction({
    description: "互換兩位輪值人員在順序中的位置，並寫入操作紀錄。",
    request: z.object({ aId: z.number().int(), bId: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      if (args.aId === args.bId) throw new Error("不能與自己互換");
      const rows = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
      const a = rows.find((m) => m.id === args.aId);
      const b = rows.find((m) => m.id === args.bId);
      if (!a || !b) throw new Error("找不到要互換的人員");
      const before = rows.map((m) => m.name).join("、");
      const now = new Date();
      await db.batch([
        db.update(schema.members).set({ sortOrder: b.sortOrder, updatedAt: now }).where(eq(schema.members.id, a.id)),
        db.update(schema.members).set({ sortOrder: a.sortOrder, updatedAt: now }).where(eq(schema.members.id, b.id)),
      ]);
      const afterRows = [...rows]
        .map((m) => (m.id === a.id ? { ...m, sortOrder: b.sortOrder } : m.id === b.id ? { ...m, sortOrder: a.sortOrder } : m))
        .sort((x, y) => x.sortOrder - y.sortOrder || x.id - y.id);
      await writeAudit(db, actor, "swap_members", `互換輪值順序：${a.name} ⇄ ${b.name}`, before, afterRows.map((m) => m.name).join("、"));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  swapDays: defineAction({
    description: "互換兩天的值日人員（以指定覆寫實現），並寫入操作紀錄。",
    request: z.object({ dateA: dateStr, dateB: dateStr, actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      if (args.dateA === args.dateB) throw new Error("不能與同一天互換");
      const rc = await loadRoster(db);
      const memberA = effectiveMemberId(rc, args.dateA);
      const memberB = effectiveMemberId(rc, args.dateB);
      if (memberA == null || memberB == null) throw new Error("非輪值日無法互換值日人員");
      if (memberA === memberB) throw new Error("兩天是同一位值日人員，無需互換");
      const nameOf = (id: number) => rc.activeMembers.find((m) => m.id === id)?.name ?? `#${id}`;
      const now = new Date();
      for (const [date, memberId] of [[args.dateA, memberB], [args.dateB, memberA]] as const) {
        const [existing] = await db.select().from(schema.overrides).where(eq(schema.overrides.date, date));
        if (existing) {
          await db.update(schema.overrides).set({ memberId, createdBy: actor.name, createdAt: now }).where(eq(schema.overrides.id, existing.id));
        } else {
          await db.insert(schema.overrides).values({ date, memberId, createdBy: actor.name, createdAt: now });
        }
      }
      await writeAudit(
        db, actor, "swap_days",
        `互換值日：${args.dateA}（${nameOf(memberA)}）⇄ ${args.dateB}（${nameOf(memberB)}）`,
        `${args.dateA}：${nameOf(memberA)}；${args.dateB}：${nameOf(memberB)}`,
        `${args.dateA}：${nameOf(memberB)}；${args.dateB}：${nameOf(memberA)}`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setOverride: defineAction({
    description: "指定某日的值日人員（覆寫推算值），並寫入操作紀錄。",
    request: z.object({ date: dateStr, memberId: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const rc = await loadRoster(db);
      const target = rc.activeMembers.find((m) => m.id === args.memberId);
      if (!target) throw new Error("指定的人員不存在或已停用");
      const beforeId = effectiveMemberId(rc, args.date);
      const beforeName = beforeId != null ? rc.activeMembers.find((m) => m.id === beforeId)?.name ?? "（無）" : "（非輪值日）";
      const now = new Date();
      const [existing] = await db.select().from(schema.overrides).where(eq(schema.overrides.date, args.date));
      if (existing) {
        await db.update(schema.overrides).set({ memberId: args.memberId, createdBy: actor.name, createdAt: now }).where(eq(schema.overrides.id, existing.id));
      } else {
        await db.insert(schema.overrides).values({ date: args.date, memberId: args.memberId, createdBy: actor.name, createdAt: now });
      }
      await writeAudit(db, actor, "set_override", `指定 ${args.date} 值日人員為 ${target.name}`, `${args.date}：${beforeName}`, `${args.date}：${target.name}（指定）`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  clearOverride: defineAction({
    description: "取消某日的指定覆寫，回到推算值，並寫入操作紀錄。",
    request: z.object({ date: dateStr, actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const rc = await loadRoster(db);
      const [existing] = await db.select().from(schema.overrides).where(eq(schema.overrides.date, args.date));
      if (!existing) throw new Error("該日沒有指定覆寫");
      const beforeName = rc.activeMembers.find((m) => m.id === existing.memberId)?.name ?? `#${existing.memberId}`;
      await db.delete(schema.overrides).where(eq(schema.overrides.id, existing.id));
      const rcAfter = await loadRoster(db);
      const afterId = effectiveMemberId(rcAfter, args.date);
      const afterName = afterId != null ? rcAfter.activeMembers.find((m) => m.id === afterId)?.name ?? "（無）" : "（非輪值日）";
      await writeAudit(db, actor, "clear_override", `取消 ${args.date} 的指定（原指定 ${beforeName}）`, `${args.date}：${beforeName}（指定）`, `${args.date}：${afterName}（推算）`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  createMember: defineAction({
    description: "新增輪值人員（姓名、暱稱、裝扮風格、顏色、配件、順序位置），並寫入操作紀錄。",
    request: z.object({
      name: z.string().trim().min(1, "請輸入姓名").max(20),
      nickname: nicknameArg,
      style: z.enum(["short", "long"]),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "顏色格式不正確"),
      accessory: z.string().trim().min(1).max(20),
      position: z.number().int().min(1).max(99).optional(),
      actorName: actorArg,
    }),
    response: z.object({ ok: z.literal(true), id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const rows = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
      const nickname = args.nickname ?? "";
      assertUniqueLabels(rows, args.name, nickname);
      const pos = Math.min(args.position ?? rows.length + 1, rows.length + 1);
      const now = new Date();
      // 插入位置之後的人員順序後移
      for (const m of rows) {
        if (m.sortOrder >= pos - 1) {
          await db.update(schema.members).set({ sortOrder: m.sortOrder + 1, updatedAt: now }).where(eq(schema.members.id, m.id));
        }
      }
      const [row] = await db
        .insert(schema.members)
        .values({
          name: args.name,
          nickname,
          gender: args.style === "long" ? "f" : "m",
          color: args.color,
          accessory: args.accessory,
          sortOrder: pos - 1,
          active: 1,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: schema.members.id });
      await writeAudit(db, actor, "create_member", `新增輪值人員 ${args.name}（${nickname ? `暱稱 ${nickname}、` : ""}順序第 ${pos} 位）`, "", args.name);
      ctx.invalidateQueries();
      return { ok: true as const, id: row?.id ?? 0 };
    },
  }),

  updateMember: defineAction({
    description: "編輯輪值人員（姓名、暱稱、裝扮風格、顏色、配件、順序位置、啟用/停用），並寫入操作紀錄。",
    request: z.object({
      id: z.number().int(),
      name: z.string().trim().min(1, "請輸入姓名").max(20),
      nickname: nicknameArg,
      style: z.enum(["short", "long"]),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "顏色格式不正確"),
      accessory: z.string().trim().min(1).max(20),
      position: z.number().int().min(1).max(99).optional(),
      active: z.boolean(),
      actorName: actorArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const rows = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
      const target = rows.find((m) => m.id === args.id);
      if (!target) throw new Error("找不到該人員");
      const nickname = args.nickname ?? target.nickname;
      assertUniqueLabels(rows.filter((m) => m.id !== args.id), args.name, nickname);
      const now = new Date();
      await db
        .update(schema.members)
        .set({
          name: args.name,
          nickname,
          gender: args.style === "long" ? "f" : "m",
          color: args.color,
          accessory: args.accessory,
          active: args.active ? 1 : 0,
          updatedAt: now,
        })
        .where(eq(schema.members.id, args.id));
      // 位置調整：重新排序全體
      if (args.position != null) {
        const ordered = rows.filter((m) => m.id !== args.id);
        const pos = Math.min(Math.max(args.position, 1), ordered.length + 1);
        ordered.splice(pos - 1, 0, target);
        for (let i = 0; i < ordered.length; i++) {
          const m = ordered[i];
          if (m) await db.update(schema.members).set({ sortOrder: i, updatedAt: now }).where(eq(schema.members.id, m.id));
        }
      }
      const changes: string[] = [];
      if (target.name !== args.name) changes.push(`姓名 ${target.name} → ${args.name}`);
      if (target.nickname !== nickname) changes.push(`暱稱 ${target.nickname || "（未設定）"} → ${nickname || "（未設定）"}`);
      if (target.color !== args.color) changes.push("顏色變更");
      if (target.accessory !== args.accessory) changes.push("配件變更");
      if ((target.gender === "f" ? "long" : "short") !== args.style) changes.push("裝扮風格變更");
      if ((target.active === 1) !== args.active) changes.push(args.active ? "重新啟用" : "停用");
      if (args.position != null && args.position !== target.sortOrder + 1) changes.push(`順序第 ${target.sortOrder + 1} 位 → 第 ${args.position} 位`);
      await writeAudit(
        db, actor, "update_member",
        `編輯輪值人員 ${target.name}${changes.length ? `：${changes.join("；")}` : "（無變更）"}`,
        target.name, args.name,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteMember: defineAction({
    description: "刪除輪值人員（歷史操作紀錄保留姓名快照），並寫入操作紀錄。",
    request: z.object({ id: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const [target] = await db.select().from(schema.members).where(eq(schema.members.id, args.id));
      if (!target) throw new Error("找不到該人員");
      const remaining = await db.select({ id: schema.members.id }).from(schema.members);
      if (remaining.length <= 1) throw new Error("至少保留一位輪值人員");
      await db.delete(schema.overrides).where(eq(schema.overrides.memberId, args.id));
      await db.delete(schema.accountMappings).where(eq(schema.accountMappings.memberId, args.id));
      const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      if (cfg?.startMemberId === args.id) {
        await db.update(schema.settings).set({ startMemberId: null, updatedAt: new Date() }).where(eq(schema.settings.id, 1));
      }
      await db.delete(schema.members).where(eq(schema.members.id, args.id));
      // 重新編排順序
      const rows = await db.select().from(schema.members).orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
      for (let i = 0; i < rows.length; i++) {
        const m = rows[i];
        if (m && m.sortOrder !== i) await db.update(schema.members).set({ sortOrder: i }).where(eq(schema.members.id, m.id));
      }
      await writeAudit(db, actor, "delete_member", `刪除輪值人員 ${target.name}`, target.name, "");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateSettings: defineAction({
    description: "更新輪值推算設定（起始日期、起始人員、是否跳過週末（星期六）、週日（星期日）），並寫入操作紀錄。",
    request: z.object({
      startDate: dateStr,
      startMemberId: z.number().int().nullable(),
      skipSatSun: z.boolean(),
      actorName: actorArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const members = await db.select().from(schema.members);
      const nameOf = (id: number | null | undefined) =>
        id == null ? "順序第 1 位" : members.find((m) => m.id === id)?.name ?? `#${id}`;
      if (args.startMemberId != null && !members.some((m) => m.id === args.startMemberId && m.active === 1)) {
        throw new Error("起始人員不存在或已停用");
      }
      const before = `起始 ${cfg?.startDate ?? ""}・${nameOf(cfg?.startMemberId)}・${cfg?.skipWeekends === 1 ? "跳過週末、週日" : "不跳過週末、週日"}`;
      const after = `起始 ${args.startDate}・${nameOf(args.startMemberId)}・${args.skipSatSun ? "跳過週末、週日" : "不跳過週末、週日"}`;
      await db
        .update(schema.settings)
        .set({ startDate: args.startDate, startMemberId: args.startMemberId, skipWeekends: args.skipSatSun ? 1 : 0, updatedAt: new Date() })
        .where(eq(schema.settings.id, 1));
      await writeAudit(db, actor, "update_settings", "更新輪值設定", before, after);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateOutfitSeasonMode: defineAction({
    description: "設定湯圓造形季節（自動依台灣月份、夏季輕便造形或冬季針織帽圍）。僅空間擁有者可調整，並寫入操作紀錄。",
    request: z.object({
      mode: z.enum(["auto", "summer", "winter"]),
      actorName: actorArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const v = ctx.viewer;
      const isOwnerSide = !!v && (v.isOwner || ("delegate" in v && !!v.delegate));
      if (!isOwnerSide) throw new Error("湯圓造形季節僅空間擁有者可調整");
      const actor = await resolveActor(ctx, db, args.actorName);
      const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const beforeMode = cfg?.outfitSeasonMode ?? "auto";
      if (beforeMode === args.mode) {
        throw new Error(`湯圓造形季節已是「${outfitSeasonModeLabel(args.mode)}」，無需變更`);
      }
      const before = outfitSeasonInfo(beforeMode);
      const after = outfitSeasonInfo(args.mode);
      await db
        .update(schema.settings)
        .set({ outfitSeasonMode: args.mode, updatedAt: new Date() })
        .where(eq(schema.settings.id, 1));
      await writeAudit(
        db, actor, "update_outfit_season",
        `調整湯圓造形季節：${outfitSeasonModeLabel(beforeMode)} → ${outfitSeasonModeLabel(args.mode)}（目前生效：${outfitSeasonLabel(after.effective)}，${after.source === "auto" ? `自動依 ${after.month} 月` : "手動指定"}）`,
        `${outfitSeasonModeLabel(beforeMode)}（生效：${outfitSeasonLabel(before.effective)}）`,
        `${outfitSeasonModeLabel(args.mode)}（生效：${outfitSeasonLabel(after.effective)}）`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  saveAccountMapping: defineAction({
    description: "新增或編輯登入帳號對應（平台登入識別對應到一位輪值人員，命中時自動強調）。僅空間擁有者可維護，並寫入操作紀錄。",
    request: z.object({
      id: z.number().int().nullable(),
      accountKey: z.string().trim().min(1, "請輸入登入帳號識別").max(120),
      accountLabel: z.string().trim().max(60).default(""),
      memberId: z.number().int(),
      actorName: actorArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      if (!ctx.viewer?.isOwner) throw new Error("登入帳號對應僅空間擁有者可維護");
      const actor = await resolveActor(ctx, db, args.actorName);
      const members = await db.select().from(schema.members);
      const member = members.find((m) => m.id === args.memberId);
      if (!member) throw new Error("對應的人員不存在");
      const normalized = normalizeAccountKey(args.accountKey);
      const rows = await db.select().from(schema.accountMappings);
      const duplicate = rows.find((r) => r.accountKeyNormalized === normalized && r.id !== args.id);
      if (duplicate) {
        const dupMember = members.find((m) => m.id === duplicate.memberId);
        throw new Error(`此登入帳號已對應到 ${dupMember?.name ?? "其他人員"}，請編輯該筆對應`);
      }
      const describe = (label: string, key: string, memberName: string) =>
        `${label || maskAccountKey(key)}（${maskAccountKey(key)}）→ ${memberName}`;
      const now = new Date();
      if (args.id == null) {
        await db.insert(schema.accountMappings).values({
          accountKey: args.accountKey,
          accountKeyNormalized: normalized,
          accountLabel: args.accountLabel,
          memberId: args.memberId,
          createdAt: now,
          updatedAt: now,
        });
        await writeAudit(
          db, actor, "create_account_mapping",
          `新增登入帳號對應：${describe(args.accountLabel, args.accountKey, member.name)}`,
          "", describe(args.accountLabel, args.accountKey, member.name),
        );
      } else {
        const existing = rows.find((r) => r.id === args.id);
        if (!existing) throw new Error("找不到該筆帳號對應");
        const beforeMember = members.find((m) => m.id === existing.memberId);
        await db
          .update(schema.accountMappings)
          .set({
            accountKey: args.accountKey,
            accountKeyNormalized: normalized,
            accountLabel: args.accountLabel,
            memberId: args.memberId,
            updatedAt: now,
          })
          .where(eq(schema.accountMappings.id, args.id));
        await writeAudit(
          db, actor, "update_account_mapping",
          `編輯登入帳號對應：${describe(args.accountLabel, args.accountKey, member.name)}`,
          describe(existing.accountLabel, existing.accountKey, beforeMember?.name ?? `#${existing.memberId}`),
          describe(args.accountLabel, args.accountKey, member.name),
        );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteAccountMapping: defineAction({
    description: "刪除登入帳號對應（該帳號之後不再自動強調，改用自選身分備援）。僅空間擁有者可維護，並寫入操作紀錄。",
    request: z.object({ id: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      if (!ctx.viewer?.isOwner) throw new Error("登入帳號對應僅空間擁有者可維護");
      const actor = await resolveActor(ctx, db, args.actorName);
      const [target] = await db.select().from(schema.accountMappings).where(eq(schema.accountMappings.id, args.id));
      if (!target) throw new Error("找不到該筆帳號對應");
      const [member] = await db.select().from(schema.members).where(eq(schema.members.id, target.memberId));
      await db.delete(schema.accountMappings).where(eq(schema.accountMappings.id, args.id));
      const desc = `${target.accountLabel || maskAccountKey(target.accountKey)}（${maskAccountKey(target.accountKey)}）→ ${member?.name ?? `#${target.memberId}`}`;
      await writeAudit(db, actor, "delete_account_mapping", `刪除登入帳號對應：${desc}`, desc, "");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addHoliday: defineAction({
    description: "新增公司自訂假日（該日不輪值，手動覆寫優先於同步資料），並寫入操作紀錄。",
    request: z.object({ date: dateStr, label: z.string().trim().max(40).default(""), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const rows = await db.select().from(schema.holidays).where(eq(schema.holidays.date, args.date));
      if (rows.some((r) => r.kind === "holiday")) throw new Error("該日期已是假日");
      if (rows.some((r) => r.kind === "workday")) throw new Error("該日期已標記為照常上班/補班，請先移除該標記");
      await db.insert(schema.holidays).values({ date: args.date, label: args.label, source: "manual", kind: "holiday", createdAt: new Date() });
      await writeAudit(db, actor, "add_holiday", `新增公司自訂假日 ${args.date}${args.label ? `（${args.label}）` : ""}`, "", args.date);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteHoliday: defineAction({
    description: "刪除公司自訂假日（國定假日請改用標記照常上班），並寫入操作紀錄。",
    request: z.object({ id: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const [target] = await db.select().from(schema.holidays).where(eq(schema.holidays.id, args.id));
      if (!target) throw new Error("找不到該假日");
      if (target.source !== "manual" || target.kind !== "holiday") {
        throw new Error("國定假日不能直接刪除，請標記為照常上班");
      }
      await db.delete(schema.holidays).where(eq(schema.holidays.id, args.id));
      await writeAudit(db, actor, "delete_holiday", `刪除公司自訂假日 ${target.date}${target.label ? `（${target.label}）` : ""}`, target.date, "");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  addWorkday: defineAction({
    description: "標記照常上班/補班日（國定假日或星期六補班照常輪值，手動覆寫優先於同步資料），並寫入操作紀錄。",
    request: z.object({ date: dateStr, label: z.string().trim().max(40).default(""), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const rows = await db.select().from(schema.holidays).where(eq(schema.holidays.date, args.date));
      if (rows.some((r) => r.kind === "workday")) throw new Error("該日期已標記為照常上班/補班");
      const holiday = rows.find((r) => r.kind === "holiday");
      const label = args.label || (holiday ? "照常上班" : "補班日");
      await db.insert(schema.holidays).values({ date: args.date, label, source: "manual", kind: "workday", createdAt: new Date() });
      await writeAudit(
        db, actor, "add_workday",
        `標記 ${args.date} 為${label}${holiday ? `（原為假日：${holiday.label}）` : ""}，照常輪值`,
        holiday ? `${args.date}：${holiday.label}（放假）` : "",
        `${args.date}：${label}（照常輪值）`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteWorkday: defineAction({
    description: "移除照常上班/補班標記，回到假日/週末、週日規則，並寫入操作紀錄。",
    request: z.object({ id: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const [target] = await db.select().from(schema.holidays).where(eq(schema.holidays.id, args.id));
      if (!target || target.kind !== "workday") throw new Error("找不到該照常上班/補班標記");
      await db.delete(schema.holidays).where(eq(schema.holidays.id, args.id));
      await writeAudit(db, actor, "delete_workday", `移除 ${target.date} 的${target.label || "照常上班"}標記`, target.date, "");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  syncHolidays: defineAction({
    description: "觸發國定假日同步：請擁有者的湯圓讀取 Google 行事曆「台灣的節慶假日」當年與次年事件並回寫。僅擁有者或排程可觸發，分享者不存取擁有者行事曆。",
    request: z.object({ force: z.boolean().default(false) }),
    response: z.object({ ok: z.boolean(), message: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const v = ctx.viewer;
      const canSync = !!v && (v.isOwner || ("delegate" in v && !!v.delegate));
      if (!canSync) return { ok: false, message: "假日同步由擁有者身分執行" };
      const [cfg] = await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      const now = Date.now();
      if (!args.force && cfg?.holidaysSyncedAt && now - cfg.holidaysSyncedAt.getTime() < 20 * 60 * 60 * 1000) {
        return { ok: true, message: "假日資料仍新鮮，無需同步" };
      }
      if (!args.force && cfg?.holidaysSyncRequestedAt && now - cfg.holidaysSyncRequestedAt.getTime() < 60 * 60 * 1000) {
        return { ok: true, message: "假日同步進行中" };
      }
      const year = Number(
        new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric" }).format(new Date()),
      );
      await db
        .update(schema.settings)
        .set({ holidaysSyncRequestedAt: new Date() })
        .where(eq(schema.settings.id, 1));
      const result = await ctx.agent.spawnTask(
        `請同步「值日生輪值表」空間的國定假日資料（背景作業，不要在聊天回報，僅呼叫該空間的 saveHolidaysFromAgent action 回寫結果）。
` +
          `步驟：
` +
          `1. 用已連接的 Google Calendar 讀取日曆 zh-tw.taiwan#holiday@group.v.calendar.google.com（台灣的節慶假日，Asia/Taipei）中 ${year} 年與 ${year + 1} 年的全部事件。
` +
          `2. 依事件 description 分類：「國定假日」歸入 holidays、「假日節慶」歸入 festivals；其他 description 忽略。每筆給 date（YYYY-MM-DD，事件開始日）與 label（事件標題）。
` +
          `3. 呼叫 saveHolidaysFromAgent：成功時 ok=true 並附 holidays、festivals 陣列與 note（註明涵蓋年份）；讀取失敗時 ok=false 並在 note 說明原因，不要編造假日。`,
        { expectsAction: "saveHolidaysFromAgent" },
      );
      if (!result.ok) {
        await db
          .update(schema.settings)
          .set({ holidaysSyncNote: `同步啟動失敗：${result.error}` })
          .where(eq(schema.settings.id, 1));
        return { ok: false, message: `無法啟動同步：${result.error}` };
      }
      return { ok: true, message: "已啟動假日同步" };
    },
  }),

  saveHolidaysFromAgent: defineAction({
    description: "湯圓同步任務回寫國定假日與節慶（取代同步年份的 google/seed 來源列，保留手動覆寫與更早年份）。同步失敗時保留上次資料。",
    request: z.object({
      ok: z.boolean(),
      holidays: z.array(z.object({ date: dateStr, label: z.string().trim().max(80) })).max(200).default([]),
      festivals: z.array(z.object({ date: dateStr, label: z.string().trim().max(80) })).max(200).default([]),
      note: z.string().max(500).default(""),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const v = ctx.viewer;
      // 僅擁有者、Agent 委派或任務回呼（無 viewer）可回寫；分享者不可偽造假日
      if (v && !v.isOwner && !("delegate" in v && v.delegate)) {
        throw new Error("僅擁有者身分可回寫假日同步結果");
      }
      const now = new Date();
      if (!args.ok) {
        await db
          .update(schema.settings)
          .set({ holidaysSyncNote: `同步失敗，沿用上次資料${args.note ? `：${args.note}` : ""}` })
          .where(eq(schema.settings.id, 1));
        ctx.invalidateQueries();
        return { ok: true };
      }
      if (args.holidays.length === 0) {
        await db
          .update(schema.settings)
          .set({ holidaysSyncNote: "同步結果沒有國定假日，沿用上次資料" })
          .where(eq(schema.settings.id, 1));
        ctx.invalidateQueries();
        return { ok: true };
      }
      const seen = new Set<string>();
      const rows: Array<typeof schema.holidays.$inferInsert> = [];
      for (const h of args.holidays) {
        const key = `holiday:${h.date}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({ date: h.date, label: h.label, source: "google", kind: "holiday", createdAt: now });
      }
      for (const f of args.festivals) {
        const key = `festival:${f.date}:${f.label}`;
        if (seen.has(key)) continue;
        seen.add(key);
        rows.push({ date: f.date, label: f.label, source: "google", kind: "festival", createdAt: now });
      }
      // 取代同步年份的 google/seed 列，手動覆寫（manual）保留。
      // 更早年份的假日也要保留：輪值從起始日逐日推算，少了過去的假日，之後的順序會位移。
      const firstYear = args.holidays.map((h) => h.date.slice(0, 4)).sort()[0];
      await db.batch([
        db.delete(schema.holidays).where(and(ne(schema.holidays.source, "manual"), gte(schema.holidays.date, `${firstYear}-01-01`))),
        db.insert(schema.holidays).values(rows),
        db
          .update(schema.settings)
          .set({ holidaysSyncedAt: now, holidaysSyncNote: args.note || "同步成功" })
          .where(eq(schema.settings.id, 1)),
      ]);
      await writeAudit(
        db,
        { name: "系統同步", source: "platform" },
        "sync_holidays",
        `同步國定假日 ${args.holidays.length} 天、節慶 ${args.festivals.length} 天（Google 行事曆「台灣的節慶假日」）`,
        "",
        args.note,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),


  saveChecklistItem: defineAction({
    description: "新增或編輯清潔流程項目，並寫入操作紀錄。",
    request: z.object({
      id: z.number().int().nullable(),
      groupLabel: z.string().trim().max(20).default(""),
      text: z.string().trim().min(1, "請輸入項目內容").max(200),
      actorName: actorArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      if (args.id == null) {
        const rows = await db.select().from(schema.checklistItems);
        const maxOrder = rows.reduce((mx, r) => Math.max(mx, r.sortOrder), -1);
        await db.insert(schema.checklistItems).values({
          groupLabel: args.groupLabel,
          text: args.text,
          sortOrder: maxOrder + 1,
          active: 1,
        });
        await writeAudit(db, actor, "create_check_item", `新增清潔項目：${args.text}`, "", args.text);
      } else {
        const [item] = await db.select().from(schema.checklistItems).where(eq(schema.checklistItems.id, args.id));
        if (!item) throw new Error("找不到該清潔項目");
        await db
          .update(schema.checklistItems)
          .set({ groupLabel: args.groupLabel, text: args.text })
          .where(eq(schema.checklistItems.id, args.id));
        await writeAudit(db, actor, "update_check_item", `編輯清潔項目：${item.text} → ${args.text}`, item.text, args.text);
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteChecklistItem: defineAction({
    description: "刪除清潔流程項目，並寫入操作紀錄。",
    request: z.object({ id: z.number().int(), actorName: actorArg }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const [item] = await db.select().from(schema.checklistItems).where(eq(schema.checklistItems.id, args.id));
      if (!item) throw new Error("找不到該清潔項目");
      await db.update(schema.checklistItems).set({ active: 0 }).where(eq(schema.checklistItems.id, args.id));
      await writeAudit(db, actor, "delete_check_item", `刪除清潔項目：${item.text}`, item.text, "");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  reorderChecklistItem: defineAction({
    description: "調整清潔流程項目順序（上移/下移一位，與相鄰項目互換），並寫入操作紀錄。",
    request: z.object({
      id: z.number().int(),
      direction: z.enum(["up", "down"]),
      actorName: actorArg,
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const actor = await resolveActor(ctx, db, args.actorName);
      const items = await db
        .select()
        .from(schema.checklistItems)
        .where(eq(schema.checklistItems.active, 1))
        .orderBy(asc(schema.checklistItems.sortOrder), asc(schema.checklistItems.id));
      const idx = items.findIndex((i) => i.id === args.id);
      const item = items[idx];
      if (!item) throw new Error("找不到該清潔項目");
      const neighborIdx = args.direction === "up" ? idx - 1 : idx + 1;
      const neighbor = items[neighborIdx];
      if (!neighbor) throw new Error(args.direction === "up" ? "已是第一項，無法上移" : "已是最後一項，無法下移");
      const before = items.map((i) => i.text).join("、");
      // 以位置序號互換，避免 sortOrder 相同或跳號時排序不穩
      await db.batch([
        db.update(schema.checklistItems).set({ sortOrder: neighborIdx }).where(eq(schema.checklistItems.id, item.id)),
        db.update(schema.checklistItems).set({ sortOrder: idx }).where(eq(schema.checklistItems.id, neighbor.id)),
      ]);
      const afterItems = [...items];
      afterItems[idx] = neighbor;
      afterItems[neighborIdx] = item;
      await writeAudit(
        db, actor, "reorder_check_item",
        `調整清潔項目順序：${item.text} ${args.direction === "up" ? "上移" : "下移"}（第 ${idx + 1} 位 → 第 ${neighborIdx + 1} 位，與「${neighbor.text}」互換）`,
        before,
        afterItems.map((i) => i.text).join("、"),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listAudit: defineAction({
    description: "查詢操作紀錄，可依操作者、動作類型、日期範圍、關鍵字篩選。",
    request: z.object({
      actor: z.string().trim().max(40).optional(),
      actionType: z.string().trim().max(40).optional(),
      from: dateStr.optional(),
      to: dateStr.optional(),
      keyword: z.string().trim().max(60).optional(),
      limit: z.number().int().min(1).max(500).default(200),
    }),
    response: z.object({
      rows: z.array(
        z.object({
          id: z.number(),
          actorName: z.string(),
          actorSource: z.enum(["platform", "self_selected"]),
          actionType: z.string(),
          summary: z.string(),
          beforeText: z.string(),
          afterText: z.string(),
          createdAt: z.string(),
        }),
      ),
      actors: z.array(z.string()),
      actionTypes: z.array(z.string()),
      /** 紀錄中出現過的人員姓名與暱稱（含已刪除），供畫面避免斷行 */
      memberNames: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await ensureSeed(db);
      const conds = [];
      if (args.actor) conds.push(eq(schema.auditLog.actorName, args.actor));
      if (args.actionType) conds.push(eq(schema.auditLog.actionType, args.actionType));
      if (args.from) conds.push(gte(schema.auditLog.createdAt, parseDate(args.from)));
      if (args.to) conds.push(lte(schema.auditLog.createdAt, parseDate(addDays(args.to, 1))));
      if (args.keyword) {
        const kw = `%${args.keyword}%`;
        conds.push(or(like(schema.auditLog.summary, kw), like(schema.auditLog.beforeText, kw), like(schema.auditLog.afterText, kw), like(schema.auditLog.actorName, kw)));
      }
      const base = db.select().from(schema.auditLog);
      const rows = await (conds.length ? base.where(and(...conds)) : base)
        .orderBy(desc(schema.auditLog.id))
        .limit(args.limit);
      const all = await db
        .select({
          actorName: schema.auditLog.actorName,
          actionType: schema.auditLog.actionType,
          summary: schema.auditLog.summary,
          beforeText: schema.auditLog.beforeText,
          afterText: schema.auditLog.afterText,
        })
        .from(schema.auditLog);
      return {
        rows: rows.map((r) => ({
          id: r.id,
          actorName: r.actorName,
          actorSource: r.actorSource,
          actionType: r.actionType,
          summary: r.summary,
          beforeText: r.beforeText,
          afterText: r.afterText,
          createdAt: r.createdAt.toISOString(),
        })),
        actors: [...new Set(all.map((r) => r.actorName))].sort(),
        actionTypes: [...new Set(all.map((r) => r.actionType))].sort(),
        memberNames: memberNamesInAudit(all),
      };
    },
  }),
} satisfies ActionsModule;
