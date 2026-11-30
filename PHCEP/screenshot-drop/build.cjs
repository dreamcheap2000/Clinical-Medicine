'use strict';
const fs = require('node:fs');
const path = require('node:path');

function workspaceExtension() {
  const shared = path.join(__dirname, '..', 'apps-script');
  return [
    fs.readFileSync(path.join(shared, 'CanvasFormat.gs'), 'utf8'),
    fs.readFileSync(path.join(__dirname, 'CanvasWorkspace.js'), 'utf8')
  ].join('\n').trim();
}

function syncWorkspace() {
  const shared = path.join(__dirname, '..', 'apps-script');
  const page = path.join(shared, 'ScreenshotInbox.html');
  const source = fs.readFileSync(page, 'utf8');
  const block = /\/\* PHCEP_SCREENSHOT_WORKSPACE_START \*\/([\s\S]*?)\/\* PHCEP_SCREENSHOT_WORKSPACE_END \*\//;
  const extension = workspaceExtension();
  let updated;
  if (block.test(source)) {
    updated = source.replace(block, () =>
      `/* PHCEP_SCREENSHOT_WORKSPACE_START */\n${extension}\n/* PHCEP_SCREENSHOT_WORKSPACE_END */`);
  } else {
    updated = source.replace('/* SCREENSHOT_WORKSPACE_EXTENSION */',
      `/* SCREENSHOT_WORKSPACE_EXTENSION */\n/* PHCEP_SCREENSHOT_WORKSPACE_START */\n${extension}\n/* PHCEP_SCREENSHOT_WORKSPACE_END */`);
  }
  if (updated === source) return page;
  fs.writeFileSync(page, updated);
  return page;
}

function build(destination = path.join(__dirname, '.build')) {
  const shared = path.join(__dirname, '..', 'apps-script');
  const html = fs.readFileSync(path.join(shared, 'ScreenshotInbox.html'), 'utf8');
  const match = /\/\* PHCEP_SCREENSHOT_WORKSPACE_START \*\/([\s\S]*?)\/\* PHCEP_SCREENSHOT_WORKSPACE_END \*\//.exec(html);
  if (!match || match[1].trim() !== workspaceExtension()) {
    throw new Error('Canonical screenshot canvas is out of sync. Run node PHCEP/screenshot-drop/build.cjs --sync.');
  }
  const files = {
    'Code.gs': fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'),
    'ScreenshotAI.gs': fs.readFileSync(path.join(__dirname, 'ScreenshotAI.gs'), 'utf8'),
    'ScreenshotMemory.gs': fs.readFileSync(path.join(__dirname, 'ScreenshotMemory.gs'), 'utf8'),
    'ScreenshotDrafts.gs': fs.readFileSync(path.join(shared, 'ScreenshotDrafts.gs'), 'utf8'),
    'CanvasFormat.gs': fs.readFileSync(path.join(shared, 'CanvasFormat.gs'), 'utf8'),
    'Screenshots.gs': fs.readFileSync(path.join(shared, 'Screenshots.gs'), 'utf8'),
    'ScreenshotInbox.html': html,
    'appsscript.json': fs.readFileSync(path.join(__dirname, 'appsscript.json'), 'utf8')
  };
  const manifest = JSON.parse(files['appsscript.json']);
  if (manifest.webapp.access !== 'MYSELF' || manifest.webapp.executeAs !== 'USER_ACCESSING') {
    throw new Error('Screenshot Drop must remain owner-only and execute as the signed-in user.');
  }
  fs.mkdirSync(destination, { recursive: true });
  const allowed = new Set([...Object.keys(files), '.clasp.json', '.claspignore']);
  if (fs.readdirSync(destination).some(name => !allowed.has(name))) {
    throw new Error('Build directory contains unrelated files. Use a separate Screenshot Drop directory.');
  }
  const config = path.join(destination, '.clasp.json');
  if (fs.existsSync(config)) {
    const project = JSON.parse(fs.readFileSync(config, 'utf8'));
    if (!project.screenshotDropProject || project.scriptId !== project.screenshotDropProject ||
        project.scriptId === '1CpdImaCVfjNxJvBnD4xrxf5j2zAKI0mzQS-ZXeQ0H2w3aNMBaDLgCeVD') {
      throw new Error('Refusing to overwrite an unconfirmed project. Use a new owner-only Screenshot Drop project.');
    }
  }
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(destination, name), content);
  fs.writeFileSync(path.join(destination, '.claspignore'),
    ['**/**', ...Object.keys(files).map(name => `!${name}`), ''].join('\n'));
  return path.resolve(destination);
}

if (require.main === module) {
  try {
    console.log(process.argv[2] === '--sync' ? syncWorkspace() : build());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build, syncWorkspace, workspaceExtension };
