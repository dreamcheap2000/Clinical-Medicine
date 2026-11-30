const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');

const source = fs.readFileSync(path.join(__dirname, '../stroke-sheet/Code.gs'), 'utf8');

function harness(serverSource = source) {
  const sheets = new Map();
  let locked = false;
  function makeSheet(name) {
    const cells = [];
    return {
      cells,
      getLastRow() { return cells.length; },
      setFrozenRows() {},
      getRange(row, column, rows = 1) {
        assert.equal(column, 1);
        return {
          getValue: () => cells[row - 1] || '',
          getValues: () => Array.from({ length: rows }, (_, i) => [cells[row - 1 + i] || '']),
          setValue(value) { assert.ok(locked); cells[row - 1] = value; }
        };
      }
    };
  }
  sheets.set('Sheet1', makeSheet('Sheet1'));
  const ss = {
    getId: () => 'synthetic-sheet-id',
    getSheetByName: name => sheets.get(name) || null,
    getSheets: () => [...sheets.values()],
    insertSheet(name) { const sheet = makeSheet(name); sheets.set(name, sheet); return sheet; }
  };
  const ui = {
    Button: { OK: 'ok' }, ButtonSet: { OK_CANCEL: 'ok-cancel' },
    prompt: () => ({ getSelectedButton: () => 'ok', getResponseText: () => 'SYNTHETIC' }),
    alert() {}
  };
  const properties = new Map();
  const ctx = vm.createContext({
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss, getUi: () => ui, flush() {},
      openById: id => { assert.equal(id, 'synthetic-sheet-id'); return ss; }
    },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => properties.get(key) || null,
      setProperty: (key, value) => properties.set(key, value)
    }) },
    LockService: { getScriptLock: () => ({
      waitLock() { assert.equal(locked, false); locked = true; },
      releaseLock() { assert.equal(locked, true); locked = false; }
    }) },
    Utilities: { getUuid: () => crypto.randomUUID() }
  });
  vm.runInContext(serverSource, ctx);
  return { ctx, sheets, ui };
}
const request = overrides => ({
  requestId: crypto.randomUUID(), caseId: '', expectedVersion: 0, type: 'create',
  actor: '測試人員', branch: '測試分院', source: '合成範例',
  observedAt: '2026-01-01T10:00:00.000Z', finding: 'unknown',
  text: '合成測試摘要', ...overrides
});
const send = (ctx, caseEvent, type, extra = {}) => ctx.strokeSave(request({
  caseId: caseEvent.caseId, expectedVersion: caseEvent.version, type, ...extra
}));

test('setup requires confirmation and an empty separate spreadsheet', () => {
  const { ctx, sheets, ui } = harness();
  ui.prompt = () => ({ getSelectedButton: () => 'ok', getResponseText: () => 'no' });
  ctx.strokeSetup();
  assert.equal(sheets.size, 1);
  ui.prompt = () => ({ getSelectedButton: () => 'ok', getResponseText: () => 'SYNTHETIC' });
  sheets.get('Sheet1').cells.push('existing content');
  assert.throws(() => ctx.strokeSetup(), /全新測試/);
  assert.equal(sheets.size, 1);
  sheets.get('Sheet1').cells.length = 0;
  ctx.strokeSetup();
  assert.throws(() => ctx.strokeSetup(), /已有測試試算表設定/);
});

test('reviewed events are versioned, retryable, and keep unknown separate from no', () => {
  const { ctx, sheets } = harness();
  ctx.strokeSetup();
  const first = request({});
  const created = ctx.strokeSave(first);
  assert.equal(created.status, 'DRAFT');
  assert.equal(created.input.finding, 'unknown');
  assert.equal(ctx.strokeSave(first).caseId, created.caseId);
  assert.equal(sheets.get('StrokePrototypeEvents').cells.length, 2);
  assert.throws(() => ctx.strokeSave({ ...first, text: 'different' }), /不同內容/);
  const note = send(ctx, created, 'note', { finding: 'no', text: '=SYNTHETIC' });
  assert.equal(note.input.finding, 'no');
  assert.ok(sheets.get('StrokePrototypeEvents').cells[2].startsWith('{'));
  assert.throws(() => send(ctx, created, 'note'), /版本已變更/);
  const corrected = send(ctx, note, 'correction', { text: '更正版本 2 的合成資料' });
  const list = ctx.strokeList();
  assert.equal(list[0].version, 3);
  assert.equal(list[0].events[1].input.text, '=SYNTHETIC');
  assert.equal(corrected.status, 'DRAFT');
});

test('acknowledgment is distinct from acceptance and transitions are enforced', () => {
  const { ctx } = harness();
  ctx.strokeSetup();
  const created = ctx.strokeSave(request({}));
  assert.throws(() => send(ctx, created, 'accept'), /不允許/);
  const requested = send(ctx, created, 'request');
  assert.throws(() => send(ctx, requested, 'depart'), /不允許/);
  const acknowledged = send(ctx, requested, 'acknowledge');
  assert.equal(acknowledged.status, 'ACKNOWLEDGED');
  const accepted = send(ctx, acknowledged, 'accept');
  const departed = send(ctx, accepted, 'depart');
  const arrived = send(ctx, departed, 'arrive');
  assert.equal(arrived.status, 'ARRIVED');
  assert.throws(() => send(ctx, arrived, 'cancel'), /不允許/);
  const other = ctx.strokeSave(request({}));
  const rejected = send(ctx, send(ctx, other, 'request'), 'reject');
  const retried = send(ctx, rejected, 'request');
  assert.equal(send(ctx, retried, 'cancel').status, 'CANCELLED');
});

