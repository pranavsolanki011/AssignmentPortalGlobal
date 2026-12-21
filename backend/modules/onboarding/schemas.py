from datetime import date, datetime
from pydantic import BaseModel, EmailStr, field_validator
from typing import Optional, Any

class CandidateCreate(BaseModel):
    employee_id: Optional[int] = None
    candidate_email: EmailStr
    programme_id: Optional[int] = None
    project_id: int

class CandidateBulkCreate(BaseModel):
    candidate_emails: list[EmailStr]
    programme_id: Optional[int] = None
    project_id: int

class CandidateTaRegister(BaseModel):
    candidate_email: EmailStr
    first_name: str
    last_name: Optional[str] = None
    contact_number: str
    programme_id: int
    project_id: int

    @field_validator('contact_number')
    @classmethod
    def validate_contact_number(cls, value: Any) -> str:
        value = value.strip()
        if not value.isdigit() or len(value) != 10:
            raise ValueError('Contact number must be exactly 10 digits')
        return value

class CandidateResendPayload(BaseModel):
    cids: list[int]

class CandidateTransferPayload(BaseModel):
    candidate_ids: list[int]
    target_employee_id: int

class CandidateBulkTransferFilterPayload(BaseModel):
    source_employee_id: int
    target_employee_id: int
    programme_id: Optional[int] = None
    project_id: Optional[int] = None

class RecoverEmailsPayload(BaseModel):
    candidate_ids: Optional[list[int]] = None

class CandidateSelfRegister(BaseModel):
    candidate_email: EmailStr
    first_name: str
    last_name: Optional[str] = None
    contact_number: str
    candidate_photo: str
    dob: date
    fathers_name: str
    address: str
    city: str
    pincode: str
    county: str
    right_to_work: bool
    source: str
    resume: Optional[str] = None

    @field_validator('contact_number')
    @classmethod
    def validate_contact_number(cls, value: Any) -> str:
        value = value.strip()
        if not value.isdigit() or len(value) != 10:
            raise ValueError('Contact number must be exactly 10 digits')
        return value

    @field_validator('dob', mode='before')
    @classmethod
    def validate_dob(cls, value: Any) -> date:
        if isinstance(value, date) and not isinstance(value, datetime):
            return value
        if isinstance(value, datetime):
            return value.date()
        raw = str(value).strip()
        for fmt in ('%Y-%m-%d', '%d/%m/%Y', '%d-%m-%Y'):
            try:
                return datetime.strptime(raw, fmt).date()
            except ValueError:
                continue
        raise ValueError('Date of birth must be a valid date (YYYY-MM-DD)')

    @field_validator('pincode')
    @classmethod
    def validate_pincode(cls, value: Any) -> str:
        value = value.strip()
        if not value.isdigit() or len(value) != 6:
            raise ValueError('Pincode must be exactly 6 digits')
        return value

