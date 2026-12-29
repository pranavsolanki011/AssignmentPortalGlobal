from core.email.adapters import NoopEmailAdapter, SmtpEmailAdapter, get_email_adapter
from core.email.interface import EmailPort

__all__ = ["EmailPort", "NoopEmailAdapter", "SmtpEmailAdapter", "get_email_adapter"]
