// 湯圓角色有兩套共用動畫/場景邏輯的季節造形：
// - 冬季：比照 2027 新年插畫——奶白色的頭與肚子上下兩球、短圓手臂與朝前的小腳，
//   針織毛帽往後戴露出額頭（寬折邊、同色毛線球，紅/橘色系為奶白毛球），
//   厚圍巾塞在下巴下、尾端垂在身側，配色為柔和低彩度；
//   靠帽子與圍巾顏色區分個體，身體維持奶白。
// - 夏季：同樣的兩球身形與手腳，身體改為成員顏色的粉彩色，只戴輕便配件
//   （鴨舌帽、眼鏡、耳機、輕領巾、蝴蝶結等），沒有針織毛帽與厚圍巾。
// 兩套都沒有頭髮或工作服。成員 color 在冬季作用於帽圍、夏季作用於
// 身體/裝扮；accessory 的 cap/scarf/none 會依季節呈現對應配件。純 SVG＋CSS 動畫（theme.css 的
// ty-* keyframes，尊重 prefers-reduced-motion）。座位待命動作隨機輪替（揮手、
// 跳躍、轉圈、喝茶、看書、伸懶腰、搖擺、拍手），打盹只是偶爾短暫出現的狀態，
// 沒有任何成員以打盹為固定動作；小手只小幅旋轉/位移、道具貼近身體，帽子圍巾
// 跟著身體一起動，值日者放大聚光、保持睜眼。打盹時才閉眼，
// 不會永久閉眼（打盹區活動除外）。
// style（short/long）為舊資料相容欄位，不再影響造形，畫面不顯示性別。
import { createContext, useContext, useId, type ReactNode } from "react";
export type TangyuanState = "duty" | "next" | "idle";
export type TangyuanSeason = "summer" | "winter";
export type TangyuanSeasonMode = "auto" | TangyuanSeason;

const TangyuanSeasonContext = createContext<TangyuanSeason>("winter");

/** 全系統共用的目前生效季節；個別湯圓也可用 season prop 覆寫（設定頁雙造形預覽）。 */
export function TangyuanSeasonProvider({
  season,
  children,
}: {
  season: TangyuanSeason;
  children: ReactNode;
}) {
  return <TangyuanSeasonContext.Provider value={season}>{children}</TangyuanSeasonContext.Provider>;
}

export function useTangyuanSeason(): TangyuanSeason {
  return useContext(TangyuanSeasonContext);
}

export const ACCESSORIES: Array<{ key: string; label: string; summerLabel: string }> = [
  { key: "cap", label: "針織毛帽", summerLabel: "鴨舌帽" },
  { key: "glasses", label: "圓框眼鏡", summerLabel: "圓框眼鏡" },
  { key: "headphones", label: "耳機", summerLabel: "耳機" },
  { key: "scarf", label: "圍巾", summerLabel: "輕圍巾" },
  { key: "bow", label: "蝴蝶結", summerLabel: "蝴蝶結" },
  { key: "flower", label: "小花飾", summerLabel: "小花飾" },
  { key: "star", label: "星星飾", summerLabel: "星星飾" },
  { key: "clip", label: "珍珠飾", summerLabel: "珍珠飾" },
  { key: "bowtie", label: "領結", summerLabel: "領結" },
  { key: "tie", label: "領帶", summerLabel: "領帶" },
  { key: "bandana", label: "頭巾", summerLabel: "頭巾" },
  { key: "none", label: "基本帽圍", summerLabel: "無配件" },
];

export const TANGYUAN_ACTIONS = [
  { key: "wave", label: "揮手" },
  { key: "jump", label: "跳躍" },
  { key: "spin", label: "轉圈" },
  { key: "tea", label: "喝茶" },
  { key: "book", label: "看書" },
  { key: "nap", label: "打盹" },
  { key: "stretch", label: "伸懶腰" },
  { key: "sway", label: "搖擺" },
  { key: "clap", label: "拍手" },
] as const;
export type TangyuanActionKey = (typeof TANGYUAN_ACTIONS)[number]["key"];

export const TANGYUAN_EXPRESSIONS = [
  { key: "smile", label: "微笑" },
  { key: "happy", label: "開心" },
  { key: "wink", label: "眨眼" },
  { key: "shy", label: "害羞" },
  { key: "surprised", label: "驚喜" },
  { key: "sleepy", label: "想睡" },
  { key: "focused", label: "專注" },
] as const;
export type TangyuanExpressionKey = (typeof TANGYUAN_EXPRESSIONS)[number]["key"];

export const TANGYUAN_SPEEDS = [
  { key: "slow", label: "悠閒" },
  { key: "normal", label: "正常" },
  { key: "fast", label: "活潑" },
] as const;
export type TangyuanSpeedKey = (typeof TANGYUAN_SPEEDS)[number]["key"];

export interface TangyuanCharacter {
  action?: string;
  expression?: string;
  speed?: string;
}

/**
 * 睜眼待命動作池（不含打盹）：預設動作只從這裡指派，確保沒有成員以打盹為
 * 固定動作。順序讓種子成員依 id 分散：id 6 預設看書。
 */
export const AWAKE_ACTION_KEYS = [
  "wave", "jump", "spin", "tea", "stretch", "book", "sway", "clap",
] as const satisfies readonly TangyuanActionKey[];

const ACCESSORY_AWAKE_ACTION: Record<string, TangyuanActionKey> = {
  cap: "wave", glasses: "jump", headphones: "spin", scarf: "tea", bow: "stretch",
  flower: "book", star: "sway", clip: "clap", bowtie: "wave", tie: "clap",
  bandana: "wave", none: "sway",
};

export function defaultActionKey(seed?: number, accessory?: string): TangyuanActionKey {
  if (seed != null && Number.isFinite(seed)) {
    const idx = ((Math.trunc(seed) - 1) % AWAKE_ACTION_KEYS.length + AWAKE_ACTION_KEYS.length) % AWAKE_ACTION_KEYS.length;
    return AWAKE_ACTION_KEYS[idx] ?? "wave";
  }
  return ACCESSORY_AWAKE_ACTION[accessory ?? ""] ?? "wave";
}

/** 成員設定的動作；可能是 nap，代表「偶爾打盹」 */
export function configuredActionKey(
  seed?: number,
  accessory?: string,
  character?: TangyuanCharacter,
): TangyuanActionKey {
  return TANGYUAN_ACTIONS.some((a) => a.key === character?.action)
    ? (character?.action as TangyuanActionKey)
    : defaultActionKey(seed, accessory);
}

/** 睜眼時顯示的動作：設定為打盹者改用其預設睜眼動作，值日/下一位一律用這個 */
export function awakeActionKey(
  seed?: number,
  accessory?: string,
  character?: TangyuanCharacter,
): TangyuanActionKey {
  const configured = configuredActionKey(seed, accessory, character);
  return configured === "nap" ? defaultActionKey(seed, accessory) : configured;
}

export function tangyuanActionLabel(seed?: number, accessory?: string, character?: TangyuanCharacter): string {
  const key = configuredActionKey(seed, accessory, character);
  if (key === "nap") return "偶爾打盹";
  return TANGYUAN_ACTIONS.find((a) => a.key === key)?.label ?? "揮手";
}

export function awakeActionLabel(seed?: number, accessory?: string, character?: TangyuanCharacter): string {
  const key = awakeActionKey(seed, accessory, character);
  return TANGYUAN_ACTIONS.find((a) => a.key === key)?.label ?? "揮手";
}

/** 各動作的動畫 class（theme.css 的 ty-*） */
const MOTIONS: Record<TangyuanActionKey, { left: string; right: string; body: string }> = {
  wave: { left: "ty-arm-idle", right: "ty-arm-wave", body: "ty-motion-sway" },
  jump: { left: "ty-arm-jump-l", right: "ty-arm-jump-r", body: "ty-motion-jump" },
  spin: { left: "ty-arm-idle", right: "ty-arm-idle", body: "ty-motion-spin" },
  tea: { left: "ty-arm-idle", right: "ty-arm-tea", body: "ty-motion-tea" },
  book: { left: "ty-arm-hold", right: "ty-arm-hold", body: "ty-motion-book" },
  nap: { left: "ty-arm-droop", right: "ty-arm-droop", body: "ty-motion-nap" },
  stretch: { left: "ty-arm-stretch-l", right: "ty-arm-stretch-r", body: "ty-motion-stretch" },
  sway: { left: "ty-arm-swing", right: "ty-arm-swing-r", body: "ty-motion-sway" },
  clap: { left: "ty-arm-clap-l", right: "ty-arm-clap-r", body: "ty-motion-clap" },
};

