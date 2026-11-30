(function (root) {
  'use strict';
  const keys = ['eventId', 'caseId', 'sourceId', 'reviewerId', 'recordedAt', 'kind', 'action', 'original', 'revised', 'reason'];
  function fail(code) { const error = new Error(code); error.code = code; throw error; }
  function validate(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record) || Object.keys(record).length !== keys.length ||
        keys.some(key => !Object.prototype.hasOwnProperty.call(record, key))) fail('INVALID_FEEDBACK_SHAPE');
    for (const key of ['eventId', 'caseId', 'sourceId', 'reviewerId']) {
      if (typeof record[key] !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(record[key])) fail('TEST_FEEDBACK_ID_REQUIRED');
    }
    if (typeof record.recordedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(record.recordedAt) ||
        !Number.isFinite(Date.parse(record.recordedAt)) || new Date(record.recordedAt).toISOString() !== record.recordedAt) fail('INVALID_FEEDBACK_TIME');
    if (!['region_review', 'report_edit'].includes(record.kind) ||
        !(record.kind === 'region_review' ? ['accepted', 'rejected', 'corrected', 'uncertain'] : ['wording_edit']).includes(record.action)) fail('INVALID_FEEDBACK_ACTION');
    for (const key of ['original', 'revised', 'reason']) {
      if (typeof record[key] !== 'string' || !record[key].trim() || record[key].length > (key === 'reason' ? 500 : 200000) ||
          /[\u0000-\u0008\u000b-\u001f\u007f]/.test(record[key])) fail('INVALID_FEEDBACK_TEXT');
    }
    return Object.fromEntries(keys.map(key => [key, record[key]]));
  }
  function archive(records) {
    if (!Array.isArray(records) || records.length > 100) fail('FEEDBACK_LIMIT');
    const ids = new Set();
    const validated = records.map(record => {
      const item = validate(record);
      if (ids.has(item.eventId)) fail('DUPLICATE_FEEDBACK_EVENT');
      ids.add(item.eventId);
      return item;
    });
    const value = { format: 'PHCEP_SYNTHETIC_REVIEW_V1', records: validated };
    if (new TextEncoder().encode(JSON.stringify(value, null, 2)).length > 2000000) fail('FEEDBACK_LIMIT');
    return value;
  }
  function merge(existing, incoming) {
    const result = archive(existing).records;
    for (const record of archive(incoming).records) {
      const previous = result.find(item => item.eventId === record.eventId);
      if (previous) {
        if (JSON.stringify(previous) !== JSON.stringify(record)) fail('FEEDBACK_EVENT_CONFLICT');
      } else result.push(record);
    }
    return archive(result).records;
  }
  function read(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 ||
        value.format !== 'PHCEP_SYNTHETIC_REVIEW_V1' || !Object.prototype.hasOwnProperty.call(value, 'records')) fail('INVALID_FEEDBACK_ARCHIVE');
    return archive(value.records).records;
  }
  const api = Object.freeze({ validate, archive, merge, read });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReviewFeedback = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
