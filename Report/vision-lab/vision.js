(function () {
  'use strict';
  const get = id => document.getElementById(id);
  let imageId = null;
  let epoch = 0;
  let busy = false;
  let result = null;
  let imageContext = null;
  let reloadRequired = false;
  const message = text => { get('vision-status').textContent = text; };
  function reset() {
    epoch += 1;
    imageId = null;
    result = null;
    imageContext = null;
    get('vision-text').value = '';
    get('vision-results').replaceChildren();
    get('vision-transfer').disabled = true;
    get('vision-run').disabled = true;
    for (const id of ['vision-source', 'vision-overlay']) {
      const canvas = get(id);
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
    }
    message('Image/review cleared. Generate a new synthetic image for the current context.');
  }
  function revokeReview() {
    epoch += 1;
    result = null;
    get('vision-results').replaceChildren();
    get('vision-transfer').disabled = true;
    get('vision-run').disabled = reloadRequired || busy || !imageId;
    message('Source edit revoked OCR review. The original image remains visible; rerun and review before another transfer.');
  }
  function context() {
    const caseId = get('case-id').value;
    if (!/^TEST-[A-Za-z0-9_-]{1,60}$/.test(caseId) || get('exam').value !== 'neck_doppler') throw new Error('Select Carotid duplex and a TEST case first.');
    return caseId;
  }
  get('vision-generate').addEventListener('click', () => {
    try {
      const caseId = context();
      reset();
      imageId = 'TEST-' + crypto.randomUUID();
      imageContext = caseId;
      const canvas = get('vision-source');
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = 'black';
      ctx.font = '36px Arial';
      const text = ['SYNTHETIC TEST ONLY', 'RIGHT ICA proximal PSV 82.00 cm/s',
        'RIGHT ICA proximal EDV 21.50 cm/s', 'LEFT ICA proximal PSV 89.25 cm/s'];
      text.forEach((line, i) => ctx.fillText(line, 30, 60 + i * 75));
      get('vision-overlay').getContext('2d').drawImage(canvas, 0, 0);
      document.dispatchEvent(new Event('report-assist-source-change'));
      get('vision-run').disabled = reloadRequired || busy;
      message('Synthetic image generated. OCR must read these pixels; no measurement result has been prefilled.');
    } catch (error) { message('Image generation blocked: ' + error.message); }
  });
  get('vision-run').addEventListener('click', async () => {
    if (busy) return;
    let worker = null;
    let initializationTimer = null;
    let initializationFailed = false;
    const operation = epoch;
    try {
      if (!get('synthetic').checked || !imageId || imageContext !== context()) throw new Error('Confirm synthetic-only data and generate an image for this context.');
      if (location.protocol === 'file:') throw new Error('OCR workers require an approved static HTTP(S) host; see the OCR setup guide. The basic reporting page still opens directly.');
      busy = true;
      result = null;
      get('vision-run').disabled = true;
      get('vision-transfer').disabled = true;
      get('vision-results').replaceChildren();
      get('vision-text').value = '';
      get('vision-overlay').getContext('2d').drawImage(get('vision-source'), 0, 0);
      document.dispatchEvent(new Event('report-assist-source-change'));
      const local = relative => new URL(relative, location.href).href;
      let rejectInitialization;
      const initializationFailure = new Promise((resolve, reject) => { rejectInitialization = reject; });
      initializationTimer = setTimeout(() => rejectInitialization(new Error('Local OCR initialization timed out.')), 60000);
      const initialization = Tesseract.createWorker('eng', 1, {
        workerPath: local('assets/worker.min.js'),
        corePath: local('assets/core/'),
        langPath: local('assets/lang/'),
        workerBlobURL: false,
        cacheMethod: 'none',
        errorHandler: error => rejectInitialization(new Error('Local OCR engine error: ' + String(error))),
        logger: event => { if (operation === epoch) message('Local OCR: ' + event.status + (Number.isFinite(event.progress) ? ' ' + Math.round(event.progress * 100) + '%' : '')); }
      }).then(created => {
        if (initializationFailed) {
          void created.terminate().catch(error => message('Late OCR worker cleanup failed: ' + String(error) + '. Reload this test page.'));
        }
        return created;
      });
      worker = await Promise.race([initialization, initializationFailure]);
      clearTimeout(initializationTimer);
      if (operation !== epoch) return;
      await worker.setParameters({ tessedit_pageseg_mode: '6' });
      const output = await worker.recognize(get('vision-source'), {}, { text: true, blocks: true });
      if (operation !== epoch || !get('synthetic').checked || imageContext !== context()) return;
      const canvas = get('vision-source');
      const lines = VisionData.extract(output.data, canvas.width, canvas.height);
      const mapping = VisionData.measurements(lines);
      get('vision-text').value = output.data.text;
      const overlay = get('vision-overlay').getContext('2d');
      overlay.drawImage(canvas, 0, 0);
      overlay.strokeStyle = '#b00020';
      overlay.lineWidth = 2;
      for (const line of lines) {
        const box = line.bbox;
        overlay.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
      }
      result = { lines, mapping, imageId, caseId: imageContext, epoch: operation };
      mapping.mapped.forEach(row => {
        const card = document.createElement('div');
        card.className = 'review';
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.dataset.visionReview = row.lineIndex;
        input.addEventListener('change', () => {
          get('vision-transfer').disabled = mapping.unmapped.length > 0 ||
            [...get('vision-results').querySelectorAll('input')].some(box => !box.checked);
        });
        const box = row.bbox;
        label.append(input, ' I checked "' + lines[row.lineIndex].text + '" against the source pixels. OCR score: ' +
          row.confidence.toFixed(1) + ' (not a clinical reliability probability). Box: ' +
          [box.x0, box.y0, box.x1, box.y1].join(', ') + '.');
        card.append(label);
        get('vision-results').append(card);
      });
      if (!mapping.mapped.length || mapping.unmapped.length) {
        message('OCR detected text but cannot safely map every line. Transfer blocked. Review raw text and use manual synthetic entry; no values are silently corrected.');
      } else message('Actual OCR finished. Review every measurement against its image/box; no clinical interpretation was performed.');
    } catch (error) {
      result = null;
      get('vision-transfer').disabled = true;
      if (busy && !worker) {
        initializationFailed = true;
        reloadRequired = true;
      }
      if (operation === epoch) message('OCR failed: ' + String(error.message || error) + (reloadRequired ? ' Reload this test page before retrying.' : ''));
    } finally {
      clearTimeout(initializationTimer);
      try {
        if (worker) await worker.terminate();
      } catch (error) {
        result = null;
        get('vision-transfer').disabled = true;
        message('OCR worker cleanup failed: ' + error.message + '. Reload this test page.');
      } finally {
        busy = false;
        get('vision-run').disabled = reloadRequired || !imageId;
      }
    }
  });
  get('vision-transfer').addEventListener('click', () => {
    try {
      if (!get('synthetic').checked || !result || result.epoch !== epoch ||
          result.imageId !== imageId || result.caseId !== context()) throw new Error('Run and review OCR for the current image/context first.');
      const reviews = [...get('vision-results').querySelectorAll('input')].map(box => box.checked);
      const csv = VisionData.csv(result.lines, result.caseId, imageId, reviews);
      ReportImport.preview(csv, result.caseId, 'neck_doppler');
      get('csv').value = csv;
      get('csv').dispatchEvent(new Event('input', { bubbles: true }));
      get('csv').closest('details').open = true;
      get('preview-import').click();
      message('Image-reviewed CSV preview prepared with source-image ID and bounding boxes. Confirm reporting replacement separately; no report was submitted.');
    } catch (error) { message('OCR transfer blocked: ' + error.message); }
  });
  for (const id of ['case-id', 'exam', 'synthetic']) get(id).addEventListener('input', reset);
  for (const id of ['impression', 'candidate']) get(id).addEventListener('input', revokeReview);
  get('exam').addEventListener('change', reset);
  for (const id of ['clear', 'sample']) get(id).addEventListener('click', reset);
  get('apply-import').addEventListener('click', revokeReview);
  get('evidence').addEventListener('input', revokeReview);
  reset();
})();
