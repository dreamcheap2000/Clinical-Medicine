(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PHCEP_ACUTE_STROKE = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PROTOCOL = Object.freeze({
    id: 'phcep-acute-stroke-stage-1',
    version: '1.0.0',
    released: '2026-11-26',
    evidence: 'AHA/ASA 2026 + Taiwan Stroke Society 2025 IVT / 2026 TNK consensus',
    integration: 'standalone-non-phi'
  });

  function positiveNumber(value) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : null;
  }

  function calculateTenecteplaseDose(weightKg) {
    const weight = positiveNumber(weightKg);
    if (weight === null) return null;
    const rawMg = weight * 0.25;
    const doseMg = Math.min(rawMg, 25);
    return {
      weightKg: weight,
      rawMg,
      doseMg,
      displayMg: Number(doseMg.toFixed(2)),
      capped: rawMg >= 25
    };
  }

  function durationMinutes(start, end) {
    const startMs = Date.parse(start);
    const endMs = Date.parse(end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return null;
    return Math.round((endMs - startMs) / 60000);
  }

  function evtReviewProfile(state) {
    const hours = state.hours === '' || state.hours === null || state.hours === undefined ?
      NaN : Number(state.hours);
    const nihss = Number(state.nihss);
    const aspects = Number(state.aspects);
    const premorbidMrs = Number(state.premorbidMrs);
    const commonMissing = state.occlusion === 'unknown';
    if (state.hemorrhagic) {
      return { level: 'not-applicable', label: '非缺血性 EVT 常規路徑', note: '依出血性中風及神經外科專科流程處理。' };
    }
    if (!Number.isFinite(hours) || hours < 0) {
      return {
        level: 'urgent-incomplete',
        label: '發病時間待確認 / EVT 緊急複核',
        note: '時間窗不完整不可等同已超過 24 小時；補齊最後正常時間、影像與專科判讀。'
      };
    }
    if (hours > 24) {
      return { level: 'outside-window', label: '不在標準 24 小時初篩窗', note: '仍須由臨床醫師判讀特殊情境與個案證據。' };
    }
    if (state.occlusion === 'no') {
      return { level: 'no-lvo', label: '未確認 LVO', note: '持續評估臨床變化及影像；低 NIHSS 不可單獨排除失能性中風。' };
    }
    if (commonMissing) {
      return { level: 'imaging-pending', label: '影像資料待確認', note: '完成 CTA/MRA 或等效血管影像；不等待非必要影像後再延誤溝通。' };
    }
    if (!state.site || state.site === 'other') {
      return { level: 'urgent-incomplete', label: '緊急 EVT 複核', note: 'LVO 已懷疑但阻塞位置未完整輸入；同步完成影像與接收中心溝通。' };
    }
    if (!Number.isFinite(nihss) || nihss < 0) {
      return { level: 'urgent-incomplete', label: '緊急專科複核', note: '補齊 NIHSS 後仍保持 EVT 團隊啟動作業。' };
    }
    if (nihss === 0) {
      return { level: 'specialist-monitor', label: '無神經缺損的 LVO 專科確認', note: '確認 TIA／症狀波動與失能功能，不可將影像 LVO 單獨視為自動 EVT 適應症；安排神經及血管介入醫師複核。' };
    }
    if (state.site === 'basilar') {
      return { level: 'urgent-posterior', label: '後循環 EVT 緊急評估', note: '基底動脈阻塞須立即由神經血管介入團隊評估；避免以單一分數拒絕個案。' };
    }
    if (state.site === 'mevo') {
      return { level: 'specialist', label: '中／遠端血管個案複核', note: '證據和風險較不一致，須由神經血管介入醫師個別決定。' };
    }
    if (Number.isFinite(aspects) && aspects <= 2 && hours <= 6) {
      return { level: 'specialist', label: '極大核心 EVT 個案複核', note: '屬選擇性高風險範圍；需整合年齡、腫脹、側支與院內流程。' };
    }
    if (Number.isFinite(premorbidMrs) && premorbidMrs >= 3) {
      return { level: 'specialist', label: '病前失能個案複核', note: '先確認病前功能、預期效益與病患／家屬價值觀。' };
    }
    return {
      level: 'urgent',
      label: '啟動 EVT 緊急評估',
      note: '若本院無取栓能力，影像完成後立即聯絡可接收中心，不等待一般轉診流程。'
    };
  }

  return Object.freeze({
    PROTOCOL,
    calculateTenecteplaseDose,
    durationMinutes,
    evtReviewProfile
  });
}));
