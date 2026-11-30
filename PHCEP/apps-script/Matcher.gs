/**
 * Local lexical QA matcher and importance validation.
 * Pure helpers only: no network, no logging, no Drive/LINE access. Safe for the
 * webhook path. Suggestions never send anything; a clinician must still confirm.
 */
var PHCEP_MATCH_DEFAULTS_ = {
  limit: 5,
  threshold: 0.45,
  maxQaRows: 2000,
  maxTextLength: 500,
  maxEditDistanceLength: 64
};

var PHCEP_MATCH_LEADING_FILLERS_ = ['想請問', '請問', '想問', '您好', '你好', '哈囉'];
var PHCEP_MATCH_TRAILING_FILLERS_ = ['謝謝您', '謝謝你', '謝謝', '感謝'];

/** Importance is optional metadata (blank = none); only integers 1-5 are valid. */
function phcepNormalizeImportance_(value) {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value === 'number') {
    if (Number.isInteger(value) && value >= 1 && value <= 5) return { ok: true, value: value };
    return { ok: false, value: null, error: '重要性僅接受 1-5 的整數，或留白（未設定）。' };
  }
  if (typeof value === 'boolean' || value instanceof Date) {
    return { ok: false, value: null, error: '重要性僅接受 1-5 的整數，或留白（未設定）。' };
  }
  var text = String(value).normalize('NFKC').trim();
  if (!text) return { ok: true, value: null };
  if (/^[1-5]$/.test(text)) return { ok: true, value: Number(text) };
  return { ok: false, value: null, error: '重要性僅接受 1-5 的整數，或留白（未設定）。' };
}

function phcepNormalizeMatchText_(value) {
  var text = String(value == null ? '' : value).normalize('NFKC').toLowerCase();
  if (text.length > PHCEP_MATCH_DEFAULTS_.maxTextLength) text = text.slice(0, PHCEP_MATCH_DEFAULTS_.maxTextLength);
  text = text.replace(/[\s\p{P}\p{S}]+/gu, '');
  var changed = true;
  while (changed) {
    changed = false;
    for (var i = 0; i < PHCEP_MATCH_LEADING_FILLERS_.length; i++) {
      var lead = PHCEP_MATCH_LEADING_FILLERS_[i];
      if (text.length > lead.length && text.indexOf(lead) === 0) { text = text.slice(lead.length); changed = true; }
    }
    for (var j = 0; j < PHCEP_MATCH_TRAILING_FILLERS_.length; j++) {
      var tail = PHCEP_MATCH_TRAILING_FILLERS_[j];
      if (text.length > tail.length && text.slice(-tail.length) === tail) { text = text.slice(0, -tail.length); changed = true; }
    }
  }
  return text;
}

function phcepBigrams_(chars) {
  if (chars.length < 2) return chars.length ? [chars[0]] : [];
  var grams = [];
  for (var i = 0; i < chars.length - 1; i++) grams.push(chars[i] + chars[i + 1]);
  return grams;
}

function phcepDice_(a, b) {
  var left = phcepBigrams_(a);
  var right = phcepBigrams_(b);
  if (!left.length || !right.length) return 0;
  var counts = {};
  left.forEach(function(gram) { counts[gram] = (counts[gram] || 0) + 1; });
  var overlap = 0;
  right.forEach(function(gram) {
    if (counts[gram]) { overlap++; counts[gram]--; }
  });
  return (2 * overlap) / (left.length + right.length);
}

function phcepEditDistance_(a, b) {
  var previous = [];
  for (var j = 0; j <= b.length; j++) previous.push(j);
  for (var i = 1; i <= a.length; i++) {
    var current = [i];
    for (var k = 1; k <= b.length; k++) {
      current.push(Math.min(previous[k] + 1, current[k - 1] + 1,
        previous[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1)));
    }
    previous = current;
  }
  return previous[b.length];
}

