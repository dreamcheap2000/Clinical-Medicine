const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.join(__dirname, '../apps-script', name), 'utf8');
const rootId = '1Jk4N829WWcbFOVMDitXOVU5oTLSwch-c';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aCWQAAAAASUVORK5CYII=', 'base64');
const iterator = values => {
  let index = 0;
  return { hasNext: () => index < values.length, next: () => values[index++] };
};

test('normal clasp upload allowlist includes the screenshot server, HTML and menu', () => {
  const allowlist = source('.claspignore').split(/\r?\n/);
  for (const name of [
    'Screenshots.gs', 'ScreenshotDrafts.gs', 'CanvasFormat.gs', 'ScreenshotInbox.html', 'UI.gs'
  ]) {
    assert.ok(allowlist.includes(`!${name}`), `${name} must be uploaded`);
  }
});

function server(withLine = false) {
  const state = { authorized: true, authCalls: 0, lock: false, lookups: 0, files: [], folders: new Map(),
    lineRows: [[
      'message-1', false, 'U' + '1'.repeat(32), new Date('2026-11-30T08:00:00+08:00'),
      'TEST USER', '合成問題', '', '', '', '', 'event-1'
    ]], lineStatuses: {} };
  function folder(id, name, parents = []) {
    const result = {
      id, name, parents, trashed: false,
      getId: () => id, getName: () => name, isTrashed: () => result.trashed,
      getUrl: () => `https://drive.google.com/drive/folders/${id}`,
      getParents: () => iterator(result.parents.map(parent => state.folders.get(parent))),
      getFolders: () => iterator([...state.folders.values()].filter(item => item.parents.includes(id))),
      getFoldersByName: name => iterator([...state.folders.values()].filter(item =>
        item.parents.includes(id) && item.name === name)),
      createFolder(name) {
        assert.ok(state.lock);
        return folder(`group-${state.folders.size}`, name, [id]);
      },
      createFile(blob) {
        assert.ok(state.lock);
        const fileId = `file-${state.files.length}`;
        const file = { id: fileId, folderId: id, ...blob };
        state.files.push(file);
        return screenshotFile(file);
      },
      setSharing() { assert.fail('Sharing must not be changed'); }
    };
    state.folders.set(id, result);
    return result;
  }
  const root = folder(rootId, 'LINE');
  folder('group', '衛教', [rootId]);
  folder('outside', 'Outside');
  folder('nested', 'Nested', ['group']);
  const screenshotFile = file => ({
    getId: () => file.id, getName: () => file.name, isTrashed: () => false,
    getMimeType: () => file.mimeType || 'image/png',
    getUrl: () => `https://drive.google.com/file/d/${file.id}/view`,
    getParents: () => iterator([state.folders.get(file.folderId)])
  });
  const lineSheet = {
    getLastRow: () => state.lineRows.length + 1,
    getRange(row, column, height = 1, width = 1) {
      const read = (r, c) => row === 1 ? '' : (state.lineRows[row - 2 + r] || [])[column - 1 + c] ?? '';
      return {
        getValues: () => Array.from({ length: height }, (_, r) =>
          Array.from({ length: width }, (_, c) => read(r, c))),
        getValue: () => read(0, 0),
        setValue(value) {
          state.lineRows[row - 2] ||= [];
          state.lineRows[row - 2][column - 1] = value;
        },
        getRichTextValue: () => null
      };
    }
  };
  const context = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    phcepAuthorizeClinician_() {
      state.authCalls++;
      if (!state.authorized) throw new Error('Trusted clinician required.');
    },
    phcepWithLock_(fn) {
      assert.equal(state.lock, false);
      state.lock = true;
      try { return fn(); } finally { state.lock = false; }
    },
    DriveApp: {
      getFolderById(id) { state.lookups++; return state.folders.get(id); },
      getFileById(id) {
        state.lookups++;
        const file = state.files.find(item => item.id === id);
        if (!file) throw new Error('File not found.');
        return screenshotFile(file);
      }
    },
    Utilities: {
      base64Decode: value => [...Buffer.from(value, 'base64')],
      base64Encode: value => Buffer.from(value).toString('base64'),
      newBlob: (bytes, mimeType, name) => ({ bytes, mimeType, name })
    },
    HtmlService: { createHtmlOutputFromFile(name) {
      assert.equal(name, 'ScreenshotInbox');
      return { setWidth() { return this; }, setHeight() { return this; } };
    } },
    SpreadsheetApp: { getUi: () => ({ showModalDialog() { state.opened = true; } }), flush() {} },
    Session: { getScriptTimeZone: () => 'Asia/Taipei' }
  });
  if (withLine) {
    context.phcepSpreadsheet_ = () => ({
      getSheetByName: name => name === 'LINE對話' ? lineSheet : null
    });
    context.phcepDigest_ = value => require('node:crypto').createHash('sha256').update(value).digest('hex');
    context.phcepPlainText_ = value => String(value || '').replace(/^'/, '');
    context.phcepLineLayout_ = () => ({ status: 19 });
    context.phcepLinkedText_ = value => String(value || '').replace(/^'/, '');
    context.phcepRichLinks_ = value => [...String(value || '').matchAll(/https?:\/\/[^\s]+/g)]
      .map(match => match[0]);
    context.phcepDriveFileId_ = value => {
      const match = /\/file\/d\/([A-Za-z0-9_-]+)/.exec(String(value || ''));
      return match ? match[1] : '';
    };
    context.phcepSetLinkedText_ = (cell, value) => { cell.setValue(value); };
    context.phcepSetLineStatus_ = (sheet, row, layout, text) => {
      state.lineStatuses[row] = text;
    };
    context.phcepSyncCollectedRow_ = () => true;
    context.phcepRefreshOverview_ = () => ({});
  }
  vm.runInContext(source('UI.gs'), context);
  context.phcepAuthorizeClinician_ = function() {
    state.authCalls++;
    if (!state.authorized) throw new Error('Trusted clinician required.');
  };
  vm.runInContext(source('Screenshots.gs'), context);
  const request = changes => ({ name: '截圖', mimeType: 'image/png', base64: png.toString('base64'), groupId: '', ...changes });
  return { state, context, root, request };
}

test('every screenshot endpoint authorizes before Drive access or displaying UI', () => {
  const { state, context, request } = server();
  state.authorized = false;
  for (const [name, args] of [
    ['openScreenshotInbox', []], ['getScreenshotInbox', []],
    ['createScreenshotGroup', ['name']], ['saveScreenshotImage', [request()]],
    ['queueScreenshotLineDraft', [{ targetId: 'a'.repeat(64), fileIds: ['file-0'] }]]
  ]) assert.throws(() => context[name](...args), /Trusted clinician/);
  assert.equal(state.lookups, 0);
  assert.equal(state.opened, undefined);
});

test('dialog opens, lists only immediate live groups, and creates/selects groups without sharing changes', () => {
  const { state, context } = server();
  context.openScreenshotInbox();
  assert.ok(state.opened);
  state.folders.get('group').trashed = true;
  assert.equal(context.getScreenshotInbox().groups.length, 0);
  state.folders.get('group').trashed = false;
  assert.equal(context.getScreenshotInbox().groups.length, 1);
  const group = context.createScreenshotGroup(' 新群組 ');
  assert.equal(group.name, '新群組');
  assert.deepEqual(state.folders.get(group.id).parents, [rootId]);
  assert.throws(() => context.createScreenshotGroup('新群組'), /同名/);
  assert.throws(() => context.createScreenshotGroup('../bad'), /名稱/);
});

test('separate and grouped uploads preserve bytes, normalize extensions and never overwrite names', () => {
  const { state, context, request } = server();
  const first = context.saveScreenshotImage(request({ name: ' image.JPEG ' }));
  assert.equal(first.name, 'image.png');
  context.saveScreenshotImage(request({ name: 'image.png' }));
  context.saveScreenshotImage(request({ groupId: 'group', name: 'group shot' }));
  assert.equal(state.files.length, 3);
  assert.deepEqual(state.files.map(file => file.folderId), [rootId, rootId, 'group']);
  assert.deepEqual(Buffer.from(state.files[0].bytes), png);
  const jpeg = Buffer.from([255, 216, 255, 224, 0, 0, 255, 217]);
  const result = context.saveScreenshotImage(request({ name: 'photo.PNG', mimeType: 'image/jpeg', base64: jpeg.toString('base64') }));
  assert.equal(result.name, 'photo.jpg');
});

test('invalid format, empty/invalid/oversize payloads, and invalid names fail without creating files', () => {
  const { state, context, request } = server();
  for (const change of [
    { mimeType: 'image/svg+xml' }, { base64: '' }, { base64: 'abcd===' },
    { base64: '!!!!' }, { base64: 'a===' }, { base64: 'AB==' },
    { base64: Buffer.from('<html>').toString('base64') },
    { mimeType: 'image/jpeg' }, { name: '' }, { name: 'a/b' },
    { name: '..' }, { name: 'a\\b' }, { name: '\0x' }, { name: 'a'.repeat(161) },
    { base64: Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64') }
  ]) assert.throws(() => context.saveScreenshotImage(request(change)));
  assert.equal(state.files.length, 0);
});

test('canonical Screenshot Drop queues saved files to one LINE draft without sending', () => {
  const { state, context, request } = server(true);
  const file = context.saveScreenshotImage(request({ name: 'Synthetic screenshot' }));
  const inbox = context.getScreenshotInbox();
  assert.equal(inbox.line.enabled, true);
  assert.equal(inbox.line.targets.length, 1);
  assert.ok(!JSON.stringify(inbox.line.targets).includes('U' + '1'.repeat(32)));
  assert.ok(!JSON.stringify(inbox.line.targets).includes('合成問題'));
  const target = inbox.line.targets[0];
  const queued = context.queueScreenshotLineDraft({ targetId: target.id, fileIds: [file.id] });
  assert.equal(queued.sent, false);
  assert.equal(queued.added, 1);
  assert.match(state.lineRows[0][8], /Synthetic screenshot/);
  assert.match(state.lineRows[0][8], /drive\.google\.com\/file\/d\/file-0/);
  assert.match(state.lineStatuses[2], /尚未發送/);
  assert.equal(context.queueScreenshotLineDraft({ targetId: target.id, fileIds: [file.id] }).added, 0);
  assert.throws(() => context.queueScreenshotLineDraft({
    targetId: target.id, fileIds: Array.from({ length: 6 }, () => file.id)
  }), /invalid/);
  state.files.find(item => item.id === file.id).mimeType =
    'application/vnd.google-apps.spreadsheet';
  assert.throws(() => context.queueScreenshotLineDraft({
    targetId: target.id, fileIds: [file.id]
  }), /不支援/);
  state.files.find(item => item.id === file.id).mimeType = 'image/png';
  state.lineRows[0][10] = 'changed-event';
  assert.throws(() => context.queueScreenshotLineDraft({
    targetId: target.id, fileIds: [file.id]
  }), /changed or is ambiguous/);
});

test('standalone Screenshot Drop never exposes LINE targets or a LINE draft queue', () => {
  const { context } = server();
  assert.equal(context.getScreenshotInbox().line, undefined);
  assert.throws(() => context.queueScreenshotLineDraft({
    targetId: 'a'.repeat(64), fileIds: ['file-0']
  }), /Run setupPHCEP/);
});

test('exactly 5 MB is accepted without regex stack overflow; one byte more is refused', () => {
  const { state, context, request } = server();
  const bytes = Buffer.alloc(5 * 1024 * 1024);
  png.copy(bytes);
  context.saveScreenshotImage(request({ base64: bytes.toString('base64') }));
  assert.equal(state.files[0].bytes.length, bytes.length);
  assert.throws(() => context.saveScreenshotImage(request({
    base64: Buffer.concat([bytes, Buffer.from([0])]).toString('base64')
  })));
});

test('root/group trash, moved/nested/unrelated groups and missing group identifiers are refused', () => {
  const { state, context, root, request } = server();
  for (const groupId of ['outside', 'nested', undefined, '../group']) {
    assert.throws(() => context.saveScreenshotImage(request({ groupId })));
  }
  state.folders.get('group').parents = [];
  assert.throws(() => context.saveScreenshotImage(request({ groupId: 'group' })), /移動或刪除/);
  state.folders.get('group').parents = [rootId];
  state.folders.get('group').trashed = true;
  assert.throws(() => context.saveScreenshotImage(request({ groupId: 'group' })), /移動或刪除/);
  root.trashed = true;
  assert.throws(() => context.getScreenshotInbox(), /垃圾桶/);
  assert.throws(() => context.createScreenshotGroup('test'), /垃圾桶/);
  assert.equal(state.files.length, 0);
});

function matches(element, selector) {
  return selector.split(',').some(part => {
    const m = /^([a-z0-9]*)(?:\.([\w-]+))?(?:\[([\w-]+)(?:="([^"]*)")?\])?$/i.exec(part.trim());
    if (!m) return false;
    if (m[1] && element.tag !== m[1].toLowerCase()) return false;
    if (m[2] && !element.classList.contains(m[2])) return false;
    if (m[3]) {
      const key = m[3].startsWith('data-') ? m[3].slice(5) : m[3];
      const value = m[3].startsWith('data-') ? element.dataset[key] : element[key];
      if (value === undefined || value === null || (m[4] !== undefined && String(value) !== m[4])) return false;
    }
    return true;
  });
}

const noopContext = () => new Proxy({ measureText: text => ({ width: String(text).length * 9 }) }, {
  get: (target, name) => name in target ? target[name] : () => {}
});

class Element {
  constructor(tag = '') {
    this.tag = tag; this.tagName = tag.toUpperCase(); this.children = []; this.events = {}; this.dataset = {}; this.style = {};
    this.value = ''; this.disabled = false; this.hidden = false; this.textContent = '';
    const classes = new Set();
    this.classList = { add: (...names) => names.forEach(n => classes.add(n)), remove: (...names) => names.forEach(n => classes.delete(n)),
      toggle: (name, force) => { const on = force === undefined ? !classes.has(name) : force; if (on) classes.add(name); else classes.delete(name); return on; },
      contains: name => classes.has(name) };
    Object.defineProperty(this, 'className', { get: () => [...classes].join(' '),
      set: value => { classes.clear(); String(value).split(/\s+/).filter(Boolean).forEach(n => classes.add(n)); } });
  }
  get nodeType() { return this.tag === 'text' ? 3 : 1; }
  get nodeValue() { return this.textContent; }
  // Elements whose text was set via textContent expose it as one synthetic text child, like the DOM.
  get childNodes() {
    if (this.children.length || this.tag === 'text' || !this.textContent) return this.children;
    const text = new Element('text'); text.textContent = this.textContent; text.parent = this; return [text];
  }
  get parentNode() { return this.parent; }
  append(...children) { children.forEach(child => { child.parent = this; this.children.push(child); }); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  replaceWith(other) { const list = this.parent.children; other.parent = this.parent; list.splice(list.indexOf(this), 1, other); }
  addEventListener(name, fn) { const previous = this.events[name]; this.events[name] = previous ? event => { previous(event); return fn(event); } : fn; }
  add(child) { this.append(child); }
  insertBefore(child, before) { child.parent = this; const index = this.children.indexOf(before); this.children.splice(index < 0 ? this.children.length : index, 0, child); }
  dispatchEvent(event) { if (this.events[event.type]) this.events[event.type](event); }
  getBoundingClientRect() { return { left: 0, top: 0, width: 2400, height: 1800 }; }
  setPointerCapture() {}
  getContext() { return noopContext(); }
  toDataURL() { return 'data:image/png;base64,' + png.toString('base64'); }
  setAttribute(name, value) { this[name] = value; }
  getAttribute(name) { return this[name] === undefined ? null : this[name]; }
  closest(selector) { let node = this; while (node && node.tag !== undefined) { if (matches(node, selector)) return node; node = node.parent; } return null; }
  contains(other) { while (other) { if (other === this) return true; other = other.parent; } return false; }
  descendants() { return this.children.flatMap(child => [child, ...child.descendants()]); }
  querySelector(selector) { return this.descendants().find(child => matches(child, selector)) || null; }
  focus() { this.focused = true; }
  blur() { this.focused = false; }
  select() { this.selected = true; }
  scrollIntoView() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  querySelectorAll(selector) {
    if (selector) return this.descendants().filter(child => matches(child, selector));
    return this.children.flatMap(child => [child, ...child.querySelectorAll()]).filter(child => child.tag === 'button');
  }
  click() { if (!this.disabled && this.events.click) return this.events.click(); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); }
}

async function client(handlers = {}, canvas = false) {
  const ids = [...source('ScreenshotInbox.html').matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  elements.mode.value = 'separate';
  elements.aiTask.value = 'text';
  elements.includeHistory.checked = true;
  elements.canvasTool.value = 'move'; elements.inkColor.value = '#174ea6'; elements.inkWidth.value = '4';
  elements.canvasName.value = 'Canvas';
  elements.workPanel.hidden = false;
  const documentEvents = {};
  const calls = [];
  const document = {
    getElementById: id => elements[id], createElement: tag => new Element(tag),
    createTextNode: text => Object.assign(new Element('text'), { textContent: text }),
    addEventListener: (name, fn) => { documentEvents[name] = fn; },
    querySelectorAll: () => elements.items.children.flatMap(li => [li.children[1].children[1], li.children[2]])
  };
  function runner(success, failure) {
    return new Proxy({}, { get: (_, name) => {
      if (name === 'withSuccessHandler') return fn => runner(fn, failure);
      if (name === 'withFailureHandler') return fn => runner(success, fn);
      return (...args) => {
        calls.push({ name, args });
        Promise.resolve().then(() => {
          if (handlers[name]) return handlers[name](...args);
          if (name === 'getScreenshotInbox') return {
            groups: [{ id: 'group', name: '衛教' }], url: 'https://drive.google.com/folder', maxBytes: 5 * 1024 * 1024
          };
          if (name === 'saveScreenshotImage') return { id: 'image' + calls.length, name: `${args[0].name}.png`, url: 'https://drive.google.com/file/view' };
          if (name === 'createScreenshotGroup') return { id: 'new', name: args[0] };
          assert.fail(`Unexpected RPC: ${name}`);
        }).then(success, failure);
      };
    } });
  }
  const context = vm.createContext({
    crypto: require('node:crypto').webcrypto,
    confirm: () => true,
    document, window: { addEventListener() {}, open: (...args) => calls.push({ name: 'open', args }) }, google: { script: { run: runner() } },
    Option: class extends Element { constructor(text, value) { super('option'); this.textContent = text; this.value = value; } },
    Blob, Event, setTimeout, ClipboardItem: class { constructor(content) { this.content = content; } },
    Image: class {
      constructor() { this.width = 16; this.height = 16; }
      set src(value) { queueMicrotask(() => value.includes('INVALID') ? this.onerror() : this.onload()); }
    },
    fetch: async () => ({ blob: async () => new Blob([png], { type: 'image/png' }) }),
    navigator: { clipboard: {
      writeText: async text => { calls.push({ name: 'clipboard', args: [text] }); },
      write: async content => { calls.push({ name: 'clipboardItems', args: [content] }); }
    } },
    URL: { createObjectURL: () => 'blob:preview', revokeObjectURL() {} },
    FileReader: class {
      readAsDataURL(file) { this.result = `data:${file.type};base64,${png.toString('base64')}`; this.onload(); }
    }
  });
  let script = source('ScreenshotInbox.html').match(/<script>([\s\S]*?)<\/script>/)[1];
  if (!canvas) script = script.replace(
    /\/\* PHCEP_SCREENSHOT_WORKSPACE_START \*\/[\s\S]*?\/\* PHCEP_SCREENSHOT_WORKSPACE_END \*\//,
    '');
  vm.runInContext(script, context);
  if (canvas) context.workspace = vm.runInContext('workspace', context);
  const settle = async () => { await new Promise(resolve => setImmediate(resolve)); };
  await settle();
  const paste = files => {
    const event = { clipboardData: { items: files.map(file => ({
      kind: 'file', type: file.type, getAsFile: () => file
    })) }, preventDefault() { this.prevented = true; } };
    documentEvents.paste(event);
    return event;
  };
  const image = (size = png.length) => ({ type: 'image/png', size });
  return { context, elements, documentEvents, calls, settle, paste, image };
}

test('paste queues images in order, auto-selects first name and saves named separate images via Ctrl+Enter', async () => {
  const h = await client();
  assert.equal(h.paste([h.image(), h.image()]).prevented, true);
  await h.settle();
  assert.equal(h.elements.items.children.length, 2);
  const firstInput = h.elements.items.children[0].children[1].children[1];
  assert.ok(firstInput.focused && firstInput.selected);
  firstInput.value = 'my screenshot';
  h.documentEvents.keydown({ ctrlKey: true, key: 'Enter', preventDefault() {} });
  await h.settle();
  const saves = h.calls.filter(call => call.name === 'saveScreenshotImage');
  assert.equal(saves.length, 2);
  assert.equal(saves[0].args[0].name, 'my screenshot');
  assert.equal(saves[0].args[0].groupId, '');
  assert.match(h.elements.status.textContent, /已儲存 2/);
  assert.equal(firstInput.disabled, false, 'saved material names remain editable for explicit Drive rename');
  assert.equal(h.elements.save.disabled, true);
});

test('existing/new groups are selected explicitly and unsaved group text prevents misfiling', async () => {
  const h = await client();
  h.paste([h.image()]);
  await h.settle();
  h.elements.mode.value = 'group';
  h.elements.group.value = 'group';
  h.elements.newGroup.value = 'new group';
  await h.context.save();
  assert.equal(h.calls.filter(call => call.name === 'saveScreenshotImage').length, 0);
  await h.elements.createGroup.events.click();
  assert.equal(h.elements.group.value, 'new');
  assert.equal(h.elements.newGroup.value, '');
  await h.context.save();
  assert.equal(h.calls.find(call => call.name === 'saveScreenshotImage').args[0].groupId, 'new');
});

test('canvas keeps filenames and save choices visible, saves only checked materials and explicitly renames saved Drive files', async () => {
  const h = await canvasClient({
    renameScreenshotSource: request => ({ id: request.id, name: request.name + '.png', url: 'https://drive.google.com/file/view' })
  });
  h.paste([Object.assign(h.image(), { name: 'image.png' }), Object.assign(h.image(), { name: 'synthetic.png' })]);
  await h.settle();
  assert.equal(h.elements.materialsDetails.open, true);
  const [first, second] = h.elements.items.children.map(li => li.children[1]);
  assert.equal(first.children[1].value, 'image');
  assert.equal(second.children[1].value, 'synthetic');
  const secondSave = second.children[4].children[0];
  secondSave.checked = false; secondSave.events.change();
  first.children[1].value = 'Chosen screenshot';
  await h.elements.save.events.click(); await h.settle();
  const saves = h.calls.filter(call => call.name === 'saveScreenshotImage');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].args[0].name, 'Chosen screenshot');
  assert.equal(second.children[1].value, 'synthetic');
  const rename = first.children[first.children.length - 1];
  assert.equal(rename.hidden, false);
  first.children[1].value = 'Updated screenshot'; first.children[1].events.input();
  assert.equal(rename.disabled, false);
  await rename.events.click(); await h.settle();
  const request = h.calls.find(call => call.name === 'renameScreenshotSource').args[0];
  assert.equal(request.expectedName, 'Chosen screenshot.png');
  assert.equal(first.children[1].value, 'Updated screenshot.png');
  assert.equal(h.calls.filter(call => call.name === 'saveScreenshotImage').length, 1, 'rename never creates a new file');
});

test('partial save preserves successes and unsent items, blocks retry of uncertain upload', async () => {
  let attempted = 0;
  const h = await client({ saveScreenshotImage(request) {
    attempted++;
    if (attempted === 2) throw new Error('Network failed');
    return { name: request.name, url: 'https://drive.google.com/file/view' };
  } });
  h.paste([h.image(), h.image(), h.image()]);
  await h.settle();
  await h.context.save();
  assert.equal(attempted, 2);
  assert.match(h.elements.status.textContent, /已確認儲存 1/);
  assert.match(h.elements.items.children[1].children[1].children[2].textContent, /結果未確認/);
  await h.context.save();
  assert.equal(attempted, 3);
  assert.match(h.elements.count.textContent, /待存 0 項 \/ 已存 2 項/);
});

test('canonical screenshot workspace queues checked saved files to a LINE draft and never sends', async () => {
  const h = await client({
    getScreenshotInbox: () => ({
      groups: [], url: 'https://drive.google.com/folder', maxBytes: 5 * 1024 * 1024,
      line: { enabled: true, targets: [{ id: 'a'.repeat(64), label: '2026-11-30 08:00｜TEST USER' }] }
    }),
    saveScreenshotImage: request => ({ id: 'file-123', name: request.name + '.png',
      url: 'https://drive.google.com/file/d/file-123/view' }),
    queueScreenshotLineDraft: () => ({
      added: 1, draftUpdated: true, sent: false,
      message: '已加入 1 個截圖／檔案連結至 I 欄草稿；尚未發送。'
    })
  });
  assert.equal(h.elements.lineDraftPanel.hidden, false);
  assert.equal(h.elements.lineTarget.children.length, 1);
  h.paste([h.image()]);
  await h.settle();
  await h.context.save();
  const item = h.elements.items.children[0];
  const lineChoice = item.descendants().find(element =>
    element.getAttribute('aria-label') && /加入 LINE 草稿/.test(element.getAttribute('aria-label')));
  assert.ok(lineChoice);
  assert.equal(lineChoice.disabled, false);
  h.elements.lineAll.events.click();
  h.elements.lineTarget.value = 'a'.repeat(64);
  h.elements.lineTarget.events.change();
  assert.equal(h.elements.lineQueue.disabled, false);
  await h.elements.lineQueue.events.click();
  await h.settle();
  const calls = h.calls.filter(call => call.name === 'queueScreenshotLineDraft');
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args[0])), {
    targetId: 'a'.repeat(64), fileIds: ['file-123']
  });
  assert.match(h.elements.lineDraftStatus.textContent, /尚未發送/);
  assert.equal(h.calls.some(call => /sendSelectedDraft|phcepPush/i.test(call.name)), false);
});

