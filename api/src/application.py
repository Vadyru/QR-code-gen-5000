import hashlib
import hmac
import json
import logging
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, RedirectResponse, Response
from pydantic import BaseModel, StringConstraints, field_validator

from db import D1
from links import target_url, utm_tags, with_utm

TOKEN_PATTERN = r"^[A-Za-z0-9_-]{22,64}$"
Token = Annotated[str, StringConstraints(pattern=TOKEN_PATTERN)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
Tag = Annotated[str, StringConstraints(strip_whitespace=True, max_length=60)]
URL = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2048)]
logger = logging.getLogger(__name__)
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class Target(BaseModel):
    target: URL

    @field_validator("target")
    @classmethod
    def validate_url(cls, value):
        return target_url(value)


class CodeDraft(BaseModel):
    name: Label
    location: Tag = ""
    creative: Tag = ""
    placement: Tag = ""


class NewProject(Target):
    id: Token
    owner_key: Token
    share_key: Token
    title: Label
    initial_code: bool = False


class NewBatch(BaseModel):
    id: Token
    codes: list[CodeDraft]

    @field_validator("codes")
    @classmethod
    def batch_size(cls, codes):
        if not 1 <= len(codes) <= 25:
            raise ValueError("Добавляйте от 1 до 25 QR-кодов за раз")
        return codes


class CodeTarget(BaseModel):
    target: URL | None

    @field_validator("target")
    @classmethod
    def validate_url(cls, value):
        return target_url(value) if value is not None else None


@app.exception_handler(RequestValidationError)
async def validation_error(_request, _error):
    return JSONResponse({"detail": "Проверьте ссылку и заполнение полей."}, status_code=422)


def settings(request, name, default=""):
    env = request.scope.get("env")
    return getattr(env, name, default) if env is not None else os.environ.get(name, default)


@app.middleware("http")
async def api_headers(request, call_next):
    is_api = request.url.path.startswith("/api/")
    origin = request.headers.get("origin", "")
    allowed = settings(
        request, "ALLOWED_ORIGINS",
        "http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173",
    ).split(",")
    if is_api and request.method == "OPTIONS":
        if not origin or origin not in allowed:
            return Response(status_code=403)
        response = Response(status_code=204)
        response.headers["Access-Control-Allow-Methods"] = "GET, POST, PATCH, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Authorization, Content-Type"
        response.headers["Access-Control-Max-Age"] = "600"
    else:
        response = await call_next(request)
    if is_api:
        response.headers["Cache-Control"] = "no-store"
        response.headers["Vary"] = "Origin"
        if origin and origin in allowed:
            response.headers["Access-Control-Allow-Origin"] = origin
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


def db(request):
    env = request.scope.get("env")
    return D1(env.DB) if env is not None else request.app.state.local_db


