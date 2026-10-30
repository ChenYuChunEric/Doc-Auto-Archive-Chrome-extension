# 🏛️ 臺北市電子公文自動歸檔小幫手 (Chrome Extension) `v2.0`

專為 **臺北市政府及所屬各級機關、學校行政同仁** 設計的現代化「電子公文自動歸檔瀏覽器擴充功能（Chrome Extension）」。

採用 **Google Chrome 官方側邊欄 (Side Panel)** 與 **Manifest V3** 架構，徹底解決舊版 Python/Selenium 的視窗跳轉、分頁捕捉失敗、跨頁重複讀取與等待卡頓問題，實現「左邊審核公文、右邊一鍵智慧歸檔」！

---

## ✨ 核心特色與 v2.0 重大升級

1. **Chrome 官方原生側邊欄 (Side Panel)**：
   * 點擊瀏覽器右上角圖示即可於右側滑出控制面板，不遮擋任何公文網頁內容。
2. **唯一鍵去重機制 (Deduplication Map)**：
   * 以公文文號（`doc_id`）為唯一 Key 進行資料結構級別的防護，跨頁掃描絕不發生「一案多筆」重複抓取問題。
3. **第一頁優先動態補位消費演算法 (First-Page First Strategy)**：
   * 完美適應公文歸檔後「後面項目自動往前遞補」的動態特性。歸檔開始前自動確保回歸第 1 頁，後續公文如輸送帶般自動補位至第 1 頁連續歸檔，翻頁迷航率為 0。
4. **毫秒級極速 DOM 讀取與事件驅動 (`MutationObserver`)**：
   * 同進程原生 DOM 操作，讀取效率從原本的數秒縮減至 10 毫秒；徹底淘汰盲目等待（`time.sleep`）。
5. **IDE 免安裝即時測試除錯 (Local Mock Environment)**：
   * 內建 `mock/test_harness.html` 完整模擬公文系統之結構與動態補位，在 IDE 內修改代碼存檔即生效，無需登入真實系統、不怕消耗正式公文！

---

## 📁 專案檔案結構

```text
Doc-Auto-Archive-Chrome-extension/
├── manifest.json              # Chrome 擴充功能核心清單 (Manifest V3)
├── background/
│   └── service-worker.js      # 背景服務：管理側邊欄呼叫與附件分頁自動秒關
├── content/
│   ├── content.js             # 頁面核心注入：極速 DOM 抓取、iCheck 勾選、歸檔流程
│   └── main-world-bridge.js   # 網頁主環境橋接器：直接呼叫公文系統原生 doSave()、doConfirmSave()
├── sidepanel/
│   ├── sidepanel.html         # 現代化側邊欄介面
│   ├── sidepanel.css          # 側邊欄高質感樣式
│   └── sidepanel.js           # 側邊欄控制器：清單渲染、即時日誌、批次任務排程
├── data/
│   └── master_categories.js   # 近百項公務權威分類號大辭典與預設常用清單
├── mock/
│   └── test_harness.html      # 本地模擬測試頁面 (含 20 筆公文跨頁與動態補位模擬)
├── icons/                     # 擴充功能標準圖示 (16x16, 48x48, 128x128)
├── implement_plan.md          # 繁體中文實施計畫
└── task.md                    # 繁體中文任務追蹤清單
```

---

## 🚀 如何在 10 秒內載入並開始測試？

### 步驟 A：在 Chrome 瀏覽器掛載擴充功能（僅需做一次，存檔即生效）
1. 開啟 Google Chrome 瀏覽器，在網址列輸入：
   ```text
   chrome://extensions/
   ```
2. 開啟右上角的 **「開發者模式 (Developer mode)」** 開關。
3. 點擊左上角的 **「載入未封裝項目 (Load unpacked)」** 按鈕。
4. 選擇本專案資料夾：
   `z:\我的雲端硬碟\Antigravity_Sync\global_project\Doc-Auto-Archive-Chrome-extension`
5. 看到「臺北市電子公文自動歸檔小幫手」出現在清單中即掛載成功！

---

### 步驟 B：使用本機 Mock 頁面進行「零成本極速測試」
1. 在 Chrome 中直接開啟本地測試檔案（或將檔案拖入 Chrome）：
   ```text
   z:\我的雲端硬碟\Antigravity_Sync\global_project\Doc-Auto-Archive-Chrome-extension\mock\test_harness.html
   ```
2. 點擊瀏覽器工具列上的擴充功能圖示（拼圖圖示 ➔ 點擊「公文歸檔小幫手」），右側會優雅滑出 **側邊欄 (Side Panel)**。
3. **體驗三步驟全自動歸檔**：
   * 點擊 **「📥 抓取待結案公文清單」**：瞬間載入公文清單。
   * 於上方選擇分類號，點擊 **「全部套用」**。
   * 點擊 **「⚡ 確認分類，開始批次歸檔！」**：
     * 您會看到左側網頁的公文逐筆被自動勾選、點開存查、自動選取分類號與案次號、確定存檔！
     * 每歸檔一筆，後面的公文會自動往前遞補，進度條與右下角即時日誌面板同步跳動！

---

### 步驟 C：在正式「臺北市政府電子公文系統」中使用
1. 在 Chrome 中正常登入公文系統並進入 **「待結案」** 頁面。
2. 點擊開啟右側擴充功能側邊欄。
3. 點擊「抓取待結案公文清單」➔ 設定分類 ➔ 開始自動歸檔！
4. 若遇憑證簽章流程，於彈出視窗輸入 PIN 碼完成簽章即可。

---

## 🛠️ 開發與維護指南

* **修改代碼即時生效**：
  * 在 IDE 修改 `sidepanel/` 或 `content/` 中的任何代碼後，只需在側邊欄上按右鍵選擇「重新載入框架」，或在 `chrome://extensions/` 點擊重新整理按鈕即可，完全不需重新編譯或重裝！
* **常用分類自訂**：
  * 點擊側邊欄底部的 **「⚙️ 管理常用分類號清單」**，可直接輸入各科室常用的 8 碼分類號並存檔，設定會自動同步儲存至瀏覽器本地。
