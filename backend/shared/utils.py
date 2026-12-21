import smtplib
from email.message import EmailMessage

from core.config import settings
from modules.onboarding.models import Candidate


class EmailService:
    def __init__(self):
        pass

    @property
    def base_url(self) -> str:
        """Dynamic base URL based on active environment."""
        return settings.get_base_url()

    def get_smtp_config(self) -> dict:
        """Resolve SMTP settings for the active environment.

        Testing environment can override SMTP settings via TESTING_SMTP_* variables,
        falling back to standard SMTP_* variables.
        """
        if settings.is_testing:
            host = settings.TESTING_SMTP_HOST or settings.SMTP_HOST
            port = settings.TESTING_SMTP_PORT or settings.SMTP_PORT
            username = settings.TESTING_SMTP_USERNAME or settings.SMTP_USERNAME
            password = settings.TESTING_SMTP_PASSWORD or settings.SMTP_PASSWORD
            from_email = (
                settings.TESTING_SMTP_FROM_EMAIL
                or settings.SMTP_FROM_EMAIL
                or username
            )
            use_tls = (
                settings.TESTING_SMTP_USE_TLS
                if settings.TESTING_SMTP_USE_TLS is not None
                else settings.SMTP_USE_TLS
            )
        else:
            host = settings.SMTP_HOST
            port = settings.SMTP_PORT
            username = settings.SMTP_USERNAME
            password = settings.SMTP_PASSWORD
            from_email = settings.SMTP_FROM_EMAIL or username
            use_tls = settings.SMTP_USE_TLS

        return {
            "host": host,
            "port": port,
            "username": username,
            "password": password,
            "from_email": from_email,
            "use_tls": use_tls,
        }

    @property
    def from_email(self) -> str | None:
        return self.get_smtp_config().get("from_email")

    @property
    def smtp_host(self) -> str | None:
        return self.get_smtp_config().get("host")

    @property
    def smtp_port(self) -> int:
        return self.get_smtp_config().get("port") or 587

    @property
    def smtp_username(self) -> str | None:
        return self.get_smtp_config().get("username")

    @property
    def smtp_password(self) -> str | None:
        return self.get_smtp_config().get("password")

    @property
    def smtp_use_tls(self) -> bool:
        return self.get_smtp_config().get("use_tls", True)

    def _send_email(self, message: EmailMessage, email_type: str = "Email") -> bool:
        """Centralized email dispatching logic.

        Enforces environment rules:
        - Local: Never sends emails. Logs suppression details to console.
        - Testing/Staging: Sends emails using testing environment configuration.
        - Production: Sends emails normally using production environment configuration.
        """
        to_addr = message.get("To", "Unknown")
        subject = message.get("Subject", "No Subject")

        # 1. Local environment: ALWAYS block outbound emails
        if settings.is_local:
            print(
                f"[LOCAL ENVIRONMENT - EMAIL BLOCKED] Suppressed {email_type} to '{to_addr}'.\n"
                f"  Subject: '{subject}'\n"
                f"  Reason: Email sending is permanently disabled in the local environment."
            )
            return False

        # 2. Master switch check (if explicitly disabled in testing/production)
        if not settings.EMAIL_SENDING_ENABLED:
            print(
                f"[{settings.environment_normalized.upper()} ENV] Outbound email disabled "
                f"(EMAIL_SENDING_ENABLED=false). Skipping {email_type} to '{to_addr}'."
            )
            return False

        # 3. Retrieve environment-specific SMTP config
        config = self.get_smtp_config()
        host = config.get("host")
        port = config.get("port") or 587
        username = config.get("username")
        password = config.get("password")
        from_email = config.get("from_email")
        use_tls = config.get("use_tls", True)

        if not host or not from_email:
            print(
                f"[{settings.environment_normalized.upper()} ENV] SMTP configuration incomplete "
                f"(host={host}, from_email={from_email}). Cannot send {email_type} to '{to_addr}'."
            )
            return False

        # Ensure From header is set
        if not message.get("From"):
            message["From"] = from_email

        # 4. Dispatch via SMTP
        try:
            with smtplib.SMTP(host, port) as smtp:
                if use_tls:
                    smtp.starttls()
                if username and password:
                    smtp.login(username, password)
                smtp.send_message(message)
                print(
                    f"[{settings.environment_normalized.upper()} ENV] {email_type} sent successfully "
                    f"to {to_addr}"
                )
            return True
        except Exception as exc:
            print(
                f"[{settings.environment_normalized.upper()} ENV] Error sending {email_type} "
                f"to {to_addr}: {exc}"
            )
            return False

    def build_candidate_assessment_email(
        self,
        candidate: Candidate,
        plain_password: str,
    ) -> EmailMessage:

        full_name = " ".join(
            part for part in [candidate.first_name, candidate.last_name] if part
        )

        message = EmailMessage()

        message["Subject"] = "Highspring Candidate Assessment Test"
        message["From"] = self.from_email
        message["To"] = candidate.candidate_email

        # Plain text email
        message.set_content(
            f"""Hi, {full_name},

Greetings from Highspring India! You have been shortlisted to take the Candidate Assessment Test.

Login Credentials
Username: {candidate.username}
Password: {plain_password}

Test Instructions
1. Ensure a stable internet connection.
2. The test is time-bound; complete it in one sitting.
3. Avoid switching tabs or minimizing the browser.
4. Be sure before submitting each question.
5. Use a quiet environment.
6. Prefer laptop/desktop.
7. Credentials expire after 48 hours.
8. Test duration: 30 minutes.
9. Use Chrome or Edge browser.

Access the Test:
{self.base_url}

Test Time = 30 Minutes

If you face any issues, please contact the HR team.
"""
        )

        # HTML email
        message.add_alternative(
            f"""
<html>
  <body>
    <p>Hi, {full_name},</p>

    <p>
      Greetings from Highspring India! You have been shortlisted
      to take the Candidate Assessment Test.
    </p>

    <h3>Login Credentials</h3>

    <p>
      <strong>Username:</strong> {candidate.username}<br />
      <strong>Password:</strong> {plain_password}
    </p>

    <h3>Test Instructions</h3>

    <ol>
      <li>Ensure a stable internet connection.</li>
      <li>The test is time-bound; complete it in one sitting.</li>
      <li>Avoid switching tabs or minimizing the browser.</li>
      <li>Be sure before submitting each question.</li>
      <li>Use a quiet environment.</li>
      <li>Prefer laptop/desktop.</li>
      <li>Credentials expire after 48 hours.</li>
      <li>Test duration: 30 minutes.</li>
      <li>Use Chrome or Edge browser.</li>
    </ol>

    <p>
      <strong>Access the Test:</strong><br />

      <a href="{self.base_url}">
        Start Assessment Test
      </a>
    </p>

    <p><strong>Test Time:</strong> 30 Minutes</p>

    <p>
      If you face any issues, please contact the HR team.
    </p>
  </body>
</html>
""",
            subtype="html",
        )

        return message

    def build_candidate_test_email(
        self,
        candidate: Candidate,
        token: str,
    ) -> EmailMessage:
        """Build email with test start link for candidate."""
        test_link = f"{self.base_url}candidate-start-test?cid={candidate.cid}&token={token}"

        message = EmailMessage()

        message["Subject"] = "Start Your Candidate Assessment Test"
        message["From"] = self.from_email
        message["To"] = candidate.candidate_email

        # Plain text email
        message.set_content(
            f"""Hi,

Greetings from Highspring India! Your assessment test is ready.

Please start the test by clicking the link below:
{test_link}
"""
        )

        # HTML email
        message.add_alternative(
            f"""
<html>
  <body>
    <p>Hi,</p>

    <p>
      Greetings from Highspring India! Your assessment test is ready.
    </p>

    <p>
      <a href="{test_link}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
        Start Assessment Test
      </a>
    </p>
  </body>
</html>
""",
            subtype="html",
        )

        return message

    def send_candidate_assessment_email(
        self,
        candidate: Candidate,
        plain_password: str,
    ) -> bool:
        message = self.build_candidate_assessment_email(
            candidate,
            plain_password,
        )
        return self._send_email(message, "Candidate assessment email")

    def send_candidate_test_link(
        self,
        candidate: Candidate,
        token: str,
    ) -> bool:
        """Send candidate test start link via email."""
        message = self.build_candidate_test_email(candidate, token)
        return self._send_email(message, "Candidate test link email")

    def build_candidate_direct_test_email(
        self,
        candidate: Candidate,
        token: str,
        project_name: str | None = None,
        programme_name: str | None = None,
    ) -> EmailMessage:
        """Build email with direct test access link for an already-registered candidate."""
        test_link = f"{self.base_url}candidate-start-test?cid={candidate.cid}&token={token}"
        full_name = " ".join(
            part for part in [candidate.first_name, candidate.last_name] if part
        ) or "Candidate"
        target_name = project_name or programme_name or "Assessment"

        message = EmailMessage()
        message["Subject"] = f"Assessment Test Invitation: {target_name}"
        message["From"] = self.from_email
        message["To"] = candidate.candidate_email

        # Plain text email
        message.set_content(
            f"""Hi {full_name},

Greetings from Highspring India!

You have been invited to take the assessment test for {target_name}.

As your profile is already registered in our portal, you do not need to register again. You can proceed directly to your assessment using the link below:

{test_link}

Test Details:
- Target: {target_name}
- Test Duration: 30 minutes
- Link expires in 48 hours

Test Instructions:
1. Ensure a stable internet connection.
2. Complete the test in one sitting.
3. Use a quiet environment with camera access.

If you face any issues, please contact the HR team.
"""
        )

        # HTML email
        message.add_alternative(
            f"""<html>
  <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
    <p>Hi {full_name},</p>
    <p>Greetings from Highspring India!</p>
    <p>You have been invited to take the assessment test for <strong>{target_name}</strong>.</p>
    <div style="background-color: #f0fdf4; border-left: 4px solid #16a34a; padding: 12px; margin: 16px 0;">
      <p style="margin: 0; color: #166534;"><strong>Direct Test Access:</strong> Your profile is already registered in our portal. You do not need to fill out registration details again.</p>
    </div>
    <p style="margin: 24px 0;">
      <a href="{test_link}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
        Start Assessment Test
      </a>
    </p>
    <p><strong>Test Details:</strong></p>
    <ul>
      <li>Target: {target_name}</li>
      <li>Duration: 30 minutes</li>
      <li>Link expires in 48 hours</li>
    </ul>
    <p>If you face any issues, please contact the HR team.</p>
  </body>
</html>""",
            subtype="html",
        )

        return message

    def send_candidate_direct_test_link(
        self,
        candidate: Candidate,
        token: str,
        project_name: str | None = None,
        programme_name: str | None = None,
    ) -> bool:
        """Send candidate direct test access link via email."""
        message = self.build_candidate_direct_test_email(
            candidate, token, project_name, programme_name
        )
        return self._send_email(message, "Candidate direct test link email")

    def build_candidate_registration_email(
        self,
        candidate: Candidate,
        token: str,
    ) -> EmailMessage:
        """Build email with registration link for candidate self-registration."""
        registration_link = f"{self.base_url}candidate-register?cid={candidate.cid}&token={token}"

        message = EmailMessage()

        message["Subject"] = "Complete Your Registration - Highspring Candidate Assessment"
        message["From"] = self.from_email
        message["To"] = candidate.candidate_email

        # Plain text email
        message.set_content(
            f"""Hi,

Greetings from Highspring India! You have been selected to take the Candidate Assessment Test.

Please complete your registration by clicking the link below:
{registration_link}

If you face any issues, please contact the HR team.
"""
        )

        # HTML email
        message.add_alternative(
            f"""
<html>
  <body>
    <p>Hi,</p>

    <p>
      Greetings from Highspring India! You have been selected
      to take the Candidate Assessment Test.
    </p>

    <p>
      Please complete your registration by clicking the link below:
    </p>

    <p>
      <a href="{registration_link}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
        Complete Registration
      </a>
    </p>

    <p>
      If you face any issues, please contact the HR team.
    </p>
  </body>
</html>
""",
            subtype="html",
        )

        return message

    def send_candidate_registration_link(
        self,
        candidate: Candidate,
        token: str,
    ) -> bool:
        """Send candidate registration link via email."""
        message = self.build_candidate_registration_email(candidate, token)
        return self._send_email(message, "Candidate registration email")

    def build_employee_registration_email(
        self,
        employee,
        token: str,
    ) -> EmailMessage:
        """Build email with reset password link for registered employee."""
        reset_link = f"{self.base_url}reset-password?emp_id={employee.id}&token={token}"

        message = EmailMessage()

        message["Subject"] = "Welcome to Highspring - Complete Your Registration"
        message["From"] = self.from_email
        message["To"] = employee.email

        # Plain text email
        message.set_content(
            f"""Hi {employee.first_name},

Welcome to Highspring! You have been registered as an employee.

Here are your account details:
Username: {employee.username}

Please set your password using the link below to activate your account:
{reset_link}

The password reset link is valid for 24 hours.

If you face any issues, please contact the IT team.
"""
        )

        # HTML email
        message.add_alternative(
            f"""
<html>
  <body>
    <p>Hi {employee.first_name},</p>

    <p>
      Welcome to Highspring! You have been registered as an employee.
    </p>

    <p>
      <strong>Account Details:</strong><br />
      Username: <code>{employee.username}</code>
    </p>

    <p>
      Please set your password using the link below to activate your account:
    </p>

    <p>
      <a href="{reset_link}" style="background-color: #28a745; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
        Set Your Password
      </a>
    </p>

    <p>
      The password reset link is valid for 24 hours.
    </p>

    <p>
      If the link doesn't work, copy and paste this URL into your browser:<br />
      <code>{reset_link}</code>
    </p>

    <p>
      If you face any issues, please contact the IT team.
    </p>
  </body>
</html>
""",
            subtype="html",
        )

        return message

    def send_employee_registration_email(
        self,
        employee,
        token: str,
    ) -> bool:
        """Send employee registration link via email."""
        message = self.build_employee_registration_email(employee, token)
        return self._send_email(message, "Employee registration email")

    def build_employee_forgot_password_email(
        self,
        employee,
        token: str,
    ) -> EmailMessage:
        """Build email with reset password link for forgot password flow."""
        reset_link = f"{self.base_url}reset-password?emp_id={employee.id}&token={token}"

        message = EmailMessage()

        message["Subject"] = "Password Reset Request - Highspring"
        message["From"] = self.from_email
        message["To"] = employee.email

        # Plain text email
        message.set_content(
            f"""Hi {employee.first_name},

We received a request to reset your password for your Highspring employee account.

Please set your new password using the link below:
{reset_link}

The password reset link is valid for 24 hours. If you did not request this, please ignore this email.

If you face any issues, please contact the IT team.
"""
        )

        # HTML email
        message.add_alternative(
            f"""
<html>
  <body>
    <p>Hi {employee.first_name},</p>

    <p>
      We received a request to reset your password for your Highspring employee account.
    </p>

    <p>
      Please set your new password using the link below:
    </p>

    <p>
      <a href="{reset_link}" style="background-color: #28a745; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px; display: inline-block;">
        Reset Your Password
      </a>
    </p>

    <p>
      The password reset link is valid for 24 hours. If you did not request this, please ignore this email.
    </p>

    <p>
      If the link doesn't work, copy and paste this URL into your browser:<br />
      <code>{reset_link}</code>
    </p>

    <p>
      If you face any issues, please contact the IT team.
    </p>
  </body>
</html>
""",
            subtype="html",
        )

        return message

    def send_employee_forgot_password_email(
        self,
        employee,
        token: str,
    ) -> bool:
        """Send employee forgot password link via email."""
        message = self.build_employee_forgot_password_email(employee, token)
        return self._send_email(message, "Employee forgot password email")


email_service = EmailService()
