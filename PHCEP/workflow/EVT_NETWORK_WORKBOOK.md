# Taipei City Hospital EVT Network Workbook

> **Draft planning asset — not hospital policy, an emergency hotline, or a live
> clinical service.** No real patient information, diagnostic image, contact
> number, or credential should be entered in the public PHCEP site or this
> workbook.

This workbook turns PHCEP's existing acute-stroke tools into a proposed
hospital-controlled program for coordinated endovascular thrombectomy (EVT)
consultation and transfer across Taipei City Hospital branches. It is designed
around a **Proposed Principal EVT Physician / Network Clinical Lead** role and a
multidisciplinary branch network.

The proposed principal role is based on the requester's stated practice scope in
aneurysm, subarachnoid hemorrhage (SAH), subdural hematoma (SDH) coordination,
dural arteriovenous fistula, cerebral angiography, and acute-stroke EVT. The
role, credentialing, privileges, on-call coverage, and exact procedural scope
must be confirmed by the hospital. This workbook does not appoint a physician or
replace Taipei City Hospital governance.

## 1. Executive objective

Create one dependable workflow in which an originating branch can:

1. recognize a **potential EVT case**;
2. send a secure, structured consultation request through an approved internal
   service;
3. make the request visible to the on-call EVT lead and receiving branches;
4. receive an explicit acknowledgment, clinical review, decision, and
   destination;
5. coordinate transport, angio-room readiness and receiving-team preparation;
6. record versioned milestones without duplicate or conflicting updates; and
7. fall back to the approved telephone process when the system is unavailable.

The system must **not** diagnose, calculate an automatic EVT indication,
automatically accept a patient, select an angio room, place orders, or notify an
ambulance without a verified human action.

## 2. What this workbook adds to PHCEP

| Existing PHCEP asset | Role in the EVT network |
| --- | --- |
| Acute-stroke triage page | Local structured review aid for the source branch; remains local/non-PHI by default |
| Existing EVT flowcharts | Training/reference material; must be locally reviewed and versioned |
| `stroke-core/coordination.cjs` | Starting vocabulary and tests for versioned branch transitions |
| Synthetic stroke Sheet prototype | Test-only rehearsal of optimistic updates and retry behavior; never a live patient store |
| Spring Boot adapter | Starting service pattern only; current adapter forwards LINE events and is not an EVT case service |
| PHCEP Operations Workbook | Shared deployment/security practices and secret-handling model |
| New EVT network public page | Non-PHI staff information, capability profile, equipment template, and rollout plan |

The future live EVT case service is a **new hospital-controlled application**. It
may reuse PHCEP screen language, state-machine concepts and test patterns, but
must not route acute patient data through public GitHub Pages, Render, personal
Google Sheets, LINE, Google OAuth, or the current PHCEP LINE project.

## 3. User-friendly design principles

- **One case, one status:** every user sees the same authoritative state and last
  reviewed version.
- **Acknowledged is not accepted:** the receiving team may read a request without
  committing capacity or making a clinical decision.
- **Unknown remains unknown:** blank, unassessed and negative findings are three
  different values.
- **Human-reviewed decisions:** only an authenticated clinician may record an
  EVT review outcome.
- **Few required actions:** the source branch should complete one structured
  request, one review screen, and one explicit submission.
- **Parallel communication:** phone call can accompany the digital request;
  neither channel alone is treated as guaranteed delivery.
- **Downtime-safe:** the current approved telephone and paper process remains
  visible and usable.
- **Branch-aware:** staff see only the sites, cases and roles authorized for them.
- **No duplicate typing:** read-only HIS/PACS identifiers and source references
  are reused after patient/encounter matching is verified.
- **Actionable errors:** retry, stale version, no response, wrong patient, missing
  image reference and downtime all have distinct, non-private messages.

## 4. Proposed governance

### 4.1 Proposed Principal EVT Physician / Network Clinical Lead

Institutional appointment is required before this title or authority is used.
The proposed responsibilities are:

- own the network's clinical operating model and evidence-based local protocol;
- chair the cross-branch EVT readiness and review group;
- define the clinical review pathway for acute mechanical thrombectomy;
- coordinate aneurysm, SAH, dural AV fistula, angiography and neurovascular
  expertise across the approved branches;
- set the required staffing and specialist escalation model with neurology,
  neurosurgery, neuroradiology/interventional neuroradiology, emergency care,
  anesthesia, nursing, radiology, pharmacy, critical care and transport teams;
