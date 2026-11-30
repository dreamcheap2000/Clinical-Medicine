'use strict';

const core = ReportAssist;
const byId = id => document.getElementById(id);
let revision = 1;
let accepted = null;
let outputRevision = null;
let preparedPacket = null;
let sourceId = 'TEST-' + crypto.randomUUID();
let importPreview = null;
let originalDraft = '';
let feedbackHistory = [];
let feedbackEpoch = 0;

function feedbackSummary() {
  const counts = {};
  for (const item of feedbackHistory) counts[item.action] = (counts[item.action] || 0) + 1;
  byId('feedback-summary').textContent = feedbackHistory.length + ' synthetic review events in memory. ' +
    Object.entries(counts).map(([key, value]) => key + ': ' + value).join(' | ') +
    ' These are review counts, not model accuracy.';
}

function clearImportPreview() {
  importPreview = null;
  byId('import-preview').replaceChildren();
  byId('import-confirm').checked = false;
  byId('import-confirm').disabled = true;
  byId('apply-import').disabled = true;
}

function status(message) { byId('status').textContent = message; }
function invalidate() {
  clearImportPreview();
  byId('import-record').value = '';
  revision += 1;
  sourceId = 'TEST-' + crypto.randomUUID();
  accepted = null;
  outputRevision = null;
  preparedPacket = null;
  byId('prompt').value = '';
  byId('copy-prompt').disabled = true;
  byId('reviews').replaceChildren();
  byId('use-ai').disabled = true;
  byId('output').value = '';
  byId('output').readOnly = true;
  byId('edit-draft').checked = false;
  byId('edit-draft').disabled = true;
  originalDraft = '';
  byId('final-review').checked = false;
  byId('final-review').disabled = true;
  byId('copy-draft').disabled = true;
  status('Source changed. Previous draft and review are invalid; regenerate.');
}
function addRow(label = '') {
  const row = document.createElement('div');
  row.className = 'finding';
  const id = 'F' + (byId('evidence').children.length + 1);
  row.dataset.id = id;
  for (const [key, title] of [['label', id + ' finding / measurement'], ['state', 'Assessment state'], ['value', 'Entered finding (include side / units)'], ['source', 'Fictional source locator']]) {
    const wrapper = document.createElement('label');
    wrapper.textContent = title;
    const input = document.createElement(key === 'state' ? 'select' : 'input');
    input.dataset.key = key;
    if (key === 'state') {
      for (const state of core.states) {
        const option = document.createElement('option');
        option.value = state;
        option.textContent = state.replaceAll('_', ' ');
        input.append(option);
      }
    } else {
      input.type = 'text';
      input.maxLength = key === 'label' ? 160 : key === 'value' ? 1500 : 300;
      if (key === 'label') input.value = label;
    }
    input.addEventListener('input', invalidate);
    wrapper.append(input);
    row.append(wrapper);
  }
  byId('evidence').append(row);
  return row;
}
function resetExam() {
  byId('evidence').replaceChildren();
  byId('impression').value = '';
  byId('candidate').value = '';
  byId('csv').value = '';
  for (const field of core.exams[byId('exam').value].fields) addRow(field);
  invalidate();
}
function packet() {
  if (!byId('synthetic').checked) throw new Error('Confirm synthetic-only data first.');
  return core.validate({
    caseId: byId('case-id').value, sourceId, examType: byId('exam').value, revision,
    evidence: [...byId('evidence').children].map(row => ({
      id: row.dataset.id,
      ...Object.fromEntries([...row.querySelectorAll('[data-key]')].map(input => [input.dataset.key, input.value]))
    })),
    impression: byId('impression').value
  });
}
function handle(action) {
  try { action(); } catch (error) { status('Action blocked: ' + error.message); }
}
function showDraft(value) {
  byId('output').value = value;
  originalDraft = value;
  byId('output').readOnly = true;
  byId('edit-draft').checked = false;
  byId('edit-draft').disabled = false;
  outputRevision = revision;
  byId('final-review').checked = false;
  byId('final-review').disabled = false;
  byId('copy-draft').disabled = true;
  status('Draft ready. Review the complete text before copying. This is not clinical signing.');
}
async function copy(value) {
  try {
    if (!value) throw new Error('Nothing to copy.');
    if (!navigator.clipboard) throw new Error('Clipboard unavailable; select the reviewed text and copy manually.');
    await navigator.clipboard.writeText(value);
    status('Copied synthetic test content. Do not paste into a real chart.');
  } catch (error) { status('Copy failed: ' + error.message); }
}

