const test = require('node:test');
const assert = require('node:assert/strict');
const feedback = require('./feedback.js');
const core = require('./core.js');
const record = () => ({
  eventId: 'TEST-event', caseId: 'TEST-case', sourceId: 'TEST-source', reviewerId: 'TEST-reviewer',
  recordedAt: '2026-11-29T10:00:00.000Z', kind: 'report_edit', action: 'wording_edit',
  original: 'Original synthetic text', revised: 'Revised synthetic text', reason: 'Clearer wording'
});
const code = (fn, expected) => assert.throws(fn, error => error.code === expected);
test('correction archives retain originals, restore across days and deduplicate identical events', () => {
  const item = record();
  const restored = feedback.read(JSON.parse(JSON.stringify(feedback.archive([item]))));
  assert.deepEqual(restored, [item]);
  assert.deepEqual(feedback.merge(restored, [item]), [item]);
  assert.equal(feedback.merge(restored, [{ ...item, eventId: 'TEST-next', recordedAt: '2026-11-30T10:00:00.000Z' }]).length, 2);
  code(() => feedback.merge(restored, [{ ...item, revised: 'Different content' }]), 'FEEDBACK_EVENT_CONFLICT');
  assert.deepEqual(restored, [item]);
});
test('feedback rejects unexpected fields, invalid identities, dates, actions and oversized archives', () => {
  code(() => feedback.validate({ ...record(), extra: true }), 'INVALID_FEEDBACK_SHAPE');
  code(() => feedback.validate({ ...record(), reviewerId: 'real-person' }), 'TEST_FEEDBACK_ID_REQUIRED');
  code(() => feedback.validate({ ...record(), recordedAt: '2026-02-30T10:00:00.000Z' }), 'INVALID_FEEDBACK_TIME');
  code(() => feedback.validate({ ...record(), action: 'accepted' }), 'INVALID_FEEDBACK_ACTION');
  code(() => feedback.archive(Array.from({ length: 101 }, (_, i) => ({ ...record(), eventId: 'TEST-' + i }))), 'FEEDBACK_LIMIT');
  code(() => feedback.read({ format: 'CLINICAL', records: [] }), 'INVALID_FEEDBACK_ARCHIVE');
});
test('editable report text must retain its synthetic draft warning', () => {
  const value = 'SYNTHETIC DRAFT - NOT A SIGNED CLINICAL REPORT\nRevised findings';
  assert.equal(core.draftText(value), value);
  code(() => core.draftText('Signed clinical report\nFindings'), 'DRAFT_WARNING_REQUIRED');
});