- approve the roles that can acknowledge, review, accept, decline and close a
  case;
- review staffing, equipment and device readiness with radiology/biomedical
  engineering;
- designate deputies so the service does not depend on one person;
- conduct regular case, delay, discrepancy and downtime reviews;
- approve training, competency, credentialing and change-control expectations;
- ensure that a patient's clinical decision remains human-reviewed and locally
  documented.

The principal physician must not be a technical bottleneck. Clinical authority,
on-call deputies, branch autonomy and emergency fallback must be explicit.

### 4.2 Required governance owners

| Owner group | Required decision |
| --- | --- |
| Hospital clinical governance / medical affairs | Program sponsor, proposed lead appointment, privileges, scope |
| Neurology/stroke leadership | Source and receiving stroke workflow, clinical protocol |
| Interventional neuroradiology / radiology | EVT and angio-room readiness, device governance, dose/image workflow |
| Neurosurgery | SAH, SDH/EDH, emergency neurosurgical escalation and transfer boundaries |
| Emergency departments at each branch | Pre-alert, imaging, stabilization and handoff |
| Nursing, anesthesia, ICU and transport | Staffing, monitoring, transfer and receiving readiness |
| HIS/PACS owners | Identity, encounter, imaging and read-only interface |
| Information security / privacy / legal | SSO, roles, audit, retention, vendor access and incident policy |
| Quality and outcomes | Metrics, case review, incident escalation, annual validation |
| Information technology / service operations | Hosting, database, support, monitoring, backup, downtime |

## 5. Role and responsibility model

### 5.1 Core roles

| Role | Core actions |
| --- | --- |
| Source-branch stroke clinician | Creates a verified structured request, maintains source-branch care, updates clinical changes |
| Source ED / coordination nurse | Confirms contact, imaging availability, transport readiness and exact handoff |
| On-call principal / deputy EVT physician | Acknowledges urgent consultation, reviews images/clinical context, records decision and advises receiving branch |
| Receiving-branch clinician | Confirms bed/capacity and destination readiness; does not infer acceptance from acknowledgment |
| Interventional team lead | Confirms room/team availability and treatment plan within approved privileges |
| Radiology technologist / cath-lab team | Confirms angio readiness, room limitations and device availability without exposing procurement details |
| Transport coordinator | Records transfer booking, departure, arrival and handoff confirmation |
| System coordinator | Monitors unacknowledged requests and invokes the approved escalation tree |
| IT/Security operator | Operates the internal service; no clinical decision permission |
| Quality reviewer | Reads approved de-identified metrics and selected audited events |

### 5.2 RACI for critical actions

Legend: **A** accountable, **R** responsible, **C** consulted, **I** informed.
Hospital approval must confirm or change these assignments.

| Action | Principal EVT | Source clinician | Receiving clinician | Source nurse/coordinator | Angio/radiology | Transport | IT/Security |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Create consultation | C | A/R | I | R | I | I | I |
| Acknowledge request | A | I | R | I | I | I | I |
| Record clinical review outcome | A/R | C | C | I | C | I | I |
| Select receiving destination | A | C | R | C | C | C | I |
| Confirm angio readiness | C | I | A | I | R | I | I |
| Confirm departure/arrival | I | A/C | C | R | I | R | I |
| Escalate no response | A | C | C | R | I | I | C |
| Manage system downtime | I | R | R | R | I | I | A/R |
| Review delay/adverse event | A/R | R/C | R/C | C | C | C | C |

## 6. Proposed service capability profile

The public PHCEP capability page summarizes what staff can request from the
proposed principal EVT physician and network. It does not publish personal
contact details, schedules or unverified availability.

### 6.1 User-provided expertise to communicate

