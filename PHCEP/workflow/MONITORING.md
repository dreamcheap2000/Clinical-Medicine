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
| Secret | `PHCEP_REAUTH_EMAIL_TO` | One private mailbox belonging to the PHCEP web-app deployment owner; not a list |
| Secret | `PHCEP_REAUTH_EMAIL_FROM` | One sender address approved by the relay |
| Secrets | `PHCEP_REAUTH_SMTP_USER`, `PHCEP_REAUTH_SMTP_PASSWORD` | Dedicated relay login and password; not the owner's Google password |
| Variable | `PHCEP_REAUTH_SMTP_PORT` | `587` (default, STARTTLS required) or `465` (implicit TLS) |
| Variable | `PHCEP_REAUTH_SMTP_HOST` | Relay hostname; set last to enable, remove to disable |

Only three Google HTTP 403 responses in one run trigger the email. A recovered
retry, mixed failures, or a gateway-only failure do not. Email delivery never
turns a failed check green. Each qualifying run can send another alert.

The **Review PHCEP access on Google** button (or the plain-text link) opens the
exact monitored `/exec` URL, without tokens or event data. Use a private mailbox
and relay approved to receive that URL; disable email link tracking/rewriting
on the relay. As the deployment owner, verify the Google host and project and
approve only the expected permissions **on Google**. Opening or previewing the
email cannot grant access. If unsure about the email, use a trusted bookmark.
If there is no consent prompt, verify the deployment and execute-as settings;
the owner can also run `validatePHCEPConfiguration` from the trusted Apps Script
editor to trigger any required consent. Rerun the monitor and use a nonclinical
synthetic LINE message to verify ingestion as described below.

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
