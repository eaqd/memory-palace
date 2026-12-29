"""
Headless Blender 5.2 Architectural Memory Palace Builder
Generates 3 realistic PBR .glb scenes + palaces_manifest.json:
  1. library.glb   - The Athenaeum Grand Library (12 ordered loci)
  2. courtyard.glb - Villa Simonides Roman Peristyle Courtyard (12 ordered loci)
  3. penthouse.glb - Skyline Architectural Penthouse (12 ordered loci)
"""
import os
import sys
import json
import math
import bpy

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from pbr_materials import (
    build_material_library,
    reset_scene,
    add_box,
    add_cyl,
    add_sphere,
    add_torus,
    add_cone,
    add_column,
    add_bookcase,
    add_locus_marker,
    export_glb,
    bl_to_three,
)

OUT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "assets", "models"))
MANIFEST_PATH = os.path.abspath(os.path.join(SCRIPT_DIR, "..", "assets", "palaces_manifest.json"))

# Models are served from the Supabase Storage CDN. Bump MODEL_VERSION whenever the
# geometry changes so browsers and the CDN never serve a stale cached copy.
MODEL_VERSION = "v2"
MODEL_BASE_URL = "https://fnmqnwarwggcmxdxodku.supabase.co/storage/v1/object/public/palace-models"


def model_url(palace_id):
    return f"{MODEL_BASE_URL}/{palace_id}.{MODEL_VERSION}.glb"


