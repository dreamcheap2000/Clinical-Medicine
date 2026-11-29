'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { build } = require('../screenshot-drop/build.cjs');

const source = path.join(__dirname, '..', 'screenshot-drop');
const shared = path.join(__dirname, '..', 'apps-script');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCWQAAAAASUVORK5CYII=', 'base64');

function environment() {
  const state = {
    owner: 'owner@example.test', active: 'owner@example.test', effective: 'owner@example.test',
    folderId: '1Jk4N829WWcbFOVMDitXOVU5oTLSwch-c',
    lock: false, busy: false, releases: 0, driveCalls: 0, files: [],
    properties: { SCREENSHOT_MEMORY_SHEET_ID: 'memory' }, fetches: [], apiStatus: 200,
    memoryPrivate: true, memoryEditors: [], memoryRows: [], memoryWrites: 0,
    apiBody: { choices: [{ message: { content: 'Synthetic image answer' }, finish_reason: 'stop' }] }
  };
  const memorySheet = {
    getParent: () => memoryBook,
    getLastColumn: () => 16, getLastRow: () => state.memoryRows.length,
    setName() {}, setFrozenRows() {},
    appendRow(row) { assert.equal(state.lock, true); state.memoryRows.push([...row]); },
    getRange(row, col, rows = 1, cols = 1) {
      return {
        getValues: () => Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) => (state.memoryRows[row + r - 1] || [])[col + c - 1] ?? '')),
        setValues(values) {
          state.memoryWrites++;
          for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
            state.memoryRows[row + r - 1] ||= [];
            state.memoryRows[row + r - 1][col + c - 1] = values[r][c];
          }
        },
        setValue(value) { this.setValues([[value]]); },
        setRichTextValue(value) {
          state.richMemoryWrites = (state.richMemoryWrites || 0) + 1;
          this.setValue(value.getText());
        }
      };
    }
  };
  const memoryBook = { getSheetByName: () => memorySheet, getSheets: () => [memorySheet],
    getId: () => 'memory', getUrl: () => 'https://docs.google.com/spreadsheets/d/private-memory/edit' };
  const list = values => { let index = 0; return { hasNext: () => index < values.length, next: () => values[index++] }; };
  const folder = {
    getId: () => state.folderId, getName: () => 'LINE',
    isTrashed: () => false, getUrl: () => 'https://drive.google.com/drive/folders/LINE',
    getFolders: () => ({ hasNext: () => false }),
    getFiles: () => ({ hasNext: () => false }),
    getFoldersByName: name => list(name === 'Canvas' && state.canvasFolder ? [canvasFolder] : []),
    createFolder(name) {
      assert.equal(name, 'Canvas'); assert.equal(state.lock, true);
      state.canvasFolder = true; state.canvasCreates = (state.canvasCreates || 0) + 1;
      return canvasFolder;
    },
    createFile(blob) {
      assert.equal(state.lock, true);
      state.files.push(blob);
      return { getId: () => 'image', getName: () => blob.name,
        getUrl: () => 'https://drive.google.com/file/d/image/view' };
    }
  };
  const canvasFolder = {
    getId: () => 'canvas-folder', getName: () => 'Canvas', isTrashed: () => false,
    getUrl: () => 'https://drive.google.com/drive/folders/canvas-folder', getParents: () => list([folder]),
    createFile(blob) { state.canvasFiles = (state.canvasFiles || 0) + 1; return folder.createFile(blob); }
  };
  const catalogueCache = new Map();
  const context = vm.createContext({
    CacheService: { getUserCache: () => ({
      get: key => catalogueCache.get(key), put: (key, value) => catalogueCache.set(key, value),
      remove: key => catalogueCache.delete(key) }) },
    ScriptApp: { getOAuthToken: () => 'synthetic-oauth-token' },
    PropertiesService: { getScriptProperties: () => ({
      getProperty(name) { return name === 'SCREENSHOT_OWNER_EMAIL' ? state.owner : state.properties[name] || null; },
      setProperty(name, value) { state.properties[name] = value; }
    }) },
    Session: {
      getActiveUser: () => ({ getEmail: () => state.active }),
      getEffectiveUser: () => ({ getEmail: () => state.effective })
    },
    LockService: { getScriptLock: () => ({
      tryLock(ms) {
        assert.equal(ms, 5000);
        if (state.busy) return false;
        state.lock = true;
        return true;
      },
      releaseLock() { assert.equal(state.lock, true); state.lock = false; state.releases++; }
    }) },
    SpreadsheetApp: { openById: () => memoryBook, create: () => {
      assert.equal(state.lock, true);
      state.memoryCreates = (state.memoryCreates || 0) + 1;
      if (state.memoryCreateFailure) throw new Error('Cannot create memory sheet');
      return memoryBook;
    }, flush() {},
      newRichTextValue: () => {
        let text = '';
        return { setText(value) { text = value; return this; }, build: () => ({ getText: () => text }) };
      } },
    Sheets: { Spreadsheets: { Values: { batchUpdate(request, id) {
      assert.equal(id, 'memory');
      assert.equal(request.valueInputOption, 'RAW');
      state.rawMemoryWrites = (state.rawMemoryWrites || 0) + 1;
      request.data.forEach(item => {
        const match = /^'AI Memory'!([A-P])(\d+)$/.exec(item.range);
        assert.ok(match);
        memorySheet.getRange(Number(match[2]), match[1].charCodeAt(0) - 64).setValue(item.values[0][0]);
      });
    } } } },
    DriveApp: { Access: { PRIVATE: 'PRIVATE' }, searchFiles(query) {
      state.searches = (state.searches || []).concat(query);
      return list(state.searchResults || []);
    }, getFolderById(id) {
      assert.equal(id, state.folderId);
      state.driveCalls++;
      return folder;
    }, getFileById(id) {
      state.driveCalls++;
      if (id === 'memory') return { isTrashed: () => false,
        getSharingAccess: () => state.memoryPrivate ? 'PRIVATE' : 'ANYONE',
        getOwner: () => ({ getEmail: () => state.owner.trim().toLowerCase() }),
        getEditors: () => state.memoryEditors.map(email => ({ getEmail: () => email })), getViewers: () => [] };
      assert.equal(id, 'image');
      return state.aiFile;
    } },
    UrlFetchApp: { fetch(url, options) {
      state.fetches.push({ url, options });
      if (state.fetchHook) state.fetchHook();
      if (state.fetchFailure) throw new Error('secret network error');
      return { getResponseCode: () => state.apiStatus,
        getBlob: () => state.responseBlob,
        getContentText: () => typeof state.apiBody === 'string' ? state.apiBody : JSON.stringify(state.apiBody) };
    } },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (algorithm, bytes) => [...crypto.createHash(algorithm).update(Buffer.from(bytes)).digest()],
      base64Decode: value => [...Buffer.from(value, 'base64')],
      base64Encode: value => Buffer.from(value).toString('base64'),
      newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name,
        getBytes: () => [...(typeof bytes === 'string' ? Buffer.from(bytes) : bytes)],
        getDataAsString: () => Buffer.from(bytes).toString('utf8') })
    },
    HtmlService: { createHtmlOutputFromFile(name) {
      assert.equal(name, 'ScreenshotInbox');
      state.html = { title: '', viewport: '' };
      return {
        setTitle(title) { state.html.title = title; return this; },
        addMetaTag(name, value) { assert.equal(name, 'viewport'); state.html.viewport = value; return this; }
      };
    } }
  });
  vm.runInContext(fs.readFileSync(path.join(source, 'Code.gs'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(shared, 'Screenshots.gs'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'ScreenshotAI.gs'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'ScreenshotMemory.gs'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'CanvasFormat.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(source, 'ScreenshotDrafts.gs'), 'utf8'), context);
  state.memoryRows.push(JSON.parse(vm.runInContext('JSON.stringify(PHCEP_AI_MEMORY_HEADERS_)', context)));
  state.aiFile = { getId: () => 'image', getName: () => 'Synthetic image', isTrashed: () => false, getSize: () => png.length,
    getMimeType: () => 'image/png', getBlob: () => ({ getBytes: () => [...png] }),
    getParents: () => { let done = false; return { hasNext: () => !done, next: () => { done = true; return folder; } }; } };
  const request = { name: 'Owner screenshot', groupId: '', mimeType: 'image/png', base64: png.toString('base64') };
  return { context, state, request, folder, canvasFolder, list };
}

test('owner-only page and RPCs reject missing, other, or mismatched identities before Drive/HTML access', () => {
  for (const change of [
    { owner: '' }, { active: '' }, { effective: '' }, { active: 'other@example.test' },
    { effective: 'other@example.test' }, { active: 'other@example.test', effective: 'other@example.test' }
  ]) {
    const { state, context, request } = environment();
    Object.assign(state, change);
    for (const [name, args] of [
      ['doGet', []], ['getScreenshotInbox', []], ['createScreenshotGroup', ['name']], ['saveScreenshotImage', [request]]
    ]) assert.throws(() => context[name](...args), /owner-only/);
    assert.equal(state.driveCalls, 0);
    assert.equal(state.html, undefined);
  }
});

test('Screenshot Drop accepts a reviewed Drive folder override and rejects invalid property IDs', () => {
  const { context, state } = environment();
  assert.equal(context.phcepScreenshotFolderId_(), state.folderId);
  state.folderId = 'custom-reviewed-folder-id';
  state.properties.SCREENSHOT_FOLDER_ID = state.folderId;
  assert.equal(context.phcepScreenshotFolderId_(), state.folderId);
  assert.equal(context.phcepScreenshotRoot_().getId(), state.folderId);
  state.properties.SCREENSHOT_FOLDER_ID = '../outside';
  assert.throws(() => context.phcepScreenshotFolderId_(), /invalid/);
});

test('authorized standalone uploader serves the shared page and saves exact bytes without Sheets or LINE', () => {
  const { state, context, request } = environment();
  state.owner = ' OWNER@example.test ';
  context.doGet();
  assert.equal(state.html.title, 'Screenshot Drop — LINE');
  assert.equal(state.html.viewport, 'width=device-width, initial-scale=1');
  assert.equal(context.getScreenshotInbox().groups.length, 0);
  const result = context.saveScreenshotImage(request);
  assert.equal(result.name, 'Owner screenshot.png');
  assert.equal(state.files.length, 1);
  assert.deepEqual(Buffer.from(state.files[0].bytes), png);
  assert.equal(state.releases, 1);
  assert.equal(typeof context.doPost, 'undefined');
  assert.equal(typeof context.onOpen, 'undefined');
  assert.equal(typeof context.setupPHCEP, 'undefined');
  assert.equal(typeof context.openScreenshotInbox, 'undefined');
});

test('lock contention creates no file and upload failures release the acquired lock without silent fallback', () => {
  const { state, context, request, folder } = environment();
  state.busy = true;
  assert.throws(() => context.saveScreenshotImage(request), /Another upload/);
  assert.equal(state.releases, 0);
  assert.equal(state.files.length, 0);
  state.busy = false;
  folder.createFile = () => { throw new Error('Drive upload refused'); };
  assert.throws(() => context.saveScreenshotImage(request), /Drive upload refused/);
  assert.equal(state.releases, 1);
  assert.equal(state.lock, false);
});

test('build includes only standalone AI adapter, shared uploader/UI, and owner-only scoped manifest', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'screenshot-drop-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  build(directory);
  assert.deepEqual(fs.readdirSync(directory).sort(),
    ['.claspignore', 'CanvasFormat.gs', 'Code.gs', 'ScreenshotAI.gs', 'ScreenshotMemory.gs', 'ScreenshotDrafts.gs', 'ScreenshotInbox.html', 'Screenshots.gs', 'appsscript.json'].sort());
  for (const name of ['Screenshots.gs']) {
    assert.equal(fs.readFileSync(path.join(directory, name), 'utf8'), fs.readFileSync(path.join(shared, name), 'utf8'));
  }
  assert.equal(fs.readFileSync(path.join(directory, 'CanvasFormat.gs'), 'utf8'), fs.readFileSync(path.join(source, 'CanvasFormat.js'), 'utf8'));
  const html = fs.readFileSync(path.join(directory, 'ScreenshotInbox.html'), 'utf8');
  assert.equal(html, fs.readFileSync(path.join(shared, 'ScreenshotInbox.html'), 'utf8')
    .replace('/* SCREENSHOT_WORKSPACE_EXTENSION */', () => ['CanvasFormat.js', 'CanvasWorkspace.js']
      .map(name => fs.readFileSync(path.join(source, name), 'utf8')).join('\n')));
  new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'appsscript.json'), 'utf8'));
  assert.deepEqual(manifest.webapp, { executeAs: 'USER_ACCESSING', access: 'MYSELF' });
  assert.deepEqual(manifest.oauthScopes, [
    'https://www.googleapis.com/auth/drive', 'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/script.external_request'
  ]);
  assert.equal(manifest.executionApi, undefined);
  assert.deepEqual(manifest.dependencies.enabledAdvancedServices,
    [{ userSymbol: 'Sheets', serviceId: 'sheets', version: 'v4' }]);
  const ignore = fs.readFileSync(path.join(directory, '.claspignore'), 'utf8');
  for (const name of ['CanvasFormat.gs', 'Code.gs', 'ScreenshotAI.gs', 'ScreenshotMemory.gs', 'ScreenshotDrafts.gs', 'Screenshots.gs', 'ScreenshotInbox.html', 'appsscript.json']) {
    assert.ok(ignore.split('\n').includes(`!${name}`));
  }
});

