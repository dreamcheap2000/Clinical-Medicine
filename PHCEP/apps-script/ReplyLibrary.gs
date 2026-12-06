var PHCEP_REPLY_FOLDER_ = '1Jk4N829WWcbFOVMDitXOVU5oTLSwch-c';
var PHCEP_DRIVE_LIBRARY_ = 'Drive檔案庫';
var PHCEP_DRIVE_BROWSE_ = '📂 更多 Drive 檔案／更新檔案庫';
var PHCEP_DRIVE_REFRESH_ = '📁 更新 Drive 檔案選單（只更新，不發送）';
var PHCEP_DRIVE_SEARCH_ = 'Drive搜尋 (關鍵字)';

function phcepReplyFolderId_() {
  var configured = phcepProperty_('REPLY_LIBRARY_FOLDER_ID');
  if (configured && !/^[A-Za-z0-9_-]{10,200}$/.test(configured)) {
    throw new Error('REPLY_LIBRARY_FOLDER_ID is invalid.');
  }
  return configured || PHCEP_REPLY_FOLDER_;
}

function phcepDriveSearchColumn_(sheet) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  if (headers.filter(function(value) { return value === PHCEP_DRIVE_SEARCH_; }).length > 1) {
    throw new Error('Duplicate Drive search column.');
  }
  return headers.indexOf(PHCEP_DRIVE_SEARCH_) + 1;
}

function phcepReplyQuestion_(line, row) {
  var question = phcepLinkedText_(line.getRange(row, 6).getValue(), line.getRange(row, 6).getRichTextValue()).trim();
  var media = phcepLinkedText_(line.getRange(row, 7).getValue(), line.getRange(row, 7).getRichTextValue()).trim();
  return question + (media && question.indexOf(media) === -1 ? (question ? '\n' : '') + media : '');
}

function inspectPHCEPReplyLibrary() {
  phcepAuthorizeClinician_();
  var ss = phcepSpreadsheet_(), library = ss.getSheetByName(PHCEP_DRIVE_LIBRARY_), history = ss.getSheetByName('PHCEP回覆歷史');
  var report = { files: phcepDriveItems_(ss).length, searchColumn: phcepDriveSearchColumn_(ss.getSheetByName('LINE對話')),
    historyCollectHeader: !!history && history.getMaxColumns() >= 7 && history.getRange(1, 6).getValue() === '收錄 (勾選)',
    catalogueSelectionHeader: !!library && library.getMaxColumns() >= 10 && library.getRange(1, 9).getValue() === '加入草稿 (勾選)' };
  console.log(JSON.stringify(report));
  return report;
}

function phcepEnsureReplyControls_(ss) {
  var history = ss.getSheetByName('PHCEP回覆歷史');
  phcepApplyColumnValidation_(history, 6, SpreadsheetApp.newDataValidation().requireCheckbox().build());
  history.getRange(1, 6).setNote('勾選收錄本筆已發送回覆至收錄集合，待人工審核；不會發送訊息。');
  var library = ss.getSheetByName(PHCEP_DRIVE_LIBRARY_);
  if (library.getMaxColumns() < 12) library.insertColumnsAfter(library.getMaxColumns(), 12 - library.getMaxColumns());
  if (library.getMaxRows() < 4) library.insertRowsAfter(library.getMaxRows(), 4 - library.getMaxRows());
  var labels = ['目標對話識別', '目標 User ID', '更新檔案庫 (勾選)', '操作結果'];
  labels.forEach(function(label, index) {
    var actual = library.getRange(index + 1, 11).getValue();
    if ((actual && actual !== label) || (!actual && library.getRange(index + 1, 12).getValue() !== '')) {
      throw new Error('Unmanaged data overlaps Drive library controls.');
    }
  });
  labels.forEach(function(label, index) { library.getRange(index + 1, 11).setValue(label); });
  library.getRange(3, 12).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
  phcepApplyColumnValidation_(library, 9, SpreadsheetApp.newDataValidation().requireCheckbox().build());
  library.getRange(1, 9).setNote('先在 LINE對話 H 欄選「更多 Drive 檔案」指定目標，再搜尋檔名並勾選。只附加到草稿，不發送。');
  var line = ss.getSheetByName('LINE對話');
  var column = phcepDriveSearchColumn_(line);
  if (!column) {
    column = Math.max(12, line.getLastColumn()) + 1;
    if (line.getMaxColumns() < column) line.insertColumnsAfter(line.getMaxColumns(), column - line.getMaxColumns());
    line.getRange(1, column).setValue(PHCEP_DRIVE_SEARCH_);
  }
  line.getRange(1, column).setNote('輸入檔名、群組或關鍵字更新 H 建議；輸入「實證收錄:PMID」可加入已發布實證草稿。均不會發送訊息。');
  library.getRange(1, 5).setNote('保留可編輯關鍵字，每行一項；供本機文字匹配使用。');
}