| Service area | What the network may request | Required qualifier |
| --- | --- | --- |
| Acute ischemic stroke EVT | Urgent specialist review, mechanical-thrombectomy planning and coordination | Case-specific review; privileges, site readiness and official on-call status required |
| Cerebral angiography | Diagnostic and interventional cerebral angiography consultation | Imaging indication and procedure scope verified by credentialed team |
| Aneurysm | Neurovascular assessment, treatment planning and multidisciplinary escalation for intracranial aneurysm | Exact endovascular/surgical pathway determined case by case |
| SAH | Urgent neurovascular review and aneurysm/vascular-lesion coordination | Follow approved SAH, ICU, neurosurgical and imaging pathways |
| SDH | Imaging/neurovascular consultation and multidisciplinary coordination | SDH treatment decisions and surgery remain with the approved specialty workflow |
| Dural AV fistula | Diagnostic review, embolization planning and intervention coordination | Lesion-specific anatomy, risk, route and team capability require specialist review |
| Cross-branch consultation | Case conference, image-based review, receiving-site advice, and transfer coordination through the internal system | Does not replace the treating team's documentation or emergency call |
| Education and readiness | Branch training, simulation, case review and equipment readiness planning | No patient data in training unless under approved governance |

### 6.2 Capability statement

The proposed principal EVT physician can be presented to healthcare professionals
as providing:

- acute EVT specialist review and branch-to-branch treatment coordination;
- cerebral angiography and neurovascular intervention expertise;
- aneurysm/SAH neurovascular consultation and treatment planning;
- SDH-related neurovascular coordination with neurosurgical leadership;
- dural AV fistula diagnosis and endovascular intervention planning; and
- multidisciplinary readiness, training and quality review.

Each public statement must include: **“Availability, privileges, site, room and
case-specific suitability require hospital verification.”**

## 7. Device and angio readiness inventory

### 7.1 Neurovascular intervention tool classes

The internal inventory should track approved device classes, not rely on a
single brand. Exact brands, stock quantities and lot numbers belong in the
hospital-controlled procurement system, not public GitHub.

| Category | Planning examples |
| --- | --- |
| Arterial access | Needles, introducer sheaths, access support |
| Guide/support catheters | Guide catheters, balloon guide catheters, distal access catheters |
| Navigation | Microcatheters, microwires, microguide systems |
| Aspiration | Aspiration catheters and pump/manual aspiration setup |
| Stent retrieval | Approved stent-retriever systems and retrieval accessories |
| Balloon therapy | Compliant/non-compliant balloons and inflation systems |
| Stenting | Intracranial/extracranial stents and support devices where locally approved |
| Aneurysm | Coils, intrasaccular devices, flow-diversion devices and parent-vessel support |
| Dural AV fistula | Embolic agents, microcatheters and adjunct materials where approved |
| Closure/hemostasis | Access-site closure and groin-management systems |
| Imaging/monitoring | Contrast injector, pressure monitoring, DSA/3D/CBCT, dose feedback |
| Safety stock | Backup access, rescue devices, sterile packs, contrast/reversal/complication support |

Use of any device requires approved indication, IFU review, credentialed
operators, stock confirmation and patient-specific judgment. The service does
not select a device from this list.

### 7.2 Angiography-machine property checklist

Populate one private record per room through biomedical/radiology verification.
Publish only a broad readiness label.

| Property | Example values/status to verify |
| --- | --- |
| Site and room identity | Branch and controlled internal room code |
| System type | Monoplane / biplane; model and software version held internally |
| Detector and imaging | Detector size, resolution, DSA modes, roadmapping, 3DRA, cone-beam CT |
| Dose controls | Dose reporting, dose reference, dose-area product, protocol lock and review |
| Table/access | Table load limit, tilting, access position, C-arm clearance, anesthesia access |
| Injector/network | Power injector compatibility, contrast supply, DICOM/PACS transfer |
| Image availability | Viewing/consult tools and approved internal remote access; no public links |
| Monitoring/anesthesia | Hemodynamic monitoring, airway/anesthesia support, rapid-response access |
| Coverage | Staffed hours, on-call team, backup room, maintenance window |
| Reliability | Last preventive maintenance, downtime history, service response, backup power |
| Device support | Available procedure classes and locally approved inventory summary |
| Readiness owner | Radiology/biomedical owner, verification time, next review date |

No value in the public configuration is a statement that a specific room,
machine or device is currently available.

## 8. Multi-branch communication workflow

### 8.1 Case path

```text
SOURCE BRANCH
  clinical trigger / potential EVT case
       |
       v
  Verify patient and encounter in hospital SSO/HIS
       |
       v
  Complete minimum structured consult packet
       |
       v
  Submit + parallel approved telephone pre-alert
       |
       v
EVT ON-CALL PRINCIPAL OR DEPUTY
  acknowledge -> review -> request more data or record outcome
       |
       +--> not proceed / alternative pathway
       |
       +--> accepted for receiving branch
               |
               v
RECEIVING BRANCH
  confirm team / bed / room / transport plan
               |
               v
TRANSFER
  departure -> arrival -> receiving handoff -> angio ready
               |
               v
CARE PATH
  procedure/handover documented in approved clinical systems
               |
               v
CLOSEOUT
  disposition, delays, discrepancies and quality metrics
```

