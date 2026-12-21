from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import os
from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from pydantic import BaseModel

from app.config import get_settings

security = HTTPBearer(auto_error=False)
_SALT = b"etihad_town_one_inbox_salt_v1"


def _hash_password(password: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), _SALT, 100_000).hex()


class StaffUser(BaseModel):
    email: str
    name: str
    department: str
    role: str


class LoginRequest(BaseModel):
    email: str
    password: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: StaffUser


# Pre-configured staff test accounts (one per department + Inbox Ops Admin)
STAFF_ACCOUNTS: dict[str, dict[str, str]] = {
    "admin@etihadtown.com.pk": {
        "name": "Ayesha Siddiqui",
        "department": "All Departments",
        "role": "Inbox Ops Admin",
        "password_hash": _hash_password("etihad123"),
    },
    "sales@etihadtown.com.pk": {
        "name": "Bilal Khan",
        "department": "Sales",
        "role": "Sales Executive",
        "password_hash": _hash_password("etihad123"),
    },
    "finance@etihadtown.com.pk": {
        "name": "Hamza Raza",
        "department": "Finance",
        "role": "Finance Officer",
        "password_hash": _hash_password("etihad123"),
    },
    "recovery@etihadtown.com.pk": {
        "name": "Sana Tariq",
        "department": "Recovery",
        "role": "Recovery Officer",
        "password_hash": _hash_password("etihad123"),
    },
    "support@etihadtown.com.pk": {
        "name": "Usman Ali",
        "department": "Customer Service and Complaints",
        "role": "Customer Service Lead",
        "password_hash": _hash_password("etihad123"),
    },
    "marketing@etihadtown.com.pk": {
        "name": "Zainab Malik",
        "department": "Marketing and Leads",
        "role": "Marketing Coordinator",
        "password_hash": _hash_password("etihad123"),
    },
    "transfer@etihadtown.com.pk": {
        "name": "Kamran Qureshi",
        "department": "File Transfer and Possession",
        "role": "Transfer & Possession Officer",
        "password_hash": _hash_password("etihad123"),
    },
}


def authenticate_user(email: str, password: str) -> StaffUser | None:
    record = STAFF_ACCOUNTS.get(email.strip().lower())
    if not record:
        return None
    candidate_hash = _hash_password(password)
    if not hmac.compare_digest(candidate_hash, record["password_hash"]):
        return None
    return StaffUser(
        email=email.strip().lower(),
        name=record["name"],
        department=record["department"],
        role=record["role"],
    )


def create_access_token(user: StaffUser) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user.email,
        "name": user.name,
        "department": user.department,
        "role": user.role,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(hours=settings.jwt_expire_hours)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


async def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(security)],
) -> StaffUser:
    if not credentials or credentials.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please sign in.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    settings = get_settings()
    try:
        payload = jwt.decode(credentials.credentials, settings.jwt_secret, algorithms=["HS256"])
        return StaffUser(
            email=payload["sub"],
            name=payload["name"],
            department=payload["department"],
            role=payload["role"],
        )
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token. Please sign in again.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc
