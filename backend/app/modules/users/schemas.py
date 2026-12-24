from __future__ import annotations

from pydantic import EmailStr, Field, field_validator

from app.shared.schemas import BaseSchema, PasswordSchema, PasswordStr, SanitizedStr


class UpdateProfileRequest(BaseSchema):
    nombre: SanitizedStr = Field(min_length=2, max_length=80)
    apellido: SanitizedStr = Field(min_length=2, max_length=80)
    email: EmailStr
    current_password: str | None = None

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


class ChangePasswordRequest(PasswordSchema):
    current_password: str
    new_password: PasswordStr
