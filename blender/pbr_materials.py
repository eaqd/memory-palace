"""
Procedural PBR Texture & Geometry Toolkit for Blender 5.2
Synthesizes tileable BaseColor, Tangent Normal, and Roughness maps via NumPy
and constructs reusable architectural & furniture primitives with clean UVs.
"""
import os
import math
import tempfile
import bpy
import bmesh
import numpy as np
from mathutils import Vector, Euler

TEX_DIR = os.path.join(tempfile.gettempdir(), "mp_pbr_tex")
os.makedirs(TEX_DIR, exist_ok=True)


def _fbm(size, freqs=(2, 4, 8, 16), weights=(0.5, 0.25, 0.15, 0.10), seed=42):
    """Tileable 2D periodic fractional Brownian motion in [0, 1]."""
    rng = np.random.default_rng(seed)
    y = np.linspace(0, 2 * np.pi, size, endpoint=False)[:, None]
    x = np.linspace(0, 2 * np.pi, size, endpoint=False)[None, :]
    acc = np.zeros((size, size), dtype=np.float32)
    for f, w in zip(freqs, weights):
        p1, p2, p3, p4 = rng.uniform(0, 2 * np.pi, 4)
        n = (
            np.sin(f * x + p1) * np.cos(f * y + p2)
            + 0.6 * np.sin(f * (x + y) + p3)
            + 0.6 * np.cos(f * (x - y) + p4)
        )
        acc += w * n
    mn, mx = acc.min(), acc.max()
    return (acc - mn) / (mx - mn + 1e-6)


def _height_to_normal(height, strength=2.0):
    """Convert periodic [0,1] heightmap to tangent-space RGB normal map [0,1]."""
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * strength
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * strength
    nz = np.ones_like(height)
    norm = np.sqrt(dx * dx + dy * dy + nz * nz)
    nx = (-dx / norm) * 0.5 + 0.5
    ny = (-dy / norm) * 0.5 + 0.5
    nzz = (nz / norm) * 0.5 + 0.5
    return np.stack([nx, ny, nzz], axis=-1)


def _save_blender_image(name, rgb_array, is_data=False):
    """Create and pack a Blender image from float32 (H, W, 3) array in [0, 1]."""
    if name in bpy.data.images:
        return bpy.data.images[name]
    h, w, _ = rgb_array.shape
    img = bpy.data.images.new(name=name, width=w, height=h, alpha=False)
    rgba = np.ones((h, w, 4), dtype=np.float32)
    rgba[:, :, :3] = np.clip(rgb_array, 0.0, 1.0)
    img.pixels.foreach_set(rgba.ravel())
    filepath = os.path.join(TEX_DIR, f"{name}.png")
    img.filepath_raw = filepath
    img.file_format = 'PNG'
    img.save()
    if is_data:
        img.colorspace_settings.name = 'Non-Color'
    img.pack()
    return img


