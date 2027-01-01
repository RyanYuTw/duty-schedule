import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, useSpaceViewer } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();
import { Tangyuan, TangyuanSeasonProvider, useTangyuanSeason, ACCESSORIES, tangyuanActionLabel, awakeActionLabel, type TangyuanSeasonMode } from "./tangyuan";
import { TangyuanScene } from "./breaks";
import { BlossomMark, BoardClip, CalendarRings, PageBlossoms, SceneStage, WindowScene } from "./decor";
import { CalendarDays, Repeat, ScrollText, Settings, SprayCan, Sun, type LucideIcon } from "lucide-react";

const TAB_ICONS: Record<Tab, LucideIcon> = {
  today: Sun,
  calendar: CalendarDays,
  order: Repeat,
  flow: SprayCan,
  audit: ScrollText,
  settings: Settings,
};

/** 功能標題：與頁籤同一圖示、同列對齊 */
function FeatureTitle({ tab, children, className = "text-xl font-bold" }: { tab: Tab; children: ReactNode; className?: string }) {
  const Icon = TAB_ICONS[tab];
  return (
    <h2 className={`flex items-center gap-2 ${className}`}>
      <Icon aria-hidden size={22} strokeWidth={2.2} className="shrink-0 text-[var(--accent)]" />
      <span>{children}</span>
    </h2>
  );
}

type State = ApiResponse<typeof api, "getState">;
type Member = State["members"][number];
type DayInfo = State["monthDays"][number];
type Tab = "today" | "calendar" | "flow" | "order" | "audit" | "settings";

