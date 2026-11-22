from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import session_iter

DbSession = Annotated[AsyncSession, Depends(session_iter)]
