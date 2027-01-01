# 更新說明（給 Muse）

請用本包的原始碼更新**既有**空間 `zhi-ri-sheng-lun-zhi-biao`，不要建立新空間，也不要重建資料庫。

## 步驟

1. 以本包的檔案更新 `client/src/`、`server/src/`、`drizzle/`、`docs/`、`README.md` 與 `README.en.md`。
   `package.json`、`bun.lock`、`bunfig.toml`、`space.json` 與 tsconfig 都沒有更動；若空間現有的版本較新，請保留現有的。
2. 套用新的 migration `drizzle/0010_member_nickname.sql`（`members` 新增 `nickname` 欄位，預設空字串）。
   它只新增欄位，不會改動既有資料。若空間已有其他編號 0010 的 migration，請改用下一個編號並同步更新 `drizzle/meta/_journal.json`。
3. 保留空間現有的 `app.db`。**不要匯入 `data/`**：那是 2027-01-01 的匯出備份，匯入會蓋掉之後的變更。
4. 用空間的建置工具重新建置並發布。

## 新增的檔案

- `client/src/decor.tsx`：窗景、木窗台、花飾等共用裝飾
- `client/src/livingRoom.tsx`：輪值順序場景的房間背景（冬季／夏季）
- `client/src/taipeiTime.ts`：台北時間
- `server/src/owner.ts`：擁有者顯示名稱與清潔流程提醒文字
- `drizzle/0010_member_nickname.sql`

## 功能變更

- 湯圓冬季、夏季造形與所有頁面、彈出視窗、小工具的視覺更新。
- 人員可設定暱稱（最多 10 字）；有暱稱顯示暱稱，沒有才顯示姓名。操作紀錄仍記錄姓名。
- 移除用文字（Prompt）調整湯圓造形與動畫的功能，以及 AI 解析每日上限。
  `members.character_json`、`members.character_prompt`、`settings.prompt_daily_limit` 與 `prompt_usage` 資料表保留但不再使用。
  曾用 Prompt 設定的動作、表情、速度會回到預設；顏色與配件不受影響。
- 輪值順序場景支援 11 人以上排位，走動路線不再擋到打盹的湯圓。
- Google 假日同步的觸發方式不變，回寫時改為只取代同步年份的資料，保留更早年份的假日，避免跨年後輪值順序位移。
- 同一天同時有手動與同步的假日時，顯示手動填的名稱。
- 修正月曆滑鼠拖曳、手機長按選人，以及「今日值日」與「我」外框重疊。

## 發布後請確認

- 六個分頁與小工具能開啟，人員與排班資料和更新前相同。
- 編輯人員可儲存暱稱。
- Google 假日同步仍可執行，手動新增的假日與補班日仍在。