function phcepDriveItems_(ss) {
  var sheet = ss.getSheetByName(PHCEP_DRIVE_LIBRARY_);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, 7).getValues().map(function(row, index) {
    return { row: index + 2, id: String(row[0]), name: phcepPlainText_(row[1]), path: phcepPlainText_(row[2]),
      url: String(row[3]), keywords: phcepPlainText_(row[4]), recent: row[5] instanceof Date ? row[5].getTime() : 0,
      frequency: Number(row[6]) || 0 };
  }).filter(function(item) {
    return /^[A-Za-z0-9_-]+$/.test(item.id) && item.name;
  });
}

// Drive is read only on explicit refresh/selection, never on webhook ingestion.
function phcepRefreshDriveLibrary_(ss) {
  var sheet = ss.getSheetByName(PHCEP_DRIVE_LIBRARY_);
  if (!sheet) throw new Error('Run migratePHCEPLayout first.');
  var previous = {};
  phcepDriveItems_(ss).forEach(function(item) { previous[item.id] = item; });
  var rootId = phcepReplyFolderId_();
  var pending = [{ folder: DriveApp.getFolderById(rootId), path: 'LINE' }];
  var seenFolders = {}, seenFiles = {}, rows = [], folders = 0, started = Date.now(), indexedAt = new Date();
  while (pending.length) {
    if (++folders > 200 || Date.now() - started > 120000) throw new Error('Drive library exceeds 200 folders / 120 seconds; no catalogue changes saved.');
    var current = pending.shift();
    var folder = current.folder;
    if (folder.isTrashed()) {
      if (folder.getId() === rootId) throw new Error('LINE folder is trashed; old index retained.');
      continue;
    }
    if (seenFolders[folder.getId()]) continue;
    seenFolders[folder.getId()] = true;
    var files = folder.getFiles();
    while (files.hasNext()) {
      if (Date.now() - started > 120000) throw new Error('Drive scan timeout; no catalogue changes saved.');
      var file = files.next();
      var id = file.getId();
      if (file.isTrashed() || seenFiles[id] || file.getMimeType() === 'application/vnd.google-apps.shortcut') continue;
      if (rows.length >= 2000) throw new Error('Drive library exceeds 2000 files; no catalogue changes saved.');
      seenFiles[id] = true;
      var old = previous[id];
      rows.push([id, phcepLiteral_(file.getName()), phcepLiteral_(current.path), file.getUrl(),
        phcepLiteral_(old ? old.keywords : ''), old && old.recent ? new Date(old.recent) : '', old ? old.frequency : 0,
        indexedAt, false, '']);
    }
    var children = folder.getFolders();
    while (children.hasNext()) {
      var child = children.next();
      if (pending.length + folders >= 200) throw new Error('Drive library exceeds 200 folders; no catalogue changes saved.');
      pending.push({ folder: child, path: current.path + '/' + child.getName() });
    }
  }
  rows.sort(function(a, b) { return String(a[2]).localeCompare(String(b[2])) || String(a[1]).localeCompare(String(b[1])); });
  var required = rows.length + 1;
  if (sheet.getMaxRows() < required) sheet.insertRowsAfter(sheet.getMaxRows(), required - sheet.getMaxRows());
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, 10).clearContent();
  if (rows.length) sheet.getRange(2, 1, rows.length, 10).setValues(rows);
  phcepApplyColumnValidation_(sheet, 9, SpreadsheetApp.newDataValidation().requireCheckbox().build());
  sheet.getRange(4, 12).setValue('✅ 已更新 ' + rows.length + ' 個檔案；' + new Date().toISOString());
  return rows.length;
}

