(function (root) {
  'use strict';
  function fail(code) {
    const error = new Error(code);
    error.code = code;
    throw error;
  }
  function extract(data, width, height) {
    if (!data || !Array.isArray(data.blocks) || !Number.isInteger(width) || !Number.isInteger(height) ||
        width < 1 || height < 1) fail('INVALID_OCR_OUTPUT');
    const lines = [];
    for (const block of data.blocks) {
      if (!Array.isArray(block.paragraphs)) fail('INVALID_OCR_OUTPUT');
      for (const paragraph of block.paragraphs) {
        if (!Array.isArray(paragraph.lines)) fail('INVALID_OCR_OUTPUT');
        for (const line of paragraph.lines) {
          if (lines.length >= 100 || typeof line.text !== 'string' || line.text.length > 500 ||
              !Number.isFinite(line.confidence) || line.confidence < 0 || line.confidence > 100 || !line.bbox) fail('INVALID_OCR_OUTPUT');
          const { x0, y0, x1, y1 } = line.bbox;
          if (![x0, y0, x1, y1].every(Number.isFinite) || x0 < 0 || y0 < 0 ||
              x1 > width || y1 > height || x1 <= x0 || y1 <= y0) fail('INVALID_OCR_BOX');
          lines.push({ text: line.text.trim(), confidence: line.confidence, bbox: { x0, y0, x1, y1 } });
        }
      }
    }
    if (!lines.length) fail('NO_TEXT_DETECTED');
    return lines;
  }
  function measurements(lines) {
    if (!Array.isArray(lines) || !lines.length) fail('NO_TEXT_DETECTED');
    const mapped = [];
    const unmapped = [];
    lines.forEach((line, index) => {
      if (line.text === 'SYNTHETIC TEST ONLY') return;
      const match = /^(RIGHT|LEFT)\s+(ICA|CCA|ECA|VA)\s+(proximal|mid|distal)\s+(PSV|EDV|IMT)\s+((?:0|[1-9]\d*)(?:\.\d+)?)\s+(cm\/s|mm)$/.exec(line.text);
      if (!match) { unmapped.push(index); return; }
      mapped.push({ lineIndex: index, side: match[1].toLowerCase(), structure: match[2],
        segment: match[3], metric: match[4], value: match[5], unit: match[6],
        confidence: line.confidence, bbox: { ...line.bbox } });
    });
    return { mapped, unmapped };
  }
  function csv(lines, caseId, imageId, reviews) {
    if (typeof caseId !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(caseId) ||
        typeof imageId !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(imageId)) fail('TEST_CONTEXT_REQUIRED');
    const result = measurements(lines);
    if (!result.mapped.length || result.unmapped.length) fail('UNMAPPED_OCR_TEXT');
    if (!Array.isArray(reviews) || reviews.length !== result.mapped.length || reviews.some(value => value !== true)) fail('IMAGE_REVIEW_REQUIRED');
    return [
      'case_id,exam_type,side,structure,segment,metric,value,unit,state,source_ref',
      ...result.mapped.map(row => [caseId, 'neck_doppler', row.side, row.structure, row.segment,
        row.metric, row.value, row.unit, 'measured',
        imageId + ':line-' + (row.lineIndex + 1) + ':box-' +
        [row.bbox.x0, row.bbox.y0, row.bbox.x1, row.bbox.y1].join('-')].join(','))
    ].join('\n');
  }
  const api = Object.freeze({ extract, measurements, csv });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.VisionData = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