const WEEKDAYS = ["日", "一", "二", "三", "四", "五", "六"];
const ACTION_LABELS: Record<string, string> = {
  swap_members: "互換順序",
  swap_days: "互換值日",
  set_override: "指定值日",
  clear_override: "取消指定",
  create_member: "新增人員",
  update_member: "編輯人員",
  delete_member: "刪除人員",
  update_settings: "更新設定",
  add_holiday: "新增自訂假日",
  delete_holiday: "刪除自訂假日",
  add_workday: "標記照常上班/補班",
  delete_workday: "移除補班標記",
  sync_holidays: "假日同步",
  toggle_check: "清潔勾選（舊紀錄）",
  reorder_check_item: "調整清潔項目順序",
  create_check_item: "新增清潔項目",
  update_check_item: "編輯清潔項目",
  delete_check_item: "刪除清潔項目",
  update_outfit_season: "調整湯圓造形季節",
  create_account_mapping: "新增登入帳號對應",
  update_account_mapping: "編輯登入帳號對應",
  delete_account_mapping: "刪除登入帳號對應",
};
// 成員配色：冬季作帽子＋圍巾色、夏季作身體/裝扮色；9 位成員各一組，另備 3 組替換色
const COLOR_SWATCHES = ["#e3a008", "#4a90c4", "#4da167", "#e07b39", "#ef8fb0", "#9b7ec8", "#d94f70", "#3aa79c", "#c2452d", "#7a9e43", "#5b7fb8", "#b565a7"];

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function fmtZh(date: string): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const wd = new Date(y, m - 1, d).getDay();
  return `${y} 年 ${m} 月 ${d} 日（週${WEEKDAYS[wd] ?? ""}）`;
}
function fmtShort(date: string): string {
  const [, m = 1, d = 1] = date.split("-").map(Number);
  const [y = 1970] = date.split("-").map(Number);
  const wd = new Date(y, m - 1, d).getDay();
  return `${m}/${d}（週${WEEKDAYS[wd] ?? ""}）`;
}
function shiftMonth(month: string, delta: number): string {
  const [y = 2027, m = 1] = month.split("-").map(Number);
  const dt = new Date(y, m - 1 + delta, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  onConfirm: () => void;
}

export function App() {
  const queryClient = useQueryClient();
  const today = useMemo(localToday, []);
  const [tab, setTab] = useState<Tab>("today");
  const [month, setMonth] = useState(today.slice(0, 7));
  const [notice, setNotice] = useState("");
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [actorName, setActorName] = useState<string>(() => {
    try { return localStorage.getItem("duty-actor") ?? ""; } catch { return ""; }
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  // 我的強調偏好（本機記住、不寫操作紀錄）：auto=依登入帳號對應，命中不到用自選身分；
  // none=取消強調；數字=手動指定該人員
  const [highlightPref, setHighlightPref] = useState<string>(() => {
    try { return localStorage.getItem("duty-highlight") ?? "auto"; } catch { return "auto"; }
  });
  const [highlightPickerOpen, setHighlightPickerOpen] = useState(false);
  const spaceViewer = useSpaceViewer();
  const pendingRef = useRef<(() => void) | null>(null);
  const [dayDetail, setDayDetail] = useState<string | null>(null);
  const [memberForm, setMemberForm] = useState<{ member: Member | null } | null>(null);

  const state = useQuery({
    queryKey: ["state", today, month],
    queryFn: () => api.getState({ today, month }),
  });
  const data = state.data;
  const syncTriedRef = useRef(false);
  useEffect(() => {
    if (!data || syncTriedRef.current) return;
    if (data.holidaySync.stale && data.viewer.isOwner) {
      syncTriedRef.current = true;
      void api.syncHolidays({ force: false }).catch(() => undefined);
    }
  }, [data]);
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["state"] });
    void queryClient.invalidateQueries({ queryKey: ["audit"] });
  };
  const showError = (e: unknown) => setNotice(e instanceof Error ? e.message : "操作失敗，請再試一次");
  const mutationOpts = {
    onSuccess: () => { setNotice(""); invalidate(); },
    onError: showError,
  };

  const swapMembers = useMutation({ mutationFn: (v: { aId: number; bId: number }) => api.swapMembers({ ...v, actorName: actorName || undefined }), ...mutationOpts });
  const swapDays = useMutation({ mutationFn: (v: { dateA: string; dateB: string }) => api.swapDays({ ...v, actorName: actorName || undefined }), ...mutationOpts });
  const setOverride = useMutation({ mutationFn: (v: { date: string; memberId: number }) => api.setOverride({ ...v, actorName: actorName || undefined }), ...mutationOpts });
  const clearOverride = useMutation({ mutationFn: (v: { date: string }) => api.clearOverride({ ...v, actorName: actorName || undefined }), ...mutationOpts });
  const deleteMember = useMutation({ mutationFn: (v: { id: number }) => api.deleteMember({ ...v, actorName: actorName || undefined }), ...mutationOpts });

  const hasIdentity = data?.viewer.source === "platform" || actorName !== "";
  const withActor = (fn: () => void) => {
    if (hasIdentity) fn();
    else { pendingRef.current = fn; setPickerOpen(true); }
  };
  const pickActor = (name: string) => {
    setActorName(name);
    try { localStorage.setItem("duty-actor", name); } catch { /* ignore */ }
    setPickerOpen(false);
    const pending = pendingRef.current;
    pendingRef.current = null;
    // 等 actorName state 更新後再執行，確保 mutation 帶到身分
    if (pending) setTimeout(pending, 50);
  };

  const memberById = (id: number | null | undefined): Member | undefined =>
    id == null ? undefined : data?.members.find((m) => m.id === id);

  const askSwapMembers = (a: Member, b: Member) =>
    setConfirm({
      title: "互換輪值順序",
      body: `確定要互換 ${a.displayName} 與 ${b.displayName} 在輪值順序中的位置嗎？此變更會寫入操作紀錄。`,
      confirmLabel: "確定互換",
      onConfirm: () => withActor(() => swapMembers.mutate({ aId: a.id, bId: b.id })),
    });
  const askSwapDays = (dateA: string, dateB: string) => {
    const dayA = data?.monthDays.find((d) => d.date === dateA);
    const dayB = data?.monthDays.find((d) => d.date === dateB);
    const nameA = memberById(dayA?.memberId)?.displayName ?? "（未知）";
    const nameB = memberById(dayB?.memberId)?.displayName ?? "（未知）";
    setConfirm({
      title: "互換值日人員",
      body: `確定要互換 ${fmtShort(dateA)}（${nameA}）與 ${fmtShort(dateB)}（${nameB}）的值日人員嗎？此變更會寫入操作紀錄。`,
      confirmLabel: "確定互換",
      onConfirm: () => withActor(() => swapDays.mutate({ dateA, dateB })),
    });
  };

  // ---- 拖曳互換（滑鼠＋觸控拖把手）----
  const [drag, setDrag] = useState<{ source: string; label: string; x: number; y: number; over: string | null } | null>(null);
  const dragRef = useRef<{ source: string; label: string; started: boolean; startX: number; startY: number } | null>(null);
  const startDrag = (e: ReactPointerEvent, source: string, label: string, immediate: boolean) => {
    dragRef.current = { source, label, started: immediate, startX: e.clientX, startY: e.clientY };
    if (immediate) setDrag({ source, label, x: e.clientX, y: e.clientY, over: null });
  };
  useEffect(() => {
    // 監聽常駐：月曆格的滑鼠拖曳要移動 8px 才開始，按下當下只寫入 ref、不會重新渲染
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      if (!d.started) {
        if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 8) return;
        d.started = true;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-drop]") as HTMLElement | null;
      setDrag({ source: d.source, label: d.label, x: e.clientX, y: e.clientY, over: el?.dataset.drop ?? null });
    };
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d?.started) {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-drop]") as HTMLElement | null;
        const target = el?.dataset.drop;
        if (target && target !== d.source) handleDrop(d.source, target);
        // 拖曳結束後瀏覽器可能補送 click，避免誤開日期視窗
        const swallow = (ev: MouseEvent) => ev.stopPropagation();
        window.addEventListener("click", swallow, { capture: true, once: true });
        setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      }
      setDrag(null);
    };
    const onCancel = () => {
      dragRef.current = null;
      setDrag(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag != null, data, actorName]);

  const handleDrop = (source: string, target: string) => {
    if (!data) return;
    const [sKind, sVal] = source.split(":");
    const [tKind, tVal] = target.split(":");
    if (sKind === "member" && tKind === "member") {
      const a = memberById(Number(sVal));
      const b = memberById(Number(tVal));
      if (a && b) askSwapMembers(a, b);
    } else if (sKind === "day" && tKind === "day" && sVal && tVal) {
      askSwapDays(sVal, tVal);
    }
  };

  if (state.isPending) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <p className="px-4 py-16 text-center text-[var(--dim)]">湯圓們集合中…</p>
      </div>
    );
  }
  if (state.error || !data) {
    return (
      <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
        <SafeAreaTopScrim backgroundColor="var(--bg)" />
        <div className="px-4 py-16 text-center">
          <p className="text-[var(--danger)]">載入失敗</p>
          <button type="button" className="mt-4 rounded-full bg-[var(--accent)] px-5 py-2 text-[var(--on-accent)]" onClick={() => void state.refetch()}>
            重新載入
          </button>
        </div>
      </div>
    );
  }

  const todayMember = memberById(data.todayInfo.memberId);
  const nextMember = memberById(data.todayInfo.nextMemberId);
  const activeMembers = data.members.filter((m) => m.active);

  // 我的強調：手動指定優先；auto 時先依登入帳號對應，未命中用「我是誰」自選身分備援
  const manualHighlightId = /^\d+$/.test(highlightPref) ? Number(highlightPref) : null;
  const selfSelectedMember = actorName ? data.members.find((m) => m.name === actorName) : undefined;
  const highlightMember =
    highlightPref === "none"
      ? undefined
      : manualHighlightId != null
        ? memberById(manualHighlightId)
        : (memberById(data.highlight.memberId) ?? selfSelectedMember);
  const highlightId = highlightMember?.id ?? null;
  const highlightSource: "account" | "self_selected" | "manual" | "none" =
    !highlightMember
      ? "none"
      : manualHighlightId != null
        ? "manual"
        : data.highlight.memberId === highlightMember.id
          ? "account"
          : "self_selected";
  const highlightSourceLabel =
    highlightSource === "account" ? "登入帳號對應"
    : highlightSource === "self_selected" ? "自選身分"
    : highlightSource === "manual" ? "手動指定"
    : "";
  const pickHighlight = (pref: string) => {
    setHighlightPref(pref);
    try { localStorage.setItem("duty-highlight", pref); } catch { /* ignore */ }
    setHighlightPickerOpen(false);
  };

  // 身分列是次要控制：今日頁今日值日資訊在最上方，身分列排在其後；其他頁籤維持在最上方
  const identityRow = (
    <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
      <span className="text-[var(--dim)]">{fmtZh(today)}</span>
      <span className="mr-auto rounded-full bg-[var(--surface-alt)] px-3 py-1 text-xs font-bold">
        {data.settings.effectiveOutfitSeason === "summer" ? "夏季造形" : "冬季造形"}
        （{data.settings.outfitSeasonSource === "auto" ? `自動依 ${data.settings.outfitSeasonMonth} 月` : "手動指定"}）
      </span>
      <button
        type="button"
        onClick={() => setHighlightPickerOpen(true)}
        className={`rounded-full px-3 py-1 text-xs font-bold ${
          highlightMember
            ? "bg-[var(--highlight-bg)] text-[var(--highlight)] ring-1 ring-[var(--highlight)]"
            : "bg-[var(--surface-alt)]"
        }`}
        aria-label="切換我的強調人員"
      >
        {highlightMember
          ? `我的強調：${highlightMember.displayName}（${highlightSourceLabel}）`
          : "設定我的強調"}
      </button>
      {data.viewer.source === "platform" ? (
        <span className="rounded-full bg-[var(--surface-alt)] px-3 py-1 text-xs">
          操作者：{data.viewer.name}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => { pendingRef.current = null; setPickerOpen(true); }}
          className="rounded-full bg-[var(--surface-alt)] px-3 py-1 text-xs"
          aria-label="選擇操作者身分"
        >
          {actorName ? `我是：${selfSelectedMember?.displayName ?? actorName}（自選身分）` : "選擇我是誰"}
        </button>
      )}
    </div>
  );

  return (
    <TangyuanSeasonProvider season={data.settings.effectiveOutfitSeason}>
    <div className="isolate min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <PageBlossoms />
      <main className="mx-auto w-full max-w-3xl px-4 pb-40 pt-3">
        {tab !== "today" && identityRow}

        {notice && (
          <div role="alert" className="mb-3 flex items-center justify-between gap-2 rounded-2xl bg-[var(--danger)] px-4 py-2.5 text-sm text-white">
            <span>{notice}</span>
            <button type="button" aria-label="關閉提示" onClick={() => setNotice("")} className="px-2 font-bold">×</button>
          </div>
        )}

        {tab === "today" && (
          <TodayTab
            data={data}
            todayMember={todayMember}
            nextMember={nextMember}
            onGoFlow={() => setTab("flow")}
            onAssignToday={() => setDayDetail(today)}
            identityRow={identityRow}
            highlightId={highlightId}
          />
        )}
        {tab === "calendar" && (
          <CalendarTab
            data={data}
            month={month}
            today={today}
            memberById={memberById}
            dragOver={drag?.over ?? null}
            onMonth={setMonth}
            onDay={(date) => setDayDetail(date)}
            onSwapDays={askSwapDays}
            startDrag={startDrag}
            highlightId={highlightId}
            highlightName={highlightMember?.displayName ?? null}
            highlightSourceLabel={highlightSourceLabel}
          />
        )}
        {tab === "flow" && (
          <FlowTab
            data={data}
            actorName={actorName}
            withActor={withActor}
            onError={showError}
            invalidate={invalidate}
            askConfirm={setConfirm}
          />
        )}
        {tab === "order" && (
          <OrderTab
            data={data}
            todayMemberId={data.todayInfo.memberId}
            nextMemberId={data.todayInfo.nextMemberId}
            highlightId={highlightId}
            dragOver={drag?.over ?? null}
            startDrag={startDrag}
            onSwap={askSwapMembers}
            onAdd={() => setMemberForm({ member: null })}
            onEdit={(m) => setMemberForm({ member: m })}
            onDelete={(m) =>
              setConfirm({
                title: "刪除輪值人員",
                body: `確定要刪除 ${m.displayName}${m.nickname ? `（${m.name}）` : ""} 嗎？其指定覆寫會一併移除，歷史操作紀錄會保留姓名快照。此變更會寫入操作紀錄。`,
                confirmLabel: "確定刪除",
                onConfirm: () => withActor(() => deleteMember.mutate({ id: m.id })),
              })
            }
          />
        )}
        {tab === "audit" && <AuditTab members={data.members} />}
        {tab === "settings" && (
          <SettingsTab
            data={data}
            actorName={actorName}
            withActor={withActor}
            onPickActor={() => { pendingRef.current = null; setPickerOpen(true); }}
            onError={showError}
            invalidate={invalidate}
            askConfirm={setConfirm}
            present={spaceViewer?.present ?? []}
            highlightMember={highlightMember ?? null}
            highlightSourceLabel={highlightSourceLabel}
            onPickHighlight={() => setHighlightPickerOpen(true)}
          />
        )}
      </main>

      {/* 底部頁籤 */}
      <nav className="fixed inset-x-0 bottom-0 z-30 bg-[var(--paper)] pb-safe shadow-[0_-4px_14px_rgb(120_80_45/0.12)]" aria-label="主要頁籤">
        <div aria-hidden className="wood-sill" style={{ height: 8 }} />
        <div className="mx-auto grid max-w-3xl grid-cols-6">
          {([
            ["today", "今日"],
            ["calendar", "月曆"],
            ["order", "輪值順序"],
            ["flow", "清潔流程"],
            ["audit", "操作紀錄"],
            ["settings", "設定"],
          ] as Array<[Tab, string]>).map(([key, label]) => {
            const Icon = TAB_ICONS[key];
            return (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-current={tab === key ? "page" : undefined}
                className={`relative flex flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-xs whitespace-nowrap sm:flex-row sm:gap-1 sm:py-3 sm:text-sm ${tab === key ? "font-bold text-[var(--accent)]" : "text-[var(--dim)]"}`}
              >
                {tab === key && <BlossomMark className="absolute -top-[15px] left-1/2 size-[22px] -translate-x-1/2" />}
                <Icon aria-hidden size={18} strokeWidth={2.2} className="shrink-0 sm:size-4" />
                {label}
              </button>
            );
          })}
        </div>
      </nav>

      {/* 拖曳浮標 */}
      {drag && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--accent)] px-4 py-2 font-bold text-[var(--on-accent)] shadow-lg"
          style={{ left: drag.x, top: drag.y }}
        >
          {drag.label}
        </div>
      )}

      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)} zClass="z-50">
          <p className="text-sm leading-6"><KeepTogether text={confirm.body} names={memberLabels(data.members)} /></p>
          <div className="mt-5 flex gap-3">
            <button type="button" className="flex-1 rounded-full border border-[var(--wood)] py-2.5" onClick={() => setConfirm(null)}>
              取消
            </button>
            <button
              type="button"
              className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-bold text-[var(--on-accent)]"
              onClick={() => { const fn = confirm.onConfirm; setConfirm(null); fn(); }}
            >
              {confirm.confirmLabel}
            </button>
          </div>
        </Modal>
      )}

      {pickerOpen && (
        <Modal title="我是誰？" onClose={() => setPickerOpen(false)} zClass="z-50">
          <p className="text-sm leading-6 text-[var(--dim)]">
            操作前請先選擇你的身分，之後的變更會記錄在操作紀錄中。此為自選身分、非驗證身分。
          </p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {activeMembers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => pickActor(m.name)}
                className="flex flex-col items-center gap-1 rounded-2xl border border-[var(--wood)] bg-[var(--surface)] px-2 py-3"
                aria-label={`我是${m.displayName}`}
              >
                <Tangyuan color={m.color} accessory={m.accessory} style={m.style} size={52} label={m.displayName} seed={m.id} character={m.character} />
                <span className="max-w-full truncate text-sm font-medium">{m.displayName}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {highlightPickerOpen && (
        <Modal title="我的強調" onClose={() => setHighlightPickerOpen(false)} zClass="z-50">
          <p className="text-sm leading-6 text-[var(--dim)]">
            強調人員會在月曆值日格、場景座位與輪值順序以紫色外圈＋「我」徽章標示。
            自動模式依登入帳號對應，未對應時用「我是誰」自選身分。偏好只記在這台裝置，不寫操作紀錄。
          </p>
          <p className="mt-2 text-sm">
            目前：{highlightMember ? <><strong>{highlightMember.displayName}</strong>（{highlightSourceLabel}）</> : "未強調"}
          </p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => pickHighlight("auto")}
              aria-pressed={highlightPref === "auto"}
              className={`rounded-2xl border px-3 py-3 text-left ${highlightPref === "auto" ? "border-[var(--highlight)] bg-[var(--highlight-bg)]" : "border-[var(--wood)] bg-[var(--surface)]"}`}
            >
              <span className="block font-bold">自動</span>
              <span className="block text-xs text-[var(--dim)]">依登入帳號對應／自選身分</span>
            </button>
            <button
              type="button"
              onClick={() => pickHighlight("none")}
              aria-pressed={highlightPref === "none"}
              className={`rounded-2xl border px-3 py-3 text-left ${highlightPref === "none" ? "border-[var(--highlight)] bg-[var(--highlight-bg)]" : "border-[var(--wood)] bg-[var(--surface)]"}`}
            >
              <span className="block font-bold">取消強調</span>
              <span className="block text-xs text-[var(--dim)]">不標示任何人</span>
            </button>
          </div>
          <p className="mt-4 mb-2 text-sm font-bold">手動指定一位</p>
          <div className="grid grid-cols-3 gap-2">
            {activeMembers.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => pickHighlight(String(m.id))}
                aria-label={`強調${m.displayName}`}
                aria-pressed={highlightPref === String(m.id)}
                className={`flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 ${
                  highlightPref === String(m.id)
                    ? "border-[var(--highlight)] bg-[var(--highlight-bg)]"
                    : "border-[var(--wood)] bg-[var(--surface)]"
                }`}
              >
                <Tangyuan color={m.color} accessory={m.accessory} style={m.style} size={52} label={m.displayName} seed={m.id} character={m.character} />
                <span className="max-w-full truncate text-sm font-medium">{m.displayName}</span>
              </button>
            ))}
          </div>
        </Modal>
      )}

      {dayDetail && (
        <DayDetail
          date={dayDetail}
          data={data}
          today={today}
          memberById={memberById}
          onClose={() => setDayDetail(null)}
          onAssign={(memberId) =>
            setConfirm({
              title: "指定值日人員",
              body: `確定指定 ${memberById(memberId)?.displayName ?? ""} 為 ${fmtZh(dayDetail)} 的值日人員嗎？此變更會寫入操作紀錄。`,
              confirmLabel: "確定指定",
              onConfirm: () => withActor(() => { setOverride.mutate({ date: dayDetail, memberId }); setDayDetail(null); }),
            })
          }
          onClear={() =>
            setConfirm({
              title: "取消指定",
              body: `確定取消 ${fmtZh(dayDetail)} 的指定，回到推算值嗎？此變更會寫入操作紀錄。`,
              confirmLabel: "確定取消指定",
              onConfirm: () => withActor(() => { clearOverride.mutate({ date: dayDetail }); setDayDetail(null); }),
            })
          }
          onSwapWith={(other) => { setDayDetail(null); askSwapDays(dayDetail, other); }}
        />
      )}

      {memberForm && (
        <MemberForm
          member={memberForm.member}
          total={data.members.length}
          actorName={actorName}
          withActor={withActor}
          onClose={() => setMemberForm(null)}
          onError={showError}
          invalidate={invalidate}
        />
      )}

    </div>
    </TangyuanSeasonProvider>
  );
}

