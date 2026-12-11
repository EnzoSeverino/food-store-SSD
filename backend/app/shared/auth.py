from __future__ import annotations

from dataclasses import dataclass

from app.modules.usuarios.model import Usuario


@dataclass
class AuthenticatedUser:
    user: Usuario
    roles: list[str]

    @property
    def id(self):
        return self.user.id

    @property
    def email(self):
        return self.user.email
