from fastapi import HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func, or_
from typing import List, Optional
from modules.admin_questionaire.models import QuestionBank
from modules.admin_questionaire.schemas import CreateQuestion, ProjectCategoryWeightageUpdate
from modules.auth.models import Employee, ProjectCategory, Project
from shared.enums import RoleEnum


def ensure_project_category_id(db: Session, project_id: int, raw_category: Optional[str]) -> Optional[int]:
    """
    Normalizes a question category and ensures it is registered in project_categories
    for the given project. Returns the ProjectCategory.id or None.
    """
    if not raw_category or not str(raw_category).strip():
        return None
    cat_norm = str(raw_category).strip().lower().replace(" ", "_").replace("-", "_")
    if not cat_norm:
        return None
    existing = db.query(ProjectCategory).filter(
        ProjectCategory.project_id == project_id,
        ProjectCategory.category_name == cat_norm,
    ).first()
    if existing:
        return existing.id
    new_cat = ProjectCategory(project_id=project_id, category_name=cat_norm)
    db.add(new_cat)
    db.flush()
    return new_cat.id


async def get_all_questions(
    db: Session, current_user: dict, skip: int = 0, limit: int = 10,
    difficulty_level: str = None, question_type: str = None,
    project_id: int = None, programme_id: int = None,
    question_category: str = None
):
    """Function to get all the questions with pagination for admin, Manager and lead of QA"""
    
    current_user_id = current_user["id"]
    current_user_obj = db.query(Employee).filter(Employee.id == current_user_id).first()

    query = db.query(QuestionBank).join(Project, Project.id == QuestionBank.project_id)

    if current_user_obj.role.name == RoleEnum.MANAGER:
        query = query.filter(Project.programme_id == current_user_obj.programme_id)
    elif current_user_obj.role.name == RoleEnum.LEAD:
        query = query.filter(QuestionBank.project_id == current_user_obj.project_id)

    if difficulty_level:
        query = query.filter(QuestionBank.difficulty_level == difficulty_level)
    if question_type:
        query = query.filter(QuestionBank.question_type == question_type)
    if project_id:
        query = query.filter(QuestionBank.project_id == project_id)
    if programme_id:
        query = query.filter(Project.programme_id == programme_id)
    if question_category:
        cat_norm = question_category.strip().lower().replace(" ", "_").replace("-", "_")
        query = query.join(ProjectCategory, ProjectCategory.id == QuestionBank.category_id).filter(
            func.lower(ProjectCategory.category_name) == cat_norm
        )

    total = query.count()
    questions = query.order_by(QuestionBank.updated_at.desc()).offset(skip).limit(limit).all()

    
    # Convert to dicts with programme/project names
    result = []
    for q in questions:
        result.append({
            "id": q.id,
            "question": q.question,
            "question_url": q.question_url,
            "question_category": q.question_category,
            "programme_id": q.programme_id,
            "project_id": q.project_id,
            "programme_name": q.programme.name if q.programme else None,
            "project_name": q.project.name if q.project else None,
            "question_type": q.question_type,
            "difficulty_level": q.difficulty_level,
            "marks": q.marks,
            "options": q.options,
            "correct_answer": q.correct_answer,
            "is_active": q.is_active,
            "created_at": str(q.created_at) if q.created_at else None,
            "updated_at": str(q.updated_at) if q.updated_at else None,
        })
    total_pages = max(1, (total + limit - 1) // limit) if limit > 0 else 1
    return {
        "items": result,
        "total": total,
        "skip": skip,
        "limit": limit,
        "total_pages": total_pages,
    }



async def create_question_service(db: Session, payloads: List[CreateQuestion], current_user: dict):
    """Function to create questions for different roles and automatically register any new categories"""
    questions_to_add = []
    
    current_user_role = current_user.get("role", None)
    if current_user_role == RoleEnum.LEAD:
        user = db.query(Employee).filter(Employee.id == current_user["id"]).first()
        if not user or not user.project_id:
            raise HTTPException(status_code=400, detail="Lead must be assigned to a project")

        for payload in payloads:
            cat_id = ensure_project_category_id(db, user.project_id, payload.question_category)
            question = QuestionBank(
                question=payload.question,
                question_url=payload.question_url or '',
                category_id=cat_id,
                project_id=user.project_id,
                question_type=payload.question_type,
                options=payload.options,
                correct_answer=payload.correct_answer,
                difficulty_level=payload.difficulty_level,
                marks=payload.marks
            )
            questions_to_add.append(question)

    elif current_user_role == RoleEnum.MANAGER:
        user = db.query(Employee).filter(Employee.id == current_user["id"]).first()
        for payload in payloads:
            if not payload.project_id:
                raise HTTPException(status_code=400, detail="project_id is required for each question")
            cat_id = ensure_project_category_id(db, payload.project_id, payload.question_category)
            question = QuestionBank(
                question=payload.question,
                question_url=payload.question_url or '',
                category_id=cat_id,
                project_id=payload.project_id,
                question_type=payload.question_type,
                options=payload.options,
                correct_answer=payload.correct_answer,
                difficulty_level=payload.difficulty_level,
                marks=payload.marks
            )
            questions_to_add.append(question)
            
    elif current_user_role == RoleEnum.ADMIN:
        for payload in payloads:
            if not payload.project_id:
                raise HTTPException(status_code=400, detail="project_id is required for each question")
            cat_id = ensure_project_category_id(db, payload.project_id, payload.question_category)
            question = QuestionBank(
                question=payload.question,
                question_url=payload.question_url or '',
                category_id=cat_id,
                project_id=payload.project_id,
                question_type=payload.question_type,
                options=payload.options,
                correct_answer=payload.correct_answer,
                difficulty_level=payload.difficulty_level,
                marks=payload.marks
            )
            questions_to_add.append(question)
            
    if questions_to_add:
        db.add_all(questions_to_add)
        db.commit()



async def update_question_service(db: Session, id: int, payload: CreateQuestion):
    """Function to update a question and ensure any new category is registered for the project"""
    question = db.query(QuestionBank).filter(QuestionBank.id == id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    
    target_project_id = payload.project_id if payload.project_id is not None else question.project_id
    if not target_project_id:
        raise HTTPException(status_code=400, detail="project_id is required")
    cat_id = ensure_project_category_id(db, target_project_id, payload.question_category)

    question.question = payload.question
    question.question_url = payload.question_url or ''
    question.category_id = cat_id
    question.project_id = target_project_id
    question.question_type = payload.question_type
    question.options = payload.options
    question.correct_answer = payload.correct_answer
    question.difficulty_level = payload.difficulty_level
    question.marks = payload.marks
    db.commit()
    db.refresh(question)
    return question


async def toggle_question_active_service(db: Session, id: int):
    """Function to toggle a question"""
    question = db.query(QuestionBank).filter(QuestionBank.id == id).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    
    question.is_active = not question.is_active
    db.commit()
    db.refresh(question)


def get_project_category_question_counts(db: Session, project_id: int) -> dict[str, int]:
    """Count active questions per category for a project in a single GROUP BY query."""
    cat_expr = func.lower(ProjectCategory.category_name)
    rows = (
        db.query(cat_expr, func.count(QuestionBank.id))
        .join(ProjectCategory, ProjectCategory.id == QuestionBank.category_id)
        .filter(
            QuestionBank.is_active.is_(True),
            QuestionBank.project_id == project_id,
        )
        .group_by(cat_expr)
        .all()
    )
    return {(cat_name or "").strip().lower(): count for cat_name, count in rows}


def get_category_available_questions_count(db: Session, project_id: int, category_name: str) -> int:
    """Count active questions in question bank for this project and category."""
    c_norm = (category_name or "").strip().lower()
    return (
        db.query(func.count(QuestionBank.id))
        .join(ProjectCategory, ProjectCategory.id == QuestionBank.category_id)
        .filter(
            QuestionBank.is_active.is_(True),
            QuestionBank.project_id == project_id,
            func.lower(ProjectCategory.category_name) == c_norm,
        )
        .scalar()
        or 0
    )


def get_project_categories_service(db: Session, project_id: int):
    """Fetch all question categories for a specific project"""
    return (
        db.query(ProjectCategory)
        .filter(ProjectCategory.project_id == project_id)
        .order_by(ProjectCategory.category_name.asc())
        .all()
    )


def add_project_category_service(db: Session, project_id: int, category_name: str, weightage: Optional[float] = None):
    """Add a question category to a project"""
    cat_norm = category_name.strip().lower().replace(" ", "_").replace("-", "_")
    existing = (
        db.query(ProjectCategory)
        .filter(
            ProjectCategory.project_id == project_id,
            ProjectCategory.category_name == cat_norm
        )
        .first()
    )
    if existing:
        if weightage is not None:
            existing.weightage = weightage
            db.commit()
            db.refresh(existing)
        return existing
    
    new_cat = ProjectCategory(project_id=project_id, category_name=cat_norm, weightage=weightage)
    db.add(new_cat)
    db.commit()
    db.refresh(new_cat)
    return new_cat


def update_project_category_service(db: Session, project_id: int, category_id: int, new_category_name: str, weightage: Optional[float] = None):
    """Update a question category name and cascade the change to question bank"""
    cat = (
        db.query(ProjectCategory)
        .filter(
            ProjectCategory.id == category_id,
            ProjectCategory.project_id == project_id
        )
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found for this project")

    old_norm = cat.category_name
    new_norm = new_category_name.strip().lower().replace(" ", "_").replace("-", "_")

    duplicate = (
        db.query(ProjectCategory)
        .filter(
            ProjectCategory.project_id == project_id,
            ProjectCategory.category_name == new_norm,
            ProjectCategory.id != category_id
        )
        .first()
    )
    if duplicate:
        raise HTTPException(status_code=400, detail="Category with this name already exists for this project")

    cat.category_name = new_norm
    if weightage is not None:
        cat.weightage = weightage

    db.commit()
    db.refresh(cat)
    return cat


def delete_project_category_service(db: Session, project_id: int, category_id: int):
    """Delete a question category from a project"""
    cat = (
        db.query(ProjectCategory)
        .filter(
            ProjectCategory.id == category_id,
            ProjectCategory.project_id == project_id
        )
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found for this project")

    db.delete(cat)
    db.commit()
    return True


def update_project_category_weightage_service(db: Session, project_id: int, payload: ProjectCategoryWeightageUpdate):
    """
    Updates or clears the weightage percentage for categories in a project.
    Total weightage across categories must sum to 100% when configuring.
    """
    project = db.query(Project).filter(Project.id == project_id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")

    existing_categories = (
        db.query(ProjectCategory)
        .filter(ProjectCategory.project_id == project_id)
        .all()
    )
    if not existing_categories:
        raise HTTPException(status_code=400, detail="No categories found for this project")

    if payload.clear:
        for cat in existing_categories:
            cat.weightage = None
        db.commit()
        return (
            db.query(ProjectCategory)
            .filter(ProjectCategory.project_id == project_id)
            .order_by(ProjectCategory.category_name.asc())
            .all()
        )

    cat_map = {c.id: c for c in existing_categories}
    for item in payload.categories:
        if item.category_id not in cat_map:
            raise HTTPException(
                status_code=400,
                detail=f"Category ID {item.category_id} does not belong to project {project_id}"
            )

    # Apply weightages for provided categories
    submitted_ids = set()
    for item in payload.categories:
        cat_map[item.category_id].weightage = float(item.weightage)
        submitted_ids.add(item.category_id)

    # Any other categories belonging to project that were not in payload get 0 weightage
    for cat_id, cat_obj in cat_map.items():
        if cat_id not in submitted_ids:
            cat_obj.weightage = 0.0

    db.commit()
    return (
        db.query(ProjectCategory)
        .filter(ProjectCategory.project_id == project_id)
        .order_by(ProjectCategory.category_name.asc())
        .all()
    )
