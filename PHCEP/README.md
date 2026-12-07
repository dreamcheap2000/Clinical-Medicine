# PHCEP LINE OA integration

This directory provides **code provisioning**, not a live deployment. No Google
Sheet, Form, LINE channel, or cloud service was created/deployed by this PR.
All IDs/URLs returned by setup come from the authorized operator's actual account.
The Central/Peripheral **clinical** route is unrelated to backend mode.

New clinician or operator? Start with the [PHCEP Operations Workbook](WORKBOOK.md).
It contains a role-based quick start, end-to-end use cases, every secret/property
name, deployment checklists, safe diagnostics, and the Spring Boot migration plan.
This README remains the implementation-level reference.

For the single-entry module design, staged screenshot/LINE workflow, HCP/patient/
family/carer privileges, and future Edge AI, telemedicine, e-payment and
community services, see the [PHCEP Portal Roadmap](PORTAL_ROADMAP.md). The public
portal is a directory/launcher only; it does not authenticate roles or accept PHI.

## Public entry and operator boundary

```text
GitHub Pages
  ├─ public LINE add-friend button: https://lin.ee/UMzVQIl
  ├─ public education/reference articles
  └─ collapsed professional tools
       └─ local or Google account-backed links to an approved Sheet or Screenshot Drop deployment

LINE OA -> verified Render /webhook -> canonical Apps Script -> private Sheet/Drive
HCP -> canonical Sheet screenshot notebook -> save to approved Drive
    -> append links to one I-column draft -> manually review -> explicit send
```

The public portal contains no webhook, access token, Sheet ID, patient list,
private screenshot or payment field. Public messages enter only through the
configured LINE webhook and are handled by the controlled backend. A public
GitHub Pages visit does not authenticate the user, and choosing a portal role
does not grant Sheet, LINE, Drive or clinical access. Use the official LINE OA
button for communication and 119/hospital emergency channels for urgent care.

For the independent multi-clinic NHI/Edge pilot, see
[`nhi-cloud/`](nhi-cloud/README.md). It is separate from this LINE gateway and
requires its own service, database, OAuth client and approved clinic onboarding.

The optional [NHI patient API](gateway/PATIENT-API.md) adds authorized patient
routes to this same Render gateway and preserves its LINE webhook contract.
It requires a dedicated, clinician-reviewed patient worksheet; it does not
automatically turn LINE messages or existing Forms responses into NHI enrollment
records. Leave `PATIENT_API_ENABLED=false` until its configuration is ready.
HIS P8901B/P8902B xlsx exports are imported as `DRAFT` rows by a separate script bound
to the NHI spreadsheet ([`nhi-sheet-script/`](nhi-sheet-script/)); see the patient API guide.

## Architecture

```text
LINE (one webhook URL: https://YOUR_GATEWAY/webhook)
  │ exact raw bytes + X-Line-Signature
  ▼
Node gateway: verify LINE HMAC, bound body, select ONE configured backend
  ├─ APPS_SCRIPT ────────────────────────────────────┐
  └─ SPRING_BOOT → authenticated Java ingress adapter│
                                                    ▼
                         authenticated Apps Script doPost (signed envelope)
                           │ shared ScriptLock + durable event ledger
                           ▼
                  configured Sheet + PRIVATE Drive media
                      │                 │
             trusted clinician          Google Forms submissions
               H → draft                signed invitation → correlation
               I → explicit push        normalized records + manual scores
                      │
            durable outbox + LINE X-Line-Retry-Key
```

Spring is a runnable alternate ingress/processing **adapter**, not a second
spreadsheet writer. It verifies the internal envelope and delegates the same raw
events to the canonical Apps Script storage processor. Text, image, audio, video,
and file messages are accepted; other message types are recorded as generic
messages. Non-message events do not trigger clinical actions. There is no automated
diagnosis, CDR scoring, reply, mirroring, or automatic backend failover.

## Canonical source and prerequisites

Upload **only** the allowlisted `.gs` files, `ScreenshotInbox.html`, and
`appsscript.json` inside `PHCEP/apps-script/` to the verified PHCEP Apps Script
project. The authoritative upload list is in `.claspignore` and the deployment
runners. Do not upload the four `.gs.txt` reference files, `PHCEP/appsscript.json`,
tests, gateway, or Java source. Do not combine this project with the unrelated
top-level `apps-script/` project: its endpoints, triggers, workflow, and
auto-reply behavior are not the PHCEP contract.

Use Node 22+ for the gateway, Java 17+ and Maven 3.6.3+ for Spring.
The Spring module pins its release in `PHCEP/spring-boot/pom.xml`; dependency
upgrades require a fresh advisory check and tests. See its own README for the
verified release and build instructions in `PHCEP/spring-boot/README.adoc`.
The adapter uses the actively maintained Spring Boot 4.1 line (4.1.1), Java 17,
and the official Jackson 2 compatibility module; it is not pinned to the older
3.5 line merely because that release still exists in Maven Central.
The Maven BOM overrides patch both Jackson 2 and 3 after advisory checks flagged
the initially managed versions.

The Spring service also contains a separate, disabled-by-default internal
TW Core FHIR R4.0.1 / HL7 v2 normalization boundary. It is documented in
[spring-boot/INTEROPERABILITY.md](spring-boot/INTEROPERABILITY.md) and must not
be exposed through GitHub Pages, the public Render gateway, LINE, or Apps
Script. It is not a full FHIR server or permission to receive real clinical data.

For optional clasp use, copy `PHCEP/apps-script/.clasp.json.example` to
`PHCEP/apps-script/.clasp.json`, replace the placeholder with your **script** ID,
and authenticate locally with your authorized Google OAuth account. From that
directory, `clasp push` uploads only the allowlisted source. Never commit
`.clasprc.json`, `.clasp.json`, OAuth tokens, or `.env` files. Manual editor upload
is supported without clasp. Enable the Apps Script API if using clasp.

## Configuration

Use Apps Script **Project Settings → Script properties** and service runtime
environment/secret manager. GitHub Actions secrets are **not** runtime properties,
cannot be read back by this implementation, and are not automatically transferred
to Google or the gateway. Do not put secret values in Sheets, the browser,
URLs/query strings, logs, fixtures, or version control.

| Name | Location | Purpose |
| --- | --- | --- |
| `SPREADSHEET_ID` | Script Properties | Existing authorized spreadsheet; if absent, setup uses the bound sheet or creates one and stores its ID |
| `LINE_CHANNEL_ACCESS_TOKEN` | Script Properties | LINE push/media/profile access; legacy `CHANNEL_ACCESS_TOKEN` alias supported |
| `LINE_CHANNEL_SECRET` | gateway env; Script Properties; Spring env | LINE signature key; Script/Spring require it to reject reuse as internal signing key |
| `GATEWAY_SIGNING_SECRET` | gateway env; Script Properties; Spring env | Shared internal HMAC key, at least 32 random characters, **distinct** from LINE channel secret |
| `TRUSTED_EDITOR_EMAILS` | Script Properties | Comma-separated explicitly approved clinician accounts; required by setup |
| `IMAGE_FOLDER_ID` | Script Properties | Private media folder; legacy `DRIVE_FOLDER_ID` alias supported; setup creates private folder if neither exists |
| `CDR_FORM_ID`, `VITALS_FORM_ID` | Script Properties | Reused form IDs; generated/stored by setup if absent |
| `CDR_FORM_URL`, `VITALS_FORM_URL` | Script Properties | Existing form URLs retained/migrated; CDR aliases `GOOGLE_FORM_URL` / `GOOGLE_FORM_BASE_URL` |
| `CDR_LINE_ITEM_ID`, `VITALS_LINE_ITEM_ID` | Script Properties | Actual form text item IDs discovered/stored by setup, not hardcoded entry numbers |
| `CDR_TOKEN_ITEM_ID`, `VITALS_TOKEN_ITEM_ID` | Script Properties | Actual invitation item IDs, used with `createResponse().withItemResponse().toPrefilledUrl()` |
| `CDR_RESPONSE_SHEET_ID`, `VITALS_RESPONSE_SHEET_ID` | Script Properties | Located by actual form association when available; not sheet name/order |
| `CDR_PROVISION_STAGE`, `VITALS_PROVISION_STAGE`, `CDR_PROVISION_STEP`, `VITALS_PROVISION_STEP` | Script Properties | Setup-managed progress for resuming newly created forms after interrupted provisioning |
| `CLINICIAN_SEND_ON_EDIT` | Script Properties | Default off; `true` explicitly enables trusted single-cell I edits to send |
| `AI_CURATED_QA_OPT_IN` | Script Properties | Default off; `true` permits manual curated QA embedding routine only |
| `PHCEP_SUGGESTION_LIMIT` | Script Properties | Optional; integer 1-10 dropdown suggestions per row (default 5) |
| `GEMINI_API_KEY` | Script Properties | Optional; missing key returns `MISSING_KEY`, no network call |
| `PHCEP_BACKEND_MODE` | gateway env | `APPS_SCRIPT` (default) or `SPRING_BOOT`; never Central/Peripheral |
| `PHCEP_APPS_SCRIPT_URL` | gateway and Spring env | Configured `https://script.google.com/macros/s/DEPLOYMENT_ID/exec` |
| `PHCEP_SPRING_BOOT_URL` | gateway env | Trusted operator-configured HTTPS host with `/internal/events` path |
| `PORT` | gateway env | Gateway listener, default 8080; terminate TLS in an authorized reverse proxy |

Generated form item/state properties are setup-managed; do not edit them to point
to arbitrary resources. Templates contain placeholders only. Restrict secret
manager access separately from ordinary spreadsheet editing.

## Authorized operator setup (Apps Script now)

1. Create a dedicated standalone or bound Apps Script project, upload the canonical
   source, and set the required properties. Use a dedicated account with only
   necessary Sheet/Form/Drive permissions. Rotate any credentials previously
   exposed elsewhere; no credential values are copied into this implementation.
   Run `validatePHCEPConfiguration()` in the authorized editor: output lists
   missing property names only, never secret values. Set required secret/editor
   properties before setup; absent spreadsheet/media IDs are provisioned by setup.
   Setup also returns `missingRuntimeProperties`; a missing LINE access token
   does not block provisioning but must be supplied before media/push operations.
