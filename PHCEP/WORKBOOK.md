# PHCEP Operations Workbook

Use this workbook to understand, configure, operate, deploy, and hand over PHCEP.
It is an operations document, not a place to write credential values. Record
values only in the approved secret manager or Google Script Properties, then mark
the corresponding checkbox below.

> PHCEP is an assisted, clinician-reviewed workflow. It does not diagnose a
> patient, compute a clinical score automatically, submit an NHI form, or send a
> reply merely because information was imported.

## 1. Workbook rules and status

### Classification

| Label | Meaning |
| --- | --- |
| **Operational** | Reviewed path currently supported by the repository |
| **Optional adapter** | Implemented but not assumed to be active in production |
| **Pilot** | Synthetic or limited testing only; institutional approval is required |
| **Synthetic-only** | Never use real patient data |
| **Future change** | Requires a separately reviewed design and rollout |

### Non-negotiable controls

- Keep all secret values out of GitHub, Sheets, Forms, URLs, logs, tickets,
  screenshots, browser page data, and command history.
- Property names and resource IDs may appear in documentation; their values must
  still be handled according to the approved access policy.
- Keep the LINE webhook, NHI patient API, NHI Clinic Cloud, Screenshot Drop,
  stroke prototype, and report experiments isolated.
- Use synthetic data for every test and onboarding rehearsal.
- Confirm the exact owner, project, spreadsheet, Drive folder, LINE channel,
  Render service, and deployment before changing configuration.
- Never treat a healthy `/healthz` response as proof that LINE, Google, the
  database, or a clinical write path is working.

### How to complete this workbook

1. Read the component boundaries in section 3.
2. Select the use cases that are approved for your clinic.
3. Confirm every applicable name in section 6 privately.
4. Run the matching deployment checklist in section 7.
5. Complete the acceptance and rollback checklist in section 11.
6. Record only the release date, operator, and evidence location here. Store the
   evidence securely outside the repository if it contains private information.

## 2. Roles and quick start

### User roles

| Role | What they do | What they must not do |
| --- | --- | --- |
| Clinician | Reviews LINE rows, drafts, forms, DRAFT/PENDING records, and NHI fills | Must not edit Script Properties, upload code, approve unreviewed AI output, or auto-submit NHI |
| PHCEP operator | Runs setup, validates permissions, deploys approved releases, rotates secrets, checks backups | Must not expose diagnostic output containing patient data or credentials |
| GitHub deployer | Runs guarded PHCEP workflows and reviews sanitized reports | Must not use the unrelated Apps Script deployment workflow for PHCEP |
| NHI clinic owner | Provisions a clinic Sheet/receiver and manages members | Must not share a token, signing key, or Google file more broadly than approved |
| Developer | Changes tested code and documentation | Must not bypass setup guards, schema checks, human review, or production gates |
| Auditor | Reviews access, logs, retention, approvals, and recovery evidence | Must not request raw secret values for an audit |

### Public visitor quick start: GitHub Pages and LINE OA

1. Open <https://dreamcheap2000.github.io/Clinical-Medicine/>.
2. Use **LINE 官方帳號** or the large green button to open
   <https://lin.ee/UMzVQIl>.
3. Use **衛教文章** to search public education; no sign-in is required for the
   static articles and no patient data is collected there.
4. Use the collapsed **專業工具** navigation only when operating a clinical,
   coding, reimbursement or approved workflow.
5. Do not place symptoms, patient identity, images, passwords or urgent
   instructions on GitHub Pages. Use 119/hospital emergency routes for urgency.

### Clinician quick start: LINE OA

1. Open the approved PHCEP spreadsheet and the `LINE對話` sheet.
2. Confirm the row's question, source message, user name, and any private-media
   link. Do not copy identifiable data into another system.
3. Review `建議回覆選單` and `回覆草稿 (可編輯)`.
4. Edit the draft; suggestions and AI-assisted text are never final clinical
   advice by themselves.
5. If sending is approved, use the managed single-cell operation and wait for
   `操作狀態` / `回覆紀錄 (最新)`. Sending on edit remains disabled unless
   `CLINICIAN_SEND_ON_EDIT=true` was explicitly approved.
6. To preserve reviewed knowledge, use the managed collection approval flow.
   Collection is not automatic sending and does not create a clinical score.
7. If sending returns an error, preserve the row and inspect the safe status code;
   do not manually duplicate a message.

### Clinician quick start: screenshot notebook and LINE draft

1. Open the canonical PHCEP spreadsheet and choose
   **⚡ 臨床指令 → 🖼️ 開啟截圖／LINE 草稿工作區**.
2. Paste, drag or choose approved images. The shared notebook canvas supports
   text, sticky notes, checklists, tables, shapes, crop, ink, move, resize,
   layers, undo/redo and zoom.
3. Verify image content and names, then save only selected materials into an
   approved LINE Drive descendant. A whole-canvas save creates JSON and PNG in
   `LINE / Canvas`; it never overwrites an older canvas.
4. Select 1–5 saved files, choose the exact recent LINE target and click
   **加入 I 欄草稿**. This does not call the LINE send endpoint.
5. Return to `LINE對話`; review recipient, draft, file access and clinical
   content, then use the existing explicit confirmation/outbox workflow.
6. The separate Screenshot Drop app uses the same notebook but is Drive-only:
   it receives no LINE recipient list, write access or token.

### Clinician quick start: Google Forms

1. Use only an approved CDR or vitals invitation generated by PHCEP.
2. Confirm the intended recipient and form before sharing the link.
3. A form response is correlated by form ID and signed invitation; the system
   does not infer a patient from a similar name or free text.
4. Review `PHCEP表單紀錄`. Clinical scores belong in `PHCEP臨床評分` and remain
   human-entered.
5. A form URL or prefilled URL does not by itself prove anonymous access is
   enabled. The operator must test responder access privately.

### Clinician quick start: NHI

1. Use the approved browser assistant only on the expected NHI page.
2. Load a PENDING record. DRAFT rows are not served.
3. Review every filled field, especially identity, dates, diagnosis category,
   exam values, and missing data.
4. The assistant may fill the page but never submits or saves the NHI form.
5. Complete the NHI review/manual action in the approved NHI interface.
6. Mark Complete only after confirming the intended PHCEP workflow step.
7. For reverse extraction, preview conflicts and explicitly confirm insertion.
   A duplicate visit is a reminder, not permission to overwrite data.

## 3. Component map and source of truth

