// Isolated, synthetic-only, spreadsheet-bound prototype.
var STROKE_LOG = 'StrokePrototypeEvents';
var STROKE_HEADER = 'SYNTHETIC_PROTOTYPE_EVENT_V1';
var STROKE_SPREADSHEET_PROPERTY = 'STROKE_SYNTHETIC_SPREADSHEET_ID';
var STROKE_STATES = {
  request: { DRAFT: 'REQUESTED', REJECTED: 'REQUESTED', CANCELLED: 'REQUESTED' },
  acknowledge: { REQUESTED: 'ACKNOWLEDGED' },
  accept: { ACKNOWLEDGED: 'ACCEPTED' },
  reject: { REQUESTED: 'REJECTED', ACKNOWLEDGED: 'REJECTED' },
  depart: { ACCEPTED: 'DEPARTED' },
  arrive: { DEPARTED: 'ARRIVED' },
  cancel: { REQUESTED: 'CANCELLED', ACKNOWLEDGED: 'CANCELLED', ACCEPTED: 'CANCELLED', DEPARTED: 'CANCELLED' }
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('中風協作測試')
    .addItem('初始化獨立測試表', 'strokeSetup')
    .addItem('開啟測試面板', 'strokeOpen').addToUi();
}

function strokeSetup() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.prompt('僅限合成資料', '必須使用全新、獨立的測試試算表。輸入 SYNTHETIC 確認；不可輸入真實病患資料。', ui.ButtonSet.OK_CANCEL);
  if (answer.getSelectedButton() !== ui.Button.OK || answer.getResponseText() !== 'SYNTHETIC') {
    ui.alert('未初始化。');
    return;
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (PropertiesService.getScriptProperties().getProperty(STROKE_SPREADSHEET_PROPERTY)) {
      throw new Error('此專案已有測試試算表設定；未修改。');
    }
    if (ss.getSheetByName(STROKE_LOG)) throw new Error('事件工作表已存在；未修改。');
    var sheets = ss.getSheets();
    if (sheets.length !== 1 || sheets[0].getLastRow() !== 0) {
      throw new Error('請使用只有一個空白工作表的全新測試試算表。');
    }
    var sheet = ss.insertSheet(STROKE_LOG);
    sheet.getRange(1, 1).setValue(STROKE_HEADER);
    sheet.setFrozenRows(1);
    SpreadsheetApp.flush();
    PropertiesService.getScriptProperties().setProperty(STROKE_SPREADSHEET_PROPERTY, ss.getId());
  } finally {
    lock.releaseLock();
  }
  ui.alert('已初始化。請只與可信任的測試成員分享此試算表；所有編輯者可查看及修改所有資料。');
}

function strokeOpen() {
  strokeSheet_();
  SpreadsheetApp.getUi().showSidebar(HtmlService.createHtmlOutputFromFile('Panel').setTitle('中風協作：合成測試'));
}

function strokeSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty(STROKE_SPREADSHEET_PROPERTY);
  if (!id) throw new Error('尚未設定測試試算表；請先從新測試表初始化。');
  var sheet = SpreadsheetApp.openById(id).getSheetByName(STROKE_LOG);
  if (!sheet || sheet.getRange(1, 1).getValue() !== STROKE_HEADER) {
    throw new Error('請先在獨立測試試算表初始化；事件表格式不符。');
  }
  return sheet;
}

function strokeText_(value, name, max, required) {
  if (typeof value !== 'string') throw new Error(name + ' 必須是文字。');
  var text = value.trim();
  if ((required && !text) || text.length > max) throw new Error(name + ' 長度不正確。');
  return text;
}

function strokeUuid_(value) {
  if (typeof value !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error('請求識別碼無效。');
  }
  return value.toLowerCase();
}