/* ---- 帽圍配色：成員 color 為毛帽主色，圍巾同色系較淺、帽簷與羅紋較深 ---- */
function hexToHsl(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m?.[1]) return [20, 0.6, 0.5];
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hsl(h: number, s: number, l: number): string {
  return `hsl(${Math.round(((h % 360) + 360) % 360)} ${Math.round(Math.min(1, Math.max(0, s)) * 100)}% ${Math.round(Math.min(1, Math.max(0, l)) * 100)}%)`;
}
interface Outfit {
  pom: string; pomLight: string; pomDeep: string;
  hat: string; hatLight: string; hatDeep: string;
  brim: string; brimLight: string; rib: string;
  scarf: string; scarfLight: string; scarfDeep: string;
}
function outfitColors(color: string): Outfit {
  const [h, s, l] = hexToHsl(color);
  // 插畫的毛線色偏柔和：限制彩度與明度範圍，色相不變
  const hatL = l > 0.8 ? 0.64 : Math.min(0.68, Math.max(0.5, l + 0.06));
  const hatS = s < 0.08 ? s : Math.min(0.72, Math.max(0.3, s * 0.82));
  // 黃色暗部往橘色偏，避免看起來像橄欖綠
  const deepH = h > 32 && h < 70 ? h - 9 : h;
  // 紅/橘色系配奶白毛球，其餘毛球與帽子同色
  const creamPom = s > 0.3 && (h < 32 || h > 352);
  return {
    pom: creamPom ? "#f8ead6" : hsl(h, hatS, Math.min(0.76, hatL + 0.05)),
    pomLight: creamPom ? "#fffaf1" : hsl(h, hatS, Math.min(0.86, hatL + 0.17)),
    pomDeep: creamPom ? "#dcc19c" : hsl(deepH, hatS, hatL - 0.1),
    hat: hsl(h, hatS, hatL),
    // 立體塑形用同色系明暗：受光面提亮降飽和、背光/折邊陰影加深
    hatLight: hsl(h, Math.max(Math.min(hatS, 0.22), hatS - 0.1), Math.min(0.82, hatL + 0.17)),
    hatDeep: hsl(deepH, hatS, Math.max(0.2, hatL - 0.15)),
    brim: hsl(deepH, hatS, hatL - 0.07),
    brimLight: hsl(h, Math.max(Math.min(hatS, 0.22), hatS - 0.08), Math.min(0.8, hatL + 0.09)),
    rib: hsl(deepH, hatS, Math.max(0.18, hatL - 0.17)),
    scarf: hsl(h, Math.max(Math.min(hatS, 0.28), hatS - 0.06), Math.min(0.74, hatL + 0.1)),
    scarfLight: hsl(h, Math.max(Math.min(hatS, 0.2), hatS - 0.14), Math.min(0.84, hatL + 0.22)),
    scarfDeep: hsl(deepH, hatS, Math.max(0.2, hatL - 0.06)),
  };
}

/* ---- 膚色：冬季奶白；夏季由成員 color 轉成柔和粉彩 ----
   9 位種子成員以原種子色還原夏季身體色（id 9 是奶白身體＋領帶）；
   手動改色後依新色相產生同系粉彩，冬季仍用原色作帽圍。 */
interface Skin {
  /** 頭、肚子由亮到暗的漸層色 */
  head: readonly [string, string, string, string];
  belly: readonly [string, string, string, string];
  line: string;
  limb: string; limbLight: string; limbShine: string;
  blush: string;
  brow: string;
}

const WINTER_SKIN: Skin = {
  head: ["#fffdf8", "#fff8ec", "#f8e8d0", "#ebd2af"],
  belly: ["#fffbf3", "#fdf2e0", "#f3dfc2", "#e2c49c"],
  line: "#dabf9b",
  limb: "#f8e9d2", limbLight: "#fff8ec", limbShine: "#fff",
  blush: "#f3937f",
  brow: "#c9a583",
};

const ORIGINAL_SUMMER_BODY: Record<string, string> = {
  "1:#e3a008": "#f6c453",
  "2:#4a90c4": "#8ecae6",
  "3:#4da167": "#95d5b2",
  "4:#e07b39": "#f4a261",
  "5:#ef8fb0": "#ffb3c6",
  "6:#9b7ec8": "#cdb4db",
  "7:#d94f70": "#ff8fa3",
  "8:#3aa79c": "#90e0d4",
  "9:#c2452d": "#f8f2e4",
};

function summerSkin(color: string, seed?: number): Skin {
  const original = ORIGINAL_SUMMER_BODY[`${seed ?? ""}:${color.trim().toLowerCase()}`];
  const [h, s, l] = hexToHsl(original ?? color);
  const pale = l > 0.82;
  const sat = pale || s < 0.08 ? Math.min(s, 0.6) : Math.min(0.78, Math.max(0.42, s));
  const base = pale ? Math.min(l, 0.93) : Math.min(0.82, Math.max(0.72, l));
  const tone = (dl: number) => hsl(h, sat, Math.min(0.97, base + dl));
  return {
    head: [tone(0.11), tone(0.05), tone(-0.03), tone(-0.12)],
    belly: [tone(0.08), tone(0.02), tone(-0.06), tone(-0.15)],
    line: hsl(h, sat * 0.6, base - 0.17),
    limb: tone(-0.03), limbLight: tone(0.05), limbShine: tone(0.16),
    blush: "#f0788c",
    brow: tone(-0.26),
  };
}

/* ---- 兩季共用的幾何（viewBox 150×140） ---- */
const HEAD_PATH =
  "M75 29 C101 29 119 47 119 66 C119 83 101 91 75 91 C49 91 31 83 31 66 C31 47 49 29 75 29 Z";
const BELLY_PATH =
  "M75 84 C97 84 112 98 113 112 C114 126 98 131 75 131 C52 131 36 126 37 112 C38 98 53 84 75 84 Z";
const WINTER_CUFF =
  "M34 49 Q75 23 116 49 Q120 52 118.5 57 Q116.5 63 111 60.5 Q75 37 39 60.5 Q33.5 63 31.5 57 Q30 52 34 49 Z";

/** 二次曲線上的點，用來讓羅紋沿著帽簷弧度均勻排列 */
function arcY(t: number, side: number, control: number): number {
  return (1 - t) * (1 - t) * side + 2 * t * (1 - t) * control + t * t * side;
}
const CUFF_RIBS = Array.from({ length: 13 }, (_, i) => {
  const t = 0.04 + (i * 0.92) / 12;
  const top = [34 + 82 * t, arcY(t, 49, 23) + 2.4];
  const bottom = [39 + 72 * t + 1.6, arcY(t, 60.5, 37) - 2];
  return `M${top.map((n) => n.toFixed(1)).join(" ")} L${bottom.map((n) => n.toFixed(1)).join(" ")}`;
});
const DOME_RIBS = Array.from({ length: 8 }, (_, i) => {
  const t = 0.1 + (i * 0.8) / 7;
  const x = 34 + 82 * t;
  const y = arcY(t, 49, 23);
  const crown = 62 + i * 1.8;
  return `M${x.toFixed(1)} ${y.toFixed(1)} Q${(x + (x - 70) * 0.12).toFixed(1)} ${(y - 15).toFixed(1)} ${crown.toFixed(1)} 15`;
});
/* 背面的毛帽：後腦整個包住，折邊順著頭型往下彎 */
const BACK_DOME = "M33 58 C31 30 48 14 72 13.5 C98 13 119 30 117 58 Q75 84 33 58 Z";
const BACK_CUFF =
  "M33 53 Q75 78 117 53 Q120.5 55 120 60 Q119 66 115 68 Q75 92 35 68 Q31 66 30 60 Q29.5 55 33 53 Z";