```mermaid
flowchart LR
  WEB["GitHub Pages public entry"] --> OA["LINE OA add-friend link"]
  WEB --> EDU["Public education"]
  LINE["LINE OA"] -->|"signed webhook"| GW["Render gateway /webhook"]
  GW -->|"APPS_SCRIPT mode"| GAS["Canonical PHCEP Apps Script"]
  GW -->|"optional SPRING_BOOT mode"| SB["Spring Boot internal adapter"]
  SB --> GAS
  GAS --> SH["PHCEP Google Sheet"]
  GAS --> DR["Private Drive media"]
  FORM["CDR / vitals Forms"] --> GAS

  NHI["NHI page / approved browser assistant"] -->|"patient bearer auth"| PG["Render /api patient routes"]
  PG -->|"signed, separate receiver"| NGS["NHI bound Apps Script"]
  NGS --> NSH["NHI patient Sheet"]

  EDGE["Edge extension"] --> CLOUD["NHI Clinic Cloud pilot"]
  CLOUD -->|"per-clinic signing key"| NGS2["Clinic Apps Script receiver"]
  NGS2 --> NSH2["Clinic Sheet"]
  CLOUD --> DB["PostgreSQL: identities, memberships, sessions, encrypted credentials"]

  OWNER["Owner-only browser"] --> SD["Screenshot Drop web app"]
  SD --> DR
```

### Systems and status

| Component | Repository location | Status | Source of truth / writes |
| --- | --- | --- | --- |
| PHCEP Sheets, Forms, Drive and LINE processing | `apps-script/` | Operational | Canonical PHCEP spreadsheet and durable Apps Script ledgers |
| Render LINE gateway | `gateway/` | Operational boundary | Verifies LINE; no independent clinical store |
| Spring Boot bridge | `spring-boot/` | Implemented optional adapter | Forwards unchanged LINE events and, when separately enabled, validates/pseudonymizes TW Core FHIR and HL7 v2 into an internal subset; no Sheet or public PHI writer |
| Public PHCEP portal | `index.html` + `portal/` + `data/portal_modules.json` | Public module directory | Shows HCP/patient/family/carer previews and opens approved tools/launch URLs; it is not authentication |
| NHI patient routes on Render | `gateway/patient-api.cjs` | Pilot | Bound NHI Apps Script is the locked writer |
| Direct NHI Google Sheets adapter | `gateway/patient-api.cjs` | Legacy read-only compatibility | Pending reads only; refuses completion/extraction writes |
| Workstation-local bridge | `local-patient/` | Synthetic pilot | Loopback to the same bound NHI receiver |
| NHI Clinic Cloud + Edge | `nhi-cloud/` | Independent deployable pilot | PostgreSQL metadata + clinic Sheet through signed receiver |
| Screenshot Drop | `screenshot-drop/` and shared `apps-script/Screenshots.gs` | Owner-only optional | Private Drive and optional private AI-memory Sheet |
| Stroke Sheet | `stroke-sheet/` | Synthetic-only | New isolated test spreadsheet |
| Report Assist / Vision Lab | `Report/report-assist/` and `Report/vision-lab/` | Synthetic/offline experiments | No production PHCEP or patient-store write |

The canonical Apps Script event ledger, nonce ledger, response outbox, Sheet IDs,
and Google Forms remain the durable state. A process-local Node, Java, or browser
cache is never a replacement for those records.

## 4. Approved use cases

| ID | Use case | Approved action | Human review point | Never automatic |
| --- | --- | --- | --- | --- |
| UC-01 | LINE text/media arrives | Verify LINE HMAC, sign an internal envelope, persist durable acceptance, append managed rows | Clinician reviews question, draft, and media | Diagnosis, reply, score, clinical decision |
| UC-02 | Clinician replies in Sheet | Select/edit an approved draft and perform the managed operation | Clinician confirms recipient and exact text | Duplicate retry or alternate backend switching |
| UC-03 | CDR/vitals Form response | Correlate signed invitation and actual Form ID, then record normalized response | Clinician reviews form answers and enters any clinical score | CDR calculation or treatment decision |
| UC-04 | HIS P8901B/P8902B import | Browser parses approved HIS columns and creates DRAFT rows | Operator reviews synthetic/authorized import and mapped fields | Sending clinical records to LINE or NHI |
| UC-05 | Fill NHI high-risk form | Approved userscript reads PENDING data and fills mapped controls | Clinician reviews all fields and manually uses NHI | NHI save, submission, category postback, or hidden overwrite |
| UC-06 | Reverse extraction from NHI | Preview, conflict check, and signed DRAFT insertion | Clinician confirms preview and enrollment date | Overwrite of an existing row |
| UC-07 | HaH assistance | Read a PENDING HaH record or create a DRAFT extraction row | Clinician reviews identity and every mapped field | NHI save or submission |
| UC-08 | Screenshot Drop | Save owner-pasted images/text into approved Drive groups; optional AI request | Owner reviews file, provider, prompt, answer, and clinical implications | Upload-triggered AI, diagnosis, sending, or automatic overwrite |
| UC-09 | Stroke Sheet prototype | Exercise versioned synthetic coordination events | Test operator checks every state transition | Real patient use |
| UC-10 | Report Assist / Vision Lab | Create synthetic drafts or evaluate reviewed synthetic detections | Professional review for every sentence and model region | PACS connection, patient upload, final report, normality claim |

## 5. Daily and operator workflows

### A. LINE processing: end-to-end trace

Use a request-specific safe correlation such as deployment version, test time, and
safe status code. Do not paste raw LINE data.

1. **LINE:** Sends exact request bytes and `X-Line-Signature` to
   `https://YOUR_GATEWAY/webhook`.
2. **Render:** Verifies HMAC before parsing, limits raw body to 1 MiB and events
   to 100, then selects exactly one configured backend.
3. **Internal envelope:** Render signs the canonical request bytes with
   `GATEWAY_SIGNING_SECRET`, never `LINE_CHANNEL_SECRET`.
4. **Apps Script or Spring:** Rejects malformed, expired, replayed, or
   mis-signed transport before accessing patient state.
5. **Canonical Apps Script:** Acquires the Script lock, persists the nonce hash,
   checks the durable event ledger, accepts the event, and records managed
   rows/outbox state.
6. **Clinician:** Reviews and approves any outbound action.

### B. NHI patient workflow

1. Import approved HIS records or create DRAFT rows through the bound script menu.
2. Review and promote only completed, approved rows to `PENDING`.
3. Use the approved assistant to load the top-most PENDING row.
4. Fill the NHI page without submitting it.
5. Clinician verifies and manually completes the NHI action.
6. Mark PHCEP Complete only after the workflow action is confirmed.
7. Reverse extraction uses Preview → Review → Extract and creates a new DRAFT row.

