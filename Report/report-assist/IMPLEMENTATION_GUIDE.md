# Evidence-first reporting: workstation guide and staged development

## Recommendation

Build an **evidence-first reporting cockpit**, not a chatbot that guesses an
entire examination from screenshots:

```text
Approved order / encounter + device / PACS evidence
        -> extracted candidate measurements / observations
        -> clinician confirms source, side, site, units and technical quality
        -> locked structured evidence revision
        -> deterministic report tables + optional AI language draft
        -> sentence-to-source review + clinician impression
        -> authorized signature / HIS result submission
        -> monitored corrections / addenda / audit
```

The goal is **enter once, reuse without retyping**, not remove the responsible
clinician. Keep factual measurements in structured fields; let AI help with
language, not silently supply missing measurements, normal findings or diagnoses.
Start with carotid duplex measurement transfer, then NCS tables. Expand to
ultrasound video, EMG, evoked potentials and psychological assessments only
through separately validated modality-specific work.

No single general-purpose AI can be assumed to interpret all these modalities
reliably. A fluent report is not evidence of accurate image or waveform analysis.

## What is implemented now

The optional [synthetic pixel OCR lab](../vision-lab/README.md) now builds a
separate hosted variant. It runs actual local Tesseract OCR on generated test
image pixels, displays bounding boxes and prepares reviewed measurement CSV.
It does not interpret ultrasound anatomy or disease. Its worker/model assets
load from the same origin, unlike the base sandbox's no-request design below.
It requires an approved static host; the base HTML still opens directly.

That variant also provides a synthetic vessel/plaque proposal-review panel:
accept/reject/correct/uncertain decisions, original/revised boxes and manually
added missed candidates. Proposals are fabricated, not model predictions.
Actual vessel identification/plaque detection is not configured. See the
[vision workflow and model activation roadmap](../vision-lab/README.md).

The [offline sandbox](index.html) provides:

- Seven starter layouts: carotid duplex, transcranial ultrasound, NCS, needle
  EMG, evoked potentials, blink reflex and neuropsychological / neuropsychiatric
  testing. These are development prompts, **not clinically validated templates**.
- An invented duplex example, additional finding rows, explicit assessment
  states, fictional source locators and an operator-entered impression.
- A reviewed normalized synthetic CSV importer for duplex and NCS. It validates
  test-case/exam matching, supported sites/metrics/units, numeric syntax,
  state/value consistency and duplicates before replacement. Decimal text is
  preserved, not rounded or converted.
- Automatic deterministic draft findings, preserving supplied wording and
  unknown / not-assessed states. No historical report borrowing or diagnosis.
- A synthetic AI prompt packet and response schema; manual JSON import only.
- Rejection of stale source IDs / revisions, unsupported citations and omitted
  observed / limited evidence; sentence-by-sentence review before using AI text.
- Source or AI-text changes invalidate review. All copied reports retain
  synthetic-draft warnings. Copying is neither signing nor submission.
- Draft wording can be edited after generation, with fresh complete-draft
  review and the synthetic warning retained. Original evidence/draft and revised
  wording can be recorded in a downloadable synthetic correction archive.
- Local restore of the tool's synthetic review-history JSON is supported;
  restoring feedback does not alter findings or train a model.
- No network requests, external libraries, cookies, localStorage, image uploads,
  image processing, voice capture or patient archive in this tool.

Citation validity does **not** prove that a sentence is true or that it actually
contains all the cited facts. The checks establish source linkage and coverage,
not semantic correctness. Every sentence needs comparison with its sources.
The tests intentionally show that a changed number can pass citation checks.

The tool does not enforce real-world privacy: a test ID cannot detect real
patient text, browser extensions may read a page, browsers may restore form
state, and copied text can remain in clipboard/history. Do not use real data.
Do not save a filled page or upload source code or credentials to an AI service.

## Workstation: try it without installing software

1. Use an approved modern Edge browser and an approved location for the files.
   Obtain the complete `Report/report-assist` folder from the maintainer.
   Keep `index.html`, `core.js`, `import.js`, `feedback.js`, `app.js` and `style.css` together.
2. Double-click `index.html`. No Node, Python, Tampermonkey, server, extension,
   OAuth client or API key is needed. If hospital policy blocks local scripts,
   ask IT to host the static files on an approved test site; do not bypass it.
