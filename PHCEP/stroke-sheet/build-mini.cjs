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
  const panel = '    <section id="strokeSheetPrototype">\n';
  const panelEnd = '    </section>\n';
  const start = html.indexOf(panel);
  const end = html.indexOf(panelEnd + '  </section>\n', start);
  if (start < 0 || end < 0 || html.indexOf(panel, start + 1) !== -1) {
    throw new Error('Cannot locate the standalone OAuth panel in the stroke page.');
  }
  // The OAuth panel lives in the guide tab; the mini-app keeps its save controls visible below all tabs.
  html = html.slice(0, start) + html.slice(end + panelEnd.length);
  html = replaceOnce(html, '  <button id="copyBtn"', read('MiniControls.html') + '  <button id="copyBtn"');
  html = replaceOnce(html, '本工具僅在瀏覽器內計算，未連接醫院系統或傳送急性個案資訊；',
    '本工具在瀏覽器內計算，可將表單快照儲存到目前試算表；未連接醫院系統或傳送急性個案資訊；');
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
