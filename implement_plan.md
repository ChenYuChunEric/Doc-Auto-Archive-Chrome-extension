# 實施計畫 (Implementation Plan) - 電子公文自動歸檔 Chrome 擴充功能

## 1. 專案背景與目標

本專案旨在將原先基於 **Python + Selenium** 的「臺北市政府電子公文自動歸檔系統」全面重構為基於 **Chrome Extension (Manifest V3)** 架構的現代瀏覽器擴充功能。

於 **v2.2** 徹底解決同仁在實際操作中遇到的「假跑（直接顯示成功5筆但未真實動作）」、「卡在歸檔表單頁面未點附件歸檔與選檔號案號」、「自然人憑證 PIN 碼等待脫節」以及「擴充功能開啟順序影響公文抓取」等痛點：
1. **預設核心檔號精簡**：預設分類號僅保留 `03750401`、`03750402`、`03750403`、`03750404` 4 項資訊核心檔號。
2. **多身分自訂業務群組 (Group) / 標籤體系**：使用者可自訂不同業務群組，側邊欄一秒切換身分，各公文卡片選單即時聯動。
3. **擴充功能直通公文登入頁**：點擊側邊欄標題或捷徑按鈕直接在瀏覽器跳轉至臺北市電子公文系統登入頁面（`https://edoc.gov.taipei/`）。
4. **真實自然人憑證閉環狀態機 (Zero Fake-Run)**：
   - 待結案清單頁：勾選目標公文 -> 點擊左上角【存查】（XPath: `/html/body/form/div[3]/div/div[1]/span[2]/input`）。
   - 存查歸檔作業畫面：
     - 點擊【附件歸檔】（XPath: `/html/body/form/table[2]/tbody/tr/td/span/input[5]`），背景服務自動於 1.2 秒內秒關彈出之子分頁。
     - 定位【檔號】欄位後方的「請選擇」下拉選單，選取相應分類號並觸發連動。
     - 等待 1.2 秒讓【案次號】動態選項載入完畢，選取第 1 個有效案次號。
     - 點擊【確定存檔】（XPath: `/html/body/form/table[2]/tbody/tr/td/span/input[2]`）。
     - 進入 `WAITING_CERT_SIGN` 狀態，**嚴格等待使用者輸入自然人憑證 PIN 碼完成簽章**。
   - 憑證簽章完成並由公文系統自動導回清單頁時：
     - 清單頁面重新載入偵測到 `WAITING_CERT_SIGN`，確認真實存檔成功，標記該筆為「已歸檔 ✔」，推進進度，並自動接續下一筆！

5. **待結案清單防搶跑雙鐵鎖與點擊存查前核取數量硬核校驗 (v2.4)**：
   - 清單頁面在未經使用者點擊「確認分類，開始批次歸檔」前，**100% 嚴禁自動執行任何存查點擊**；`onPageReady` 與 `storage.onChanged` 僅在 `stage === 'WAITING_CERT_SIGN'`（憑證完成返回）時才接續。
   - 點擊「抓取清單」時立即廣播 `STOP_ARCHIVE_SESSION` 並清空 storage，徹底消滅抓取時誤觸存查的問題。
   - 點擊【存查】前加入硬核檢查：`checkedCount === 0` 時絕對不點擊按鈕，徹底消滅「至少需勾選一筆清單!!」彈窗。
   - 重構原生純淨 `selectTargetDocument`：滾動定位、單次點擊、外層單元格輔助觸發與 350ms 狀態驗證。

6. **存查歸檔作業表單主動輪詢引擎與五重喚醒機制 (v2.5)**：
   - 實作 `pollForArchiveForm` 25 秒主動輪詢引擎：每 350ms 監聽存查表單就緒狀態，徹底根除同頁或跳轉延遲卡住。
   - 點擊【存查】後本地立即啟動輪詢，無論原 Frame 是否 reload 皆可秒級捕捉。
   - 寬鬆化 `isArchiveFormPage` 特徵庫（涵蓋 XPath、按鈕 value、關鍵下拉選單、頁面文字特徵）。
   - 側邊欄啟動每 2.5 秒看門狗心跳機制，確保進入存查表單後 100% 自動連續點擊「附件歸檔」秒關、選檔號、選案號、點確定存檔！

