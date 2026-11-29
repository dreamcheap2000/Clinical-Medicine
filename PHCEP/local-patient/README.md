# Workstation-local NHI bridge (synthetic pilot)

This optional prototype routes 高血脂 and HaH patient API requests through a
service bound to the hospital workstation's `127.0.0.1:48321`, rather than the
Render LINE service. It still sends patient data over HTTPS to the existing
Google Apps Script receiver and Google Sheet:

```text
NHI page → Tampermonkey → workstation loopback → Google Apps Script → Google Sheet
```

The existing Render service and LINE webhook are **not changed**. Google Sheets
approval alone does not establish approval for this exact Apps Script deployment,
workstation bridge, browser extension, data flow, or NHI automation. Obtain the
hospital's confirmation and security review before identifiable data is used.
The prototype has only been tested with synthetic data; flags do not distinguish
synthetic from real records. Neither NHI page has been validated live. NHI
review and final submission are always manual.

## Preparation

- Use a dedicated, hospital-managed workstation with approved Node 22+ and
  Tampermonkey **build 6180+**. Keep the workstation, browser and extensions
  updated; lock the session and limit local users. A loopback service is not
  protected from malicious local processes or extensions. The bridge uses a
  bearer token, not per-user login or a complete clinical access audit.
- Confirm that the Sheet, its bound Apps Script web app and all recipients,
  processing locations, and retention are approved. Protect the Google account
  and Sheet sharing. Apps Script needs the same signing key as the bridge.
- Because the existing Render patient API may still be enabled and may hold the
  same Apps Script signing key, merely starting this bridge **does not remove
  Render's existing access**. Coordinate a cutover with the operator: disable
  the old patient API and rotate the receiver signing key only after confirming
  the impact on the existing 高血脂 workflow. Do not disable the LINE webhook.
  Until then, do not claim that Render can no longer access the receiver.
- Use a separate random clinician token for the local bridge and a distinct
  Apps Script signing key, both at least 32 characters. Keep them out of source,
  command history, spreadsheets, tickets and logs. Anyone with the signing key
  can issue signed patient requests. Do not send keys to this chat.

## Build and configure

From the repository root, with the reviewed gateway dependencies already
installed:

```powershell
node PHCEP\local-patient\build.cjs
```

Install `.build\HighRiskLocal.user.js` and `.build\HaHLocal.user.js` from this
directory in Tampermonkey. Disable the old Render-based assistants before
enabling the local versions, to avoid duplicate panels or conflicting changes.
The build checks the pinned 高血脂 source and fails if it changes; review any
updates rather than bypassing that check. The generated assistants do not
fall back to Render. They use separate Tampermonkey token storage.

Configure these **process environment variables** in a private, approved manner
before starting the bridge; do not put their values in scripts or checked-in
files:

| Variable | Value |
| --- | --- |
| `LOCAL_PATIENT_ENABLED` | `true` for the synthetic pilot |
| `LOCAL_HAH_ENABLED` | `true` to enable HaH; absent or `false` disables HaH |
| `PATIENT_BACKEND` | `APPS_SCRIPT` |
| `PATIENT_API_TOKEN` | New random local clinician token |
| `PHCEP_PATIENT_APPS_SCRIPT_URL` | Approved, existing patient receiver `/exec` URL |
| `PATIENT_APPS_SCRIPT_SIGNING_SECRET` | Receiver's separate signing key |

Run `node PHCEP\local-patient\server.cjs` on that workstation. It fails closed
if not explicitly enabled, configuration is invalid, or the fixed port is
unavailable. The local assistants' token menus must be configured with the
same local clinician token. Stop the bridge with Ctrl+C and clear the token
from both Tampermonkey menus when access is revoked.

For HaH, the bound Sheet project must also contain the reviewed HaH receiver
changes and `HAH_DATA_ENABLED=true`; the newly created HaH tab is currently
empty. Follow [HaH setup](../nhi-sheet-script/HaH-README.md), but do **not**
enable the Render HaH flag for this local deployment. Deploying a new Apps
Script version and rotating keys can affect the existing live workflow; inspect
the actual project and coordinate this separately.

## Behavior and limitations

- The bridge binds only to IPv4 loopback, rejects unexpected Host headers,
  authenticates patient routes, avoids patient payloads in application logs,
  and uses the existing signed, locked Apps Script transport. Google-hosted
  services and any approved endpoint protections remain in the data path.
- The local 高血脂 assistant keeps temporary patient state **in memory only**,
  not page `sessionStorage`. A page reload or NHI postback loses that state;
  reload the record and review it again. The HaH assistant likewise keeps
  extraction retry state only while its page remains open. After an uncertain
  write or reload, inspect the Sheet before retrying to avoid duplicate rows.
- Re-test with synthetic records on the actual workstation and NHI test page:
  no listener on other interfaces, unauthorized requests denied, matching
  identity, stale/conflicting data, postbacks, extraction retry, and manual
  final review. Never assume a successful automated fill is clinically correct.
- This single-user prototype is **not** a substitute for hospital-managed
  identity, role-based access, patient-access audit, credential rotation,
  endpoint protection, incident response, and formal deployment approval.
  A future Spring Boot implementation can preserve the documented API contract,
  but is not implemented here.

Run local regression checks:

```powershell
node --test PHCEP\local-patient\local.test.cjs PHCEP\tests\hah-browser.test.cjs PHCEP\tests\nhi-import.test.cjs PHCEP\gateway\test\patient-api.test.cjs PHCEP\gateway\test\gateway.test.cjs PHCEP\nhi-cloud\test\receiver.test.cjs
```
