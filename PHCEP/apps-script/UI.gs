function onOpen() {
  SpreadsheetApp.getUi().createMenu('⚡ 臨床指令')
    .addItem('🛠️ 初始化標題、表單與觸發器', 'setupPHCEP')
    .addItem('🔄 更新已核准 QA 知識庫向量（選用）', 'buildCuratedQAEmbeddings')
    .addItem('💡 重新整理選取列 QA 建議回覆選單（人工知識庫）', 'refreshSelectedRowSuggestions')
    .addItem('📂 更新 LINE Drive 檔案庫', 'refreshPHCEPDriveLibrary')
    .addItem('📤 發送選取列問卷', 'sendSelectedQuestionnaire')
    .addItem('🩺 發送選取列每日健康問卷', 'sendSelectedVitalsQuestionnaire')
    .addItem('🆕 確認建立新的 CDR 邀請', 'sendNewSelectedCDRInvitation')
    .addItem('🆕 確認建立新的每日健康邀請', 'sendNewSelectedVitalsInvitation')
    .addItem('📤 批次發送勾選的問卷', 'sendBatchQuestionnaireFromCheckboxes')
    .addItem('📨 確認發送選取列草稿', 'sendSelectedDraft')
    .addItem('📖 將已發布實證放入選取列草稿', 'stageSelectedEvidenceDraft')
    .addItem('⚠️ 啟用 I 欄編輯即發送（需確認）', 'enableClinicianSendOnEdit')
    .addItem('🛑 停用 I 欄編輯即發送', 'disableClinicianSendOnEdit')
    .addItem('🧭 遷移版面（總覽／操作欄／收錄集合）', 'migratePHCEPLayout')
    .addItem('📊 重新整理總覽', 'refreshPHCEPOverview')
    .addItem('📚 發布已核准的收錄項目', 'publishApprovedCollections')
    .addItem('📖 建立實證版本紀錄', 'initializePHCEPEvidenceStorage')
    .addItem('🖼️ 開啟截圖／LINE 草稿工作區', 'openScreenshotInbox')
    .addToUi();
}

function openScreenshotInbox() {
  phcepAuthorizeScreenshot_();
  SpreadsheetApp.getUi().showModalDialog(
    HtmlService.createHtmlOutputFromFile('ScreenshotInbox').setWidth(1100).setHeight(760),
    'PHCEP 截圖筆記本（LINE 草稿仍須確認）'
  );
}

function phcepScreenshotLineTargetId_(values) {
  const identity = String(values[10] || values[0] || '').trim();
  const recipient = String(values[2] || '').trim();
  if (!identity || !/^U[0-9a-f]{32}$/i.test(recipient)) return '';
  return phcepDigest_('screenshot-line-target\n' + identity + '\n' + recipient);
}

