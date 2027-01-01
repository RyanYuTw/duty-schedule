// Bun macro：打包時從 actions 的 zod schema 取出輸入欄位限制，前端不會帶入後端程式。
import { z } from "zod";
import type { ActionDef, ActionsModule } from "./server";

export interface FieldProps {
  type?: "number";
  maxLength?: number;
  min?: number;
  max?: number;
}
type Fields<A extends ActionsModule> = {
  [K in keyof A]: A[K] extends ActionDef<infer Req, infer _Res>
    ? { [F in keyof z.input<Req>]-?: FieldProps }
    : never;
};

interface JsonProp { type?: string; maxLength?: number; minimum?: number; maximum?: number; anyOf?: JsonProp[] }

function toProps(prop: JsonProp): FieldProps {
  const p = prop.anyOf?.find((x) => x.type !== "null") ?? prop;
  if (p.type === "integer" || p.type === "number") {
    return {
      type: "number",
      ...(p.minimum !== undefined && p.minimum > Number.MIN_SAFE_INTEGER && { min: p.minimum }),
      ...(p.maximum !== undefined && p.maximum < Number.MAX_SAFE_INTEGER && { max: p.maximum }),
    };
  }
  return p.maxLength === undefined ? {} : { maxLength: p.maxLength };
}

async function load(): Promise<Record<string, Record<string, FieldProps>>> {
  const path = "../server/src/actions";
  const { Actions } = (await import(path)) as { Actions: ActionsModule };
  const out: Record<string, Record<string, FieldProps>> = {};
  for (const [name, def] of Object.entries(Actions)) {
    const json = z.toJSONSchema(def.request, { io: "input", unrepresentable: "any" }) as {
      properties?: Record<string, JsonProp>;
    };
    out[name] = Object.fromEntries(Object.entries(json.properties ?? {}).map(([k, v]) => [k, toProps(v)]));
  }
  return out;
}

/** Bun 打包時會等待 macro 的 Promise 並內嵌結果，因此前端看到的是解析後的值。 */
export function actionFields<A extends ActionsModule>(): Fields<A> {
  return load() as unknown as Fields<A>;
}