const BACK_CUFF_RIBS = Array.from({ length: 13 }, (_, i) => {
  const t = 0.04 + (i * 0.92) / 12;
  return `M${(33 + 84 * t).toFixed(1)} ${(arcY(t, 53, 78) + 2.4).toFixed(1)} L${(35 + 80 * t).toFixed(1)} ${(arcY(t, 68, 92) - 2.4).toFixed(1)}`;
});
const BACK_DOME_RIBS = Array.from({ length: 8 }, (_, i) => {
  const t = 0.08 + (i * 0.84) / 7;
  const x = 33 + 84 * t;
  return `M${x.toFixed(1)} ${arcY(t, 54, 79).toFixed(1)} Q${(x + (x - 70) * 0.14).toFixed(1)} 34 ${(62 + i * 1.8).toFixed(1)} 15`;
});
const POM_PUFFS = Array.from({ length: 9 }, (_, i) => {
  const a = (i * 2 * Math.PI) / 9;
  return [60 + Math.cos(a) * 6, 12 + Math.sin(a) * 6] as const;
});

/**
 * 針織毛帽：往後戴露出額頭，寬折邊順著頭型呈弧形、兩側包到臉頰上方，
 * 帽身圓鼓、羅紋向帽頂匯聚，毛線球偏向一側。只用漸層與疊色不用濾鏡。
 */
function KnitHat({ outfit, tilt, back }: { outfit: Outfit; tilt: number; back: boolean }) {
  const domeRibs = back ? BACK_DOME_RIBS : DOME_RIBS;
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const domeGrad = `ty-hat-${uid}`;
  const brimGrad = `ty-brim-${uid}`;
  const pomGrad = `ty-pom-${uid}`;
  return (
    <g transform={`rotate(${tilt} 75 56)`}>
      <defs>
        <radialGradient id={domeGrad} cx="34%" cy="26%" r="85%">
          <stop offset="0%" stopColor={outfit.hatLight} />
          <stop offset="45%" stopColor={outfit.hat} />
          <stop offset="100%" stopColor={outfit.hatDeep} />
        </radialGradient>
        <linearGradient id={brimGrad} x1="0" y1="0" x2="0.35" y2="1">
          <stop offset="0%" stopColor={outfit.hatLight} />
          <stop offset="50%" stopColor={outfit.brimLight} />
          <stop offset="100%" stopColor={outfit.brim} />
        </linearGradient>
        <radialGradient id={pomGrad} cx="36%" cy="30%" r="78%">
          <stop offset="0%" stopColor={outfit.pomLight} />
          <stop offset="55%" stopColor={outfit.pom} />
          <stop offset="100%" stopColor={outfit.pomDeep} />
        </radialGradient>
      </defs>
      {/* 折邊在額頭的柔和投影 */}
      <path
        d={back ? "M37 68 Q75 92 113 68 Q75 99 37 68 Z" : "M39 61 Q75 38 111 61 Q75 46 39 61 Z"}
        fill="rgba(140,95,55,0.28)"
      />
      <path d={back ? BACK_DOME : "M35 54 C32 30 48 14 72 13.5 C98 13 117 30 115 54 Q75 30 35 54 Z"} fill={`url(#${domeGrad})`} />
      <g fill="none" strokeLinecap="round">
        {domeRibs.map((d) => <path key={d} d={d} stroke={outfit.rib} strokeWidth="1.6" opacity="0.32" />)}
        {domeRibs.map((d) => <path key={d} d={d} transform="translate(2.2 0.4)" stroke="#fff" strokeWidth="1.3" opacity="0.2" />)}
      </g>
      {/* 折邊上緣的凹陷陰影，讓折邊浮在帽身前 */}
      <path d={back ? "M33 53 Q75 78 117 53" : "M35 49 Q75 22 115 49"} fill="none" stroke={outfit.rib} strokeWidth="2.6" opacity="0.38" />
      <path d={back ? BACK_CUFF : WINTER_CUFF} fill={`url(#${brimGrad})`} />
      <g fill="none" stroke={outfit.rib} strokeWidth="1.5" strokeLinecap="round" opacity="0.34">
        {(back ? BACK_CUFF_RIBS : CUFF_RIBS).map((d) => <path key={d} d={d} />)}
      </g>
      <path d={back ? "M34 54.6 Q75 79.6 116 54.6" : "M36 50.4 Q75 25.4 114 50.4"} fill="none" stroke="rgba(255,255,255,0.36)" strokeWidth="1.5" strokeLinecap="round" />
      {/* 毛線球：一圈小絨球疊出蓬鬆輪廓 */}
      <g>
        {POM_PUFFS.map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="3.4" fill={outfit.pomDeep} />)}
        {POM_PUFFS.map(([x, y]) => <circle key={`${x},${y}`} cx={x - 0.5} cy={y - 0.7} r="2.9" fill={outfit.pom} />)}
        <circle cx="60" cy="12" r="6.6" fill={`url(#${pomGrad})`} />
        <g fill="none" stroke={outfit.pomDeep} strokeWidth="1" strokeLinecap="round" opacity="0.6">
          <path d="M60 12 L56 8.4 M60 12 L64.2 8.6 M60 12 L65 14 M60 12 L60.6 17 M60 12 L55.2 14.4" />
        </g>
      </g>
    </g>
  );
}

/** 厚針織圍巾：塞在下巴下（頭部會蓋住上緣），尾端垂在身側並有流蘇。 */
function KnitScarf({ outfit, tailSide, back }: { outfit: Outfit; tailSide: 1 | -1; back: boolean }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const wrapGrad = `ty-scarf-${uid}`;
  const tailGrad = `ty-scarftail-${uid}`;
  // 垂尾與流蘇：正面垂在身側；背面疊在頸圈外，從後頸垂到背上
  const tail = (
    <g transform={back ? "translate(-23 0)" : undefined}>
        <g stroke={outfit.hat} strokeWidth="2.4" strokeLinecap="round">
          <path d="M109 117 l0.6 5 M113.5 117 l1 5 M118 116 l1.6 4.8 M122 114.5 l2 4.4" />
        </g>
        <path d="M100 91 Q112 86 116 93 L124 113 Q116 119.5 107 118 Z" fill={`url(#${tailGrad})`} />
        <path d="M107 96 L113 115 M112.5 94 L118.5 113.5" fill="none" stroke={outfit.rib} strokeWidth="1.4" strokeLinecap="round" opacity="0.35" />
    </g>
  );
  return (
    <g transform={tailSide === -1 ? "translate(150 0) scale(-1 1)" : undefined}>
      <defs>
        <linearGradient id={wrapGrad} x1="0" y1="0" x2="0.1" y2="1">
          <stop offset="0%" stopColor={outfit.scarfDeep} />
          <stop offset="50%" stopColor={outfit.scarf} />
          <stop offset="100%" stopColor={outfit.hat} />
        </linearGradient>
        <linearGradient id={tailGrad} x1="0" y1="0" x2="0.6" y2="1">
          <stop offset="0%" stopColor={outfit.hatDeep} />
          <stop offset="45%" stopColor={outfit.hat} />
          <stop offset="100%" stopColor={outfit.scarf} />
        </linearGradient>
      </defs>
      <path d="M40 97 Q75 115 110 97 L109 103 Q75 120 41 103 Z" fill="rgba(140,95,55,0.18)" />
      {!back && tail}
      {/* 繞頸圈 */}
      <path d="M41 80 Q75 94 109 80 Q117 87 112 96 Q108 101 99 103 Q75 109.5 51 103 Q42 101 38 96 Q33 87 41 80 Z" fill={`url(#${wrapGrad})`} />
      <path d="M38 91 Q75 109 112 91" fill="none" stroke={outfit.rib} strokeWidth="1.6" strokeLinecap="round" opacity="0.38" />
      <path d="M39 93.4 Q75 111 111 93.4" fill="none" stroke="rgba(255,255,255,0.34)" strokeWidth="1.5" strokeLinecap="round" />
      <g fill="none" stroke={outfit.rib} strokeWidth="1.3" strokeLinecap="round" opacity="0.26">
        <path d="M47 97.5 l2.4 3.6 M56 101 l1.8 3.6 M66 103 l1.2 3.4 M76 103.6 l0.4 3.2 M86 102.6 l-0.6 3.4 M95 100.4 l-1.4 3.6 M103 97 l-2.2 3.6" />
      </g>
      {back && tail}
    </g>
  );
}

