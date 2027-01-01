// 本機替代層：瀏覽器端 RPC、共用 QueryClient 與版面元件。
import { QueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import type { ActionDef, ActionsModule } from "./server";

export const spaceQueryClient = new QueryClient();

type Client<A extends ActionsModule> = {
  [K in keyof A]: A[K] extends ActionDef<infer Req, infer Res>
    ? (args: z.input<Req>) => Promise<z.output<Res>>
    : never;
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFn = (...args: any[]) => Promise<any>;
export type ApiRequest<C, K extends keyof C> = C[K] extends AnyFn ? Parameters<C[K]>[0] : never;
export type ApiResponse<C, K extends keyof C> = C[K] extends AnyFn ? Awaited<ReturnType<C[K]>> : never;

async function call(action: string, args: unknown): Promise<unknown> {
  const res = await fetch("./actions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action, args }),
  });
  const body = (await res.json()) as { data?: unknown; error?: string };
  if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
  return body.data;
}

export function createActionClient<A extends ActionsModule>(): Client<A> {
  return new Proxy({}, { get: (_t, action) => (args: unknown) => call(String(action), args) }) as Client<A>;
}

// 其他分頁寫入資料後重新查詢；開發模式重新打包後重新整理。
const events = new EventSource("./events");
events.addEventListener("invalidate", () => void spaceQueryClient.invalidateQueries());
events.addEventListener("reload", () => window.location.reload());

export interface SpaceViewerState {
  present: ReadonlyArray<{ id: string; name: string | null; role: string; owner: boolean }>;
}
const LOCAL_VIEWER: SpaceViewerState = { present: [] };
export function useSpaceViewer(): SpaceViewerState | null {
  return LOCAL_VIEWER;
}

export function SafeAreaTopScrim({ backgroundColor }: { backgroundColor: string }) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: "0 0 auto 0",
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor,
        zIndex: 50,
        pointerEvents: "none",
      }}
    />
  );
}
