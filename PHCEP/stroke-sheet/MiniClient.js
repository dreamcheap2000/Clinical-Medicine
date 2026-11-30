(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  let cases = [];
  let ready = false;
  let busy = false;
  let pending = null;
  const message = text => { $('miniMessage').textContent = text; };
  function buttons() {
    $('miniSave').disabled = busy || !ready;
    $('miniRefresh').disabled = busy;
    $('miniDiscard').hidden = !pending;
    $('miniDiscard').disabled = busy;
    $('miniCase').disabled = busy || !!pending;
    $('miniActor').disabled = busy || !!pending;
    $('miniBranch').disabled = busy || !!pending;
  }
  function refresh(selected, savedVersion) {
    if (busy) return;
    busy = true;
    buttons();
    google.script.run.withSuccessHandler(result => {
      try {
        if (!Array.isArray(result) || result.some(item => !item || typeof item.caseId !== 'string' ||
          !Number.isSafeInteger(item.version) || typeof item.status !== 'string')) throw new Error('個案清單格式無效。');
        const id = selected === undefined ? $('miniCase').value : selected;
        if (id && !result.some(item => item.caseId === id)) throw new Error('原選取個案不在清單中；請檢查測試表。');
        cases = result;
        $('miniCase').replaceChildren(new Option('建立新個案', ''));
        cases.forEach(item => $('miniCase').add(new Option(`${item.caseId}｜${item.status}｜v${item.version}`, item.caseId)));
        $('miniCase').value = id || '';
        ready = true;
        message((savedVersion ? '已儲存版本 ' + savedVersion + '。' : '') + '請確認個案與合成資料；不會自動通知。');
      } catch (error) {
        ready = false;
        message((savedVersion ? '已儲存版本 ' + savedVersion + '，但' : '') + '讀取失敗：' + error.message);
      }
      busy = false;
      buttons();
    }).withFailureHandler(error => {
      ready = false;
      busy = false;
      message((savedVersion ? '已儲存版本 ' + savedVersion + '，但' : '') + '讀取失敗：' + error.message);
      buttons();
    }).strokeApiList();
  }
  $('miniRefresh').addEventListener('click', () => refresh());
  $('miniDiscard').addEventListener('click', () => {
    if (busy) return;
    pending = null;
    message('已放棄待重試快照；若結果不明，請先檢查歷史。');
    buttons();
  });
  $('miniSave').addEventListener('click', () => {
    if (busy || !ready) return;
    if (!$('miniSynthetic').checked) { message('請先確認全部內容均為合成測試資料。'); return; }
    if (!pending) {
      const actor = $('miniActor').value.trim();
      const branch = $('miniBranch').value.trim();
      if (!actor || !branch) { message('請輸入測試操作者與分院。'); return; }
      const selected = $('miniCase').value;
      const current = cases.find(item => item.caseId === selected);
      if (selected && !current) { message('個案清單已失效；請重新整理。'); return; }
      try {
        pending = {
          requestId: crypto.randomUUID(), caseId: current ? current.caseId : '',
          expectedVersion: current ? current.version : 0, type: current ? 'note' : 'create',
          actor, branch, source: 'PHCEP 合成測試表單', observedAt: new Date().toISOString(),
          finding: 'unknown', text: '合成測試表單快照', snapshot: PHCEP_STROKE_SHEET.snapshot(document)
        };
      } catch (error) { message('無法建立快照：' + error.message); return; }
    }
    busy = true;
    buttons();
    google.script.run.withSuccessHandler(result => {
      if (!result || typeof result.caseId !== 'string' || !Number.isSafeInteger(result.version)) {
        busy = false;
        message('儲存回應格式無效；請先檢查歷史，重試將使用同一快照。');
        buttons();
        return;
      }
      pending = null;
      busy = false;
      refresh(result.caseId, result.version);
    }).withFailureHandler(error => {
      busy = false;
      message('儲存未確認：' + error.message + '。請先檢查歷史；重試將使用同一快照。');
      buttons();
    }).strokeApiSave(pending);
  });
  refresh();
}());
