/**
 * 電子公文自動歸檔小幫手 - 背景服務腳本 (Service Worker)
 * 負責管理側邊欄開啟行為、附檔彈跳分頁自動秒關與系統生命週期
 */

import { DEFAULT_FAVORITE_CODES } from '../data/master_categories.js';

// 標記是否正處於附件歸檔點擊期間 (8 秒時效視窗)
let isExpectingAttachmentTab = false;
let expectAttachmentTimeout = null;
let activePanelRun = null; // { runId, tabId }

// 安全清除任何歸檔執行會話與授權租約，並通知分頁停止
async function clearArchiveRunState(reason = '') {
  activePanelRun = null;
  isExpectingAttachmentTab = false;
  if (expectAttachmentTimeout) {
    clearTimeout(expectAttachmentTimeout);
    expectAttachmentTimeout = null;
  }

  try {
    await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
  } catch (e) {}

  try {
    const tabs = await chrome.tabs.query({
      url: ['https://edoc.gov.taipei/*', 'http://localhost/*', 'http://127.0.0.1/*', 'file://*/*']
    });
    for (const t of tabs) {
      if (t && t.id) {
        chrome.tabs.sendMessage(t.id, { action: 'STOP_ARCHIVE_SESSION', reason }).catch(() => {});
      }
    }
  } catch (e) {}
}

// 驗證當前是否確有有效、未過期之批次歸檔會話
async function hasActiveAuthorizedRun() {
  try {
    const { archiveSession, archiveLease } = await chrome.storage.local.get(['archiveSession', 'archiveLease']);
    if (!archiveSession || !archiveSession.isRunning || !archiveSession.runId) return false;
    if (!archiveLease || archiveLease.runId !== archiveSession.runId) return false;
    if (typeof archiveLease.expiresAt !== 'number' || Date.now() > archiveLease.expiresAt) return false;
    return true;
  } catch (e) {
    return false;
  }
}

// 1. 安裝與更新時的初始化：強制清除任何遺留之未完成歸檔會話
chrome.runtime.onInstalled.addListener(async (details) => {
  console.log('[公文歸檔小幫手] 擴充功能安裝/更新:', details.reason);

  await clearArchiveRunState('擴充功能安裝或更新重置');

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

// 1.1 瀏覽器啟動時，強制清除任何前次殘留之歸檔會話，嚴防重開機誤自動執行
chrome.runtime.onStartup.addListener(async () => {
  console.log('[公文歸檔小幫手] 瀏覽器啟動，清理殘留歸檔狀態');
  await clearArchiveRunState('瀏覽器重新啟動清理');
});

// 1.2 側邊欄長連接生命週期監聽：一旦側邊欄關閉且無回應，立刻中止歸檔任務
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'ARCHIVE_PANEL_PORT') return;

  let portRunId = null;

  port.onMessage.addListener((msg) => {
    if (!msg) return;
    if (msg.type === 'START_RUN' && msg.runId) {
      portRunId = msg.runId;
      activePanelRun = { runId: msg.runId, tabId: msg.tabId || null };
    } else if (msg.type === 'STOP_RUN') {
      portRunId = null;
      clearArchiveRunState('側邊欄主動停止');
    }
  });

  port.onDisconnect.addListener(() => {
    const closedRunId = portRunId;
    if (!closedRunId) return;

    setTimeout(async () => {
      try {
        const { archiveSession } = await chrome.storage.local.get('archiveSession');
        if (!archiveSession || !archiveSession.isRunning || archiveSession.runId !== closedRunId) {
          return;
        }

        // 向側邊欄確認是否依然開啟存活（例如 Service Worker 重連）；若無回應代表側邊欄已關閉
        let panelAlive = false;
        try {
          const pingRes = await chrome.runtime.sendMessage({ action: 'PING_ACTIVE_RUN', runId: closedRunId });
          if (pingRes && pingRes.alive && pingRes.runId === closedRunId) {
            panelAlive = true;
          }
        } catch (e) {}

        if (!panelAlive) {
          console.log('[公文歸檔小幫手] 側邊欄已關閉，立即清除歸檔任務與授權');
          await clearArchiveRunState('側邊欄關閉自動中止');
        }
      } catch (e) {}
    }, 300);
  });
});

// 2. 監聽訊息：分頁識別、強制停止與「即將開啟附件歸檔」預告
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'GET_TAB_ID') {
    sendResponse({ tabId: sender.tab ? sender.tab.id : null });
    return false;
  }

  if (message.action === 'STOP_ACTIVE_RUN') {
    clearArchiveRunState(message.reason || '主動中止').then(() => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (message.action === 'EXPECT_ATTACHMENT_TAB') {
    isExpectingAttachmentTab = true;
    if (expectAttachmentTimeout) clearTimeout(expectAttachmentTimeout);
    // 開啟 8 秒時效視窗
    expectAttachmentTimeout = setTimeout(() => {
      isExpectingAttachmentTab = false;
    }, 8000);
    sendResponse({ success: true });
    return true;
  }
});

// 3. 監聽新開啟的分頁：自動捕捉並關閉「附件歸檔」子分頁
chrome.tabs.onCreated.addListener((newTab) => {
  const tabId = newTab.id;

  // 條件 A：若剛好處於「點擊附件歸檔」的預期時效內，直接鎖定該新分頁並關閉
  if (isExpectingAttachmentTab) {
    console.log(`[公文歸檔小幫手] 於預期期間捕捉到附件歸檔新分頁 (${tabId})，立即秒關...`);
    isExpectingAttachmentTab = false;
    setTimeout(() => {
      chrome.tabs.remove(tabId).then(() => {
        chrome.runtime.sendMessage({
          action: 'LOG_MESSAGE',
          text: '🎉 成功捕捉並關閉【附件歸檔】新分頁！此拆解步驟圓滿達成！',
          level: 'success'
        }).catch(() => {});
      }).catch(() => {});
    }, 600);
    return;
  }

  // 條件 B：僅在確實有有效歸檔作業執行中，才比對 URL 關鍵字關閉附件分頁（絕不誤關使用者自行點擊的分頁）
  function tabUpdateListener(updatedTabId, changeInfo, tab) {
    if (updatedTabId === tabId && changeInfo.url) {
      const url = changeInfo.url.toLowerCase();
      if (
        url.includes('attach') || 
        url.includes('appendix') || 
        url.includes('filearchive') ||
        url.includes('tcqb/attachment') ||
        url.includes('attachmentlist')
      ) {
        chrome.tabs.onUpdated.removeListener(tabUpdateListener);
        hasActiveAuthorizedRun().then((isValid) => {
          if (!isValid) return;
          console.log(`[公文歸檔小幫手] URL 關鍵字比對命中附件分頁 (${tabId})，正在自動關閉...`);
          setTimeout(() => {
            chrome.tabs.remove(tabId).then(() => {
              chrome.runtime.sendMessage({
                action: 'LOG_MESSAGE',
                text: '🎉 成功捕捉並關閉【附件歸檔】新分頁！此拆解步驟圓滿達成！',
                level: 'success'
              }).catch(() => {});
            }).catch(() => {});
          }, 600);
        });
      }
    }
  }

  chrome.tabs.onUpdated.addListener(tabUpdateListener);

  setTimeout(() => {
    chrome.tabs.onUpdated.removeListener(tabUpdateListener);
  }, 10000);
});
