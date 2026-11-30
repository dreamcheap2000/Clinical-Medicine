# PHCEP unified portal roadmap

> Draft architecture and staged implementation plan. The public PHCEP portal
> is not an identity provider, emergency channel, clinical record system,
> community service, payment service or device platform.

The goal is one user-facing entry point for PHCEP while each capability keeps a
separate security boundary behind hospital-controlled services. The first phase
ships a public module launcher and an internal Google-Sheet screenshot-to-LINE
draft bridge. Later phases add authenticated patient/community, telemedicine,
edge-device and payment services one at a time.

## Product principles

1. **One portal entry; not one shared database.** The portal routes users to
   independently governed modules.
2. **Role preview is not authorization.** The current public selector only
   filters non-sensitive cards. The server must re-check identity, role, case,
   relationship and consent for every protected request.
3. **No public PHI.** GitHub Pages, public README content, personal Sheets,
   LINE, screenshots and browser logs are not live clinical stores.
4. **Human confirmation for clinical action.** Screenshot queueing creates a
   draft; no automatic diagnosis, treatment, LINE send, transfer or clinical
   decision is inferred.
5. **Minimum necessary data.** A module receives only approved data for the
   verified purpose, patient/branch, role and time.
6. **Relationship over role.** A family member or carer has no automatic access
   merely because they identify as that role. Access requires an authenticated
   patient relationship or assignment.
7. **Separate regulated boundaries.** Edge AI, telemedicine and payment have
   their own privacy, medical-device, telecom, PCI and consent requirements.
8. **Downtime-safe.** Every urgent workflow has an approved telephone or
   hospital process independent of the portal.

## Phase 0 — current single-entry directory

### Delivered

- One PHCEP portal tab becomes the default entry.
- The public first action is the approved LINE OA link; education remains in
  the primary navigation.
- Stroke/EVT, reimbursement, coding and technical settings sit behind a
  collapsed professional-tools navigation.
- A module registry identifies clinical, communication, integration, education
  and future modules.
- A local role preview shows HCP, patient, family and carer views without
  implying authentication.
- Operator launch URLs may be stored locally or, after Google consent, in the
  signed-in account's private Drive app-data folder for use on other devices.
- The public LINE add-friend URL is the only public LINE value committed by this
  phase. Webhook URLs, channel tokens, Sheet IDs and local launcher URLs remain
  private.
- The public portal never stores tokens, passwords, API keys, patient data or
  payment information.

### Acceptance

- [ ] Portal modules load and render without case data.
- [ ] URL validation accepts only the approved Google Sheet/Apps Script launch
      formats.
- [ ] Invalid or missing local launch URLs fail closed with a settings prompt.
- [ ] Role preview cannot invoke an unavailable module.
- [ ] Public module metadata contains no PHI, contact, credential or live
      availability data.

## Phase 1 — screenshot-to-LINE draft through Google Sheet

The current production path remains:

```text
clinician in PHCEP Apps Script
  -> paste/import screenshot in ScreenshotInbox or its OneNote-style canvas
  -> move, crop, draw, annotate, add text/checklists/tables/shapes
  -> save file only in the approved private LINE Drive tree
  -> select one stable PHCEP LINE conversation
  -> queue file name + Drive link into I-column reply draft
  -> clinician reviews the exact draft in the Sheet
  -> existing confirmation/outbox sends only if explicitly approved
```

### Implemented controls

- Screenshot files are revalidated as descendants of the approved Drive root.
- The standalone Screenshot Drop deployment does not expose LINE targets.
- The canonical PHCEP Sheet project exposes recent stable conversation targets
  to the authenticated trusted-clinician modal.
- Target labels avoid raw LINE IDs and full patient messages.
- The canonical Sheet modal and standalone Screenshot Drop use the same shared
  canvas code and v2 editable canvas format.
- Quick actions support file selection, Ctrl+V capture, text/notes, canvas
  navigation, batch save and selecting saved files for the LINE draft.
- Up to five saved files can be queued at once.
- Duplicate file links are not added again.
- Queueing never calls the LINE push endpoint.
- The result updates only the reply draft and operation status; the clinician
  must confirm the existing `LINE對話` send workflow.
- A row/version/identity mismatch aborts the queue and requires refresh.

### Required operator steps

1. Open the **canonical PHCEP spreadsheet**, not an unrelated Sheet.
2. Use the managed **開啟截圖／LINE 草稿工作區** menu.
3. Paste/capture and arrange the reviewed material in the canvas if needed.
4. Save the reviewed screenshots/text/canvas files.
5. Select **加入 LINE 草稿** on the exact saved files.
6. Select the exact target conversation and queue.
7. Return to `LINE對話`, review the I-column draft, recipient and link access.
8. Use the existing explicit confirmation checkbox or menu send.
9. Inspect `PHCEP寄件匣`/operation status; do not blindly retry an uncertain send.

