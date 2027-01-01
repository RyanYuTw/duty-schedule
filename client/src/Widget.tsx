import { useQuery } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import { WindowScene } from "./decor";
import { Tangyuan, TangyuanSeasonProvider } from "./tangyuan";
import { WidgetFrame, useWidgetSize } from "./widget-kit";

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function Widget() {
  const today = localToday();
  const state = useQuery({
    queryKey: ["widget-state", today],
    queryFn: () => api.getState({ today, month: today.slice(0, 7) }),
  });
  return (
    <TangyuanSeasonProvider season={state.data?.settings.effectiveOutfitSeason ?? "winter"}>
      <WidgetFrame>
        <WidgetContent data={state.data} />
      </WidgetFrame>
    </TangyuanSeasonProvider>
  );
}

/** 需放在 WidgetFrame 內，useWidgetSize 才讀得到實際尺寸 */
function WidgetContent({ data }: { data: ApiResponse<typeof api, "getState"> | undefined }) {
  const size = useWidgetSize();
  const member = data?.members.find((m) => m.id === data.todayInfo.memberId);
  const next = data?.members.find((m) => m.id === data.todayInfo.nextMemberId);
  const hero = member ?? next;
  const small = size === "small" || size === "watch" || size === "watch_round";
  const framed = size !== "watch" && size !== "watch_round";
  const tangyuanSize = size === "large" ? 150 : size === "medium" ? 50 : 44;

  return (
    <div
      className={`flex h-full w-full flex-col items-center text-center ${framed ? "overflow-hidden rounded-[var(--widget-inner-radius)] border-4 border-[var(--wood)] bg-[var(--paper)]" : `justify-center gap-1 py-3 ${size === "watch_round" ? "px-1" : "px-4"}`}`}
      style={{ color: "var(--text)" }}
    >
      {!data ? (
        <p className="m-auto" style={{ color: "var(--dim)" }}>湯圓集合中…</p>
      ) : hero ? (
        <>
          {/* 手錶以外的尺寸：湯圓坐在窗台上，下方是奶白紙面 */}
          <div className={framed ? "relative flex min-h-0 w-full flex-1 flex-col items-center justify-end px-2 pt-1" : "contents"}>
            {framed && <WindowScene />}
            <span
              className={`text-xs font-bold ${framed ? "relative mb-auto max-w-full truncate rounded-full bg-[var(--paper)] px-2.5 py-0.5" : ""}`}
              style={{ color: member ? "var(--danger)" : "var(--dim)" }}
            >
              {member ? "今日值日" : small ? "今日非輪值" : `今日非輪值日${data.todayInfo.reason ? `（${data.todayInfo.reason}）` : ""}`}
            </span>
            <div className={framed ? "relative -mb-1" : "contents"}>
              <Tangyuan
                color={hero.color}
                accessory={hero.accessory}
                style={hero.style}
                state={member ? "duty" : "next"}
                size={tangyuanSize}
                label={hero.displayName}
                seed={hero.id}
                character={hero.character}
              />
            </div>
          </div>
          {framed && <div aria-hidden className="wood-sill w-full shrink-0" style={{ height: size === "large" ? 14 : 8 }} />}
          <div className={framed ? `flex w-full shrink-0 flex-col items-center px-3 ${size === "large" ? "gap-1 py-5" : "pt-0.5 pb-1"}` : "contents"}>
            <span className={`${small ? `max-w-full truncate ${framed || !member ? "text-base" : "text-lg"}` : "text-2xl"} font-black leading-tight`}>
              {member ? hero.displayName : `下一位：${hero.displayName}`}
            </span>
            <span className="text-xs" style={{ color: "var(--dim)" }}>
              {member
                ? size !== "small" && size !== "watch" && size !== "watch_round"
                  ? next ? `下一位：${next.displayName}` : ""
                  : ""
                : data.todayInfo.nextDate
                  ? `${data.todayInfo.nextDate.slice(5).replace("-", "/")} 值日`
                  : ""}
            </span>
          </div>
        </>
      ) : (
        <p className="m-auto" style={{ color: "var(--dim)" }}>尚無輪值人員</p>
      )}
    </div>
  );
}
