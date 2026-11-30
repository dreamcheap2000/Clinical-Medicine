const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const coordination = require('../Flowchart/stroke-coordination.js');

test('acute stroke stage records a version and evidence basis', () => {
  assert.equal(coordination.PROTOCOL.version, '1.0.0');
  assert.equal(coordination.PROTOCOL.integration, 'standalone-non-phi');
  assert.match(coordination.PROTOCOL.evidence, /2026/);
});

test('tenecteplase reference dose is weight based and capped at 25 mg', () => {
  assert.equal(coordination.calculateTenecteplaseDose(60).doseMg, 15);
  assert.equal(coordination.calculateTenecteplaseDose(100).doseMg, 25);
  assert.equal(coordination.calculateTenecteplaseDose(100).capped, true);
  assert.equal(coordination.calculateTenecteplaseDose(''), null);
  assert.equal(coordination.calculateTenecteplaseDose(0), null);
});

test('EVT screening preserves posterior and uncertain cases for specialist review', () => {
  const base = {
    hours: 8, nihss: 18, aspects: 5, premorbidMrs: 0,
    occlusion: 'yes', site: 'proximal', hemorrhagic: false
  };
  assert.equal(coordination.evtReviewProfile(base).level, 'urgent');
  assert.equal(coordination.evtReviewProfile({ ...base, nihss: 0 }).level, 'specialist-monitor');
  assert.equal(coordination.evtReviewProfile({ ...base, site: 'basilar' }).level, 'urgent-posterior');
  assert.equal(coordination.evtReviewProfile({ ...base, site: 'mevo' }).level, 'specialist');
  assert.equal(coordination.evtReviewProfile({ ...base, aspects: 1, hours: 3 }).level, 'specialist');
  assert.equal(coordination.evtReviewProfile({ ...base, premorbidMrs: 3 }).level, 'specialist');
  assert.equal(coordination.evtReviewProfile({ ...base, occlusion: 'unknown' }).level, 'imaging-pending');
  for (const hours of [undefined, null, '', NaN, 'bad', -1]) {
    const profile = coordination.evtReviewProfile({ ...base, hours });
    assert.equal(profile.level, 'urgent-incomplete');
    assert.notEqual(profile.level, 'outside-window');
    assert.match(profile.note, /不可等同/);
  }
  assert.equal(coordination.evtReviewProfile({ ...base, hours: 25 }).level, 'outside-window');
});

test('milestone durations reject invalid chronology', () => {
  assert.equal(coordination.durationMinutes('2026-01-01T10:00', '2026-01-01T10:42'), 42);
  assert.equal(coordination.durationMinutes('bad', '2026-01-01T10:42'), null);
  assert.equal(coordination.durationMinutes('2026-01-01T11:00', '2026-01-01T10:42'), null);
});

test('workflow retains dose controls and documents integration boundaries in the guide', () => {
  const html = fs.readFileSync(path.join(__dirname, '../Flowchart/Acute stroke triage.html'), 'utf8');
  assert.match(html, /stroke-coordination\.js/);
  assert.match(html, /data-tab-panel="guide"/);
  assert.match(html, /未連接醫院系統/);
  assert.match(html, /tenecteplaseWeight/);
  assert.match(html, /aspects/);
  assert.match(html, /premorbidMrs/);
  assert.match(html, /hubAcceptedTime/);
  assert.match(html, /不得透過 LINE/);
  assert.doesNotMatch(html, /PHCEP_STROKE_SEND_TO_RENDER/);
});