test('canonical screenshot UI exposes the shared notebook canvas and a three-step quick workflow', async () => {
  const h = await client({
    getScreenshotInbox: () => ({
      groups: [], url: 'https://drive.google.com/folder', maxBytes: 5 * 1024 * 1024,
      workspace: { text: true, drive: true, canvas: true },
      line: { enabled: true, targets: [{ id: 'a'.repeat(64), label: '最近對話' }] }
    })
  }, true);
  assert.equal(h.elements.canvasPanel.hidden, false);
  assert.equal(h.elements.quickText.hidden, false);
  assert.equal(h.elements.quickLine.disabled, false);
  assert.equal(h.elements.quickFiles.disabled, false);
  h.elements.quickText.events.click();
  assert.equal(h.elements.items.children.length, 1);
  assert.match(h.elements.items.children[0].children[1].children[8].value, /^$/);
});

test('paste limits match exact count/size/total thresholds and text pastes are not intercepted', async () => {
  const h = await client();
  const textEvent = { clipboardData: { items: [{ kind: 'string', type: 'text/plain' }] },
    preventDefault() { assert.fail('Text paste must stay native'); } };
  h.documentEvents.paste(textEvent);
  h.paste([h.image(5 * 1024 * 1024 + 1), { type: 'image/svg+xml', size: 20 }]);
  await h.settle();
  assert.equal(h.elements.items.children.length, 0);
  h.paste(Array.from({ length: 6 }, () => h.image(5 * 1024 * 1024)));
  await h.settle();
  assert.equal(h.elements.items.children.length, 5);
  assert.match(h.elements.status.textContent, /超過限制/);
  const more = await client();
  more.paste(Array.from({ length: 21 }, () => more.image()));
  await more.settle();
  assert.equal(more.elements.items.children.length, 20);
});

