from fastapi import APIRouter

router = APIRouter()


@router.get("/health")
def health_check():
    return {
        "status": "healthy",
        "project": "F1 Intelligence",
        "message": "Backend API is running successfully"
    }