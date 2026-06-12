from fastapi import APIRouter, HTTPException
from datetime import datetime, timezone
import uuid
import json

from database import get_db
from models import ProjectCreate, ProjectUpdate, Project

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get("", response_model=list[Project])
async def list_projects():
    db = await get_db()
    async with db:
        async with db.execute("SELECT * FROM projects ORDER BY created_at DESC") as cursor:
            rows = await cursor.fetchall()
    return [dict(r) for r in rows]


@router.post("", response_model=Project, status_code=201)
async def create_project(data: ProjectCreate):
    now = datetime.now(timezone.utc).isoformat()
    project_id = str(uuid.uuid4())
    db = await get_db()
    async with db:
        await db.execute(
            """INSERT INTO projects (id, name, description, location_lat, location_lon, location_zoom, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (project_id, data.name, data.description, data.location_lat, data.location_lon, data.location_zoom, now, now),
        )
        await db.commit()
        async with db.execute("SELECT * FROM projects WHERE id=?", (project_id,)) as cur:
            row = await cur.fetchone()
    return dict(row)


@router.get("/{project_id}", response_model=Project)
async def get_project(project_id: str):
    db = await get_db()
    async with db:
        async with db.execute("SELECT * FROM projects WHERE id=?", (project_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(404, "Project not found")
    return dict(row)


@router.put("/{project_id}", response_model=Project)
async def update_project(project_id: str, data: ProjectUpdate):
    now = datetime.now(timezone.utc).isoformat()
    fields = {k: v for k, v in data.model_dump().items() if v is not None}
    if not fields:
        raise HTTPException(400, "No fields to update")
    set_clause = ", ".join(f"{k}=?" for k in fields)
    values = list(fields.values()) + [now, project_id]
    db = await get_db()
    async with db:
        await db.execute(f"UPDATE projects SET {set_clause}, updated_at=? WHERE id=?", values)
        await db.commit()
        async with db.execute("SELECT * FROM projects WHERE id=?", (project_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(404, "Project not found")
    return dict(row)


@router.delete("/{project_id}", status_code=204)
async def delete_project(project_id: str):
    db = await get_db()
    async with db:
        await db.execute("DELETE FROM projects WHERE id=?", (project_id,))
        await db.commit()
