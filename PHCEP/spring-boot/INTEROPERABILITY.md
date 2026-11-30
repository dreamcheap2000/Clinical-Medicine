# PHCEP TW Core FHIR and HL7 v2 interoperability

## Scope

PHCEP's Spring service now includes a **disabled-by-default internal normalization
boundary** for:

- TW Core 1.0.0 / FHIR R4.0.1 resources; and
- HL7 v2 ADT and ORU messages converted to a PHCEP minimum-necessary clinical
  subset that uses TW Core canonical profile URLs.

This is not a public FHIR server, a full TW Core validator, an MLLP listener, a
patient-matching service, an order interface, a PACS image service, or a
replacement for hospital SSO, authorization, audit and retention. It does not
write to PHCEP Apps Script or Google Sheets.

The live endpoints are under `/internal/interoperability/` and must never be
published as a public PHCEP/GitHub Pages/Render endpoint.

Primary standards references:

- [TW Core IG 1.0.0](https://twcore.mohw.gov.tw/ig/twcore/)
- [TW Core package list](https://twcore.mohw.gov.tw/ig/twcore/package-list.json)
- [FHIR R4 Security](https://hl7.org/fhir/R4/security.html)
- [FHIR R4 AuditEvent](https://hl7.org/fhir/R4/auditevent.html)

FHIR itself is not an authentication, authorization or audit protocol. The
hospital security subsystem remains mandatory around this adapter.

## Official standards pinned

The adapter contract is pinned to:

- package: `tw.gov.mohw.twcore`
- TW Core IG: `1.0.0`
- release date: `2025-12-10`
- FHIR: `4.0.1` / R4
- canonical root:
  `https://twcore.mohw.gov.tw/ig/twcore/StructureDefinition/`

The canonical profile URLs used by the adapter are pinned in
`src/main/resources/org/phcep/adapter/interop/twcore-1.0.0.json`.

Supported resource types:

- Patient
- Encounter
- Observation
- Condition
- DiagnosticReport
- ImagingStudy
- Procedure
- ServiceRequest
- MessageHeader inside a TW Core message Bundle
- Bundle (`collection`, `searchset`, and supported `message`)

The adapter accepts only a current TW Core profile in `meta.profile` for every
supported resource. Write/transaction/batch bundles are rejected.

## Important conformance boundary

The Java adapter validates a deliberately constrained PHCEP subset:

- exact resource/profile pairing;
- single patient and single encounter;
- one-event identity consistency;
- required status, code, subject and reference shapes;
- allowed Bundle intent;
- bounded nested fields and body sizes;
- no external reference dereferencing;
- no contained or embedded binary/document content; and
- no exported name, address, telecom, birth date, narrative or attached image.

It is **not a claim of full TW Core Implementation Guide conformance**.
Production deployment must additionally run the pinned official TW Core package
through the hospital's approved FHIR validator/build pipeline and compare its
result with this normalizer. A hospital project profile may tighten cardinality,
terminology, matching or workflow beyond the base IG.

## FHIR normalization endpoint

```http
POST /internal/interoperability/fhir/normalize
Content-Type: application/json
Cache-Control: no-store
```

The POST body is a signed envelope, not a raw FHIR resource. The
`rawBody` contains canonical base64 of a TW Core FHIR JSON resource or Bundle.

Envelope fields, exactly:

```json
{
  "version": 1,
  "source": "TCH-HIS",
  "messageId": "SOURCE-REQUEST-ID",
  "timestamp": 0,
  "nonce": "00000000-0000-4000-8000-000000000000",
  "contentType": "application/fhir+json",
  "rawBody": "BASE64_OF_FHIR_JSON",
  "signature": "BASE64_HMAC_SHA256"
}
```

All eight fields are required; unknown and duplicate fields are rejected. The
`source` must be an exact value from
`PHCEP_INTEROPERABILITY_ALLOWED_SOURCES`. The timestamp window is five minutes.
`nonce` is a UUID v1-v8 with the RFC variant.

HMAC-SHA256 key:
`PHCEP_INTEROPERABILITY_SIGNING_SECRET`

UTF-8 signing string, with no final newline:

```text
1\n<source>\n<messageId>\n<timestamp>\n<nonce>\n<contentType>\n<rawBody>
```

The response is a normalized PHCEP object, not a new FHIR resource:

```json
{
  "exchangeVersion": 1,
  "source": "TCH-HIS",
  "format": "FHIR_R4_TW_CORE",
  "messageHash": "keyed-pseudonym",
  "twCoreVersion": "1.0.0",
  "fhirVersion": "4.0.1",
  "patientReference": "urn:phcep:patient:...",
  "encounter": {},
  "conditions": [],
  "observations": [],
  "procedures": [],
  "serviceRequests": [],
  "diagnosticReports": [],
  "imagingStudies": [],
  "omittedTextCount": 0,
  "resourceCount": 0,
  "validationMode": "TW_CORE_PROFILE_AND_MINIMUM_NECESSARY_SUBSET"
}
```

Direct FHIR IDs, names, telecom, addresses, birth dates, narrative, report
conclusion and attached data are not copied to this response. Codes, coded
values, bounded quantities, effective dates, statuses and opaque internal
references are retained when needed for the hospital workflow.

## HL7 v2 normalization endpoint

```http
POST /internal/interoperability/hl7-v2/normalize
Content-Type: application/json
Cache-Control: no-store
```

The outer signed envelope is identical, except:

```json
"contentType": "application/hl7-v2"
```

`rawBody` is the UTF-8 HL7 v2 message.

Supported:

| Message | Supported events / segments |
| --- | --- |
| `ADT` | `A01`, `A02`, `A03`, `A04`, `A08` |
| `ORU` | `R01` |
| Identity/encounter | `MSH`, `EVN`, `PID`, `PV1` |
| Clinical result | `OBR`, `OBX` |
| Optional coded events | `DG1`, `PR1` |
| Parsed/ignored safely | `ORC`, `NTE`, `AL1`, `NK1`, `PD1` |

Only numeric and coded OBX values are exported. `ST`, `TX`, `FT` and other
free-text result values are counted as omitted. `PID-5` and other demographic
text are parsed only for framing validation and never returned. A patient
identifier with assigning authority and a visit identifier are required.

Selected code-system mappings:

- `LN`, `LN2`, `LOINC` → `http://loinc.org`
- `ICD10`, `I10`, `ICD10CM` → FHIR ICD-10-CM URI
- `ICD10PCS`, `I10P` → FHIR ICD-10-PCS URI
- `SNM`, `SNOMED`, `SNOMEDCT` → SNOMED CT URI
- other local systems → keyed opaque URN

The endpoint does not speak raw MLLP, generate `ACK/NAK`, or hold a message queue.
Terminate MLLP at an approved hospital integration engine. The engine should
perform MLLP framing, HL7 ACK, source validation, retransmission handling and
durable queueing, then send the signed envelope to this HTTP boundary. Do not open
an MLLP listener directly on the public Render service.

## Runtime configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `PHCEP_INTEROPERABILITY_ENABLED` | Always | Exactly `true` or `false`; default false |
| `PHCEP_INTEROPERABILITY_SIGNING_SECRET` | When enabled | At least 32 random, no-whitespace characters; distinct from LINE/gateway/pseudonym keys |
| `PHCEP_INTEROPERABILITY_PSEUDONYM_SECRET` | When enabled | Separate 32-byte HMAC key; canonical base64 of 32 random bytes recommended |
| `PHCEP_INTEROPERABILITY_ALLOWED_SOURCES` | When enabled | Comma-separated exact source IDs, no wildcard |
| `PHCEP_INTEROPERABILITY_TW_CORE_VERSION` | Optional when enabled | Must be `1.0.0` for this release |

Existing Spring runtime variables remain required for the original LINE adapter:
`LINE_CHANNEL_SECRET`, `GATEWAY_SIGNING_SECRET`, `PHCEP_APPS_SCRIPT_URL`, and
`PORT`.

Never place real values in `.env.example`, GitHub, a command-line Java property,
application logs, Sheets, FHIR examples, tickets or browser storage. Use the
hospital secret manager and a controlled deployment process.

## Data safety controls implemented in code

1. Interoperability is disabled by default.
2. Every enabled request requires a valid HMAC, current timestamp, random nonce,
   exact source allowlist and exact content type.
3. Request envelope and decoded payload sizes are bounded.
4. JSON duplicate keys and trailing data are rejected.
5. HL7 control characters, malformed separators, excess segments and excess
   fields are rejected.
6. FHIR references cannot point to external HTTP resources; the adapter never
   dereferences a URL.
7. `Binary`, `Media`, `DocumentReference`, contained resources and embedded
   attachment/presentation data are rejected.
8. Names, addresses, telecom, demographics, narratives, report conclusions and
   raw free-text clinical results are not exported.
9. Patient, encounter, result and message references are HMAC-pseudonymized with
   a separate key.
10. Responses use `Cache-Control: no-store` and `Pragma: no-cache`.
11. Errors contain fixed codes only; request bodies, parsed values and raw stack
    traces are not logged.
12. Audit records contain only accepted/rejected outcome, fixed reason,
    allowlisted source, format, keyed hash and resource count.

## Controls still owned by the hospital

The adapter does not replace:

- approved TLS/mTLS and network segmentation;
- hospital SSO and server-side role/case authorization;
- patient/encounter matching, MPI rules and mismatch handling;
- consent, purpose-of-use and emergency-access policy;
- full TW Core IG validation using the official package;
- HL7 source-specific conformance and interface testing;
- durable idempotency and duplicate/replay storage;
- durable AuditEvent/SIEM storage and protected retention;
- encryption at rest, database backup and disaster recovery;
- break-glass, access review, vendor access and incident response;
- clinical validation, staffing, credentialing and downtime procedures.

Because normalization has no clinical side effects, the adapter is safe to retry
only at this boundary. A downstream service that writes a case or queue must own
durable request IDs, transactions and uncertainty resolution. It must not treat a
successful normalization response as clinical acceptance.

## Identity and reference design

PHCEP returns pseudonymous FHIR-style URNs. The hospital identity/matching service
must translate an authorized pseudonymous source reference through a protected,
audited mapping table. Do not use the HMAC output as a public patient identifier
or attempt to reverse it from logs.

The pseudonym key must be backed up separately from the signing key, stable across
deployments for continuity, rotated through an approved re-identification and
migration plan, and never printed or committed.

## Audit integration

`StructuredInteropAuditSink` emits a safe structured application log. In
production, replace/augment it with the hospital's append-only audit store or
SIEM through the `InteropAuditSink` interface. Access, export and retention of
audit data must follow the hospital policy. Ordinary clinical or public users
should not receive raw audit events.

Suggested durable audit fields:

- timestamp from a synchronized, trusted clock;
- source and transport identity;
- authenticated service principal;
- keyed message hash;
- source/destination branch;
- requested operation and outcome;
- fixed reason/error code;
- case/event id in the approved clinical store;
- consent/purpose-of-use authorization result;
- retention and correlation policy.

Do not add raw payload, patient name, IDs, HL7 fields, FHIR text, image links or
tokens to application logs.

## Readiness and rollout

1. Run all tests with the configured Java release.
2. Validate the exact official TW Core package in an approved offline/CI
   environment.
3. Configure private DNS, TLS/mTLS, network ACL, secret manager and source
   allowlist.
4. Connect an approved HL7 integration engine; do not expose MLLP directly.
5. Run synthetic FHIR/HL7 tests for every source and message type.
6. Verify no request/response body appears in application, proxy, APM or SIEM
   infrastructure logs.
7. Connect and test a durable audit sink.
8. Shadow-test normalization without clinical action.
9. Connect an approved internal EVT service only after identity matching, RBAC,
   persistence, concurrency, retention, downtime and incident reviews.
10. Enable the endpoint for a limited source and monitor fixed audit outcomes.

## Validation commands

```powershell
mvn -f PHCEP\spring-boot\pom.xml verify
```

The interoperability tests cover:

- signed envelope tamper/replay-window/source checks;
- disabled-by-default behavior;
- TW Core resource/profile/Bundle constraints;
- single-patient and single-encounter enforcement;
- external URL, write-Bundle, embedded-data and narrative limits;
- direct identifier/name/text exclusion;
- HL7 ADT and ORU conversion;
- numeric/coded result export and text omission;
- HTTP no-store behavior and safe fixed errors;
- de-identified audit summaries.

## Fixed error classes

| HTTP | Examples |
| --- | --- |
| 400 | malformed JSON/HL7, unsupported profile/resource/message, patient/encounter mismatch, external reference |
| 401 | missing/invalid/expired HMAC envelope |
| 403 | source not allowlisted |
| 413 | envelope or payload too large |
| 503 | interoperability explicitly disabled |

The caller receives a fixed code, never an exception message, raw body or private
remote detail.
