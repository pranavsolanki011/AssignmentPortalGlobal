from core.database import Base
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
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


class TestAssignedToCandidate(Base):
    __tablename__ = "test_assigned_to_candidate"

    test_id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    assignment_id = Column(
        Integer,
        ForeignKey("candidate_test_assignment.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    status = Column(String(30), nullable=False, default="IN_PROGRESS", server_default="IN_PROGRESS")
    total_questions = Column(Integer, nullable=False)
    answered_questions = Column(Integer, nullable=False, default=0, server_default="0")
    total_marks = Column(Integer, nullable=True)
    is_flagged = Column(Boolean, nullable=False, default=False, server_default="false")
    auto_submitted = Column(Boolean, nullable=False, default=False, server_default="false")
    video_path = Column(String(500), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())
    submitted_at = Column(DateTime(timezone=True), nullable=True)

    assignment = relationship("CandidateTestAssignment", back_populates="test")

    questions = relationship(
        "QuestionAssignedToCandidate",
        back_populates="test_assigned_to_candidate",
        cascade="all, delete-orphan",
    )

    violations = relationship(
        "TestViolation",
        back_populates="test_attempt",
        cascade="all, delete-orphan",
    )

    __table_args__ = (
        CheckConstraint("status IN ('IN_PROGRESS', 'COMPLETED')", name="ck_test_attempt_status"),
        CheckConstraint("total_questions >= 0", name="ck_test_attempt_total_questions"),
        CheckConstraint(
            "answered_questions >= 0 AND answered_questions <= total_questions",
            name="ck_test_attempt_answered_questions",
        ),
        Index(
            "ix_test_completed_submitted_at",
            "submitted_at",
            postgresql_where=status == "COMPLETED",
        ),
    )

    @property
    def candidate_id(self) -> int | None:
        return self.assignment.candidate_id if self.assignment else None

    @property
    def candidate(self):
        return self.assignment.candidate if self.assignment else None

    @property
    def project_id(self) -> int | None:
        return self.assignment.project_id if self.assignment else None

    @property
    def project(self):
        return self.assignment.project if self.assignment else None

    @property
    def programme_id(self) -> int | None:
        return self.assignment.programme_id if self.assignment else None

    @property
    def programme(self):
        return self.assignment.programme if self.assignment else None


class QuestionAssignedToCandidate(Base):
    __tablename__ = "question_assigned_to_candidate"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    test_id = Column(
        Integer,
        ForeignKey("test_assigned_to_candidate.test_id", ondelete="CASCADE"),
        nullable=False,
    )
    question_id = Column(
        Integer,
        ForeignKey("question_bank.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    answer_text = Column(Text, nullable=True)
    is_correct = Column(Boolean, nullable=True)
    marks_awarded = Column(Integer, nullable=True)
    review = Column(Boolean, nullable=False, default=False, server_default="false")
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("test_id", "question_id", name="uq_test_question_mapping"),
        CheckConstraint("marks_awarded IS NULL OR marks_awarded >= 0", name="ck_qatc_marks_awarded"),
    )

    test_assigned_to_candidate = relationship("TestAssignedToCandidate", back_populates="questions")
    question = relationship("QuestionBank")


class TestViolation(Base):
    __tablename__ = "test_violation"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    test_attempt_id = Column(
        Integer,
        ForeignKey("test_assigned_to_candidate.test_id", ondelete="CASCADE"),
        nullable=False,
    )
    violation_type = Column(String(50), nullable=False)
    violation_count = Column(Integer, nullable=False, default=1, server_default="1")
    occurred_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    test_attempt = relationship("TestAssignedToCandidate", back_populates="violations")

    __table_args__ = (
        CheckConstraint("violation_count >= 1", name="ck_test_violation_count"),
        Index("ix_test_violation_attempt_type_time", "test_attempt_id", "violation_type", "occurred_at"),
    )
