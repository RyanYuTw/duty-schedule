// 產生 Muse 用的 ZIP：共用的原始碼加上 muse/ 內的平台專用設定。
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import space from "../space.json";

const root = join(import.meta.dir, "..");
const out = join(root, "dist", `${space.slug}.zip`);
const staging = mkdtempSync(join(tmpdir(), "muse-"));
const target = join(staging, space.slug);

const SHARED = ["README.md", "README.en.md", "client", "server", "drizzle", "data", "docs", "icon.webp", "space.json", "tsconfig.base.json"];
const skip = (path: string) =>
  ["dist", "node_modules", ".DS_Store"].includes(basename(path)) || basename(path).startsWith(".tsbuildinfo");

try {
  mkdirSync(target);
  for (const name of SHARED) cpSync(join(root, name), join(target, name), { recursive: true, filter: (src) => !skip(src) });
  cpSync(join(root, "muse"), target, { recursive: true, filter: (src) => !skip(src) }); // package.json 等以 Muse 版為準
  const overlay = join(root, "private"); // 不進 Git 的真實資料，路徑與專案相同
  if (existsSync(overlay)) cpSync(overlay, target, { recursive: true, filter: (src) => !skip(src) });
  else console.warn("沒有 private/：更新包只含虛構範例資料");
  mkdirSync(join(root, "dist"), { recursive: true });
  if (existsSync(out)) rmSync(out); // zip 會併入既有檔案，先移除舊包
  const zip = Bun.spawnSync(["zip", "-rqX", out, space.slug], { cwd: staging, stderr: "inherit" });
  if (!zip.success) throw new Error("打包失敗：需要系統的 zip 指令");
  console.log(`已產生 Muse 更新包：${out}`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