# ==============================================================================
# PALACE 1: THE ATHENAEUM GRAND LIBRARY
# ==============================================================================
def build_library(mats):
    reset_scene()
    W, D, H = 17.0, 13.0, 6.8
    hw, hd = W * 0.5, D * 0.5

    # Floor & Persian Grand Rug
    add_box("Floor_Oak", (W + 0.6, D + 0.6, 0.2), (0, 0, -0.1), mats["oak_floor"], bevel=0.0, uv_size=2.2)
    add_box("Grand_Rug", (9.6, 6.8, 0.025), (0, 0.2, 0.013), mats["rug"], bevel=0.008, uv_size=6.8)

    # Perimeter Plaster Walls + Mahogany Wainscoting
    wall_t = 0.35
    add_box("Wall_North", (W + 0.6, wall_t, H), (0, hd + wall_t * 0.5, H * 0.5), mats["plaster"], bevel=0.0, uv_size=3.0)
    add_box("Wall_South", (W + 0.6, wall_t, H), (0, -hd - wall_t * 0.5, H * 0.5), mats["plaster"], bevel=0.0, uv_size=3.0)
    add_box("Wall_West", (wall_t, D, H), (-hw - wall_t * 0.5, 0, H * 0.5), mats["plaster"], bevel=0.0, uv_size=3.0)
    add_box("Wall_East", (wall_t, D, H), (hw + wall_t * 0.5, 0, H * 0.5), mats["plaster"], bevel=0.0, uv_size=3.0)

    # Wainscot lower paneling
    add_box("Wainscot_N", (W, 0.08, 1.3), (0, hd - 0.04, 0.65), mats["mahogany"], uv_size=2.0)
    add_box("Wainscot_S", (W, 0.08, 1.3), (0, -hd + 0.04, 0.65), mats["mahogany"], uv_size=2.0)
    add_box("Wainscot_W", (0.08, D, 1.3), (-hw + 0.04, 0, 0.65), mats["mahogany"], uv_size=2.0)
    add_box("Wainscot_E", (0.08, D, 1.3), (hw - 0.04, 0, 0.65), mats["mahogany"], uv_size=2.0)

    # Coffered Ceiling + Skylight Lantern
    add_box("Ceiling_Slab", (W + 0.6, D + 0.6, 0.25), (0, 0, H + 0.12), mats["plaster"], bevel=0.0, uv_size=3.0)
    for bx in (-6.0, -2.0, 2.0, 6.0):
        add_box(f"Ceiling_Beam_X_{bx}", (0.28, D, 0.32), (bx, 0, H - 0.14), mats["mahogany"])
    for by in (-4.2, 0.0, 4.2):
        add_box(f"Ceiling_Beam_Y_{by}", (W, 0.28, 0.32), (0, by, H - 0.14), mats["mahogany"])
    add_box("Skylight_Frame", (4.2, 4.2, 0.22), (0, 0, H - 0.05), mats["brass"])
    add_box("Skylight_Glass", (3.8, 3.8, 0.08), (0, 0, H - 0.02), mats["sky_glow"])

    # Two Warm Brass Chandeliers
    for cx in (-4.2, 4.2):
        add_cyl(f"Chand_Rod_{cx}", 0.03, 1.5, (cx, 0, H - 0.75), mats["brass"])
        add_torus(f"Chand_Ring_{cx}", 0.75, 0.04, (cx, 0, H - 1.5), mats["brass"])
        for a in range(6):
            ang = a * math.pi / 3.0
            lx, ly = cx + math.cos(ang) * 0.75, math.sin(ang) * 0.75
            add_sphere(f"Chand_Bulb_{cx}_{a}", 0.09, (lx, ly, H - 1.40), mats["warm_glow"], segments=14, ring_count=10)

    # Grand Arched South Entrance Doors
    add_box("South_Door_Frame", (2.6, 0.22, 3.6), (0, -hd + 0.08, 1.8), mats["mahogany"])
    add_box("South_Door_L", (1.05, 0.12, 3.3), (-0.56, -hd + 0.12, 1.65), mats["walnut"])
    add_box("South_Door_R", (1.05, 0.12, 3.3), (0.56, -hd + 0.12, 1.65), mats["walnut"])
    add_torus("Door_Handle_L", 0.09, 0.018, (-0.18, -hd + 0.20, 1.45), mats["brass"], rot=(math.pi * 0.5, 0, 0))
    add_torus("Door_Handle_R", 0.09, 0.018, (0.18, -hd + 0.20, 1.45), mats["brass"], rot=(math.pi * 0.5, 0, 0))

    # Classical Marble Columns Framing the Hall
    for cx in (-5.6, 5.6):
        for cy in (-4.2, 4.2):
            add_column(f"Lib_Col_{cx}_{cy}", cx, cy, 0.0, H - 0.28, 0.28, mats["marble_white"], mats["brass"])

    # Bookcases lining walls
    add_bookcase("BC_South_W", (-5.0, -hd + 0.25, 0), 0.0, 3.2, 3.8, mats, seed=101)
    add_bookcase("BC_South_E", (5.0, -hd + 0.25, 0), 0.0, 3.2, 3.8, mats, seed=102)
    add_bookcase("BC_North_E", (3.6, hd - 0.25, 0), math.pi, 3.0, 4.2, mats, seed=103)
    add_bookcase("BC_West_N", (-hw + 0.25, 4.4, 0), -math.pi * 0.5, 2.6, 3.8, mats, seed=104)
    add_bookcase("BC_East_S", (hw - 0.25, -3.6, 0), math.pi * 0.5, 2.8, 3.8, mats, seed=105)

    loci = []

    # LOCUS 1: Brass Astrolabe & Welcome Pedestal
    p1 = (-2.2, -5.0, 0)
    add_cyl("L1_Pedestal", 0.30, 1.05, (p1[0], p1[1], 0.525), mats["marble_white"])
    add_box("L1_Cap", (0.72, 0.72, 0.08), (p1[0], p1[1], 1.08), mats["brass"])
    add_torus("L1_Ring1", 0.34, 0.025, (p1[0], p1[1], 1.50), mats["brass"], rot=(math.pi * 0.5, 0.3, 0.2))
    add_torus("L1_Ring2", 0.27, 0.020, (p1[0], p1[1], 1.50), mats["brass"], rot=(0.4, math.pi * 0.5, -0.3))
    add_sphere("L1_Core", 0.10, (p1[0], p1[1], 1.50), mats["crystal_cyan"])
    loci.append({
        **add_locus_marker(1, "brass_astrolabe", "Brass Astrolabe Pedestal", (p1[0], p1[1], 1.45), (-0.8, -3.0, 1.65), (p1[0], p1[1], 1.35), mats),
        "zone": "South Threshold",
        "sensoryCue": "Cold polished marble & spinning concentric brass rings humming faintly",
    })

    # LOCUS 2: Pendulum Grandfather Clock
    p2 = (-7.6, -4.6, 0)
    add_box("L2_ClockBase", (0.78, 0.52, 0.55), (p2[0], p2[1], 0.275), mats["mahogany"])
    add_box("L2_ClockTrunk", (0.56, 0.42, 1.35), (p2[0], p2[1], 1.22), mats["mahogany"])
    add_box("L2_ClockGlass", (0.36, 0.04, 1.10), (p2[0] + 0.20, p2[1], 1.22), mats["glass"])
    add_cyl("L2_PendulumRod", 0.015, 0.85, (p2[0] + 0.10, p2[1], 1.30), mats["brass"])
    add_cyl("L2_PendulumBob", 0.11, 0.04, (p2[0] + 0.12, p2[1], 0.88), mats["brass"], rot=(0, math.pi * 0.5, 0))
    add_box("L2_ClockHood", (0.72, 0.50, 0.68), (p2[0], p2[1], 2.22), mats["mahogany"])
    add_cyl("L2_ClockFace", 0.24, 0.05, (p2[0] + 0.35, p2[1], 2.22), mats["parchment"], rot=(0, math.pi * 0.5, 0))
    loci.append({
        **add_locus_marker(2, "grandfather_clock", "Pendulum Grandfather Clock", (p2[0] + 0.35, p2[1], 1.60), (-5.2, -3.8, 1.65), (p2[0], p2[1], 1.60), mats),
        "zone": "South-West Alcove",
        "sensoryCue": "Deep resonant tick-tock & swinging golden brass pendulum",
    })

    # LOCUS 3: Navigator's Terrestrial Globe
    p3 = (-6.8, -1.5, 0)
    add_cyl("L3_StandBase", 0.45, 0.08, (p3[0], p3[1], 0.04), mats["mahogany"])
    add_cyl("L3_Post", 0.09, 0.78, (p3[0], p3[1], 0.45), mats["mahogany"])
    add_torus("L3_HorizonRing", 0.52, 0.045, (p3[0], p3[1], 1.05), mats["mahogany"])
    add_torus("L3_Meridian", 0.46, 0.025, (p3[0], p3[1], 1.12), mats["brass"], rot=(math.pi * 0.42, 0, 0.4))
    globe_mat = mats["books"][1]  # rich ocean navy
    add_sphere("L3_GlobeSphere", 0.40, (p3[0], p3[1], 1.12), globe_mat)
    loci.append({
        **add_locus_marker(3, "terrestrial_globe", "Navigator's Terrestrial Globe", (p3[0], p3[1], 1.15), (-4.4, -1.4, 1.62), (p3[0], p3[1], 1.10), mats),
        "zone": "West Cartography Bay",
        "sensoryCue": "Spinning lacquered ocean sphere tilted in a heavy brass meridian",
    })

    # LOCUS 4: Carved Stone Fireplace & Classical Marble Bust
    p4 = (-7.9, 1.6, 0)
    add_box("L4_HearthSlab", (1.3, 2.6, 0.10), (p4[0] + 0.3, p4[1], 0.05), mats["travertine"])
    add_box("L4_PillarL", (0.65, 0.42, 1.65), (p4[0], p4[1] - 0.95, 0.85), mats["travertine"])
    add_box("L4_PillarR", (0.65, 0.42, 1.65), (p4[0], p4[1] + 0.95, 0.85), mats["travertine"])
    add_box("L4_Mantel", (0.82, 2.65, 0.22), (p4[0] + 0.05, p4[1], 1.76), mats["travertine"])
    add_box("L4_FireboxBack", (0.25, 1.55, 1.45), (p4[0] - 0.2, p4[1], 0.80), mats["marble_black"])
    add_sphere("L4_Embers", 0.28, (p4[0] + 0.05, p4[1], 0.22), mats["ember_glow"], scale=(0.7, 1.6, 0.55))
    # Marble Bust on Mantel
    add_cyl("L4_BustSocle", 0.14, 0.16, (p4[0] + 0.1, p4[1], 1.95), mats["marble_white"])
    add_sphere("L4_BustShoulders", 0.22, (p4[0] + 0.1, p4[1], 2.15), mats["marble_white"], scale=(0.7, 1.2, 0.65))
    add_sphere("L4_BustHead", 0.15, (p4[0] + 0.12, p4[1], 2.42), mats["marble_white"], scale=(0.9, 0.85, 1.15))
    # Framed Painting above Mantel
    add_box("L4_Frame", (0.08, 1.65, 1.15), (-hw + 0.10, p4[1], 3.35), mats["brass"])
    add_box("L4_Canvas", (0.09, 1.45, 0.95), (-hw + 0.12, p4[1], 3.35), mats["pompeii_red"])
    loci.append({
        **add_locus_marker(4, "stone_fireplace", "Stone Hearth & Marble Bust", (p4[0] + 0.4, p4[1], 1.40), (-4.8, 1.6, 1.65), (p4[0], p4[1], 1.45), mats),
        "zone": "West Hearth",
        "sensoryCue": "Crackling orange embers radiating heat beneath a stern white marble bust",
    })

    # LOCUS 5: Emerald Velvet Wingchair & Tiffany Lamp
    p5 = (-6.4, 4.6, 0)
    add_box("L5_Seat", (0.85, 0.85, 0.42), (p5[0], p5[1], 0.32), mats["emerald_velvet"], rot=(0, 0, -0.6))
    add_box("L5_Back", (0.22, 0.85, 1.05), (p5[0] - 0.30, p5[1] + 0.20, 0.85), mats["emerald_velvet"], rot=(0, 0, -0.6))
    add_cyl("L5_LampBase", 0.20, 0.05, (p5[0] + 0.85, p5[1] + 0.35, 0.025), mats["brass"])
    add_cyl("L5_LampStem", 0.03, 1.55, (p5[0] + 0.85, p5[1] + 0.35, 0.80), mats["brass"])
    add_cone("L5_TiffanyShade", 0.36, 0.08, 0.28, (p5[0] + 0.85, p5[1] + 0.35, 1.62), mats["warm_glow"])
    loci.append({
        **add_locus_marker(5, "emerald_wingchair", "Emerald Wingchair & Amber Lamp", (p5[0] + 0.25, p5[1], 1.05), (-4.2, 3.1, 1.62), (p5[0] + 0.2, p5[1] + 0.1, 1.05), mats),
        "zone": "North-West Reading Nook",
        "sensoryCue": "Plush emerald velvet upholstery bathed in warm amber stained-glass light",
    })

    # LOCUS 6: Naturalist's Crystal Curio Vitrine
    p6 = (-3.1, 5.8, 0)
    add_box("L6_Base", (1.6, 0.62, 0.75), (p6[0], p6[1], 0.375), mats["mahogany"])
    add_box("L6_TopCrown", (1.68, 0.68, 0.14), (p6[0], p6[1], 2.28), mats["mahogany"])
    add_box("L6_GlassCase", (1.50, 0.54, 1.45), (p6[0], p6[1], 1.48), mats["glass"])
    add_cone("L6_Crystal1", 0.13, 0.0, 0.42, (p6[0] - 0.35, p6[1], 1.05), mats["crystal_cyan"], vertices=6, rot=(0.15, 0.1, 0))
    add_cone("L6_Crystal2", 0.10, 0.0, 0.34, (p6[0] - 0.20, p6[1], 1.02), mats["crystal_cyan"], vertices=6, rot=(-0.2, 0.15, 0))
    add_torus("L6_Ammonite", 0.16, 0.06, (p6[0] + 0.32, p6[1], 1.05), mats["travertine"], rot=(math.pi * 0.5, 0, 0))
    loci.append({
        **add_locus_marker(6, "curio_vitrine", "Naturalist's Crystal Vitrine", (p6[0], p6[1] - 0.3, 1.35), (-3.0, 3.3, 1.65), (p6[0], p6[1], 1.35), mats),
        "zone": "North Specimen Gallery",
        "sensoryCue": "Electric cyan quartz crystals glowing behind polished museum glass",
    })

    # LOCUS 7: Illuminated Gospel Lectern
    p7 = (0.0, 5.2, 0)
    add_box("L7_Dais", (1.5, 1.3, 0.16), (p7[0], p7[1], 0.08), mats["marble_white"])
    add_cyl("L7_Pillar", 0.11, 1.05, (p7[0], p7[1], 0.68), mats["mahogany"])
    add_box("L7_DeskSlope", (0.85, 0.62, 0.06), (p7[0], p7[1], 1.24), mats["mahogany"], rot=(0.45, 0, 0))
    add_box("L7_OpenCodexL", (0.34, 0.46, 0.04), (p7[0] - 0.18, p7[1] - 0.02, 1.30), mats["parchment"], rot=(0.45, -0.08, 0))
    add_box("L7_OpenCodexR", (0.34, 0.46, 0.04), (p7[0] + 0.18, p7[1] - 0.02, 1.30), mats["parchment"], rot=(0.45, 0.08, 0))
    for sx in (-0.62, 0.62):
        add_cyl(f"L7_Candle_{sx}", 0.035, 0.32, (p7[0] + sx, p7[1], 1.25), mats["parchment"])
        add_sphere(f"L7_Flame_{sx}", 0.055, (p7[0] + sx, p7[1], 1.45), mats["warm_glow"], scale=(0.7, 0.7, 1.4))
    loci.append({
        **add_locus_marker(7, "illuminated_lectern", "Illuminated Codex Lectern", (p7[0], p7[1] - 0.25, 1.35), (0.0, 2.8, 1.68), (p7[0], p7[1], 1.25), mats),
        "zone": "North Sanctuary Apse",
        "sensoryCue": "Crisp vellum parchment & beeswax candles flanking a gilded open manuscript",
    })

    # LOCUS 8: Rolling Library Ladder & Chained Folio
    p8 = (3.6, 5.4, 0)
    add_cyl("L8_Rail", 0.025, 3.0, (p8[0], 5.95, 3.45), mats["brass"], rot=(0, math.pi * 0.5, 0))
    add_box("L8_SideL", (0.06, 0.09, 3.55), (p8[0] - 0.26, 5.52, 1.72), mats["walnut"], rot=(0.24, 0, 0))
    add_box("L8_SideR", (0.06, 0.09, 3.55), (p8[0] + 0.26, 5.52, 1.72), mats["walnut"], rot=(0.24, 0, 0))
    for r in range(8):
        rz = 0.35 + r * 0.40
        ry = 5.10 + r * 0.098
        add_box(f"L8_Rung_{r}", (0.50, 0.07, 0.04), (p8[0], ry, rz), mats["walnut"])
    loci.append({
        **add_locus_marker(8, "library_ladder", "Rolling Brass Library Ladder", (p8[0], 5.1, 1.65), (3.4, 3.0, 1.70), (p8[0], 5.6, 1.85), mats),
        "zone": "North-East Stacks",
        "sensoryCue": "Rattling brass rollers & steep walnut rungs reaching high rare folios",
    })

    # LOCUS 9: Alchemist's Partners Desk & Balance Scale
    p9 = (6.3, 4.1, 0)
    add_box("L9_PedL", (0.62, 0.85, 0.74), (p9[0] - 0.58, p9[1], 0.37), mats["mahogany"])
    add_box("L9_PedR", (0.62, 0.85, 0.74), (p9[0] + 0.58, p9[1], 0.37), mats["mahogany"])
    add_box("L9_Top", (1.92, 0.98, 0.08), (p9[0], p9[1], 0.78), mats["mahogany"])
    add_box("L9_Blotter", (0.95, 0.60, 0.015), (p9[0], p9[1], 0.83), mats["emerald_velvet"])
    # Brass Balance Scale
    add_cyl("L9_ScalePost", 0.025, 0.42, (p9[0] - 0.35, p9[1], 1.03), mats["brass"])
    add_cyl("L9_ScaleBeam", 0.015, 0.46, (p9[0] - 0.35, p9[1], 1.22), mats["brass"], rot=(0, math.pi * 0.5, 0))
    add_cyl("L9_ScalePanL", 0.10, 0.02, (p9[0] - 0.56, p9[1], 1.02), mats["brass"])
    add_cyl("L9_ScalePanR", 0.10, 0.02, (p9[0] - 0.14, p9[1], 1.02), mats["brass"])
    # Banker's Lamp
    add_cyl("L9_BankerStem", 0.02, 0.34, (p9[0] + 0.52, p9[1] + 0.15, 0.98), mats["brass"])
    add_box("L9_BankerShade", (0.28, 0.16, 0.12), (p9[0] + 0.52, p9[1] + 0.15, 1.16), mats["warm_glow"])
    loci.append({
        **add_locus_marker(9, "alchemist_desk", "Alchemist's Desk & Brass Scale", (p9[0], p9[1] - 0.3, 1.05), (4.2, 2.5, 1.65), (p9[0], p9[1], 0.95), mats),
        "zone": "North-East Study",
        "sensoryCue": "Delicate twin brass balance pans tipping beside a glowing banker's lamp",
    })

    # LOCUS 10: Arched Stained-Glass Bay Bench
    p10 = (7.9, 0.6, 0)
    add_box("L10_BenchBase", (0.75, 2.3, 0.46), (p10[0], p10[1], 0.23), mats["mahogany"])
    add_box("L10_Cushion", (0.68, 2.18, 0.10), (p10[0], p10[1], 0.50), mats["cognac_leather"])
    add_box("L10_WindowFrame", (0.14, 2.2, 3.3), (hw - 0.04, p10[1], 2.55), mats["mahogany"])
    add_box("L10_StainedPane", (0.08, 1.95, 3.0), (hw + 0.02, p10[1], 2.55), mats["stained_glass"])
    for my in (-0.65, 0.0, 0.65):
        add_box(f"L10_Mullion_{my}", (0.16, 0.06, 3.05), (hw - 0.04, p10[1] + my, 2.55), mats["mahogany"])
    loci.append({
        **add_locus_marker(10, "stained_glass_bay", "Stained-Glass Window Seat", (p10[0] - 0.25, p10[1], 1.25), (5.0, 0.6, 1.65), (p10[0], p10[1], 1.75), mats),
        "zone": "East Lancet Bay",
        "sensoryCue": "Warm jewel-toned amber sunbeams streaming onto cognac leather cushions",
    })

    # LOCUS 11: Obsidian & Ivory Chess Table
    p11 = (6.1, -3.8, 0)
    add_cyl("L11_Base", 0.36, 0.08, (p11[0], p11[1], 0.04), mats["mahogany"])
    add_cyl("L11_Ped", 0.11, 0.72, (p11[0], p11[1], 0.40), mats["mahogany"])
    add_cyl("L11_TableTop", 0.62, 0.07, (p11[0], p11[1], 0.78), mats["marble_black"], vertices=8)
    add_box("L11_Board", (0.64, 0.64, 0.025), (p11[0], p11[1], 0.825), mats["marble_white"])
    for px, py, mat_p in [(-0.18, -0.18, mats["brass"]), (-0.06, -0.18, mats["brass"]), (0.12, -0.12, mats["brass"]),
                          (0.18, 0.18, mats["marble_black"]), (0.06, 0.18, mats["marble_black"]), (-0.12, 0.14, mats["marble_black"])]:
        add_cone(f"L11_Piece_{px}_{py}", 0.032, 0.012, 0.11, (p11[0] + px, p11[1] + py, 0.89), mat_p)
    loci.append({
        **add_locus_marker(11, "obsidian_chess", "Obsidian & Gold Chess Table", (p11[0], p11[1], 0.95), (4.0, -2.7, 1.58), (p11[0], p11[1], 0.85), mats),
        "zone": "South-East Strategy Corner",
        "sensoryCue": "Heavy gold and black marble kings clacking on an octagonal chessboard",
    })

    # LOCUS 12: Central Celestial Orrery
    p12 = (0.0, 0.2, 0)
    add_cyl("L12_Step1", 1.35, 0.14, (p12[0], p12[1], 0.07), mats["marble_white"], vertices=8)
    add_cyl("L12_Step2", 0.95, 0.16, (p12[0], p12[1], 0.22), mats["marble_black"], vertices=8)
    add_cyl("L12_Pillar", 0.34, 0.85, (p12[0], p12[1], 0.72), mats["marble_white"], vertices=16)
    add_torus("L12_Orbit1", 0.82, 0.022, (p12[0], p12[1], 1.28), mats["brass"], rot=(0.15, 0.1, 0))
    add_torus("L12_Orbit2", 0.56, 0.020, (p12[0], p12[1], 1.34), mats["brass"], rot=(-0.2, 0.18, 0))
    add_sphere("L12_Sun", 0.20, (p12[0], p12[1], 1.36), mats["warm_glow"])
    add_sphere("L12_Planet1", 0.075, (p12[0] + 0.80, p12[1], 1.38), mats["crystal_cyan"])
    add_sphere("L12_Planet2", 0.055, (p12[0] - 0.38, p12[1] + 0.40, 1.30), mats["brass"])
    loci.append({
        **add_locus_marker(12, "celestial_orrery", "Central Celestial Orrery", (p12[0], p12[1], 1.40), (0.0, -2.7, 1.72), (p12[0], p12[1], 1.25), mats),
        "zone": "Central Rotunda",
        "sensoryCue": "Radiant golden sun & orbiting planets rotating under the central skylight",
    })

    glb_path = os.path.join(OUT_DIR, "library.glb")
    export_glb(glb_path)
    return {
        "id": "library",
        "name": "The Athenaeum Library",
        "subtitle": "Classical Vaulted Scholar's Hall",
        "era": "19th-Century Neoclassical",
        "glb": model_url("library"),
        "bounds": {"minX": -8.1, "maxX": 8.1, "minZ": -6.1, "maxZ": 6.1},
        "spawn": {"pos": [0.0, 1.65, 4.8], "lookAt": [0.0, 1.5, 0.0]},
        "lighting": {
            "ambientColor": "#ffe9c8",
            "ambientIntensity": 0.72,
            "sunColor": "#fff1d6",
            "sunIntensity": 2.4,
            "sunPos": [6.0, 11.0, 4.0],
            "skyTop": "#1d2436",
            "skyBottom": "#3b2c22",
            "fogColor": "#1c1613",
            "fogDensity": 0.014,
            "pointLights": [
                {"pos": [-4.2, 5.1, 0.0], "color": "#ffbe6b", "intensity": 16.0, "distance": 14.0},
                {"pos": [4.2, 5.1, 0.0], "color": "#ffbe6b", "intensity": 16.0, "distance": 14.0},
                {"pos": [-7.3, 0.8, -1.6], "color": "#ff6a22", "intensity": 10.0, "distance": 7.0},
                {"pos": [0.0, 1.8, -0.2], "color": "#ffd27d", "intensity": 12.0, "distance": 9.0},
            ],
        },
        "loci": loci,
    }


