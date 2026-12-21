from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from typing import List
from fastapi.responses import StreamingResponse
import csv
from io import StringIO

from core.database import get_db
from core.security import verify_token
from modules.admin_questionaire.services import (
    get_all_questions as get_questions_service, 
    create_question_service, 
    update_question_service,
    toggle_question_active_service,
    get_project_categories_service,
    add_project_category_service,
    update_project_category_service,
    delete_project_category_service,
    update_project_category_weightage_service,
    get_project_category_question_counts,
)
from modules.admin_questionaire.schemas import CreateQuestion
from shared.global_variables import generic_json_body
from shared.constants import ApiResponseConstants
from shared.enums import (
    QuestionTypeEnum, 
    QuestionCategoryEnum,
    DifficultyLevelEnum,
    RoleEnum,
    Department
)

from fastapi import HTTPException
from modules.auth.models import Programme, Project, Employee, ProjectCategory
from modules.admin_questionaire.models import QuestionBank
from modules.onboarding.models import Candidate, CandidateTestAssignment
from modules.admin_questionaire.schemas import (
    ProgrammeCreate,
    ProgrammeUpdate,
    ProjectCreate,
    ProjectUpdate,
    ProjectCategoryCreate,
    ProjectCategoryUpdate,
    ProjectCategoryWeightageUpdate,
)


router = APIRouter(
    prefix="/admin",
    tags=["Admin"]
)

from typing import Optional

@router.get("/questions")
async def get_all_questions(
    skip: int = 0,
    limit: int = 10,
    difficulty_level: Optional[str] = None,
    question_type: Optional[str] = None,
    project_id: Optional[int] = None,
    programme_id: Optional[int] = None,
    question_category: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: dict = Depends(verify_token)
):
    '''Api to get all the questions with pagination and filters for admin'''
    try:
        questions = await get_questions_service(
            db, current_user, skip=skip, limit=limit,
            difficulty_level=difficulty_level,
            question_type=question_type,
            project_id=project_id,
            programme_id=programme_id,
            question_category=question_category
        )
        return generic_json_body(True, questions, 200, ApiResponseConstants.QUESTIONS_FETCHED_SUCCESSFULLY, None)
    
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/add-question")
async def create_question(payload: List[CreateQuestion], db: Session = Depends(get_db), current_user: dict = Depends(verify_token)):
    '''Api to create new questions'''
    try:
        await create_question_service(db, payload, current_user)
        return generic_json_body(True, None, 200, ApiResponseConstants.QUESTION_ADDED_SUCCESSFULLY, None)
    
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.put("/questions/{id}")
async def update_question(id: int, payload: CreateQuestion, db: Session = Depends(get_db), current_admin: dict = Depends(verify_token)):
    '''Api to update questions'''
    try:
        await update_question_service(db, id, payload)
        return generic_json_body(True, None, 200, ApiResponseConstants.QUESTION_UPDATED_SUCCESSFULLY, None)
    
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.patch("/questions/toggle-active/{id}")
async def toggle_question_active(id: int, db: Session = Depends(get_db), current_admin: dict = Depends(verify_token)):
    '''Api to toggle a question'''
    try:
        await toggle_question_active_service(db, id)
        return generic_json_body(True, None, 200, ApiResponseConstants.QUESTION_TOGGLED_SUCCESSFULLY, None)
    
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.get("/dropdown-options")
async def get_dropdown_options(
    current_user: dict = Depends(verify_token),
    db: Session = Depends(get_db)
):
    '''Api to get dropdown options for question management'''

    try:
        from modules.auth.models import (
            Programme,
            Project,
            Employee
        )

        dropdown_options_data = {}

        # =========================
        # FETCH EMPLOYEE
        # =========================

        emp = (
            db.query(Employee)
            .filter(Employee.id == current_user.get("id"))
            .first()
        )

        if not emp or not emp.department:
            return generic_json_body(
                False,
                None,
                404,
                ApiResponseConstants.EMPLOYEE_NOT_FOUND,
                None
            )

        current_role_name = emp.role.name if emp.role else ""
        dept = emp.department

        # =========================
        # ONLY QA DEPARTMENT
        # =========================

        if dept.name != Department.QA:

            dropdown_options_data["programmes"] = []

        else:

            # =========================
            # PROGRAMMES
            # =========================

            prog_query = db.query(Programme).filter(
                Programme.department_id == dept.id
            )

            # Manager + Lead can only access their own programme
            if (
                current_role_name in [
                    RoleEnum.MANAGER,
                    RoleEnum.LEAD
                ]
                and emp.programme_id
            ):
                prog_query = prog_query.filter(
                    Programme.id == emp.programme_id
                )

            programmes = prog_query.all()

            programmes_list = []
            for prog in programmes:

                proj_query = db.query(Project).filter(
                    Project.programme_id == prog.id
                )

                # Lead can only access own project
                if (
                    current_role_name == RoleEnum.LEAD
                    and emp.project_id
                ):
                    proj_query = proj_query.filter(
                        Project.id == emp.project_id
                    )

                projects = proj_query.all()

                default_cats = [item.value for item in QuestionCategoryEnum]
                programmes_list.append({
                    "id": prog.id,
                    "name": prog.name,
                    "projects": [
                        {
                            "id": proj.id, 
                            "name": proj.name,
                            "categories": [c.category_name for c in proj.categories] or default_cats
                        } 
                        for proj in projects
                    ]
                })

            dropdown_options_data["programmes"] = programmes_list

        # =========================
        # ENUMS & DYNAMIC CATEGORIES
        # =========================

        dropdown_options_data["question_types"] = [
            item.value for item in QuestionTypeEnum
        ]

        # Gather all project-specific categories plus standard defaults
        db_cats = [r[0] for r in db.query(ProjectCategory.category_name).distinct().all()]
        all_unique_cats = sorted(list(set([item.value for item in QuestionCategoryEnum] + db_cats)))

        dropdown_options_data["question_catagories"] = all_unique_cats

        dropdown_options_data["difficulty_levels"] = [
            item.value for item in DifficultyLevelEnum
        ]

        return generic_json_body(
            True,
            dropdown_options_data,
            200,
            ApiResponseConstants.DROPDOWN_OPTIONS_FETCHED_SUCCESSFULLY,
            None
        )

    except Exception as error:

        return generic_json_body(
            False,
            None,
            500,
            ApiResponseConstants.INTERNAL_SERVER_ERROR,
            str(error)
        )
    

