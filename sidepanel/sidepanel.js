/**
 * 電子公文自動歸檔小幫手 - 側邊欄核心控制器 (Side Panel Controller)
 */
import { MASTER_CATEGORIES, DEFAULT_FAVORITE_CODES, getCategoryDisplayName } from '../data/master_categories.js';

class SidePanelApp {
  constructor() {
    this.pendingDocs = [];
    this.favoriteCodes = [...DEFAULT_FAVORITE_CODES];
    this.isRunning = false;
    this.currentTabId = null;

    this.initElements();
    this.initEvents();
    this.loadFavorites();
    this.detectCurrentTab();
  }

  initElements() {
    // 狀態與標籤
    this.systemStatusEl = document.getElementById('systemStatus');
    this.docCountBadge = document.getElementById('docCountBadge');

    // 步驟 1
    this.btnFetchDocs = document.getElementById('btnFetchDocs');

    // 步驟 2
    this.batchCategorySelect = document.getElementById('batchCategorySelect');
    this.btnApplyAll = document.getElementById('btnApplyAll');
    this.docListEmpty = document.getElementById('docListEmpty');
    this.docListContainer = document.getElementById('docListContainer');

    // 步驟 3
    this.btnStartArchive = document.getElementById('btnStartArchive');
    this.progressBox = document.getElementById('progressBox');
    this.progressBarFill = document.getElementById('progressBarFill');
    this.progressText = document.getElementById('progressText');
    this.progressPercent = document.getElementById('progressPercent');

    // 日誌
    this.logConsole = document.getElementById('logConsole');
    this.btnClearLog = document.getElementById('btnClearLog');

    // 分類設定 Modal
    this.btnManageCategories = document.getElementById('btnManageCategories');
    this.categoryModal = document.getElementById('categoryModal');
    this.btnCloseModal = document.getElementById('btnCloseModal');
    this.categoryTextarea = document.getElementById('categoryTextarea');
    this.btnSaveCategories = document.getElementById('btnSaveCategories');
  }

