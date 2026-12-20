from fastapi import APIRouter

from app.api.v1.routes import (
    ai,
    attempts,
    auth,
    bookmarks,
    exams,
    health,
    key_terms,
    me,
    practice,
    progress,
    questions,
    reports,
    taxonomy,
)

api_router = APIRouter()
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(me.router)
api_router.include_router(ai.router)
api_router.include_router(reports.router)
api_router.include_router(taxonomy.router)
api_router.include_router(exams.router)
api_router.include_router(questions.router)
api_router.include_router(key_terms.router)
api_router.include_router(attempts.router)
api_router.include_router(practice.router)
api_router.include_router(bookmarks.router)
api_router.include_router(progress.router)
