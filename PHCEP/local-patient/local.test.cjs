'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const { build } = require('./build.cjs');
const { HOST, PORT, localConfiguration, localServer } = require('./server.cjs');

const token = 'synthetic-only-local-token-for-tests';
const env = {
  LOCAL_PATIENT_ENABLED: 'true', PATIENT_BACKEND: 'APPS_SCRIPT', PATIENT_API_TOKEN: token,
  PHCEP_PATIENT_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/synthetic/exec',
  PATIENT_APPS_SCRIPT_SIGNING_SECRET: 'synthetic-only-signing-secret-for-tests'
};

test('local bridge starts only with explicit enablement and the locked Apps Script backend', () => {
  assert.throws(() => localConfiguration({ ...env, LOCAL_PATIENT_ENABLED: 'false' }), /LOCAL_PATIENT_ENABLED/);
  assert.throws(() => localConfiguration({ ...env, PATIENT_BACKEND: 'GOOGLE_SHEETS' }), /APPS_SCRIPT/);
  assert.throws(() => localConfiguration({ ...env, LOCAL_HAH_ENABLED: 'yes' }), /LOCAL_HAH_ENABLED/);
  assert.equal(localConfiguration(env).hahEnabled, false);
  assert.equal(localConfiguration({ ...env, LOCAL_HAH_ENABLED: 'true' }).hahEnabled, true);
});

test('local HTTP listener rejects DNS-rebinding hosts and enforces authentication', async t => {
  let calls = 0;
  const server = localServer(localConfiguration(env), {
    pending: async () => { calls++; return { success: true, patient: null }; }
  }).listen(0, HOST);
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = headers => new Promise((resolve, reject) => {
    http.get({ hostname: HOST, port: server.address().port, path: '/api/pending', headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers,
        body: JSON.parse(Buffer.concat(chunks).toString()) }));
    }).on('error', reject);
  });
  assert.equal((await request({ Host: 'attacker.example' })).status, 400);
  assert.equal((await request({ Host: HOST + ':' + PORT })).status, 401);
  assert.equal(calls, 0);
  const response = await request({ Host: HOST + ':' + PORT, Authorization: 'Bearer ' + token });
  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], 'no-store');
  assert.deepEqual(response.body, { success: true, patient: null });
  assert.equal(calls, 1);
});

test('generated assistants send requests only to loopback and reject redirects', async () => {
  const dir = build();
  const high = fs.readFileSync(path.join(dir, 'HighRiskLocal.user.js'), 'utf8');
  const hah = fs.readFileSync(path.join(dir, 'HaHLocal.user.js'), 'utf8');
  assert.doesNotMatch(high + hah, /clinical-medicine\.onrender\.com|sessionStorage\./);
  let options;
  const context = vm.createContext({
    URL, GM_getValue: () => token,
    GM_xmlhttpRequest: request => { options = request; },
    module: { exports: {} }
  });
  const instrumented = high.replace('  createPanel();',
    '  globalThis.testRequest = requestJson;');
  assert.notEqual(instrumented, high);
  vm.runInContext(instrumented, context);
  const promise = context.testRequest('GET', '/api/pending');
  assert.equal(options.url, 'http://127.0.0.1:48321/api/pending');
  assert.equal(options.redirect, 'error');
  assert.equal(options.anonymous, true);
  options.onload({ finalUrl: 'https://other.invalid/', status: 200, responseText: '{}' });
  await assert.rejects(promise, /Unexpected response origin/);
  assert.match(hah, /const BASE = 'http:\/\/127\.0\.0\.1:48321'/);
  assert.match(hah, /redirect: 'error'/);
});
