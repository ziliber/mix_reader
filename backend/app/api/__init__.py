from fastapi import APIRouter

from app.api.copies import router as copies_router
from app.api.files import router as files_router
from app.api.health import router as health_router
from app.api.libraries import router as libraries_router

api_router = APIRouter()
api_router.include_router(health_router, tags=["health"])
api_router.include_router(libraries_router)
api_router.include_router(files_router)
api_router.include_router(copies_router)

# 后续各 feature 在此聚合：
# tags / collections / history / tasks / index / ai / convert / config
