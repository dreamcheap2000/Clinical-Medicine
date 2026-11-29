# 在宅急症 HaH Sheet assistant — synthetic prototype

This code creates a **separate tab** `NHI在宅急症個案` in the existing
高血脂 spreadsheet. It has not been installed, deployed, or verified against
the current NHI page. Use **synthetic data only** until the institution has
approved the NHI interaction, Google storage, gateway, access controls and
workflow. The flags below do not distinguish synthetic data from real data.
NHI login, verification, review and submission always remain manual.

For a synthetic workstation-local alternative to the Render patient route,
see the [local bridge pilot](../local-patient/README.md).

## Installation by the spreadsheet and service owner

1. Back up and inspect the existing spreadsheet's **bound Apps Script project**
   and its deployed version. Verify it is the existing 高血脂 patient receiver,
   not the unrelated LINE script. Do not overwrite or deploy unrelated live
   code. Review and merge `HahSheet.gs`, the HaH dispatch changes in
   `NhiPatientApi.gs`, and the optional HaH menu in `NhiSheet.gs` with the
   actual project. If the live code differs, resolve the differences before
   deployment. Preserve its signing key and existing configuration.
2. Save the project, reload the spreadsheet, then use the **NHI 高血脂** menu
   to establish/check the existing 高血脂 tab first, and choose
   **建立／檢查在宅急症工作表**. Authorize Google if prompted. Alternatively,
   run `nhiSetupSheet` and `hahSetupSheet` in the bound script editor. The first
   function also sets `NHI_PATIENT_SHEET_ID`, required by the web app. Review
   the empty new tab; this does not enable patient data transfer.
3. Only in an approved synthetic environment, set the Apps Script **Script
   Property** `HAH_DATA_ENABLED` to `true`, and deploy a reviewed new version
   of the existing patient web app. In the gateway environment set
   `PATIENT_API_ENABLED=true`, `PATIENT_BACKEND=APPS_SCRIPT`, and
   `HAH_API_ENABLED=true`. Reuse the existing patient endpoint, clinician token
   and separate server signing secret; never expose or commit them. Verify
   configuration before restarting the shared LINE gateway: invalid enabled
   settings prevent startup. See [gateway setup](../gateway/PATIENT-API.md).
   Both HaH flags default to disabled. To stop HaH, set either flag false;
   disabling the patient API affects 高血脂 too. Roll back the deployment if
   necessary without changing LINE configuration.
