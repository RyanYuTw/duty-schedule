// 湯圓場景的房間背景，比照 2027 新年插畫：全景木窗與夕陽山景、梅花、長木桌、
// 層架與睡貓、沙發、編織地毯。純靜態 SVG（viewBox 1000×820，與場景同比例），
// 座標除以 10（x）或 8.2（y）即為 breaks.tsx 休息點與座位使用的百分比。
// 白天固定是夕陽色調，太陽依台北時間橫移；入夜後疊上夜色、星星與月亮。

// 夏季：白天藍天海灣、傍晚才轉夕陽，梅花換成綠葉黃花，室內改為清爽的夏日擺設。
import { useTangyuanSeason } from "./tangyuan";

const WOOD = "#d9a870";
const WOOD_LIGHT = "#ebc594";
const WOOD_DEEP = "#b57f4a";
const WOOD_LINE = "#9a6a3c";

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** 夜色濃度：05:00–06:30 漸亮、17:30–19:00 漸暗 */
function nightAmount(hours: number): number {
  return hours < 12 ? 1 - clamp01((hours - 5) / 1.5) : clamp01((hours - 17.5) / 1.5);
}

/** 夏季的晚霞濃度：只在清晨與傍晚出現，白天是藍天 */
function summerGlow(hours: number): number {
  return hours < 12 ? 1 - clamp01((hours - 6) / 1.5) : clamp01((hours - 16.5) / 1.2);
}

/** 季節花：冬季梅花、夏季黃花 */
export function Blossom({ x, y, r = 9, color = "#ec8f8a" }: { x: number; y: number; r?: number; color?: string }) {
  if (useTangyuanSeason() === "summer") {
    return (
      <g transform={`translate(${x} ${y})`}>
        {[0, 72, 144, 216, 288].map((deg) => (
          <path key={deg} d={`M0 0 Q${r * 0.85} ${-r * 0.5} ${r * 0.12} ${-r * 1.08} Q${-r * 0.7} ${-r * 0.7} 0 0 Z`} fill="#ffdc7c" stroke="#e3a83f" strokeWidth="0.6" transform={`rotate(${deg})`} />
        ))}
        <circle r={r * 0.27} fill="#ee8f45" />
      </g>
    );
  }
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((deg) => (
        <circle key={deg} cx="0" cy={-r * 0.58} r={r * 0.52} fill={color} stroke="#d9716f" strokeWidth="0.6" transform={`rotate(${deg})`} />
      ))}
      <circle r={r * 0.34} fill="#d85f62" />
      <circle r={r * 0.15} fill="#ffe2a8" />
    </g>
  );
}

function Leaves({ points, color, size = 7 }: { points: ReadonlyArray<readonly [number, number, number]>; color: string; size?: number }) {
  return (
    <g fill={color}>
      {points.map(([x, y, deg]) => (
        <path key={`${x},${y}`} d={`M0 0 Q${size * 0.8} ${-size * 0.8} ${size * 2} 0 Q${size * 0.8} ${size * 0.8} 0 0 Z`} transform={`translate(${x} ${y}) rotate(${deg})`} />
      ))}
    </g>
  );
}

const STARS: ReadonlyArray<readonly [number, number, number]> = [
  [120, 40, 1.8], [178, 74, 1.3], [232, 32, 1.6], [290, 62, 1.2], [352, 36, 1.9], [410, 78, 1.3],
  [468, 30, 1.6], [520, 66, 1.3], [566, 38, 1.8], [606, 80, 1.2], [145, 98, 1.2], [442, 52, 1.1],
];

const VILLAGE: ReadonlyArray<readonly [number, number]> = [
  [262, 172], [284, 178], [304, 171], [330, 179], [352, 173], [378, 180], [402, 174], [430, 181], [456, 175],
];