function aiRequest() {
  return { fileIds: ['image'], prompt: 'Describe this synthetic image.', history: [],
    model: 'cgu:gemma-4-26b-a4b-it', requestId: crypto.randomUUID(), conversationId: crypto.randomUUID() };
}

test('unsaved image and text drafts reach AI and private memory without creating a Drive file', () => {
  const { context, state, request } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  const result = context.askScreenshotAI({ ...aiRequest(), fileIds: [], images: [request], sourceText: "'literal draft\n=not a formula" });
  const message = JSON.parse(state.fetches[0].options.payload).messages.at(-1);
  assert.equal(message.content[1].image_url.url, 'data:image/png;base64,' + request.base64);
  assert.match(message.content[0].text, /'literal draft\n=not a formula/);
  assert.equal(state.memoryRows[1][5], result.promptContext);
  assert.equal(state.memoryRows[1][7], '[]');
  assert.equal(state.memoryRows[1].join('').includes(request.base64), false);
  assert.equal(state.files.length, 0);
  assert.equal(context.openScreenshotMemory(result.requestId).fileIds.length, 0);
  assert.equal(context.openScreenshotMemory(result.requestId).history[0].content, aiRequest().prompt);
  assert.match(state.memoryRows[1][5], /重新開啟/);
});

test('draft limits, unsupported models and stale Drive references fail before AI network calls', () => {
  for (const changes of [
    { images: Array(4).fill({ mimeType: 'image/png', base64: png.toString('base64') }) },
    { images: [{ mimeType: 'image/png', base64: 'AAAA' }] },
    { sourceText: 'x'.repeat(12001) }, { sourceIds: ['../../outside'] },
    { images: [{ mimeType: 'image/png', base64: png.toString('base64') }], model: 'cgu:gpt-oss-120b' }
  ]) {
    const { context, state } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
    assert.throws(() => context.askScreenshotAI({ ...aiRequest(), fileIds: [], ...changes }));
    assert.equal(state.fetches.length, 0);
    assert.equal(state.memoryRows.length, 1);
  }
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  state.aiFile.getParents = () => ({ hasNext: () => false });
  assert.doesNotThrow(() => context.askScreenshotAI({ ...aiRequest(), fileIds: [], sourceIds: ['image'] }),
    'owner-readable source provenance may be outside LINE');
  assert.equal(state.fetches.length, 1);
});

test('seventh and later AI turns are accepted and recent context retains complete pairs at the exact character budget', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key';
  const history = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'message ' + i }));
  const result = context.askScreenshotAI({ ...aiRequest(), history });
  assert.equal(result.omittedMessages, 0);
  assert.equal(JSON.parse(state.fetches[0].options.payload).messages.length, 16);
  const pairs = [
    { role: 'user', content: 'u'.repeat(12000) }, { role: 'assistant', content: 'a'.repeat(6000) },
    { role: 'user', content: 'v'.repeat(12000) }, { role: 'assistant', content: 'b'.repeat(6000) }
  ];
  assert.equal(context.phcepAIRecentHistory_(pairs).history.length, 4);
  pairs[0].content += 'x';
  const trimmed = context.phcepAIRecentHistory_(pairs);
  assert.equal(trimmed.omittedMessages, 2);
  assert.equal(trimmed.history[0].content, pairs[2].content);
  assert.throws(() => context.phcepAIRecentHistory_([{ role: 'user', content: 'x' }]), /history/);
});