4. Install [HaH.user.js](HaH.user.js) in Tampermonkey on the authorized
   workstation. **Tampermonkey build 6180 or later is required**: its
   [`redirect: error` support](https://www.tampermonkey.net/documentation.php?locale=en&q=GM_xmlhttpRequest)
   prevents redirects from forwarding the bearer token. Do not use another
   userscript manager or an older build without verifying equivalent behavior.
   The gateway origin is fixed in the script; review it before installation.
   Use the Tampermonkey menu to enter the clinician token, not Google/NHI
   credentials. The token is stored in Tampermonkey; delete it using the menu
   when access is revoked. Avoid shared browser profiles.
5. Test the complete flow with synthetic records, including disabled/unauthorized
   requests, mismatched identity, repeated extraction, and checks on the live
   NHI controls. The captured page may be outdated; local tests alone do not
   establish that NHI accepts these operations.

## Using the worksheet

Each row is a separate record. Select one blank row in the HaH tab and choose
**初始化選取的在宅急症資料列** in the spreadsheet menu. It creates a unique
`recordId` and sets `workflowStatus` to `DRAFT` without overwriting an existing
record. Enter data as **plain text**, then review it and manually change status
to `PENDING` only when ready for a Sheet → NHI transfer. Never edit
`recordId` or `extractionRequestId`; do not reorder or rename headers.

Columns use technical NHI control IDs rather than finalized clinical labels.
Until a clinician verifies each mapping against the current NHI page, **do not
guess which numbered option corresponds to a clinical answer**. The principal
groups are:

| Columns | Meaning |
| --- | --- |
| `cph_txtID`, `cph_txtBirth_txt`, `cph_txtNAME` | Identity; ID and birthday are required. Dates: `YYYY/MM/DD` or ROC `YYY/MM/DD`. |
| `cph_txtHOSP_TEAM_ID`, `cph_txtPRSN_ID`, `cph_txtNURSE_PRSN_ID` | Team, physician and nurse; use NHI lookup manually. |
| `cph_txtCASE_DATE_txt`, `cph_txtAPPL_DATE_txt`, `cph_selAreaNo1`, `cph_selAreaNo2` | Dates and location; complete in NHI manually. |
| `cph_ralLIVING_STATUS*`, `cph_chkLANGUAGE_*`, `cph_chkSOCIAL_WELFARE*` | Living, language and welfare options. |
| `cph_chkCAREGIVERS_*`, `cph_chkDECISION_*`, `cph_txtCONTACT*` | Caregiver, decision maker and contact. |
| `cph_ralCONS_STATUS_*`, `cph_ralMOOD_STATUS_*`, `cph_ralUNDERSTAND_*` | Consciousness, mood and understanding. |
| `cph_chkBRE*`, `cph_ralEAT_*`, `cph_chkDRAIN*`, `cph_ralSKIN*`, `cph_chkSKIN_TYPE*`, `cph_chkTUBE_*` | Respiratory, eating, elimination, skin and tube options. |
| `cph_txtADL`, `cph_txtLIMBS_*`, `cph_txtNARRATIVE` | ADL, limbs and assessment narrative; Barthel dialog/ADL is manual. |
| `cph_cboINDICATIONS_txt`, `cph_cboCARE_MODEL_txt`, `cph_txtICD_CODE*`, `cph_txtCARE_PLAN`, `cph_chkORDER_*`, `cph_txtORDER` | Indication, model, diagnoses, plan and orders; server-dependent selections are manual. |

For choice columns, text `1` means selected, text `0` means explicitly not
selected, and **blank means unknown/not supplied**, not false. Use the provided
dropdowns. Extraction includes checked controls as `1`; it does not assert
that unchecked, unavailable or hidden controls are false. Formula-like input,
unexpected types, invalid choices and missing identity are rejected. Keep text
formatting when pasting; numbers, dates and booleans pasted as non-text values
may be rejected. Free text and choice values must still be clinically reviewed.

## Transfers and recovery

- **Sheet → NHI:** open the application page, manually identify the person,
  enter the row's `recordId` in the panel, and request a fill. The assistant
  compares NHI ID and birthday, checks existing values and selections, previews
  fields, and asks for confirmation. It re-reads the Sheet before applying. It
  fills only supported empty controls and does not erase existing selections.
  Lookups, dialogs, unavailable/read-only controls and server-postback fields
  must be handled manually. NHI page changes or event handlers may interrupt
  filling; a partial-fill warning requires a full manual review. Always inspect
  all fields and perform NHI validation and final submission yourself.
- **NHI → Sheet:** the panel previews the visible supported data and asks for
  confirmation before creating a new `DRAFT` row at the top. It does not update
  previous rows and does not submit NHI. An extraction request can be retried
  idempotently **while the same page remains open and its data is unchanged**.
  After a timeout, reload, navigation, or changed data, the result can be
  unknown: check the Sheet for the new row before starting another extraction,
  or a duplicate may be created. Data is not retained across page reloads.

## HTTP contract for a future Spring Boot backend

Spring Boot is **not implemented**. A replacement must preserve these semantics
and equivalent authentication, authorization, privacy, validation, locking and
idempotency; merely implementing the paths is insufficient.

Both endpoints use HTTPS, `Authorization: Bearer <clinician-token>`,
`Content-Type: application/json`, no query parameters, and `Cache-Control:
no-store`. JSON bodies are limited to 16 KiB by the gateway. UUIDs use
`8-4-4-4-12` hexadecimal form. Fields are the allowlisted source-control IDs
in `HahSheet.gs`, with string values up to 2,000 characters, no formula-like
or unsafe control characters, and required nonblank `cph_txtID` and
`cph_txtBirth_txt`. Choice values are `"0"` or `"1"`.

* `POST /api/hah/read`: `{"recordId":"<uuid>"}` returns
  `{"success":true,"recordId":"<uuid>","fields":{...}}` for one `PENDING`
  record. Unknown IDs return 404; non-pending records return 409.
* `POST /api/hah/extract`: `{"requestId":"<uuid>","fields":{...}}` creates a
  new row and returns `{"success":true,"recordId":"<uuid>","workflowStatus":"DRAFT"}`.
  Retrying the same request ID and normalized fields returns the same record;
  using that ID for different fields returns 409. This receipt is stored in the
  Sheet and must not be modified. Retrying after a lost response with a *new*
  request ID cannot be deduplicated.
* Errors have `{"success":false,"error":"<code>"}`. Typical statuses: 400
  invalid request/fields, 401 unauthorized, 404 unknown record, 409 conflict,
  413 oversized request, 429 rate limited, 502 upstream failure, 503 disabled
  or unavailable. The userscript deliberately shows a generic service error;
  operators should investigate safe server error codes without logging records.

Synthetic validation from repository root:

```powershell
node --test PHCEP\tests\hah-browser.test.cjs PHCEP\tests\nhi-import.test.cjs PHCEP\gateway\test\patient-api.test.cjs PHCEP\gateway\test\gateway.test.cjs
```