2. Run `setupPHCEP()` in the Apps Script editor and grant the requested Sheets,
   Forms, Drive, outbound HTTP, and installable-trigger permissions. Setup is
   idempotent: it preserves existing data/configuration, reuses forms, expands
   columns safely, and refuses conflicting headers or form destinations.
   Do not bypass those errors or blindly rename columns containing history.
3. Inspect the returned resource IDs/URLs in the **authorized editor only**. Setup
   returns the actual spreadsheet, CDR/vitals and private media folder IDs/URLs;
   do not publish
   operator execution output. Confirm the full supplied Traditional Chinese CDR
   observer/direct assessment questions and vitals sections. Clinician scores
   belong only in `PHCEP臨床評分`, keyed by response ID; no scoring algorithm exists.
4. Setup installs one spreadsheet edit and two **Form-source** submit triggers
   for the setup account. Repeated setup removes duplicate managed handlers for
   that account, not unrelated triggers. Google hides other users' installed
   triggers: use one designated trigger owner and manually remove prior owners'
   duplicate triggers. No simple `onEdit` sends or performs authorized networking.
   Menus are **optional**: every required workflow runs from sheet cells through
   the installed edit trigger (see *No-menu workflow*), so a standalone project
   does not need a bound copy. Do not install a second sending project.
5. Review Google sharing explicitly: no public Sheets/media/vector files;
   only approved staff may read clinical records. Sheet protections constrain
   **editing, not viewing** and do not grant Sheet access. Share the spreadsheet
   with approved staff in Google UI, remove public/domain/link viewers, and
   review inherited folder/shared-drive access. Protection failures stop setup.
6. Review responder access according to your approved population and Workspace
   policy. To explicitly enable questionnaires without Google sign-in, run
   `configurePHCEPAnonymousForms()` as an authorized clinician with form-edit
   permission, then test both forms in a signed-out/incognito browser (see below).
   `getPublishedUrl()`/prefill URL generation alone does not guarantee access.
   Ordinary setup never silently changes responder sharing.
   Rerun setup to resolve any asynchronously-created response sheet
   association; submit handling uses form IDs, not a response-sheet guess.
7. Deploy the Apps Script web app executing as its authorized owner and reachable
   by the gateway. The manifest permits anonymous **transport**, but every
   processing request is authenticated in `doPost` before any spreadsheet access.
   There is no unsigned LINE entry point or public administration API.
   Update the versioned deployment after code changes; editor saves alone do not
   update `/exec`. Keep Google deployment IDs private where practical.
8. Deploy the Node gateway behind HTTPS. Supply its runtime environment, using
   `PHCEP/gateway/.env.example` as the name/placeholder template (Node does not
   automatically load it). Install declared dependencies with `npm ci --ignore-scripts`,
   then run `npm start` from `PHCEP/gateway`. Restrict outbound
   networking to configured Google destinations, and inbound request/rate limits
   at your proxy; redact request bodies/headers and downstream exceptions from
   proxy/platform/APM logs too.
9. In LINE Developers configure the channel's **single** webhook URL as
   `https://YOUR_GATEWAY/webhook`. Enable webhooks and redelivery. Use LINE's Verify
   button (signed `events: []` is supported). Disable unintended existing
   auto-replies elsewhere. Do not point LINE directly at Apps Script.

## Deployment configuration check

From `PHCEP/gateway`, run `npm run validate:config` (equivalent to
`node scripts/validate-config.cjs --check`) with the intended runtime environment.
With Node 22+, an optional local file can be loaded explicitly:
`node --env-file=.env scripts/validate-config.cjs --check`.
Never commit that file or paste its contents into logs/issues.

The check is read-only, prints PASS/FAIL per variable with no values, and exits
non-zero on failure; it is also suitable for CI with injected secret variables.
It requires a non-blank `LINE_CHANNEL_SECRET`, a distinct `GATEWAY_SIGNING_SECRET`
of at least 32 non-padding characters, an explicit `PHCEP_BACKEND_MODE`, and the
selected mode's canonical HTTPS endpoint. Runtime still defaults an omitted mode
to `APPS_SCRIPT`; this preflight deliberately requires an explicit deployment choice.
There is no automatic `.env` loading. The optional patient API adds declared
Express/Google dependencies; leave `PATIENT_API_ENABLED=false` until its
configuration is ready. When enabled, preflight validates its configuration too.

This is a **local syntax/presence check**, not a connectivity or cross-service
secret comparison. It cannot verify Google permissions, deployment identity,
Script Properties, or that keys match across services. Run
`validatePHCEPConfiguration()` separately in the authorized Apps Script editor
and compare configuration privately through your secret manager.

## Troubleshooting: no Render errors and no sheet rows

1. **Check the deployed project and route.** Render Root Directory must be
   `PHCEP/gateway`, Start Command `npm start`, and LINE's webhook URL exactly
   `https://YOUR_GATEWAY/webhook` (no trailing slash or query). Use the deployed
   `/exec` URL from canonical **`PHCEP/apps-script/`**, not the unrelated
   top-level `apps-script/` project or its deployment workflow. Publish a new
   Apps Script deployment version after source changes.
2. **Separate verification from delivery.** LINE Developers → Verify sends
   `events: []`: a 200 verifies the route/authentication/backend acknowledgement,
   but should not create a message row. Then send a fresh nonclinical synthetic
   text message to the OA with webhooks enabled. Do not use patient data for testing.
3. **Inspect Render application logs at that time.** `gateway_response` records
   only status and a fixed reason: 404 `method_path_mismatch`, 415
   `content_encoding_rejected`, 413 `payload_too_large`/`payload_read_error`,
   401 `signature_failed`, 400 `invalid_json`/`invalid_events`, 502
   `backend_unavailable`, or 200 `accepted`. A normal GET `/healthz` is quiet.
   No webhook outcome logs suggests checking LINE delivery settings, Render
   service/deployed revision, and proxy routing first; a healthy probe alone
   does not test backend delivery.
4. **For 502, inspect the backend class.** `backend_network_error`,
   `backend_timeout`, `backend_redirect_rejected`, and
   `backend_response_read_error` distinguish transport/response failures.
   Existing `backend_http_error`, `backend_invalid_response`, and
   `backend_rejected` include only status and, where available, a safe-shaped error
   code. Two attempts can produce two backend logs before the final 502; no
   automatic backend switching occurs. In Spring mode check the adapter as well.
5. **Check Apps Script → Executions at the test time.** An execution marked
   completed does not prove acceptance: caught failures return
   `{ "ok": false, "error": "CODE" }` with HTTP 200, which the gateway rejects.
   Inspect safe codes in gateway logs/authorized diagnostic responses:
   `CONFIGURATION` (properties/access), `AUTHENTICATION` (shared key),
   `EXPIRED` (clock/window), `INVALID_ENVELOPE`/`INVALID_PAYLOAD` (wrong contract),
   `REPLAY`, `BUSY`, `MEDIA_FAILED`, or `ACCEPTANCE_FAILED`.
   Never log full responses or signed envelopes to investigate.
6. **Confirm the storage target privately.** Check Script Property
   `SPREADSHEET_ID` and the deployment owner's access to that exact spreadsheet.
   A real accepted text message belongs in `LINE對話`; `PHCEP事件` tracks durable
   event processing and `PHCEP請求` tracks transport replay protection.
   Forms use `PHCEP表單紀錄` (invalid associations go to `PHCEP隔離`); outbound
   sends use `PHCEP寄件匣`. Empty Verify/non-message events do not imply a missing
   conversational row. Reuse existing Sheet/Form/Drive IDs and records.

Gateway outcome diagnostics intentionally exclude request bodies, paths, methods,
headers, signatures, tokens, user IDs, message text, exception messages, and full
backend payloads. Keep proxy/platform/APM logs equally restrictive. Share only
safe status/reason/error codes, never clinical rows, credentials, or raw requests.

### Google HTTP 403 even when deployment access is Anyone

`backend_http_error {"status":403,"error":null}` followed by gateway 502 can
mean Google rejected the request before `doPost` ran. This differs from a PHCEP
JSON error such as `AUTHENTICATION` or `CONFIGURATION`. Confirm the configured
deployment URL, execute-as owner, and anonymous web-app access first.

If an unsigned empty POST returns Google's HTML **Access denied / Need access**
page despite those settings, open the canonical PHCEP Apps Script project editor
while signed in as the deployment owner. Select `validatePHCEPConfiguration`
and click **Run**. If Google shows **Authorization needed**, review and restore
the trusted project's permissions manually. A deployment can still display
**Anyone** while its owner's authorization needs renewal. Do not make the
spreadsheet or media folder public, bypass gateway authentication, or rotate LINE
credentials merely to resolve this Google authorization failure.