def make_pbr_material(
    name,
    albedo_rgb,
    rough_map=None,
    height_map=None,
    normal_strength=1.5,
    metallic=0.0,
    roughness_val=0.5,
    uv_scale=1.0,
    emission_color=None,
    emission_strength=0.0,
    alpha=1.0,
):
    """Build a glTF-compatible Principled BSDF material with packed PBR maps."""
    if name in bpy.data.materials:
        return bpy.data.materials[name]

    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()

    out = nodes.new("ShaderNodeOutputMaterial")
    out.location = (500, 0)
    bsdf = nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.location = (180, 0)
    links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    bsdf.inputs["Metallic"].default_value = metallic

    texcoord = nodes.new("ShaderNodeTexCoord")
    texcoord.location = (-720, 0)
    mapping = nodes.new("ShaderNodeMapping")
    mapping.location = (-520, 0)
    mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    links.new(texcoord.outputs["UV"], mapping.inputs["Vector"])

    if isinstance(albedo_rgb, np.ndarray):
        c_img = _save_blender_image(f"{name}_albedo", albedo_rgb, is_data=False)
        c_tex = nodes.new("ShaderNodeTexImage")
        c_tex.image = c_img
        c_tex.location = (-240, 220)
        links.new(mapping.outputs["Vector"], c_tex.inputs["Vector"])
        links.new(c_tex.outputs["Color"], bsdf.inputs["Base Color"])
    else:
        bsdf.inputs["Base Color"].default_value = (*albedo_rgb, 1.0)

    if isinstance(rough_map, np.ndarray):
        r_rgb = np.repeat(rough_map[:, :, None], 3, axis=-1)
        r_img = _save_blender_image(f"{name}_rough", r_rgb, is_data=True)
        r_tex = nodes.new("ShaderNodeTexImage")
        r_tex.image = r_img
        r_tex.location = (-240, -40)
        links.new(mapping.outputs["Vector"], r_tex.inputs["Vector"])
        links.new(r_tex.outputs["Color"], bsdf.inputs["Roughness"])
    else:
        bsdf.inputs["Roughness"].default_value = roughness_val

    if isinstance(height_map, np.ndarray):
        n_rgb = _height_to_normal(height_map, strength=normal_strength)
        n_img = _save_blender_image(f"{name}_norm", n_rgb, is_data=True)
        n_tex = nodes.new("ShaderNodeTexImage")
        n_tex.image = n_img
        n_tex.location = (-240, -300)
        n_node = nodes.new("ShaderNodeNormalMap")
        n_node.location = (-20, -300)
        n_node.inputs["Strength"].default_value = 1.0
        links.new(mapping.outputs["Vector"], n_tex.inputs["Vector"])
        links.new(n_tex.outputs["Color"], n_node.inputs["Color"])
        links.new(n_node.outputs["Normal"], bsdf.inputs["Normal"])

    if emission_color is not None and emission_strength > 0:
        bsdf.inputs["Emission Color"].default_value = (*emission_color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission_strength

    if alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = 'BLENDED'

    return mat


def build_material_library():
    """Generate and cache all shared architectural & prop PBR materials."""
    S = 256
    yy, xx = np.meshgrid(np.linspace(0, 1, S, endpoint=False), np.linspace(0, 1, S, endpoint=False), indexing="ij")
    mats = {}

    # 1. Herringbone / Plank Oak Parquet
    n1 = _fbm(S, (3, 7, 15, 31), seed=11)
    planks_x = (xx * 4.0) % 1.0
    planks_y = ((yy * 16.0) + np.floor(xx * 4.0) * 0.5) % 1.0
    seam = np.minimum(np.minimum(planks_x, 1 - planks_x) * 4, np.minimum(planks_y, 1 - planks_y) * 16)
    seam_mask = np.clip(seam * 14.0, 0.25, 1.0)
    plank_id = (np.floor(xx * 4.0) * 17 + np.floor((yy * 16.0) + np.floor(xx * 4.0) * 0.5)) % 7
    tone = 0.85 + 0.22 * (plank_id / 7.0)
    grain = 0.5 + 0.5 * np.sin((yy * 90 + n1 * 8.0) * 2 * np.pi)
    base_oak = np.stack([0.42 * tone, 0.26 * tone, 0.13 * tone], axis=-1) * (0.85 + 0.22 * grain[:, :, None]) * seam_mask[:, :, None]
    h_oak = seam_mask * 0.7 + grain * 0.15
    r_oak = np.clip(0.32 + 0.16 * (1 - grain) + 0.35 * (1 - seam_mask), 0.18, 0.75)
    mats["oak_floor"] = make_pbr_material("Oak_Parquet", base_oak, r_oak, h_oak, normal_strength=2.2)

    # 2. Dark Mahogany Wood
    n_mah = _fbm(S, (2, 6, 18, 36), seed=21)
    g_mah = 0.5 + 0.5 * np.sin((yy * 64 + n_mah * 6.0) * 2 * np.pi)
    c_mah = np.stack([
        0.21 + 0.08 * g_mah,
        0.08 + 0.035 * g_mah,
        0.045 + 0.02 * g_mah
    ], axis=-1)
    r_mah = np.clip(0.24 + 0.14 * (1 - g_mah), 0.18, 0.5)
    mats["mahogany"] = make_pbr_material("Dark_Mahogany", c_mah, r_mah, g_mah * 0.4, normal_strength=1.0)

    # 3. Warm Walnut Slats / Furniture
    n_wal = _fbm(S, (2, 5, 14, 28), seed=29)
    g_wal = 0.5 + 0.5 * np.sin((yy * 48 + n_wal * 5.0) * 2 * np.pi)
    c_wal = np.stack([
        0.29 + 0.10 * g_wal,
        0.18 + 0.06 * g_wal,
        0.10 + 0.035 * g_wal
    ], axis=-1)
    mats["walnut"] = make_pbr_material("Warm_Walnut", c_wal, np.clip(0.28 + 0.12 * (1 - g_wal), 0.2, 0.5), g_wal * 0.4, normal_strength=1.1)

    # 4. Carrara White Marble
    n_mar = _fbm(S, (2, 4, 9, 19), seed=33)
    vein = np.abs(np.sin((xx * 2.0 + yy * 1.5 + n_mar * 2.8) * np.pi))
    vein_sharp = np.power(1.0 - np.clip(vein, 0, 1), 5.0)
    c_mar = np.stack([
        0.91 - 0.34 * vein_sharp - 0.04 * n_mar,
        0.89 - 0.33 * vein_sharp - 0.04 * n_mar,
        0.86 - 0.29 * vein_sharp - 0.03 * n_mar,
    ], axis=-1)
    r_mar = np.clip(0.14 + 0.18 * vein_sharp, 0.1, 0.42)
    mats["marble_white"] = make_pbr_material("Carrara_Marble", c_mar, r_mar, 1.0 - 0.25 * vein_sharp, normal_strength=0.7)

    # 5. Nero Marquina Black Marble
    vein_blk = np.power(1.0 - np.clip(np.abs(np.sin((xx * 3.0 - yy * 2.0 + n_mar * 3.1) * np.pi)), 0, 1), 8.0)
    c_blk = np.stack([
        0.07 + 0.65 * vein_blk,
        0.07 + 0.60 * vein_blk,
        0.08 + 0.52 * vein_blk,
    ], axis=-1)
    mats["marble_black"] = make_pbr_material("Nero_Marble", c_blk, np.clip(0.13 + 0.15 * vein_blk, 0.1, 0.35), 1.0 - 0.2 * vein_blk, normal_strength=0.6)

    # 6. Travertine Ashlar Stone
    n_trv = _fbm(S, (3, 8, 20, 40), seed=44)
    bx = ((xx * 4.0) + np.floor(yy * 8.0) * 0.5) % 1.0
    by = (yy * 8.0) % 1.0
    b_seam = np.clip(np.minimum(np.minimum(bx, 1 - bx) * 4, np.minimum(by, 1 - by) * 8) * 18.0, 0.3, 1.0)
    pits = np.where(n_trv < 0.22, 0.72, 1.0)
    c_trv = np.stack([
        (0.78 + 0.09 * n_trv) * pits * b_seam,
        (0.71 + 0.08 * n_trv) * pits * b_seam,
        (0.58 + 0.07 * n_trv) * pits * b_seam,
    ], axis=-1)
    h_trv = b_seam * 0.75 + n_trv * 0.25 * pits
    mats["travertine"] = make_pbr_material("Travertine_Stone", c_trv, np.clip(0.55 + 0.25 * (1 - b_seam), 0.4, 0.9), h_trv, normal_strength=2.4)

    # 7. Warm Venetian Plaster
    n_pls = _fbm(S, (2, 5, 11, 23), seed=55)
    c_pls = np.stack([
        0.87 + 0.06 * n_pls,
        0.83 + 0.06 * n_pls,
        0.75 + 0.05 * n_pls,
    ], axis=-1)
    mats["plaster"] = make_pbr_material("Venetian_Plaster", c_pls, np.clip(0.62 + 0.15 * n_pls, 0.5, 0.85), n_pls, normal_strength=0.8)

    # 8. Architectural Polished Concrete
    n_con = _fbm(S, (2, 6, 16, 32), seed=66)
    p_seam = np.clip(np.minimum(np.minimum((xx * 2) % 1, 1 - (xx * 2) % 1), np.minimum((yy * 2) % 1, 1 - (yy * 2) % 1)) * 30.0, 0.55, 1.0)
    c_con = np.stack([
        (0.46 + 0.10 * n_con) * p_seam,
        (0.46 + 0.10 * n_con) * p_seam,
        (0.48 + 0.10 * n_con) * p_seam,
    ], axis=-1)
    mats["concrete"] = make_pbr_material("Polished_Concrete", c_con, np.clip(0.28 + 0.20 * n_con, 0.2, 0.6), p_seam * 0.7 + n_con * 0.3, normal_strength=1.4)

    # 9. Persian Crimson & Gold Rug
    rx = np.abs(xx - 0.5) * 2
    ry = np.abs(yy - 0.5) * 2
    border = ((rx > 0.76) & (rx < 0.90)) | ((ry > 0.76) & (ry < 0.90))
    medallion = (rx * rx + ry * ry) < 0.18
    weave = 0.5 + 0.5 * np.sin(xx * 140 * np.pi) * np.sin(yy * 140 * np.pi)
    c_rug = np.zeros((S, S, 3), dtype=np.float32)
    c_rug[:, :] = [0.46, 0.09, 0.11]
    c_rug[border] = [0.72, 0.55, 0.20]
    c_rug[medallion] = [0.13, 0.18, 0.34]
    c_rug *= (0.86 + 0.22 * weave[:, :, None])
    mats["rug"] = make_pbr_material("Persian_Rug", c_rug, roughness_val=0.86, height_map=weave, normal_strength=1.3)

    # 10. Terracotta Clay
    n_ter = _fbm(S, (3, 9, 21), seed=77)
    c_ter = np.stack([0.68 + 0.09 * n_ter, 0.34 + 0.06 * n_ter, 0.20 + 0.04 * n_ter], axis=-1)
    mats["terracotta"] = make_pbr_material("Terracotta_Clay", c_ter, roughness_val=0.68, height_map=n_ter, normal_strength=1.2)

    # 11. Pompeian Fresco Red
    c_pom = np.stack([0.55 + 0.07 * n_pls, 0.13 + 0.03 * n_pls, 0.11 + 0.02 * n_pls], axis=-1)
    mats["pompeii_red"] = make_pbr_material("Pompeii_Fresco", c_pom, roughness_val=0.58, height_map=n_pls, normal_strength=0.9)

    # 12. Metals, Fabrics, Glass & Emissives
    mats["brass"] = make_pbr_material("Brushed_Brass", (0.83, 0.65, 0.28), metallic=1.0, roughness_val=0.24)
    mats["bronze"] = make_pbr_material("Aged_Bronze", (0.34, 0.25, 0.16), metallic=0.92, roughness_val=0.34)
    mats["steel"] = make_pbr_material("Brushed_Steel", (0.74, 0.76, 0.79), metallic=1.0, roughness_val=0.22)
    mats["matte_black"] = make_pbr_material("Matte_Black_Metal", (0.06, 0.06, 0.07), metallic=0.8, roughness_val=0.42)
    mats["emerald_velvet"] = make_pbr_material("Emerald_Velvet", (0.07, 0.30, 0.21), roughness_val=0.78, height_map=n_ter * 0.3, normal_strength=0.6)
    mats["cognac_leather"] = make_pbr_material("Cognac_Leather", (0.48, 0.24, 0.11), roughness_val=0.42, height_map=n_ter * 0.4, normal_strength=0.7)
    mats["boucle_cream"] = make_pbr_material("Boucle_Cream", (0.89, 0.86, 0.80), roughness_val=0.88, height_map=weave, normal_strength=1.1)
    mats["parchment"] = make_pbr_material("Aged_Parchment", (0.90, 0.83, 0.67), roughness_val=0.72)
    mats["foliage"] = make_pbr_material("Mediterranean_Foliage", (0.14, 0.33, 0.15), roughness_val=0.68)
    mats["water"] = make_pbr_material("Turquoise_Water", (0.10, 0.48, 0.52), roughness_val=0.06, metallic=0.1, emission_color=(0.05, 0.28, 0.32), emission_strength=0.35)
    mats["glass"] = make_pbr_material("Architectural_Glass", (0.72, 0.84, 0.92), roughness_val=0.05, metallic=0.1, alpha=0.28)
    mats["warm_glow"] = make_pbr_material("Warm_Lamp_Glow", (1.0, 0.84, 0.55), roughness_val=0.25, emission_color=(1.0, 0.78, 0.42), emission_strength=3.2)
    mats["ember_glow"] = make_pbr_material("Ember_Flame", (1.0, 0.42, 0.08), roughness_val=0.3, emission_color=(1.0, 0.36, 0.05), emission_strength=4.5)
    mats["stained_glass"] = make_pbr_material("Stained_Jewel_Glass", (0.85, 0.45, 0.22), roughness_val=0.15, emission_color=(0.95, 0.58, 0.25), emission_strength=1.8)
    mats["sky_glow"] = make_pbr_material("Skylight_Daylight", (0.92, 0.95, 1.0), roughness_val=0.2, emission_color=(0.88, 0.93, 1.0), emission_strength=2.2)
    mats["city_window"] = make_pbr_material("Twilight_Skyline_Glass", (0.10, 0.16, 0.30), roughness_val=0.08, emission_color=(0.14, 0.22, 0.42), emission_strength=0.9)
    mats["crystal_cyan"] = make_pbr_material("Glowing_Crystal", (0.25, 0.85, 0.95), roughness_val=0.1, emission_color=(0.20, 0.78, 0.95), emission_strength=2.4)

    # Book cover palette
    book_colors = [
        ("Book_Crimson", (0.48, 0.10, 0.11)),
        ("Book_Navy", (0.10, 0.17, 0.36)),
        ("Book_Forest", (0.11, 0.28, 0.17)),
        ("Book_Ochre", (0.58, 0.39, 0.13)),
        ("Book_Plum", (0.30, 0.12, 0.28)),
        ("Book_Umber", (0.32, 0.20, 0.12)),
    ]
    mats["books"] = [make_pbr_material(nm, col, roughness_val=0.55) for nm, col in book_colors]
    return mats


def reset_scene():
    """Clear all objects from current Blender scene."""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for mesh in list(bpy.data.meshes):
        if mesh.users == 0:
            bpy.data.meshes.remove(mesh)


def _apply_uv_box(obj, cube_size=2.0):
    """Apply transforms and cube-project UVs so tiled PBR maps have uniform world scale."""
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.verify()
    scale = 1.0 / max(cube_size, 0.05)
    for face in bm.faces:
        n = face.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for loop in face.loops:
            co = loop.vert.co
            if az >= ax and az >= ay:
                u, v = co.x * scale, co.y * scale
            elif ax >= ay and ax >= az:
                u, v = co.y * scale, co.z * scale
            else:
                u, v = co.x * scale, co.z * scale
            loop[uv_layer].uv = (u, v)
    bm.to_mesh(obj.data)
    bm.free()
    obj.select_set(False)


def add_box(name, size, loc, mat, bevel=0.015, rot=(0, 0, 0), uv_size=2.0, parent=None):
    """Create a beveled box with world-scaled UVs."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[1], size[2])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    _apply_uv_box(obj, cube_size=uv_size)
    if parent:
        obj.parent = parent
    return obj


def add_cyl(name, radius, depth, loc, mat, vertices=24, rot=(0, 0, 0), bevel=0.008, uv_size=1.5, parent=None):
    """Create a smooth-shaded cylinder with optional bevel."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    _apply_uv_box(obj, cube_size=uv_size)
    if parent:
        obj.parent = parent
    return obj


def add_sphere(name, radius, loc, mat, segments=24, ring_count=16, scale=(1, 1, 1), parent=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=ring_count, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    _apply_uv_box(obj, cube_size=1.5)
    if parent:
        obj.parent = parent
    return obj


def add_torus(name, major_r, minor_r, loc, mat, rot=(0, 0, 0), segs=28, parent=None):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major_r, minor_radius=minor_r,
        major_segments=segs, minor_segments=12,
        location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    if parent:
        obj.parent = parent
    return obj


def add_cone(name, r1, r2, depth, loc, mat, vertices=20, rot=(0, 0, 0), parent=None):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=r1, radius2=r2, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    for poly in obj.data.polygons:
        poly.use_smooth = True
    obj.data.materials.append(mat)
    _apply_uv_box(obj, cube_size=1.5)
    if parent:
        obj.parent = parent
    return obj


def add_column(name, x, y, z_base, height, radius, mat_shaft, mat_cap=None):
    """Build a classical column with plinth, torus molding, shaft, and capital."""
    mat_cap = mat_cap or mat_shaft
    add_box(f"{name}_plinth", (radius * 2.5, radius * 2.5, 0.18), (x, y, z_base + 0.09), mat_cap, bevel=0.015)
    add_torus(f"{name}_base_torus", radius * 1.12, radius * 0.18, (x, y, z_base + 0.22), mat_cap)
    shaft_h = height - 0.56
    add_cyl(f"{name}_shaft", radius, shaft_h, (x, y, z_base + 0.24 + shaft_h * 0.5), mat_shaft, vertices=20, bevel=0.0)
    add_torus(f"{name}_neck", radius * 1.08, radius * 0.14, (x, y, z_base + height - 0.30), mat_cap)
    add_cone(f"{name}_echinus", radius * 1.0, radius * 1.35, 0.16, (x, y, z_base + height - 0.20), mat_cap, vertices=20)
    add_box(f"{name}_abacus", (radius * 2.7, radius * 2.7, 0.12), (x, y, z_base + height - 0.06), mat_cap, bevel=0.012)


def add_bookcase(name, loc, rot_z, width, height, mats, seed=1):
    """Build a recessed mahogany bookcase populated with varied colorful books."""
    rng = np.random.default_rng(seed)
    root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(root)
    root.location = loc
    root.rotation_euler = (0, 0, rot_z)

    depth = 0.42
    # Back panel & frame
    add_box(f"{name}_back", (width, 0.05, height), (0, -depth * 0.45, height * 0.5), mats["mahogany"], parent=root)
    add_box(f"{name}_sideL", (0.08, depth, height), (-width * 0.5 + 0.04, 0, height * 0.5), mats["mahogany"], parent=root)
    add_box(f"{name}_sideR", (0.08, depth, height), (width * 0.5 - 0.04, 0, height * 0.5), mats["mahogany"], parent=root)
    add_box(f"{name}_crown", (width + 0.14, depth + 0.10, 0.14), (0, 0.03, height + 0.07), mats["mahogany"], parent=root)

    n_shelves = 5
    shelf_Step = (height - 0.2) / n_shelves
    book_mats = mats["books"]
    for s in range(n_shelves):
        sz = 0.12 + s * shelf_Step
        add_box(f"{name}_shelf_{s}", (width - 0.12, depth - 0.04, 0.045), (0, 0, sz), mats["mahogany"], parent=root)
        # Populate books as a single merged mesh per shelf for fast export!
        bm = bmesh.new()
        bx = -width * 0.5 + 0.14
        max_x = width * 0.5 - 0.14
        b_idx = 0
        # Add 6 clusters by material or assign per-shelf varied blocks
        while bx < max_x - 0.06:
            bw = float(rng.uniform(0.038, 0.075))
            bh = float(rng.uniform(shelf_Step * 0.62, shelf_Step * 0.84))
            bd = float(rng.uniform(0.22, 0.29))
            if rng.random() < 0.10:
                bx += float(rng.uniform(0.06, 0.14))
                continue
            mat_choice = book_mats[(s * 3 + b_idx) % len(book_mats)]
            add_box(
                f"{name}_bk_{s}_{b_idx}",
                (bw, bd, bh),
                (bx + bw * 0.5, 0.03, sz + 0.025 + bh * 0.5),
                mat_choice,
                bevel=0.004,
                parent=root,
            )
            bx += bw + 0.005
            b_idx += 1
        bm.free()
    return root


def bl_to_three(pt):
    """Convert Blender Z-up (x, y, z) to glTF/Three.js Y-up (x, z, -y)."""
    return [round(float(pt[0]), 3), round(float(pt[2]), 3), round(float(-pt[1]), 3)]


def add_locus_marker(index, locus_id, title, anchor_bl, cam_bl, look_bl, mats):
    """Add subtle physical brass floor medallion + glTF Empty anchor in Blender."""
    # Subtle brass floor number plate / ring near base
    add_cyl(
        f"Medallion_{index:02d}",
        0.22,
        0.018,
        (anchor_bl[0], anchor_bl[1], 0.012),
        mats["brass"],
        vertices=24,
        bevel=0.003,
    )
    emp = bpy.data.objects.new(f"LOCUS_{index:02d}_{locus_id}", None)
    emp.empty_display_size = 0.25
    emp.location = anchor_bl
    bpy.context.collection.objects.link(emp)

    cam_emp = bpy.data.objects.new(f"CAM_{index:02d}_{locus_id}", None)
    cam_emp.empty_display_size = 0.25
    cam_emp.location = cam_bl
    bpy.context.collection.objects.link(cam_emp)

    return {
        "index": index,
        "id": locus_id,
        "title": title,
        "position": bl_to_three(anchor_bl),
        "cameraPos": bl_to_three(cam_bl),
        "lookAt": bl_to_three(look_bl),
    }


def join_meshes_by_material():
    """Merge every static mesh that shares a material into one object.

    The palaces are built from ~1,500 small primitives (each book is its own
    box). Shipping them separately costs one WebGL draw call per object, so we
    collapse them into roughly one mesh per material (~40 draw calls total).
    """
    groups = {}
    for obj in list(bpy.context.scene.objects):
        if obj.type != 'MESH' or not obj.data.materials:
            continue
        mat = obj.data.materials[0]
        groups.setdefault(mat.name if mat else "_none", []).append(obj)

    before = sum(len(v) for v in groups.values())
    for name, objs in groups.items():
        if len(objs) < 2:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs:
            o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        objs[0].name = f"Merged_{name}"
    bpy.ops.object.select_all(action='DESELECT')
    print(f"Joined {before} mesh objects into {len(groups)} material batches")


def export_glb(filepath):
    """Export current scene to a Draco-compressed, draw-call-batched .glb."""
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    join_meshes_by_material()
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )
    size_mb = os.path.getsize(filepath) / (1024 * 1024)
    print(f"Exported {filepath} ({size_mb:.2f} MB)")