test('reopened conversation omits old source text and provenance while private memory retains the exact original prompt', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key';
  const request = { ...aiRequest(), fileIds: [], prompt: 'Keep this instruction', sourceText: 'Old source not selected again', sourceIds: ['image'] };
  context.askScreenshotAI(request);
  const reopened = context.openScreenshotMemory(request.requestId);
  assert.equal(reopened.history[0].content, 'Keep this instruction');
  assert.match(state.memoryRows[1][5], /Old source not selected again/);
  assert.match(state.memoryRows[1][5], /Drive 來源 ID/);
});

test('shared URL imports read owner-readable Drive outside LINE but never fetch unknown, credentialed or login-only hosts', () => {
  const { context, state } = environment();
  state.aiFile.getParents = () => ({ hasNext: () => false });
  const source = context.importScreenshotURL('https://drive.google.com/file/d/image/view');
  assert.equal(source.base64, png.toString('base64'));
  assert.equal(source.sourceUrl, 'https://drive.google.com/file/d/image/view');
  assert.throws(() => context.readScreenshotSource('image'), /LINE/);
  for (const url of ['http://www.cdc.gov/a', 'https://127.0.0.1/a', 'https://www.cdc.gov:443/a',
    'https://user@www.cdc.gov/a', 'https://www.cdc.gov/a?token=private',
    'https://www.cdc.gov.evil.test/a', 'https://drive.google.com/drive/folders/image',
    'https://notebook.google.com/notebook/synthetic']) assert.throws(() => context.importScreenshotURL(url));
  assert.equal(state.fetches.length, 0);
  state.active = 'other@example.test';
  assert.throws(() => context.importScreenshotURL('https://www.cdc.gov/a'), /owner|access|identity/i);
  assert.equal(state.fetches.length, 0);
});

test('public HTML import strips scripts, records truncation and rejects redirects, authentication shells and non-text content', () => {
  const { context, state } = environment();
  const text = 'Nonconfidential synthetic material. '.repeat(500);
  state.apiBody = '<title>Example &amp; test</title><script>hidden-secret</script><article><p>' + text + '</p></article>';
  state.responseBlob = { getBytes: () => [...Buffer.from(state.apiBody)] };
  const original = context.UrlFetchApp.fetch;
  context.UrlFetchApp.fetch = (...args) => ({ ...original(...args), getAllHeaders: () => ({ 'Content-Type': state.websiteMime || 'text/html; charset=UTF-8' }) });
  const source = context.importScreenshotURL('https://www.cdc.gov/example');
  assert.equal(source.truncated, true);
  assert.equal(source.text.length, 12000);
  assert.ok(!source.text.includes('hidden-secret'));
  assert.equal(state.fetches[0].options.followRedirects, false);
  assert.deepEqual(Object.keys(state.fetches[0].options.headers), ['Accept']);
  state.apiStatus = 302;
  assert.throws(() => context.importScreenshotURL('https://www.cdc.gov/example'), /302/);
  state.apiStatus = 200; state.apiBody = '<p>Sign in to continue</p>';
  assert.throws(() => context.importScreenshotURL('https://www.cdc.gov/example'), /全文/);
  state.websiteMime = 'application/pdf';
  assert.throws(() => context.importScreenshotURL('https://www.cdc.gov/example'), /HTML/);
});

test('standalone destinations include nested LINE folders and live ancestry rejects outside, trashed and cyclic folders', () => {
  const { context, folder, state } = environment();
  const iterator = values => { let index = 0; return { hasNext: () => index < values.length, next: () => values[index++] }; };
  const group = { ...folder, getId: () => 'group', getName: () => 'Group', getParents: () => iterator([folder]) };
  const nested = { ...folder, getId: () => 'nested', getName: () => 'Nested', getParents: () => iterator([group]) };
  folder.getFolders = () => iterator([group]); group.getFolders = () => iterator([nested]);
  context.DriveApp.getFolderById = id => ({ [folder.getId()]: folder, group, nested })[id];
  assert.equal(context.getScreenshotInbox().groups.length, 2);
  assert.equal(context.phcepDraftTarget_(folder, 'nested'), nested);
  context.saveScreenshotImage({ name: 'nested copy', groupId: 'nested', mimeType: 'image/png', base64: png.toString('base64') });
  assert.equal(state.files.length, 1);
  nested.getParents = () => iterator([nested]);
  assert.throws(() => context.phcepDraftTarget_(folder, 'nested'), /LINE/);
  nested.getParents = () => iterator([group]); nested.isTrashed = () => true;
  assert.throws(() => context.phcepDraftTarget_(folder, 'nested'), /LINE/);
});

function syntheticCanvas() {
  return { format: 'phcep-canvas', version: 1, width: 2400, height: 1800, nodes: [
    { id: 'image-node', kind: 'image', name: 'Blue', x: 40, y: 80, w: 320, h: 230, mimeType: 'image/png', base64: png.toString('base64') },
    { id: 'text-node', kind: 'text', name: 'Text', x: 400, y: 80, w: 320, h: 230, text: "'exact\n=literal", textFormat: 'txt' }
  ], strokes: [{ color: '#174ea6', width: 4, points: [[10, 20], [80, 60]] }] };
}