/** WindowView 用到的漸層與裁切；同一頁只會有一扇窗，id 可固定 */
export function WindowDefs() {
  return (
    <defs>
      <clipPath id="room-window"><rect x="70" y="14" width="570" height="196" rx="4" /></clipPath>
      <linearGradient id="room-sunset" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#b4cbd6" /><stop offset="28%" stopColor="#f1cdbb" />
        <stop offset="52%" stopColor="#fbd0a6" /><stop offset="80%" stopColor="#fde8c4" />
      </linearGradient>
      <linearGradient id="room-night" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#14264a" /><stop offset="70%" stopColor="#3b4f7c" />
      </linearGradient>
      <linearGradient id="room-summer" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor="#7cc3e6" /><stop offset="45%" stopColor="#b5e0ef" /><stop offset="75%" stopColor="#e6f5ee" />
      </linearGradient>
      <radialGradient id="room-glow">
        <stop offset="0%" stopColor="#fff0b8" stopOpacity="0.95" /><stop offset="100%" stopColor="#ffd79a" stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

/** 夏季窗景：藍天積雲、海灣帆船、綠意島嶼與海邊小村 */
function SummerView({ hours }: { hours: number }) {
  const night = nightAmount(hours < 12 ? hours : hours - 0.9); // 夏天較晚天黑
  const glow = summerGlow(hours);
  const sunP = clamp01((hours - 5) / 14);
  const moonP = clamp01((((hours + 6) % 24) / 12));
  return (
    <g clipPath="url(#room-window)">
      <rect x="70" y="14" width="570" height="196" fill="url(#room-summer)" />
      {glow > 0 && <rect x="70" y="14" width="570" height="196" fill="url(#room-sunset)" opacity={glow} />}
      <circle cx={150 + sunP * 410} cy={120 - Math.sin(sunP * Math.PI) * 72} r="50" fill="url(#room-glow)" />
      <circle cx={150 + sunP * 410} cy={120 - Math.sin(sunP * Math.PI) * 72} r="14" fill="#fff6cf" />
      {/* 積雲 */}
      <g fill="#fff" opacity={0.92 - glow * 0.35}>
        <path d="M300 92 Q296 76 314 74 Q320 56 342 60 Q360 48 374 64 Q394 62 394 78 Q408 82 402 92 Z" />
        <path d="M500 74 Q498 62 512 62 Q518 48 536 54 Q552 46 560 60 Q576 62 572 74 Z" />
        <path d="M206 112 Q206 102 218 102 Q226 92 240 99 Q254 98 254 112 Z" opacity="0.8" />
      </g>
      {night > 0 && (
        <g opacity={night}>
          <rect x="70" y="14" width="570" height="196" fill="url(#room-night)" />
          {STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#fff" />)}
          <path d="M6 -13 A14 14 0 1 0 6 13 A11 11 0 1 1 6 -13 Z" fill="#f7ead0" transform={`translate(${130 + moonP * 440} ${92 - Math.sin(moonP * Math.PI) * 44})`} />
        </g>
      )}
      {/* 遠島 → 海 → 海岸 */}
      <path d="M70 134 Q112 106 160 124 Q196 112 232 136 Z M452 136 Q500 96 560 116 Q606 102 640 112 V136 Z" fill="#8fbcae" />
      <rect x="70" y="134" width="570" height="76" fill="#6fbccb" />
      <rect x="70" y="134" width="570" height="13" fill="#a5dbe0" opacity="0.7" />
      {glow > 0 && <rect x="70" y="134" width="570" height="76" fill="#f3b48c" opacity={glow * 0.45 * (1 - night)} />}
      <path d="M250 152 H300 M330 146 H372 M420 156 H470 M300 164 H350 M200 160 H228 M500 150 H540" stroke="#eafafa" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
      {/* 避開正中央的湯圓（小工具、預覽）與輪值場景的向日葵 */}
      {[[466, 151, 1], [286, 144, 0.65]].map(([x = 0, y = 0, k = 1]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
          <path d="M0 -26 V0 L-14 -2 Z" fill="#fff" /><path d="M2 -22 V-1 L13 -3 Z" fill="#f4a48e" />
          <path d="M-14 1 H14 L9 7 H-9 Z" fill="#a8704a" />
        </g>
      ))}
      <path d="M70 186 Q150 158 236 178 Q330 194 430 186 Q540 158 640 168 V210 H70 Z" fill="#f3dfb2" />
      <path d="M70 190 Q150 166 232 184 Q330 200 440 193 Q540 168 640 176 V210 H70 Z" fill="#82b488" />
      {[[470, 178], [494, 172], [520, 168], [546, 166]].map(([x = 0, y = 0], i) => (
        <g key={x}>
          <rect x={x - 7} y={y} width="14" height="10" fill="#fffaf0" />
          <path d={`M${x - 10} ${y} L${x} ${y - 8} L${x + 10} ${y} Z`} fill={i % 2 ? "#5f9fb8" : "#e58a6c"} />
        </g>
      ))}
      <path d="M70 202 Q200 186 330 200 Q480 210 640 192 V210 H70 Z" fill="#5f9a6e" />
      {/* 椰子樹 */}
      {[[170, 204, 1], [600, 202, 1.1]].map(([x = 0, y = 0, k = 1]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
          <path d="M0 4 Q-2 -28 9 -56" stroke="#a37a52" strokeWidth="4.5" fill="none" strokeLinecap="round" />
          <g fill="#4f9467">
            {[-165, -130, -75, -35, 5, 35].map((deg) => <path key={deg} d="M0 0 Q16 -11 33 3 Q16 0 0 0 Z" transform={`translate(9 -56) rotate(${deg})`} />)}
          </g>
          <circle cx="7" cy="-52" r="3" fill="#8a5f3c" /><circle cx="12" cy="-52" r="3" fill="#8a5f3c" />
        </g>
      ))}
      {night > 0 && (
        <g opacity={night}>
          <path d="M70 134 Q112 106 160 124 Q196 112 232 134 H452 Q500 96 560 116 Q606 102 640 112 V210 H70 Z" fill="#14284a" opacity="0.6" />
          {[470, 494, 520, 546].map((x, i) => <rect key={x} x={x - 2} y={[181, 175, 171, 169][i]} width="4" height="4" fill="#ffd98a" />)}
        </g>
      )}
    </g>
  );
}

export function WindowView({ hours }: { hours: number }) {
  const season = useTangyuanSeason();
  return season === "summer" ? <SummerView hours={hours} /> : <WinterView hours={hours} />;
}

function WinterView({ hours }: { hours: number }) {
  const night = nightAmount(hours);
  const sunP = clamp01((hours - 5) / 14);
  const sunX = 150 + sunP * 410;
  const sunY = 128 - Math.sin(sunP * Math.PI) * 46;
  const moonP = ((hours + 6) % 24) / 12;
  return (
    <g clipPath="url(#room-window)">
      <rect x="70" y="14" width="570" height="196" fill="url(#room-sunset)" />
      <circle cx={sunX} cy={sunY} r="58" fill="url(#room-glow)" />
      <circle cx={sunX} cy={sunY} r="15" fill="#fff1c4" />
      {/* 晚霞 */}
      <g fill="#f6b9a4" opacity="0.6">
        <path d="M70 62 Q150 44 240 58 Q190 68 70 74 Z" />
        <path d="M330 40 Q430 24 560 38 Q470 52 330 48 Z" />
        <path d="M420 84 Q520 70 640 80 V92 Q520 88 420 84 Z" />
      </g>
      <g fill="#fff0dc" opacity="0.7">
        <path d="M200 88 Q270 76 350 86 Q280 94 200 88 Z" />
        <path d="M490 58 Q560 48 640 56 V62 Q560 64 490 58 Z" />
      </g>
      {/* 夜空疊在晚霞上、山的後面 */}
      {night > 0 && (
        <g opacity={night}>
          <rect x="70" y="14" width="570" height="196" fill="url(#room-night)" />
          {STARS.map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#fff" />)}
          <path d="M6 -13 A14 14 0 1 0 6 13 A11 11 0 1 1 6 -13 Z" fill="#f7ead0" transform={`translate(${130 + clamp01(moonP) * 440} ${92 - Math.sin(clamp01(moonP) * Math.PI) * 44})`} />
        </g>
      )}
      {/* 遠山 → 霧 → 湖 → 近山 */}
      <path d="M70 128 Q120 96 168 116 Q214 90 262 118 Q320 104 356 122 Q420 88 470 108 Q520 78 566 100 Q606 86 640 98 V210 H70 Z" fill="#a9b6c6" />
      <path d="M70 146 Q130 122 190 138 Q250 120 312 142 Q400 132 452 136 Q520 108 580 126 Q612 118 640 124 V210 H70 Z" fill="#8a9fae" />
      <path d="M70 150 Q220 136 360 150 Q500 138 640 146 V168 H70 Z" fill="#fbe3cf" opacity="0.6" />
      <ellipse cx="368" cy="162" rx="120" ry="9" fill="#f9dcc4" />
      <path d="M70 168 Q140 142 226 168 Q320 176 420 172 Q520 144 640 158 V210 H70 Z" fill="#7f9a86" />
      <g>
        {VILLAGE.map(([x, y], i) => (
          <g key={x}>
            <rect x={x - 6} y={y} width="12" height="8" fill="#f5dfc6" />
            <path d={`M${x - 9} ${y} L${x} ${y - 7} L${x + 9} ${y} Z`} fill={i % 2 ? "#b9796a" : "#8d8297"} />
          </g>
        ))}
      </g>
      <path d="M70 190 Q180 174 300 190 Q440 198 640 180 V210 H70 Z" fill="#66856c" />
      {/* 松樹 */}
      {[[176, 196, 1], [520, 198, 1.15], [596, 200, 0.85]].map(([x = 0, y = 0, k = 1]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
          <path d="M0 6 Q-3 -18 2 -44" stroke="#79583e" strokeWidth="4" fill="none" />
          <g fill="#4f7358">
            <ellipse cx="2" cy="-46" rx="15" ry="6" /><ellipse cx="-12" cy="-32" rx="18" ry="6.5" />
            <ellipse cx="15" cy="-24" rx="19" ry="6.5" /><ellipse cx="-9" cy="-12" rx="22" ry="7" />
          </g>
        </g>
      ))}
      {/* 入夜後山景一起變暗，村落亮燈 */}
      {night > 0 && (
        <g opacity={night}>
          <path d="M70 128 Q120 96 168 116 Q214 90 262 118 Q320 104 356 122 Q420 88 470 108 Q520 78 566 100 Q606 86 640 98 V210 H70 Z" fill="#14284a" opacity="0.62" />
          {VILLAGE.map(([x, y]) => <rect key={x} x={x - 2} y={y + 2} width="4" height="4" fill="#ffd98a" />)}
        </g>
      )}
    </g>
  );
}

const BRANCH_LEAVES: ReadonlyArray<readonly [number, number, number]> = [
  [100, 98, 60], [108, 97, -70], [134, 86, 70], [140, 82, -100], [160, 66, 20], [164, 62, -140], [176, 52, 80], [172, 36, -160],
  [172, 30, 10], [196, 38, -90], [200, 36, 50], [212, 32, -70], [226, 29, 60], [236, 26, -20], [170, 80, 70], [196, 76, -60], [208, 73, 60], [222, 68, 0], [240, 42, 70], [254, 40, 0],
];

/** 伸進窗前的花枝：冬季梅枝、夏季綠葉黃花 */
export function PlumBranch() {
  const summer = useTangyuanSeason() === "summer";
  return (
    <g>
      <g fill="none" stroke="#7d5540" strokeLinecap="round">
        <path d="M84 104 Q140 84 176 52 Q196 34 236 26" strokeWidth="5" />
        <path d="M146 78 Q186 82 222 68 M176 52 Q178 34 170 22 M206 36 Q232 44 254 40" strokeWidth="3" />
      </g>
      {summer && <Leaves color="#7bac70" size={11} points={BRANCH_LEAVES} />}
      <Blossom x={118} y={90} r={12} />
      <Blossom x={150} y={70} r={13} />
      <Blossom x={184} y={80} r={10} />
      <Blossom x={182} y={46} r={11} />
      <Blossom x={222} y={66} r={9} />
      <Blossom x={170} y={23} r={8} />
      <Blossom x={238} y={26} r={8} />
      <g fill={summer ? "#f0b04c" : "#e27f7d"}>
        <circle cx="204" cy="34" r="4" /><circle cx="256" cy="40" r="4" /><circle cx="136" cy="92" r="4" /><circle cx="204" cy="76" r="3.6" />
      </g>
    </g>
  );
}

function WallClock({ hours }: { hours: number }) {
  return (
    <g transform="translate(700 58)">
      <circle r="30" fill={WOOD} stroke={WOOD_LINE} strokeWidth="1.5" />
      <circle r="23.5" fill="#fffaf0" />
      <g stroke="#b99a78" strokeWidth="2" strokeLinecap="round">
        {[0, 90, 180, 270].map((deg) => <path key={deg} d="M0 -20 V-17.5" transform={`rotate(${deg})`} />)}
      </g>
      <path d="M0 0 V-11" stroke="#5f4634" strokeWidth="3.4" strokeLinecap="round" transform={`rotate(${hours * 30})`} />
      <path d="M0 0 V-16.5" stroke="#c9694c" strokeWidth="2.4" strokeLinecap="round" transform={`rotate(${(hours % 1) * 360})`} />
      <circle r="2.4" fill="#5f4634" />
    </g>
  );
}

/** 右牆層架：盆栽、睡貓、書、掛飾 */
function Shelf() {
  const summer = useTangyuanSeason() === "summer";
  return (
    <g>
      <rect x="846" y="10" width="68" height="84" rx="2" fill="#fffaf0" stroke={WOOD} strokeWidth="5" />
      <path d="M880 80 Q876 54 884 30 M880 62 Q866 54 862 42 M881 52 Q894 46 898 34" fill="none" stroke="#93a982" strokeWidth="2" />
      <Blossom x={884} y={30} r={7} color="#f3b4a6" /><Blossom x={862} y={42} r={6} color="#f3b4a6" /><Blossom x={898} y={35} r={6} color="#f3b4a6" />
      <rect x="748" y="122" width="238" height="10" rx="3" fill={WOOD_LIGHT} stroke={WOOD_LINE} strokeWidth="1" />
      <path d="M752 132 H982" stroke="rgba(120,80,45,0.25)" strokeWidth="4" />
      {/* 盆栽與書 */}
      <rect x="760" y="110" width="58" height="6" rx="2" fill="#a9b79a" /><rect x="764" y="116" width="52" height="6" rx="2" fill="#d99a86" />
      <path d="M774 88 H804 L800 110 H778 Z" fill="#efe6d8" stroke="#cdb99c" />
      <Leaves color="#7f9f6c" size={9} points={[[788, 88, -90], [786, 90, -130], [790, 90, -50], [784, 90, -165], [794, 90, -15], [788, 84, -110], [790, 84, -70]]} />
      {/* 睡貓 */}
      <g fill="#fdf6ea" stroke="#dcc3a0" strokeWidth="1">
        <path d="M852 122 Q850 98 884 97 Q924 95 930 122 Z" />
        <path d="M838 106 L841 91 L851 98 Q858 96 864 98 L873 91 L876 106 Q876 122 857 122 Q838 122 838 106 Z" />
        <path d="M928 121 Q944 121 938 111" fill="none" stroke="#f3e4cc" strokeWidth="6" strokeLinecap="round" />
      </g>
      <path d="M846 109 q3.5 3 7 0 M861 109 q3.5 3 7 0 M855 114 q2 1.8 4 0" fill="none" stroke="#6b4a33" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="845" cy="114" rx="3.4" ry="2" fill="#f4a795" opacity="0.7" /><ellipse cx="869" cy="114" rx="3.4" ry="2" fill="#f4a795" opacity="0.7" />
      {/* 提籃 */}
      <path d="M948 98 H980 L976 122 H952 Z" fill="#d6ab74" stroke={WOOD_LINE} strokeWidth="1" />
      <path d="M949 106 H979 M951 114 H977" stroke={WOOD_LINE} strokeWidth="1" opacity="0.6" />
      <path d="M956 98 L953 80 M964 98 L966 76 M972 98 L977 84" stroke="#f0dcbc" strokeWidth="5" strokeLinecap="round" />
      {/* 掛飾 */}
      <path d="M752 138 Q866 186 982 138" fill="none" stroke="#9a7450" strokeWidth="2.4" />
      <Leaves color="#6f8f68" size={7} points={[[770, 146, 120], [778, 149, 60], [820, 159, 110], [828, 160, 50], [902, 160, 120], [910, 159, 60], [956, 149, 110], [964, 146, 50]]} />
      <g fill={summer ? "#7fc0c6" : "#dd6f5c"}><circle cx="798" cy="166" r="8" /><circle cx="934" cy="166" r="8" /></g>
      <Blossom x={848} y={168} r={9} />
      <circle cx="884" cy="174" r="9.5" fill="#eba45c" stroke="#c97a38" strokeWidth="1.6" />
      <path d="M884 166 V182 M876 174 H892 M878.5 168.5 L889.5 179.5 M889.5 168.5 L878.5 179.5" stroke="#fbe0b4" strokeWidth="1.2" />
    </g>
  );
}

/** 冬季桌面：梅花、熱茶與麻糬、檯燈 */
function WinterTableware() {
  return (
    <g>
      {/* 梅花花瓶（x≈400） */}
      <g fill="none" stroke="#7d5540" strokeWidth="2.2" strokeLinecap="round">
        <path d="M402 216 Q398 186 384 164 M403 216 Q406 184 422 158 M404 214 Q416 194 434 186" />
      </g>
      <path d="M393 208 H413 Q411 218 419 228 Q424 250 403 251 Q382 250 387 228 Q395 218 393 208 Z" fill="#d8e5e2" opacity="0.92" stroke="#a9bfbb" strokeWidth="1" />
      <Blossom x={384} y={164} r={8} /><Blossom x={393} y={184} r={7} /><Blossom x={422} y={159} r={8} /><Blossom x={412} y={178} r={7} /><Blossom x={434} y={186} r={7} />
      {/* 茶壺與麻糬（x≈600） */}
      <g className="ty-steam" style={{ ["--dur" as string]: "3.2s" }} fill="none" stroke="#fff6e6" strokeWidth="3" strokeLinecap="round">
        <path d="M556 206 q-5 -7 0 -13 q5 -6 0 -12" />
      </g>
      <path d="M562 232 Q548 228 552 212 M610 222 Q628 218 622 238 Q618 246 608 242" fill="none" stroke="#f2e2c8" strokeWidth="6" strokeLinecap="round" />
      <ellipse cx="586" cy="233" rx="27" ry="19" fill="#fbf0dc" stroke="#d9c3a0" strokeWidth="1" />
      <path d="M572 216 Q586 206 600 216 Z" fill="#f2e2c8" stroke="#d9c3a0" strokeWidth="1" /><circle cx="586" cy="208" r="3.6" fill="#d99a86" />
      <Blossom x={586} y={234} r={7} color="#f3b4a6" />
      <ellipse cx="646" cy="249" rx="23" ry="5" fill="#c99a6a" />
      <g fill="#fffaf2" stroke="#e3cfb2" strokeWidth="1"><ellipse cx="636" cy="242" rx="9" ry="7" /><ellipse cx="655" cy="242" rx="9" ry="7" /><ellipse cx="646" cy="235" rx="9" ry="7" /></g>
      <circle cx="646" cy="229.5" r="2.6" fill="#d85f62" />
      {/* 檯燈與書（x≈795） */}
      <rect x="766" y="238" width="60" height="9" rx="2" fill="#9db295" /><rect x="770" y="229" width="52" height="9" rx="2" fill="#d99a86" />
      <path d="M796 229 V194 Q796 182 808 182" fill="none" stroke="#c99645" strokeWidth="4" strokeLinecap="round" />
      <ellipse cx="814" cy="212" rx="40" ry="26" fill="#ffe9ae" opacity="0.35" />
      <path d="M790 202 Q792 176 814 176 Q836 176 838 202 Z" fill="#e0b25c" stroke="#b98a3c" strokeWidth="1" />
      <ellipse cx="814" cy="202" rx="24" ry="4.5" fill="#fff3cb" />
    </g>
  );
}

/** 夏季桌面：向日葵、檸檬水與西瓜、電風扇 */
function SummerTableware() {
  return (
    <g>
      {/* 向日葵花瓶（x≈400） */}
      <path d="M402 216 Q396 190 386 172 M404 216 Q408 186 424 166" fill="none" stroke="#6f9a5f" strokeWidth="3" strokeLinecap="round" />
      <Leaves color="#7bac70" size={8} points={[[396, 198, 200], [411, 192, -10]]} />
      {[[385, 166, 1], [425, 160, 1.1]].map(([x = 0, y = 0, k = 1]) => (
        <g key={x} transform={`translate(${x} ${y}) scale(${k})`}>
          {Array.from({ length: 12 }, (_, i) => <ellipse key={i} cx="0" cy="-13" rx="4" ry="7.5" fill={i % 2 ? "#f7c544" : "#fbd768"} transform={`rotate(${i * 30})`} />)}
          <circle r="8.5" fill="#8a5a36" /><circle r="5" fill="#a87446" />
        </g>
      ))}
      <path d="M392 208 H414 Q412 218 420 228 Q425 250 403 251 Q381 250 386 228 Q394 218 392 208 Z" fill="#bfe0df" opacity="0.94" stroke="#86b6b8" strokeWidth="1" />
      {/* 檸檬水壺與西瓜（x≈600） */}
      <path d="M604 204 Q624 204 620 224 Q618 236 606 236" fill="none" stroke="#a7cdd0" strokeWidth="5" strokeLinecap="round" />
      <path d="M564 194 H606 L602 247 Q585 252 568 247 Z" fill="#f2fbfb" opacity="0.9" />
      <path d="M565.5 210 H604.6 L602 246 Q585 251 568 246 Z" fill="#fbe08a" />
      <g fill="#fdf0b0" stroke="#e9b93a" strokeWidth="1.6"><circle cx="578" cy="224" r="7" /><circle cx="593" cy="235" r="7" /></g>
      <rect x="584" y="211" width="10" height="9" rx="2" fill="#fff" opacity="0.7" transform="rotate(12 589 215)" />
      <path d="M564 194 H606 L602 247 Q585 252 568 247 Z" fill="none" stroke="#8fb9bd" strokeWidth="1.4" />
      <ellipse cx="652" cy="249" rx="30" ry="5" fill="#fffaf0" stroke="#d9c3a0" strokeWidth="1" />
      {[[640, 0], [662, 6]].map(([x = 0, rot = 0]) => (
        <g key={x} transform={`translate(${x} 246) rotate(${rot})`}>
          <path d="M-15 0 L0 -25 L15 0 Q0 6 -15 0 Z" fill="#ee6f66" />
          <path d="M-15 0 Q0 6 15 0 L16.5 2.5 Q0 9.5 -16.5 2.5 Z" fill="#6aa968" />
          <path d="M-4 -6 v2.6 M4 -6 v2.6 M0 -13 v2.6" stroke="#5b3428" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ))}
      {/* 電風扇（x≈800） */}
      <rect x="776" y="240" width="48" height="8" rx="4" fill="#8fc3c4" stroke="#6ba3a6" strokeWidth="1" />
      <path d="M800 242 V222" stroke="#8fc3c4" strokeWidth="7" strokeLinecap="round" />
      <circle cx="800" cy="192" r="33" fill="#f6fcfb" opacity="0.85" />
      <g transform="translate(800 192)">
        <g className="room-fan" fill="#a9d6d4">
          {[0, 120, 240].map((deg) => <path key={deg} d="M0 0 Q-16 -12 -8 -27 Q10 -30 10 -14 Q8 -4 0 0 Z" transform={`rotate(${deg})`} />)}
        </g>
      </g>
      <g fill="none" stroke="#6ba3a6">
        <circle cx="800" cy="192" r="33" strokeWidth="3" /><circle cx="800" cy="192" r="21" strokeWidth="1" opacity="0.6" />
        <path d="M800 160 V224 M768 192 H832 M777 169 L823 215 M823 169 L777 215" strokeWidth="1" opacity="0.6" />
      </g>
      <circle cx="800" cy="192" r="6" fill="#f0b04c" />
    </g>
  );
}

/** 窗下長木桌；桌面小物放在上排座位之間的空隙 */
function LongTable() {
  const summer = useTangyuanSeason() === "summer";
  return (
    <g>
      <ellipse cx="500" cy="376" rx="440" ry="10" fill="rgba(120,80,45,0.10)" />
      <g fill={WOOD_DEEP}>
        {[92, 490, 888].map((x) => <rect key={x} x={x} y="272" width="20" height="102" rx="4" />)}
      </g>
      <rect x="78" y="266" width="844" height="20" rx="4" fill={WOOD_DEEP} />
      <rect x="62" y="246" width="876" height="24" rx="9" fill="url(#room-wood)" stroke={WOOD_LINE} strokeWidth="1" />
      <path d="M84 254 H420 M470 260 H760 M800 253 H916" stroke={WOOD_LINE} strokeWidth="1.2" opacity="0.3" strokeLinecap="round" />
      {/* 桌曆（x≈205） */}
      <path d="M176 250 L184 200 H230 L238 250 Z" fill={WOOD} />
      <rect x="180" y="198" width="50" height="46" rx="2" fill="#fffaf0" stroke="#d9c3a0" strokeWidth="1" />
      <rect x="185" y="206" width="14" height="5" fill="#e27f7d" />
      <path d="M185 217 H225 M185 225 H225 M185 233 H225 M195 214 V239 M205 214 V239 M215 214 V239" stroke="#e3cfae" strokeWidth="1" />
      {summer ? <SummerTableware /> : <WinterTableware />}
    </g>
  );
}

/** 打盹用沙發（座面中心約 38%, 62%） */
function Sofa() {
  const summer = useTangyuanSeason() === "summer";
  return (
    <g>
      <ellipse cx="380" cy="556" rx="122" ry="10" fill="rgba(120,80,45,0.18)" />
      <g fill={WOOD_DEEP}><rect x="282" y="544" width="12" height="13" rx="3" /><rect x="466" y="544" width="12" height="13" rx="3" /></g>
      <path d="M286 520 V462 Q286 432 318 432 H442 Q474 432 474 462 V520 Z" fill="url(#room-sofa)" stroke="#d3b48c" strokeWidth="1.2" />
      <path d="M380 438 V508" stroke="#d3b48c" strokeWidth="1.4" opacity="0.6" />
      {/* 披毯與抱枕 */}
      {summer ? (
        <>
          <rect x="302" y="460" width="46" height="44" rx="10" fill="#8cc5c9" transform="rotate(-10 325 482)" />
          <path d="M311 466 L316 504 M324 463 L329 502 M337 461 L342 499" stroke="#f4fbfa" strokeWidth="4" opacity="0.8" />
          <rect x="414" y="462" width="42" height="42" rx="10" fill="#fbdc86" transform="rotate(9 435 483)" />
          <Blossom x={435} y={484} r={11} />
        </>
      ) : (
        <>
          <path d="M404 431 H446 Q452 431 452 438 V500 H398 V438 Q398 431 404 431 Z" fill="#f6e6cf" />
          <path d="M408 431 V500 M420 431 V500 M442 431 V500 M398 448 H452 M398 462 H452 M398 486 H452" stroke="#dd8d76" strokeWidth="2.4" opacity="0.6" />
          <rect x="302" y="462" width="44" height="42" rx="10" fill="#a9bb98" transform="rotate(-10 324 483)" />
        </>
      )}
      <path d="M284 508 Q380 496 476 508 V546 H284 Z" fill="#f0dcc0" stroke="#d3b48c" strokeWidth="1.2" />
      <path d="M284 526 H476" stroke="#d3b48c" strokeWidth="1.3" opacity="0.8" />
      {[264, 462].map((x) => (
        <rect key={x} x={x} y="478" width="34" height="70" rx="16" fill="#f3e1c8" stroke="#d3b48c" strokeWidth="1.2" />
      ))}
    </g>
  );
}

/** 橢圓編織地毯：同心色圈 */
function BraidedRug({ cx, cy, rx, ry, rings }: { cx: number; cy: number; rx: number; ry: number; rings: number }) {
  const colors = useTangyuanSeason() === "summer"
    ? ["#cfe3d6", "#fbf5e4", "#8fc4c2", "#f6e7bd"]
    : ["#e9c9a8", "#f6e6d0", "#dd9b85", "#f3dcc0"];
  return (
    <g>
      <ellipse cx={cx} cy={cy + 4} rx={rx + 2} ry={ry + 2} fill="rgba(120,80,45,0.16)" />
      {Array.from({ length: rings }, (_, i) => {
        const k = 1 - i / rings;
        return <ellipse key={i} cx={cx} cy={cy} rx={rx * k} ry={ry * k} fill={colors[i % 4]} stroke="#c9a27c" strokeWidth="0.8" strokeDasharray="7 4" />;
      })}
    </g>
  );
}

/** 左側放咖啡機與飲水機的矮木櫃 */
function Cabinet() {
  return (
    <g>
      <ellipse cx="80" cy="566" rx="90" ry="8" fill="rgba(120,80,45,0.16)" />
      <rect x="4" y="514" width="150" height="50" rx="5" fill={WOOD_LIGHT} stroke={WOOD_LINE} strokeWidth="1" />
      <path d="M79 520 V560" stroke={WOOD_LINE} strokeWidth="1.2" opacity="0.5" />
      <rect x="0" y="507" width="158" height="11" rx="4" fill={WOOD} stroke={WOOD_LINE} strokeWidth="1" />
      <circle cx="70" cy="548" r="3" fill={WOOD_DEEP} /><circle cx="88" cy="548" r="3" fill={WOOD_DEEP} />
    </g>
  );
}

export function LivingRoom({ hours }: { hours: number }) {
  const summer = useTangyuanSeason() === "summer";
  return (
    <svg aria-hidden viewBox="0 0 1000 820" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 block h-full w-full">
      <WindowDefs />
      <defs>
        <linearGradient id="room-wall" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={summer ? "#f8f6e6" : "#fbeeda"} /><stop offset="100%" stopColor={summer ? "#e3eddc" : "#f3dcbf"} />
        </linearGradient>
        <linearGradient id="room-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#edcfa6" /><stop offset="100%" stopColor="#f6e2c4" />
        </linearGradient>
        <linearGradient id="room-wood" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={WOOD_LIGHT} /><stop offset="100%" stopColor={WOOD} />
        </linearGradient>
        <linearGradient id="room-sofa" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f8ead6" /><stop offset="100%" stopColor="#e9d0ae" />
        </linearGradient>
        <linearGradient id="room-curtain" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#fffaf0" /><stop offset="35%" stopColor={summer ? "#d9ecea" : "#f1e2cb"} />
          <stop offset="60%" stopColor="#fffaf0" /><stop offset="100%" stopColor={summer ? "#cfe5e3" : "#ecd9bd"} />
        </linearGradient>
      </defs>

      {/* 牆與木地板 */}
      <rect width="1000" height="300" fill="url(#room-wall)" />
      <rect y="292" width="1000" height="528" fill="url(#room-floor)" />
      <rect y="284" width="1000" height="10" fill="#fbf1e0" stroke="#dcc09a" strokeWidth="1" />
      <g stroke="#cfa877" strokeWidth="1.2" opacity="0.5">
        {[340, 392, 448, 508, 572, 640, 712, 788].map((y) => <path key={y} d={`M0 ${y} H1000`} />)}
        <path d="M180 294 V340 M620 294 V340 M400 340 V392 M840 340 V392 M120 392 V448 M560 392 V448 M760 448 V508 M240 508 V572 M880 508 V572 M520 572 V640 M90 640 V712 M700 712 V788 M330 788 V820" />
      </g>

      {/* 木窗 */}
      <WindowView hours={hours} />
      <rect x="64" y="8" width="582" height="206" rx="6" fill="none" stroke={WOOD_LINE} strokeWidth="15" />
      <rect x="64" y="8" width="582" height="206" rx="6" fill="none" stroke={WOOD} strokeWidth="12.5" />
      <rect x="60" y="4" width="590" height="214" rx="8" fill="none" stroke={WOOD_LIGHT} strokeWidth="2.5" />
      <PlumBranch />
      {/* 夏季窗前的風鈴 */}
      {summer && (
        <g>
          <path d="M590 16 V34 M590 58 V74" stroke="#8a6547" strokeWidth="1.4" />
          <path d="M574 56 Q570 33 590 33 Q610 33 606 56 Z" fill="#dff3f4" opacity="0.92" stroke="#7fb3ba" strokeWidth="1.2" />
          <path d="M576 50 Q590 44 604 50" fill="none" stroke="#ee8f7c" strokeWidth="3" />
          <circle cx="590" cy="59" r="3" fill="#f0b04c" />
          <rect x="583" y="74" width="14" height="26" rx="2" fill="#fffaf0" stroke="#e0a092" strokeWidth="1" />
          <path d="M587 82 H593 M587 88 H593" stroke="#ee8f7c" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      )}
      <rect x="44" y="210" width="622" height="17" rx="5" fill="url(#room-wood)" stroke={WOOD_LINE} strokeWidth="1" />
      {/* 窗簾 */}
      <path d="M0 0 H112 Q104 84 52 142 Q66 186 72 244 H0 Z" fill="url(#room-curtain)" stroke="#dcc6a4" strokeWidth="1" />
      <path d="M26 0 Q34 90 24 140 M60 0 Q58 88 38 140 M88 0 Q80 84 46 140 M22 152 Q28 200 24 244 M40 152 Q50 200 50 244" fill="none" stroke="#dcc6a4" strokeWidth="1.5" opacity="0.7" />
      <path d="M0 138 Q28 148 56 138 L57 149 Q28 160 0 150 Z" fill="#e9c9a0" />

      <WallClock hours={hours} />
      <Shelf />
      <LongTable />
      <Cabinet />
      <Sofa />
      <BraidedRug cx={620} cy={534} rx={112} ry={34} rings={6} />
      <BraidedRug cx={500} cy={712} rx={452} ry={92} rings={9} />
    </svg>
  );
}

/** 沙發上打盹時蓋在身上的毯子（冬季毛毯、夏季薄被）（座標同湯圓 150×140） */
export function NapBlanket() {
  const summer = useTangyuanSeason() === "summer";
  return (
    <svg aria-hidden viewBox="0 0 150 140" className="absolute inset-0" style={{ overflow: "visible" }}>
      <path d="M30 101 Q52 92 76 98 Q102 92 122 102 Q132 118 130 137 Q104 143 74 139 Q44 143 20 137 Q20 116 30 101 Z" fill={summer ? "#bfe0dd" : "#e8a08c"} stroke={summer ? "#86b6b8" : "#cf7f6b"} strokeWidth="1" />
      <path d="M31 104 Q54 95 76 101 Q102 95 121 105" fill="none" stroke={summer ? "#f4fbfa" : "#f6c9b8"} strokeWidth="4" strokeLinecap="round" />
      <path d="M48 110 Q44 124 46 134 M78 110 Q80 124 76 134 M106 110 Q112 122 110 133" fill="none" stroke={summer ? "#f4fbfa" : "#cf7f6b"} strokeWidth="1.6" strokeLinecap="round" opacity="0.6" />
    </svg>
  );
}
