import { useEffect, useState } from "react";

export interface TaipeiClock {
  /** 0–24，含分鐘小數 */
  hours: number;
  /** HH:MM */
  label: string;
}

/** 台北時間的小時數與 HH:MM */
function taipeiClock(now: Date): TaipeiClock {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const h = get("hour") % 24;
  const m = get("minute");
  return {
    hours: h + m / 60,
    label: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`,
  };
}

/** 窗外天色與掛鐘用的台北時間，每分鐘（對齊整分）自動更新 */
export function useTaipeiClock(): TaipeiClock {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let interval: number | undefined;
    const tick = () => setNow(new Date());
    const toNextMinute = 60_000 - (Date.now() % 60_000) + 50;
    const timeout = window.setTimeout(() => {
      tick();
      interval = window.setInterval(tick, 60_000);
    }, toNextMinute);
    return () => {
      window.clearTimeout(timeout);
      if (interval != null) window.clearInterval(interval);
    };
  }, []);
  return taipeiClock(now);
}
