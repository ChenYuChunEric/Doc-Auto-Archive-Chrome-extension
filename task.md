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

- [x] **階段六：常用分類號自訂三大升級功能 (進階個人化管理)**
  - [x] 升級 `sidepanel/sidepanel.html` 分類管理視窗：新增標籤導航、全名單辭典區、搜尋框與匯出匯入區 <!-- id: 6.1 -->
  - [x] 升級 `sidepanel/sidepanel.css` 樣式：美化標籤切換、清單條目、搜尋輸入、刪除圖示與按鈕狀態 <!-- id: 6.2 -->
  - [x] 實作全名單字典瀏覽、關鍵字即時搜尋篩選與新增功能 (`sidepanel/sidepanel.js`) <!-- id: 6.3 -->
  - [x] 實作常用清單自訂管理（刪除項目、清空、重設為預設） <!-- id: 6.4 -->
  - [x] 實作備份匯出 (JSON/TXT 下載與複製) 及檔案/文字匯入功能 <!-- id: 6.5 -->
  - [x] 整合與本地儲存同步 (`chrome.storage.local`) 及測試驗證 <!-- id: 6.6 -->

- [x] **階段七：身分群組標籤、公文登入跳轉與跨頁歸檔狀態機徹底升級 (v2.1)**
  - [x] 預設分類號調整為指定 4 項核心資訊檔號 (`03750401` ~ `03750404`) <!-- id: 7.1 -->
  - [x] 實作自定義分類群 (Group) / 身分標籤切換與管理體系 <!-- id: 7.2 -->
  - [x] 實作點擊側邊欄標題與捷徑一鍵跳轉至公文系統登入頁面 (`https://edoc.gov.taipei/`) <!-- id: 7.3 -->
  - [x] 徹底重構 Content Script 跨頁面自動接力狀態機（雙模態支援：跳轉頁面與原頁彈窗） <!-- id: 7.4 -->
  - [x] 確保進入歸檔頁後點選附件歸檔（開新分頁由背景秒關）、選分類號、選案次號、點確定存檔全自動連續執行 <!-- id: 7.5 -->

- [x] **階段八：真實歸檔流程精準對齊、自然人憑證防假跑與時序穩定性修復 (v2.2)**
  - [x] 徹底根除假跑：嚴格鎖定狀態機，點擊「確定存檔」後進入 `WAITING_CERT_SIGN`，直到使用者輸入憑證 PIN 碼完成簽章並真實返回清單頁，方可推進下一筆 <!-- id: 8.1 -->
  - [x] 對齊三大精準官方 XPath：存查按鈕 `/html/body/form/div[3]/div/div[1]/span[2]/input`、附件歸檔 `/html/body/form/table[2]/tbody/tr/td/span/input[5]`、確定存檔 `/html/body/form/table[2]/tbody/tr/td/span/input[2]` <!-- id: 8.2 -->
  - [x] 實作「檔號」與「案次號」下拉選單智慧匹配與連動觸發機制，並加入 1.2 秒 AJAX 載入緩衝 <!-- id: 8.3 -->
  - [x] 解決開啟 Extension 時序問題：支援任意順序開啟，加入智慧公文分頁錨定與 frame 穿透重試機制 <!-- id: 8.4 -->
  - [x] 背景附檔秒關強化：點擊附件歸檔時預先通知 Service Worker 開啟 5 秒鎖定視窗，100% 秒關彈出分頁 <!-- id: 8.5 -->
  - [x] 全面升級本地模擬環境 (`mock/test_harness.html`)，100% 還原真實公文系統 DOM、XPath 與自然人憑證簽章流程 <!-- id: 8.6 -->

- [x] **階段九：iCheck 勾選反轉與狀態同步徹底修復 (v2.3)**
  - [x] 根除 Double-click 反轉 Bug：移除多餘的 MouseEvent click 派發，避免 Checkbox 勾選後瞬間被取消 <!-- id: 9.1 -->
  - [x] MAIN World 作用域 iCheck 原生同步：透過 script 標籤注入直接呼叫 `window.$(el).iCheck('check')`，滿足公文系統內部選中判定 <!-- id: 9.2 -->
  - [x] 點擊 `ins.iCheck-helper` 與容器：同步更新畫面上的方框打勾視覺狀態 <!-- id: 9.3 -->
  - [x] 400ms 狀態更新等待與防呆驗證機制：徹底消除「至少需勾選一筆清單!!」警示彈窗 <!-- id: 9.4 -->

- [x] **階段十：待結案清單防搶跑雙鐵鎖與存查前核取數量硬核校驗 (v2.4)**
  - [x] 徹底消除點擊抓取時的誤觸存查：清單頁面嚴格禁止由 `onPageReady` 或定時器發起存查點擊，點擊抓取時發送 `STOP_ARCHIVE_SESSION` 廣播 <!-- id: 10.1 -->
  - [x] 清單啟動單一權威化：首筆公文勾選與點擊存查 100% 必須由 Side Panel 點擊「確認分類，開始批次歸檔」帶有 `TRIGGER_BY_USER` 狀態時才允許啟動 <!-- id: 10.2 -->
  - [x] 存查前核取數量硬核門檻：點擊【存查】前嚴格校驗 `checkedCount > 0`，若數量為 0 絕對禁止點擊按鈕，徹底消滅「至少需勾選一筆清單!!」彈窗 <!-- id: 10.3 -->
  - [x] 重構原生純淨 `selectTargetDocument`：平滑滾動、焦點、原生單次點擊、外層單元格輔助觸發與 350ms 狀態驗證 <!-- id: 10.4 -->

- [x] **階段十一：存查歸檔作業表單主動輪詢引擎與五重喚醒機制 (v2.5)**
  - [x] 實作 `pollForArchiveForm` 25 秒主動輪詢引擎：每 350ms 監聽存查表單就緒狀態，徹底根除同頁或跳轉延遲卡住 <!-- id: 11.1 -->
  - [x] 點擊【存查】後立即啟動輪詢：即使導航未觸發全頁 reload，依然能精準捕捉歸檔表單 DOM <!-- id: 11.2 -->
  - [x] 寬鬆化 `isArchiveFormPage` 特徵庫：涵蓋官方三大按鈕、關鍵下拉選單與頁面文字特徵 <!-- id: 11.3 -->
  - [x] Sidepanel 看門狗心跳機制：每 2.5 秒檢查並喚醒跨 Frame 表單，確保附件歸檔、檔號選單、案次選單、確定存檔流暢連續執行 <!-- id: 11.4 -->
