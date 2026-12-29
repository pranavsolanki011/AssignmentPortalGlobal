from typing import Protocol


class EmailPort(Protocol):
    """Port for outbound transactional emails (invites, OTPs, password resets)."""

    def send_email(self, to_email: str, subject: str, html_body: str, text_body: str | None = None) -> bool:
        """Send an email; return True if dispatched or queued."""
        ...
