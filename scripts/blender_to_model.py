# Turns anything Blender can open into a model the VR-Portal 3D viewer reads:
# binary STL files plus model.json (see models/README.md in VR-Portal).
#
#   blender --background --factory-startup --python blender_to_model.py -- <input> <out-folder> "<Title>" [options]
#
#   <input>   .blend .glb .gltf .fbx .obj .ply .stl .dae .usd .usda .usdc .usdz
#   --unit mm|cm|m|in   the unit model.json is written in (default mm)
#   --bu   mm|cm|m|in   what one Blender unit of the input stands for (default m; use mm for a
#                       print file, since Blender reads an STL's numbers as they are)
#   --tris N            most triangles for the whole model (default 60000; the phone draws each twice)
#   --size S            how big it is shown, metres across (0.1 to 0.6)
#   --kit               loose pieces, not one thing put together
#
# Parts: each top-level object is a part, and everything parented under it (at any depth) is drawn with it.
# An Empty with children makes a good part. The part is named after the top object.
# Shapes: a part's triangles are split by material, one STL each, so a part can have several colours.
# A material's base colour gives the colour, and its alpha below 1 makes that shape see-through.
# Properties on the top object carried into model.json: id, about, spec, layer, move ([x, y, z] in the
# model's unit, viewer axes), docs (a list, or JSON text, of {title, confidence}), order (sorts the parts).
# Air paths: a curve object with an "air" property (supply, return, hot, cool, refrigerant) becomes an
# entry in "air", its points in the model's unit. Scene properties id, note, size and kit go to the top.
# Blender is Z-up and the viewer Y-up: the files are written already turned, so no "turn" is needed.
import bpy, bmesh, sys, os, re, json, struct
from mathutils import Matrix

UNITS = {"mm": 0.001, "cm": 0.01, "m": 1.0, "in": 0.0254}
AIR_KINDS = ("supply", "return", "hot", "cool", "refrigerant")
MAX_PARTS = 40


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    pos, opt, i = [], {}, 0
    while i < len(a):
        if a[i] == "--kit":
            opt["kit"] = True
        elif a[i].startswith("--"):
            opt[a[i][2:]] = a[i + 1]; i += 1
        else:
            pos.append(a[i])
        i += 1
    if len(pos) < 3:
        sys.exit('usage: ... -- <input> <out-folder> "<Title>" [--unit mm] [--bu m] [--tris 60000] [--size 0.42] [--kit]')
    return pos[0], pos[1], pos[2], opt


def load(path):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".blend":
        bpy.ops.wm.open_mainfile(filepath=path); return
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if ext in (".glb", ".gltf"): bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".fbx": bpy.ops.import_scene.fbx(filepath=path)
    elif ext == ".obj": bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".ply": bpy.ops.wm.ply_import(filepath=path)
    elif ext == ".stl": bpy.ops.wm.stl_import(filepath=path)
    elif ext == ".dae": bpy.ops.wm.collada_import(filepath=path)
    elif ext in (".usd", ".usda", ".usdc", ".usdz"): bpy.ops.wm.usd_import(filepath=path)
    else: sys.exit("cannot read " + ext)


def srgb(c):
    return max(0, min(255, round(255 * (12.92 * c if c <= 0.0031308 else 1.055 * c ** (1 / 2.4) - 0.055))))


def look(m):
    """(hex colour, alpha) of a material; None for no material."""
    if not m: return None
    c, a = m.diffuse_color, m.diffuse_color[3]
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                if not n.inputs["Base Color"].is_linked: c = n.inputs["Base Color"].default_value
                if not n.inputs["Alpha"].is_linked: a = n.inputs["Alpha"].default_value
                break
    return "#%02x%02x%02x" % (srgb(c[0]), srgb(c[1]), srgb(c[2])), round(float(a), 2)


def top(ob):
    while ob.parent: ob = ob.parent
    return ob


def slug(s, used):
    b = re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:24] or "part"
    s2, k = b, 2
    while s2 in used: s2 = "%s-%d" % (b, k); k += 1
    used.add(s2); return s2


def plain(v):  # an ID property as plain JSON data
    return v.to_list() if hasattr(v, "to_list") else v.to_dict() if hasattr(v, "to_dict") else v


