import numpy as np
import trimesh
import trimesh.visual
import os

LAYER_COLORS = {
    "c-topo": [139, 115, 85, 255],
    "c-road": [110, 110, 110, 255],
    "c-prop": [255, 165, 0, 255],
    "c-bldg": [200, 200, 200, 255],
    "c-watr": [64, 164, 223, 255],
    "c-strm": [64, 164, 223, 255],
    "c-pipe": [80, 80, 200, 255],
    "c-grnspace": [34, 139, 34, 255],
    "v-bldg": [180, 180, 180, 255],
    "existing": [139, 115, 85, 255],
    "proposed": [100, 160, 220, 255],
    "default": [170, 170, 170, 255],
}

def layer_to_color(layer_name: str) -> list:
    name = layer_name.lower()
    for key, color in LAYER_COLORS.items():
        if key in name:
            return color
    return LAYER_COLORS["default"]


def export_meshes_to_glb(mesh_groups: list, output_path: str) -> bool:
    """
    mesh_groups: list of dicts with keys:
        vertices: np.ndarray (N, 3) in Three.js coords (X=East, Y=Up, Z=South)
        faces: np.ndarray (M, 3)
        color: list [R, G, B, A] 0-255  (optional)
        name: str (optional)
    """
    scene = trimesh.scene.Scene()

    for i, group in enumerate(mesh_groups):
        verts = np.asarray(group["vertices"], dtype=np.float64)
        faces = np.asarray(group["faces"], dtype=np.int64)

        if len(verts) < 3 or len(faces) < 1:
            continue

        color = group.get("color", LAYER_COLORS["default"])
        name = group.get("name", f"mesh_{i}")

        mesh = trimesh.Trimesh(vertices=verts, faces=faces, process=False)
        mesh.fix_normals()

        face_colors = np.tile(color, (len(faces), 1)).astype(np.uint8)
        mesh.visual = trimesh.visual.ColorVisuals(mesh=mesh, face_colors=face_colors)

        scene.add_geometry(mesh, geom_name=name)

    if len(scene.geometry) == 0:
        return False

    scene.export(output_path)
    return True


def civil_to_threejs(vertices: np.ndarray) -> np.ndarray:
    """Convert Civil 3D coords (X=East, Y=North, Z=Elev) to Three.js (X=East, Y=Elev, Z=-North)."""
    out = np.zeros_like(vertices)
    out[:, 0] = vertices[:, 0]
    out[:, 1] = vertices[:, 2]
    out[:, 2] = -vertices[:, 1]
    return out


def center_vertices(vertices: np.ndarray) -> tuple:
    """Center vertices at origin, return (centered_vertices, centroid)."""
    centroid = vertices.mean(axis=0)
    return vertices - centroid, centroid
