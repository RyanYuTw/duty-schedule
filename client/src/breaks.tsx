// 湯圓共用場景舞台：場景式休息走動。房間背景（木窗夕陽山景、梅花、長木桌、沙發、
// 地毯）在 livingRoom.tsx，這裡負責座位、休息點道具與走動；窗外與掛鐘依
// Asia/Taipei 時間變化，每分鐘更新；
// 每位成員有自己的位置，湯圓隨機錯開離座，沿路線（先到位置間空隙、垂直到
// 中間走道、橫走到目的地）走到窗邊（背影看風景）、咖啡機喝咖啡、飲水機喝水、盆栽旁
// 伸懶腰、沙發打盹、地毯上伸懶腰，或真的走近同伴聊天，活動數秒後沿原路走回，空位留
// 「休息中」牌。同時離開上限 3 隻、當日值日者留守；依移動方向翻面、依 y
// 景深縮放。尊重 prefers-reduced-motion（停用走動）；頁面不可見時暫停計時。
// 純前端動畫，不改資料；顏色/裝扮/表情沿用成員設定。
// 座位待命動作隨機輪替：以睜眼小動作為主（揮手/搖擺/看書/喝茶/伸懶腰等），
// 打盹只是偶爾短暫出現（數秒後醒來），同時最多一隻在座位打盹，沒有成員
// 永久打盹；值日者與下一位在座位保持睜眼。設為打盹/想睡者只是
// 打盹機率略高，一樣會醒來睜眼。打盹區活動期間眼睛閉上（彎月閉眼＋Zzz＋
// 呼吸起伏）；走去/走回途中眼睛睜開。
import { Fragment, useEffect, useRef, useState } from "react";
import { LivingRoom, NapBlanket } from "./livingRoom";
import { useTaipeiClock } from "./taipeiTime";
import {
  Tangyuan,
  awakeActionKey,
  configuredActionKey,
  useTangyuanSeason,
  type TangyuanActionKey,
  type TangyuanCharacter,
} from "./tangyuan";

export interface SceneMember {
  id: number;
  name: string;
  color: string;
  accessory: string;
  style: "short" | "long";
  character: TangyuanCharacter & { expression?: string; speed?: string };
}

interface Pt {
  x: number;
  y: number;
}

type SpotId = "window" | "coffee" | "water" | "plant" | "nap" | "stretch" | "chat";

interface Spot {
  id: SpotId;
  x: number;
  y: number;
  label: string;
  action: string;
  backView?: boolean;
  restFacing: 1 | -1;
}

/** 固定休息點（場景百分比座標）；聊天目的地依同伴位置即時計算 */
const FIXED_SPOTS: Spot[] = [
  { id: "window", x: 50, y: 19.3, label: "窗邊看風景", action: "sway", backView: true, restFacing: 1 },
  // 咖啡機與飲水機相距 11%，比湯圓身寬略寬，兩邊可同時有人
  { id: "coffee", x: 5.5, y: 60, label: "喝咖啡", action: "tea", restFacing: -1 },
  { id: "water", x: 16.5, y: 60, label: "喝水", action: "tea", restFacing: -1 },
  { id: "plant", x: 91, y: 60, label: "盆栽旁伸懶腰", action: "stretch", restFacing: 1 },
  { id: "nap", x: 39.5, y: 57.5, label: "沙發打盹 Zzz", action: "nap", restFacing: 1 },
  { id: "stretch", x: 62, y: 60, label: "地毯上伸懶腰", action: "stretch", restFacing: 1 },
];

const WALK_Y = 56; // 中間走道：在所有休息點後方，經過時不會擋到打盹或休息中的湯圓
const MAX_AWAY = 3;
const TICK_MS = 100;
const WALK_SPEED = 17; // 場景百分比/秒（x 以寬高比校正）

type WalkPhase = "leaving" | "resting" | "returning";

interface Walker {
  id: number;
  spotId: SpotId;
  label: string;
  action: string;
  backView: boolean;
  restFacing: 1 | -1;
  chatWith?: number;
  phase: WalkPhase;
  x: number;
  y: number;
  facing: 1 | -1;
  route: Pt[]; // 去程完整路線（回程反向走）
  points: Pt[]; // 尚待抵達的點
  restLeft: number;
}

function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/* ---- 座位待命動作輪替 ---- */
// 睜眼小動作加權池：安靜動作（搖擺/看書/喝茶/揮手）較常，跳躍/轉圈/拍手較少
const SEAT_AWAKE_POOL: Array<{ key: TangyuanActionKey; weight: number }> = [
  { key: "sway", weight: 3 },
  { key: "wave", weight: 2.5 },
  { key: "book", weight: 2.5 },
  { key: "tea", weight: 2 },
  { key: "stretch", weight: 2 },
  { key: "clap", weight: 1.2 },
  { key: "jump", weight: 1 },
  { key: "spin", weight: 0.8 },
];
// 值日者座位動作：醒目有活力、一律睜眼
const DUTY_SEAT_POOL: TangyuanActionKey[] = ["wave", "clap", "jump", "sway", "stretch"];
const MAX_SEAT_NAPS = 1; // 同時最多一隻在座位打盹，避免整排睡著

function pickAwakeSeatAction(current: TangyuanActionKey, duty: boolean): TangyuanActionKey {
  if (duty) {
    const options = DUTY_SEAT_POOL.filter((k) => k !== current);
    return options[Math.floor(Math.random() * options.length)] ?? "wave";
  }
  const options = SEAT_AWAKE_POOL.filter((o) => o.key !== current);
  let roll = Math.random() * options.reduce((sum, o) => sum + o.weight, 0);
  for (const o of options) {
    roll -= o.weight;
    if (roll <= 0) return o.key;
  }
  return options[0]?.key ?? "sway";
}

/** 成員在座位的起始睜眼動作（打盹者用其預設睜眼動作，不從打盹開始） */
function seatStartAction(m: SceneMember): TangyuanActionKey {
  return awakeActionKey(m.id, m.accessory, m.character);
}

/** 打盹機率：一般成員很低；設為打盹/想睡者略高，但一樣短暫醒來 */
function seatNapChance(m: SceneMember): number {
  const wantsNap =
    configuredActionKey(m.id, m.accessory, m.character) === "nap" ||
    m.character.expression === "sleepy";
  return wantsNap ? 0.16 : 0.06;
}

const SEAT_GAP = 19.5;

/** 一排 count 個座位，以 center 置中；人多時縮小間距，不超出場景 */
function seatRow(count: number, y: number, center = 50): Pt[] {
  const gap = count > 1 ? Math.min(SEAT_GAP, 80 / (count - 1)) : 0;
  return Array.from({ length: count }, (_, i) => ({ x: center + (i - (count - 1) / 2) * gap, y }));
}

const SEAT_WIDTH = 17; // 一般座位寬（場景百分比）
const CROWDED = 16; // 這個人數起改用縮小座位、三排平均分攤
const CABINET_RIGHT = 17; // 左側木櫃右緣，中排座位從這裡開始