### Future Spring Boot handoff

A future Spring implementation must preserve the same state contract:

- authenticated HCP and case/branch context;
- immutable conversation and file identities;
- transaction that verifies target, draft version and file permission;
- draft-only action separate from send action;
- no direct public screenshot upload token;
- durable audit and idempotency around both queue and send;
- Apps Script/Drive references remain read-only until migration ownership is
  explicitly transferred.

## Phase 2 — authenticated internal portal service

The next implementation requires:

- hospital SSO / approved identity provider;
- server-verified role plus patient relationship/assignment;
- session lifetime, logout, revocation and MFA policy;
- module-level and resource-level authorization;
- signed module claims only after server-side authorization;
- per-case purpose-of-use and consent decisions;
- protected audit events and SIEM integration;
- no use of the role selector as identity.

Recommended boundaries:

```text
Browser -> hospital SSO -> internal PHCEP portal BFF
                              |--> clinical workflow service
                              |--> screenshot/Drive/LINE draft service
                              |--> community service
                              |--> telemedicine service
                              |--> edge-device service
                              `--> payment-provider integration
```

The BFF should not become a universal clinical database. Each service retains a
purpose-specific model and emits approved references/events to the orchestrator.

## Community security model

<a id="community-security-model"></a>

### Entities

| Entity | Rules |
| --- | --- |
| Patient | Owns or is the subject of a patient space; can consent to relationships |
| Family proxy | Invited and time/scoped by a verified patient/caregiver relationship |
| Carer | Assigned by HCP or approved proxy; task-limited and independently revocable |
| HCP | Verified professional role, organization/branch and assigned cases |
| Moderator | Approved HCP/admin role; cannot silently inspect unrelated private rooms |
| Service/system | Narrow technical identity with no end-user privileges |

### Suggested server actions

| Action | HCP | Patient | Family | Carer | Required relationship/consent |
| --- | --- | --- | --- | --- | --- |
| Read own authorized room | Yes | Yes | Scoped | Scoped | Yes |
| Post general nonclinical education | Approved | Room rules | Room rules | Room rules | Not a substitute for consent |
| Post clinical question | Assigned | Own | Allowed by proxy scope | Allowed by task scope | Yes |
| Read patient-specific clinical message | Assigned | Own | Explicit scope | Explicit scope | Yes |
| Invite family/carer | Approved/authorized | Yes for own | No | No | Yes |
| Revoke relationship | Authorized HCP | Yes for own | No | No | Yes |
| Write/approve clinical guidance | Clinical privilege | No | No | No | Yes |
| Moderate content | Approved role | Report only | Report only | Report only | Yes |
| View private attachments | Assigned and justified | Own | Explicit permission | Explicit permission | Yes |
| Export room history | Restricted admin/approved user | Own export policy | Own permitted subset | Usually no | Yes |

### Community safety requirements

- Private patient rooms are not public social groups.
- Topic/group membership is explicit; staff discovery and patient self-discovery
  must be separately governed.
- A patient relationship can be read, write, upload or administrative; role
  alone is insufficient.
- Structured urgent symptoms and emergencies must redirect to approved
  emergency/telephone channels, not sit in a delayed chat.
- Content moderation cannot be used to hide adverse events or clinical records.
- Audit contains actor, role, relationship, room, action and outcome—not full
  messages in routine logs.
- Attachment scanning, malware checks and file-retention rules are required.
- Family/carer revocation takes effect on the next request.
- Impersonation, duplicate accounts and account recovery require a verified
  process.

### Minimum community model

```text
community_room(id, type, owner, clinical_scope, retention_policy)
room_member(room_id, subject, role, relationship, capabilities, expires_at)
message(id, room_id, author_subject, kind, created_at, version, moderation_state)
attachment(id, message_id, owner, safe_mime, scan_state, storage_ref)
relationship(patient_subject, delegate_subject, role, capabilities, consent_ref, expires_at)
audit_event(id, actor, room, action, reason, outcome, created_at)
```

Never store a raw message body in an application log or public spreadsheet.

## Telemedicine

<a id="telemedicine"></a>

### Required components

- verified patient and HCP identity;
- appointment and room ownership;
- consent and emergency location confirmation;
- secure video provider with approved terms and retention;
- waiting-room and HCP admission control;
- no recording by default;
- messaging/file handoff only through approved module;
- clinical documentation in HIS/approved system, not the video vendor;
- telephone/emergency fallback and missed-connection process;
- family/carer proxy and interpreter invite handling;
- audit of admission, join/leave, provider, duration and failures without raw
  video/session secrets in public logs.

Telemedicine is not “a video link inside PHCEP.” It is a separately governed
service launched through the portal.

## Edge AI and microwave radar

<a id="edge-ai-and-microwave-radar"></a>

Microwave radar and similar sensing may be considered only through a calibrated
research/clinical-device program. Public screenshots and consumer cloud
processing must not receive raw sensor streams.

### Requirements

- device identity, model, firmware, calibration and maintenance record;
- explicit patient consent and clear purpose;
- on-device signal preprocessing where feasible;
- no raw stream in community, LINE, Drive or public PHCEP;
- transfer only approved derived observations with timestamp, quality and
  calibration metadata;
- clinician/HCP review of alarms and model output;
- false-positive/false-negative, drift, adversarial and failure-mode testing;
- medical-device, radio, privacy and clinical-governance review;
- emergency fallback that does not depend on device connectivity;
- TW Core/FHIR mapping only after terminology and provenance are reviewed;
- model version, dataset lineage, thresholds and rollback are recorded;
- model output never becomes an automatic diagnosis or treatment action.

Suggested future mapping: an approved Edge AI gateway produces a FHIR
`Observation` through the internal interoperability boundary, but raw radar,
audio, video and proprietary device data remain at the approved edge/storage
system.

## E-payment

<a id="e-payment"></a>

PHCEP must not collect, store or log card numbers, CVV, bank credentials,
passwords or reusable provider secrets.

### Architecture

```text
Patient -> hosted payment page from approved provider
        -> provider tokenizes/authorizes payment
        -> signed server-to-server result webhook
        -> payment/receipt service
        -> separate link to approved encounter/invoice
