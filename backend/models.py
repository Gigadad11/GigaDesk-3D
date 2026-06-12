from pydantic import BaseModel
from typing import Optional
from datetime import datetime

class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None
    location_lat: Optional[float] = None
    location_lon: Optional[float] = None
    location_zoom: int = 15

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    location_lat: Optional[float] = None
    location_lon: Optional[float] = None
    location_zoom: Optional[int] = None

class Project(BaseModel):
    id: str
    name: str
    description: Optional[str]
    location_lat: Optional[float]
    location_lon: Optional[float]
    location_zoom: int
    created_at: str
    updated_at: str

class FileInfo(BaseModel):
    id: str
    project_id: str
    original_name: str
    file_type: str
    category: str
    status: str
    error_msg: Optional[str]
    glb_path: Optional[str]
    metadata: str
    created_at: str

class FilePatch(BaseModel):
    category: Optional[str] = None
