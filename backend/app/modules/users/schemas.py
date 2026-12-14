from __future__ import annotations

from pydantic import EmailStr, Field, field_validator

from app.shared.schemas import BaseSchema, PasswordSchema, PasswordStr


class UpdateProfileRequest(BaseSchema):
    nombre: str = Field(min_length=2, max_length=80)
    apellido: str = Field(min_length=2, max_length=80)
    email: EmailStr

    @field_validator("email", mode="after")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


class ChangePasswordRequest(PasswordSchema):
    current_password: str
    new_password: PasswordStr