---

## 2. 嚴格防假跑狀態機架構流程圖

```mermaid
flowchart TD
    SP[Side Panel: 點擊確認分類，開始批次歸檔] --> SESS[(寫入 storage: archiveSession / READY_CHECK)]
    SESS --> L1[待結案清單畫面 Doc List]
    
    subgraph 待結案清單處理 (清單頁面)
        L1 --> FIRST_PAGE{是否有第一頁按鈕?}
        FIRST_PAGE -->|是| CLICK_FIRST[點擊 第一頁 按鈕回到首頁]
        FIRST_PAGE -->|否| CHK[勾選目標公文 checkbox]
        CLICK_FIRST --> CHK
        CHK --> SET_WAIT_FORM[狀態更新為 WAITING_FORM_LOAD]
        SET_WAIT_FORM --> SAVE[點擊 存查 按鈕: /html/body/form/div[3]/div/div[1]/span[2]/input]
    end
    
    SAVE -->|頁面跳轉導航| AF[存查歸檔作業畫面 Archive Form]
    
    subgraph 存查歸檔表單處理 (表單頁面)
        AF --> WAIT_DOM[等待 DOM 控制項就緒 800ms]
        WAIT_DOM --> NOTIFY_BG[通知 Background: 預告即將開啟附件歸檔]
        NOTIFY_BG --> ATTACH[點擊 附件歸檔: /html/body/form/table[2]/tbody/tr/td/span/input[5]]
        ATTACH --> BG_CLOSE[Background: 自動秒關附檔分頁]
        BG_CLOSE --> CAT[選取 檔號 下拉選單並觸發 change]
        CAT --> WAIT_CASE[等待 1.2 秒案次號 AJAX 載入]
        WAIT_CASE --> CASE[選取 案次號 下拉選單第 1 個有效項]
        CASE --> SET_WAIT_CERT[狀態更新為 WAITING_CERT_SIGN]
        SET_WAIT_CERT --> CONFIRM[點擊 確定存檔: /html/body/form/table[2]/tbody/tr/td/span/input[2]]
        CONFIRM --> USER_PIN[使用者於自然人憑證視窗輸入 PIN 碼完成簽章]
    end
    
    USER_PIN -->|憑證完成，公文系統自動導航回清單| L2[返回待結案清單]
    
    subgraph 簽章返回核對 (清單頁面)
        L2 --> VERIFY{檢查 stage 是否為 WAITING_CERT_SIGN?}
        VERIFY -->|是| MARK_OK[標記該筆為「已歸檔 ✔」，currentIndex + 1]
        MARK_OK --> ALL_DONE{是否已處理完全部公文?}
        ALL_DONE -->|否| SLEEP_NEXT[等待 1.5 秒]
        SLEEP_NEXT --> L1
        ALL_DONE -->|是| FINISH[通知 Side Panel: 所有公文全數真實完成！]
    end
```

---

## 3. 模組職責劃分

1. **`data/master_categories.js`**：
   - 預設四項核心資訊檔號 `DEFAULT_FAVORITE_CODES`。
   - 預設群組定義 `DEFAULT_CATEGORY_GROUPS`。
   - 提供 `parseCategoryInfo` 解析代碼、中文名稱與保存年限。
2. **`sidepanel/` (側邊欄操作與監控)**：
   - 智慧分頁錨定：若目前焦點不在公文分頁，自動搜尋包含 `edoc.gov.taipei` 的分頁。
   - 雙重重試穿透：穿透所有 Frame 抓取待結案公文，自帶重試機制。
   - 狀態監控：唯讀接收 Content Script 實時回報，絕不在非實質完成時虛增計數。
3. **`content/content.js` (內容腳本狀態機)**：
   - 精確 XPath：對齊存查、附件歸檔、確定存檔官方三大 XPath。
   - 檔號與案次號下拉選單智慧搜尋與連動觸發。
   - 自然人憑證等待閉環：在憑證完成且頁面跳轉回清單前，嚴格封鎖後續推進，徹底根絕假跑。
4. **`background/service-worker.js` (背景服務)**：
   - 5 秒時效視窗秒關：接收到 Content Script 點擊附件歸檔預告後，精確捕捉並於 1.2 秒內秒關子分頁。