test('paste batches serialize without losing images and concurrent save is prevented', async () => {
  let release;
  const h = await client({ saveScreenshotImage: request => new Promise(resolve => {
    release = () => resolve({ name: request.name, url: 'https://drive.google.com/file/view' });
  }) });
  h.paste([h.image()]);
  h.paste([h.image()]);
  await h.settle();
  assert.equal(h.elements.items.children.length, 2);
  const saving = h.context.save();
  await h.settle();
  h.paste([h.image()]);
  await h.context.save();
  assert.equal(h.calls.filter(call => call.name === 'saveScreenshotImage').length, 1);
  release();
  await h.settle();
  release();
  await saving;
  assert.equal(h.elements.items.children.length, 2);
});

function clientAIConfig() {
  return { configured: true, memoryConfigured: true, model: 'gemma-4-26b-a4b-it',
    models: [{ provider: 'cgu', id: 'gemma-4-26b-a4b-it', configured: true, vision: true, group: 'CGU', hint: 'Vision' }] };
}

test('AI UI sends selected saved screenshots on Enter, preserves turn order, permits selection changes and copies plain text', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], url: 'https://drive.google.com/folder', maxBytes: 5 * 1024 * 1024,
      ai: clientAIConfig() }),
    askScreenshotAI: () => ({ answer: '<script>untrusted answer</script>', model: 'gemma-4-26b-a4b-it', truncated: false,
      memoryUrl: 'https://docs.google.com/spreadsheets/d/private/edit' })
  });
  assert.equal(h.elements.aiPanel.hidden, false);
  h.paste([h.image(), h.image()]); await h.settle();
  const choice = h.elements.items.children[0].children[1].children[3].children[0];
  assert.equal(choice.disabled, false, 'unsaved screenshots can be sent to AI before upload');
  h.elements.items.children[1].children[1].children[3].children[0].checked = false;
  await h.context.save();
  assert.equal(choice.disabled, false);
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 0);
  choice.checked = true; choice.events.change();
  h.elements.aiPrompt.value = 'First question'; h.elements.aiPrompt.events.input();
  assert.equal(h.elements.aiSend.disabled, false);
  h.elements.aiPrompt.events.keydown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  await h.settle();
  const first = h.calls.find(call => call.name === 'askScreenshotAI').args[0];
  assert.equal(first.fileIds.length, 1);
  assert.equal(first.model, 'cgu:gemma-4-26b-a4b-it');
  assert.ok(first.requestId && first.conversationId);
  assert.equal(choice.disabled, false);
  assert.equal(h.elements.aiMessages.children[1].children[1].tag, 'text');
  await h.elements.aiCopy.events.click();
  assert.equal(h.calls.at(-1).args[0], '<script>untrusted answer</script>');
  h.elements.aiPrompt.value = 'Follow-up'; h.elements.aiPrompt.events.input();
  await h.elements.aiSend.events.click();
  const second = h.calls.filter(call => call.name === 'askScreenshotAI').at(-1).args[0];
  assert.equal(second.history[0].content, 'First question');
  assert.equal(second.history[1].role, 'assistant');
  h.elements.aiReset.events.click();
  assert.equal(choice.disabled, false);
  assert.equal(h.elements.aiMessages.children.length, 0);
  assert.equal(h.elements.aiCopy.disabled, true);
});