function refreshPHCEPDriveLibrary() {
  phcepAuthorizeClinician_();
  return phcepWithLock_(function() {
    var ss = phcepSpreadsheet_();
    var count = phcepRefreshDriveLibrary_(ss);
    phcepRefreshReplyChoices_(ss);
    return { files: count };
  });
}

function phcepRefreshReplyChoices_(ss) {
  var line = ss.getSheetByName('LINE對話');
  var catalogue = { qa: phcepReadQA_(ss), drive: phcepDriveItems_(ss), limit: phcepSuggestionLimit_() };
  catalogue.driveImportance = phcepDriveImportance_(catalogue.qa);
  var count = line.getLastRow() - 1;
  if (count < 1) return;
  var searchColumn = phcepDriveSearchColumn_(line);
  var messages = line.getRange(2, 6, count, 1).getValues();
  var searches = searchColumn ? line.getRange(2, searchColumn, count, 1).getValues() : [];
  var rules = messages.map(function(value, index) {
    var search = searches[index] ? String(searches[index][0] || '').trim() : '';
    return [phcepSuggestionValidation_(phcepSuggestionValues_(value[0], search, catalogue))];
  });
  line.getRange(2, 8, count, 1).setDataValidations(rules);
}

function initializePHCEPReplyLibrary() {
  phcepAuthorizeClinician_();
  return phcepWithLock_(function() {
    var ss = phcepSpreadsheet_();
    ['PHCEP回覆歷史', PHCEP_DRIVE_LIBRARY_].forEach(function(name) {
      phcepProtectSheet_(ss, phcepEnsureSheet_(ss, name, PHCEP_SCHEMAS_[name]), phcepTrustedEditors_());
    });
    phcepEnsureReplyControls_(ss);
    phcepEnsureEditTrigger_(ss);
    var count = phcepRefreshDriveLibrary_(ss);
    phcepRefreshReplyChoices_(ss);
    var report = { files: count, historyCheckboxes: true, suggestionsRefreshed: true, messagesSent: 0 };
    console.log(JSON.stringify(report));
    return report;
  });
}

function phcepDriveImportance_(qa) {
  var importance = {};
  (qa || []).forEach(function(item) {
    var level = phcepNormalizeImportance_(item.importance).value || 0;
    phcepRichLinks_(item.reply).forEach(function(link) {
      var id = phcepDriveFileId_(link);
      if (id) importance[id] = Math.max(importance[id] || 0, level);
    });
  });
  return importance;
}

function phcepDriveChoices_(message, items, qa, importance) {
  var query = phcepNormalizeMatchText_(message);
  importance = importance || phcepDriveImportance_(qa);
  var ranked = items.map(function(item) {
    var terms = [item.name.replace(/\.[^.]+$/, ''), item.path].concat(String(item.keywords || '').split(/\r?\n/));
    var relevance = query ? terms.reduce(function(best, term) {
      return Math.max(best, phcepRelevance_(query, phcepNormalizeMatchText_(term), 0.1));
    }, 0) : 0;
    return { item: item, relevance: relevance,
      score: relevance + phcepMatchBonus_(importance[item.id], item.frequency) };
  });
  var matching = ranked.filter(function(value) { return value.relevance >= 0.1; }).sort(function(a, b) {
    return b.score - a.score || b.relevance - a.relevance || b.item.recent - a.item.recent || a.item.id.localeCompare(b.item.id);
  }).slice(0, 5);
  var recent = ranked.filter(function(value) { return value.item.recent > 0; }).sort(function(a, b) {
    return b.item.recent - a.item.recent || b.item.frequency - a.item.frequency || a.item.id.localeCompare(b.item.id);
  }).slice(0, 3);
  var frequent = ranked.filter(function(value) { return value.item.frequency > 0; }).sort(function(a, b) {
    return b.item.frequency - a.item.frequency || b.item.recent - a.item.recent || a.item.id.localeCompare(b.item.id);
  }).slice(0, 3);
  var browse = ranked.slice().sort(function(a, b) {
    return a.item.name.localeCompare(b.item.name) || a.item.id.localeCompare(b.item.id);
  }).slice(0, 5);
  var chosen = {};
  return matching.concat(recent, frequent, browse).filter(function(value) {
    if (chosen[value.item.id]) return false;
    chosen[value.item.id] = true;
    return true;
  }).map(function(value) {
    return '📎 ' + Math.round(value.relevance * 100) + '% ' + (value.item.recent ? '最近 ' : '') +
      value.item.path.replace(/[\r\n]/g, ' ').slice(0, 30) + ' / ' +
      value.item.name.replace(/[\r\n]/g, ' ').slice(0, 70) + ' [' + value.item.id + ']';
  });
}