/** Relevance in [0, 1]; inputs must already be normalized. */
function phcepRelevance_(query, candidate, floor) {
  if (!query || !candidate) return 0;
  if (query === candidate) return 1;
  var q = Array.from(query);
  var c = Array.from(candidate);
  var shorter = q.length <= c.length ? query : candidate;
  var longer = q.length <= c.length ? candidate : query;
  var shortLength = Math.min(q.length, c.length);
  var longLength = Math.max(q.length, c.length);
  var containment = 0;
  // Containment safeguards: at least two characters and a meaningful share of the longer text.
  if (shortLength >= 2 && longer.indexOf(shorter) !== -1 && shortLength / longLength >= 0.25) {
    containment = 0.55 + 0.4 * (shortLength / longLength);
  }
  var lexical = phcepDice_(q, c);
  // Skip the O(n*m) edit distance when even a perfect edit score cannot reach the floor.
  var reachable = typeof floor !== 'number' || 0.75 * lexical + 0.25 >= floor;
  if (!reachable) {
    lexical = 0.75 * lexical;
  } else if (longLength <= PHCEP_MATCH_DEFAULTS_.maxEditDistanceLength) {
    lexical = 0.75 * lexical + 0.25 * (1 - phcepEditDistance_(q, c) / longLength);
  }
  return Math.min(0.99, Math.max(containment, lexical));
}

/**
 * Rank curated QA items. Relevance must pass the threshold first; importance
 * (max +0.05) and usage frequency (max +0.03) only reorder relevant candidates.
 */
function phcepMatchBonus_(importance, frequency) {
  var level = phcepNormalizeImportance_(importance).value;
  var count = Math.max(0, Number(frequency) || 0);
  return (level ? 0.01 * level : 0) + Math.min(0.03, 0.01 * Math.log10(1 + count));
}

function phcepRankSuggestions_(message, items, options) {
  options = options || {};
  var limit = Math.max(1, Math.min(10, Number(options.limit) || PHCEP_MATCH_DEFAULTS_.limit));
  var threshold = typeof options.threshold === 'number' ? options.threshold : PHCEP_MATCH_DEFAULTS_.threshold;
  var query = phcepNormalizeMatchText_(message);
  if (!query) return [];
  var best = {};
  (items || []).slice(0, PHCEP_MATCH_DEFAULTS_.maxQaRows).forEach(function(item, index) {
    if (!item || !item.reply) return;
    var relevance = 0;
    (item.questions || []).forEach(function(question) {
      relevance = Math.max(relevance, phcepRelevance_(query, phcepNormalizeMatchText_(question), threshold));
    });
    if (relevance < threshold) return;
    var bonus = phcepMatchBonus_(item.importance, item.frequency);
    var candidate = { reply: item.reply, relevance: relevance, score: relevance + bonus,
      row: item.row || index + 2, order: index };
    var existing = best[item.reply];
    if (!existing || candidate.score > existing.score) best[item.reply] = candidate;
  });
  return Object.keys(best).map(function(reply) { return best[reply]; }).sort(function(a, b) {
    return b.score - a.score || b.relevance - a.relevance || a.order - b.order;
  }).slice(0, limit);
}

function phcepQALayout_(sheet) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var names = { id: 'ID', importance: '重要性分級 (1-5)', question: '訊息',
    alias1: 'LINE Friend 訊息 1', alias2: 'LINE Friend 訊息 2', friendNotes: 'Line Friend 連結備註',
    reply: '回覆', media: '檔案/媒體連結', filename: '檔案/網址名稱', notes: '連結備註',
    questionEmbedding: '問題 Embedding', replyEmbedding: '回覆 Embedding', notesEmbedding: '備註 Embedding',
    rowUsage: '行內使用次數', globalUsage: '全域使用次數' };
  var optional = ['alias1', 'alias2', 'media', 'filename'];
  var layout = { width: headers.length };
  Object.keys(names).forEach(function(key) {
    var index = headers.indexOf(names[key]);
    if ((index < 0 && optional.indexOf(key) === -1) ||
        (index >= 0 && headers.indexOf(names[key], index + 1) !== -1)) {
      throw new Error('Inconsistent QA header: ' + names[key]);
    }
    layout[key] = index + 1;
  });
  return layout;
}

