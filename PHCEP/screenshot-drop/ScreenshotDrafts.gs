const PHCEP_DRAFT_MIMES_ = ['image/png', 'image/jpeg', 'text/plain',
  'application/vnd.google-apps.document', 'application/vnd.google-apps.drawing'];

function phcepDraftCatalogueInvalidate_() {
  CacheService.getUserCache().remove('screenshot-source-catalogue-v1');
  CacheService.getUserCache().remove('screenshot-canvas-catalogue-v1');
}

function phcepDraftReadable_(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('請選取有效的 Drive 檔案。');
  const file = DriveApp.getFileById(id);
  if (file.isTrashed() || PHCEP_DRAFT_MIMES_.indexOf(file.getMimeType()) === -1) {
    throw new Error('檔案已刪除、無法讀取或格式不支援。');
  }
  return file;
}

function phcepDraftDestinations_() {
  const root = phcepScreenshotRoot_();
  const pending = [{ folder: root, path: 'LINE' }];
  const seen = {};
  const groups = [];
  while (pending.length) {
    const entry = pending.pop();
    const id = entry.folder.getId();
    if (seen[id] || entry.folder.isTrashed()) continue;
    seen[id] = true;
    if (Object.keys(seen).length > 500) throw new Error('LINE 超過 500 個資料夾，請先整理。');
    if (id !== root.getId()) groups.push({ id: id, name: entry.path });
    const folders = entry.folder.getFolders();
    while (folders.hasNext()) {
      const folder = folders.next();
      pending.push({ folder: folder, path: entry.path + ' / ' + folder.getName() });
    }
  }
  return groups.sort(function(a, b) { return a.name.localeCompare(b.name); });
}

function phcepDraftTarget_(root, id) {
  if (id === '') return root;
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('LINE 目的資料夾無效。');
  const folder = DriveApp.getFolderById(id);
  const pending = [folder];
  const seen = {};
  while (pending.length) {
    const current = pending.pop();
    if (current.isTrashed() || seen[current.getId()]) continue;
    seen[current.getId()] = true;
    if (Object.keys(seen).length > 500) throw new Error('LINE 資料夾階層過大。');
    if (current.getId() === root.getId()) return folder;
    const parents = current.getParents();
    while (parents.hasNext()) pending.push(parents.next());
  }
  throw new Error('目的資料夾已刪除或不在 LINE 內，請重新選擇。');
}

function phcepDraftSource_(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('請選取有效的 Drive 檔案。');
  phcepScreenshotRoot_();
  const file = DriveApp.getFileById(id);
  if (file.isTrashed() || PHCEP_DRAFT_MIMES_.indexOf(file.getMimeType()) === -1) {
    throw new Error('檔案已刪除或不是 PNG、JPEG、Google 文件、Google 繪圖或 TXT。');
  }
  const rootId = phcepScreenshotFolderId_();
  const pending = [];
  const parents = file.getParents();
  while (parents.hasNext()) pending.push(parents.next());
  const seen = {};
  while (pending.length) {
    const folder = pending.pop();
    const folderId = folder.getId();
    if (seen[folderId] || folder.isTrashed()) continue;
    seen[folderId] = true;
    if (Object.keys(seen).length > 500) throw new Error('資料夾階層過大，請將來源移至 LINE 附近。');
    if (folderId === rootId) return file;
    const ancestors = folder.getParents();
    while (ancestors.hasNext()) pending.push(ancestors.next());
  }
  throw new Error('來源不在 LINE 資料夾或其子資料夾內。請重新選取。');
}