test('AI failure keeps saved images and question and never retries or creates a conversation turn', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], url: 'https://drive.google.com/folder', maxBytes: 5 * 1024 * 1024,
      ai: clientAIConfig() }),
    askScreenshotAI: () => { throw new Error('CGU API returned HTTP 429'); }
  });
  h.paste([h.image()]); await h.settle(); await h.context.save();
  const choice = h.elements.items.children[0].children[1].children[3].children[0];
  choice.checked = true; choice.events.change();
  h.elements.aiPrompt.value = 'Keep this question';
  h.elements.aiPrompt.events.input();
  await h.elements.aiSend.events.click();
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 1);
  assert.equal(h.elements.aiMessages.children.length, 0);
  assert.equal(h.elements.aiPrompt.value, 'Keep this question');
  assert.equal(h.elements.items.children.length, 1);
  assert.match(h.elements.aiStatus.textContent, /429/);
});

test('Enter does not send during IME composition or Shift+Enter; unconfigured providers and text/image mismatches stay blocked', async () => {
  const config = clientAIConfig();
  config.models.push({ provider: 'cgu', id: 'text-only', configured: true, vision: false, group: 'CGU', hint: 'Text only' },
    { provider: 'google', id: 'gemini-test', configured: false, vision: true, group: 'Google', hint: 'Needs key' });
  const h = await client({ getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: config }) });
  h.elements.aiPrompt.value = 'Text-only question'; h.elements.aiPrompt.events.input();
  assert.equal(h.elements.aiSend.disabled, false, 'text-only questions need not select a screenshot');
  for (const event of [{ shiftKey: true }, { isComposing: true }, { keyCode: 229 }]) {
    h.elements.aiPrompt.events.keydown({ key: 'Enter', ...event,
      preventDefault() { assert.fail('Native newline/composition should be preserved'); } });
  }
  h.elements.aiPrompt.events.compositionstart();
  h.elements.aiPrompt.events.keydown({ key: 'Enter',
    preventDefault() { assert.fail('Composition must not send'); } });
  h.elements.aiPrompt.events.compositionend();
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 0);
  h.elements.aiModel.value = 'google:gemini-test'; h.elements.aiModel.events.change();
  assert.equal(h.elements.aiSend.disabled, true);
  h.paste([h.image()]); await h.settle(); await h.context.save();
  const choice = h.elements.items.children[0].children[1].children[3].children[0];
  choice.checked = true;
  h.elements.aiModel.value = 'cgu:text-only'; h.elements.aiModel.events.change();
  assert.equal(h.elements.aiSend.disabled, true);
  choice.checked = false; choice.events.change();
  assert.equal(h.elements.aiSend.disabled, false);
});