/** 16 人以上：中排因木櫃較窄約坐三成，其餘上下排平分 */
function crowdedRows(n: number): { top: number; middle: number; bottom: number } {
  const middle = Math.round(n * 0.3);
  const top = Math.floor((n - middle) / 2);
  return { top, middle, bottom: n - middle - top };
}

/** 座位寬度：人多時等比例縮小，讓同排座位不重疊 */
function seatWidth(n: number): number {
  if (n < CROWDED) return SEAT_WIDTH;
  const { middle, bottom } = crowdedRows(n);
  return Math.min(15, (0.94 * (98 - CABINET_RIGHT)) / middle, (0.94 * 96) / bottom);
}

/** 在 from–to 之間平均分布一排座位 */
function spreadRow(count: number, y: number, from: number, to: number): Pt[] {
  return Array.from({ length: count }, (_, i) => ({ x: from + ((to - from) * i) / Math.max(1, count - 1), y }));
}

/**
 * 9 人位置：上排 5、下排 4 置中；人數增減時自動排版。
 * 11 人以上排三排：左側 0–16% 是咖啡機木櫃，中排最多 4 人並整排右移避開，其餘坐下排；
 * 16 人以上再縮小座位並平均分攤三排。
 */
function seatPositions(n: number): Pt[] {
  if (n <= 0) return [];
  if (n <= 5) return seatRow(n, 80);
  if (n <= 10) return [...seatRow(5, 40), ...seatRow(n - 5, 80)];
  if (n >= CROWDED) {
    const { top, middle, bottom } = crowdedRows(n);
    const half = seatWidth(n) / 2;
    return [
      ...spreadRow(top, 36.5, 2 + half, 98 - half),
      ...spreadRow(middle, 65.5, CABINET_RIGHT + half, 98 - half),
      ...spreadRow(bottom, 86, 2 + half, 98 - half),
    ];
  }
  const middle = Math.min(4, Math.floor((n - 5) / 2));
  return [...seatRow(5, 36.5), ...seatRow(middle, 65.5, middle === 3 ? 53 : 56.25), ...seatRow(n - 5 - middle, 86)];
}

/** 圖層依前後（y）決定：站在後方的畫在後面，不會壓到前排 */
function depthZ(y: number): number {
  return 100 + Math.round(y * 10);
}

/** 兩個相鄰座位之間的空隙中，離 x 最近的一個；單人排從旁邊繞過 */
function nearestGap(row: Pt[], x: number): number {
  const gaps = row.slice(1).map((p, i) => (p.x + (row[i]?.x ?? p.x)) / 2);
  if (gaps.length === 0) return (row[0]?.x ?? 50) + 14;
  return gaps.reduce((best, g) => (Math.abs(g - x) < Math.abs(best - x) ? g : best));
}

const BEHIND = 6; // 站在某一排後方時，比該排座位高出的距離

/** 站到某一排後方的 y；三排時上下排離窗邊、中排較近，少退一點才不會擋到 */
function behindRow(y: number): number {
  return y - (y > 82 ? 4.5 : y < 40 ? 3 : BEHIND);
}

/** 座位分排（由後到前），以及每排後方的走道 y；窗邊最靠後 */
function sceneLanes(seats: Pt[]): { rows: Pt[][]; lanes: number[] } {
  const ys = [...new Set(seats.map((p) => p.y))].sort((a, b) => a - b);
  const rows = ys.map((y) => seats.filter((p) => p.y === y));
  // 一排：只有走道；兩排：上排後方、走道；三排：走道較窄，往上移到中排後方
  const lanes = rows.length <= 1 ? [WALK_Y] : rows.length === 2 ? [33.5, WALK_Y] : [33.5, 52.5, 82];
  return { rows, lanes };
}

/** 三排時休息點往上移到中排後方，並對齊座位空隙，才不會被中排擋住 */
function placeSpot(spot: Spot, seats: Pt[]): Spot {
  const { rows } = sceneLanes(seats);
  const middle = rows[1];
  if (rows.length < 3 || !middle) return spot;
  const gapX = nearestGap(middle, spot.x);
  if (spot.id === "stretch") return { ...spot, x: gapX, y: 54 };
  if (spot.id === "nap") return { ...spot, x: Math.min(44, Math.max(33, gapX)), y: 54 }; // 沙發座墊範圍
  if (spot.id === "plant") return { ...spot, y: 54 };
  return spot;
}

/**
 * 從沙發前方的座位排穿過時用的空隙：絕不經過打盹的位置，其他休息點也盡量避開。
 * 兩端外側也可以走；沙發後方的排不會擋到打盹的湯圓，直接用最近的空隙。
 */
function clearGap(row: Pt[], x: number, seats: Pt[]): number {
  const y = row[0]?.y ?? 0;
  const spots = FIXED_SPOTS.map((s) => placeSpot(s, seats)).filter((s) => s.id !== "window");
  const nap = spots.find((s) => s.id === "nap");
  if (!nap || y < nap.y || row.length < 2) return nearestGap(row, x);
  const near = (s: Pt, g: number) => Math.abs(s.x - g) < walkerWidth(s.y, seatWidth(seats.length)) * 0.62;
  const half = ((row[1]?.x ?? 0) - (row[0]?.x ?? 0)) / 2;
  const gaps = [(row[0]?.x ?? 0) - half, ...row.map((p) => p.x + half)].filter((g) => g > 8 && g < 92);
  const cost = (g: number) => Math.abs(g - x) + (near(nap, g) ? 1000 : spots.some((s) => near(s, g)) ? 200 : 0);
  return gaps.reduce((best, g) => (cost(g) < cost(best) ? g : best), gaps[0] ?? x);
}

/**
 * 走動路線：先退到自己這排的後方，再沿走道橫走；需要換排時，只從兩個座位
 * 之間的空隙穿過，不從別人身上走過去，也不從打盹的湯圓前面經過。
 */
function routePoints(seat: Pt, dest: Pt, seats: Pt[]): Pt[] {
  const { rows, lanes } = sceneLanes(seats);
  // 第 k 條走道在第 k 排後方；目的地屬於前面最近一排的走道
  const laneOf = (y: number) => {
    const k = rows.findIndex((r) => (r[0]?.y ?? 0) >= y);
    return k < 0 ? lanes.length - 1 : Math.min(k, lanes.length - 1);
  };
  const from = laneOf(seat.y);
  const to = laneOf(dest.y);
  // 正後方有休息點的座位先側移到空隙再往後走，其他人直接從自己座位後方離開
  const reach = (s: Pt) => walkerWidth(s.y, seatWidth(seats.length)) * 0.62;
  const blocked = FIXED_SPOTS.map((s) => placeSpot(s, seats)).some(
    (s) => s.id !== "window" && seat.y > s.y && seat.y - s.y < 30 && Math.abs(seat.x - s.x) < reach(s),
  );
  const gapX = blocked ? clearGap(rows.find((r) => r[0]?.y === seat.y) ?? [], seat.x, seats) : seat.x;
  const pts: Pt[] = [
    { x: gapX, y: seat.y - 3 },
    { x: gapX, y: lanes[from] ?? WALK_Y },
  ];
  let x = gapX;
  const step = to > from ? 1 : -1;
  for (let k = from; k !== to; k += step) {
    const crossed = rows[step > 0 ? k : k - 1] ?? [];
    x = clearGap(crossed, x, seats);
    pts.push({ x, y: lanes[k] ?? WALK_Y }, { x, y: lanes[k + step] ?? WALK_Y });
  }
  // 前排只有一人時，從牠正後方走下去再側移，不經過旁邊的休息點
  const front = rows[to];
  const only = front?.length === 1 && dest.y > (lanes[to] ?? WALK_Y) + BEHIND ? front[0] : undefined;
  const downX = only?.x ?? dest.x;
  pts.push({ x: downX, y: lanes[to] ?? WALK_Y }, { x: downX, y: dest.y }, { x: dest.x, y: dest.y });
  return pts.filter((p, i) => {
    const prev = i === 0 ? seat : pts[i - 1];
    return !prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 1;
  });
}

