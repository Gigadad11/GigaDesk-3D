import numpy as np
from .gltf_exporter import civil_to_threejs, export_meshes_to_glb, LAYER_COLORS

try:
    import ifcopenshell
    import ifcopenshell.geom
    IFC_AVAILABLE = True
except ImportError:
    IFC_AVAILABLE = False

IFC_TYPE_COLORS = {
    "IfcSlab": [150, 150, 150, 220],
    "IfcWall": [200, 190, 175, 220],
    "IfcBeam": [180, 130, 90, 220],
    "IfcColumn": [160, 140, 120, 220],
    "IfcRoof": [190, 100, 80, 220],
    "IfcDoor": [180, 140, 80, 220],
    "IfcWindow": [150, 200, 230, 180],
    "IfcRoad": [100, 100, 100, 220],
    "IfcBridge": [130, 130, 180, 220],
    "IfcSite": [120, 160, 80, 200],
    "default": LAYER_COLORS["default"],
}


def get_ifc_color(product) -> list:
    ifc_type = product.is_a()
    for key, color in IFC_TYPE_COLORS.items():
        if ifc_type.startswith(key):
            return color
    return IFC_TYPE_COLORS["default"]


def process_ifc(filepath: str, output_path: str) -> dict:
    if not IFC_AVAILABLE:
        raise RuntimeError(
            "ifcopenshell is not installed. Run: pip install ifcopenshell\n"
            "On Raspberry Pi: pip install ifcopenshell --extra-index-url https://blenderbim.org/devpy/whl/py310"
        )

    ifc = ifcopenshell.open(filepath)
    settings = ifcopenshell.geom.settings()
    settings.set(settings.USE_WORLD_COORDS, True)
    settings.set(settings.WELD_VERTICES, True)

    mesh_groups = []
    type_counts = {}
    all_vertices_list = []

    for product in ifc.by_type("IfcProduct"):
        if not product.Representation:
            continue
        ifc_type = product.is_a()

        try:
            shape = ifcopenshell.geom.create_shape(settings, product)
        except Exception:
            continue

        verts_flat = shape.geometry.verts
        faces_flat = shape.geometry.faces

        if len(verts_flat) < 9 or len(faces_flat) < 3:
            continue

        vertices = np.array(verts_flat).reshape(-1, 3)
        faces = np.array(faces_flat).reshape(-1, 3)

        # IFC uses meters, Y-up (same as Three.js), so minimal transform needed
        # IFC: X=East, Y=Up, Z=South — already Three.js compatible
        color = get_ifc_color(product)
        name = f"{ifc_type}_{product.id()}"

        all_vertices_list.append(vertices)
        mesh_groups.append({"vertices": vertices.copy(), "faces": faces.copy(), "color": color, "name": name})
        type_counts[ifc_type] = type_counts.get(ifc_type, 0) + 1

    if not mesh_groups:
        raise ValueError("No geometry found in IFC file.")

    # Center at origin
    all_verts = np.vstack(all_vertices_list)
    centroid = all_verts.mean(axis=0)
    for g in mesh_groups:
        g["vertices"] = g["vertices"] - centroid

    success = export_meshes_to_glb(mesh_groups, output_path)
    if not success:
        raise ValueError("GLB export failed.")

    return {
        "element_types": type_counts,
        "mesh_count": len(mesh_groups),
        "centroid": centroid.tolist(),
    }
