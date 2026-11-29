const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { evaluate } = require('./evaluate.cjs');
const fixture = require('./evaluation-example.json');
const options = { iouThreshold: 0.5, minScore: 0.5 };
const dataset = () => structuredClone(fixture);
const code = (fn, expected) => assert.throws(fn, error => error.code === expected);

test('wrong vessel identity and false plaque are errors, not successful localization', () => {
  const input = dataset();
  const before = JSON.stringify(input);
  const result = evaluate(input, options);
  assert.deepEqual(result.overall, { truePositives: 1, falsePositives: 2, falseNegatives: 1,
    precision: 1 / 3, recall: 0.5, f1: 0.4 });
  assert.equal(result.localizedLabelErrors, 1);
  assert.deepEqual(result.localizedLabelConfusion.find(item => item.expected !== item.predicted),
    { expected: 'vessel:right:CCA:unspecified', predicted: 'vessel:right:ICA:unspecified', count: 1 });
  assert.equal(result.perKind.plaque.falsePositives, 1);
  assert.equal(JSON.stringify(input), before);
  assert.ok(!JSON.stringify(result).includes('TEST-positive'));
});
test('one-to-one confidence-ordered matching counts duplicates and uses inclusive thresholds', () => {
  const input = dataset();
  input.images = [input.images[0]];
  input.images[0].reference = [input.images[0].reference[1]];
  const candidate = input.images[0].predictions[1];
  input.images[0].predictions = [
    { ...candidate, id: 'TEST-low', score: 0.5 },
    { ...candidate, id: 'TEST-high', score: 0.9 },
    { ...candidate, id: 'TEST-filtered', score: 0.49 }
  ];
  const result = evaluate(input, { iouThreshold: 1, minScore: 0.5 });
  assert.equal(result.overall.truePositives, 1);
  assert.equal(result.overall.falsePositives, 1);
  assert.equal(result.filteredPredictions, 1);
  input.images[0].reference[0].box = { x0: 0, y0: 0, x1: 10, y1: 10 };
  input.images[0].predictions = [{ ...candidate, box: { x0: 0, y0: 0, x1: 20, y1: 10 } }];
  assert.equal(evaluate(input, options).overall.truePositives, 1);
  assert.equal(evaluate(input, { ...options, iouThreshold: 0.50001 }).overall.truePositives, 0);
});
test('failed/unsupported inference retains missed references and empty metrics are not perfect scores', () => {
  const input = dataset();
  input.images[0].inferenceStatus = 'failed';
  input.images[0].predictions = [];
  input.images[1].inferenceStatus = 'unsupported';
  input.images[1].predictions = [];
  const result = evaluate(input, options);
  assert.equal(result.overall.falseNegatives, 2);
  assert.equal(result.overall.precision, null);
  assert.equal(result.overall.recall, 0);
  assert.deepEqual(result.inferenceStatusCounts, { success: 0, failed: 1, unsupported: 1 });
  input.images = [input.images[1]];
  assert.deepEqual(evaluate(input, options).overall,
    { truePositives: 0, falsePositives: 0, falseNegatives: 0, precision: null, recall: null, f1: null });
});
test('matching order is confidence-first with stable reference ties, not input order', () => {
  const input = dataset();
  input.images = [input.images[0]];
  const target = input.images[0].reference[1];
  const prediction = input.images[0].predictions[1];
  input.images[0].reference = [
    { ...target, id: 'TEST-b', box: { x0: 10, y0: 0, x1: 20, y1: 10 } },
    { ...target, id: 'TEST-a', box: { x0: 0, y0: 0, x1: 10, y1: 10 } }
  ];
  input.images[0].predictions = [
    { ...prediction, id: 'TEST-small', score: 0.5, box: { x0: 0, y0: 0, x1: 10, y1: 10 } },
    { ...prediction, id: 'TEST-large', score: 0.9, box: { x0: 0, y0: 0, x1: 20, y1: 10 } }
  ];
  const greedy = evaluate(input, options);
  assert.equal(greedy.overall.truePositives, 1);
  assert.equal(greedy.overall.falsePositives, 1);
  assert.equal(greedy.overall.falseNegatives, 1);
  input.images[0].predictions[0].score = 0.9;
  input.images[0].predictions[1].score = 0.5;
  assert.equal(evaluate(input, options).overall.truePositives, 2);
});
test('boxes preserve fractional coordinates and matching never crosses image boundaries', () => {
  const input = dataset();
  input.images = [input.images[0]];
  const target = input.images[0].reference[1];
  const prediction = input.images[0].predictions[1];
  input.images[0].reference = [{ ...target, box: { x0: 0.25, y0: 0.25, x1: 10.25, y1: 10.25 } }];
  input.images[0].predictions = [{ ...prediction, box: { x0: 0.25, y0: 0.25, x1: 20.25, y1: 10.25 } }];
  assert.equal(evaluate(input, options).overall.truePositives, 1);
  assert.equal(evaluate(input, { ...options, iouThreshold: 0.50001 }).overall.truePositives, 0);
  const second = structuredClone(input.images[0]);
  second.imageId = 'TEST-other-image';
  second.reference = [];
  input.images[0].predictions = [];
  input.images.push(second);
  const separate = evaluate(input, options);
  assert.equal(separate.overall.truePositives, 0);
  assert.equal(separate.overall.falsePositives, 1);
  assert.equal(separate.overall.falseNegatives, 1);
});
test('declared patient-group leakage, duplicate sources and unreviewed references fail', () => {
  const input = dataset();
  input.developmentGroups.push(input.images[0].groupId);
  code(() => evaluate(input, options), 'DEVELOPMENT_EVALUATION_GROUP_OVERLAP');
  const duplicate = dataset();
  duplicate.images.push(structuredClone(duplicate.images[0]));
  code(() => evaluate(duplicate, options), 'DUPLICATE_EVALUATION_IMAGE');
  const unreviewed = dataset();
  unreviewed.images[0].referenceReviewed = false;
  code(() => evaluate(unreviewed, options), 'ADJUDICATED_REFERENCE_REQUIRED');
  const undeclared = dataset();
  undeclared.developmentGroups = [];
  assert.equal(evaluate(undeclared, options).cohortCheck, 'development_groups_not_declared');
});
test('malformed geometry, scores, reference identities and unsupported fields fail explicitly', () => {
  const input = dataset();
  input.images[0].predictions[0].box.x1 = 801;
  code(() => evaluate(input, options), 'INVALID_REGION_BOX');
  const score = dataset();
  score.images[0].predictions[0].score = null;
  code(() => evaluate(score, options), 'EVALUATION_SCORE_REQUIRED');
  const unknown = dataset();
  unknown.images[0].reference[0].vessel = 'UNKNOWN';
  code(() => evaluate(unknown, options), 'REFERENCE_IDENTITY_REQUIRED');
  const failed = dataset();
  failed.images[0].inferenceStatus = 'failed';
  code(() => evaluate(failed, options), 'FAILED_INFERENCE_HAS_PREDICTIONS');
  code(() => evaluate({ ...dataset(), patientName: 'TEST-only' }, options), 'INVALID_EVALUATION_SHAPE');
  for (const invalid of [{}, { ...options, iouThreshold: 0 }, { ...options, minScore: NaN }]) {
    assert.throws(() => evaluate(dataset(), invalid));
  }
});
test('CLI writes reproducible metrics, refuses overwrite and leaves no report for invalid JSON', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'phcep-region-evaluation-'));
  const input = path.join(directory, 'input.json');
  const output = path.join(directory, 'output.json');
  const command = [path.join(__dirname, 'evaluate.cjs'), '--input', input, '--output', output,
    '--iou', '0.5', '--min-score', '0.5'];
  try {
    fs.writeFileSync(input, JSON.stringify(fixture));
    const first = spawnSync(process.execPath, command, { encoding: 'utf8' });
    assert.equal(first.status, 0, first.stderr);
    const saved = fs.readFileSync(output, 'utf8');
    const result = JSON.parse(saved);
    assert.deepEqual(result.overall, { truePositives: 1, falsePositives: 2, falseNegatives: 1,
      precision: 1 / 3, recall: 0.5, f1: 0.4 });
    assert.equal(result.inputSha256, crypto.createHash('sha256').update(fs.readFileSync(input)).digest('hex'));
    assert.equal(spawnSync(process.execPath, command, { encoding: 'utf8' }).status, 1);
    assert.equal(fs.readFileSync(output, 'utf8'), saved);
    fs.unlinkSync(output);
    fs.writeFileSync(input, '{"secret":"TEST-invalid', 'utf8');
    const invalid = spawnSync(process.execPath, command, { encoding: 'utf8' });
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /INVALID_EVALUATION_JSON/);
    assert.ok(!invalid.stderr.includes('secret'));
    assert.equal(fs.existsSync(output), false);
    const missing = spawnSync(process.execPath, command.slice(0, -2), { encoding: 'utf8' });
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /EVALUATION_CLI_USAGE/);
  } finally {
    if (fs.existsSync(output)) fs.unlinkSync(output);
    fs.unlinkSync(input);
    fs.rmdirSync(directory);
  }
});