function listScreenshotSources(request) {
  phcepAuthorizeScreenshot_();
  if (!request || typeof request.query !== 'string' || request.query.length > 200 ||
      !Number.isInteger(request.offset) || request.offset < 0 || request.offset > 3000) {
    throw new Error('Drive 搜尋無效，請重新搜尋。');
  }
  const cache = CacheService.getUserCache();
  if (request.refresh !== undefined && typeof request.refresh !== 'boolean') throw new Error('重新整理選項無效。');
  const cached = request.refresh ? null : cache.get('screenshot-source-catalogue-v1');
  let files = cached ? JSON.parse(cached) : null;
  if (!files) {
    files = [];
    const pending = [{ folder: phcepScreenshotRoot_(), path: 'LINE' }];
    const seen = {};
    while (pending.length) {
      const entry = pending.pop();
      const id = entry.folder.getId();
      if (seen[id] || entry.folder.isTrashed()) continue;
      seen[id] = true;
      if (Object.keys(seen).length > 500) throw new Error('LINE 超過 500 個資料夾，請先整理。');
      const iterator = entry.folder.getFiles();
      while (iterator.hasNext()) {
        const file = iterator.next();
        if (file.isTrashed() || PHCEP_DRAFT_MIMES_.indexOf(file.getMimeType()) === -1) continue;
        if (files.length >= 3000) throw new Error('LINE 超過 3000 個可編輯來源，請先整理。');
        files.push({ id: file.getId(), name: file.getName(), mimeType: file.getMimeType(), path: entry.path });
      }
      const children = entry.folder.getFolders();
      while (children.hasNext()) {
        const folder = children.next();
        pending.push({ folder: folder, path: entry.path + ' / ' + folder.getName() });
      }
    }
    files.sort(function(a, b) { return a.name.localeCompare(b.name); });
    const json = JSON.stringify(files);
    if (Utilities.newBlob(json).getBytes().length < 90000) cache.put('screenshot-source-catalogue-v1', json, 120);
  }
  const query = request.query.trim().toLowerCase();
  const words = query.split(/\s+/).filter(Boolean);
  const matches = files.filter(function(file) {
    const text = (file.name + ' ' + file.path).toLowerCase();
    return words.every(function(word) { return text.indexOf(word) !== -1; });
  });
  return { files: matches.slice(request.offset, request.offset + 30), total: matches.length,
    nextOffset: request.offset + 30 < matches.length ? request.offset + 30 : null };
}

function renameScreenshotSource(request) {
  phcepAuthorizeScreenshot_();
  if (!request || typeof request.expectedName !== 'string') throw new Error('重新命名資料無效。');
  const requested = phcepScreenshotName_(request.name);
  return phcepWithLock_(function() {
    const file = phcepDraftSource_(request.id);
    if (file.getName() !== request.expectedName) throw new Error('Drive 檔名已變更，請重新載入後再改名。');
    const mime = file.getMimeType();
    const extension = mime === 'image/png' ? '.png' : mime === 'image/jpeg' ? '.jpg' :
      mime === 'text/plain' ? '.txt' : '';
    const name = extension ? requested.replace(/\.(png|jpe?g|txt)$/i, '') + extension : requested;
    phcepScreenshotName_(name);
    file.setName(name);
    phcepDraftCatalogueInvalidate_();
    return { id: file.getId(), name: file.getName(), url: file.getUrl() };
  });
}

function phcepDraftDriveHTTP_(url, options) {
  let response;
  try {
    response = UrlFetchApp.fetch(url, Object.assign({}, options, {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true, followRedirects: false, validateHttpsCertificates: true
    }));
  } catch (error) {
    throw new Error('Drive 連線失敗；若正在另存，請先檢查目標資料夾，勿直接重試。');
  }
  if (response.getResponseCode() !== 200) throw new Error('Drive API HTTP ' + response.getResponseCode() + '；請檢查檔案權限。');
  return response;
}

