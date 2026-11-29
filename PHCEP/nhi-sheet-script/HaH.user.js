// ==UserScript==
// @name         NHI 在宅急症 Sheet Assistant
// @namespace    https://medvpn.nhi.gov.tw/
// @version      0.1.0
// @description  Clinician-reviewed HaH transfer; does not submit NHI forms.
// @match        https://medvpn.nhi.gov.tw/qmpe1000/QMPE1001S01.aspx*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_registerMenuCommand
// @connect      clinical-medicine.onrender.com
// ==/UserScript==

(function () {
  'use strict';
  const BASE = 'https://clinical-medicine.onrender.com';
  const TOKEN = 'hah-clinician-token';
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const TEXT = [
    'cph_txtID', 'cph_txtBirth_txt', 'cph_txtNAME', 'cph_cboSEX_txt',
    'cph_txtHOSP_TEAM_ID', 'cph_txtPRSN_ID', 'cph_txtNURSE_PRSN_ID',
    'cph_txtCASE_DATE_txt', 'cph_txtAPPL_DATE_txt', 'cph_txtTEL_D', 'cph_txtTEL_N',
    'cph_selAreaNo1', 'cph_selAreaNo2', 'cph_txtINFORM_ADDR', 'cph_txtLIVING_OTH',
    'cph_txtLANGUAGE_OTH', 'cph_txtCONTACT', 'cph_txtCONTACT_RELATION',
    'cph_txtCONTACT_TEL', 'cph_txtCAREGIVERS_OTH', 'cph_txtDECISION_OTH',
    'cph_txtCONS_STATUS_OTH', 'cph_txtBRE_OTH', 'cph_txtEAT_OTH', 'cph_txtDRAIN_OTH',
    'cph_txtSKIN_PLACE', 'cph_txtSKIN_SIZE1', 'cph_txtSKIN_SIZE2',
    'cph_txtSKIN_SIZE3', 'cph_txtSKIN_LEVEL', 'cph_txtSKIN_TYPE_OTH',
    'cph_txtADL', 'cph_txtLIMBS_U_L', 'cph_txtLIMBS_U_R', 'cph_txtLIMBS_D_L',
    'cph_txtLIMBS_D_R', 'cph_txtNARRATIVE', 'cph_cboINDICATIONS_txt',
    'cph_cboCARE_MODEL_txt', 'cph_txtICD_CODE', 'cph_txtICD_CODE_R1',
    'cph_txtCARE_PLAN', 'cph_txtORDER'
  ];
  const CHOICES = [
    'cph_ralLIVING_STATUS1', 'cph_ralLIVING_STATUS2', 'cph_ralLIVING_STATUS3', 'cph_ralLIVING_STATUS4',
    'cph_chkLANGUAGE_0', 'cph_chkLANGUAGE_1', 'cph_chkLANGUAGE_2', 'cph_chkLANGUAGE_3', 'cph_chkLANGUAGE_4',
    'cph_chkSOCIAL_WELFARE1', 'cph_chkSOCIAL_WELFARE2', 'cph_chkSOCIAL_WELFARE3',
    'cph_chkSOCIAL_WELFARE4', 'cph_chkSOCIAL_WELFARE5', 'cph_chkSOCIAL_WELFARE6',
    'cph_chkCAREGIVERS_0', 'cph_chkCAREGIVERS_1', 'cph_chkCAREGIVERS_2', 'cph_chkCAREGIVERS_3', 'cph_chkCAREGIVERS_4',
    'cph_chkDECISION_0', 'cph_chkDECISION_1', 'cph_chkDECISION_2', 'cph_chkDECISION_3', 'cph_chkDECISION_4',
    'cph_ralCONS_STATUS_0', 'cph_ralCONS_STATUS_1', 'cph_ralCONS_STATUS_2',
    'cph_ralCONS_STATUS_3', 'cph_ralCONS_STATUS_4', 'cph_ralCONS_STATUS_5',
    'cph_ralMOOD_STATUS_0', 'cph_ralMOOD_STATUS_1', 'cph_ralMOOD_STATUS_2', 'cph_ralMOOD_STATUS_3',
    'cph_ralUNDERSTAND_0', 'cph_ralUNDERSTAND_1', 'cph_ralUNDERSTAND_2', 'cph_ralUNDERSTAND_3',
    'cph_chkBRE1', 'cph_chkBRE2', 'cph_chkBRE3', 'cph_chkBRE4', 'cph_chkBRE5', 'cph_chkBRE6',
    'cph_ralEAT_0', 'cph_ralEAT_1', 'cph_ralEAT_2', 'cph_ralEAT_3',
    'cph_chkDRAIN1', 'cph_chkDRAIN2', 'cph_chkDRAIN3', 'cph_chkDRAIN4', 'cph_chkDRAIN5', 'cph_chkDRAIN6',
    'cph_ralSKIN1', 'cph_ralSKIN2', 'cph_chkSKIN_TYPE1', 'cph_chkSKIN_TYPE2',
    'cph_chkSKIN_TYPE3', 'cph_chkSKIN_TYPE4', 'cph_chkSKIN_TYPE5',
    'cph_chkTUBE_0', 'cph_chkTUBE_1', 'cph_chkTUBE_2',
    'cph_chkORDER_0', 'cph_chkORDER_1', 'cph_chkORDER_2', 'cph_chkORDER_3',
    'cph_chkORDER_4', 'cph_chkORDER_5'
  ];
  // These controls require NHI server lookup, a dialog, or an ASP.NET postback.
  const MANUAL = new Set([
    'cph_txtID', 'cph_txtBirth_txt', 'cph_txtHOSP_TEAM_ID', 'cph_txtPRSN_ID',
    'cph_txtNURSE_PRSN_ID', 'cph_txtCASE_DATE_txt', 'cph_txtAPPL_DATE_txt',
    'cph_selAreaNo1', 'cph_selAreaNo2', 'cph_cboINDICATIONS_txt', 'cph_cboCARE_MODEL_txt',
    'cph_txtICD_CODE', 'cph_txtICD_CODE_R1', 'cph_txtADL'
  ]);
  const EXCLUSIVE = [
    ['cph_chkSOCIAL_WELFARE1', 'cph_chkSOCIAL_WELFARE2', 'cph_chkSOCIAL_WELFARE3',
      'cph_chkSOCIAL_WELFARE4', 'cph_chkSOCIAL_WELFARE5', 'cph_chkSOCIAL_WELFARE6'],
    ['cph_chkBRE1', 'cph_chkBRE2', 'cph_chkBRE3', 'cph_chkBRE4'],
    ['cph_chkDRAIN1', 'cph_chkDRAIN2', 'cph_chkDRAIN3', 'cph_chkDRAIN4', 'cph_chkDRAIN5']
  ];

  function dateKey(value) {
    const m = /^(\d{2,4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(value.trim());
    if (!m) return '';
    const y = Number(m[1]) < 1911 ? Number(m[1]) + 1911 : Number(m[1]);
    const d = new Date(Date.UTC(y, Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === y && d.getUTCMonth() + 1 === Number(m[2]) &&
      d.getUTCDate() === Number(m[3]) ? d.toISOString().slice(0, 10) : '';
  }

  function request(path, body) {
    const token = GM_getValue(TOKEN, '');
    if (!token) return Promise.reject(new Error('請先設定授權 token。'));
    return new Promise(function(resolve, reject) {
      GM_xmlhttpRequest({
        method: 'POST', url: BASE + '/api/hah/' + path,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        data: JSON.stringify(body), timeout: 45000, anonymous: true, redirect: 'error',
        onload: function(response) {
          if (response.finalUrl !== BASE + '/api/hah/' + path ||
              typeof response.responseText !== 'string' || response.responseText.length > 30000)
            return reject(new Error('服務回應來源或大小錯誤。'));
          let data;
          try { data = JSON.parse(response.responseText); }
          catch { return reject(new Error('服務回應格式錯誤。')); }
          if (response.status !== 200 || !data || data.success !== true)
            return reject(new Error('服務拒絕請求，請檢查 HaH 設定及授權。'));
          resolve(data);
        },
        onerror: function() { reject(new Error('連線失敗，結果可能未知。')); },
        ontimeout: function() { reject(new Error('連線逾時，結果可能未知。')); }
      });
    });
  }

  function validElement(node, choice, reading) {
    if (!node || node.disabled || node.matches(':disabled') ||
        (!reading && node.readOnly) || !node.getClientRects().length) return false;
    if (choice) return node.tagName === 'INPUT' && ['checkbox', 'radio'].includes(node.type);
    return ['INPUT', 'TEXTAREA', 'SELECT'].includes(node.tagName) &&
      (node.tagName !== 'INPUT' || node.type === 'text');
  }

  function collect() {
    const fields = {};
    for (const id of TEXT) {
      const el = document.getElementById(id);
      if (validElement(el, false, true) && el.value !== '') fields[id] = el.value;
    }
    for (const id of CHOICES) {
      const el = document.getElementById(id);
      if (validElement(el, true, true) && el.checked) fields[id] = '1';
    }
    if (!fields.cph_txtID || !dateKey(fields.cph_txtBirth_txt))
      throw new Error('請先在 NHI 頁面輸入並確認身分證號及有效生日。');
    return fields;
  }

  function planFill(fields) {
    if (!fields || typeof fields !== 'object' || Array.isArray(fields) ||
        Object.keys(fields).some(key => !TEXT.includes(key) && !CHOICES.includes(key)))
      throw new Error('工作表欄位不符，停止填入。');
    const id = document.getElementById('cph_txtID');
    const birth = document.getElementById('cph_txtBirth_txt');
    if (!id || !birth || typeof fields.cph_txtID !== 'string' || !fields.cph_txtID.trim() ||
        id.value.trim().toUpperCase() !== fields.cph_txtID.trim().toUpperCase() ||
        typeof fields.cph_txtBirth_txt !== 'string' || !dateKey(birth.value) ||
        dateKey(birth.value) !== dateKey(fields.cph_txtBirth_txt))
      throw new Error('NHI 病患身分證號或生日與工作表不符，停止填入。');
    const changes = [];
    const skipped = [];
    for (const [key, value] of Object.entries(fields)) {
      if (typeof value !== 'string') throw new Error('工作表欄位格式錯誤。');
      if (MANUAL.has(key)) { skipped.push(key); continue; }
      const isChoice = CHOICES.includes(key);
      if (isChoice && !['0', '1'].includes(value)) throw new Error('勾選欄位必須為 1、0 或空白。');
      const node = document.getElementById(key);
      if (!validElement(node, isChoice)) { skipped.push(key); continue; }
      if (isChoice) {
        if (value === '0') {
          if (node.checked) throw new Error('NHI 已勾選的欄位與工作表不符：' + key);
        } else if (!node.checked) changes.push({ key, node, value, choice: true });
      } else {
        if (node.value && node.value !== value) throw new Error('NHI 已有不同內容：' + key);
        if (node.tagName === 'SELECT' && !Array.from(node.options).some(option => option.value === value))
          throw new Error('NHI 選項不存在：' + key);
        if (!node.value && value) changes.push({ key, node, value, choice: false });
      }
    }
    const selected = new Set(CHOICES.filter(key => {
      const node = document.getElementById(key);
      return node && node.checked;
    }).concat(changes.filter(item => item.choice).map(item => item.key)));
    for (const group of EXCLUSIVE) {
      const checked = group.filter(key => selected.has(key));
      if ((group[0] === 'cph_chkSOCIAL_WELFARE1' ?
        checked.includes(group[0]) && checked.length > 1 ||
          checked.includes(group[1]) && checked.includes(group[2]) :
        group[0] === 'cph_chkDRAIN1' ?
          checked.includes(group[0]) && checked.length > 1 : checked.length > 1))
        throw new Error('NHI 互斥選項衝突，請人工核對。');
    }
    for (const item of changes.filter(item => item.choice && item.node.type === 'radio')) {
      const peers = Array.from(document.querySelectorAll('input[type="radio"]'))
        .filter(node => node.name === item.node.name && node !== item.node);
      if (peers.some(node => node.checked || changes.some(other => other.node === node)))
        throw new Error('NHI 單選項目衝突：' + item.key);
    }
    return { changes, skipped };
  }

  function applyPlan(plan) {
    let checked = new Set(CHOICES.filter(key => {
      const node = document.getElementById(key);
      return node && node.checked;
    }));
    for (const item of plan.changes) {
      if (!validElement(item.node, item.choice) ||
          document.getElementById(item.key) !== item.node)
        throw new Error('NHI 頁面已更新，請重新核對再填入。');
      if (item.choice) {
        if (item.node.checked) throw new Error('NHI 勾選狀態已變更：' + item.key);
        item.node.click();
        if (!item.node.checked) throw new Error('NHI 未接受勾選：' + item.key);
        checked.add(item.key);
        const now = new Set(CHOICES.filter(key => {
          const node = document.getElementById(key);
          return node && node.checked;
        }));
        if (now.size !== checked.size || [...checked].some(key => !now.has(key)))
          throw new Error('NHI 自動變更了其他選項，請人工核對。');
        checked = now;
      } else {
        if (item.node.value) throw new Error('NHI 欄位已變更：' + item.key);
        item.node.value = item.value;
        item.node.dispatchEvent(new Event('input', { bubbles: true }));
        item.node.dispatchEvent(new Event('change', { bubbles: true }));
        if (item.node.value !== item.value) throw new Error('NHI 未接受欄位：' + item.key);
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TEXT, CHOICES, MANUAL, dateKey, collect, planFill, applyPlan };
    return;
  }

  GM_registerMenuCommand('設定 HaH gateway token', function() {
    const value = window.prompt('輸入 clinician gateway token；不要輸入 Google 或 NHI 密碼。');
    if (value === null) return;
    if (value.length < 32 || /\s/.test(value)) { window.alert('Token 格式不正確。'); return; }
    GM_setValue(TOKEN, value);
  });
  GM_registerMenuCommand('刪除 HaH gateway token', function() { GM_deleteValue(TOKEN); });
  let extraction = null;
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:2147483647';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = '<div style="background:white;border:2px solid #244;padding:12px;width:300px;font:14px sans-serif">' +
    '<strong>在宅急症 Sheet 助理（測試）</strong><p>先在 NHI 手動查證身分、來源與必須查詢的欄位。</p>' +
    '<label>工作表 recordId <input id="record" style="width:100%"></label><p>' +
    '<button id="fill" type="button">工作表 → NHI</button> ' +
    '<button id="extract" type="button">NHI → 新 DRAFT</button></p>' +
    '<p id="status" role="status"></p><pre id="preview" style="max-height:180px;overflow:auto;white-space:pre-wrap"></pre></div>';
  document.body.appendChild(host);
  const status = root.getElementById('status');
  const preview = root.getElementById('preview');
  const fill = root.getElementById('fill');
  const extract = root.getElementById('extract');
  async function run(button, fn) {
    fill.disabled = extract.disabled = true;
    status.textContent = '處理中…';
    try { await fn(); }
    catch (error) { status.textContent = error.message; }
    finally { fill.disabled = extract.disabled = false; }
  }
  fill.addEventListener('click', function() {
    run(fill, async function() {
      const id = root.getElementById('record').value.trim();
      if (!UUID.test(id)) throw new Error('請輸入工作表 recordId。');
      const data = await request('read', { recordId: id });
      const plan = planFill(data.fields);
      preview.textContent = '將填入欄位：' + plan.changes.map(item => item.key).join(', ') +
        '\n需手動核對或不可使用：' + plan.skipped.join(', ');
      if (!window.confirm('確定填入目前病人的空白欄位？不會送件。')) {
        status.textContent = '已取消。'; return;
      }
      const latest = await request('read', { recordId: id });
      if (JSON.stringify(latest.fields) !== JSON.stringify(data.fields))
        throw new Error('工作表內容已變更，請重新核對再填入。');
      const current = planFill(latest.fields);
      if (current.changes.map(item => item.key).join() !== plan.changes.map(item => item.key).join() ||
          current.skipped.join() !== plan.skipped.join())
        throw new Error('NHI 頁面已變更，請重新核對再填入。');
      try { applyPlan(current); }
      catch (error) { throw new Error('可能已部分填入，請逐項核對：' + error.message); }
      status.textContent = '已填入可用欄位。請逐項核對、完成 NHI 驗證及手動送件。';
    });
  });
  extract.addEventListener('click', function() {
    run(extract, async function() {
      const fields = collect();
      const snapshot = JSON.stringify(fields);
      preview.textContent = JSON.stringify(fields, null, 2);
      if (!window.confirm('請先核對面板的擷取內容。建立新的 DRAFT 列？不會送件。')) {
        status.textContent = '已取消。'; return;
      }
      if (extraction && extraction.snapshot !== snapshot)
        throw new Error('前次儲存結果未知且資料已變更；先檢查工作表，勿重複新增。');
      if (!extraction)
        extraction = { snapshot, requestId: crypto.randomUUID() };
      const result = await request('extract', { fields, requestId: extraction.requestId });
      if (!UUID.test(result.recordId) || result.workflowStatus !== 'DRAFT')
        throw new Error('儲存結果無效；請先檢查工作表，勿重複送出。');
      extraction = null;
      status.textContent = '已新增 DRAFT：' + result.recordId + '。請在工作表核對。';
    });
  });
})();
