from lxml import etree
import numpy as np
from .gltf_exporter import civil_to_threejs, export_meshes_to_glb, LAYER_COLORS

LANDXML_NS = [
    "http://www.landxml.org/schema/LandXML-1.2",
    "http://www.landxml.org/schema/LandXML-1.1",
    "http://www.landxml.org/schema/LandXML-1.0",
    "",
]


def _find_all(root, tag):
    for ns in LANDXML_NS:
        prefix = f"{{{ns}}}" if ns else ""
        results = root.findall(f".//{prefix}{tag}")
        if results:
            return results
    return []


def process_landxml(filepath: str, output_path: str) -> dict:
    tree = etree.parse(filepath)
    root = tree.getroot()

    surfaces = _find_all(root, "Surface")
    if not surfaces:
        raise ValueError("No surfaces found in LandXML file.")

    mesh_groups = []
    surface_names = []

    colors = [
        LAYER_COLORS["existing"],
        LAYER_COLORS["proposed"],
        [100, 180, 100, 200],
        [180, 140, 80, 200],
    ]

    for surf_idx, surface in enumerate(surfaces):
        name = surface.get("name", f"Surface_{surf_idx}")
        surface_names.append(name)
        color = colors[surf_idx % len(colors)]

        # Find Pnts and Faces elements (may be nested under Definition)
        pnts_elem = None
        faces_elem = None
        for tag in ["Pnts", "pnts"]:
            results = surface.findall(f".//{tag}")
            if not results:
                for ns in LANDXML_NS:
                    p = f"{{{ns}}}" if ns else ""
                    results = surface.findall(f".//{p}{tag}")
                    if results:
                        break
            if results:
                pnts_elem = results[0]
                break

        for tag in ["Faces", "faces"]:
            results = surface.findall(f".//{tag}")
            if not results:
                for ns in LANDXML_NS:
                    p = f"{{{ns}}}" if ns else ""
                    results = surface.findall(f".//{p}{tag}")
                    if results:
                        break
            if results:
                faces_elem = results[0]
                break

        if pnts_elem is None or faces_elem is None:
            continue

        # Parse points: LandXML P elements = "northing easting elevation" or "easting northing elevation"
        # Most Civil 3D exports use "northing easting elevation"
        points = {}
        for p_elem in pnts_elem:
            pid = p_elem.get("id")
            if pid is None:
                continue
            coords = [float(v) for v in p_elem.text.strip().split()]
            if len(coords) < 3:
                continue
            # Civil 3D LandXML: N E Elev → convert to X=E, Y=N, Z=Elev
            points[pid] = [coords[1], coords[0], coords[2]]

        if not points:
            continue

        sorted_ids = sorted(points.keys(), key=lambda x: int(x) if x.isdigit() else x)
        id_to_idx = {pid: i for i, pid in enumerate(sorted_ids)}
        vertices = np.array([points[pid] for pid in sorted_ids], dtype=np.float64)

        # Parse faces
        face_list = []
        for f_elem in faces_elem:
            ids = f_elem.text.strip().split()
            if len(ids) >= 3:
                try:
                    face_list.append([id_to_idx[ids[0]], id_to_idx[ids[1]], id_to_idx[ids[2]]])
                except KeyError:
                    continue

        if not face_list:
            continue

        faces = np.array(face_list, dtype=np.int64)
        vertices_tj = civil_to_threejs(vertices)
        mesh_groups.append({"vertices": vertices_tj, "faces": faces, "color": color, "name": name})

    if not mesh_groups:
        raise ValueError("Could not extract surface geometry from LandXML.")

    # Center all surfaces together
    all_verts = np.vstack([g["vertices"] for g in mesh_groups])
    centroid = all_verts.mean(axis=0)
    for g in mesh_groups:
        g["vertices"] = g["vertices"] - centroid

    success = export_meshes_to_glb(mesh_groups, output_path)
    if not success:
        raise ValueError("GLB export failed.")

    return {
        "surfaces": surface_names,
        "mesh_count": len(mesh_groups),
        "centroid": centroid.tolist(),
    }
