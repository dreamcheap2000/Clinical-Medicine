'use strict';
const fs = require('node:fs');
const path = require('node:path');

const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
function replaceOnce(source, before, after) {
  if (source.split(before).length !== 2) throw new Error('Mini-app source changed; review its build: ' + before.slice(0, 80));
  return source.replace(before, () => after);
}
function inline(source) {
  if (/<\/script/i.test(source)) throw new Error('Script contains an HTML closing tag; cannot safely inline.');
  return '<script>\n' + source + '\n</script>';
}
function buildFiles() {
  let code = read('Code.gs');
  code = replaceOnce(code, ".addItem('開啟測試面板', 'strokeOpen').addToUi();",
    ".addItem('開啟中風分流測試', 'strokeOpenMini')\n    .addItem('開啟測試面板', 'strokeOpen').addToUi();");
  code = replaceOnce(code, 'var sheet = SpreadsheetApp.openById(id).getSheetByName(STROKE_LOG);',
    "var ss = SpreadsheetApp.getActiveSpreadsheet();\n  if (!ss || ss.getId() !== id) throw new Error('目前試算表與設定不符。');\n  var sheet = ss.getSheetByName(STROKE_LOG);");
  code += "\nfunction strokeOpenMini() {\n  strokeSheet_();\n  var html = HtmlService.createHtmlOutputFromFile('StrokeMini').setWidth(1200).setHeight(800);\n  SpreadsheetApp.getUi().showModalDialog(html, '中風分流：僅限合成測試');\n}\n";
  let html = read('../Flowchart/Acute stroke triage.html');
  const start = html.indexOf('  <section class="card" id="strokeSheetPrototype">');
  const end = html.indexOf('  <button id="copyBtn"', start);
  if (start < 0 || end < 0 || html.indexOf('  <section class="card" id="strokeSheetPrototype">', start + 1) !== -1) {
    throw new Error('Cannot locate the standalone OAuth panel in the stroke page.');
  }
  html = html.slice(0, start) + read('MiniControls.html') + html.slice(end);
  html = replaceOnce(html, 'mode: standalone-non-phi', 'mode: synthetic-sheet-prototype');
  html = replaceOnce(html, '預設僅在目前瀏覽器中計算；另有明確啟用、僅限合成資料的獨立測試 Sheet 功能。',
    '此視窗可將合成測試表單儲存到目前獨立測試 Sheet；不可輸入真實病患資料。');
  html = replaceOnce(html, '<script src="./stroke-coordination.js"></script>', inline(read('../Flowchart/stroke-coordination.js')));
  html = replaceOnce(html, '<script src="./stroke-sheet-client.js"></script>',
    inline(read('../Flowchart/stroke-sheet-client.js')) + '\n' + inline(read('MiniClient.js')));
  const manifest = JSON.stringify({
    timeZone: 'Asia/Taipei', dependencies: {}, exceptionLogging: 'STACKDRIVER', runtimeVersion: 'V8',
    oauthScopes: ['https://www.googleapis.com/auth/spreadsheets.currentonly', 'https://www.googleapis.com/auth/script.container.ui']
  }, null, 2) + '\n';
  return { 'Code.gs': code, 'Panel.html': read('Panel.html'), 'StrokeMini.html': html, 'appsscript.json': manifest };
}
function build() {
  const files = buildFiles();
  const dest = path.join(__dirname, '.build-mini');
  fs.mkdirSync(dest, { recursive: true });
  if (fs.readdirSync(dest).some(name => !Object.hasOwn(files, name))) {
    throw new Error('Mini-app build directory contains unrelated files; refusing to overwrite.');
  }
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dest, name), content);
  return dest;
}
if (require.main === module) {
  try { console.log('Built synthetic mini-app: ' + build()); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { buildFiles, build };
