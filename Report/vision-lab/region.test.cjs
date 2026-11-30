const test = require('node:test');
const assert = require('node:assert/strict');
const region = require('./region-data.js');
const feedback = require('../report-assist/feedback.js');
const report = require('../report-assist/core.js');
const batch = () => ({
  format: 'PHCEP_SYNTHETIC_REGIONS_V1', caseId: 'TEST-case', imageId: 'TEST-region-image',
  version: 1, modelId: 'TEST-model', modelVersion: 'fixture-1', dimensions: { width: 800, height: 320 },
  candidates: [{ id: 'TEST-vessel', kind: 'vessel', side: 'right', vessel: 'ICA', segment: 'proximal', score: null,
    box: { x0: 100, y0: 100, x1: 600, y1: 200 } }]
});
const decision = () => ({
  id: 'TEST-vessel', action: 'corrected', reviewed: true, reason: 'Corrected vessel identity from the test source',
  kind: 'vessel', side: 'right', vessel: 'CCA', segment: 'proximal',
  box: { x0: 100, y0: 100, x1: 600, y1: 200 }
});
const code = (fn, expected) => assert.throws(fn, error => error.code === expected);
function reviewed(value, decisions) {
  return region.reviewed(value, decisions, 'TEST-reviewer',
    Array.from({ length: Math.max(1, decisions.length) }, (_, i) => 'TEST-event-' + i), '2026-11-29T10:00:00.000Z');
}
test('correction preserves the original prediction, source/model version and corrected identity', () => {
  const source = batch();
  const before = JSON.stringify(source);
  const result = reviewed(source, [decision()]);
  assert.match(result.evidence[0].label, /right CCA/);
  assert.match(result.evidence[0].source, /TEST-region-image:proposal-TEST-vessel:v1:box/);
  assert.equal(JSON.parse(result.feedback[0].original).candidate.vessel, 'ICA');
  assert.equal(JSON.parse(result.feedback[0].revised).vessel, 'CCA');
  assert.equal(feedback.archive(result.feedback).records[0].action, 'corrected');
  assert.equal(JSON.stringify(source), before);
  assert.match(report.draft({ caseId: 'TEST-case', sourceId: 'TEST-source', examType: 'neck_doppler',
    revision: 1, evidence: result.evidence, impression: '' }), /No stenosis grade or measurements inferred/);
});
test('changed/unknown proposals cannot be accepted and every candidate requires explicit review/reason', () => {
  code(() => reviewed(batch(), [{ ...decision(), action: 'accepted' }]), 'CHANGED_REGION_REQUIRES_CORRECTION');
  code(() => reviewed(batch(), [{ ...decision(), reviewed: false }]), 'REGION_REVIEW_REQUIRED');
  code(() => reviewed(batch(), [{ ...decision(), reason: '' }]), 'REGION_REASON_REQUIRED');
  code(() => reviewed(batch(), [{ ...decision(), vessel: 'UNKNOWN' }]), 'REGION_IDENTITY_REQUIRED');
  code(() => reviewed(batch(), []), 'ALL_REGIONS_REQUIRE_REVIEW');
});
test('rejected/empty detections do not imply normality; uncertain stays limited', () => {
  const rejected = reviewed(batch(), [{ ...decision(), action: 'rejected' }]);
  assert.equal(rejected.evidence[0].state, 'limited');
  assert.match(rejected.evidence[0].value, /does not establish absent plaque/);
  const uncertain = reviewed(batch(), [{ ...decision(), action: 'uncertain', vessel: 'UNKNOWN' }]);
  assert.equal(uncertain.evidence[0].state, 'limited');
  assert.match(uncertain.evidence[0].value, /not a confirmed vessel or plaque finding/);
  const empty = reviewed({ ...batch(), candidates: [] }, []);
  assert.equal(empty.evidence[0].state, 'limited');
  assert.equal(feedback.archive(empty.feedback).records[0].action, 'uncertain');
});
test('invalid image geometry, duplicate IDs, unknown fields and non-test model context fail', () => {
  code(() => region.batch({ ...batch(), extra: true }), 'INVALID_REGION_SHAPE');
  code(() => region.batch({ ...batch(), modelId: 'clinical-model' }), 'TEST_REGION_ID_REQUIRED');
  const source = batch();
  source.candidates[0].box.x1 = 1000;
  code(() => region.batch(source), 'INVALID_REGION_BOX');
  const fractional = batch();
  fractional.candidates[0].box.x0 = 100.5;
  code(() => region.batch(fractional), 'INVALID_REGION_BOX');
  const duplicate = batch();
  duplicate.candidates.push({ ...duplicate.candidates[0] });
  code(() => region.batch(duplicate), 'DUPLICATE_REGION_ID');
});
test('manual missed-region correction retains its origin and original geometry', () => {
  const source = batch();
  source.candidates[0] = { ...source.candidates[0], id: 'TEST-manual-missed',
    kind: 'plaque', side: 'unknown', vessel: 'UNKNOWN' };
  const corrected = { ...decision(), id: 'TEST-manual-missed', kind: 'plaque',
    box: { x0: 150, y0: 100, x1: 600, y1: 200 } };
  code(() => reviewed(source, [{ ...corrected, action: 'accepted' }]), 'CHANGED_REGION_REQUIRES_CORRECTION');
  const result = reviewed(source, [corrected]);
  const original = JSON.parse(result.feedback[0].original);
  assert.equal(original.origin, 'manual_addition');
  assert.equal(original.candidate.vessel, 'UNKNOWN');
  assert.equal(original.candidate.box.x0, 100);
  assert.equal(JSON.parse(result.feedback[0].revised).box.x0, 150);
  assert.match(result.evidence[0].label, /right CCA.*plaque/);
  assert.match(result.evidence[0].source, /box-150-100-600-200$/);
});
