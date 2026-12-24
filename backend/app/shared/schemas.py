from __future__ import annotations

from typing import Annotated, Any, Generic, TypeVar

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StrictFloat, StrictInt

from app.shared.sanitize import sanitize_text, validate_http_url

T = TypeVar("T")

INT32_MIN = -2_147_483_648
INT32_MAX = 2_147_483_647
INT64_MAX = 9_223_372_036_854_775_807

StrictIntField = StrictInt
StrictFloatField = StrictFloat
SanitizedStr = Annotated[str, AfterValidator(sanitize_text)]
HttpUrlStr = Annotated[str, AfterValidator(validate_http_url)]
PositiveInt64 = Annotated[int, Field(gt=0, le=INT64_MAX)]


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
        if len(value) < 8:
            raise ValueError("Password must be at least 8 characters long")
        if len(value.encode("utf-8")) > 72:
            raise ValueError("Password must be at most 72 bytes long")
        return value


PasswordStr = Annotated[str, AfterValidator(PasswordSchema.validate_password_bytes)]