def digest(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def payload_hash(model):
    return digest(json.dumps(model.model_dump(), sort_keys=True, ensure_ascii=False))


async def limit_project_creation(request):
    env = request.scope.get("env")
    limiter = getattr(env, "PROJECT_CREATION_LIMIT", None) if env is not None else None
    if limiter is None:
        return
    from js import Object
    from pyodide.ffi import to_js

    key = request.headers.get("cf-connecting-ip", "unknown")
    result = await limiter.limit(to_js({"key": key}, dict_converter=Object.fromEntries))
    if not result.success:
        raise HTTPException(429, "Слишком много новых проектов. Повторите через минуту.")


def require_token(value):
    if not re.fullmatch(TOKEN_PATTERN, value):
        raise HTTPException(404, "Проект или QR-код не найден.")


async def access(request, project_id, edit=False):
    require_token(project_id)
    prefix, _, token = request.headers.get("Authorization", "").partition(" ")
    require_token(token)
    if prefix.lower() != "bearer":
        raise HTTPException(404, "Проект не найден.")
    project = await db(request).first("SELECT * FROM projects WHERE id = ?", project_id)
    hashed = digest(token)
    if project and hmac.compare_digest(project["owner_hash"], hashed):
        return project, "owner"
    if project and hmac.compare_digest(project["share_hash"], hashed):
        if edit:
            raise HTTPException(403, "Откройте ссылку для редактирования.")
        return project, "viewer"
    raise HTTPException(404, "Проект не найден. Проверьте ссылку доступа.")


def new_code_statement(project_id, draft, campaign):
    tags = utm_tags(campaign, draft.location, draft.creative, draft.placement)
    if len(with_utm("https://example.com/", tags)) > 1820:
        raise HTTPException(422, "Сократите название кампании или метки этого QR для выгрузки в Excel.")
    return (
        "INSERT INTO codes (code, project_id, name, location, creative, placement, campaign)"
        " VALUES (?, ?, ?, ?, ?, ?, ?)",
        (secrets.token_urlsafe(16), project_id, draft.name,
         draft.location, draft.creative, draft.placement, campaign),
    )


async def project_details(request, project, role):
    codes = await db(request).all(
        "SELECT * FROM codes WHERE project_id = ? ORDER BY rowid", project["id"]
    )
    public_origin = settings(request, "PUBLIC_API_ORIGIN") or str(request.base_url)
    rows = []
    for row in codes:
        tags = utm_tags(row["campaign"], row["location"], row["creative"], row["placement"])
        rows.append({
            **{key: row[key] for key in ("code", "name", "location", "creative", "placement", "target_override")},
            "redirect_url": f"{public_origin.rstrip('/')}/r/{row['code']}",
            "final_url": with_utm(row["target_override"] or project["target"], tags),
            "utm": tags,
        })
    return {
        "id": project["id"], "title": project["title"], "target": project["target"],
        "role": role, "codes": rows,
    }


@app.get("/api/health")
async def health(request: Request):
    await db(request).first("SELECT 1 AS ready FROM projects LIMIT 1")
    return {"ok": True}


@app.post("/api/projects")
async def create_project(request: Request, body: NewProject):
    await limit_project_creation(request)
    owner_hash, share_hash = digest(body.owner_key), digest(body.share_key)
    if owner_hash == share_hash:
        raise HTTPException(422, "Ключи доступа должны различаться.")
    creation_hash = payload_hash(body)
    database = db(request)
    statements = [(
        "INSERT INTO projects (id, title, target, owner_hash, share_hash, creation_hash)"
        " VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING",
        (body.id, body.title, body.target, owner_hash, share_hash, creation_hash),
    )]
    if body.initial_code:
        sql, args = new_code_statement(body.id, CodeDraft(name="QR без меток"), body.title)
        statements.append((
            sql.replace("VALUES (?, ?, ?, ?, ?, ?, ?)",
                        "SELECT ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1"),
            args,
        ))
    await database.batch(statements)
    project = await database.first("SELECT * FROM projects WHERE id = ?", body.id)
    if not hmac.compare_digest(project["creation_hash"], creation_hash):
        raise HTTPException(409, "Проект с таким идентификатором уже существует.")
    return await project_details(request, project, "owner")


@app.get("/api/projects/{project_id}")
async def get_project(request: Request, project_id: str):
    project, role = await access(request, project_id)
    return await project_details(request, project, role)


@app.patch("/api/projects/{project_id}")
async def update_project(request: Request, project_id: str, body: Target):
    project, _ = await access(request, project_id, edit=True)
    await db(request).run("UPDATE projects SET target = ? WHERE id = ?", body.target, project_id)
    return await project_details(request, {**project, "target": body.target}, "owner")


@app.post("/api/projects/{project_id}/codes")
async def add_codes(request: Request, project_id: str, body: NewBatch):
    project, _ = await access(request, project_id, edit=True)
    database = db(request)
    batch_hash = payload_hash(body)
    codes = [new_code_statement(project_id, draft, project["title"]) for draft in body.codes]
    try:
        await database.batch([
            ("INSERT INTO batches (project_id, id, payload_hash) VALUES (?, ?, ?)",
             (project_id, body.id, batch_hash)),
            *codes,
        ])
    except Exception as error:
        existing = await database.first(
            "SELECT payload_hash FROM batches WHERE project_id = ? AND id = ?", project_id, body.id
        )
        if existing and existing["payload_hash"] != batch_hash:
            raise HTTPException(409, "Этот пакет уже был сохранён с другими значениями.") from error
        if not existing:
            if "project_code_limit" in str(error):
                raise HTTPException(409, "В проекте может быть не более 100 QR-кодов.") from error
            raise
    return await project_details(request, project, "owner")


@app.patch("/api/projects/{project_id}/codes/{code}")
async def update_code(request: Request, project_id: str, code: str, body: CodeTarget):
    project, _ = await access(request, project_id, edit=True)
    require_token(code)
    database = db(request)
    if not await database.first("SELECT code FROM codes WHERE code = ? AND project_id = ?", code, project_id):
        raise HTTPException(404, "QR-код не найден.")
    await database.run(
        "UPDATE codes SET target_override = NULLIF(?, '') WHERE code = ? AND project_id = ?",
        body.target or "", code, project_id,
    )
    return await project_details(request, project, "owner")


@app.get("/api/projects/{project_id}/stats")
async def project_stats(request: Request, project_id: str):
    await access(request, project_id, edit=True)
    today = datetime.now(timezone.utc).date()
    first_day = today - timedelta(days=29)
    database = db(request)
    totals = await database.all(
        "SELECT codes.code AS code, COALESCE(SUM(daily_counts.count), 0) AS count"
        " FROM codes LEFT JOIN daily_counts ON daily_counts.code = codes.code"
        " WHERE codes.project_id = ? GROUP BY codes.code",
        project_id,
    )
    daily = await database.all(
        "SELECT day, SUM(count) AS count FROM daily_counts JOIN codes USING (code)"
        " WHERE codes.project_id = ? AND day >= ? GROUP BY day",
        project_id, first_day.isoformat(),
    )
    return {"counts": {row["code"]: row["count"] for row in totals},
            "daily": {row["day"]: row["count"] for row in daily}, "today": today.isoformat()}


@app.get("/r/{code}")
async def redirect(request: Request, code: str):
    headers = {"Cache-Control": "no-store"}
    if not re.fullmatch(TOKEN_PATTERN, code):
        return Response("QR-код не найден.", 404, headers, media_type="text/plain")
    database = db(request)
    row = await database.first(
        "SELECT codes.*, projects.target FROM codes JOIN projects ON projects.id = codes.project_id"
        " WHERE codes.code = ?", code,
    )
    if not row:
        return Response("QR-код не найден.", 404, headers, media_type="text/plain")
    day = datetime.now(timezone.utc).date().isoformat()
    try:
        await database.run(
            "INSERT INTO daily_counts (code, day, count) VALUES (?, ?, 1)"
            " ON CONFLICT (code, day) DO UPDATE SET count = count + 1", code, day,
        )
    except Exception:
        logger.warning("QR counter update failed")
    tags = utm_tags(row["campaign"], row["location"], row["creative"], row["placement"])
    return RedirectResponse(with_utm(row["target_override"] or row["target"], tags), 302, headers)
