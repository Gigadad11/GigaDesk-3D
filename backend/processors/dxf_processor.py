import ezdxf
import numpy as np
from .gltf_exporter import civil_to_threejs, center_vertices, layer_to_color, export_meshes_to_glb


def aci_to_rgb(aci: int) -> list:
    try:
        rgb = ezdxf.colors.aci2rgb(aci)
        return [rgb[0], rgb[1], rgb[2], 200]
    except Exception:
        return [170, 170, 170, 200]


def process_dxf(filepath: str, output_path: str) -> dict:
    try:
        doc = ezdxf.readfile(filepath)
    except Exception as e:
        raise ValueError(f"Cannot read DXF file: {e}")

    msp = doc.modelspace()

    # Map layer name -> color
    layer_color_map = {}
    for layer in doc.layers:
        aci = layer.color
        layer_color_map[layer.dxf.name] = aci_to_rgb(abs(aci))

    mesh_groups = []

    # --- 3DFACE entities (most common for Civil 3D TIN surfaces) ---
    face3d_by_layer: dict = {}
    for entity in msp.query("3DFACE"):
        layer = entity.dxf.layer
        pts = [
            [entity.dxf.vtx0.x, entity.dxf.vtx0.y, entity.dxf.vtx0.z],
            [entity.dxf.vtx1.x, entity.dxf.vtx1.y, entity.dxf.vtx1.z],
            [entity.dxf.vtx2.x, entity.dxf.vtx2.y, entity.dxf.vtx2.z],
            [entity.dxf.vtx3.x, entity.dxf.vtx3.y, entity.dxf.vtx3.z],
        ]
        if layer not in face3d_by_layer:
            face3d_by_layer[layer] = {"verts": [], "faces": [], "offset": 0}
        data = face3d_by_layer[layer]

        # Triangle or degenerate quad (vtx2 == vtx3)
        if pts[2] == pts[3]:
            data["faces"].append([data["offset"], data["offset"] + 1, data["offset"] + 2])
            data["verts"].extend(pts[:3])
            data["offset"] += 3
        else:
            data["faces"].append([data["offset"], data["offset"] + 1, data["offset"] + 2])
            data["faces"].append([data["offset"], data["offset"] + 2, data["offset"] + 3])
            data["verts"].extend(pts)
            data["offset"] += 4

    for layer, data in face3d_by_layer.items():
        if not data["verts"]:
            continue
        verts = np.array(data["verts"], dtype=np.float64)
        faces = np.array(data["faces"], dtype=np.int64)
        verts_tj = civil_to_threejs(verts)
        color = layer_color_map.get(layer, layer_to_color(layer))
        mesh_groups.append({"vertices": verts_tj, "faces": faces, "color": color, "name": layer})

    # --- POLYFACE MESH (also used by Civil 3D) ---
    for entity in msp.query("POLYLINE"):
        if not entity.is_poly_face_mesh:
            continue
        layer = entity.dxf.layer

        face_verts = []
        face_indices = []

        all_verts = list(entity.vertices)
        coord_verts = [v for v in all_verts if v.dxf.flags & 64 == 0 and v.dxf.flags & 128 == 0]
        face_records = [v for v in all_verts if v.dxf.flags & 128]

        vert_pos = [[v.dxf.location.x, v.dxf.location.y, v.dxf.location.z] for v in coord_verts]

        for fr in face_records:
            indices = []
            for attr in ["vtx0", "vtx1", "vtx2", "vtx3"]:
                idx = getattr(fr.dxf, attr, 0)
                if idx > 0:
                    indices.append(abs(idx) - 1)
            if len(indices) >= 3:
                face_indices.append(indices[:3])
                if len(indices) == 4:
                    face_indices.append([indices[0], indices[2], indices[3]])

        if vert_pos and face_indices:
            verts = np.array(vert_pos, dtype=np.float64)
            faces = np.array(face_indices, dtype=np.int64)
            verts_tj = civil_to_threejs(verts)
            color = layer_color_map.get(layer, layer_to_color(layer))
            mesh_groups.append({"vertices": verts_tj, "faces": faces, "color": color, "name": layer})

    # --- MESH entities ---
    for entity in msp.query("MESH"):
        layer = entity.dxf.layer
        try:
            b_mesh = entity.to_trimesh()
            verts = np.array(b_mesh.vertices, dtype=np.float64)
            faces = np.array(b_mesh.faces, dtype=np.int64)
            if len(verts) and len(faces):
                verts_tj = civil_to_threejs(verts)
                color = layer_color_map.get(layer, layer_to_color(layer))
                mesh_groups.append({"vertices": verts_tj, "faces": faces, "color": color, "name": layer})
        except Exception:
            pass

    # --- LINE entities (render as flat extruded tubes for visibility) ---
    line_verts = []
    line_faces = []
    offset = 0
    for entity in msp.query("LINE"):
        s = entity.dxf.start
        e = entity.dxf.end
        if abs(s.z) < 0.001 and abs(e.z) < 0.001:
            continue  # Skip 2D lines
        w = 0.15
        sv = [s.x, s.y, s.z]
        ev = [e.x, e.y, e.z]
        # Simple flat quad for the line
        line_verts.extend([
            [sv[0] - w, sv[1], sv[2]],
            [sv[0] + w, sv[1], sv[2]],
            [ev[0] + w, ev[1], ev[2]],
            [ev[0] - w, ev[1], ev[2]],
        ])
        line_faces.extend([
            [offset, offset + 1, offset + 2],
            [offset, offset + 2, offset + 3],
        ])
        offset += 4

    if line_verts:
        verts = np.array(line_verts, dtype=np.float64)
        faces = np.array(line_faces, dtype=np.int64)
        verts_tj = civil_to_threejs(verts)
        mesh_groups.append({"vertices": verts_tj, "faces": faces, "color": [220, 100, 100, 200], "name": "lines"})

    if not mesh_groups:
        raise ValueError("No 3D geometry found in DXF. Ensure the file contains 3DFACE, MESH, or POLYFACE MESH entities.")

    # Center all geometry at origin
    all_verts_combined = np.vstack([g["vertices"] for g in mesh_groups])
    centroid = all_verts_combined.mean(axis=0)
    for g in mesh_groups:
        g["vertices"] = g["vertices"] - centroid

    success = export_meshes_to_glb(mesh_groups, output_path)
    if not success:
        raise ValueError("GLB export failed — no valid meshes.")

    return {
        "layers": list(face3d_by_layer.keys()),
        "mesh_count": len(mesh_groups),
        "centroid": centroid.tolist(),
    }
