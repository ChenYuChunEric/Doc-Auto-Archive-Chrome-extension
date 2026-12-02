/**
 * 電子公文自動歸檔小幫手 - 側邊欄核心控制器 (Side Panel Controller)
 */
import { 
  MASTER_CATEGORIES, 
  DEFAULT_FAVORITE_CODES, 
  DEFAULT_CATEGORY_GROUPS, 
  getCategoryDisplayName, 
  parseCategoryInfo 
} from '../data/master_categories.js';

class SidePanelApp {
  constructor() {
    this.pendingDocs = [];
    this.categoryGroups = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_GROUPS));
    this.activeGroupId = 'group_info';
    this.isRunning = false;
    this.currentTabId = null;
    this.activeRunId = null;
    this.watchdogTimer = null;
    this.keepAlivePort = null;

    this.initElements();
    this.initEvents();
    this.cleanupOrphanSessionOnOpen();
    this.loadCategoryGroups();
    this.detectCurrentTab();
  }

  // 取得目前作用中群組的代碼陣列
  get currentGroupCodes() {
    const group = this.categoryGroups.find(g => g.id === this.activeGroupId);
    return group ? group.codes : [];
  }

  // 取得目前作用中群組物件
  get currentGroup() {
    return this.categoryGroups.find(g => g.id === this.activeGroupId) || this.categoryGroups[0];
  }

  initElements() {
    // 頂部標題與快速跳轉
    this.headerTitleLink = document.getElementById('headerTitleLink');
    this.btnGoEdoc = document.getElementById('btnGoEdoc');
    this.systemStatusEl = document.getElementById('systemStatus');
    this.docCountBadge = document.getElementById('docCountBadge');

    // 步驟 1
    this.btnFetchDocs = document.getElementById('btnFetchDocs');

    // 步驟 2：業務群組與統一設定
    this.mainGroupSelect = document.getElementById('mainGroupSelect');
    this.btnQuickManageGroup = document.getElementById('btnQuickManageGroup');
    this.batchCategorySelect = document.getElementById('batchCategorySelect');
    this.btnApplyAll = document.getElementById('btnApplyAll');
    this.docListEmpty = document.getElementById('docListEmpty');
    this.docListContainer = document.getElementById('docListContainer');

    // 步驟 3：歸檔控制
    this.btnStartArchive = document.getElementById('btnStartArchive');
    this.btnStopArchive = document.getElementById('btnStopArchive');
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
    this.btnSaveCategories = document.getElementById('btnSaveCategories');
    this.modalSaveTip = document.getElementById('modalSaveTip');

    // 標籤頁
    this.modalTabs = document.querySelectorAll('.modal-tab');
    this.tabContents = document.querySelectorAll('.tab-content');
    this.badgeMyListCount = document.getElementById('badgeMyListCount');

    // Tab 1: 我的常用清單與群組管理
    this.modalCurrentGroupSelect = document.getElementById('modalCurrentGroupSelect');
    this.btnCreateNewGroup = document.getElementById('btnCreateNewGroup');
    this.btnRenameGroup = document.getElementById('btnRenameGroup');
    this.btnDeleteGroup = document.getElementById('btnDeleteGroup');
    this.currentGroupDesc = document.getElementById('currentGroupDesc');
    this.myCategoryListContainer = document.getElementById('myCategoryListContainer');
    this.btnResetDefaultCategories = document.getElementById('btnResetDefaultCategories');
    this.btnClearAllCategories = document.getElementById('btnClearAllCategories');
    this.customCodeInput = document.getElementById('customCodeInput');
    this.btnAddCustomCode = document.getElementById('btnAddCustomCode');

    // Tab 2: 全名單辭典 (搜尋與新增)
    this.dictTargetGroupSelect = document.getElementById('dictTargetGroupSelect');
    this.dictSearchInput = document.getElementById('dictSearchInput');
    this.btnClearSearch = document.getElementById('btnClearSearch');
    this.dictFilterTags = document.getElementById('dictFilterTags');
    this.dictResultCountText = document.getElementById('dictResultCountText');
    this.dictListContainer = document.getElementById('dictListContainer');
    this.currentDictFilter = 'ALL';

    // Tab 3: 備份與匯出/匯入
    this.btnExportJson = document.getElementById('btnExportJson');
    this.btnExportClipboard = document.getElementById('btnExportClipboard');
    this.btnTriggerFileInput = document.getElementById('btnTriggerFileInput');
    this.importFileInput = document.getElementById('importFileInput');
    this.importFileStatus = document.getElementById('importFileStatus');
    this.importTextarea = document.getElementById('importTextarea');
    this.btnImportText = document.getElementById('btnImportText');
  }

  initEvents() {
    // 頂部直接跳轉公文系統
    if (this.headerTitleLink) {
      this.headerTitleLink.addEventListener('click', () => this.handleGoToEdoc());
    }
    if (this.btnGoEdoc) {
      this.btnGoEdoc.addEventListener('click', () => this.handleGoToEdoc());
    }

    this.btnFetchDocs.addEventListener('click', () => this.handleFetchDocs());
    this.btnApplyAll.addEventListener('click', () => this.handleApplyAllCategories());
    this.btnStartArchive.addEventListener('click', () => this.handleStartBatchArchive());
    if (this.btnStopArchive) {
      this.btnStopArchive.addEventListener('click', () => this.handleStopBatchArchive(false));
    }
    this.btnClearLog.addEventListener('click', () => this.clearLog());

    // 主介面群組切換
    if (this.mainGroupSelect) {
      this.mainGroupSelect.addEventListener('change', (e) => {
        this.switchActiveGroup(e.target.value);
      });
    }
    if (this.btnQuickManageGroup) {
      this.btnQuickManageGroup.addEventListener('click', () => {
        this.openCategoryModal();
      });
    }

    // Modal 開關與完成
    this.btnManageCategories.addEventListener('click', () => this.openCategoryModal());
    this.btnCloseModal.addEventListener('click', () => this.closeCategoryModal());
    this.btnSaveCategories.addEventListener('click', () => this.closeCategoryModal());

    // Modal 標籤頁切換
    this.modalTabs.forEach(tabBtn => {
      tabBtn.addEventListener('click', () => {
        const targetTabId = tabBtn.getAttribute('data-tab');
        this.switchModalTab(targetTabId);
      });
    });

    // Tab 1 群組管理與操作
    if (this.modalCurrentGroupSelect) {
      this.modalCurrentGroupSelect.addEventListener('change', (e) => {
        this.switchActiveGroup(e.target.value);
      });
    }
    if (this.btnCreateNewGroup) {
      this.btnCreateNewGroup.addEventListener('click', () => this.handleCreateNewGroup());
    }
    if (this.btnRenameGroup) {
      this.btnRenameGroup.addEventListener('click', () => this.handleRenameGroup());
    }
    if (this.btnDeleteGroup) {
      this.btnDeleteGroup.addEventListener('click', () => this.handleDeleteGroup());
    }

    this.btnAddCustomCode.addEventListener('click', () => this.handleCustomCodeAdd());
    this.customCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.handleCustomCodeAdd();
    });
    this.btnResetDefaultCategories.addEventListener('click', () => this.handleResetDefaultCategories());
    this.btnClearAllCategories.addEventListener('click', () => this.handleClearAllCategories());

    // Tab 2 操作 (辭典搜尋與篩選)
    this.dictSearchInput.addEventListener('input', () => this.handleDictSearch());
    this.btnClearSearch.addEventListener('click', () => this.handleClearSearch());
    this.dictFilterTags.addEventListener('click', (e) => this.handleTagFilterClick(e));

    // Tab 3 操作 (備份匯出與匯入)
    this.btnExportJson.addEventListener('click', () => this.handleExportJson());
    this.btnExportClipboard.addEventListener('click', () => this.handleExportClipboard());
    this.btnTriggerFileInput.addEventListener('click', () => this.importFileInput.click());
    this.importFileInput.addEventListener('change', (e) => this.handleFileImport(e));
    this.btnImportText.addEventListener('click', () => this.handleTextImport());

    // 監聽來自 Content Script / Service Worker 的跨頁狀態與存活確認訊息
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.action === 'LOG_MESSAGE') {
        this.log(message.text, message.level || 'info');
      } else if (message.action === 'ARCHIVE_SESSION_STEP') {
        // 跨頁歸檔單步狀態反饋
        this.handleArchiveStepUpdate(message);
      } else if (message.action === 'PING_ACTIVE_RUN') {
        if (this.isRunning && this.activeRunId && (!message.runId || message.runId === this.activeRunId)) {
          sendResponse({ alive: true, runId: this.activeRunId });
          return false;
        }
      }
    });

    // 側邊欄關閉或重新載入時，立即主動清除授權與任務，杜絕殘留任務在背景偷跑
    const abortOnPanelUnload = () => {
      if (this.isRunning) {
        this.isRunning = false;
        this.activeRunId = null;
        if (this.watchdogTimer) clearInterval(this.watchdogTimer);
        chrome.runtime.sendMessage({ action: 'STOP_ACTIVE_RUN', reason: '側邊欄已關閉' }).catch(() => {});
        chrome.storage.local.remove(['archiveSession', 'archiveLease']).catch(() => {});
      }
    };
    window.addEventListener('pagehide', abortOnPanelUnload);
    window.addEventListener('beforeunload', abortOnPanelUnload);

    // 監聽分頁切換
    chrome.tabs.onActivated.addListener(() => this.detectCurrentTab());
    chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
      if (changeInfo.status === 'complete') this.detectCurrentTab();
    });
  }

  // 跳轉至公文系統登入頁面
  async handleGoToEdoc() {
    const edocUrl = 'https://edoc.gov.taipei/';
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab) {
        await chrome.tabs.update(tab.id, { url: edocUrl });
      } else {
        await chrome.tabs.create({ url: edocUrl });
      }
      this.log('🔗 已在瀏覽器跳轉至臺北市電子公文系統。', 'info');
    } catch (e) {
      console.error(e);
      window.open(edocUrl, '_blank');
    }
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

  // 智慧獲取作用中的公文系統分頁 (嚴格過濾 chrome:// 等內部頁面)
  async getTargetEdocTab() {
    try {
      // 1. 先檢查當前活動分頁
      const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (activeTab && activeTab.url) {
        const url = activeTab.url.toLowerCase();
        if (
          url.includes('edoc.gov.taipei') ||
          url.includes('test_harness') ||
          ((url.includes('localhost') || url.includes('127.0.0.1')) && !url.includes('chrome://'))
        ) {
          return activeTab;
        }
      }

      // 2. 若當前分頁為 chrome://extensions 等管理頁面，搜尋已開啟之公文系統分頁
      const edocTabs = await chrome.tabs.query({ url: '*://edoc.gov.taipei/*' });
      if (edocTabs && edocTabs.length > 0) {
        return edocTabs.find(t => t.active) || edocTabs[0];
      }

      // 3. 搜尋本地測試分頁
      const localTabs = await chrome.tabs.query({ url: '*://*/*test_harness*' });
      if (localTabs && localTabs.length > 0) {
        return localTabs[0];
      }
    } catch (e) {}
    return null;
  }

  async detectCurrentTab() {
    try {
      const tab = await this.getTargetEdocTab();
      const dot = this.systemStatusEl.querySelector('.status-dot');
      const text = this.systemStatusEl.querySelector('.status-text');

      if (tab && tab.url && (tab.url.includes('edoc.gov.taipei') || tab.url.includes('test_harness') || tab.url.includes('localhost') || tab.url.includes('127.0.0.1'))) {
        this.currentTabId = tab.id;
        dot.className = 'status-dot online';
        text.textContent = '已就緒 (公文系統分頁)';
      } else {
        dot.className = 'status-dot offline';
        text.textContent = '未在公文系統分頁';
      }
    } catch (e) {}
  }

  // 載入群組與個人化分類設定
  async loadCategoryGroups() {
    try {
      const res = await chrome.storage.local.get(['categoryGroups', 'activeGroupId', 'favoriteCategories']);
      if (res.categoryGroups && Array.isArray(res.categoryGroups) && res.categoryGroups.length > 0) {
        this.categoryGroups = res.categoryGroups;
      } else if (res.favoriteCategories && Array.isArray(res.favoriteCategories) && res.favoriteCategories.length > 0) {
        // 向下相容舊版
        this.categoryGroups = [
          { id: 'group_info', name: '常用分類群組', codes: res.favoriteCategories }
        ];
      } else {
        this.categoryGroups = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_GROUPS));
      }

      if (res.activeGroupId && this.categoryGroups.some(g => g.id === res.activeGroupId)) {
        this.activeGroupId = res.activeGroupId;
      } else {
        this.activeGroupId = this.categoryGroups[0].id;
      }

      // 同步儲存一次以確保結構完整
      await chrome.storage.local.set({ 
        categoryGroups: this.categoryGroups,
        activeGroupId: this.activeGroupId 
      });
    } catch (e) {
      console.warn('載入群組設定失敗，使用預設值', e);
      this.categoryGroups = JSON.parse(JSON.stringify(DEFAULT_CATEGORY_GROUPS));
      this.activeGroupId = this.categoryGroups[0].id;
    }

    this.renderGroupSelectors();
    this.renderBatchCategoryDropdown();
  }

  // 渲染所有群組下拉選單（主畫面、Modal、辭典目標群組）
  renderGroupSelectors() {
    const selects = [this.mainGroupSelect, this.modalCurrentGroupSelect, this.dictTargetGroupSelect];
    selects.forEach(selectEl => {
      if (!selectEl) return;
      selectEl.innerHTML = '';
      this.categoryGroups.forEach(grp => {
        const opt = document.createElement('option');
        opt.value = grp.id;
        opt.textContent = `${grp.name} (${grp.codes.length}項)`;
        if (grp.id === this.activeGroupId) opt.selected = true;
        selectEl.appendChild(opt);
      });
    });

    if (this.currentGroupDesc) {
      this.currentGroupDesc.textContent = `目前群組：【${this.currentGroup.name}】（共 ${this.currentGroup.codes.length} 項）：`;
    }
  }

  // 切換作用中業務群組
  async switchActiveGroup(groupId) {
    if (!this.categoryGroups.some(g => g.id === groupId)) return;
    this.activeGroupId = groupId;
    await chrome.storage.local.set({ activeGroupId: groupId });

    this.renderGroupSelectors();
    this.renderBatchCategoryDropdown();
    this.renderDocCards(this.pendingDocs); // 同步更新公文卡片中的分類

    if (!this.categoryModal.classList.contains('hidden')) {
      this.renderMyCategoryList();
      this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    }

    this.log(`💼 已切換業務身分群組至：【${this.currentGroup.name}】`, 'info');
  }

  // 新增自訂群組
  async handleCreateNewGroup() {
    const name = prompt('請輸入新業務群組或身分標籤名稱 (例如: 職務代理-設備組、出納業務)：');
    if (!name || !name.trim()) return;

    const trimmed = name.trim();
    if (this.categoryGroups.some(g => g.name === trimmed)) {
      alert('已存在相同名稱的群組！');
      return;
    }

    const newGroup = {
      id: 'grp_' + Date.now(),
      name: trimmed,
      codes: []
    };

    this.categoryGroups.push(newGroup);
    this.activeGroupId = newGroup.id;
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderMyCategoryList();
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    this.showSaveTip(`已建立新群組：【${trimmed}】`);
  }

  // 重新命名群組
  async handleRenameGroup() {
    const cur = this.currentGroup;
    const newName = prompt('請輸入群組新名稱：', cur.name);
    if (!newName || !newName.trim() || newName.trim() === cur.name) return;

    cur.name = newName.trim();
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderBatchCategoryDropdown();
    this.showSaveTip(`群組已更名為：【${cur.name}】`);
  }

  // 刪除當前群組
  async handleDeleteGroup() {
    if (this.categoryGroups.length <= 1) {
      alert('至少需保留一個業務群組，無法刪除！');
      return;
    }

    const cur = this.currentGroup;
    if (!confirm(`確定要刪除群組【${cur.name}】及其內部的分類設定嗎？`)) return;

    this.categoryGroups = this.categoryGroups.filter(g => g.id !== cur.id);
    this.activeGroupId = this.categoryGroups[0].id;
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderBatchCategoryDropdown();
    this.renderMyCategoryList();
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    this.showSaveTip(`已刪除群組【${cur.name}】`);
  }

  // 儲存群組資料庫
  async saveGroupsToStorage() {
    await chrome.storage.local.set({ 
      categoryGroups: this.categoryGroups,
      activeGroupId: this.activeGroupId 
    });
    this.renderBatchCategoryDropdown();
  }

  // 渲染「步驟 2 快速統一設定」下拉選單
  renderBatchCategoryDropdown() {
    this.batchCategorySelect.innerHTML = '';
    const codes = this.currentGroupCodes;

    for (const code of codes) {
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
    this.currentDictFilter = 'ALL';
    this.dictSearchInput.value = '';
    this.btnClearSearch.classList.add('hidden');
    this.dictFilterTags.querySelectorAll('.tag-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-filter') === 'ALL');
    });

    this.renderGroupSelectors();
    this.switchModalTab('tabMyList');
    this.renderMyCategoryList();
    this.renderDictionaryList('', 'ALL');
    this.categoryModal.classList.remove('hidden');
  }

  closeCategoryModal() {
    this.categoryModal.classList.add('hidden');
    this.renderBatchCategoryDropdown();
    this.renderDocCards(this.pendingDocs);
  }

  switchModalTab(targetTabId) {
    this.modalTabs.forEach(tab => {
      tab.classList.toggle('active', tab.getAttribute('data-tab') === targetTabId);
    });
    this.tabContents.forEach(content => {
      content.classList.toggle('active', content.id === targetTabId);
    });

    if (targetTabId === 'tabDictionary') {
      this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    } else if (targetTabId === 'tabMyList') {
      this.renderMyCategoryList();
    }
  }

  // 1. 渲染「我的常用清單」（當前選定群組）
  renderMyCategoryList() {
    this.myCategoryListContainer.innerHTML = '';
    const codes = this.currentGroupCodes;
    this.badgeMyListCount.textContent = codes.length;

    if (codes.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'list-empty';
      emptyDiv.style.padding = '20px';
      emptyDiv.innerHTML = `<p>群組【${this.currentGroup.name}】尚未加入分類號，請點擊上方「全名單辭典」分頁挑選新增！</p>`;
      this.myCategoryListContainer.appendChild(emptyDiv);
      return;
    }

    codes.forEach((code) => {
      const info = parseCategoryInfo(code);
      const row = document.createElement('div');
      row.className = 'cat-item-row';

      row.innerHTML = `
        <div class="cat-item-info">
          <div class="cat-item-top">
            <span class="cat-code-badge">${info.code}</span>
            <span class="cat-years-badge">${info.years}</span>
          </div>
          <span class="cat-item-name" title="${info.name}">${info.name}</span>
        </div>
        <div class="cat-item-actions">
          <button class="btn-item-del" title="自此群組中移除">🗑️</button>
        </div>
      `;

      row.querySelector('.btn-item-del').addEventListener('click', () => {
        this.removeCategoryCode(code);
      });

      this.myCategoryListContainer.appendChild(row);
    });
  }

  // 2. 渲染「全名單辭典 (搜尋與新增)」
  renderDictionaryList(keyword = '', filterDept = 'ALL') {
    this.dictListContainer.innerHTML = '';
    const kw = keyword.toLowerCase();
    const targetGroupId = this.dictTargetGroupSelect ? this.dictTargetGroupSelect.value : this.activeGroupId;
    const targetGroup = this.categoryGroups.find(g => g.id === targetGroupId) || this.currentGroup;
    const targetCodes = targetGroup ? targetGroup.codes : [];

    const allEntries = Object.entries(MASTER_CATEGORIES);
    const matched = allEntries.filter(([code, fullText]) => {
      // 科室標籤篩選
      if (filterDept !== 'ALL') {
        const text = fullText;
        if (filterDept === 'INFO' && !code.startsWith('037504') && !code.startsWith('037505') && !text.includes('資訊') && !text.includes('資安')) return false;
        if (filterDept === 'GENERAL' && !code.startsWith('0301') && !text.includes('總務') && !text.includes('文書') && !text.includes('出納') && !text.includes('採購')) return false;
        if (filterDept === 'ACAD' && !code.startsWith('037501') && !code.startsWith('037502') && !code.startsWith('037503') && !code.startsWith('037506') && !code.startsWith('037507')) return false;
        if (filterDept === 'STUDENT' && !code.startsWith('0376')) return false;
        if (filterDept === 'HR' && !code.startsWith('0302')) return false;
        if (filterDept === 'ACCOUNTING' && !code.startsWith('0303')) return false;
        if (filterDept === 'COUNSEL' && !code.startsWith('0377') && !code.startsWith('0378') && !code.startsWith('0379') && !code.startsWith('0380')) return false;
      }

      // 關鍵字搜尋過濾
      if (kw) {
        return code.toLowerCase().includes(kw) || fullText.toLowerCase().includes(kw);
      }

      return true;
    });

    this.dictResultCountText.textContent = `共 ${matched.length} 項分類條目 (目標群組: ${targetGroup.name})`;

    if (matched.length === 0) {
      const emptyDiv = document.createElement('div');
      emptyDiv.className = 'list-empty';
      emptyDiv.style.padding = '15px';
      emptyDiv.innerHTML = '<p>無符合條件的公務分類號。</p>';
      this.dictListContainer.appendChild(emptyDiv);
      return;
    }

    matched.forEach(([code]) => {
      const info = parseCategoryInfo(code);
      const isAdded = targetCodes.includes(code);

      const row = document.createElement('div');
      row.className = 'cat-item-row';

      row.innerHTML = `
        <div class="cat-item-info">
          <div class="cat-item-top">
            <span class="cat-code-badge">${info.code}</span>
            <span class="cat-years-badge">${info.years}</span>
          </div>
          <span class="cat-item-name" title="${info.name}">${info.name}</span>
        </div>
        <div class="cat-item-actions">
          <button class="btn-item-add ${isAdded ? 'added' : ''}" ${isAdded ? 'disabled' : ''}>
            ${isAdded ? '✔ 已在群內' : '+ 加入群組'}
          </button>
        </div>
      `;

      if (!isAdded) {
        row.querySelector('.btn-item-add').addEventListener('click', () => {
          this.addCategoryCode(code, targetGroupId);
        });
      }

      this.dictListContainer.appendChild(row);
    });
  }

  // 3. 新增分類號至指定群組
  async addCategoryCode(code, groupId = null) {
    const cleanCode = code.trim();
    if (!cleanCode) return;

    const targetGroup = this.categoryGroups.find(g => g.id === (groupId || this.activeGroupId)) || this.currentGroup;
    if (targetGroup.codes.includes(cleanCode)) {
      this.showSaveTip(`分類號 ${cleanCode} 已存在於【${targetGroup.name}】中`);
      return;
    }

    targetGroup.codes.push(cleanCode);
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderMyCategoryList();
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    this.showSaveTip(`已將 ${cleanCode} 加入【${targetGroup.name}】`);
  }

  // 4. 自當前群組移除分類號
  async removeCategoryCode(code) {
    const cur = this.currentGroup;
    cur.codes = cur.codes.filter(c => c !== code);
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderMyCategoryList();
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    this.showSaveTip(`已自【${cur.name}】移除 ${code}`);
  }

  showSaveTip(message = '變更已自動同步儲存') {
    if (this.modalSaveTip) {
      this.modalSaveTip.textContent = `✓ ${message}`;
      this.modalSaveTip.style.opacity = '1';
      setTimeout(() => {
        if (this.modalSaveTip) this.modalSaveTip.textContent = '變更已自動同步儲存';
      }, 3000);
    }
  }

  // 6. 重設當前群組為預設核心4項
  async handleResetDefaultCategories() {
    if (!confirm(`確定要將【${this.currentGroup.name}】恢復為系統預設 4 項核心資訊檔號嗎？`)) return;
    this.currentGroup.codes = [...DEFAULT_FAVORITE_CODES];
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderMyCategoryList();
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    this.showSaveTip('已恢復為預設 4 項資訊檔號');
  }

  // 7. 清空當前群組分類
  async handleClearAllCategories() {
    if (!confirm(`確定要清空群組【${this.currentGroup.name}】內所有分類號嗎？`)) return;
    this.currentGroup.codes = [];
    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderMyCategoryList();
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
    this.showSaveTip('已清空當前群組分類號');
  }

  // 8. 手動自訂代碼新增至當前群組
  handleCustomCodeAdd() {
    const val = this.customCodeInput.value.trim();
    if (!val) {
      alert('請先輸入分類代碼！');
      return;
    }
    this.addCategoryCode(val);
    this.customCodeInput.value = '';
  }

  // 9. 辭典搜尋與標籤過濾
  handleDictSearch() {
    const kw = this.dictSearchInput.value.trim();
    this.btnClearSearch.classList.toggle('hidden', kw.length === 0);
    this.renderDictionaryList(kw, this.currentDictFilter);
  }

  handleClearSearch() {
    this.dictSearchInput.value = '';
    this.btnClearSearch.classList.add('hidden');
    this.renderDictionaryList('', this.currentDictFilter);
  }

  handleTagFilterClick(e) {
    const btn = e.target.closest('.tag-btn');
    if (!btn) return;
    this.dictFilterTags.querySelectorAll('.tag-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    this.currentDictFilter = btn.getAttribute('data-filter') || 'ALL';
    this.renderDictionaryList(this.dictSearchInput.value.trim(), this.currentDictFilter);
  }

  // 10. 備份與匯出/匯入 (完整群組備份)
  handleExportJson() {
    const exportData = {
      title: '臺北市電子公文自動歸檔小幫手 - 常用分類群組備份',
      exportDate: new Date().toISOString(),
      categoryGroups: this.categoryGroups,
      activeGroupId: this.activeGroupId
    };

    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `edoc_groups_backup_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    this.showSaveTip('已成功匯出完整群組 JSON 備份檔！');
  }

  handleExportClipboard() {
    const text = this.currentGroupCodes.join('\n');
    navigator.clipboard.writeText(text).then(() => {
      this.showSaveTip(`已複製【${this.currentGroup.name}】代碼至剪貼簿！`);
    }).catch(err => {
      alert('複製失敗: ' + err);
    });
  }

  handleFileImport(e) {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      this.processImportText(event.target.result);
      this.importFileStatus.textContent = `已讀取檔案: ${file.name}`;
      setTimeout(() => { this.importFileStatus.textContent = ''; }, 4000);
    };
    reader.onerror = () => alert('讀取檔案失敗！');
    reader.readAsText(file);
  }

  handleTextImport() {
    const text = this.importTextarea.value.trim();
    if (!text) {
      alert('請先貼上分類號清單文字或 JSON！');
      return;
    }
    this.processImportText(text);
    this.importTextarea.value = '';
  }

  async processImportText(rawText) {
    const isMerge = document.querySelector('input[name="importMode"]:checked')?.value === 'merge';

    try {
      const json = JSON.parse(rawText);
      // 若是完整群組結構
      if (json && Array.isArray(json.categoryGroups) && json.categoryGroups.length > 0) {
        if (isMerge) {
          json.categoryGroups.forEach(importedGrp => {
            const existing = this.categoryGroups.find(g => g.name === importedGrp.name);
            if (existing) {
              existing.codes = [...new Set([...existing.codes, ...importedGrp.codes])];
            } else {
              this.categoryGroups.push(importedGrp);
            }
          });
        } else {
          this.categoryGroups = json.categoryGroups;
          this.activeGroupId = json.activeGroupId || this.categoryGroups[0].id;
        }

        await this.saveGroupsToStorage();
        this.renderGroupSelectors();
        this.renderMyCategoryList();
        this.renderDictionaryList('', this.currentDictFilter);
        alert(`🎉 成功匯入群組備份！目前共有 ${this.categoryGroups.length} 個業務群組。`);
        return;
      }
    } catch {
      // 非 JSON 格式，按行純文字解析
    }

    // 純文字代碼或單一陣列處理
    let lines = rawText.split('\n')
      .map(line => line.trim())
      .filter(line => line.length > 0 && !line.startsWith('#'));

    if (lines.length === 0) {
      alert('未能從匯入內容解析出有效代碼！');
      return;
    }

    const cur = this.currentGroup;
    if (isMerge) {
      cur.codes = [...new Set([...cur.codes, ...lines])];
    } else {
      cur.codes = [...new Set(lines)];
    }

    await this.saveGroupsToStorage();
    this.renderGroupSelectors();
    this.renderMyCategoryList();
    this.renderDictionaryList('', this.currentDictFilter);
    alert(`🎉 成功匯入 ${lines.length} 筆分類號至群組【${cur.name}】！`);
  }

  // 抓取待結案公文清單 (純唯讀掃描，絕不觸發任何歸檔動作)
  async handleFetchDocs() {
    this.teardownRunInfrastructure();
    this.btnFetchDocs.disabled = true;
    this.log('🔍 開始掃描並讀取頁面待結案公文清單...', 'info');

    try {
      // 1. 強制清除任何先前殘留的歸檔狀態與授權租約，保證絕不意外自動執行歸檔
      await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
      this.isRunning = false;
      this.btnStartArchive.disabled = false;
      this.progressBox.classList.add('hidden');

      // 智慧錨定公文分頁：若目前分頁不是公文系統，主動搜尋包含 edoc.gov.taipei 的分頁 (嚴格過濾 chrome://)
      const tab = await this.getTargetEdocTab();

      if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
        this.log('⚠️ 請先開啟並切換至臺北市電子公文系統（待結案）分頁。', 'warn');
        this.btnFetchDocs.disabled = false;
        return;
      }

      // 發送停止訊號確保任何前次殘留之定時器立即中斷
      try {
        await chrome.tabs.sendMessage(tab.id, { action: 'STOP_ARCHIVE_SESSION' });
      } catch (e) {}

      let allDocs = [];
      const fetchFunc = () => {
        const list = [];
        const checkboxes = document.querySelectorAll('input[type="checkbox"][name="ids"], tbody#listTBODY input[type="checkbox"]');
        checkboxes.forEach(cb => {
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
            if (matchNum) docNumber = matchNum[0];
          }
          list.push({ id, title, docNumber: docNumber || id });
        });
        return list;
      };

      // 2. 穿透掃描所有 Frame (含最多 2 次輕量重試)
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          const frameResults = await chrome.scripting.executeScript({
            target: { tabId: tab.id, allFrames: true },
            func: fetchFunc
          });

          if (frameResults && Array.isArray(frameResults)) {
            for (const res of frameResults) {
              if (res.result && Array.isArray(res.result) && res.result.length > 0) {
                allDocs = res.result;
                break;
              }
            }
          }
        } catch (scriptErr) {
          // 靜默捕捉，避免在 Chrome Extensions 管理介面留下警報日誌
        }

        if (allDocs.length > 0) break;
        // 若第一次未抓到，等待 600ms 讓頁面或 iframe 渲染完成後再試
        if (attempt < 2) await new Promise(r => setTimeout(r, 600));
      }

      // 3. Fallback：如果 executeScript 未能抓到，嘗試透過 tabs.sendMessage 獲取
      if (allDocs.length === 0) {
        try {
          const response = await chrome.tabs.sendMessage(tab.id, { action: 'FETCH_PENDING_DOCS' });
          if (response && response.success && response.docs && response.docs.length > 0) {
            allDocs = response.docs;
          }
        } catch (e) {}
      }

      // 4. 去重處理
      const uniqueMap = new Map();
      allDocs.forEach(d => {
        if (!uniqueMap.has(d.id)) uniqueMap.set(d.id, d);
      });
      this.pendingDocs = Array.from(uniqueMap.values());

      if (this.pendingDocs.length > 0) {
        this.log(`🎉 成功抓取 ${this.pendingDocs.length} 筆待結案公文！`, 'success');
        this.renderDocCards(this.pendingDocs);
      } else {
        this.log('⚠️ 未在頁面上偵測到任何待結案公文，請確認是否已進入「待結案」畫面。', 'warn');
        this.renderDocCards([]);
      }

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

    const groupCodes = this.currentGroupCodes;
    const defaultCode = groupCodes[0] || '';

    docs.forEach((doc, idx) => {
      const card = document.createElement('div');
      card.className = 'doc-card';
      card.id = `docCard_${doc.id}`;

      // 卡片標頭：顯示文號與系統 ID
      const header = document.createElement('div');
      header.className = 'doc-card-header';
      const displayText = doc.docNumber && doc.docNumber !== doc.id ? `${doc.docNumber} (${doc.id})` : doc.id;
      header.innerHTML = `
        <div>
          <span class="doc-index">${idx + 1}.</span>
          <span class="doc-id" title="系統ID: ${doc.id}">${displayText}</span>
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

      for (const code of groupCodes) {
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

  // 開啟側邊欄時立即清理任何殘留之孤立會話，確保未按開始絕不自動執行
  async cleanupOrphanSessionOnOpen() {
    try {
      const { archiveSession, archiveLease } = await chrome.storage.local.get(['archiveSession', 'archiveLease']);
      if (archiveSession || archiveLease) {
        await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
        chrome.runtime.sendMessage({ action: 'STOP_ACTIVE_RUN', reason: '側邊欄重新開啟清理前次殘留' }).catch(() => {});
        this.log('🧹 已自動清除前次未完成之殘留歸檔狀態，目前處於安全待機模式。', 'info');
      }
    } catch (e) {}
  }

  // 關閉或重設主動連線與看門狗計時器
  teardownRunInfrastructure() {
    this.isRunning = false;
    this.activeRunId = null;
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    if (this.keepAlivePort) {
      try {
        this.keepAlivePort.postMessage({ type: 'STOP_RUN' });
      } catch (e) {}
      try {
        this.keepAlivePort.disconnect();
      } catch (e) {}
      this.keepAlivePort = null;
    }
    if (this.btnStopArchive) {
      this.btnStopArchive.classList.add('hidden');
      this.btnStopArchive.disabled = false;
    }
    this.btnFetchDocs.disabled = false;
    this.btnStartArchive.disabled = this.pendingDocs.length === 0;
  }

  // 緊急停止批次歸檔
  async handleStopBatchArchive(silent = false) {
    this.teardownRunInfrastructure();
    try {
      await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
      await chrome.runtime.sendMessage({ action: 'STOP_ACTIVE_RUN', reason: '使用者手動中止歸檔' });
    } catch (e) {}
    if (!silent) {
      this.log('⏹️ 已手動緊急中止自動歸檔作業，所有殘留授權均已清除！', 'warn');
    }
  }

  // 啟動跨頁智慧批次歸檔 (跨頁狀態機核心 + 嚴格一次性授權租約)
  async handleStartBatchArchive() {
    if (this.isRunning || this.pendingDocs.length === 0) return;

    const tab = await this.getTargetEdocTab();
    if (!tab || !tab.url || tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://')) {
      this.log('❌ 找不到作用中的公文分頁，請確認公文系統（待結案）分頁已開啟。', 'error');
      return;
    }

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

    const confirmRun = confirm(`即將開始自動歸檔 ${tasks.length} 筆公文。\n系統將自動勾選公文、點選存查、附件歸檔、設定檔號及案次號、點選確定存檔，並等待您輸入自然人憑證 PIN 碼完成簽章。\n是否確定開始？`);
    if (!confirmRun) return;

    const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.isRunning = true;
    this.activeRunId = runId;
    this.btnStartArchive.disabled = true;
    this.btnFetchDocs.disabled = true;
    if (this.btnStopArchive) {
      this.btnStopArchive.classList.remove('hidden');
      this.btnStopArchive.disabled = false;
    }
    this.progressBox.classList.remove('hidden');

    this.log(`🚀 ========== 開始跨頁批次自動歸檔任務 (共 ${tasks.length} 筆) ==========`, 'info');

    // 建立與背景服務的側邊欄存活 Port（一旦側邊欄關閉，背景服務立刻中止工作）
    const connectPanelPort = () => {
      try {
        const port = chrome.runtime.connect({ name: 'ARCHIVE_PANEL_PORT' });
        port.postMessage({ type: 'START_RUN', runId, tabId: tab.id });
        port.onDisconnect.addListener(() => {
          if (this.isRunning && this.activeRunId === runId) {
            this.keepAlivePort = connectPanelPort();
          }
        });
        return port;
      } catch (e) {
        return null;
      }
    };
    this.keepAlivePort = connectPanelPort();

    // 建立跨頁工作會話與 30 秒滑動授權租約（綁定 runId 與 tabId），先清除再同時寫入確保 100% 觸發廣播
    const session = {
      runId,
      tabId: tab.id,
      isRunning: true,
      currentIndex: 0,
      stage: 'TRIGGER_BY_USER',
      tasks: tasks,
      total: tasks.length,
      successCount: 0,
      failCount: 0,
      timestamp: Date.now()
    };
    const lease = {
      runId,
      tabId: tab.id,
      expiresAt: Date.now() + 30000
    };

    await chrome.storage.local.remove(['archiveSession', 'archiveLease']);
    await chrome.storage.local.set({ archiveSession: session, archiveLease: lease });

    // 發送啟動訊號給 Content Script 狀態機 (不重複 executeScript)
    this.updateProgress(1, tasks.length);
    this.log(`📌 啟動公文歸檔作業，首筆公文 ID: ${tasks[0].id} (鎖定分頁 #${tab.id})`, 'info');

    try {
      await chrome.tabs.sendMessage(tab.id, { action: 'START_ARCHIVE_SESSION', runId });
    } catch (e) {
      // 若 sendMessage 遇到跨 frame 阻擋，由 storage.onChanged 自動接手
    }

    // 啟動看門狗心跳機制：僅續期獨立 key `archiveLease`（嚴禁寫入 `archiveSession` 覆蓋 stage），並發送喚醒訊息
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(async () => {
      if (!this.isRunning || this.activeRunId !== runId) {
        clearInterval(this.watchdogTimer);
        this.watchdogTimer = null;
        return;
      }
      try {
        const { archiveSession: curSess } = await chrome.storage.local.get('archiveSession');
        if (curSess && curSess.isRunning && curSess.runId === runId) {
          await chrome.storage.local.set({
            archiveLease: {
              runId,
              tabId: tab.id,
              expiresAt: Date.now() + 30000
            }
          });
          chrome.tabs.sendMessage(tab.id, { action: 'RESUME_ARCHIVE_SESSION', runId }).catch(() => {});
        } else {
          this.teardownRunInfrastructure();
        }
      } catch (e) {}
    }, 1500);
  }

  // 接收 Content Script 跨頁各步驟回報
  handleArchiveStepUpdate(msg) {
    const { docId, step, status, error, current, total } = msg;

    if (current && total) {
      this.updateProgress(current, total);
    }

    if (docId) {
      if (status === 'processing') {
        this.updateDocStatus(docId, 'processing');
      } else if (status === 'success') {
        this.updateDocStatus(docId, 'success');
        this.log(`🎉 [歸檔成功] 公文 ID ${docId} 存查與附件歸檔作業完成！`, 'success');
      } else if (status === 'failed') {
        this.updateDocStatus(docId, 'failed');
        this.log(`❌ [歸檔失敗] 公文 ID ${docId}: ${error || '處理異常'}`, 'error');
      }
    }

    if (step === 'ALL_COMPLETED') {
      this.teardownRunInfrastructure();
      chrome.storage.local.remove(['archiveSession', 'archiveLease']);
      this.log('🏁 ========== 所有批次歸檔公文全數處理完畢！ ==========', 'success');
      alert(`批次自動歸檔任務完成！\n成功: ${msg.successCount || 0} 筆\n失敗: ${msg.failCount || 0} 筆`);
    } else if (step === 'ABORTED') {
      this.teardownRunInfrastructure();
      chrome.storage.local.remove(['archiveSession', 'archiveLease']);
      this.log(`🛑 批次歸檔已安全中止：${error || '請確認待結案清單狀態。'}`, 'error');
    }
  }

  updateProgress(current, total) {
    const percent = Math.round((current / total) * 100);
    this.progressBarFill.style.width = `${percent}%`;
    this.progressText.textContent = `進度: ${current} / ${total}`;
    this.progressPercent.textContent = `${percent}%`;
  }

  updateDocStatus(docId, status) {
    const badge = document.getElementById(`statusBadge_${docId}`);
    const card = document.getElementById(`docCard_${docId}`);
    if (!badge) return;

    badge.className = `doc-status-badge ${status}`;
    if (status === 'processing') {
      badge.textContent = '歸檔中...';
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else if (status === 'success') {
      badge.textContent = '已歸檔 ✔';
    } else if (status === 'failed') {
      badge.textContent = '失敗 ✖';
    } else if (status === 'skipped') {
      badge.textContent = '手動處理';
    }
  }
}

// 實例化控制器
document.addEventListener('DOMContentLoaded', () => {
  new SidePanelApp();
});
