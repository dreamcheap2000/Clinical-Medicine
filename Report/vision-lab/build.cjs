'use strict';
const fs = require('node:fs');
const path = require('node:path');

const destination = path.join(__dirname, '.build');
const reporting = path.join(__dirname, '..', 'report-assist');
function replaceOnce(content, before, after) {
  if (content.split(before).length !== 2) throw new Error('Reporting source changed; review vision build anchor: ' + before);
  return content.replace(before, after);
}
function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
fs.mkdirSync(destination, { recursive: true });
for (const file of ['core.js', 'import.js', 'feedback.js', 'app.js', 'style.css', 'IMPLEMENTATION_GUIDE.md']) {
  copy(path.join(reporting, file), path.join(destination, file));
}
for (const file of ['vision.js', 'vision-data.js', 'region-review.js', 'region-data.js']) copy(path.join(__dirname, file), path.join(destination, file));
copy(path.join(__dirname, 'README.md'), path.join(destination, 'VISION_README.md'));
const handoff = fs.readFileSync(path.join(__dirname, 'HOSPITAL_SERVER_HANDOFF.md'), 'utf8');
fs.writeFileSync(path.join(destination, 'HOSPITAL_SERVER_HANDOFF.md'),
  replaceOnce(handoff, '(README.md#offline-region-model-evaluator)', '(VISION_README.md#offline-region-model-evaluator)'));
for (const file of ['evaluate.cjs', 'evaluation-example.json']) copy(path.join(__dirname, file), path.join(destination, file));
const assets = path.join(destination, 'assets');
const tesseract = path.dirname(require.resolve('tesseract.js/package.json'));
for (const file of ['tesseract.min.js', 'worker.min.js', 'tesseract.min.js.LICENSE.txt', 'worker.min.js.LICENSE.txt']) {
  copy(path.join(tesseract, 'dist', file), path.join(assets, file));
}
copy(path.join(tesseract, 'LICENSE.md'), path.join(assets, 'TESSERACT_LICENSE.md'));
const core = path.dirname(require.resolve('tesseract.js-core/package.json'));
for (const file of fs.readdirSync(core).filter(name => /^tesseract-core.*\.(js|wasm)$/.test(name))) {
  copy(path.join(core, file), path.join(assets, 'core', file));
}
copy(path.join(core, 'LICENSE'), path.join(assets, 'CORE_LICENSE'));
const english = path.dirname(require.resolve('@tesseract.js-data/eng/package.json'));
copy(path.join(english, '4.0.0_best_int', 'eng.traineddata.gz'), path.join(assets, 'lang', 'eng.traineddata.gz'));
copy(path.join(english, 'README.md'), path.join(assets, 'ENGLISH_MODEL_README.md'));
copy(path.join(english, 'package.json'), path.join(assets, 'ENGLISH_PACKAGE_METADATA.json'));
copy(path.join(tesseract, 'LICENSE.md'), path.join(assets, 'ENGLISH_UPSTREAM_APACHE_LICENSE.md'));
fs.writeFileSync(path.join(assets, 'ENGLISH_MODEL_NOTICE.txt'),
  'English recognition data: @tesseract.js-data/eng 1.0.0, 4.0.0_best_int/eng.traineddata.gz.\n' +
  'Package metadata declares MIT; upstream naptha/tessdata distribution publishes Apache-2.0.\n' +
  'Retained package metadata and upstream Apache license accompany this unmodified data.\n' +
  'Upstream: https://github.com/naptha/tessdata/tree/gh-pages\n' +
  'License: https://github.com/naptha/tessdata/blob/gh-pages/LICENSE\n');
let html = fs.readFileSync(path.join(reporting, 'index.html'), 'utf8');
html = replaceOnce(html, "script-src 'self';", "script-src 'self' 'wasm-unsafe-eval'; worker-src 'self';");
html = replaceOnce(html, "connect-src 'none';", "connect-src 'self';");
html = replaceOnce(html, "img-src 'none';", "img-src 'self' data: blob:;");
html = replaceOnce(html, '<script src="app.js" defer></script>',
  '<script src="assets/tesseract.min.js" defer></script>\n  <script src="vision-data.js" defer></script>\n  <script src="vision.js" defer></script>\n  <script src="region-data.js" defer></script>\n  <script src="region-review.js" defer></script>\n  <script src="app.js" defer></script>');
html = replaceOnce(html, '<section aria-labelledby="source-title">',
  fs.readFileSync(path.join(__dirname, 'Controls.html'), 'utf8') + '\n' +
  fs.readFileSync(path.join(__dirname, 'RegionControls.html'), 'utf8') + '\n    <section aria-labelledby="source-title">');
html = replaceOnce(html, 'No patient identifiers, real reports, images or videos.', 'No patient identifiers, real reports, or real images/videos.');
html = replaceOnce(html, 'No PACS access, AI calls, automatic persistence or clinical signing.', 'No PACS access, external AI calls, automatic persistence or clinical signing. Local OCR uses bundled worker/model assets.');
fs.writeFileSync(path.join(destination, 'index.html'), html);
fs.appendFileSync(path.join(destination, 'style.css'), '\ncanvas { display: block; max-width: 100%; height: auto; }\n');
console.log('Built synthetic OCR + reporting package at ' + destination);
