const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('./core.js');

function packet() {
  return {
    caseId: 'TEST-duplex', sourceId: 'TEST-source-one', examType: 'neck_doppler', revision: 1,
    evidence: [
      { id: 'F1', label: 'Right ICA PSV (cm/s)', state: 'observed', value: '82 cm/s', source: 'TEST-frame-5' },
      { id: 'F2', label: 'Left ICA', state: 'not_recorded', value: '', source: '' },
      { id: 'F3', label: 'Technical quality', state: 'limited', value: 'Limited left-side visualization.', source: 'TEST-frame-9' }
    ], impression: ''
  };
}
const candidate = () => ({
  sourceId: 'TEST-source-one', sourceRevision: 1, sentences: [
    { text: 'Right ICA PSV is 82 cm/s.', evidenceIds: ['F1'] },
    { text: 'Left-side visualization is limited.', evidenceIds: ['F3'] }
  ]
});
const code = (fn, expected) => assert.throws(fn, error => error.code === expected);

test('deterministic draft preserves evidence and unknowns without inventing a diagnosis', () => {
  const source = packet();
  const before = JSON.stringify(source);
  const draft = core.draft(source);
  assert.match(draft, /Right ICA PSV \(cm\/s\): 82 cm\/s \(Source: TEST-frame-5\)/);
  assert.match(draft, /Left ICA: Not recorded; no normality inference/);
  assert.match(draft, /Limited assessment: Limited left-side visualization/);
  assert.match(draft, /Not supplied. Requires clinician interpretation/);
  assert.equal(JSON.stringify(source), before);
});

test('unassessed, unconfirmed and incomplete findings cannot become observed findings', () => {
  const source = packet();
  source.evidence[1].state = 'not_assessed';
  assert.match(core.draft(source), /Left ICA: Not assessed/);
  source.evidence[1].value = 'normal';
  code(() => core.draft(source), 'UNASSESSED_VALUE');
  source.evidence[1].state = 'not_recorded';
  code(() => core.draft(source), 'UNCONFIRMED_FINDING');
  source.evidence[1].state = 'observed';
  code(() => core.draft(source), 'VALUE_AND_SOURCE_REQUIRED');
  source.evidence[0].source = '';
  code(() => core.draft(source), 'VALUE_AND_SOURCE_REQUIRED');
});

test('strict input validation rejects unexpected fields, duplicate IDs and invalid cases', () => {
  code(() => core.validate({ ...packet(), patientName: 'x' }), 'INVALID_SHAPE');
  code(() => core.validate({ ...packet(), caseId: 'real-case' }), 'TEST_CASE_REQUIRED');
  code(() => core.validate({ ...packet(), examType: '__proto__' }), 'INVALID_EXAM');
  code(() => core.validate({ ...packet(), revision: NaN }), 'INVALID_REVISION');
  const source = packet();
  source.evidence[1].id = 'F1';
  code(() => core.validate(source), 'INVALID_EVIDENCE_ID');
});

test('AI import rejects stale responses, unsupported citations, missing coverage and extra fields', () => {
  code(() => core.validateCandidate(packet(), { ...candidate(), sourceRevision: 2 }), 'STALE_AI_RESPONSE');
  code(() => core.validateCandidate(packet(), { ...candidate(), sourceId: 'TEST-other-session' }), 'STALE_AI_RESPONSE');
  const unknown = candidate();
  unknown.sentences[0].evidenceIds = ['F2'];
  code(() => core.validateCandidate(packet(), unknown), 'INVALID_CITATIONS');
  unknown.sentences[0].evidenceIds = ['F999'];
  code(() => core.validateCandidate(packet(), unknown), 'INVALID_CITATIONS');
  unknown.sentences[0].evidenceIds = ['F1', 'F1'];
  code(() => core.validateCandidate(packet(), unknown), 'INVALID_CITATIONS');
  code(() => core.validateCandidate(packet(), { ...candidate(), sentences: candidate().sentences.slice(0, 1) }), 'OMITTED_EVIDENCE');
  code(() => core.validateCandidate(packet(), { ...candidate(), diagnosis: 'x' }), 'INVALID_SHAPE');
});

test('AI draft requires every sentence review and retains unknowns and operator impression', () => {
  code(() => core.reviewedDraft(packet(), candidate(), [true, false]), 'REVIEW_REQUIRED');
  code(() => core.reviewedDraft(packet(), candidate(), [true]), 'REVIEW_REQUIRED');
  const source = packet();
  source.impression = 'Operator interpretation only.';
  const draft = core.reviewedDraft(source, candidate(), [true, true]);
  assert.match(draft, /Right ICA PSV is 82 cm\/s\. \[F1\]/);
  assert.match(draft, /Not recorded; no normality inference/);
  assert.match(draft, /Operator interpretation only/);
  assert.match(draft, /NOT SIGNED OR CLINICALLY VALIDATED/);
});

test('citation checks do not falsely claim semantic validation', () => {
  const hallucinated = candidate();
  hallucinated.sentences[0].text = 'Right ICA PSV is 999 cm/s.';
  assert.equal(core.validateCandidate(packet(), hallucinated).sentences[0].text, 'Right ICA PSV is 999 cm/s.');
  code(() => core.reviewedDraft(packet(), hallucinated, [false, true]), 'REVIEW_REQUIRED');
  assert.match(core.aiRequest(packet()).instructions.join(' '), /Do not diagnose/);
});

test('every supported modality can produce an explicit blank-state draft', () => {
  for (const [examType, exam] of Object.entries(core.exams)) {
    const source = packet();
    source.examType = examType;
    source.evidence = exam.fields.map((label, index) => ({ id: 'F' + (index + 1), label, state: 'not_recorded', value: '', source: '' }));
    assert.match(core.draft(source), /Not supplied. Requires clinician interpretation/);
  }
});