/* ---- 短圓手臂：肩膀在脖子兩側，動畫繞肩膀小幅擺動 ---- */
type Point = readonly [number, number];
const SHOULDER_L: Point = [45, 103];
const SHOULDER_R: Point = [105, 103];
const HANDS: Record<TangyuanActionKey, readonly [Point, Point]> = {
  wave: [[39, 115], [120, 94]],
  jump: [[32, 97], [118, 97]],
  spin: [[34, 109], [116, 109]],
  tea: [[59, 109], [91, 109]],
  book: [[50, 113], [100, 113]],
  nap: [[62, 112], [88, 112]],
  stretch: [[31, 92], [119, 92]],
  sway: [[38, 115], [112, 115]],
  clap: [[66, 109], [84, 109]],
};

function Arm({ from, to, cls, skin }: { from: Point; to: Point; cls: string; skin: Skin }) {
  const [x1, y1] = from;
  const [x2, y2] = to;
  const d = `M${x1} ${y1} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + 3} ${x2} ${y2}`;
  return (
    <g className={cls} style={{ transformOrigin: `${x1}px ${y1}px` }} fill="none" strokeLinecap="round">
      <path d={d} stroke={skin.line} strokeWidth="14.4" />
      <path d={d} stroke={skin.limb} strokeWidth="12.6" />
      <path d={d} transform="translate(-0.6 -1.2)" stroke={skin.limbLight} strokeWidth="9" />
      <path d={d} transform="translate(-1.2 -2.8)" stroke={skin.limbShine} strokeWidth="3" opacity="0.7" />
    </g>
  );
}

/** 坐姿朝前的圓腳掌 */
function Foot({ x, rot, cls, skin }: { x: number; rot: number; cls: string; skin: Skin }) {
  return (
    <g className={cls} style={{ transformOrigin: `${x}px 123px` }}>
      <g transform={`rotate(${rot} ${x} 123)`}>
        <ellipse cx={x} cy="123" rx="9" ry="10" fill={skin.limb} stroke={skin.line} strokeWidth="1" />
        <ellipse cx={x - 0.6} cy="121.8" rx="7.2" ry="8" fill={skin.limbLight} />
        <ellipse cx={x - 2.4} cy="118" rx="3.2" ry="2.4" fill={skin.limbShine} opacity="0.85" />
      </g>
    </g>
  );
}

const MUG_COLORS = [
  ["#e89a7c", "#c9694c"],
  ["#a9c3c6", "#6f9499"],
  ["#eddcc0", "#c6a77c"],
] as const;

/** 日常小道具：雙手捧著的馬克杯、封面朝外的書、打盹 Zzz、音符（非打掃道具） */
function Prop({ action, seed, cold }: { action: TangyuanActionKey; seed: number; cold: boolean }) {
  if (action === "tea" && cold) {
    const drink = ["#f6c65b", "#a8703f", "#8fcfa6"][Math.abs(Math.trunc(seed)) % 3];
    return (
      <g className="ty-prop-tea" style={{ transformOrigin: "75px 108px" }}>
        <path d="M78 98 L84 80 L90 78" fill="none" stroke="#e0705f" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M62 94 L64.4 117 Q65 121 75 121 Q85 121 85.6 117 L88 94 Z" fill="#f4fbfb" opacity="0.9" />
        <path d="M62.8 100 L64.6 117 Q65 120 75 120 Q85 120 85.4 117 L87.2 100 Z" fill={drink} />
        <g fill="#fff" opacity="0.6"><rect x="67" y="101" width="7" height="6.5" rx="1.6" transform="rotate(-12 70 104)" /><rect x="76" y="104" width="6.5" height="6.5" rx="1.6" transform="rotate(14 79 107)" /></g>
        <path d="M62 94 L64.4 117 Q65 121 75 121 Q85 121 85.6 117 L88 94" fill="none" stroke="#8fb9bd" strokeWidth="1.1" />
        <ellipse cx="75" cy="94" rx="13" ry="3.2" fill="none" stroke="#8fb9bd" strokeWidth="1.1" />
        <circle cx="62.5" cy="93" r="5.6" fill="#fde58a" stroke="#e9b93a" strokeWidth="1.4" />
        <path d="M62.5 88.5 V97.5 M58.6 90.8 L66.4 95.2 M66.4 90.8 L58.6 95.2" stroke="#fffbe6" strokeWidth="0.9" />
      </g>
    );
  }
  if (action === "tea") {
    const [mug, mugDeep] = MUG_COLORS[Math.abs(Math.trunc(seed)) % 3] ?? MUG_COLORS[0];
    return (
      <g>
        <g className="ty-steam" fill="none" stroke="rgba(190,170,150,0.75)" strokeWidth="2.2" strokeLinecap="round">
          <path d="M64 92 q-3 -3 0 -6 q2 -3 0 -5" />
          <path d="M86 92 q3 -3 0 -6 q-2 -3 0 -5" />
        </g>
        <g className="ty-prop-tea" style={{ transformOrigin: "75px 108px" }}>
          <path d="M62 97 L62.8 115 Q63 120 68 120.4 Q75 121.4 82 120.4 Q87 120 87.2 115 L88 97 Z" fill={mug} />
          <path d="M80 99 L79.6 120.6 Q87 120.4 87.2 115 L88 97 Z" fill={mugDeep} opacity="0.4" />
          <path d="M66 102 L66.6 114" stroke="rgba(255,255,255,0.5)" strokeWidth="2.4" strokeLinecap="round" />
          <ellipse cx="75" cy="97" rx="13" ry="3.6" fill={mug} stroke={mugDeep} strokeWidth="0.9" />
          <ellipse cx="75" cy="97.3" rx="10.6" ry="2.5" fill="#8a5236" />
        </g>
      </g>
    );
  }
  if (action === "book") {
    return (
      <g className="ty-prop-book" style={{ transformOrigin: "75px 112px" }}>
        <path d="M75 101 Q62 93 51 97 L51 120 Q63 117 75 125 Q87 117 99 120 L99 97 Q88 93 75 101 Z" fill="#fffaf0" stroke="#c9ab7d" strokeWidth="1" />
        <path d="M75 103.5 Q62 96 50 99.5 L50 122 Q63 119 75 127 Z" fill="#ecd6b0" stroke="#c9a877" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M75 103.5 Q88 96 100 99.5 L100 122 Q87 119 75 127 Z" fill="#dfc394" stroke="#c9a877" strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M75 104 V126.5" stroke="#b9935f" strokeWidth="1.8" strokeLinecap="round" />
      </g>
    );
  }
  if (action === "nap") {
    return (
      <g className="ty-zzz" fill="#7c8db0" fontFamily="inherit" fontWeight="800">
        <text x="112" y="46" fontSize="17">Z</text>
        <text x="126" y="34" fontSize="13">Z</text>
        <text x="136" y="25" fontSize="10">Z</text>
      </g>
    );
  }
  if (action === "sway" || action === "clap") {
    return (
      <g className="ty-notes" fill="#2f7d5b" fontFamily="inherit" fontWeight="700">
        <text x="118" y="52" fontSize="17">♪</text>
        <text x="16" y="62" fontSize="14">♫</text>
      </g>
    );
  }
  return null;
}