function syntheticCanvasV2() {
  return { format: 'phcep-canvas', version: 2, width: 900, height: 500, nodes: [
    { id: 'image-node', kind: 'image', name: 'Blue', x: 24, y: 24, w: 200, h: 100, mimeType: 'image/png', base64: png.toString('base64'),
      crop: { x: 0.1, y: 0, w: 0.5, h: 1 } },
    { id: 'rich-node', kind: 'rich', x: 240, y: 24, w: 300, h: 120, fill: '#FFF475', blocks: [
      { align: 'center', list: '', runs: [{ text: 'Bold ', b: true, font: 'Noto Sans TC', size: 24, color: '#AA0000' }, { text: 'link', link: 'https://example.test/a' }] },
      { align: 'left', list: 'check', checked: true, runs: [{ text: 'done', bg: '#ffff00', s: true }] }] },
    { id: 'shape-node', kind: 'shape', shape: 'arrow', x: 560, y: 24, w: 120, h: 1, stroke: '#174ea6', fill: '', lineWidth: 3, reverse: true },
    { id: 'table-node', kind: 'table', x: 24, y: 200, w: 400, h: 90, rows: [['A', 'B'], ['=1+1', "'x"]], fontSize: 14, header: true }
  ], strokes: [{ color: '#ABCDEF', width: 2, points: [[700, 300]] }] };
}

test('whole canvas saves into LINE / Canvas as new editable JSON plus PNG and upgrades v1 to v2 without extra fields', () => {
  const { context, state } = environment(), canvas = syntheticCanvas();
  canvas.secret = 'not persisted'; canvas.nodes[0].extra = 'not persisted';
  const request = { name: 'Canvas', groupId: 'ignored-group', canvas: JSON.stringify(canvas), preview: png.toString('base64') };
  const result = context.saveScreenshotCanvas(request);
  assert.equal(result.files.length, 2); assert.equal(state.files.length, 2);
  assert.equal(state.canvasCreates, 1); assert.equal(state.canvasFiles, 2);
  assert.equal(result.folder.url, 'https://drive.google.com/drive/folders/canvas-folder');
  assert.equal(state.files[0].name, 'Canvas.phcep-canvas.json'); assert.equal(state.files[1].name, 'Canvas.png');
  const saved = JSON.parse(state.files[0].bytes);
  assert.equal(saved.version, 2); assert.equal(saved.width, 2400);
  assert.equal(saved.secret, undefined); assert.equal(saved.nodes[0].extra, undefined);
  assert.deepEqual(saved.strokes, canvas.strokes);
  assert.equal(saved.nodes[1].text, "'exact\n=literal");
  context.saveScreenshotCanvas(request);
  assert.equal(state.files.length, 4, 'each save creates copies, never updates original files');
  assert.equal(state.canvasCreates, 1, 'the existing Canvas folder is reused');
  state.aiFile.getName = () => 'Canvas.phcep-canvas.json';
  state.aiFile.getBlob = () => ({ getDataAsString: () => JSON.stringify(saved) });
  assert.deepEqual(JSON.parse(context.readScreenshotCanvas('https://drive.google.com/file/d/image/view')), saved);
  assert.equal(state.fetches.length, 0, 'saving/opening never calls an AI provider');
});

test('v2 rich text, links, checklists, shapes, tables, crop and variable size round-trip as normalized data', () => {
  const { context, state } = environment(), canvas = syntheticCanvasV2();
  context.saveScreenshotCanvas({ name: 'Rich', groupId: '', canvas: JSON.stringify(canvas), preview: png.toString('base64') });
  const saved = JSON.parse(state.files[0].bytes);
  assert.equal(saved.width, 900); assert.equal(saved.height, 500);
  assert.deepEqual(saved.nodes[0].crop, { x: 0.1, y: 0, w: 0.5, h: 1 });
  assert.equal(saved.nodes[1].fill, '#fff475');
  assert.deepEqual(saved.nodes[1].blocks[0].runs[0], { text: 'Bold ', b: true, font: 'Noto Sans TC', size: 24, color: '#aa0000' });
  assert.equal(saved.nodes[1].blocks[0].runs[1].link, 'https://example.test/a');
  assert.deepEqual(saved.nodes[1].blocks[1], { align: 'left', list: 'check', checked: true, runs: [{ text: 'done', s: true, bg: '#ffff00' }] });
  assert.deepEqual(saved.nodes[2], { id: 'shape-node', kind: 'shape', x: 560, y: 24, w: 120, h: 1, shape: 'arrow', stroke: '#174ea6',
    fill: '', lineWidth: 3, flip: false, reverse: true });
  assert.deepEqual(saved.nodes[3].rows, [['A', 'B'], ['=1+1', "'x"]]);
  assert.equal(saved.strokes[0].color, '#abcdef');
});

test('canvas malformed/versioned/oversized/unsafe content is rejected before writes and endpoint access always requires owner', () => {
  for (const [make, mutate] of [
    [syntheticCanvas, c => { c.version = 3; }], [syntheticCanvas, c => { c.width = 2000; }], [syntheticCanvas, c => { c.nodes[0].x = -1; }],
    [syntheticCanvas, c => { c.nodes[0].w = 2500; }], [syntheticCanvas, c => { c.nodes[1].id = c.nodes[0].id; }],
    [syntheticCanvas, c => { c.nodes[1].text = 'x'.repeat(12001); }], [syntheticCanvas, c => { c.nodes[0].base64 = 'invalid'; }],
    [syntheticCanvas, c => { c.strokes[0].points = [[2401, 1]]; }], [syntheticCanvas, c => { c.strokes[0].points = []; }],
    [syntheticCanvas, c => { c.strokes[0].width = 41; }], [syntheticCanvas, c => { c.strokes[0].points = Array.from({ length: 50001 }, () => [1, 1]); }],
    [syntheticCanvasV2, c => { c.width = 6001; }], [syntheticCanvasV2, c => { c.nodes[1].blocks[0].runs[1].link = 'javascript:alert(1)'; }],
    [syntheticCanvasV2, c => { c.nodes[1].blocks[0].runs[0].font = 'url(evil)'; }], [syntheticCanvasV2, c => { c.nodes[1].blocks[0].runs[0].size = 200; }],
    [syntheticCanvasV2, c => { c.nodes[1].fill = 'red'; }], [syntheticCanvasV2, c => { c.nodes[2].shape = 'star'; }],
    [syntheticCanvasV2, c => { c.nodes[3].rows[1] = ['only one']; }], [syntheticCanvasV2, c => { c.nodes[0].crop = { x: 0.8, y: 0, w: 0.5, h: 1 }; }],
    [syntheticCanvasV2, c => { c.nodes[1].kind = 'html'; }]
  ]) {
    const { context, state } = environment(), canvas = make(); mutate(canvas);
    assert.throws(() => context.saveScreenshotCanvas({ name: 'Bad', groupId: '', canvas: JSON.stringify(canvas), preview: png.toString('base64') }));
    assert.equal(state.files.length, 0); assert.equal(state.fetches.length, 0); assert.equal(state.canvasCreates, undefined);
  }
  const { context, state } = environment();
  state.active = 'other@example.test';
  assert.throws(() => context.saveScreenshotCanvas({}), /owner-only/);
  assert.throws(() => context.readScreenshotCanvas('image'), /owner-only/);
  assert.throws(() => context.listScreenshotCanvases({ query: '', folder: '', offset: 0 }), /owner-only/);
  assert.equal(state.driveCalls, 0);
});

test('partial canvas save reports editable-file success uncertainty explicitly, releases lock and never retries', () => {
  const { context, state, folder } = environment();
  const create = folder.createFile;
  folder.createFile = blob => { if (state.files.length) throw new Error('network secret'); return create(blob); };
  assert.throws(() => context.saveScreenshotCanvas({ name: 'Partial', groupId: '', canvas: JSON.stringify(syntheticCanvas()), preview: png.toString('base64') }), /PNG 未確認/);
  assert.equal(state.files.length, 1); assert.equal(state.lock, false);
});

