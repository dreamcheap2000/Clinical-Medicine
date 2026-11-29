'use strict';
const fs = require('node:fs');
const path = require('node:path');

function build(destination = path.join(__dirname, '.build')) {
  const shared = path.join(__dirname, '..', 'apps-script');
  const files = {
    'Code.gs': fs.readFileSync(path.join(__dirname, 'Code.gs'), 'utf8'),
    'ScreenshotAI.gs': fs.readFileSync(path.join(__dirname, 'ScreenshotAI.gs'), 'utf8'),
    'ScreenshotMemory.gs': fs.readFileSync(path.join(__dirname, 'ScreenshotMemory.gs'), 'utf8'),
    'ScreenshotDrafts.gs': fs.readFileSync(path.join(__dirname, 'ScreenshotDrafts.gs'), 'utf8'),
    'CanvasFormat.gs': fs.readFileSync(path.join(__dirname, 'CanvasFormat.js'), 'utf8'),
    'Screenshots.gs': fs.readFileSync(path.join(shared, 'Screenshots.gs'), 'utf8'),
    'ScreenshotInbox.html': fs.readFileSync(path.join(shared, 'ScreenshotInbox.html'), 'utf8')
      .replace('/* SCREENSHOT_WORKSPACE_EXTENSION */', () => ['CanvasFormat.js', 'CanvasWorkspace.js']
        .map(name => fs.readFileSync(path.join(__dirname, name), 'utf8')).join('\n')),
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
    console.log(build());
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { build };
