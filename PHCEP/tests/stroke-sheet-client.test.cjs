const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const client = require('../Flowchart/stroke-sheet-client.js');

function field({ id = '', value = '', type = 'text', checked = false, attrs = {} }) {
  return {
    id, value, type, checked,
    hasAttribute: key => Object.hasOwn(attrs, key),
    getAttribute: key => attrs[key] || null
  };
}
test('snapshot preserves inputs, defaults, and unchecked state without duplicate hover controls', () => {
  const doc = { querySelectorAll: () => [
    field({ id: 'age', value: '64' }), field({ id: 'lvo', value: 'unknown' }),
    field({ id: 'recentXa', type: 'checkbox', checked: false }),
    field({ type: 'checkbox', checked: true, attrs: { 'data-chads': 'chads-h' } }),
    field({ type: 'select-one', attrs: { 'data-nihss-hover': 'nihss1' } }),
    field({ id: 'ichScore', type: 'hidden', value: '0' })
  ] };
  assert.deepEqual(client.snapshot(doc), [
    { key: 'age', value: '64' }, { key: 'lvo', value: 'unknown' },
    { key: 'recentXa', value: 'unchecked' }, { key: 'chads-h', value: 'checked' }
  ]);
  assert.throws(() => client.snapshot({ querySelectorAll: () => [field({})] }), /未識別/);
  assert.throws(() => client.snapshot({ querySelectorAll: () => [field({ id: 'a' }), field({ id: 'a' })] }), /重複/);
});

test('guide and test settings are excluded from clinical snapshots', () => {
  let selector;
  client.snapshot({ querySelectorAll: value => {
    selector = value;
    return [field({ id: 'age', value: '64' })];
  } });
  assert.ok(selector.split(', ').every(part => part.includes(':not([data-tab-panel="guide"])')));
  const html = fs.readFileSync(path.join(__dirname, '..', 'Flowchart', 'Acute stroke triage.html'), 'utf8');
  assert.match(html, /data-tab-target="guide"/);
  assert.ok(html.indexOf('id="panel-guide"') < html.indexOf('id="strokeSheetPrototype"'));
  assert.match(html, /<summary>進階：試算表測試<\/summary>/);
  assert.match(html, /id="strokeSynthetic"/);
});

test('API uses Google executable endpoint and surfaces failed or uncertain responses', async () => {
  let call;
  const fetch = async (url, options) => {
    call = { url, options };
    return { ok: true, json: async () => ({ done: true, response: { result: { version: 1 } } }) };
  };
  assert.deepEqual(await client.run(fetch, 'token', 'deployment_123456789012345', 'strokeApiSave', [{ value: 1 }]), { version: 1 });
  assert.match(call.url, /^https:\/\/script\.googleapis\.com\//);
  assert.equal(call.options.redirect, 'error');
  assert.deepEqual(JSON.parse(call.options.body), { function: 'strokeApiSave', parameters: [{ value: 1 }] });
  await assert.rejects(client.run(fetch, 'token', 'invalid', 'strokeApiSave', []), /部署 ID/);
  await assert.rejects(client.run(async () => ({ ok: false, status: 403, json: async () => ({}) }), 't', 'deployment_123456789012345', 'strokeApiList', []), /403/);
  await assert.rejects(client.run(async () => ({ ok: true, json: async () => ({ done: false }) }), 't', 'deployment_123456789012345', 'strokeApiSave', []), /未確認/);
  await assert.rejects(client.run(async () => ({ ok: true, json: async () => ({ error: { details: [{ errorMessage: '版本已變更' }] } }) }), 't', 'deployment_123456789012345', 'strokeApiSave', []), /版本已變更/);
});