### 8.2 Status model

| Status | Meaning | Does not mean |
| --- | --- | --- |
| `DRAFT` | Request is incomplete and not sent | An eligibility decision |
| `CONSULT_REQUESTED` | Verified source branch submitted the packet | The destination received or accepted it |
| `ACKNOWLEDGED` | An authorized recipient has seen the request | Clinical acceptance |
| `UNDER_REVIEW` | Principal/deputy or receiving team is reviewing | A guaranteed destination or procedure |
| `MORE_INFORMATION_REQUIRED` | A specific missing field/source is requested | That the case was declined |
| `ACCEPTED` | Receiving team explicitly accepts the coordination request | Procedure completed or transport dispatched |
| `ALTERNATE_PATH` | Receiving/clinical team records a different approved route | Automatic abandonment or automatic transfer |
| `DECLINED` | An authorized team records a coded decision/reason | The original branch should stop care |
| `TRANSFER_PLANNED` | Destination, transport and handoff plan are recorded | Ambulance is automatically booked |
| `DEPARTED` | Source branch confirms physical departure | Arrival or procedure readiness |
| `ARRIVED` | Receiving branch confirms handoff | Angio readiness |
| `ANGIO_READY` | Authorized team confirms room/team readiness | Treatment decision |
| `CLOSED` | Coordination episode is complete and handoff documented | Clinical episode ended |
| `CANCELLED` | Request/transfer is formally cancelled with a coded reason | The clinical case disappeared |

Add time, actor, branch, role and reason to every transition. A stale version must
be refreshed and re-reviewed; an uncertain timeout must be checked before retry.

### 8.3 Acknowledgment and escalation

TCH must configure, approve and publish the following as institutional values:

- expected acknowledgment interval;
- escalation interval and escalation recipient;
- principal/deputy absent or unreachable behavior;
- receiving-site overload/capacity behavior;
- phone-call tree and read-back requirements;
- failed notification channel;
- service degradation and complete downtime behavior;
- restoration reconciliation and duplicate prevention.

Do not hardcode provisional times in a public page.

### 8.4 Minimum consultation packet

The internal live system should collect the minimum approved fields, including
only those necessary for safe coordination:

- verified hospital patient and encounter identity;
- source branch and source clinician;
- contact callback route from the hospital directory;
- potential acute-stroke / vascular category without automatic eligibility;
- relevant onset/time-last-known-well data and whether value is verified,
  estimated or unknown;
- structured neurological review data approved by TCH;
- noncontrast CT/CTA/MRA/PACS reference status and source time;
- occlusion location as confirmed, suspected, unknown or not assessed;
- relevant anticoagulant/medication/lab context required by the approved protocol;
- source branch actions already completed and exact timestamp/source;
- transport/airway/monitoring needs;
- known receiving preferences or branch constraints;
- requested action: clinical review, transfer review, interventional review, or
  other approved category.

Store images in the authorized PACS only. The coordination service should store a
secure internal reference, not a copied image. Use a controlled template to avoid
putting identifiers in free-text chat.

## 9. Architecture: build on PHCEP without reusing its public PHI path

### 9.1 Public/non-PHI layer

GitHub Pages / PHCEP may provide:

- capability and service-scope directory;
- unverified equipment checklist template;
- staff education;
- synthetic demonstrations;
- current process documents and links to internal hospital resources;
- quality/process guidance without patient data.

It must never provide:

- a real patient intake form;
- a public contact hotline;
- private branch names, rosters or machine status if policy does not allow it;
- real imaging, names, identifiers or message content;
- emergency notifications or patient acceptance.

### 9.2 Hospital-controlled live layer

Use a separate deployment based on PHCEP's tested contract patterns:

```text
Approved hospital browser
  -> hospital SSO
  -> internal EVT web service
  -> authorization policy + versioned state machine
  -> hospital PostgreSQL transaction/audit store
  -> internal notifications / approved messaging
  -> read-only HIS/PACS references
  -> hospital monitoring and backups
```

Recommended application boundaries:

