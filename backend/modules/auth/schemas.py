from pydantic import BaseModel
from typing import Optional


class EmployeeCreate(BaseModel):
    first_name: str
    last_name: Optional[str] = None
    email: str
    username: str
    password: str
    role_id: int
    department_id: int
    programme_id: Optional[int] = None
    project_id: Optional[int] = None
    parent_id: Optional[int] = None


class ResetPasswordPayload(BaseModel):
    emp_id: int
    token: str
    password: str

class ForgotPasswordPayload(BaseModel):
    email: str


class SSOExchangePayload(BaseModel):
    token: str
