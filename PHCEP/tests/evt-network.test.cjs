'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const network = require('../Flowchart/evt-network.js');

const root = path.join(__dirname, '..');
const dataPath = path.join(root, 'data', 'evt_network.json');
const profile = JSON.parse(fs.readFileSync(dataPath, 'utf8'));

test('EVT network profile remains draft, non-emergency and non-PHI', () => {
  network.validateProfile(profile);
  assert.equal(profile.officialHospitalApproval, false);
  assert.equal(profile.emergencyUse, false);
  assert.equal(profile.acceptsPublicPatientData, false);
  assert.deepEqual(profile.branchDirectory, []);
  assert.equal(profile.branchTemplate.publicContact, null);
  assert.match(profile.publicSafety.noPublicPatientData, /names|chart numbers|phone numbers/i);
  assert.doesNotMatch(JSON.stringify(profile), /[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/);
  assert.doesNotMatch(JSON.stringify(profile), /(?:\+?886[-\s]?|0)\d{1,2}[-\s]\d{3,4}[-\s]\d{3,4}/);
});

test('capability profile communicates the requested neurovascular scope without claiming approval', () => {
  const ids = profile.capabilities.map(item => item.id);
  for (const expected of ['acute-evt', 'angiography', 'aneurysm-sah', 'sdh', 'davf']) {
    assert.ok(ids.includes(expected), expected);
  }
  assert.match(profile.principalRole.title, /Proposed Principal EVT Physician/);
  assert.match(profile.principalRole.appointmentStatus, /require confirmation/i);
  assert.match(network.serviceSummary(profile), /not.*official|draft only/i);
  assert.ok(profile.capabilities.every(item => item.boundary));
});

test('public EVT page exposes no case form and links a complete controlled workbook', () => {
  const html = fs.readFileSync(path.join(root, 'Flowchart', 'evt-network.html'), 'utf8');
  const workbook = fs.readFileSync(path.join(root, 'workflow', 'EVT_NETWORK_WORKBOOK.md'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /Not an emergency hotline/);
  assert.match(html, /EVT_NETWORK_WORKBOOK\.md/);
  assert.doesNotMatch(html, /<input\b|<textarea\b/);
  assert.match(index, /Flowchart\/evt-network\.html/);
  assert.match(index, /data-workflow-page="2"/);
  assert.match(app, /pages\.length - 1/);
  for (const heading of [
    'Proposed governance', 'Role and responsibility model',
    'Device and angio readiness inventory', 'Multi-branch communication workflow',
    'Architecture: build on PHCEP without reusing its public PHI path',
    'Phased implementation plan', 'Acceptance tests'
  ]) assert.match(workbook, new RegExp(heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('workflow state language separates acknowledgment from acceptance and preserves phone fallback', () => {
  const acknowledged = profile.workflowStates.find(item => item.state === 'ACKNOWLEDGED');
  assert.match(acknowledged.meaning, /not clinical acceptance/i);
  const accepted = profile.workflowStates.find(item => item.state.startsWith('ACCEPTED'));
  assert.match(accepted.owner, /clinical reviewer/i);
  assert.match(JSON.stringify(profile), /telephone|phone fallback/i);
  assert.ok(profile.rolloutPhases.some(item => item.title === 'Synthetic cross-branch simulation'));
  assert.ok(profile.angioPropertyChecklist.some(item => /biplane|monoplane/i.test(item)));
});