3. Click **Load invented example**, then confirm all data is invented.
   Click **Generate grounded draft**. Notice that unspecified findings stay
   "not recorded" and that no stenosis diagnosis is inferred.
4. For your own invented example, choose an examination. In each relevant row,
   enter the finding, side/site/segment/unit and a fictional source locator.
   Choose `observed` only when you deliberately supply a finding; `limited`
   requires the limitation and source; `not_assessed` has no finding value.
   Manually entered free-text findings do not have numeric/unit/side validation.
   The CSV importer checks its specified format, not clinical plausibility.
5. Enter your own synthetic impression if desired. Generate and compare the
   complete draft with the evidence. Check the final-review checkbox and copy
   only to a scratch document, **never to a real chart**. If clipboard access
   fails, the tool displays an error; select the reviewed text and copy manually.
6. Optional AI experiment: click **Prepare synthetic AI packet**. Copy only
   this invented packet to a permitted test service. Ask it to follow the
   included schema, echo the exact `sourceId` / `sourceRevision`, cite finding
   IDs, preserve uncertainty and omit diagnostic inference.
7. Paste the returned plain JSON, without Markdown fences, into **AI response
   JSON**. Click **Check citations and review wording**. Compare every sentence
   with the displayed source, especially numbers, units, side, negation and
   technical limitations. Reject altered statements: correct the response
   outside the tool or use the deterministic draft instead.
8. Check each sentence only after verification, then click **Use sentence-reviewed
   AI draft** and perform the separate complete-draft review. Changing source
   findings, the examination or the AI response requires fresh review.
9. Click **Clear all inputs** when finished. This clears this page's current
   input state, not clipboard history, extensions, downloaded documents or the
   browser's restoration mechanisms. Do not leave test drafts in clinical systems.

### Improve report wording across days (synthetic test workflow)

1. Generate a draft and choose **Edit draft wording**. Edit phrasing while
   preserving the source facts and synthetic warning.
2. Recheck the complete draft. Supply a `TEST-` reviewer ID and a correction
   reason, then click **Record reviewed wording correction**.
3. Download the synthetic review history before clearing or closing the page.
   Restore that JSON file next day to continue accumulating test feedback.
4. Restoring history does not restore patient cases or silently supply previous
   findings. It is an evaluation record, not a source of new diagnoses.
5. Review correction patterns with the clinical/technical owners. Revise
   approved template/prompt versions separately from imaging models; test before
   releasing. Do not automatically train on every edited report or publish
   unreviewed daily model changes.

The archive keeps originals and revisions, with record IDs, timestamps,
source/model information where applicable and self-entered test reviewer IDs.
It is editable by anyone possessing the file, not secure clinical audit. Archive
limits are 100 events / 2 MB; identical event IDs merge once, conflicting
content with the same ID is rejected. Neither TEST IDs nor shape validation
can ensure that free-text content is non-identifying; invented data only.

Opening the sandbox does not alter the existing report archive or stroke/Sheet
tools. Existing applications have different storage and external dependencies;
do not assume this sandbox's boundaries apply to them.

## New: transfer a synthetic measurement table without retyping

1. Select **Carotid duplex** or **Nerve conduction studies** and use a `TEST-`
   case ID. Confirm invented data only.
2. Expand **Import a synthetic measurement table**.
3. Click **Prepare invented CSV for selected exam**, or paste CSV that follows
   the exact format below. This does not change existing findings.
4. Click **Validate and preview measurements**. Check every record against the
   invented source: test case, side, vessel/nerve, segment, metric, value, unit,
   assessment state and fictional source locator.
5. Check the replacement confirmation and click **Replace findings with reviewed
   measurements**. All previous findings, impression and draft are cleared;
   imported measurements plus unrecorded qualitative/technical reminder rows
   replace them. Original structured records remain visible until a source edit.
6. Add any invented qualitative findings or limitations, generate the draft and
   perform its final review. Measured zero, absent response, and not tested are
   distinct. The importer never derives stenosis or neuropathy diagnoses.

Editing the CSV or source context revokes import confirmation. An invalid
preview never changes the applied report. CSV edits alone do not invalidate a
draft based on already applied evidence; confirming a new replacement does.
Original-record display is in-memory provenance for testing, not durable audit.

### Normalized test CSV contract

