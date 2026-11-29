'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const browser = require('../nhi-sheet-script/HaH.user.js');

function node(id, options = {}) {
  return {
    id, tagName: 'INPUT', type: 'text', value: '', disabled: false, readOnly: false,
    checked: false, name: id, getClientRects: () => [1], matches: () => false,
    dispatchEvent() {}, click() { this.checked = true; }, ...options
  };
}
function page(t, nodes) {
  const previous = global.document;
  const map = new Map(nodes.map(item => [item.id, item]));
  global.document = {
    getElementById: id => map.get(id) || null,
    querySelectorAll: () => nodes.filter(item => item.type === 'radio')
  };
  t.after(() => { global.document = previous; });
}
const identity = () => [
  node('cph_txtID', { value: 'SYNTHETIC', readOnly: true }),
  node('cph_txtBirth_txt', { value: '079/01/01', readOnly: true })
];
const fields = { cph_txtID: 'SYNTHETIC', cph_txtBirth_txt: '1990/01/01' };

test('browser and sheet allowlists remain identical', () => {
  const source = fs.readFileSync(path.join(__dirname, '../nhi-sheet-script/HahSheet.gs'), 'utf8');
  const context = vm.createContext({});
  vm.runInContext(source, context);
  assert.deepEqual(browser.TEXT, Array.from(vm.runInContext('HAH_TEXT_FIELDS_', context)));
  assert.deepEqual(browser.CHOICES, Array.from(vm.runInContext('HAH_CHOICE_FIELDS_', context)));
});

test('identity mismatch and existing conflicting data block before any mutation', t => {
  const name = node('cph_txtNAME', { value: 'existing' });
  page(t, [...identity(), name]);
  assert.throws(() => browser.planFill({ ...fields, cph_txtID: 'OTHER', cph_txtNAME: 'new' }), /不符/);
  assert.throws(() => browser.planFill({ ...fields, cph_txtNAME: 'new' }), /不同內容/);
  assert.equal(name.value, 'existing');
  assert.equal(browser.dateKey('079/02/30'), '');
});

test('fill respects tri-state, exclusivity, disabled controls and manual lookups', t => {
  const name = node('cph_txtNAME');
  const team = node('cph_txtHOSP_TEAM_ID');
  const breath1 = node('cph_chkBRE1', { type: 'checkbox' });
  const breath2 = node('cph_chkBRE2', { type: 'checkbox' });
  const other = node('cph_txtBRE_OTH', { readOnly: true });
  page(t, [...identity(), name, team, breath1, breath2, other]);
  const plan = browser.planFill({ ...fields, cph_txtNAME: 'SYNTHETIC',
    cph_txtHOSP_TEAM_ID: 'MANUAL', cph_chkBRE1: '1', cph_txtBRE_OTH: 'manual' });
  assert.deepEqual(plan.changes.map(item => item.key), ['cph_txtNAME', 'cph_chkBRE1']);
  assert.ok(plan.skipped.includes('cph_txtHOSP_TEAM_ID'));
  browser.applyPlan(plan);
  assert.equal(name.value, 'SYNTHETIC');
  assert.equal(breath1.checked, true);
  assert.equal(team.value, '');
  assert.throws(() => browser.planFill({ ...fields, cph_chkBRE2: '1' }), /互斥/);
  assert.throws(() => browser.planFill({ ...fields, cph_chkBRE1: '0' }), /不符/);
  assert.throws(() => browser.planFill({ ...fields, hiddenField: '1' }), /欄位不符/);
});

test('extraction includes visible readonly identity but excludes absent or disabled fields', t => {
  const name = node('cph_txtNAME', { value: 'SYNTHETIC', disabled: true });
  const checked = node('cph_chkBRE1', { type: 'checkbox', checked: true });
  const unchecked = node('cph_chkBRE2', { type: 'checkbox', checked: false });
  page(t, [...identity(), name, checked, unchecked]);
  assert.deepEqual(browser.collect(), {
    cph_txtID: 'SYNTHETIC', cph_txtBirth_txt: '079/01/01', cph_chkBRE1: '1'
  });
});

test('late checkbox changes and side effects stop rather than unchecking selections', t => {
  const first = node('cph_chkBRE1', { type: 'checkbox' });
  const second = node('cph_chkTUBE_0', { type: 'checkbox' });
  page(t, [...identity(), first, second]);
  const plan = browser.planFill({ ...fields, cph_chkBRE1: '1', cph_chkTUBE_0: '1' });
  first.checked = true;
  assert.throws(() => browser.applyPlan(plan), /勾選狀態已變更/);
  assert.equal(first.checked, true);
  first.checked = false;
  first.click = () => { first.checked = true; second.checked = true; };
  assert.throws(() => browser.applyPlan(plan), /自動變更/);
});

test('disabled fieldset descendants are not filled or extracted', t => {
  const name = node('cph_txtNAME', { matches: selector => selector === ':disabled' });
  page(t, [...identity(), name]);
  assert.ok(browser.planFill({ ...fields, cph_txtNAME: 'SYNTHETIC' }).skipped.includes('cph_txtNAME'));
  name.value = 'SYNTHETIC';
  assert.ok(!Object.hasOwn(browser.collect(), 'cph_txtNAME'));
});
