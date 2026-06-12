from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
import httpx

router = APIRouter(prefix="/api/terrain", tags=["terrain"])

HTTPX_CLIENT = httpx.AsyncClient(timeout=15.0, follow_redirects=True)


@router.get("/elevation/{z}/{x}/{y}")
async def get_elevation_tile(z: int, x: int, y: int):
    """Proxy AWS Terrarium elevation tiles (free, no key, global coverage)."""
    url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
    try:
        resp = await HTTPX_CLIENT.get(url)
        resp.raise_for_status()
        return Response(
            content=resp.content,
            media_type="image/png",
            headers={"Cache-Control": "public, max-age=86400"},
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(e.response.status_code, "Elevation tile not found")
    except Exception as e:
        raise HTTPException(502, f"Terrain fetch failed: {e}")


@router.get("/satellite/{z}/{x}/{y}")
async def get_satellite_tile(z: int, x: int, y: int):
    """Proxy Esri World Imagery tiles (free, no key required)."""
    url = f"https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
    try:
        resp = await HTTPX_CLIENT.get(url)
        resp.raise_for_status()
        return Response(
            content=resp.content,
            media_type="image/jpeg",
            headers={"Cache-Control": "public, max-age=86400"},
        )
    except httpx.HTTPStatusError as e:
        raise HTTPException(e.response.status_code, "Satellite tile not found")
    except Exception as e:
        raise HTTPException(502, f"Satellite fetch failed: {e}")