function phcepReplyFile_(id) {
  var file = DriveApp.getFileById(id);
  if (file.isTrashed() || file.getMimeType() === 'application/vnd.google-apps.shortcut') throw new Error('Unavailable file.');
  var rootId = phcepReplyFolderId_();
  var pending = [], seen = {}, checked = 0;
  var parents = file.getParents();
  while (parents.hasNext()) pending.push(parents.next());
  while (pending.length) {
    if (++checked > 200) throw new Error('Cannot verify file ancestry.');
    var folder = pending.shift();
    if (folder.isTrashed() || seen[folder.getId()]) continue;
    if (folder.getId() === rootId) return file;
    seen[folder.getId()] = true;
    var ancestors = folder.getParents();
    while (ancestors.hasNext()) pending.push(ancestors.next());
  }
  throw new Error('File is no longer inside the LINE folder.');
}

function phcepAppendDriveReply_(ss, line, row, id) {
  var library = ss.getSheetByName(PHCEP_DRIVE_LIBRARY_);
  var items = phcepDriveItems_(ss);
  var matches = items.filter(function(item) { return item.id === id; });
  if (matches.length !== 1) throw new Error('Refresh Drive library before selecting this file.');
  var item = matches[0];
  var file = phcepReplyFile_(id);
  var draftCell = line.getRange(row, 9);
  var draftRich = draftCell.getRichTextValue();
  var draft = phcepLinkedText_(draftRich ? draftRich.getText() : draftCell.getValue(), draftRich);
  var url = file.getUrl();
  var duplicate = phcepRichLinks_(draft).some(function(link) { return phcepDriveFileId_(link) === id; });
  if (!duplicate) {
    draft += (draft ? '\n\n' : '') + file.getName() + '\n' + url;
    if (draft.length > 49000) throw new Error('Draft exceeds spreadsheet cell limit.');
    phcepSetLinkedText_(line.getRange(row, 9), draft);
  }
  var usedAt = new Date();
  var frequency = item.frequency + (duplicate ? 0 : 1);
  library.getRange(item.row, 2).setValue(phcepLiteral_(file.getName()));
  library.getRange(item.row, 4).setValue(url);
  library.getRange(item.row, 6, 1, 2).setValues([[usedAt, frequency]]);
  item.name = file.getName();
  item.url = url;
  item.recent = usedAt.getTime();
  item.frequency = frequency;
  phcepSyncCollectedRow_(line, row);
  phcepApplySuggestions_(ss, line, row, line.getRange(row, 6).getValue(), { qa: phcepReadQA_(ss), drive: items });
  return duplicate ? 'ℹ️ 草稿已有此檔案，未重複加入；未發送。' : '✅ 已附加檔名與連結至 I 欄草稿；未發送。';
}