function getPHCEPScreenshotLineTargets() {
  phcepAuthorizeScreenshot_();
  const sheet = phcepSpreadsheet_().getSheetByName('LINE對話');
  if (!sheet || sheet.getLastRow() < 2) return { enabled: true, targets: [] };
  const values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 11).getValues();
  const candidateIds = values.map(phcepScreenshotLineTargetId_);
  const counts = {};
  candidateIds.forEach(function(id) { if (id) counts[id] = (counts[id] || 0) + 1; });
  const targets = [];
  for (let index = values.length - 1; index >= 0 && targets.length < 50; index--) {
    const row = values[index];
    const id = candidateIds[index];
    if (!id || counts[id] !== 1) continue;
    const date = row[3] instanceof Date ? Utilities.formatDate(
      row[3], Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm') : String(row[3] || '').slice(0, 19);
    const display = String(row[4] || '未命名').replace(/[\r\n\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80);
    targets.push({ id: id, label: (date ? date + '｜' : '') + display });
  }
  return { enabled: true, targets: targets };
}

function queueScreenshotLineDraft(request) {
  phcepAuthorizeScreenshot_();
  if (typeof phcepSpreadsheet_ !== 'function' || typeof phcepLineLayout_ !== 'function') {
    throw new Error('Run setupPHCEP in the canonical PHCEP project before using the LINE draft queue.');
  }
  if (!request || typeof request !== 'object' || Array.isArray(request) ||
      Object.keys(request).sort().join(',') !== 'fileIds,targetId' ||
      typeof request.targetId !== 'string' || !/^[a-f0-9]{64}$/.test(request.targetId) ||
      !Array.isArray(request.fileIds) || request.fileIds.length < 1 || request.fileIds.length > 5 ||
      request.fileIds.some(function(id) {
        return typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(id);
      })) {
    throw new Error('LINE draft request is invalid.');
  }
  if (typeof phcepWithLock_ !== 'function' || typeof phcepScreenshotFile_ !== 'function') {
    throw new Error('LINE draft integration is unavailable in this Screenshot Drop deployment.');
  }
  return phcepWithLock_(function() {
    const ss = phcepSpreadsheet_();
    const line = ss.getSheetByName('LINE對話');
    if (!line) throw new Error('Run setupPHCEP and migrate the LINE sheet first.');
    const values = line.getLastRow() > 1 ?
      line.getRange(2, 1, line.getLastRow() - 1, 11).getValues() : [];
    const matches = [];
    values.forEach(function(row, index) {
      if (phcepScreenshotLineTargetId_(row) === request.targetId) matches.push(index + 2);
    });
    if (matches.length !== 1) throw new Error('LINE target changed or is ambiguous; refresh the target list.');
    const row = matches[0], layout = phcepLineLayout_(line);
    if (!layout) throw new Error('LINE operator controls are not provisioned.');
    const draftCell = line.getRange(row, 9);
    const rich = draftCell.getRichTextValue();
    let draft = phcepLinkedText_(rich ? rich.getText() : draftCell.getValue(), rich);
    const existing = phcepRichLinks_(draft);
    let added = 0;
    request.fileIds.forEach(function(id) {
      const file = phcepScreenshotFile_(id);
      const url = file.getUrl();
      if (existing.some(function(link) { return phcepDriveFileId_(link) === id; })) return;
      draft += (draft ? '\n\n' : '') + file.getName() + '\n' + url;
      existing.push(url);
      added++;
    });
    if (draft.length > 49000) throw new Error('LINE draft exceeds the worksheet cell limit.');
    if (added) phcepSetLinkedText_(draftCell, draft);
    const status = added ?
      '✅ 已加入 ' + added + ' 個截圖／檔案連結至 I 欄草稿；尚未發送。' :
      'ℹ️ 這些檔案已在 I 欄草稿；尚未發送。';
    phcepSetLineStatus_(line, row, layout, status);
    phcepSyncCollectedRow_(line, row);
    phcepRefreshOverview_(ss);
    SpreadsheetApp.flush();
    return { added: added, draftUpdated: added > 0, sent: false, message: status };
  }, 20000);
}

function phcepAuthorizeScreenshot_() {
  phcepAuthorizeClinician_();
}

function phcepAuthorizeClinician_(eventUser) {
  const ss = phcepSpreadsheet_();
  const owner = ss.getOwner();
  const email = (eventUser || Session.getEffectiveUser()).getEmail().toLowerCase();
  if (!email || (phcepTrustedEditors_().indexOf(email) === -1 && (!owner || owner.getEmail().toLowerCase() !== email))) {
    throw new Error('Trusted clinician required.');
  }
}

function enableClinicianSendOnEdit() {
  phcepAuthorizeClinician_();
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert('啟用編輯即發送？',
    '啟用後，可信任醫師在 LINE對話 I 欄單格編輯非空草稿即會發送給病患。H 欄只填入草稿；多格貼上不發送。是否確定？',
    ui.ButtonSet.YES_NO);
  if (answer === ui.Button.YES) PropertiesService.getScriptProperties().setProperty('CLINICIAN_SEND_ON_EDIT', 'true');
}

function disableClinicianSendOnEdit() {
  phcepAuthorizeClinician_();
  PropertiesService.getScriptProperties().setProperty('CLINICIAN_SEND_ON_EDIT', 'false');
}

function phcepReadOperationState_(sheet, row) {
  const raw = String(sheet.getRange(row, 12).getValue() || '');
  if (!raw) return {};
  try {
    const state = JSON.parse(raw);
    if (state && typeof state === 'object' && !Array.isArray(state)) return state;
  } catch (error) {}
  throw new Error('Invalid operation status; clinician review required.');
}

function phcepWriteOperationState_(sheet, row, state) {
  sheet.getRange(row, 12).setValue(phcepLiteral_(JSON.stringify(state)));
  SpreadsheetApp.flush();
}

function phcepLocateOperationRow_(sheet, identity) {
  const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 11).getValues() : [];
  const matches = [];
  rows.forEach(function(values, i) {
    if (String(values[identity.column - 1]) === identity.value && String(values[2]).trim() === identity.recipient) matches.push(i + 2);
  });
  if (matches.length !== 1) throw new Error('Patient row moved, removed or changed; reconcile outbox before retry.');
  return matches[0];
}

function phcepArchiveReply_(operation, eventKey, question) {
  const ss = phcepSpreadsheet_();
  const history = ss.getSheetByName('PHCEP回覆歷史');
  if (!history) throw new Error('Run setupPHCEP to provision protected reply history.');
  phcepEnsureSheet_(ss, 'PHCEP回覆歷史', PHCEP_SCHEMAS_['PHCEP回覆歷史']);
  const ids = history.getLastRow() > 1 ? history.getRange(2, 1, history.getLastRow() - 1, 1).getValues() : [];
  if (!ids.some(function(value) { return String(value[0]) === operation.key; })) {
    history.appendRow([phcepLiteral_(operation.key), phcepLiteral_(eventKey), new Date(), phcepLiteral_(operation.draft),
      phcepLiteral_(question || ''), false, '']);
    history.getRange(history.getLastRow(), 6).setDataValidation(SpreadsheetApp.newDataValidation().requireCheckbox().build());
    SpreadsheetApp.flush();
  }
}