test('invalid inputs and damaged histories fail explicitly', () => {
  const { ctx, sheets } = harness();
  assert.throws(() => ctx.strokeList(), /初始化/);
  ctx.strokeSetup();
  for (const patch of [
    { finding: '' }, { finding: 'false' }, { text: '' },
    { observedAt: '2026-02-30T10:00:00.000Z' }, { requestId: 'bad' },
    { expectedVersion: -1 }, { extra: 'unexpected' }
  ]) assert.throws(() => ctx.strokeSave(request(patch)));
  const created = ctx.strokeSave(request({}));
  const second = send(ctx, created, 'note');
  const sheet = sheets.get('StrokePrototypeEvents');
  const tampered = JSON.parse(sheet.cells[2]);
  tampered.version = second.version + 1;
  sheet.cells[2] = JSON.stringify(tampered);
  assert.throws(() => ctx.strokeList(), /版本不連續/);
});

test('OAuth API snapshots share version and retry protections with the sidebar', () => {
  const { ctx } = harness();
  ctx.strokeSetup();
  const input = request({ snapshot: [
    { key: 'age', value: '55' }, { key: 'lvo', value: 'unknown' },
    { key: 'contra-bp', value: 'unchecked' }
  ] });
  const created = ctx.strokeApiSave(input);
  assert.equal(created.input.snapshot[2].value, 'unchecked');
  assert.equal(ctx.strokeApiSave(input).caseId, created.caseId);
  const list = ctx.strokeApiList();
  assert.equal(list[0].version, 1);
  assert.equal(list[0].events, undefined);
  const next = request({ caseId: created.caseId, expectedVersion: 1, type: 'note', snapshot: [{ key: 'age', value: '56' }] });
  ctx.strokeApiSave(next);
  assert.throws(() => ctx.strokeApiSave({ ...next, requestId: crypto.randomUUID() }), /版本已變更/);
  assert.throws(() => ctx.strokeApiSave(request({})), /缺少表單快照/);
  assert.throws(() => ctx.strokeApiSave(request({ snapshot: [{ key: 'age', value: '1' }, { key: 'age', value: '2' }] })), /重複/);
  assert.throws(() => ctx.strokeApiSave(request({ snapshot: [{ key: 'age', value: 'x'.repeat(501) }] })), /長度/);
});

test('mini-app backend saves through the same Sheet without openById', () => {
  const { buildFiles } = require('../stroke-sheet/build-mini.cjs');
  const files = buildFiles();
  const { ctx } = harness(files['Code.gs']);
  ctx.SpreadsheetApp.openById = () => { throw new Error('must not open other spreadsheets'); };
  ctx.strokeSetup();
  const created = ctx.strokeApiSave(request({ snapshot: [{ key: 'age', value: '60' }] }));
  assert.equal(ctx.strokeApiList()[0].caseId, created.caseId);
  ctx.SpreadsheetApp.getActiveSpreadsheet = () => ({ getId: () => 'different-sheet' });
  assert.throws(() => ctx.strokeApiList(), /目前試算表與設定不符/);
});

test('panel requires review and retries the same request after an uncertain failure', () => {
  const html = fs.readFileSync(path.join(__dirname, '../stroke-sheet/Panel.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const elements = {};
  function element(id) {
    if (!elements[id]) elements[id] = {
      value: '', textContent: '', hidden: false, disabled: false, handlers: {}, options: [],
      addEventListener(type, handler) { this.handlers[type] = handler; },
      replaceChildren(...options) { this.options = options; this.value = options[0].value; },
      add(option) { this.options.push(option); },
      click() { this.handlers.click(); }
    };
    return elements[id];
  }
  const calls = [];
  let success;
  let failure;
  const runner = {
    withSuccessHandler(fn) { success = fn; return this; },
    withFailureHandler(fn) { failure = fn; return this; },
    strokeList() { success([]); },
    strokeSave(input) { calls.push(JSON.parse(JSON.stringify(input))); failure({ message: 'timeout' }); }
  };
  vm.runInNewContext(script, {
    document: { getElementById: element }, google: { script: { run: runner } },
    Option: function (label, value) { this.label = label; this.value = value; },
    crypto: { randomUUID: () => 'aaaaaaa1-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }
  });
  element('type').value = 'create';
  element('actor').value = '測試人員';
  element('branch').value = '測試分院';
  element('source').value = '測試';
  element('observedAt').value = '2026-01-01T10:00';
  element('finding').value = 'unknown';
  element('text').value = '合成摘要';
  element('save').click();
  assert.equal(calls.length, 0);
  element('review').click();
  assert.match(element('preview').textContent, /合成摘要/);
  element('save').click();
  assert.match(element('message').textContent, /儲存未確認/);
  element('text').value = 'changed after review';
  element('save').click();
  assert.deepEqual(calls[0], calls[1]);
  assert.equal(calls[1].text, '合成摘要');
});
