(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PHCEP_STROKE_SHEET = api;
  if (root.document) api.mount(root);
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/script.container.ui';

  function snapshot(document) {
    const fields = [];
    const keys = new Set();
    document.querySelectorAll('[data-tab-panel]:not([data-tab-panel="guide"]) input, [data-tab-panel]:not([data-tab-panel="guide"]) select, [data-tab-panel]:not([data-tab-panel="guide"]) textarea').forEach(element => {
      if (element.type === 'hidden' || element.hasAttribute('data-nihss-hover')) return;
      const key = element.id || element.getAttribute('data-chads') || element.getAttribute('data-hasbled');
      if (!key) throw new Error('表單含未識別的輸入欄位；未儲存。');
      if (keys.has(key)) throw new Error('表單欄位識別碼重複；未儲存。');
      keys.add(key);
      fields.push({ key, value: element.type === 'checkbox' ? (element.checked ? 'checked' : 'unchecked') : element.value });
    });
    if (!fields.length) throw new Error('未找到表單欄位；未儲存。');
    return fields;
  }

  async function run(fetchFn, token, deploymentId, name, parameters) {
    if (!/^[A-Za-z0-9_-]{20,200}$/.test(deploymentId)) throw new Error('API 部署 ID 格式無效。');
    const response = await fetchFn('https://script.googleapis.com/v1/scripts/' + encodeURIComponent(deploymentId) + ':run', {
      method: 'POST', redirect: 'error', referrerPolicy: 'no-referrer',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ function: name, parameters: parameters })
    });
    const body = await response.json();
    if (!response.ok) throw new Error('Google API HTTP ' + response.status + '；請確認登入、部署及權限。');
    if (body.error) {
      const details = body.error.details;
      const message = Array.isArray(details) && details[0] && details[0].errorMessage;
      throw new Error(message || 'Apps Script 執行失敗。');
    }
    if (body.done === false || !body.response || !Object.prototype.hasOwnProperty.call(body.response, 'result')) {
      throw new Error('執行結果未確認。');
    }
    return body.response.result;
  }

  function mount(win) {
    const doc = win.document;
    const $ = id => doc.getElementById(id);
    if (!$('strokeSheetPrototype')) return;
    let token = '';
    let expiresAt = 0;
    let cases = [];
    let loadedDeployment = '';
    let pending = null;
    let busy = false;
    const message = value => { $('strokeSheetMessage').textContent = value; };
    const validSession = () => token && Date.now() < expiresAt - 360000;
    function updateButtons() {
      $('strokeRefreshCases').disabled = busy || !validSession();
      $('strokeSaveSnapshot').disabled = busy || !validSession() || (!pending && !loadedDeployment);
      $('strokeDiscardPending').hidden = !pending;
      $('strokeDiscardPending').disabled = busy;
    }
    function refresh(selectId, savedVersion) {
      if (busy) return;
      const deployment = $('strokeDeploymentId').value.trim();
      if (!validSession()) { message('登入已過期或即將過期，請重新登入。'); updateButtons(); return; }
      busy = true;
      updateButtons();
      run(win.fetch.bind(win), token, deployment, 'strokeApiList', []).then(result => {
        if (!Array.isArray(result) || result.some(item => !item || typeof item.caseId !== 'string' ||
          !Number.isSafeInteger(item.version) || typeof item.status !== 'string')) throw new Error('個案清單格式無效。');
        const selected = selectId === undefined ? $('strokeCase').value : selectId;
        if (selected && !result.some(item => item.caseId === selected)) throw new Error('原選取個案不在清單中；請檢查測試表及部署。');
        cases = result;
        loadedDeployment = deployment;
        $('strokeCase').replaceChildren(new win.Option('建立新個案', ''));
        cases.forEach(item => $('strokeCase').add(new win.Option(`${item.caseId}｜${item.status}｜v${item.version}`, item.caseId)));
        $('strokeCase').value = cases.some(item => item.caseId === selected) ? selected : '';
        message((savedVersion ? '已儲存版本 ' + savedVersion + '。' : '') +
          '已讀取測試個案。請確認內容與個案後儲存；不會自動通知。');
      }).catch(error => {
        loadedDeployment = '';
        message((savedVersion ? '已儲存版本 ' + savedVersion + '，但' : '') + '讀取失敗：' + error.message);
      })
        .finally(() => { busy = false; updateButtons(); });
    }
    $('strokeLoadGoogle').addEventListener('click', () => {
      if (!$('strokeSynthetic').checked) { message('請先確認全部內容均為合成測試資料。'); return; }
      $('strokeLoadGoogle').disabled = true;
      const script = doc.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.onload = () => { $('strokeSignIn').disabled = false; message('Google 登入元件已載入，請按 Google 登入。'); };
      script.onerror = () => { $('strokeLoadGoogle').disabled = false; message('無法載入 Google 登入元件。'); };
      doc.head.appendChild(script);
    });
    $('strokeSignIn').addEventListener('click', () => {
      if (!$('strokeSynthetic').checked) { message('請先確認全部內容均為合成測試資料。'); return; }
      const clientId = $('strokeClientId').value.trim();
      if (!/^[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
        message('Google OAuth 用戶端 ID 格式無效。'); return;
      }
      if (!win.google || !win.google.accounts || !win.google.accounts.oauth2) { message('Google 登入元件不可用。'); return; }
      const oauth = win.google.accounts.oauth2;
      oauth.initTokenClient({
        client_id: clientId, scope: SCOPES,
        callback: response => {
          if (response.error || !response.access_token || !oauth.hasGrantedAllScopes(response, ...SCOPES.split(' '))) {
            token = ''; message('Google 登入未完成或必要權限未授予。'); updateButtons(); return;
          }
          token = response.access_token;
          expiresAt = Date.now() + Number(response.expires_in) * 1000;
          if (!Number.isFinite(expiresAt) || !validSession()) { token = ''; message('登入權杖有效時間不足。'); updateButtons(); return; }
          refresh();
        },
        error_callback: () => { message('Google 登入視窗未完成，請檢查彈出視窗設定。'); }
      }).requestAccessToken();
    });
    $('strokeRefreshCases').addEventListener('click', () => refresh());
    $('strokeDisconnect').addEventListener('click', () => {
      token = ''; expiresAt = 0; cases = []; loadedDeployment = '';
      message('已清除頁面中的登入權杖；待重試快照仍保留在本頁。');
      updateButtons();
    });
    $('strokeDiscardPending').addEventListener('click', () => {
      if (busy) return;
      pending = null;
      message('已放棄待重試快照；若結果不明，請先檢查試算表歷史。');
      updateButtons();
    });
    $('strokeSaveSnapshot').addEventListener('click', () => {
      if (busy || !validSession()) { message('請重新登入後再儲存。'); updateButtons(); return; }
      if (!$('strokeSynthetic').checked) { message('請先確認全部內容均為合成測試資料。'); return; }
      if (!pending) {
        const deployment = $('strokeDeploymentId').value.trim();
        if (!loadedDeployment || deployment !== loadedDeployment) { message('部署已變更；請重新整理個案。'); return; }
        const actor = $('strokeActor').value.trim();
        const branch = $('strokeBranch').value.trim();
        if (!actor || !branch) { message('請輸入測試操作者與分院。'); return; }
        const selected = $('strokeCase').value;
        const current = cases.find(item => item.caseId === selected);
        if (selected && !current) { message('個案清單已失效；請重新整理。'); return; }
        try {
          pending = { deployment, input: {
            requestId: win.crypto.randomUUID(), caseId: current ? current.caseId : '',
            expectedVersion: current ? current.version : 0, type: current ? 'note' : 'create',
            actor, branch, source: 'PHCEP 合成測試表單', observedAt: new Date().toISOString(),
            finding: 'unknown', text: '合成測試表單快照', snapshot: snapshot(doc)
          } };
        } catch (error) { message('無法建立快照：' + error.message); return; }
      }
      if (pending.deployment !== $('strokeDeploymentId').value.trim()) { message('部署已變更；請恢復原部署以重試。'); return; }
      busy = true;
      updateButtons();
      run(win.fetch.bind(win), token, pending.deployment, 'strokeApiSave', [pending.input]).then(result => {
        if (!result || typeof result.caseId !== 'string' || !Number.isSafeInteger(result.version)) {
          throw new Error('儲存回應格式無效。');
        }
        pending = null;
        busy = false;
        message('已儲存版本 ' + result.version + '。不會自動通知。');
        refresh(result.caseId, result.version);
      }).catch(error => {
        busy = false;
        message('儲存未確認：' + error.message + '。請先檢查試算表歷史；重試將使用同一快照。');
        updateButtons();
      });
    });
    updateButtons();
  }

  return { snapshot, run, mount };
}));