This is **not** a generic parser for real device exports. A future vendor
adapter must map its supported fields into an approved schema and be tested
against its conformance/interface specifications. Do not paste real exports.

The exact ordered header is:

```csv
case_id,exam_type,side,structure,segment,metric,value,unit,state,source_ref
```

- Every record must have the selected test case and exam type. No mixed cases.
- `exam_type`: `neck_doppler` or `ncv_emg`; `side`: `right` or `left`.
- Duplex structures: `ICA`, `CCA`, `ECA`, `VA`. Metrics: `PSV`/`EDV` in `cm/s`,
  or `IMT` in `mm` for `CCA` only.
- NCS structures: `median`, `ulnar`, `radial`, `tibial`, `fibular`, `sural`,
  `superficial_fibular`. Metrics: `latency` in `ms`, `CMAP` in `mV`, `SNAP` in
  `uV`, `velocity` in `m/s`. Sural/superficial-fibular CMAP is unsupported.
- `segment`: an ASCII letter followed by letters/digits/underscores/hyphens,
  at most 50 characters, e.g. `proximal`, `wrist-APB`, `calf-ankle`. Preserve
  stimulation/recording context explicitly; labels are not clinically verified.
- `state`: `measured`, `not_tested`, or `absent`. `measured` requires a
  nonnegative plain decimal, up to 20 characters; its original formatting is
  retained. `not_tested` requires an empty value. `absent` is supported only
  for NCS CMAP/SNAP and requires an empty value, not a fabricated zero.
- `source_ref`: fictional `TEST-` reference followed by up to 100 ASCII
  letters/digits/underscores/periods/colons/hyphens.
- No whitespace normalization, unit conversion, inferred reference ranges,
  threshold interpretation or unsupported columns. Names/IDs have no columns.
- Duplicate side/structure/segment/metric rows are rejected. Repeated acquisition
  selection/aggregation is not supported; do not discard duplicates silently.
- Maximum 57 measurements and 50,000 characters; no blank records. A single
  final line ending is allowed. Quoted fields and CRLF are supported.

Formatting checks cannot establish authenticity, privacy, clinical correctness
or adequate technique. TEST-prefixed values can still contain real information.

## Staged development plan

Phases below are an implementation order, not a promised delivery date. Clinical
data use and deployment require the appropriate hospital approval at each gate.
No service, real-data connection or clinical deployment has been created here.

### Stage 0: owners, data flow and baseline

**Owners:** clinical service lead, reporting clinicians, PACS/device/HIS owners,
IT, security/privacy and quality/regulatory representatives.

- Define intended use, prohibited actions, clinical responsibility and the
  applicable regulatory pathway. Distinguish language drafting, measurement
  extraction and diagnostic image interpretation; these have different risks.
- Review the complete data flow, including images, waveform data, voice,
  clipboard, logs, backups, provider retention, model training terms and support.
  Personal account ownership or access to Gemini is not institutional approval.
- Confirm approved hosting, SSO, case permissions, storage, interfaces, endpoint
  restrictions, signing rights and downtime procedure.
- Collect synthetic workflow timings first. Later, only with approval, collect
  representative evaluation data and expert reference reports under the
  applicable privacy/research arrangements.
- Record the current median and 90th-percentile time to a clinician-approved
  report, correction rate, major omissions and case-mismatch incidents.

**Gate:** accountable owners and a documented approved scope. Until then,
continue with invented data only.

### Stage 1: evidence entry and deterministic drafting

**Implemented locally:** the sandbox described above.

**Next deliverables:** clinically approved templates and structured measurement
schemas; clinician-confirmed evidence, technical limitations and impression;
source-version conflict protection in a hospital service; no default "normal".

Keep numeric value, unit, side, site, segment, measurement method, quality and
source reference as separate fields in the production schema. The sandbox's
free-text rows are a prototype, not that schema. Normalize units only through
validated conversions while retaining the original value and unit.

### Stage 2: eliminate measurement retyping

**Implemented precursor:** normalized synthetic duplex/NCS CSV preview and
reviewed replacement. No device/vendor/PACS connector is installed.

**Preferred extraction order:**

1. Device/vendor-supported structured export, or appropriate DICOM SR /
   waveform data where actually supported.