test('optional memory inspection never gates AI; search never sends AI, and reopening selects prior context with separate HITL edits', async () => {
  const config = clientAIConfig(); config.memoryConfigured = false;
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: config }),
    initializeScreenshotMemory: () => ({ url: 'https://docs.google.com/spreadsheets/d/private-memory/edit' }),
    searchScreenshotMemory: () => ({ url: 'https://docs.google.com/spreadsheets/d/private-memory/edit',
      results: [{ requestId: 'record-id', model: 'gemma', state: 'COMPLETE', review: 'Pending review', prompt: 'Prior prompt' }] }),
    openScreenshotMemory: () => ({ history: [{ role: 'user', content: 'Prior prompt' }, { role: 'assistant', content: 'Prior answer' }],
      fileIds: ['prior-image'], model: 'cgu:gemma-4-26b-a4b-it', requestId: 'record-id',
      answer: 'Prior answer', revised: '', review: 'Pending review', notes: '' }),
    reviewScreenshotMemory: request => ({ requestId: request.requestId, review: request.review })
  });
  h.elements.aiPrompt.value = 'Question'; h.elements.aiPrompt.events.input();
  assert.equal(h.elements.aiSend.disabled, false);
  await h.elements.aiMemoryCreate.events.click();
  assert.equal(h.elements.aiSend.disabled, false);
  await h.elements.aiMemorySearch.events.click();
  assert.equal(h.elements.aiMessages.children.length, 0);
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 0);
  await h.elements.aiMemoryResults.children[0].children[1].events.click();
  assert.equal(h.elements.aiMessages.children.length, 2);
  assert.equal(h.elements.aiReview.hidden, false);
  h.elements.aiRevised.value = 'Human revised';
  h.elements.aiReviewState.value = 'Approved';
  await h.elements.aiReviewSave.events.click();
  const request = h.calls.find(call => call.name === 'reviewScreenshotMemory').args[0];
  assert.equal(request.revised, 'Human revised');
  assert.equal(request.review, 'Approved');
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 0);
  h.elements.aiReset.events.click();
  assert.equal(h.elements.aiMessages.children.length, 0);
  assert.match(h.elements.aiStatus.textContent, /保留/);
});

test('first image prompt sends directly without a separate memory RPC even when page config says memory is missing', async () => {
  const config = clientAIConfig(); config.memoryConfigured = false;
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: config }),
    askScreenshotAI: () => ({ answer: 'First answer', model: 'gemma', memoryUrl: 'https://docs.google.com/private' })
  });
  h.paste([h.image()]); await h.settle();
  h.elements.aiPrompt.value = 'First image question'; h.elements.aiPrompt.events.input();
  assert.equal(h.elements.aiSend.disabled, false);
  h.elements.aiPrompt.events.keydown({ key: 'Enter', preventDefault() {}, stopPropagation() {} });
  await h.settle();
  assert.equal(h.calls.filter(call => call.name === 'initializeScreenshotMemory').length, 0);
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 1);
  assert.equal(h.elements.aiMemoryLink.hidden, false);
  assert.match(h.elements.aiConfig.textContent, /自動記錄/);
});

test('Google billing failure preserves images and prompt and offers campus selection without automatically sending', async () => {
  const config = clientAIConfig();
  config.models.push({ provider: 'google', id: 'gemini-test', configured: true, vision: true, group: 'Google' });
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: config }),
    askScreenshotAI: () => { throw new Error('Google API HTTP 402（Payment Required）：預付點數不足。'); }
  });
  h.paste([h.image()]); await h.settle();
  h.elements.aiModel.value = 'google:gemini-test';
  h.elements.aiPrompt.value = 'Keep my prompt'; h.elements.aiPrompt.events.input();
  await h.elements.aiSend.events.click();
  assert.equal(h.elements.aiBillingActions.hidden, false);
  assert.equal(h.elements.aiPrompt.value, 'Keep my prompt');
  assert.equal(h.elements.items.children.length, 1);
  assert.equal(h.elements.aiModel.value, 'google:gemini-test');
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 1);
  await h.elements.aiUseCampus.events.click();
  assert.equal(h.elements.aiModel.value, 'cgu:gemma-4-26b-a4b-it');
  assert.equal(h.elements.aiPrompt.value, 'Keep my prompt');
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 1);
  assert.match(h.elements.aiStatus.textContent, /按 Enter 才會送出/);
});

  test('unsaved Ctrl+V images reach AI first and adopted text is saved only after explicit confirmation', async () => {
    const h = await client({
      getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
      askScreenshotAI: () => ({ answer: 'Rewritten text', model: 'gemma', memoryUrl: 'https://docs.google.com/private' }),
      saveScreenshotText: request => ({ id: 'new-document', name: request.name, url: 'https://docs.google.com/document/d/new-document/edit' })
    });
    h.paste([h.image()]); await h.settle();
    h.elements.aiPrompt.value = 'Extract and rewrite'; h.elements.aiPrompt.events.input();
    await h.elements.aiSend.events.click();
    const request = h.calls.find(call => call.name === 'askScreenshotAI').args[0];
    assert.equal(request.images.length, 1); assert.equal(request.fileIds.length, 0);
    assert.equal(h.calls.filter(call => /saveScreenshot/.test(call.name)).length, 0);
    await h.elements.aiApply.events.click();
    assert.equal(h.elements.items.children[1].children[1].children[8].value, 'Rewritten text');
    h.elements.items.children[0].children[1].children[4].children[0].checked = false;
    await h.context.save();
    assert.equal(h.calls.filter(call => call.name === 'saveScreenshotImage').length, 0);
    assert.equal(h.calls.find(call => call.name === 'saveScreenshotText').args[0].format, 'doc');
  });

  test('plain clipboard text becomes an editable draft but pastes inside text controls remain native', async () => {
    const h = await client({ getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }) });
    const event = { clipboardData: { items: [], getData: () => "'clipboard\n=text" }, preventDefault() { this.prevented = true; } };
    h.documentEvents.paste(event);
    assert.equal(event.prevented, true);
    assert.equal(h.elements.items.children[0].children[1].children[8].value, "'clipboard\n=text");
    const native = { ...event, target: { tagName: 'TEXTAREA' }, prevented: false };
    h.documentEvents.paste(native);
    assert.equal(native.prevented, false);
    assert.equal(h.calls.filter(call => /saveScreenshot|askScreenshot/.test(call.name)).length, 0);
  });

  test('image edits stay as small unsaved previews; adopting adds a new image and deselects original saves', async () => {
    const config = clientAIConfig();
    config.models.push({ provider: 'cgu', id: 'gpt-image-2', vision: true, imageEdit: true, configured: true, group: 'Image' });
    const h = await client({
      getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: config }),
      askScreenshotAI: () => ({ answer: 'Image fingerprint', model: 'gpt-image-2',
        image: { mimeType: 'image/png', base64: png.toString('base64') } })
    });
    h.paste([h.image()]); await h.settle();
    h.elements.aiTask.value = 'image'; h.elements.aiTask.events.change();
    assert.equal(h.elements.aiModel.value, 'cgu:gpt-image-2');
    h.elements.aiPrompt.value = 'Make background blue'; h.elements.aiPrompt.events.input();
    await h.elements.aiSend.events.click();
    assert.equal(h.elements.aiOutputImage.hidden, false);
    assert.equal(h.elements.items.children.length, 1);
    await h.elements.aiApply.events.click();
    assert.equal(h.elements.items.children.length, 2);
    assert.equal(h.elements.items.children[0].children[1].children[4].children[0].checked, false);
    await h.context.save();
    const saves = h.calls.filter(call => call.name === 'saveScreenshotImage');
    assert.equal(saves.length, 1); assert.match(saves[0].args[0].name, /^AI_/);
  });

  test('Drive picker imports existing source as an unsaved draft and retains source ID for live revalidation', async () => {
    const h = await client({
      getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
      listScreenshotSources: () => ({ files: [{ id: 'drive-source', name: 'Original', path: 'LINE / Nested', mimeType: 'image/png' }], total: 1, nextOffset: null }),
      readScreenshotSource: () => ({ sourceId: 'drive-source', name: 'Original', kind: 'image', mimeType: 'image/png', base64: png.toString('base64') }),
      askScreenshotAI: () => ({ answer: 'Edited', model: 'gemma' })
    });
    await h.elements.driveOpen.events.click(); await h.settle();
    await h.elements.driveResults.children[0].children[1].events.click();
    assert.equal(h.elements.items.children.length, 1);
    assert.equal(h.calls.filter(call => call.name === 'saveScreenshotImage').length, 0);
    h.elements.aiPrompt.value = 'Rewrite'; h.elements.aiPrompt.events.input();
    await h.elements.aiSend.events.click();
    assert.deepEqual(Array.from(h.calls.find(call => call.name === 'askScreenshotAI').args[0].sourceIds), ['drive-source']);
  });

  test('compact workspace isolates explanations and memory in accessible keyboard tabs and expands previews on demand', async () => {
    const h = await client();
    assert.equal(h.elements.workPanel.hidden, false);
    h.elements.tabHelp.events.click();
    assert.equal(h.elements.helpPanel.hidden, false); assert.equal(h.elements.workPanel.hidden, true);
    h.elements.tabHelp.events.keydown({ key: 'Home', preventDefault() {} });
    assert.equal(h.elements.workPanel.hidden, false);
    h.paste([h.image()]); await h.settle();
    await h.elements.items.children[0].children[0].events.click();
    assert.equal(h.elements.previewDialog.open, true);
    h.elements.previewClose.events.click();
    assert.equal(h.elements.previewDialog.open, false);
  });

