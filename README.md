# 值日生輪值表

繁體中文｜[English](README.en.md)

用湯圓角色呈現每日清潔值日的輪值表：自動推算值日生、拖曳互換、清潔流程與操作紀錄。
同一份原始碼可以在本機、遠端主機與 Muse 空間執行。

## 輪值順序動畫

成員坐在自己的位置，偶爾離座看風景、喝咖啡、喝水、在沙發打盹、伸懶腰或找人聊天。圖中姓名皆為虛構。

| 冬季（11–2 月） | 夏季（3–10 月） |
|---|---|
| ![冬季的輪值順序場景：戴毛帽與圍巾的湯圓，窗外是夕陽山景](docs/order-winter.gif) | ![夏季的輪值順序場景：穿條紋背心、戴草帽的湯圓，窗外是海灣](docs/order-summer.gif) |

## 功能

- **今日**：今日值日人員、非輪值日原因、下一位預告。
- **月曆**：整月輪值；點日期可指定或取消指定值日人員，拖曳或點選兩天可互換。
- **輪值順序**：拖曳、點選或長按兩位即可互換；可新增、編輯、停用、刪除人員。可設定暱稱，有暱稱時優先顯示。
- **清潔流程**：每日清潔項目的新增、編輯、刪除與排序。
- **操作紀錄**：記錄每次變更的操作者、時間與前後內容，可篩選。
- **設定**：輪值起始日與人員、跳過週末、假日與補班、造形季節、登入帳號對應。
- **小工具**：顯示今日與下一位值日（Muse）。

## 執行方式

| 環境 | 啟動 | 登入 | Google 假日同步 |
|---|---|---|---|
| 本機 | `bun run start` | 無，只接受本機連線 | 有，直接讀取公開日曆 |
| 遠端主機 | `HOST=0.0.0.0 APP_PASSWORD=… bun run start` | 共用密碼 | 有，直接讀取公開日曆 |
| Muse | `bun run pack:muse` 後更新空間 | 平台帳號 | 有，由 Muse 讀取 |

假日來自 Google 的公開日曆「台灣的節慶假日」，不需要登入或 API 金鑰，但伺服器要能連到 `calendar.google.com`。開啟網頁時，距離上次同步超過 20 小時會自動更新當年與次年的假日，也可以在設定頁按「立即同步」。手動新增的假日與補班日不會被覆蓋；同步失敗時沿用現有資料。

### 本機

需要 [Bun](https://bun.sh) 1.3 以上。

```bash
bun install
bun run start        # http://localhost:3000
```

### 遠端主機

```bash
bun install --frozen-lockfile
HOST=0.0.0.0 PORT=3000 APP_PASSWORD='至少 12 個字元的密碼' DB_PATH=/var/lib/duty-schedule/app.db bun run start
```

- `HOST` 不是本機位址時必須設定 `APP_PASSWORD`，否則不會啟動。瀏覽器會要求登入，帳號可任意填。
- 請在前面加上 HTTPS 反向代理；密碼以 HTTP Basic 傳送，沒有 HTTPS 會以明文傳輸。
- 知道密碼的人都有擁有者權限，操作紀錄也都記在同一個名稱下，無法分辨是誰。
- `DB_PATH` 的資料夾必須先建立，並放在會保留的磁碟上。
- `/healthz` 供健康檢查使用，不需密碼。

### Muse

```bash
bun run pack:muse    # 產生 dist/zhi-ri-sheng-lun-zhi-biao.zip
```

把 ZIP 交給 Muse 更新既有空間，步驟見包內的 `MUSE-UPDATE.md`（原始檔在 `muse/`）。
Muse 專用的 `package.json` 與鎖定檔也在 `muse/`，打包時會自動換上。需要系統的 `zip` 指令。

## 環境變數

| 變數 | 預設 | 用途 |
|---|---|---|
| `PORT` | `3000` | 連接埠 |
| `HOST` | `127.0.0.1` | 監聽位址 |
| `APP_PASSWORD` | 無 | 存取密碼，遠端必填，至少 12 個字元 |
| `DB_PATH` | `./local.db` | SQLite 檔案位置 |
| `OWNER_NAME` | `擁有者` | 擁有者在畫面與操作紀錄上的名稱 |
| `CHECKLIST_NOTICE` | 通用提醒 | 清潔流程頁底部的提醒文字 |

可以寫在 `.env`，範例見 `.env.example`。

## 開發

```bash
bun run dev          # 前端自動重新整理，後端自動重啟
bun run typecheck
```

| 路徑 | 內容 |
|---|---|
| `client/src/App.tsx`、`Widget.tsx` | 主畫面、小工具 |
| `client/src/tangyuan.tsx` | 湯圓造形、配件與表情（SVG） |
| `client/src/breaks.tsx` | 場景座位、休息點、走動路線與活動標籤 |
| `client/src/livingRoom.tsx`、`decor.tsx` | 房間背景、各頁共用裝飾 |
| `client/src/theme.css` | 主題色彩與動畫 |
| `server/src/actions.ts`、`schema.ts` | 後端功能、資料表定義 |
| `drizzle/` | 資料庫 migrations |
| `data/` | 首次啟動時匯入的虛構範例資料 |
| `private/` | 真實資料，不進 Git；路徑與專案相同，匯入與打包 Muse 時優先使用 |
| `local/`、`sdk/` | 獨立伺服器、`@hatch/space-sdk` 替代層（本機與遠端用） |
| `muse/` | Muse 專用設定與更新說明 |

## 資料

- 首次啟動會建立資料庫並匯入 `private/data/`；沒有的話匯入 `data/` 的虛構範例。之後的變更只存在資料庫。有新的 migration 時，啟動會自動升級並保留資料。
- 備份時先停止伺服器，再複製資料庫檔案。
- `*.db`、`private/` 與 `.env` 不會提交到 Git。請勿把真實人員資料放進 `data/` 或原始碼。