function readScreenshotSource(id) {
  phcepAuthorizeScreenshot_();
  return phcepDraftReadFile_(phcepDraftSource_(id));
}

  function phcepDraftSharedURL_(value) {
    if (typeof value !== 'string' || value.length > 2000 || /[\s\\\u0000-\u001f\u007f]/.test(value)) {
      throw new Error('請提供有效的 HTTPS 共享網址。');
    }
    const match = /^https:\/\/([a-zA-Z0-9.-]+)(\/[^#]*)?(?:#.*)?$/.exec(value);
    if (!match || match[1].indexOf('..') !== -1 || /(?:token|api[_-]?key|signature|password|secret)=/i.test(value)) {
      throw new Error('只接受無帳密、無連接埠、無私人 token 的 HTTPS 網址。');
    }
    return { host: match[1].toLowerCase(), path: match[2] || '/', url: 'https://' + match[1].toLowerCase() + (match[2] || '/') };
  }

  function importScreenshotURL(value) {
    phcepAuthorizeScreenshot_();
    const url = phcepDraftSharedURL_(value);
    if (['drive.google.com', 'docs.google.com'].indexOf(url.host) !== -1) {
      const match = /\/(?:file\/d|document\/d|drawings\/d)\/([A-Za-z0-9_-]{1,200})(?:\/|$|\?)/.exec(url.path) ||
        /[?&]id=([A-Za-z0-9_-]{1,200})(?:&|$)/.exec(url.path);
      if (!match) throw new Error('請貼上單一 Drive 圖片、Google 文件、繪圖或 TXT 檔案網址，不是資料夾。');
      const file = phcepDraftReadable_(match[1]);
      const result = phcepDraftReadFile_(file);
      result.sourceUrl = url.url;
      return result;
    }
    const approved = ['www.openevidence.com', 'openevidence.com', 'notebook.google.com', 'notebooklm.google.com',
      'developers.google.com', 'ai.google.dev', 'pubmed.ncbi.nlm.nih.gov', 'pmc.ncbi.nlm.nih.gov',
      'www.cdc.gov', 'www.who.int', 'www.nice.org.uk'];
    if (approved.indexOf(url.host) === -1) {
      throw new Error('此網站尚未核准伺服器匯入。請開啟網址後貼上你有權使用的內容；不會連線私人／任意主機。');
    }
    if (/^notebook(?:lm)?\.google\.com$/.test(url.host)) {
      throw new Error('NotebookLM 共享連結通常需要登入與 JavaScript；伺服器無法讀取你的登入頁面。請貼上獲授權的文字／截圖或匯出的 Drive 文件。');
    }
    let response;
    try {
      response = UrlFetchApp.fetch(url.url, { method: 'get', headers: { Accept: 'text/html,text/plain' },
        muteHttpExceptions: true, followRedirects: false, validateHttpsCertificates: true });
    } catch (error) { throw new Error('網站連線失敗。請開啟連結後貼上獲授權內容。'); }
    const status = response.getResponseCode();
    if (status !== 200) throw new Error('網站 HTTP ' + status + '；可能需要登入、阻擋抓取或重新導向。請自行開啟後貼上內容。');
    const headers = response.getAllHeaders();
    const contentTypeKey = Object.keys(headers).find(function(key) { return key.toLowerCase() === 'content-type'; });
    const mime = contentTypeKey ? String(headers[contentTypeKey]).split(';')[0].trim().toLowerCase() : '';
    if (['text/html', 'text/plain'].indexOf(mime) === -1) throw new Error('網址不是可匯入的 HTML／純文字頁面。請使用檔案匯入。');
    const blob = response.getBlob();
    if (blob.getBytes().length > 2 * 1024 * 1024) throw new Error('網站超過 2 MB，請只貼上所需段落。');
    const html = response.getContentText();
    const text = mime === 'text/plain' ? html : phcepDraftHTMLText_(html);
    if (text.trim().length < 100 || /enable javascript|just a moment|checking your browser|sign in to continue/i.test(text)) {
      throw new Error('網址只提供登入／JavaScript／防爬頁，沒有可用全文。請貼上你看到且有權使用的內容。');
    }
    const title = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    return { kind: 'text', name: (title ? phcepDraftHTMLText_(title[1]) : url.host).slice(0, 140) || url.host,
      text: text.slice(0, 12000), sourceUrl: url.url, truncated: text.length > 12000 };
  }

  function phcepDraftHTMLText_(html) {
    return html.replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<(script|style|noscript|svg|nav|header|footer)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<\/(?:p|div|li|h[1-6]|article|section|tr)>|<br\s*\/?>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&(?:nbsp|amp|lt|gt|quot|apos);|&#(?:x[0-9a-f]+|\d+);/gi, function(entity) {
        const entities = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" };
        if (entities[entity.toLowerCase()] !== undefined) return entities[entity.toLowerCase()];
        const hex = /^&#x/i.test(entity);
        const code = parseInt(entity.slice(hex ? 3 : 2, -1), hex ? 16 : 10);
        return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
      }).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n\n').trim();
  }