// Right-shift the previous latest reply only inside the dedicated history area;
// K/L and the operator block never move. Full history stays in PHCEP回覆歷史.
function phcepShiftReplyHistory_(sheet, row, operation) {
  const previous = sheet.getRange(row, 10).getValue();
  const text = String(previous == null ? '' : previous);
  if (!text || text === operation.draft || text === phcepLiteral_(operation.draft)) return false;
  const layout = phcepLineLayout_(sheet);
  if (!layout) return false;
  const width = PHCEP_LINE_HISTORY_HEADERS_.length;
  const history = sheet.getRange(row, layout.historyStart, 1, width).getValues()[0];
  const shifted = [previous].concat(history.slice(0, width - 1)).map(function(value) {
    return typeof value === 'string' ? phcepLiteral_(value) : value;
  });
  sheet.getRange(row, layout.historyStart, 1, width).setValues([shifted]);
  return true;
}

function phcepCompleteReply_(sheet, row, operation, rawDraft, eventKey) {
  phcepArchiveReply_(operation, eventKey, phcepReplyQuestion_(sheet, row));
  phcepShiftReplyHistory_(sheet, row, operation);
  sheet.getRange(row, 10).setValue(phcepLiteral_(operation.draft));
  if (String(sheet.getRange(row, 9).getValue() || '') === rawDraft) sheet.getRange(row, 9).clearContent();
  if (!phcepSyncCollectedRow_(sheet, row)) {
    const state = phcepReadOperationState_(sheet, row);
    state.notice = '⚠️ 回覆已發送，但收錄同步失敗；請重新勾選收錄，勿重送訊息。';
    phcepWriteOperationState_(sheet, row, state);
  }
}