2. Vendor-supported CSV/XML or structured result tables.
3. Reviewed PDF/table extraction.
4. OCR on approved selected images only when structured data is unavailable.
5. Separate, validated image/video/waveform inference, never a generic fallback.

Obtain each device's and PACS's conformance statement and interface specification.
Do not assume every neurophysiology device exports DICOM waveform data or every
ultrasound has the same SR template. The production importer must preserve
source identifiers and original values, and flag unsupported formats explicitly.
Never silently convert a failed extraction to "normal".

| Examination | First automation target | Verification that must remain explicit |
|---|---|---|
| Carotid duplex | Exported vessel-side PSV/EDV, other approved measurements and annotated source frames | Correct vessel, side, segment, method/units, plaque findings and quality; stenosis interpretation uses clinician-approved criteria, not an LLM guess |
| Transcranial ultrasound | Vessel-side measurements and source clips / frames | Window adequacy, identification, depth and technique; absent signal is not automatically absent flow |
| NCS | Device nerve-side-segment tables, latency/amplitude/velocity and late responses | Stimulation/recording sites, distances, temperatures, units, absent vs not tested; do not combine multiple nerves into a single undifferentiated finding |
| Needle EMG | Muscle-side findings and sampling record entered by the examiner | Selected muscles, spontaneous activity, MUAP/recruitment and sampling limits; waveform screenshots alone do not replace examiner assessment |
| Evoked potentials | Protocol, peak labels, latencies and reproducibility from supported exports | Stimulus/recording side, peak correspondence and applicable reference ranges |
| Blink reflex | Stimulus/recording side, R1 and ipsilateral/contralateral R2 responses | Correct side mapping, response reproducibility, technique and absent vs unrecorded |
| Neuropsychological / neuropsychiatric tests | Licensed instrument/version and correctly entered raw scores | Language, norm applicability, validity, context and clinician interpretation; do not reproduce protected test items, scoring keys or norms without rights |

Use a read-only importer with manual confirmation first. Patient/order/accession
and encounter matching belongs in the hospital service, not a screen-scraping
guess. Missing or conflicting identifiers block attachment to the chart.

### Stage 3: approved AI language drafting

Deploy a **server-side hospital AI gateway** after approval. Do not put provider
keys in browser JavaScript, Tampermonkey or a Sheet. Its responsibilities:

- Authenticate hospital users and authorize case access.
- Send the minimum confirmed evidence to the approved model; keep patient
  identifiers outside the language model unless specifically necessary/approved.
- Disable unnecessary tools, web grounding and broad retrieval. Treat text/OCR
  as untrusted data, not instructions. Isolate the model from signing/write-back.
- Version the model, prompt, schema, terminology and template; record the
  evidence revision and source IDs used to generate each candidate.
- Validate JSON shape, numeric/unit/laterality consistency and coverage using
  deterministic checks, then show candidate-to-source comparison and omissions.
  These checks complement, not replace, clinician verification.
- Explicitly surface timeout, rate limit, schema failure and unavailable service.
  Use a clearly labeled deterministic/manual path, never pretend AI succeeded.

**Model choice:** evaluate a hospital-approved language model on this reporting
task rather than selecting by general chatbot rank. Test a permitted Gemini
enterprise/API deployment against an approved self-hosted candidate if the
hospital can operate one. There is no verified "best model" for all seven exams.
Public OCR benchmarks do not establish ultrasound/video/EMG diagnostic validity.
Copilot credits are development tooling credits, not a production clinical AI
capacity, contract or deployment budget.

The exact Google product and contract matter. Consumer Gemini, AI Studio,
Gemini API and Google Cloud enterprise deployments must not be assumed to have
identical data handling. Google's documentation describes retention exceptions
and configuration requirements even for enterprise services. IT/privacy must
review the exact endpoint, region, contract and features before patient use.
Self-hosting also requires access controls, patching, monitoring and review;
being local alone does not make a deployment safe.

### Stage 4: reduce interaction to a few confirmations

The clinician's target workflow is:

1. Open the order in the hospital system; confirmed context loads automatically.
2. View the PACS/device examination and source-linked candidate measurements.
3. Accept/edit the evidence, including technical quality and unknowns.
4. Enter short findings or dictate through an approved transcription service.
5. Generate a draft and review highlighted wording/measurement discrepancies.
6. Supply/verify impression, sign in the authorized system, and receive confirmed
   submission status.