function phcepRichLinks_(text, rich) {
  if (rich) text = rich.getText();
  var links = [];
  var add = function(url) {
    if (url && /^https?:\/\//i.test(url) && links.indexOf(url) === -1) links.push(url);
  };
  if (rich) {
    add(rich.getLinkUrl());
    if (typeof rich.getRuns === 'function') rich.getRuns().forEach(function(run) { add(run.getLinkUrl()); });
  }
  (String(text || '').match(/https?:\/\/[^\s<>"']+/gi) || []).forEach(add);
  return links;
}

function phcepLinkedText_(text, rich) {
  text = rich ? rich.getText() : String(text || '');
  phcepRichLinks_(text, rich).forEach(function(url) {
    if (text.indexOf(url) === -1) text += (text ? '\n' : '') + url;
  });
  return text;
}

/** Header-based access supports both the original and compact QA layouts. */
function phcepReadQA_(ss) {
  var sheet = ss && ss.getSheetByName('QA知識庫');
  if (!sheet || sheet.getLastRow() < 2) return [];
  var count = Math.min(sheet.getLastRow() - 1, PHCEP_MATCH_DEFAULTS_.maxQaRows);
  var layout = phcepQALayout_(sheet);
  var richReplies = sheet.getRange(2, layout.reply, count, 1).getRichTextValues();
  return sheet.getRange(2, 1, count, layout.width).getValues().map(function(row, i) {
    var questions = [layout.question, layout.alias1, layout.alias2].filter(Boolean).map(function(column) {
      return String(row[column - 1] || '').trim();
    }).join('\n').split(/\r?\n/).filter(Boolean);
    return { row: i + 2,
      questions: questions,
      reply: phcepLinkedText_(row[layout.reply - 1], richReplies[i][0]).trim(),
      importance: row[layout.importance - 1],
      frequency: Number(row[layout.globalUsage - 1]) || 0 };
  }).filter(function(item) { return item.reply && item.questions.some(Boolean); });
}

function phcepSuggestionLimit_() {
  var configured = typeof phcepProperty_ === 'function' ? Number(phcepProperty_('PHCEP_SUGGESTION_LIMIT')) : NaN;
  return Number.isInteger(configured) && configured >= 1 && configured <= 10 ? configured : PHCEP_MATCH_DEFAULTS_.limit;
}

function phcepSuggestionValues_(message, search, catalogue) {
  var suggestions = phcepRankSuggestions_(message, catalogue.qa, { limit: catalogue.limit })
    .map(function(item) { return item.reply; });
  if (typeof phcepDriveChoices_ === 'function') {
    suggestions = suggestions.concat(phcepDriveChoices_(search || message, catalogue.drive, catalogue.qa, catalogue.driveImportance),
      [PHCEP_DRIVE_BROWSE_, PHCEP_DRIVE_REFRESH_]);
  }
  return suggestions;
}

function phcepSuggestionValidation_(suggestions) {
  return suggestions.length ? SpreadsheetApp.newDataValidation()
    .requireValueInList(suggestions, true).setAllowInvalid(false).build() : null;
}

/** Writes H only. A supplied catalogue is scoped to this locked operation, not cached across edits. */
function phcepApplySuggestions_(ss, sheet, row, message, catalogue) {
  catalogue = catalogue || { qa: phcepReadQA_(ss),
    drive: typeof phcepDriveItems_ === 'function' ? phcepDriveItems_(ss) : [] };
  var searchColumn = typeof phcepDriveSearchColumn_ === 'function' ? phcepDriveSearchColumn_(sheet) : 0;
  var search = searchColumn ? String(sheet.getRange(row, searchColumn).getValue() || '').trim() : '';
  var suggestions = phcepSuggestionValues_(message, search, Object.assign({}, catalogue, { limit: phcepSuggestionLimit_() }));
  var cell = sheet.getRange(row, 8);
  var validation = phcepSuggestionValidation_(suggestions);
  if (validation) cell.setDataValidation(validation);
  else cell.clearDataValidations();
  return suggestions;
}
