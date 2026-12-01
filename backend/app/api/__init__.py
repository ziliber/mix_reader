from fastapi import APIRouter

from app.api.health import router as health_router

api_router = APIRouter()
api_router.include_router(health_router, tags=["health"])

# 后续各 feature 在此聚合：
# libraries / files / copies / tags / collections / history / tasks / index / ai / convert / config
