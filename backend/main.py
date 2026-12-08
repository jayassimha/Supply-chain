"""Thin FastAPI proxy between the chat UI and the Lyzr supply-chain manager agent.

All agent logic (routing to the four specialist agents) lives in Lyzr. This service only:
  * keeps the Lyzr API key server-side,
  * validates input, rate-limits per IP and optionally gates access with a shared code,
  * maps upstream failures to short, user-friendly JSON errors.
"""

import hmac
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address

load_dotenv(Path(__file__).with_name(".env"))

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
log = logging.getLogger("supply-chain-orchestrator")

LYZR_CHAT_URL = "https://agent-prod.studio.lyzr.ai/v3/inference/chat/"
LYZR_TIMEOUT_SECONDS = 120.0
MAX_MESSAGE_CHARS = 2000

LYZR_API_KEY = os.getenv("LYZR_API_KEY", "").strip()
LYZR_AGENT_ID = os.getenv("LYZR_AGENT_ID", "").strip()
APP_ACCESS_CODE = os.getenv("APP_ACCESS_CODE", "").strip()
RATE_LIMIT = os.getenv("RATE_LIMIT", "20/minute")
ALLOWED_ORIGINS = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
# Built frontend; served from "/" when present so a single service can host the whole app.
FRONTEND_DIST = Path(os.getenv("FRONTEND_DIST", Path(__file__).parent.parent / "frontend" / "dist"))

if not LYZR_API_KEY or not LYZR_AGENT_ID:
    raise RuntimeError("LYZR_API_KEY and LYZR_AGENT_ID must be set (see backend/.env.example)")


class ApiError(Exception):
    """An error with a stable machine-readable code and a message safe to show end users."""

    def __init__(self, status: int, code: str, message: str):
        self.status, self.code, self.message = status, code, message


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=MAX_MESSAGE_CHARS)
    session_id: str = Field(min_length=1, max_length=128)
    user_id: str | None = Field(default=None, max_length=128)

    @field_validator("message")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("message must not be blank")
        return value


class ChatResponse(BaseModel):
    response: str


@asynccontextmanager
async def lifespan(app: FastAPI):
    # One pooled client for the app's lifetime; the key is attached here and never logged.
    app.state.lyzr = httpx.AsyncClient(
        timeout=httpx.Timeout(LYZR_TIMEOUT_SECONDS, connect=10.0),
        headers={"x-api-key": LYZR_API_KEY, "Content-Type": "application/json"},
    )
    yield
    await app.state.lyzr.aclose()


limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="Supply Chain Orchestrator Chat API", lifespan=lifespan, docs_url=None, redoc_url=None)
app.state.limiter = limiter

if ALLOWED_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=ALLOWED_ORIGINS,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type", "X-Access-Code"],
    )


def _error(status: int, code: str, message: str) -> JSONResponse:
    return JSONResponse(status_code=status, content={"error": code, "message": message})


@app.exception_handler(ApiError)
async def handle_api_error(_: Request, exc: ApiError):
    return _error(exc.status, exc.code, exc.message)


@app.exception_handler(RateLimitExceeded)
async def handle_rate_limit(_: Request, exc: RateLimitExceeded):
    return _error(429, "rate_limited", "Too many messages. Please wait a moment and try again.")


@app.exception_handler(RequestValidationError)
async def handle_validation(_: Request, exc: RequestValidationError):
    fields = {str(err["loc"][-1]) for err in exc.errors()}
    if "message" in fields:
        message = f"Message must be between 1 and {MAX_MESSAGE_CHARS} characters."
    else:
        message = "Invalid request: " + ", ".join(sorted(fields))
    return _error(422, "invalid_request", message)


def require_access_code(x_access_code: str | None = Header(default=None)) -> None:
    """Shared-secret gate so strangers can't spend Lyzr credits. No-op when APP_ACCESS_CODE is unset."""
    if APP_ACCESS_CODE and not hmac.compare_digest((x_access_code or "").encode(), APP_ACCESS_CODE.encode()):
        raise ApiError(401, "access_denied", "A valid access code is required.")


def _lyzr_payload(body: ChatRequest) -> dict:
    return {
        "user_id": body.user_id or "web-user",
        "agent_id": LYZR_AGENT_ID,
        "session_id": body.session_id,
        "message": body.message,
    }


def _raise_for_upstream(resp: httpx.Response) -> None:
    """Translate a non-2xx Lyzr response into an ApiError. Logs status and a short body excerpt only."""
    if resp.is_success:
        return
    log.warning("Lyzr returned %s: %s", resp.status_code, resp.text[:200])
    status = resp.status_code
    if status in (401, 403):
        # Lyzr answers 403 {"detail": "Invalid API Key"} for bad keys; either way it's our config, not the user.
        raise ApiError(502, "upstream_auth", "The assistant is not configured correctly. Please contact the administrator.")
    if status in (400, 422):
        raise ApiError(400, "upstream_rejected", "The agent could not process this request. Try rephrasing your message.")
    if status == 429:
        raise ApiError(429, "upstream_busy", "The agent service is busy right now. Please try again shortly.")
    raise ApiError(502, "upstream_error", "The agent service hit an error. Please try again.")


@app.get("/health")
async def health():
    # The UI reads access_code_required to decide whether to show the access-code screen.
    return {"status": "ok", "access_code_required": bool(APP_ACCESS_CODE)}


@app.get("/api/access", dependencies=[Depends(require_access_code)])
async def check_access():
    """Lets the UI validate an access code without spending credits."""
    return {"ok": True}


@app.post("/api/chat", response_model=ChatResponse, dependencies=[Depends(require_access_code)])
@limiter.limit(RATE_LIMIT)
async def chat(request: Request, body: ChatRequest):
    try:
        resp = await request.app.state.lyzr.post(LYZR_CHAT_URL, json=_lyzr_payload(body))
    except httpx.TimeoutException:
        log.warning("Lyzr timed out after %ss (session %s)", LYZR_TIMEOUT_SECONDS, body.session_id)
        raise ApiError(504, "timeout", "The agents took too long to respond. Please try again.")
    except httpx.RequestError as exc:
        log.warning("Could not reach Lyzr: %s", type(exc).__name__)
        raise ApiError(502, "upstream_unreachable", "Could not reach the agent service. Please try again.")

    _raise_for_upstream(resp)
    try:
        answer = resp.json()["response"]
    except (ValueError, KeyError, TypeError):
        log.warning("Unexpected Lyzr payload: %s", resp.text[:200])
        raise ApiError(502, "upstream_error", "The agent service returned an unexpected response.")
    return ChatResponse(response=answer if isinstance(answer, str) else str(answer))


# Mounted last so /api/* and /health take precedence over static files.
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")
