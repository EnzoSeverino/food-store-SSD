from __future__ import annotations

from datetime import datetime

from pydantic import EmailStr, Field, field_validator

from app.shared.schemas import BaseSchema, PasswordStr, SanitizedStr


class RegisterRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=2, max_length=80)
    apellido: SanitizedStr = Field(min_length=2, max_length=80)
    email: EmailStr
    password: PasswordStr

    @field_validator("nombre", "apellido", mode="after")
    @classmethod
    def validate_sanitized_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("String should have at least 2 characters")
        if len(cleaned) > 80:
            raise ValueError("String should have at most 80 characters")
        return cleaned

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class LoginRequest(BaseSchema):
    email: EmailStr
    password: str

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class RefreshRequest(BaseSchema):
    refresh_token: str


class LogoutRequest(BaseSchema):
    refresh_token: str


class TokenResponse(BaseSchema):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int


class UserResponse(BaseSchema):
    id: int
    nombre: str
    apellido: str
    email: str
    roles: list[str]
    created_at: datetime
