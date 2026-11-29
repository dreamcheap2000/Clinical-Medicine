(function (root) {
  'use strict';

  const header = ['case_id', 'exam_type', 'side', 'structure', 'segment', 'metric', 'value', 'unit', 'state', 'source_ref'];
  const formats = {
    neck_doppler: { structures: ['ICA', 'CCA', 'ECA', 'VA'], units: { PSV: 'cm/s', EDV: 'cm/s', IMT: 'mm' } },
    ncv_emg: { structures: ['median', 'ulnar', 'radial', 'tibial', 'fibular', 'sural', 'superficial_fibular'], units: { latency: 'ms', CMAP: 'mV', SNAP: 'uV', velocity: 'm/s' } }
  };
  function fail(code, row) {
    const error = new Error(code + (row ? ' at CSV record ' + row : ''));
    error.code = code;
    throw error;
  }
  function parse(csv) {
    if (typeof csv !== 'string' || csv.length > 50000 || !csv.trim() || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(csv)) fail('INVALID_CSV');
    const records = [];
    let record = [];
    let cell = '';
    let quoted = false;
    let closed = false;
    let atStart = true;
    const saveCell = () => { record.push(cell); cell = ''; closed = false; atStart = true; };
    const saveRecord = () => {
      saveCell();
      records.push(record);
      record = [];
      if (records.length > 58) fail('TOO_MANY_MEASUREMENTS');
    };
    for (let i = 0; i < csv.length; i += 1) {
      const char = csv[i];
      if (quoted) {
        if (char === '"') {
          if (csv[i + 1] === '"') { cell += '"'; i += 1; }
          else { quoted = false; closed = true; }
        } else cell += char;
      } else if (char === ',' || char === '\n' || char === '\r') {
        if (char === ',') saveCell();
        else {
          if (char === '\r' && csv[i + 1] === '\n') i += 1;
          saveRecord();
        }
      } else if (char === '"' && atStart && !closed) {
        quoted = true;
        atStart = false;
      } else {
        if (closed || char === '"') fail('MALFORMED_CSV');
        cell += char;
        atStart = false;
      }
    }
    if (quoted) fail('MALFORMED_CSV');
    if (record.length || cell || closed) saveRecord();
    return records;
  }
  function preview(csv, caseId, examType) {
    if (typeof caseId !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(caseId)) fail('TEST_CASE_REQUIRED');
    if (typeof examType !== 'string' || !Object.prototype.hasOwnProperty.call(formats, examType)) fail('UNSUPPORTED_IMPORT_EXAM');
    const records = parse(csv);
    if (records.length < 2 || records[0].length !== header.length || records[0].some((name, i) => name !== header[i])) fail('UNSUPPORTED_CSV_HEADER');
    const format = formats[examType];
    const seen = new Set();
    const rows = records.slice(1).map((raw, index) => {
      const recordNumber = index + 2;
      if (raw.length !== header.length) fail('INVALID_COLUMN_COUNT', recordNumber);
      const row = Object.fromEntries(header.map((key, i) => [key, raw[i]]));
      if (row.case_id !== caseId || row.exam_type !== examType) fail('CASE_OR_EXAM_MISMATCH', recordNumber);
      if (!['right', 'left'].includes(row.side) || !format.structures.includes(row.structure)) fail('UNSUPPORTED_SITE', recordNumber);
      if (!/^[A-Za-z][A-Za-z0-9_-]{0,49}$/.test(row.segment)) fail('INVALID_SEGMENT', recordNumber);
      if (!Object.prototype.hasOwnProperty.call(format.units, row.metric)) fail('UNSUPPORTED_METRIC', recordNumber);
      if (row.unit !== format.units[row.metric]) fail('UNSUPPORTED_UNIT', recordNumber);
      if (!/^TEST-[A-Za-z0-9_.:-]{1,100}$/.test(row.source_ref)) fail('TEST_SOURCE_REQUIRED', recordNumber);
      if (!['measured', 'absent', 'not_tested'].includes(row.state)) fail('UNSUPPORTED_MEASUREMENT_STATE', recordNumber);
      if (row.state === 'measured') {
        if (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(row.value) || row.value.length > 20 ||
            !Number.isFinite(Number(row.value))) fail('INVALID_NUMERIC_VALUE', recordNumber);
      } else if (row.value !== '') fail('UNMEASURED_VALUE', recordNumber);
      if (row.state === 'absent' && (examType !== 'ncv_emg' || !['CMAP', 'SNAP'].includes(row.metric))) fail('UNSUPPORTED_ABSENT_RESPONSE', recordNumber);
      if (row.metric === 'IMT' && row.structure !== 'CCA') fail('UNSUPPORTED_METRIC_SITE', recordNumber);
      if (examType === 'ncv_emg' && row.metric === 'CMAP' && ['sural', 'superficial_fibular'].includes(row.structure)) fail('UNSUPPORTED_METRIC_SITE', recordNumber);
      const key = [row.side, row.structure, row.segment, row.metric].join('|');
      if (seen.has(key)) fail('DUPLICATE_MEASUREMENT', recordNumber);
      seen.add(key);
      return { recordNumber, ...row };
    });
    const evidence = rows.map((row, index) => ({
      id: 'F' + (index + 1),
      label: row.side + ' ' + row.structure + ' / ' + row.segment + ' / ' + row.metric + ' (' + row.unit + ')',
      state: row.state === 'not_tested' ? 'not_assessed' : 'observed',
      value: row.state === 'measured' ? row.value + ' ' + row.unit : row.state === 'absent' ? 'Response absent; no numeric amplitude supplied.' : '',
      source: row.source_ref + ' | synthetic CSV record ' + row.recordNumber
    }));
    const reminders = examType === 'ncv_emg'
      ? ['Technique / temperature / distances', 'Qualitative findings', 'Technical limitations']
      : ['Plaque / qualitative vessel findings', 'Technical limitations'];
    for (const label of reminders) evidence.push({ id: 'F' + (evidence.length + 1), label, state: 'not_recorded', value: '', source: '' });
    return { caseId, examType, rows, evidence };
  }
  function example(caseId, examType) {
    if (typeof caseId !== 'string' || !/^TEST-[A-Za-z0-9_-]{1,60}$/.test(caseId)) fail('TEST_CASE_REQUIRED');
    const common = caseId + ',' + examType + ',';
    const rows = examType === 'neck_doppler' ? [
      'right,ICA,proximal,PSV,82.00,cm/s,measured,TEST-series-2-frame-5',
      'right,ICA,proximal,EDV,21.50,cm/s,measured,TEST-series-2-frame-6',
      'left,ICA,proximal,PSV,,cm/s,not_tested,TEST-series-3'
    ] : examType === 'ncv_emg' ? [
      'right,median,wrist-APB,latency,3.40,ms,measured,TEST-motor-table-1',
      'right,median,wrist-APB,CMAP,8.20,mV,measured,TEST-motor-table-1',
      'left,sural,calf-ankle,SNAP,,uV,absent,TEST-sensory-table-2',
      'left,ulnar,wrist-ADM,CMAP,,mV,not_tested,TEST-motor-table-3'
    ] : null;
    if (!rows) fail('UNSUPPORTED_IMPORT_EXAM');
    return [header.join(','), ...rows.map(row => common + row)].join('\n');
  }
  const api = Object.freeze({ preview, example });
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ReportImport = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
