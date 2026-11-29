# Hospital ultrasound AI: IT and clinical-team handoff

## Purpose and current boundary

Use this checklist to turn the selected hospital-server pathway into an
implementable, locally evaluated vessel/plaque workflow. Server runtime,
trained model artifacts and labeled-data availability have not yet been
established. A server approval is not a model validation or clinical-use approval.

**The current reporting/vision lab remains synthetic-only.** Its vessel/plaque
proposals are fabricated. It has no real-image upload, ultrasound detector,
authenticated clinical review, PACS connection or HIS write-back. Do not load
patient images into it or enable real cases merely by removing `TEST-` checks.

Complete technical details inside an approved hospital workspace. Do not put
patient information, credentials, internal access details or protected images
in GitHub issues, this repository or an external AI chat.

## 1. Who needs to participate

| Owner | Required contribution |
| --- | --- |
| Ultrasound clinical lead | Define target findings, supported examinations, annotation rules, error consequences and required human review. |
| Hospital IT / infrastructure | Identify an approved server, supported runtime, hardware, network boundaries and operational support. |
| PACS / imaging integration owner | Establish permitted image access, source identity, acquisition metadata and supported exports/interfaces. |
| AI / data science owner | Establish model availability, task coverage, licenses, preprocessing, training needs and reproducible evaluation. |
| Information security / privacy and applicable governance owners | Confirm the permitted data flow, access controls, retention, evaluation and clinical-release requirements. |
| Report / HIS owner | Define approved report format, signature/addendum handling and any later result-submission interface. |

Name a technical implementer and clinical approver. Their role assignments
must be authenticated in the eventual service; the prototype's self-entered
reviewer field is not an identity mechanism.

## 2. First meeting: fill these fields

| Item | Hospital-team answer |
| --- | --- |
| Initial use | Research/annotation assistance, silent evaluation, or supervised clinical pilot? |
| Initial scope | Carotid duplex still images first; specify views, devices, branches and excluded examinations. |
| Server owner and OS | |
| Approved execution method | Existing service, containers, or managed Python environment? |
| CPU / RAM / available disk | |
| GPU | Model, GPU memory, driver and supported runtime; explicitly state CPU-only if applicable. |
| Browser access | Approved intranet hosting, HTTPS and hospital identity integration. |
| Network policy | Confirm permitted routes and whether internet egress is blocked. |
| Data access | Approved location/interface and data-access owner; keep access details inside the hospital. |
| Model availability | Existing weights/API, training-only code, or no task-specific model yet? |
| Model tasks | Vessel identity/localization, plaque detection, segmentation, quality checks; list unsupported tasks. |
| Labels available | Vessel identities, laterality, view/segment, plaque masks/boxes, negative/limited cases? |
| Evaluation permission | Permitted data, intended use, reviewers, storage and retention. |
| Operational targets | Agree latency, capacity, timeout, downtime and support expectations. |
| Release approvers | Name the required clinical, technical and governance sign-offs. |

IT need not supply a GPU before a model is chosen. CPU feasibility, GPU memory
and latency depend on the actual model, input dimensions and workload; do not
purchase hardware from a generic model-size estimate alone.

## 3. Choose the model route from evidence, not a product name

### Route A: an existing approved ultrasound model or API

Obtain the following through approved hospital channels:

- Exact model architecture, artifact/version identifier and weights checksum,
  or a documented versioned inference API.
- Separate code, weights and data-use license/permission review.
- Supported image modalities/views, devices, vessel labels and plaque outputs.
- Required preprocessing: image selection, orientation, resize/crop,
  normalization, channels and coordinate mapping back to the source.
- Output schema: identities, boxes/masks, scores, uncertainty and failure states.
  Scores must not be treated as calibrated clinical probabilities by default.
- Known limitations, training-data scope and local/external evaluation evidence.
- Dependency/runtime inventory, trusted artifact origin and rollback artifact.

A generic segmentation API does not establish CCA/ICA/ECA identity or plaque
diagnosis. An API with no pinned version or reproducible preprocessing cannot
be treated as a frozen candidate for local evaluation.

### Route B: task-specific training is needed

Have ultrasound experts establish the labeling protocol first:

1. Define CCA/ICA/ECA/VA identity, laterality, view/segment and unknown states.
   Define plaque and artifact annotation rules; label quality/unsupported cases.
2. Include normal examinations and difficult scans, not plaque-only images.
   Cover calcification, acoustic shadowing, acquisition variation and limited
   examinations within the intended scope.
3. Create approved development and held-out cohorts, separating patients and
   related frames/clips across splits. Document branch/device/operator coverage.
4. Adjudicate disputed annotations. Reviewer corrections are candidate labels,
   not automatically ground truth.
5. Develop vessel identity/localization and plaque detection/segmentation as
   distinct tasks where appropriate. Preserve the unknown/unsupported outcome.
6. Freeze preprocessing, weights and thresholds for evaluation. Keep the
   held-out set out of training and daily feedback-driven tuning.

### Route C: only generic prompted segmentation is available

An approved local prompted model may assist **annotation**, with a clinician
selecting the target and checking every mask. It must be presented as an
experimental outline suggestion, not automatic vessel identification or plaque
detection. It can help create adjudicated labels for Route B; it does not
remove the need for those labels or local validation.