- **Identity:** hospital SSO; server-verified user, branch, role and on-call
  assignment. Never trust a branch or physician name typed by the browser.
- **State:** transactional PostgreSQL case/version/request tables; no spreadsheet
  as authoritative storage.
- **API:** exact command schemas, optimistic version, idempotency key and
  sanitized error codes.
- **Clinical data:** minimum approved fields; secure PACS references rather than
  images.
- **Audit:** append-only service-generated actor, role, branch, action, old/new
  version, source, timestamp and result.
- **Notification:** approved internal system with delivery/acknowledgment events;
  phone escalation remains mandatory for urgent fallback.
- **Monitoring:** service health, notification failures, stale requests, database
  availability, interface errors and privacy/security alerts.
- **Recovery:** encrypted backups, restoration drills, idempotency after timeout,
  and explicit reconciliation after downtime.

The existing Spring Boot module can be extended or replaced by a separate,
reviewed EVT service. It must preserve the internal-envelope security model and
not become a second clinical store. A new service needs a full threat model and
production architecture; copying `server.cjs` is not enough.

## 10. User workflow cards

### 10.1 Source-branch clinician

1. Use the approved internal system, not the public PHCEP page.
2. Verify the patient's identity and active encounter.
3. Confirm available imaging and whether it is final, preliminary or pending.
4. Complete the approved minimum consultation packet.
5. Review for omissions and then submit once.
6. Make the approved telephone pre-alert in parallel.
7. Watch for acknowledgment, further-information requests or a clinical review.
8. Read the current case version before changing or cancelling the request.
9. Continue the source-branch standard of care and approved local protocol.

### 10.2 Receiving / principal EVT team

1. Confirm the authenticated user and on-call role.
2. Open the exact case version and verify patient/encounter match.
3. Acknowledge without implying acceptance.
4. Review the clinical context and PACS reference through approved tools.
5. Record one explicit decision:
   - proceed/accept for coordination;
   - more information required;
   - alternate approved pathway; or
   - decline with coded reason and next-step advice.
6. Identify the receiving branch and team only through the approved capacity view.
7. Make the required verbal confirmation/read-back.
8. Monitor transfer and handoff states.

### 10.3 Radiology / angio team

1. Confirm the verified room, staff and equipment readiness in the internal
   operational view.
2. Record unavailable/limited/ready state with owner and verification time.
3. Escalate a device, maintenance, network or staffing limitation before the
   patient departs when possible.
4. Do not publish exact stock, machine identifiers or maintenance details.
5. Handoff image, contrast, access and room readiness through approved channels.

### 10.4 Transport / coordination nurse

1. Confirm the accepted destination and exact receiving contact.
2. Complete the approved transfer checklist and document transport limitations.
3. Mark departure only after physical departure.
4. Mark arrival only after the receiving handoff.
5. Use the phone/downtime flow when the digital status cannot be confirmed.

## 11. Downtime workflow

At every screen and training session, show:

1. the approved internal phone/contact source;
2. who makes the call and who confirms read-back;
3. how the receiving branch confirms destination and clinical review;
4. how the paper/phone episode is later reconciled;
5. how duplicate digital records are detected and not double-counted;
6. who declares restored service and closes the downtime episode.

If the service fails:

- do not delay patient care to retry the software;
- use the existing hospital emergency process;
- never move the case into LINE, personal email, public Sheets or consumer chat;
- record a safe technical incident reference;
- reconcile the digital audit after service restoration.

## 12. Metrics and quality review

Before launch, define denominators, source systems, data owners and baseline
periods. Do not set target times until an approved local baseline is available.

Suggested process measures:

- source identification to consultation submission;
- consult submission to first acknowledgment;
- acknowledgment to recorded review decision;
- decision to receiving-branch confirmation;
- decision to departure;
- door-in/door-out;
- arrival to room-ready;
- arrival to arterial puncture, where applicable and approved;
- image availability failures;
- no-response/escalation events;
- wrong-site, wrong-patient or stale-version events;
- duplicate or uncertain-submission reconciliations;
- notification delivery and read-back completeness;
- cancellation/re-routing frequency and reason;
- equipment/room unavailability contribution;
- downtime frequency and recovery time.

Suggested governance outcomes:

- accepted versus declined/alternate-path cases;
- cross-branch transfer completion;
- protocol exceptions and clinical-review notes;
- training completion and competency;
- adverse event and incident-review completion;
- de-identified outcome follow-up under the hospital's approved registry.

