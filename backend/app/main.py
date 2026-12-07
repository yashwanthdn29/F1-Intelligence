
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.health import router as health_router
from app.api.routes.analytics import router as analytics_router
from app.db.database import initialize_database


@asynccontextmanager
async def lifespan(app: FastAPI):
    initialize_database()
    yield


app = FastAPI(
    title="F1 Intelligence API",
    description="Formula 1 analytics and race strategy platform",
    version="1.0.0",
    lifespan=lifespan
)

frontend_origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=frontend_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(
    health_router,
    prefix="/api",
    tags=["Health"]
)

app.include_router(
    analytics_router,
    prefix="/api/analytics",
    tags=["F1 Analytics"]
)


@app.get("/")
def home():
    return {
        "project": "F1 Intelligence",
        "message": "Welcome to the F1 Intelligence API"
    }