test('canvas picker lists only LINE canvases with paths, filters by name/folder, pages and refuses outside files', () => {
  const { context, state, folder, canvasFolder, list } = environment();
  const outside = { getId: () => 'outside', getName: () => 'Private', isTrashed: () => false, getParents: () => list([]) };
  const group = { getId: () => 'group', getName: () => '衛教', isTrashed: () => false, getParents: () => list([folder]) };
  const file = (id, name, parent, day) => ({ getId: () => id, getName: () => name, isTrashed: () => false, getParents: () => list([parent]),
    getLastUpdated: () => new Date(Date.UTC(2025, 0, day)), getSize: () => 2048 });
  state.canvasFolder = true;
  state.searchResults = [file('a', 'Ward.phcep-canvas.json', canvasFolder, 1), file('b', 'Diet.phcep-canvas.json', group, 3),
    file('c', 'Leak.phcep-canvas.json', outside, 5), file('d', 'notes.png', canvasFolder, 6)];
  const all = JSON.parse(JSON.stringify(context.listScreenshotCanvases({ query: '', folder: '', offset: 0 })));
  assert.deepEqual(all.files.map(f => [f.id, f.path]), [['b', 'LINE / 衛教'], ['a', 'LINE / Canvas']]);
  assert.deepEqual(all.folders, ['LINE / Canvas', 'LINE / 衛教']);
  assert.equal(all.canvasFolderUrl, 'https://drive.google.com/drive/folders/canvas-folder');
  assert.match(state.searches[0], /phcep-canvas\.json/);
  assert.deepEqual(JSON.parse(JSON.stringify(context.listScreenshotCanvases({ query: 'WARD', folder: '', offset: 0 }).files)).map(f => f.id), ['a']);
  assert.deepEqual(JSON.parse(JSON.stringify(context.listScreenshotCanvases({ query: '', folder: 'LINE / 衛教', offset: 0 }).files)).map(f => f.id), ['b']);
  assert.equal(state.searches.length, 1, 'catalogue is cached between searches');
  for (const bad of [null, { query: 1, folder: '', offset: 0 }, { query: '', folder: '', offset: 501 }, { query: 'x'.repeat(201), folder: '', offset: 0 }]) {
    assert.throws(() => context.listScreenshotCanvases(bad), /畫布搜尋無效/);
  }
  state.aiFile.getName = () => 'Leak.phcep-canvas.json';
  state.aiFile.getParents = () => list([outside]);
  assert.throws(() => context.readScreenshotCanvas('image'), /不在 LINE/);
});

test('CGU image edits use single-image multipart and return an unsaved PNG with a durable fingerprint', () => {
  const { context, state, request } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  state.apiBody = { data: [{ b64_json: png.toString('base64') }] };
  const input = { ...aiRequest(), fileIds: [], images: [request], model: 'cgu:gpt-image-1.5' };
  const result = context.askScreenshotAI(input);
  const call = state.fetches[0];
  assert.equal(call.url, 'https://air.cgu.edu.tw/cgullmapi/v1/images/edits');
  assert.equal(call.options.contentType, undefined, 'Apps Script must set the multipart boundary for Blob payloads');
  assert.equal(call.options.payload.model, 'gpt-image-1.5');
  assert.equal(call.options.payload.n, '1');
  assert.equal(call.options.payload.image.mimeType, 'image/png');
  assert.deepEqual(Buffer.from(call.options.payload.image.bytes), png);
  assert.equal(result.image.base64, png.toString('base64'));
  assert.match(result.answer, new RegExp(crypto.createHash('sha256').update(png).digest('hex')));
  assert.equal(state.memoryRows[1][6], result.answer);
  assert.equal(state.files.length, 0);
  assert.throws(() => context.askScreenshotAI(input), /already recorded/);
  assert.equal(state.fetches.length, 1);
});

test('image-edit errors never download arbitrary URLs, save files, retry or replace source bytes', () => {
  for (const body of [
    { data: [{ url: 'https://untrusted.example/private' }] }, { data: [] },
    { data: [{ b64_json: 'AAAA' }] }, { data: [{ b64_json: png.toString('base64') }, { b64_json: png.toString('base64') }] }
  ]) {
    const { context, state, request } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential'; state.apiBody = body;
    assert.throws(() => context.askScreenshotAI({ ...aiRequest(), fileIds: [], images: [request], model: 'cgu:gpt-image-2' }));
    assert.equal(state.fetches.length, 1);
    assert.equal(state.files.length, 0);
    assert.equal(state.memoryRows[1][8], 'FAILED_OR_UNCERTAIN');
  }
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  assert.throws(() => context.askScreenshotAI({ ...aiRequest(), model: 'cgu:gpt-image-2', fileIds: [] }), /一張/);
  assert.equal(state.fetches.length, 0);
});

test('Drive catalogue traverses nested LINE folders, filters types, paginates and reuses a short-lived user cache', () => {
  const { context, state, folder } = environment();
  const iterator = list => { let index = 0; return { hasNext: () => index < list.length, next: () => list[index++] }; };
  const files = Array.from({ length: 35 }, (_, i) => ({
    getId: () => 'source-' + i, getName: () => 'Synthetic ' + String(i).padStart(2, '0'),
    getMimeType: () => 'text/plain', isTrashed: () => false
  }));
  folder.getFolders = () => iterator([{
    getId: () => 'nested', isTrashed: () => false, getName: () => 'Nested',
    getFolders: () => iterator([]), getFiles: () => iterator(files)
  }]);
  folder.getFiles = () => iterator([{ getMimeType: () => 'application/pdf', isTrashed: () => false }]);
  let result = context.listScreenshotSources({ query: 'Synthetic', offset: 0 });
  assert.equal(result.files.length, 30); assert.equal(result.nextOffset, 30);
  assert.equal(result.files[0].path, 'LINE / Nested');
  const lookups = state.driveCalls;
  result = context.listScreenshotSources({ query: 'Synthetic', offset: 30 });
  assert.equal(result.files.length, 5); assert.equal(result.nextOffset, null);
  assert.equal(state.driveCalls, lookups);
  assert.equal(context.listScreenshotSources({ query: 'Nested Synthetic 03', offset: 0 }).total, 1);
  const first = files[0];
  first.getName = () => 'Renamed externally.txt';
  assert.equal(context.listScreenshotSources({ query: 'Renamed externally', offset: 0 }).total, 0);
  assert.equal(context.listScreenshotSources({ query: 'Renamed externally', offset: 0, refresh: true }).total, 1);
  assert.throws(() => context.listScreenshotSources({ query: '', offset: 0, refresh: 'true' }), /重新整理/);
  assert.throws(() => context.listScreenshotSources({ query: '', offset: -1 }), /搜尋/);
});

