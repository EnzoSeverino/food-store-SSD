from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, Column, DateTime, ForeignKey, Index, String
from sqlmodel import Field

from app.shared.models import TimestampMixin


class RefreshToken(TimestampMixin, table=True):
    __tablename__ = "refresh_tokens"
    __table_args__ = (
        Index("ix_refresh_tokens_usuario_revoked_at", "usuario_id", "revoked_at"),
        Index("ix_refresh_tokens_expires_at", "expires_at"),
    )

    id: Optional[int] = Field(default=None, sa_type=BigInteger, primary_key=True)
    usuario_id: int = Field(
        sa_column=Column(
            BigInteger,
            ForeignKey("usuarios.id", ondelete="CASCADE"),
            nullable=False,
            index=True,
        )
    )
    token_hash: str = Field(sa_type=String(64), nullable=False, unique=True)
    expires_at: datetime = Field(sa_type=DateTime(timezone=True), nullable=False)
    revoked_at: Optional[datetime] = Field(default=None, sa_type=DateTime(timezone=True), nullable=True)