The webhook is POST-only. Opening its `/exec` URL in a browser can display
**Script function not found: doGet** (找不到以下指令碼函式: doGet); that GET error
does not establish that Google access is still denied. The
[recovery email](workflow/MONITORING.md#email-the-deployment-owner-a-google-access-button-optional)
links to the project editor instead. Do not rerun setup or migration just to
renew consent, or add a public administration page to suppress this GET error.

After approval, repeat the unsigned empty POST. For a correctly configured PHCEP
deployment, follow Google's result redirect and expect
`{"ok":false,"error":"INVALID_ENVELOPE"}` instead of HTML 403. This request contains
no events and must not write spreadsheet data. Then send a fresh nonclinical LINE
text and verify both gateway `200 accepted` and its new `LINE對話` row.

LINE Verify sends no message events. If it still reports a timeout while fresh
messages appear and the gateway logs `200 accepted`, ingestion is restored but
response latency remains a separate issue. Correlate logs with each test and
measure cold-start and backend processing time; the gateway currently waits for
backend acceptance before acknowledging LINE. A healthy `/healthz` alone does not
prove that this full path meets LINE's response deadline. Do not acknowledge real
events before durable acceptance just to hide a timeout.

### Coordinated deployment and secret rotation

1. Schedule a maintenance window and pause webhook traffic (disable LINE webhooks
   and drain in-flight requests/retries). Plan for pending delivery/recovery;
   do not assume all messages during the pause will be redelivered.
2. In authorized secret stores update the shared `GATEWAY_SIGNING_SECRET` on
   gateway, canonical Apps Script Script Properties, and Spring if used. Keep it
   distinct from the channel's `LINE_CHANNEL_SECRET`; update that value everywhere
   required if rotating the LINE key too. Preserve Sheet/Form/Drive resource IDs;
   never store credentials in those resources.
3. Run the local preflight and Apps Script configuration check. Restart/redeploy
   services so they load the new environment; update the Apps Script versioned
   deployment when changing code, and synchronize its `/exec` URL where needed.
4. While normal traffic remains paused, use LINE Verify and a controlled,
   authenticated synthetic message test (briefly enable delivery under the
   maintenance window if necessary). Confirm 200 `accepted` and the expected
   `LINE對話` row before resuming normal traffic. If unsuccessful, keep traffic
   paused and restore a matching configuration on every affected service.

These updates are coordinated, **not globally atomic**. Updating only one side
temporarily breaks authentication; a local validator cannot make rotation atomic
or prove that remote secrets match. Render credentials alone do not authorize
Google Script Properties or Sheet/Form changes.

## Clinician workflow

`LINE對話` columns A:J retain the uploaded layout:
Message ID; 發送問卷 (勾選); User ID; DateTime; User Name;
訊息 (病患問題); 檔案/媒體連結; 建議回覆選單; 回覆草稿 (可編輯);
回覆紀錄 (最新). K stores Event Key and L stores durable operation status.
Existing extra history must be moved by an authorized operator if it conflicts
with these explicitly checked reserved columns. No clinician history is shifted
into event/storage columns. Subsequent sent replies are retained idempotently in
the separate protected `PHCEP回覆歷史` sheet; J continues to show the latest reply.
The previous latest reply is right-shifted only inside the dedicated history area
`回覆紀錄 (前1…前5)` at the end of the operator block; K/L and the operator
controls never move. Older entries drop off that visible area but stay in
`PHCEP回覆歷史`.

New incoming messages are inserted at row 2, immediately below the frozen header.
Existing rows move down intact, including drafts, private media links, operation
state, controls and reply history. Each new row receives its own checkbox and
dropdown validation rules; duplicate webhook retries do not insert another row.
Existing messages are not sorted or otherwise reordered by deployment.

H selects a curated QA reply and populates I; it does not send.
Tick N to send the draft; one-column multi-row checkbox edits support batch sends.
Rectangular pastes spanning other columns do not send. The explicit draft-send
menu and opt-in I send-on-edit menu remain available. Google may omit editor
identity from trigger events: those sends are refused; use the authorized menu.
B requests CDR; filling TRUE down B alone or using the batch menu sends checked
rows. After a successful send, a new explicit B/menu request creates a fresh
invitation and operation key, even on the same row. Failed/pending sends retry
the exact stored invitation, payload and key; ambiguous expired sends require
manual review. B resets on completion, refusal, failure or busy-lock feedback.
Duplicate trigger delivery does not resend a checkbox that has already reset.
Vitals use **send selected vitals**, not an automatic timer. The separate
**new CDR/vitals invitation** menus still refuse unresolved prior sends.
L and the outbox
show pending/sent/retry states. Resolve failed pending payloads before changing
recipient/content. Patient media remains private; LINE cannot render private
Drive downloads, and the integration does not publish files to make them render.
Drafts without HTTP(S) links remain text; link drafts and new questionnaire
invitations use the Flex cards described below. Formula strings are never executed.

### Screenshot Inbox: paste, name, and group

**Recommended without spreadsheet binding:** use the separate owner-only
[Screenshot Drop web app](screenshot-drop/README.md). Bookmark/pin its own URL
and paste, rename, choose a group, and save directly to LINE. It reuses the same
upload interface but does not bind to the clinical Sheet or use LINE tokens,
triggers or Render; its AI memory uses a separate private Sheet.
Its deployment is **Only myself**, separate from the public webhook deployment.
The dedicated uploader also supports explicit, owner-only CGU campus/OpenAI and
Google Gemini chat, Enter-to-send, and a separate private Sheet for prompts,
answers and manual HITL revisions. Configure `CGU_API_KEY` and optionally
`GEMINI_API_KEY` in that project's Script Properties. Uploading never invokes AI.
The first valid AI send automatically prepares private memory when no memory
Sheet ID is configured; optional inspection is not a prerequisite. Invalid or
shared existing memory still blocks provider calls. Google HTTP 402 shows
Prepay/billing guidance and an explicit campus-model option, never an automatic
retry or provider switch.
Both deployments support Ctrl+V images/text, read-only Drive imports from LINE
and descendants, and confirmed copy-only saves. The standalone owner-only
deployment additionally supports AI OCR/text rewriting or explicit CGU OpenAI
pixel editing before upload. Text can be saved as Google
documents or TXT; Google drawings are imported/exported as PNG, not editable
drawing objects. Pre-upload images remain in page memory. Explanations are in
the **說明** tab, history/revisions in **記憶**.
The unified materials area appends images and text, with independent AI/copy/save
checkboxes and per-card LINE descendant destinations. There is no fixed six-turn
limit; optional recent context is bounded to 36000 characters / 100 messages
with an omission notice. Explicit shared-URL imports support owner-readable
Drive sources outside LINE and approved public HTML/text hosts; NotebookLM,
login-only/JavaScript/blocked pages and unknown hosts require authorized manual
paste. No cookies, redirects, automatic fetching, AI sending or saves.
Both the canonical PHCEP modal and standalone build include a OneNote-style
canvas that sizes itself to
the content and grows in every direction while dragging, with rich text, links,
checklists, sticky notes, tables, shapes, image crop, layering, multi-select,
zoom/pinch, vector pen/eraser and undo/redo. Whole-canvas saves create separate
editable JSON and PNG copies in LINE / Canvas, and a searchable picker reopens
any canvas JSON inside LINE. Sketches and selections can become PNG materials.
AI output renders safe Markdown, while memory/copy retain original text.
An optional [manual Colab notebook](screenshot-drop/Canvas-Colab.ipynb) processes
uploaded copies and exports reimportable JSON; it does not call an LLM, mount
Drive, use keys or serve as a persistent backend.
Memory is brought into a request only when manually reopened. See the
[AI workflow and secret handling](screenshot-drop/README.md#cgu-ai-interaction-and-secrets)
for deidentification requirements, model restrictions and conversation limits.
The spreadsheet dialog does not enable the optional standalone AI backend. It
does include the same capture, Drive-source, text, canvas, save and LINE-draft
controls under the canonical Sheet's trusted-clinician authorization.

**Menu prerequisite:** Google Sheets custom menus require a spreadsheet-bound
Apps Script project. Deploying a standalone webhook project, setting
`SPREADSHEET_ID`, or updating Render's webhook URL does not attach that project
to the spreadsheet and does not invoke its `onOpen()`. Open the spreadsheet's
**Extensions → Apps Script** to identify its bound project before installing
menu/dialog code. Do not copy the full webhook into a second project or run
`setupPHCEP` merely to make a menu appear: duplicate event triggers and separate
Script Properties can change processing behavior. A standalone installation
requires an explicitly configured spreadsheet-bound UI integration.

Creating a new web-app version does not upload local source changes. The
deployed project must first include `Screenshots.gs`, `ScreenshotDrafts.gs`,
`CanvasFormat.gs`, `ScreenshotInbox.html`, and the updated `UI.gs`; the local
clasp allowlist and deployment runners include all screenshot files. Refreshing
the desktop spreadsheet invokes
`onOpen()` only for its bound project. The menu label is **⚡ 臨床指令**, not
**臨床指引**. No Render URL change is required solely for a bound menu update.

After deploying the current Apps Script source, reload the clinical spreadsheet
and choose **臨床指令 → 開啟截圖／LINE 草稿工作區**. This is a trusted-clinician
dialog, not a public upload endpoint; each server call checks clinician access.

1. Use **Win+Shift+S**, then **Ctrl+V** inside the dialog, or choose
   **選取截圖／照片**. File selection and drag-and-drop also work. PNG/JPEG only,
   at most 5 MB each, 20 images and 25 MB total per dialog queue.
2. The first newly pasted image's name is focused and selected automatically.
   Adjust each filename beside its thumbnail; the correct extension is added.
3. Optionally use the OneNote-style canvas to move/crop images, add text,
   sticky notes, checklists, tables, shapes, links and vector ink. Use
   **另存到 LINE / Canvas** to save editable JSON and a flattened PNG.
4. Choose separate images directly in **LINE**, or choose an existing nested
   descendant folder / create a named group. A group keeps separate original
   images, not a PDF, Slides file, or merged image. Unsaved new-group text must
   be created or cleared before saving.
5. Click **確認另存勾選素材**, or **Ctrl+Enter**. Successful uploads show individual
   file links. Repeated names create separate files, never overwrite existing
   content. On an error, already-confirmed saves remain linked and unsent items
   remain queued. An uncertain upload is not automatically retried: check Drive
   before removing/re-pasting it to avoid duplicate files. A disconnected group
   creation likewise requires checking the group list after reopening.

The default destination is the reviewed LINE folder
`1Jk4N829WWcbFOVMDitXOVU5oTLSwch-c`; an approved `SCREENSHOT_FOLDER_ID` can
override it. This does **not** change
`IMAGE_FOLDER_ID` or the private inbound patient-media pipeline. Group choices
include only verified descendants; moved/deleted/out-of-folder targets are refused.
Uploads do not change sharing permissions, but new files/subfolders can inherit
access from their destination. Do not put confidential screenshots in public
folders. The dialog does not store screenshot contents or names in browser
storage or send them to AI services. Keep the dialog open until saves finish;
closing it discards the in-memory queue, and Google may not show a close warning.
The code-only deployment runner and standalone build include the shared
capture, drafts, canvas and HTML sources.

### Welcome messages: OA Manager is the only sender

The canonical Apps Script webhook acknowledges non-message events (including
`follow` and `unfollow`) in `PHCEP事件` without replying, pushing, fetching a
profile, or creating an outbox message. Node.js and the optional Spring Boot
adapter only forward verified events; neither generates a greeting. The legacy
`apps-script/Code.gs` and `WEBHOOK.gs.txt` also skip non-message events. No
hard-coded welcome template or `○○○` greeting was found in these sources.

Manage the greeting in **LINE Official Account Manager → 加入好友的歡迎訊息**,
not in the webhook. Insert the built-in friend-display-name and account-name
variables using the editor controls; bracketed labels below describe those
variables and must not be typed as literal placeholder text:

```text
[好友的顯示名稱] 您好！
我是 [帳號名稱] 。
感謝您加入好友 😃

此官方帳號將定期發放最新資訊給您💌
敬請期待 🎁✨
```

Save/enable the intended greeting and remove obsolete greeting bubbles in the
same OA account. Check the actual configured webhook URL and deployed version
if recipients still see an old template; local source inspection cannot verify
OA settings, other connected services, remote project drift or old deployments.
Do not add a second welcome sender, broadcast the new template, replay follow
events, or iterate existing friends during deployment/setup/migration. The
code-only deploy runner does not execute setup or send functions, and its smoke
test submits an unsigned empty object that the webhook rejects.

Tests cover duplicate/redelivered follows, unblock follows, reloading all project
source with existing follow records, and empty verification events: no outbound
network requests or outbox messages are generated. These guarantees cover this
backend only. LINE may emit `follow` for both adding a friend and unblocking;
an OA Manager greeting is controlled by LINE, not this event ledger. A strict
once-per-friend-lifetime rule, including unblock/re-add, must also be confirmed
in OA Manager; the backend cannot suppress an independently sent OA greeting.
Do not block/unblock a real patient account just to test deployment.

### Outbound Flex cards

Paste HTTP(S) links into I with optional explanatory text, then tick N:

- Website links become Flex cards with an Open button, not raw-link text messages.
  Cards do not fetch webpage titles, thumbnails or metadata.
- Direct public HTTPS JPEG/PNG URLs get an image hero and an Open image button.
  Files must actually be publicly readable and satisfy LINE's image requirements.
  A filename extension does not prove that the server returns a supported image.
- For direct public HTTPS MP4 video, put a public HTTPS JPEG/PNG poster URL next
  in the draft. The pair becomes one standalone video bubble, including an image
  fallback for older LINE versions. Use a matching 16:9 poster/video, with a poster
  at most 1 MB and MP4 at most 200 MB. Without a poster, the card explicitly offers
  a video button instead of pretending an inline preview is available.
- Drive/Docs links remain buttons and retain existing access permissions.
  Private media is never made public to render a preview. YouTube/watch pages,
  GIF/WebP and other unsupported media links use buttons, not native video heroes.
- All non-link draft text is retained in the first card. Duplicate URLs are
  collapsed. Up to five cards fit one LINE push (a video/poster pair is one card).
  Longer batches fail with `FLEX_TOO_MANY_LINKS`, without sending or discarding the
  draft. Links are UTF-8 percent-encoded; LINE button URIs are limited to 1,000
  encoded characters, and bubble JSON is checked against 30,000 UTF-8 bytes.

B and the existing CDR/vitals entrypoints send a Flex invitation with a
`填寫問卷` button containing the same signed, expiring prefilled URL.
Raw draft text, rather than card JSON, is retained in J and reply history.
Pending operations retain their exact stored messages/retry keys across upgrades:
an older pending text send is deliberately not reformatted into Flex.
A new explicit check of B after successful delivery sends a new invitation.
Retrying an unsuccessful request never silently replaces its invitation/key.

Run `validatePHCEPMessageCards()` in the editor to validate synthetic website,
image, video and questionnaire card shapes with LINE's non-delivering validation
endpoint. It logs only a safe validation report and sends no patient message.
Successful schema validation does not prove that external media URLs are reachable.
See the [LINE Flex reference](https://developers.line.biz/en/reference/messaging-api/#flex-message)
and [video requirements](https://developers.line.biz/en/reference/messaging-api/#f-video).

### Questionnaires without Google sign-in

Run `configurePHCEPAnonymousForms()` explicitly after code deployment:

1. It uses only the existing configured CDR/VITALS form IDs, preflights their
   spreadsheet destination and rejects file-upload questions (which require login).
   It creates no new forms, questions, response tabs or triggers.
2. It disables email collection and Google's one-response-per-user setting,
   disables public response summaries, and enables accepting responses.
3. For modern forms it grants `anyone` the **published responder** `reader`
   permission through Drive API and publishes the form. It does not share the
   underlying form-editor file, response spreadsheet, folders or media.
   Legacy Workspace forms use the documented older domain-login setting instead.
4. It verifies settings and logs metadata only. Workspace/Drive API policy failures
   raise an explicit error; there is no fallback to broadly sharing the form file.
   A failure can leave the earlier form configured; rerunning is idempotent.
5. Open each responder URL in a signed-out/incognito browser and verify that the
   questions are accessible without signing in. Optional Google save-progress
   prompts are not the same as required login. Admin policies can still block access.

If the Drive permission request reports HTTP 403, check the executing account's
form-edit permission, Workspace sharing policy and whether Drive API is enabled
in the Apps Script project's linked Google Cloud project. The manifest already
requests Drive access; no service account or new Apps Script service is needed.
Signed 24-hour invitation validation, per-invitation replay prevention and
quarantine are unchanged. Anonymous response access is not patient authentication.
See Google's [published responder permission guide](https://developers.google.com/workspace/forms/api/guides/publish-form).

### No-menu workflow (edit-trigger cells)

Run `migratePHCEPLayout()` once after updating the code to repair the layout,
hide obsolete action/source columns, refresh existing collected conversations,
and repair validations and the spreadsheet edit trigger without creating Forms or changing
form-submit triggers. Run it as the designated trigger owner: Google only exposes
that account's triggers, so old triggers owned by other accounts must be removed
by those owners. `setupPHCEP()` also provisions Forms and their submit triggers
and is not needed just to repair these controls.
Tab order becomes **`總覽`, `LINE對話`, `QA知識庫`**, then the rest.

**`總覽`** (first tab) links to `LINE對話`, `QA知識庫`, `收錄集合` and every
`PHCEP*` ledger, shows row counts and safe counters only (outbox pending/failed,
outbox manual review, quarantine, collection pending/approved, unfinished events)
plus the last refresh time. Tick **C1 重新整理** to refresh (or run
`refreshPHCEPOverview()`); setup also refreshes it. No message text, recipients,
answers or secrets are copied there.

**Grouped operator block in `LINE對話`** is first created directly after L, in
columns M:S, followed by the history area T:X. Generic setup/layout migration
retains a complete existing block at a later offset; it does not relocate it.
The guarded manual deployment below instead rejects blocks outside M.
The column references below describe the M-start layout. When first created,
the system columns K (Event Key) and L (操作狀態) are hidden. Editors then see
B (questionnaire checkbox), H (suggestion), I (draft), J (latest reply) and the
controls side by side. M (legacy action) and O (legacy source) are now hidden on
each migration, not deleted; existing values, column positions and history are
preserved. Neither hidden field controls sending or collection. K/L are not moved or changed; unhide them at any time
(click the arrows between J and M) when you need to diagnose a failure.

| Column | Editable by editors? |
| --- | --- |
| A, C–G | No (message data) |
| B, H, I | Yes |
| J | No (latest sent reply) |
| K, L | No (system; hidden) |
| M–R | Yes (operator controls) |
| S | No (操作結果 status) |
| T–X | No (reply history 前1…前5) |

| Header | Use |
| --- | --- |
| 操作動作 | Hidden, obsolete; existing values are preserved and never executed or automatically cleared |
| 確認執行 (勾選) | Sends column I's draft immediately; no action selection needed |
| 收錄來源 | Hidden, obsolete; collection always captures all conversation content |
| 重要性 (1-5，選填) | Optional; blank = none. Only integers 1-5; anything else is cleared with a status |
| 收錄 (勾選) | Collect this row into `收錄集合` immediately (non-sending) |
| 媒體檔名 (修改即改名) | Type a new name to rename the private Drive media file linked in G |
| 操作結果 | Status/result written by the script; never authoritative state (L is) |

Tick 確認執行 to send the draft, or tick 收錄 to collect without sending.
For a batch, select multiple cells in **one checkbox column** and fill/paste
`TRUE`: each selected row executes immediately. There is no second confirmation
or queue. Rectangular pastes spanning other columns never send or collect and
reset the pasted checkboxes with an explanatory status. Single-cell and batch
operations require a verified trusted editor (`e.user` in
`TRUSTED_EDITOR_EMAILS` or owner). Each checkbox resets after its attempt.
The edit handler waits up to 20 seconds for a busy script lock; if it cannot
acquire the lock, it resets the boxes and explicitly asks the operator to retry.
If a batch approaches four minutes, remaining rows are left unsent/uncollected,
their boxes reset, and their status asks for a smaller batch; completed rows
are not rolled back. Inspect every selected row's status.
Sending retains durable retry keys, deduplication and `MANUAL_REVIEW`.
Questionnaire and suggestion-refresh operations remain available through their
existing explicit menu/editor entrypoints, not the obsolete action dropdown.

Collection works with no reply. Column C contains the question and a clickable
media URL from LINE對話 G, including image/video rows. Column D captures the
latest reply, unsent draft, visible history and full archived reply history,
deduplicating identical text and labelling multiple parts. One collection entry
is maintained per source message (Event Key/Message ID), not per question/reply
text. Draft edits, importance changes and successful sends refresh an already
collected entry automatically. A changed snapshot resets its status to 待審核
and retains its QA ID; the published QA is untouched until explicit reapproval,
which updates that same QA row rather than appending a duplicate. Check the
`migratePHCEPLayout()` result's `collections.failed` count after upgrading;
legacy entries are matched by their stored source identity and are not deleted.
Older duplicate entries are retained for manual review.

**Troubleshooting a failed draft send.** `SEND_FAILED` in older outbox rows
does not identify the cause. New attempts record a safe code in `PHCEP寄件匣`
and show it in 操作結果: `LINE_TOKEN_MISSING`, `LINE_HTTP_401` (invalid/expired
token), `LINE_HTTP_403` (access denied), `LINE_HTTP_400` (invalid request),
`LINE_MONTHLY_QUOTA_EXCEEDED`, `LINE_HTTP_429` (rate/quota limit), or
`LINE_FETCH_FAILED` (Apps Script could not complete the HTTP request).
No raw LINE response, access token or patient text is included in these errors.
Run `diagnosePHCEPLineSend` in the Apps Script editor as an authorized clinician
to check token authentication and monthly quota without sending a message.
Its execution log contains only safe HTTP codes and quota counts. The token must
be in Apps Script Script Properties as `LINE_CHANNEL_ACCESS_TOKEN` (or legacy
`CHANNEL_ACCESS_TOKEN`); GitHub Actions secrets alone are not runtime properties.
After fixing the reported cause, tick 確認執行 again on the same
unchanged draft. Do not clear L, delete the outbox row, or generate a new retry
key: pending sends retain their original key; expired ambiguous sends require
manual reconciliation instead of a blind resend.

**Local suggestion matcher (no network).** Text messages get an H dropdown during
ingestion using `QA知識庫` 訊息 and 回覆 (looked up by header): NFKC + lowercase,
punctuation/space removal, leading 請問/您好 and trailing 謝謝 removal, exact
match, guarded containment (≥2 characters and ≥25% of the longer text), bigram
Dice similarity and bounded edit distance (≤64 characters). Relevance must reach
0.45 first; only then may importance (+0.01 × level, max +0.05) and global usage
全域使用次數 (log-scaled, max +0.03) reorder candidates. Low relevance is never rescued;
no confident match means no QA choices. Up to `PHCEP_SUGGESTION_LIMIT` (default 5)
unique replies are offered. Matching is bounded (≤2000 QA rows, ≤500 characters)
and any matcher failure is ignored so ingestion still completes. Suggestions never
send: H only fills I. Selecting H increments 行內使用次數 and 全域使用次數.
Newline-separated alternatives in 訊息 are matched individually; legacy alternate
question columns also remain usable until the explicit QA migration.

This is local **lexical**, not semantic, matching. Existing curator-only
embeddings do not provide live query matching: no patient query is sent to
Gemini or another external AI. A private semantic model requires a separately
reviewed query/vector service and is deferred. Messages manually sent in LINE OA
Manager are also not synchronized here: the standard Messaging API webhook
reports incoming user messages, not Manager's outgoing chat history.

**Drive reply picker (no spreadsheet binding required).** After uploading the
canonical source, run `initializePHCEPReplyLibrary()` once (not `setupPHCEP()`).
It adds only the catalogue/history controls, protects them for trusted editors,
ensures the edit trigger, scans the files and refreshes existing H dropdowns.
Later use `refreshPHCEPDriveLibrary()` to refresh the catalogue and dropdowns.
These actions never send messages or provision
forms. `Drive檔案庫` indexes files inside the approved LINE folder
`1Jk4N829WWcbFOVMDitXOVU5oTLSwch-c` and all its descendants. It skips trashed
items and shortcuts, does not scan the rest of Drive, and never changes sharing.
Existing rows in `LINE對話` keep their data; only H validation is refreshed.

H keeps the QA choices and adds up to five filename/group/keyword lexical matches
(minimum score 10%), up to three recently selected files, three frequent choices,
five alphabetical browse choices (deduplicated), and
`更多 Drive 檔案／更新檔案庫`. Percentages describe lexical similarity, **not**
clinical suitability/confidence; recency never increases a displayed match score.
Above the 10% relevance threshold, Drive matches use the same bounded
importance/frequency bonuses as QA. A file's importance is the highest valid
importance among QA replies linking to that file; its frequency is the
catalogue's selection count. No new columns are needed, and these bonuses
never inflate the displayed lexical percentage or rescue irrelevant matches.
Recent timestamps and selection counts persist in the protected catalogue across
sessions and are shared clinic-wide. Matching reads only that cached sheet, not
Drive or an external AI service, including during webhook ingestion.

Select a file to **append** its current name and clickable URL to I, preserving
the existing draft. Duplicate file IDs are not appended twice. No send is
triggered, even with I-edit sending enabled: send separately using the existing
confirmation checkbox. Links retain their existing Drive access requirements.
The file's current ancestry/access/trash state is rechecked on selection; moved,
trashed or inaccessible files fail visibly rather than being sent.

For more files, choose `更多 Drive 檔案／更新檔案庫` in the patient's H cell and
follow that cell's link to `Drive檔案庫`. Use **Ctrl+F** to search names/group
paths, then tick I (`加入草稿`) on a file row. L1/L2 show the pinned target
conversation; it is also pinned to the verified editor, not just a row number.
If another editor changes the visible target, reselect it from the correct H
cell before choosing a file. Tick L3 to refresh the catalogue after uploading,
renaming or moving files (or run `refreshPHCEPDriveLibrary()`). An empty catalogue
refreshes on first browse. Refresh is explicit thereafter; it preserves usage by
file ID, removes unavailable index entries, and aborts visibly without replacing
the old index if scanning exceeds 2000 files, 200 folders or 120 seconds.
The existing A:H catalogue columns retain their meanings, including editable
keywords in E and index time in H; I/J add selection/result controls. The existing
`Drive搜尋 (關鍵字)` column on `LINE對話` is retained: edit it to filter H by a
filename/group/keyword instead of the patient's question. H's existing refresh
command also remains available.

**Selection performance.** Catalogue selection resolves the target conversation
with one bulk A:K read rather than per-row identity reads. File metadata is read
once and reused when refreshing that row's choices. Refreshing all H dropdowns
uses bulk message/search reads and one validation write; collected snapshots read
conversation/history values and rich links in batches. Live Drive access and
ancestry checks, editor pins, duplicate-identity rejection and draft preservation
remain mandatory. Mock regression tests bound Google service-call counts for
10/500 conversations and a 200-row dropdown refresh; they do not establish a
wall-clock latency guarantee.

**Collect an individual historical reply.** `PHCEP回覆歷史` keeps its original
A:D and preserves E `問題 (原訊息)`, F `收錄 (勾選)` and G `操作結果`,
including validation and original-question snapshots for new archived replies.
Tick F for one or multiple rows to copy each selected sent
reply plus the matching source question/media to `收錄集合`, as `待審核`.
This does not collect today's unsent draft or overwrite whole-conversation
collections. Each Operation ID has its own durable collection key: repeating
the operation reuses its entry, preserves approval for unchanged content and
requires fresh review for changed content. Missing/ambiguous source identity,
unverified editors and busy locks produce a visible failure and reset the
checkbox. Successful collection leaves it checked; unchecking does not delete
the collection. Publishing still requires the existing deidentification review.

**Importance** is optional metadata (blank = none, 5 = highest ranking hint). It
is **not** clinical urgency/triage and never escalates or alerts. Sheet validation
(`LINE對話` 重要性, `收錄集合` G, `QA知識庫` B) and script checks accept only
1, 2, 3, 4, 5; 0, 6, negatives, decimals and text are rejected/cleared with a
status. Existing invalid QA B values are ignored by ranking, not deleted.

**Collections (`收錄集合`).** Collecting copies the conversation snapshot with
provenance (Event Key, Message ID, `LINE對話!row`,
timestamp, collector email). The LINE user ID is never copied. Drafts are marked
`未發送 (草稿)` when no latest sent reply exists. Entries are identified by their
source message, and later content updates reuse the existing entry. New or changed
rows start as `待審核` and are **not** used for suggestions.
A trusted editor reviews/deidentifies the wording, then sets B to `核准`; the edit
trigger publishes or updates it in `QA知識庫` (ID `COL-…`, importance in B) and marks
it `已發布`. Missing question/reply or invalid importance returns it to `待審核`
with a note. `publishApprovedCollections()` publishes any remaining `核准` rows.
Approval is an operator attestation of deidentification, not automatic scrubbing.
Latest, draft and historical replies remain in one cell, with each HTTP(S) URL
made independently clickable using rich-text links. Collection and publishing
retain URLs behind named source links too. No extra QA rows are created.

**Media preview and rename.** G keeps a rich-text link to the private Drive file
(set `IMAGE_FOLDER_ID` to your private LINE media folder; it must stay private).
Typing a name in LINE對話 媒體檔名 or QA知識庫 `連結備註` renames the
managed Drive file linked in `回覆` (old G; compact E). `Line Friend 連結備註`
also remains a compatible rename control; neither note column is a matcher
question or reply. Legacy QA rows can fall back to 檔案/媒體連結 until migration.
The file must be directly inside the configured folder and editable by the
script operator. Public and private files are both accepted, regardless of
upload date; renaming never changes file or folder sharing. Keep the patient
media folder private even though the rename operation does not enforce that.
Names lose
path/control characters (max 120); matching single-file link labels, LINE
filename controls and QA filename metadata are synchronized. Mixed prose and
multi-link replies are not replaced with a filename, and suggestions preserve
the underlying URLs even when a cell displays a rich-text label.
Each QA edit displays a cell note and toast with success/refusal details.
For multiple distinct Drive targets, put the target Drive URL on the first line
of `連結備註`, then the new filename on the next line (use Alt+Enter inside a
Sheets cell). The selected file must already be linked in that row's reply;
unlinked targets and ambiguous name-only edits are refused. Example:

```text
https://drive.google.com/file/d/FILE_ID/view
New filename
```

For one Drive file, just the new filename still works. Multi-file reply prose
and URLs stay intact, and row-wide filename metadata is not overwritten with
one file's name. The exact
`APPROVED_DEIDENTIFIED_QA` marker in 連結備註 is reserved for embeddings, not a filename.
Images, videos, audio and uploaded files received through LINE are stored in the
private media folder; ordinary web URLs remain links and are not downloaded.
Files outside the configured folder and non-Drive links are refused. No
sharing changes are made and no public links are created.

### Migration notes

- Existing production workbooks/forms need these **explicit editor runs** after
  deployment; uploading code alone does not remove columns or Form questions:
  1. `migratePHCEPFormIdentity()` removes only `LINE ID 編號` from both configured
     forms, after checking both destinations and invitation items. Existing
     invitation/clinical item IDs, anonymous-access settings, response sheets
     and historical response data remain intact. Retired identity-item IDs stay
     in Script Properties to filter historical submissions. Repeat setup never
     recreates the question.
  2. `migratePHCEPQAColumns()` copies the entire QA tab into a protected
     `PHCEP_QA備份_…` tab **before modifying the source**. It merges old C/D/E into
     newline-separated 訊息, retains rich/legacy media URLs in 回覆, then physically
     deletes LINE Friend 訊息 1/2, 檔案/媒體連結 and 檔案/網址名稱. The old filename
     values and original rich links remain in the backup. All three embeddings,
     both note columns, IDs, importance and usage counts remain. It refuses
     formulas/oversized merged cells before source changes; review such formulas
     and any external references to removed columns before migrating. It is not
     transactional: if a later write fails, keep the backup and rerun after
     resolving the reported error; do not delete the original or backup tab.
  3. `migratePHCEPLayout()` repairs the edit trigger and refreshes controls/notes.
  4. `migratePHCEPReplyLinks()` restores independent clickable URLs in existing
     QA/collection reply cells. It preserves text, existing named links, review
     states and QA IDs; formula cells are skipped. New collected/published
     replies and single-column QA reply edits get clickable links automatically.
  5. Optional `migratePHCEPRawResponses()` archives both configured raw Form
     response tabs into protected `PHCEP_原始回覆備份_CDR_…` / `…VITALS_…` tabs
     before disconnecting either spreadsheet destination and deleting the
     originals. It selects tabs by their stored sheet IDs, not their names, and
     refuses mismatched tabs, missing form-level submit triggers or invalid
     server-record headers. No unrelated response tab is removed.
     Google Forms still accepts submissions and retains its internal responses;
     form-level triggers continue validation and writes to `PHCEP表單紀錄`.
     Invalid invitations still go to `PHCEP隔離`. Existing invitations and form
     questions are unchanged. Setup, identity migration and anonymous-form
     configuration support this server-record-only mode and do not recreate raw
     tabs. Backups remain sensitive: sheet protection limits editing, not
     viewing, so retain the workbook's private sharing settings.
     This migration is not transactional. On a reported failure, preserve
     backups and rerun after resolving it; a source tab still present gets a
     fresh protected copy on retry. Completed reruns do not delete more tabs.
     Run during a quiet period and verify a fresh questionnaire submission
     reaches `PHCEP表單紀錄` before considering the migration complete.
  These migrations send no patient messages. Repeat QA migration is a no-op.
- Compact QA order is **A ID, B 重要性分級 (1-5), C 訊息,
  D Line Friend 連結備註, E 回覆, F 連結備註, G 問題 Embedding,
  H 回覆 Embedding, I 備註 Embedding, J 行內使用次數, K 全域使用次數**.
  Readers, publishing/reapproval, rename controls, embeddings and usage updates
  use header names; they support both old 15-column and compact layouts.
  Normal setup preserves an existing legacy layout and never deletes its data.
- `setupPHCEP()` / `migratePHCEPLayout()` are idempotent: they add missing sheets
  (`收錄集合`, `總覽`) and headers. On first creation, they insert the operator
  block right after L (legacy content beyond L is shifted right by inserting
  empty columns, not overwritten) and hide K/L once. A complete existing block
  at a later offset is retained, not relocated, and repeat migration does not
  re-hide K/L. They also reorder tabs and apply validations. A:L and existing
  rows/operation state are not moved. Obsolete M/O controls are hidden on every
  migration. `migratePHCEPLayout()` additionally refreshes already-collected
  source rows and reports any synchronization failures; no messages are sent.
- Generic setup/migration rejects conflicting or incomplete block headers,
  unlabelled data where headers would go, and an unmanaged existing `總覽`,
  but may already have changed other sheets, protections or columns before
  throwing. The guarded manual entrypoint below preflights expected conflicts
  before migration writes and rejects existing blocks outside M; it still
  provides no atomicity, automatic rollback or guarantee against partial writes.
- Until migration runs, the new code still works with the old layout: history
  shifting and control cells are simply inactive.
- Upload the new `Matcher.gs` and `Workflow.gs` with the other `.gs` files and
  publish a new web-app version.

### Operator verification checklist

1. Run `migratePHCEPLayout()`; confirm M/O are hidden, `collections.failed` is 0,
   and that `總覽` links open each sheet.
2. Add a synthetic QA row, send a synthetic text: H offers the reply; Executions
   show no extra network call besides the LINE profile lookup.
3. Select H → I fills; tick 確認執行 → 操作結果 shows ✅,
   J updates, the previous reply moves to 前1, K/L unchanged.
4. Enter `7` in 重要性 → cleared with status; enter `3` → accepted.
5. Tick 收錄 → `收錄集合` row `待審核`; tick again → `已存在`; set `核准` → QA row.
6. Send a synthetic image, collect it without replying → C contains its clickable
   media URL. Send a later draft → the same collection entry is updated.
7. Type a new 媒體檔名 or linked QA 連結備註 filename → Drive name and matching labels
   update; existing sharing permissions are unchanged. For multiple Drive files,
   use the explicit URL/new-name format and confirm only the selected file changes.
8. Fill TRUE down B for questionnaires, N for draft sends or Q for collections, one checkbox column
   per edit. Verify every selected row's 操作結果; rectangular pastes never send.
9. Recheck B after successful delivery: a fresh invitation arrives. After a
   failed send, recheck B: the same invitation/key is reused. Both forms should
   open signed out with no editable LINE ID question; private records should
   contain the original recipient's exact LINE `U…` identifier.

`QA知識庫` supports the legacy and compact schemas, with empty QA handled safely.
Maintain only curated/deidentified education content there. Do not copy patient
messages or LINE IDs into it. `buildCuratedQAEmbeddings()` is optional, manual,
and requires both explicit `AI_CURATED_QA_OPT_IN=true` and 連結備註's exact approval
marker `APPROVED_DEIDENTIFIED_QA` on each row. It embeds 訊息 into 問題 Embedding, not
reply vectors against patient questions, and sends the API key in a header.
Vectors stay private in the Sheet. The marker is an operator attestation, **not**
automatic deidentification. No patient-derived AI workflow is enabled. The local
matcher does not use embeddings; the reply/note vectors remain reserved and
are retained by request. Both usage counters are active ranking metadata.

## Invitations, submissions, and schema

Each invite contains a random opaque nonce, expiry and HMAC in the actual Forms
invitation field; it contains **no LINE ID**. New forms have no editable
`LINE ID 編號` question; run `migratePHCEPFormIdentity()` for existing forms.
The exact original recipient LINE ID is recorded server-side from the invitation
ledger, never from an answer. Historical editable identity answers are ignored.
Invites expire after 24 hours, are bound
server-side to one form type and LINE recipient, and can link only one response
ID. Token edits, timestamp edits, expiry, cross-form use and replay are quarantined.
Possession of a link associates the response with an invitation, **not a verified
respondent**. Links are editable bearer credentials and may be copied/shared;
first valid submission can consume an invitation. Forms cannot cryptographically
lock prefilled fields. Use external verified identity/consent procedures when
required; this code does not claim to authenticate a patient or prevent forwarding.

| Sheet | Contract |
| --- | --- |
| `PHCEP事件` | Durable Event Key, phase, message ID, update time |
| `PHCEP請求` | Internal transport nonce SHA-256 digest, expiry; no signing secrets |
| `PHCEP寄件匣` | Durable send key, UUID LINE retry key, status, recipient, messages JSON, timestamps, safe error code |
| `PHCEP邀請` | Nonce, mapped LINE recipient, source/form type, form ID, expiry, consuming response ID |
| `PHCEP表單紀錄` | Response ID, correlation nonce, source type (`CDR`/`VITALS`), submission timestamp, mapped LINE ID, structured answers JSON |
| `PHCEP隔離` | Invalid response ID/form ID/time and safe reason, no duplicated answers |
| `PHCEP臨床評分` | Protected manual clinician fields keyed by response ID, separate from raw Form response columns |
| `PHCEP回覆歷史` | Protected operation ID, event key, send-record timestamp, sent draft, original question, collect checkbox and result |
| `Drive檔案庫` | Protected LINE-folder catalogue, file name/path/link/keywords, recent selections/counts, index time, add-to-draft checkbox and pinned target controls |
| `收錄集合` | Collection key, review status, question, reply, source, sent flag, optional importance, Event Key, Message ID, row reference, time, collector, review note, published QA ID |
| `總覽` | PHCEP-managed index: sheet links, safe counters, last refresh time |

Google Forms still stores invalid submissions in its raw responses; quarantine
excludes them from normalized clinical association, not from Google's storage.
Response records contain item ID/title/answer without invitation bearer token or
the editable LINE-ID answer. Raw response destination columns are never used for
manual scores. If an existing Form permits response editing, changed answers for
the same response ID require clinician review rather than silently replacing
scores or presenting stale answers as newly linked. Inspect quarantine before
clinical use; unchanged retry submissions remain idempotent.
Failed/busy submit triggers need authorized reconciliation; use
`reconcilePHCEPFormResponse('CDR', responseId)` or
`reconcilePHCEPFormResponse('VITALS', responseId)` from the authorized editor.
Supply the actual response ID obtained in the restricted Google Forms workflow;
do not publish it. Reconciliation uses the stored Form response and its actual
submission timestamp, not copied answers or the time a failed trigger was rerun.
Review trigger failures in Google UI without exporting patient answers.

## Endpoints and signed contract

Gateway: `POST /webhook`, `GET /healthz` (liveness only, not deployment readiness).
Spring: `POST /internal/events`, authenticated signed envelope.
Apps Script: `POST /exec`, same signed envelope; no public admin/outbound endpoint.

```json
{
  "version": 1,
  "action": "events",
  "timestamp": 1700000000000,
  "nonce": "00000000-0000-4000-8000-000000000000",
  "rawBody": "BASE64_OF_EXACT_ORIGINAL_LINE_JSON_UTF8_BYTES",
  "signature": "BASE64_HMAC_SHA256"
}
```

The example is nonfunctional synthetic data. Canonical UTF-8 signing string is
`1\n` + action + `\n` + decimal integer timestamp + `\n` + nonce + `\n` +
rawBody, **no final newline**. Signature is standard padded Base64 of HMAC-SHA256
with `GATEWAY_SIGNING_SECRET`. Raw body is standard padded Base64. Timestamp is
epoch milliseconds within ±5 minutes; clocks must be synchronized. Nonce is a
UUID and durably rejected if reused. JSON formatting/order is not signed;
canonical field values and exact embedded payload bytes are. LINE signature is
verified **before** parsing at the gateway, using a constant-time digest comparison.
Apps Script does not pretend that undocumented `e.headers` exists.

Responses: `{ "ok": true }` means durable accepted processing; Apps Script errors
are HTTP-200 `{ "ok": false, "error": "SAFE_CODE" }`. Gateway/Spring check that JSON
contract, not HTTP status alone; failures become non-2xx. The gateway forwards an
event bundle only once per successful attempt to one configured backend.
Each gateway retry uses a fresh transport nonce but preserves original event and
message IDs. Spring forwards the original authenticated envelope without changing
its nonce, so replay is checked by the same durable Apps Script nonce ledger.
Google ContentService result redirects are allowlisted and fetched
with GET, never re-posting the signed body to another host. Operator-configured
Spring URL is a trusted secret-manager setting, not a request-supplied destination.
HTTPS is mandatory for backend URLs; credentials/query strings in configuration
URLs and arbitrary redirects are rejected.

## Retry, switch, and rollback

Ingress retries/failover use the **same script project and spreadsheet**. Shared
ScriptLock fails immediately if unavailable; only an acquired lock is released.
Completion is marked after durable row acceptance; unfinished journal entries
resume by event key/message ID, deterministic private media name and row lookup.
Do not delete event/outbox keys while LINE may still redeliver. Network/Sheets/Drive
are not one transaction: this is practical durable deduplication, **not a promise
of exactly-once side effects**. Google quotas, execution timeout, manual row edits,
event-key retention and Drive consistency remain operational limits.

An authorized script operator may run `phcepCleanupExpiredNonces()` to prune only
expired transport nonce hashes with a 60-second boundary grace. It does not delete
event/outbox deduplication records or clinical records. Do not expose this editor
routine as a web endpoint.

Outbound sends persist payload and UUID `X-Line-Retry-Key` before the HTTP call.
Ambiguous retries reuse the same key; LINE's retry-key guarantee is time-bounded
(24 hours). This implementation conservatively stops ambiguous retries at
23 hours from the original persisted creation time (`AMBIGUOUS_EXPIRED`);
records missing that timestamp also stop. Old ambiguous operations must be reconciled manually, not reset and
resent blindly. A new deliberate message is a new operation, not a retry.
No automatic failover occurs after partial completion.

ScriptLock does not lock human spreadsheet edits. Do not sort, delete, move rows,
or change recipients while operations are pending. Use filters/views without
reordering storage, and reconcile pending operations before administrative edits.
Durable keys/status columns and ledger sheets are integration-owned; manual changes
can invalidate retry guarantees.

For Spring:

1. Build/test and deploy `PHCEP/spring-boot` with its documented environment.
   Keep `/internal/events` private behind gateway/service networking in addition
   to HMAC authentication. Use the **same** signing key, Apps Script URL and storage.
2. Verify signed synthetic requests reach the same event ledger; do not enable
   another LINE webhook, independent writer, or direct Java outbound sending.
3. Drain gateway in-flight requests/restart gracefully, set
   `PHCEP_BACKEND_MODE=SPRING_BOOT` and its trusted URL, restart gateway.
   The LINE webhook URL stays unchanged. If an in-flight old-mode request and a
   redelivery overlap, the shared lock/ledger resolves duplicates.
4. Rollback by draining/restarting gateway with `APPS_SCRIPT`; keep the same IDs,
   ledger/outbox and secrets. Do not switch after an error as automatic failover.

Gateway performs two attempts with 250 ms backoff and bounded request timeouts.
Spring performs one bounded Google forwarding attempt; retry is owned by the
gateway to retain the original envelope/replay contract. Large workloads need monitoring
of quotas/latency and a durable queue designed around the same event contract;
this minimal deployment deliberately does not claim production-scale throughput.

## Validation and required live smoke test

Synthetic local tests:

```sh
node --test PHCEP/tests/*.test.cjs
cd PHCEP/gateway && npm test
cd ../spring-boot && mvn test && mvn package
```

Use absolute checkout paths when executing these commands in automation.
Mock tests exercise setup reuse, schemas/protections, invitation tampering,
trigger dispatch, lock failure, durable retries, signature errors, formula
injection, private media, and optional AI. Java uses mocked configured storage
transport; it does not create live Google resources.

Implementation verification: gateway tests and local unsigned-request smoke test
passed; Apps Script mock tests passed in the implementation agents; Java Maven
verification and executable-JAR startup smoke test passed. The final combined
automated review/CodeQL tool timed out and tripped its retry circuit breaker;
that final combined validation is **not** claimed complete. Individual Java
CodeQL runs reported no alerts. Live Google/LINE authorization, publishing,
sharing and quota behavior remain untested here.

**Operator must manually verify after authorized deployment (not performed here):**

- [ ] LINE Verify sends empty signed events successfully; unsigned/tampered ingress fails.
- [ ] Synthetic LINE text and test media appear once in the configured sheet; media remains private.
- [ ] Trusted H choice fills I; explicit clinician push succeeds; deliberate retry does not duplicate push.
- [ ] B/batch sends CDR and explicit vitals invitation uses actual item IDs; both forms are accessible.
- [ ] Synthetic responses link by invitation/response ID; tampered, expired, cross-form/replayed links quarantine.
- [ ] Manual clinician scores do not overwrite Form response columns; nonapproved staff cannot edit them.
- [ ] Switch backend with unchanged LINE URL; duplicate/redelivered event appears once.
- [ ] Simulated Google/LINE failure returns non-2xx at gateway and retry resumes existing durable operation.
- [ ] Run submit reconciliation after a simulated trigger failure; check retained raw/normalized records.
- [ ] Review sharing, platform logs, retention/deletion policy and alerts before using clinical data.

Do not use this as emergency monitoring. Obtain institutional authorization,
consent and clinical review; no regulatory compliance or clinical validation is
claimed. Minimize access and retention. Authorized administrators must coordinate
deletion across Forms (`deleteResponse`/`deleteAllResponses`), raw response Sheets,
normalized/clinician/quarantine/invitation records, private Drive files and backups.
Deleting Form responses does not automatically remove Sheet rows. Preserve
nonclinical event/outbox dedup keys through the redelivery/retry horizon, then apply
an approved retention policy; deleting them early allows duplicates.

## Primary provider documentation

- [LINE receiving messages/signature and duplicate detection](https://developers.line.biz/en/docs/messaging-api/receiving-messages/)
- [LINE signature verification](https://developers.line.biz/en/docs/messaging-api/verify-webhook-signature/)
- [LINE push / X-Line-Retry-Key](https://developers.line.biz/en/reference/messaging-api/#send-push-message)
- [LINE retry-key limitations](https://developers.line.biz/en/docs/messaging-api/retrying-api-request/)
- [Apps Script web-app event object (no request headers)](https://developers.google.com/apps-script/guides/web)
- [Installable triggers and account limitations](https://developers.google.com/apps-script/guides/triggers/installable)
- [FormResponse / toPrefilledUrl](https://developers.google.com/apps-script/reference/forms/form-response)
- [Form publishing and responder permissions](https://developers.google.com/apps-script/reference/forms/form)
- [Sheet getFormUrl](https://developers.google.com/apps-script/reference/spreadsheet/sheet#getFormUrl())
- [Sheet protection](https://developers.google.com/apps-script/reference/spreadsheet/protection)
- [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings)
- [Spring Boot system requirements](https://docs.spring.io/spring-boot/system-requirements.html)

## Manual PHCEP layout deployment

### Code-only deployment to the existing web app

The operator has confirmed that the existing `CLASP_SCRIPT_ID` and
`CLASP_DEPLOYMENT_ID` secrets identify the PHCEP project and its production web
app. Use the manual **PHCEP code-only deployment** workflow
(`.github/workflows/phcep-code-deploy.yml`), on `main`, with confirmation
`DEPLOY`, to upload code and update that existing deployment without changing
its URL. It reuses the existing `CLASPRC_JSON` user OAuth secret; neither a
service account nor an API-executable deployment is required for this path.
The script ID must match the independently inspected PHCEP project
`1CpdImaCVfjNxJvBnD4xrxf5j2zAKI0mzQS-ZXeQ0H2w3aNMBaDLgCeVD`.

This workflow first runs the regression tests, including the gateway tests with
its locked dependencies, in a separate job that receives no credentials. The
deployment job then starts from a fresh checkout without those dependencies. It
backs up the current editor source as an immutable Apps Script
version before uploading, preserves the exact reviewed remote `test.js`
diagnostic helper, verifies uploaded and immutable-version source, and confirms
the existing deployment points to the new version. For the known reconciliation,
it verifies the remote property-backup helpers against the local templates and
the inventory helper against its reviewed hash, includes them in the pre-upload
source backup, and excludes them from the public LINE version. It requires the
separate version-36 backup deployment to remain listed and rejects version 36 as
the LINE target; the backup deployment's owner-only access is a separately
verified setting. The only accepted manifest difference is the known
owner-only editor HEAD to anonymous LINE web-app access transition.

A smoke test sends only an unsigned empty JSON object and requires
`INVALID_ENVELOPE`, before any event processing or spreadsheet write; it also
surfaces missing runtime configuration. Unrecognized extra files, changed
diagnostic helpers, changed private helpers, an unrecognized manifest difference,
or a deployment that does not belong to the project block the operation. It
never calls setup, migration, diagnostics, synthetic events, or any Apps Script
Execution API function; it does not change Script Properties, Forms, trigger
configuration, LINE, or Render settings. Existing triggers use editor HEAD, so
they can execute uploaded handlers before the web app is redeployed. There is no
automatic rollback; the summary records the previous deployed version and the
editor-source backup version for recovery.

Do not run **Deploy Apps Script** against this same project: that separate
workflow uploads the incompatible top-level `apps-script/` backend. Do not merge
those source trees. The layout workflow below is separate and retains its stricter
user-OAuth/API-executable requirements. Its canonical file-set check will reject
the preserved remote-only `test.js`; resolve that deliberately before attempting
layout migration rather than bypassing the check.

### Layout migration workflow

`.github/workflows/phcep-manual-layout.yml` runs
`scripts/phcep_manual_deploy.py` only through **workflow_dispatch**. It has no
push, pull-request, schedule or other automatic deployment trigger. This PR
does not dispatch a live workflow or modify Google/LINE resources. Merge the
reviewed change into `main` before attempting the manual workflow.

### Prerequisites and target verification

An authorized owner must independently verify the Apps Script project and its
association with the intended spreadsheet. The existing `PHCEP/apps-script/.clasp.json`
script ID is **unverified**; do not adopt it without verification. Root-project
CLASP secrets/configuration do not establish the PHCEP target.

Configure these repository **variables**:

| Variable | Required value |
| --- | --- |
| `PHCEP_SCRIPT_ID` | The independently verified PHCEP Apps Script project ID. |
| `PHCEP_EXPECTED_SCRIPT_ID` | The same script ID, independently verified as a second target pin. |
| `PHCEP_SPREADSHEET_ID` | Exactly `12ksl5GvgM_YVc1NjrPE9LRe_YvUgqttLl0R41z5dazo`. |
| `PHCEP_OAUTH_CLIENT_ID` | The verified custom user-OAuth client ID used by the credential. |
| `PHCEP_PREFLIGHT_SOURCE_SHA256` | Optional only when the entire remote project matches the reviewed local project; otherwise required as the canonical SHA256 of an independently reviewed previous remote source revision. Never permits a differing safety entrypoint, file set or manifest. |

Configure the repository **secret** `PHCEP_CLASPRC_JSON` with a refreshable
**script-owner user OAuth** credential. Never paste credentials into source,
issues, workflow inputs, logs or reports. Service accounts are unsupported.
The script's existing ScriptProperties `SPREADSHEET_ID` must already match the
exact spreadsheet above: the entrypoint checks it and **never overwrites it**.
This workflow does not provision credentials or repair runtime configuration.
No Gemini key is needed for this layout-only operation.

Use a custom **Desktop OAuth client** in a standard Google Cloud project
compatible with, and associated with the **same Cloud project as the script**;
do not assume clasp's default client or an unrelated client can execute it.
Enable the Apps Script API in the Cloud project and the Apps Script API
user-access toggle in the owner's Apps Script settings, plus the Google APIs
needed by the manifest's services. Authorize the owner with **every scope in
`PHCEP/apps-script/appsscript.json` plus
`https://www.googleapis.com/auth/script.projects`**. A refreshed token must have
the expected client audience and all those scopes; an old partial grant is not
sufficient. Follow the official OAuth/API-executable prerequisites rather than
substituting a web-app deployment:

- [Executing functions with the Apps Script API](https://developers.google.com/apps-script/api/how-tos/execute)
- [google/clasp: running Apps Script functions](https://github.com/google/clasp/blob/master/docs/run.md)

### One-time manual safety bootstrap

This is an explicit, separately authorized **manual prerequisite**, not something
the workflow silently performs:

1. Back up and inspect the verified project's current source, manifest and
   configuration securely. Manually install the exact reviewed PHCEP source
   **and manifest**, including `ManualMigration.gs` and its dependencies,
   **without running setup or migration**. Source installation is not permission to invoke `setupPHCEP()`
   or change existing Forms, triggers, folders, webhooks or ScriptProperties.
2. Separately establish a pre-existing **API executable**, restricted to the
   owner (`executionApi.access: MYSELF`); a web app is not an API executable.
   Preserve existing web-app configuration. The runner invokes the owner with
   `devMode: true`, so it executes the latest saved source, not an old deployment
   version. Keep concurrent editor/source changes out of the deployment window.
3. Align the reviewed local and remote manifests before dispatch. The runner
   requires **exact parsed manifest equality before any remote execution, in
   both dry-run and apply modes**. The reviewed local
   manifest includes `executionApi.access: MYSELF` and leaves `webapp` unchanged,
   so installing that exact manifest supports the owner-only API prerequisite.
   Adding an API setting only remotely, or any other manifest drift, would block
   apply. Do not remove or bypass the equality check.

A dry run **never uploads source**, including when the preview entrypoint is
missing or differs. It fails closed with
`PREVIEW_UNAVAILABLE_BOOTSTRAP_REQUIRED` until the reviewed safety entrypoint
has been installed manually. Do not use apply as a bootstrap shortcut.

Before any `scripts.run` call in either mode, the runner verifies the entire
remote file set, parsed manifest equality, and exact `ManualMigration` source.
It also checks the canonical SHA256 of the **whole project**, because other
`.gs` files share globals and could override the preview's code. The remote
project must match the local reviewed project, or match the independently
reviewed previous revision pinned by `PHCEP_PREFLIGHT_SOURCE_SHA256`. That
optional pin permits only reviewed non-wrapper source differences; it does
not relax the safety-entrypoint, file-set or manifest checks.

To obtain a previous revision's pin, use a trusted checkout of that reviewed
revision, with the canonical-digest helper available, and run from its trusted
repository root:

```sh
python3 -c 'from scripts.phcep_manual_deploy import content_digest, local_content; print(content_digest(local_content()))'
```

Independently confirm that revision is the intended previously installed
project before setting the variable. **Never copy a hash of unknown live code
and thereby bless unreviewed source.** If a trusted previous canonical hash
is unavailable, manually review and bootstrap the exact latest source and
manifest instead. Missing or incorrect pins for differing non-wrapper source
fail closed with `SOURCE_INTEGRITY_PIN_REQUIRED`.

### Run dry first, then explicitly apply

1. Merge first. In GitHub **Actions → PHCEP manual layout deployment**, choose
   **Run workflow**, branch **main**, enter the exact confirmation **APPLY**,
   and leave **dry_run** checked (the default). Confirmation is required even
   for dry run; non-`main` dispatches are rejected before checkout/secrets.
2. Review the sanitized job summary/report and resolve every blocker. A
   successful dry run performs read-only target, credential and layout
   preflight, including whole-project source integrity, file-set and manifest
   checks before execution; it does not upload code or migrate sheets.
   Dry-run success does not guarantee a later apply if remote state changes.
3. Before apply, take an owner-verified backup in a secure,
   **clinical-approved location**, outside Actions logs/artifacts. Preserve
   sheet data, layout and protections, Forms and responses, resource IDs and
   runtime configuration. Coordinate with other operators and pause human
   spreadsheet edits; ScriptLock does not lock human editing.
4. Dispatch the same workflow again on **main**, enter **APPLY**, and explicitly
   uncheck **dry_run**. Check the commit being applied and review the resulting
   before/after report, including known partial changes and unknown outcomes.

The workflow runs local safety tests before accessing Google and serializes
this target without cancelling an in-flight run. It uses the Apps Script REST
API, **not the clasp CLI**. It reuses the existing credential-normalization
helper in memory; it does not write a credential file or log secrets. Both
modes use a fixed source-file allowlist and reject unknown/missing remote files,
manifest drift and unpinned source drift before any remote execution. Apply
then replaces whole-project source while preserving the checked manifest and
existing web-app settings. It does not call version/deployment creation or
update APIs, or update webhooks.

### Migration limits and report interpretation

The entrypoint calls only the existing narrow `phcepMigrateLayout_`: it can
create missing managed sheets and refresh managed schemas, validations,
protections, sheet order and the overview. It does **not** run setup, create
Forms, triggers or folders, or change runtime IDs. Existing operator/control
blocks outside the supported **M-column** start are rejected, not relocated.
Unsupported/conflicting headers and response-sheet layouts require separate
human review, not a forced migration. K/L are hidden only when the operator
block is first created; repeating migration does not re-hide them if an
operator has subsequently unhidden them.

Before/after reports contain allowlisted, sanitized **schema metadata**, not
clinical cell contents, arbitrary remote error text, resource IDs or URLs.
The fixed target is documented here; report metadata does not disclose those
identifiers. Summaries and the `phcep-manual-layout-report` artifact have a
short artifact retention of **3 days**; follow the repository's access and
log-retention policy too. Unknown observations are `null`, not fabricated
zeroes or guarantees. Forms inventory records whether each existing Form is
configured and readable, and its item count when readable. It opens configured
Forms read-only; it does not expose item titles, values, responses, URLs or IDs.
Forms reporting is metadata-only: “unchanged” means unchanged observable
metadata, and inaccessible/unobservable state is “unknown”; neither proves exact
unchanged questions, responses, sharing or content. Likewise,
unchanged sheet metadata does not prove unchanged cells, formatting,
validations or protection contents.

Apply is **not atomic**: source upload may succeed before migration fails,
and migration can leave partial sheet changes. The runner does not
automatically retry Google mutations or roll back; after a timeout the remote
outcome can be unknown. Once source upload is attempted, the report clears
`after` to `null` until a fresh migration result is available; an earlier preview
must not be mistaken for proof of an unchanged post-timeout state.
Inspect the reported completed stages and known
before/after changes, then securely verify the live state before deciding
whether any further operation is safe. **Do not blindly rerun an unknown
result.** Rolling back Apps Script source does not reverse sheet changes;
use the approved backup and an owner-reviewed recovery plan.

### Blockers and safe diagnostics

Diagnostics intentionally suppress raw Google responses. Never enable secret
or clinical-data logging to investigate a failure.

| Diagnostic / symptom | Operator action |
| --- | --- |
| `MAIN_ONLY`, `CONFIRMATION_REQUIRED` | Merge first, select `main`, and enter `APPLY` exactly, including for dry run. |
| `SCRIPT_ID_PIN_REQUIRED`, `TARGET_MISMATCH` | Independently verify both script-ID variables and the exact spreadsheet variable; do not guess from existing clasp configuration. |
| Invalid, non-user or non-refreshable OAuth credential | Complete the owner-user OAuth prerequisite and securely replace the PHCEP-specific secret; do not use a service account. |
| `OAUTH_CLIENT_MISMATCH`, `OAUTH_SCOPES_REQUIRED` | Check custom Desktop client/audience and same Cloud project; reauthorize all manifest scopes plus `script.projects`. |
| `PREVIEW_UNAVAILABLE_BOOTSTRAP_REQUIRED` | Manually install the exact reviewed source and manifest without executing setup/migration, separately establish the owner-only API executable, then repeat dry run. |
| `REMOTE_FILE_SET_MISMATCH`, `MANIFEST_MISMATCH` | Review source drift and reconcile the exact allowlist/manifest, including owner-only `executionApi`, without deleting unknown files or weakening guards. |
| `SOURCE_INTEGRITY_PIN_REQUIRED` | Use the canonical hash from an independently reviewed trusted previous checkout, or manually bootstrap exact latest reviewed source/manifest. Never pin unknown live code merely to pass preflight. |
| Remote migration blocked / unsupported layout | Privately check ScriptProperties `SPREADSHEET_ID`, authorized owner/editor access, headers, response-sheet conflicts, overview ownership and operator block at M. Review unsupported layouts manually; no automatic relocation. |
| API/execution failure | Check API enablement, owner user-access toggle, pre-existing API executable, owner identity, scopes and Cloud-project compatibility. If apply began, reconcile possible partial/unknown changes before any rerun. |
