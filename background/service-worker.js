/**
 * 電子公文自動歸檔小幫手 - 背景服務腳本 (Service Worker)
 * 負責管理側邊欄開啟行為、附檔彈跳分頁自動秒關與系統生命週期
 */

import { DEFAULT_FAVORITE_CODES } from '../data/master_categories.js';

// 1. 安裝與更新時的初始化
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('[公文歸檔小幫手] 擴充功能安裝/更新:', details.reason);

  // 預設常用分類代碼
  const res = await chrome.storage.local.get('favoriteCategories');
  if (!res.favoriteCategories) {
    await chrome.storage.local.set({ favoriteCategories: DEFAULT_FAVORITE_CODES });
  }

  // 設定點擊擴充功能圖示時，直接開啟側邊欄 (Side Panel)
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })
      .catch((error) => console.error('設定側邊欄行為失敗:', error));
  }
});

// 2. 監聽新開啟的分頁：自動捕捉並關閉「附件歸檔」子分頁
chrome.tabs.onCreated.addListener((newTab) => {
  // 當新分頁開啟時，監聽其網址更新
  const tabId = newTab.id;

  function tabUpdateListener(updatedTabId, changeInfo, tab) {
    if (updatedTabId === tabId && changeInfo.url) {
      const url = changeInfo.url.toLowerCase();
      // 判斷是否為附件歸檔相關頁面
      if (
        url.includes('attach') || 
        url.includes('appendix') || 
        url.includes('filearchive') ||
        url.includes('tcqb/attachment')
      ) {
        chrome.tabs.onUpdated.removeListener(tabUpdateListener);
        console.log(`[公文歸檔小幫手] 偵測到附件歸檔新分頁 (${tabId})，正在自動關閉...`);

        // 等待 1 秒確保伺服器端標記已完成讀取後自動關閉
        setTimeout(() => {
          chrome.tabs.remove(tabId).catch(() => {});
        }, 1200);
      }
    }
  }

  chrome.tabs.onUpdated.addListener(tabUpdateListener);

  // 防呆機制：10 秒後若尚未觸發則移除監聽器避免記憶體洩漏
  setTimeout(() => {
    chrome.tabs.onUpdated.removeListener(tabUpdateListener);
  }, 10000);
});
