var PHCEP_EVIDENCE_SHEET_ = 'PHCEP實證版本';
var PHCEP_EVIDENCE_HEADERS_ = ['操作 ID', '文獻群組 ID', '版本', 'PMID', '草稿 JSON', '內容雜湊', '建立時間'];

function initializePHCEPEvidenceStorage() {
  phcepAuthorizeClinician_();
  return phcepWithLock_(function() {
    var ss = phcepSpreadsheet_();
    if (!ss.getSheetByName(PHCEP_COLLECTION_SHEET_)) throw new Error('請先建立收錄集合。');
    var sheet = phcepEnsureSheet_(ss, PHCEP_EVIDENCE_SHEET_, PHCEP_EVIDENCE_HEADERS_);
    phcepProtectSheet_(ss, sheet, phcepTrustedEditors_());
    return { ok: true, sheet: PHCEP_EVIDENCE_SHEET_ };
  }, 20000);
}

function phcepEvidencePayload_(input) {
  var keys = ['requestId', 'chainId', 'expectedVersion', 'pmid', 'title', 'journal',
    'publicationDate', 'question', 'answer', 'submitter'];
  if (!input || typeof input !== 'object' || Array.isArray(input) ||
      Object.keys(input).sort().join(',') !== keys.slice().sort().join(',')) {
    throw new Error('INVALID_EVIDENCE_DRAFT');
  }
  var uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (typeof input.requestId !== 'string' || !uuid.test(input.requestId) ||
      typeof input.chainId !== 'string' || !uuid.test(input.chainId) ||
      !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0 ||
      typeof input.pmid !== 'string' || !/^[0-9]{1,12}$/.test(input.pmid)) {
    throw new Error('INVALID_EVIDENCE_DRAFT');
  }
  function text(value, limit, required) {
    if (typeof value !== 'string' || value.length > limit ||
        /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) {
      throw new Error('INVALID_EVIDENCE_DRAFT');
    }
    value = value.trim();
    if (required && !value) throw new Error('INVALID_EVIDENCE_DRAFT');
    return value;
  }
  var submitter = text(input.submitter, 254, true).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(submitter)) throw new Error('INVALID_EVIDENCE_DRAFT');
  var question = text(input.question, 3000, true);
  var answer = text(input.answer, 9000, true);
  if (question.charAt(0) === "'" || answer.charAt(0) === "'") throw new Error('INVALID_EVIDENCE_DRAFT');
  return {
    requestId: input.requestId.toLowerCase(), chainId: input.chainId.toLowerCase(),
    expectedVersion: input.expectedVersion, pmid: input.pmid,
    title: text(input.title, 1000, true), journal: text(input.journal, 300, false),
    publicationDate: text(input.publicationDate, 100, false),
    question: question, answer: answer,
    submitter: submitter
  };
}

function phcepEvidenceAnswer_(payload) {
  return payload.answer + '\n\n來源： https://pubmed.ncbi.nlm.nih.gov/' + payload.pmid + '/';
}

function phcepEvidenceRows_(sheet) {
  return sheet.getLastRow() > 1 ?
    sheet.getRange(2, 1, sheet.getLastRow() - 1, PHCEP_EVIDENCE_HEADERS_.length).getValues() : [];
}

function phcepEvidenceRequireHeaders_(sheet, headers) {
  if (sheet.getMaxColumns() < headers.length ||
      sheet.getRange(1, 1, 1, headers.length).getValues()[0].some(function(value, i) {
        return value !== headers[i];
      })) throw new Error('EVIDENCE_SCHEMA_MISMATCH');
}

function phcepEvidenceReadRow_(row) {
  var json = String(row[4] || '');
  if (phcepDigest_(json) !== String(row[5] || '')) throw new Error('EVIDENCE_HISTORY_CORRUPT');
  var payload;
  try { payload = phcepEvidencePayload_(JSON.parse(json)); }
  catch (error) { throw new Error('EVIDENCE_HISTORY_CORRUPT'); }
  if (JSON.stringify(payload) !== json || payload.requestId !== String(row[0]) ||
      payload.chainId !== String(row[1]) || payload.pmid !== String(row[3]) ||
      payload.expectedVersion + 1 !== Number(row[2])) throw new Error('EVIDENCE_HISTORY_CORRUPT');
  return payload;
}

function phcepEvidenceCollectionKey_(requestId) {
  return 'EVIDENCE-' + requestId;
}

function phcepEvidenceQaId_(chainId) {
  return 'COL-' + phcepDigest_('PubMed\n' + chainId).slice(0, 24);
}

