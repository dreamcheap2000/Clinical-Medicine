'use strict';
const { configuredUrl } = require('../server.cjs');
const { validSecret } = require('../config-secrets.cjs');

function validate(env = process.env) {
  const mode = env.PHCEP_BACKEND_MODE;
  let patientValid = null;
  const results = [
    ['LINE_CHANNEL_SECRET', validSecret(env.LINE_CHANNEL_SECRET),
      'required non-placeholder value without whitespace'],
    ['GATEWAY_SIGNING_SECRET', validSecret(env.GATEWAY_SIGNING_SECRET, 32) &&
      env.GATEWAY_SIGNING_SECRET !== env.LINE_CHANNEL_SECRET,
    'at least 32 characters, non-placeholder, no whitespace and distinct from LINE_CHANNEL_SECRET'],
    ['PHCEP_BACKEND_MODE', ['APPS_SCRIPT', 'SPRING_BOOT'].includes(mode),
      'explicitly set APPS_SCRIPT or SPRING_BOOT']
  ];
  if (['APPS_SCRIPT', 'SPRING_BOOT'].includes(mode)) {
    const name = mode === 'APPS_SCRIPT' ? 'PHCEP_APPS_SCRIPT_URL' : 'PHCEP_SPRING_BOOT_URL';
    let valid = false;
    try {
      const value = env[name];
      if (typeof value === 'string' && value === value.trim()) {
        configuredUrl(value, mode);
        valid = mode !== 'APPS_SCRIPT' ||
          /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(value);
      }
    } catch { /* Report only the variable name and static guidance. */ }
    results.push([name, valid, mode === 'APPS_SCRIPT'
      ? 'expected https://script.google.com/macros/s/<id>/exec'
      : 'expected HTTPS URL ending in /internal/events; no credentials, query, or fragment']);
  }
  if (env.PATIENT_API_ENABLED) {
    results.push(['PATIENT_API_ENABLED', ['true', 'false'].includes(env.PATIENT_API_ENABLED),
      'true or false; default disabled']);
    if (env.PATIENT_API_ENABLED === 'true') {
      try {
        require('../patient-api.cjs').configuration(env);
        patientValid = true;
      } catch { /* Only static guidance is reported, never credentials. */ }
      if (patientValid === null) patientValid = false;
      results.push(['PATIENT_API_CONFIGURATION', patientValid,
        'configure a separate clinician token and the selected patient backend variables']);
    }
  }
  if (env.HAH_API_ENABLED) {
    const explicit = ['true', 'false'].includes(env.HAH_API_ENABLED);
    results.push(['HAH_API_ENABLED', explicit, 'true or false; default disabled']);
    if (env.HAH_API_ENABLED === 'true') {
      results.push(['HAH_API_CONFIGURATION',
        patientValid === true && env.PATIENT_BACKEND === 'APPS_SCRIPT',
        'requires PATIENT_API_ENABLED=true and PATIENT_BACKEND=APPS_SCRIPT']);
    }
  }
  return results;
}

if (require.main === module) {
  if (process.argv.slice(2).some(arg => arg !== '--check')) {
    console.error('Usage: node scripts/validate-config.cjs [--check]');
    process.exitCode = 1;
  } else {
    const results = validate();
    for (const [name, ok, guidance] of results)
      console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: ${guidance}`}`);
    process.exitCode = results.every(([, ok]) => ok) ? 0 : 1;
  }
}

module.exports = { validate };
