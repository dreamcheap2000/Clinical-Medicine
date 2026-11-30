# PHCEP acute-stroke integration version record

This file records implementation stages separately from the clinical protocol
version displayed inside PHCEP. A completed software stage does not mean that a
hospital workflow has been clinically approved or deployed.

## Stage 1 — local clinical-assistance optimization

- Version: `phcep-acute-stroke-stage-1` / `1.0.0`
- Date: 2026-11-26
- Status: implemented, not connected to HIS/PACS
- Scope:
  - Version and evidence metadata visible in the acute-stroke workflow.
  - Explicit warning that this mode stores and sends no case data.
  - Tenecteplase AIS dose support at 0.25 mg/kg, capped at 25 mg, as a
    clinician-reviewed calculation only.
  - Expanded EVT review context: premorbid mRS, ASPECTS, occlusion location and
    posterior-circulation review.
  - Local transfer milestones and elapsed-time calculation.
  - Copy/export safety reminder; identifiers and images must not be sent through
    LINE.
  - Rules module with focused automated tests.
- Exclusions:
  - No HIS, EMR, PACS, DICOM, medication order or automatic treatment action.
  - No backend persistence, LINE activation, automatic transfer or hub selection.
  - No direct-to-angiography decision.
  - No use of the Render/Apps Script/Google Sheet path for acute PHI or images.

## Synthetic coordination prototype (separate from Stage 1)

- Source: [`stroke-sheet/`](stroke-sheet/README.md). An isolated empty test
  spreadsheet exists; the script is not installed or validated with multiple
  Google accounts.
- A new, isolated spreadsheet can host reviewed synthetic-case events, manual
  paste, a shared history, optimistic versions, retry keys and a basic transfer
  state sequence. A locally generated Sheet-bound mini-app reuses the form and
  saves snapshots with current-spreadsheet-only authorization, with no separate
  OAuth client configuration. An opt-in Google OAuth client on the standalone page can
  capture a structured form snapshot into a selected test case through the
  Apps Script Execution API, once independently configured and deployed.
  This connection has not been tested end to end with Google. It sends no
  alerts and has no clinical integration.
- Google Sheet editors can view and alter all records and history. Self-entered
  identities are not verified; this is not branch RBAC or an audit system.
- No real patient data, images, clinical decisions or emergency operations.
  By default Stage 1 still runs locally without connecting to a Sheet.

## Hospital-controlled coordination foundation (offline only)

- [`stroke-core/coordination.cjs`](stroke-core/coordination.cjs) models synthetic
  requests, acknowledgment, acceptance, rejection, cancellation, departure and
  arrival. It checks simulated branch/action permissions, versions and timestamps.
- [`stroke-core/simulation.cjs`](stroke-core/simulation.cjs) adds a single-process,
  single-case in-memory demonstration of retry deduplication and version conflicts.
  Replays return the original result, not necessarily the latest state.
- This is a standalone test model, not connected to the page, Sheet, LINE, Spring
  or a hospital service. Supplied identities are unverified; IDs prefixed `TEST-`
  do not prove data is synthetic. It has no durable persistence, multi-process
  transaction or concurrency protection, secure audit, notification or clinical
  integration; simulated retries do not establish production idempotency.
- The [hospital implementation guide](workflow/HOSPITAL_STROKE_GUIDE.md)
  identifies approval gates and work required before any real-patient use.
- The [EVT Network Workbook](workflow/EVT_NETWORK_WORKBOOK.md) and public
  [EVT network planning page](Flowchart/evt-network.html) add a proposed
  principal EVT physician role, user-facing capability summary, cross-branch
  coordination states, tool classes, angio-readiness template and staged
  hospital deployment plan. These assets are planning-only; no branch, room,
  contact, on-call status or patient workflow is claimed as verified.
- The Spring module has a disabled-by-default internal TW Core 1.0.0 / FHIR
  R4.0.1 and HL7 v2 ADT/ORU normalizer. It requires signed source allowlists,
  separate pseudonym keys, exact profile checks and minimum-data output. It is
  not a public FHIR server, full IG validator, MLLP listener, identity matcher or
  clinical store.

## Planned Stage 2 — approved read-only integration

- Hospital authorization, privacy, clinical-governance and security sign-off.
- TW Core FHIR R4 patient/encounter context using SMART on FHIR or approved SSO.
- Official TW Core package validation, hospital identity matching and durable
  audit controls around the PHCEP normalization boundary.
- Read-only HIS observations, medication history, labs and encounter data.
- Read-only PACS report and secure `ImagingStudy` references.
- Branch/hub configuration and role-based access control.
- Durable audit events; no medication order, write-back or automatic activation.

## Planned Stage 3 — closed-loop coordination

- Structured pre-alert and acknowledgement.
- Clinically approved IVT checklist with dual verification.
- EVT team availability, receiving-hospital acceptance and transfer state machine.
- Escalation and downtime/telephone fallback.
- Time metrics from source systems rather than manual estimates.

## Planned Stage 4 — hospital clinical operations

- Hospital-controlled deployment after validation and change management.
- Optional HIS order integration and PACS workflow actions.
- Network quality dashboard and outcome follow-up.
- Resilience, incident response and monitored service levels.

## Release discipline

For every stage:

1. Update the workflow's visible protocol version.
2. Add or revise the clinical evidence and effective-date fields.
3. Record implemented and explicitly excluded capabilities here.
4. Obtain clinical, pharmacy, radiology, information-security and governance
   approval for hospital-connected stages.
5. Add synthetic-data tests and human downtime drills before deployment.