interface Rect {
  l: number;
  r: number;
  t: number;
  b: number;
}

/** 兩矩形重疊面積 */
function overlapArea(a: Rect, b: Rect): number {
  return Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
}

/** 文字寬度估計：全形 1em、半形 0.62em */
function textWidth(text: string, size: number): number {
  return [...text].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? size : size * 0.62), 0);
}

/** 走動湯圓的寬度（場景百分比）；越靠前越大 */
function walkerWidth(y: number, seatW: number): number {
  return ((14.5 * seatW) / SEAT_WIDTH) * (0.82 + y * 0.0028);
}

/** 前往中或停留中的湯圓會停在哪裡；正要回座的不算 */
function restPoint(w: Walker): Pt | null {
  return w.phase === "returning" ? null : (w.route[w.route.length - 1] ?? null);
}

/** 兩個停留點是否近到身體會疊在一起 */
function spotsCollide(a: Pt, b: Pt, seatW: number): boolean {
  const size = walkerWidth(Math.max(a.y, b.y), seatW);
  return Math.abs(a.x - b.x) < size * 0.62 && Math.abs(a.y - b.y) < size * 0.8;
}

/** 湯圓在某一點的可見身體範圍（px） */
function bodyRect(p: Pt, seatW: number, width: number): Rect {
  const size = (walkerWidth(p.y, seatW) * width) / 100;
  const cx = (p.x * width) / 100;
  const cy = (p.y * width * 0.82) / 100;
  const h = size * (140 / 150);
  return { l: cx - size * 0.31, r: cx + size * 0.31, t: cy - h / 2, b: cy + h / 2 };
}

/** 沿著這條路線走，途中會不會從停在 rest 的湯圓面前經過、擋住牠 */
function pathCovers(path: Pt[], rest: Pt, seatW: number): boolean {
  const body = bodyRect(rest, seatW, 100);
  const limit = (body.r - body.l) * (body.b - body.t) * 0.08;
  return path.slice(1).some((to, i) => {
    const from = path[i] ?? to;
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y)));
    return Array.from({ length: steps + 1 }, (_, k) => ({
      x: from.x + ((to.x - from.x) * k) / steps,
      y: from.y + ((to.y - from.y) * k) / steps,
    })).some((p) => p.y >= rest.y && overlapArea(bodyRect(p, seatW, 100), body) > limit);
  });
}

/** 移動中的湯圓現在或即將（約 0.3 秒內）碰到這個標籤：標籤先淡出讓路 */
function isPassing(w: Walker, box: Rect, seatW: number, width: number): boolean {
  const next = w.points[0];
  const dist = next ? Math.hypot((next.x - w.x) * 1.22, next.y - w.y) : 0;
  const k = next && dist > 0 ? Math.min(1, (WALK_SPEED * 0.3) / dist) : 0;
  const a = bodyRect(w, seatW, width);
  const b = next ? bodyRect({ x: w.x + (next.x - w.x) * k, y: w.y + (next.y - w.y) * k }, seatW, width) : a;
  const pad = width * 0.01;
  const swept = { l: Math.min(a.l, b.l) - pad, r: Math.max(a.r, b.r) + pad, t: Math.min(a.t, b.t) - pad, b: Math.max(a.b, b.b) + pad };
  return overlapArea(swept, box) > 0;
}

const NAMES_Z = 2000; // 姓名永遠在最上層，其下是活動標籤，再下是依前後排序的湯圓
const LABELS_Z = 1900;

/** 窄螢幕用的短標籤，才放得進座位之間的空隙 */
const SHORT_LABELS: Record<SpotId, string> = {
  window: "看風景",
  coffee: "喝咖啡",
  water: "喝水",
  plant: "伸懶腰",
  nap: "打盹",
  stretch: "伸懶腰",
  chat: "聊天",
};

interface PlacedTag {
  text: string;
  x: number; // 中心
  y: number; // 上緣
  box: Rect;
}

interface RestTags {
  label: PlacedTag;
  bubble?: PlacedTag; // 聊天對象的「…♪」
  seen: number[]; // 排位時已考慮過的其他離座湯圓
}

interface TagScene {
  members: SceneMember[];
  seats: Pt[];
  width: number;
  dutyId: number | null | undefined;
  nextId: number | null | undefined;
  mineId: number | null | undefined;
}

/**
 * 活動標籤與「…♪」泡泡的位置（px）：在湯圓周圍逐格試位，依遮擋程度計分取最低者。
 * 姓名、徽章、其他標籤與所有人的帽子和臉都要避開；自己的肚子與腳可以蓋。
 * 座位一律當作有人坐，停留期間就算有人回座也不會撞到。
 */
