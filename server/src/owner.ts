/** 擁有者在畫面與操作紀錄上的名稱；獨立伺服器可用環境變數 OWNER_NAME 設定 */
export const OWNER_NAME = process.env.OWNER_NAME || "擁有者";

/** 清潔流程頁底部的提醒；獨立伺服器可用環境變數 CHECKLIST_NOTICE 設定 */
export const CHECKLIST_NOTICE =
  process.env.CHECKLIST_NOTICE || "※當日無法值日時，請自行協調代理人員。";