@router.get("/questions/export-csv")
async def export_questions_csv(
    difficulty_level: Optional[str] = None,
    question_type: Optional[str] = None,
    project_id: Optional[int] = None,
    programme_id: Optional[int] = None,
    question_category: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: dict = Depends(verify_token)
):
    """Export visible questions as CSV according to user permissions"""
    try:
        questions = await get_questions_service(
            db, current_user, skip=0, limit=10000,
            difficulty_level=difficulty_level,
            question_type=question_type,
            project_id=project_id,
            programme_id=programme_id,
            question_category=question_category
        )

        si = StringIO()
        writer = csv.writer(si)
        writer.writerow(["id","question","question_url","question_category","programme_id","programme_name","project_id","project_name","question_type","difficulty_level","marks","is_active","created_at","updated_at"])

        for q in questions["items"]:
            writer.writerow([
                q.get("id"),
                q.get("question"),
                q.get("question_url"),
                q.get("question_category"),
                q.get("programme_id"),
                q.get("programme_name"),
                q.get("project_id"),
                q.get("project_name"),
                q.get("question_type"),
                q.get("difficulty_level"),
                q.get("marks"),
                q.get("is_active"),
                q.get("created_at"),
                q.get("updated_at"),
            ])

        si.seek(0)
        return StreamingResponse(si, media_type="text/csv", headers={"Content-Disposition":"attachment; filename=questions_bank_export.csv"})

    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


async def get_current_qa_admin(
    current_user: dict = Depends(verify_token),
    db: Session = Depends(get_db)
):
    emp = db.query(Employee).filter(Employee.id == current_user.get("id")).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")
    if emp.role.name != "admin" or emp.department.name != "qa":
        raise HTTPException(status_code=403, detail="Only QA Admins are allowed to access this resource")
    return emp

