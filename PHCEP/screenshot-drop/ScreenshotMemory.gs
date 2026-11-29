const PHCEP_AI_MEMORY_HEADERS_ = ['Request ID', 'Conversation ID', 'Created At', 'Provider', 'Model',
  'Prompt', 'Original Answer', 'Screenshot IDs JSON', 'State', 'Revised Answer', 'Review Status',
  'Review Notes', 'Prior Context JSON', 'Truncated', 'Error', 'Updated At'];

function phcepAIMemory_() {
  phcepAuthorizeScreenshot_();
  const id = PropertiesService.getScriptProperties().getProperty('SCREENSHOT_MEMORY_SHEET_ID');
  if (!id) throw new Error('Create the private AI memory sheet before sending a request.');
  const file = DriveApp.getFileById(id);
  const owner = String(Session.getActiveUser().getEmail()).toLowerCase();
  if (file.isTrashed() || file.getSharingAccess() !== DriveApp.Access.PRIVATE ||
      !file.getOwner() || file.getOwner().getEmail().toLowerCase() !== owner ||
      file.getEditors().concat(file.getViewers()).some(function(user) {
        return user.getEmail().toLowerCase() !== owner;
      })) {
    throw new Error('AI memory must remain private and owned only by you. Remove sharing before continuing.');
  }
  const ss = SpreadsheetApp.openById(id);
  const sheet = ss.getSheetByName('AI Memory');
  if (!sheet || sheet.getLastColumn() !== PHCEP_AI_MEMORY_HEADERS_.length ||
      JSON.stringify(sheet.getRange(1, 1, 1, PHCEP_AI_MEMORY_HEADERS_.length).getValues()[0]) !==
        JSON.stringify(PHCEP_AI_MEMORY_HEADERS_)) {
    throw new Error('AI memory schema changed. Restore its headers before continuing.');
  }
  if (sheet.getLastRow() > 5001) throw new Error('AI memory reached 5000 requests. Archive it privately before continuing.');
  return { ss: ss, sheet: sheet };
}

function initializeScreenshotMemory() {
  phcepAuthorizeScreenshot_();
  return phcepWithLock_(function() {
    phcepAIMemoryEnsure_();
    return { url: phcepAIMemory_().ss.getUrl() };
  });
}

function phcepAIMemoryEnsure_() {
  const properties = PropertiesService.getScriptProperties();
  if (properties.getProperty('SCREENSHOT_MEMORY_SHEET_ID')) return;
  const ss = SpreadsheetApp.create('Screenshot Drop - Private AI Memory', 100, PHCEP_AI_MEMORY_HEADERS_.length);
  const sheet = ss.getSheets()[0];
  sheet.setName('AI Memory');
  sheet.getRange(1, 1, 1, PHCEP_AI_MEMORY_HEADERS_.length).setValues([PHCEP_AI_MEMORY_HEADERS_]);
  sheet.setFrozenRows(1);
  properties.setProperty('SCREENSHOT_MEMORY_SHEET_ID', ss.getId());
}

function phcepAIMemoryRows_(sheet) {
  return sheet.getLastRow() > 1 ?
    sheet.getRange(2, 1, sheet.getLastRow() - 1, PHCEP_AI_MEMORY_HEADERS_.length).getValues() : [];
}

function phcepAIMemoryText_(value) {
  return String(value == null ? '' : value);
}

function phcepAIMemorySetText_(sheet, row, column, text) {
  SpreadsheetApp.flush();
  Sheets.Spreadsheets.Values.batchUpdate({ valueInputOption: 'RAW', data: [{
    range: "'AI Memory'!" + String.fromCharCode(64 + column) + row, values: [[text]]
  }] }, sheet.getParent().getId());
}

function phcepAIMemoryReserve_(request, model) {
  return phcepWithLock_(function() {
    phcepAIMemoryEnsure_();
    const memory = phcepAIMemory_();
    const rows = phcepAIMemoryRows_(memory.sheet);
    if (rows.length >= 5000) throw new Error('AI memory reached 5000 requests. Archive it privately before continuing.');
    if (rows.some(function(row) { return row[0] === request.requestId; })) {
      throw new Error('This request was already recorded. Check memory; do not blindly retry an uncertain request.');
    }
    const now = new Date();
    memory.sheet.appendRow([request.requestId, request.conversationId, now, model.provider, model.id,
      '', '', JSON.stringify(request.fileIds), 'PENDING',
      '', 'Pending review', '', JSON.stringify(request.history), false, '', now]);
    phcepAIMemorySetText_(memory.sheet, memory.sheet.getLastRow(), 6, request.prompt.trim());
    SpreadsheetApp.flush();
  });
}