// Internal only: the eventual authenticated caller must supply its verified identity.
function phcepEvidenceSaveDraft_(input) {
  var payload = phcepEvidencePayload_(input);
  return phcepWithLock_(function() {
    var ss = phcepSpreadsheet_();
    var history = ss.getSheetByName(PHCEP_EVIDENCE_SHEET_);
    var collection = ss.getSheetByName(PHCEP_COLLECTION_SHEET_);
    if (!history || !collection) throw new Error('EVIDENCE_STORAGE_NOT_INITIALIZED');
    phcepEvidenceRequireHeaders_(history, PHCEP_EVIDENCE_HEADERS_);
    phcepEvidenceRequireHeaders_(collection, PHCEP_SCHEMAS_[PHCEP_COLLECTION_SHEET_]);
    var rows = phcepEvidenceRows_(history);
    var json = JSON.stringify(payload);
    var digest = phcepDigest_(json);
    var matching = rows.filter(function(row) { return String(row[0]) === payload.requestId; });
    if (matching.length > 1) throw new Error('EVIDENCE_HISTORY_CORRUPT');
    var version;
    var created;
    if (matching.length) {
      phcepEvidenceReadRow_(matching[0]);
      if (String(matching[0][5]) !== digest) throw new Error('EVIDENCE_REQUEST_CONFLICT');
      version = Number(matching[0][2]);
      created = matching[0][6];
    } else {
      var chain = rows.filter(function(row) { return String(row[1]) === payload.chainId; });
      var versions = chain.map(function(row) {
        var old = phcepEvidenceReadRow_(row);
        if (old.pmid !== payload.pmid) throw new Error('EVIDENCE_SOURCE_CONFLICT');
        return Number(row[2]);
      }).sort(function(a, b) { return a - b; });
      if (versions.some(function(value, i) { return value !== i + 1; })) {
        throw new Error('EVIDENCE_HISTORY_CORRUPT');
      }
      if (versions.length !== payload.expectedVersion) throw new Error('EVIDENCE_VERSION_CONFLICT');
      version = versions.length + 1;
      created = new Date();
      history.appendRow([payload.requestId, payload.chainId, version, payload.pmid, json, digest, created]);
      SpreadsheetApp.flush();
    }
    var key = phcepEvidenceCollectionKey_(payload.requestId);
    var existing = phcepRows_(collection, 14).filter(function(row) { return String(row[0]) === key; });
    if (existing.length > 1) throw new Error('EVIDENCE_COLLECTION_CONFLICT');
    var qaId = phcepEvidenceQaId_(payload.chainId);
    if (existing.length) {
      if (existing[0][4] !== 'PubMed' || String(existing[0][13]) !== qaId) {
        throw new Error('EVIDENCE_COLLECTION_CONFLICT');
      }
      return { created: false, version: version, collectionKey: key };
    }
    collection.appendRow([key, '待審核', phcepLiteral_(payload.question),
      phcepLiteral_(phcepEvidenceAnswer_(payload)), 'PubMed', '未發送', '', '', '',
      PHCEP_EVIDENCE_SHEET_ + ' / ' + payload.chainId + ' / v' + version,
      created, phcepLiteral_(payload.submitter), '請核對原文及更正／撤稿紀錄後審核。', qaId]);
    SpreadsheetApp.flush();
    return { created: true, version: version, collectionKey: key };
  }, 20000);
}

function phcepEvidenceReviewProblem_(ss, values, question, reply) {
  if (values[4] !== 'PubMed' || !/^EVIDENCE-/.test(String(values[0] || ''))) {
    return '實證來源或收錄識別碼已變更。';
  }
  var history = ss.getSheetByName(PHCEP_EVIDENCE_SHEET_);
  if (!history) return '找不到實證版本紀錄。';
  phcepEvidenceRequireHeaders_(history, PHCEP_EVIDENCE_HEADERS_);
  var requestId = String(values[0] || '').replace(/^EVIDENCE-/, '');
  var rows = phcepEvidenceRows_(history);
  var matches = rows.filter(function(row) { return String(row[0]) === requestId; });
  if (matches.length !== 1) return '實證版本紀錄不唯一或不存在。';
  var payload = phcepEvidenceReadRow_(matches[0]);
  var chain = rows.filter(function(row) { return String(row[1]) === payload.chainId; });
  var versions = chain.map(function(row) {
    var item = phcepEvidenceReadRow_(row);
    if (item.pmid !== payload.pmid) throw new Error('EVIDENCE_HISTORY_CORRUPT');
    return Number(row[2]);
  }).sort(function(a, b) { return a - b; });
  if (versions.some(function(value, i) { return value !== i + 1; })) throw new Error('EVIDENCE_HISTORY_CORRUPT');
  if (Number(matches[0][2]) !== versions.length) return '此版本已被較新的草稿取代。';
  if (question !== payload.question || reply !== phcepEvidenceAnswer_(payload) ||
      String(values[13]) !== phcepEvidenceQaId_(payload.chainId)) {
    return '內容與送審版本不符；請建立新版本。';
  }
  return '';
}