function strokeInput_(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('輸入無效。');
  var allowed = ['requestId', 'caseId', 'expectedVersion', 'type', 'actor', 'branch', 'source', 'observedAt', 'finding', 'text', 'snapshot'];
  Object.keys(input).forEach(function (key) {
    if (allowed.indexOf(key) < 0) throw new Error('不支援的欄位：' + key);
  });
  var type = strokeText_(input.type, '事件', 20, true);
  if (['create', 'note', 'correction'].indexOf(type) < 0 && !Object.prototype.hasOwnProperty.call(STROKE_STATES, type)) {
    throw new Error('不支援的事件。');
  }
  var caseId = input.caseId === '' ? '' : strokeUuid_(input.caseId);
  if ((type === 'create') !== (caseId === '')) throw new Error('個案識別碼不符合事件。');
  if (!Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 ||
      (type === 'create' && input.expectedVersion !== 0)) throw new Error('版本無效。');
  var observedAt = strokeText_(input.observedAt, '資料時間', 24, true);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(observedAt) ||
      !Number.isFinite(Date.parse(observedAt)) || new Date(observedAt).toISOString() !== observedAt) {
    throw new Error('資料時間必須是有效的 UTC 時間。');
  }
  var finding = strokeText_(input.finding, '影像發現', 7, true);
  if (['unknown', 'yes', 'no'].indexOf(finding) < 0) throw new Error('影像發現無效。');
  var result = {
    requestId: strokeUuid_(input.requestId), caseId: caseId,
    expectedVersion: input.expectedVersion, type: type,
    actor: strokeText_(input.actor, '測試操作者', 80, true),
    branch: strokeText_(input.branch, '測試分院', 80, true),
    source: strokeText_(input.source, '資料來源', 120, true),
    observedAt: observedAt, finding: finding,
    text: strokeText_(input.text, '測試紀錄', 4000, true)
  };
  if (Object.prototype.hasOwnProperty.call(input, 'snapshot')) {
    if (type !== 'create' && type !== 'note') throw new Error('只有建立或補充事件可包含表單快照。');
    if (!Array.isArray(input.snapshot) || !input.snapshot.length || input.snapshot.length > 300) {
      throw new Error('表單快照無效。');
    }
    var keys = {};
    result.snapshot = input.snapshot.map(function (field) {
      if (!field || typeof field !== 'object' || Array.isArray(field) ||
          Object.keys(field).sort().join(',') !== 'key,value') throw new Error('快照欄位無效。');
      var key = strokeText_(field.key, '快照欄位', 100, true);
      var value = strokeText_(field.value, '快照值', 500, false);
      if (!/^[A-Za-z0-9_-]+$/.test(key) || keys[key]) throw new Error('快照欄位重複或無效。');
      keys[key] = true;
      return { key: key, value: value };
    });
    if (JSON.stringify(result.snapshot).length > 35000) throw new Error('表單快照過大。');
  }
  return result;
}

function strokeEvents_(sheet) {
  var count = sheet.getLastRow() - 1;
  if (!count) return [];
  return sheet.getRange(2, 1, count, 1).getValues().map(function (row) {
    if (typeof row[0] !== 'string' || !row[0]) throw new Error('事件紀錄損毀；請停止使用並檢查測試表。');
    var event = JSON.parse(row[0]);
    if (!event || !event.input || !event.caseId || !Number.isSafeInteger(event.version)) {
      throw new Error('事件紀錄損毀；請停止使用並檢查測試表。');
    }
    return event;
  });
}

function strokeCases_(events) {
  var cases = {};
  events.forEach(function (event) {
    var current = cases[event.caseId];
    if ((!current && (event.version !== 1 || event.input.type !== 'create')) ||
        (current && event.version !== current.version + 1)) {
      throw new Error('事件版本不連續；請停止使用並檢查測試表。');
    }
    if (!current) current = cases[event.caseId] = { caseId: event.caseId, version: 0, status: 'DRAFT', events: [] };
    current.version = event.version;
    current.status = event.status;
    current.events.push(event);
  });
  return Object.keys(cases).map(function (id) { return cases[id]; }).reverse();
}

function strokeList() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return strokeCases_(strokeEvents_(strokeSheet_()));
  } finally {
    lock.releaseLock();
  }
}

function strokeSave(raw) {
  var input = strokeInput_(raw);
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = strokeSheet_();
    var events = strokeEvents_(sheet);
    var existing = events.filter(function (event) { return event.input.requestId === input.requestId; })[0];
    if (existing) {
      if (JSON.stringify(existing.input) !== JSON.stringify(input)) throw new Error('請求識別碼已用於不同內容。');
      return existing;
    }

    var cases = strokeCases_(events);
    var current = cases.filter(function (item) { return item.caseId === input.caseId; })[0];
    if (input.type !== 'create' && (!current || current.version !== input.expectedVersion)) {
      throw new Error('個案不存在或版本已變更；請重新整理並重新檢視。');
    }
    var status = current ? current.status : 'DRAFT';
    if (Object.prototype.hasOwnProperty.call(STROKE_STATES, input.type)) {
      var next = STROKE_STATES[input.type][status];
      if (!next) throw new Error('目前狀態不允許此事件。');
      status = next;
    }
    var event = {
      caseId: current ? current.caseId : Utilities.getUuid().toLowerCase(),
      version: current ? current.version + 1 : 1,
      status: status, recordedAt: new Date().toISOString(), input: input
    };
    sheet.getRange(sheet.getLastRow() + 1, 1).setValue(JSON.stringify(event));
    SpreadsheetApp.flush();
    return event;
  } finally {
    lock.releaseLock();
  }
}

function strokeApiList() {
  return strokeList().map(function (item) {
    return { caseId: item.caseId, version: item.version, status: item.status };
  });
}

function strokeApiSave(input) {
  if (!input || !input.snapshot) throw new Error('缺少表單快照。');
  return strokeSave(input);
}
