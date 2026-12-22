# CineDeal 電影優惠通｜Website V1.0

台中市一般 2D 電影票優惠篩選器，期末專題教學原型。

## 本機操作

解壓縮後直接用瀏覽器開啟 `index.html`，或在 VS Code 中使用 Live Server。
不需安裝 npm 套件，也不需要資料庫或 API 金鑰。

## 專案架構

- index.html：頁面結構（Header、Hero、篩選表單、結果、使用說明、Footer）
- style.css：基本版面、元件及 RWD
- color-tokens.css：CIS 品牌色彩變數
- brand-cis.css：品牌識別與元件視覺
- deals.js：20 筆虛構優惠資料
- script.js：篩選、排序、卡片生成、DOM 互動
- assets/：Logo、主視覺雙票圖形、Icon、favicon
- test-logic.js：純函式測試（已安裝 Node.js 時執行 `node test-logic.js`）

## GitHub

將本 ZIP 解壓後的「檔案與 assets 資料夾」全部放在新 Repository 根目錄（index.html 與 assets/ 必須同層）。
若要發佈網頁，可使用 GitHub Pages，選擇含 index.html 的分支及根目錄。
此包不含 ChatGPT Sites 專屬部署設定或 Git 憑證。

## 資料聲明

影城、信用卡及票價均為虛構教學資料，不提供真實優惠查詢或購票。
桌機互動及邏輯測試已確認；RWD 設定有待不同手機及瀏覽器實機測試。
