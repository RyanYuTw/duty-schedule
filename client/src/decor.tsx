// 各頁籤與小工具共用的新年插畫風裝飾：窗景、木窗台、梅花與線圈。
// 全部是 aria-hidden 且不接收指標事件，不影響點按與拖曳。
import type { ReactNode } from "react";
import { Blossom, PlumBranch, WindowDefs, WindowView } from "./livingRoom";
import { useTaipeiClock } from "./taipeiTime";

/** 填滿父層的窗外夕陽山景（父層需 relative） */
export function WindowScene({ branch = true }: { branch?: boolean }) {
  const { hours } = useTaipeiClock();
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg viewBox="70 14 570 196" preserveAspectRatio="xMidYMax slice" className="block h-full w-full">
        <WindowDefs />
        <WindowView hours={hours} />
      </svg>
      {branch && (
        <svg viewBox="76 10 190 104" className="absolute top-0 left-0 w-[38%] max-w-60">
          <PlumBranch />
        </svg>
      )}
    </div>
  );
}

/** 標題旁的小梅花 */
export function BlossomMark({ className = "" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="-12 -12 24 24" className={`pointer-events-none size-5 shrink-0 ${className}`}>
      <Blossom x={0} y={0} r={10} />
    </svg>
  );
}

/** 寬螢幕兩側留白處的梅花，寬度不超過留白，不會壓到內容 */
export function PageBlossoms() {
  const branch = <PlumBranch />;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 hidden overflow-hidden min-[900px]:block">
      <svg viewBox="76 10 190 104" className="absolute bottom-14 left-0 w-[calc((100vw-50rem)/2)] max-w-72 -scale-y-100 opacity-70">{branch}</svg>
      <svg viewBox="76 10 190 104" className="absolute right-0 bottom-14 w-[calc((100vw-50rem)/2)] max-w-72 -scale-100 opacity-70">{branch}</svg>
    </div>
  );
}

/** 桌曆上緣的線圈與右下框角的梅花 */
export function CalendarRings() {
  return (
    <div aria-hidden className="pointer-events-none">
      <div className="absolute inset-x-6 -top-3 flex justify-between">
        {Array.from({ length: 12 }, (_, i) => <span key={i} className="calendar-ring" />)}
      </div>
      <BlossomMark className="absolute -right-3.5 -bottom-3.5 size-9" />
      <BlossomMark className="absolute right-4 -bottom-3 size-6" />
    </div>
  );
}

/** 清潔流程告示板上緣的木夾，兩側各一朵梅花（父層需 relative） */
export function BoardClip() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-6 z-10 flex items-center justify-center gap-1">
      <BlossomMark className="size-6" />
      <span className="board-clip" />
      <BlossomMark className="size-6" />
    </div>
  );
}

/** 湯圓坐在窗台上的小舞台，用於彈出視窗內的造形預覽 */
export function SceneStage({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-hidden rounded-2xl border-[1.5px] border-[var(--wood)] ${className}`}>
      <div className="relative flex justify-center pt-4">
        <WindowScene />
        <div className="relative -mb-1.5">{children}</div>
      </div>
      <div aria-hidden className="wood-sill relative" style={{ height: 10 }} />
    </div>
  );
}
