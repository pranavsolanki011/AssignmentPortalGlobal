from core.database import Base
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship


class Department(Base):
    __tablename__ = "departments"
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, index=True, nullable=False)


class Role(Base):
    __tablename__ = "roles"
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, index=True, nullable=False)


class Programme(Base):
    __tablename__ = "programmes"
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, index=True, nullable=False)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="RESTRICT"), nullable=True)


class Project(Base):
    __tablename__ = "projects"
    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    name = Column(String, unique=True, index=True, nullable=False)
    programme_id = Column(Integer, ForeignKey("programmes.id", ondelete="RESTRICT"), nullable=False)
    pass_mark = Column(Integer, nullable=False, default=60, server_default="60")
    test_duration_minutes = Column(Integer, nullable=False, default=15, server_default="15")
    total_questions = Column(Integer, nullable=False, default=10, server_default="10")

    programme = relationship("Programme")
    categories = relationship("ProjectCategory", back_populates="project", cascade="all, delete-orphan")

    __table_args__ = (
        CheckConstraint("pass_mark >= 0 AND pass_mark <= 100", name="ck_projects_pass_mark"),
        CheckConstraint("test_duration_minutes > 0", name="ck_projects_duration"),
        CheckConstraint("total_questions > 0", name="ck_projects_total_questions"),
    )


class ProjectCategory(Base):
    __tablename__ = "project_categories"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="CASCADE"), nullable=False, index=True)
    category_name = Column(String, nullable=False)
    weightage = Column(Numeric(5, 2), nullable=True, default=None)
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    project = relationship("Project", back_populates="categories")

    __table_args__ = (
        UniqueConstraint("project_id", "category_name", name="uq_project_categories_project_id_category_name"),
        CheckConstraint(
            "weightage IS NULL OR (weightage >= 0 AND weightage <= 100)",
            name="ck_project_categories_weightage",
        ),
    )


class Employee(Base):
    __tablename__ = "employee"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    first_name = Column(String, nullable=False)
    last_name = Column(String)
    email = Column(String, index=True, unique=True, nullable=False)
    password = Column(String, nullable=False)
    username = Column(String, index=True, unique=True, nullable=False)
    department_id = Column(Integer, ForeignKey("departments.id", ondelete="RESTRICT"), nullable=False)
    programme_id = Column(Integer, ForeignKey("programmes.id", ondelete="RESTRICT"), nullable=True)
    project_id = Column(Integer, ForeignKey("projects.id", ondelete="RESTRICT"), nullable=True)
    role_id = Column(Integer, ForeignKey("roles.id", ondelete="RESTRICT"), nullable=False)
    parent_id = Column(Integer, ForeignKey("employee.id", ondelete="SET NULL"), nullable=True)

    department = relationship("Department")
    programme = relationship("Programme")
    project = relationship("Project")
    role = relationship("Role")
    parent = relationship("Employee", remote_side=[id], backref="subordinates")

    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    deactivated_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=func.now(), server_default=func.now())

    __table_args__ = (
        Index("ix_employee_dept_role_active", "department_id", "role_id", "is_active"),
        Index("ix_employee_parent_id", "parent_id"),
    )