test('unified cards append text and images and send only current selections through more than six turns', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
    askScreenshotAI: () => ({ answer: 'Synthetic answer', model: 'gemma' })
  });
  h.paste([h.image()]); await h.settle();
  h.context.setTextDraft('SELECTED TEXT', 'Selected');
  h.context.setTextDraft('EXCLUDED SECRET', 'Excluded');
  const card = index => h.elements.items.children[index].children[1];
  card(2).children[3].children[0].checked = false;
  for (let turn = 0; turn < 8; turn++) {
    h.elements.aiPrompt.value = 'Question ' + turn; h.elements.aiPrompt.events.input();
    assert.equal(h.elements.aiSend.disabled, false);
    await h.elements.aiSend.events.click();
  }
  assert.equal(h.calls.filter(call => call.name === 'askScreenshotAI').length, 8);
  for (const call of h.calls.filter(call => call.name === 'askScreenshotAI')) {
    assert.match(call.args[0].sourceText, /SELECTED TEXT/);
    assert.ok(!JSON.stringify(call.args[0]).includes('EXCLUDED SECRET'));
  }
  card(0).children[3].children[0].checked = false;
  card(1).children[3].children[0].checked = false;
  card(2).children[3].children[0].checked = true;
  h.elements.includeHistory.checked = false;
  h.elements.aiPrompt.value = 'Fresh sources'; h.elements.aiPrompt.events.input();
  await h.elements.aiSend.events.click();
  const last = h.calls.filter(call => call.name === 'askScreenshotAI').at(-1).args[0];
  assert.equal(last.images.length, 0); assert.equal(last.history.length, 0);
  assert.match(last.sourceText, /EXCLUDED SECRET/);
  assert.ok(!last.sourceText.includes('SELECTED TEXT'));
});

test('mixed selected saves use each card destination and text format; copy-only text preserves sequence without saving', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [{ id: 'nested', name: 'LINE / Group / Nested' }], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
    saveScreenshotText: request => ({ id: 'text', name: request.name, url: 'https://drive.google.com/file/d/text/view' })
  });
  h.paste([h.image()]); await h.settle();
  h.context.setTextDraft("'first\n=literal", 'Text');
  h.context.setTextDraft('do not save', 'Copy only');
  const card = index => h.elements.items.children[index].children[1];
  card(1).children[6].children[0].value = 'nested'; card(1).children[7].children[0].value = 'txt';
  card(2).children[4].children[0].checked = false;
  card(1).children[5].children[0].checked = true; card(2).children[5].children[0].checked = true;
  h.context.updateControls(); await h.elements.copySelected.events.click();
  assert.equal(h.calls.find(call => call.name === 'clipboard').args[0], "'first\n=literal\n\ndo not save");
  await h.context.save();
  const saves = h.calls.filter(call => /^saveScreenshot/.test(call.name));
  assert.deepEqual(saves.map(call => call.name), ['saveScreenshotImage', 'saveScreenshotText']);
  assert.equal(saves[0].args[0].groupId, '');
  assert.equal(saves[1].args[0].groupId, 'nested'); assert.equal(saves[1].args[0].format, 'txt');
  assert.equal(saves[1].args[0].text, "'first\n=literal");
});

test('URL paste stays an editable card until explicit import and failed imports preserve all materials', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
    importScreenshotURL: url => {
      if (url.includes('notebook')) throw new Error('Login requires manual paste');
      return { kind: 'text', name: 'Public example', text: 'Public synthetic text', sourceUrl: url, truncated: true };
    }
  });
  h.documentEvents.paste({ clipboardData: { items: [], getData: () => 'https://www.cdc.gov/example' }, preventDefault() {} });
  assert.equal(h.elements.items.children.length, 1);
  assert.equal(h.calls.filter(call => call.name === 'importScreenshotURL').length, 0);
  await h.elements.urlImport.events.click();
  assert.equal(h.elements.items.children.length, 2);
  assert.match(h.elements.urlStatus.textContent, /12000/);
  h.elements.sourceURL.value = 'https://notebook.google.com/notebook/example';
  await h.elements.urlImport.events.click();
  assert.equal(h.elements.items.children.length, 2); assert.match(h.elements.urlStatus.textContent, /Login/);
  assert.equal(h.calls.filter(call => /askScreenshot|saveScreenshot/.test(call.name)).length, 0);
});

test('AI templates and selected-source search remain local until an explicit send', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() })
  });
  h.context.setTextDraft('Public alpha Alpha', 'Selected', '', 'https://www.cdc.gov/example');
  h.context.setTextDraft('alpha excluded', 'Excluded');
  h.elements.items.children[1].children[1].children[3].children[0].checked = false;
  h.elements.aiPreset.value = 'sources';
  h.elements.aiPresetApply.events.click();
  assert.match(h.elements.aiPrompt.value, /來源/);
  h.elements.aiSourceQuery.value = 'alpha';
  h.elements.aiSourceSearch.events.click();
  assert.match(h.elements.aiSourceStatus.textContent, /找到 2 處/);
  assert.equal(h.elements.aiSourceResults.children.length, 2);
  assert.equal(h.elements.aiSourceResults.children[0].children[0].href, 'https://www.cdc.gov/example');
  assert.equal(h.calls.filter(call => /askScreenshot|importScreenshotURL/.test(call.name)).length, 0);
  h.elements.aiSourceQuery.value = ' ';
  h.elements.aiSourceSearch.events.click();
  assert.match(h.elements.aiSourceStatus.textContent, /輸入關鍵字/);
  assert.equal(h.elements.aiSourceResults.children.length, 0);
});

test('AI response displays only selected source URLs and reported Google token usage', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
    askScreenshotAI: () => ({ answer: 'Synthetic summary', model: 'gemini', provider: 'google',
      totalTokens: 123, memoryUrl: 'https://docs.google.com/private' })
  });
  h.context.setTextDraft('public text', 'First', '', 'https://www.cdc.gov/example');
  h.context.setTextDraft('other text', 'Second', '', 'https://www.who.int/example');
  h.elements.items.children[1].children[1].children[3].children[0].checked = false;
  h.elements.aiPrompt.value = 'Summarize'; h.elements.aiPrompt.events.input();
  await h.elements.aiSend.events.click();
  assert.equal(h.elements.aiSources.hidden, false);
  assert.equal(h.elements.aiSourcesList.children.length, 1);
  assert.equal(h.elements.aiSourcesList.children[0].children[0].href, 'https://www.cdc.gov/example');
  assert.match(h.elements.aiUsage.textContent, /123 tokens/);
  assert.doesNotMatch(h.calls.find(call => call.name === 'askScreenshotAI').args[0].sourceText, /other text/);
  h.elements.aiReset.events.click();
  assert.equal(h.elements.aiSources.hidden, true);
  assert.equal(h.elements.aiUsage.textContent, '');
});

test('selected-text limit counts source labels and flags truncated imports', async () => {
  const h = await client({
    getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }),
    importScreenshotURL: url => ({ kind: 'text', name: 'Public', text: 'x'.repeat(12000), sourceUrl: url, truncated: true })
  });
  h.elements.sourceURL.value = 'https://www.cdc.gov/example';
  await h.elements.urlImport.events.click();
  h.elements.aiPrompt.value = 'Summarize'; h.elements.aiPrompt.events.input();
  assert.equal(h.elements.aiSend.disabled, true);
  assert.match(h.elements.aiContextBudget.textContent, /縮短/);
  assert.match(h.elements.items.children[0].children[1].children[2].textContent, /僅匯入前 12000 字/);
  const text = h.elements.items.children[0].children[1].children[8];
  text.value = 'short extract'; text.events.input();
  assert.equal(h.elements.aiSend.disabled, false);
  assert.doesNotMatch(h.elements.aiContextBudget.textContent, /縮短/);
});