```

### Controls

- hosted payment fields outside the PHCEP origin;
- signed, replay-protected webhook with fixed event contract;
- PCI scope and service-provider selection;
- idempotent order/payment state;
- no payment data in chat, Screenshot Drop, AI prompts or public Sheets;
- patient/family authorization and invoice visibility rules;
- refunds/failed/uncertain payment reconciliation;
- payment audit separated from clinical narrative;
- clear privacy/receipt/retention/chargeback process.

## Cross-module privilege model

The internal portal should issue only short-lived module references after the
server verifies:

1. authenticated subject;
2. role and organization;
3. case/patient/room assignment;
4. active relationship and consent;
5. purpose of use;
6. emergency/break-glass state;
7. module and data classification;
8. current revocation/expiry.

A module-to-module token must not become a general bearer credential. Use
short-lived, audience-bound, single-purpose assertions. Never pass PHCEP
patient/LINE/Google credentials in query strings or browser-visible URLs.

## Migration sequence

### 1. Google Sheet stage

- current trusted-clinician PHCEP Sheet;
- Screenshot Drop saves files only to the approved Drive root;
- trusted modal queues links into the current LINE draft;
- manual Sheet review and send remain authoritative.

### 2. Portal/BFF stage

- internal SSO and one portal shell;
- server-side module registry and entitlements;
- screenshot queue represented by a draft transaction;
- Google Sheet no longer edited directly by non-operators.

### 3. Service stage

- PostgreSQL transaction/event model for portal, draft and audit state;
- Apps Script becomes a compatibility adapter or is retired by reviewed
  migration;
- HIS/PACS/FHIR through the internal interoperability boundary;
- all writes are versioned and idempotent.

### 4. Community stage

- patient/family/carer identity and relationship model;
- private rooms, tasks, education, messaging and moderation;
- patient consent/revocation and export policy;
- no emergency dispatch or unreviewed diagnosis.

### 5. Telemedicine / payment / edge-device stage

Each is a separate approved project and rollout; passing the portal shell does
not approve the underlying service.

## Safety acceptance checklist

- [ ] Public portal has no case form, secret, contact or payment input.
- [ ] Local operator URLs are constrained to approved hosts and paths.
- [ ] Screenshot queue never sends automatically.
- [ ] All LINE sends continue through the existing durable outbox and human
      confirmation.
- [ ] Role preview cannot be used as server authorization.
- [ ] Patient/community access requires verified relationship and consent.
- [ ] Family and carer rights are independently revocable.
- [ ] Telemedicine records, video and clinical documentation have separate
      retention owners.
- [ ] Edge-AI raw sensor data remains at the approved device/storage boundary.
- [ ] Payment provider owns card fields and PHCEP receives only a signed result.
- [ ] Audit, incident response, backup/restore, downtime and deletion are tested.
- [ ] Public PHCEP, LINE and personal Google Sheets remain excluded from live
      PHI unless a separate approved architecture replaces them.

## Validation

```powershell
node --test PHCEP\tests\portal.test.cjs PHCEP\tests\screenshots.test.cjs PHCEP\tests\forms.test.cjs
node --test PHCEP\tests\screenshot-drop.test.cjs PHCEP\tests\code-deploy.test.cjs
```

The future internal portal and community must add server-side authorization,
database, concurrency, audit and browser-end-to-end tests before any patient or
HCP data is enabled.