function placeTags(w: Walker, others: Array<{ walker: Walker; at: Pt; tags?: RestTags }>, scene: TagScene): RestTags {
  const { members, seats, width, dutyId, nextId, mineId } = scene;
  const wide = width >= 560;
  const height = width * 0.82;
  const px = (v: number) => (v * width) / 100;
  const py = (v: number) => (v * height) / 100;
  const seatW = seatWidth(members.length);
  const bodyH = px(seatW) * 0.88 * (140 / 150);
  const blocks: Array<{ rect: Rect; weight: number }> = [];
  /** 一隻湯圓：上段是帽子和臉，下段是肚子和腳 */
  const addBody = (cx: number, cy: number, w0: number, face: number, belly: number) => {
    const h = w0 * (140 / 150);
    const t = cy - h / 2;
    blocks.push({ rect: { l: cx - w0 * 0.31, r: cx + w0 * 0.31, t, b: t + h * 0.66 }, weight: face });
    blocks.push({ rect: { l: cx - w0 * 0.31, r: cx + w0 * 0.31, t: t + h * 0.66, b: t + h }, weight: belly });
  };

  const nameSize = wide ? 11 : 10;
  members.forEach((m, i) => {
    const seat = seats[i];
    if (!seat) return;
    const x = px(seat.x);
    const top = py(seat.y) - bodyH / 2;
    const half = Math.min(textWidth(m.name, nameSize) / 2 + (wide ? 8 : 6), px(seatW) * 0.88 * 0.6 + 2); // 上限同姓名牌的 max-w
    const b = top + bodyH + (wide ? 18 : 10) + 2;
    blocks.push({ rect: { l: x - half, r: x + half, t: b - nameSize * 1.25 - 5, b }, weight: 100 });
    if (m.id !== w.id) addBody(x, py(seat.y), px(seatW) * 0.88, 40, 12);
    // 「休息中」牌：任何座位都可能離座，一律留空
    const sign = wide ? { half: 23, h: 20 } : { half: 20, h: 18 };
    const signBottom = top + bodyH * 0.82;
    blocks.push({ rect: { l: x - sign.half, r: x + sign.half, t: signBottom - sign.h, b: signBottom }, weight: 60 });
    const badge = m.id === dutyId ? 30 : m.id === nextId ? 25 : 0; // 「今日值日」「下一位」徽章半寬
    if (badge > 0) blocks.push({ rect: { l: x - badge, r: x + badge, t: top - 11, b: top + 7 }, weight: 60 });
    if (m.id === mineId && m.id !== w.id) blocks.push({ rect: { l: x + px(seatW) / 2 - 23, r: x + px(seatW) / 2 + 1, t: top - 11, b: top + 7 }, weight: 60 });
  });
  for (const o of others) {
    addBody(px(o.at.x), py(o.at.y), px(walkerWidth(o.at.y, seatW)), 60, 40);
    for (const tag of [o.tags?.label, o.tags?.bubble]) if (tag) blocks.push({ rect: tag.box, weight: 100 });
  }
  const size = px(walkerWidth(w.y, seatW));
  addBody(px(w.x), py(w.y), size, 40, 0.2);

  const place = (text: string, fontSize: number, pad: number, prefer: { x: number; y: number }): { tag: PlacedTag; cost: number } => {
    const half = textWidth(text, fontSize) / 2 + pad + 1;
    const h = fontSize * 1.25 + 3;
    let best: PlacedTag | null = null;
    let bestCost = Infinity;
    for (let dy = -12; dy <= 24; dy++) {
      for (let dx = -16; dx <= 16; dx++) {
        const x = prefer.x + px(dx);
        const y = prefer.y + py(dy * 0.75);
        const box = { l: x - half, r: x + half, t: y, b: y + h };
        if (box.l < 2 || box.r > width - 2 || box.t < 2 || box.b > height - 2) continue;
        let cost = Math.hypot(dx, dy * 0.75) * 0.06;
        for (const o of blocks) {
          cost += (overlapArea(box, o.rect) / (2 * half * h)) * o.weight;
          if (cost >= bestCost) break;
        }
        if (cost < bestCost) {
          bestCost = cost;
          best = { text, x, y, box };
        }
      }
    }
    const placed = best ?? { text, ...prefer, box: { l: prefer.x - half, r: prefer.x + half, t: prefer.y, b: prefer.y + h } };
    return { tag: placed, cost: bestCost };
  };

  const mine = wide && w.id === mineId ? "我・" : "";
  const fontSize = wide ? 10 : 9;
  const pad = wide ? 6 : 4;
  const above = { x: px(w.x), y: py(w.y) - (size * (140 / 150)) / 2 - fontSize * 1.25 - 3 };
  let placed = place(mine + (wide ? w.label : SHORT_LABELS[w.spotId]), fontSize, pad, above);
  // 長標籤附近放不下時改用短版，才不會被推得太遠
  if (wide && placed.cost > 0.6) {
    const short = place(mine + SHORT_LABELS[w.spotId], fontSize, pad, above);
    if (short.cost < placed.cost) placed = short;
  }
  const label = placed.tag;
  blocks.push({ rect: label.box, weight: 100 });
  const seen = others.map((o) => o.walker.id);
  const target = seats[members.findIndex((m) => m.id === w.chatWith)];
  if (w.chatWith == null || !target) return { label, seen };
  const side = w.x > target.x ? -1 : 1; // 泡泡畫在對方的另一側
  const bubble = place("…♪", fontSize, pad, { x: px(target.x + side * seatW * 0.3), y: py(target.y) - bodyH / 2 - fontSize * 1.25 - 3 }).tag;
  return { label, bubble, seen };
}

/** 左側角落：咖啡機（豆槽、機身、操作面板、出水口、咖啡杯與蒸氣），與飲水機並排 */
function CoffeeMachineProp() {
  return (
    <div aria-hidden className="pointer-events-none absolute top-[49%] left-[0.2%] z-10 w-[7.4%] min-w-7">
      <svg
        viewBox="0 0 44 68"
        className="block h-auto w-full"
        style={{ ["--dur" as string]: "2.6s" }}
      >
        {/* 豆槽 */}
        <path d="M13 3 H31 L28.5 12 H15.5 Z" fill="#5b3a29" />
        <ellipse cx="18" cy="7.5" rx="2.4" ry="1.7" fill="#8a5a3b" transform="rotate(-18 18 7.5)" />
        <ellipse cx="24" cy="6.8" rx="2.4" ry="1.7" fill="#a06a42" transform="rotate(14 24 6.8)" />
        {/* 機身 */}
        <rect x="7" y="12" width="30" height="50" rx="4" fill="#f3e9d7" stroke="#8a6d4f" strokeWidth="1.8" />
        <rect x="7" y="12" width="30" height="9" rx="4" fill="#6b4a33" />
        {/* 操作面板 */}
        <rect x="12" y="24" width="13" height="6.5" rx="1.8" fill="#2f3e46" />
        <path d="M14.5 27.2 H20" stroke="#7fd8c9" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="29.5" cy="27.2" r="2.1" fill="#e0524d" />
        <circle cx="34.5" cy="27.2" r="2.1" fill="#2f7d5b" />
        {/* 出水口與咖啡流 */}
        <rect x="17" y="33" width="10" height="4.5" rx="1.6" fill="#4a3b2a" />
        <path d="M20.2 37.5 V43 M23.8 37.5 V43" stroke="#7a4a21" strokeWidth="1.7" strokeLinecap="round" />
        {/* 蒸氣 */}
        <g className="ty-steam" fill="none" stroke="rgba(120,140,160,0.8)" strokeWidth="1.9" strokeLinecap="round">
          <path d="M14.5 42 q2.2 -3.4 0 -6.4" />
          <path d="M29.5 42 q2.2 -3.4 0 -6.4" />
        </g>
        {/* 咖啡杯 */}
        <path d="M29 46.5 Q34.5 47.5 33.4 51.5 Q32.6 54.4 28.8 54" fill="none" stroke="#b7791f" strokeWidth="2.4" />
        <path d="M14.5 44 H29.5 L27.8 55.5 Q22 58 16.2 55.5 Z" fill="#fffaf0" stroke="#b7791f" strokeWidth="1.8" strokeLinejoin="round" />
        <ellipse cx="22" cy="44" rx="7.5" ry="2" fill="#6b3f1d" />
        <ellipse cx="20" cy="43.8" rx="2.6" ry="0.9" fill="#c98a3d" opacity="0.85" />
        {/* 滴水盤 */}
        <rect x="11" y="58.5" width="22" height="3" rx="1.5" fill="#8a6d4f" />
        <path d="M15 60 H29" stroke="#f3e9d7" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="2.4 2.2" />
      </svg>
      <span className="mt-0.5 hidden text-center text-[8px] leading-none sm:block font-bold whitespace-nowrap text-[#6b4a33] sm:text-[9px]">咖啡機</span>
    </div>
  );
}

