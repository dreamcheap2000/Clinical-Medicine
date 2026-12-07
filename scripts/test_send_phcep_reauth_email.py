import smtplib
import ssl
import unittest
from email.errors import MessageError
from unittest.mock import patch

from scripts import send_phcep_reauth_email as alert


SCRIPT_ID = "test_project-123"
EDITOR_URL = "https://script.google.com/home/projects/test_project-123/edit"
SENDER = "monitor@example.invalid"
OWNER = "owner@example.invalid"
SETTINGS = {
    "CLASP_SCRIPT_ID": SCRIPT_ID,
    "PHCEP_REAUTH_EMAIL_FROM": SENDER,
    "PHCEP_REAUTH_EMAIL_TO": OWNER,
    "PHCEP_REAUTH_SMTP_HOST": "smtp.example.invalid",
    "PHCEP_REAUTH_SMTP_PORT": "587",
    "PHCEP_REAUTH_SMTP_USER": "test-monitor",
    "PHCEP_REAUTH_SMTP_PASSWORD": "test-password",
}


class OwnerEmailTests(unittest.TestCase):
    def test_owner_gets_editor_link_and_recovery_steps_not_the_post_only_webhook(self):
        msg = alert.build_message(SCRIPT_ID, SENDER, OWNER)
        self.assertEqual(str(msg["To"]), OWNER)
        self.assertIn(EDITOR_URL, msg.get_body(("plain",)).get_content().splitlines())
        self.assertIn("Google denied all three", msg.get_body(("plain",)).get_content())
        self.assertIn(f'<a href="{EDITOR_URL}"', msg.get_body(("html",)).get_content())
        for body_type in ("plain", "html"):
            body = msg.get_body((body_type,)).get_content()
            self.assertIn("validatePHCEPConfiguration", body)
            self.assertIn("Run", body)
            self.assertNotIn("/exec", body)

    def test_delivery_test_does_not_claim_an_outage_or_request_approval(self):
        with patch.dict("os.environ", SETTINGS), patch.object(smtplib, "SMTP") as smtp:
            alert.send_alert(test_email=True)
            msg = smtp.return_value.__enter__.return_value.send_message.call_args.args[0]
            self.assertTrue(str(msg["Subject"]).startswith("[TEST]"))
            self.assertEqual(str(msg["To"]), OWNER)
            for body_type in ("plain", "html"):
                body = msg.get_body((body_type,)).get_content()
                self.assertIn(EDITOR_URL, body)
                self.assertNotIn("/exec", body)
                self.assertIn("not an outage alert", body)
                self.assertIn("No permission approval is needed", body)
                self.assertNotIn("Google denied", body)
                self.assertNotIn("validatePHCEPConfiguration", body)

    def test_rejects_urls_or_path_injection_in_project_id_and_extra_recipients(self):
        for script_id in ("", "https://script.google.com/macros/s/test/exec",
                          "../test", "test?token=value", 'test"><img>'):
            with self.subTest(script_id=script_id), self.assertRaises(ValueError):
                alert.build_message(script_id, SENDER, OWNER)
        for owner in (OWNER + "," + SENDER, OWNER + "\nBcc: " + SENDER, "owner"):
            with self.subTest(owner=owner), self.assertRaises((ValueError, MessageError)):
                alert.build_message(SCRIPT_ID, SENDER, owner)

    def test_both_transports_require_authenticated_tls_before_delivery(self):
        for port in ("", "465"):
            with self.subTest(port=port), patch.dict("os.environ", SETTINGS | {"PHCEP_REAUTH_SMTP_PORT": port}), \
                    patch.object(smtplib, "SMTP") as smtp, patch.object(smtplib, "SMTP_SSL") as smtp_ssl:
                alert.send_alert()
                transport, unused = (smtp_ssl, smtp) if port else (smtp, smtp_ssl)
                unused.assert_not_called()
                relay = transport.return_value.__enter__.return_value
                self.assertEqual([call[0] for call in relay.method_calls],
                                 ([] if port else ["starttls"]) + ["login", "send_message"])
                tls = (transport.call_args if port else relay.starttls.call_args).kwargs["context"]
                self.assertTrue(tls.check_hostname)
                self.assertEqual(tls.verify_mode, ssl.CERT_REQUIRED)
                relay.login.assert_called_once_with("test-monitor", "test-password")
                self.assertEqual(str(relay.send_message.call_args.args[0]["To"]), OWNER)

    def test_no_login_or_delivery_when_starttls_is_unavailable(self):
        with patch.dict("os.environ", SETTINGS), patch.object(smtplib, "SMTP") as smtp:
            relay = smtp.return_value.__enter__.return_value
            relay.starttls.side_effect = smtplib.SMTPNotSupportedError("STARTTLS not available")
            with self.assertRaises(smtplib.SMTPNotSupportedError):
                alert.send_alert()
            relay.login.assert_not_called()
            relay.send_message.assert_not_called()


if __name__ == "__main__":
    unittest.main()