for (const [id, exam] of Object.entries(core.exams)) {
  const option = document.createElement('option');
  option.value = id;
  option.textContent = exam.title;
  byId('exam').append(option);
}
byId('exam').addEventListener('change', resetExam);
document.addEventListener('report-assist-source-change', invalidate);
document.addEventListener('report-assist-region-evidence', event => {
  const detail = event.detail;
  try {
    const current = packet();
    if (!detail || detail.caseId !== current.caseId || current.examType !== 'neck_doppler' ||
        typeof detail.imageId !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(detail.imageId) ||
        !detail.imageId.startsWith('TEST-region-') ||
        !Array.isArray(detail.evidence) || !detail.evidence.length || detail.evidence.some(row =>
          !row || typeof row.source !== 'string' || !row.source.startsWith(detail.imageId + ':proposal-')) ||
        !Array.isArray(detail.feedback) || !detail.feedback.length || detail.feedback.some(record =>
          !record || record.kind !== 'region_review' || record.caseId !== current.caseId ||
          record.sourceId !== detail.imageId)) throw new Error('Region review context mismatch.');
    const nextHistory = ReviewFeedback.merge(feedbackHistory, detail.feedback);
    const evidence = [...current.evidence.filter(row => !row.source.startsWith('TEST-region-')), ...detail.evidence]
      .map((row, index) => ({ ...row, id: 'F' + (index + 1) }));
    core.validate({ ...current, evidence });
    byId('evidence').replaceChildren();
    for (const finding of evidence) {
      const row = addRow(finding.label);
      for (const key of ['state', 'value', 'source']) row.querySelector('[data-key=' + key + ']').value = finding[key];
    }
    feedbackHistory = nextHistory;
    invalidate();
    feedbackSummary();
    detail.applied = true;
    status('Reviewed synthetic region findings applied; other evidence preserved. Generate and verify a new draft.');
  } catch (error) {
    if (detail && typeof detail === 'object') detail.error = error.message;
    status('Region application blocked: ' + error.message);
  }
});
for (const id of ['case-id', 'impression', 'synthetic']) byId(id).addEventListener('input', invalidate);
byId('csv').addEventListener('input', () => {
  clearImportPreview();
  status('CSV changed. Validate and review it again before replacement.');
});
byId('csv-example').addEventListener('click', () => handle(() => {
  clearImportPreview();
  byId('csv').value = ReportImport.example(byId('case-id').value, byId('exam').value);
  status('Invented CSV prepared. No findings were replaced; validate and preview first.');
}));
byId('preview-import').addEventListener('click', () => handle(() => {
  clearImportPreview();
  if (!byId('synthetic').checked) throw new Error('Confirm synthetic-only data first.');
  const result = ReportImport.preview(byId('csv').value, byId('case-id').value, byId('exam').value);
  importPreview = { result, csv: byId('csv').value, sourceId };
  for (const row of result.rows) {
    const entry = document.createElement('p');
    entry.className = 'review';
    entry.textContent = 'Record ' + row.recordNumber + ': ' + row.side + ' ' + row.structure +
      ' / ' + row.segment + ' / ' + row.metric + ' | ' + row.state +
      ' | ' + (row.value || '(no numeric value)') + ' ' + row.unit + ' | ' + row.source_ref;
    byId('import-preview').append(entry);
  }
  byId('import-confirm').disabled = false;
  status('Measurement preview ready. No findings changed. Check every row before replacement.');
}));
byId('import-confirm').addEventListener('change', () => {
  byId('apply-import').disabled = !byId('import-confirm').checked || !importPreview;
});
byId('apply-import').addEventListener('click', () => handle(() => {
  if (!byId('synthetic').checked || !byId('import-confirm').checked || !importPreview ||
      importPreview.sourceId !== sourceId || importPreview.csv !== byId('csv').value) throw new Error('Validate and review the current CSV first.');
  const result = ReportImport.preview(byId('csv').value, byId('case-id').value, byId('exam').value);
  core.validate({ caseId: result.caseId, sourceId, examType: result.examType, revision, evidence: result.evidence, impression: '' });
  byId('evidence').replaceChildren();
  for (const finding of result.evidence) {
    const row = addRow(finding.label);
    for (const key of ['state', 'value', 'source']) row.querySelector('[data-key=' + key + ']').value = finding[key];
  }
  byId('impression').value = '';
  byId('candidate').value = '';
  invalidate();
  byId('import-record').value = JSON.stringify(result.rows, null, 2);
  status('Reviewed synthetic measurements applied. Original records shown below; regenerate and review the draft. No diagnosis was inferred.');
}));
byId('add').addEventListener('click', () => handle(() => {
  if (byId('evidence').children.length >= 60) throw new Error('Maximum 60 findings per test draft.');
  addRow();
  invalidate();
}));
byId('clear').addEventListener('click', () => {
  feedbackEpoch += 1;
  feedbackHistory = [];
  feedbackSummary();
  byId('feedback-file').value = '';
  byId('feedback-reviewer').value = 'TEST-reviewer';
  byId('feedback-reason').value = '';
  byId('case-id').value = 'TEST-demo';
  byId('synthetic').checked = false;
  resetExam();
  status('Inputs cleared. No report was stored by this tool.');
});
byId('sample').addEventListener('click', () => {
  byId('exam').value = 'neck_doppler';
  byId('case-id').value = 'TEST-invented-duplex';
  byId('synthetic').checked = false;
  resetExam();
  const row = byId('evidence').firstElementChild;
  row.querySelector('[data-key=state]').value = 'observed';
  row.querySelector('[data-key=value]').value = 'Right ICA PSV 82 cm/s; invented measurement, no stenosis category inferred.';
  row.querySelector('[data-key=source]').value = 'TEST-series-2 frame-5';
  byId('impression').value = 'No diagnostic impression supplied in this invented example.';
  status('Invented example loaded. Confirm synthetic-only data to generate a draft.');
});
byId('generate').addEventListener('click', () => handle(() => showDraft(core.draft(packet()))));
byId('packet').addEventListener('click', () => handle(() => {
  const source = packet();
  if (!source.evidence.some(row => ['observed', 'limited'].includes(row.state))) throw new Error('Enter an observed or limited finding before preparing an AI packet.');
  preparedPacket = source;
  byId('prompt').value = JSON.stringify(core.aiRequest(source), null, 2);
  byId('copy-prompt').disabled = false;
  status('Synthetic packet ready. No data has been sent to an AI service.');
}));
byId('copy-prompt').addEventListener('click', () => handle(() => {
  packet();
  if (!preparedPacket || preparedPacket.revision !== revision) throw new Error('Regenerate the packet.');
  void copy(byId('prompt').value);
}));
byId('candidate').addEventListener('input', () => {
  accepted = null;
  byId('reviews').replaceChildren();
  byId('use-ai').disabled = true;
  byId('output').value = '';
  originalDraft = '';
  byId('output').readOnly = true;
  byId('edit-draft').checked = false;
  byId('edit-draft').disabled = true;
  outputRevision = null;
  byId('final-review').checked = false;
  byId('final-review').disabled = true;
  byId('copy-draft').disabled = true;
  status('AI response changed. Citation and sentence review must be repeated.');
});
byId('validate-ai').addEventListener('click', () => handle(() => {
  accepted = null;
  byId('reviews').replaceChildren();
  byId('use-ai').disabled = true;
  const source = packet();
  if (!preparedPacket || JSON.stringify(preparedPacket) !== JSON.stringify(source)) throw new Error('Prepare a packet for this source before importing a response.');
  const candidate = JSON.parse(byId('candidate').value);
  const checked = core.validateCandidate(source, candidate);
  accepted = candidate;
  checked.sentences.forEach((sentence, index) => {
    const card = document.createElement('div');
    card.className = 'review';
    const wording = document.createElement('p');
    wording.textContent = sentence.text;
    card.append(wording);
    for (const row of sentence.sources) {
      const evidence = document.createElement('p');
      evidence.textContent = '[' + row.id + '] ' + row.label + ' | ' + row.state + ' | ' + row.value + ' | ' + row.source;
      card.append(evidence);
    }
    const label = document.createElement('label');
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.sentence = index;
    checkbox.addEventListener('change', () => {
      byId('use-ai').disabled = [...byId('reviews').querySelectorAll('input')].some(input => !input.checked);
      byId('output').value = '';
      originalDraft = '';
      byId('output').readOnly = true;
      byId('edit-draft').checked = false;
      byId('edit-draft').disabled = true;
      outputRevision = null;
      byId('final-review').checked = false;
      byId('final-review').disabled = true;
      byId('copy-draft').disabled = true;
    });
    label.append(checkbox, ' I compared this sentence to the cited evidence; no added or altered facts, numbers, side, units, negation or limitations.');
    card.append(label);
    byId('reviews').append(card);
  });
  status('Citation coverage passed, NOT factual validation. Review every sentence against its sources.');
}));
byId('use-ai').addEventListener('click', () => handle(() => {
  if (!accepted) throw new Error('Validate the AI response first.');
  const reviews = [...byId('reviews').querySelectorAll('input')].map(input => input.checked);
  showDraft(core.reviewedDraft(packet(), accepted, reviews));
}));
byId('final-review').addEventListener('change', () => {
  byId('copy-draft').disabled = !byId('final-review').checked || outputRevision !== revision;
});
byId('edit-draft').addEventListener('change', () => {
  byId('output').readOnly = !byId('edit-draft').checked;
  byId('final-review').checked = false;
  byId('copy-draft').disabled = true;
});
byId('output').addEventListener('input', () => {
  byId('final-review').checked = false;
  byId('copy-draft').disabled = true;
  status('Draft wording changed. Recheck all facts and the synthetic warning before copying or recording feedback.');
});
byId('copy-draft').addEventListener('click', () => handle(() => {
  packet();
  if (!byId('final-review').checked || outputRevision !== revision) throw new Error('Review the current draft first.');
  void copy(core.draftText(byId('output').value));
}));
byId('save-edit').addEventListener('click', () => handle(() => {
  const source = packet();
  if (!originalDraft || outputRevision !== revision || !byId('final-review').checked) throw new Error('Review the current edited draft first.');
  const revised = core.draftText(byId('output').value);
  if (revised === originalDraft) throw new Error('No wording change to record.');
  const record = ReviewFeedback.validate({
    eventId: 'TEST-' + crypto.randomUUID(), caseId: source.caseId, sourceId: source.sourceId,
    reviewerId: byId('feedback-reviewer').value, recordedAt: new Date().toISOString(),
    kind: 'report_edit', action: 'wording_edit', original: JSON.stringify({ evidence: source, draft: originalDraft }),
    revised, reason: byId('feedback-reason').value
  });
  feedbackHistory = ReviewFeedback.merge(feedbackHistory, [record]);
  originalDraft = revised;
  feedbackSummary();
  status('Synthetic wording correction recorded in memory. Download the review history to retain it; no model was updated.');
}));
byId('export-feedback').addEventListener('click', () => handle(() => {
  if (!byId('synthetic').checked) throw new Error('Confirm synthetic-only data before exporting history.');
  const value = ReviewFeedback.archive(feedbackHistory);
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'synthetic-review-history.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status('Synthetic history download requested. Keep it only in an approved test location; no real data.');
}));
byId('feedback-file').addEventListener('change', async () => {
  const operation = ++feedbackEpoch;
  try {
    if (!byId('synthetic').checked) throw new Error('Confirm synthetic-only data before restoring history.');
    const file = byId('feedback-file').files[0];
    if (!file || file.size > 2000000) throw new Error('Choose a synthetic history JSON file up to 2 MB.');
    const incoming = ReviewFeedback.read(JSON.parse(await file.text()));
    if (!byId('synthetic').checked || operation !== feedbackEpoch) throw new Error('Restore request became stale; history not restored.');
    feedbackHistory = ReviewFeedback.merge(feedbackHistory, incoming);
    feedbackSummary();
    status('Synthetic review history restored. It does not alter findings or train a model.');
  } catch (error) { status('History restore failed: ' + error.message); }
  finally { byId('feedback-file').value = ''; }
});
resetExam();
status('Offline synthetic sandbox ready. No AI service or storage is connected.');
