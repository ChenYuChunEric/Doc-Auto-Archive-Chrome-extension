# 實施計畫 (Implementation Plan) - 電子公文自動歸檔 Chrome 擴充功能

## 1. 專案背景與目標

本專案旨在將原先基於 **Python + Selenium + Tkinter** 的「臺北市政府電子公文自動歸檔系統」全面重構為基於 **Chrome Extension (Manifest V3)** 架構的現代瀏覽器擴充功能。

新版本採用 **Chrome 官方側邊欄 (Side Panel)** 設計，解決舊版痛點：
1. **多頁重複抓取問題**：透過 `Map<string, DocItem>` 唯一 ID 鍵值在資料結構層面徹底杜絕重複項目。
2. **歸檔跨頁卡住問題**：實作「第一頁優先消費策略 (First-Page First Strategy)」，完美適應公文歸檔後後續項目向前遞補的物理特性，並在歸檔前自動確保回到第 1 頁。
3. **讀取緩慢問題**：改用瀏覽器同進程原生 DOM 操作與 `MutationObserver` 零延遲事件驅動，抓取效率提升 5~10 倍。
4. **開發除錯體驗**：支援「載入未封裝項目 (Load Unpacked)」與本地 Mock 測試頁面，在 IDE 內存檔即生效，無需打包編譯安裝。

---

## 2. 技術架構與模組設計

```mermaid
flowchart LR
    subgraph Chrome 擴充功能
        SP[側邊欄 UI<br>Side Panel] <-->|chrome.runtime 訊息| SW[背景服務<br>Service Worker]
        SW <-->|chrome.tabs 訊息| CS[內容腳本<br>Content Script]
        CS <-->|window.postMessage| MW[頁面主環境<br>Main World Bridge]
    end
    CS -->|DOM 操作 / MutationObserver| EDOC[電子公文系統介面]
    MW -->|原生 JS 函數呼叫| EDOC
```

### 核心模組清單：
1. **`manifest.json`**：宣告 Manifest V3 權限（`sidePanel`、`tabs`、`storage`、`scripting`）與腳本注入規則。
2. **`sidepanel/` (側邊欄)**：
   * `sidepanel.html`：現代化側邊欄介面，含待辦公文清單、分類設定、即時執行日誌面板。
   * `sidepanel.css`：質感公務輔助風格樣式。
   * `sidepanel.js`：接收公文資料、使用者交互、下達批次歸檔指令。
3. **`content/` (內容腳本)**：
   * `content.js`：注入 `dTreeContent` 等 Frame，執行極速讀取公文、iCheck 勾選、存查、選取分類號。
   * `main-world-bridge.js`：注入原生網頁環境，直接執行公文系統原生 `doSave()`、`doConfirmSave()` 函數。
4. **`background/` (背景服務)**：
   * `service-worker.js`：管理擴充功能生命週期、點擊圖示開啟側邊欄、分頁事件監聽（如附檔彈窗秒關）。
5. **`data/` (資料庫)**：
   * `master_categories.js`：完整移植百項權威公務分類號字典與案號對照庫。
6. **`mock/` (本機模擬測試環境)**：
   * `test_harness.html`：本地端模擬公文系統 iframe、表格與按鈕，供 IDE 即時測試除錯。

---

## 3. 開發階段路線圖

### 階段一：建立骨架與 Manifest V3 配置
- 建立標準 Manifest V3 配置，設定 Side Panel 與 `all_frames: true`。
- 建立分類號資料庫。

### 階段二：側邊欄操作面板 (Side Panel)
- 打造包含：
  - 狀態列與快速一鍵統一設定。
  - 公文清單卡片／表格（含 ID、主旨、分類下拉選單）。
  - 即時執行日誌 (Live Log) 面板。

### 階段三：Content Script 與歸檔核心演算法
- 實作公文抓取與唯一鍵去重。
- 實作歸檔「第一頁優先消費策略」與自動回首頁機制。
- 實作 6 步驟自動歸檔作業。

### 階段四：本地 Mock 測試環境與 IDE 除錯驗證
- 建立 `test_harness.html`，驗證擴充功能能否在本地環境順暢執行抓取與模擬歸檔。
- 提供 README.md 開發與使用手冊。

