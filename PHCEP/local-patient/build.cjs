'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');

const origin = 'http://127.0.0.1:48321';

function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('Userscript source changed; review the local build.');
  return source.replace(before, after);
}

function build() {
  const vendor = fs.readFileSync(path.join(__dirname, '../nhi-cloud/vendor/NHI_High_Risk_Hyperlipidemia.user.js'));
  if (crypto.createHash('sha256').update(vendor).digest('hex') !==
      '88ed53c45596dcb80a3261f77eda1ded44d93314862e278412f10c5a691e0127')
    throw new Error('Review the changed high-risk userscript before building.');
  let high = vendor.toString('utf8').replace(/\r\n/g, '\n');
  high = replaceOnce(high, 'NHI High-Risk Hyperlipidemia Form Assistant',
    'NHI High-Risk Hyperlipidemia Local Assistant');
  high = replaceOnce(high, '// @connect      clinical-medicine.onrender.com', '// @connect      127.0.0.1');
  high = replaceOnce(high, "apiBaseUrl: 'https://clinical-medicine.onrender.com'", "apiBaseUrl: '" + origin + "'");
  const start = high.indexOf('  function buildApiUrl(path) {');
  const end = high.indexOf('  function requestHeaders()', start);
  if (start < 0 || end < 0) throw new Error('High-risk URL validation changed; review the local build.');
  high = high.slice(0, start) + `  function buildApiUrl(path) {
    return CONFIG.apiBaseUrl + path;
  }

` + high.slice(end);
  high = replaceOnce(high, "  const PANEL_ID = 'nhi-phcep-assistant-host';",
    `  const patientStorage = {
    value: null,
    getItem() { return this.value; },
    setItem(key, value) { this.value = value; },
    removeItem() { this.value = null; }
  };
  const PANEL_ID = 'nhi-phcep-local-assistant-host';`);
  high = high.replaceAll('sessionStorage.', 'patientStorage.');
  high = replaceOnce(high, "const TOKEN_KEY = 'nhi-phcep-render-clinician-token';",
    "const TOKEN_KEY = 'nhi-phcep-local-clinician-token';");
  high = replaceOnce(high, 'only to the configured Render gateway', 'only to the local bridge');
  high = replaceOnce(high, 'Render rejected clinician authorization.', 'The local bridge rejected clinician authorization.');
  high = replaceOnce(high, 'Could not reach Render. Check the hostname, @connect permission, and authorization.',
    'Could not reach the local bridge. Check that it is running and authorized.');
  high = replaceOnce(high, '        onload: function (response) {\n',
    `        onload: function (response) {
          if (response.finalUrl !== url) {
            reject(new Error('Unexpected response origin.'));
            return;
          }
`);
  let hah = fs.readFileSync(path.join(__dirname, '../nhi-sheet-script/HaH.user.js'), 'utf8').replace(/\r\n/g, '\n');
  hah = replaceOnce(hah, 'NHI 在宅急症 Sheet Assistant', 'NHI 在宅急症 Local Sheet Assistant');
  hah = replaceOnce(hah, '// @connect      clinical-medicine.onrender.com', '// @connect      127.0.0.1');
  hah = replaceOnce(hah, "const BASE = 'https://clinical-medicine.onrender.com';", "const BASE = '" + origin + "';");
  hah = replaceOnce(hah, "const TOKEN = 'hah-clinician-token';", "const TOKEN = 'hah-local-clinician-token';");
  for (const source of [high, hah]) {
    if (source.includes('clinical-medicine.onrender.com') || source.includes('sessionStorage.'))
      throw new Error('Remote origin or page storage remains in the local userscript.');
    new vm.Script(source);
  }
  const dest = path.join(__dirname, '.build');
  fs.mkdirSync(dest, { recursive: true });
  fs.writeFileSync(path.join(dest, 'HighRiskLocal.user.js'), high);
  fs.writeFileSync(path.join(dest, 'HaHLocal.user.js'), hah);
  return dest;
}

if (require.main === module) {
  try { console.log('Built local assistants in ' + build()); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { build };
