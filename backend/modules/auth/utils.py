from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from jose import jwt, JWTError
from sqlalchemy.orm import Session
from core.database import get_db
from core.config import settings
from modules.auth.models import Employee
from core.security import oauth2_scheme

def get_current_employee(token: str = Depends(oauth2_scheme), db: Session = Depends(get_db)):
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        username: str = payload.get("username")
        if username is None:
            raise credentials_exception
    except JWTError:
        raise credentials_exception
        
    employee = db.query(Employee).filter(Employee.username == username).first()
    if employee is None:
        raise credentials_exception
        
    return employee


def get_current_employee_by_id(employee_id: int, db: Session = Depends(get_db)):
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if employee is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Employee not found"
        )
    return employee

    

blacklisted_tokens = set()

def blacklist_token(jti: str) -> None:
    """Add a JWT ID to the blacklist set.
    Args:
        jti: The JWT ID to blacklist.
    """
    blacklisted_tokens.add(jti)

def is_token_blacklisted(jti: str) -> bool:
    """Check if a JWT ID is blacklisted.
    Args:
        jti: The JWT ID to check.
    Returns:
        True if the token ID is blacklisted, False otherwise.
    """
    return jti in blacklisted_tokens