/** 表情：小而圓的深棕眼、淡眉、蜜桃色腮紅與紅棕色小嘴 */
function Face({ expression, state, eyesClosed, skin }: { expression: string; state: TangyuanState; eyesClosed: boolean; skin: Skin }) {
  const ink = "#3a2a20";
  const lip = "#b5513f";
  const blush = expression === "shy" ? 1 : 0.72;
  const smilingEyes = !eyesClosed && (expression === "happy" || (state === "duty" && expression === "smile"));
  const eye = (x: number) => (
    <g key={x}>
      <ellipse cx={x} cy="68" rx="3.3" ry="3.9" fill={ink} />
      <circle cx={x + 1.1} cy="66.5" r="1.15" fill="#fff" />
    </g>
  );
  return (
    <g strokeLinecap="round">
      <g fill={skin.blush}>
        {[48, 102].map((x) => (
          <g key={x} opacity={blush}>
            <ellipse cx={x} cy="76.5" rx="9.4" ry="6.2" opacity="0.26" />
            <ellipse cx={x} cy="76.5" rx="7.2" ry="4.7" opacity="0.4" />
            <ellipse cx={x} cy="76.5" rx="4.6" ry="3" opacity="0.45" />
          </g>
        ))}
      </g>
      {expression === "focused" && !eyesClosed ? (
        <path d="M57 60.5 L66 61.6 M93 60.5 L84 61.6" stroke={ink} strokeWidth="2" />
      ) : (
        <path d="M58.5 59.5 q2.6 -1.7 5.2 -0.9 M91.5 59.5 q-2.6 -1.7 -5.2 -0.9" fill="none" stroke={skin.brow} strokeWidth="1.5" opacity="0.8" />
      )}
      {eyesClosed ? (
        <path d="M56.5 67.5 Q62 72.5 67.5 67.5 M82.5 67.5 Q88 72.5 93.5 67.5" fill="none" stroke={ink} strokeWidth="2.5" />
      ) : smilingEyes ? (
        <path d="M56.5 70 Q62 63 67.5 70 M82.5 70 Q88 63 93.5 70" fill="none" stroke={ink} strokeWidth="2.6" />
      ) : (
        <g className="ty-blink" style={{ transformOrigin: "75px 68px" }}>
          {expression === "wink" ? <path d="M56.5 69 Q62 63.5 67.5 69" fill="none" stroke={ink} strokeWidth="2.5" /> : eye(62)}
          {eye(88)}
        </g>
      )}
      {expression === "surprised" && !eyesClosed ? (
        <ellipse cx="75" cy="77.5" rx="3.2" ry="4" fill={lip} />
      ) : expression === "happy" && !eyesClosed ? (
        <path d="M69 74.5 Q75 84 81 74.5 Q75 77 69 74.5 Z" fill={lip} stroke={lip} strokeWidth="1.4" strokeLinejoin="round" />
      ) : expression === "focused" && !eyesClosed ? (
        <path d="M71 77 H79" stroke={lip} strokeWidth="2.1" />
      ) : (
        <path d="M70 75 Q75 79.6 80 75" fill="none" stroke={lip} strokeWidth="2.1" />
      )}
    </g>
  );
}

/**
 * 兩季共用的身體：肚子 → 頸部配件 → 頭 → 帽子/頭部配件疊放，手腳與道具在最前。
 * outfit 有值＝冬季針織帽圍；null＝夏季，只戴輕便配件。
 */