# ==============================================================================
# PALACE 2: VILLA SIMONIDES ROMAN PERISTYLE COURTYARD
# ==============================================================================
def build_courtyard(mats):
    reset_scene()
    W, D, H = 19.0, 15.0, 4.5
    hw, hd = W * 0.5, D * 0.5

    # Colonnade Travertine Floor & Sunken Atrium Garden Bed
    add_box("Portico_Floor", (W + 0.6, D + 0.6, 0.25), (0, 0, -0.125), mats["travertine"], bevel=0.0, uv_size=2.4)
    add_box("Atrium_Step", (11.2, 7.6, 0.08), (0, 0, 0.04), mats["marble_white"], bevel=0.01, uv_size=2.5)

    # Outer Ashlar Travertine Walls
    wt = 0.40
    add_box("Roman_Wall_N", (W + 0.6, wt, H), (0, hd + wt * 0.5, H * 0.5), mats["travertine"], bevel=0.0, uv_size=2.8)
    add_box("Roman_Wall_S", (W + 0.6, wt, H), (0, -hd - wt * 0.5, H * 0.5), mats["travertine"], bevel=0.0, uv_size=2.8)
    add_box("Roman_Wall_W", (wt, D, H), (-hw - wt * 0.5, 0, H * 0.5), mats["travertine"], bevel=0.0, uv_size=2.8)
    add_box("Roman_Wall_E", (wt, D, H), (hw + wt * 0.5, 0, H * 0.5), mats["travertine"], bevel=0.0, uv_size=2.8)

    # Peristyle Doric Columns around the open atrium
    col_h = 3.65
    for cx in (-5.6, -1.9, 1.9, 5.6):
        add_column(f"Col_S_{cx}", cx, -3.8, 0.0, col_h, 0.27, mats["marble_white"], mats["travertine"])
        add_column(f"Col_N_{cx}", cx, 3.8, 0.0, col_h, 0.27, mats["marble_white"], mats["travertine"])
    for cy in (-1.3, 1.3):
        add_column(f"Col_W_{cy}", -5.6, cy, 0.0, col_h, 0.27, mats["marble_white"], mats["travertine"])
        add_column(f"Col_E_{cy}", 5.6, cy, 0.0, col_h, 0.27, mats["marble_white"], mats["travertine"])

    # Entablature & Sloped Terracotta Colonnade Roofs (leaving central sky completely open!)
    add_box("Architrave_N", (12.0, 0.55, 0.32), (0, 3.8, col_h + 0.16), mats["travertine"])
    add_box("Architrave_S", (12.0, 0.55, 0.32), (0, -3.8, col_h + 0.16), mats["travertine"])
    add_box("Architrave_W", (0.55, 8.2, 0.32), (-5.6, 0, col_h + 0.16), mats["travertine"])
    add_box("Architrave_E", (0.55, 8.2, 0.32), (5.6, 0, col_h + 0.16), mats["travertine"])

    add_box("Roof_N", (W, 4.1, 0.16), (0, 5.65, 4.22), mats["terracotta"], rot=(0.14, 0, 0), uv_size=2.0)
    add_box("Roof_S", (W, 4.1, 0.16), (0, -5.65, 4.22), mats["terracotta"], rot=(-0.14, 0, 0), uv_size=2.0)
    add_box("Roof_W", (4.2, D, 0.16), (-7.55, 0, 4.22), mats["terracotta"], rot=(0, 0.14, 0), uv_size=2.0)
    add_box("Roof_E", (4.2, D, 0.16), (7.55, 0, 4.22), mats["terracotta"], rot=(0, -0.14, 0), uv_size=2.0)

    loci = []

    # LOCUS 1: Bronze Lion Threshold Portal
    p1 = (-2.0, -7.25, 0)
    add_box("R1_Frame", (2.5, 0.32, 3.4), (p1[0], p1[1], 1.7), mats["marble_white"])
    add_box("R1_Pediment", (2.8, 0.42, 0.35), (p1[0], p1[1] + 0.05, 3.52), mats["travertine"])
    add_box("R1_DoorL", (1.02, 0.14, 3.15), (p1[0] - 0.54, p1[1] + 0.12, 1.58), mats["bronze"])
    add_box("R1_DoorR", (1.02, 0.14, 3.15), (p1[0] + 0.54, p1[1] + 0.12, 1.58), mats["bronze"])
    add_torus("R1_KnockerL", 0.14, 0.025, (p1[0] - 0.32, p1[1] + 0.22, 1.55), mats["brass"], rot=(math.pi * 0.5, 0, 0))
    add_torus("R1_KnockerR", 0.14, 0.025, (p1[0] + 0.32, p1[1] + 0.22, 1.55), mats["brass"], rot=(math.pi * 0.5, 0, 0))
    loci.append({
        **add_locus_marker(1, "bronze_portal", "Bronze Lion Portal", (p1[0], -6.6, 1.55), (-1.8, -4.4, 1.65), (p1[0], p1[1], 1.65), mats),
        "zone": "South Vestibule",
        "sensoryCue": "Heavy sun-warmed bronze doors & ringing brass lion-ring knockers",
    })

    # LOCUS 2: Terracotta Wine Amphora Rack
    p2 = (-8.0, -5.8, 0)
    add_box("R2_Rack", (1.5, 0.75, 0.45), (p2[0], p2[1], 0.225), mats["walnut"])
    for idx, ox in enumerate((-0.45, 0.0, 0.45)):
        add_cone(f"R2_AmpBot_{idx}", 0.05, 0.22, 0.55, (p2[0] + ox, p2[1], 0.52), mats["terracotta"])
        add_sphere(f"R2_AmpBelly_{idx}", 0.23, (p2[0] + ox, p2[1], 0.85), mats["terracotta"], scale=(1, 1, 1.25))
        add_cyl(f"R2_AmpNeck_{idx}", 0.08, 0.30, (p2[0] + ox, p2[1], 1.18), mats["terracotta"])
    loci.append({
        **add_locus_marker(2, "amphora_rack", "Terracotta Wine Amphorae", (p2[0] + 0.3, p2[1] + 0.3, 1.0), (-5.8, -4.6, 1.60), (p2[0], p2[1], 0.85), mats),
        "zone": "South-West Cellar Nook",
        "sensoryCue": "Rough red terracotta jars smelling of spiced Falernian wine & olive oil",
    })

    # LOCUS 3: Hellenistic Sundial Plinth
    p3 = (-4.4, -2.3, 0)
    add_cyl("R3_Base", 0.36, 0.16, (p3[0], p3[1], 0.12), mats["marble_white"])
    add_cyl("R3_Shaft", 0.22, 0.88, (p3[0], p3[1], 0.62), mats["marble_white"])
    add_cyl("R3_DialPlate", 0.34, 0.06, (p3[0], p3[1], 1.10), mats["bronze"], rot=(0.35, 0, 0))
    add_cone("R3_Gnomon", 0.08, 0.0, 0.28, (p3[0], p3[1], 1.24), mats["brass"], vertices=4)
    loci.append({
        **add_locus_marker(3, "sundial_plinth", "Hellenistic Sundial Plinth", (p3[0], p3[1], 1.25), (-2.3, -2.2, 1.62), (p3[0], p3[1], 1.05), mats),
        "zone": "West Sun Edge",
        "sensoryCue": "Sharp bronze gnomon casting a razor shadow across engraved Roman numerals",
    })

    # LOCUS 4: Marble Exedra Bench
    p4 = (-8.2, 1.2, 0)
    add_box("R4_LegL", (0.55, 0.18, 0.46), (p4[0], p4[1] - 0.9, 0.23), mats["marble_white"])
    add_box("R4_LegR", (0.55, 0.18, 0.46), (p4[0], p4[1] + 0.9, 0.23), mats["marble_white"])
    add_box("R4_Seat", (0.68, 2.3, 0.10), (p4[0], p4[1], 0.50), mats["marble_white"])
    add_box("R4_Back", (0.12, 2.3, 0.55), (p4[0] - 0.28, p4[1], 0.80), mats["marble_white"])
    add_cyl("R4_Bolster", 0.10, 0.58, (p4[0] + 0.05, p4[1] - 0.7, 0.62), mats["pompeii_red"], rot=(math.pi * 0.5, 0, 0))
    loci.append({
        **add_locus_marker(4, "exedra_bench", "Carved Marble Exedra Bench", (p4[0] + 0.3, p4[1], 0.85), (-5.9, 1.2, 1.58), (p4[0], p4[1], 0.65), mats),
        "zone": "West Shaded Colonnade",
        "sensoryCue": "Cool white Carrara marble bench with a crimson silk bolster in deep shade",
    })

    # LOCUS 5: Twin Cypress & Laurel Urns
    p5 = (-7.4, 5.5, 0)
    for oy in (-0.65, 0.55):
        add_cone(f"R5_Urn_{oy}", 0.18, 0.34, 0.58, (p5[0] + oy * 0.4, p5[1] + oy * 0.3, 0.29), mats["terracotta"])
        add_cyl(f"R5_Trunk_{oy}", 0.06, 0.6, (p5[0] + oy * 0.4, p5[1] + oy * 0.3, 0.72), mats["walnut"])
        add_cone(f"R5_Cypress_{oy}", 0.42, 0.04, 2.15, (p5[0] + oy * 0.4, p5[1] + oy * 0.3, 1.85), mats["foliage"])
    loci.append({
        **add_locus_marker(5, "cypress_urns", "Twin Mediterranean Cypress Urns", (p5[0] + 0.3, p5[1] - 0.3, 1.55), (-5.2, 4.2, 1.65), (p5[0], p5[1], 1.50), mats),
        "zone": "North-West Garden Corner",
        "sensoryCue": "Fragrant crushed pine & bay laurel needles rustling in breeze",
    })

    # LOCUS 6: Apollonian Marble Statue Niche
    p6 = (-3.4, 7.1, 0)
    add_box("R6_NicheBack", (1.6, 0.16, 3.1), (p6[0], p6[1] + 0.15, 1.55), mats["pompeii_red"])
    add_box("R6_Plinth", (0.85, 0.75, 0.92), (p6[0], p6[1] - 0.15, 0.46), mats["marble_white"])
    add_cyl("R6_Torso", 0.23, 0.85, (p6[0], p6[1] - 0.15, 1.38), mats["marble_white"])
    add_sphere("R6_Chest", 0.28, (p6[0], p6[1] - 0.15, 1.68), mats["marble_white"], scale=(1.15, 0.75, 0.95))
    add_sphere("R6_Head", 0.16, (p6[0], p6[1] - 0.15, 2.08), mats["marble_white"], scale=(0.88, 0.92, 1.15))
    loci.append({
        **add_locus_marker(6, "apollo_statue", "Apollonian Marble Statue Niche", (p6[0], p6[1] - 0.45, 1.65), (-3.3, 4.6, 1.68), (p6[0], p6[1] - 0.15, 1.55), mats),
        "zone": "North Alcove",
        "sensoryCue": "Chiseled white marble philosopher framed against deep Pompeian red plaster",
    })

    # LOCUS 7: Sacred Bronze Fire Brazier
    p7 = (0.0, 5.6, 0)
    for a in range(3):
        ang = a * 2 * math.pi / 3.0
        add_cyl(f"R7_Leg_{a}", 0.035, 1.05, (p7[0] + math.cos(ang) * 0.28, p7[1] + math.sin(ang) * 0.28, 0.50), mats["bronze"], rot=(math.sin(ang) * 0.22, -math.cos(ang) * 0.22, 0))
    add_cone("R7_Bowl", 0.18, 0.52, 0.30, (p7[0], p7[1], 1.02), mats["bronze"])
    add_sphere("R7_Flame", 0.26, (p7[0], p7[1], 1.22), mats["ember_glow"], scale=(1.0, 1.0, 1.35))
    loci.append({
        **add_locus_marker(7, "fire_brazier", "Sacred Bronze Tripod Brazier", (p7[0], p7[1], 1.25), (0.0, 3.2, 1.62), (p7[0], p7[1], 1.10), mats),
        "zone": "North Sanctuary Portico",
        "sensoryCue": "Crackling incense & glowing embers rising from a blackened bronze tripod",
    })

    # LOCUS 8: Compass Rose Floor Mosaic Medallion
    p8 = (3.6, 5.6, 0)
    add_cyl("R8_OuterRing", 1.10, 0.025, (p8[0], p8[1], 0.015), mats["marble_black"], vertices=32)
    add_cyl("R8_MidRing", 0.86, 0.030, (p8[0], p8[1], 0.018), mats["pompeii_red"], vertices=32)
    add_cyl("R8_InnerDisk", 0.58, 0.035, (p8[0], p8[1], 0.020), mats["marble_white"], vertices=32)
    add_cyl("R8_GoldStar", 0.24, 0.040, (p8[0], p8[1], 0.024), mats["brass"], vertices=8)
    loci.append({
        **add_locus_marker(8, "mosaic_medallion", "Roman Mosaic Floor Medallion", (p8[0], p8[1], 0.35), (3.4, 3.2, 1.65), (p8[0], p8[1], 0.10), mats),
        "zone": "North-East Pavement",
        "sensoryCue": "Thousands of tiny tesserae tiles clicking underfoot in a crimson-and-gold star",
    })

    # LOCUS 9: Pompeian Fresco & Papyrus Scroll Armarium
    p9 = (8.8, 3.4, 0)
    add_box("R9_FrescoPanel", (0.08, 2.4, 2.5), (hw - 0.05, p9[1], 1.85), mats["pompeii_red"])
    add_box("R9_ScrollRack", (0.52, 1.45, 1.65), (p9[0] - 0.2, p9[1], 0.825), mats["walnut"])
    for sy in (-0.45, 0.0, 0.45):
        for sz in (0.45, 0.85, 1.25):
            add_cyl(f"R9_Scroll_{sy}_{sz}", 0.055, 0.42, (p9[0] - 0.22, p9[1] + sy, sz), mats["parchment"], rot=(0, math.pi * 0.5, 0))
    loci.append({
        **add_locus_marker(9, "scroll_armarium", "Pompeian Fresco & Scroll Rack", (p9[0] - 0.45, p9[1], 1.25), (6.2, 3.4, 1.65), (p9[0], p9[1], 1.25), mats),
        "zone": "East Scriptorium Wall",
        "sensoryCue": "Dry papyrus scrolls sealed with red wax stacked in cedar pigeonholes",
    })

    # LOCUS 10: Bronze Lion-Spout Wall Fountain
    p10 = (8.8, -0.5, 0)
    add_box("R10_BackSlab", (0.22, 1.35, 2.1), (p10[0] + 0.35, p10[1], 1.05), mats["travertine"])
    add_cyl("R10_BasinOuter", 0.62, 0.38, (p10[0], p10[1], 0.72), mats["marble_white"], vertices=20)
    add_cyl("R10_BasinWater", 0.52, 0.05, (p10[0], p10[1], 0.89), mats["water"], vertices=20)
    add_cyl("R10_Spout", 0.07, 0.28, (p10[0] + 0.22, p10[1], 1.35), mats["bronze"], rot=(0, math.pi * 0.5, 0))
    add_cyl("R10_Stream", 0.025, 0.46, (p10[0] + 0.06, p10[1], 1.12), mats["water"])
    loci.append({
        **add_locus_marker(10, "wall_fountain", "Lion-Spout Marble Fountain", (p10[0] - 0.2, p10[1], 1.05), (6.2, -0.5, 1.60), (p10[0], p10[1], 1.00), mats),
        "zone": "East Colonnade",
        "sensoryCue": "Cold splashing spring water pouring from a green-patina bronze lion spout",
    })

    # LOCUS 11: Senator's Rostrum & Wax Tablet
    p11 = (7.2, -5.2, 0)
    add_box("R11_Step", (1.3, 1.3, 0.16), (p11[0], p11[1], 0.08), mats["travertine"])
    add_box("R11_Podium", (0.76, 0.76, 1.05), (p11[0], p11[1], 0.66), mats["marble_white"])
    add_box("R11_Tablet", (0.42, 0.32, 0.04), (p11[0], p11[1], 1.22), mats["walnut"], rot=(0.2, 0, -0.4))
    add_cyl("R11_Stylus", 0.014, 0.24, (p11[0] + 0.15, p11[1] - 0.1, 1.25), mats["brass"], rot=(0.2, 1.2, 0))
    loci.append({
        **add_locus_marker(11, "senator_rostrum", "Senator's Rostrum & Wax Tablet", (p11[0], p11[1], 1.28), (5.0, -3.9, 1.65), (p11[0], p11[1], 1.10), mats),
        "zone": "South-East Oratory Corner",
        "sensoryCue": "Engraved rhetoric podium holding a dark beeswax tablet and sharp bronze stylus",
    })

    # LOCUS 12: Central Turquoise Impluvium Pool & Lotus Obelisk
    p12 = (0.0, 0.0, 0)
    add_box("R12_CopingN", (7.4, 0.32, 0.36), (0, 2.1, 0.22), mats["marble_white"])
    add_box("R12_CopingS", (7.4, 0.32, 0.36), (0, -2.1, 0.22), mats["marble_white"])
    add_box("R12_CopingW", (0.32, 4.5, 0.36), (-3.55, 0, 0.22), mats["marble_white"])
    add_box("R12_CopingE", (0.32, 4.5, 0.36), (3.55, 0, 0.22), mats["marble_white"])
    add_box("R12_Water", (6.8, 3.9, 0.12), (0, 0, 0.22), mats["water"], bevel=0.0)
    add_cyl("R12_Island", 0.65, 0.45, (0, 0, 0.32), mats["marble_white"], vertices=8)
    add_cone("R12_Obelisk", 0.26, 0.04, 1.75, (0, 0, 1.40), mats["marble_white"], vertices=4)
    add_sphere("R12_ApexOrb", 0.11, (0, 0, 2.34), mats["brass"])
    loci.append({
        **add_locus_marker(12, "impluvium_pool", "Turquoise Impluvium & Obelisk", (0.0, 0.0, 1.55), (0.0, -3.4, 1.72), (0.0, 0.0, 1.20), mats),
        "zone": "Central Open Atrium",
        "sensoryCue": "Shimmering turquoise sunlit water surrounding a white marble obelisk",
    })

    glb_path = os.path.join(OUT_DIR, "courtyard.glb")
    export_glb(glb_path)
    return {
        "id": "courtyard",
        "name": "Villa Simonides",
        "subtitle": "Roman Sunlit Peristyle Courtyard",
        "era": "Classical Antiquity (500 BCE â€“ 79 CE)",
        "glb": model_url("courtyard"),
        "bounds": {"minX": -8.9, "maxX": 8.9, "minZ": -6.9, "maxZ": 6.9},
        "spawn": {"pos": [0.0, 1.65, 5.5], "lookAt": [0.0, 1.4, 0.0]},
        "lighting": {
            "ambientColor": "#e8f0ff",
            "ambientIntensity": 0.95,
            "sunColor": "#fff4dc",
            "sunIntensity": 3.2,
            "sunPos": [8.0, 15.0, 6.0],
            "skyTop": "#2864a8",
            "skyBottom": "#d8c39e",
            "fogColor": "#c9bfa8",
            "fogDensity": 0.008,
            "pointLights": [
                {"pos": [0.0, 1.7, -5.6], "color": "#ff7b29", "intensity": 10.0, "distance": 7.5},
                {"pos": [0.0, 1.2, 0.0], "color": "#45d9e8", "intensity": 8.0, "distance": 8.0},
            ],
        },
        "loci": loci,
    }


