# Oppstart og sammensetting av API-et: rutere, CORS, feilrespons og cachepolicy.
# Forretningsreglene ligger i funksjonsmodulene, ikke i denne inngangsfilen.

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError

from .api import router
from .brief_angle import router as brief_router
from .booking import router as booking_router
from .commerce import router as commerce_router
from .activity_insights import router as activity_insights_router
from .call_lists import router as call_lists_router
from .calls import router as calls_router
from .config import settings
from .customer import router as customer_router
from .deployment import check_production
from .discovery import router as discovery_router
from .leads import router as leads_router
from .management import router as management_router
from .meeting_workflow import router as meeting_workflow_router
from .site_refresh import router as site_refresh_router
from .sales import router as sales_router
from .workspace import router as workspace_router
from .visit_routes import router as visit_routes_router
from .specialists import router as specialists_router
from .team_meetings import router as team_meetings_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    check_production(settings())
    yield


app = FastAPI(
    title="Nexflow CRM",
    version="0.1.0",
    description="Partnerisolert CRM med Supabase Auth",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings().cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
app.include_router(brief_router)
app.include_router(booking_router)
app.include_router(calls_router)
app.include_router(leads_router)
app.include_router(site_refresh_router)
app.include_router(sales_router)
app.include_router(router)
app.include_router(workspace_router)
app.include_router(management_router)
app.include_router(customer_router)
app.include_router(meeting_workflow_router)
app.include_router(call_lists_router)
app.include_router(discovery_router)
app.include_router(commerce_router)
app.include_router(activity_insights_router)
app.include_router(visit_routes_router)
app.include_router(specialists_router)
app.include_router(team_meetings_router)


@app.middleware("http")
async def private_responses(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(IntegrityError)
async def conflict(request: Request, exc: IntegrityError):
    return JSONResponse(
        status_code=409,
        content={"detail": "Handlingen kolliderer med eksisterende data. Oppdater og prøv igjen."},
    )


@app.get("/api/health")
def health():
    # Liveness only. No database or credential details exposed.
    return {"status": "ok", "version": "0.1.0"}
