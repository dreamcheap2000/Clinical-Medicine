# PHCEP LINE availability monitor

The GitHub Actions workflow runs approximately every 15 minutes and can also be
started manually. It checks Render `/healthz` and sends an unsigned empty object
directly to the configured PHCEP Apps Script web app, expecting
`INVALID_ENVELOPE`. It sends no LINE events and does not write monitoring rows.
Three attempts are made before reporting a failure; logs contain only fixed
status codes, never URLs, credentials, or response bodies.

To enable it:

1. Put the workflow and monitor source on the repository's default branch.
2. In GitHub repository **Settings → Secrets and variables → Actions**, create
   the secret `PHCEP_MONITOR_APPS_SCRIPT_URL` containing the exact PHCEP `/exec`
   URL configured on Render. Do not paste it into an issue, log, or chat.
3. In GitHub notification settings, enable Actions email notifications for
   failed workflows. Scheduled-run notifications go to the workflow's actor;
   check the recipient and email delivery with a controlled failure.
4. Run the workflow manually and confirm both checks pass. Confirm that a
   controlled failure sends an alert, then restore the configuration and run it
   successfully again.

### Email the deployment owner a Google access button (optional)

GitHub's built-in failure email cannot be customized. The monitor can send a
separate email through an approved authenticated SMTP relay, independent of
the failing Google grant. In **Settings → Secrets and variables → Actions** set:

| Kind | Name | Value |
| --- | --- | --- |
| Existing secret | `CLASP_SCRIPT_ID` | Canonical PHCEP Apps Script project ID already used by code-only deployment; not the web-app deployment ID |
| Secret | `PHCEP_REAUTH_EMAIL_TO` | One private mailbox belonging to the PHCEP web-app deployment owner; not a list |
| Secret | `PHCEP_REAUTH_EMAIL_FROM` | One sender address approved by the relay |
| Secrets | `PHCEP_REAUTH_SMTP_USER`, `PHCEP_REAUTH_SMTP_PASSWORD` | Dedicated relay login and password; not the owner's Google password |
| Variable | `PHCEP_REAUTH_SMTP_PORT` | `587` (default, STARTTLS required) or `465` (implicit TLS) |
| Variable | `PHCEP_REAUTH_SMTP_HOST` | Relay hostname; set last to enable, remove to disable |

Only three Google HTTP 403 responses in one scheduled run trigger the email. A recovered
retry, mixed failures, or a gateway-only failure do not. Email delivery never
turns a failed check green. Each qualifying run can send another alert.

#### Personal Gmail setup

Personal Gmail uses `smtp.gmail.com`, not the Workspace `smtp-relay.gmail.com`
service. Set `PHCEP_REAUTH_SMTP_PORT` to `587`. Enable 2-Step Verification and
create a dedicated [Google app password](https://myaccount.google.com/apppasswords)
yourself; put that password (without display spaces) in
`PHCEP_REAUTH_SMTP_PASSWORD`. Never use the normal Google account password or
paste credentials into chat, workflow inputs, or source. If app passwords are
unavailable, use another approved relay rather than weakening account security.
Use the sending Gmail address for both `PHCEP_REAUTH_SMTP_USER` and
`PHCEP_REAUTH_EMAIL_FROM`, and the private deployment-owner mailbox for
`PHCEP_REAUTH_EMAIL_TO`. Set `PHCEP_REAUTH_SMTP_HOST` to `smtp.gmail.com` last
to enable alerts. This SMTP credential is separate from the PHCEP Apps Script
consent, but Gmail account restrictions or credential revocation can still
prevent mail delivery. Keep GitHub's built-in failure notifications enabled.

#### Verify email delivery without causing an outage

In **Actions → PHCEP LINE availability monitor → Run workflow**, select the
reviewed branch and enable **Send one labeled test email to the configured owner**.
The option defaults to off and is never enabled by scheduled runs. The normal
probes still run; if they do not report three Google 403 responses, the email
has a `[TEST]` subject and explicitly says no permission approval is needed.
If all three probes return 403, a real alert takes precedence, with no second
test email. Missing email settings fail a requested test instead of silently
skipping it.

Check the **Email the deployment owner (alert or requested test)** step for
`SMTP relay accepted the PHCEP owner email.`, then confirm receipt in the
owner's inbox (check spam too). SMTP acceptance alone does not establish inbox
delivery. Also open the button in the **new** test email as the owner and confirm
that it reaches the intended PHCEP Apps Script editor, not a missing `doGet`
error. No function execution or permission change is needed for this link test.
Old emails retain their original links. Do not revoke Google access or alter
the deployment URL to test mail.
For access recovery, open a **newer** completed monitor run after approval:
an old failed run remains a historical result, not a live health display.

The **Open PHCEP Apps Script editor** button (or the plain-text link) opens
`https://script.google.com/home/projects/SCRIPT_ID/edit`, using the existing
`CLASP_SCRIPT_ID` secret, without tokens or event data. Use a private mailbox
and relay approved to receive that URL; disable email link tracking/rewriting
on the relay. As the deployment owner, verify the Google host and project,
select `validatePHCEPConfiguration`, and click **Run**. Approve only the expected
permissions **on Google** if requested. Do not run setup or migration just to
renew consent. Opening or previewing the email cannot grant access. If unsure
about the email, use a trusted bookmark. If consent is already current, verify
the deployment and execute-as settings. Rerun the monitor and use a nonclinical
synthetic LINE message to verify ingestion as described below.

The monitored `/exec` endpoint is POST-only; opening it in a browser can report
`Script function not found: doGet`. It is not the email recovery destination.
The monitor still sends its unsigned POST to `PHCEP_MONITOR_APPS_SCRIPT_URL`;
keep that secret unchanged. Correcting the email link needs no Apps Script
source upload, redeployment, new public handler, or SMTP credential change.

`GOOGLE_HTTP_403` is consistent with the previously observed authorization
failure, but can have other causes. Follow the [403 troubleshooting
instructions](../README.md#google-http-403-even-when-deployment-access-is-anyone);
consent must be granted by the authorized owner when Google requires it.
This monitor cannot grant consent, check the configured LINE webhook, verify
message handling or a Sheet row, or recover missed messages. `/healthz` is
liveness only, and the empty Apps Script probe does not test Sheet access.
GitHub schedules may be delayed or dropped, and public-repository workflows may
be disabled after 60 days of inactivity; use independent dead-man monitoring
if continuous coverage is required. Failed runs can send repeated alerts.
Enable LINE webhook redelivery separately; it is not guaranteed to recover all
events. Do not use the backend probe as Render's restart health check.