# ==============================================================================
# PALACE 3: SKYLINE ARCHITECTURAL PENTHOUSE
# ==============================================================================
def build_penthouse(mats):
    reset_scene()
    W, D, H = 17.0, 13.0, 5.0
    hw, hd = W * 0.5, D * 0.5

    # Polished Concrete Floor & Recessed Ceiling with Warm LED Cove Strips
    add_box("Pent_Floor", (W + 0.6, D + 0.6, 0.22), (0, 0, -0.11), mats["concrete"], bevel=0.0, uv_size=3.2)
    add_box("Pent_Ceiling", (W + 0.6, D + 0.6, 0.25), (0, 0, H + 0.12), mats["plaster"], bevel=0.0, uv_size=3.5)
    add_box("Cove_Strip_W", (0.12, D - 1.5, 0.06), (-hw + 0.4, 0, H - 0.04), mats["warm_glow"])
    add_box("Cove_Strip_S", (W - 1.5, 0.12, 0.06), (0, -hd + 0.4, H - 0.04), mats["warm_glow"])

    # Solid South & West Walls with Vertical Walnut Acoustic Slats
    add_box("Pent_Wall_S", (W + 0.6, 0.35, H), (0, -hd - 0.17, H * 0.5), mats["concrete"], bevel=0.0, uv_size=3.0)
    add_box("Pent_Wall_W", (0.35, D, H), (-hw - 0.17, 0, H * 0.5), mats["concrete"], bevel=0.0, uv_size=3.0)
    for sx in range(-7, 8):
        add_box(f"Slat_S_{sx}", (0.10, 0.08, H - 0.3), (sx * 0.45, -hd + 0.04, H * 0.5), mats["walnut"], bevel=0.005)

    # Floor-to-Ceiling Panoramic Twilight Windows on North & East Walls
    add_box("Window_North", (W, 0.10, H - 0.2), (0, hd + 0.05, H * 0.5), mats["city_window"], bevel=0.0)
    add_box("Window_East", (0.10, D - 4.5, H - 0.2), (hw + 0.05, 1.8, H * 0.5), mats["city_window"], bevel=0.0)
    add_box("East_Gallery_Wall", (0.35, 5.2, H), (hw + 0.15, -3.9, H * 0.5), mats["plaster"], bevel=0.0, uv_size=2.5)
    for mx in (-6.0, -3.0, 0.0, 3.0, 6.0):
        add_box(f"Mullion_N_{mx}", (0.12, 0.18, H), (mx, hd, H * 0.5), mats["matte_black"])
    for my in (-0.5, 2.5, 5.5):
        add_box(f"Mullion_E_{my}", (0.18, 0.12, H), (hw, my, H * 0.5), mats["matte_black"])

    # Distant Glowing Skyline Silhouettes outside North/East Glass for 3D Parallax!
    skyline_specs = [(-7.5, 11.5, 1.6, 5.8), (-4.2, 12.8, 2.1, 7.2), (-0.8, 12.0, 1.8, 8.4), (3.0, 11.8, 2.2, 6.5), (7.2, 11.2, 1.9, 7.6), (12.2, 4.5, 1.8, 6.9), (11.8, 0.8, 1.7, 5.5)]
    for idx, (tx, ty, tw, th) in enumerate(skyline_specs):
        add_box(f"SkyTower_{idx}", (tw, tw, th), (tx, ty, th * 0.5 - 1.5), mats["matte_black"], bevel=0.0)
        add_box(f"SkyCrown_{idx}", (tw * 0.85, tw * 0.85, 0.14), (tx, ty, th - 1.5), mats["warm_glow"], bevel=0.0)

    loci = []

    # LOCUS 1: Pivot Walnut Entry & Halo Console
    p1 = (-2.6, -5.9, 0)
    add_box("P1_PivotDoor", (1.45, 0.12, 3.4), (p1[0] - 1.3, -hd + 0.12, 1.70), mats["walnut"], rot=(0, 0, 0.15))
    add_box("P1_Console", (1.65, 0.46, 0.14), (p1[0] + 0.4, p1[1], 0.82), mats["marble_black"])
    add_box("P1_ConsoleLeg", (0.28, 0.38, 0.78), (p1[0] + 0.4, p1[1], 0.39), mats["walnut"])
    add_torus("P1_HaloRing", 0.38, 0.03, (p1[0] + 0.4, p1[1] - 0.15, 1.48), mats["warm_glow"], rot=(math.pi * 0.5, 0, 0))
    loci.append({
        **add_locus_marker(1, "halo_console", "Pivot Entry & Glowing Halo Console", (p1[0] + 0.3, p1[1] + 0.3, 1.25), (-2.1, -3.5, 1.65), (p1[0] + 0.2, p1[1], 1.25), mats),
        "zone": "South Foyer",
        "sensoryCue": "Floating black marble console crowned by a warm golden LED halo ring",
    })

    # LOCUS 2: Origami Brushed-Steel Sculpture Plinth
    p2 = (-7.2, -4.9, 0)
    add_box("P2_Plinth", (0.76, 0.76, 0.95), (p2[0], p2[1], 0.475), mats["marble_black"])
    add_cone("P2_Poly1", 0.36, 0.0, 0.72, (p2[0], p2[1], 1.35), mats["steel"], vertices=5, rot=(0.3, 0.2, 0.4))
    add_cone("P2_Poly2", 0.28, 0.0, 0.58, (p2[0] + 0.06, p2[1] - 0.04, 1.52), mats["brass"], vertices=4, rot=(-0.4, 0.3, 0.1))
    loci.append({
        **add_locus_marker(2, "origami_sculpture", "Faceted Steel Sculpture Plinth", (p2[0], p2[1], 1.35), (-4.9, -3.8, 1.65), (p2[0], p2[1], 1.30), mats),
        "zone": "South-West Gallery",
        "sensoryCue": "Mirror-sharp brushed steel & brass geometric blades catching cove lights",
    })

    # LOCUS 3: Waterfall Nero Marble Kitchen Island
    p3 = (-5.8, -1.3, 0)
    add_box("P3_IslandBody", (1.10, 2.90, 0.92), (p3[0], p3[1], 0.46), mats["walnut"])
    add_box("P3_MarbleTop", (1.22, 3.02, 0.08), (p3[0], p3[1], 0.94), mats["marble_black"])
    add_box("P3_WaterfallN", (1.22, 0.08, 0.96), (p3[0], p3[1] + 1.47, 0.48), mats["marble_black"])
    add_box("P3_WaterfallS", (1.22, 0.08, 0.96), (p3[0], p3[1] - 1.47, 0.48), mats["marble_black"])
    for sy in (-0.9, 0.0, 0.9):
        add_cyl(f"P3_StoolLeg_{sy}", 0.03, 0.65, (p3[0] + 0.85, p3[1] + sy, 0.325), mats["matte_black"])
        add_cyl(f"P3_StoolSeat_{sy}", 0.21, 0.08, (p3[0] + 0.85, p3[1] + sy, 0.67), mats["cognac_leather"])
    add_box("P3_LinearPendant", (0.08, 2.4, 0.06), (p3[0], p3[1], 2.35), mats["warm_glow"])
    loci.append({
        **add_locus_marker(3, "waterfall_island", "Nero Marble Waterfall Island", (p3[0] + 0.5, p3[1], 1.05), (-3.1, -1.3, 1.65), (p3[0], p3[1], 1.05), mats),
        "zone": "West Culinary Bar",
        "sensoryCue": "Cold veined black marble slab & rich espresso aroma over cognac barstools",
    })

    # LOCUS 4: Backlit Sommelier Wine Vitrine
    p4 = (-8.0, 2.4, 0)
    add_box("P4_Frame", (0.55, 1.9, 2.5), (p4[0], p4[1], 1.25), mats["matte_black"])
    add_box("P4_BackGlow", (0.06, 1.72, 2.32), (p4[0] - 0.20, p4[1], 1.25), mats["warm_glow"])
    add_box("P4_Glass", (0.04, 1.78, 2.36), (p4[0] + 0.25, p4[1], 1.25), mats["glass"])
    for wz in (0.55, 1.0, 1.45, 1.90):
        for wy in (-0.55, -0.18, 0.18, 0.55):
            add_cyl(f"P4_Bottle_{wz}_{wy}", 0.045, 0.34, (p4[0], p4[1] + wy, wz), mats["emerald_velvet"], rot=(0, math.pi * 0.5, 0))
    loci.append({
        **add_locus_marker(4, "wine_vitrine", "Backlit Sommelier Wine Vitrine", (p4[0] + 0.35, p4[1], 1.35), (-5.5, 2.4, 1.65), (p4[0], p4[1], 1.30), mats),
        "zone": "West Cellar Wall",
        "sensoryCue": "Chilled dark-green vintage bottles silhouetted against warm golden backlighting",
    })

    # LOCUS 5: Live-Edge Walnut Dining Table & Ring Chandelier
    p5 = (-4.6, 4.4, 0)
    add_box("P5_Slab", (2.5, 1.10, 0.07), (p5[0], p5[1], 0.76), mats["walnut"])
    add_box("P5_LegL", (0.12, 0.85, 0.73), (p5[0] - 0.85, p5[1], 0.365), mats["matte_black"])
    add_box("P5_LegR", (0.12, 0.85, 0.73), (p5[0] + 0.85, p5[1], 0.365), mats["matte_black"])
    add_torus("P5_Ring1", 0.65, 0.025, (p5[0], p5[1], 2.25), mats["warm_glow"], rot=(0.15, 0.1, 0))
    add_torus("P5_Ring2", 0.45, 0.022, (p5[0], p5[1], 2.05), mats["brass"], rot=(-0.2, 0.12, 0))
    loci.append({
        **add_locus_marker(5, "walnut_dining", "Walnut Dining Slab & Halo Rings", (p5[0], p5[1] - 0.3, 1.10), (-3.6, 2.0, 1.65), (p5[0], p5[1], 1.15), mats),
        "zone": "North-West Skyline Dining",
        "sensoryCue": "Satin-oiled walnut slab reflecting twin suspended rings of light",
    })

    # LOCUS 6: Brass Observatory Skyline Telescope
    p6 = (-0.6, 5.3, 0)
    for a in range(3):
        ang = a * 2 * math.pi / 3.0
        add_cyl(f"P6_Leg_{a}", 0.025, 1.35, (p6[0] + math.cos(ang) * 0.28, p6[1] + math.sin(ang) * 0.28, 0.62), mats["walnut"], rot=(math.sin(ang) * 0.22, -math.cos(ang) * 0.22, 0))
    add_cyl("P6_Tube", 0.075, 1.15, (p6[0], p6[1] + 0.1, 1.42), mats["brass"], rot=(1.22, 0, 0.15))
    add_cyl("P6_LensHood", 0.095, 0.22, (p6[0] - 0.07, p6[1] + 0.56, 1.60), mats["brass"], rot=(1.22, 0, 0.15))
    loci.append({
        **add_locus_marker(6, "skyline_telescope", "Brass Observatory Telescope", (p6[0], p6[1] - 0.2, 1.42), (-0.6, 3.0, 1.65), (p6[0], p6[1] + 0.2, 1.45), mats),
        "zone": "North Panorama Glass",
        "sensoryCue": "Polished brass refractor aimed directly at glittering twilight skyscrapers",
    })

    # LOCUS 7: BouclÃ© Sectional Sofa & Travertine Coffee Table
    p7 = (4.2, 4.1, 0)
    add_box("P7_Rug", (4.2, 3.4, 0.02), (p7[0], p7[1], 0.01), mats["rug"], uv_size=3.4)
    add_box("P7_SofaMain", (2.8, 0.98, 0.42), (p7[0], p7[1] + 0.95, 0.22), mats["boucle_cream"])
    add_box("P7_SofaBack", (2.8, 0.24, 0.76), (p7[0], p7[1] + 1.35, 0.38), mats["boucle_cream"])
    add_box("P7_Chaise", (0.98, 1.85, 0.42), (p7[0] - 0.91, p7[1] + 0.05, 0.22), mats["boucle_cream"])
    add_cyl("P7_CoffeeTable", 0.62, 0.34, (p7[0] + 0.35, p7[1] - 0.10, 0.18), mats["travertine"], vertices=28)
    loci.append({
        **add_locus_marker(7, "boucle_lounge", "BouclÃ© Lounge & Travertine Drum", (p7[0] + 0.3, p7[1], 0.65), (2.4, 1.8, 1.60), (p7[0] + 0.2, p7[1] + 0.3, 0.50), mats),
        "zone": "North-East Skyline Lounge",
        "sensoryCue": "Textured cream bouclÃ© cushions curving around a low porous travertine drum",
    })

    # LOCUS 8: Suspended Matte-Black Linear Hearth
    p8 = (7.4, 1.8, 0)
    add_box("P8_BaseHearth", (0.75, 2.2, 0.42), (p8[0], p8[1], 0.21), mats["marble_black"])
    add_box("P8_RibbonFlame", (0.14, 1.65, 0.18), (p8[0], p8[1], 0.52), mats["ember_glow"])
    add_box("P8_GlassShield", (0.52, 1.95, 0.45), (p8[0], p8[1], 0.64), mats["glass"])
    add_box("P8_SuspendedHood", (0.72, 2.15, 0.45), (p8[0], p8[1], 2.05), mats["matte_black"])
    add_cyl("P8_Flue", 0.18, 2.8, (p8[0], p8[1], 3.60), mats["matte_black"])
    loci.append({
        **add_locus_marker(8, "suspended_hearth", "Suspended Linear Ribbon Hearth", (p8[0] - 0.3, p8[1], 0.95), (4.8, 1.8, 1.62), (p8[0], p8[1], 1.00), mats),
        "zone": "East Horizon Hearth",
        "sensoryCue": "Dancing ribbon of orange bio-flame floating beneath a matte-black flue",
    })

    # LOCUS 9: Museum-Lit Rothko Triptych
    p9 = (8.3, -2.2, 0)
    triptych_mats = [mats["pompeii_red"], mats["books"][3], mats["books"][1]]
    for idx, oy in enumerate((-1.15, 0.0, 1.15)):
        add_box(f"P9_Frame_{idx}", (0.06, 0.92, 1.45), (hw - 0.04, p9[1] + oy, 2.05), mats["brass"])
        add_box(f"P9_Canvas_{idx}", (0.08, 0.84, 1.36), (hw - 0.06, p9[1] + oy, 2.05), triptych_mats[idx])
        add_box(f"P9_PicLight_{idx}", (0.22, 0.48, 0.04), (hw - 0.16, p9[1] + oy, 2.90), mats["warm_glow"])
    loci.append({
        **add_locus_marker(9, "rothko_triptych", "Museum-Lit Gallery Triptych", (p9[0] - 0.35, p9[1], 1.85), (5.5, -2.2, 1.68), (hw, p9[1], 2.00), mats),
        "zone": "East Art Wall",
        "sensoryCue": "Three towering crimson, ochre, and indigo canvases under warm brass picture lights",
    })

    # LOCUS 10: Architect's Ultrawide Command Desk
    p10 = (6.3, -5.0, 0)
    add_box("P10_DeskTop", (1.95, 0.88, 0.06), (p10[0], p10[1], 0.76), mats["walnut"])
    add_box("P10_LegL", (0.08, 0.76, 0.74), (p10[0] - 0.82, p10[1], 0.37), mats["steel"])
    add_box("P10_LegR", (0.08, 0.76, 0.74), (p10[0] + 0.82, p10[1], 0.37), mats["steel"])
    add_box("P10_ScreenL", (0.68, 0.04, 0.40), (p10[0] - 0.36, p10[1] - 0.18, 1.12), mats["crystal_cyan"], rot=(0, 0, -0.18))
    add_box("P10_ScreenR", (0.68, 0.04, 0.40), (p10[0] + 0.36, p10[1] - 0.18, 1.12), mats["crystal_cyan"], rot=(0, 0, 0.18))
    loci.append({
        **add_locus_marker(10, "architect_desk", "Architect's Dual-Screen Studio Desk", (p10[0], p10[1] + 0.25, 1.10), (4.8, -2.8, 1.65), (p10[0], p10[1], 1.05), mats),
        "zone": "South-East Studio",
        "sensoryCue": "Crisp cyan CAD blueprints glowing across dual angled ultrawide monitors",
    })

    # LOCUS 11: Ebony Concert Grand Piano
    p11 = (2.1, -4.6, 0)
    add_box("P11_BodyFront", (1.52, 0.95, 0.34), (p11[0], p11[1] + 0.4, 0.85), mats["marble_black"])
    add_cyl("P11_BodyTail", 0.74, 0.34, (p11[0], p11[1] - 0.35, 0.85), mats["marble_black"])
    add_box("P11_Keyboard", (1.36, 0.18, 0.06), (p11[0], p11[1] + 0.92, 0.78), mats["marble_white"])
    add_box("P11_Harp", (1.30, 1.15, 0.03), (p11[0], p11[1] + 0.05, 1.04), mats["brass"])
    add_box("P11_OpenLid", (1.48, 1.45, 0.04), (p11[0] + 0.12, p11[1] + 0.05, 1.42), mats["marble_black"], rot=(0, -0.52, 0))
    for lx, ly in [(-0.62, 0.72), (0.62, 0.72), (0.0, -0.85)]:
        add_cyl(f"P11_Leg_{lx}_{ly}", 0.055, 0.70, (p11[0] + lx, p11[1] + ly, 0.35), mats["marble_black"])
    add_box("P11_Bench", (0.92, 0.38, 0.48), (p11[0], p11[1] + 1.42, 0.24), mats["cognac_leather"])
    loci.append({
        **add_locus_marker(11, "grand_piano", "Ebony Concert Grand Piano", (p11[0], p11[1] + 0.6, 1.15), (2.1, -2.0, 1.65), (p11[0], p11[1], 1.05), mats),
        "zone": "South Music Salon",
        "sensoryCue": "Mirror-black grand piano lid propped open over gleaming golden harp strings",
    })

    # LOCUS 12: Zen Pebble Atrium & Ancient Pine Bonsai
    p12 = (0.0, 0.3, 0)
    add_cyl("P12_Basin", 1.30, 0.28, (p12[0], p12[1], 0.14), mats["travertine"], vertices=32)
    add_cyl("P12_Pebbles", 1.15, 0.05, (p12[0], p12[1], 0.28), mats["marble_white"], vertices=32)
    add_cyl("P12_Trunk1", 0.11, 0.75, (p12[0] - 0.08, p12[1], 0.62), mats["walnut"], rot=(0.25, 0.32, 0))
    add_cyl("P12_Trunk2", 0.07, 0.62, (p12[0] + 0.16, p12[1] + 0.06, 1.05), mats["walnut"], rot=(-0.2, -0.35, 0))
    for fx, fy, fz, fr in [(-0.28, 0.12, 0.98, 0.36), (0.34, 0.10, 1.28, 0.38), (0.02, -0.15, 1.48, 0.42)]:
        add_sphere(f"P12_Pad_{fz}", fr, (p12[0] + fx, p12[1] + fy, fz), mats["foliage"], scale=(1.35, 1.15, 0.45))
    add_torus("P12_OculusLight", 1.05, 0.045, (p12[0], p12[1], H - 0.08), mats["warm_glow"])
    loci.append({
        **add_locus_marker(12, "zen_bonsai", "Zen Oculus Atrium & Ancient Bonsai", (p12[0], p12[1], 1.25), (0.0, -2.5, 1.68), (p12[0], p12[1], 1.05), mats),
        "zone": "Central Zen Oculus",
        "sensoryCue": "Sculpted ancient bonsai cloud-pads poised over raked white river stones",
    })

    glb_path = os.path.join(OUT_DIR, "penthouse.glb")
    export_glb(glb_path)
    return {
        "id": "penthouse",
        "name": "Skyline Penthouse",
        "subtitle": "Modern Twilight Architectural Loft",
        "era": "21st-Century Minimalist Gallery",
        "glb": model_url("penthouse"),
        "bounds": {"minX": -8.1, "maxX": 8.1, "minZ": -6.1, "maxZ": 6.1},
        "spawn": {"pos": [0.0, 1.65, 4.8], "lookAt": [0.0, 1.5, -1.0]},
        "lighting": {
            "ambientColor": "#b8c7eb",
            "ambientIntensity": 0.68,
            "sunColor": "#88aaff",
            "sunIntensity": 1.6,
            "sunPos": [-4.0, 9.0, -8.0],
            "skyTop": "#090d1c",
            "skyBottom": "#1e2742",
            "fogColor": "#0d1222",
            "fogDensity": 0.012,
            "pointLights": [
                {"pos": [0.0, 4.6, -0.3], "color": "#ffcf87", "intensity": 16.0, "distance": 12.0},
                {"pos": [-5.8, 2.4, 1.3], "color": "#ffc67a", "intensity": 12.0, "distance": 10.0},
                {"pos": [4.2, 3.8, -3.8], "color": "#ffd194", "intensity": 12.0, "distance": 11.0},
                {"pos": [7.2, 1.2, -1.8], "color": "#ff7029", "intensity": 9.0, "distance": 7.0},
            ],
        },
        "loci": loci,
    }


def main():
    print("=== Building Procedural PBR Material Library ===")
    mats = build_material_library()

    palaces = [
        build_library(mats),
        build_courtyard(mats),
        build_penthouse(mats),
    ]

    os.makedirs(os.path.dirname(MANIFEST_PATH), exist_ok=True)
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump({"version": "1.0.0", "palaces": palaces}, f, indent=2)
    print(f"=== Wrote Manifest: {MANIFEST_PATH} ===")


if __name__ == "__main__":
    main()
