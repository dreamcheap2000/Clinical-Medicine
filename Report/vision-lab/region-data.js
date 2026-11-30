(function (root) {
  'use strict';
  const kinds = ['vessel', 'plaque'];
  const sides = ['right', 'left', 'unknown'];
  const vessels = ['CCA', 'ICA', 'ECA', 'VA', 'UNKNOWN'];
  const segments = ['proximal', 'mid', 'distal', 'unspecified'];
  function fail(code) { const error = new Error(code); error.code = code; throw error; }
  function exact(value, keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length ||
        keys.some(key => !Object.prototype.hasOwnProperty.call(value, key))) fail('INVALID_REGION_SHAPE');
  }
  function id(value) {
    if (typeof value !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(value)) fail('TEST_REGION_ID_REQUIRED');
  }
  function dimensions(value) {
    exact(value, ['width', 'height']);
    if (!Object.values(value).every(item => Number.isInteger(item) && item > 0 && item <= 4096)) fail('INVALID_REGION_DIMENSIONS');
    return { ...value };
  }
  function box(value, dimensions, allowFractional = false) {
    exact(value, ['x0', 'y0', 'x1', 'y1']);
    if (!Object.values(value).every(allowFractional ? Number.isFinite : Number.isInteger) || value.x0 < 0 || value.y0 < 0 ||
        value.x1 > dimensions.width || value.y1 > dimensions.height ||
        value.x1 <= value.x0 || value.y1 <= value.y0 ||
        (value.x1 - value.x0) * (value.y1 - value.y0) <= 0) fail('INVALID_REGION_BOX');
    return { ...value };
  }
  function anatomy(value) {
    if (!kinds.includes(value.kind) || !sides.includes(value.side) ||
        !vessels.includes(value.vessel) || !segments.includes(value.segment)) fail('INVALID_REGION_LABEL');
  }
  function batch(value) {
    exact(value, ['format', 'caseId', 'imageId', 'version', 'modelId', 'modelVersion', 'dimensions', 'candidates']);
    if (value.format !== 'PHCEP_SYNTHETIC_REGIONS_V1') fail('INVALID_REGION_FORMAT');
    for (const key of ['caseId', 'imageId', 'modelId']) id(value[key]);
    if (!value.imageId.startsWith('TEST-region-')) fail('TEST_REGION_IMAGE_REQUIRED');
    if (!Number.isSafeInteger(value.version) || value.version < 1 ||
        typeof value.modelVersion !== 'string' || !/^[A-Za-z0-9_.-]{1,60}$/.test(value.modelVersion)) fail('INVALID_REGION_VERSION');
    const size = dimensions(value.dimensions);
    if (!Array.isArray(value.candidates) || value.candidates.length > 20) fail('REGION_LIMIT');
    const ids = new Set();
    const candidates = value.candidates.map(item => {
      exact(item, ['id', 'kind', 'side', 'vessel', 'segment', 'box', 'score']);
      id(item.id);
      if (ids.has(item.id)) fail('DUPLICATE_REGION_ID');
      ids.add(item.id);
      anatomy(item);
      if (item.score !== null && (!Number.isFinite(item.score) || item.score < 0 || item.score > 1)) fail('INVALID_REGION_SCORE');
      return { ...item, box: box(item.box, size) };
    });
    return { ...value, dimensions: size, candidates };
  }
  function decisions(input, entries) {
    const source = batch(input);
    if (!Array.isArray(entries) || entries.length !== source.candidates.length) fail('ALL_REGIONS_REQUIRE_REVIEW');
    const seen = new Set();
    return entries.map(item => {
      exact(item, ['id', 'action', 'reviewed', 'reason', 'kind', 'side', 'vessel', 'segment', 'box']);
      const original = source.candidates.find(candidate => candidate.id === item.id);
      if (!original || seen.has(item.id)) fail('INVALID_REVIEW_REGION');
      seen.add(item.id);
      if (!['accepted', 'rejected', 'corrected', 'uncertain'].includes(item.action) ||
          item.reviewed !== true) fail('REGION_REVIEW_REQUIRED');
      if (typeof item.reason !== 'string' || !item.reason.trim() || item.reason.length > 500) fail('REGION_REASON_REQUIRED');
      anatomy(item);
      const revisedBox = box(item.box, source.dimensions);
      const changed = ['kind', 'side', 'vessel', 'segment'].some(key => item[key] !== original[key]) ||
        ['x0', 'y0', 'x1', 'y1'].some(key => revisedBox[key] !== original.box[key]);
      if (item.action === 'accepted' && changed) fail('CHANGED_REGION_REQUIRES_CORRECTION');
      if (item.action === 'corrected' && !changed) fail('CORRECTION_REQUIRES_CHANGE');
      if (['accepted', 'corrected'].includes(item.action) &&
          (item.side === 'unknown' || item.vessel === 'UNKNOWN')) fail('REGION_IDENTITY_REQUIRED');
      return { ...item, reason: item.reason.trim(), box: revisedBox };
    });
  }
  function reviewed(input, entries, reviewerId, eventIds, recordedAt) {
    const source = batch(input);
    const checked = decisions(source, entries);
    id(reviewerId);
    if (!Array.isArray(eventIds) || eventIds.length !== Math.max(1, checked.length)) fail('INVALID_REVIEW_EVENT_IDS');
    eventIds.forEach(id);
    if (new Set(eventIds).size !== eventIds.length) fail('INVALID_REVIEW_EVENT_IDS');
    const evidence = [];
    const feedback = checked.map((item, index) => {
      const original = source.candidates.find(candidate => candidate.id === item.id);
      if (item.action !== 'rejected') {
        evidence.push({
          id: 'F' + (evidence.length + 1),
          label: 'Reviewed synthetic ' + item.side + ' ' + item.vessel + ' / ' + item.segment + ' / ' + item.kind,
          state: item.action === 'uncertain' ? 'limited' : 'observed',
          value: item.action === 'uncertain'
            ? 'Uncertain candidate region; not a confirmed vessel or plaque finding.'
            : 'Synthetic ' + item.kind + ' region confirmed/labelled by test reviewer. No stenosis grade or measurements inferred.',
          source: source.imageId + ':proposal-' + item.id + ':v' + source.version +
            ':box-' + [item.box.x0, item.box.y0, item.box.x1, item.box.y1].join('-')
        });
      }
      return {
        eventId: eventIds[index], caseId: source.caseId, sourceId: source.imageId, reviewerId, recordedAt,
        kind: 'region_review', action: item.action,
        original: JSON.stringify({ modelId: source.modelId, modelVersion: source.modelVersion, version: source.version,
          origin: item.id.startsWith('TEST-manual-') ? 'manual_addition' : 'proposal', candidate: original }),
        revised: JSON.stringify(item), reason: item.reason
      };
    });
    if (!evidence.length) evidence.push({
      id: 'F1', label: 'Synthetic region review limitations', state: 'limited',
      value: 'No candidate regions accepted. This does not establish absent plaque or a normal examination.',
      source: source.imageId + ':proposal-none:v' + source.version
    });
    if (!checked.length) feedback.push({
      eventId: eventIds[0], caseId: source.caseId, sourceId: source.imageId, reviewerId, recordedAt,
      kind: 'region_review', action: 'uncertain', original: JSON.stringify(source),
      revised: 'Empty proposal set reviewed; no inference of absent plaque or normal anatomy.',
      reason: 'No candidate regions were supplied; assessment remains limited.'
    });
    return { evidence, feedback };
  }
  const api = Object.freeze({ batch, decisions, reviewed, kinds, sides, vessels, segments,
    validateDimensions: dimensions, validateBox: box });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RegionReview = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
