/**
 * 電子公文自動歸檔小幫手 - 內容腳本 (Content Script)
 * 運行在公文系統各 Frame 與頁面中，負責極速 DOM 解析、精準點擊與歸檔流程控制
 */

(function () {
  const BRIDGE_ID = 'TAIPEI_EDOC_ARCHIVER_BRIDGE';
  let bridgeRequestIdCounter = 1;

  // 1. 動態將 main-world-bridge.js 注入至原生頁面環境
  function injectMainWorldBridge() {
    try {
      const script = document.createElement('script');
      script.src = chrome.runtime.getURL('content/main-world-bridge.js');
      script.onload = function () {
        this.remove();
      };
      (document.head || document.documentElement).appendChild(script);
    } catch (e) {
      console.warn('[公文歸檔] 注入 Bridge 腳本提示:', e);
    }
  }

  injectMainWorldBridge();

  // 2. 輔助函式：發送指令給 Main World Bridge
  function callBridge(action, payload = {}) {
    return new Promise((resolve) => {
      const requestId = bridgeRequestIdCounter++;
      const timeout = setTimeout(() => {
        window.removeEventListener('message', listener);
        resolve({ success: false, error: 'Bridge 調用逾時' });
      }, 5000);

      function listener(event) {
        if (event.source !== window || !event.data || event.data.source !== BRIDGE_ID) return;
        if (event.data.requestId === requestId) {
          clearTimeout(timeout);
          window.removeEventListener('message', listener);
          resolve(event.data);
        }
      }

      window.addEventListener('message', listener);
      window.postMessage({
        target: BRIDGE_ID,
        requestId,
        action,
        payload
      }, '*');
    });
  }

  // 3. 輔助函式：使用 MutationObserver 毫秒級等待元素出現
  function waitForElement(selector, timeout = 5000, parent = document) {
    return new Promise((resolve) => {
      const existing = parent.querySelector(selector);
      if (existing) return resolve(existing);

      let timer = null;
      const observer = new MutationObserver(() => {
        const el = parent.querySelector(selector);
        if (el) {
          if (timer) clearTimeout(timer);
          observer.disconnect();
          resolve(el);
        }
      });

      observer.observe(parent, { childList: true, subtree: true });

      timer = setTimeout(() => {
        observer.disconnect();
        resolve(null);
      }, timeout);
    });
  }

  // 4. 輔助函式：判斷當前 Frame 是否是公文表格所在的工作區
  function hasDocTable() {
    return !!(document.getElementById('listTBODY') || document.querySelector('input[name="ids"]'));
  }

  // 5. 抓取當前頁面中的待辦公文（含多頁自動抓取與唯一鍵去重）
  async function fetchAllPendingDocs() {
    const docMap = new Map(); // 使用 Map 徹底杜絕重複 (ID 為唯一鍵)
    let page = 1;
    const maxPages = 20;

    while (page <= maxPages) {
      const rows = document.querySelectorAll('#listTBODY tr, table.table tr');
      let pageFound = 0;

      rows.forEach(row => {
        const cb = row.querySelector('input[name="ids"]');
        if (!cb || !cb.value) return;

        const id = cb.value.trim();
        let title = '(無主旨)';

        // 嘗試多種欄位選取器
        const titleSpan = row.querySelector('td[data-th*="主旨"] #mainSpan, #mainSpan');
        if (titleSpan) {
          title = titleSpan.textContent.trim();
        } else {
          const tds = row.querySelectorAll('td');
          if (tds.length > 2) {
            title = tds[2].textContent.trim();
          }
        }

        if (!docMap.has(id)) {
          docMap.set(id, { id, title });
          pageFound++;
        }
      });

      // 檢查是否有下一頁按鈕
      const nextBtn = findNextPageButton();
      if (!nextBtn || isButtonDisabled(nextBtn)) {
        break; // 已是最後一頁，終止翻頁
      }

      // 記錄翻頁前的第一筆 ID，以便驗證翻頁是否真正成功置換 DOM
      const firstRowBefore = document.querySelector('#listTBODY tr input[name="ids"]');
      const firstIdBefore = firstRowBefore ? firstRowBefore.value : '';

      // 點擊下一頁
      try {
        nextBtn.click();
      } catch (e) {
        nextBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }

      // 等待 DOM 內容更新（最長等待 3 秒）
      const pageTurned = await waitForPageContentChange(firstIdBefore, 3000);
      if (!pageTurned) {
        // 若點擊後第一筆公文未變更且無新公文，視為翻頁結束
        break;
      }

      page++;
    }

    return Array.from(docMap.values());
  }

  // 輔助：尋找下一頁按鈕
  function findNextPageButton() {
    const candidates = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
    return candidates.find(el => {
      const text = (el.textContent || el.value || el.title || '').trim();
      return text.includes('下一頁') || text === '>' || text === '下一頁 >';
    });
  }

  // 輔助：判斷按鈕是否已被禁用
  function isButtonDisabled(btn) {
    if (btn.disabled) return true;
    const cls = btn.className || '';
    if (cls.includes('disabled')) return true;
    const href = btn.getAttribute('href');
    if (href === 'javascript:void(0);' || href === '#') {
      const parentCls = btn.parentElement ? btn.parentElement.className : '';
      if (parentCls.includes('disabled')) return true;
    }
    return false;
  }

  // 輔助：等待表格第一筆 ID 置換
  function waitForPageContentChange(oldFirstId, timeout = 3000) {
    return new Promise((resolve) => {
      const start = Date.now();
      const interval = setInterval(() => {
        const currentFirst = document.querySelector('#listTBODY tr input[name="ids"]');
        const currentId = currentFirst ? currentFirst.value : '';
        if (currentId && currentId !== oldFirstId) {
          clearInterval(interval);
          resolve(true);
        } else if (Date.now() - start > timeout) {
          clearInterval(interval);
          resolve(false);
        }
      }, 100);
    });
  }

  // 6. 重置回第一頁（解決歸檔不會自動回到第一頁的問題）
  async function resetToFirstPage() {
    // 優先尋找「第一頁」、「首頁」或「<<」按鈕
    const allButtons = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
    const firstPageBtn = allButtons.find(el => {
      const text = (el.textContent || el.value || el.title || '').trim();
      return text.includes('第一頁') || text.includes('首頁') || text === '<<' || text === '|<';
    });

    if (firstPageBtn && !isButtonDisabled(firstPageBtn)) {
      try {
        firstPageBtn.click();
      } catch (e) {
        firstPageBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }
      await new Promise(r => setTimeout(r, 800));
      return true;
    }

    // 備用嘗試調用系統全域換頁函式
    await callBridge('GO_TO_FIRST_PAGE');
    await new Promise(r => setTimeout(r, 800));
    return true;
  }

  // 7. 處理單筆公文自動歸檔完整流程
  async function archiveSingleDoc(docId, categoryCode) {
    // 步驟 1：確保公文勾選（支援動態翻頁尋找）
    let checked = await checkTargetDoc(docId);
    if (!checked) {
      // 若當前頁面找不到，嘗試換頁尋找
      const nextBtn = findNextPageButton();
      if (nextBtn && !isButtonDisabled(nextBtn)) {
        nextBtn.click();
        await new Promise(r => setTimeout(r, 1000));
        checked = await checkTargetDoc(docId);
      }
    }

    if (!checked) {
      throw new Error(`在頁面上找不到公文 ID: ${docId}`);
    }

    // 步驟 2：點擊「存查」按鈕
    await clickSaveButton();

    // 步驟 3：點擊「附件歸檔」按鈕（若存在）
    await handleAttachmentArchive();

    // 步驟 4：填寫分類檔號 (q_fsKindno) 與案次號 (q_caseno)
    await fillCategoryAndCaseNo(categoryCode);

    // 步驟 5：點擊「確定存檔」
    await clickConfirmSaveButton();

    // 步驟 6：監控歸檔成功（等待該公文 ID 從表格中消失）
    const success = await waitForDocToDisappear(docId, 30000);
    if (!success) {
      throw new Error('等待歸檔完成逾時（超過 30 秒）');
    }

    return true;
  }

  // 輔助：勾選目標公文
  async function checkTargetDoc(docId) {
    // 優先調用 Bridge 中的 iCheck
    const res = await callBridge('CHECK_ICHECK', { docId });
    if (res && res.success) return true;

    // Fallback: 直接透過原生 DOM 勾選
    const cbs = document.querySelectorAll('input[name="ids"]');
    for (const cb of cbs) {
      if (cb.value === docId) {
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
    }
    return false;
  }

  // 輔助：點擊「存查」
  async function clickSaveButton() {
    const buttons = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
    const saveBtn = buttons.find(b => {
      const t = (b.textContent || b.value || '').trim();
      return t === '存查' || t.includes('存查');
    });

    if (saveBtn) {
      saveBtn.click();
    } else {
      await callBridge('TRIGGER_SAVE_FUNCTION');
    }

    // 等待表單彈出
    await new Promise(r => setTimeout(r, 1200));
  }

  // 輔助：處理附件歸檔
  async function handleAttachmentArchive() {
    const buttons = Array.from(document.querySelectorAll('a, button, input[type="button"], span'));
    const attachBtn = buttons.find(b => {
      const t = (b.textContent || b.value || '').trim();
      return t.includes('附件歸檔');
    });

    if (attachBtn) {
      try {
        attachBtn.click();
      } catch (e) {
        attachBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }
      // 背景 Service Worker 會自動監聽並秒關彈出的新分頁
      await new Promise(r => setTimeout(r, 1000));
    }
  }

  // 輔助：填寫分類檔號與案次號
  async function fillCategoryAndCaseNo(categoryCode) {
    // 尋找 q_fsKindno
    let fsSelect = document.querySelector('select[name="q_fsKindno"], select#q_fsKindno');
    if (!fsSelect) {
      fsSelect = document.querySelector('select[id*="fs"], select[name*="fs"], select[id*="cls"]');
    }

    if (fsSelect) {
      let matched = false;
      // 比對 option value 或 textContent
      for (const opt of fsSelect.options) {
        if (opt.value === categoryCode || (opt.textContent && opt.textContent.includes(categoryCode))) {
          fsSelect.value = opt.value;
          matched = true;
          break;
        }
      }
      fsSelect.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      // 備用 input 填寫
      const fsInput = document.querySelector('input[name*="fs"], input[id*="cls"], input[placeholder*="分類"]');
      if (fsInput) {
        fsInput.value = categoryCode;
        fsInput.dispatchEvent(new Event('input', { bubbles: true }));
        fsInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    await new Promise(r => setTimeout(r, 500));

    // 尋找案次號 q_caseno
    const caseSelect = document.querySelector('select#q_caseno, select[name="q_caseno"]');
    if (caseSelect && caseSelect.options.length > 0) {
      if (caseSelect.options.length > 1) {
        caseSelect.selectedIndex = 1; // 選取第一個有效案次號
      } else {
        caseSelect.selectedIndex = 0;
      }
      caseSelect.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  // 輔助：點擊「確定存檔」
  async function clickConfirmSaveButton() {
    const buttons = Array.from(document.querySelectorAll('a, button, input[type="button"]'));
    const confirmBtn = buttons.find(b => {
      const t = (b.textContent || b.value || '').trim();
      return t.includes('確定存檔') || t.includes('確定歸檔') || t === '確定' || t === '確認';
    });

    if (confirmBtn) {
      confirmBtn.click();
    } else {
      await callBridge('TRIGGER_CONFIRM_SAVE_FUNCTION');
    }
  }

  // 輔助：等待公文從表格中消失（代表伺服器歸檔成功）
  function waitForDocToDisappear(docId, timeout = 30000) {
    return new Promise((resolve) => {
      // 立即檢查是否已經消失
      const checkExists = () => {
        const cbs = document.querySelectorAll('input[name="ids"]');
        return Array.from(cbs).some(cb => cb.value === docId);
      };

      if (!checkExists()) return resolve(true);

      const start = Date.now();
      const interval = setInterval(() => {
        if (!checkExists()) {
          clearInterval(interval);
          resolve(true);
        } else if (Date.now() - start > timeout) {
          clearInterval(interval);
          resolve(false);
        }
      }, 500);
    });
  }

  // 8. 監聽來自 Side Panel 與 Background 的訊息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // 只有存在公文表格的 Frame 負責回應，避免多個 iframe 重複處理
    if (!hasDocTable()) return;

    if (message.action === 'FETCH_PENDING_DOCS') {
      fetchAllPendingDocs()
        .then(docs => sendResponse({ success: true, docs }))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true; // 非同步響應
    }

    if (message.action === 'RESET_TO_FIRST_PAGE') {
      resetToFirstPage()
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true;
    }

    if (message.action === 'ARCHIVE_SINGLE_DOC') {
      archiveSingleDoc(message.docId, message.categoryCode)
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: err.message }));
      return true;
    }
  });

})();