/** 左側角落：飲水機（水桶、機身、冷熱水龍頭、水杯），與咖啡機並排 */
function WaterCoolerProp() {
  return (
    <div aria-hidden className="pointer-events-none absolute top-[49%] left-[7.9%] z-10 w-[7.4%] min-w-7">
      <svg viewBox="0 0 44 68" className="block h-auto w-full">
        {/* 水桶 */}
        <path d="M14 3 H30 L27.5 16 H16.5 Z" fill="#bfdcdc" opacity="0.92" />
        <path d="M16.5 8.5 H27.5" stroke="#e8f6fd" strokeWidth="2.2" strokeLinecap="round" opacity="0.9" />
        <path d="M17.5 12.5 H26.5" stroke="#e8f6fd" strokeWidth="1.8" strokeLinecap="round" opacity="0.65" />
        {/* 機身 */}
        <rect x="9" y="16" width="26" height="46" rx="3.5" fill="#fbf0dc" stroke="#b58a5c" strokeWidth="1.8" />
        <rect x="13" y="21" width="18" height="13" rx="2" fill="#8a6547" />
        {/* 冷熱水龍頭 */}
        <circle cx="17.5" cy="25.5" r="2" fill="#f26d6d" />
        <circle cx="26.5" cy="25.5" r="2" fill="#56c8d8" />
        <path d="M17.5 28.5 V32 M26.5 28.5 V32" stroke="#dbe7f2" strokeWidth="2.2" strokeLinecap="round" />
        {/* 水流與水杯 */}
        <path d="M22 34 V41" stroke="#7cc7e8" strokeWidth="2" strokeLinecap="round" strokeDasharray="2.6 2" />
        <path d="M16.5 42 H27.5 L26.2 54 Q22 56 17.8 54 Z" fill="#eaf7fd" stroke="#7aa7c4" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M17.3 46.5 H26.7 L26.2 54 Q22 56 17.8 54 Z" fill="#a8dcf2" opacity="0.85" />
        {/* 滴水盤 */}
        <rect x="13" y="57.5" width="18" height="3" rx="1.5" fill="#b58a5c" />
      </svg>
      <span className="mt-0.5 hidden text-center text-[8px] leading-none sm:block font-bold whitespace-nowrap text-[#6b4a33] sm:text-[9px]">飲水機</span>
    </div>
  );
}

function PlantProp() {
  return (
    <div aria-hidden className="pointer-events-none absolute top-[45%] right-[0.4%] z-10 w-[8%] min-w-7">
      <svg viewBox="0 0 44 64" className="block h-auto w-full">
        <g fill="#7f9f6c">
          <path d="M22 34 Q10 30 8 16 Q20 18 22 34 Z" />
          <path d="M22 34 Q22 18 30 8 Q36 20 22 34 Z" opacity="0.85" />
          <path d="M22 34 Q34 32 38 20 Q27 20 22 34 Z" opacity="0.7" />
          <path d="M22 34 Q14 24 16 12 Q24 20 22 34 Z" opacity="0.9" />
        </g>
        <path d="M22 34 V42" stroke="#6b8a5a" strokeWidth="3" strokeLinecap="round" />
        <path d="M11 42 H33 L30 60 H14 Z" fill="#cf8163" />
        <rect x="9" y="39" width="26" height="6" rx="2" fill="#dd9477" />
      </svg>
    </div>
  );
}

/* ---- 窗外天空：依 Asia/Taipei 當地時間，清晨漸亮／白天藍天／傍晚夕陽／夜晚深藍 ---- */
type SkyPhase = "dawn" | "day" | "dusk" | "night";

function skyPhase(hours: number): SkyPhase {
  if (hours >= 5 && hours < 7) return "dawn";
  if (hours >= 7 && hours < 17) return "day";
  if (hours >= 17 && hours < 19) return "dusk";
  return "night";
}

