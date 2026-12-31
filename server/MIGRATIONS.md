# CineDeal M2-05｜資料庫版本管理

本階段只提交版本管理程式。不要在 API 啟動時執行遷移。正式的本機建表留到 M2-06。此版拒絕 staging 和 Render，M2-08 再設計雲端遷移流程。

## 本機操作

在 server 目錄以 Node 26 執行 npm ci。先執行 npm.cmd run test:migrations 及 npm.cmd test，不需要資料庫密碼。

M2-06 先備份，確認 127.0.0.1:5432 的 cinedeal_dev，請管理者建立非超級使用者 cinedeal_migrator，授予該資料庫 CONNECT、CREATE，允許使用 public 並確認無不受信任的角色能在 public 建立物件。請管理者預先在 public 安裝 btree_gist，或允許該帳號安裝此受信任擴充。勿授予 cinedeal_app 遷移權限。應用程式的查詢和寫入授權尚未開放。

在 PowerShell 用暫時環境變數傳入獨立密碼。不要沿用 API 密碼、寫入 Git 或貼出密碼。

~~~powershell
$cred = Get-Credential -UserName cinedeal_migrator -Message 'Local migration'
try {
  $env:CINEDEAL_MIGRATION_PASSWORD = $cred.GetNetworkCredential().Password
  npm.cmd run db:status
  # 確認 pending 後，僅於 M2-06 執行下列兩行
  # npm.cmd run db:up
  # npm.cmd run db:status
} finally {
  Remove-Item Env:CINEDEAL_MIGRATION_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable cred
}
~~~

狀態查詢使用唯讀交易，不自動建表。up 在同一交易依序套用所有待辦版本，重跑不重複執行。遇錯停止並回滾，先查狀態再修正。若中途斷線請先查狀態。每次先查狀態。若最新版本是 002_credit_code，僅在隔離測試庫執行 npm.cmd run db:down -- 002_credit_code，這會撤除信用卡代碼保護。確認最新版本為 001_core 且九表皆空後，才能執行 npm.cmd run db:down -- 001_core。每次僅撤回指定的最新版本。001 會鎖定九張表，若任一表有資料便拒絕，不使用 CASCADE。保留共用擴充與空的 cinedeal_meta.migrations。已有資料時先備份並新增修正版本，不清空資料。

## 版本規則

- 001_core 是 M2-04 九表基線。002_credit_code 禁止改入或改出 credit，允許修改顯示名稱。若舊資料中非信用卡方案已綁卡，升版以 CD003 中止，需先核對原始方案和卡別，不自動修復。下一版採 003_name.up.sql 和 003_name.down.sql，編號連續。SQL 檔由團隊審查，不得自行控制交易、修改版本表或使用非交易式語句。
- cinedeal_meta.migrations 記錄版本、兩份檔案的 SHA-256 及套用時間。換行統一為 LF。已套用的版本不可改名、刪除或改內容。若校驗失敗，從相同 Git 提交還原檔案，勿手改版本表。檔案校驗不會發現人工修改的資料表結構。
- 交易鎖序列化遷移。等待鎖 5 秒，單一陳述式上限 60 秒。每版自行設定 search_path 或使用完整 schema 名稱。
- 業務寫入需由可信任後端設定交易內的 cinedeal.actor_id，參閱 M2-04。API 角色不可直接寫歷史表，後續以受控寫入流程開放。此版無管理員、優惠種子或登入機制。

## 整合測試（非必要，僅限全新拋棄式叢集）

migration-integration.js 不使用一般 5432 連線。另起完全空白的 PostgreSQL 18，僅監聽 127.0.0.1:55829，需有 btree_gist 可用。用隨機 64 位小寫十六進位字串作為測試 postgres 密碼，經 CINEDEAL_TEST_PASSWORD 傳入。執行 node migration-integration.js。程式建立測試角色、測試庫與模擬資料，測後銷毀專用叢集，不要指向共用環境。不要開啟 SQL 全文記錄。測項涵蓋錯誤角色、失敗回滾、併發升版、校驗、指定版本、降版重建及有資料時拒絕降版。

整合測試獨立驗證 001 空庫回滾及有資料時拒絕回滾，再動態載入完整版本，驗證併發升版、最新版本降版與重套，最後驗證銀行停用、保留代碼雙向保護（CD002）及顯示名稱修改。