function Body({
  skin, outfit, top, tilt, tailSide, accessory, actionKey, expression, state, eyesClosed, backView, seed,
}: {
  skin: Skin;
  outfit: Outfit | null;
  /** 成員色系：夏季背心與草帽帽帶 */
  top: Outfit;
  tilt: number;
  tailSide: 1 | -1;
  accessory: string;
  actionKey: TangyuanActionKey;
  expression: string;
  state: TangyuanState;
  eyesClosed: boolean;
  backView: boolean;
  seed: number;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const headGrad = `ty-head-${uid}`;
  const bellyGrad = `ty-belly-${uid}`;
  const motion = MOTIONS[actionKey];
  const [handL, handR] = HANDS[actionKey];
  const feet = (
    <>
      <Foot x={58} rot={9} cls="ty-leg-l" skin={skin} />
      <Foot x={92} rot={-9} cls="ty-leg-r" skin={skin} />
    </>
  );
  const arms = (
    <>
      <Arm from={SHOULDER_L} to={handL} cls={motion.left} skin={skin} />
      <Arm from={SHOULDER_R} to={handR} cls={motion.right} skin={skin} />
    </>
  );
  const neck = outfit
    ? <KnitScarf outfit={outfit} tailSide={tailSide} back={backView} />
    : accessory === "scarf" && <LightScarf />;
  // 背面是正面的左右相反：帽子歪向、圍巾垂尾和側邊飾品一起換邊
  return (
    <g transform={backView ? "translate(150 0) scale(-1 1)" : undefined}>
      <defs>
        <radialGradient id={headGrad} cx="42%" cy="48%" r="66%">
          <stop offset="0%" stopColor={skin.head[0]} />
          <stop offset="58%" stopColor={skin.head[1]} />
          <stop offset="86%" stopColor={skin.head[2]} />
          <stop offset="100%" stopColor={skin.head[3]} />
        </radialGradient>
        <radialGradient id={bellyGrad} cx="42%" cy="44%" r="68%">
          <stop offset="0%" stopColor={skin.belly[0]} />
          <stop offset="55%" stopColor={skin.belly[1]} />
          <stop offset="85%" stopColor={skin.belly[2]} />
          <stop offset="100%" stopColor={skin.belly[3]} />
        </radialGradient>
      </defs>
      {backView && arms}
      <path d={BELLY_PATH} fill={`url(#${bellyGrad})`} stroke={skin.line} strokeWidth="1" />
      {!outfit && <SummerTop top={top} />}
      {backView && (
        <path d="M58 122 Q75 129 92 122" fill="none" stroke={skin.line} strokeWidth="1.6" strokeLinecap="round" opacity="0.7" />
      )}
      {!backView && neck}
      {/* 下巴落在圍巾或肚子上的陰影 */}
      <ellipse cx="75" cy="87" rx="34" ry="7" fill={outfit ? outfit.rib : skin.line} opacity="0.3" />
      <path d={HEAD_PATH} fill={`url(#${headGrad})`} stroke={skin.line} strokeWidth="0.9" />
      {/* 背面：圍巾繞過後頸，蓋住頭的下緣 */}
      {backView && neck}
      {!backView && <Face expression={expression} state={state} eyesClosed={eyesClosed} skin={skin} />}
      {outfit ? (
        <>
          <KnitHat outfit={outfit} tilt={tilt} back={backView} />
          {backView
            ? <BackAccessory kind={accessory} tilt={tilt} winter />
            : <WinterAccessory kind={accessory} tilt={tilt} />}
        </>
      ) : (
        <>
          {STRAW_HAT_WITH.has(accessory) && <StrawHat top={top} tilt={tilt} back={backView} />}
          {backView
            ? <BackAccessory kind={accessory} tilt={0} winter={false} />
            : <SummerAccessory kind={accessory} />}
        </>
      )}
      {!backView && (
        <>
          {feet}
          <Prop action={actionKey} seed={seed} cold={!outfit} />
          {arms}
        </>
      )}
    </g>
  );
}

/** 背面看得到的配件：別在側邊的飾品仍露出一角，眼鏡被帽子遮住，領帶、領結只剩繫帶 */
function BackAccessory({ kind, tilt, winter }: { kind: string; tilt: number; winter: boolean }) {
  switch (kind) {
    case "headphones":
      return winter ? <WinterAccessory kind={kind} tilt={tilt} /> : <SummerAccessory kind={kind} />;
    case "bow":
    case "flower":
    case "star":
    case "clip":
      return (
        <g transform="translate(8 0)">
          {winter ? <WinterAccessory kind={kind} tilt={tilt} /> : <SummerAccessory kind={kind} />}
        </g>
      );
    case "tie":
    case "bowtie":
      return winter ? null : (
        <path d="M47 89 Q75 101 103 89" fill="none" stroke={kind === "tie" ? "#1d4ed8" : "#7c5cbf"} strokeWidth="4" strokeLinecap="round" />
      );
    case "cap":
      return winter ? null : (
        <g>
          <path d="M33 60 C31 36 50 24 75 24 C100 24 119 36 117 60 Q75 80 33 60 Z" fill="#2f7d5b" />
          <ellipse cx="57" cy="38" rx="11" ry="7" fill="rgba(255,255,255,0.28)" transform="rotate(-22 57 38)" />
          <path d="M75 24 V68 M75 24 C58 32 52 46 52 64 M75 24 C92 32 98 46 98 64" fill="none" stroke="#1f5c40" strokeWidth="2" strokeLinecap="round" opacity="0.55" />
          <path d="M34 58 Q75 78 116 58" fill="none" stroke="#1f5c40" strokeWidth="4" strokeLinecap="round" />
          <circle cx="75" cy="24" r="4.2" fill="#1f5c40" />
        </g>
      );
    case "bandana":
      return (
        <g transform={`rotate(${tilt} 75 56)`}>
          {winter
            ? <path d={BACK_CUFF} fill="#e0524d" opacity="0.92" />
            : <path d="M32 52 Q75 72 118 52 L118 60 Q75 81 32 60 Z" fill="#e0524d" opacity="0.94" />}
          <g transform={winter ? "translate(0 5)" : undefined}>
            <g fill="#fff" opacity="0.9">
              <circle cx="48" cy="63" r="2.6" />
              <circle cx="102" cy="63" r="2.6" />
            </g>
            <path d="M75 67 L63 82 L71 82 Z M75 67 L87 82 L79 82 Z" fill="#c74340" />
            <ellipse cx="75" cy="67.5" rx="5" ry="4.4" fill="#d94a45" />
          </g>
        </g>
      );
    default:
      return null;
  }
}

/** 冬季帽圍之外的額外小裝飾；cap/scarf/none 即基本針織帽圍，不再疊加 */
function WinterAccessory({ kind, tilt }: { kind: string; tilt: number }) {
  switch (kind) {
    case "glasses":
      return (
        <g fill="none" stroke="#6b4a33" strokeWidth="2.2" transform="translate(0 -4)">
          <circle cx="62" cy="72" r="10.5" />
          <circle cx="88" cy="72" r="10.5" />
          <path d="M72.5 70 Q75 66.5 77.5 70" />
          <path d="M51.5 70 L36 67 M98.5 70 L114 67" />
        </g>
      );
    case "headphones":
      return (
        <g>
          <path d="M29 68 A46 43 0 0 1 121 68" fill="none" stroke="#4a4038" strokeWidth="6" strokeLinecap="round" />
          <rect x="21" y="59" width="14" height="24" rx="7" fill="#e0524d" />
          <rect x="115" y="59" width="14" height="24" rx="7" fill="#e0524d" />
        </g>
      );
    case "bow":
      return (
        <g><ellipse cx="104" cy="58" rx="12" ry="5.5" fill="rgba(90,60,35,0.18)" transform="rotate(18 104 58)" /><g transform="translate(102 51) rotate(18)">
          <path d="M0 0 L-14 -8 L-14 8 Z" fill="#e0524d" />
          <path d="M0 0 L14 -8 L14 8 Z" fill="#e0524d" />
          <circle cx="0" cy="0" r="4.6" fill="#b91c1c" /><circle cx="-1.4" cy="-1.4" r="1.5" fill="rgba(255,255,255,0.65)" /></g>
        </g>
      );
    case "flower":
      return (
        <g><ellipse cx="105" cy="59" rx="11" ry="5.5" fill="rgba(90,60,35,0.16)" /><g transform="translate(103 52)">
          {[0, 72, 144, 216, 288].map((deg) => (
            <ellipse key={deg} cx="0" cy="-7" rx="5" ry="7" fill="#f9a8d4" transform={`rotate(${deg})`} />
          ))}
          <circle cx="0" cy="0" r="4" fill="#facc15" /><circle cx="-1.2" cy="-1.2" r="1.4" fill="rgba(255,255,255,0.7)" /></g>
        </g>
      );
    case "star":
      return (
        <path
          d="M103 40 L106 48 L114.5 48.5 L108 53.5 L110.2 62 L103 57 L95.8 62 L98 53.5 L91.5 48.5 L100 48 Z"
          fill="#facc15"
          stroke="#d97706"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      );
    case "clip":
      return (
        <g>
          <rect x="90" y="47" width="20" height="5.5" rx="2.75" fill="#0f766e" transform="rotate(24 100 50)" />
          <circle cx="95" cy="52" r="3.2" fill="#fff" stroke="#d6c9a8" />
          <circle cx="102.5" cy="55.5" r="3.2" fill="#fff" stroke="#d6c9a8" />
          <circle cx="110" cy="59" r="3.2" fill="#fff" stroke="#d6c9a8" />
        </g>
      );
    case "bowtie":
      return (
        <g transform="translate(75 101)">
          <path d="M0 0 L-13 -7 L-13 7 Z" fill="#7c5cbf" />
          <path d="M0 0 L13 -7 L13 7 Z" fill="#7c5cbf" />
          <circle cx="0" cy="0" r="4" fill="#5b3ea8" />
        </g>
      );
    case "tie":
      return (
        <g>
          <path d="M69.5 96 L80.5 96 L77.5 103 L72.5 103 Z" fill="#1d4ed8" />
          <path d="M72.5 103 L77.5 103 L79.5 118 L75 122.5 L70.5 118 Z" fill="#2563eb" />
        </g>
      );
    case "bandana":
      return (
        <g transform={`rotate(${tilt} 75 56)`}>
          <path d={WINTER_CUFF} fill="#e0524d" opacity="0.92" />
          <g fill="#fff" opacity="0.9">
            <circle cx="50" cy="47.5" r="2.6" />
            <circle cx="75" cy="41" r="2.6" />
            <circle cx="100" cy="47.5" r="2.6" />
          </g>
        </g>
      );
    default:
      return null;
  }
}

/** 頭上沒有其他配件的人，夏天戴草帽（鴨舌帽、耳機、髮飾、頭巾照舊） */
const STRAW_HAT_WITH = new Set(["glasses", "scarf", "bowtie", "tie", "none"]);

/** 夏季草帽：帽帶用成員顏色；背面帽簷往下彎，緞帶垂在後方 */
function StrawHat({ top, tilt, back }: { top: Outfit; tilt: number; back: boolean }) {
  const line = "#b98d45";
  return (
    <g transform={`rotate(${tilt} 75 56)`}>
      {back ? (
        <>
          <path d="M34 62 Q75 88 116 62 Q75 94 34 62 Z" fill="rgba(140,95,55,0.25)" />
          <path d="M40 54 C40 29 55 18 75 18 C95 18 110 29 110 54 Q75 76 40 54 Z" fill="#f0d592" stroke={line} strokeWidth="1" />
          <path d="M44 42 Q75 58 106 42 M49 32 Q75 44 101 32" fill="none" stroke={line} strokeWidth="1.1" opacity="0.5" />
          <path d="M40 46 Q75 68 110 46 L110 55 Q75 78 40 55 Z" fill={top.hat} />
          <path d="M24 55 Q75 75 126 55 Q129 61 121 65 Q75 87 29 65 Q21 61 24 55 Z" fill="#f4dfa6" stroke={line} strokeWidth="1" />
          <path d="M27 59.5 Q75 80 123 59.5" fill="none" stroke={line} strokeWidth="1.1" opacity="0.5" />
          <path d="M71 63 L64 87 L71 84 L75 89 L76 64 Z M76 64 L80 86 L86 81 L90 84 L80 62 Z" fill={top.hatDeep} />
          <ellipse cx="76" cy="62.5" rx="6.5" ry="4.2" fill={top.hat} stroke={top.hatDeep} strokeWidth="0.9" />
        </>
      ) : (
        <>
          <path d="M38 63 Q75 44 112 63 Q75 54 38 63 Z" fill="rgba(140,95,55,0.28)" />
          <path d="M43 52 C43 28 57 17 75 17 C93 17 107 28 107 52 Q75 36 43 52 Z" fill="#f0d592" stroke={line} strokeWidth="1" />
          <path d="M50 31 Q75 21 100 31 M46 39 Q75 26 104 39" fill="none" stroke={line} strokeWidth="1.1" opacity="0.5" />
          <path d="M43 44 Q75 28 107 44 L107.5 53 Q75 37 42.5 53 Z" fill={top.hat} />
          <path d="M23 57 Q75 27 127 57 Q130 63 122 64 Q75 41 28 64 Q20 63 23 57 Z" fill="#f4dfa6" stroke={line} strokeWidth="1" />
          <path d="M27 60 Q75 33 123 60" fill="none" stroke={line} strokeWidth="1.1" opacity="0.5" />
          <ellipse cx="60" cy="27" rx="9" ry="5" fill="rgba(255,255,255,0.4)" transform="rotate(-24 60 27)" />
        </>
      )}
    </g>
  );
}

/** 夏季條紋背心：成員顏色，貼著肚子輪廓 */
function SummerTop({ top }: { top: Outfit }) {
  const clip = `ty-top-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  return (
    <g clipPath={`url(#${clip})`}>
      <defs><clipPath id={clip}><path d={BELLY_PATH} /></clipPath></defs>
      <path d="M30 82 H120 V114 Q75 126 30 114 Z" fill={top.hat} />
      <path d="M34 99 Q75 111 116 99 M34 107 Q75 119 116 107" fill="none" stroke="#fffaf0" strokeWidth="3.2" opacity="0.88" />
      <path d="M30 114 Q75 126 120 114" fill="none" stroke={top.hatDeep} strokeWidth="1.8" opacity="0.6" />
      <path d="M52 92 Q46 102 48 116" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" opacity="0.16" />
    </g>
  );
}

/** 夏季輕領巾：薄薄一圈、側邊小結，壓在下巴下，不包住臉。 */
function LightScarf() {
  return (
    <g>
      <path d="M44 93 Q75 110 106 93 L105 97 Q75 113 45 97 Z" fill="rgba(90,60,35,0.16)" />
      <path d="M98 97 L111 106 L104 109 L103 115 L95 101 Z" fill="#c74340" />
      <path d="M42 84 Q75 101 108 84 Q111 89 108 94 Q75 110 42 94 Q39 89 42 84 Z" fill="#e0524d" />
      <path d="M43 91 Q75 107 107 91" fill="none" stroke="#fff1d6" strokeWidth="1.8" strokeLinecap="round" opacity="0.85" />
      <ellipse cx="98" cy="97.5" rx="4.6" ry="4" fill="#d94a45" />
    </g>
  );
}

/** 夏季輕便配件：鴨舌帽與小飾品，貼合頭型不懸空；輕領巾由 LightScarf 畫在頭部下層。 */
function SummerAccessory({ kind }: { kind: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const capGrad = `ty-cap-${uid}`;
  switch (kind) {
    case "cap":
      return (
        <g transform="translate(-11.25 -5) scale(1.15 1)">
          <defs>
            <linearGradient id={capGrad} x1="0" y1="0" x2="1" y2="0.8">
              <stop offset="0%" stopColor="#4aa87c" />
              <stop offset="45%" stopColor="#2f7d5b" />
              <stop offset="100%" stopColor="#1f5c40" />
            </linearGradient>
          </defs>
          {/* 帽簷在額頭的投影 */}
          <path d="M40 58 Q75 50 110 58 L108 66 Q75 59 42 66 Z" fill="rgba(90,60,35,0.20)" />
          <path d="M42 53 C45 35 59 25 75 25 C91 25 105 35 108 53 Z" fill={`url(#${capGrad})`} />
          <ellipse cx="60" cy="36" rx="10" ry="7" fill="rgba(255,255,255,0.35)" transform="rotate(-20 60 36)" />
          <path d="M75 25 C67 33 63 42 62 52 M75 25 C83 33 87 42 88 52" fill="none" stroke="#1f5c40" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
          <path d="M37 52 Q75 41 113 52 Q121 54 117 59 Q113 63 103 60 Q75 52 47 60 Q37 63 33 59 Q29 54 37 52 Z" fill="#256b4d" />
          <path d="M40 53.5 Q75 43.5 110 53.5" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="75" cy="24" r="4.2" fill="#1f5c40" />
          <circle cx="73.6" cy="22.6" r="1.5" fill="rgba(255,255,255,0.7)" />
        </g>
      );
    case "glasses":
      return (
        <g fill="none" stroke="#5b4636" strokeWidth="2.2" transform="translate(0 -4)">
          <circle cx="62" cy="72" r="10.5" />
          <circle cx="88" cy="72" r="10.5" />
          <path d="M72.5 70 Q75 66.5 77.5 70" />
          <path d="M51.5 70 L36 67 M98.5 70 L114 67" />
        </g>
      );
    case "headphones":
      return (
        <g>
          <path d="M29 68 A46 43 0 0 1 121 68" fill="none" stroke="#4a4038" strokeWidth="6" strokeLinecap="round" />
          <path d="M33 54 A46 43 0 0 1 88 27" fill="none" stroke="rgba(255,255,255,0.35)" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="23" y="61" width="14" height="25" rx="7" fill="rgba(90,60,35,0.18)" />
          <rect x="117" y="61" width="14" height="25" rx="7" fill="rgba(90,60,35,0.18)" />
          <rect x="21" y="59" width="14" height="25" rx="7" fill="#e0524d" />
          <rect x="115" y="59" width="14" height="25" rx="7" fill="#c74340" />
          <rect x="25" y="64" width="6" height="15" rx="3" fill="#ffb3ab" opacity="0.8" />
          <rect x="119" y="64" width="6" height="15" rx="3" fill="#ffb3ab" opacity="0.55" />
        </g>
      );
    case "bow":
      return (
        <g>
          <ellipse cx="106" cy="47" rx="13" ry="6" fill="rgba(90,60,35,0.18)" transform="rotate(18 106 47)" />
          <g transform="translate(104 40) rotate(18)">
            <path d="M0 0 L-14 -8 L-14 8 Z" fill="#f07a72" />
            <path d="M0 0 L14 -8 L14 8 Z" fill="#d94a45" />
            <path d="M-12 -5 L-3 -1 M12 -5 L3 -1" stroke="rgba(255,255,255,0.5)" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="0" cy="0" r="4.6" fill="#b91c1c" />
            <circle cx="-1.4" cy="-1.4" r="1.5" fill="rgba(255,255,255,0.65)" />
          </g>
        </g>
      );
    case "flower":
      return (
        <g>
          <ellipse cx="107" cy="48" rx="11" ry="5.5" fill="rgba(90,60,35,0.16)" />
          <g transform="translate(105 41)">
            {[0, 72, 144, 216, 288].map((deg) => (
              <ellipse key={deg} cx="0" cy="-7" rx="5" ry="7" fill="#f9a8d4" transform={`rotate(${deg})`} />
            ))}
            {[0, 72, 144, 216, 288].map((deg) => (
              <ellipse key={deg} cx="-1.2" cy="-8.5" rx="2" ry="3.4" fill="rgba(255,255,255,0.55)" transform={`rotate(${deg})`} />
            ))}
            <circle cx="0" cy="0" r="4" fill="#facc15" />
            <circle cx="-1.2" cy="-1.2" r="1.4" fill="rgba(255,255,255,0.7)" />
          </g>
        </g>
      );
    case "star":
      return (
        <g>
          <path
            d="M107 31 L110 39 L118.5 39.5 L112 44.5 L114.2 53 L107 48 L99.8 53 L102 44.5 L95.5 39.5 L104 39 Z"
            fill="rgba(90,60,35,0.18)" strokeLinejoin="round"
          />
          <path
            d="M105 28 L108 36 L116.5 36.5 L110 41.5 L112.2 50 L105 45 L97.8 50 L100 41.5 L93.5 36.5 L102 36 Z"
            fill="#facc15" stroke="#d97706" strokeWidth="1.6" strokeLinejoin="round"
          />
          <path d="M102 33 L105 28.5 L107 34" fill="none" stroke="rgba(255,255,255,0.65)" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
    case "clip":
      return (
        <g>
          <rect x="95" y="38.5" width="20" height="5.5" rx="2.75" fill="rgba(90,60,35,0.16)" transform="rotate(24 105 41)" />
          <rect x="93" y="36" width="20" height="5.5" rx="2.75" fill="#0f766e" transform="rotate(24 103 39)" />
          <circle cx="98" cy="41" r="3.2" fill="#fff" stroke="#d6c9a8" />
          <circle cx="105.5" cy="44.5" r="3.2" fill="#fff" stroke="#d6c9a8" />
          <circle cx="113" cy="48" r="3.2" fill="#fff" stroke="#d6c9a8" />
          <circle cx="97" cy="40" r="1.1" fill="rgba(255,255,255,0.9)" />
          <circle cx="104.5" cy="43.5" r="1.1" fill="rgba(255,255,255,0.9)" />
          <circle cx="112" cy="47" r="1.1" fill="rgba(255,255,255,0.9)" />
        </g>
      );
    case "bowtie":
      return (
        <g>
          <ellipse cx="75" cy="108" rx="13" ry="4.5" fill="rgba(90,60,35,0.16)" />
          <g transform="translate(75 101)">
            <path d="M0 0 L-13 -7 L-13 7 Z" fill="#9278cf" />
            <path d="M0 0 L13 -7 L13 7 Z" fill="#6d4fb5" />
            <circle cx="0" cy="0" r="4" fill="#5b3ea8" />
            <circle cx="-1.2" cy="-1.2" r="1.3" fill="rgba(255,255,255,0.6)" />
          </g>
        </g>
      );
    case "tie":
      return (
        <g>
          <path d="M71.5 98 L82.5 98 L79.5 105 L74.5 105 Z" fill="rgba(90,60,35,0.16)" />
          <path d="M69.5 96 L80.5 96 L77.5 103 L72.5 103 Z" fill="#1d4ed8" />
          <path d="M72.5 103 L77.5 103 L79.5 118 L75 122.5 L70.5 118 Z" fill="#2563eb" />
          <path d="M74 104 L75.5 117" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      );
    case "bandana":
      return (
        <g>
          <path d="M37 53 Q75 45 113 53 L112 60 Q75 52 38 60 Z" fill="rgba(90,60,35,0.18)" />
          <path d="M35 47 Q75 38 115 47 L115 55 Q75 46 35 55 Z" fill="#e0524d" opacity="0.94" />
          <path d="M38 48.5 Q75 40 112 48.5" fill="none" stroke="rgba(255,255,255,0.45)" strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="54" cy="47.5" r="2.8" fill="#fff" opacity="0.9" />
          <circle cx="75" cy="45" r="2.8" fill="#fff" opacity="0.9" />
          <circle cx="96" cy="47.5" r="2.8" fill="#fff" opacity="0.9" />
        </g>
      );
    default:
      return null;
  }
}

export function Tangyuan({
  color,
  accessory,
  state = "idle",
  size = 72,
  label,
  seed,
  character,
  backView = false,
  eyesClosed,
  forceAction,
  season: seasonProp,
}: {
  color: string;
  accessory: string;
  /** 舊資料相容欄位：造形已無頭髮，不再影響外觀 */
  style: "short" | "long";
  state?: TangyuanState;
  size?: number;
  label?: string;
  /** 人員 id：決定預設睜眼待命動作 */
  seed?: number;
  character?: TangyuanCharacter;
  /** 背影（窗邊看風景）：藏臉與道具，保留目前季節造形與裝扮 */
  backView?: boolean;
  /**
   * 強制閉眼/睜眼：打盹（座位偶爾打盹或打盹區活動）true、走動途中 false。
   * 未指定時只有實際呈現打盹動作才閉眼；「想睡」表情或打盹設定
   * 本身不會讓靜態圖永久閉眼。
   */
  eyesClosed?: boolean;
  /**
   * 強制呈現的動作：座位輪替的當下動作、休息目的地活動用。
   * 未指定時，值日/下一位與設定為打盹者一律呈現睜眼動作，不永久打盹。
   */
  forceAction?: TangyuanActionKey;
  /** 覆寫全系統季節（設定頁同時預覽夏季/冬季時使用）；未指定時讀取 context */
  season?: TangyuanSeason;
}) {
  const contextSeason = useTangyuanSeason();
  const season = seasonProp ?? contextSeason;
  const configured = configuredActionKey(seed, accessory, character);
  const actionKey =
    forceAction ??
    (state === "duty" || state === "next" || configured === "nap"
      ? awakeActionKey(seed, accessory, character)
      : configured);
  const expression = character?.expression ?? "smile";
  // 實際打盹才閉眼；強制睜眼（走動中、值日）連想睡表情也睜開
  const closedEyes = eyesClosed ?? actionKey === "nap";
  const faceExpression = closedEyes ? "sleepy" : expression === "sleepy" ? "smile" : expression;
  const speedFactor = character?.speed === "slow" ? 1.65 : character?.speed === "fast" ? 0.55 : 1;
  const stateDur = state === "duty" ? 1.3 : state === "next" ? 2.1 : 2.7;
  // 打盹呼吸起伏放慢，配合閉眼與 Zzz（值日聚光也不加快呼吸）
  const baseDur = actionKey === "nap" ? Math.max(stateDur, 3.2) : stateDur;
  const delay = `-${(((seed ?? 1) * 37) % 100) / 40}s`;
  const isSummer = season === "summer";
  // 每隻毛帽歪戴角度與圍巾垂尾左右略有不同，同參考圖的個體差異
  const hatTilt = -(5 + ((seed ?? 1) % 4)); // 同向歪戴 5–8°，同新年卡
  const tailSide: 1 | -1 = (seed ?? 1) % 2 === 0 ? -1 : 1;
  return (
    <svg
      width={size}
      height={Math.round((size * 140) / 150)}
      viewBox="0 0 150 140"
      role="img"
      aria-label={label ? `${label}（${isSummer ? "夏季造形" : "冬季造形"}，${TANGYUAN_ACTIONS.find((a) => a.key === actionKey)?.label ?? "揮手"}）` : "湯圓角色"}
      data-tangyuan-action={actionKey}
      data-tangyuan-season={season}
      data-eyes-closed={backView ? undefined : closedEyes ? "true" : "false"}
      className={`ty-char ty-char-${state} shrink-0`}
      style={{
        overflow: "visible",
        ["--delay" as string]: delay,
        ["--dur" as string]: `${(baseDur * speedFactor).toFixed(2)}s`,
      }}
    >
      {/* 接觸陰影：多層柔邊，讓身體坐落在地面上（兩季共用） */}
      <g fill="rgba(120,85,45,1)">
        <ellipse cx="75" cy="131.5" rx="48" ry="6.5" opacity="0.10" />
        <ellipse cx="75" cy="130.5" rx="40" ry="5.2" opacity="0.14" />
        <ellipse cx="75" cy="129.5" rx="30" ry="3.8" opacity="0.16" />
      </g>
      <g className={MOTIONS[actionKey].body} style={{ transformOrigin: "75px 122px" }}>
        <Body
          skin={isSummer ? summerSkin(color, seed) : WINTER_SKIN}
          outfit={isSummer ? null : outfitColors(color)}
          top={outfitColors(color)}
          tilt={hatTilt}
          tailSide={tailSide}
          accessory={accessory}
          actionKey={actionKey}
          expression={faceExpression}
          state={state}
          eyesClosed={closedEyes}
          backView={backView}
          seed={seed ?? 1}
        />
        {state === "duty" && (
          <g className="ty-sparkle" fill="#f2b63c">
            <path d="M13 62 l2.2 5.5 5.5 2.2 -5.5 2.2 -2.2 5.5 -2.2 -5.5 -5.5 -2.2 5.5 -2.2 Z" />
            <path d="M133 44 l1.8 4.4 4.4 1.8 -4.4 1.8 -1.8 4.4 -1.8 -4.4 -4.4 -1.8 4.4 -1.8 Z" />
          </g>
        )}
        {state === "next" && (
          <g transform="translate(19 30)">
            <circle cx="0" cy="0" r="11" fill="#fff" stroke="#2f7d5b" strokeWidth="3" />
            <path d="M0 0 L0 -6.5 M0 0 L4.5 3" stroke="#2b2620" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M-7 -10 L-11 -15 M7 -10 L11 -15" stroke="#2f7d5b" strokeWidth="3" strokeLinecap="round" />
          </g>
        )}
      </g>
    </svg>
  );
}