function phcepFlexUri_(value) {
  if (!/^https?:\/\/[^/?#\s@]+(?:[/?#]|$)/i.test(value)) phcepFail_('FLEX_INVALID_LINK');
  let uri;
  try {
    uri = encodeURI(value).replace(/%25([0-9a-f]{2})/gi, '%$1');
  } catch (error) {
    phcepFail_('FLEX_INVALID_LINK');
  }
  if (uri.length > 1000) phcepFail_('FLEX_LINK_TOO_LONG');
  return uri;
}

function phcepFlexCard_(title, text, uri, label, hero) {
  const contents = {
    type: 'bubble', size: 'mega',
    body: { type: 'box', layout: 'vertical', spacing: 'md', contents: [
      { type: 'text', text: title, weight: 'bold', size: 'lg', wrap: true },
      { type: 'text', text: text || '請點選下方按鈕開啟。', size: 'sm', wrap: true }
    ] },
    footer: { type: 'box', layout: 'vertical', contents: [
      { type: 'button', style: 'primary', action: { type: 'uri', label: label, uri: uri } }
    ] }
  };
  if (hero) contents.hero = hero;
  if (Utilities.newBlob(JSON.stringify(contents)).getBytes().length > 30000) phcepFail_('FLEX_CARD_TOO_LARGE');
  return { type: 'flex', altText: Array.from(title + '：' + (text || label)).slice(0, 400).join(''), contents: contents };
}

function phcepPublicPreviewKind_(uri) {
  const host = uri.match(/^https?:\/\/([^/?#]+)/i)[1].toLowerCase().replace(/:\d+$/, '');
  if (!/^https:\/\//i.test(uri) || /^(drive|docs)\.google\.com$/.test(host)) return '';
  const path = uri.split(/[?#]/)[0];
  if (/\.(jpe?g|png)$/i.test(path)) return 'image';
  return /\.mp4$/i.test(path) ? 'video' : '';
}

function phcepDraftMessages_(draft) {
  const links = [];
  const body = draft.replace(/https?:\/\/[^\s<>"']+/gi, function(match) {
    let url = match.replace(/[.,;!，。；！、]+$/, '');
    // Keep balanced parentheses in URLs, but exclude surrounding prose/Markdown delimiters.
    [['(', ')'], ['[', ']'], ['（', '）']].forEach(function(pair) {
      while (url.endsWith(pair[1]) && url.split(pair[1]).length > url.split(pair[0]).length) url = url.slice(0, -1);
    });
    const uri = phcepFlexUri_(url);
    if (links.indexOf(uri) === -1) links.push(uri);
    return match.slice(url.length);
  }).trim();
  if (!links.length) return [{ type: 'text', text: draft }];
  const messages = [];
  for (let index = 0; index < links.length; index++) {
    const uri = links[index];
    const host = uri.match(/^https?:\/\/([^/?#]+)/i)[1].toLowerCase().replace(/:\d+$/, '');
    const privateDrive = /^(drive|docs)\.google\.com$/.test(host);
    const kind = phcepPublicPreviewKind_(uri);
    const image = kind === 'image';
    const video = kind === 'video';
    const title = privateDrive ? '檔案連結' : image ? '圖片' : video ? '影片' : '連結：' + host;
    const label = privateDrive ? '開啟檔案' : image ? '檢視圖片' : video ? '觀看影片' : '開啟網頁';
    let hero;
    if (image) {
      hero = { type: 'image', url: uri, size: 'full', aspectMode: 'fit',
        action: { type: 'uri', label: label, uri: uri } };
    } else if (video && links[index + 1] && phcepPublicPreviewKind_(links[index + 1]) === 'image') {
      const poster = links[++index];
      hero = { type: 'video', url: uri, previewUrl: poster, aspectRatio: '16:9',
        altContent: { type: 'image', url: poster, size: 'full', aspectMode: 'cover',
          action: { type: 'uri', label: label, uri: uri } } };
    }
    let description = messages.length === 0 ? body : '';
    if (privateDrive) description += (description ? '\n\n' : '') + '保留原有檔案存取權限；若無法開啟，請聯絡照護人員。';
    if (video && !hero) description += (description ? '\n\n' : '') + '請點選按鈕觀看；內嵌播放需在 MP4 連結後提供公開 JPG/PNG 預覽圖。';
    messages.push(phcepFlexCard_(title, description, uri, label, hero));
  }
  if (messages.length > 5) phcepFail_('FLEX_TOO_MANY_LINKS');
  return messages;
}

function phcepQuestionnaireMessage_(invitation, type) {
  return phcepFlexCard_(type === 'VITALS' ? '每日健康回報表單' : '臨床失智評估量表',
    '請點選按鈕填寫問卷。邀請有效期限為 24 小時，請勿轉傳；系統依邀請記錄原收件者的 LINE ID，不需自行填寫。',
    phcepFlexUri_(invitation.url), '填寫問卷');
}

/** LINE schema validation only: uses synthetic content and never delivers a message. */
function validatePHCEPMessageCards() {
  phcepAuthorizeClinician_();
  const token = phcepProperty_('LINE_CHANNEL_ACCESS_TOKEN', ['CHANNEL_ACCESS_TOKEN']);
  if (!token) phcepFail_('LINE_TOKEN_MISSING');
  const messages = phcepDraftMessages_('卡片格式測試 https://example.org/page ' +
    'https://example.org/image.jpg https://example.org/video.mp4 https://example.org/poster.png');
  messages.push(phcepQuestionnaireMessage_({ url: 'https://docs.google.com/forms/d/e/example/viewform' }, 'CDR'));
  const response = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/validate/push', {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token }, payload: JSON.stringify({ messages: messages }),
    muteHttpExceptions: true
  });
  const code = response.getResponseCode();
  const report = { valid: code === 200, httpStatus: code };
  if (code !== 200) report.error = phcepLineHttpError_(code, response.getContentText());
  console.log(JSON.stringify(report));
  return report;
}

// Stable persisted payload and key survive network failure and subsequent retries.
function phcepSendRow_(sheet, row, kind, type) {
  phcepAuthorizeClinician_();
  if (row < 2) return false;
  const userId = String(sheet.getRange(row, 3).getValue() || '').trim();
  if (!/^U[0-9a-f]{32}$/i.test(userId)) throw new Error('Invalid LINE recipient.');
  const eventKey = String(sheet.getRange(row, 11).getValue() || '');
  const messageId = String(sheet.getRange(row, 1).getValue() || '');
  if (!eventKey && !messageId) throw new Error('Stable patient row identity required.');
  const identity = { column: eventKey ? 11 : 1, value: eventKey || messageId, recipient: userId };
  row = phcepLocateOperationRow_(sheet, identity);
  const state = phcepReadOperationState_(sheet, row);
  const stateKey = kind === 'questionnaire' ? 'questionnaire:' + (type || 'CDR') : kind;
  let operation = state[stateKey];
  // Retain legacy CDR retry state without silently sending a second invitation.
  if (!operation && kind === 'questionnaire' && (type || 'CDR') === 'CDR' && state.questionnaire) {
    operation = state.questionnaire;
    state[stateKey] = operation;
    delete state.questionnaire;
  }
  if (kind === 'reply' && operation && operation.status === 'SENT') {
    phcepArchiveReply_(operation, eventKey || messageId);
  }
  let draft;
  let rawDraft;
  if (kind === 'reply') {
    rawDraft = String(sheet.getRange(row, 9).getValue() || '');
    draft = rawDraft.trim();
    if (!draft) return false;
    if (draft.length > 5000) throw new Error('Draft exceeds LINE text message limit.');
    if (operation && (operation.recipient !== userId || operation.draft !== draft)) {
      if (operation.status !== 'SENT') throw new Error('Resolve pending reply before changing recipient or draft.');
      operation = null;
    }
  } else if (operation && operation.recipient !== userId) {
    throw new Error('Recipient changed; clinician review required.');
  }
  if (operation && operation.status === 'SENT') {
    if (kind === 'reply') phcepCompleteReply_(sheet, row, operation, rawDraft, eventKey || messageId);
    return true;
  }
  if (operation && operation.status === 'MANUAL_REVIEW') return false;
  if (!operation) {
    operation = { key: 'clinician:' + Utilities.getUuid(), recipient: userId, status: 'PENDING' };
    if (kind === 'questionnaire') {
      const invitation = phcepCreateInvitation_(userId, type || 'CDR');
      operation.nonce = invitation.nonce;
      operation.expiresAt = invitation.expiresAt;
      operation.messages = [phcepQuestionnaireMessage_(invitation, type || 'CDR')];
    } else {
      operation.draft = draft;
      operation.messages = phcepDraftMessages_(draft);
    }
    state[stateKey] = operation;
    phcepWriteOperationState_(sheet, row, state);
  }
  try {
    const result = phcepPush_(operation.key, operation.recipient, operation.messages);
    if (result && result.ok === false && result.error === 'AMBIGUOUS_EXPIRED') {
      row = phcepLocateOperationRow_(sheet, identity);
      operation.status = 'MANUAL_REVIEW';
      operation.error = 'AMBIGUOUS_EXPIRED';
      state.notice = '重試期限已過：請人工確認 LINE 寄件匣，勿重設金鑰或盲目重送。';
      phcepWriteOperationState_(sheet, row, state);
      return false;
    }
    if (result === false || (result && result.ok === false)) {
      row = phcepLocateOperationRow_(sheet, identity);
      operation.status = 'RETRY';
      operation.error = result && /^(LINE_(TOKEN_MISSING|FETCH_FAILED|MONTHLY_QUOTA_EXCEEDED|HTTP_[0-9]{3})|OUTBOUND_CONFLICT|INVALID_OUTBOUND)$/.test(result.error) ?
        result.error : 'SEND_FAILED';
      state.notice = '未發送：' + operation.error + '。草稿與重試金鑰已保留；修正原因後再確認發送。';
      phcepWriteOperationState_(sheet, row, state);
      return false;
    }
    row = phcepLocateOperationRow_(sheet, identity);
    operation.status = 'SENT';
    delete operation.error;
    delete state.notice;
    phcepWriteOperationState_(sheet, row, state);
    if (kind === 'reply') {
      phcepCompleteReply_(sheet, row, operation, rawDraft, eventKey || messageId);
    }
    return true;
  } catch (error) {
    row = phcepLocateOperationRow_(sheet, identity);
    operation.status = 'RETRY';
    operation.error = 'SEND_FAILED';
    state.notice = '未發送：SEND_FAILED。原內容與重試金鑰已保留，請修正原因後重試。';
    phcepWriteOperationState_(sheet, row, state);
    return false;
  } finally {
    if (kind === 'questionnaire') {
      row = phcepLocateOperationRow_(sheet, identity);
      sheet.getRange(row, 2).setValue(false);
    }
  }
}

function phcepHandleEdit(e) {
  if (!e || !e.range) return;
  const range = e.range;
  const sheet = range.getSheet();
  if (!phcepInstalledEvent_(e, 'phcepHandleEdit', ScriptApp.EventType.ON_EDIT, sheet.getParent().getId())) return;
  if (sheet.getParent().getId() !== phcepSpreadsheet_().getId()) return;
  if (sheet.getName() === PHCEP_OVERVIEW_SHEET_) return phcepHandleOverviewEdit_(e);
  if (sheet.getName() === PHCEP_COLLECTION_SHEET_) return phcepHandleCollectionEdit_(e);
  if (sheet.getName() === 'QA知識庫') return phcepHandleQAEdit_(e);
  if (sheet.getName() === PHCEP_DRIVE_LIBRARY_) return phcepHandleDriveLibraryEdit_(e);
  if (sheet.getName() === 'PHCEP回覆歷史') return phcepHandleHistoryCollectionEdit_(e);
  if (sheet.getName() !== 'LINE對話') return;
  if (range.getRow() < 2) return;
  return phcepWithLineEditLock_(e, function() {
    const layout = phcepLineLayout_(sheet);
    if (layout && range.getNumColumns() === 1 &&
        (range.getColumn() === 2 || range.getColumn() === layout.confirm || range.getColumn() === layout.collect)) {
      const selected = [];
      for (let row = range.getRow(); row < range.getRow() + range.getNumRows(); row++) {
        if (phcepIsChecked_(sheet.getRange(row, range.getColumn()).getValue())) {
          selected.push({ identity: phcepRowIdentity_(sheet, row), originalRow: row });
        }
      }
      const started = Date.now();
      selected.forEach(function(item) {
        let row;
        try {
          row = phcepLocateOperationRow_(sheet, item.identity);
        } catch (error) {
          const current = phcepRowIdentity_(sheet, item.originalRow);
          if (current.value === item.identity.value && current.recipient === item.identity.recipient) {
            sheet.getRange(item.originalRow, range.getColumn()).setValue(false);
            phcepSetLineStatus_(sheet, item.originalRow, layout, '⚠️ 來源列識別缺漏或重複，本列未執行；請確認 Event Key/Message ID。');
          }
          sheet.getParent().toast('有來源列已變動或識別重複，本列未執行；請檢查操作結果。', 'PHCEP', 8);
          return;
        }
        const cell = sheet.getRange(row, range.getColumn());
        if (Date.now() - started >= 240000) {
          cell.setValue(false);
          phcepSetLineStatus_(sheet, row, layout, '⚠️ 批次執行接近時間上限，本列未執行；請分批重新勾選。');
          return;
        }
        phcepHandleLineControlEdit_({ range: cell, user: e.user }, sheet, row, range.getColumn(), layout);
      });
      return;
    }
    if (range.getNumRows() !== 1 || range.getNumColumns() !== 1) {
      const start = range.getColumn();
      const end = start + range.getNumColumns() - 1;
      if (start <= 9 && end >= 2) {
        for (let row = range.getRow(); row < range.getRow() + range.getNumRows(); row++) {
          if (start <= 2 && end >= 2) sheet.getRange(row, 2).setValue(false);
          const state = phcepReadOperationState_(sheet, row);
          state.notice = '多格編輯未發送；請使用選取列或批次選單確認。';
          phcepWriteOperationState_(sheet, row, state);
        }
      }
      // Only a single checkbox column is an explicit batch send/collect gesture.
      if (layout && start <= layout.collect && end >= layout.action) {
        for (let row = range.getRow(); row < range.getRow() + range.getNumRows(); row++) {
          if (start <= layout.confirm && end >= layout.confirm) sheet.getRange(row, layout.confirm).setValue(false);
          if (start <= layout.collect && end >= layout.collect) sheet.getRange(row, layout.collect).setValue(false);
          phcepSetLineStatus_(sheet, row, layout, '⚠️ 未執行：批次操作請只勾選或貼上單一核取方塊欄。');
        }
      }
      if (start <= 9 && end >= 6) {
        for (let row = range.getRow(); row < range.getRow() + range.getNumRows(); row++) phcepSyncCollectedRow_(sheet, row);
      }
      return;
    }
    const row = range.getRow();
    const col = range.getColumn();
    if (col === 8) {
      const selected = String(range.getValue() || '').trim();
      if (phcepHandleDriveSuggestion_(e, sheet, row, selected)) return;
      const qa = phcepManualQA_();
      const match = qa.find(function(item) { return item.reply === selected; });
      if (match) {
        sheet.getRange(row, 9).setValue(phcepLiteral_(match.reply));
        phcepRecordQAUsage_(match);
      }
      range.clearContent();
      phcepSyncCollectedRow_(sheet, row);
      return;
    }
    if (col > 12) {
      if (col === phcepDriveSearchColumn_(sheet)) {
        const search = String(range.getValue() || '').trim();
        if (search.indexOf('實證收錄:') === 0) {
          try {
            phcepEditorEmail_(e);
            phcepStageEvidenceDraft_(sheet.getParent(), sheet, phcepRowIdentity_(sheet, row),
              search.slice('實證收錄:'.length).trim());
          } catch (error) {
            const known = ['此列有未完成或待確認的回覆，請先處理後再加入草稿。',
              '此列已發送相同回覆；請先確認，不要重複發送。',
              '此列已有草稿，請先處理；不會覆寫。',
              '此 PMID 有多筆已發布實證；請改用收錄集合 A 欄的完整識別碼。',
              '找不到已發布的實證項目。',
              '請輸入 PMID 或完整的 EVIDENCE 收錄識別碼。',
              'QA 知識庫內容已變更，請先重新審核。',
              '實證回覆超過 LINE 文字長度，請先修訂並重新審核。'];
            const detail = error && known.indexOf(error.message) !== -1 ? error.message :
              '請確認已發布版本、草稿、收件列及授權。';
            if (layout) phcepSetLineStatus_(sheet, row, layout,
              '❌ 實證草稿未加入：' + detail);
            sheet.getParent().toast('實證草稿未加入；請檢查操作結果與收錄集合。', 'PHCEP', 8);
          }
          return;
        }
        try {
          phcepEditorEmail_(e);
          phcepApplySuggestions_(sheet.getParent(), sheet, row, sheet.getRange(row, 6).getValue());
          if (layout) phcepSetLineStatus_(sheet, row, layout, '✅ H 欄選單已依搜尋字更新（文字分數不是醫療適用性）。');
        } catch (error) {
          if (layout) phcepSetLineStatus_(sheet, row, layout, '❌ 搜尋未完成：請確認授權與 Drive檔案庫版面。');
          sheet.getParent().toast('搜尋未完成，請確認授權與 Drive檔案庫版面。', 'PHCEP', 8);
        }
        return;
      }
      if (layout && col >= layout.start && col < layout.historyStart) {
        return phcepHandleLineControlEdit_(e, sheet, row, col, layout);
      }
      return;
    }
    const autoReply = col === 9 && phcepProperty_('CLINICIAN_SEND_ON_EDIT') === 'true';
    const questionnaire = col === 2 && (range.getValue() === true || range.getValue() === 'TRUE');
    if (!autoReply && !questionnaire) {
      if (col === 6 || col === 7 || col === 9 || col === 10) phcepSyncCollectedRow_(sheet, row);
      return;
    }
    const editMessageId = String(sheet.getRange(row, 1).getValue() || '');
    const editEventKey = String(sheet.getRange(row, 11).getValue() || '');
    const editRecipient = String(sheet.getRange(row, 3).getValue() || '').trim();
    try {
      if (!e.user) throw new Error('Verified editor identity required.');
      phcepAuthorizeClinician_(e.user);
      if (questionnaire) phcepRequestQuestionnaire_(sheet, row, 'CDR');
      else phcepSendRow_(sheet, row, 'reply');
    } catch (error) {
      const currentRow = phcepLocateOperationRow_(sheet, {
        column: editEventKey ? 11 : 1, value: editEventKey || editMessageId, recipient: editRecipient
      });
      const state = phcepReadOperationState_(sheet, currentRow);
      state.notice = error.phcepCode ? '未發送：' + error.phcepCode + '，請檢查草稿或問卷連結。' :
        '未發送：請確認身分、收件者或待處理狀態，使用選單重試。';
      phcepWriteOperationState_(sheet, currentRow, state);
      if (questionnaire) sheet.getRange(currentRow, 2).setValue(false);
    }
  });
}

function phcepSelectedRow_() {
  const ss = phcepSpreadsheet_();
  const sheet = ss.getActiveSheet();
  const range = ss.getActiveRange();
  if (!sheet || sheet.getName() !== 'LINE對話' || !range || range.getNumRows() !== 1 || range.getRow() < 2) {
    throw new Error('Select one patient row in LINE對話.');
  }
  return { sheet: sheet, row: range.getRow() };
}

function sendSelectedQuestionnaire() {
  return phcepWithLock_(function() {
    const selected = phcepSelectedRow_();
    return phcepRequestQuestionnaire_(selected.sheet, selected.row, 'CDR');
  });
}

function sendSelectedVitalsQuestionnaire() {
  return phcepWithLock_(function() {
    const selected = phcepSelectedRow_();
    return phcepRequestQuestionnaire_(selected.sheet, selected.row, 'VITALS');
  });
}

// An explicit send creates a new invitation only after a confirmed successful send.
function phcepRequestQuestionnaire_(sheet, row, type) {
  phcepAuthorizeClinician_();
  const identity = phcepRowIdentity_(sheet, row);
  sheet.getRange(row, 2).setValue(false);
  row = phcepLocateOperationRow_(sheet, identity);
  const layout = phcepLineLayout_(sheet);
  let status = '❌ 未發送：請確認收件者、授權或待處理狀態（見 L 欄）。';
  try {
    const state = phcepReadOperationState_(sheet, row);
    const prior = state['questionnaire:' + type] || (type === 'CDR' ? state.questionnaire : null);
    const ok = prior && prior.status === 'SENT' ? phcepNewInvitationForRow_(sheet, row, type) :
      phcepSendRow_(sheet, row, 'questionnaire', type);
    row = phcepLocateOperationRow_(sheet, identity);
    status = ok ? '✅ ' + type + ' 問卷已發送；本次邀請有效 24 小時。' :
      '⚠️ ' + (phcepReadOperationState_(sheet, row).notice || '未完成：請查看 L 欄；勿重設待處理邀請。');
    return ok;
  } finally {
    row = phcepLocateOperationRow_(sheet, identity);
    sheet.getRange(row, 2).setValue(false);
    if (layout) phcepSetLineStatus_(sheet, row, layout, status);
  }
}

// Caller holds the lock and has obtained explicit confirmation (menu dialog or no-menu confirm checkbox).
function phcepNewInvitationForRow_(sheet, row, type) {
  phcepAuthorizeClinician_();
  const identity = phcepRowIdentity_(sheet, row);
  if (row < 2 || !identity.value || !/^U[0-9a-f]{32}$/i.test(identity.recipient)) {
    throw new Error('Valid LINE recipient and stable patient row identity required.');
  }
  row = phcepLocateOperationRow_(sheet, identity);
  const state = phcepReadOperationState_(sheet, row);
  const key = 'questionnaire:' + type;
  const prior = state[key] || (type === 'CDR' ? state.questionnaire : null);
  if (prior && prior.recipient !== String(sheet.getRange(row, 3).getValue() || '').trim()) {
    throw new Error('Recipient changed; clinician review required.');
  }
  if (prior && prior.status !== 'SENT') {
    throw new Error('Reconcile pending or ambiguous invitation before creating a new invitation.');
  }
  if (prior) {
    state.previousInvitations = (state.previousInvitations || []).concat([{ key: prior.key, type: type, status: prior.status }]).slice(-20);
    delete state[key];
    if (type === 'CDR') delete state.questionnaire;
    phcepWriteOperationState_(sheet, row, state);
  }
  return phcepSendRow_(sheet, row, 'questionnaire', type);
}

function phcepNewSelectedInvitation_(type) {
  phcepAuthorizeClinician_();
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('確認新邀請', '此操作建立新的 ' + type + ' 邀請並發送；不是重試既有邀請。是否確定？',
      ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  return phcepWithLock_(function() {
    const selected = phcepSelectedRow_();
    return phcepNewInvitationForRow_(selected.sheet, selected.row, type);
  });
}

function sendNewSelectedCDRInvitation() {
  return phcepNewSelectedInvitation_('CDR');
}

function sendNewSelectedVitalsInvitation() {
  return phcepNewSelectedInvitation_('VITALS');
}

function sendSelectedDraft() {
  phcepAuthorizeClinician_();
  const ui = SpreadsheetApp.getUi();
  if (ui.alert('確認發送', '將發送選取列 I 欄草稿給該列病患。是否確定？', ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  return phcepWithLock_(function() {
    const selected = phcepSelectedRow_();
    return phcepSendRow_(selected.sheet, selected.row, 'reply');
  });
}

function sendBatchQuestionnaireFromCheckboxes() {
  return phcepWithLock_(function() {
    phcepAuthorizeClinician_();
    const sheet = phcepSpreadsheet_().getSheetByName('LINE對話');
    let sent = 0;
    let failed = 0;
    const selected = [];
    for (let row = 2; row <= sheet.getLastRow(); row++) {
      if (phcepIsChecked_(sheet.getRange(row, 2).getValue())) {
        selected.push({ identity: phcepRowIdentity_(sheet, row), originalRow: row });
      }
    }
    const started = Date.now();
    selected.forEach(function(item) {
      let row = item.originalRow;
      try {
        row = phcepLocateOperationRow_(sheet, item.identity);
        if (!phcepIsChecked_(sheet.getRange(row, 2).getValue())) return;
        if (Date.now() - started >= 240000) throw new Error('Batch time limit; reselect remaining rows.');
        if (phcepRequestQuestionnaire_(sheet, row, 'CDR')) sent++;
        else failed++;
      } catch (error) {
        failed++;
        const current = phcepRowIdentity_(sheet, row);
        if (current.value === item.identity.value && current.recipient === item.identity.recipient) {
          sheet.getRange(row, 2).setValue(false);
          const layout = phcepLineLayout_(sheet);
          if (layout) phcepSetLineStatus_(sheet, row, layout, '⚠️ 本列未發送；請檢查身分、待處理狀態或分批重新勾選。');
        }
      }
    });
    phcepSpreadsheet_().toast('成功 ' + sent + ' 筆；未發送 ' + failed + ' 筆。', '批次問卷', 5);
    return { sent: sent, failed: failed };
  });
}

function phcepManualQA_() {
  return phcepReadQA_(phcepSpreadsheet_());
}

// Usage counts are a small bounded ranking hint only.
function phcepRecordQAUsage_(match) {
  const sheet = phcepSpreadsheet_().getSheetByName('QA知識庫');
  if (!sheet || !match || !match.row) return;
  const count = sheet.getLastRow() - 1;
  if (count < 1 || match.row - 2 >= count) return;
  const layout = phcepQALayout_(sheet);
  const replies = sheet.getRange(2, layout.reply, count, 1).getValues();
  const richReplies = sheet.getRange(2, layout.reply, count, 1).getRichTextValues();
  const rowUsage = sheet.getRange(2, layout.rowUsage, count, 1).getValues();
  const globalUsage = sheet.getRange(2, layout.globalUsage, count, 1).getValues();
  const bump = function(current) {
    return current === '' || typeof current === 'number' ? (Number(current) || 0) + 1 : current;
  };
  rowUsage[match.row - 2][0] = bump(rowUsage[match.row - 2][0]);
  replies.forEach(function(values, i) {
    if (phcepLinkedText_(values[0], richReplies[i][0]).trim() === match.reply) globalUsage[i][0] = bump(globalUsage[i][0]);
  });
  sheet.getRange(2, layout.rowUsage, count, 1).setValues(rowUsage);
  sheet.getRange(2, layout.globalUsage, count, 1).setValues(globalUsage);
}

function suggestRepliesForUserMessage(userMessage, targetRow) {
  const ss = phcepSpreadsheet_();
  const sheet = ss.getSheetByName('LINE對話');
  if (!sheet || targetRow < 2) return [];
  return phcepApplySuggestions_(ss, sheet, targetRow, userMessage);
}

function refreshSelectedRowSuggestions() {
  return phcepWithLock_(function() {
    const selected = phcepSelectedRow_();
    return suggestRepliesForUserMessage(selected.sheet.getRange(selected.row, 6).getValue(), selected.row);
  });
}

function formatCellDisplayForReply(content) {
  return { isFormula: false, value: phcepLiteral_(String(content || '').trim()) };
}
