'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const account = require('../portal/account.js');

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => data };
}

test('account settings load from private app data and reject duplicate files', async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    return response(calls.length === 1 ? { files: [{ id: 'file-id' }] } :
      { version: 1, launches: { screenshotApp: 'https://script.google.com/macros/s/test/exec' } });
  };
  assert.equal((await account.read(fetch, 'token')).version, 1);
  assert.match(calls[0].url, /spaces=appDataFolder/);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer token');
  assert.match(calls[1].url, /file-id\?alt=media$/);
  assert.equal(await account.read(async () => response({ files: [] }), 'token'), null);
  await assert.rejects(account.read(async () => response({ files: [{ id: 'a' }, { id: 'b' }] }), 'token'), /不唯一/);
  await assert.rejects(account.read(async () => response({}, 403), 'token'), /403/);
});

test('account settings create and update private app-data files', async () => {
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, options });
    return response(calls.length === 1 ? { files: [] } : { id: 'created' });
  };
  await account.write(fetch, 'token', { version: 1, launches: {} });
  assert.equal(calls[1].options.method, 'POST');
  assert.match(calls[1].options.body, /"parents":\["appDataFolder"\]/);
  const update = [];
  await account.write(async (url, options) => {
    update.push({ url, options });
    return response(update.length === 1 ? { files: [{ id: 'existing' }] } : { id: 'existing' });
  }, 'token', { version: 1, launches: {} });
  assert.equal(update[1].options.method, 'PATCH');
  assert.match(update[1].url, /existing\?uploadType=media$/);
});

test('LINE link resolves the named tab rather than trusting its original gid', async () => {
  const url = 'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit?gid=0#gid=0';
  let called;
  const fetch = async (target, options) => {
    called = { target, options };
    return response({ sheets: [{ properties: { title: '總覽', sheetId: 0 } },
      { properties: { title: 'LINE對話', sheetId: 12345 } }] });
  };
  assert.equal(await account.resolveLineSheet(fetch, 'token', url),
    'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit#gid=12345');
  assert.match(called.target, /fields=sheets\(properties\(sheetId,title\)\)/);
  await assert.rejects(account.resolveLineSheet(async () => response({ sheets: [] }), 'token', url), /找不到/);
  await assert.rejects(account.resolveLineSheet(async () => response({}, 403), 'token', url), /403/);
});
