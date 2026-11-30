'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const portal = require('../portal/portal.js');

const root = path.join(__dirname, '..');
const registry = JSON.parse(fs.readFileSync(
  path.join(root, 'data', 'portal_modules.json'), 'utf8'));

test('portal registry contains all four personas and keeps role preview non-authoritative', () => {
  portal.validateRegistry(registry);
  assert.deepEqual(registry.roles.map(role => role.id).sort(),
    ['carer', 'family', 'hcp', 'patient']);
  assert.match(registry.securityNotice, /role preview|role.*does not authenticate/i);
  for (const role of ['hcp', 'patient', 'family', 'carer']) {
    const preview = portal.permissionPreview(registry, role);
    assert.ok(preview.capabilities.length >= 4);
    assert.notEqual(preview.label, '');
  }
  assert.equal(portal.launchAllowed(registry, 'patient', 'education', 'lineSheet'), false);
  assert.equal(portal.modulesForRole(registry, 'patient')
    .some(module => module.id === 'line-oa'), true);
  assert.equal(portal.launchAllowed(registry, 'hcp', 'line-workspace', 'lineSheet'), true);
  assert.equal(portal.launchAllowed(registry, 'hcp', 'screenshot-line', 'screenshotApp'), true);
  assert.throws(() => portal.modulesForRole(registry, 'administrator'));
});

test('HCP receives operational modules while patient, family and carer do not receive staff-only tools', () => {
  const hcp = portal.modulesForRole(registry, 'hcp').map(module => module.id);
  const patient = portal.modulesForRole(registry, 'patient').map(module => module.id);
  const family = portal.modulesForRole(registry, 'family').map(module => module.id);
  const carer = portal.modulesForRole(registry, 'carer').map(module => module.id);
  assert.ok(hcp.includes('screenshot-line'));
  assert.ok(hcp.includes('acute-stroke'));
  assert.ok(hcp.includes('interoperability'));
  for (const modules of [patient, family, carer]) {
    assert.ok(!modules.includes('screenshot-line'));
    assert.ok(!modules.includes('line-workspace'));
    assert.ok(!modules.includes('acute-stroke'));
    assert.ok(modules.includes('community'));
    assert.ok(modules.includes('telemedicine'));
  }
  assert.ok(!patient.includes('edge-ai'));
  assert.ok(carer.includes('edge-ai'));
});

test('portal accepts only approved Google launcher URL shapes and strips invalid local URLs', () => {
  assert.equal(portal.validatePublicUrl('https://lin.ee/UMzVQIl'), true);
  assert.equal(portal.validatePublicUrl('https://line.me/R/ti/p/@phcep'), true);
  assert.equal(portal.validatePublicUrl('https://evil.example/UMzVQIl'), false);
  assert.equal(portal.validatePublicUrl('https://lin.ee/UMzVQIl?token=secret'), false);
  assert.equal(portal.validateLaunchUrl('lineSheet',
    'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit'), true);
  assert.equal(portal.validateLaunchUrl('lineSheet',
    'https://evil.example/spreadsheets/d/synthetic-id-123456789/edit'), false);
  assert.equal(portal.validateLaunchUrl('lineSheet',
    'javascript:alert(1)'), false);
  assert.equal(portal.validateLaunchUrl('lineSheet',
    'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit?access_token=secret'), false);
  assert.equal(portal.validateLaunchUrl('lineSheet',
    'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit?usp=sharing#gid=123'), true);
  assert.equal(portal.validateLaunchUrl('lineSheet',
    'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit?gid=0#gid=0'), true);
  assert.equal(portal.validateLaunchUrl('screenshotApp',
    'https://script.google.com/macros/s/DEPLOYMENT_ID/exec'), true);
  assert.equal(portal.validateLaunchUrl('screenshotApp',
    'https://script.google.com/macros/s/DEPLOYMENT_ID/dev'), false);
  assert.equal(portal.validateLaunchUrl('screenshotApp',
    ' https://script.google.com/macros/s/DEPLOYMENT_ID/exec '), false);
  assert.equal(portal.validateLaunchUrl('screenshotApp',
    'https://script.google.com/macros/s/DEPLOYMENT_ID/exec#token=secret'), false);
  assert.deepEqual(portal.safeLaunches({
    lineSheet: 'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit',
    screenshotApp: 'https://evil.example/macros/s/X/exec'
  }), {
    lineSheet: 'https://docs.google.com/spreadsheets/d/synthetic-id-123456789/edit'
  });
});

test('registry forbids unsupported actions and future modules never claim a public live endpoint', () => {
  const invalid = structuredClone(registry);
  invalid.modules[0].action.type = 'patient-post';
  assert.throws(() => portal.validateRegistry(invalid), /Unsupported action/);
  for (const module of registry.modules) {
    if (module.stage === 'planned' || module.stage === 'research-only') {
      assert.equal(module.action, undefined);
      assert.equal(module.launches, undefined);
    }
  }
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(index, /id="tab-portal" class="tab-content active"/);
  assert.match(index, /portal\/portal\.js/);
  assert.match(index, /does not authenticate|role preview|Role preview ≠ authentication|公開頁不驗證/i);
  assert.match(index, /data-line-oa-link href="https:\/\/lin\.ee\/UMzVQIl"/);
  assert.match(index, /id="professional-nav"[^>]*hidden/);
  assert.match(index, /id="portal-professional-panel"/);
  assert.doesNotMatch(index, /id="portal-professional-panel"[^>]*open/);
  const portalHtml = index.slice(index.indexOf('id="tab-portal"'), index.indexOf('<!-- CM Tab -->'));
  assert.doesNotMatch(portalHtml, /<input\b|<textarea\b/);
  const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.match(app, /initPortal/);
  assert.match(app, /validateLaunchUrl/);
  assert.match(app, /portalShowProfessional/);
  assert.match(app, /validatePublicUrl/);
});

test('the public landing page keeps guidance in its own tab', () => {
  const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const landing = index.slice(index.indexOf('id="tab-portal"'), index.indexOf('id="tab-guide"'));
  assert.match(index, /data-tab="guide"/);
  assert.match(index, /id="tab-guide" class="tab-content"/);
  assert.doesNotMatch(landing, /Render|Apps Script|webhook|portal-flow-panel/);
});
