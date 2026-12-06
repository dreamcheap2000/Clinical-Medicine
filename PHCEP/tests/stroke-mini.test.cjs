const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildFiles } = require('../stroke-sheet/build-mini.cjs');

test('mini-app bundle contains the stroke form and current-spreadsheet-only scopes', () => {
  const files = buildFiles();
  const manifest = JSON.parse(files['appsscript.json']);
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/spreadsheets.currentonly',
    'https://www.googleapis.com/auth/script.container.ui'
  ]);
  assert.match(files['Code.gs'], /strokeOpenMini/);
  assert.doesNotMatch(files['Code.gs'], /SpreadsheetApp\.openById/);
  assert.match(files['StrokeMini.html'], /id="miniSave"/);
  assert.match(files['StrokeMini.html'], /id="nihssItems"/);
  assert.doesNotMatch(files['StrokeMini.html'], /<script src=/);
  assert.doesNotMatch(files['StrokeMini.html'], /id="strokeClientId"/);
  assert.match(files['StrokeMini.html'], /  <\/section>\n  <\/div>\n  <section class="card" id="strokeMiniPrototype">/);
  assert.doesNotMatch(files['StrokeMini.html'], /僅在瀏覽器內計算/);
  const scripts = [...files['StrokeMini.html'].matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(scripts.length >= 4);
  scripts.forEach(script => new vm.Script(script[1]));
});

test('mini-app retries the same reviewed snapshot after an uncertain failure', () => {
  const script = fs.readFileSync(path.join(__dirname, '../stroke-sheet/MiniClient.js'), 'utf8');
  const elements = {};
  function element(id) {
    if (!elements[id]) elements[id] = {
      value: '', textContent: '', checked: false, hidden: false, disabled: false, handlers: {},
      addEventListener(type, fn) { this.handlers[type] = fn; },
      replaceChildren(option) { this.value = option.value; },
      add() {},
      click() { this.handlers.click(); }
    };
    return elements[id];
  }
  const saves = [];
  let success;
  let failure;
  const runner = {
    withSuccessHandler(fn) { success = fn; return this; },
    withFailureHandler(fn) { failure = fn; return this; },
    strokeApiList() { success([]); },
    strokeApiSave(input) { saves.push(JSON.parse(JSON.stringify(input))); failure({ message: 'timeout' }); }
  };
  vm.runInNewContext(script, {
    document: { getElementById: element },
    google: { script: { run: runner } },
    Option: function (label, value) { this.label = label; this.value = value; },
    crypto: { randomUUID: () => 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
    PHCEP_STROKE_SHEET: { snapshot: () => [{ key: 'age', value: '50' }] }
  });
  element('miniActor').value = '測試人員';
  element('miniBranch').value = '測試分院';
  element('miniSave').click();
  assert.equal(saves.length, 0);
  element('miniSynthetic').checked = true;
  element('miniSave').click();
  assert.match(element('miniMessage').textContent, /儲存未確認/);
  assert.equal(element('miniCase').disabled, true);
  assert.equal(element('miniBranch').disabled, true);
  element('miniBranch').value = 'changed';
  element('miniSave').click();
  assert.deepEqual(saves[0], saves[1]);
  assert.equal(saves[1].snapshot[0].value, '50');
  element('miniDiscard').click();
  assert.equal(element('miniCase').disabled, false);
});