  initEvents() {
    this.btnFetchDocs.addEventListener('click', () => this.handleFetchDocs());
    this.btnApplyAll.addEventListener('click', () => this.handleApplyAllCategories());
    this.btnStartArchive.addEventListener('click', () => this.handleStartBatchArchive());
    this.btnClearLog.addEventListener('click', () => this.clearLog());

    // Modal
    this.btnManageCategories.addEventListener('click', () => this.openCategoryModal());
    this.btnCloseModal.addEventListener('click', () => this.closeCategoryModal());
    this.btnSaveCategories.addEventListener('click', () => this.saveCategoryModal());

    // 監聽背景服務傳來的日誌或狀態訊息
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'LOG_MESSAGE') {
        this.log(message.text, message.level || 'info');
      } else if (message.action === 'DOC_ARCHIVED_STATUS') {
        this.updateDocStatus(message.docId, message.status);
      }
    });

    // 監聽分頁切換
    chrome.tabs.onActivated.addListener(() => this.detectCurrentTab());
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (changeInfo.status === 'complete') this.detectCurrentTab();
    });
  }

  log(message, type = 'info') {
    const timeStr = new Date().toLocaleTimeString('zh-TW', { hour12: false });
    const line = document.createElement('div');
    line.className = `log-line ${type}`;
    line.textContent = `[${timeStr}] ${message}`;
    this.logConsole.appendChild(line);
    this.logConsole.scrollTop = this.logConsole.scrollHeight;
  }

  clearLog() {
    this.logConsole.innerHTML = '';
    this.log('日誌已清空。', 'info');
  }

  async detectCurrentTab() {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;
      this.currentTabId = tab.id;

      const url = tab.url || '';
      const dot = this.systemStatusEl.querySelector('.status-dot');
      const text = this.systemStatusEl.querySelector('.status-text');

      if (url.includes('edoc.gov.taipei') || url.includes('localhost') || url.includes('127.0.0.1')) {
        dot.className = 'status-dot online';
        text.textContent = '已就緒 (公文系統分頁)';
      } else {
        dot.className = 'status-dot offline';
        text.textContent = '未在公文系統分頁';
      }
    } catch (e) {
      console.error(e);
    }
  }

  async loadFavorites() {
    try {
      const res = await chrome.storage.local.get('favoriteCategories');
      if (res && res.favoriteCategories && Array.isArray(res.favoriteCategories)) {
        this.favoriteCodes = res.favoriteCategories;
      } else {
        this.favoriteCodes = [...DEFAULT_FAVORITE_CODES];
        await chrome.storage.local.set({ favoriteCategories: this.favoriteCodes });
      }
    } catch (e) {
      console.warn('載入分類設定失敗，使用預設值', e);
      this.favoriteCodes = [...DEFAULT_FAVORITE_CODES];
    }
    this.renderBatchCategoryDropdown();
  }

  renderBatchCategoryDropdown() {
    this.batchCategorySelect.innerHTML = '';
    for (const code of this.favoriteCodes) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = getCategoryDisplayName(code);
      this.batchCategorySelect.appendChild(opt);
    }
    const manualOpt = document.createElement('option');
    manualOpt.value = 'MANUAL';
    manualOpt.textContent = '手動處理 (不自動歸檔)';
    this.batchCategorySelect.appendChild(manualOpt);
  }

  openCategoryModal() {
    this.categoryTextarea.value = this.favoriteCodes.join('\n');
    this.categoryModal.classList.remove('hidden');
  }

  closeCategoryModal() {
    this.categoryModal.classList.add('hidden');
  }

  async saveCategoryModal() {
    const lines = this.categoryTextarea.value.split('\n')
      .map(s => s.trim())
      .filter(s => s.length > 0 && !s.startsWith('#'));

    this.favoriteCodes = [...new Set(lines)];
    await chrome.storage.local.set({ favoriteCategories: this.favoriteCodes });
    this.renderBatchCategoryDropdown();
    this.renderDocCards(this.pendingDocs); // 同步更新下方卡片選單
    this.closeCategoryModal();
    this.log(`已成功更新常用分類號清單（共 ${this.favoriteCodes.length} 項）。`, 'success');
  }

  async handleFetchDocs() {
    if (this.isRunning) return;

    this.btnFetchDocs.disabled = true;
    this.log('🔍 開始掃描並讀取頁面待結案公文清單...', 'info');

    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) throw new Error('找不到作用中的公文分頁');

      // 發送訊息給 Content Script
      const response = await chrome.tabs.sendMessage(tab.id, { action: 'FETCH_PENDING_DOCS' });

      if (!response || !response.success) {
        throw new Error(response ? response.error : '未能從頁面取得回應，請確認是否已進入待結案畫面。');
      }

      this.pendingDocs = response.docs || [];
      this.log(`🎉 成功抓取 ${this.pendingDocs.length} 筆待結案公文！`, 'success');
      this.renderDocCards(this.pendingDocs);

    } catch (err) {
      this.log(`❌ 讀取清單失敗: ${err.message}`, 'error');
    } finally {
      this.btnFetchDocs.disabled = false;
    }
  }

  renderDocCards(docs) {
    if (!docs || docs.length === 0) {
      this.docListEmpty.classList.remove('hidden');
      this.docListContainer.classList.add('hidden');
      this.docCountBadge.classList.add('hidden');
      this.btnStartArchive.disabled = true;
      return;
    }

    this.docListEmpty.classList.add('hidden');
    this.docListContainer.classList.remove('hidden');
    this.docListContainer.innerHTML = '';
    this.docCountBadge.textContent = `已抓取 ${docs.length} 筆`;
    this.docCountBadge.classList.remove('hidden');
    this.btnStartArchive.disabled = false;

    const defaultCode = this.favoriteCodes[0] || '';

    docs.forEach((doc, idx) => {
      const card = document.createElement('div');
      card.className = 'doc-card';
      card.id = `docCard_${doc.id}`;

      // 卡片標頭：序號、ID、狀態
      const header = document.createElement('div');
      header.className = 'doc-card-header';
      header.innerHTML = `
        <div>
          <span class="doc-index">${idx + 1}.</span>
          <span class="doc-id">${doc.id}</span>
        </div>
        <span class="doc-status-badge pending" id="statusBadge_${doc.id}">待處理</span>
      `;

      // 主旨
      const title = document.createElement('div');
      title.className = 'doc-title';
      title.textContent = doc.title || '(無主旨)';

      // 分類下拉選單
      const selectBox = document.createElement('div');
      selectBox.className = 'doc-select-box';

      const select = document.createElement('select');
      select.className = 'form-select';
      select.id = `catSelect_${doc.id}`;

      for (const code of this.favoriteCodes) {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = getCategoryDisplayName(code);
        select.appendChild(opt);
      }
      const manualOpt = document.createElement('option');
      manualOpt.value = 'MANUAL';
      manualOpt.textContent = '手動處理 (不自動歸檔)';
      select.appendChild(manualOpt);

      if (defaultCode) select.value = defaultCode;

      selectBox.appendChild(select);

      card.appendChild(header);
      card.appendChild(title);
      card.appendChild(selectBox);

      this.docListContainer.appendChild(card);
    });
  }

  handleApplyAllCategories() {
    const targetVal = this.batchCategorySelect.value;
    if (!targetVal || this.pendingDocs.length === 0) return;

    this.pendingDocs.forEach(doc => {
      const sel = document.getElementById(`catSelect_${doc.id}`);
      if (sel) sel.value = targetVal;
    });

    const dispName = targetVal === 'MANUAL' ? '手動處理' : getCategoryDisplayName(targetVal);
    this.log(`⚡ 已將分類『${dispName}』快速套用至全部 ${this.pendingDocs.length} 筆公文。`, 'info');
  }

  async handleStartBatchArchive() {
    if (this.isRunning || this.pendingDocs.length === 0) return;

    // 整理待歸檔任務清單
    const tasks = [];
    this.pendingDocs.forEach(doc => {
      const sel = document.getElementById(`catSelect_${doc.id}`);
      const val = sel ? sel.value : '';
      if (val && val !== 'MANUAL') {
        tasks.push({
          id: doc.id,
          title: doc.title,
          categoryCode: val,
          displayName: getCategoryDisplayName(val)
        });
      } else {
        this.updateDocStatus(doc.id, 'skipped');
      }
    });

    if (tasks.length === 0) {
      alert('所有公文均設定為「手動處理」，無須執行自動歸檔。');
      return;
    }

    const confirmRun = confirm(`即將開始自動歸檔 ${tasks.length} 筆公文。\n系統將自動採用【第 1 頁優先動態補位消費演算法】。\n是否確定開始？`);
    if (!confirmRun) return;

    this.isRunning = true;
    this.btnStartArchive.disabled = true;
    this.btnFetchDocs.disabled = true;
    this.progressBox.classList.remove('hidden');

    this.log(`🚀 ========== 開始批次自動歸檔任務 (共 ${tasks.length} 筆) ==========`, 'info');

    let successCount = 0;
    let failCount = 0;

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) {
      this.log('❌ 找不到作用中的公文分頁', 'error');
      this.isRunning = false;
      return;
    }

    // 啟動前先發送「重置回第一頁」指令
    this.log('📌 確保公文清單位於第 1 頁...', 'info');
    await chrome.tabs.sendMessage(tab.id, { action: 'RESET_TO_FIRST_PAGE' });

    for (let i = 0; i < tasks.length; i++) {
      const task = tasks[i];
      const progressIdx = i + 1;
      this.updateProgress(progressIdx, tasks.length);

      this.log(`\n📄 [${progressIdx}/${tasks.length}] 正在處理公文 ID: ${task.id}`, 'info');
      this.log(`   主旨: ${task.title}`, 'info');
      this.log(`   歸檔分類: ${task.displayName}`, 'info');

      this.updateDocStatus(task.id, 'processing');

      try {
        const response = await chrome.tabs.sendMessage(tab.id, {
          action: 'ARCHIVE_SINGLE_DOC',
          docId: task.id,
          categoryCode: task.categoryCode
        });

        if (response && response.success) {
          successCount++;
          this.updateDocStatus(task.id, 'success');
          this.log(`🎉 [歸檔成功] 公文 ID ${task.id} 歸檔完成！`, 'success');
        } else {
          failCount++;
          this.updateDocStatus(task.id, 'failed');
          const errMsg = response ? response.error : '操作逾時或未知錯誤';
          this.log(`❌ [歸檔失敗] 公文 ID ${task.id}: ${errMsg}`, 'error');
        }
      } catch (err) {
        failCount++;
        this.updateDocStatus(task.id, 'failed');
        this.log(`❌ 處理過程異常: ${err.message}`, 'error');
      }

      // 適度休息 1 秒讓頁面 DOM 刷新穩定
      await new Promise(r => setTimeout(r, 1000));
    }

    this.log('\n🏁 ==================================================', 'info');
    this.log(`任務結束！成功處理: ${successCount} 筆，失敗/跳過: ${failCount} 筆。`, 'success');
    this.log('==================================================', 'info');

    this.isRunning = false;
    this.btnStartArchive.disabled = false;
    this.btnFetchDocs.disabled = false;
    alert(`批次自動歸檔任務完成！\n成功: ${successCount} 筆\n失敗: ${failCount} 筆`);
  }

  updateProgress(current, total) {
    const percent = Math.round((current / total) * 100);
    this.progressBarFill.style.width = `${percent}%`;
    this.progressText.textContent = `進度: ${current} / ${total}`;
    this.progressPercent.textContent = `${percent}%`;
  }

  updateDocStatus(docId, status) {
    const card = document.getElementById(`docCard_${docId}`);
    const badge = document.getElementById(`statusBadge_${docId}`);
    if (!card || !badge) return;

    card.className = `doc-card ${status}`;
    badge.className = `doc-status-badge ${status}`;

    const textMap = {
      pending: '待處理',
      processing: '歸檔中...',
      success: '✓ 已完成',
      failed: '✗ 失敗',
      skipped: '手動處理'
    };
    badge.textContent = textMap[status] || status;
  }
}

// 實例化啟動
document.addEventListener('DOMContentLoaded', () => {
  window.app = new SidePanelApp();
});
