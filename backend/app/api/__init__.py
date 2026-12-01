from fastapi import APIRouter

from app.api.ai import router as ai_router
from app.api.browse import router as browse_router
from app.api.convert import router as convert_router
from app.api.copies import router as copies_router
from app.api.files import router as files_router
from app.api.health import router as health_router
from app.api.libraries import router as libraries_router
from app.api.organization import router as organization_router
from app.api.skill import router as skill_router
from app.api.tasks import router as tasks_router

api_router = APIRouter()
api_router.include_router(health_router, tags=["health"])
api_router.include_router(libraries_router)
api_router.include_router(files_router)
api_router.include_router(copies_router)
api_router.include_router(organization_router)
api_router.include_router(tasks_router)
api_router.include_router(ai_router)
api_router.include_router(convert_router)
api_router.include_router(skill_router)
api_router.include_router(browse_router)
