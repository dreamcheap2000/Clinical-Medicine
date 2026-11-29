(function () {
  'use strict';
  const get = id => document.getElementById(id);
  let source = null;
  let loaded = null;
  let rawSnapshot = '';
  const message = value => { get('region-status').textContent = value; };
  function invalidate() {
    get('region-confirm').checked = false;
    get('region-apply').disabled = true;
    document.dispatchEvent(new Event('report-assist-source-change'));
  }
  function reset() {
    source = null;
    loaded = null;
    get('region-json').value = '';
    get('region-reviews').replaceChildren();
    get('region-confirm').disabled = true;
    get('region-add').disabled = true;
    const canvas = get('region-canvas');
    canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    invalidate();
    message('No synthetic image/proposals loaded. Clinical model inference is unavailable.');
  }
  function entries() {
    return [...get('region-reviews').children].map(card => ({
      id: card.dataset.id,
      ...Object.fromEntries([...card.querySelectorAll('[data-key]')].map(input =>
        [input.dataset.key, input.type === 'checkbox' ? input.checked : input.value])),
      box: Object.fromEntries([...card.querySelectorAll('[data-box]')].map(input =>
        [input.dataset.box, input.value.trim() === '' ? NaN : Number(input.value)]))
    }));
  }
  function draw() {
    if (!source) return;
    const canvas = get('region-canvas');
    const ctx = canvas.getContext('2d');
    ctx.drawImage(source.raster, 0, 0);
    const current = entries();
    for (const original of (loaded || source.batch).candidates) {
      const box = original.box;
      ctx.strokeStyle = '#d97706';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 3]);
      ctx.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      const revised = current.find(item => item.id === original.id);
      if (revised && Object.values(revised.box).every(Number.isFinite)) {
        ctx.setLineDash([]);
        ctx.strokeStyle = revised.action === 'rejected' ? '#dc2626' : '#15803d';
        const b = revised.box;
        ctx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0);
        ctx.fillStyle = ctx.strokeStyle;
        ctx.font = '14px Arial';
        ctx.fillText(revised.vessel + ' ' + revised.kind + ' (' + (revised.action || 'unreviewed') + ')', b.x0, b.y0 - 5);
      }
    }
    ctx.setLineDash([]);
  }
  function row(candidate) {
    const card = document.createElement('div');
    card.className = 'review';
    card.dataset.id = candidate.id;
    const original = document.createElement('p');
    original.textContent = 'Original proposal: ' + JSON.stringify(candidate);
    card.append(original);
    for (const [key, options] of [
      ['action', ['', 'accepted', 'rejected', 'corrected', 'uncertain']],
      ['kind', RegionReview.kinds], ['side', RegionReview.sides],
      ['vessel', RegionReview.vessels], ['segment', RegionReview.segments]
    ]) {
      const label = document.createElement('label');
      label.textContent = key + ' ';
      const input = document.createElement('select');
      input.dataset.key = key;
      for (const value of options) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value || 'Choose a review decision';
        input.append(option);
      }
      input.value = key === 'action' ? '' : candidate[key];
      label.append(input);
      card.append(label);
    }
    const coordinates = document.createElement('div');
    coordinates.className = 'toolbar';
    for (const [key, value] of Object.entries(candidate.box)) {
      const label = document.createElement('label');
      label.textContent = key + ' pixels ';
      const input = document.createElement('input');
      input.type = 'number';
      input.step = '1';
      input.value = value;
      input.dataset.box = key;
      label.append(input);
      coordinates.append(label);
    }
    card.append(coordinates);
    const reason = document.createElement('label');
    reason.textContent = 'Review / correction reason ';
    const text = document.createElement('input');
    text.dataset.key = 'reason';
    text.maxLength = 500;
    reason.append(text);
    card.append(reason);
    const review = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.dataset.key = 'reviewed';
    review.append(check, ' I checked the source, identity, finding and corrected region; this is a test review, not a clinical signature.');
    card.append(review);
    card.addEventListener('input', event => {
      if (event.target !== check) check.checked = false;
      invalidate();
      draw();
    });
    get('region-reviews').append(card);
  }
  get('region-fixture').addEventListener('click', () => {
    try {
      if (!get('synthetic').checked || get('exam').value !== 'neck_doppler') throw new Error('Select Carotid duplex and confirm invented data first.');
      reset();
      const imageId = 'TEST-region-' + crypto.randomUUID();
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 320;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#aaa';
      ctx.fillRect(0, 0, 800, 320);
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.ellipse(380, 165, 280, 65, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#eee';
      ctx.beginPath();
      ctx.ellipse(420, 110, 50, 22, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.font = '18px Arial';
      ctx.fillText('ILLUSTRATIVE PHANTOM - NOT ULTRASOUND', 20, 30);
      ctx.fillText('Invented right CCA; bright plaque-like shape. Proposals are fabricated.', 20, 285);
      const batch = RegionReview.batch({
        format: 'PHCEP_SYNTHETIC_REGIONS_V1', caseId: get('case-id').value,
        imageId, version: 1, modelId: 'TEST-fixture-NOT-INFERENCE', modelVersion: 'fixture-1',
        dimensions: { width: 800, height: 320 },
        candidates: [
          { id: 'TEST-vessel', kind: 'vessel', side: 'right', vessel: 'ICA', segment: 'unspecified', score: null, box: { x0: 100, y0: 100, x1: 660, y1: 230 } },
          { id: 'TEST-plaque', kind: 'plaque', side: 'right', vessel: 'CCA', segment: 'unspecified', score: null, box: { x0: 370, y0: 85, x1: 475, y1: 135 } }
        ]
      });
      source = { raster: canvas, batch };
      get('region-json').value = JSON.stringify(batch, null, 2);
      draw();
      message('Invented phantom/proposals prepared. ICA is deliberately incorrect in the fixture: review/correct it, not trust it. No detector ran.');
    } catch (error) { message('Fixture blocked: ' + error.message); }
  });
  get('region-json').addEventListener('input', () => {
    loaded = null;
    get('region-reviews').replaceChildren();
    get('region-confirm').disabled = true;
    get('region-add').disabled = true;
    invalidate();
    message('Proposal JSON changed. Validate and review all candidates again.');
  });
  get('region-load').addEventListener('click', () => {
    try {
      loaded = null;
      get('region-reviews').replaceChildren();
      get('region-confirm').disabled = true;
      get('region-add').disabled = true;
      invalidate();
      const value = RegionReview.batch(JSON.parse(get('region-json').value));
      if (!get('synthetic').checked || !source || value.caseId !== get('case-id').value ||
          value.imageId !== source.batch.imageId || value.dimensions.width !== 800 || value.dimensions.height !== 320 ||
          get('exam').value !== 'neck_doppler') throw new Error('Proposal image/case context mismatch.');
      loaded = value;
      rawSnapshot = get('region-json').value;
      for (const candidate of loaded.candidates) row(candidate);
      get('region-confirm').disabled = false;
      get('region-add').disabled = false;
      draw();
      message('Proposals validated for this synthetic image. Review each label and box; validation is not diagnosis.');
    } catch (error) { message('Proposal load blocked: ' + error.message); }
  });
  get('region-add').addEventListener('click', () => {
    try {
      if (!loaded || loaded.candidates.length >= 20) throw new Error('Load proposals first; maximum 20 candidates.');
      const candidate = { id: 'TEST-manual-' + crypto.randomUUID(), kind: 'plaque', side: 'unknown',
        vessel: 'UNKNOWN', segment: 'unspecified', score: null, box: { x0: 10, y0: 60, x1: 100, y1: 100 } };
      loaded = RegionReview.batch({ ...loaded, candidates: [...loaded.candidates, candidate] });
      row(candidate);
      invalidate();
      draw();
      message('Manual candidate added. Assign identity/box and choose corrected or uncertain; this records a possible missed finding for evaluation.');
    } catch (error) { message('Manual candidate blocked: ' + error.message); }
  });
  get('region-confirm').addEventListener('change', () => {
    get('region-apply').disabled = !get('region-confirm').checked || !loaded;
  });
  get('region-apply').addEventListener('click', () => {
    try {
      if (!get('synthetic').checked || !get('region-confirm').checked || !loaded || !source ||
          rawSnapshot !== get('region-json').value || loaded.caseId !== get('case-id').value ||
          loaded.imageId !== source.batch.imageId || get('exam').value !== 'neck_doppler') throw new Error('Review the current image/candidates first.');
      const checked = entries();
      const result = RegionReview.reviewed(loaded, checked, get('feedback-reviewer').value,
        Array.from({ length: Math.max(1, checked.length) }, () => 'TEST-' + crypto.randomUUID()), new Date().toISOString());
      const detail = { caseId: loaded.caseId, imageId: loaded.imageId, evidence: result.evidence, feedback: result.feedback };
      document.dispatchEvent(new CustomEvent('report-assist-region-evidence', { detail }));
      if (!detail.applied) throw new Error(detail.error || 'Reporting handler unavailable; no findings applied.');
      get('region-confirm').checked = false;
      get('region-apply').disabled = true;
      message('Reviewed region findings and original/corrected proposal feedback recorded. Generate a new draft; export history to retain it. No model was trained.');
    } catch (error) { message('Region application blocked: ' + error.message); }
  });
  for (const id of ['case-id', 'synthetic']) get(id).addEventListener('input', reset);
  get('exam').addEventListener('change', reset);
  for (const id of ['clear', 'sample']) get(id).addEventListener('click', reset);
  reset();
})();