### C. NHI Clinic Cloud onboarding

1. Deploy a new service/database; do not reuse the LINE Render service or
   credentials.
2. Configure Google OAuth, exact redirect URI, PostgreSQL, extension IDs, and an
   external-data approval gate.
3. A clinic owner creates/connects one owned Sheet.
4. The owner copies the reviewed receiver files into the bound Apps Script project.
5. The owner generates a clinic key, stores it in
   `NHI_GATEWAY_SIGNING_SECRET`, and connects the `/exec` URL.
6. Admins invite members by verified Google email.
7. `CLINICAL_DATA_ENABLED=true` is used only after approval and synthetic
   end-to-end tests.

## 6. Secrets and properties inventory

Names are safe to document. Values are not. “Resource ID” means an identifier
that still requires controlled access and sharing review, not an authorization
credential.

Run `workflow/PropertyInventory.gs` as `printPropertyInventory()` separately in
each Apps Script project. The report redacts values, marks missing/empty entries,
and hides private dynamic property names.

### 6.1 GitHub repository configuration

#### PHCEP code-only deployment workflow

| Name | Kind | Required by | Purpose |
| --- | --- | --- | --- |
| `CLASPRC_JSON` | GitHub Secret | `.github/workflows/phcep-code-deploy.yml` | Authorized clasp OAuth credentials, normalized to an ephemeral private file |
| `CLASP_SCRIPT_ID` | GitHub Secret | PHCEP code deploy | Exact trusted PHCEP Apps Script project ID |
| `CLASP_DEPLOYMENT_ID` | GitHub Secret | PHCEP code deploy | Existing PHCEP web-app deployment to update |

#### PHCEP manual layout workflow

| Name | Kind | Purpose |
| --- | --- | --- |
| `PHCEP_CLASPRC_JSON` | Secret | OAuth credentials for the reviewed manual deployment |
| `PHCEP_SCRIPT_ID` | Repository variable | Source/target script identity |
| `PHCEP_EXPECTED_SCRIPT_ID` | Repository variable | Independent target pin; must match the approved project |
| `PHCEP_SPREADSHEET_ID` | Repository variable | Expected PHCEP spreadsheet |
| `PHCEP_OAUTH_CLIENT_ID` | Repository variable | OAuth client identity check |
| `PHCEP_PREFLIGHT_SOURCE_SHA256` | Repository variable | Optional required source pin for apply after a reviewed dry run |

#### PHCEP monitor workflow

| Name | Kind | Purpose |
| --- | --- | --- |
| `PHCEP_MONITOR_APPS_SCRIPT_URL` | Secret / protected setting | Exact PHCEP canonical `/exec` URL for the unsigned invalid-envelope authorization probe |
| `CLASP_SCRIPT_ID` | Existing GitHub Secret | Also supplies the email button's Apps Script editor project link; do not substitute the web-app deployment ID |
| `PHCEP_REAUTH_SMTP_HOST`, `PHCEP_REAUTH_SMTP_PORT` | Repository variables | Optional owner alert: hostname enables email; port 587 (STARTTLS, default) or 465 (TLS) |
| `PHCEP_REAUTH_SMTP_USER`, `PHCEP_REAUTH_SMTP_PASSWORD` | Secrets | Dedicated credentials for the approved email relay; Gmail requires an app password, not the normal account password |
| `PHCEP_REAUTH_EMAIL_FROM`, `PHCEP_REAUTH_EMAIL_TO` | Secrets | Relay-approved sender and a single private deployment-owner mailbox |

