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


def build_message(url: str, sender: str, owner: str, *, test_email: bool = False) -> EmailMessage:
    if not re.fullmatch(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", url):
        raise ValueError("Invalid PHCEP deployment URL")
    msg = EmailMessage()
    for header, value in (("From", sender), ("To", owner)):
        address = Address(addr_spec=value)
        if not address.username or not address.domain or address.addr_spec != value:
            raise ValueError("Expected one mailbox address")
        msg[header] = address
    msg["Date"] = formatdate(localtime=True)
    msg["Subject"] = "PHCEP: review Google access (HTTP 403)"
    intro = "Google denied all three PHCEP monitor probes (HTTP 403). Owner authorization may need renewal."
    action = ("Sign in as the PHCEP deployment owner. Check the project and requested permissions "
              "on Google before approving. Opening this link does not grant access.")
    verify = ("If there is no prompt, open the trusted PHCEP Apps Script editor as the owner and run "
              "validatePHCEPConfiguration. If consent is already current, check the deployment settings. "
              "Run the PHCEP availability monitor again to verify recovery.")
    if test_email:
        msg.replace_header("Subject", "[TEST] PHCEP Google access email")
        intro = "This is a requested test of PHCEP recovery email delivery, not an outage alert."
        action = "No permission approval is needed for this test. The button below is for future recovery."
        verify = "Check that this message reached the intended owner's inbox and that the link points to Google."
    msg.set_content(f"{intro}\n\n{action}\n\nReview PHCEP access on Google:\n{url}\n\n{verify}")
    msg.add_alternative(
        f'<p>{intro}</p><p>{action}</p><p><a href="{url}" '
        'style="display:inline-block;background:#1558a6;color:#fff;padding:12px 18px;'
        'border-radius:4px;text-decoration:none">Review PHCEP access on Google</a></p>'
        f'<p>{verify}</p>', subtype="html")
    return msg


def send_alert(*, test_email: bool = False) -> None:
    msg = build_message(os.environ["PHCEP_MONITOR_APPS_SCRIPT_URL"],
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
        sys.exit("PHCEP owner email not sent: check the deployment URL, mailbox and SMTP settings.")
    except smtplib.SMTPAuthenticationError:
        sys.exit("PHCEP owner email not sent: SMTP authentication failed.")
    except (smtplib.SMTPException, OSError):
        sys.exit("PHCEP owner email not confirmed: check SMTP connectivity, TLS and relay acceptance.")
    print("SMTP relay accepted the PHCEP owner email.")
