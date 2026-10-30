# 任務追蹤清單 (Task List) - 電子公文自動歸檔 Chrome 擴充功能

- [x] **階段一：專案基礎建設與設定**
  - [x] 建立獨立專案資料夾與 Git 初始化 (`Doc-Auto-Archive-Chrome-extension`) <!-- id: 1.1 -->
  - [x] 建立 Manifest V3 核心設定檔 (`manifest.json`) <!-- id: 1.2 -->
  - [x] 遷移並建立分類號大辭典資料庫 (`data/master_categories.js`) <!-- id: 1.3 -->
  - [x] 生成標準擴充功能圖示 (`icons/icon16.png`, `icon48.png`, `icon128.png`) <!-- id: 1.4 -->

- [x] **階段二：側邊欄操作面板 (Side Panel UI)**
  - [x] 設計現代美觀的 HTML 側邊欄面板 (`sidepanel/sidepanel.html`) <!-- id: 2.1 -->
  - [x] 側邊欄 CSS 樣式與響應式排版 (`sidepanel/sidepanel.css`) <!-- id: 2.2 -->
  - [x] 側邊欄主邏輯與資料綁定 (`sidepanel/sidepanel.js`) <!-- id: 2.3 -->

- [x] **階段三：網頁核心注入與動態歸檔邏輯 (Content Script)**
  - [x] 實作極速公文清單讀取與唯一鍵去重 (`content/content.js`) <!-- id: 3.1 -->
  - [x] 實作「第一頁優先動態補位消費演算法」與自動回首頁邏輯 <!-- id: 3.2 -->
  - [x] 實作 6 步驟自動歸檔（iCheck 勾選、存查、附件秒關、分類/案號填寫、存檔送出） <!-- id: 3.3 -->
  - [x] 建立 MAIN 作用域橋接腳本，直接調用原生 JS 函數 (`content/main-world-bridge.js`) <!-- id: 3.4 -->

- [x] **階段四：背景服務與分頁監控 (Background Service Worker)**
  - [x] 實作 `background/service-worker.js` 協調側邊欄與分頁通訊 <!-- id: 4.1 -->
  - [x] 實作附檔分頁監聽與自動關閉機制 <!-- id: 4.2 -->

- [x] **階段五：IDE 測試輔助環境與本地 Mock**
  - [x] 建立公文系統模擬測試頁面 (`mock/test_harness.html`) <!-- id: 5.1 -->
  - [x] 編寫 README 說明文件與 IDE 即時測試除錯指南 (`README.md`) <!-- id: 5.2 -->