export function TangyuanScene({
  members,
  dutyId,
  nextId,
  highlightId = null,
}: {
  members: SceneMember[];
  dutyId: number | null;
  nextId: number | null;
  /** 「我的強調」人員（依登入帳號對應或自選身分）：紫色聚光＋「我」徽章，不影響離座行為 */
  highlightId?: number | null;
}) {
  const season = useTangyuanSeason();
  const [walkers, setWalkers] = useState<Walker[]>([]);
  // 座位當下待命動作（id → 動作）；未記錄者以起始睜眼動作呈現
  const [seatActions, setSeatActions] = useState<Record<number, TangyuanActionKey>>({});
  const clock = useTaipeiClock();
  const sceneRef = useRef<HTMLDivElement | null>(null);
  const [sceneWidth, setSceneWidth] = useState(0);
  useEffect(() => {
    const el = sceneRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setSceneWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const phase = skyPhase(clock.hours);
  const [reducedMotion, setReducedMotion] = useState<boolean>(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const walkersRef = useRef<Walker[]>([]);
  const countdownRef = useRef<Map<number, number>>(new Map());
  const seatActionsRef = useRef<Record<number, TangyuanActionKey>>({});
  const seatCountdownRef = useRef<Map<number, number>>(new Map());
  const nextRef = useRef(nextId);
  nextRef.current = nextId;
  const membersRef = useRef(members);
  membersRef.current = members;
  const dutyRef = useRef(dutyId);
  dutyRef.current = dutyId;
  const reducedRef = useRef(reducedMotion);
  reducedRef.current = reducedMotion;

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      setReducedMotion(mq.matches);
      if (mq.matches) {
        walkersRef.current = [];
        setWalkers([]);
        // 減少動態：座位動作固定為起始睜眼動作，不輪替、不打盹
        const start: Record<number, TangyuanActionKey> = {};
        for (const m of membersRef.current) start[m.id] = seatStartAction(m);
        seatActionsRef.current = start;
        setSeatActions(start);
      }
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const idsKey = members.map((m) => m.id).join(",");
  useEffect(() => {
    const ids = idsKey ? idsKey.split(",").map(Number) : [];
    ids.forEach((id, i) => {
      if (!countdownRef.current.has(id) && !walkersRef.current.some((w) => w.id === id)) {
        // 開場錯開：第一隻約 2 秒後離座，之後依序，讓場景很快活起來
        countdownRef.current.set(id, 2.2 + i * 1.15 + rand(0, 3.5));
      }
      // 座位動作首次輪替錯開（約 5–16 秒），開場一律睜眼
      if (!seatCountdownRef.current.has(id)) {
        seatCountdownRef.current.set(id, 5 + i * 1.3 + rand(0, 4));
      }
    });
    for (const id of [...countdownRef.current.keys()]) {
      if (!ids.includes(id)) countdownRef.current.delete(id);
    }
    for (const id of [...seatCountdownRef.current.keys()]) {
      if (!ids.includes(id)) seatCountdownRef.current.delete(id);
    }
    const keptSeat = Object.fromEntries(
      Object.entries(seatActionsRef.current).filter(([id]) => ids.includes(Number(id))),
    ) as Record<number, TangyuanActionKey>;
    if (Object.keys(keptSeat).length !== Object.keys(seatActionsRef.current).length) {
      seatActionsRef.current = keptSeat;
      setSeatActions(keptSeat);
    }
    const kept = walkersRef.current.filter((w) => ids.includes(w.id));
    if (kept.length !== walkersRef.current.length) {
      walkersRef.current = kept;
      setWalkers(kept);
    }
  }, [idsKey]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.hidden || reducedRef.current) return; // 不可見或減少動態：暫停
      const dt = TICK_MS / 1000;
      const list = membersRef.current;
      const seats = seatPositions(list.length);
      const seatOf = (id: number): Pt => seats[list.findIndex((m) => m.id === id)] ?? { x: 50, y: 62 };
      let changed = false;
      let seatChanged = false;
      const ws = walkersRef.current;
      const setSeatAction = (id: number, action: TangyuanActionKey) => {
        if (seatActionsRef.current[id] === action) return;
        seatActionsRef.current = { ...seatActionsRef.current, [id]: action };
        seatChanged = true;
      };

      const startReturn = (w: Walker) => {
        const seat = seatOf(w.id);
        w.phase = "returning";
        w.points = [...w.route].reverse();
        w.points.push({ x: seat.x, y: seat.y + 2 });
      };

      // 推進進行中的走動/活動
      for (const w of [...ws]) {
        if (w.id === dutyRef.current && w.phase !== "returning") startReturn(w); // 值日者留守
        if (w.phase === "resting") {
          w.restLeft -= dt;
          if (w.restLeft <= 0) startReturn(w);
          changed = true;
          continue;
        }
        const target = w.points[0];
        if (!target) {
          if (w.phase === "leaving") {
            w.phase = "resting";
            w.facing = w.restFacing;
            w.restLeft = w.spotId === "chat" ? rand(5, 8) : rand(4.5, 7.5);
          } else {
            walkersRef.current = ws.filter((x) => x !== w);
            countdownRef.current.set(w.id, rand(13, 30));
            // 回到座位一律睜眼待命（打盹區回來也醒著），稍後再輪替
            const back = list.find((m) => m.id === w.id);
            if (back) setSeatAction(w.id, seatStartAction(back));
            seatCountdownRef.current.set(w.id, rand(7, 13));
          }
          changed = true;
          continue;
        }
        const dx = target.x - w.x;
        const dy = target.y - w.y;
        const dist = Math.hypot(dx * 1.22, dy);
        const step = WALK_SPEED * dt;
        if (dist <= step) {
          w.x = target.x;
          w.y = target.y;
          w.points.shift();
        } else {
          w.x += (dx * step) / dist;
          w.y += (dy * step) / dist;
        }
        if (Math.abs(dx) > 0.4) w.facing = dx > 0 ? 1 : -1;
        changed = true;
      }

      // 倒數到期者離座（值日者不離開、同時上限 3 隻、聊天對象不被打擾）
      const busy = new Set<number>([
        ...walkersRef.current.map((w) => w.id),
        ...walkersRef.current.map((w) => w.chatWith).filter((v): v is number => v != null),
      ]);
      for (const m of list) {
        if (busy.has(m.id) || m.id === dutyRef.current) continue;
        const left = (countdownRef.current.get(m.id) ?? rand(8, 18)) - dt;
        countdownRef.current.set(m.id, left);
        if (left > 0) continue;
        if (walkersRef.current.length >= MAX_AWAY) {
          countdownRef.current.set(m.id, rand(3, 6));
          continue;
        }
        const occupied = new Set(walkersRef.current.map((w) => w.spotId));
        const chatCandidates = list.filter(
          (c) => c.id !== m.id && c.id !== dutyRef.current && !busy.has(c.id),
        );
        const options: Array<{ spot: Spot; chatWith?: number; weight: number }> = FIXED_SPOTS
          .filter((s) => !occupied.has(s.id))
          .map((s) => placeSpot(s, seats))
          .map((spot) => ({ spot, weight: spot.id === "window" || spot.id === "coffee" ? 3 : 2 }));
        if (chatCandidates.length > 0 && !occupied.has("chat")) {
          const target = chatCandidates[Math.floor(Math.random() * chatCandidates.length)];
          if (target) {
            const tSeat = seatOf(target.id);
            // 站在對方斜後方的座位空隙，不擋到對方與隔壁
            const destX = clearGap(seats.filter((p) => p.y === tSeat.y), tSeat.x, seats);
            options.push({
              spot: {
                id: "chat",
                x: destX,
                y: behindRow(tSeat.y),
                label: `找${target.name}聊天`,
                action: "clap",
                restFacing: destX <= tSeat.x ? 1 : -1,
              },
              chatWith: target.id,
              weight: 2.5,
            });
          }
        }
        // 不選會疊到別人停留處的地點（例如站到沙發上打盹的人身上），
        // 也不選會互相擋住的：自己往返會經過別人面前，或自己停在別人接下來要走的路上
        const width = seatWidth(list.length);
        const seat = seatOf(m.id);
        const others = walkersRef.current.map((w) => ({
          rest: restPoint(w),
          path: w.phase === "returning" ? [{ x: w.x, y: w.y }, ...w.points] : [seatOf(w.id), ...w.route],
        }));
        const free = options.filter((o) => {
          const path = [seat, ...routePoints(seat, o.spot, seats)];
          return others.every(
            ({ rest, path: otherPath }) =>
              (!rest || (!spotsCollide(o.spot, rest, width) && !pathCovers(path, rest, width))) &&
              !pathCovers(otherPath, o.spot, width),
          );
        });
        options.splice(0, options.length, ...free);
        if (options.length === 0) {
          countdownRef.current.set(m.id, rand(3, 6));
          continue;
        }
        let pick = options[0];
        let roll = Math.random() * options.reduce((sum, o) => sum + o.weight, 0);
        for (const o of options) {
          roll -= o.weight;
          if (roll <= 0) {
            pick = o;
            break;
          }
        }
        if (!pick) continue;
        const route = routePoints(seat, pick.spot, seats);
        walkersRef.current = [
          ...walkersRef.current,
          {
            id: m.id,
            spotId: pick.spot.id,
            label: pick.spot.label,
            action: pick.spot.action,
            backView: pick.spot.backView ?? false,
            restFacing: pick.spot.restFacing,
            chatWith: pick.chatWith,
            phase: "leaving",
            x: seat.x,
            y: seat.y + 2,
            facing: pick.spot.x >= seat.x ? 1 : -1,
            route,
            points: [...route],
            restLeft: 0,
          },
        ];
        if (pick.chatWith != null) busy.add(pick.chatWith);
        countdownRef.current.delete(m.id);
        // 離座時座位狀態重置為睜眼，不把打盹留在空位上
        setSeatAction(m.id, seatStartAction(m));
        seatCountdownRef.current.set(m.id, rand(7, 13));
        changed = true;
      }

      // 座位待命動作輪替：睜眼小動作為主，打盹低機率短暫出現後醒來；
      // 值日者/下一位/聊天對象保持睜眼，離座者不輪替
      const awayIds = new Set(walkersRef.current.map((w) => w.id));
      const chatTargetIdsNow = new Set(
        walkersRef.current
          .filter((w) => w.phase === "resting")
          .map((w) => w.chatWith)
          .filter((v): v is number => v != null),
      );
      let seatNaps = list.filter(
        (m) => !awayIds.has(m.id) && seatActionsRef.current[m.id] === "nap",
      ).length;
      for (const m of list) {
        if (awayIds.has(m.id)) continue;
        const isDutySeat = m.id === dutyRef.current;
        const mustStayAwake = isDutySeat || m.id === nextRef.current || chatTargetIdsNow.has(m.id);
        const current = seatActionsRef.current[m.id] ?? seatStartAction(m);
        if (mustStayAwake && current === "nap") {
          // 成為值日/下一位或被找聊天時立刻醒來睜眼
          setSeatAction(m.id, pickAwakeSeatAction(current, isDutySeat));
          seatCountdownRef.current.set(m.id, rand(6, 11));
          seatNaps = Math.max(0, seatNaps - 1);
          continue;
        }
        const left = (seatCountdownRef.current.get(m.id) ?? rand(7, 13)) - dt;
        seatCountdownRef.current.set(m.id, left);
        if (left > 0) continue;
        if (current === "nap") {
          // 打盹結束，醒來睜眼做小動作
          setSeatAction(m.id, pickAwakeSeatAction(current, false));
          seatCountdownRef.current.set(m.id, rand(8, 15));
          seatNaps = Math.max(0, seatNaps - 1);
        } else if (
          !mustStayAwake &&
          seatNaps < MAX_SEAT_NAPS &&
          Math.random() < seatNapChance(m)
        ) {
          // 偶爾短暫打盹（3.5–5.5 秒），之後自動醒來
          setSeatAction(m.id, "nap");
          seatCountdownRef.current.set(m.id, rand(3.5, 5.5));
          seatNaps++;
        } else {
          setSeatAction(m.id, pickAwakeSeatAction(current, isDutySeat));
          seatCountdownRef.current.set(m.id, isDutySeat ? rand(5, 9) : rand(7, 13));
        }
      }

      if (changed) setWalkers([...walkersRef.current]);
      if (seatChanged) setSeatActions({ ...seatActionsRef.current });
    }, TICK_MS);
    return () => window.clearInterval(timer);
  }, []);

  const seats = seatPositions(members.length);
  const seatW = seatWidth(members.length);
  const walkerById = new Map(walkers.map((w) => [w.id, w]));
  const resting = walkers.filter((w) => w.phase === "resting");
  // 標籤位置在開始停留時算一次並沿用，避免跳來跳去；只有別人要停到標籤上時才重排
  const tagCacheRef = useRef<{ key: string; tags: Map<number, RestTags> }>({ key: "", tags: new Map() });
  const tagKey = [sceneWidth, idsKey, dutyId, nextId, highlightId].join("|");
  const cached = tagCacheRef.current.key === tagKey ? tagCacheRef.current.tags : new Map<number, RestTags>();
  const tags = new Map<number, RestTags>();
  const hits = (t: RestTags, rect: Rect) => [t.label, t.bubble].some((p) => p && overlapArea(p.box, rect) > 0);
  for (const w of resting) {
    const old = cached.get(w.id);
    if (!old) continue;
    // 有人新出發、會停在這個標籤的位置：重新排位
    const blocked = walkers.some((o) => {
      const at = o.id === w.id || old.seen.includes(o.id) ? null : restPoint(o);
      return at != null && hits(old, bodyRect(at, seatW, sceneWidth));
    });
    if (!blocked) tags.set(w.id, old);
  }
  if (sceneWidth > 0) {
    for (const w of resting) {
      if (tags.has(w.id)) continue;
      const others = walkers.flatMap((o) => {
        const at = o.id === w.id ? null : restPoint(o);
        return at ? [{ walker: o, at, tags: tags.get(o.id) }] : [];
      });
      tags.set(w.id, placeTags(w, others, { members, seats, width: sceneWidth, dutyId, nextId, mineId: highlightId }));
    }
  }
  tagCacheRef.current = { key: tagKey, tags };
  const memberById = new Map(members.map((m) => [m.id, m]));

  return (
    <div
      ref={sceneRef}
      className="relative isolate aspect-[10/8.2] w-full overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)]"
      data-sky-phase={phase}
      data-taipei-time={clock.label}
      data-outfit-season={season}
      aria-label={`湯圓場景（${season === "summer" ? "夏季造形" : "冬季造形"}）：成員在各自位置，偶爾離座去窗邊看山景、咖啡機喝咖啡、飲水機喝水、盆栽旁或地毯上伸懶腰、沙發打盹`}
    >
      <LivingRoom hours={clock.hours} />
      <CoffeeMachineProp />
      <WaterCoolerProp />
      <PlantProp />

      {/* 各自位置 */}
      {members.map((m, i) => {
        const seat = seats[i] ?? { x: 50, y: 62 };
        const away = walkerById.has(m.id);
        const isDuty = m.id === dutyId;
        const isNext = m.id === nextId && !isDuty;
        const isMine = m.id === highlightId;
        // 值日/下一位在座位一律睜眼；其餘呈現輪替中的當下待命動作
        const rawSeatAction = seatActions[m.id] ?? seatStartAction(m);
        const seatAction =
          (isDuty || isNext) && rawSeatAction === "nap" ? seatStartAction(m) : rawSeatAction;
        return (
          <div
            key={m.id}
            data-seat-member={m.name}
            data-seat-highlight={isMine ? "true" : "false"}
            data-seat-action={away ? "away" : seatAction}
            data-seat-eyes-closed={!away && seatAction === "nap" ? "true" : "false"}
            className="absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${seat.x}%`, top: `${seat.y}%`, width: `${seatW}%`, zIndex: depthZ(seat.y) }}
          >
            <div className="relative flex flex-col items-center">
              {isDuty && (
                <span
                  aria-hidden
                  className="ty-spotlight pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[135%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ background: "radial-gradient(circle, rgba(233,180,76,0.5) 0%, rgba(233,180,76,0) 70%)" }}
                />
              )}
              {isMine && !isDuty && (
                <span
                  aria-hidden
                  className="ty-spotlight pointer-events-none absolute top-1/2 left-1/2 aspect-square w-[135%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{ background: "radial-gradient(circle, rgba(124,58,237,0.42) 0%, rgba(124,58,237,0) 70%)" }}
                />
              )}
              {/* 座墊（今日值日紅色優先，我的強調紫色外圈並列） */}
              <span
                aria-hidden
                className={`absolute bottom-[2%] left-1/2 h-[16%] w-[92%] -translate-x-1/2 rounded-full ${
                  isDuty
                    ? `bg-[var(--danger)]/25 ring-2 ring-[var(--danger)]/60 ${isMine ? "outline-2 outline-offset-2 outline-[var(--highlight)]" : ""}`
                    : isMine
                      ? "bg-[var(--highlight-bg)] ring-2 ring-[var(--highlight)]"
                      : "bg-[#f6dcc2] ring-1 ring-[#d9a98a]"
                }`}
              />
              <span className="relative block aspect-[150/140] w-[88%] [&>svg]:h-full [&>svg]:w-full">
                {!away ? (
                  <Tangyuan
                    color={m.color}
                    accessory={m.accessory}
                    style={m.style}
                    state={isDuty ? "duty" : isNext ? "next" : "idle"}
                    size={72}
                    label={m.name}
                    seed={m.id}
                    character={{
                      ...m.character,
                      // 想睡表情只在實際打盹時呈現，睜眼待命時改微笑
                      expression:
                        seatAction === "nap"
                          ? "sleepy"
                          : m.character.expression === "sleepy"
                            ? "smile"
                            : m.character.expression,
                    }}
                    forceAction={seatAction}
                    eyesClosed={seatAction === "nap"}
                  />
                ) : (
                  <span className="absolute bottom-[18%] left-1/2 -translate-x-1/2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-1 py-px text-[9px] sm:px-1.5 sm:py-0.5 sm:text-[10px] font-bold whitespace-nowrap text-[var(--dim)] shadow-sm">
                    休息中
                  </span>
                )}
              </span>
              {(isDuty || isNext) && (
                <span
                  className={`absolute -top-2.5 left-1/2 z-20 -translate-x-1/2 rounded-full px-1.5 py-px text-[9px] font-bold whitespace-nowrap shadow ${
                    isDuty ? "bg-[var(--danger)] text-white" : "bg-[var(--warn)] text-[#4a3503]"
                  }`}
                >
                  {isDuty ? "今日值日" : "下一位"}
                </span>
              )}
              {/* 離座後「我」跟著湯圓走，原座位不再顯示 */}
              {isMine && !away && (
                <span className="absolute -top-2.5 right-0 z-20 rounded-full bg-[var(--highlight)] px-1.5 py-px text-[9px] font-bold whitespace-nowrap text-[var(--on-highlight)] shadow">
                  我
                </span>
              )}
            </div>
          </div>
        );
      })}

      {/* 姓名：獨立於座位之外的最上層，不會被走動的湯圓或活動標籤蓋到 */}
      {members.map((m, i) => {
        const seat = seats[i];
        if (!seat) return null;
        return (
          <div
            key={`name-${m.id}`}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${seat.x}%`, top: `${seat.y}%`, width: `${seatW}%`, zIndex: NAMES_Z }}
          >
            <div className="relative mx-auto aspect-[150/140] w-[88%]">
              <span
                data-seat-name={m.name}
                className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 max-w-[120%] truncate rounded-md px-1 py-px text-[10px] sm:-bottom-4.5 sm:px-1.5 sm:text-[11px] leading-tight font-bold whitespace-nowrap text-[var(--text)] shadow-sm ${
                  m.id === highlightId
                    ? "bg-[var(--highlight-bg)] ring-2 ring-[var(--highlight)]"
                    : "bg-[var(--surface)] ring-1 ring-[var(--border)]"
                }`}
              >
                {m.name}
              </span>
            </div>
          </div>
        );
      })}

      {/* 活動標籤與聊天對象的「…♪」；窄螢幕以紫色代表「我」 */}
      {resting.map((w) => {
        const tag = tags.get(w.id);
        if (!tag) return null;
        // ty-tag-in：等湯圓停穩才淡入，避免到站瞬間疊在牠身上
        const moving = walkers.filter((o) => o.phase !== "resting");
        const yieldTo = (t: PlacedTag) =>
          moving.some((o) => isPassing(o, t.box, seatW, sceneWidth)) ? { opacity: 0, animation: "none" } : null;
        const base = `ty-tag-in pointer-events-none absolute -translate-x-1/2 rounded-full py-px leading-tight font-bold whitespace-nowrap shadow ${sceneWidth >= 560 ? "px-1.5 text-[10px]" : "px-1 text-[9px]"}`;
        return (
          <Fragment key={`tags-${w.id}`}>
            <span
              key={`label-${tag.label.x}-${tag.label.y}`}
              aria-hidden
              data-walk-label={w.spotId}
              data-label-of={w.id}
              className={`${base} ${w.id === highlightId ? "bg-[var(--highlight)] text-[var(--on-highlight)]" : "bg-[var(--accent)] text-[var(--on-accent)]"}`}
              style={{ left: tag.label.x, top: tag.label.y, zIndex: LABELS_Z, ...yieldTo(tag.label) }}
            >
              {tag.label.text}
            </span>
            {tag.bubble && (
              <span
                key={`bubble-${tag.bubble.x}-${tag.bubble.y}`}
                aria-hidden
                data-chat-bubble={w.chatWith}
                className={`${base} bg-[var(--surface)] ring-1 ring-[var(--border)]`}
                style={{ left: tag.bubble.x, top: tag.bubble.y, zIndex: LABELS_Z, ...yieldTo(tag.bubble) }}
              >
                {tag.bubble.text}
              </span>
            )}
          </Fragment>
        );
      })}

      {/* 離座走動中的湯圓 */}
      {walkers.map((w) => {
        const m = memberById.get(w.id);
        if (!m) return null;
        const resting = w.phase === "resting";
        const depthScale = 0.82 + w.y * 0.0028;
        return (
          <div
            key={w.id}
            aria-hidden
            data-walk-member={m.name}
            data-walk-id={w.id}
            data-walk-phase={w.phase}
            data-walk-spot={w.spotId}
            data-eyes-closed={resting && w.spotId === "nap" ? "true" : "false"}
            className="pointer-events-none absolute"
            style={{
              left: `${w.x}%`,
              top: `${w.y}%`,
              width: `${(14.5 * seatW) / SEAT_WIDTH}%`,
              zIndex: depthZ(w.y),
              transform: "translate(-50%, -50%)",
              transition: `left ${TICK_MS}ms linear, top ${TICK_MS}ms linear`,
            }}
          >
            {w.id === highlightId && !resting && (
              <span className="absolute -top-2.5 right-0 z-10 rounded-full bg-[var(--highlight)] px-1.5 py-px text-[9px] font-bold whitespace-nowrap text-[var(--on-highlight)] shadow">
                我
              </span>
            )}
            <div
              style={{
                transform: `scaleX(${w.facing}) scale(${depthScale})`,
                transition: "transform 180ms ease-in-out",
              }}
            >
              <span className={`${resting ? "" : "ty-walking"} block aspect-[150/140] w-full [&>svg]:h-full [&>svg]:w-full`}>
                <Tangyuan
                  color={m.color}
                  accessory={m.accessory}
                  style={m.style}
                  state="idle"
                  size={72}
                  label={m.name}
                  seed={m.id}
                  character={{
                    ...m.character,
                    expression:
                      resting && w.spotId === "nap"
                        ? "sleepy"
                        : m.character.expression === "sleepy"
                          ? "smile"
                          : m.character.expression,
                  }}
                  forceAction={(resting ? w.action : "sway") as TangyuanActionKey}
                  backView={resting && w.backView}
                  // 只有在打盹區活動時閉眼；走動途中與其他目的地一律睜眼
                  eyesClosed={resting && w.spotId === "nap"}
                />
                {resting && w.spotId === "nap" && <NapBlanket />}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
