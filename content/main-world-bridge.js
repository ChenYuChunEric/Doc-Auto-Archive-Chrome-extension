/**
 * 電子公文自動歸檔小幫手 - 網頁主環境橋接器 (Main World Bridge)
 * 運行在網頁原生 JS 作用域 (MAIN world)，負責呼叫公文系統全域函數與 jQuery 套件
 */

(function () {
  const BRIDGE_ID = 'TAIPEI_EDOC_ARCHIVER_BRIDGE';

  window.addEventListener('message', function (event) {
    if (event.source !== window || !event.data || event.data.target !== BRIDGE_ID) {
      return;
    }

    const { action, payload, requestId } = event.data;

    let success = false;
    let result = null;
    let error = null;

    try {
      switch (action) {
        // 1. 觸發原生 iCheck 勾選
        case 'CHECK_ICHECK': {
          const { docId } = payload;
          const checkboxes = document.querySelectorAll('input[name="ids"]');
          let targetCb = null;

          checkboxes.forEach(cb => {
            if (cb.value === docId) {
              targetCb = cb;
              if (window.$ && typeof window.$.fn.iCheck === 'function') {
                window.$(cb).iCheck('check');
              }
              cb.checked = true;
              cb.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
              if (cb.checked) {
                if (window.$ && typeof window.$.fn.iCheck === 'function') {
                  window.$(cb).iCheck('uncheck');
                }
                cb.checked = false;
                cb.dispatchEvent(new Event('change', { bubbles: true }));
              }
            }
          });

          success = !!targetCb;
          break;
        }

        // 2. 觸發原生「存查」函式
        case 'TRIGGER_SAVE_FUNCTION': {
          if (typeof window.doSave === 'function') {
            window.doSave();
            success = true;
          } else if (typeof window.saveDoc === 'function') {
            window.saveDoc();
            success = true;
          } else {
            error = '未找到 doSave 或 saveDoc 系統函式';
          }
          break;
        }

        // 3. 觸發原生「確定存檔」函式
        case 'TRIGGER_CONFIRM_SAVE_FUNCTION': {
          if (typeof window.doConfirmSave === 'function') {
            window.doConfirmSave();
            success = true;
          } else if (typeof window.confirmSave === 'function') {
            window.confirmSave();
            success = true;
          } else {
            error = '未找到 doConfirmSave 系統函式';
          }
          break;
        }

        // 4. 觸發原生首頁換頁
        case 'GO_TO_FIRST_PAGE': {
          if (typeof window.goPage === 'function') {
            window.goPage(1);
            success = true;
          } else if (typeof window.gotoPage === 'function') {
            window.gotoPage(1);
            success = true;
          }
          break;
        }

        // 5. 觸發原生 jQuery change 事件
        case 'TRIGGER_CHANGE': {
          const { selector } = payload;
          if (window.$ && selector) {
            window.$(selector).trigger('change');
            success = true;
          }
          break;
        }

        default:
          error = `未知的橋接指令: ${action}`;
      }
    } catch (e) {
      error = e.message;
    }

    // 回傳執行結果給 Content Script
    window.postMessage({
      source: BRIDGE_ID,
      requestId,
      success,
      result,
      error
    }, '*');
  });

})();

