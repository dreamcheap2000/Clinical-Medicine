const PHCEP_SCREENSHOT_FOLDER_ID_ = '1Jk4N829WWcbFOVMDitXOVU5oTLSwch-c';
const PHCEP_SCREENSHOT_MAX_BYTES_ = 5 * 1024 * 1024;

function phcepScreenshotFolderId_() {
  const configured = String(PropertiesService.getScriptProperties()
    .getProperty('SCREENSHOT_FOLDER_ID') || '').trim();
  if (configured && !/^[A-Za-z0-9_-]{10,200}$/.test(configured)) {
    throw new Error('SCREENSHOT_FOLDER_ID is invalid.');
  }
  return configured || PHCEP_SCREENSHOT_FOLDER_ID_;
}

function phcepScreenshotRoot_() {
  const folder = DriveApp.getFolderById(phcepScreenshotFolderId_());
  if (folder.isTrashed()) throw new Error('LINE 資料夾已在垃圾桶，請先還原。');
  return folder;
}

function phcepScreenshotName_(value) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 160 ||
      /[\\/\u0000-\u001f\u007f]/.test(value) || /^\.\.?$/.test(value.trim())) {
    throw new Error('名稱須為 1–160 字，且不可包含斜線或控制字元。');
  }
  return value.trim();
}

function phcepScreenshotTarget_(root, groupId) {
  if (typeof phcepDraftTarget_ === 'function') return phcepDraftTarget_(root, groupId);
  if (groupId === '') return root;
  if (typeof groupId !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(groupId)) {
    throw new Error('群組無效，請重新開啟截圖視窗。');
  }
  const folder = DriveApp.getFolderById(groupId);
  const parents = folder.getParents();
  let belongs = false;
  while (parents.hasNext()) {
    if (parents.next().getId() === root.getId()) belongs = true;
  }
  if (folder.isTrashed() || !belongs) throw new Error('群組已移動或刪除，請重新選擇。');
  return folder;
}

function getScreenshotInbox() {
  phcepAuthorizeScreenshot_();
  const root = phcepScreenshotRoot_();
  const folders = root.getFolders();
  const groups = [];
  while (folders.hasNext()) {
    const folder = folders.next();
    if (folder.isTrashed()) continue;
    if (groups.length >= 500) throw new Error('LINE 子資料夾超過 500 個，請先整理後再開啟。');
    groups.push({ id: folder.getId(), name: folder.getName() });
  }
  groups.sort(function(a, b) { return a.name.localeCompare(b.name); });
  if (typeof phcepDraftDestinations_ === 'function') {
    groups.splice(0, groups.length, ...phcepDraftDestinations_());
  }
  const result = { url: root.getUrl(), groups: groups, maxBytes: PHCEP_SCREENSHOT_MAX_BYTES_ };
  if (typeof phcepScreenshotAIConfig_ === 'function') result.ai = phcepScreenshotAIConfig_();
  return result;
}

function createScreenshotGroup(name, parentId) {
  phcepAuthorizeScreenshot_();
  name = phcepScreenshotName_(name);
  return phcepWithLock_(function() {
    const root = parentId === undefined ? phcepScreenshotRoot_() : phcepScreenshotTarget_(phcepScreenshotRoot_(), parentId);
    const matches = root.getFoldersByName(name);
    while (matches.hasNext()) {
      if (!matches.next().isTrashed()) throw new Error('同名群組已存在，請從群組選單選取。');
    }
    const folder = root.createFolder(name);
    return { id: folder.getId(), name: folder.getName(), url: folder.getUrl() };
  });
}

function phcepScreenshotBytes_(request) {
  if (!request || typeof request !== 'object' ||
      ['image/png', 'image/jpeg'].indexOf(request.mimeType) === -1 ||
      typeof request.base64 !== 'string' || !request.base64 ||
      request.base64.length > 4 * Math.ceil(PHCEP_SCREENSHOT_MAX_BYTES_ / 3) ||
      request.base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(request.base64)) {
    throw new Error('只接受 PNG/JPEG 截圖，每張最多 5 MB。');
  }
  const bytes = Utilities.base64Decode(request.base64);
  if (!bytes.length || bytes.length > PHCEP_SCREENSHOT_MAX_BYTES_ ||
      Utilities.base64Encode(bytes) !== request.base64) {
    throw new Error('截圖資料無效或超過 5 MB。');
  }
  const signature = bytes.slice(0, 8).map(function(byte) { return byte & 255; });
  const png = [137, 80, 78, 71, 13, 10, 26, 10];
  if ((request.mimeType === 'image/png' && !png.every(function(byte, i) { return signature[i] === byte; })) ||
      (request.mimeType === 'image/jpeg' &&
        !(signature[0] === 255 && signature[1] === 216 && signature[2] === 255))) {
    throw new Error('截圖格式與內容不符，請重新擷取。');
  }
  return bytes;
}

function saveScreenshotImage(request) {
  phcepAuthorizeScreenshot_();
  const bytes = phcepScreenshotBytes_(request);
  const name = phcepScreenshotName_(request.name).replace(/\.(png|jpe?g)$/i, '') +
    (request.mimeType === 'image/png' ? '.png' : '.jpg');
  return phcepWithLock_(function() {
    const folder = phcepScreenshotTarget_(phcepScreenshotRoot_(), request.groupId);
    // Never overwrite an existing screenshot, even if its display name matches.
    const file = folder.createFile(Utilities.newBlob(bytes, request.mimeType, name));
    if (typeof phcepDraftCatalogueInvalidate_ === 'function') phcepDraftCatalogueInvalidate_();
    return { id: file.getId(), name: file.getName(), url: file.getUrl(), folderUrl: folder.getUrl() };
  });
}
