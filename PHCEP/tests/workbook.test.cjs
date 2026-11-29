'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const repository = path.join(root, '..');
const workbookPath = path.join(root, 'WORKBOOK.md');
const workbook = fs.readFileSync(workbookPath, 'utf8');

function read(...parts) {
  return fs.readFileSync(path.join(...parts), 'utf8');
}

function collect(text, pattern) {
  const values = new Set();
  for (const match of text.matchAll(pattern)) values.add(match[1]);
  return values;
}

test('workbook inventories current runtime and Apps Script property names', () => {
  const names = new Set();
  const envExamples = [
    path.join(root, 'gateway', '.env.example'),
    path.join(root, 'nhi-cloud', '.env.example'),
    path.join(root, 'spring-boot', '.env.example')
  ];
  envExamples.forEach(file => collect(read(file), /^([A-Z][A-Z0-9_]*)=/gm)
    .forEach(name => names.add(name)));

  [
    path.join(root, 'gateway', 'server.cjs'),
    path.join(root, 'gateway', 'patient-api.cjs'),
    path.join(root, 'local-patient', 'server.cjs'),
    path.join(root, 'nhi-cloud', 'core.cjs'),
    path.join(root, 'workflow', 'monitor.cjs')
  ].forEach(file => collect(read(file), /\benv\.([A-Z][A-Z0-9_]*)/g)
    .forEach(name => names.add(name)));

  const inventory = read(path.join(root, 'workflow', 'PropertyInventory.gs'));
  collect(inventory, /^\s+([A-Z][A-Z0-9_]*):/gm).forEach(name => names.add(name));

  [
    'CDR_FORM_ID', 'CDR_FORM_URL', 'CDR_LINE_ITEM_ID', 'CDR_TOKEN_ITEM_ID',
    'CDR_RESPONSE_SHEET_ID', 'CDR_PROVISION_STAGE', 'CDR_PROVISION_STEP',
    'CDR_RAW_RESPONSE_BACKUP_ID', 'CDR_RAW_RESPONSES_DISABLED',
    'VITALS_FORM_ID', 'VITALS_FORM_URL', 'VITALS_LINE_ITEM_ID', 'VITALS_TOKEN_ITEM_ID',
    'VITALS_RESPONSE_SHEET_ID', 'VITALS_PROVISION_STAGE', 'VITALS_PROVISION_STEP',
    'VITALS_RAW_RESPONSE_BACKUP_ID', 'VITALS_RAW_RESPONSES_DISABLED',
    'GOOGLE_FORM_URL', 'GOOGLE_FORM_BASE_URL', 'PHCEP_DRIVE_TARGET_<digest>'
  ].forEach(name => names.add(name));

  [
    path.join(repository, '.github', 'workflows', 'phcep-code-deploy.yml'),
    path.join(repository, '.github', 'workflows', 'phcep-manual-layout.yml'),
    path.join(repository, '.github', 'workflows', 'phcep-monitor.yml')
  ].forEach(file => {
    collect(read(file), /\b(?:secrets|vars)\.([A-Z][A-Z0-9_]*)/g)
      .forEach(name => names.add(name));
  });

  const missing = [...names].filter(name => !workbook.includes('`' + name + '`'));
  assert.deepEqual(missing, [], 'Missing workbook names: ' + missing.join(', '));
});

test('workbook links resolve and required operator sections remain present', () => {
  const links = [...workbook.matchAll(/\]\(([^)]+)\)/g)]
    .map(match => match[1])
    .filter(link => !/^[a-z]+:/i.test(link) && !link.startsWith('#'));
  const missing = links.filter(link => !fs.existsSync(path.resolve(root, link.split('#')[0])));
  assert.deepEqual(missing, []);
  for (const heading of [
    'Clinician quick start', 'Secrets and properties inventory',
    'Render PHCEP gateway environment', 'Spring Boot bridge rollout',
    'TW Core FHIR / HL7 normalization rollout',
    'Monitoring and troubleshooting', 'Secret rotation and recovery',
    'Release acceptance and rollback checklist'
  ]) assert.match(workbook, new RegExp(heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});