test('mixed clipboard paste appends both source types and checkable copying uses image bytes plus escaped HTML', async () => {
  const h = await client({ getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }) });
  h.documentEvents.paste({ clipboardData: {
    items: [{ kind: 'file', type: 'image/png', getAsFile: () => h.image() }],
    getData: () => '<script>literal text</script>'
  }, preventDefault() {} });
  await h.settle();
  assert.equal(h.elements.items.children.length, 2);
  h.elements.allCopy.events.click();
  await h.elements.copySelected.events.click();
  const clipboard = h.calls.find(call => call.name === 'clipboardItems').args[0][0].content;
  const html = await clipboard['text/html'].text();
  assert.match(html, /data:image\/png;base64,/);
  assert.match(html, /&lt;script&gt;literal text&lt;\/script&gt;/);
  assert.ok(!html.includes('<script>'));
  h.elements.items.children[1].children[1].children[5].children[0].checked = false;
  await h.elements.copySelected.events.click();
  const single = h.calls.filter(call => call.name === 'clipboardItems').at(-1).args[0][0].content;
  assert.deepEqual(Buffer.from(await single['image/png'].arrayBuffer()), png);
  assert.equal(h.calls.filter(call => /saveScreenshot/.test(call.name)).length, 0);
});

test('inline script avoids URL template literals that Apps Script misinterprets as line comments', () => {
  assert.doesNotMatch(source('ScreenshotInbox.html'), /`https?:\/\//);
});

function canvasV2() {
  return { format: 'phcep-canvas', version: 2, width: 900, height: 500, nodes: [
    { id: 'image-node', kind: 'image', name: 'Blue', x: 24, y: 24, w: 200, h: 100, mimeType: 'image/png', base64: png.toString('base64'),
      crop: { x: 0.1, y: 0, w: 0.5, h: 1 } },
    { id: 'rich-node', kind: 'rich', x: 240, y: 24, w: 300, h: 120, fill: '#fff475', blocks: [
      { align: 'center', list: '', runs: [{ text: 'Bold ', b: true, font: 'Noto Sans TC', size: 24, color: '#aa0000' }, { text: 'link', link: 'https://example.test/a' }] },
      { align: 'left', list: 'check', checked: true, runs: [{ text: 'done', bg: '#ffff00', s: true }] }] },
    { id: 'shape-node', kind: 'shape', shape: 'arrow', x: 560, y: 24, w: 120, h: 1, stroke: '#174ea6', fill: '', lineWidth: 3, flip: false, reverse: true },
    { id: 'table-node', kind: 'table', x: 24, y: 200, w: 400, h: 90, rows: [['A', 'B'], ['=1+1', "'x"]], fontSize: 14, header: true }
  ], strokes: [{ color: '#abcdef', width: 2, points: [[700, 300]] }] };
}

function canvasClient(handlers = {}) {
  return client(Object.assign({ getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }) }, handlers), true);
}

test('canvas moves objects from anywhere, resizes from corners, grows at every edge, shrinks to content, inks/erases with undo', async () => {
  const h = await canvasClient(), ws = h.context.workspace, viewport = h.elements.canvasViewport;
  assert.equal(h.elements.canvasPanel.hidden, false);
  h.paste([h.image()]); await h.settle();
  h.context.setTextDraft('Original text', 'Note');
  const nodes = () => JSON.parse(JSON.stringify(ws.data().nodes));
  const textEl = h.elements.canvasBoard.children.find(el => el.dataset.kind === 'text');
  const pointer = (target, x, y, extra) => Object.assign({ target, clientX: x, clientY: y, button: 0, pointerId: 1, pointerType: 'mouse', preventDefault() {} }, extra);
  const drag = (target, from, to, extra) => {
    viewport.events.pointerdown(pointer(target, from[0], from[1], extra));
    viewport.events.pointermove(pointer(target, to[0], to[1], extra));
    viewport.events.pointerup(pointer(target, to[0], to[1], extra));
  };
  const gap = () => { const [image, text] = nodes(); return [text.x - image.x, text.y - image.y]; };
  const before = gap();
  drag(textEl.children[0], [500, 500], [600, 550]);
  assert.deepEqual(gap(), [before[0] + 100, before[1] + 50], 'dragging inside the editor body moves the object');
  h.elements.canvasUndo.events.click(); assert.deepEqual(gap(), before);
  h.elements.canvasRedo.events.click(); assert.deepEqual(gap(), [before[0] + 100, before[1] + 50]);

  const corner = textEl.children.find(el => el.dataset.corner === 'se');
  drag(corner, [0, 0], [50, 40]);
  assert.deepEqual([nodes()[1].w, nodes()[1].h], [370, 240]);
  const nw = textEl.children.find(el => el.dataset.corner === 'nw');
  drag(nw, [0, 0], [30, 20]);
  assert.deepEqual([nodes()[1].w, nodes()[1].h], [340, 220]);

  const startSize = ws.data();
  viewport.events.pointerdown(pointer(textEl.children[0], 0, 0));
  viewport.events.pointermove(pointer(textEl.children[0], 3000, 2000));
  const wide = ws.data();
  assert.ok(wide.width > startSize.width && wide.height > startSize.height, 'dragging past the right/bottom edge enlarges the board while dragging');
  viewport.events.pointermove(pointer(textEl.children[0], 0, 0));
  viewport.events.pointerup(pointer(textEl.children[0], 0, 0));
  const small = ws.data();
  drag(textEl.children[0], [0, 0], [-800, -800]);
  assert.ok(nodes().every(n => n.x >= 0 && n.y >= 0), 'dragging past the left/top edge prepends space');
  assert.equal(Math.min(...nodes().map(n => n.x)), 160);
  assert.equal(Math.min(...nodes().map(n => n.y)), 160);
  assert.ok(small.width < wide.width && small.height < wide.height, 'board shrinks back around its content');
  const shifted = ws.data();
  const tight = JSON.parse(JSON.stringify(ws.tight()));
  assert.equal(Math.min(...tight.nodes.map(n => n.x)), 24);
  assert.ok(tight.width < shifted.width && tight.height < shifted.height, 'saved canvas is cropped to content plus margin');

  const zoomLabel = h.elements.canvasZoomLabel.textContent, lost = gap();
  viewport.events.pointerdown(pointer(textEl.children[0], 0, 0));
  viewport.events.pointermove(pointer(textEl.children[0], 40, 30, { buttons: 1 }));
  viewport.events.pointerdown(pointer(h.elements.canvasBoard, 900, 900, { pointerId: 2 }));
  viewport.events.pointermove(pointer(h.elements.canvasBoard, 10, 10, { pointerId: 2, buttons: 1 }));
  viewport.events.pointerup(pointer(h.elements.canvasBoard, 10, 10, { pointerId: 2 }));
  assert.equal(h.elements.canvasZoomLabel.textContent, zoomLabel, 'a mouse release lost outside the window never turns the next click into a pinch');
  assert.deepEqual(gap(), [lost[0] + 40, lost[1] + 30], 'the orphaned drag is committed, not continued');
  viewport.events.pointerdown(pointer(textEl.children[0], 0, 0));
  viewport.events.pointermove(pointer(textEl.children[0], 50, 50, { buttons: 0 }));
  viewport.events.pointermove(pointer(textEl.children[0], 90, 90, { buttons: 1 }));
  assert.deepEqual(gap(), [lost[0] + 40, lost[1] + 30], 'a button-less mouse move ends the drag');
  h.elements.canvasUndo.events.click(); assert.deepEqual(gap(), lost);

  const placed = () => { const d = JSON.parse(JSON.stringify(ws.data())); return d.nodes[d.nodes.length - 1]; };
  const board = h.elements.canvasBoard;
  viewport.scrollLeft = 0; viewport.scrollTop = 0;
  viewport.events.pointerdown(pointer(board, 300, 200)); viewport.events.pointerup(pointer(board, 300, 200));
  viewport.events.keydown({ target: viewport, key: 'Escape', preventDefault() {} });
  h.elements.canvasAddText.events.click(); viewport.events.keydown({ target: viewport, key: 'Escape', preventDefault() {} });
  assert.deepEqual([placed().x, placed().y], [300, 200], 'a new object goes where the board was last clicked');
  viewport.events.pointerdown(pointer(board, 5000, 4000)); viewport.events.pointerup(pointer(board, 5000, 4000));
  h.elements.canvasAddText.events.click(); viewport.events.keydown({ target: viewport, key: 'Escape', preventDefault() {} });
  assert.ok(placed().x < 1200 && placed().y < 700, 'an off-screen click position is ignored so new objects stay visible');
  h.elements.canvasUndo.events.click(); h.elements.canvasUndo.events.click();

  h.elements.canvasTool.value = 'pen'; h.elements.canvasTool.events.change();
  drag(h.elements.canvasInk, [10, 20], [80, 60]);
  assert.equal(ws.data().strokes.length, 1);
  viewport.events.keydown({ target: viewport, key: 'Escape', preventDefault() {} });
  await h.elements.inkMaterial.events.click(); await h.settle();
  assert.equal(h.elements.items.children.length, 3);
  assert.match(nodes()[2].name, /^Sketch_/);
  h.elements.canvasTool.value = 'erase'; h.elements.canvasTool.events.change();
  const [sx, sy] = ws.data().strokes[0].points[0];
  drag(h.elements.canvasInk, [sx, sy], [sx, sy]);
  assert.equal(ws.data().strokes.length, 0);
  h.elements.canvasUndo.events.click(); assert.equal(ws.data().strokes.length, 1);
  assert.equal(h.calls.filter(call => /saveScreenshot|askScreenshot/.test(call.name)).length, 0);
});

test('canvas v2 round-trips rich text, links, checklists, sticky notes, shapes, tables and crops; saves to LINE / Canvas; upgrades v1', async () => {
  let saved;
  const h = await canvasClient({
    saveScreenshotCanvas: request => {
      saved = request;
      return { folder: { id: 'canvas', url: 'https://drive.google.com/drive/folders/canvas' },
        files: [{ name: 'Canvas.phcep-canvas.json', url: 'https://drive.google.com/file/d/canvas/view' }] };
    }
  });
  const ws = h.context.workspace, original = canvasV2();
  assert.equal(await ws.load(original), true);
  assert.equal(h.elements.items.children.length, 1, 'image becomes a selectable material');
  const kinds = ws.data().nodes.map(n => n.kind);
  assert.deepEqual([...kinds], ['image', 'rich', 'shape', 'table']);
  const roundTrip = JSON.parse(JSON.stringify(ws.tight()));
  const strip = v => v.nodes.map(({ x, y, ...rest }) => rest);
  assert.deepEqual(strip(roundTrip), strip(original));
  assert.deepEqual(roundTrip.strokes[0].color, '#abcdef');

  h.elements.allSave.events.click();
  await h.elements.canvasSave.events.click(); await h.settle();
  assert.equal(saved.groupId, undefined, 'canvas always goes to LINE / Canvas');
  assert.ok(saved.preview.length > 0);
  const json = JSON.parse(saved.canvas);
  assert.equal(json.version, 2);
  assert.deepEqual(strip(json), strip(original));
  assert.ok(json.width < 900 && json.height < 500, 'saved size follows content');
  assert.equal(h.calls.filter(call => call.name === 'saveScreenshotImage').length, 0);
  assert.equal(h.elements.canvasFolderLink.href, 'https://drive.google.com/drive/folders/canvas');

  const bad = canvasV2(); bad.nodes[1].blocks[0].runs[1].link = 'javascript:alert(1)';
  await assert.rejects(ws.load(bad));
  const bad2 = canvasV2(); bad2.nodes[0].x = -100;
  await assert.rejects(ws.load(bad2), /無效/);
  assert.deepEqual(strip(JSON.parse(JSON.stringify(ws.tight()))), strip(original), 'invalid import preserves existing work');

  const v1 = { format: 'phcep-canvas', version: 1, width: 2400, height: 1800, nodes: [
    { id: 'text-node', kind: 'text', name: 'Text', x: 400, y: 80, w: 320, h: 230, text: "'exact\n=literal", textFormat: 'txt' }
  ], strokes: [] };
  assert.equal(await ws.load(v1), true);
  const upgraded = ws.data();
  assert.equal(upgraded.version, 2); assert.equal(upgraded.nodes.length, 1);
  assert.equal(upgraded.nodes[0].text, "'exact\n=literal");
  assert.ok(upgraded.width < 2400, 'v1 fixed board shrinks to content');
});

test('canvas rich-text model formatting, Ctrl+click links and picker search/filter/open', async () => {
  const listed = [];
  const h = await canvasClient({
    listScreenshotCanvases: request => {
      listed.push(request);
      return { files: [{ id: 'c1', name: 'Ward.phcep-canvas.json', path: 'LINE / Canvas', updated: '2024-01-01T00:00:00Z', size: 2048 }],
        total: 1, nextOffset: null, folders: ['LINE / Canvas', 'LINE / 衛教'], canvasFolderUrl: 'https://drive.google.com/drive/folders/canvas' };
    },
    readScreenshotCanvas: id => { assert.equal(id, 'c1'); return JSON.stringify(canvasV2()); }
  });
  const ws = h.context.workspace;
  await ws.load(canvasV2());
  const richEl = h.elements.canvasBoard.children.find(el => el.dataset.kind === 'rich');
  const viewport = h.elements.canvasViewport;
  viewport.events.pointerdown({ target: richEl, clientX: 9999, clientY: 9999, button: 0, pointerId: 1, pointerType: 'mouse', preventDefault() {} });
  viewport.events.pointerup({ target: richEl, pointerId: 1 });
  h.elements.canvasItalic.events.click();
  h.elements.canvasFont.value = 'Georgia'; h.elements.canvasFont.events.change();
  const rich = () => ws.data().nodes.find(n => n.kind === 'rich');
  assert.ok(rich().blocks.flatMap(b => b.runs).every(r => r.i && r.font === 'Georgia'));
  h.elements.linkURL.value = 'javascript:alert(1)'; h.elements.canvasLink.events.click();
  assert.ok(rich().blocks.flatMap(b => b.runs).every(r => r.link !== 'javascript:alert(1)'));
  h.elements.canvasUndo.events.click();
  assert.ok(rich().blocks.flatMap(b => b.runs).every(r => !r.font || r.font !== 'Georgia'));

  const anchor = richEl.querySelector('a[href]');
  viewport.events.click({ target: anchor, ctrlKey: true, preventDefault() {} });
  const opened = h.calls.find(call => call.name === 'open');
  assert.deepEqual([...opened.args], ['https://example.test/a', '_blank', 'noopener,noreferrer']);

  h.elements.canvasSearch.value = 'ward';
  h.elements.canvasFind.events.click(); await h.settle(); await h.settle();
  assert.deepEqual(JSON.parse(JSON.stringify(listed[0])), { query: 'ward', folder: '', offset: 0 });
  assert.equal(h.elements.canvasResults.children.length, 1);
  assert.equal(h.elements.canvasFolderFilter.children.length, 3);
  assert.equal(h.elements.canvasResults.children[0].children[2].href, 'https://drive.google.com/file/d/c1/view');
  await h.elements.canvasResults.children[0].children[0].events.click(); await h.settle(); await h.settle();
  assert.ok(h.calls.some(call => call.name === 'readScreenshotCanvas'));
  assert.deepEqual([...ws.data().nodes.map(n => n.kind)], ['image', 'rich', 'shape', 'table']);
});

test('Markdown renderer creates headings, lists, code, table and safe links without executing raw HTML or remote images', async () => {
  const h = await client({ getScreenshotInbox: () => ({ groups: [], maxBytes: 5 * 1024 * 1024, ai: clientAIConfig() }) }, true);
  const output = new Element('div');
  h.context.screenshotMarkdown(output, '# Heading\n\n**bold** and *italic*\n\n- One\n- Two\n\n| Key | Value |\n| --- | --- |\n| A | B |\n\n```js\n<script>code</script>\n```\n\n---\n[Safe](https://example.test) [Bad](javascript:alert(1))\n<img src=x onerror=alert(1)>');
  assert.deepEqual(output.children.map(child => child.tag), ['h1', 'p', 'ul', 'table', 'pre', 'hr', 'p']);
  assert.equal(output.children[1].children[1].tag, 'strong');
  assert.equal(output.children[4].children[0].textContent, '<script>code</script>');
  const descendants = node => node.children.flatMap(child => [child, ...descendants(child)]);
  assert.equal(descendants(output).filter(n => n.tag === 'a').length, 1);
  assert.equal(descendants(output).filter(n => ['img', 'script'].includes(n.tag)).length, 0);
});