[MedSAM's official repository](https://github.com/bowang-lab/MedSAM) supplies
prompted medical segmentation code and checkpoint links. Its code repository
declares Apache-2.0; review the actual artifact terms separately. It is not,
by itself, a ready carotid identity/plaque classifier.

A [carotid plaque research pipeline](https://www.mdpi.com/2306-5354/13/2/190)
combines plaque-task classification and trained MedSAM segmentation. Study
results are not proof that usable, licensed weights or a locally suitable
deployment are available. Verify artifacts and task coverage directly.

## 4. Target hospital data flow

```text
Approved hospital image source
  -> authenticated case/study access and source-context verification
  -> frozen-version inference inside the approved hospital boundary
  -> image + proposed identities/regions + uncertainty + model/source version
  -> clinician accepts / rejects / corrects / adds missed findings
  -> versioned, source-linked structured findings
  -> editable draft + separate complete-report review
  -> authorized signature/result workflow, only when separately approved
```

The workstation needs an approved browser and intranet access, not Node,
Python, model weights, a browser-capture extension or workstation GPU software.
IT manages server dependencies and deployment. Hospital inference and report
review must not depend on a personal Google account or an external AI service.

The current static synthetic UI is not the clinical front end. A real
implementation needs authenticated users, scoped case access, protected image
retrieval, secure persistence and audit before it can handle real cases.

## 5. Minimum service and review requirements

- Enforce hospital identity and case/action authorization on the server, not
  only by hiding browser controls. Apply approved branch-sharing rules.
- Use approved HTTPS, secret management, storage protection and retention.
  Logs must avoid raw images, report bodies and unnecessary identifiers.
- Preserve the case/study/series/frame association, image content identity,
  model/preprocessing version and evidence revision through every request.
- Reject context mismatches and stale asynchronous responses. Source or
  proposal edits revoke affected review and downstream report approval.
- Map masks/boxes correctly to the source image. Physical measurements require
  verified acquisition calibration; pixel boxes do not provide plaque thickness
  or stenosis percentage.
- Keep unknown, technically limited, empty and failed predictions distinct.
  No predictions does not mean absent plaque or a normal examination.
- Expose inference errors and timeouts. Never replace a failed real inference
  with fabricated proposals, an old case's findings or an unmarked default.
- Require per-finding human review, reasons for corrections and a separate
  complete-report review. Clinician signing and addenda are distinct actions.
- Store original predictions, revisions, authenticated reviewer identity,
  reasons and timestamps in an approved audit mechanism. The downloadable
  synthetic archive is not tamper-resistant clinical audit.
- Block runtime downloads and external image/LLM calls unless explicitly
  approved. Stage reviewed dependencies and model artifacts through IT.
- Keep PACS retrieval and HIS submission disabled until their interfaces,
  permissions and end-to-end failure handling have been approved and tested.

## 6. Local evaluation before any clinical release

The clinical and AI owners must set acceptance criteria **before** inspecting
the locked evaluation results. Do not substitute arbitrary thresholds or a
single overall score for this decision.

| Area | Evaluate |
| --- | --- |
| Vessel identity | Per-class confusion, laterality, view/segment errors and unknown/unsupported behavior. |
| Plaque detection | Missed plaques, false findings and precision/recall at the agreed lesion/examination unit. Include negative cases and state the matching rule. |
| Segmentation | Overlap and boundary error against adjudicated masks, with failures and empty cases reported separately. |
| Measurements | Source calibration, coordinate transforms and comparison with the agreed reference method. Do not infer measurements from uncalibrated boxes. |
| Generalization | Device, branch, operator, image-quality and other agreed subgroup performance. |
| Workflow | Reviewer corrections, missed-candidate additions, review time, disagreement and downtime behavior. |
| Reports | Numeric/unit/laterality/negation preservation, omissions, unsupported claims and source linkage. |
| System safety | Access denials, cross-case/stale responses, timeout, unavailable model and rollback paths. |

Successful technical tests authorize neither clinical diagnosis nor autonomous
report submission. Obtain the applicable clinical, security/privacy,
operational and regulatory decisions for the intended use.

An [offline region evaluator](evaluate.cjs) is available for normalized model
outputs and reviewed reference boxes. See the
[scoring contract and synthetic example](README.md#offline-region-model-evaluator).
It measures per-image, exact-label region detection and a separate localized
label-confusion view, not segmentation-mask accuracy or clinical diagnostic
performance. Failed/unsupported images remain accounted for; undefined metrics
are not replaced with perfect scores.

IT must run real evaluations in protected storage, outside the repository and
static web root. The runner does not retrieve images, verify model artifacts,
prove cohort provenance or implement inference. The selected model's adapter,
approved data and the remaining evaluation/release requirements are still needed.

## 7. Day-by-day improvement without uncontrolled live learning

1. Retain original inference and clinician corrections in protected,
   versioned records.
2. Review error patterns and adjudicate potential training labels.
3. Evaluate wording/template changes separately from imaging-model changes.
   Wording improvements must not change measurements or diagnoses.
4. Train candidate updates offline using permitted development data.
5. Compare with the current version on the locked held-out set and agreed
   subgroups. Prevent patient-level leakage and report regressions.
6. Promote only approved versions, with a documented rollback path.

Do not retrain or promote the live model automatically after every case.
Correction counts alone are not accuracy measurements or proof of improvement.

## 8. What the implementation team needs back

Return a completed technical inventory, selected model route, permitted
evaluation-data description and named owners through approved channels.
Do not send credentials or patient data to the repository or external chat.

- If Route A is viable: implement and test an adapter against the real,
  documented versioned model output.
- If Route B is required: implement the approved labeling/data-validation and
  training/evaluation pipeline before promising automatic detection.
- If only Route C is viable: deliver a clearly labeled annotation-assistance
  experiment, not an automatic carotid detector.
- If these inputs are unavailable: keep the existing lab synthetic-only.

This handoff performs no installation, image transfer, model download, server
deployment or clinical activation.