function phcepAIMemoryFinish_(requestId, result, error) {
  return phcepWithLock_(function() {
    const memory = phcepAIMemory_();
    const rows = phcepAIMemoryRows_(memory.sheet);
    const matches = [];
    rows.forEach(function(row, index) { if (row[0] === requestId) matches.push(index); });
    if (matches.length !== 1) throw new Error('Ambiguous or missing AI memory request. Inspect the private sheet.');
    const row = rows[matches[0]];
    if (row[8] !== 'PENDING') throw new Error('AI request was already finalized. Inspect the private sheet.');
    row[6] = result ? result.answer : '';
    row[8] = result ? 'COMPLETE' : 'FAILED_OR_UNCERTAIN';
    row[13] = !!(result && result.truncated);
    row[14] = error || '';
    row[15] = new Date();
    phcepAIMemorySetText_(memory.sheet, matches[0] + 2, 7, row[6]);
    memory.sheet.getRange(matches[0] + 2, 8, 1, 2).setValues([[row[7], row[8]]]);
    memory.sheet.getRange(matches[0] + 2, 14, 1, 3)
      .setValues([[row[13], row[14], row[15]]]);
    SpreadsheetApp.flush();
    return { url: memory.ss.getUrl(), requestId: requestId };
  });
}

function searchScreenshotMemory(query) {
  phcepAuthorizeScreenshot_();
  if (typeof query !== 'string' || query.length > 200) throw new Error('Search must be at most 200 characters.');
  const memory = phcepAIMemory_();
  const text = query.trim().toLowerCase();
  const rows = phcepAIMemoryRows_(memory.sheet);
  const results = rows.map(function(row) {
    return { requestId: row[0], conversationId: row[1], prompt: phcepAIMemoryText_(row[5]),
      answer: phcepAIMemoryText_(row[6]), model: row[4], state: row[8], review: row[10],
      revised: phcepAIMemoryText_(row[9]), notes: phcepAIMemoryText_(row[11]) };
  }).filter(function(item) {
    return !text || [item.prompt, item.answer, item.revised, item.notes].join('\n').toLowerCase().indexOf(text) !== -1;
  }).reverse().slice(0, 20);
  return { url: memory.ss.getUrl(), results: results };
}

function openScreenshotMemory(requestId) {
  phcepAuthorizeScreenshot_();
  if (typeof requestId !== 'string') throw new Error('Select a recorded request.');
  const rows = phcepAIMemoryRows_(phcepAIMemory_().sheet);
  const matches = rows.filter(function(row) { return row[0] === requestId && row[8] === 'COMPLETE'; });
  if (matches.length !== 1) throw new Error('Select one completed request; pending/failed requests cannot become context.');
  const row = matches[0];
  let history, fileIds;
  try {
    history = JSON.parse(row[12]);
    fileIds = JSON.parse(row[7]);
  } catch (error) {
    throw new Error('Stored context is invalid. Inspect the private memory sheet.');
  }
  const answer = row[10] === 'Approved' && phcepAIMemoryText_(row[9]).trim() ?
    phcepAIMemoryText_(row[9]) : phcepAIMemoryText_(row[6]);
  if (!Array.isArray(history) || !Array.isArray(fileIds)) throw new Error('Stored context is invalid.');
  history = history.concat([{ role: 'user', content: phcepAIMemoryText_(row[5]) }, { role: 'assistant', content: answer }]);
  const recent = phcepAIRecentHistory_(history);
  const conversation = recent.history.map(function(message) {
    if (message.role !== 'user') return message;
    let content = message.content;
    const sourceStart = content.indexOf('\n\n<untrusted_source_text>\n');
    if (sourceStart !== -1) content = content.slice(0, sourceStart);
    const provenanceStart = content.indexOf('\nDrive 來源 ID（另存不覆寫）：');
    if (provenanceStart !== -1) content = content.slice(0, provenanceStart);
    return { role: message.role, content: content };
  });
  return { history: conversation, omittedMessages: recent.omittedMessages, fileIds: fileIds, model: row[3] + ':' + row[4],
    requestId: requestId, revised: phcepAIMemoryText_(row[9]), review: row[10],
    notes: phcepAIMemoryText_(row[11]), answer: phcepAIMemoryText_(row[6]) };
}

function reviewScreenshotMemory(request) {
  phcepAuthorizeScreenshot_();
  if (!request || typeof request.requestId !== 'string' || typeof request.revised !== 'string' ||
      request.revised.length > 12000 || typeof request.notes !== 'string' || request.notes.length > 4000 ||
      ['Pending review', 'Approved', 'Rejected'].indexOf(request.review) === -1 ||
      (request.review === 'Approved' && !request.revised.trim())) {
    throw new Error('Review requires a valid status and an approved revised answer (up to 12000 characters).');
  }
  return phcepWithLock_(function() {
    const memory = phcepAIMemory_();
    const matches = [];
    phcepAIMemoryRows_(memory.sheet).forEach(function(row, index) {
      if (row[0] === request.requestId && row[8] === 'COMPLETE') matches.push(index + 2);
    });
    if (matches.length !== 1) throw new Error('Review target is missing, ambiguous or incomplete.');
    phcepAIMemorySetText_(memory.sheet, matches[0], 10, request.revised);
    phcepAIMemorySetText_(memory.sheet, matches[0], 12, request.notes);
    memory.sheet.getRange(matches[0], 11).setValue(request.review);
    memory.sheet.getRange(matches[0], 16).setValue(new Date());
    return { requestId: request.requestId, review: request.review };
  });
}