function phcepDraftReadFile_(file) {
  const id = file.getId();
  const mime = file.getMimeType();
  if (!/^application\/vnd.google-apps\./.test(mime) && file.getSize() > PHCEP_SCREENSHOT_MAX_BYTES_) {
    throw new Error('來源超過 5 MB。');
  }
  const image = mime === 'image/png' || mime === 'image/jpeg' || mime === 'application/vnd.google-apps.drawing';
  const exportMime = image ? 'image/png' : 'text/plain';
  const blob = /^application\/vnd.google-apps\./.test(mime) ?
    phcepDraftDriveHTTP_('https://www.googleapis.com/drive/v3/files/' + id + '/export?mimeType=' +
      encodeURIComponent(exportMime), { method: 'get' }).getBlob() : file.getBlob();
  const bytes = blob.getBytes();
  if (!bytes.length || bytes.length > PHCEP_SCREENSHOT_MAX_BYTES_) throw new Error('來源為空或超過 5 MB。');
  const result = { sourceId: id, name: file.getName(), kind: image ? 'image' : 'text' };
  if (image) {
    result.mimeType = mime === 'image/jpeg' ? mime : 'image/png';
    result.base64 = Utilities.base64Encode(bytes);
    phcepScreenshotBytes_(result);
  } else {
    result.text = blob.getDataAsString('UTF-8');
    if (result.text.length > 12000) throw new Error('文字來源超過 12000 字，請先拆成較小檔案。');
  }
  return result;
}

function saveScreenshotText(request) {
  phcepAuthorizeScreenshot_();
  if (!request || typeof request.text !== 'string' || !request.text.trim() || request.text.length > 12000 ||
      ['doc', 'txt'].indexOf(request.format) === -1) throw new Error('文字稿須為 1–12000 字，格式為 Google 文件或 TXT。');
  const name = phcepScreenshotName_(request.name).replace(/\.txt$/i, '');
  return phcepWithLock_(function() {
    const folder = phcepScreenshotTarget_(phcepScreenshotRoot_(), request.groupId);
    let result;
    if (request.format === 'txt') {
      const file = folder.createFile(Utilities.newBlob(request.text, 'text/plain', name + '.txt'));
      result = { id: file.getId(), name: file.getName(), url: file.getUrl() };
    } else {
      const boundary = 'screenshot_' + Utilities.getUuid();
      const payload = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify({ name: name, mimeType: 'application/vnd.google-apps.document', parents: [folder.getId()] }) +
        '\r\n--' + boundary + '\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n' + request.text +
        '\r\n--' + boundary + '--';
      const response = phcepDraftDriveHTTP_('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink',
        { method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: payload });
      let body;
      try { body = JSON.parse(response.getContentText()); }
      catch (error) { throw new Error('Drive 已回應但另存結果無法解析；請先檢查目標資料夾。'); }
      if (!body || typeof body.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(body.id)) {
        throw new Error('Drive 另存結果未確認；請先檢查目標資料夾。');
      }

      result = { id: body.id, name: name, url: 'https://docs.google.com/document/d/' + body.id + '/edit' };
    }
    phcepDraftCatalogueInvalidate_();
    return result;
  });
}