The proposed principal EVT physician should chair the regular multidisciplinary
delay and learning review. Quality data must be protected separately from
frontline operational data.

## 13. Branch onboarding checklist

Repeat for every source and receiving branch.

### Clinical process

- [ ] Branch clinical lead and deputy named
- [ ] On-call/coverage model approved
- [ ] Existing stroke, SAH, SDH and neurovascular escalation paths mapped
- [ ] EVT consultation packet fields approved
- [ ] Telephone/downtime workflow tested
- [ ] Destination acceptance criteria and capacity owner defined
- [ ] Transfer and receiving handoff checklist approved

### Workforce

- [ ] ED, neurology, radiology, angio, anesthesia, ICU, nursing and transport roles
- [ ] Training plan and synthetic simulation completed
- [ ] Credentialing and privilege verification completed
- [ ] Deputy/leave/after-hours coverage tested

### Site/equipment

- [ ] Angio rooms and backup rooms verified
- [ ] Supported procedure classes and limitations recorded privately
- [ ] Device classes and emergency stock reviewed
- [ ] Maintenance/downtime contact and service window known
- [ ] DICOM/PACS/internal image review tested
- [ ] Radiation and biomedical controls reviewed

### Information governance

- [ ] SSO and role map implemented
- [ ] Branch/case authorization tested
- [ ] Minimal data, retention and deletion policy approved
- [ ] Audit, monitoring and incident process implemented
- [ ] Backup/restore and downtime restoration tested
- [ ] No PHI is present in GitHub, public pages, LINE, personal Sheets or logs

## 14. Phased implementation plan

### Phase 0 — authorization and ownership

Deliver:

- hospital sponsor and proposed principal-role approval process;
- branch and clinical workgroup roster;
- written scope and exclusions;
- privacy, security, clinical and legal review pathway;
- named technical and operational owners.

Gate: no real patient data and no live integration.

### Phase 1 — capability directory and process inventory

Deliver:

- PHCEP public/non-PHI capability page;
- verified principal service statement;
- branch roster and private contact directory placeholders;
- angio/property template and device-class checklist;
- written current-state telephone and transfer pathways.

Gate: hospital communications approves what can be public.

### Phase 2 — synthetic end-to-end simulation

Deliver:

- user research with each branch;
- synthetic cases using `stroke-core` state concepts;
- two-branch request/acknowledge/review/transfer rehearsal;
- stale-version, timeout, no-response and downtime drills;
- clinical content, unknown-vs-negative and usability review.

Gate: branch teams can complete the process without PHI and without bypassing
the approved phone workflow.

### Phase 3 — internal service foundation

Deliver:

- internal hosting and SSO;
- PostgreSQL version/event/idempotency schema;
- branch RBAC and on-call assignments;
- structured audit and monitoring;
- disabled-by-default signed TW Core FHIR / HL7 v2 normalization boundary, with
  the current supported-subset validator and pseudonymized references;
- no PHI initially or synthetic-only test data.

Gate: security and resilience acceptance, restore drill, and no public PHI path.

### Phase 4 — approved read-only HIS/PACS pilot

Deliver:

- approved integration-engine handoff for TW Core FHIR and/or HL7 v2 using the
  PHCEP Spring internal normalizer;
- official TW Core package validation in addition to the PHCEP subset checks;
- verified patient/encounter matching;
- read-only approved observations and source references;
- PACS internal imaging reference;
- conflict/mismatch behavior and source timestamps;
- shadow-mode usability and accuracy review.

Gate: information owners and clinical governance approve a limited branch pilot.
No order, treatment or transfer write-back. A normalized or valid HL7/FHIR
message is not an EVT consultation request, clinical review or receiving-site
acceptance.

### Phase 5 — controlled live coordination pilot

Deliver:

- one approved receiving hub and a small source-branch group;
- monitored acknowledgement and transfer workflow;
- internal notifications plus mandatory telephone fallback;
- daily review during the pilot window;
- rollback, incident response and change-freeze plan.

Gate: hospital clinical, IT, security, privacy, quality and operations approval.

### Phase 6 — network expansion and outcome review

Deliver:

- additional branches after readiness evidence;
- performance and downtime dashboard;
- approved outcome/quality review;
- protocol/device/process refresh cycle;
- retirement of temporary manual workarounds.

