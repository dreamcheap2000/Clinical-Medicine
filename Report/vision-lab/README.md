# Synthetic pixel OCR lab

This is the first **actual image-processing** step in the reporting prototype.
Tesseract.js runs locally on raster pixels in a generated canvas image and
returns recognized text, recognition scores and bounding boxes. It does not
read values from the source strings or prefill an OCR result.

Only the included invented, high-contrast English duplex text image is supported.
There is no real-image upload, PACS capture, DICOM retrieval, anatomy/plaque
analysis, Doppler waveform interpretation or video analysis. OCR scores are
not calibrated probabilities of clinical correctness. Review all output.

The additional **vessel/plaque proposal-review panel** tests human review,
correction and feedback using an illustrative phantom and fabricated proposals.
It does not run vessel identification or plaque detection. Its inference button
is explicitly unavailable: no ultrasound-specific model is configured.

## Maintainer setup

On the development computer, from this directory:

```powershell
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run build
npm run preview
```

For maintainer-only local testing, `npm run preview` serves the built assets at
`http://127.0.0.1:8127`, bound to loopback only, without uploads or a patient API.
Stop it with Ctrl+C after testing. This is not a hospital deployment.

The generated `.build` folder contains the existing reporting sandbox, the
vision controls, local Tesseract worker/WASM files, English recognition data
and licenses. No CDN or cloud inference is used. Developer dependencies and
generated output are ignored by Git. Rebuild after changing the reporting UI.
Review dependency licensing, updates and security before any deployment.

Serve `.build` on an **approved static HTTP(S) test host**. Workers do not work
reliably from `file:` URLs; this variant requires a host. The healthcare
workstation needs only an approved modern Edge browser, not Node or an extension.
Do not publish this prototype as a clinical service or bypass hospital policies.

The base reporting sandbox remains dependency-free and can still open directly
as a local HTML file. Only this optional built OCR variant relaxes its CSP to
allow same-origin model/worker loading and WebAssembly; external origins remain
blocked. Model caching is disabled. Browser/extension/clipboard mechanisms are
outside these controls; no real data may be used.

## Try the synthetic pixel-to-report workflow

1. Select **Carotid duplex**, a `TEST-` case and confirm invented data.
2. Click **Generate synthetic image**. The displayed fixture is fictional text,
   not an ultrasound image or clinical acquisition.
3. Click **Run actual local OCR**. It loads only bundled same-origin assets and
   processes the raster image locally.
4. Compare raw detected text and each proposed measurement to the source image.
   Bounding boxes show the corresponding line location. Check each review box
   only after checking side, vessel, segment, number and unit.
5. Click **Prepare CSV from image-reviewed measurements**. This prepares the
   existing reporting import preview, not a report or database write.
6. Review the CSV preview, confirm replacement of findings/impression, then
   generate and review the draft as before.

Any unsupported or unrecognized line blocks automated transfer; a failed OCR
does not become normal or zero. Use explicit manual synthetic entry if needed.
Missing/corrupt model assets and initialization timeout are explicit failures.
After an initialization failure, reload the page before retrying; the engine
does not expose an initialized worker handle early enough for normal cleanup.
Context changes, edits or new source images revoke OCR review, and stale
in-flight results are discarded. Source-image IDs and bounding boxes transfer
with the measurement references, but images/history are not durably stored.
Generating a new image or starting a new OCR run also invalidates the reporting
draft and review. The source raster remains visible after measurement import
for comparison with the complete report.

## Offline region-model evaluator

The [evaluation runner](evaluate.cjs) evaluates **supplied** predictions against
reviewed reference boxes. It does not load a model, process ultrasound pixels,
train on feedback, sign reports or approve a clinical release. It is an offline
Node tool for an approved maintainer/evaluation machine, not a browser upload
feature. No new workstation installation is required for healthcare users.

Try the [invented evaluation fixture](evaluation-example.json) from this
directory on the development computer:

```powershell
node .\evaluate.cjs --input .\evaluation-example.json `
  --output "$env:TEMP\phcep-synthetic-evaluation-report.json" `
  --iou 0.5 --min-score 0.5
```

Choose a new output filename: the runner refuses to overwrite existing files.
The example's thresholds are **demonstration values, not clinical acceptance
criteria**. Both thresholds are mandatory; no threshold is silently selected.
This fixture deliberately includes a wrong ICA label and a false plaque:
expected totals are **1 true positive, 2 false positives, 1 false negative**,
precision `1/3`, recall `0.5` and F1 `0.4`. These are fabricated-fixture results,
not measured performance of an ultrasound model.

### Input and scoring contract

Use `PHCEP_REGION_EVALUATION_V1`, following the complete example:

- One declared model ID, model version and preprocessing version per manifest.
- `developmentGroups`: opaque patient-group keys used during training/tuning.
  A declared group shared with evaluation causes failure. An empty list is
  reported as undeclared, **not** proof that evaluation is leakage-free.
- Each image has an opaque unique `imageId`, a consistent opaque `groupId`,
  integer width/height up to 4096, `referenceReviewed: true`, inference status,
  reference regions and prediction regions. Maximum 10,000 images, 100 regions
  per list per image and a 32 MB input file.
- `inferenceStatus` is success, failed or unsupported. Failed/unsupported
  images must have no predictions and remain in the totals: their reviewed
  reference regions count as misses. No failures are silently excluded.
- Region fields are ID, kind (vessel/plaque), side, vessel, segment and pixel
  box (`x0,y0,x1,y1`). Boxes must have positive area inside source dimensions.
  Fractional evaluation coordinates are preserved without rounding; this
  does not change the synthetic review panel's integer-box contract.
- References must have known side/vessel. Predictions may use unknown identity,
  but this does not satisfy exact-label detection. All predictions require a
  finite score in `[0,1]`; scores are ranking inputs, not calibrated clinical
  probabilities.
- The current scope is region detection with full kind/side/vessel/segment
  labels. Use `unspecified` consistently when segment is not part of the task.
  A wrong identity is an unmatched prediction plus a missed reference, not a
  correct detection merely because its box overlaps.

Predictions at or above the explicit score threshold are processed in descending
score order. Each is matched to the highest-IoU unused reference with the exact
label, if overlap is at or above the explicit IoU threshold. Ties use lexical
region-ID order. This is a documented greedy convention, not maximum-cardinality
matching, AP/mAP, segmentation Dice or diagnosis-level sensitivity.

A separate geometry-only one-to-one pass reports localized label confusion.
It can differ from class-aware detection matching and is a diagnostic view,
not a second accuracy score. Predictions/references never match across images.
Totals and per-kind/per-label precision, recall and F1 are pooled region counts;
undefined denominators produce `null`, never a fabricated perfect score.
Failure/unsupported counts and below-threshold predictions are reported.

### Data and validity boundaries

No image bytes, names, report text or credentials are part of this schema.
Opaque IDs and `referenceReviewed` do not enforce de-identification, prove
expert adjudication or authenticate the source. Model/cohort/inference
provenance is declared, not independently verified. The CLI adds a SHA-256
fingerprint of the exact input file for reproducibility.

Only use approved data on an approved evaluation machine. Keep real evaluation
manifests and reports in protected storage **outside the repository and web
root**; never send them to external chat/services. The tool has no network calls
and returns aggregate results without image/group IDs. It rejects malformed
input before creating a report and reports errors explicitly without logging
raw JSON content.

Clinical owners still need representative cohorts, patient-level provenance,
subgroup/quality evaluation, examination-level analysis, adjudicated masks
where appropriate, uncertainty/statistical analysis and the release decisions
in the [hospital handoff](HOSPITAL_SERVER_HANDOFF.md). This runner is one
evaluation component, not that complete validation process.

## What the next vision stages require

- Approved image access, correct patient/order/accession matching, source
  integrity and retention, with controlled audit and clinician review.
- Diverse annotated fixtures and later appropriately approved clinical
  evaluation: fonts, compression, brightness, rotations, units, laterality,
  decimal points, partial crops and failure cases.
- Device-supported structured measurement export before OCR where available.
- Separate modality-specific models/validation for vessel identification,
  plaque segmentation, temporal ultrasound analysis and waveforms. This OCR
  engine does not implement or validate those clinical capabilities.
- No automated diagnosis, signature, treatment or HIS submission.

## Human-in-the-loop vessel/plaque workflow now available

1. Select Carotid duplex, confirm invented data and load the **invented
   region-review fixture**, then validate its proposal JSON.
2. Compare the original and revised boxes with the source phantom. The fixture
   deliberately proposes ICA where its annotation says CCA. Correct the vessel
   identity; do not trust an original proposal just because it appears in a box.
3. For each candidate choose accepted, rejected, corrected or uncertain. Adjust
   kind, side, vessel, segment and pixel bounds as needed. Add a reason and check
   its review checkbox. A changed label/box cannot be accepted unchanged: choose
   corrected. Unknown identities cannot be accepted as confirmed anatomy.
4. Add a manually identified missed candidate if needed, then review it. Its
   feedback is marked as a manual addition, not a model-generated prediction.
5. Confirm the batch and apply the reviewed findings. Previous region-review
   findings are replaced, while other measurements/qualitative findings remain.
   Rejections and empty predictions do not generate normal/absent-plaque claims;
   uncertain findings remain limited.
6. Generate the report. Edit wording if useful, recheck the complete text,
   record the correction reason and download the synthetic review history.
