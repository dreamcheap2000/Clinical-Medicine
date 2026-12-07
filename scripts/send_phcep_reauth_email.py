"""Email the PHCEP deployment owner from the independent availability monitor."""

import argparse
import os
import re
import smtplib
import ssl
import sys
from email.errors import MessageError
from email.headerregistry import Address
from email.message import EmailMessage
from email.utils import formatdate


def build_message(script_id: str, sender: str, owner: str, *, test_email: bool = False) -> EmailMessage:
    if not re.fullmatch(r"[A-Za-z0-9_-]+", script_id):
        raise ValueError("Invalid PHCEP Apps Script project ID")
    url = f"https://script.google.com/home/projects/{script_id}/edit"
    msg = EmailMessage()
    for header, value in (("From", sender), ("To", owner)):
        address = Address(addr_spec=value)
        if not address.username or not address.domain or address.addr_spec != value:
            raise ValueError("Expected one mailbox address")
        msg[header] = address
    msg["Date"] = formatdate(localtime=True)
    msg["Subject"] = "PHCEP: review Google access (HTTP 403)"
    intro = "Google denied all three PHCEP monitor probes (HTTP 403). Owner authorization may need renewal."
    action = ("Sign in as the PHCEP deployment owner. Open the project editor below, select "
              "validatePHCEPConfiguration, and click Run. Review Google's requested permissions "
              "before approving. Opening this link does not grant access.")
    verify = ("If consent is already current, check the deployment settings. After approval, start a new "
              "PHCEP availability monitor run to verify recovery; old failed runs do not update.")
    if test_email:
        msg.replace_header("Subject", "[TEST] PHCEP Google access email")
        intro = "This is a requested test of PHCEP recovery email delivery, not an outage alert."
        action = "No permission approval is needed for this test. The button below is for future recovery."
        verify = ("Check that this message reached the intended owner's inbox and the button opens "
                  "the intended PHCEP Apps Script editor. No need to run anything for this test.")
    msg.set_content(f"{intro}\n\n{action}\n\nOpen PHCEP Apps Script editor:\n{url}\n\n{verify}")
    msg.add_alternative(
        f'<p>{intro}</p><p>{action}</p><p><a href="{url}" '
        'style="display:inline-block;background:#1558a6;color:#fff;padding:12px 18px;'
        'border-radius:4px;text-decoration:none">Open PHCEP Apps Script editor</a></p>'
        f'<p>{verify}</p>', subtype="html")
    return msg


def send_alert(*, test_email: bool = False) -> None:
    msg = build_message(os.environ["CLASP_SCRIPT_ID"],
                        os.environ["PHCEP_REAUTH_EMAIL_FROM"], os.environ["PHCEP_REAUTH_EMAIL_TO"],
                        test_email=test_email)
    host = os.environ["PHCEP_REAUTH_SMTP_HOST"]
    port = os.environ.get("PHCEP_REAUTH_SMTP_PORT") or "587"
    user, password = os.environ["PHCEP_REAUTH_SMTP_USER"], os.environ["PHCEP_REAUTH_SMTP_PASSWORD"]
    if not host or not user or not password or port not in ("587", "465"):
        raise ValueError("Incomplete SMTP settings or unsupported port")
    tls = ssl.create_default_context()
    with (smtplib.SMTP_SSL(host, 465, context=tls, timeout=20) if port == "465"
          else smtplib.SMTP(host, 587, timeout=20)) as relay:
        if port == "587":
            relay.starttls(context=tls)
        relay.login(user, password)
        relay.send_message(msg)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--test", action="store_true", help="Send a labeled delivery test, not an outage alert.")
    args = parser.parse_args()
    try:
        send_alert(test_email=args.test)
    except (KeyError, ValueError, MessageError):
        sys.exit("PHCEP owner email not sent: check CLASP_SCRIPT_ID, mailbox and SMTP settings.")
    except smtplib.SMTPAuthenticationError:
        sys.exit("PHCEP owner email not sent: SMTP authentication failed.")
    except (smtplib.SMTPException, OSError):
        sys.exit("PHCEP owner email not confirmed: check SMTP connectivity, TLS and relay acceptance.")
    print("SMTP relay accepted the PHCEP owner email.")