Gate: repeated pilot success, branch readiness and formal change control.

## 15. Acceptance tests

### Workflow tests

- [ ] Source branch cannot submit an incomplete or unmatched patient context.
- [ ] Acknowledgment never changes state to accepted.
- [ ] Only an authorized principal/deputy can record the clinical outcome.
- [ ] Unauthorized branches cannot read, search or update the case.
- [ ] Wrong patient/encounter and stale version fail closed.
- [ ] One request ID cannot create two records or contradictory results.
- [ ] Conflicting retry is rejected and must be re-reviewed.
- [ ] Receiving-room or capacity update does not silently imply acceptance.
- [ ] Departure and arrival require separate authorized events.
- [ ] Cancellation and alternate pathway require coded reason and current version.

### Safety/resilience tests

- [ ] No notification, SSO, HIS, PACS or database outage delays the telephone
      fallback.
- [ ] Recovery cannot replay an uncertain action as a second clinical event.
- [ ] Audit events cannot be edited by ordinary clinical users.
- [ ] Service logs contain no names, identifiers, image links, free text or tokens.
- [ ] Public pages remain non-PHI and do not accept live case input.
- [ ] Branch, role, device and room permissions are re-tested after staff changes.
- [ ] Backup restore includes event ordering, audit and idempotency state.
- [ ] Security incident and privacy-breach escalation is rehearsed.

## 16. Decisions required from Taipei City Hospital

1. Who is the official sponsor and who formally appoints/confirms the principal
   EVT physician role?
2. Which branches are initial source branches, receiving branches and backup
   hubs?
3. Who is the principal and deputy for each branch and each on-call period?
4. Which angio suites support each approved procedure class, at what hours, and
   with which backup?
5. Which device classes and stock locations are available?
6. What is the current approved telephone/downtime tree?
7. Which HIS/PACS patient, encounter and imaging identifiers are authoritative?
8. Which fields constitute the minimum safe consultation packet?
9. Which internal messaging system can support monitored delivery and
   acknowledgment?
10. Which database, backup, hosting, monitoring and support model is approved?
11. What are the retention, access-review, incident and quality-review rules?
12. Which baseline metrics and pilot thresholds should be approved?

## 17. Initial configuration record

Do not publish values that belong in the private hospital service. Use this as a
completeness record only.

| Item | Status / owner |
| --- | --- |
| Principal EVT physician appointment | Proposed; not yet institutionally verified |
| Deputy / on-call roster | Required |
| Branch clinical leads | Required |
| Branch capability | Required |
| Angio room readiness owner | Required |
| Device class inventory owner | Required |
| SSO / identity owner | Required |
| HIS/PACS integration owner | Required |
| Internal notification owner | Required |
| Database/hosting owner | Required |
| Privacy/security approval | Required |
| Clinical protocol approval | Required |
| Transport approval and call tree | Required |
| Pilot population and rollback plan | Required |

## 18. HCP capability summary for review

> **Draft — hospital confirmation required**
>
> The proposed principal EVT physician role offers urgent acute-stroke EVT
> coordination, cerebral angiography and neurovascular intervention expertise,
> aneurysm and SAH neurovascular consultation, SDH-related coordination with
> neurosurgery, dural AV fistula intervention planning, and cross-branch
> multidisciplinary readiness support. All availability, privileges, site,
> equipment, imaging and patient-specific suitability must be verified through
> the approved hospital pathway. This public page is not an emergency contact
> route.

## 19. Relationship to other PHCEP modules

- The current acute-stroke triage remains a local decision-support aid and must
  not be connected to real patient data in public hosting.
- The NHI, LINE, screenshot and report modules are separate. They are not part of
  the live EVT case transport.
- The Spring bridge's security and testing patterns may be reused conceptually,
  but EVT needs its own hospital service and data model.
- `stroke-sheet` may be used only for synthetic workflow rehearsal until replaced
  by the internal service.
- The public EVT network page is an educational/capability directory, not a
  substitute for SSO, a clinical queue or a monitored call system.

## 20. Release rule

No phase becomes operational merely because code is present or tests pass. Every
phase requires:

1. named clinical and system owners;
2. written clinical and information-governance approval;
3. verified SSO/roles and minimum data;
4. synthetic and downtime testing;
5. rollback and incident procedures;
6. hospital-controlled deployment and support;
7. staff training and acceptance;
8. a dated change record and next review.
