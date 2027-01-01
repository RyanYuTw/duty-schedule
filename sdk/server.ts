// 本機替代層：只實作本專案用到的 @hatch/space-sdk 伺服器介面。
import type { LibSQLDatabase } from "drizzle-orm/libsql";
import { z } from "zod";

export { z };

export type SpaceDb<S extends Record<string, unknown>> = LibSQLDatabase<S>;

interface Person { museId: string; name?: string | null }

export type Viewer =
  | { source: "peer"; isOwner: false; museId: string; name?: string | null }
  | {
      source: "local";
      isOwner: boolean;
      userId: string;
      ownerUserId: string;
      onBehalfOf?: Person;
      delegate?: boolean;
    };

export interface Ctx {
  viewer: Viewer | null;
  db<S extends Record<string, unknown>>(): SpaceDb<S>;
  invalidateQueries(): void;
  agent: {
    spawnTask(
      prompt: string,
      options?: { expectsAction?: string },
    ): Promise<{ ok: true } | { ok: false; error: string }>;
  };
}

export interface ActionDef<Req extends z.ZodType = z.ZodType, Res extends z.ZodType = z.ZodType> {
  description: string;
  request: Req;
  response: Res;
  handler(ctx: Ctx, args: z.output<Req>): Promise<z.input<Res>>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionsModule = Record<string, ActionDef<any, any>>;

export function defineAction<Req extends z.ZodType, Res extends z.ZodType>(
  def: ActionDef<Req, Res>,
): ActionDef<Req, Res> {
  return def;
}