function phcepPublishedEvidence_(ss, selector) {
  var history = ss.getSheetByName(PHCEP_EVIDENCE_SHEET_);
  var collection = ss.getSheetByName(PHCEP_COLLECTION_SHEET_);
  var qa = ss.getSheetByName('QA知識庫');
  if (!history || !collection || !qa) throw new Error('請先建立實證版本、收錄集合與 QA知識庫。');
  phcepEvidenceRequireHeaders_(history, PHCEP_EVIDENCE_HEADERS_);
  phcepEvidenceRequireHeaders_(collection, PHCEP_SCHEMAS_[PHCEP_COLLECTION_SHEET_]);
  var keys;
  if (/^[0-9]{1,12}$/.test(selector)) {
    keys = phcepEvidenceRows_(history).filter(function(row) {
      return String(row[3]) === selector;
    }).map(function(row) { return phcepEvidenceCollectionKey_(phcepEvidenceReadRow_(row).requestId); });
  } else if (/^EVIDENCE-[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(selector)) {
    keys = [selector];
  } else {
    throw new Error('請輸入 PMID 或完整的 EVIDENCE 收錄識別碼。');
  }
  var matches = phcepRows_(collection, 14).map(function(values, index) {
    return { values: values, row: index + 2 };
  }).filter(function(entry) {
    return entry.values[1] === '已發布' && keys.indexOf(String(entry.values[0])) !== -1;
  });
  if (matches.length !== 1) throw new Error(matches.length ?
    '此 PMID 有多筆已發布實證；請改用收錄集合 A 欄的完整識別碼。' :
    '找不到已發布的實證項目。');
  var entry = matches[0], values = entry.values;
  var question = phcepCellText_(collection.getRange(entry.row, 3)).trim();
  var reply = phcepPlainText_(phcepLinkedText_(values[3], collection.getRange(entry.row, 4).getRichTextValue()).trim());
  var problem = phcepEvidenceReviewProblem_(ss, values, question, reply);
  if (problem) throw new Error('實證版本不可使用：' + problem);
  var layout = phcepQALayout_(qa);
  var qaRows = qa.getLastRow() > 1 ? qa.getRange(2, 1, qa.getLastRow() - 1, layout.width).getValues() : [];
  var qaMatches = qaRows.map(function(row, index) { return { values: row, row: index + 2 }; })
    .filter(function(item) { return String(item.values[layout.id - 1]) === String(values[13]); });
  if (qaMatches.length !== 1) throw new Error('QA 知識庫項目不存在或不唯一，請先檢查。');
  var item = qaMatches[0];
  var qaQuestion = phcepPlainText_(String(item.values[layout.question - 1] || '')).trim();
  var qaReply = phcepPlainText_(phcepLinkedText_(item.values[layout.reply - 1],
    qa.getRange(item.row, layout.reply).getRichTextValue()).trim());
  if (qaQuestion !== question || qaReply !== reply) throw new Error('QA 知識庫內容已變更，請先重新審核。');
  if (reply.length > 5000) throw new Error('實證回覆超過 LINE 文字長度，請先修訂並重新審核。');
  return { collectionKey: String(values[0]), qaId: String(values[13]), reply: reply };
}

function stageSelectedEvidenceDraft() {
  phcepAuthorizeClinician_();
  var selected = phcepSelectedRow_();
  var identity = phcepRowIdentity_(selected.sheet, selected.row);
  if (!identity.value || !/^U[0-9a-f]{32}$/i.test(identity.recipient)) {
    throw new Error('選取列缺少有效的 LINE 對話識別資料。');
  }
  var ui = SpreadsheetApp.getUi();
  var response = ui.prompt('加入實證草稿', '輸入已發布實證的 PMID；如有多筆，請輸入收錄集合 A 欄的完整識別碼。', ui.ButtonSet.OK_CANCEL);
  if (response.getSelectedButton() !== ui.Button.OK) return { cancelled: true };
  var selector = String(response.getResponseText() || '').trim();
  return phcepWithLock_(function() {
    phcepAuthorizeClinician_();
    var ss = phcepSpreadsheet_(), line = ss.getSheetByName('LINE對話');
    if (!line) throw new Error('找不到 LINE對話。');
    return phcepStageEvidenceDraft_(ss, line, identity, selector);
  }, 20000);
}

// Caller holds the script lock and has verified the editor.
function phcepStageEvidenceDraft_(ss, line, identity, selector) {
  if (!identity.value || !/^U[0-9a-f]{32}$/i.test(identity.recipient)) {
    throw new Error('選取列缺少有效的 LINE 對話識別資料。');
  }
  var row = phcepLocateOperationRow_(line, identity), layout = phcepLineLayout_(line);
  if (!layout) throw new Error('LINE 操作欄尚未建立。');
  var evidence = phcepPublishedEvidence_(ss, selector);
  var state = phcepReadOperationState_(line, row);
  var operation = state.reply;
  if (operation && operation.status !== 'SENT') {
    throw new Error('此列有未完成或待確認的回覆，請先處理後再加入草稿。');
  }
  if (operation && typeof operation.draft !== 'string') {
    throw new Error('此列回覆狀態異常，請先檢查寄件紀錄。');
  }
  if (operation && operation.draft === evidence.reply) {
    throw new Error('此列已發送相同回覆；請先確認，不要重複發送。');
  }
  var cell = line.getRange(row, 9);
  var current = phcepLinkedText_(cell.getValue(), cell.getRichTextValue()).trim();
  var digest = phcepDigest_(evidence.reply);
  var targetDigest = phcepEvidenceTargetDigest_(identity);
  var previous = state.evidenceDraft;
  if (current && !(current === evidence.reply && previous &&
      previous.collectionKey === evidence.collectionKey && previous.digest === digest &&
      previous.targetDigest === targetDigest)) {
    throw new Error('此列已有草稿，請先處理；不會覆寫。');
  }
  state.evidenceDraft = { collectionKey: evidence.collectionKey, qaId: evidence.qaId,
    digest: digest, targetDigest: targetDigest };
  phcepWriteOperationState_(line, row, state);
  if (!current) phcepSetLinkedText_(cell, evidence.reply);
  var status = '✅ 已加入已發布實證至 I 欄草稿；尚未發送。';
  if (phcepProperty_('CLINICIAN_SEND_ON_EDIT') === 'true') {
    status += ' ⚠️ 已啟用 I 欄編輯即發送，手動修改草稿會立即發送。';
  }
  phcepSetLineStatus_(line, row, layout, status);
  SpreadsheetApp.flush();
  return { staged: true, sent: false };
}

function phcepEvidenceTargetDigest_(identity) {
  return phcepDigest_('evidence-line-target\n' + identity.column + '\n' + identity.value + '\n' + identity.recipient);
}

function phcepEvidenceDraftCounters_(line) {
  var counts = { staged: 0, pending: 0, review: 0, sent: 0, changed: 0, invalid: 0 };
  if (!line || line.getLastRow() < 2) return counts;
  line.getRange(2, 1, line.getLastRow() - 1, 12).getValues().forEach(function(row) {
    if (!row[11]) return;
    var state;
    try { state = JSON.parse(String(row[11])); }
    catch (error) { counts.invalid++; return; }
    if (!state || typeof state !== 'object' || Array.isArray(state)) { counts.invalid++; return; }
    var evidence = state.evidenceDraft;
    if (!evidence) return;
    if (typeof evidence.digest !== 'string' || !/^[a-f0-9]{64}$/.test(evidence.digest) ||
        typeof evidence.targetDigest !== 'string' || !/^[a-f0-9]{64}$/.test(evidence.targetDigest) ||
        typeof evidence.collectionKey !== 'string' || typeof evidence.qaId !== 'string') {
      counts.invalid++; return;
    }
    var identity = { column: row[10] ? 11 : 1, value: String(row[10] || row[0] || ''),
      recipient: String(row[2] || '').trim() };
    if (phcepEvidenceTargetDigest_(identity) !== evidence.targetDigest) { counts.changed++; return; }
    var operation = state.reply;
    if (operation && typeof operation.draft === 'string' && phcepDigest_(operation.draft) === evidence.digest) {
      if (operation.status === 'SENT') { counts.sent++; return; }
      if (operation.status === 'PENDING' || operation.status === 'RETRY') { counts.pending++; return; }
      if (operation.status === 'MANUAL_REVIEW') { counts.review++; return; }
      counts.invalid++; return;
    }
    if (phcepDigest_(String(row[8] || '').trim()) === evidence.digest) counts.staged++;
    else counts.changed++;
  });
  return counts;
}