7. Restore the history JSON next day to continue review/evaluation. It preserves
   original proposals, corrected labels/boxes, source/model versions, reviewer
   decisions and original/revised report wording. It does not restore images,
   authenticate reviewers, train a model or automatically reuse prior diagnoses.

Boxes locate review regions in pixels. They are not segmentation masks or
physical measurements; do not derive plaque thickness, stenosis percentages or
vessel identity from their size. This archive is not tamper-resistant clinical
audit. Its contents can be altered and can include anything typed by a user;
use synthetic data only.

## Enabling actual vessel identification and plaque detection

For the hospital-server pathway, give IT and the ultrasound/data-science owners
the [server and model readiness handoff](HOSPITAL_SERVER_HANDOFF.md).
It includes the runtime/model/data inventory, model-route decision, security
requirements and pre-release evaluation checklist. It requires no workstation
installation and does not activate a detector.

That capability remains **unimplemented**, not hidden behind a functioning
clinical toggle. The next model work requires:

1. Define the clinical task and label ontology with vascular ultrasound experts:
   vessel identity (CCA/ICA/ECA/VA), laterality, view/segment, lumen/wall and
   plaque regions, technical quality and unknown/unsupported cases.
2. Obtain approved, representative training/evaluation images and access to
   source metadata. Include normal examinations, artifacts, calcification,
   acoustic shadowing and technically limited scans, not plaque-only images.
   Split by patient and evaluate across devices, operators and branches.
3. Develop/validate a vessel identity/localization model and a plaque
   detection/segmentation model. A generic contour extractor cannot assign
   vascular identity or distinguish plaque from artifact merely by producing
   a mask. Prompted segmentation can assist annotation, not replace labeling.
4. Run frozen-version inference on a hospital-approved host, returning source
   references, proposals, masks/boxes and uncertainty to the review panel.
   The current JSON contract is synthetic-only; a real service requires
   authenticated case access, verified context, protected storage and audit,
   not simply replacing `TEST-` identifiers with patient IDs.
5. Validate on held-out and appropriately approved external/local data before
   a clinical pilot. Measure class confusion, missed/false plaque findings,
   segmentation overlap/boundary error, unsupported-case behavior and reviewer
   burden. Calibrate any physical measurement against acquisition metadata.
6. Evaluate complete clinician-approved reports and failure/downtime paths,
   not just pixel metrics. Obtain the applicable clinical, security/privacy,
   operational and regulatory sign-offs before real-patient use.

Relevant evidence: [MedSAM](https://github.com/bowang-lab/MedSAM) is a prompted
medical segmentation tool; this does not establish a ready-to-use carotid
identity/plaque detector. A [carotid plaque research pipeline](https://www.mdpi.com/2306-5354/13/2/190)
combines plaque-task classification with trained MedSAM segmentation. Its
study-specific results do not establish suitability for this hospital's scans;
usable weights, licenses, task coverage and local performance still need review.

### Daily feedback, controlled releases

Collect accept/reject/correct/uncertain decisions, missed candidate additions and
report edits. Expert-adjudicate them before treating them as labels. Keep the
original inference and model/prompt/template versions; inspect systematic
side/identity/quality errors and feedback disagreement.

Do not self-train the live model after each case. Evaluate proposed model
updates on a locked held-out set, prevent patient-level leakage, check subgroup
performance and retain rollback. Separately review report wording/template
changes; a language improvement must not alter measurements or diagnoses.
The current feedback counts describe reviewer actions, **not** measured model
accuracy or evidence of improvement. No training or model promotion occurs here.

Unit tests exercise output validation/mapping, not OCR accuracy. Actual OCR
must also be run in a browser on pixels and its extracted values compared with
the invented reference. Passing this small fixture does not establish clinical
sensitivity, measurement accuracy or performance on PACS images.

Development validation performed: actual browser OCR recovered `82.00`, `21.50`
and `89.25 cm/s`, then recovered `73.25 cm/s` when only the raster pixels were
changed. Reviewed OCR-to-CSV-to-draft transfer, new-image/draft invalidation,
in-flight context changes, narrow layout and missing-model failure/recovery
were exercised. No external origin requests occurred during normal OCR.

Human-review unit tests additionally cover corrected identity/provenance,
explicit reasons/review, rejected and uncertain regions, empty proposals,
geometry and feedback conflict checks. They validate the review contract,
not a clinical detector.
Browser checks exercised identity correction/rejection, missed-candidate
addition, replacement without losing other measurements, report-edit review
invalidation, warning enforcement, generated archive payload/local file
restore, deduplication/conflicts and narrow layout. Browser download completion
could not be observed through the validation tool; the generated JSON payload
and native file-restore path were verified instead.
