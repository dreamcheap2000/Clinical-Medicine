const test = require('node:test');
const assert = require('node:assert/strict');
const importer = require('./import.js');
const core = require('./core.js');
const caseId = 'TEST-device';
const example = exam => importer.example(caseId, exam);
const code = (fn, expected) => assert.throws(fn, error => error.code === expected);
function source(exam) {
  const imported = importer.preview(example(exam), caseId, exam);
  return { caseId, sourceId: 'TEST-import', examType: exam, revision: 1, evidence: imported.evidence, impression: '' };
}

test('duplex transfer preserves decimal formatting, units, laterality and source without classification', () => {
  const result = importer.preview(example('neck_doppler'), caseId, 'neck_doppler');
  assert.equal(result.rows[0].value, '82.00');
  assert.equal(result.evidence[0].value, '82.00 cm/s');
  assert.equal(result.evidence[0].label, 'right ICA / proximal / PSV (cm/s)');
  assert.equal(result.evidence[0].source, 'TEST-series-2-frame-5 | synthetic CSV record 2');
  assert.equal(result.evidence[2].state, 'not_assessed');
  assert.equal(result.evidence[2].value, '');
  const draft = core.draft(source('neck_doppler'));
  assert.match(draft, /82\.00 cm\/s/);
  assert.match(draft, /left ICA \/ proximal \/ PSV \(cm\/s\): Not assessed/);
  assert.match(draft, /Plaque \/ qualitative vessel findings: Not recorded/);
  assert.match(draft, /Not supplied. Requires clinician interpretation/);
});

test('NCS transfer distinguishes absent response, not tested and measured amplitude', () => {
  const result = importer.preview(example('ncv_emg'), caseId, 'ncv_emg');
  assert.equal(result.evidence[1].value, '8.20 mV');
  assert.equal(result.evidence[2].state, 'observed');
  assert.equal(result.evidence[2].value, 'Response absent; no numeric amplitude supplied.');
  assert.equal(result.evidence[3].state, 'not_assessed');
  assert.match(core.draft(source('ncv_emg')), /Technique \/ temperature \/ distances: Not recorded/);
});

test('mismatched cases/exams, mixed records, unsupported headers and duplicate measurements fail', () => {
  const csv = example('neck_doppler');
  code(() => importer.preview(csv, 'TEST-other', 'neck_doppler'), 'CASE_OR_EXAM_MISMATCH');
  code(() => importer.preview(csv, caseId, 'ncv_emg'), 'CASE_OR_EXAM_MISMATCH');
  code(() => importer.preview(csv.replace('case_id', 'patient_id'), caseId, 'neck_doppler'), 'UNSUPPORTED_CSV_HEADER');
  const lines = csv.split('\n');
  code(() => importer.preview(csv + '\n' + lines[1], caseId, 'neck_doppler'), 'DUPLICATE_MEASUREMENT');
  lines[3] = lines[3].replace(caseId, 'TEST-other');
  code(() => importer.preview(lines.join('\n'), caseId, 'neck_doppler'), 'CASE_OR_EXAM_MISMATCH');
  code(() => importer.preview(csv.replace('left,ICA', 'left,ECA').replace('TEST-series-3', 'real-source'), caseId, 'neck_doppler'), 'TEST_SOURCE_REQUIRED');
  code(() => importer.preview(csv, 'patient-1', 'neck_doppler'), 'TEST_CASE_REQUIRED');
  code(() => importer.preview(csv, caseId, 'emg'), 'UNSUPPORTED_IMPORT_EXAM');
});

test('unsupported units, sites, metrics and impossible state/value combinations fail explicitly', () => {
  const csv = example('neck_doppler');
  code(() => importer.preview(csv.replace('82.00,cm/s', '82.00,m/s'), caseId, 'neck_doppler'), 'UNSUPPORTED_UNIT');
  code(() => importer.preview(csv.replace('right,ICA', 'bilateral,ICA'), caseId, 'neck_doppler'), 'UNSUPPORTED_SITE');
  code(() => importer.preview(csv.replace(',PSV,82.00', ',stenosis,82.00'), caseId, 'neck_doppler'), 'UNSUPPORTED_METRIC');
  for (const value of ['NaN', 'Infinity', '-2', '1e2', '1,000', '82 cm/s', '']) {
    const replaced = csv.replace('82.00', value.includes(',') ? '"' + value + '"' : value);
    code(() => importer.preview(replaced, caseId, 'neck_doppler'), 'INVALID_NUMERIC_VALUE');
  }
  code(() => importer.preview(csv.replace(',,cm/s,not_tested', ',0,cm/s,not_tested'), caseId, 'neck_doppler'), 'UNMEASURED_VALUE');
  code(() => importer.preview(csv.replace('not_tested', 'absent'), caseId, 'neck_doppler'), 'UNSUPPORTED_ABSENT_RESPONSE');
  code(() => importer.preview(csv.replace('PSV,82.00,cm/s', 'IMT,0.80,mm'), caseId, 'neck_doppler'), 'UNSUPPORTED_METRIC_SITE');
  code(() => importer.preview(example('ncv_emg').replace('8.20,mV', '8.20,uV'), caseId, 'ncv_emg'), 'UNSUPPORTED_UNIT');
  code(() => importer.preview(example('ncv_emg').replace('SNAP,,uV', 'CMAP,,mV'), caseId, 'ncv_emg'), 'UNSUPPORTED_METRIC_SITE');
});

test('CSV supports quoted fields and CRLF while rejecting broken quoting and incomplete rows', () => {
  const csv = example('neck_doppler');
  const quoted = csv.split('\n').map(line => line.split(',').map(cell => '"' + cell + '"').join(',')).join('\r\n') + '\r\n';
  assert.deepEqual(importer.preview(quoted, caseId, 'neck_doppler'), importer.preview(csv, caseId, 'neck_doppler'));
  code(() => importer.preview(csv + '"', caseId, 'neck_doppler'), 'MALFORMED_CSV');
  code(() => importer.preview(csv.replace('82.00', '"82.00'), caseId, 'neck_doppler'), 'MALFORMED_CSV');
  code(() => importer.preview(csv.replace(',TEST-series-3', ''), caseId, 'neck_doppler'), 'INVALID_COLUMN_COUNT');
  code(() => importer.preview(csv + '\n\n', caseId, 'neck_doppler'), 'INVALID_COLUMN_COUNT');
  code(() => importer.preview('x'.repeat(50001), caseId, 'neck_doppler'), 'INVALID_CSV');
});

test('import size limit leaves room for required technique and limitation reminders', () => {
  const header = example('ncv_emg').split('\n')[0];
  const rows = Array.from({ length: 58 }, (_, i) => caseId + ',ncv_emg,right,median,segment' + i + ',CMAP,8.20,mV,measured,TEST-table');
  const result = importer.preview([header, ...rows.slice(0, 57)].join('\n'), caseId, 'ncv_emg');
  assert.equal(result.evidence.length, 60);
  core.validate({ caseId, sourceId: 'TEST-size', examType: 'ncv_emg', revision: 1, evidence: result.evidence, impression: '' });
  code(() => importer.preview([header, ...rows].join('\n'), caseId, 'ncv_emg'), 'TOO_MANY_MEASUREMENTS');
});
