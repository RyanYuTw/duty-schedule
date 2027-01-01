// 讀取 Google 公開的「台灣的節慶假日」日曆（iCal），不需要登入或 API 金鑰。
const ICS_URL = "https://calendar.google.com/calendar/ical/zh-tw.taiwan%23holiday%40group.v.calendar.google.com/public/basic.ics";

export interface HolidayEntry { date: string; label: string }
export interface HolidayFeed { holidays: HolidayEntry[]; festivals: HolidayEntry[] }

/** 事件涵蓋的日期；DTEND 不含當日，沒有 DTEND 視為一天 */
function eventDates(start: string, end: string): string[] {
  const toMs = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)));
  const dayMs = 24 * 60 * 60 * 1000;
  const from = toMs(start);
  const days = end ? Math.max(1, (toMs(end) - from) / dayMs) : 1;
  return Array.from({ length: days }, (_, i) => new Date(from + i * dayMs).toISOString().slice(0, 10));
}

/** 取出指定年份的國定假日與節慶；同一天有多個同類事件時合併名稱 */
export function parseHolidays(ics: string, years: number[]): HolidayFeed {
  const byKind = { holidays: new Map<string, string[]>(), festivals: new Map<string, string[]>() };
  const text = ics.replace(/\r?\n[ \t]/g, ""); // 還原 iCal 的折行
  for (const [, body = ""] of text.matchAll(/BEGIN:VEVENT\r?\n([\s\S]*?)END:VEVENT/g)) {
    const field = (name: string) => new RegExp(`^${name}(?:;[^:\\r\\n]*)?:(.*?)\\r?$`, "m").exec(body)?.[1] ?? "";
    const start = field("DTSTART");
    if (!/^\d{8}/.test(start) || field("STATUS") === "CANCELLED") continue;
    const type = field("DESCRIPTION").split("\\n")[0]?.trim();
    const target = type === "國定假日" ? byKind.holidays : type === "假日節慶" ? byKind.festivals : null;
    if (!target) continue;
    const label = field("SUMMARY").replace(/\\([,;\\])/g, "$1").trim();
    for (const date of eventDates(start, field("DTEND"))) {
      if (!years.includes(Number(date.slice(0, 4)))) continue;
      const labels = target.get(date) ?? [];
      if (!labels.includes(label)) target.set(date, [...labels, label].sort());
    }
  }
  const list = (m: Map<string, string[]>) =>
    [...m].map(([date, labels]) => ({ date, label: labels.join("、") })).sort((a, b) => a.date.localeCompare(b.date));
  return { holidays: list(byKind.holidays), festivals: list(byKind.festivals) };
}

/** 下載並解析；任何一年沒有國定假日就視為失敗，避免用不完整的資料取代現有假日 */
export async function fetchHolidays(years: number[]): Promise<HolidayFeed> {
  const res = await fetch(ICS_URL, { signal: AbortSignal.timeout(15_000) }).catch(() => {
    throw new Error("無法連線到 Google 日曆");
  });
  if (!res.ok) throw new Error(`Google 日曆回應 ${res.status}`);
  const feed = parseHolidays(await res.text(), years);
  const missing = years.filter((y) => !feed.holidays.some((h) => h.date.startsWith(`${y}-`)));
  if (missing.length > 0) throw new Error(`Google 日曆沒有 ${missing.join("、")} 年的國定假日`);
  return feed;
}