function phcepCanvasParse_(text) {
  if (typeof text !== 'string' || text.length > 36 * 1024 * 1024) throw new Error('畫布檔過大或無效。');
  let value;
  try { value = JSON.parse(text); } catch (error) { throw new Error('畫布 JSON 無法解析，現有內容未變更。'); }
  // phcepCanvasCheck (CanvasFormat.gs) persists only the portable v2 contract and upgrades v1.
  const canvas = phcepCanvasCheck(value);
  canvas.nodes.forEach(function(n) { if (n.kind === 'image') phcepScreenshotBytes_(n); });
  return canvas;
}

function phcepCanvasFolder_(root, create) {
  const folders = root.getFoldersByName('Canvas');
  while (folders.hasNext()) {
    const folder = folders.next();
    if (!folder.isTrashed()) return folder;
  }
  return create ? root.createFolder('Canvas') : null;
}

function phcepCanvasPath_(file, rootId) {
  const pending = [];
  const parents = file.getParents();
  while (parents.hasNext()) pending.push({ folder: parents.next(), names: [] });
  const seen = Object.create(null);
  while (pending.length) {
    const entry = pending.shift();
    const id = entry.folder.getId();
    if (seen[id] || entry.folder.isTrashed()) continue;
    seen[id] = true;
    if (Object.keys(seen).length > 500) break;
    if (id === rootId) return ['LINE'].concat(entry.names).join(' / ');
    const names = [entry.folder.getName()].concat(entry.names);
    const ancestors = entry.folder.getParents();
    while (ancestors.hasNext()) pending.push({ folder: ancestors.next(), names: names });
  }
  return null;
}

function saveScreenshotCanvas(request) {
  phcepAuthorizeScreenshot_();
  if (!request || typeof request.name !== 'string' || request.name.length > 140) throw new Error('請填寫畫布名稱（最多 140 字）。');
  const name = phcepScreenshotName_(request.name);
  const canvas = phcepCanvasParse_(request.canvas);
  const image = phcepScreenshotBytes_({ mimeType: 'image/png', base64: request.preview });
  return phcepWithLock_(function() {
    const folder = phcepCanvasFolder_(phcepScreenshotRoot_(), true);
    const document = folder.createFile(Utilities.newBlob(JSON.stringify(canvas), 'application/json', name + '.phcep-canvas.json'));
    let preview;
    try { preview = folder.createFile(Utilities.newBlob(image, 'image/png', name + '.png')); }
    catch (error) { throw new Error('可編輯畫布可能已儲存，但 PNG 未確認。請檢查 LINE / Canvas 後再操作；不會自動重試。'); }
    phcepDraftCatalogueInvalidate_();
    return { folder: { id: folder.getId(), url: folder.getUrl() },
      files: [document, preview].map(function(file) { return { id: file.getId(), name: file.getName(), url: file.getUrl() }; }) };
  });
}

function listScreenshotCanvases(request) {
  phcepAuthorizeScreenshot_();
  if (!request || typeof request.query !== 'string' || request.query.length > 200 || typeof request.folder !== 'string' ||
      request.folder.length > 2000 || !Number.isInteger(request.offset) || request.offset < 0 || request.offset > 500) {
    throw new Error('畫布搜尋無效，請重新搜尋。');
  }
  const root = phcepScreenshotRoot_();
  const cache = CacheService.getUserCache();
  const cached = cache.get('screenshot-canvas-catalogue-v1');
  let files = cached ? JSON.parse(cached) : null;
  if (!files) {
    files = [];
    const iterator = DriveApp.searchFiles("title contains '.phcep-canvas.json' and trashed = false");
    let scanned = 0;
    while (iterator.hasNext() && scanned < 500) {
      const file = iterator.next();
      scanned++;
      if (file.isTrashed() || !/\.phcep-canvas\.json$/i.test(file.getName())) continue;
      const path = phcepCanvasPath_(file, root.getId());
      if (!path) continue;
      files.push({ id: file.getId(), name: file.getName(), path: path,
        updated: file.getLastUpdated().toISOString(), size: file.getSize() });
    }
    files.sort(function(a, b) { return a.updated < b.updated ? 1 : a.updated > b.updated ? -1 : a.name.localeCompare(b.name); });
    const json = JSON.stringify(files);
    if (Utilities.newBlob(json).getBytes().length < 90000) cache.put('screenshot-canvas-catalogue-v1', json, 120);
  }
  const query = request.query.trim().toLowerCase();
  const matches = files.filter(function(file) {
    return (!request.folder || file.path === request.folder) && (file.name + ' ' + file.path).toLowerCase().indexOf(query) !== -1;
  });
  const folders = files.map(function(file) { return file.path; })
    .filter(function(path, index, all) { return all.indexOf(path) === index; }).sort();
  const canvasFolder = phcepCanvasFolder_(root, false);
  return { files: matches.slice(request.offset, request.offset + 20), total: matches.length,
    nextOffset: request.offset + 20 < matches.length ? request.offset + 20 : null, folders: folders,
    canvasFolderUrl: canvasFolder ? canvasFolder.getUrl() : root.getUrl() };
}