test('explicit Drive rename preserves identity and content, invalidates search, rejects stale names and outsiders', () => {
  const { context, state, folder, list } = environment();
  let name = 'Synthetic image.png';
  state.aiFile.getName = () => name;
  state.aiFile.getUrl = () => 'https://drive.google.com/file/d/image/view';
  state.aiFile.setName = value => { assert.equal(state.lock, true); name = value; };
  folder.getFiles = () => list([state.aiFile]);
  assert.equal(context.listScreenshotSources({ query: 'Synthetic', offset: 0 }).total, 1);
  const result = context.renameScreenshotSource({ id: 'image', expectedName: name, name: 'Renamed screenshot' });
  assert.equal(result.name, 'Renamed screenshot.png');
  assert.equal(result.id, 'image');
  assert.equal(state.files.length, 0);
  assert.equal(context.listScreenshotSources({ query: 'Renamed screenshot', offset: 0 }).total, 1);
  assert.throws(() => context.renameScreenshotSource({ id: 'image', expectedName: 'stale.png', name: 'bad' }), /已變更/);
  assert.throws(() => context.renameScreenshotSource({ id: 'image', expectedName: name, name: '../bad' }), /名稱/);
  state.active = 'other@example.test';
  assert.throws(() => context.renameScreenshotSource({ id: 'image', expectedName: name, name: 'bad' }), /owner-only/);
  state.active = state.owner;
  state.aiFile.getParents = () => list([]);
  assert.throws(() => context.renameScreenshotSource({ id: 'image', expectedName: name, name: 'bad' }), /來源不在/);
});

test('saving a new image invalidates the source catalogue so it can be selected immediately', () => {
  const { context, state, folder, request } = environment();
  const iterator = list => { let index = 0; return { hasNext: () => index < list.length, next: () => list[index++] }; };
  folder.getFiles = () => iterator(state.files.map((blob, index) => ({
    getId: () => 'new-' + index, getName: () => blob.name, getMimeType: () => blob.mimeType, isTrashed: () => false
  })));
  assert.equal(context.listScreenshotSources({ query: '', offset: 0 }).total, 0);
  context.saveScreenshotImage(request);
  assert.equal(context.listScreenshotSources({ query: '', offset: 0 }).total, 1);
});

test('Drive imports read nested image bytes and export Google documents/drawings without saving or changing originals', () => {
  const { context, state, folder } = environment();
  const iterator = list => { let index = 0; return { hasNext: () => index < list.length, next: () => list[index++] }; };
  state.aiFile.getParents = () => iterator([{
    getId: () => 'nested', isTrashed: () => false, getParents: () => iterator([folder])
  }]);
  assert.equal(context.readScreenshotSource('image').base64, png.toString('base64'));
  state.aiFile.getMimeType = () => 'application/vnd.google-apps.document';
  state.responseBlob = { getBytes: () => [...Buffer.from("'原始\n=literal")], getDataAsString: () => "'原始\n=literal" };
  let result = context.readScreenshotSource('image');
  assert.equal(result.kind, 'text'); assert.equal(result.text, "'原始\n=literal");
  assert.match(state.fetches[0].url, /export\?mimeType=text%2Fplain$/);
  assert.equal(state.fetches[0].options.headers.Authorization, 'Bearer synthetic-oauth-token');
  state.aiFile.getMimeType = () => 'application/vnd.google-apps.drawing';
  state.responseBlob = { getBytes: () => [...png] };
  result = context.readScreenshotSource('image');
  assert.equal(result.mimeType, 'image/png'); assert.equal(result.base64, png.toString('base64'));
  assert.match(state.fetches[1].url, /export\?mimeType=image%2Fpng$/);
  assert.equal(state.files.length, 0);
  state.aiFile.isTrashed = () => true;
  assert.throws(() => context.readScreenshotSource('image'), /刪除/);
});

test('confirmed text saves create new TXT or Google documents directly in the validated destination with literal text', () => {
  const { context, state, folder } = environment();
  const input = { text: "'literal\n=not a formula", name: 'New draft', format: 'txt', groupId: '' };
  assert.equal(context.saveScreenshotText(input).name, 'New draft.txt');
  assert.equal(state.files[0].bytes, input.text);
  state.apiBody = { id: 'new-document', name: 'New draft' };
  const result = context.saveScreenshotText({ ...input, format: 'doc' });
  const call = state.fetches[0];
  assert.match(call.url, /upload\/drive\/v3\/files\?uploadType=multipart/);
  assert.match(call.options.contentType, /multipart\/related/);
  assert.ok(call.options.payload.includes('"parents":["' + folder.getId() + '"]'));
  assert.ok(call.options.payload.includes(input.text));
  assert.match(result.url, /document\/d\/new-document\/edit$/);
  assert.equal(state.files.length, 1);
  for (const change of [{ text: '' }, { text: 'x'.repeat(12001) }, { format: 'html' }, { name: '../bad' }]) {
    assert.throws(() => context.saveScreenshotText({ ...input, ...change }));
  }
  state.active = 'other@example.test';
  for (const [name, arg] of [['listScreenshotSources', { query: '', offset: 0 }], ['readScreenshotSource', 'image'], ['saveScreenshotText', input]]) {
    assert.throws(() => context[name](arg), /owner-only/);
  }
});

test('AI is opt-in, owner-only and configured only via server properties; uploading never calls AI', () => {
  const { context, state, request } = environment();
  assert.equal(context.getScreenshotInbox().ai.configured, false);
  assert.throws(() => context.askScreenshotAI(aiRequest()), /Script Properties/);
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  assert.equal(context.getScreenshotInbox().ai.configured, true);
  assert.equal(JSON.stringify(context.getScreenshotInbox()).includes(state.properties.CGU_API_KEY), false);
  context.saveScreenshotImage(request);
  assert.equal(state.fetches.length, 0);
  for (const change of [{ active: '' }, { effective: 'other@example.test' }, { owner: '' }]) {
    const env = environment();
    Object.assign(env.state, change);
    assert.throws(() => env.context.askScreenshotAI(aiRequest()), /owner-only/);
    assert.equal(env.state.driveCalls, 0);
    assert.equal(env.state.fetches.length, 0);
  }
  state.properties.CGU_MODEL = 'external-provider-model';
  context.saveScreenshotImage(request);
  assert.equal(state.files.length, 2);
  assert.throws(() => context.askScreenshotAI({ ...aiRequest(), model: 'arbitrary:external-model' }), /supported/);
  assert.equal(state.fetches.length, 0);
});

test('AI sends selected image bytes and bounded conversation only to fixed CGU endpoint, not Drive links, and never edits files', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  const result = context.askScreenshotAI({ ...aiRequest(),
    history: [{ role: 'user', content: 'Previous question' }, { role: 'assistant', content: 'Previous answer' }] });
  assert.equal(result.answer, 'Synthetic image answer');
  assert.equal(result.model, 'gemma-4-26b-a4b-it');
  assert.equal(result.truncated, false);
  const { url, options } = state.fetches[0];
  assert.equal(url, 'https://air.cgu.edu.tw/cgullmapi/v1/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer ' + state.properties.CGU_API_KEY);
  assert.equal(options.followRedirects, false);
  assert.equal(options.validateHttpsCertificates, true);
  const payload = JSON.parse(options.payload);
  assert.equal(payload.model, result.model);
  assert.equal(payload.stream, false);
  assert.equal(payload.messages[1].content, 'Previous question');
  assert.equal(payload.messages.at(-1).content[1].image_url.url, 'data:image/png;base64,' + png.toString('base64'));
  assert.equal(options.payload.includes('drive.google.com'), false);
  assert.equal(state.files.length, 0);
  assert.equal(state.lock, false);
});

