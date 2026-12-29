import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from core.config import settings
from core.email.interface import EmailPort

logger = logging.getLogger(__name__)


class NoopEmailAdapter:
    """Local/test adapter that logs email delivery instead of sending via SMTP."""

    def send_email(self, to_email: str, subject: str, html_body: str, text_body: str | None = None) -> bool:
        logger.info("[NoopEmailAdapter] to=%s subject=%s", to_email, subject)
        return True


class SmtpEmailAdapter:
    """SMTP adapter for testing/production environments."""

    def send_email(self, to_email: str, subject: str, html_body: str, text_body: str | None = None) -> bool:
        if settings.is_local or not settings.EMAIL_SENDING_ENABLED:
            return NoopEmailAdapter().send_email(to_email, subject, html_body, text_body)

        host = settings.TESTING_SMTP_HOST if settings.is_testing and settings.TESTING_SMTP_HOST else settings.SMTP_HOST
        port = settings.TESTING_SMTP_PORT if settings.is_testing and settings.TESTING_SMTP_PORT else settings.SMTP_PORT
        username = (
            settings.TESTING_SMTP_USERNAME
            if settings.is_testing and settings.TESTING_SMTP_USERNAME
            else settings.SMTP_USERNAME
        )
        password = (
            settings.TESTING_SMTP_PASSWORD
            if settings.is_testing and settings.TESTING_SMTP_PASSWORD
            else settings.SMTP_PASSWORD
        )
        from_email = (
            settings.TESTING_SMTP_FROM_EMAIL
            if settings.is_testing and settings.TESTING_SMTP_FROM_EMAIL
            else settings.SMTP_FROM_EMAIL
        )
        use_tls = (
            settings.TESTING_SMTP_USE_TLS
            if settings.is_testing and settings.TESTING_SMTP_USE_TLS is not None
            else settings.SMTP_USE_TLS
        )

        if not host or not from_email:
            logger.warning("SMTP host or from_email not configured; skipping send to %s", to_email)
            return False

        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = from_email
        msg["To"] = to_email
        if text_body:
            msg.attach(MIMEText(text_body, "plain"))
        msg.attach(MIMEText(html_body, "html"))

        with smtplib.SMTP(host, port) as server:
            if use_tls:
                server.starttls()
            if username and password:
                server.login(username, password)
            server.sendmail(from_email, [to_email], msg.as_string())
        return True


def get_email_adapter() -> EmailPort:
    if settings.is_local or not settings.EMAIL_SENDING_ENABLED:
        return NoopEmailAdapter()
    return SmtpEmailAdapter()
