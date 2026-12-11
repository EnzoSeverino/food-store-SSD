from __future__ import annotations

from typing import Annotated, Any, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StrictFloat, StrictInt

from app.shared.sanitize import sanitize_text

T = TypeVar("T")

StrictIntField = StrictInt
StrictFloatField = StrictFloat
SanitizedStr = Annotated[str, AfterValidator(sanitize_text)]


class BaseSchema(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=True,
        from_attributes=True,
    )


class PasswordSchema(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        str_strip_whitespace=False,
        from_attributes=True,
    )

    @staticmethod
    def validate_password_bytes(value: str) -> str:
        if len(value.encode("utf-8")) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes long")
        return value


PasswordStr = Annotated[str, AfterValidator(PasswordSchema.validate_password_bytes)]
