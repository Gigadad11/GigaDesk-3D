import os
import uuid
import json
import asyncio
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, HTTPException, UploadFile, File, Form, BackgroundTasks
from fastapi.responses import FileResponse
import aiofiles

from database import get_db
from models import FileInfo, FilePatch

router = APIRouter(tags=["files"])

UPLOAD_DIR = Path(os.getenv("UPLOAD_DIR", "./uploads"))
OUTPUT_DIR = Path(os.getenv("OUTPUT_DIR", "./output"))
MAX_MB = int(os.getenv("MAX_UPLOAD_MB", "500"))

SUPPORTED_3D = {".dxf", ".ifc", ".xml", ".gltf", ".glb", ".obj", ".fbx"}
SUPPORTED_DOC = {".pdf"}
UNSUPPORTED_MSG = {
    ".dwg": "DWG is not directly supported. From Civil 3D: File → Export → DXF or IFC 4x3."
}


def get_processor(ext: str):
    if ext == ".dxf":
        from processors.dxf_processor import process_dxf
        return process_dxf
    if ext == ".ifc":
        from processors.ifc_processor import process_ifc
        return process_ifc
    if ext == ".xml":
        from processors.landxml_processor import process_landxml
        return process_landxml
    if ext in (".gltf", ".glb"):
        return None  # Pass-through
    return None


async def process_file_background(file_id: str, filepath: Path, ext: str, output_path: Path):
    db = await get_db()
    async with db:
        await db.execute("UPDATE project_files SET status='processing' WHERE id=?", (file_id,))
        await db.commit()

    try:
        if ext == ".pdf":
            from processors.pdf_processor import process_pdf
            meta = process_pdf(str(filepath))
            async with db:
                await db.execute(
                    "UPDATE project_files SET status='complete', metadata=? WHERE id=?",
                    (json.dumps(meta), file_id),
                )
                await db.commit()
            return

        if ext in (".gltf", ".glb"):
            # Pass-through — serve the original
            async with db:
                await db.execute(
                    "UPDATE project_files SET status='complete', glb_path=? WHERE id=?",
                    (str(filepath), file_id),
                )
                await db.commit()
            return

        processor = get_processor(ext)
        if processor is None:
            raise ValueError(f"No processor for {ext}")

        loop = asyncio.get_event_loop()
        meta = await loop.run_in_executor(None, processor, str(filepath), str(output_path))

        async with db:
            await db.execute(
                "UPDATE project_files SET status='complete', glb_path=?, metadata=? WHERE id=?",
                (str(output_path), json.dumps(meta), file_id),
            )
            await db.commit()

    except Exception as e:
        async with db:
            await db.execute(
                "UPDATE project_files SET status='error', error_msg=? WHERE id=?",
                (str(e)[:500], file_id),
            )
            await db.commit()


@router.post("/api/projects/{project_id}/files", response_model=FileInfo, status_code=201)
async def upload_file(
    project_id: str,
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    category: str = Form("proposed"),
):
    # Validate project exists
    db = await get_db()
    async with db:
        async with db.execute("SELECT id FROM projects WHERE id=?", (project_id,)) as cur:
            if not await cur.fetchone():
                raise HTTPException(404, "Project not found")

    ext = Path(file.filename).suffix.lower()
    if ext in UNSUPPORTED_MSG:
        raise HTTPException(415, UNSUPPORTED_MSG[ext])
    if ext not in SUPPORTED_3D and ext not in SUPPORTED_DOC:
        raise HTTPException(415, f"Unsupported file type: {ext}")

    if category not in ("existing", "proposed", "document"):
        raise HTTPException(400, "category must be: existing, proposed, or document")

    file_id = str(uuid.uuid4())
    stored_name = f"{file_id}{ext}"
    filepath = UPLOAD_DIR / stored_name
    output_path = OUTPUT_DIR / f"{file_id}.glb"

    # Stream upload to disk
    size = 0
    async with aiofiles.open(filepath, "wb") as out:
        while chunk := await file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_MB * 1024 * 1024:
                filepath.unlink(missing_ok=True)
                raise HTTPException(413, f"File exceeds {MAX_MB}MB limit")
            await out.write(chunk)

    now = datetime.now(timezone.utc).isoformat()
    async with db:
        await db.execute(
            """INSERT INTO project_files
               (id, project_id, original_name, stored_name, file_type, category, status, created_at)
               VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)""",
            (file_id, project_id, file.filename, stored_name, ext.lstrip("."), category, now),
        )
        await db.commit()
        async with db.execute("SELECT * FROM project_files WHERE id=?", (file_id,)) as cur:
            row = await cur.fetchone()

    background_tasks.add_task(process_file_background, file_id, filepath, ext, output_path)

    return dict(row)


@router.get("/api/projects/{project_id}/files", response_model=list[FileInfo])
async def list_files(project_id: str):
    db = await get_db()
    async with db:
        async with db.execute(
            "SELECT * FROM project_files WHERE project_id=? ORDER BY created_at DESC",
            (project_id,),
        ) as cur:
            rows = await cur.fetchall()
    return [dict(r) for r in rows]


@router.get("/api/files/{file_id}", response_model=FileInfo)
async def get_file(file_id: str):
    db = await get_db()
    async with db:
        async with db.execute("SELECT * FROM project_files WHERE id=?", (file_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(404, "File not found")
    return dict(row)


@router.get("/api/files/{file_id}/model")
async def get_model(file_id: str):
    db = await get_db()
    async with db:
        async with db.execute("SELECT status, glb_path, error_msg FROM project_files WHERE id=?", (file_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(404, "File not found")
    if row["status"] == "processing":
        raise HTTPException(202, "Model is still processing")
    if row["status"] == "error":
        raise HTTPException(422, f"Processing error: {row['error_msg']}")
    if not row["glb_path"] or not Path(row["glb_path"]).exists():
        raise HTTPException(404, "Model file not found")
    return FileResponse(row["glb_path"], media_type="model/gltf-binary", filename=f"{file_id}.glb")


@router.patch("/api/files/{file_id}", response_model=FileInfo)
async def patch_file(file_id: str, data: FilePatch):
    fields = {k: v for k, v in data.model_dump().items() if v is not None}
    if not fields:
        raise HTTPException(400, "No fields to update")
    set_clause = ", ".join(f"{k}=?" for k in fields)
    db = await get_db()
    async with db:
        await db.execute(f"UPDATE project_files SET {set_clause} WHERE id=?", [*fields.values(), file_id])
        await db.commit()
        async with db.execute("SELECT * FROM project_files WHERE id=?", (file_id,)) as cur:
            row = await cur.fetchone()
    if not row:
        raise HTTPException(404, "File not found")
    return dict(row)


@router.delete("/api/files/{file_id}", status_code=204)
async def delete_file(file_id: str):
    db = await get_db()
    async with db:
        async with db.execute("SELECT stored_name, glb_path FROM project_files WHERE id=?", (file_id,)) as cur:
            row = await cur.fetchone()
        if row:
            (UPLOAD_DIR / row["stored_name"]).unlink(missing_ok=True)
            if row["glb_path"]:
                Path(row["glb_path"]).unlink(missing_ok=True)
        await db.execute("DELETE FROM project_files WHERE id=?", (file_id,))
        await db.commit()
