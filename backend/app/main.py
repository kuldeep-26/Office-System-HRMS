from contextlib import asynccontextmanager
from fastapi import FastAPI

from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.db.connection import mongodb
from app.db.init_db import initialize_database
from app.api.routes.shifts import router as shifts_router
from app.api.routes.leave_calendar import router as calendar_router
from app.api.routes.attendance_reports import router as reports_router

from app.api.routes.health import router as health_router
from app.api.routes.organizations import router as organization_router
from app.api.routes.auth import router as auth_router
from app.api.routes.platform_auth import router as platform_auth_router
from app.api.routes.rbac_test import router as rbac_test_router
from app.api.routes.employees import router as employees_router
from app.api.routes.departments import router as departments_router
from app.api.routes.designations import router as designations_router
from app.api.routes.branches import router as branches_router
from app.api.routes.documents import router as documents_router
from app.api.routes.employee_accounts import router as employee_accounts_router
from app.api.routes.face_enrollments import router as face_enrollments_router
from app.api.routes.attendance import router as attendance_router
from app.api.routes.attendance_corrections import (
    router as attendance_corrections_router
)
from app.api.routes.leave_types import router as leave_types_router
from app.api.routes.leave_policies import router as leave_policies_router
from app.api.routes import leave_balances
from app.api.routes import leave_balance_transactions
from app.api.routes import holidays
from app.api.routes import leave_requests
from app.api.routes import salary_structures
from app.api.routes import payroll
from app.api.routes import projects
from app.api.routes import tasks
from app.api.routes.notifications import router as notifications_router
from app.api.routes.organization_settings import (
    router as organization_settings_router
)
from app.api.routes.passwords import router as password_router


@asynccontextmanager
async def lifespan(app: FastAPI):

    # 1. Connect MongoDB
    await mongodb.connect()

    # 2. Get database
    db = mongodb.get_database()

    # 3. Initialize database indexes
    await initialize_database(db)

    # 4. Store database references
    app.state.mongo_client = mongodb.client
    app.state.database = db

    print("Application startup completed")

    yield

    # Shutdown
    await mongodb.close()

    print("Application shutdown completed")



app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Multi-organization Human Resource Management System",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


app.include_router(health_router)
app.include_router(shifts_router, prefix=settings.API_V1_PREFIX)
app.include_router(calendar_router, prefix=settings.API_V1_PREFIX)
app.include_router(reports_router, prefix=settings.API_V1_PREFIX)


@app.get("/")
async def root():

    return {
        "message": "Welcome to Office System HRMS",
        "version": settings.APP_VERSION
    }

app.include_router(
    organization_router,
    prefix=settings.API_V1_PREFIX
)

app.include_router(
    auth_router,
    prefix=settings.API_V1_PREFIX
)

app.include_router(
    platform_auth_router,
    prefix=settings.API_V1_PREFIX
)

app.include_router(
    rbac_test_router,
    prefix=settings.API_V1_PREFIX
)

app.include_router(
    employees_router,
    prefix="/api/v1"
)

app.include_router(
    employee_accounts_router,
    prefix="/api/v1"
)

app.include_router(
    departments_router,
    prefix="/api/v1"
)

app.include_router(
    designations_router,
    prefix="/api/v1"
)

app.include_router(
    branches_router,
    prefix="/api/v1"
)

app.include_router(
    documents_router,
    prefix="/api/v1"
)

app.include_router(
    face_enrollments_router,
    prefix="/api/v1"
)

app.include_router(
    attendance_router,
    prefix="/api/v1"
)

app.include_router(
    attendance_corrections_router,
    prefix="/api/v1"
)

app.include_router(
    leave_types_router,
    prefix="/api/v1"
)

app.include_router(
    leave_policies_router,
    prefix="/api/v1"
)

app.include_router(
    leave_balances.router,
    prefix="/api/v1"
)

app.include_router(
    leave_balance_transactions.router,
    prefix="/api/v1"
)

app.include_router(
    holidays.router,
    prefix="/api/v1"
)

app.include_router(
    leave_requests.router,
    prefix="/api/v1"
)

app.include_router(
    salary_structures.router,
    prefix="/api/v1"
)

app.include_router(
    payroll.router,
    prefix="/api/v1"
)

app.include_router(
    projects.router,
    prefix="/api/v1"
)

app.include_router(
    tasks.router,
    prefix="/api/v1"
)

app.include_router(
    notifications_router,
    prefix="/api/v1",
)

app.include_router(
    organization_settings_router,
    prefix="/api/v1"
)

app.include_router(
    password_router,
    prefix=settings.API_V1_PREFIX
)