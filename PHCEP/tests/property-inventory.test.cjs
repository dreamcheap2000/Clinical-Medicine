const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('property inventory reports configuration and use cases without values or private dynamic keys', () => {
  const properties = {
    GATEWAY_SIGNING_SECRET: 'synthetic-secret-never-print',
    TRUSTED_EDITOR_EMAILS: 'synthetic-private-email@example.invalid',
    PHCEP_SUGGESTION_LIMIT: '',
    PHCEP_DRIVE_TARGET_PRIVATE_USER: 'synthetic-private-runtime-state',
    UNKNOWN_CONFIG: 'synthetic-unknown-value'
  };
  const logs = [];
  const context = vm.createContext({
    PropertiesService: {
      getScriptProperties: () => ({ getProperties: () => ({ ...properties }) })
    },
    console: { log: text => logs.push(text) }
  });
  const source = fs.readFileSync(path.join(__dirname, '../workflow/PropertyInventory.gs'), 'utf8');
  vm.runInContext(source, context);
  const report = context.printPropertyInventory();
  assert.ok(logs.length > 1, 'short per-property lines instead of one oversized JSON entry');
  assert.equal(report.properties.find(p => p.name === 'GATEWAY_SIGNING_SECRET').status, 'CONFIGURED');
  assert.equal(report.properties.find(p => p.name === 'PHCEP_SUGGESTION_LIMIT').status, 'EMPTY');
  assert.equal(report.properties.find(p => p.name === 'NHI_GATEWAY_SIGNING_SECRET').status, 'NOT_SET_IN_THIS_PROJECT');
  assert.equal(report.properties.find(p => p.name === 'SCREENSHOT_OWNER_EMAIL').status, 'NOT_SET_IN_THIS_PROJECT');
  assert.equal(report.properties.find(p => p.name === 'STROKE_SYNTHETIC_SPREADSHEET_ID').status,
    'NOT_SET_IN_THIS_PROJECT');
  assert.equal(report.properties.find(p => p.name === 'VITALS_RESPONSE_SHEET_ID').status,
    'NOT_SET_IN_THIS_PROJECT');
  assert.equal(report.properties.filter(p => p.name.startsWith('[UNRECOGNIZED_PROPERTY_')).length, 2);
  for (const value of Object.values(properties).filter(Boolean)) {
    assert.ok(!logs.join('\n').includes(value));
  }
  assert.ok(!logs.join('\n').includes('PHCEP_DRIVE_TARGET_PRIVATE_USER'));
  assert.match(report.properties.find(p => p.name === 'NHI_GATEWAY_SIGNING_SECRET').use,
    /PATIENT_APPS_SCRIPT_SIGNING_SECRET/);
  assert.match(report.renderNotice, /cannot read or verify Render/);
});

test('backup uses authenticated browser encryption and can recover exact property values', async () => {
  const { webcrypto } = require('node:crypto');
  const html = fs.readFileSync(path.join(__dirname, '../workflow/PropertyBackup.html'), 'utf8');
  const context = vm.createContext({
    crypto: webcrypto, TextEncoder, TextDecoder, Uint8Array, btoa, atob
  });
  vm.runInContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], context);
  const payload = {
    format: 'phcep-script-properties', version: 1,
    scriptProperties: { SECRET: 'synthetic-only-secret', MULTILINE: 'line1\nline2', EMPTY: '', TEXT: '測試' }
  };
  const password = 'synthetic-test-password-not-real';
  const encrypted = await context.encryptPropertyBackup(payload, password);
  assert.ok(!JSON.stringify(encrypted).includes(payload.scriptProperties.SECRET));
  assert.ok(!JSON.stringify(encrypted).includes(password));
  assert.deepEqual(JSON.parse(JSON.stringify(await context.decryptPropertyBackup(encrypted, password))), payload);
  const second = await context.encryptPropertyBackup(payload, password);
  assert.notEqual(encrypted.salt, second.salt);
  assert.notEqual(encrypted.iv, second.iv);
  await assert.rejects(context.decryptPropertyBackup(encrypted, 'wrong-password'), /Decryption failed/);
  const corrupted = { ...encrypted,
    ciphertext: (encrypted.ciphertext[0] === 'A' ? 'B' : 'A') + encrypted.ciphertext.slice(1) };
  await assert.rejects(context.decryptPropertyBackup(corrupted, password), /Decryption failed/);
  await assert.rejects(context.decryptPropertyBackup({ ...encrypted, iterations: 1 }, password), /Unsupported/);
});

test('backup server denies anonymous/non-owner access and writes only validated encrypted envelopes', () => {
  const properties = { API_SECRET: 'synthetic-do-not-log-or-save-plaintext' };
  let active = 'owner@example.invalid';
  let effective = active;
  const logs = [];
  const files = [];
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => properties[key] || null,
      getProperties: () => ({ ...properties }),
      setProperty: (key, value) => { properties[key] = value; }
    }) },
    Session: {
      getActiveUser: () => ({ getEmail: () => active }),
      getEffectiveUser: () => ({ getEmail: () => effective })
    },
    ScriptApp: { getScriptId: () => 'synthetic-script-id' },
    Utilities: { formatDate: () => '20261102-120000' },
    HtmlService: { createHtmlOutputFromFile: name => ({ setTitle: () => ({ name }) }) },
    MimeType: { PLAIN_TEXT: 'text/plain' },
    DriveApp: {
      Access: { PRIVATE: 'private' }, Permission: { NONE: 'none' },
      createFile(name, text) {
        const file = { name, text, access: null };
        files.push(file);
        return {
          setSharing: (access, permission) => { file.access = [access, permission]; },
          getUrl: () => 'https://drive.google.com/file/d/synthetic'
        };
      }
    },
    console: { log: value => logs.push(value) }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../workflow/PropertyBackup.gs'), 'utf8'), context);
  assert.throws(() => context.readPropertiesForEncryptedBackup(), /access denied/);
  context.setupPropertyBackupOwner();
  assert.equal(context.readPropertiesForEncryptedBackup().scriptProperties.API_SECRET, properties.API_SECRET);
  assert.equal(context.doGet().name, 'PropertyBackup');
  const envelope = {
    format: 'phcep-encrypted-property-backup', version: 1, cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256', iterations: 600000,
    salt: 'A'.repeat(22) + '==', iv: 'A'.repeat(16), ciphertext: 'B'.repeat(24)
  };
  context.saveEncryptedPropertyBackup(envelope);
  assert.deepEqual(files[0].access, ['private', 'none']);
  assert.ok(!files[0].text.includes(properties.API_SECRET));
  assert.throws(() => context.saveEncryptedPropertyBackup({ ...envelope, plaintext: 'disallowed' }), /Invalid encrypted/);
  active = '';
  assert.throws(() => context.readPropertiesForEncryptedBackup(), /access denied/);
  assert.throws(() => context.saveEncryptedPropertyBackup(envelope), /access denied/);
  assert.throws(() => context.doGet(), /access denied/);
  active = 'other@example.invalid';
  assert.throws(() => context.setupPropertyBackupOwner(), /owner account/);
  effective = active;
  assert.throws(() => context.setupPropertyBackupOwner(), /different backup owner/);
  assert.equal(files.length, 1);
  assert.ok(!logs.join('\n').includes(properties.API_SECRET));
});
