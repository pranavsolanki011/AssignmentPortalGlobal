from core.database import Base
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship


class Candidate(Base):
    __tablename__ = "candidate"

    cid = Column(Integer, primary_key=True, index=True, autoincrement=True)
    employee_id = Column(Integer, ForeignKey("employee.id", ondelete="RESTRICT"), nullable=False)
    first_name = Column(String, nullable=True)
    last_name = Column(String, nullable=True)
    candidate_email = Column(String, nullable=False, index=True)
    contact_number = Column(String, nullable=True)
    candidate_photo = Column(Text, nullable=True)
    dob = Column(Date, nullable=True)
    fathers_name = Column(String, nullable=True)
    address = Column(Text, nullable=True)
    city = Column(String, nullable=True)
    pincode = Column(String, nullable=True)
    county = Column(String, nullable=True)
    right_to_work = Column(Boolean, nullable=True)
    source = Column(String, nullable=True)
    resume = Column(Text, nullable=True)
    registration_status = Column(String(30), default="PENDING", server_default="PENDING", nullable=False)
    registration_token = Column(String, nullable=True, unique=True)
    registration_token_expires_at = Column(DateTime(timezone=True), nullable=True)
    registration_mail_sent_status = Column(Boolean, default=False, server_default="false", nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    employee = relationship("Employee")
    test_assignments = relationship(
        "CandidateTestAssignment",
        back_populates="candidate",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        CheckConstraint(
            "registration_status IN ('PENDING', 'REGISTERED')",
            name="ck_candidate_registration_status",
        ),
        Index("uq_candidate_email_lower", func.lower(candidate_email), unique=True),
    )


class CandidateTestAssignment(Base):
    __tablename__ = "candidate_test_assignment"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    candidate_id = Column(
        Integer,
        ForeignKey("candidate.cid", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="RESTRICT"), nullable=False)
    employee_id = Column(Integer, ForeignKey("employee.id", ondelete="RESTRICT"), nullable=False)
    test_token = Column(String, nullable=False, unique=True, index=True)
    invitation_type = Column(
        String(50),
        nullable=False,
        default="REGISTRATION_AND_TEST",
        server_default="REGISTRATION_AND_TEST",
    )
    status = Column(
        String(30),
        nullable=False,
        default="INVITED",
        server_default="INVITED",
    )
    test_mail_sent_status = Column(Boolean, default=False, server_default="false", nullable=False)
    test_link_sent_at = Column(DateTime(timezone=True), nullable=True)
    test_completion_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    candidate = relationship("Candidate", back_populates="test_assignments")
    project = relationship("Project")
    employee = relationship("Employee")
    test = relationship(
        "TestAssignedToCandidate",
        back_populates="assignment",
        uselist=False,
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        UniqueConstraint("candidate_id", "project_id", name="uq_candidate_project_assignment"),
        CheckConstraint(
            "invitation_type IN ('REGISTRATION_AND_TEST', 'DIRECT_TEST_ACCESS')",
            name="ck_cta_invitation_type",
        ),
        CheckConstraint(
            "status IN ('INVITED', 'IN_PROGRESS', 'COMPLETED')",
            name="ck_cta_status",
        ),
        Index("ix_cta_employee_created", "employee_id", "created_at", "id"),
        Index("ix_cta_project_status", "project_id", "status"),
    )

    @property
    def programme_id(self) -> int | None:
        return self.project.programme_id if self.project else None

    @property
    def programme(self):
        return self.project.programme if self.project else None

    @property
    def test_id(self) -> int | None:
        return self.test.test_id if self.test else None


class InvitationAuditLog(Base):
    __tablename__ = "invitation_audit_log"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    candidate_id = Column(
        Integer,
        ForeignKey("candidate.cid", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    assignment_id = Column(
        Integer,
        ForeignKey("candidate_test_assignment.id", ondelete="CASCADE"),
        nullable=True,
    )
    employee_id = Column(Integer, ForeignKey("employee.id", ondelete="RESTRICT"), nullable=False)
    candidate_email = Column(String, nullable=False, index=True)
    invitation_type = Column(String(50), nullable=False)
    status = Column(String(50), nullable=False, default="SENT", server_default="SENT")
    details = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    candidate = relationship("Candidate")
    assignment = relationship("CandidateTestAssignment")
    employee = relationship("Employee")

    __table_args__ = (
        CheckConstraint(
            "invitation_type IN ('REGISTRATION_AND_TEST', 'DIRECT_TEST_ACCESS')",
            name="ck_ial_invitation_type",
        ),
        CheckConstraint(
            "status IN ('QUEUED', 'SENT', 'FAILED', 'SKIPPED_REGISTERED')",
            name="ck_ial_status",
        ),
    )

    @property
    def programme_id(self) -> int | None:
        return self.assignment.programme_id if self.assignment else None

    @property
    def programme(self):
        return self.assignment.programme if self.assignment else None

    @property
    def project_id(self) -> int | None:
        return self.assignment.project_id if self.assignment else None

    @property
    def project(self):
        return self.assignment.project if self.assignment else None
