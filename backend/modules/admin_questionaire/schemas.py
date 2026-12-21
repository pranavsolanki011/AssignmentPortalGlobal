from pydantic import BaseModel, Field, field_validator, model_validator
from typing import Optional
from shared.enums import QuestionTypeEnum, DifficultyLevelEnum
import re

class CreateQuestion(BaseModel):
    question: str = Field(..., min_length=1)
    question_url: Optional[str] = None
    question_category: Optional[str] = None
    programme_id: Optional[int] = None
    project_id: Optional[int] = None
    question_type: QuestionTypeEnum
    options: Optional[list] = None
    correct_answer: Optional[str] = None
    difficulty_level: DifficultyLevelEnum
    marks: int = Field(default=1, ge=1)

    @field_validator("question_category")
    @classmethod
    def clean_category(cls, value: Optional[str]) -> Optional[str]:
        if value is not None:
            stripped = value.strip().lower()
            return stripped if stripped else None
        return None

    @field_validator("question")
    @classmethod
    def question_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("question must not be empty")
        return stripped

    @model_validator(mode="after")
    def options_and_answer_for_objective(self) -> "CreateQuestion":
        if self.question_type == QuestionTypeEnum.OBJECTIVE:
            opts = [str(o).strip() for o in (self.options or []) if o is not None and str(o).strip()]
            if len(opts) < 2:
                raise ValueError("Objective questions must have at least 2 options.")
            if not self.correct_answer or not str(self.correct_answer).strip():
                raise ValueError("Objective questions must have a correct answer.")

            ans = str(self.correct_answer).strip()

            # 1. Exact string match (case-sensitive)
            exact_matches = [o for o in opts if o == ans]
            if len(exact_matches) == 1:
                resolved_correct = exact_matches[0]
            elif len(exact_matches) > 1:
                raise ValueError(
                    f"Correct answer '{ans}' is ambiguous — it matches multiple options ({', '.join(exact_matches)}). Please make the correct answer identical to one option."
                )
            else:
                # 2. Case-insensitive and whitespace-normalized match
                def _norm_ws(s: str) -> str:
                    return " ".join(s.lower().split())

                norm_ans = _norm_ws(ans)
                ci_matches = [o for o in opts if _norm_ws(o) == norm_ans]
                if len(ci_matches) == 1:
                    resolved_correct = ci_matches[0]
                elif len(ci_matches) > 1:
                    raise ValueError(
                        f"Correct answer '{ans}' is ambiguous — it matches multiple options ({', '.join(ci_matches)}). Please make the correct answer identical to one option."
                    )
                else:
                    # 3. Support positional letters (A, B, C, D) or numbers (1, 2, 3)
                    ref_norm = re.sub(r'[\s_-]+', '', ans.lower())
                    ref_match = re.match(r'^(?:option|opt)?([a-z])$|^(?:option|opt)?([0-9]+)$', ref_norm)
                    resolved_correct = None
                    if ref_match:
                        letter, num = ref_match.groups()
                        idx = -1
                        if letter:
                            idx = ord(letter) - ord('a')
                        elif num:
                            idx = int(num) - 1
                        if 0 <= idx < len(opts):
                            resolved_correct = opts[idx]

                    if not resolved_correct:
                        raise ValueError(f"Correct answer '{ans}' does not match any of the provided options: {', '.join(opts)}.")

            self.correct_answer = resolved_correct
            self.options = opts
        return self

class ProgrammeCreate(BaseModel):
    name: str

class ProgrammeUpdate(BaseModel):
    name: str

class ProjectCreate(BaseModel):
    name: str
    programme_id: Optional[int] = None
    pass_mark: int = Field(default=60, ge=0, le=100)
    test_duration_minutes: int = Field(default=15, ge=1, le=180)
    total_questions: int = Field(default=10, ge=1, le=100)

class ProjectUpdate(BaseModel):
    name: str
    programme_id: Optional[int] = None
    pass_mark: int = Field(default=60, ge=0, le=100)
    test_duration_minutes: int = Field(default=15, ge=1, le=180)
    total_questions: int = Field(default=10, ge=1, le=100)

class ProjectCategoryCreate(BaseModel):
    category_name: str = Field(..., min_length=1)
    weightage: Optional[float] = Field(default=None, ge=0, le=100)

    @field_validator("category_name")
    @classmethod
    def validate_category(cls, value: str) -> str:
        cleaned = value.strip().lower().replace(" ", "_").replace("-", "_")
        if not cleaned:
            raise ValueError("category_name cannot be empty")
        return cleaned

class ProjectCategoryUpdate(BaseModel):
    category_name: str = Field(..., min_length=1)
    weightage: Optional[float] = Field(default=None, ge=0, le=100)

    @field_validator("category_name")
    @classmethod
    def validate_category(cls, value: str) -> str:
        cleaned = value.strip().lower().replace(" ", "_").replace("-", "_")
        if not cleaned:
            raise ValueError("category_name cannot be empty")
        return cleaned

class CategoryWeightageItem(BaseModel):
    category_id: int
    weightage: float = Field(..., ge=0, le=100)

class ProjectCategoryWeightageUpdate(BaseModel):
    categories: list[CategoryWeightageItem] = Field(default_factory=list)
    clear: Optional[bool] = False

    @model_validator(mode="after")
    def validate_total_weightage(self) -> "ProjectCategoryWeightageUpdate":
        if self.clear:
            return self

        if not self.categories:
            raise ValueError("Categories list cannot be empty when configuring weightage.")

        total = sum(c.weightage for c in self.categories)
        if abs(total - 100.0) > 0.01:
            raise ValueError(f"Total weightage across all categories must equal 100%. Current total: {total:.1f}%")
        return self