function Modal({ title, onClose, children, zClass = "z-40" }: { title: string; onClose: () => void; children: ReactNode; zClass?: string }) {
  return (
    <div className={`fixed inset-0 ${zClass} flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4`} role="dialog" aria-modal="true" aria-label={title}>
      <div className="wood-modal relative flex max-h-[88vh] w-full max-w-lg flex-col text-[var(--text)]">
        <BlossomMark className="absolute -top-4 left-3 z-10 size-8" />
        <BlossomMark className="absolute -top-3 left-10 z-10 size-5" />
        <div className="wood-plank flex shrink-0 items-center justify-between gap-2 rounded-t-[14px] border-t-0 px-4 py-2">
          <h2 className="min-w-0 text-lg font-bold">{title}</h2>
          <button type="button" aria-label="關閉" onClick={onClose} className="wood-button shrink-0 rounded-full bg-[var(--paper)] px-3 py-1 text-lg leading-none">×</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 pb-safe-or-5">
          {children}
        </div>
      </div>
    </div>
  );
}

const DATE_PATTERN = String.raw`(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日(?:（週.）)?|\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}（週.）`;

const memberLabels = (members: Member[]) => members.flatMap((m) => [m.name, m.displayName]);

/** 內文中的日期與姓名整組換行，不從中間斷開；前後緊鄰的標點一起帶著走，避免落在行首 */
function KeepTogether({ text, names: known }: { text: string; names: string[] }) {
  const names = [...new Set(known)]
    .filter((n) => n.length > 1)
    .sort((a, b) => b.length - a.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = text.split(new RegExp(`([（「]?(?:${[DATE_PATTERN, ...names].join("|")})[、，。；：）」・]*)`));
  return (
    <>
      {parts.map((part, i) => (i % 2 === 1 ? <span key={i} className="inline-block max-w-full">{part}</span> : part))}
    </>
  );
}

function Badge({ children, tone = "accent" }: { children: ReactNode; tone?: "accent" | "danger" | "warn" | "dim" | "highlight" }) {
  const cls =
    tone === "danger" ? "bg-[var(--danger)] text-white"
    : tone === "warn" ? "bg-[var(--warn)] text-[#4a3503]"
    : tone === "dim" ? "bg-[var(--surface-alt)] text-[var(--dim)]"
    : tone === "highlight" ? "bg-[var(--highlight)] text-[var(--on-highlight)]"
    : "bg-[var(--accent)] text-[var(--on-accent)]";
  return <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-bold ${cls}`}>{children}</span>;
}

// ---------------- 今日 ----------------
function TodayTab({
  data, todayMember, nextMember, onGoFlow, onAssignToday, identityRow, highlightId,
}: {
  data: State;
  todayMember?: Member;
  nextMember?: Member;
  onGoFlow: () => void;
  onAssignToday: () => void;
  /** 次要的身分列，排在今日值日區塊之後 */
  identityRow: ReactNode;
  highlightId: number | null;
}) {
  const info = data.todayInfo;
  const isDuty = info.memberId != null;
  const hero = isDuty ? todayMember : nextMember;
  const upcoming = data.monthDays.filter((d) => d.date > info.date && d.memberId != null).slice(0, 5);
  return (
    <div>
      {/* 今日值日資訊在最上方（場景舞台只在輪值順序頁） */}
      <section aria-label="今日值日資訊" className="wood-frame overflow-hidden text-center">
        {/* 窗景：湯圓坐在木窗台上 */}
        <div className="relative px-3 pt-4 sm:px-5 sm:pt-5">
        <WindowScene />
        <div
          aria-hidden
          className="ty-spotlight pointer-events-none absolute left-1/2 top-2 h-52 w-52 -translate-x-1/2 rounded-full"
          style={{ background: "radial-gradient(circle, rgba(233,180,76,0.55) 0%, rgba(233,180,76,0) 70%)" }}
        />
        <div className="relative">
          {isDuty ? (
            <>
              <Badge tone="danger">今日值日</Badge>
              {info.isOverride && <span className="ml-2"><Badge tone="warn">指定</Badge></span>}
              {hero && hero.id === highlightId && <span className="ml-2"><Badge tone="highlight">我</Badge></span>}
            </>
          ) : (
            <>
              <Badge tone="dim">今日非輪值日{info.reason ? `（${info.reason}）` : ""}</Badge>
              {hero && hero.id === highlightId && <span className="ml-2"><Badge tone="highlight">我</Badge></span>}
            </>
          )}
          <div className="-mb-2 mt-2 flex justify-center [&>svg]:h-auto [&>svg]:w-[168px] sm:[&>svg]:w-[190px]">
            {hero ? (
              <Tangyuan
                color={hero.color}
                accessory={hero.accessory}
                style={hero.style}
                state={isDuty ? "duty" : "next"}
                size={190}
                label={hero.displayName}
                seed={hero.id}
                character={hero.character}
              />
            ) : (
              <p className="my-14 rounded-full bg-[var(--paper)] px-4 py-2 text-[var(--dim)]">尚無輪值人員</p>
            )}
          </div>
        </div>
        </div>
        <div aria-hidden className="wood-sill" />
        <div className="px-3 pt-4 pb-5 sm:px-5 sm:pb-6">
          <h1 className="text-3xl font-black tracking-wide sm:text-4xl">{hero?.displayName ?? "—"}</h1>
          {hero && <p className="mt-0.5 text-sm font-medium text-[var(--accent)]">{awakeActionLabel(hero.id, hero.accessory, hero.character)}中</p>}
          <p className="mt-1 text-sm text-[var(--dim)]">
            {isDuty ? fmtZh(info.date) : info.nextDate ? `下一位值日：${fmtZh(info.nextDate)}` : ""}
          </p>
          {isDuty && nextMember && info.nextDate && (
            <div className="mt-4 flex items-center justify-center gap-2 text-sm">
              <Tangyuan color={nextMember.color} accessory={nextMember.accessory} style={nextMember.style} state="next" size={44} label={nextMember.displayName} seed={nextMember.id} character={nextMember.character} />
              <span>下一位：<strong>{nextMember.displayName}</strong>（{fmtShort(info.nextDate)}）</span>
              {nextMember.id === highlightId && <Badge tone="highlight">我</Badge>}
            </div>
          )}
          <div className="mt-5 flex flex-wrap justify-center gap-2 sm:gap-3">
            <button type="button" onClick={onGoFlow} className="flex min-h-11 items-center gap-1.5 rounded-full bg-[var(--accent)] px-4 py-2.5 text-sm font-bold sm:px-6 sm:py-3 sm:text-base text-[var(--on-accent)]">
              <SprayCan aria-hidden size={17} strokeWidth={2.2} className="shrink-0" />
              查看清潔流程
            </button>
            <button type="button" onClick={onAssignToday} className="wood-button min-h-11 rounded-full bg-[var(--surface)] px-4 py-2.5 text-sm font-medium sm:px-6 sm:py-3 sm:text-base">
              指定今日值日
            </button>
          </div>
        </div>
      </section>

      <div className="mt-4">{identityRow}</div>

      {upcoming.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 flex items-center gap-1.5 text-lg font-bold"><BlossomMark />接下來的值日</h2>
          <ul className="paper-card divide-y divide-[var(--border)] rounded-3xl px-4">
            {upcoming.map((d) => {
              const m = data.members.find((x) => x.id === d.memberId);
              return (
                <li key={d.date} className={`-mx-2 flex items-center gap-3 rounded-2xl px-2 py-2.5 ${d.memberId === highlightId ? "bg-[var(--highlight-bg)] ring-1 ring-[var(--highlight)]" : ""}`}>
                  <span className="w-24 text-sm text-[var(--dim)]">{fmtShort(d.date)}</span>
                  {m && <Tangyuan color={m.color} accessory={m.accessory} style={m.style} size={40} label={m.displayName} seed={m.id} character={m.character} />}
                  <span className="min-w-0 truncate font-medium">{m?.displayName ?? "—"}</span>
                  {d.memberId === highlightId && <Badge tone="highlight">我</Badge>}
                  {d.isOverride && <Badge tone="warn">指定</Badge>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

// ---------------- 月曆 ----------------
function CalendarTab({
  data, month, today, memberById, dragOver, onMonth, onDay, onSwapDays, startDrag,
  highlightId, highlightName, highlightSourceLabel,
}: {
  data: State;
  month: string;
  today: string;
  memberById: (id: number | null | undefined) => Member | undefined;
  dragOver: string | null;
  onMonth: (m: string) => void;
  onDay: (date: string) => void;
  onSwapDays: (a: string, b: string) => void;
  startDrag: (e: ReactPointerEvent, source: string, label: string, immediate: boolean) => void;
  highlightId: number | null;
  highlightName: string | null;
  highlightSourceLabel: string;
}) {
  const [swapMode, setSwapMode] = useState(false);
  const [first, setFirst] = useState<string | null>(null);
  const [y = 2027, mo = 1] = month.split("-").map(Number);
  const firstWeekday = new Date(y, mo - 1, 1).getDay();
  const blanks = Array.from({ length: firstWeekday }, (_, i) => i);

  const handleTap = (day: DayInfo) => {
    if (!swapMode) { onDay(day.date); return; }
    if (day.memberId == null) return;
    if (!first) { setFirst(day.date); return; }
    if (first === day.date) { setFirst(null); return; }
    const a = first;
    setFirst(null);
    setSwapMode(false);
    onSwapDays(a, day.date);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="上個月" className="wood-button rounded-full bg-[var(--surface)] px-4 py-2" onClick={() => onMonth(shiftMonth(month, -1))}>‹</button>
        <FeatureTitle tab="calendar">{y} 年 {mo} 月</FeatureTitle>
        <button type="button" aria-label="下個月" className="wood-button rounded-full bg-[var(--surface)] px-4 py-2" onClick={() => onMonth(shiftMonth(month, 1))}>›</button>
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className="wood-button rounded-full bg-[var(--surface)] px-4 py-2 text-sm" onClick={() => onMonth(today.slice(0, 7))}>
          回到本月
        </button>
        <button
          type="button"
          aria-pressed={swapMode}
          className={`rounded-full px-4 py-2 text-sm font-medium ${swapMode ? "bg-[var(--accent)] text-[var(--on-accent)]" : "wood-button bg-[var(--surface)]"}`}
          onClick={() => { setSwapMode(!swapMode); setFirst(null); }}
        >
          {swapMode ? (first ? `已選 ${fmtShort(first)}，再點一天互換` : "互換模式：點選第一天") : "互換兩日值日"}
        </button>
        <span className="hidden text-xs text-[var(--dim)] min-[480px]:inline">桌面可直接拖曳日期格互換；點日期可指定人員</span>
      </div>
      {highlightName && (
        <p className="mb-3 flex items-center gap-2 text-sm">
          <Badge tone="highlight">我</Badge>
          <span>紫色外圈為 <strong>{highlightName}</strong> 的值日日（{highlightSourceLabel}）</span>
        </p>
      )}

      {/* 木框線圈桌曆 */}
      <div className="wood-frame relative -mx-2 mt-5 p-1 pt-3 sm:mx-0 sm:p-3 sm:pt-4">
      <CalendarRings />
      <div className="grid grid-cols-7 gap-0.5 text-center text-xs font-bold sm:gap-1 text-[var(--dim)]">
        {WEEKDAYS.map((w) => <div key={w} className="py-1">週{w}</div>)}
      </div>
      <div className="grid grid-cols-7 gap-0.5 sm:gap-1">
        {blanks.map((i) => <div key={`b${i}`} />)}
        {data.monthDays.map((day) => {
          const m = memberById(day.memberId);
          const isToday = day.date === today;
          const isMine = day.memberId != null && day.memberId === highlightId;
          const selected = first === day.date;
          return (
            <button
              key={day.date}
              type="button"
              data-drop={day.memberId != null ? `day:${day.date}` : undefined}
              aria-label={`${fmtZh(day.date)}${m ? ` 值日 ${m.displayName}` : ` 非輪值日 ${day.reason}`}${isMine ? "（我的值日）" : ""}${day.isOverride ? "（指定）" : ""}`}
              onClick={() => handleTap(day)}
              onPointerDown={(e) => {
                if (e.pointerType === "mouse" && day.memberId != null && m) {
                  startDrag(e, `day:${day.date}`, `${fmtShort(day.date)} ${m.displayName}`, false);
                }
              }}
              className={`flex min-h-[80px] sm:min-h-[86px] flex-col items-center rounded-2xl px-0.5 py-1.5 ${
                isToday ? (isMine ? "bg-[var(--highlight-bg)] inset-ring-2 inset-ring-[var(--danger)] ring-2 ring-[var(--highlight)]" : "bg-[var(--surface-alt)] ring-2 ring-[var(--danger)]")
                : selected ? "bg-[var(--surface-alt)] ring-2 ring-[var(--accent)]"
                : dragOver === `day:${day.date}` ? "bg-[var(--surface-alt)] ring-2 ring-[var(--warn)]"
                : isMine ? "bg-[var(--highlight-bg)] ring-2 ring-[var(--highlight)]"
                : "bg-[var(--surface)]"
              } ${day.memberId == null ? "opacity-55" : ""}`}
            >
              <span className={`text-xs ${isToday ? "font-black text-[var(--danger)]" : "text-[var(--dim)]"}`}>
                {Number(day.date.slice(8))}
              </span>
              {m ? (
                <>
                  <Tangyuan color={m.color} accessory={m.accessory} style={m.style} state={isToday ? "duty" : "idle"} size={40} label={m.displayName} seed={m.id} character={m.character} />
                  <span className={`max-w-full truncate text-[11px] leading-tight ${isMine ? "font-black text-[var(--highlight)]" : "font-medium"}`}>{m.displayName}</span>
                  {isMine && <span className="mt-0.5 rounded-full bg-[var(--highlight)] px-1.5 text-[10px] font-bold text-[var(--on-highlight)]">我</span>}
                  {day.festivalLabel && <span className="text-[10px] leading-tight text-[var(--dim)]">{day.festivalLabel}</span>}
                  {day.isWorkdayOverride && <span className="mt-0.5 rounded-full bg-[var(--accent)] px-1.5 text-[10px] font-bold text-[var(--on-accent)]">照常上班</span>}
                  {day.isOverride && <span className="mt-0.5 rounded-full bg-[var(--warn)] px-1.5 text-[10px] font-bold text-[#4a3503]">指定</span>}
                  {isToday && <span className="mt-0.5 rounded-full bg-[var(--danger)] px-1.5 text-[10px] font-bold text-white">今日</span>}
                </>
              ) : (
                <span className="mt-2 px-0.5 text-center text-[10px] leading-tight text-[var(--dim)]">
                  {day.holidayLabel && <BlossomMark className="mx-auto mb-0.5" />}
                  {day.reason || "非輪值"}
                  {day.festivalLabel && day.festivalLabel !== day.reason ? `・${day.festivalLabel}` : ""}
                </span>
              )}
            </button>
          );
        })}
      </div>
      </div>
      <p className="mt-3 text-xs leading-5 text-[var(--dim)]">
        「指定」表示該日人員經人工指定/互換覆寫推算值；取消指定後回到依順序推算的結果。
      </p>
    </div>
  );
}

// ---------------- 清潔流程（項目清單 CRUD，無勾選功能） ----------------
function FlowTab({
  data, actorName, withActor, onError, invalidate, askConfirm,
}: {
  data: State;
  actorName: string;
  withActor: (fn: () => void) => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
  askConfirm: (c: ConfirmState) => void;
}) {
  const opts = { onSuccess: invalidate, onError };
  const saveItem = useMutation({
    mutationFn: (v: { id: number | null; groupLabel: string; text: string }) =>
      api.saveChecklistItem({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const deleteItem = useMutation({
    mutationFn: (v: { id: number }) => api.deleteChecklistItem({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const reorderItem = useMutation({
    mutationFn: (v: { id: number; direction: "up" | "down" }) =>
      api.reorderChecklistItem({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const [itemForm, setItemForm] = useState<{ id: number | null; groupLabel: string; text: string } | null>(null);
  const [textError, setTextError] = useState("");
  const inputCls = "w-full rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5";
  let lastGroup = "__none__";

  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <FeatureTitle tab="flow">每日清潔流程</FeatureTitle>
        <button
          type="button"
          className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)]"
          onClick={() => { setTextError(""); setItemForm({ id: null, groupLabel: "", text: "" }); }}
        >
          ＋ 新增項目
        </button>
      </div>
      <p className="mb-3 text-sm leading-6 text-[var(--dim)]">
        流程項目可新增、編輯、刪除與上下調整順序；所有變更都會寫入操作紀錄。
      </p>
      <div className="wood-frame relative mt-8">
        <BoardClip />
        <div className="overflow-hidden rounded-[15px] pt-3">
        {data.checklist.map((item, idx) => {
          const showGroup = item.groupLabel !== "" && item.groupLabel !== lastGroup;
          lastGroup = item.groupLabel;
          return (
            <div key={item.id}>
              {showGroup && (
                <p className="wood-plank flex items-center gap-2 px-4 py-2 font-bold"><BlossomMark />{item.groupLabel}</p>
              )}
              <div className="border-b border-[var(--border)] px-3 py-3 last:border-b-0">
                <div className="flex items-start gap-2">
                  <span className="wood-peg">{idx + 1}</span>
                  <span className="min-w-0 flex-1 leading-6">{item.text}</span>
                </div>
                <div className="mt-2 flex justify-end gap-1.5">
                <button
                  type="button"
                  aria-label={`上移清潔項目：${item.text}`}
                  disabled={idx === 0 || reorderItem.isPending}
                  className="shrink-0 wood-button rounded-full bg-[var(--surface-alt)] px-2.5 py-1.5 text-sm disabled:opacity-35"
                  onClick={() => withActor(() => reorderItem.mutate({ id: item.id, direction: "up" }))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`下移清潔項目：${item.text}`}
                  disabled={idx === data.checklist.length - 1 || reorderItem.isPending}
                  className="shrink-0 wood-button rounded-full bg-[var(--surface-alt)] px-2.5 py-1.5 text-sm disabled:opacity-35"
                  onClick={() => withActor(() => reorderItem.mutate({ id: item.id, direction: "down" }))}
                >
                  ↓
                </button>
                <button
                  type="button"
                  aria-label={`編輯清潔項目：${item.text}`}
                  className="shrink-0 wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm"
                  onClick={() => { setTextError(""); setItemForm({ id: item.id, groupLabel: item.groupLabel, text: item.text }); }}
                >
                  編輯
                </button>
                <button
                  type="button"
                  aria-label={`刪除清潔項目：${item.text}`}
                  className="shrink-0 wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm text-[var(--danger)]"
                  onClick={() =>
                    askConfirm({
                      title: "刪除清潔項目",
                      body: `確定刪除「${item.text}」嗎？此變更會寫入操作紀錄。`,
                      confirmLabel: "確定刪除",
                      onConfirm: () => withActor(() => deleteItem.mutate({ id: item.id })),
                    })
                  }
                >
                  刪除
                </button>
                </div>
              </div>
            </div>
          );
        })}
        {data.checklist.length === 0 && (
          <p className="px-4 py-10 text-center text-[var(--dim)]">尚無清潔流程項目，點「＋ 新增項目」建立。</p>
        )}
        </div>
      </div>
      <p className="relative mt-6 rounded-2xl border-[1.5px] border-[var(--wood)] bg-[#fdf0c2] px-4 py-3 font-medium leading-6 text-[#6b4e03]">
        <BlossomMark className="absolute -top-3 -right-1.5 size-7" />
        {data.checklistNotice}
      </p>

      {itemForm && (
        <Modal title={itemForm.id == null ? "新增清潔項目" : "編輯清潔項目"} onClose={() => setItemForm(null)}>
          <label className="mb-3 flex flex-col gap-1 text-sm">
            分組（選填，如：茶水間）
            <input {...FIELDS.saveChecklistItem.groupLabel} aria-label="清潔項目分組" value={itemForm.groupLabel} onChange={(e) => setItemForm({ ...itemForm, groupLabel: e.target.value })} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            項目內容
            <textarea {...FIELDS.saveChecklistItem.text} aria-label="清潔項目內容" value={itemForm.text} rows={3} onChange={(e) => { setItemForm({ ...itemForm, text: e.target.value }); setTextError(""); }} className={inputCls} />
            {textError && <span className="text-xs text-[var(--danger)]">{textError}</span>}
          </label>
          <div className="mt-5 flex gap-3">
            <button type="button" className="flex-1 rounded-full border border-[var(--wood)] py-2.5" onClick={() => setItemForm(null)}>取消</button>
            <button
              type="button"
              className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
              disabled={saveItem.isPending}
              onClick={() => {
                if (!itemForm.text.trim()) { setTextError("請輸入項目內容"); return; }
                withActor(() => saveItem.mutate(itemForm, { onSuccess: () => { setItemForm(null); invalidate(); } }));
              }}
            >
              儲存
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

// ---------------- 輪值順序 ----------------
function OrderTab({
  data, todayMemberId, nextMemberId, highlightId, dragOver, startDrag, onSwap, onAdd, onEdit, onDelete,
}: {
  data: State;
  todayMemberId: number | null;
  nextMemberId: number | null;
  highlightId: number | null;
  dragOver: string | null;
  startDrag: (e: ReactPointerEvent, source: string, label: string, immediate: boolean) => void;
  onSwap: (a: Member, b: Member) => void;
  onAdd: () => void;
  onEdit: (m: Member) => void;
  onDelete: (m: Member) => void;
}) {
  const [first, setFirst] = useState<Member | null>(null);
  const pressTimer = useRef<number | null>(null);
  // 長按已選取時，放開後瀏覽器補送的 click 要略過，否則會立刻取消選取
  const longPressed = useRef(false);

  const tapMember = (m: Member) => {
    if (!first) { setFirst(m); return; }
    if (first.id === m.id) { setFirst(null); return; }
    const a = first;
    setFirst(null);
    onSwap(a, m);
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <FeatureTitle tab="order">輪值順序</FeatureTitle>
        <button type="button" onClick={onAdd} className="rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)]">
          ＋ 新增人員
        </button>
      </div>
      <p className="mb-3 text-sm leading-6 text-[var(--dim)]">
        拖曳右側把手到另一位身上即可互換；手機也可長按（或點選）一位、再點另一位互換。互換前會先確認並留下紀錄。
        {first && <span className="font-bold text-[var(--accent)]"> 已選 {first.displayName}，再點一位互換。</span>}
      </p>
      <div className="-mx-3 mb-4 sm:mx-0">
        <TangyuanScene
          members={data.members.filter((m) => m.active).map((m) => ({ ...m, name: m.displayName }))}
          dutyId={todayMemberId}
          nextId={nextMemberId}
          highlightId={highlightId}
        />
      </div>
      <ol className="space-y-2">
        {data.members.map((m, i) => {
          const isToday = m.id === todayMemberId;
          const isNext = m.id === nextMemberId && !isToday;
          const isMine = m.id === highlightId;
          const selected = first?.id === m.id;
          return (
            <li
              key={m.id}
              data-drop={`member:${m.id}`}
              className={`flex items-center gap-1.5 rounded-3xl border-[1.5px] px-2 py-2.5 sm:gap-3 sm:px-3 ${
                isToday ? `${isMine ? "bg-[var(--highlight-bg)]" : "bg-[var(--surface-alt)]"} border-[var(--danger)] ring-2 ring-[var(--danger)] ${isMine ? "outline-2 outline-offset-2 outline-[var(--highlight)]" : ""}`
                : selected ? "border-[var(--accent)] bg-[var(--surface-alt)] ring-2 ring-[var(--accent)]"
                : dragOver === `member:${m.id}` ? "border-[var(--warn)] bg-[var(--surface-alt)] ring-2 ring-[var(--warn)]"
                : isMine ? "border-[var(--highlight)] bg-[var(--highlight-bg)] ring-2 ring-[var(--highlight)]"
                : "border-[var(--wood)] bg-[var(--paper)]"
              } ${m.active ? "" : "opacity-55"}`}
            >
              <span className="wood-peg">{i + 1}</span>
              <button
                type="button"
                aria-label={`選擇${m.displayName}進行互換`}
                className="flex min-w-0 flex-1 touch-manipulation items-center gap-1.5 text-left select-none [-webkit-touch-callout:none] sm:gap-3 [&>svg]:h-auto [&>svg]:w-11 sm:[&>svg]:w-[58px]"
                onClick={(e) => {
                  const skip = longPressed.current && e.detail > 0; // detail 為 0 是鍵盤觸發
                  longPressed.current = false;
                  if (!skip) tapMember(m);
                }}
                onPointerDown={() => {
                  longPressed.current = false;
                  pressTimer.current = window.setTimeout(() => { longPressed.current = true; setFirst(m); }, 450);
                }}
                onPointerUp={() => { if (pressTimer.current) window.clearTimeout(pressTimer.current); }}
                onPointerLeave={() => { if (pressTimer.current) window.clearTimeout(pressTimer.current); }}
              >
                <Tangyuan color={m.color} accessory={m.accessory} style={m.style} state={isToday ? "duty" : isNext ? "next" : "idle"} size={58} label={m.displayName} seed={m.id} character={m.character} />
                <span className="min-w-0">
                  <span className="block truncate text-base font-bold sm:text-lg">{m.displayName}</span>
                  <span className="block text-xs text-[var(--dim)]">{tangyuanActionLabel(m.id, m.accessory, m.character)}</span>
                  <span className="flex flex-wrap gap-1">
                    {isToday && <Badge tone="danger">今日值日</Badge>}
                    {isMine && <Badge tone="highlight">我</Badge>}
                    {isNext && <Badge tone="warn">下一位</Badge>}
                    {!m.active && <Badge tone="dim">已停用</Badge>}
                    {selected && <Badge><span className="max-sm:hidden">已選，</span>點另一位互換</Badge>}
                  </span>
                </span>
              </button>
              <span className="flex shrink-0 flex-col gap-1.5">
                <span className="flex gap-1.5">
                  <button type="button" aria-label={`編輯${m.displayName}`} className="flex-1 wood-button rounded-full bg-[var(--surface-alt)] px-2 py-2 text-xs whitespace-nowrap sm:px-3 sm:text-sm" onClick={() => onEdit(m)}>
                    編輯
                  </button>
                  <button type="button" aria-label={`刪除${m.displayName}`} className="flex-1 wood-button rounded-full bg-[var(--surface-alt)] px-2 py-2 text-xs whitespace-nowrap text-[var(--danger)] sm:px-3 sm:text-sm" onClick={() => onDelete(m)}>
                    刪除
                  </button>
                </span>
              </span>
              <span
                role="button"
                aria-label={`拖曳${m.displayName}互換順序`}
                tabIndex={0}
                className="cursor-grab touch-none select-none wood-handle rounded-full px-2.5 py-3"
                onPointerDown={(e) => { e.preventDefault(); startDrag(e, `member:${m.id}`, m.displayName, true); }}
              >
                ⠿
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------------- 操作紀錄 ----------------
function AuditTab({ members }: { members: Member[] }) {
  const [actor, setActor] = useState("");
  const [actionType, setActionType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [keyword, setKeyword] = useState("");
  const audit = useQuery({
    queryKey: ["audit", actor, actionType, from, to, keyword],
    queryFn: () =>
      api.listAudit({
        actor: actor || undefined,
        actionType: actionType || undefined,
        from: from || undefined,
        to: to || undefined,
        keyword: keyword || undefined,
        limit: 200,
      }),
  });
  const rows = audit.data?.rows ?? [];
  // 已刪除或改過名的人不在目前名單上，要從紀錄補上
  const names = [...memberLabels(members), ...(audit.data?.memberNames ?? [])];
  const inputCls = "rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2 text-sm";
  return (
    <div>
      <FeatureTitle tab="audit" className="mb-1 text-xl font-bold">操作紀錄</FeatureTitle>
      <p className="mb-3 text-sm leading-6 text-[var(--dim)]">
        所有變更都會記錄誰改了什麼。「平台身分」為登入協作者身分；「自選身分」為操作前自行選擇的身分，非驗證身分。
      </p>
      <div className="paper-card mb-5 grid grid-cols-2 gap-2 rounded-3xl p-3 sm:grid-cols-3 sm:p-4">
        <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
          操作者
          <select aria-label="依操作者篩選" value={actor} onChange={(e) => setActor(e.target.value)} className={inputCls}>
            <option value="">全部</option>
            {(audit.data?.actors ?? []).map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
          動作類型
          <select aria-label="依動作類型篩選" value={actionType} onChange={(e) => setActionType(e.target.value)} className={inputCls}>
            <option value="">全部</option>
            {(audit.data?.actionTypes ?? []).map((t) => <option key={t} value={t}>{ACTION_LABELS[t] ?? t}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
          關鍵字
          <input {...FIELDS.listAudit.keyword} aria-label="關鍵字查詢" value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="姓名、日期…" className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
          起始日期
          <input aria-label="起始日期" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--dim)]">
          結束日期
          <input aria-label="結束日期" type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls} />
        </label>
        <div className="flex items-end">
          <button
            type="button"
            className="wood-button rounded-full bg-[var(--surface)] px-4 py-2 text-sm"
            onClick={() => { setActor(""); setActionType(""); setFrom(""); setTo(""); setKeyword(""); }}
          >
            清除篩選
          </button>
        </div>
      </div>
      {audit.isPending && <p className="py-8 text-center text-[var(--dim)]">查詢中…</p>}
      {audit.error && <p className="py-8 text-center text-[var(--danger)]">查詢失敗，請再試一次</p>}
      {!audit.isPending && rows.length === 0 && (
        <p className="paper-card rounded-3xl px-4 py-10 text-center text-[var(--dim)]">沒有符合條件的操作紀錄</p>
      )}
      <ul className={rows.length > 0 ? "twig-line space-y-3" : ""}>
        {rows.map((r) => (
          <li key={r.id} className="relative rounded-3xl border-[1.5px] border-[var(--wood)] bg-[var(--paper)] px-4 py-3">
            <BlossomMark className="absolute top-3 -left-[33px] size-6" />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <strong>{r.actorName}</strong>
              <Badge tone={r.actorSource === "platform" ? "accent" : "warn"}>
                {r.actorSource === "platform" ? "平台身分" : "自選身分"}
              </Badge>
              <Badge tone="dim">{ACTION_LABELS[r.actionType] ?? r.actionType}</Badge>
              <span className="ml-auto text-xs text-[var(--dim)]">
                {new Date(r.createdAt).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
            <p className="mt-1.5 leading-6"><KeepTogether text={r.summary} names={names} /></p>
            {(r.beforeText || r.afterText) && (
              <p className="mt-1 text-xs leading-5 text-[var(--dim)]">
                <KeepTogether text={`變更前：${r.beforeText || "（無）"} → 變更後：${r.afterText || "（無）"}`} names={names} />
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- 設定 ----------------
/** 設定頁假日清單的一列：手機上日期與名稱上下排，日期和右側按鈕都不斷行 */
function HolidayRow({ date, label, children }: { date: string; label: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <div className="flex flex-col max-sm:grow sm:flex-row sm:items-center sm:gap-2">
        <span className="whitespace-nowrap font-medium max-sm:text-sm max-sm:[word-spacing:-0.15em]">{fmtZh(date)}</span>
        {/* 手機上不讓長名稱撐寬這一欄，以免把按鈕擠到下一行 */}
        {label && <span className="text-sm text-[var(--dim)] [overflow-wrap:anywhere] max-sm:w-0 max-sm:min-w-full">{label}</span>}
      </div>
      {children}
    </li>
  );
}

function SettingsTab({
  data, actorName, withActor, onPickActor, onError, invalidate, askConfirm,
  present, highlightMember, highlightSourceLabel, onPickHighlight,
}: {
  data: State;
  actorName: string;
  withActor: (fn: () => void) => void;
  onPickActor: () => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
  askConfirm: (c: ConfirmState) => void;
  present: ReadonlyArray<{ id: string; name: string | null; role: string; owner: boolean }>;
  highlightMember: Member | null;
  highlightSourceLabel: string;
  onPickHighlight: () => void;
}) {
  const opts = { onSuccess: invalidate, onError };
  const updateSettings = useMutation({
    mutationFn: (v: { startDate: string; startMemberId: number | null; skipSatSun: boolean }) =>
      api.updateSettings({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const addHoliday = useMutation({
    mutationFn: (v: { date: string; label: string }) => api.addHoliday({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const deleteHoliday = useMutation({
    mutationFn: (v: { id: number }) => api.deleteHoliday({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const addWorkday = useMutation({
    mutationFn: (v: { date: string; label: string }) => api.addWorkday({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const deleteWorkday = useMutation({
    mutationFn: (v: { id: number }) => api.deleteWorkday({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const syncHolidays = useMutation({
    mutationFn: () => api.syncHolidays({ force: true }),
    onSuccess: (r) => { if (!r.ok) onError(new Error(r.message)); invalidate(); },
    onError,
  });
  const updateOutfitSeason = useMutation({
    mutationFn: (mode: TangyuanSeasonMode) =>
      api.updateOutfitSeasonMode({ mode, actorName: actorName || undefined }),
    ...opts,
  });
  const [workdayDate, setWorkdayDate] = useState("");
  const [workdayLabel, setWorkdayLabel] = useState("");
  const saveMapping = useMutation({
    mutationFn: (v: { id: number | null; accountKey: string; accountLabel: string; memberId: number }) =>
      api.saveAccountMapping({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const deleteMapping = useMutation({
    mutationFn: (v: { id: number }) => api.deleteAccountMapping({ ...v, actorName: actorName || undefined }),
    ...opts,
  });
  const [mappingForm, setMappingForm] = useState<{ id: number | null; accountKey: string; accountLabel: string; memberId: string } | null>(null);
  const [mappingError, setMappingError] = useState("");

  const [startDate, setStartDate] = useState(data.settings.startDate);
  const [startMemberId, setStartMemberId] = useState<string>(data.settings.startMemberId?.toString() ?? "");
  const [skipSatSun, setSkipSatSun] = useState(data.settings.skipSatSun);
  const [holidayDate, setHolidayDate] = useState("");
  const [holidayLabel, setHolidayLabel] = useState("");

  const inputCls = "w-full rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5";
  const sectionCls = "paper-card mb-5 rounded-3xl p-4";
  const seasonSample = highlightMember ?? data.members.find((m) => m.active) ?? data.members[0];
  const effectiveSeasonLabel = data.settings.effectiveOutfitSeason === "summer" ? "夏季造形" : "冬季造形";
  const effectiveSeasonReason =
    data.settings.outfitSeasonSource === "auto"
      ? `自動依 ${data.settings.outfitSeasonMonth} 月`
      : "手動指定";

  return (
    <div>
      <FeatureTitle tab="settings" className="mb-3 text-xl font-bold">設定</FeatureTitle>

      <section className={sectionCls}>
        <h3 className="mb-2 flex items-center gap-1.5 font-bold"><BlossomMark />操作者身分</h3>
        {data.viewer.source === "platform" ? (
          <p className="text-sm leading-6 text-[var(--dim)]">目前以平台登入身分操作：<strong className="text-[var(--text)]">{data.viewer.name}</strong>，變更會以此身分記錄。</p>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm leading-6 text-[var(--dim)]">
              {actorName ? <>目前自選身分：<strong className="text-[var(--text)]">{data.members.find((m) => m.name === actorName)?.displayName ?? actorName}</strong>（非驗證身分）</> : "尚未選擇身分，唯讀瀏覽不需選擇；操作前會請你選擇。"}
            </p>
            <button type="button" onClick={onPickActor} className="wood-button rounded-full bg-[var(--surface-alt)] px-4 py-2 text-sm font-medium">
              {actorName ? "切換身分" : "選擇我是誰"}
            </button>
          </div>
        )}
      </section>

      <section className={sectionCls}>
        <h3 className="mb-1 flex items-center gap-1.5 font-bold"><BlossomMark />湯圓造形季節</h3>
        <p className="mb-3 text-sm leading-6 text-[var(--dim)]">
          冬季是針織毛帽＋圍巾造形；夏季是彩色身體＋條紋背心，搭配草帽等輕便配件。窗景、花飾與輪值順序場景也會跟著季節更換。自動模式依台灣月份切換：
          11–2 月冬季、3–10 月夏季。切換會同步套用到今日、月曆、輪值順序場景與小工具。
        </p>
        <p className="mb-3 text-sm" aria-live="polite">
          目前生效：<strong>{effectiveSeasonLabel}</strong>（{effectiveSeasonReason}）
        </p>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="湯圓造形季節">
          {([
            ["auto", "自動", "依月份"],
            ["summer", "夏季", "輕便配件"],
            ["winter", "冬季", "針織帽圍"],
          ] as Array<[TangyuanSeasonMode, string, string]>).map(([mode, label, sublabel]) => {
            const selected = data.settings.outfitSeasonMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-label={`湯圓造形季節：${label}`}
                aria-pressed={selected}
                disabled={!data.viewer.isOwner || selected || updateOutfitSeason.isPending}
                onClick={() => updateOutfitSeason.mutate(mode)}
                className={`rounded-2xl border px-2 py-3 text-center disabled:cursor-default ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--surface-alt)] ring-1 ring-[var(--accent)]"
                    : "border-[var(--border)] bg-[var(--surface)]"
                } ${!data.viewer.isOwner && !selected ? "opacity-55" : ""}`}
              >
                <span className="block font-bold">{label}</span>
                <span className="block text-xs text-[var(--dim)]">{sublabel}</span>
                {selected && <span className="mt-1 block text-xs font-bold text-[var(--accent)]">目前設定</span>}
              </button>
            );
          })}
        </div>
        {!data.viewer.isOwner && (
          <p className="mt-2 text-sm text-[var(--dim)]">僅空間擁有者可調整造形季節（唯讀）。</p>
        )}
        {seasonSample && (
          <div className="mt-4 grid grid-cols-2 gap-2 text-center">
            {([
              ["summer", "夏季輕便造形"],
              ["winter", "冬季針織帽圍"],
            ] as const).map(([season, label]) => (
              <div
                key={season}
                className={`overflow-hidden rounded-3xl border-[1.5px] border-[var(--wood)] bg-[var(--surface-alt)] pb-3 ${
                  data.settings.effectiveOutfitSeason === season ? "ring-2 ring-[var(--accent)]" : ""
                }`}
              >
                <div className="relative flex justify-center pt-6">
                  <TangyuanSeasonProvider season={season}><WindowScene /></TangyuanSeasonProvider>
                  <div className="relative -mb-1">
                  <Tangyuan
                    color={seasonSample.color}
                    accessory={seasonSample.accessory}
                    style={seasonSample.style}
                    size={82}
                    label={`${seasonSample.displayName}${label}預覽`}
                    seed={seasonSample.id}
                    character={seasonSample.character}
                    season={season}
                  />
                  </div>
                </div>
                <div aria-hidden className="wood-sill mb-2" />
                <p className="text-sm font-bold">{label}</p>
                <p className="text-xs text-[var(--dim)]">
                  {data.settings.effectiveOutfitSeason === season
                    ? `目前生效（${effectiveSeasonReason}）`
                    : "保留造形"}
                </p>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs leading-5 text-[var(--dim)]">
          造形季節僅擁有者可改，變更會寫入操作紀錄。人員的顏色在冬季作用於帽圍、夏季作用於身體/裝扮。
        </p>
      </section>

      <section className={sectionCls}>
        <h3 className="mb-1 flex items-center gap-1.5 font-bold"><BlossomMark />登入帳號對應（自動強調）</h3>
        <p className="mb-3 text-sm leading-6 text-[var(--dim)]">
          把登入帳號對應到一位輪值人員後，該帳號開啟空間時，月曆上他的值日日、場景座位與輪值順序會自動以紫色外圈＋「我」徽章強調。
          對應以平台穩定識別為準，名稱僅作備援；同一帳號只能對應一位人員，同一人員可被多個帳號對應。
          未對應時改用「我是誰」自選身分強調，也可手動切換或取消。
        </p>
        <p className="mb-2 text-sm">
          目前強調：{highlightMember ? <><strong>{highlightMember.displayName}</strong>（{highlightSourceLabel}）</> : "未強調"}
          <button type="button" onClick={onPickHighlight} className="ml-3 wood-button rounded-full bg-[var(--surface-alt)] px-4 py-1.5 text-sm font-medium">
            切換強調
          </button>
        </p>
        <div className="mb-3 rounded-2xl bg-[var(--surface-alt)] px-3 py-2.5 text-sm leading-6">
          <p>
            你目前的登入識別：
            {data.viewer.source === "platform" ? (
              <>
                <strong>{data.viewer.name ?? "（無名稱）"}</strong>
                {data.viewer.accountId && (
                  <>・識別碼 <code className="break-all text-xs">{data.viewer.accountId}</code></>
                )}
              </>
            ) : (
              "無法取得平台登入身分（目前以自選身分操作）"
            )}
          </p>
          {!data.viewer.isOwner && data.viewer.source === "platform" && (
            <p className="text-[var(--dim)]">
              {data.highlight.memberId != null
                ? "你的帳號已對應，開啟即自動強調你的值日日。"
                : "你的帳號尚未對應：把上面的識別碼（或名稱）告訴空間擁有者，請他在設定頁建立對應；在此之前可用自選身分強調。"}
            </p>
          )}
        </div>

        {data.viewer.isOwner ? (
          <>
            {present.length > 0 && (
              <div className="mb-3">
                <h4 className="mb-1 font-bold">目前在場的人</h4>
                <ul className="divide-y divide-[var(--border)]">
                  {present.map((person) => {
                    const key = person.owner && data.viewer.accountId ? data.viewer.accountId : person.id;
                    const mapped = data.accountMappings.find(
                      (mm) => mm.accountKey.trim().toLowerCase() === key.trim().toLowerCase(),
                    );
                    const mappedMember = mapped ? data.members.find((m) => m.id === mapped.memberId) : undefined;
                    return (
                      <li key={person.id} className="flex flex-wrap items-center gap-2 py-2">
                        <span className="font-medium">{person.name ?? "（無名稱）"}</span>
                        {person.owner && <Badge tone="dim">擁有者</Badge>}
                        <code className="max-w-full break-all text-xs text-[var(--dim)]">{key}</code>
                        {mappedMember ? (
                          <Badge tone="highlight">已對應 {mappedMember.displayName}</Badge>
                        ) : (
                          <button
                            type="button"
                            aria-label={`把${person.name ?? "此帳號"}加入帳號對應`}
                            className="ml-auto wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm"
                            onClick={() => {
                              setMappingError("");
                              setMappingForm({ id: null, accountKey: key, accountLabel: person.name ?? "", memberId: "" });
                            }}
                          >
                            加入對應
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            <h4 className="mb-1 font-bold">對應表</h4>
            {data.accountMappings.length === 0 ? (
              <p className="mb-3 text-sm text-[var(--dim)]">
                尚無對應。點「＋ 新增對應」，填登入識別碼（或名稱）並選擇人員；例如把你自己的識別碼對應到你的名字，開啟即強調你的值日日。
              </p>
            ) : (
              <ul className="mb-3 divide-y divide-[var(--border)]">
                {data.accountMappings.map((mm) => {
                  const member = data.members.find((m) => m.id === mm.memberId);
                  return (
                    <li key={mm.id} className="flex flex-wrap items-center gap-2 py-2">
                      <span className="font-medium">{mm.accountLabel || "（未命名帳號）"}</span>
                      <code className="max-w-full break-all text-xs text-[var(--dim)]">{mm.accountKey}</code>
                      <span aria-hidden>→</span>
                      {member && (
                        <span className="flex items-center gap-1.5 font-bold">
                          <Tangyuan color={member.color} accessory={member.accessory} style={member.style} size={32} label={member.displayName} seed={member.id} character={member.character} />
                          {member.displayName}
                        </span>
                      )}
                      <span className="ml-auto flex gap-1.5">
                        <button
                          type="button"
                          aria-label={`編輯帳號對應：${mm.accountLabel || mm.accountKey}`}
                          className="wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm"
                          onClick={() => {
                            setMappingError("");
                            setMappingForm({ id: mm.id, accountKey: mm.accountKey, accountLabel: mm.accountLabel, memberId: String(mm.memberId) });
                          }}
                        >
                          編輯
                        </button>
                        <button
                          type="button"
                          aria-label={`刪除帳號對應：${mm.accountLabel || mm.accountKey}`}
                          className="wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm text-[var(--danger)]"
                          onClick={() =>
                            askConfirm({
                              title: "刪除登入帳號對應",
                              body: `確定刪除「${mm.accountLabel || mm.accountKey} → ${member?.displayName ?? ""}」的對應嗎？該帳號之後不再自動強調，改用自選身分備援。此變更會寫入操作紀錄。`,
                              confirmLabel: "確定刪除",
                              onConfirm: () => deleteMapping.mutate({ id: mm.id }),
                            })
                          }
                        >
                          刪除
                        </button>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}

            {mappingForm ? (
              <div className="rounded-2xl border border-[var(--border)] p-3">
                <h4 className="mb-2 font-bold">{mappingForm.id == null ? "新增對應" : "編輯對應"}</h4>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-sm">
                    登入識別碼（或名稱）
                    <input
                      {...FIELDS.saveAccountMapping.accountKey}
                      aria-label="登入識別碼"
                      value={mappingForm.accountKey}
                      placeholder="貼上識別碼，或填登入名稱"
                      onChange={(e) => { setMappingForm({ ...mappingForm, accountKey: e.target.value }); setMappingError(""); }}
                      className={inputCls}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    帳號顯示名稱（選填，方便辨認）
                    <input
                      {...FIELDS.saveAccountMapping.accountLabel}
                      aria-label="帳號顯示名稱"
                      value={mappingForm.accountLabel}
                      placeholder="例：同事姓名"
                      onChange={(e) => setMappingForm({ ...mappingForm, accountLabel: e.target.value })}
                      className={inputCls}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm">
                    對應人員
                    <select
                      aria-label="對應人員"
                      value={mappingForm.memberId}
                      onChange={(e) => { setMappingForm({ ...mappingForm, memberId: e.target.value }); setMappingError(""); }}
                      className={inputCls}
                    >
                      <option value="">選擇人員…</option>
                      {data.members.map((m) => (
                        <option key={m.id} value={m.id}>{m.displayName}{m.active ? "" : "（已停用）"}</option>
                      ))}
                    </select>
                  </label>
                </div>
                {data.viewer.accountId && (
                  <button
                    type="button"
                    className="mt-2 rounded-full bg-[var(--surface-alt)] px-4 py-1.5 text-sm"
                    onClick={() => {
                      setMappingError("");
                      setMappingForm({ ...mappingForm, accountKey: data.viewer.accountId ?? "", accountLabel: mappingForm.accountLabel || (data.viewer.name ?? "") });
                    }}
                  >
                    填入我自己的登入識別
                  </button>
                )}
                {mappingError && <p role="alert" className="mt-2 text-sm text-[var(--danger)]">{mappingError}</p>}
                <div className="mt-4 flex gap-3">
                  <button type="button" className="flex-1 rounded-full border border-[var(--border)] py-2.5" onClick={() => setMappingForm(null)}>
                    取消
                  </button>
                  <button
                    type="button"
                    className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
                    disabled={saveMapping.isPending}
                    onClick={() => {
                      if (!mappingForm.accountKey.trim()) { setMappingError("請輸入登入識別碼（或名稱）"); return; }
                      if (!mappingForm.memberId) { setMappingError("請選擇對應人員"); return; }
                      const memberName = data.members.find((m) => m.id === Number(mappingForm.memberId))?.displayName ?? "";
                      askConfirm({
                        title: mappingForm.id == null ? "新增登入帳號對應" : "編輯登入帳號對應",
                        body: `確定把「${mappingForm.accountLabel || mappingForm.accountKey}」對應到 ${memberName} 嗎？該帳號開啟空間時會自動強調 ${memberName} 的值日日。此變更會寫入操作紀錄。`,
                        confirmLabel: "確定儲存",
                        onConfirm: () =>
                          saveMapping.mutate(
                            {
                              id: mappingForm.id,
                              accountKey: mappingForm.accountKey.trim(),
                              accountLabel: mappingForm.accountLabel.trim(),
                              memberId: Number(mappingForm.memberId),
                            },
                            { onSuccess: () => { setMappingForm(null); invalidate(); } },
                          ),
                      });
                    }}
                  >
                    儲存對應
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-bold text-[var(--on-accent)]"
                onClick={() => { setMappingError(""); setMappingForm({ id: null, accountKey: "", accountLabel: "", memberId: "" }); }}
              >
                ＋ 新增對應
              </button>
            )}
            <p className="mt-3 text-xs leading-5 text-[var(--dim)]">
              對應表僅擁有者可維護與查看全表；其他人只看得到自己的對應結果。變更會寫入操作紀錄（識別碼遮罩顯示）。
            </p>
          </>
        ) : (
          <p className="text-sm text-[var(--dim)]">對應表由空間擁有者維護。</p>
        )}
      </section>

      <section className={sectionCls}>
        <h3 className="mb-3 flex items-center gap-1.5 font-bold"><BlossomMark />輪值推算設定</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            起始日期
            <input aria-label="起始日期" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={inputCls} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            起始人員
            <select aria-label="起始人員" value={startMemberId} onChange={(e) => setStartMemberId(e.target.value)} className={inputCls}>
              <option value="">順序第 1 位</option>
              {data.members.filter((m) => m.active).map((m) => (
                <option key={m.id} value={m.id}>{m.displayName}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="mt-3 flex cursor-pointer items-center gap-3 text-sm">
          <input type="checkbox" checked={skipSatSun} onChange={(e) => setSkipSatSun(e.target.checked)} className="h-5 w-5 accent-[#2f7d5b]" />
          跳過週末、週日
        </label>
        <button
          type="button"
          className="mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
          disabled={!startDate || updateSettings.isPending}
          onClick={() =>
            askConfirm({
              title: "更新輪值設定",
              body: `確定將輪值設定改為：起始 ${fmtZh(startDate)}、起始人員 ${startMemberId ? data.members.find((m) => m.id === Number(startMemberId))?.displayName ?? "" : "順序第 1 位"}、${skipSatSun ? "跳過週末、週日" : "不跳過週末、週日"}？所有日期的值日推算都會改變，此變更會寫入操作紀錄。`,
              confirmLabel: "確定更新",
              onConfirm: () =>
                withActor(() =>
                  updateSettings.mutate({
                    startDate,
                    startMemberId: startMemberId ? Number(startMemberId) : null,
                    skipSatSun,
                  }),
                ),
            })
          }
        >
          儲存設定
        </button>
      </section>

      <section className={sectionCls}>
        <h3 className="mb-1 flex items-center gap-1.5 font-bold"><BlossomMark />國定假日與補班</h3>
        <p className="mb-1 text-sm leading-6 text-[var(--dim)]">
          國定假日依 Google 行事曆「台灣的節慶假日」同步（僅「國定假日」放假跳過輪值；「假日節慶」照常輪值，月曆小字標示）。
          手動覆寫（自訂假日、照常上班/補班）優先於同步資料，重新同步不會洗掉。
        </p>
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-[var(--dim)]">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            最後同步：{data.holidaySync.syncedAt
              ? new Date(data.holidaySync.syncedAt).toLocaleString("zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })
              : "尚未同步（使用 2027 年種子清單）"}
            {data.holidaySync.note ? `・${data.holidaySync.note}` : ""}
          </span>
          {data.viewer.isOwner && (
            <button
              type="button"
              className="wood-button rounded-full bg-[var(--surface-alt)] px-4 py-1.5 text-sm font-medium disabled:opacity-50"
              disabled={syncHolidays.isPending}
              onClick={() => syncHolidays.mutate()}
            >
              立即同步
            </button>
          )}
        </p>

        <h4 className="mb-1 mt-4 font-bold">國定假日（同步）</h4>
        <ul className="divide-y divide-[var(--border)]">
          {data.holidays.filter((h) => h.kind === "holiday" && h.source !== "manual").map((h) => {
            const overridden = data.holidays.some((w) => w.kind === "workday" && w.date === h.date);
            return (
              <HolidayRow key={h.id} date={h.date} label={h.label}>
                {overridden ? (
                  <Badge>已標記照常上班</Badge>
                ) : (
                  <button
                    type="button"
                    aria-label={`標記${h.date}照常上班`}
                    className="ml-auto shrink-0 whitespace-nowrap wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm"
                    onClick={() =>
                      askConfirm({
                        title: "標記照常上班",
                        body: `確定將 ${fmtZh(h.date)}（${h.label}）標記為照常上班、照常輪值嗎？此變更會寫入操作紀錄，重新同步假日不會洗掉。`,
                        confirmLabel: "確定標記",
                        onConfirm: () => withActor(() => addWorkday.mutate({ date: h.date, label: "照常上班" })),
                      })
                    }
                  >
                    標記照常上班
                  </button>
                )}
              </HolidayRow>
            );
          })}
          {data.holidays.filter((h) => h.kind === "holiday" && h.source !== "manual").length === 0 && (
            <li className="py-2 text-sm text-[var(--dim)]">尚無同步假日資料。</li>
          )}
        </ul>

        <h4 className="mb-1 mt-5 font-bold">公司自訂假日</h4>
        <ul className="mb-3 divide-y divide-[var(--border)]">
          {data.holidays.filter((h) => h.kind === "holiday" && h.source === "manual").map((h) => (
            <HolidayRow key={h.id} date={h.date} label={h.label}>
              <button
                type="button"
                aria-label={`刪除自訂假日${h.date}`}
                className="ml-auto shrink-0 whitespace-nowrap wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm text-[var(--danger)]"
                onClick={() =>
                  askConfirm({
                    title: "刪除自訂假日",
                    body: `確定刪除公司自訂假日 ${fmtZh(h.date)}${h.label ? `（${h.label}）` : ""}嗎？此變更會寫入操作紀錄。`,
                    confirmLabel: "確定刪除",
                    onConfirm: () => withActor(() => deleteHoliday.mutate({ id: h.id })),
                  })
                }
              >
                刪除
              </button>
            </HolidayRow>
          ))}
          {data.holidays.filter((h) => h.kind === "holiday" && h.source === "manual").length === 0 && (
            <li className="py-2 text-sm text-[var(--dim)]">目前沒有自訂假日。</li>
          )}
        </ul>
        <div className="flex flex-wrap gap-2">
          <input aria-label="自訂假日日期" type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} className="rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5" />
          <input aria-label="自訂假日名稱" value={holidayLabel} onChange={(e) => setHolidayLabel(e.target.value)} placeholder="假日名稱（選填）" {...FIELDS.addHoliday.label} className="min-w-36 flex-1 rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5" />
          <button
            type="button"
            className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
            disabled={!holidayDate || addHoliday.isPending}
            onClick={() => withActor(() => addHoliday.mutate({ date: holidayDate, label: holidayLabel }, { onSuccess: () => { setHolidayDate(""); setHolidayLabel(""); invalidate(); } }))}
          >
            新增自訂假日
          </button>
        </div>

        <h4 className="mb-1 mt-5 font-bold">照常上班／補班日</h4>
        <p className="mb-2 text-sm text-[var(--dim)]">星期六補班或國定假日照常上班時標記，該日照常輪值。</p>
        <ul className="mb-3 divide-y divide-[var(--border)]">
          {data.holidays.filter((h) => h.kind === "workday").map((h) => (
            <HolidayRow key={h.id} date={h.date} label={h.label}>
              <button
                type="button"
                aria-label={`移除${h.date}照常上班標記`}
                className="ml-auto shrink-0 whitespace-nowrap wood-button rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-sm text-[var(--danger)]"
                onClick={() =>
                  askConfirm({
                    title: "移除照常上班標記",
                    body: `確定移除 ${fmtZh(h.date)} 的${h.label || "照常上班"}標記，回到假日/週末、週日規則嗎？此變更會寫入操作紀錄。`,
                    confirmLabel: "確定移除",
                    onConfirm: () => withActor(() => deleteWorkday.mutate({ id: h.id })),
                  })
                }
              >
                移除標記
              </button>
            </HolidayRow>
          ))}
          {data.holidays.filter((h) => h.kind === "workday").length === 0 && (
            <li className="py-2 text-sm text-[var(--dim)]">目前沒有照常上班／補班標記。</li>
          )}
        </ul>
        <div className="flex flex-wrap gap-2">
          <input aria-label="補班日期" type="date" value={workdayDate} onChange={(e) => setWorkdayDate(e.target.value)} className="rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5" />
          <input aria-label="補班說明" value={workdayLabel} onChange={(e) => setWorkdayLabel(e.target.value)} placeholder="說明（選填，如：補班日）" {...FIELDS.addWorkday.label} className="min-w-36 flex-1 rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5" />
          <button
            type="button"
            className="rounded-full bg-[var(--accent)] px-5 py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
            disabled={!workdayDate || addWorkday.isPending}
            onClick={() => withActor(() => addWorkday.mutate({ date: workdayDate, label: workdayLabel }, { onSuccess: () => { setWorkdayDate(""); setWorkdayLabel(""); invalidate(); } }))}
          >
            新增補班日
          </button>
        </div>

        {data.holidays.some((h) => h.kind === "festival") && (
          <>
            <h4 className="mb-1 mt-5 font-bold">假日節慶（照常輪值）</h4>
            <p className="text-sm leading-6 text-[var(--dim)]">
              {data.holidays.filter((h) => h.kind === "festival").map((h, i, all) => (
                <span key={h.id} className="inline-block">{`${fmtShort(h.date)} ${h.label}${i < all.length - 1 ? "・" : ""}`}</span>
              ))}
            </p>
          </>
        )}
      </section>

    </div>
  );
}

// ---------------- 日期詳情 ----------------
function DayDetail({
  date, data, today, memberById, onClose, onAssign, onClear, onSwapWith,
}: {
  date: string;
  data: State;
  today: string;
  memberById: (id: number | null | undefined) => Member | undefined;
  onClose: () => void;
  onAssign: (memberId: number) => void;
  onClear: () => void;
  onSwapWith: (other: string) => void;
}) {
  const day = data.monthDays.find((d) => d.date === date);
  const isTodayInfo = date === today;
  const memberId = day?.memberId ?? (isTodayInfo ? data.todayInfo.memberId : null);
  const isOverride = day?.isOverride ?? (isTodayInfo ? data.todayInfo.isOverride : false);
  const isDutyDay = day?.isDutyDay ?? (isTodayInfo ? data.todayInfo.isDutyDay : false);
  const reason = day?.reason ?? (isTodayInfo ? data.todayInfo.reason : "");
  const computed = memberById(day?.computedMemberId);
  const member = memberById(memberId);
  const [assignId, setAssignId] = useState<string>("");
  const [swapDate, setSwapDate] = useState<string>("");
  const inputCls = "w-full rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5";

  return (
    <Modal title={fmtZh(date)} onClose={onClose}>
      <div className="flex flex-col items-center text-center">
        {member ? (
          <>
            <SceneStage className="mb-3 w-full"><Tangyuan color={member.color} accessory={member.accessory} style={member.style} state={date === today ? "duty" : "idle"} size={130} label={member.displayName} seed={member.id} character={member.character} /></SceneStage>
            <p className="text-2xl font-black">{member.displayName}</p>
            <p className="mt-1 flex gap-1.5">
              {date === today && <Badge tone="danger">今日值日</Badge>}
              {isOverride ? <Badge tone="warn">指定人員</Badge> : <Badge tone="dim">依順序推算</Badge>}
            </p>
            {isOverride && computed && computed.id !== member.id && (
              <p className="mt-2 text-sm text-[var(--dim)]">原本推算為 {computed.displayName}</p>
            )}
          </>
        ) : (
          <>
            <p className="py-6 text-lg font-bold text-[var(--dim)]">非輪值日{reason ? `（${reason}）` : ""}</p>
            <p className="text-sm text-[var(--dim)]">仍可指定人員值日，指定後該日會強調顯示。</p>
          </>
        )}
      </div>

      <div className="mt-6 space-y-4">
        <div>
          <label className="mb-1 block text-sm font-bold" htmlFor="assign-member">指定值日人員</label>
          <div className="flex gap-2">
            <select id="assign-member" value={assignId} onChange={(e) => setAssignId(e.target.value)} className={inputCls}>
              <option value="">選擇人員…</option>
              {data.members.filter((m) => m.active).map((m) => (
                <option key={m.id} value={m.id}>{m.displayName}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={!assignId}
              className="shrink-0 rounded-full bg-[var(--accent)] px-5 py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
              onClick={() => onAssign(Number(assignId))}
            >
              指定
            </button>
          </div>
        </div>
        {isOverride && (
          <button type="button" onClick={onClear} className="w-full rounded-full border border-[var(--wood)] py-2.5 font-medium">
            取消指定，回到推算值{computed ? `（${computed.displayName}）` : ""}
          </button>
        )}
        {memberId != null && (
          <div>
            <label className="mb-1 block text-sm font-bold" htmlFor="swap-date">與另一天互換值日</label>
            <div className="flex gap-2">
              <input id="swap-date" type="date" value={swapDate} onChange={(e) => setSwapDate(e.target.value)} className={inputCls} />
              <button
                type="button"
                disabled={!swapDate || swapDate === date}
                className="shrink-0 wood-button rounded-full bg-[var(--surface-alt)] px-5 py-2.5 font-bold disabled:opacity-50"
                onClick={() => onSwapWith(swapDate)}
              >
                互換
              </button>
            </div>
          </div>
        )}
        {!isDutyDay && !isOverride && (
          <p className="text-xs text-[var(--dim)]">提醒：{reason || "非輪值日"}指定值日後，後續推算順序不變。</p>
        )}
      </div>
    </Modal>
  );
}

// ---------------- 人員表單 ----------------
function MemberForm({
  member, total, actorName, withActor, onClose, onError, invalidate,
}: {
  member: Member | null;
  total: number;
  actorName: string;
  withActor: (fn: () => void) => void;
  onClose: () => void;
  onError: (e: unknown) => void;
  invalidate: () => void;
}) {
  const [name, setName] = useState(member?.name ?? "");
  const [nickname, setNickname] = useState(member?.nickname ?? "");
  // style 為舊資料相容欄位（造形已無頭髮），編輯時原樣送回、不提供選擇
  const [style] = useState<"short" | "long">(member?.style ?? "short");
  const [color, setColor] = useState(member?.color ?? "#e3a008");
  const [accessory, setAccessory] = useState(member?.accessory ?? "cap");
  const [position, setPosition] = useState<number>(member ? member.sortOrder + 1 : total + 1);
  const [active, setActive] = useState(member?.active ?? true);
  const [nameError, setNameError] = useState("");
  const season = useTangyuanSeason();

  const save = useMutation({
    mutationFn: async () => {
      if (member) {
        return await api.updateMember({
          id: member.id, name: name.trim(), nickname: nickname.trim(), style, color, accessory, position, active,
          actorName: actorName || undefined,
        });
      }
      return await api.createMember({
        name: name.trim(), nickname: nickname.trim(), style, color, accessory, position,
        actorName: actorName || undefined,
      });
    },
    onSuccess: () => { invalidate(); onClose(); },
    onError,
  });

  const inputCls = "w-full rounded-xl border border-[var(--wood)] bg-[var(--surface)] px-3 py-2.5";
  return (
    <Modal title={member ? `編輯 ${member.displayName}` : "新增輪值人員"} onClose={onClose}>
      <div className="flex flex-col items-center">
        <SceneStage className="mb-2 w-full"><Tangyuan color={color} accessory={accessory} style={style} state="duty" size={120} label={nickname.trim() || name || "新湯圓"} seed={member?.id ?? position} character={member?.character} /></SceneStage>
        <p className="mb-2 text-sm font-medium text-[var(--accent)]">動作：{tangyuanActionLabel(member?.id ?? position, accessory, member?.character)}</p>
      </div>
      <div className="space-y-4">
        <label className="block text-sm font-bold">
          姓名
          <input
            {...FIELDS.createMember.name}
            aria-label="姓名"
            value={name}
            onChange={(e) => { setName(e.target.value); setNameError(""); }}
            placeholder="例：王小明"
            className={`${inputCls} mt-1 font-normal`}
          />
          {nameError && <span className="mt-1 block text-xs font-normal text-[var(--danger)]">{nameError}</span>}
        </label>
        <label className="block text-sm font-bold">
          暱稱（選填）
          <input
            {...FIELDS.createMember.nickname}
            aria-label="暱稱"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder="例：小明"
            className={`${inputCls} mt-1 font-normal`}
          />
          <span className="mt-1 block text-xs font-normal text-[var(--dim)]">畫面會優先顯示暱稱；留空則顯示姓名。</span>
        </label>
        <div>
          <p className="mb-1 text-sm font-bold">{season === "summer" ? "身體/裝扮顏色" : "帽子圍巾顏色"}</p>
          <div className="flex flex-wrap items-center gap-2">
            {COLOR_SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`${season === "summer" ? "身體/裝扮顏色" : "帽圍顏色"} ${c}`}
                onClick={() => setColor(c)}
                className={`h-9 w-9 rounded-full border ${color === c ? "ring-2 ring-[var(--accent)] ring-offset-2" : "border-[var(--wood)]"}`}
                style={{ backgroundColor: c }}
              />
            ))}
            <input aria-label="自訂顏色" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-9 w-12 cursor-pointer rounded-lg border border-[var(--wood)] bg-transparent" />
          </div>
        </div>
        <label className="block text-sm font-bold">
          配件
          <select aria-label="配件" value={accessory} onChange={(e) => setAccessory(e.target.value)} className={`${inputCls} mt-1 font-normal`}>
            {ACCESSORIES.map((a) => (
              <option key={a.key} value={a.key}>{season === "summer" ? a.summerLabel : a.label}</option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-bold">
          順序位置（第幾位）
          <input
            {...FIELDS.createMember.position}
            aria-label="順序位置"
            value={position}
            onChange={(e) => setPosition(Math.max(1, Number(e.target.value) || 1))}
            className={`${inputCls} mt-1 font-normal`}
          />
        </label>
        {member && (
          <label className="flex cursor-pointer items-center gap-3 text-sm font-bold">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[#2f7d5b]" />
            啟用（停用後不參與輪值推算）
          </label>
        )}
      </div>
      <div className="mt-6 flex gap-3">
        <button type="button" className="flex-1 rounded-full border border-[var(--wood)] py-2.5" onClick={onClose}>取消</button>
        <button
          type="button"
          className="flex-1 rounded-full bg-[var(--accent)] py-2.5 font-bold text-[var(--on-accent)] disabled:opacity-50"
          disabled={save.isPending}
          onClick={() => {
            if (!name.trim()) { setNameError("請輸入姓名"); return; }
            withActor(() => save.mutate());
          }}
        >
          {member ? "儲存變更" : "新增人員"}
        </button>
      </div>
    </Modal>
  );
}