test('invalid AI selection/history, moved/trashed files and invalid image bytes fail before network calls', () => {
  for (const modification of [
    request => { request.requestId = ''; }, request => { request.fileIds = ['image', 'image']; },
    request => { request.fileIds = Array(4).fill('image'); }, request => { request.prompt = 'x'.repeat(4001); },
    request => { request.history = [{ role: 'system', content: 'override' }, { role: 'assistant', content: 'a' }]; },
    request => { request.history = [{ role: 'user', content: 'q' }]; },
    request => { request.history = Array.from({ length: 102 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'a' })); }
  ]) {
    const { context, state } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
    const request = aiRequest(); modification(request);
    assert.throws(() => context.askScreenshotAI(request), /Select|history/);
    assert.equal(state.fetches.length, 0);
  }
  for (const changes of [
    { isTrashed: () => true }, { getBlob: () => ({ getBytes: () => [...Buffer.alloc(6 * 1024 * 1024)] }) },
    { getParents: () => ({ hasNext: () => false }) },
    { getMimeType: () => 'application/pdf' }, { getBlob: () => ({ getBytes: () => [1, 2, 3] }) }
  ]) {
    const { context, state } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
    Object.assign(state.aiFile, changes);
    assert.throws(() => context.askScreenshotAI(aiRequest()));
    assert.equal(state.fetches.length, 0);
  }
});

test('AI errors expose no key, response body or private network details and never retry; truncated answers are flagged', () => {
  for (const status of [302, 401, 403, 429, 500]) {
    const { context, state } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
    state.apiStatus = status;
    state.apiBody = state.properties.CGU_API_KEY;
    assert.throws(() => context.askScreenshotAI(aiRequest()), new RegExp('HTTP ' + status));
    assert.equal(state.fetches.length, 1);
  }
  for (const body of ['bad JSON', {}, { choices: [{ message: { content: '' }, finish_reason: 'stop' }] },
    { choices: [{ message: { content: 'synthetic-key-not-a-real-credential' }, finish_reason: 'stop' }] }]) {
    const { context, state } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential'; state.apiBody = body;
    assert.throws(() => context.askScreenshotAI(aiRequest()), /returned/);
    assert.equal(state.fetches.length, 1);
  }
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential'; state.fetchFailure = true;
  assert.throws(() => context.askScreenshotAI(aiRequest()), /connection failed/);
  assert.equal(state.fetches.length, 1);
  state.fetchFailure = false;
  state.apiBody.choices[0].finish_reason = 'length';
  assert.equal(context.askScreenshotAI(aiRequest()).truncated, true);
});

test('rebuild refuses unrelated files, an unconfirmed project, and the existing LINE webhook ID', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'screenshot-drop-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  build(directory);
  fs.writeFileSync(path.join(directory, 'Core.gs'), 'not part of uploader');
  assert.throws(() => build(directory), /unrelated/);
  fs.unlinkSync(path.join(directory, 'Core.gs'));
  for (const config of [
    { scriptId: 'unconfirmed' },
    { scriptId: 'different', screenshotDropProject: 'confirmed' },
    { scriptId: '1CpdImaCVfjNxJvBnD4xrxf5j2zAKI0mzQS-ZXeQ0H2w3aNMBaDLgCeVD',
      screenshotDropProject: '1CpdImaCVfjNxJvBnD4xrxf5j2zAKI0mzQS-ZXeQ0H2w3aNMBaDLgCeVD' }
  ]) {
    fs.writeFileSync(path.join(directory, '.clasp.json'), JSON.stringify(config));
    assert.throws(() => build(directory), /unconfirmed project/);
  }
  fs.writeFileSync(path.join(directory, '.clasp.json'),
    JSON.stringify({ scriptId: 'new-uploader', screenshotDropProject: 'new-uploader', rootDir: '.' }));
  build(directory);
});

test('private memory records intent before provider calls and immutable original answer; HITL approval is reused only when explicitly opened', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  const request = aiRequest();
  request.prompt = '=A1';
  state.fetchHook = () => {
    assert.equal(state.lock, false, 'network must not hold the upload/memory lock');
    assert.equal(state.memoryRows[1][8], 'PENDING');
    assert.equal(state.memoryRows[1][5], '=A1');
  };
  context.askScreenshotAI(request);
  assert.equal(state.memoryRows[1][8], 'COMPLETE');
  assert.equal(state.memoryRows[1][6], 'Synthetic image answer');
  assert.equal(JSON.parse(state.memoryRows[1][7])[0], 'image');
  assert.equal(state.memoryRows[1].join('').includes('base64'), false);
  const before = state.fetches.length;
  const search = context.searchScreenshotMemory('Synthetic');
  assert.equal(search.results.length, 1);
  assert.equal(state.fetches.length, before, 'search must not send memory to any provider');
  context.reviewScreenshotMemory({ requestId: request.requestId, revised: '@human revised',
    notes: 'verified by a human', review: 'Approved' });
  assert.equal(state.memoryRows[1][6], 'Synthetic image answer');
  assert.equal(state.memoryRows[1][9], '@human revised');
  assert.equal(context.openScreenshotMemory(request.requestId).history.at(-1).content, '@human revised');
  assert.equal(context.openScreenshotMemory(request.requestId).history[0].content, '=A1');
  assert.equal(state.fetches.length, before);
  context.reviewScreenshotMemory({ requestId: request.requestId, revised: 'unapproved change', notes: '', review: 'Pending review' });
  assert.equal(context.openScreenshotMemory(request.requestId).history.at(-1).content, 'Synthetic image answer');
  assert.throws(() => context.askScreenshotAI(request), /already recorded/);
  assert.equal(state.fetches.length, before);
});

test('memory preserves leading apostrophes and formula-looking text exactly through Sheets API RAW writes', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  const request = aiRequest(); request.prompt = "'quoted question";
  state.apiBody.choices[0].message.content = '=NotAFormula';
  context.askScreenshotAI(request);
  assert.equal(context.openScreenshotMemory(request.requestId).history[0].content, "'quoted question");
  assert.equal(context.openScreenshotMemory(request.requestId).answer, '=NotAFormula');
  context.reviewScreenshotMemory({ requestId: request.requestId, revised: "'quoted revision", notes: '=NotAFormula', review: 'Approved' });
  assert.equal(context.openScreenshotMemory(request.requestId).history.at(-1).content, "'quoted revision");
  assert.equal(context.openScreenshotMemory(request.requestId).notes, '=NotAFormula');
  assert.equal(state.rawMemoryWrites, 4);
});

test('shared/corrupt memory and capacity limits prevent provider calls without creating replacements while uploads still work', () => {
  for (const modify of [
    state => { state.memoryPrivate = false; },
    state => { state.memoryEditors = ['other@example.test']; },
    state => { state.memoryRows[0][0] = 'changed header'; },
    state => { state.memoryRows.push(...Array.from({ length: 5000 }, () => Array(16).fill(''))); }
  ]) {
    const { context, state, request } = environment();
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
    modify(state);
    assert.throws(() => context.askScreenshotAI(aiRequest()), /memory|private|schema|5000/);
    assert.equal(state.fetches.length, 0);
    assert.equal(state.memoryCreates || 0, 0);
    context.saveScreenshotImage(request);
    assert.equal(state.files.length, 1);
  }
  const { context, state } = environment();
  delete state.properties.SCREENSHOT_MEMORY_SHEET_ID;
  assert.match(context.initializeScreenshotMemory().url, /private-memory/);
  assert.equal(state.properties.SCREENSHOT_MEMORY_SHEET_ID, 'memory');
});

test('first valid AI send creates private memory once under lock and records intent before contacting the provider', () => {
  const { context, state } = environment();
  delete state.properties.SCREENSHOT_MEMORY_SHEET_ID;
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  state.fetchHook = () => {
    assert.equal(state.lock, false, 'provider calls must not hold the memory lock');
    assert.equal(state.properties.SCREENSHOT_MEMORY_SHEET_ID, 'memory');
    assert.equal(state.memoryRows.at(-1)[8], 'PENDING');
  };
  context.askScreenshotAI(aiRequest());
  context.askScreenshotAI(aiRequest());
  assert.equal(state.memoryCreates, 1);
  assert.equal(state.memoryRows.length, 3);
  assert.equal(state.fetches.length, 2);
});