GitHub supplies `GITHUB_OUTPUT`; the probe writes only a fixed 403 flag there,
not the deployment URL. See [owner email setup and delivery testing](workflow/MONITORING.md#personal-gmail-setup).
The manual `send_test_email` input defaults to false and requests one labeled
test email without revoking Google access.

#### GitHub guard rules

- Use **PHCEP code-only deployment** or **PHCEP manual layout deployment**.
- The code-only workflow accepts only the reviewed remote property helper files,
  backs them up before upload, excludes them from the anonymous LINE version, and
  requires the separate version-36 backup deployment to remain listed. Confirm
  that deployment remains owner-only; never select it as the LINE target.
- The only accepted web-app manifest transition is the reviewed owner-only editor
  HEAD to anonymous LINE deployment setting. Any other manifest drift blocks
  deployment.
- Apps Script triggers run editor HEAD; uploading source can change their handlers
  even though the workflow does not modify trigger configurations.
- Never use `.github/workflows/deploy-apps-script.yml` to upload the unrelated
  top-level `apps-script/` source into the PHCEP project. Its guard exists to
  prevent that overwrite.
- Dispatch only from `main`, use the exact confirmation word, and review the
  sanitized report/artifact before approval.
- GitHub Actions secrets are not automatically copied into Render, Spring, or
  Apps Script Script Properties.

### 6.2 Canonical PHCEP Apps Script project

| Property | Class | Required / state |
| --- | --- | --- |
| `SPREADSHEET_ID` | Resource ID | Required; setup may store a newly created/reused approved Sheet |
| `LINE_CHANNEL_SECRET` | Secret | Required; matches Render only for LINE HMAC verification; alias `CHANNEL_SECRET` |
| `GATEWAY_SIGNING_SECRET` | Secret | Required, at least 32 random non-whitespace characters, distinct from `LINE_CHANNEL_SECRET`; matches Render/Spring |
| `LINE_CHANNEL_ACCESS_TOKEN` | Secret | Required for LINE profile/media/push; alias `CHANNEL_ACCESS_TOKEN` |
| `IMAGE_FOLDER_ID` | Resource ID | Required/private; alias `DRIVE_FOLDER_ID` |
| `TRUSTED_EDITOR_EMAILS` | Allowlist | Required; comma-separated approved clinician emails |
| `CLINICIAN_SEND_ON_EDIT` | Safety flag | Default off; set `true` only after explicit approval |
| `AI_CURATED_QA_OPT_IN` | Safety flag | Default off; enables the reviewed curation routine only |
| `PHCEP_SUGGESTION_LIMIT` | Integer | Optional 1–10, default 5 |
| `GEMINI_API_KEY` | Secret | Optional for approved main-project AI feature; missing key must make no network request |
| `REPLY_LIBRARY_FOLDER_ID` | Resource ID | Optional override; otherwise the reviewed project fallback remains |

#### Managed CDR and vitals properties

Each of `CDR` and `VITALS` uses the same suffixes. Setup creates or validates
these; do not point them to arbitrary resources manually.

| Suffix | Example names | Purpose |
| --- | --- | --- |
| `_FORM_ID` | `CDR_FORM_ID`, `VITALS_FORM_ID` | Actual Google Form ID |
| `_FORM_URL` | `CDR_FORM_URL`, `VITALS_FORM_URL` | Reused/published URL |
| `_LINE_ITEM_ID` | `CDR_LINE_ITEM_ID`, `VITALS_LINE_ITEM_ID` | Actual hidden/correlation text item ID |
| `_TOKEN_ITEM_ID` | `CDR_TOKEN_ITEM_ID`, `VITALS_TOKEN_ITEM_ID` | Actual signed-invitation item ID |
| `_RESPONSE_SHEET_ID` | `CDR_RESPONSE_SHEET_ID`, `VITALS_RESPONSE_SHEET_ID` | Actual linked response sheet ID |
| `_PROVISION_STAGE` | `CDR_PROVISION_STAGE`, `VITALS_PROVISION_STAGE` | Setup progress |
| `_PROVISION_STEP` | `CDR_PROVISION_STEP`, `VITALS_PROVISION_STEP` | Resumable form-building step |
| `_RAW_RESPONSE_BACKUP_ID` | `CDR_RAW_RESPONSE_BACKUP_ID`, `VITALS_RAW_RESPONSE_BACKUP_ID` | Backup sheet before managed raw-response detachment |
| `_RAW_RESPONSES_DISABLED` | `CDR_RAW_RESPONSES_DISABLED`, `VITALS_RAW_RESPONSES_DISABLED` | Detachment/state marker |

Legacy CDR URL aliases are `GOOGLE_FORM_URL` and `GOOGLE_FORM_BASE_URL`.
Per-editor Drive selection state uses `PHCEP_DRIVE_TARGET_<digest>`. The property
name contains a digest, not an editor email, and the inventory redacts unknown
dynamic names.

### 6.3 Render PHCEP gateway environment

| Name | Class | Required / purpose |
| --- | --- | --- |
| `PORT` | Runtime | Usually supplied by Render; local default 8080 |
| `LINE_CHANNEL_SECRET` | Secret | Required for LINE webhook HMAC; same value as the canonical Apps Script/Spring separation check |
| `GATEWAY_SIGNING_SECRET` | Secret | Required internal HMAC key, at least 32 characters, no whitespace/placeholders, distinct from LINE and patient secrets |
| `PHCEP_BACKEND_MODE` | Enum | Explicit `APPS_SCRIPT` or `SPRING_BOOT` for preflight; runtime fallback is `APPS_SCRIPT` |
| `PHCEP_APPS_SCRIPT_URL` | Endpoint | Canonical LINE Apps Script `https://script.google.com/macros/s/<id>/exec` |
| `PHCEP_SPRING_BOOT_URL` | Endpoint | Internal HTTPS endpoint ending exactly in `/internal/events` |
| `PATIENT_API_ENABLED` | Safety flag | `true` or `false`; disabled unless patient configuration and approval are ready |
| `HAH_API_ENABLED` | Safety flag | `true` or `false`; requires patient API with Apps Script backend |
| `PATIENT_API_TOKEN` | Client bearer secret | At least 32 non-whitespace random characters; distinct from all signing secrets; held by the approved clinician/browser |
| `PATIENT_BACKEND` | Enum | `APPS_SCRIPT` for locked writes; `GOOGLE_SHEETS` is legacy read-only |
| `PHCEP_PATIENT_APPS_SCRIPT_URL` | Endpoint | Separate bound NHI receiver `/exec`; must not equal the LINE `/exec` URL |
| `PATIENT_APPS_SCRIPT_SIGNING_SECRET` | Secret | Separate server-to-server HMAC key for the NHI receiver, at least 32 characters |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Secret | Direct Sheets mode only; approved service-account JSON |
| `GOOGLE_SHEET_ID` | Resource ID | Direct Sheets mode only |
| `GOOGLE_SHEET_TAB` | Configuration | Direct Sheets mode only; default `NHI高血脂個案` |
| `GOOGLE_API_KEY` | Unused | Do not configure; an API key does not authorize a private patient Sheet |

Render validation:

```powershell
Set-Location PHCEP\gateway
npm run validate:config
```

This command prints PASS/FAIL by variable name and never prints a secret value.
It checks syntax and presence only. It cannot prove Google permissions or that
values stored in separate systems actually match.

### 6.4 Bound NHI patient / HaH Apps Script project

| Property | Class | Purpose |
| --- | --- | --- |
| `NHI_PATIENT_SHEET_ID` | Resource ID | Exact bound/approved patient spreadsheet for web-app calls without an active UI |
| `NHI_PATIENT_LAST_ROW_ID` | Runtime counter | Monotonic row ID; never reset, reuse, or treat as a physical row number |
| `NHI_GATEWAY_SIGNING_SECRET` | Secret | Matches Render `PATIENT_APPS_SCRIPT_SIGNING_SECRET` |
| `HAH_DATA_ENABLED` | Safety flag | Exactly `true` to permit HaH actions; independently default-off |
| `NHI_PATIENT_SHEET_TAB` | Legacy | Historical importer property; current script uses the reviewed tab name in code |

`NHI_PATIENT_LAST_ROW_ID` may exist in legacy **Document Properties**. Setup
migration reads that value once; the current counter belongs in Script Properties.

### 6.5 Workstation-local NHI bridge

| Name | Required / purpose |
| --- | --- |
| `LOCAL_PATIENT_ENABLED` | Must be exactly `true` for the approved synthetic/local test |
| `LOCAL_HAH_ENABLED` | `true` or `false`; separate HaH gate |
| `PATIENT_BACKEND` | Must be `APPS_SCRIPT` |
| `PATIENT_API_TOKEN` | Separate local clinician token |
| `PHCEP_PATIENT_APPS_SCRIPT_URL` | Approved bound NHI `/exec` |
| `PATIENT_APPS_SCRIPT_SIGNING_SECRET` | Same value as the receiver `NHI_GATEWAY_SIGNING_SECRET` |

The local bridge binds only to `127.0.0.1:48321`. A loopback listener does not
protect against malicious local processes or extensions. The pilot is not a
replacement for hospital identity, endpoint protection, audit, or approval.

### 6.6 NHI Clinic Cloud service

| Name | Class | Purpose |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | Endpoint | Exact HTTPS Render origin; no query/credentials/trailing path |
| `DATABASE_URL` | Secret | PostgreSQL connection URL with TLS requirements |
| `DATA_ENCRYPTION_KEY` | Secret | Base64 canonical 32-byte AES key; losing it prevents decryption |
| `GOOGLE_CLIENT_ID` | OAuth configuration | Google Web application client ID |
| `GOOGLE_CLIENT_SECRET` | Secret | Google OAuth client secret |
| `EXTENSION_IDS` | Allowlist | Comma-separated exact Edge extension IDs, no wildcards |
| `CLINICAL_DATA_ENABLED` | Safety flag | Default false; blocks every clinical route when disabled |
| `PORT` | Runtime | Render-supplied listener port |

Clinic receiver signing keys, OAuth refresh credentials, session hashes, and
membership data are stored through the reviewed database/seal design. They are
not Render environment variables and must not be copied to the browser.

### 6.7 Screenshot Drop project

| Name | Class | Purpose |
| --- | --- | --- |
| `SCREENSHOT_OWNER_EMAIL` | Owner allowlist | Exact active/effective Google account for owner-only access |
| `SCREENSHOT_FOLDER_ID` | Resource ID | Optional override for the approved LINE Drive folder; validated before use |
| `CGU_API_KEY` | Secret | Optional approved CGU/campus model credential |
| `GEMINI_API_KEY` | Secret | Optional Google Gemini credential, separate provider handling |
| `CGU_MODEL` | Model configuration | Selected model ID |
| `SCREENSHOT_GOOGLE_MODELS` | Cached state | Rebuildable Google model ID list; not a credential |
| `SCREENSHOT_MEMORY_SHEET_ID` | Resource ID | Private owner-only AI-memory spreadsheet |

The `SCREENSHOT_OWNER_EMAIL` is an access decision, not a guarantee of Google
sharing. Recheck web-app execute/access mode, Drive permissions, memory-sheet
privacy, and providers' data-processing terms.

### 6.8 Stroke Sheet and workflow helpers

| Name | Project | Purpose |
| --- | --- | --- |
| `STROKE_SYNTHETIC_SPREADSHEET_ID` | Stroke Sheet | Binding for a new synthetic-only prototype sheet |
| `PROPERTY_BACKUP_OWNER_EMAIL` | Property backup helper | Restricts encrypted property backup export and recovery UI to its owner |

### 6.9 Spring Boot internal adapter

| Name | Class | Purpose |
| --- | --- | --- |
| `PORT` | Runtime | Spring listener, default 8080; deploy behind internal HTTPS |
| `LINE_CHANNEL_SECRET` | Secret | Separation check only; Spring does not replace LINE public HMAC validation |
| `GATEWAY_SIGNING_SECRET` | Secret | Authenticates the exact signed envelope from Render |
| `PHCEP_APPS_SCRIPT_URL` | Endpoint | Canonical Apps Script deployment used for one downstream POST attempt |
| `PHCEP_INTEROPERABILITY_ENABLED` | Safety flag | Exactly `true` or `false`; default false |
| `PHCEP_INTEROPERABILITY_SIGNING_SECRET` | Secret | At least 32 random characters; authenticates internal FHIR/HL7 normalization envelopes |
| `PHCEP_INTEROPERABILITY_PSEUDONYM_SECRET` | Secret | Separate 32-byte HMAC key for patient/encounter/message pseudonyms |
| `PHCEP_INTEROPERABILITY_ALLOWED_SOURCES` | Allowlist | Comma-separated exact HIS/PACS/integration-engine source IDs; no wildcard |
| `PHCEP_INTEROPERABILITY_TW_CORE_VERSION` | Version pin | Must be `1.0.0` for this adapter release |

Spring reads secrets only from its deployment environment/secret manager. Do not
pass credentials as command-line Java properties, application arguments, or
repository configuration files.

The interoperability endpoints are an internal normalization boundary, not a
FHIR server. See [Spring Boot interoperability guide](spring-boot/INTEROPERABILITY.md)
for supported TW Core 1.0.0 / FHIR R4.0.1 profiles, HL7 ADT/ORU support, MLLP
handoff, full-validator and durable-audit requirements, minimum-data behavior,
and production network controls.

### 6.10 Browser-held credentials

| Deployment | Credential held in the browser | Limits |
| --- | --- | --- |
| Render Tampermonkey prototype | `PATIENT_API_TOKEN` | Sent only to the configured HTTPS gateway; not an Apps Script or Google credential |
| Local bridge userscript | Separate local `PATIENT_API_TOKEN` | Sent only to loopback; not shared with Render |
| NHI Clinic Edge extension | Short-lived product bearer session | Held by the background extension, not page scripts; signing keys never enter content scripts |

Clear clinician tokens, extension sessions, and patient cache when revoking
access or leaving a shared workstation. Clearing a token does not automatically
remove Render/Google credentials or revoke Google consent.

### 6.11 PHCEP portal launch configuration

| Browser setting | Scope | Safety boundary |
| --- | --- | --- |
| `phcep_portal_role_preview` | Local role label | Preview only; never grants HCP/patient/family/carer access |
| `phcep_portal_launches` | Approved Google Sheet / Apps Script URLs | URLs only; never store a bearer token, API key, password, consent or patient identifier |

The public portal is one entry point for non-PHI navigation. Actual module
authorization must remain on an internal service. Only the HCP preview shows the
private launcher-URL settings. An optional Google account connection stores
the two launcher URLs in that account's Drive app-data folder. The first setup
requires entering and saving the URLs once; a later device must connect the same
Google account to load them. Existing browser-local entries can be imported with
「帶入本機入口」 and explicitly saved to the account. Account tokens are held only in page memory, so a
reload requires reconnecting. Signing out clears the account settings from page
memory; existing browser-local settings remain separate.

The web OAuth client must authorize the portal origin and its Google Cloud
project must enable Drive and Sheets APIs. Google consent grants `drive.appdata`
and `spreadsheets.readonly`; the latter permits read access to spreadsheets even
though this portal requests only sheet titles and IDs. OAuth consent/testing and
verification requirements apply. The selected Sheet must contain `LINE對話`;
its actual tab ID is resolved on account load and save, rather than inferred
from tab order. An inaccessible or missing tab stops the account operation.
The Screenshot Drop URL must be checked against the actual owner-only deployment;
the portal cannot determine whether a deployment is the latest. These links do
not grant Google access or replace the separate service permissions.

## 7. Deployment workbooks

### 7.1 Canonical Apps Script: first deployment

- [ ] Select a dedicated authorized Apps Script project.
- [ ] Confirm the upload is only the allowlisted files in `apps-script/`;
  do not upload `.gs.txt`, test files, gateway code, Java code, or the unrelated
  top-level `apps-script/`.
- [ ] Copy `.clasp.json.example` to `.clasp.json` only if local clasp is
  approved; `.clasp.json` remains ignored.
- [ ] Set required Script Properties without printing their values.
- [ ] Run `validatePHCEPConfiguration()` in the authorized editor.
- [ ] Run `setupPHCEP()` once and inspect the returned IDs privately.
- [ ] Confirm trusted editor emails, Sheet protections, private Drive, Forms,
  installable triggers, and response-sheet association.
- [ ] Deploy a versioned web app executing as the approved owner.
- [ ] Follow Google redirect semantics and confirm an unsigned `{}` request gets
  `{"ok":false,"error":"INVALID_ENVELOPE"}` rather than an authorization page.
- [ ] Update the Apps Script versioned deployment after every source change.

### 7.1.1 Screenshot-to-LINE portal step

- [ ] Use the canonical PHCEP spreadsheet menu; the standalone Screenshot Drop
      remains Drive-only and does not receive a LINE token or target list.
- [ ] Save screenshots/text to the reviewed LINE folder.
- [ ] In the PHCEP screenshot modal, select 1–5 saved files and the exact LINE
      conversation.
- [ ] Confirm the result only appended file links to the I-column draft and did
      not call the LINE send endpoint.
- [ ] Reopen/review the exact conversation, recipient and draft in `LINE對話`.
- [ ] Use the existing confirmation/outbox flow for the actual send.
- [ ] Configure the public portal's local launcher URLs only in HCP settings;
      never publish deployment URLs through a committed configuration file unless
      separately approved.

### 7.2 Render: LINE gateway

- [ ] Root Directory: `PHCEP/gateway`.
- [ ] Build: reviewed lockfile with `npm ci --ignore-scripts` (or approved
  equivalent).
- [ ] Start: `npm start`.
- [ ] Runtime: Node 22+.
- [ ] Configure core variables in section 6.3.
- [ ] Run `npm run validate:config` with the intended runtime environment.
- [ ] Configure `/healthz`, TLS, request logs, rate limiting/proxy behavior,
  and outbound restrictions.
- [ ] In LINE Developers, configure exactly one webhook
  `https://YOUR_GATEWAY/webhook`.
- [ ] Disable unintended auto-replies and ensure redelivery settings match the
  approved operating policy.
- [ ] Verify LINE's signed empty `events: []` request returns 200 but creates no
  conversational row.
- [ ] Send one nonclinical synthetic text message and observe safe gateway,
  Apps Script, and Sheet evidence at the same time.

### 7.3 Render: patient routes

- [ ] Keep `PATIENT_API_ENABLED=false` until every patient setting is valid.
- [ ] Prefer `PATIENT_BACKEND=APPS_SCRIPT`; direct Sheets mode cannot write.
- [ ] Use a separate patient token and separate NHI receiver signing secret.
- [ ] Confirm `PHCEP_PATIENT_APPS_SCRIPT_URL` is not the LINE deployment URL.
- [ ] Test unauthorized, invalid body, redirect, rate-limit, projection, PENDING,
  Complete, Preview, and Extract behavior with synthetic records.
- [ ] Confirm the browser receives mapped fields only; no phone, unknown column,
  signing key, Google token, or nested extra field is returned.
- [ ] Enable only approved patient routes; redeploy and repeat the liveness plus
  functional tests.

### 7.4 PHCEP code-only GitHub release

- [ ] Merge and review the source on the protected main branch.
- [ ] Confirm the exact PHCEP script target and existing deployment in protected
  GitHub Secrets.
- [ ] Dispatch **PHCEP code-only deployment** and type `DEPLOY`.
- [ ] Let the workflow run local tests before any Google access.
- [ ] Review the backup/version/upload verification and sanitized summary.
- [ ] Confirm `Screenshots.gs`, `ScreenshotDrafts.gs`, `CanvasFormat.gs`,
  `ScreenshotInbox.html` and `UI.gs` were included when the screenshot changed.
- [ ] Confirm no schema/setup migration was run by this workflow.
- [ ] Run the post-deployment monitor and synthetic functional test.
- [ ] If uncertain, keep traffic paused and use the documented rollback process;
  do not repeatedly deploy unreviewed versions.

### 7.4.1 GitHub Pages public release

- [ ] Merge the reviewed portal source into `main`; the Pages workflow deploys
  only the `main` branch.
- [ ] Confirm the Pages workflow artifact uploads `PHCEP/`.
- [ ] Open the live site and verify the LINE button targets exactly
  `https://lin.ee/UMzVQIl`.
- [ ] Verify public education remains available and stroke/NHI/settings begin
  under collapsed **專業工具** navigation.
- [ ] Verify the public page shows no form, patient input, private URL, token or
  screenshot.

### 7.5 PHCEP manual layout release

- [ ] Confirm the main-branch commit and exact resource targets.
- [ ] Dispatch with `APPLY` and `dry_run=true`.
- [ ] Download/review the sanitized report privately.
- [ ] Record the source preflight hash variable only after a reviewed dry run.
- [ ] Re-dispatch apply only when the preview, source, spreadsheet, and
  authorization targets match.
- [ ] Review the final sanitized artifact and verify the expected Sheet/Form
  metadata without exposing row contents.

### 7.6 Spring Boot bridge rollout (implemented, optional)

The code exists, but it is not proof that Spring is deployed or active.

1. Build and test:

   ```powershell
   mvn -f PHCEP\spring-boot\pom.xml verify
   ```

2. Deploy the adapter behind approved internal HTTPS. Only the Render gateway
   calls it; do not configure LINE to call Spring directly.
3. Configure `PORT`, `LINE_CHANNEL_SECRET`, `GATEWAY_SIGNING_SECRET`, and
   `PHCEP_APPS_SCRIPT_URL` in Spring's secret manager.
4. Validate the adapter's strict envelope, timestamp, UUID, 1 MiB body,
   redirect, and response behavior with its tests.
5. Set Render `PHCEP_SPRING_BOOT_URL`.
6. During a maintenance window, set Render
   `PHCEP_BACKEND_MODE=SPRING_BOOT`; retain the same canonical Apps Script URL
   and signing secret in Spring.
7. Confirm one synthetic LINE message through Render → Spring → Apps Script,
   including durable replay and no duplicate effects.
8. Keep `APPS_SCRIPT` rollback available by changing only the gateway backend
   mode after coordinated validation.

Future Java work must preserve the same signed contract and Apps Script ledger.
Moving durable clinical storage out of Apps Script is a new architecture and
requires a separate migration, recovery, privacy, and approval plan.

### 7.6.1 TW Core FHIR / HL7 normalization rollout

- [ ] Keep `PHCEP_INTEROPERABILITY_ENABLED=false` during ordinary LINE service use.
- [ ] Deploy on a private internal network; never expose the interop endpoints on
      GitHub Pages, the public Render gateway, LINE or a public Apps Script URL.
- [ ] Use distinct interoperability signing and pseudonym keys, exact source
      allowlist, private TLS/mTLS and an approved integration engine.
- [ ] Run the official TW Core package validator in addition to PHCEP's
      profile/minimum-data normalizer.
- [ ] Terminate HL7 MLLP at the approved integration engine; generate ACK/NAK and
      durable queue there, not in this HTTP adapter.
- [ ] Connect a durable, append-only audit sink. The built-in safe log is not a
      substitute for hospital retention or incident response.
- [ ] Verify synthetic patient/encounter identity matching, wrong-source, stale,
      duplicate, embedded-data, external-reference and tamper cases.
- [ ] Keep names, free-text reports and images out of the normalized PHCEP
      response. Store DICOM/PDF data only in authorized HIS/PACS systems.
- [ ] Connect the normalized response to a separate authorized EVT clinical
      service only after RBAC, transaction, idempotency, consent/purpose-of-use,
      retention, downtime and rollback approval.

### 7.7 NHI Clinic Cloud release

- [ ] Use a new Render service and PostgreSQL database.
- [ ] Set `CLINICAL_DATA_ENABLED=false` initially.
- [ ] Configure Google OAuth redirect exactly as
  `https://YOUR_NEW_SERVICE/auth/callback`.
- [ ] Back up `DATA_ENCRYPTION_KEY` through the approved secret-management
  process before first user data.
- [ ] Run schema migration once and for future reviewed schema changes.
- [ ] Build/publish the Edge extension with only exact store/installed IDs.
- [ ] Test two synthetic clinics, denied cross-clinic access, login replay,
  member revocation, receiver mismatch, and extraction idempotency.
- [ ] Approve data processing, OAuth verification, retention, endpoint
  protection, offboarding, and key rotation before enabling clinical routes.

## 8. Monitoring and troubleshooting

### Safe evidence

Collect only:

- deployment/revision or commit identifier;
- timestamp and test label;
- HTTP status;
- fixed reason/error code;
- component name;
- expected versus actual synthetic action;
- authorized resource identity confirmation.

Never paste:

- request or response bodies;
- LINE user IDs, message IDs, patient records, media URLs;
- X-Line-Signature, bearer tokens, HMAC signatures, nonce envelopes;
- Apps Script executions with private input/output;
- Google service-account JSON, OAuth refresh tokens, API keys, or
  `DATA_ENCRYPTION_KEY`.

### Render / Apps Script decision tree

1. **No gateway outcome log:** Check LINE webhook delivery, exact `/webhook`
   route, deployed revision, and proxy routing.
2. **404 `method_path_mismatch`:** Method, URL, query, or webhook path is wrong.
3. **401 `signature_failed`:** LINE secret/request bytes do not match; do not
   switch to the patient token or gateway signing key.
4. **502 with network/timeout:** Check selected backend URL, internal DNS/TLS,
   Render/Spring service, Apps Script availability, and timeout budget.
5. **502 `backend_rejected`:** Read the allowlisted code only:
   `CONFIGURATION`, `AUTHENTICATION`, `EXPIRED`, `INVALID_ENVELOPE`,
   `INVALID_PAYLOAD`, `REPLAY`, `BUSY`, `MEDIA_FAILED`, or
   `ACCEPTANCE_FAILED`.
6. **Apps Script 403/HTML:** Check owner authorization and exact `/exec`
   deployment. An unsigned invalid envelope is the transport authorization
   probe; it must never require a Sheet write.
7. **200 Verify but no row:** This is expected for `events: []`. Send a fresh
   synthetic message to test ingestion.
8. **Rows appear but LINE Verify is slow:** Durable ingestion may be healthy;
   latency is a separate gateway/backend response-time issue.

### Patient API safe error classes

- 400: exact shape/action/row or date invalid
- 401: clinician bearer authentication failed
- 403: clinical-data or provider gate disabled
- 404: approved row/record not found
- 409: conflict, replay, status, preview, or locked-write condition
- 413: bounded payload exceeded
- 415: unsupported content encoding/type
- 429: rate limit
- 502: backend unavailable or invalid upstream contract
- 503: explicitly disabled, not configured, or locked writer unavailable

### Scheduled monitor

`phcep-monitor.yml` checks:

1. gateway `/healthz`; and
2. an unsigned Apps Script invalid-envelope response.

It does not send a clinical message or prove Sheet writes. Follow a monitor
failure with the runbook above and a synthetic functional test before concluding
that clinical ingestion is unavailable.

## 9. Secret rotation and recovery

### Coordinated LINE/gateway rotation

1. Schedule a maintenance window and pause the approved webhook path.
2. Back up current settings through the approved secret/property backup method.
3. Update all holders of `GATEWAY_SIGNING_SECRET` together: Render, canonical
   Apps Script, and Spring if active.
4. Rotate `LINE_CHANNEL_SECRET` separately and update every holder that verifies
   LINE. Do not reuse either value for the other role.
5. Redeploy/restart services and update versioned Apps Script code only when
   source changed.
6. Run configuration checks and a synthetic Verify/message test.
7. Resume traffic only after durable acceptance and expected Sheet evidence.

Rotation is coordinated, not globally atomic. A partial update causes temporary
authentication failure; use a documented maintenance window.

### NHI receiver rotation

1. Pause the corresponding approved patient workflow.
2. Generate a new random receiver key.
3. Update bound Script Property `NHI_GATEWAY_SIGNING_SECRET` and Render
   `PATIENT_APPS_SCRIPT_SIGNING_SECRET` under the same change.
4. Revalidate pending, completion, preview, extraction, and replay protection.
5. Do not change `PATIENT_API_TOKEN` unless the clinician client credential is
   intentionally being revoked/reissued.

### Property backup

`workflow/PropertyBackup.gs` encrypts exported Script Properties in the browser.
It is owner-gated and does not provide a general emergency bypass.

- Store the encrypted artifact and password through separate approved channels.
- Never commit the encrypted backup if policy treats it as sensitive material.
- Restore a property only after confirming the project, owner, resource target,
  and rotation date.
- Re-run configuration inventory and synthetic tests after recovery.

### NHI Clinic Cloud key recovery

`DATA_ENCRYPTION_KEY` is a stable recovery key, not a disposable cache. Before
production use, establish:

- encrypted off-service backup;
- two-person recovery access;
- key-compromise and revocation procedure;
- database backup/restore drill;
- user offboarding, Google consent, and Sheet-sharing checklist.

## 10. Optimization and capacity notes

Current low-risk optimizations are designed to preserve behavior:

- Render preflight and runtime now use the same non-whitespace, non-placeholder
  secret checks.
- Patient bearer, LINE, gateway, and patient-receiver secrets are required to
  stay distinct.
- Patient Apps Script and LINE Apps Script deployments are rejected as the same
  endpoint when the shared gateway knows both.
- Nonce and outbox duplicate checks use exact one-column Apps Script text finds
  rather than downloading all historical rows.
- Drive folder overrides can be configured as validated Script Properties while
  preserving reviewed project defaults.
- The Property Inventory covers the main PHCEP, NHI, Screenshot Drop, stroke,
  and backup projects without printing values.

Operational limits remain:

- LINE ingress: 1 MiB raw body and at most 100 events.
- Gateway successful/error backend body cap: 16 KiB.
- Patient backend response cap: 1 MiB.
- Spring ingress envelope: 1,400,000 bytes and 1 MiB decoded payload.
- Google ContentService redirects: only the reviewed result GET; never re-post a
  signed body or credentials.
- Drive reply library: 200 folders, 2,000 files, and 120-second indexing budget.
- Screenshot uploads: PNG/JPEG up to 5 MiB; owner-only.
- AI memory: 5,000 requests before private archival.

Do not raise a limit to hide a workload problem. Review whether the data flow,
retention, indexing, or deployment architecture is appropriate first.

## 11. Release acceptance and rollback checklist

### Acceptance

- [ ] Exact commit/revision is recorded.
- [ ] PHCEP tests, gateway tests, and relevant Python/Maven tests pass.
- [ ] No secret-scanning or private identifier concern is present.
- [ ] Canonical Apps Script and Render point to the intended targets.
- [ ] Optional patient/Spring/cloud components are explicitly enabled only if
      approved.
- [ ] One LINE Verify request succeeds without a conversational row.
- [ ] One synthetic message reaches the correct Sheet/ledger with no duplicate.
- [ ] An explicit clinician send creates one durable outbox action and expected
      LINE test behavior.
- [ ] Relevant Form/NHI/Screenshot test succeeds with synthetic data.
- [ ] Safe logs and sanitized workflow report contain no private payloads.
- [ ] Rollback target and secret-rotation status are known.

### Rollback

- [ ] Pause approved traffic and stop further automated retries/deployments.
- [ ] Restore the previous versioned Apps Script deployment if the source changed.
- [ ] Switch Spring back to `APPS_SCRIPT` only if the previous App Script path is
      confirmed healthy; keep the same secret contract.
- [ ] Disable optional `PATIENT_API_ENABLED`, HaH, local bridge, or clinical cloud
      gate without changing the LINE webhook.
- [ ] Do not reset ledgers, remove rows, or replay requests to “clean up.”
- [ ] Inspect durable event/outbox/extraction records to distinguish success,
      uncertainty, and duplication.
- [ ] Communicate the safe status and recovery evidence, never raw patient or
      credential data.

## 12. Validation commands

Run the smallest set matching the changed component.

```powershell
# Canonical Apps Script regression suite
node --test PHCEP\tests\*.test.cjs

# Gateway and configuration
npm test --prefix PHCEP\gateway

# NHI Clinic Cloud and Edge pilot
npm test --prefix PHCEP\nhi-cloud

# Workstation-local NHI bridge
node --test PHCEP\local-patient\local.test.cjs

# Synthetic report modules
node --test Report\report-assist\*.test.cjs Report\vision-lab\*.test.cjs

# Python deployment checks
python -m unittest scripts.test_write_clasp_credentials scripts.test_phcep_manual_deploy

# Optional Colab canvas check (requires Pillow)
python PHCEP\tests\test_canvas_colab.py

# Spring bridge
mvn -f PHCEP\spring-boot\pom.xml verify
```

The NHI cloud packaging check also requires its reviewed build:

```powershell
npm ci --ignore-scripts --prefix PHCEP\nhi-cloud
$env:PUBLIC_ORIGIN = 'https://YOUR_APPROVED_NEW_SERVICE'
npm run build --prefix PHCEP\nhi-cloud
```

## 13. Reference map

- [PHCEP implementation README](README.md)
- [Render patient API guide](gateway/PATIENT-API.md)
- [NHI Clinic Cloud pilot](nhi-cloud/README.md)
- [Local patient bridge](local-patient/README.md)
- [HaH setup](nhi-sheet-script/HaH-README.md)
- [Screenshot Drop guide](screenshot-drop/README.md)
- [Spring Boot adapter](spring-boot/README.adoc)
- [TW Core FHIR / HL7 v2 interoperability](spring-boot/INTEROPERABILITY.md)
- [Unified PHCEP portal roadmap](PORTAL_ROADMAP.md)
- [Screenshot Drop and LINE draft queue](screenshot-drop/README.md)
- [Workflow and deployment notes](workflow/README.md)
- [Monitoring notes](workflow/MONITORING.md)
- [Property backup guide](workflow/PROPERTY-BACKUP.md)
- [Stroke synthetic prototype](stroke-sheet/README.md)
- [EVT cross-branch network workbook](workflow/EVT_NETWORK_WORKBOOK.md)
- [EVT staff capability planning page](Flowchart/evt-network.html)
- [Report Assist implementation guide](../Report/report-assist/IMPLEMENTATION_GUIDE.md)
- [Vision Lab handoff](../Report/vision-lab/HOSPITAL_SERVER_HANDOFF.md)

## 14. Handover record

Do not place credentials in this record.

| Field | Operator entry |
| --- | --- |
| Approved components |  |
| Main branch commit |  |
| GitHub workflow run |  |
| Render revision / service owner |  |
| Apps Script deployment / owner |  |
| Spring adapter state |  |
| NHI clinic/cloud approval state |  |
| Synthetic acceptance date |  |
| Secret rotation date |  |
| Next review / owner |  |
| Secure evidence location |  |
