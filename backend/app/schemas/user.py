import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import Field, computed_field, field_validator

from app.core.config import get_settings
from app.models import Plan, Program
from app.schemas.base import CamelModel


class UserOut(CamelModel):
    """Compatible with the frontend `MockUser` shape (plus emailVerified/locale/isAdmin)."""

    id: uuid.UUID
    name: str
    email: str
    program: Program
    target_date: date | None = None
    plan: Plan
    plan_renews_at: datetime | None = None
    locale: str
    email_verified_at: datetime | None = Field(default=None, exclude=True)
    password_hash: str | None = Field(default=None, exclude=True)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def auth_provider(self) -> Literal["password", "google"]:
        return "password" if self.password_hash else "google"

    @computed_field  # type: ignore[prop-decorator]
    @property
    def email_verified(self) -> bool:
        return self.email_verified_at is not None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def is_admin(self) -> bool:
        return get_settings().is_admin_email(self.email)


class UpdateMeRequest(CamelModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    program: Program | None = None
    target_date: date | None = None
    locale: Literal["en", "bn"] | None = None

    @field_validator("name")
    @classmethod
    def _strip(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v:
            raise ValueError("Name must not be blank")
        return v
