(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.PHCEP_ACCOUNT = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CLIENT_ID = '771069880245-90t57k8ds47rjcjrij4grj2nunkcciju.apps.googleusercontent.com';
  const SCOPES = [
    'https://www.googleapis.com/auth/drive.appdata',
    'https://www.googleapis.com/auth/spreadsheets.readonly'
  ];
  const FILE_NAME = 'phcep-portal-launches.json';
  const DRIVE = 'https://www.googleapis.com/drive/v3/files';
  const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';

  async function request(fetchFn, token, url, options) {
    const response = await fetchFn(url, {
      ...options,
      headers: { ...(options && options.headers), Authorization: 'Bearer ' + token },
      redirect: 'error',
      referrerPolicy: 'no-referrer'
    });
    if (!response.ok) throw new Error('Google 服務回應 HTTP ' + response.status + '。');
    return response.json();
  }

  async function findFile(fetchFn, token) {
    const query = new URLSearchParams({
      spaces: 'appDataFolder', q: "name = '" + FILE_NAME + "' and trashed = false",
      fields: 'files(id,name),nextPageToken', pageSize: '2'
    });
    const result = await request(fetchFn, token, DRIVE + '?' + query);
    if (!Array.isArray(result.files) || result.nextPageToken || result.files.length > 1 ||
        result.files.some(file => !file || typeof file.id !== 'string' || !file.id)) {
      throw new Error('雲端入口設定不唯一或格式無效，請檢查後再試。');
    }
    return result.files.length ? result.files[0].id : null;
  }

  async function read(fetchFn, token) {
    const id = await findFile(fetchFn, token);
    if (!id) return null;
    return request(fetchFn, token, DRIVE + '/' + encodeURIComponent(id) + '?alt=media');
  }

  async function write(fetchFn, token, value) {
    const id = await findFile(fetchFn, token);
    if (id) {
      await request(fetchFn, token, UPLOAD + '/' + encodeURIComponent(id) + '?uploadType=media', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(value)
      });
    } else {
      const boundary = 'phcep_' + crypto.randomUUID();
      const metadata = JSON.stringify({ name: FILE_NAME, parents: ['appDataFolder'] });
      const body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        metadata + '\r\n--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify(value) + '\r\n--' + boundary + '--';
      await request(fetchFn, token, UPLOAD + '?uploadType=multipart', {
        method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body
      });
    }
  }

  async function resolveLineSheet(fetchFn, token, url) {
    const parsed = new URL(url);
    const id = parsed.pathname.split('/')[3];
    const result = await request(fetchFn, token,
      'https://sheets.googleapis.com/v4/spreadsheets/' + encodeURIComponent(id) +
      '?fields=sheets(properties(sheetId,title))');
    if (!Array.isArray(result.sheets)) throw new Error('試算表分頁資料格式無效。');
    const matches = result.sheets.filter(sheet => sheet.properties && sheet.properties.title === 'LINE對話');
    if (matches.length !== 1 || !Number.isSafeInteger(matches[0].properties.sheetId) ||
        matches[0].properties.sheetId < 0) throw new Error('找不到 LINE對話 分頁。');
    parsed.search = '';
    parsed.hash = 'gid=' + matches[0].properties.sheetId;
    return parsed.href;
  }

  return { CLIENT_ID, SCOPES, read, write, resolveLineSheet };
}));