@router.get("/programmes")
async def get_programmes(
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        programmes = db.query(Programme).filter(Programme.department_id == current_admin.department_id).order_by(Programme.id.asc()).all()
        result = []
        for p in programmes:
            projects = db.query(Project).filter(Project.programme_id == p.id).order_by(Project.id.asc()).all()
            default_cats = [item.value for item in QuestionCategoryEnum]
            result.append({
                "id": p.id,
                "name": p.name,
                "projects": [
                    {
                        "id": proj.id,
                        "name": proj.name,
                        "pass_mark": proj.pass_mark,
                        "test_duration_minutes": getattr(proj, "test_duration_minutes", 15) or 15,
                        "total_questions": getattr(proj, "total_questions", 10) or 10,
                        "categories": [c.category_name for c in proj.categories] or default_cats,
                        "category_details": [
                            {"id": c.id, "category_name": c.category_name, "weightage": c.weightage}
                            for c in proj.categories
                        ],
                        "has_weightage_configured": any(c.weightage is not None for c in proj.categories),
                    }
                    for proj in projects
                ]
            })
        return generic_json_body(True, result, 200, "Programmes fetched successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.post("/programmes")
async def create_programme(
    payload: ProgrammeCreate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        existing = db.query(Programme).filter(Programme.name == payload.name).first()
        if existing:
            return generic_json_body(False, None, 400, "Programme with this name already exists", None)
        
        new_prog = Programme(
            name=payload.name,
            department_id=current_admin.department_id
        )
        db.add(new_prog)
        db.commit()
        db.refresh(new_prog)
        return generic_json_body(True, {"id": new_prog.id, "name": new_prog.name}, 200, "Programme created successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.put("/programmes/{id}")
async def update_programme(
    id: int,
    payload: ProgrammeUpdate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        programme = db.query(Programme).filter(Programme.id == id, Programme.department_id == current_admin.department_id).first()
        if not programme:
            return generic_json_body(False, None, 404, "Programme not found", None)
        
        existing = db.query(Programme).filter(Programme.name == payload.name, Programme.id != id).first()
        if existing:
            return generic_json_body(False, None, 400, "Programme with this name already exists", None)
        
        programme.name = payload.name
        db.commit()
        db.refresh(programme)
        return generic_json_body(True, {"id": programme.id, "name": programme.name}, 200, "Programme updated successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.delete("/programmes/{id}")
async def delete_programme(
    id: int,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        programme = db.query(Programme).filter(Programme.id == id, Programme.department_id == current_admin.department_id).first()
        if not programme:
            return generic_json_body(False, None, 404, "Programme not found", None)
        
        # Check associated questions (via projects in this programme)
        has_questions = (
            db.query(QuestionBank)
            .join(Project, Project.id == QuestionBank.project_id)
            .filter(Project.programme_id == id)
            .first()
        )
        if has_questions:
            return generic_json_body(False, None, 400, "Cannot delete programme. It is associated with questions in the Question Bank.", None)
        
        # Check associated employees
        has_employees = db.query(Employee).filter(Employee.programme_id == id).first()
        if has_employees:
            return generic_json_body(False, None, 400, "Cannot delete programme. It is associated with employees.", None)
        
        # Check associated candidate assignments (via projects in this programme)
        has_candidates = (
            db.query(CandidateTestAssignment)
            .join(Project, Project.id == CandidateTestAssignment.project_id)
            .filter(Project.programme_id == id)
            .first()
        )
        if has_candidates:
            return generic_json_body(False, None, 400, "Cannot delete programme. It is associated with candidates.", None)
        
        # Check associated projects
        has_projects = db.query(Project).filter(Project.programme_id == id).first()
        if has_projects:
            return generic_json_body(False, None, 400, "Cannot delete programme. Please delete or reassociate its projects first.", None)

        db.delete(programme)
        db.commit()
        return generic_json_body(True, None, 200, "Programme deleted successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.get("/projects")
async def get_projects(
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        projects = db.query(Project).order_by(Project.id.asc()).all()
        default_cats = [item.value for item in QuestionCategoryEnum]
        result = []
        for proj in projects:
            result.append({
                "id": proj.id,
                "name": proj.name,
                "programme_id": proj.programme_id,
                "programme_name": proj.programme.name if proj.programme else None,
                "pass_mark": proj.pass_mark,
                "test_duration_minutes": getattr(proj, "test_duration_minutes", 15) or 15,
                "total_questions": getattr(proj, "total_questions", 10) or 10,
                "categories": [c.category_name for c in proj.categories] or default_cats,
                "category_details": [
                    {"id": c.id, "category_name": c.category_name, "weightage": c.weightage}
                    for c in proj.categories
                ],
                "has_weightage_configured": any(c.weightage is not None for c in proj.categories),
            })
        return generic_json_body(True, result, 200, "Projects fetched successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.post("/projects")
async def create_project(
    payload: ProjectCreate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        existing = db.query(Project).filter(Project.name == payload.name).first()
        if existing:
            return generic_json_body(False, None, 400, "Project with this name already exists", None)
        
        if not payload.programme_id:
            return generic_json_body(False, None, 400, "programme_id is required", None)
        prog = db.query(Programme).filter(Programme.id == payload.programme_id).first()
        if not prog:
            return generic_json_body(False, None, 400, "Invalid programme specified", None)

        new_proj = Project(
            name=payload.name,
            programme_id=payload.programme_id,
            pass_mark=payload.pass_mark,
            test_duration_minutes=payload.test_duration_minutes,
            total_questions=payload.total_questions,
        )
        db.add(new_proj)
        db.commit()
        db.refresh(new_proj)

        # Seed standard question categories for the new project
        for default_cat in QuestionCategoryEnum:
            db.add(ProjectCategory(project_id=new_proj.id, category_name=default_cat.value))
        db.commit()

        return generic_json_body(
            True,
            {
                "id": new_proj.id,
                "name": new_proj.name,
                "programme_id": new_proj.programme_id,
                "pass_mark": new_proj.pass_mark,
                "test_duration_minutes": new_proj.test_duration_minutes,
                "total_questions": new_proj.total_questions,
            },
            200,
            "Project created successfully",
            None
        )
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.put("/projects/{id}")
async def update_project(
    id: int,
    payload: ProjectUpdate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        project = db.query(Project).filter(Project.id == id).first()
        if not project:
            return generic_json_body(False, None, 404, "Project not found", None)
        
        existing = db.query(Project).filter(Project.name == payload.name, Project.id != id).first()
        if existing:
            return generic_json_body(False, None, 400, "Project with this name already exists", None)
        
        if not payload.programme_id:
            return generic_json_body(False, None, 400, "programme_id is required", None)
        prog = db.query(Programme).filter(Programme.id == payload.programme_id).first()
        if not prog:
            return generic_json_body(False, None, 400, "Invalid programme specified", None)

        if payload.programme_id != project.programme_id:
            has_questions = db.query(QuestionBank).filter(QuestionBank.project_id == id).first()
            has_assignments = db.query(CandidateTestAssignment).filter(CandidateTestAssignment.project_id == id).first()
            if has_questions or has_assignments:
                return generic_json_body(
                    False,
                    None,
                    400,
                    "Cannot change programme for a project that already has questions or candidate assignments",
                    None,
                )

        project.name = payload.name
        project.programme_id = payload.programme_id
        project.pass_mark = payload.pass_mark
        project.test_duration_minutes = payload.test_duration_minutes
        project.total_questions = payload.total_questions
        db.commit()
        db.refresh(project)
        return generic_json_body(
            True,
            {
                "id": project.id,
                "name": project.name,
                "programme_id": project.programme_id,
                "pass_mark": project.pass_mark,
                "test_duration_minutes": project.test_duration_minutes,
                "total_questions": project.total_questions,
            },
            200,
            "Project updated successfully",
            None
        )
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))

@router.delete("/projects/{id}")
async def delete_project(
    id: int,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    try:
        project = db.query(Project).filter(Project.id == id).first()
        if not project:
            return generic_json_body(False, None, 404, "Project not found", None)
        
        # Check associated questions
        has_questions = db.query(QuestionBank).filter(QuestionBank.project_id == id).first()
        if has_questions:
            return generic_json_body(False, None, 400, "Cannot delete project. It is associated with questions in the Question Bank.", None)
        
        # Check associated employees
        has_employees = db.query(Employee).filter(Employee.project_id == id).first()
        if has_employees:
            return generic_json_body(False, None, 400, "Cannot delete project. It is associated with employees.", None)
        
        # Check associated candidate assignments
        has_candidates = db.query(CandidateTestAssignment).filter(CandidateTestAssignment.project_id == id).first()
        if has_candidates:
            return generic_json_body(False, None, 400, "Cannot delete project. It is associated with candidates.", None)

        db.delete(project)
        db.commit()
        return generic_json_body(True, None, 200, "Project deleted successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


# ==========================================
# PROJECT QUESTION CATEGORIES MANAGEMENT
# ==========================================

@router.get("/projects/{project_id}/categories")
async def get_project_categories(
    project_id: int,
    db: Session = Depends(get_db),
    current_user: dict = Depends(verify_token)
):
    """Get all question categories configured for a project including weightage"""
    try:
        categories = get_project_categories_service(db, project_id)
        if not categories:
            # Seed default categories for this project so they have real IDs and can be deleted/edited
            for cat in QuestionCategoryEnum:
                db.add(ProjectCategory(project_id=project_id, category_name=cat.value))
            db.commit()
            categories = get_project_categories_service(db, project_id)

        counts_by_cat = get_project_category_question_counts(db, project_id)
        cats_list = [
            {
                "id": c.id,
                "project_id": c.project_id,
                "category_name": c.category_name,
                "weightage": c.weightage,
                "weightage_percent": c.weightage,
                "available_questions": counts_by_cat.get((c.category_name or "").strip().lower(), 0),
            }
            for c in categories
        ]
        return generic_json_body(True, cats_list, 200, "Project categories fetched successfully", None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.post("/projects/{project_id}/categories")
async def add_project_category(
    project_id: int,
    payload: ProjectCategoryCreate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    """Add a new question category to a project"""
    try:
        project = db.query(Project).filter(Project.id == project_id).first()
        if not project:
            return generic_json_body(False, None, 404, "Project not found", None)
        new_cat = add_project_category_service(db, project_id, payload.category_name, payload.weightage)
        return generic_json_body(
            True,
            {
                "id": new_cat.id,
                "project_id": new_cat.project_id,
                "category_name": new_cat.category_name,
                "weightage": new_cat.weightage,
                "weightage_percent": new_cat.weightage,
                "available_questions": get_category_available_questions_count(db, project_id, new_cat.category_name),
            },
            200,
            "Category added to project successfully",
            None
        )
    except HTTPException as he:
        return generic_json_body(False, None, he.status_code, he.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.put("/projects/{project_id}/categories/weightage")
async def update_project_categories_weightage(
    project_id: int,
    payload: ProjectCategoryWeightageUpdate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    """Configure or clear category-wise question weightage for a project"""
    try:
        updated = update_project_category_weightage_service(db, project_id, payload)
        cats_list = [
            {
                "id": c.id,
                "project_id": c.project_id,
                "category_name": c.category_name,
                "weightage": c.weightage,
                "weightage_percent": c.weightage,
                "available_questions": get_category_available_questions_count(db, project_id, c.category_name),
            }
            for c in updated
        ]
        msg = "Category weightages cleared successfully" if payload.clear else "Category weightages updated successfully"
        return generic_json_body(True, cats_list, 200, msg, None)
    except HTTPException as he:
        return generic_json_body(False, None, he.status_code, he.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.put("/projects/{project_id}/categories/{category_id}")
async def update_project_category(
    project_id: int,
    category_id: int,
    payload: ProjectCategoryUpdate,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    """Update a question category name for a project (cascades to questions)"""
    try:
        updated = update_project_category_service(db, project_id, category_id, payload.category_name, payload.weightage)
        return generic_json_body(
            True,
            {
                "id": updated.id,
                "project_id": updated.project_id,
                "category_name": updated.category_name,
                "weightage": updated.weightage,
                "weightage_percent": updated.weightage,
                "available_questions": get_category_available_questions_count(db, project_id, updated.category_name),
            },
            200,
            "Category updated successfully",
            None
        )
    except HTTPException as he:
        return generic_json_body(False, None, he.status_code, he.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))


@router.delete("/projects/{project_id}/categories/{category_id}")
async def delete_project_category(
    project_id: int,
    category_id: int,
    db: Session = Depends(get_db),
    current_admin: Employee = Depends(get_current_qa_admin)
):
    """Delete a question category from a project"""
    try:
        delete_project_category_service(db, project_id, category_id)
        return generic_json_body(True, None, 200, "Category deleted successfully", None)
    except HTTPException as he:
        return generic_json_body(False, None, he.status_code, he.detail, None)
    except Exception as error:
        return generic_json_body(False, None, 500, ApiResponseConstants.INTERNAL_SERVER_ERROR, str(error))