def main():
    src, out, title, opt = args()
    unit = opt.get("unit", "mm"); bu = opt.get("bu", "m"); budget = int(opt.get("tris", 60000))
    if unit not in UNITS or bu not in UNITS: sys.exit("units are mm, cm, m or in")
    load(os.path.abspath(src))
    scene = bpy.context.scene
    k = UNITS[bu] / UNITS[unit]
    # Blender (x, y, z up) to the viewer (x, y up, z towards you), and into the model's unit
    conv = Matrix(((k, 0, 0, 0), (0, 0, k, 0), (0, -k, 0, 0), (0, 0, 0, 1)))

    obs = [o for o in scene.objects if o.type == "MESH" and not o.hide_render and len(o.data.polygons)]
    if not obs: sys.exit("no meshes found in " + src)

    # too many triangles for a phone: thin every object by the same share
    dg = bpy.context.evaluated_depsgraph_get()
    before = sum(len(p.vertices) - 2 for o in obs for p in o.evaluated_get(dg).data.polygons)
    if before > budget:
        for o in obs:
            o.modifiers.new("fit-to-phone", "DECIMATE").ratio = max(0.02, budget / before)
        dg = bpy.context.evaluated_depsgraph_get(); dg.update()

    # each mesh's triangles, in the model's frame, sorted by material
    def triangles(o):
        bm = bmesh.new(); bm.from_object(o, dg); bmesh.ops.triangulate(bm, faces=bm.faces)
        m = conv @ o.matrix_world; flip = m.determinant() < 0; slots = o.material_slots; by = {}
        for f in bm.faces:
            v = [m @ l.vert.co for l in f.loops]
            if flip: v.reverse()
            mt = slots[f.material_index].material if f.material_index < len(slots) else None
            by.setdefault(look(mt), []).append(v)
        bm.free(); return by

    # which objects make which part: everything under one top-level object
    groups = {}
    for o in obs: groups.setdefault(top(o), []).append(o)
    order = sorted(groups.items(), key=lambda g: (g[0].get("order", 1e9), g[0].name))
    if len(order) > MAX_PARTS:  # too many: the smallest are gathered into one
        size = lambda g: sum(len(o.data.polygons) for o in g[1])
        keep = sorted(order, key=size, reverse=True)[:MAX_PARTS - 1]
        rest = [o for g in order if g not in keep for o in g[1]]
        order = [g for g in order if g in keep] + [(None, rest)]

    os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.endswith(".stl"): os.remove(os.path.join(out, f))
    used, parts, total = set(), [], 0
    lo, hi = [1e18] * 3, [-1e18] * 3
    for lead, members in order:
        by = {}
        for o in members:
            for key, tris in triangles(o).items(): by.setdefault(key, []).extend(tris)
        if not by: continue
        name = (re.sub(r"\.\d{3}$", "", lead.name) if lead else "Other parts")[:40]
        pid = slug(str(lead.get("id", name)) if lead else name, used)
        area = lambda ts: sum(((b - a).cross(c - a)).length for a, b, c in ts)
        solid = [kk for kk in by if not kk or kk[1] >= 1] or list(by)
        main_look = max(solid, key=lambda kk: area(by[kk]))  # the colour of most of its solid surface
        shapes = []
        for i, (lk, tris) in enumerate(sorted(by.items(), key=lambda kv: -area(kv[1]))):
            fn = pid + (".stl" if len(by) == 1 else "-%d.stl" % (i + 1))
            buf = bytearray(struct.pack("<80sI", ("VR-Portal part: " + name).encode("ascii", "replace")[:80], len(tris)))
            for a, b, c in tris:
                n = (b - a).cross(c - a); n = n.normalized() if n.length else n
                buf += struct.pack("<12fH", n.x, n.y, n.z, a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 0)
                for p in (a, b, c):
                    for j in range(3): lo[j] = min(lo[j], p[j]); hi[j] = max(hi[j], p[j])
            with open(os.path.join(out, fn), "wb") as f: f.write(buf)
            total += len(tris)
            sh = {"stl": fn}
            if lk and main_look and lk[0] != main_look[0]: sh["colour"] = lk[0]
            if lk and lk[1] < 1: sh["opacity"] = max(0.05, lk[1])
            shapes.append(sh)
        part = {"id": pid, "name": name}
        if main_look: part["colour"] = main_look[0]
        if lead:
            if lead.get("layer"): part["layer"] = str(lead["layer"])
            if lead.get("move") is not None: part["move"] = [round(float(x), 1) for x in plain(lead["move"])]
        part["about"] = str(lead.get("about", "")) if lead else ""
        part["spec"] = str(lead.get("spec", "")) if lead else ""
        if lead and lead.get("docs"):
            d = lead["docs"]; d = json.loads(d) if isinstance(d, str) else plain(d)
            if d: part["docs"] = d
        part["shapes"] = shapes
        parts.append(part)

    airs = []
    for o in scene.objects:
        if o.type == "CURVE" and o.get("air") in AIR_KINDS:
            m = conv @ o.matrix_world
            for sp in o.data.splines:
                pts = [m @ p.co.xyz for p in sp.points] if sp.type == "POLY" else [m @ p.co for p in sp.bezier_points]
                if len(pts) > 1: airs.append({"kind": o["air"], "path": [[round(c, 1) for c in p] for p in pts[:12]]})

    model = {}
    if scene.get("id"): model["id"] = str(scene["id"])
    model["title"] = title[:40]; model["unit"] = unit
    if opt.get("kit") or scene.get("kit"): model["kit"] = True
    size = opt.get("size", scene.get("size"))
    if size is not None: model["size"] = max(0.1, min(0.6, float(size)))
    if scene.get("note"): model["note"] = str(scene["note"])
    if scene.get("sim"): model["sim"] = str(scene["sim"])  # simulation data lying beside the model (the viewer's VRE.sim)
    model["parts"] = parts
    if airs: model["air"] = airs[:24]
    with open(os.path.join(out, "model.json"), "w", encoding="utf-8") as f:
        json.dump(model, f, indent=1); f.write("\n")
    dims = [round(hi[i] - lo[i], 1) for i in range(3)]
    files = sum(len(p["shapes"]) for p in parts)
    print("MODEL_OK %d parts, %d files, %d air paths, %d triangles (%d before thinning), %s x %s x %s %s -> %s"
          % (len(parts), files, len(airs), total, before, dims[0], dims[1], dims[2], unit, out))


main()