Use approved terminology shortcuts and personal layout preferences, but never
autofill unexamined structures as normal. Speech recognition must itself be
approved; browser speech APIs may use remote services. Ultrasound video
analysis and waveform interpretation need separate clinical validation and an
explicit review interface, not automatic expansion of the language task.

### Stage 5: HIS results and operational rollout

- Use the hospital-supported results interface. Depending on the vendor, this
  may be HL7 v2 results messaging, FHIR or a specific supported API.
- Where applicable, model discrete results with FHIR Observation and reports
  with DiagnosticReport, retaining source/provenance and appropriate imaging
  references. Agree hospital/TW Core profiles and versions before implementation.
- Preserve draft/preliminary/final/amended/corrected states, original versions,
  signatures, signing authority and addenda. Do not let AI overwrite a final
  report or sign on behalf of a clinician.
- Use transactional storage, idempotent submission and explicit acknowledgment.
  A browser timeout is an unknown result: query delivery status before retrying.
- Audit reads, changes, AI requests and failures under controlled retention;
  avoid leaking report text into general application logs.
- Pilot one modality with approved users. Monitor correction burden and
  clinically important errors; maintain manual reporting and rollback.

## Evaluation and release gates

Proposed **development acceptance criteria**, to be approved locally before any
clinical pilot (these are not regulatory certification or population guarantees):

| Check | Proposed gate on the agreed evaluation set |
|---|---|
| Context matching | All mismatches/ambiguous identity cases block attachment; zero wrong-patient report submissions |
| Structured transfer | Exact value/unit/side/site preservation for supported fixtures; unsupported formats fail explicitly |
| Unknowns/limitations | No blank/not-assessed field converted to normal; no dropped technical limitations |
| Language fidelity | Zero clinically material unsupported assertions accepted into final reports; separately record draft errors even when clinicians catch them |
| Review/state controls | Source changes invalidate drafts; no unauthorized signing, stale updates or duplicate result submissions in concurrency/retry tests |
| Workflow benefit | Suggested target: at least 30% reduction in median time-to-approved-report versus baseline without increased correction or safety burden; measure the 90th percentile too |
| Operations | Demonstrated model outage, network interruption, downtime reporting, backup restoration and rollback |

Include synthetic cases with wrong side, decimal errors, mV/uV differences,
missing technique, non-assessed structures, absent vs unrecorded responses,
ambiguous dictation, mixed-language terms, contradictory findings and
instruction-like OCR text. Later approved clinical evaluation needs a
representative set, expert review and a sample-size rationale; passing a small
synthetic set is not evidence of clinical sensitivity or safety.

## Developer validation and boundaries

From the repository root, developers can run:

```powershell
node --test Report\report-assist\core.test.cjs Report\report-assist\import.test.cjs
node --check Report\report-assist\app.js
```

Browser validation should also cover confirmation gating, unknown findings,
per-sentence review, source/AI edits, stale responses after reload, modality
switching, copy failures, clear/reset, narrow-screen layout and no external
requests. Browser review checkboxes are a UX control, not authenticated clinical
attestation or tamper-resistant audit.

The current implementation was tested with invented evidence, normalized test
CSV and hand-crafted AI response JSON, not a live model. No actual PACS/device extraction, provider
call, hospital identity check or HIS submission has been validated.

## References checked for this plan

- [DICOM PS3.16 structured reporting templates](https://dicom.nema.org/medical/dicom/current/output/chtml/part16/chapter_A.html):
  measurements, units, target sites and source references; verify applicable
  templates against actual device/PACS support.
- [FHIR R4 DiagnosticReport](https://hl7.org/fhir/R4/diagnosticreport.html):
  diagnostic report content and links to atomic results.
- [TW Core implementation guide](https://twcore.mohw.gov.tw/ig/twcore/index.html):
  Taiwan interoperability profiles; hospital interface agreements still required.
- [Google structured output documentation](https://ai.google.dev/gemini-api/docs/structured-output):
  schema-controlled output is a formatting mechanism, not proof of clinical truth.
- [Google enterprise generative-AI data governance](https://cloud.google.com/vertex-ai/generative-ai/docs/data-governance):
  training and retention conditions depend on the exact service and configuration.

This plan does not establish Taipei City Hospital policy, institutional
authorization, medical-device classification or clinical readiness.