function phcepHandleDriveSuggestion_(e, line, row, selected) {
  if (selected !== PHCEP_DRIVE_BROWSE_ && selected !== PHCEP_DRIVE_REFRESH_ &&
      !/^📎 .* \[[A-Za-z0-9_-]+\]$/.test(selected)) return false;
  var layout = phcepLineLayout_(line);
  try {
    var editor = phcepEditorEmail_(e);
    var ss = line.getParent();
    var identity = phcepRowIdentity_(line, row);
    row = phcepLocateOperationRow_(line, identity);
    var library = ss.getSheetByName(PHCEP_DRIVE_LIBRARY_);
    if (!library) throw new Error('Run migratePHCEPLayout first.');
    if (selected === PHCEP_DRIVE_REFRESH_) {
      phcepRefreshDriveLibrary_(ss);
      phcepRefreshReplyChoices_(ss);
      line.getRange(row, 8).clearContent();
      if (layout) phcepSetLineStatus_(line, row, layout, '✅ Drive 選單已更新；未發送。');
      return true;
    }
    if (selected === PHCEP_DRIVE_BROWSE_) {
      library.getRange(1, 12).setValue(phcepLiteral_(identity.value));
      library.getRange(2, 12).setValue(phcepLiteral_(identity.recipient));
      PropertiesService.getScriptProperties().setProperty('PHCEP_DRIVE_TARGET_' + phcepDigest_(editor),
        JSON.stringify({ key: identity.value, recipient: identity.recipient }));
      if (!phcepDriveItems_(ss).length) phcepRefreshDriveLibrary_(ss);
      var url = ss.getUrl() + '#gid=' + library.getSheetId();
      line.getRange(row, 8).setRichTextValue(SpreadsheetApp.newRichTextValue().setText(PHCEP_DRIVE_BROWSE_).setLinkUrl(url).build());
      library.getRange(4, 12).setValue('目標已設定。Ctrl+F 搜尋檔名／群組，勾選 I 欄加入草稿；L3 勾選可更新檔案庫。');
      if (layout) phcepSetLineStatus_(line, row, layout, 'ℹ️ 點 H 欄連結開啟 Drive檔案庫；只加入草稿，不發送。');
    } else {
      var validation = e.range.getDataValidation();
      if (!validation || validation.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST ||
          validation.getCriteriaValues()[0].indexOf(selected) === -1) throw new Error('Stale or forged selection.');
      var id = selected.match(/\[([A-Za-z0-9_-]+)\]$/)[1];
      var result = phcepAppendDriveReply_(ss, line, row, id);
      if (layout) phcepSetLineStatus_(line, row, layout, result);
      line.getRange(row, 8).clearContent();
    }
  } catch (error) {
    line.getRange(row, 8).clearContent();
    var message = '❌ 選檔未完成：請確認授權、LINE 資料夾權限並更新檔案庫；檢查 I 欄，勿重送。';
    line.getRange(row, 8).setNote(message);
    if (layout) phcepSetLineStatus_(line, row, layout, message);
    line.getParent().toast(message, 'Drive 選檔', 8);
  }
  return true;
}

function phcepHandleDriveLibraryEdit_(e) {
  var range = e.range, library = range.getSheet(), ss = library.getParent();
  if (range.getNumRows() !== 1 || range.getNumColumns() !== 1 ||
      !((range.getRow() === 3 && range.getColumn() === 12) || (range.getRow() >= 2 && range.getColumn() === 9))) return;
  if (!phcepIsChecked_(range.getValue())) return;
  range.setValue(false);
  var status = range.getColumn() === 9 ? library.getRange(range.getRow(), 10) : library.getRange(4, 12);
  try {
    return phcepWithLock_(function() {
      var editor = phcepEditorEmail_(e);
      if (range.getColumn() === 12) {
        phcepRefreshDriveLibrary_(ss);
        phcepRefreshReplyChoices_(ss);
        return;
      }
      var line = ss.getSheetByName('LINE對話');
      var visibleTarget = library.getRange(1, 12, 2, 1).getValues();
      var key = phcepPlainText_(visibleTarget[0][0]);
      var recipient = phcepPlainText_(visibleTarget[1][0]);
      if (!key || !recipient) throw new Error('Select the target from LINE對話 H first.');
      var saved = PropertiesService.getScriptProperties().getProperty('PHCEP_DRIVE_TARGET_' + phcepDigest_(editor));
      var target = saved ? JSON.parse(saved) : null;
      if (!target || target.key !== key || target.recipient !== recipient) throw new Error('Reselect target conversation with your own account.');
      var candidates = [];
      var conversations = line.getLastRow() > 1 ? line.getRange(2, 1, line.getLastRow() - 1, 11).getValues() : [];
      conversations.forEach(function(values, index) {
        if (String(values[10] || values[0] || '') === key && String(values[2] || '').trim() === recipient) candidates.push(index + 2);
      });
      if (candidates.length !== 1) throw new Error('Target conversation changed or is ambiguous.');
      var result = phcepAppendDriveReply_(ss, line, candidates[0], String(library.getRange(range.getRow(), 1).getValue()));
      status.setValue(result);
    }, 20000);
  } catch (error) {
    status.setValue('❌ 未完成：請從 LINE對話 H 重新指定目標，確認授權與 Drive 權限；檢查草稿後再試。');
    ss.toast('Drive 選檔／更新失敗；請查看操作結果。', 'PHCEP', 8);
  }
}

