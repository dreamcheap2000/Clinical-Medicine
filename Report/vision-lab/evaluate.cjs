'use strict';
const fs = require('node:fs');
const crypto = require('node:crypto');
const region = require('./region-data.js');

function fail(code) { const error = new Error(code); error.code = code; throw error; }
function exact(value, keys) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).length !== keys.length ||
      keys.some(key => !Object.prototype.hasOwnProperty.call(value, key))) fail('INVALID_EVALUATION_SHAPE');
}
function identifier(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/.test(value)) fail('OPAQUE_EVALUATION_ID_REQUIRED');
}
function label(item) { return [item.kind, item.side, item.vessel, item.segment].join(':'); }
function regions(items, dimensions, predictions) {
  if (!Array.isArray(items) || items.length > 100) fail('EVALUATION_REGION_LIMIT');
  const ids = new Set();
  return items.map(item => {
    exact(item, ['id', 'kind', 'side', 'vessel', 'segment', 'box', ...(predictions ? ['score'] : [])]);
    identifier(item.id);
    if (ids.has(item.id)) fail('DUPLICATE_EVALUATION_REGION');
    ids.add(item.id);
    if (!region.kinds.includes(item.kind) || !region.sides.includes(item.side) ||
        !region.vessels.includes(item.vessel) || !region.segments.includes(item.segment)) fail('INVALID_EVALUATION_LABEL');
    if (!predictions && (item.side === 'unknown' || item.vessel === 'UNKNOWN')) fail('REFERENCE_IDENTITY_REQUIRED');
    if (predictions && (!Number.isFinite(item.score) || item.score < 0 || item.score > 1)) fail('EVALUATION_SCORE_REQUIRED');
    return { ...item, box: region.validateBox(item.box, dimensions, true) };
  });
}
function validate(input) {
  exact(input, ['format', 'model', 'developmentGroups', 'images']);
  if (input.format !== 'PHCEP_REGION_EVALUATION_V1') fail('INVALID_EVALUATION_FORMAT');
  exact(input.model, ['id', 'version', 'preprocessingVersion']);
  Object.values(input.model).forEach(identifier);
  if (!Array.isArray(input.developmentGroups) || input.developmentGroups.length > 100000) fail('INVALID_DEVELOPMENT_GROUPS');
  input.developmentGroups.forEach(identifier);
  const development = new Set(input.developmentGroups);
  if (development.size !== input.developmentGroups.length) fail('DUPLICATE_DEVELOPMENT_GROUP');
  if (!Array.isArray(input.images) || !input.images.length || input.images.length > 10000) fail('EVALUATION_IMAGE_LIMIT');
  const ids = new Set();
  const images = input.images.map(image => {
    exact(image, ['imageId', 'groupId', 'dimensions', 'referenceReviewed', 'inferenceStatus', 'reference', 'predictions']);
    identifier(image.imageId);
    identifier(image.groupId);
    if (ids.has(image.imageId)) fail('DUPLICATE_EVALUATION_IMAGE');
    ids.add(image.imageId);
    if (development.has(image.groupId)) fail('DEVELOPMENT_EVALUATION_GROUP_OVERLAP');
    if (image.referenceReviewed !== true) fail('ADJUDICATED_REFERENCE_REQUIRED');
    if (!['success', 'failed', 'unsupported'].includes(image.inferenceStatus)) fail('INVALID_INFERENCE_STATUS');
    const dimensions = region.validateDimensions(image.dimensions);
    const reference = regions(image.reference, dimensions, false);
    const predictions = regions(image.predictions, dimensions, true);
    if (image.inferenceStatus !== 'success' && predictions.length) fail('FAILED_INFERENCE_HAS_PREDICTIONS');
    return { ...image, dimensions, reference, predictions };
  });
  return { ...input, model: { ...input.model }, images };
}
function intersectionOverUnion(a, b) {
  const overlap = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) *
    Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  return overlap / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - overlap);
}
function compareIds(a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; }
function match(predictions, reference, threshold, classAware) {
  const remaining = new Set(reference);
  const matches = [];
  const unmatched = [];
  for (const prediction of predictions) {
    let best = null;
    let bestOverlap = -1;
    for (const target of remaining) {
      if (classAware && label(prediction) !== label(target)) continue;
      const overlap = intersectionOverUnion(prediction.box, target.box);
      if (overlap >= threshold && overlap > bestOverlap) { best = target; bestOverlap = overlap; }
    }
    if (best) { remaining.delete(best); matches.push({ prediction, target: best }); }
    else unmatched.push(prediction);
  }
  return { matches, unmatched, missed: [...remaining] };
}
function counts() { return { truePositives: 0, falsePositives: 0, falseNegatives: 0 }; }
function metrics(value) {
  const { truePositives: tp, falsePositives: fp, falseNegatives: fn } = value;
  return { ...value, precision: tp + fp ? tp / (tp + fp) : null,
    recall: tp + fn ? tp / (tp + fn) : null, f1: 2 * tp + fp + fn ? 2 * tp / (2 * tp + fp + fn) : null };
}
function evaluate(input, options) {
  exact(options, ['iouThreshold', 'minScore']);
  if (!Number.isFinite(options.iouThreshold) || options.iouThreshold <= 0 || options.iouThreshold > 1 ||
      !Number.isFinite(options.minScore) || options.minScore < 0 || options.minScore > 1) fail('EXPLICIT_EVALUATION_THRESHOLDS_REQUIRED');
  const dataset = validate(input);
  const total = counts();
  const perKind = Object.fromEntries(region.kinds.map(kind => [kind, counts()]));
  const perLabel = new Map();
  const confusion = new Map();
  const statusCounts = { success: 0, failed: 0, unsupported: 0 };
  let filteredPredictions = 0;
  let labelErrors = 0;
  let localizedComparisons = 0;
  function add(item, metric) {
    const key = label(item);
    if (!perLabel.has(key)) perLabel.set(key, counts());
    total[metric]++;
    perKind[item.kind][metric]++;
    perLabel.get(key)[metric]++;
  }
  for (const image of dataset.images) {
    statusCounts[image.inferenceStatus]++;
    const predictions = image.predictions.filter(item => item.score >= options.minScore)
      .sort((a, b) => b.score - a.score || compareIds(a, b));
    const reference = [...image.reference].sort(compareIds);
    filteredPredictions += image.predictions.length - predictions.length;
    const scored = match(predictions, reference, options.iouThreshold, true);
    for (const pair of scored.matches) add(pair.target, 'truePositives');
    for (const item of scored.unmatched) add(item, 'falsePositives');
    for (const item of scored.missed) add(item, 'falseNegatives');
    // Geometry-only matching is a separate diagnostic, not a second detection score.
    for (const pair of match(predictions, reference, options.iouThreshold, false).matches) {
      const expected = label(pair.target);
      const predicted = label(pair.prediction);
      const key = expected + '>' + predicted;
      if (!confusion.has(key)) confusion.set(key, { expected, predicted, count: 0 });
      confusion.get(key).count++;
      localizedComparisons++;
      if (expected !== predicted) labelErrors++;
    }
  }
  return {
    format: 'PHCEP_REGION_EVALUATION_REPORT_V1',
    purpose: 'Offline supplied-prediction evaluation; not model inference or a clinical-release decision.',
    model: dataset.model,
    thresholds: { ...options },
    matching: 'Per-image, score-descending greedy one-to-one highest-IoU match; exact kind/side/vessel/segment for detection.',
    images: dataset.images.length,
    evaluationGroups: new Set(dataset.images.map(image => image.groupId)).size,
    cohortCheck: dataset.developmentGroups.length ? 'no_declared_group_overlap' : 'development_groups_not_declared',
    provenanceWarning: 'Cohorts, reference review, model versions and inference status are declared inputs, not independently verified.',
    inferenceStatusCounts: statusCounts,
    filteredPredictions,
    overall: metrics(total),
    perKind: Object.fromEntries(Object.entries(perKind).map(([key, value]) => [key, metrics(value)])),
    perLabel: [...perLabel.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, value]) => ({ label: key, ...metrics(value) })),
    localizedLabelComparisons: localizedComparisons,
    localizedLabelErrors: labelErrors,
    localizedLabelConfusion: [...confusion.entries()].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([, value]) => value)
  };
}
function run(args) {
  const flags = {};
  const allowed = ['--input', '--output', '--iou', '--min-score'];
  for (let i = 0; i < args.length; i += 2) {
    if (!allowed.includes(args[i]) || flags[args[i]] !== undefined || !args[i + 1] ||
        args[i + 1].startsWith('--')) fail('EVALUATION_CLI_USAGE');
    flags[args[i]] = args[i + 1];
  }
  if (Object.keys(flags).length !== allowed.length) fail('EVALUATION_CLI_USAGE');
  for (const key of ['--iou', '--min-score']) {
    if (!/^(0(?:\.\d+)?|1(?:\.0+)?)$/.test(flags[key])) fail('EXPLICIT_EVALUATION_THRESHOLDS_REQUIRED');
  }
  const stat = fs.statSync(flags['--input']);
  if (!stat.isFile() || stat.size > 32 * 1024 * 1024) fail('EVALUATION_FILE_LIMIT');
  const raw = fs.readFileSync(flags['--input']);
  if (raw.length > 32 * 1024 * 1024) fail('EVALUATION_FILE_LIMIT');
  let input;
  try { input = JSON.parse(raw.toString('utf8')); }
  catch { fail('INVALID_EVALUATION_JSON'); }
  const result = evaluate(input, { iouThreshold: Number(flags['--iou']), minScore: Number(flags['--min-score']) });
  result.inputSha256 = crypto.createHash('sha256').update(raw).digest('hex');
  fs.writeFileSync(flags['--output'], JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  process.stdout.write('Evaluation report written. This is not a clinical-release decision.\n');
}
if (require.main === module) {
  try { run(process.argv.slice(2)); }
  catch (error) {
    process.stderr.write('Evaluation failed: ' + (error.code || 'EVALUATION_FAILED') + '\n');
    if (error.code === 'EVALUATION_CLI_USAGE') {
      process.stderr.write('Usage: node evaluate.cjs --input <file> --output <new-file> --iou <0..1, nonzero> --min-score <0..1>\n');
    }
    process.exitCode = 1;
  }
}
module.exports = Object.freeze({ evaluate });
