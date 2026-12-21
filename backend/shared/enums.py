from enum import Enum

class Department(str, Enum):
    """Departments in the application"""
    QA = "qa"
    TA = "ta"


class RoleEnum(str, Enum):
    """Roles in the Portal"""
    ADMIN = "admin"
    MANAGER = "manager"
    LEAD = "lead"
    TA = "ta"


class QAProgrammeEnum(str, Enum):
    """Programmes in the QA Portal"""
    PSE = "pse"
    HIGHSPRING = "highspring"


class QAProjectEnum(str, Enum):
    """Projects in the QA Portal"""
    HITL = "hitl"
    HITL_1 = "hitl_1"
    HITL_2 = "hitl_2"
    SEMI_TECH = "semi_tech"

class QuestionTypeEnum(str, Enum):
    """Question types in the application"""
    OBJECTIVE = "objective"
    SUBJECTIVE = "subjective"
    CODE = "code" 

class DifficultyLevelEnum(str, Enum):
    """Difficulty levels in the application"""
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"

class QuestionCategoryEnum(str, Enum):
    """Question categories in the application"""
    SECURITY_QUESTION = "security_question"
    ANALYTICS_AND_PROGRAMMING_LOGIC = "analytics_and_programming_logic"
    SQL_AND_DATADESIGN = "sql_and_datadesign"
    PROGRAMMING_AND_ALGORITHM = "programming_and_algorithm"
    SYSTEM_DESIGN_AND_ANALYTICAL = "system_design_and_analytical"
