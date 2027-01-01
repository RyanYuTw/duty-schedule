// 獨立伺服器（不需 Muse）。預設只監聽 127.0.0.1；通過驗證的請求都視為擁有者。
// 要在遠端主機對外提供時設定 HOST=0.0.0.0，並且必須設定 APP_PASSWORD。
import { createHash, timingSafeEqual } from "node:crypto";
import { watch } from "node:fs";
import { join, normalize } from "node:path";
import { z, type ActionsModule, type Ctx, type SpaceDb } from "@hatch/space-sdk";
import { buildClient, clientDist } from "@hatch/space-sdk/build";
import { Actions } from "../server/src/actions";
import { openDb } from "./db";
import { fetchHolidays } from "./holidays";

const port = Number(process.env.PORT ?? 3000);
const hostname = process.env.HOST || "127.0.0.1";
const password = process.env.APP_PASSWORD ?? "";
const loopback = ["127.0.0.1", "localhost", "::1"].includes(hostname);
if (!loopback && password.length < 12) {
  console.error("HOST 不是本機位址時，必須設定至少 12 個字元的 APP_PASSWORD，否則任何人都能修改資料。");
  process.exit(1);
}

const sha256 = (s: string) => createHash("sha256").update(s).digest();
/** 有設定密碼時以 HTTP Basic 驗證，帳號可任意填 */
function isAuthorized(req: Request): boolean {
  if (!password) return true;
  const [scheme, value = ""] = (req.headers.get("authorization") ?? "").split(" ");
  if (scheme?.toLowerCase() !== "basic") return false;
  const decoded = Buffer.from(value, "base64").toString("utf8");
  return timingSafeEqual(sha256(decoded.slice(decoded.indexOf(":") + 1)), sha256(password));
}
const actions: ActionsModule = Actions;
const db = await openDb();
await buildClient();

const streams = new Set<ReadableStreamDefaultController<string>>();
function broadcast(event: "invalidate" | "reload") {
  for (const s of streams) s.enqueue(`event: ${event}\ndata: 1\n\n`);
}

const ctx: Ctx = {
  viewer: { source: "local", isOwner: true, userId: "local-owner", ownerUserId: "local-owner" },
  db: <S extends Record<string, unknown>>() => db as unknown as SpaceDb<S>,
  invalidateQueries: () => broadcast("invalidate"),
  agent: {
    // Muse 由 agent 讀取日曆再回寫；獨立伺服器直接讀取公開日曆，走同一個回寫 action
    spawnTask: async (_prompt, options) => {
      if (options?.expectsAction !== "saveHolidaysFromAgent") return { ok: false, error: "獨立伺服器不支援這項背景作業" };
      try {
        await syncHolidays();
        return { ok: true };
      } catch (e) {
        console.error("假日同步失敗", e);
        return { ok: false, error: `${e instanceof Error ? e.message : String(e)}，沿用現有假日` };
      }
    },
  },
};

async function syncHolidays(): Promise<void> {
  const year = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric" }).format(new Date()));
  const feed = await fetchHolidays([year, year + 1]);
  const save = Actions.saveHolidaysFromAgent;
  await save.handler(ctx, save.request.parse({ ok: true, ...feed, note: `涵蓋 ${year}、${year + 1} 年（Google 公開日曆）` }));
}

async function handleAction(req: Request): Promise<Response> {
  // 要求 JSON：其他網站無法用簡單表單跨站寫入。
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return Response.json({ error: "需使用 application/json" }, { status: 415 });
  }
  try {
    const { action, args } = (await req.json()) as { action: string; args?: unknown };
    const def = Object.hasOwn(actions, action) ? actions[action] : undefined;
    if (!def) return Response.json({ error: `找不到 action：${action}` }, { status: 404 });
    const data = def.response.parse(await def.handler(ctx, def.request.parse(args ?? {})));
    return Response.json({ data });
  } catch (e) {
    const error = e instanceof z.ZodError
      ? e.issues.map((i) => i.message).join("；")
      : e instanceof Error ? e.message : String(e);
    console.error(e);
    return Response.json({ error }, { status: 400 });
  }
}

function handleEvents(): Response {
  let self: ReadableStreamDefaultController<string>;
  const stream = new ReadableStream<string>({
    start(c) {
      self = c;
      c.enqueue(": ok\n\n");
      streams.add(c);
    },
    cancel() {
      streams.delete(self);
    },
  });
  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
  });
}

const server = Bun.serve({
  hostname,
  port,
  idleTimeout: 0,
  async fetch(req) {
    const url = new URL(req.url);
    // 健康檢查供遠端主機使用，不含任何資料
    if (url.pathname === "/healthz") return new Response("ok");
    if (!isAuthorized(req)) {
      return new Response("需要密碼", { status: 401, headers: { "www-authenticate": 'Basic realm="duty-schedule", charset="UTF-8"' } });
    }
    // 沒有密碼時擋下 DNS rebinding：只接受本機網域。
    if (!password && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return new Response("Forbidden", { status: 403 });
    if (url.pathname === "/actions" && req.method === "POST") return handleAction(req);
    if (url.pathname === "/events") return handleEvents();
    const file = Bun.file(join(clientDist, normalize(url.pathname === "/" ? "/index.html" : url.pathname)));
    return (await file.exists())
      ? new Response(file, { headers: { "cache-control": "no-cache" } })
      : new Response("Not found", { status: 404 });
  },
});
console.log(`值日生輪值表：http://${loopback ? "localhost" : hostname}:${server.port}`);

if (process.argv.includes("--dev")) {
  let timer: Timer | undefined;
  watch(join(import.meta.dir, "../client/src"), { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      buildClient().then(() => broadcast("reload"), (e) => console.error(e));
    }, 100);
  });
}