test('automatic memory initialization is only on valid authorized sends and failures prevent provider calls', () => {
  for (const change of [
    state => { state.active = ''; },
    state => { state.busy = true; },
    state => { state.memoryCreateFailure = true; },
    state => { delete state.properties.CGU_API_KEY; }
  ]) {
    const { context, state } = environment();
    delete state.properties.SCREENSHOT_MEMORY_SHEET_ID;
    state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
    change(state);
    assert.throws(() => context.askScreenshotAI(aiRequest()));
    assert.equal(state.fetches.length, 0);
    assert.equal(state.properties.SCREENSHOT_MEMORY_SHEET_ID, undefined);
  }
  const { context, state } = environment();
  delete state.properties.SCREENSHOT_MEMORY_SHEET_ID;
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  context.getScreenshotInbox();
  assert.equal(state.memoryCreates || 0, 0, 'page load must not create a sheet');
  assert.throws(() => context.askScreenshotAI({ ...aiRequest(), prompt: '' }));
  assert.equal(state.memoryCreates || 0, 0);
});

test('Google HTTP 402 gives safe billing guidance, records failure and never retries or changes providers', () => {
  const { context, state } = environment();
  state.properties.GEMINI_API_KEY = 'synthetic-google-key';
  state.apiStatus = 402;
  state.apiBody = 'private provider details ' + state.properties.GEMINI_API_KEY;
  const request = { ...aiRequest(), model: 'google:gemini-2.5-flash' };
  assert.throws(() => context.askScreenshotAI(request), /Google API HTTP 402.*預付點數/);
  assert.equal(state.fetches.length, 1);
  assert.match(state.fetches[0].url, /generativelanguage.googleapis.com/);
  assert.equal(state.memoryRows[1][8], 'FAILED_OR_UNCERTAIN');
  assert.match(state.memoryRows[1][14], /帳務/);
  assert.equal(state.memoryRows[1].join('').includes('private provider details'), false);
  assert.equal(state.memoryRows[1].join('').includes(state.properties.GEMINI_API_KEY), false);
  assert.throws(() => context.askScreenshotAI(request), /already recorded/);
  assert.equal(state.fetches.length, 1);
});

test('failed provider requests persist a safe uncertain status and are never reused as memory context', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  state.apiStatus = 401;
  const request = aiRequest();
  assert.throws(() => context.askScreenshotAI(request), /HTTP 401/);
  assert.equal(state.memoryRows[1][8], 'FAILED_OR_UNCERTAIN');
  assert.equal(state.memoryRows[1][6], '');
  assert.match(state.memoryRows[1][14], /HTTP 401/);
  assert.equal(state.memoryRows[1].join('').includes(state.properties.CGU_API_KEY), false);
  assert.throws(() => context.openScreenshotMemory(request.requestId), /completed request/);
  assert.throws(() => context.askScreenshotAI(request), /already recorded/);
  assert.equal(state.fetches.length, 1);
});

test('CGU text models reject image input but support text-only prompts; OpenAI routes to Responses without external fallback', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  assert.throws(() => context.askScreenshotAI({ ...aiRequest(), model: 'cgu:gpt-oss-120b' }), /text only/);
  assert.equal(state.fetches.length, 0);
  context.askScreenshotAI({ ...aiRequest(), model: 'cgu:gpt-oss-120b', fileIds: [] });
  assert.equal(JSON.parse(state.fetches[0].options.payload).model, 'gpt-oss-120b');
  state.apiBody = { status: 'completed', output: [{ type: 'message', role: 'assistant',
    content: [{ type: 'output_text', text: 'OpenAI synthetic answer' }] }] };
  const result = context.askScreenshotAI({ ...aiRequest(), model: 'cgu:gpt-6-luna',
    history: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }] });
  assert.equal(result.answer, 'OpenAI synthetic answer');
  const call = state.fetches[1];
  assert.equal(call.url, 'https://air.cgu.edu.tw/cgullmapi/v1/responses');
  const payload = JSON.parse(call.options.payload);
  assert.equal(payload.store, false);
  assert.equal(payload.input[1].content[0].type, 'output_text');
  assert.equal(payload.input[2].content[1].type, 'input_image');
  assert.equal(state.memoryRows[2][3], 'cgu');
  assert.equal(state.memoryRows[2][4], 'gpt-6-luna');
});

test('Google requests require a separate key and map images/history to inlineData and model roles without placing keys in URLs', () => {
  const { context, state } = environment();
  assert.throws(() => context.askScreenshotAI({ ...aiRequest(), model: 'google:gemini-2.5-flash' }), /GEMINI_API_KEY/);
  assert.equal(state.fetches.length, 0);
  state.properties.GEMINI_API_KEY = 'synthetic-google-key';
  state.apiBody = { candidates: [{ finishReason: 'STOP', content: { parts: [
    { thought: true, text: 'internal thought' }, { text: 'Google synthetic answer' }] } }] };
  const result = context.askScreenshotAI({ ...aiRequest(), model: 'google:gemini-2.5-flash',
    history: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }] });
  assert.equal(result.answer, 'Google synthetic answer');
  const call = state.fetches[0];
  assert.equal(call.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
  assert.equal(call.url.includes(state.properties.GEMINI_API_KEY), false);
  assert.equal(call.options.headers['x-goog-api-key'], state.properties.GEMINI_API_KEY);
  const payload = JSON.parse(call.options.payload);
  assert.equal(payload.contents[1].role, 'model');
  assert.equal(payload.contents[2].parts[1].inlineData.data, png.toString('base64'));
  assert.equal(state.memoryRows[1][3], 'google');
});

test('model refresh verifies account catalogues and excludes specialist Google models; cached model IDs survive reload', () => {
  const { context, state } = environment();
  state.properties.CGU_API_KEY = 'synthetic-key-not-a-real-credential';
  state.apiBody = { data: [{ id: 'gemma-4-26b-a4b-it' }, { id: 'unknown-specialist' }] };
  let config = context.refreshScreenshotModels();
  assert.equal(config.models.find(m => m.id === 'gpt-6-luna').configured, false);
  assert.equal(config.models.find(m => m.id === 'gemma-4-26b-a4b-it').configured, true);
  assert.equal(config.models.some(m => m.id === 'unknown-specialist'), false);
  delete state.properties.CGU_API_KEY;
  state.properties.GEMINI_API_KEY = 'synthetic-google-key';
  state.apiBody = { models: [
    { name: 'models/gemini-test-flash', supportedGenerationMethods: ['generateContent'], description: 'Synthetic fast model' },
    { name: 'models/gemini-test-tts', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-test-image', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-nano-banana-2.1', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3.5-transcribe', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-omni-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding', supportedGenerationMethods: ['embedContent'] }
  ] };
  config = context.refreshScreenshotModels();
  assert.equal(config.models.filter(m => m.provider === 'google').length, 1);
  assert.equal(context.getScreenshotInbox().ai.models.some(m => m.id === 'gemini-test-flash'), true);
  state.properties.SCREENSHOT_GOOGLE_MODELS = 'not JSON';
  assert.equal(context.getScreenshotInbox().ai.configured, false);
  assert.match(context.getScreenshotInbox().ai.error, /catalogue is invalid/);
});
