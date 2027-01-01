import { join } from "node:path";
import tailwind from "bun-plugin-tailwind";

const root = join(import.meta.dir, "..");
export const clientDist = join(root, "client/dist");

export async function buildClient(): Promise<void> {
  const result = await Bun.build({
    entrypoints: [join(root, "client/index.html")],
    outdir: clientDist,
    minify: true,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [tailwind],
  });
  if (!result.success) throw new AggregateError(result.logs, "前端打包失敗");
}
