/**
 * 電子公文自動歸檔小幫手 - 內容腳本 (Content Script)
 * 專為臺北市電子公文系統設計，100% 精確對齊官方 DOM 選擇器與標準自動化全流程：
 * 1. 待結案清單勾選第 1 筆公文 ➔ 點擊左上角「存查」(/html/body/form/div[3]/div/div[1]/span[2]/input)
 * 2. 存查作業畫面 ➔ 單次點擊「附件歸檔」(#form1 > table:nth-child(22) > tbody > tr > td > span > input:nth-child(5))
 * 3. 背景服務於 400ms 內迅速秒關新分頁
 * 4. 設定「檔號」下拉選單 (#form1 > table:nth-child(23) > tbody > tr:nth-child(2) > td > div > div > div > div > div:nth-child(4) > select)
 * 5. 設定「案次號」下拉選單 (#q_caseno)
 * 6. 點擊「確定存檔」按鈕 (#updateSubmit)
 * 7. 連續間隔 1.5 秒偵測自然人憑證認證完成，返回待結案清單自動接續下一筆！
 */

(function () {
  // 防止重複注入
  if (window.__EDOC_AUTO_ARCHIVE_INJECTED__) {
    return;
  }
  window.__EDOC_AUTO_ARCHIVE_INJECTED__ = true;

  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  let isExecuting = false;
  let lastWaitLogKey = null;
  let lastAttachKey = null; // 依 "${currentIndex}_${docId}" 鎖定單次點擊附件歸檔
  let lastSaveKey = null;   // 依 "${currentIndex}_${docId}" 鎖定單次點擊確定存檔
  let cachedTabId = null;

  // 發送即時日誌給 Side Panel
  function sendLog(text, level = 'info') {
    try {
      chrome.runtime.sendMessage({ action: 'LOG_MESSAGE', text, level });
    } catch (e) {}
  }

  // 向背景服務取得目前分頁 ID（用於嚴格限制只有使用者啟動歸檔的原始分頁可執行）
  async function getMyTabId() {
    if (cachedTabId !== null) return cachedTabId;
    try {
      const res = await chrome.runtime.sendMessage({ action: 'GET_TAB_ID' });
      if (res && typeof res.tabId === 'number') {
        cachedTabId = res.tabId;
        return cachedTabId;
      }
    } catch (e) {}
    return null;
  }

  // 嚴格驗證執行授權：必須有有效 runId、未過期側邊欄租約 (archiveLease) 及正確分頁 ID，徹底杜絕殘留會話自動啟動
  async function getValidatedSession() {
    let data;
    try {
      data = await chrome.storage.local.get(['archiveSession', 'archiveLease']);
    } catch (e) {
      return null;
    }

    const session = data.archiveSession;
    const lease = data.archiveLease;

    if (!session || !session.isRunning || !session.runId || !Array.isArray(session.tasks) || session.tasks.length === 0) {
      if (session || lease) {
        try { await chrome.storage.local.remove(['archiveSession', 'archiveLease']); } catch (e) {}
      }
      return null;
    }

    // 檢查側邊欄授權租約：只要側邊欄關閉或租約過期，立刻判定失效並清除殘留會話
    if (!lease || lease.runId !== session.runId || typeof lease.expiresAt !== 'number' || Date.now() > lease.expiresAt) {
      try {
        await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
      } catch (e) {}
      return null;
    }

    // 檢查分頁綁定：只有開啟該次歸檔的分頁可執行
    if (typeof session.tabId === 'number') {
      const myTabId = await getMyTabId();
      if (myTabId !== null && myTabId !== session.tabId) {
        return null;
      }
    }

    return session;
  }

  // 檢查元素及其祖先容器是否可見（支援 iCheck opacity:0，並排除 type="hidden" 與 display:none）
  function isElementTreeVisible(el) {
    if (!el) return false;
    if (el.tagName && el.tagName.toLowerCase() === 'input' && (el.type || '').toLowerCase() === 'hidden') {
      return false;
    }
    try {
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const view = (cur.ownerDocument && cur.ownerDocument.defaultView) ? cur.ownerDocument.defaultView : window;
        const st = view.getComputedStyle(cur);
        if (st && (st.display === 'none' || st.visibility === 'hidden')) {
          return false;
        }
        cur = cur.parentElement;
      }
    } catch (e) {}
    return true;
  }

  // 1. XPath 定位輔助函數
  function getElementByXPath(xpath, doc = document) {
    try {
      const result = doc.evaluate(xpath, doc, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null);
      if (result && result.singleNodeValue) return result.singleNodeValue;
    } catch (e) {}
    return null;
  }

  // 2. 官方精確定位器
  // 2.1 清單頁：左上角【存查】按鈕
  function findListSaveButton(doc = document) {
    const official = getElementByXPath('/html/body/form/div[3]/div/div[1]/span[2]/input', doc);
    if (official && isElementTreeVisible(official)) return official;

    const xpath = "//input[contains(@value, '存查')] | //button[contains(text(), '存查')] | //a[contains(text(), '存查')]";
    const candidate = getElementByXPath(xpath, doc);
    if (candidate && isElementTreeVisible(candidate)) return candidate;
    return null;
  }

  // 2.2 存查頁：【附件歸檔】按鈕 (官方 JS Path: #form1 > table:nth-child(22) > tbody > tr > td > span > input:nth-child(5))
  function findAttachArchiveButton(doc = document) {
    const pickIfVisible = (el) => (el && isElementTreeVisible(el) ? el : null);

    try {
      const el1 = pickIfVisible(doc.querySelector("#form1 > table:nth-child(22) > tbody > tr > td > span > input:nth-child(5)"));
      if (el1) return el1;
    } catch (e) {}

    try {
      const el2 = pickIfVisible(getElementByXPath('//*[@id="form1"]/table[2]/tbody/tr/td/span/input[5]', doc));
      if (el2) return el2;
    } catch (e) {}

    try {
      const el3 = pickIfVisible(getElementByXPath('/html/body/form/table[2]/tbody/tr/td/span/input[5]', doc));
      if (el3) return el3;
    } catch (e) {}

    try {
      const candidates4 = Array.from(doc.querySelectorAll('#form1 input[value*="附件歸檔"]'));
      const el4 = candidates4.find(isElementTreeVisible);
      if (el4) return el4;
    } catch (e) {}

    try {
      const candidates5 = Array.from(doc.querySelectorAll('input[value*="附件歸檔"]'));
      const el5 = candidates5.find(isElementTreeVisible);
      if (el5) return el5;
    } catch (e) {}

    try {
      const el6 = pickIfVisible(getElementByXPath("//button[contains(text(), '附件歸檔')] | //a[contains(text(), '附件歸檔')] | //input[contains(@title, '附件歸檔')]", doc));
      if (el6) return el6;
    } catch (e) {}

    // 穿透子 iframe 尋找（排除已知無關的輔助 frame）
    try {
      const iframes = Array.from(doc.querySelectorAll('iframe, frame'));
      for (const iframe of iframes) {
        try {
          const subDoc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
          if (subDoc) {
            const subEl = findAttachArchiveButton(subDoc);
            if (subEl) return subEl;
          }
        } catch (e) {}
      }
    } catch (e) {}

    return null;
  }

  // 2.3 存查頁：【檔號】下拉選單 (官方 JS Path: #form1 > table:nth-child(23) > tbody > tr:nth-child(2) > td > div > div > div > div > div:nth-child(4) > select)
  function findCategorySelect(doc = document) {
    const pickIfVisible = (el) => (el && isElementTreeVisible(el) ? el : null);

    try {
      const el1 = pickIfVisible(doc.querySelector("#form1 > table:nth-child(23) > tbody > tr:nth-child(2) > td > div > div > div > div > div:nth-child(4) > select"));
      if (el1) return el1;
    } catch (e) {}

    try {
      const el2 = pickIfVisible(getElementByXPath('/html/body/form/table[3]/tbody/tr[2]/td/div/div/div/div/div[4]/select', doc));
      if (el2) return el2;
    } catch (e) {}

    try {
      const candidates3 = Array.from(doc.querySelectorAll('select[name="q_fsKindno"], select#q_fsKindno'));
      const el3 = candidates3.find(isElementTreeVisible) || candidates3[0];
      if (el3) return el3;
    } catch (e) {}

    try {
      const iframes = Array.from(doc.querySelectorAll('iframe, frame'));
      for (const iframe of iframes) {
        try {
          const subDoc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
          if (subDoc) {
            const subEl = findCategorySelect(subDoc);
            if (subEl) return subEl;
          }
        } catch (e) {}
      }
    } catch (e) {}

    return null;
  }

  // 2.4 存查頁：【案次號】下拉選單 (官方 ID: #q_caseno)
  function findCaseSelect(doc = document) {
    const pickIfVisible = (el) => (el && isElementTreeVisible(el) ? el : null);

    try {
      const el1 = pickIfVisible(doc.querySelector("#q_caseno"));
      if (el1) return el1;
    } catch (e) {}

    try {
      const el2 = pickIfVisible(getElementByXPath('/html/body/form/table[3]/tbody/tr[2]/td/div/div/div/div/div[5]/div/select', doc));
      if (el2) return el2;
    } catch (e) {}

    try {
      const iframes = Array.from(doc.querySelectorAll('iframe, frame'));
      for (const iframe of iframes) {
        try {
          const subDoc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
          if (subDoc) {
            const subEl = findCaseSelect(subDoc);
            if (subEl) return subEl;
          }
        } catch (e) {}
      }
    } catch (e) {}

    return null;
  }

  // 2.5 存查頁：【確定存檔】按鈕 (官方 ID: #updateSubmit)
  function findConfirmSaveButton(doc = document) {
    const pickIfVisible = (el) => (el && isElementTreeVisible(el) ? el : null);

    try {
      const el1 = pickIfVisible(doc.querySelector("#updateSubmit"));
      if (el1) return el1;
    } catch (e) {}

    try {
      const el2 = pickIfVisible(getElementByXPath('//*[@id="form1"]/table[2]/tbody/tr/td/span/input[2]', doc));
      if (el2) return el2;
    } catch (e) {}

    try {
      const el3 = pickIfVisible(getElementByXPath('/html/body/form/table[2]/tbody/tr/td/span/input[2]', doc));
      if (el3) return el3;
    } catch (e) {}

    try {
      const candidates4 = Array.from(doc.querySelectorAll('#form1 input[value*="確定存檔"], #form1 input[value*="確定歸檔"], input[value*="確定存檔"]'));
      const el4 = candidates4.find(isElementTreeVisible);
      if (el4) return el4;
    } catch (e) {}

    try {
      const iframes = Array.from(doc.querySelectorAll('iframe, frame'));
      for (const iframe of iframes) {
        try {
          const subDoc = iframe.contentDocument || (iframe.contentWindow && iframe.contentWindow.document);
          if (subDoc) {
            const subEl = findConfirmSaveButton(subDoc);
            if (subEl) return subEl;
          }
        } catch (e) {}
      }
    } catch (e) {}

    return null;
  }

  // 3. 精確區分頁面角色與過濾無關外殼 Frame
  function getVisibleListCheckboxes(doc = document) {
    return Array.from(doc.querySelectorAll('input[type="checkbox"][name="ids"]'))
      .filter(cb => {
        const v = (cb.value || '').trim();
        return v && v !== 'all' && v !== 'on' && isElementTreeVisible(cb);
      });
  }

  function hasDirectArchiveFormControls(doc = document) {
    const directCandidates = [
      doc.querySelector('#form1 > table:nth-child(22) > tbody > tr > td > span > input:nth-child(5)'),
      doc.querySelector('input[value*="附件歸檔"]'),
      doc.querySelector('#updateSubmit'),
      doc.querySelector('input[value*="確定存檔"]'),
      doc.querySelector('#q_caseno')
    ].filter(Boolean);
    return directCandidates.some(el => isElementTreeVisible(el));
  }

  function isShellOrIrrelevantFrame() {
    // 若外層主頁面包含主內容框架 #dTreeContent，則外殼本身不介入，全權由 #dTreeContent 負責，杜絕多框架互搶與舊狀態殘留
    if (window === window.top && document.querySelector('iframe#dTreeContent, frame#dTreeContent, iframe[name="dTreeContent"]')) {
      return true;
    }

    const hasOwnControls = hasDirectArchiveFormControls(document) || getVisibleListCheckboxes(document).length > 0;
    if (hasOwnControls) return false;

    const saveBtn = findListSaveButton(document);
    if (saveBtn) return false;

    try {
      if (window.frameElement) {
        const fid = (window.frameElement.id || window.frameElement.name || '').toLowerCase();
        if (fid === 'my-modal-frame' || fid === 'tool-body-frame' || fid === 'form1') {
          return true;
        }
      }
    } catch (e) {}

    const href = (window.location && window.location.href ? window.location.href : '').toLowerCase();
    if (href === 'about:blank' || href.includes('popagent') || href.includes('/oa/index.html')) {
      return true;
    }

    return false;
  }

  function isDocListPage() {
    if (isShellOrIrrelevantFrame()) return false;
    // 若當前畫面已可見存查表單控制項，絕對不是待結案清單頁（防止表單頁內含隱藏 input[name="ids"] 造成誤判！）
    if (hasDirectArchiveFormControls(document)) return false;

    if (getVisibleListCheckboxes(document).length > 0) return true;

    // 即使待結案公文已全數清零（0 筆），只要清單工具列的【存查】按鈕仍可見，即為待結案清單頁
    const saveBtn = findListSaveButton(document);
    if (saveBtn && isElementTreeVisible(saveBtn)) return true;

    return false;
  }

  // 4. 抓取待結案公文清單 (唯讀掃描，供 Side Panel 展示)
  async function fetchAllPendingDocs() {
    const docMap = new Map();
    const checkboxes = getVisibleListCheckboxes(document);

    checkboxes.forEach((cb) => {
      const id = (cb.value || '').trim();
      if (!id || id === 'on' || id === 'all') return;

      let title = '(無主旨)';
      let docNumber = '';
      const row = cb.closest('tr');
      if (row) {
        const titleSpan = row.querySelector('#mainSpan') || row.querySelector('td[data-th*="主旨"]');
        if (titleSpan && titleSpan.textContent.trim()) {
          title = titleSpan.textContent.trim();
        } else {
          const tds = row.querySelectorAll('td');
          for (const td of tds) {
            const t = td.textContent.trim();
            if (t.length >= 8 && !t.includes('SXAA') && !t.includes(':') && !t.includes('/')) {
              title = t;
              break;
            }
          }
        }

        const rowText = row.innerText;
        const matchNum = rowText.match(/[A-Z0-9]{10,16}/);
        if (matchNum) {
          docNumber = matchNum[0];
        }
      }

      if (!docMap.has(id)) {
        docMap.set(id, { id, title, docNumber: docNumber || id });
      }
    });

    return Array.from(docMap.values());
  }

  // 4.1 精確勾選目標公文
  async function selectTargetDocument(docId) {
    sendLog(`☑️ 正在定位並勾選目標公文 (ID: ${docId})...`, 'info');

    const allCbs = getVisibleListCheckboxes(document);

    if (allCbs.length === 0) {
      sendLog('❌ 頁面上未找到任何待結案公文核取方塊！', 'error');
      return false;
    }

    const targetCb = allCbs.find(c => String(c.value).trim() === String(docId).trim());
    if (!targetCb) {
      sendLog(`❌ 安全中止：待結案清單上找不到指定公文 ID (${docId})，絕不替換勾選其他公文！`, 'error');
      return false;
    }

    // 取消其他核取方塊的勾選，確保單選存查
    allCbs.forEach(cb => {
      if (cb !== targetCb && cb.checked) {
        cb.checked = false;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
        const p = cb.closest('.icheckbox, td, tr');
        if (p) p.classList.remove('checked');
      }
    });

    try { targetCb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch(e) {}
    targetCb.focus();

    if (!targetCb.checked) {
      targetCb.click();
    }

    if (!targetCb.checked) {
      targetCb.checked = true;
      targetCb.dispatchEvent(new Event('input', { bubbles: true }));
      targetCb.dispatchEvent(new Event('change', { bubbles: true }));
    }

    try {
      if (typeof window.$ !== 'undefined' && window.$.fn && window.$.fn.iCheck) {
        window.$(targetCb).iCheck('check');
      }
    } catch(e) {}

    await sleep(350);

    const checkedCount = getVisibleListCheckboxes(document).filter(c => c.checked).length;
    sendLog(`✓ 勾選驗證完畢: 成功選取 ${checkedCount} 筆 (文號/ID: ${targetCb.value})`, checkedCount > 0 ? 'info' : 'error');

    return checkedCount > 0;
  }

  // 5. 存查歸檔作業畫面自動化流程 (附件歸檔 ➔ 選檔號 ➔ 選案號 ➔ 點確定存檔)
  async function executeArchiveFormOperations(maxWaitMs = 25000) {
    if (isShellOrIrrelevantFrame()) return;
    if (isExecuting) return;

    isExecuting = true;
    try {
      let sessionData = await getValidatedSession();
      if (!sessionData) return;
      if (sessionData.stage !== 'WAITING_FORM_OPERATIONS') return;

      const { currentIndex, tasks, total, runId } = sessionData;
      const currentTask = tasks[currentIndex];
      if (!currentTask) return;

      const taskKey = `${runId}_${currentIndex}_${currentTask.id}`;
      if (lastSaveKey === taskKey) return; // 該筆公文已送出存檔，不再重複執行

      const startTime = Date.now();
      if (!isDocListPage() && lastWaitLogKey !== taskKey) {
        lastWaitLogKey = taskKey;
        sendLog(`🔍 [${currentIndex + 1}/${total}] 存查畫面就緒檢查中，準備執行歸檔操作 (ID: ${currentTask.id})...`, 'info');
      }

      // 輪詢等待「附件歸檔」按鈕出現在 DOM 中
      let attachBtn = null;
      while (Date.now() - startTime < maxWaitMs) {
        const cur = await getValidatedSession();
        if (!cur || cur.runId !== runId || cur.stage !== 'WAITING_FORM_OPERATIONS' || cur.currentIndex !== currentIndex) {
          return;
        }

        attachBtn = findAttachArchiveButton(document);
        if (attachBtn) break;
        await sleep(250);
      }

      if (!attachBtn) {
        if (!isDocListPage()) {
          const formCount = document.querySelectorAll('form').length;
          sendLog(`⚠️ 等待超時仍未定位到【附件歸檔】按鈕 (頁面: ${window.location.pathname}, form數: ${formCount})，請確認畫面狀態。`, 'warn');
        }
        return;
      }

      if (lastSaveKey === taskKey) return;

      sendLog(`📂 [${currentIndex + 1}/${total}] 成功進入存查歸檔作業畫面 (ID: ${currentTask.id})`, 'info');

      // ----------------------------------------------------
      // 步驟 1：單次點擊【附件歸檔】按鈕並自動關閉新分頁
      // 官方 JS Path: #form1 > table:nth-child(22) > tbody > tr > td > span > input:nth-child(5)
      // ----------------------------------------------------
      if (lastAttachKey !== taskKey) {
        lastAttachKey = taskKey;

        sendLog('📎 步驟 1/4：單次點擊【附件歸檔】按鈕...', 'info');

        // 通知 background 準備秒關新分頁
        try {
          chrome.runtime.sendMessage({ action: 'EXPECT_ATTACHMENT_TAB' });
        } catch (e) {}

        try {
          attachBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          attachBtn.click();
        } catch (e) {
          attachBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }

        sendLog('  ✓ 已成功點選【附件歸檔】！新分頁正在由背景服務自動秒關中...', 'success');
        // 等待 1.5 秒讓新分頁秒關完畢且主畫面穩定
        await sleep(1500);
      }

      // ----------------------------------------------------
      // 步驟 2：在【檔號】下拉選單選取分類號
      // 官方 JS Path: #form1 > table:nth-child(23) > tbody > tr:nth-child(2) > td > div > div > div > div > div:nth-child(4) > select
      // ----------------------------------------------------
      sendLog(`🏷️ 步驟 2/4：正在選取【檔號】下拉選單 (${currentTask.categoryCode})...`, 'info');
      const fsSelect = findCategorySelect(document);
      let fsSelected = false;

      if (fsSelect) {
        // A: 嘗試使用分類代碼 value 選擇
        try {
          fsSelect.value = currentTask.categoryCode;
          if (fsSelect.value === currentTask.categoryCode) {
            fsSelected = true;
            sendLog(`  ✓ 已成功選取分類號 (value): ${currentTask.categoryCode}`, 'info');
          }
        } catch(e) {}

        // B: 嘗試遍歷匹配文字
        if (!fsSelected) {
          for (let i = 0; i < fsSelect.options.length; i++) {
            const opt = fsSelect.options[i];
            const optVal = opt.value || '';
            const optTxt = opt.textContent || '';
            if (optVal.includes(currentTask.categoryCode) || optTxt.includes(currentTask.categoryCode)) {
              fsSelect.selectedIndex = i;
              fsSelected = true;
              sendLog(`  ✓ 已成功選取匹配之分類號: ${optTxt.trim()}`, 'info');
              break;
            }
          }
        }

        // C: 若無完全匹配，選取第 1 個有效項
        if (!fsSelected && fsSelect.options.length > 1) {
          fsSelect.selectedIndex = 1;
          fsSelected = true;
          sendLog(`  ✓ 已選取預設第一項分類號: ${fsSelect.options[1].textContent.trim()}`, 'info');
        }

        fsSelect.dispatchEvent(new Event('input', { bubbles: true }));
        fsSelect.dispatchEvent(new Event('change', { bubbles: true }));
        try { if (typeof fsSelect.onchange === 'function') fsSelect.onchange(); } catch(e) {}
      } else {
        sendLog('  ⚠️ 未能定位到【檔號】下拉選單，請確認表單結構。', 'warn');
      }

      // 智慧輪詢等待【案次號】選項載入（最多 2500ms）
      sendLog('⏳ 等待【案次號】選項載入中...', 'info');
      const caseWaitStart = Date.now();
      while (Date.now() - caseWaitStart < 2500) {
        const cs = findCaseSelect(document);
        if (cs && cs.options && cs.options.length > 1) {
          break;
        }
        await sleep(250);
      }
      await sleep(300);

      // ----------------------------------------------------
      // 步驟 3：在【案次號】下拉選單選取選項 (只會有一個)
      // 官方 ID: #q_caseno
      // ----------------------------------------------------
      sendLog('🔢 步驟 3/4：正在選定【案次號】下拉選單 (#q_caseno)...', 'info');
      const caseSelect = findCaseSelect(document);
      if (caseSelect && caseSelect.options.length > 0) {
        if (caseSelect.options.length > 1) {
          // 選取第 1 個有效選項 (避開「請選擇」)
          caseSelect.selectedIndex = 1;
          sendLog(`  ✓ 已成功選定案次號: ${caseSelect.options[1].textContent.trim()}`, 'info');
        } else {
          caseSelect.selectedIndex = 0;
          sendLog(`  ✓ 已選定唯一案次號: ${caseSelect.options[0].textContent.trim()}`, 'info');
        }
        caseSelect.dispatchEvent(new Event('input', { bubbles: true }));
        caseSelect.dispatchEvent(new Event('change', { bubbles: true }));
        try { if (typeof caseSelect.onchange === 'function') caseSelect.onchange(); } catch(e) {}
      } else {
        sendLog('  ℹ️ 案次號已為預設選項。', 'info');
      }

      await sleep(500);

      // ----------------------------------------------------
      // 步驟 4：點擊【確定存檔】按鈕送出歸檔作業 (依任務鍵單次鐵鎖)
      // 官方 ID: #updateSubmit
      // ----------------------------------------------------
      if (lastSaveKey === taskKey) return;

      const stillValid = await getValidatedSession();
      if (!stillValid || stillValid.runId !== runId) return;

      lastSaveKey = taskKey;
      sendLog('💾 步驟 4/4：正在點擊【確定存檔】按鈕 (#updateSubmit)...', 'info');

      // 先將狀態推進至 WAITING_CERT_SIGN，安靜等待自然人憑證簽章認證完成
      stillValid.stage = 'WAITING_CERT_SIGN';
      stillValid.processingDocId = currentTask.id;
      await chrome.storage.local.set({ archiveSession: stillValid });

      const confirmBtn = findConfirmSaveButton(document);
      if (confirmBtn) {
        try {
          confirmBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          confirmBtn.click();
        } catch(e) {
          confirmBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        }
      } else {
        try {
          if (typeof window.doConfirmSave === 'function') window.doConfirmSave();
        } catch(e) {}
      }

      sendLog('🔑 【提示】已送出【確定存檔】！自然人憑證認證中，請於彈出視窗輸入 PIN 碼完成簽章...', 'info');

    } finally {
      isExecuting = false;
    }
  }

  // 6. 狀態機主入口
  async function checkAndResumeArchiveSession() {
    if (isShellOrIrrelevantFrame()) return;
    if (isExecuting) return;

    const sessionData = await getValidatedSession();
    if (!sessionData) return;

    const { currentIndex, tasks, total, stage, runId } = sessionData;
    if (currentIndex >= tasks.length) return;

    const currentTask = tasks[currentIndex];

    // ============================================================
    // 情境 A：身處【待結案清單畫面】
    // ============================================================
    if (isDocListPage()) {
      // ----------------------------------------------------
      // 情況 A1：憑證簽章完成後畫面自動跳回清單，偵測該筆公文是否已移除
      // ----------------------------------------------------
      if (stage === 'WAITING_CERT_SIGN') {
        const remainingCbs = getVisibleListCheckboxes(document);
        const isStillInList = remainingCbs.some(cb => String(cb.value).trim() === String(currentTask.id).trim());

        if (!isStillInList) {
          // 立即鎖定 isExecuting，嚴格防止冷卻期間與 storage.onChanged / 看門狗撞車！
          isExecuting = true;
          try {
            sendLog(`🎉 [歸檔成功] 公文 ID: ${currentTask.id} 自然人憑證簽章完成，已自待結案清單移除！`, 'success');

            chrome.runtime.sendMessage({
              action: 'ARCHIVE_SESSION_STEP',
              docId: currentTask.id,
              status: 'success',
              current: currentIndex + 1,
              total
            });

            // 檢查是否所有公文已全數處理完畢
            if (currentIndex + 1 >= tasks.length) {
              sendLog('🏁 ========== 所有批次公文歸檔任務全數圓滿完成！ ==========', 'success');
              chrome.runtime.sendMessage({
                action: 'ARCHIVE_SESSION_STEP',
                step: 'ALL_COMPLETED',
                successCount: (sessionData.successCount || 0) + 1,
                failCount: 0
              });
              await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
              return;
            }

            // 先維持 WAITING_CERT_SIGN 等待 1.8 秒讓清單與環境完全穩定，再重新驗證授權並推進下一筆
            sendLog(`⏳ 待結案清單已就緒，等待 1.8 秒後自動接續處理第 ${currentIndex + 2} 筆公文...`, 'info');
            await sleep(1800);

            const freshSess = await getValidatedSession();
            if (!freshSess || freshSess.runId !== runId) return;

            freshSess.stage = 'TRIGGER_BY_USER';
            freshSess.currentIndex = currentIndex + 1;
            freshSess.successCount = (freshSess.successCount || 0) + 1;
            await chrome.storage.local.set({ archiveSession: freshSess });
          } finally {
            isExecuting = false;
          }

          await checkAndResumeArchiveSession();
          return;
        } else {
          // 仍在列表中，保持安靜等待
          return;
        }
      }

      // ----------------------------------------------------
      // 情況 A2：在清單頁面勾選公文並點擊左上角「存查」
      // ----------------------------------------------------
      if (stage !== 'TRIGGER_BY_USER') return;

      isExecuting = true;
      try {
        sendLog(`\n📄 [${currentIndex + 1}/${total}] 準備處理公文 ID: ${currentTask.id}`, 'info');
        sendLog(`   主旨: ${currentTask.title}`, 'info');

        chrome.runtime.sendMessage({
          action: 'ARCHIVE_SESSION_STEP',
          docId: currentTask.id,
          status: 'processing',
          current: currentIndex + 1,
          total
        });

        // 步驟 1：勾選目標公文核取方塊（嚴格比對 ID，找不到絕不誤勾其他筆）
        const checkSuccess = await selectTargetDocument(currentTask.id);
        if (!checkSuccess) {
          sendLog(`🛑 公文勾選驗證未通過，已安全中止批次歸檔作業！`, 'error');
          await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
          chrome.runtime.sendMessage({
            action: 'ARCHIVE_SESSION_STEP',
            docId: currentTask.id,
            status: 'failed',
            step: 'ABORTED',
            error: `待結案清單中找不到公文 ID ${currentTask.id}，已安全中止`
          });
          return;
        }

        // 步驟 2：點擊左上角的【存查】按鈕
        sendLog('⚡ 正在點擊左上角【存查】按鈕進入歸檔作業畫面...', 'info');

        const saveBtn = findListSaveButton(document);
        if (!saveBtn) {
          sendLog('❌ 未能定位到清單左上角【存查】按鈕，已安全中止！', 'error');
          await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
          chrome.runtime.sendMessage({
            action: 'ARCHIVE_SESSION_STEP',
            docId: currentTask.id,
            status: 'failed',
            step: 'ABORTED',
            error: '未能定位清單左上角【存查】按鈕'
          });
          return;
        }

        const latestSess = await getValidatedSession();
        if (!latestSess || latestSess.runId !== runId) return;

        latestSess.stage = 'WAITING_FORM_OPERATIONS';
        latestSess.processingDocId = currentTask.id;
        await chrome.storage.local.set({ archiveSession: latestSess });

        saveBtn.click();
        sendLog('⌛ 已點擊【存查】，等待畫面跳轉/載入並執行【附件歸檔 ➔ 檔號 ➔ 案次號 ➔ 確定存檔】...', 'info');

        // 待 finally 釋放互斥鎖後，排程表單輪詢，同時相容 SPA 局部切換與全頁跳轉
        setTimeout(() => {
          executeArchiveFormOperations(25000);
        }, 120);
        return;

      } finally {
        isExecuting = false;
      }
    }

    // ============================================================
    // 情境 B：身處【存查歸檔作業畫面】 (非清單頁)
    // ============================================================
    if (stage === 'WAITING_FORM_OPERATIONS') {
      executeArchiveFormOperations(25000);
    }
  }

  // 7. 監聽 Side Panel 與 Background 訊息
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // 唯讀抓取公文清單：僅由真正屬於待結案清單的 Frame 回覆，外殼 Frame 保持靜默以免搶答
    if (message.action === 'FETCH_PENDING_DOCS') {
      if (!isDocListPage()) {
        return false;
      }
      fetchAllPendingDocs().then(docs => {
        sendResponse({ success: true, docs: docs || [] });
      });
      return true;
    }

    // 停止與重設會話
    if (message.action === 'STOP_ARCHIVE_SESSION') {
      isExecuting = false;
      lastWaitLogKey = null;
      lastAttachKey = null;
      lastSaveKey = null;
      sendResponse({ success: true });
      return true;
    }

    // 啟動歸檔作業或喚醒指令（嚴格檢查授權與 runId）
    if (message.action === 'START_ARCHIVE_SESSION' || message.action === 'RESUME_ARCHIVE_SESSION') {
      if (isShellOrIrrelevantFrame()) {
        return false;
      }
      getValidatedSession().then(sess => {
        if (!sess) return;
        if (message.runId && sess.runId !== message.runId) return;

        if (isDocListPage()) {
          setTimeout(checkAndResumeArchiveSession, 100);
        } else if (sess.stage === 'WAITING_FORM_OPERATIONS') {
          executeArchiveFormOperations(10000);
        }
      }).catch(() => {});
      sendResponse({ success: true, page: isDocListPage() ? 'list' : 'form' });
      return true;
    }
  });

  // 8. 監聽 Storage 變化（僅監聽 archiveSession 狀態推進，並經 getValidatedSession 嚴格授權）
  chrome.storage.onChanged.addListener((changes, area) => {
    if (isShellOrIrrelevantFrame()) return;

    if (area === 'local' && changes.archiveSession) {
      const newVal = changes.archiveSession.newValue;
      if (!newVal || !newVal.isRunning) {
        isExecuting = false;
        return;
      }
      getValidatedSession().then(validSess => {
        if (!validSess) return;
        if (validSess.stage === 'WAITING_FORM_OPERATIONS' && !isDocListPage()) {
          executeArchiveFormOperations(25000);
          return;
        }
        if (isDocListPage() && (validSess.stage === 'WAITING_CERT_SIGN' || validSess.stage === 'TRIGGER_BY_USER')) {
          setTimeout(checkAndResumeArchiveSession, 200);
        }
      }).catch(() => {});
    }
  });

  // 9. 頁面載入完成時主動檢查（嚴格通過授權租約與分頁 ID 檢查才執行）
  function onPageReady() {
    if (isShellOrIrrelevantFrame()) return;

    getValidatedSession().then(session => {
      if (!session) return;

      if (session.stage === 'WAITING_FORM_OPERATIONS' && !isDocListPage()) {
        executeArchiveFormOperations(25000);
        return;
      }

      if (session.stage === 'WAITING_CERT_SIGN' && isDocListPage()) {
        setTimeout(checkAndResumeArchiveSession, 500);
        return;
      }

      if (session.stage === 'TRIGGER_BY_USER' && isDocListPage()) {
        setTimeout(checkAndResumeArchiveSession, 300);
      }
    }).catch(() => {});
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    onPageReady();
  } else {
    window.addEventListener('DOMContentLoaded', onPageReady);
    window.addEventListener('load', onPageReady);
  }

})();