function readScreenshotCanvas(idOrURL) {
  phcepAuthorizeScreenshot_();
  if (typeof idOrURL !== 'string') throw new Error('請提供畫布 ID／Drive 網址。');
  let id = idOrURL;
  if (id.indexOf('https://') === 0) {
    const url = phcepDraftSharedURL_(id);
    if (url.host !== 'drive.google.com') throw new Error('請使用 Drive 可編輯畫布檔網址。');
    const match = /\/file\/d\/([A-Za-z0-9_-]{1,200})(?:\/|$|\?)/.exec(url.path);
    if (!match) throw new Error('請提供單一 Drive 可編輯畫布檔，不是 PNG／資料夾。');
    id = match[1];
  }
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(id)) throw new Error('畫布 ID 無效。');
  const root = phcepScreenshotRoot_();
  const file = DriveApp.getFileById(id);
  if (file.isTrashed() || !/\.phcep-canvas\.json$/i.test(file.getName()) || file.getSize() > 36 * 1024 * 1024) {
    throw new Error('檔案不是可讀取的畫布，或已刪除／超過 36 MB。');
  }
  if (!phcepCanvasPath_(file, root.getId())) throw new Error('畫布不在 LINE 資料夾或其子資料夾內。');
  return JSON.stringify(phcepCanvasParse_(file.getBlob().getDataAsString('UTF-8')));
}
function phcepAIEditImage_(model, key, messages) {
  const latest = messages[messages.length - 1].content;
  const images = latest.filter(function(part) { return part.type === 'image_url'; });
  if (images.length !== 1) throw new Error('實際改圖一次須選取一張圖片。');
  const match = /^data:(image\/(?:png|jpeg));base64,(.+)$/.exec(images[0].image_url.url);
  const bytes = phcepScreenshotBytes_({ mimeType: match[1], base64: match[2] });
  const body = phcepAIHTTP_('https://air.cgu.edu.tw/cgullmapi/v1/images/edits', {
    method: 'post', headers: { Authorization: 'Bearer ' + key },
    payload: { model: model.id, prompt: latest[0].text, image: Utilities.newBlob(bytes, match[1], 'source.' +
      (match[1] === 'image/png' ? 'png' : 'jpg')), n: '1', quality: 'low', size: '1024x1024', output_format: 'png' }
  }, 'CGU');
  if (!body || !Array.isArray(body.data) || body.data.length !== 1 ||
      typeof body.data[0].b64_json !== 'string') {
    throw new Error('CGU 未回傳一張 base64 圖片；不會下載未知圖片網址或自動重試。');
  }
  const image = { mimeType: 'image/png', base64: body.data[0].b64_json };
  const output = phcepScreenshotBytes_(image);
  const hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, output)
    .map(function(byte) { return ('0' + (byte & 255).toString(16)).slice(-2); }).join('');
  return { answer: 'AI 圖片草稿（尚未儲存）：PNG，' + output.length + ' bytes，SHA256 ' + hash +
      '。記憶只保留提問與圖片指紋；關閉頁面後須重新選圖。',
    image: image, model: model.id, provider: model.provider, truncated: false };
}
