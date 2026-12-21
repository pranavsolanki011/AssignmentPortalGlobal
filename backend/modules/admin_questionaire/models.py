from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import relationship

from core.database import Base


class QuestionBank(Base):
    __tablename__ = "question_bank"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    question = Column(String, nullable=False)
    question_url = Column(String, nullable=False, default="", server_default="")
    category_id = Column(
        Integer,
        ForeignKey("project_categories.id", ondelete="RESTRICT"),
        nullable=True,
    )
    project_id = Column(
        Integer,
        ForeignKey("projects.id", ondelete="RESTRICT"),
        nullable=False,
    )
    question_type = Column(String, nullable=False)
    difficulty_level = Column(String, nullable=False)
    marks = Column(Integer, nullable=False, default=1, server_default="1")
    options = Column(JSONB, nullable=True)
    correct_answer = Column(String, nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())
    updated_at = Column(
        DateTime(timezone=True),
        nullable=False,
        default=func.now(),
        server_default=func.now(),
        onupdate=func.now(),
    )

    project = relationship("Project")
    category = relationship("ProjectCategory")

    __table_args__ = (
        CheckConstraint("marks > 0", name="ck_question_bank_marks"),
        CheckConstraint(
            "question_type IN ('objective', 'subjective', 'code')",
            name="ck_question_bank_question_type",
        ),
        CheckConstraint(
            "difficulty_level IN ('easy', 'medium', 'hard')",
            name="ck_question_bank_difficulty_level",
        ),
        Index(
            "ix_question_bank_active_project_diff",
            "project_id",
            "difficulty_level",
            postgresql_where=is_active.is_(True),
        ),
    )

    @property
    def programme_id(self) -> int | None:
        return self.project.programme_id if self.project else None

    @property
    def programme(self):
        return self.project.programme if self.project else None

    @property
    def question_category(self) -> str | None:
        return self.category.category_name if self.category else None