function phcepCollectHistoryRow_(ss, history, row, collector) {
  var record = history.getRange(row, 1, 1, 5).getValues()[0];
  var operation = phcepPlainText_(record[0]), eventKey = phcepPlainText_(record[1]);
  if (!operation || !eventKey) throw new Error('History identity required.');
  var duplicate = history.getRange(2, 1, history.getLastRow() - 1, 1).getValues().filter(function(value) {
    return phcepPlainText_(value[0]) === operation;
  });
  if (duplicate.length !== 1) throw new Error('Duplicate operation identity.');
  var question = phcepLinkedText_(record[4], history.getRange(row, 5).getRichTextValue()).trim();
  if (!question) {
    var line = ss.getSheetByName('LINE對話'), sourceRows = [];
    var conversations = line.getLastRow() > 1 ? line.getRange(2, 1, line.getLastRow() - 1, 11).getValues() : [];
    conversations.forEach(function(values, index) {
      if (phcepPlainText_(values[10] || values[0]) === eventKey) sourceRows.push(index + 2);
    });
    if (sourceRows.length !== 1) throw new Error('Source conversation missing or ambiguous.');
    question = phcepReplyQuestion_(line, sourceRows[0]);
  }
  var reply = phcepLinkedText_(record[3], history.getRange(row, 4).getRichTextValue()).trim();
  if (!question || !reply || question.length > 49000 || reply.length > 49000) throw new Error('Question/reply missing or too long.');
  if (!phcepPlainText_(record[4]).trim()) phcepSetLinkedText_(history.getRange(row, 5), question);
  var collections = ss.getSheetByName(PHCEP_COLLECTION_SHEET_);
  var key = phcepDigest_('history\n' + operation);
  var keys = collections.getLastRow() > 1 ? collections.getRange(2, 1, collections.getLastRow() - 1, 1).getValues() : [];
  var matches = [];
  keys.forEach(function(value, index) { if (String(value[0]) === key) matches.push(index + 2); });
  if (matches.length > 1) throw new Error('Duplicate collection identity.');
  var target = matches[0];
  if (!target) {
    collections.appendRow([key, '待審核', '', '', '歷史單筆回覆', '已發送', '', phcepLiteral_(eventKey), '', '', new Date(), phcepLiteral_(collector), '', '']);
    target = collections.getLastRow();
  }
  var changed = phcepCellText_(collections.getRange(target, 3)) !== question || phcepCellText_(collections.getRange(target, 4)) !== reply;
  if (changed) {
    collections.getRange(target, 2).setValue('待審核');
    phcepSetLinkedText_(collections.getRange(target, 3), question);
    phcepSetLinkedText_(collections.getRange(target, 4), reply);
    collections.getRange(target, 13).setValue('歷史回覆收錄／更新，需人工審核。');
  }
  collections.getRange(target, 10).setValue('PHCEP回覆歷史!' + row);
  return '✅ 已收錄至收錄集合第 ' + target + ' 列' + (changed ? '（待審核）；未發送。' : '（內容未變）；未發送。');
}

function phcepHandleHistoryCollectionEdit_(e) {
  var range = e.range, sheet = range.getSheet();
  if (range.getColumn() !== 6 || range.getNumColumns() !== 1 || range.getRow() < 2) return;
  try {
    return phcepWithLock_(function() {
      var collector = phcepEditorEmail_(e);
      for (var row = range.getRow(); row < range.getRow() + range.getNumRows(); row++) {
        if (!phcepIsChecked_(sheet.getRange(row, 6).getValue())) continue;
        try {
          sheet.getRange(row, 7).setValue(phcepCollectHistoryRow_(sheet.getParent(), sheet, row, collector));
        } catch (error) {
          sheet.getRange(row, 6).setValue(false);
          sheet.getRange(row, 7).setValue('❌ 未收錄：來源對話／回覆或識別有誤，請檢查後重試。');
        }
      }
    }, 20000);
  } catch (error) {
    for (var row = range.getRow(); row < range.getRow() + range.getNumRows(); row++) {
      if (!phcepIsChecked_(sheet.getRange(row, 6).getValue())) continue;
      sheet.getRange(row, 6).setValue(false);
      sheet.getRange(row, 7).setValue('❌ 未收錄：無可驗證的授權編輯者或系統忙碌，請重試。');
    }
  }
}
