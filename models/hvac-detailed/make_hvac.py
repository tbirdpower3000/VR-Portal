# Rebuilds VR-Portal's four example HVAC systems (models/example-hvac/build.cjs) as Blender scenes, each in the same
# made-up house, with more detail than the original's boxes.
#   blender --background --factory-startup --python make_hvac.py -- <central-air|splits|heat-pump|boiler> <out.blend>
# then, from the repository's root, for each system (titles as in models/index.json):
#   blender --background --factory-startup --python scripts/blender_to_model.py -- <out.blend> models/hvac-detailed/<system> "HVAC detailed: <name>"
# Conventions blender_to_model.py reads:
#   a part is a top-level Empty; everything parented to it is drawn as that part, coloured by its own material
#   (material alpha below 1 = see-through). The Empty carries id, about, spec, layer, move (mm, viewer axes),
#   docs (JSON), order. A curve with an "air" property (supply, return, hot, cool, refrigerant) is a path the
#   viewer animates. Scene properties id, note and size go to the top of model.json.
# Coordinates are written as in build.cjs: millimetres, y up, z towards the viewer. V() turns them into Blender
# metres, z up. It is a made-up example house and made-up equipment, like the original.
import bpy, sys, json
from math import pi, cos, sin
from mathutils import Vector

SYSTEM, out = sys.argv[sys.argv.index("--") + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def V(x, y, z): return Vector((x / 1000, -z / 1000, y / 1000))


MATS = {}
def mat(hexcol, alpha=1.0):
    key = (hexcol, alpha)
    if key not in MATS:
        h = hexcol.lstrip("#"); lin = lambda c: (c / 12.92) if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
        rgb = [lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)]
        m = bpy.data.materials.new("%s_%g" % (hexcol, alpha)); m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]; b.inputs["Base Color"].default_value = (*rgb, 1); b.inputs["Alpha"].default_value = alpha
        m.diffuse_color = (*rgb, alpha); m.blend_method = "BLEND" if alpha < 1 else "OPAQUE"
        MATS[key] = m
    return MATS[key]


ORDER = [0]
class Part:
    def __init__(self, pid, name, layer, colour, move, about, spec, docs=None, alpha=1.0):
        bpy.ops.object.empty_add(location=(0, 0, 0)); e = bpy.context.object; e.name = name
        e["id"] = pid; e["layer"] = layer; e["move"] = move; e["about"] = about; e["spec"] = spec; e["order"] = ORDER[0]; ORDER[0] += 1
        if docs: e["docs"] = json.dumps(docs)
        self.e, self.m = e, mat(colour, alpha)

    def take(self, o, m=None):
        o.parent = self.e; o.data.materials.clear(); o.data.materials.append(m or self.m); return o

    def box(self, w, h, d, at, m=None, bevel=0, spin=0):
        bpy.ops.mesh.primitive_cube_add(size=1, location=V(*at), rotation=(0, 0, spin)); o = bpy.context.object
        o.scale = (w / 1000, d / 1000, h / 1000); bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
        if bevel:
            b = o.modifiers.new("bevel", "BEVEL"); b.width = bevel / 1000; b.segments = 2; b.limit_method = "ANGLE"
        return self.take(o, m)

    def rod(self, a, b, r, m=None, n=16):
        a, b = V(*a), V(*b); d = b - a
        bpy.ops.mesh.primitive_cylinder_add(radius=r / 1000, depth=d.length, location=(a + b) / 2, rotation=d.to_track_quat("Z", "Y").to_euler(), vertices=n)
        return self.take(bpy.context.object, m)

    def ball(self, at, r, m=None):
        bpy.ops.mesh.primitive_uv_sphere_add(radius=r / 1000, location=V(*at), segments=12, ring_count=6)
        bpy.ops.object.shade_smooth(); return self.take(bpy.context.object, m)

    def pipe(self, pts, r, m=None, n=12):  # a run of pipe through the points, with a round joint at each bend
        for a, b in zip(pts, pts[1:]): self.rod(a, b, r, m, n)
        for p in pts[1:-1]: self.ball(p, r, m)

    def ring(self, at, R, r, m=None, seg=40):  # a horizontal hoop
        bpy.ops.mesh.primitive_torus_add(major_radius=R / 1000, minor_radius=r / 1000, location=V(*at), major_segments=seg, minor_segments=6 if seg > 20 else 4)
        return self.take(bpy.context.object, m)


def air(kind, pts):
    cu = bpy.data.curves.new("air-" + kind, "CURVE"); cu.dimensions = "3D"; sp = cu.splines.new("POLY"); sp.points.add(len(pts) - 1)
    for i, p in enumerate(pts): sp.points[i].co = (*V(*p), 1)
    o = bpy.data.objects.new("Air: " + kind, cu); o["air"] = kind; scene.collection.objects.link(o)


Y, BX, HEADS = 2150, [-2600, -1100, 400, 1900, 3200], [-2600, -600, 1400, 3200]
NO = [{"title": "Installation", "confidence": "not-found"}, {"title": "Service", "confidence": "not-found"}]
DARK, STEEL, BRASS, COPPER, FOAM, WHITE = "#2b3138", "#5a626b", "#c9a227", "#b8732e", "#2e2e2e", "#f2f2f2"


# ---------------- shared by the systems ----------------
def house():
    p = Part("slab", "Floor", "building", "#8f8a80", [0, -600, 0], "The floor of a single-storey house, 9 m by 7 m. Shown so the system can be seen in its place.", "example house", alpha=0.55)
    p.box(9000, 120, 7000, (0, -60, 0))
    p = Part("walls", "Outside walls", "building", "#c9c2b4", [0, 0, -2500], "The outside walls, 2.4 m high, drawn see-through.", "example house", alpha=0.16)
    for w, d, at in [(9000, 90, (0, 1200, -3500)), (9000, 90, (0, 1200, 3500)), (90, 7000, (-4500, 1200, 0)), (90, 7000, (4500, 1200, 0))]: p.box(w, 2400, d, at)
    p = Part("inside-walls", "Inside walls", "building", "#d8d2c6", [0, 0, -1500], "The walls between the five rooms along the front of the house, drawn faintly. The hall and the utility corner are behind them.", "example house", alpha=0.1)
    for x in [-1850, -350, 1150, 2550]: p.box(90, 2400, 4600, (x, 1200, -1200))
    p.box(7100, 2400, 90, (800, 1200, 1100))


def cabinet(p, w, h, d, at):  # an indoor unit's casing: two doors, louvres, a rating plate
    x, y, z = at; front = z + d / 2
    p.box(w, h, d, at, bevel=8)
    p.box(w - 140, 300, 20, (x, y - h / 2 + 420 - (y - h / 2), front + 10), mat(STEEL))
    for i in range(6): p.box(w - 180, 12, 10, (x, y - h / 2 + 720 + i * 45, front + 5), mat(DARK))
    p.box(110, 70, 4, (x - 120, y - h / 2 + 1010, front + 2), mat(WHITE))


def furnace_and_coil():
    p = Part("furnace", "Gas furnace", "equipment", "#9aa3ad", [0, -300, 900], "Upflow gas furnace in the utility corner. Air comes in at the side through the filter and leaves at the top.", "80,000 BTU/h in, 96% (example)", NO)
    cabinet(p, 560, 1100, 740, (-3600, 550, 2400))
    p.box(90, 50, 8, (-3450, 1010, 2774), mat("#1b2a3a"))                    # flame window
    p.pipe([(-3320, 760, 2300), (-3150, 760, 2300), (-3150, 0, 2300)], 14, mat(BRASS))  # gas line
    p.box(50, 70, 50, (-3150, 600, 2300), mat("#d64a2a"))                    # gas shut-off
    p = Part("coil", "Cooling coil", "equipment", "#7fa8c9", [0, 250, 900], "The indoor coil sits on top of the furnace: the same air passes through it for cooling.", "3 ton cased coil (example)")
    p.box(560, 480, 660, (-3600, 1340, 2400), bevel=6)
    p.box(500, 420, 10, (-3600, 1340, 2735), mat("#6a93b4"))                 # access panel
    for z in (2300, 2380): p.rod((-3880, 1300, z), (-3960, 1300, z), 12, mat(COPPER))


def ducts():
    OR = "#e07a2c"
    p = Part("plenum", "Supply plenum", "supply", "#d9601a", [0, 500, 600], "The box above the coil that the supply trunk takes off from.", "sheet metal, insulated")
    p.box(560, 440, 660, (-3600, 1800, 2400)); p.box(420, 300, 420, (-3600, Y - 10, 2200))
    p.box(580, 20, 680, (-3600, 1585, 2400), mat("#a84a14"))
    p = Part("trunk", "Supply trunk", "supply", OR, [0, 700, 0], "The main supply duct, under the ceiling, running the length of the house. It steps down in size after the third branch.", "400 x 250 mm, then 300 x 250 mm")
    p.box(4200, 250, 400, (-1500, Y, 2000)); p.box(2900, 250, 300, (2050, Y, 2000))
    for x in range(-3200, 3500, 1200): p.box(30, 270, 420 if x < 600 else 320, (x, Y, 2000), mat("#b35e1c"))
    p.box(30, 270, 320, (3500, Y, 2000), mat("#b35e1c"))
    p = Part("branches", "Branch ducts", "supply", "#f0a05a", [0, 500, -900], "Five round branches, one to each room's register. Each has a damper at the trunk for balancing.", "150 mm round, about 110 CFM each (example)")
    for x in BX:
        p.pipe([(x, Y, 1800), (x, Y, -1380)], 75, n=20)
        p.rod((x, Y, 1830), (x, Y, 1770), 85, mat("#c77d3c"), 20)
        p.rod((x, Y + 75, 1650), (x, Y + 130, 1650), 8, mat(DARK)); p.box(90, 12, 20, (x, Y + 135, 1650), mat("#d64a2a"))
    p = Part("registers", "Supply registers", "supply", "#f4d9b0", [0, 300, -1800], "Ceiling registers, one a room, near the outside wall.", "100 x 300 mm ceiling register")
    for x in BX: register(p, x, -1380, boot=True)
    p = Part("return-grille", "Return grille", "return", "#8fb5e0", [900, 300, 600], "One central return, in the hall ceiling. The air of the whole house comes back through it.", "500 x 500 mm")
    p.box(540, 30, 540, (-900, 2380, 3000), bevel=4)
    for k in range(10): p.box(500, 12, 14, (-900, 2360, 2780 + k * 49), mat("#6e98c8"))
    p = Part("return-duct", "Return duct", "return", "#4f86b8", [0, 600, 900], "From the grille along the ceiling, then down beside the unit to the filter.", "500 x 300 mm")
    p.box(3300, 300, 500, (-2500, Y, 3000)); p.box(300, 1900, 500, (-4100, 1200, 3000)); p.box(300, 560, 700, (-4100, 420, 2500))
    p = Part("filter", "Filter", "equipment", "#e8e2c8", [-500, 0, 0], "Slides in at the unit's return side. The size is printed on the frame of the one that is in there.", "16 x 25 x 4 in (example)")
    for (h, d, dy, dz) in [(640, 30, 0, -265), (640, 30, 0, 265), (30, 560, -305, 0), (30, 560, 305, 0)]: p.box(60, h, d, (-3920, 420 + dy, 2400 + dz))
    for k in range(13): p.box(40, 580, 6, (-3920, 420, 2160 + k * 40), mat("#d6cfae"))


def register(p, x, z, boot=False, m=None):
    if boot: p.box(160, 180, 160, (x, Y + 60, z), mat("#c9b48e"))
    p.box(340, 20, 160, (x, 2385, z), m, bevel=3)
    for k in range(5): p.box(300, 10, 12, (x, 2370, z - 56 + k * 28), mat("#d9c19a"))


def outdoor(name, spec, about):
    p = Part("outdoor", name, "equipment", "#7d8794", [-1200, 0, 0], about, spec, [{"title": "Installation", "confidence": "not-found"}, {"title": "Wiring diagram", "confidence": "not-found"}])
    OX, OZ = -5300, 2400
    p.box(1000, 60, 1000, (OX, 30, OZ), mat("#b9b4a8"))
    p.box(800, 40, 800, (OX, 80, OZ)); p.box(800, 30, 800, (OX, 865, OZ))
    for dx in (-370, 370):
        for dz in (-370, 370): p.box(60, 760, 60, (OX + dx, 470, OZ + dz))
    p.box(700, 740, 700, (OX, 470, OZ), mat("#4a525c"))
    for k in range(14):
        y = 140 + k * 50
        for (w, d, dx, dz) in [(680, 10, 0, -395), (680, 10, 0, 395), (10, 680, -395, 0), (10, 680, 395, 0)]: p.box(w, 18, d, (OX + dx, y, OZ + dz), mat("#9aa3ad"))
    p.rod((OX, 880, OZ), (OX, 905, OZ), 310, mat("#3a424c"), 40)
    for R in (100, 200, 290): p.ring((OX, 912, OZ), R, 5, mat("#22272d"))
    for k in range(8): a = k * pi / 4; p.rod((OX, 912, OZ), (OX + 295 * cos(a), 912, OZ + 295 * sin(a)), 5, mat("#22272d"), 6)
    for k in range(3): p.box(240, 6, 90, (OX + 130 * cos(k * 2 * pi / 3), 890, OZ + 130 * sin(k * 2 * pi / 3)), mat("#11151a"), spin=k * 2 * pi / 3)
    p.box(160, 260, 90, (-4600, 1150, 2850), mat("#8a9099"), bevel=4)
    p.pipe([(-4600, 1020, 2850), (-4600, 400, 2850), (-4900, 400, 2700)], 10, mat(DARK))
    return p


def lineset(about):
    p = Part("lineset", "Refrigerant lines", "refrigerant", COPPER, [0, 500, -500], about, "3/4 in and 3/8 in (example)")
    for z, r, m in [(2300, 22, mat(FOAM)), (2380, 10, None)]:
        p.pipe([(-4895, 300, z), (-4700, 300, z), (-4700, 1300, z), (-3960, 1300, z)], r, m)
        p.rod((-4895, 300, z), (-4940, 300, z), r + 6, mat(BRASS))


def drain():
    p = Part("drain", "Condensate drain", "drain", "#dfe6ea", [0, -300, 700], "Water taken out of the air by the coil runs to a floor drain. It needs a trap and a steady fall.", "3/4 in PVC")
    p.pipe([(-3320, 1220, 2700), (-3260, 1220, 2700), (-3260, 380, 2700), (-3260, 240, 2700), (-3260, 240, 2800), (-3260, 360, 2800), (-3260, 330, 2860), (-3260, 90, 2860), (-3260, 90, 3450)], 13)
    p.rod((-3260, 40, 3450), (-3260, 100, 3450), 60, mat("#6b7279"), 20)


def thermostat(spec, about, cable_to=(-3300, 850)):
    p = Part("thermostat", "Thermostat", "controls", WHITE, [0, 0, -700], about, spec, [{"title": "User guide", "confidence": "not-found"}])
    p.box(130, 95, 26, (300, 1500, 2600), bevel=6)
    p.box(76, 38, 4, (300, 1512, 2586), mat("#1b2a3a"))
    for dx in (-30, 0, 30): p.box(18, 8, 4, (300 + dx, 1472, 2586), mat("#9aa3ad"))
    p.box(60, 2400, 60, (300, 1200, 2640), mat("#b9b2a4", 0.5))
    p.pipe([(300, 1460, 2640), (300, 2390, 2640), (cable_to[0], 2390, 2640), (cable_to[0], cable_to[1], 2640)], 4, mat("#c8c8c8"), 6)
    return p


def duct_air():
    for x in BX: air("supply", [(-3600, 700, 2400), (-3600, 1800, 2400), (-3600, Y, 2000), (x, Y, 2000), (x, Y, -1380), (x, 2300, -1380), (x, 1700, -1380)])
    air("return", [(-900, 1700, 3000), (-900, 2330, 3000), (-900, Y, 3000), (-4100, Y, 3000), (-4100, 420, 3000), (-4100, 420, 2500), (-3700, 420, 2400)])


def loop_air():
    air("refrigerant", [(-4895, 300, 2300), (-4700, 300, 2300), (-4700, 1300, 2300), (-3880, 1300, 2300), (-3880, 1300, 2380), (-4700, 1300, 2380), (-4700, 300, 2380), (-4895, 300, 2380)])


# ---------------- the four systems ----------------
def central_air():
    house(); furnace_and_coil(); ducts()
    p = Part("flue", "Vent pipes", "venting", "#e9e9e2", [-700, 400, 0], "A condensing furnace vents through plastic pipe: one pipe brings air in, one takes the flue gas out through the wall.", "2 in PVC (example)")
    p.pipe([(-3500, 900, 2150), (-4700, 900, 2150), (-4700, 1100, 2150)], 30)
    p.pipe([(-3500, 900, 2330), (-4800, 900, 2330)], 30)
    p.rod((-4700, 1100, 2150), (-4700, 1130, 2150), 36); p.rod((-4800, 900, 2330), (-4830, 900, 2330), 36)
    outdoor("Outdoor unit (AC)", "3 ton, R-410A (example)", "The air conditioner's outdoor unit, on a pad outside the utility corner. It only cools: the furnace does the heating.")
    lineset("Two copper lines between the outdoor unit and the coil: the large insulated one carries vapour, the small one liquid."); drain()
    thermostat("24 V, 5 wire (example)", "On an inside wall of the hall, away from sun and registers. Its cable runs back to the furnace's control board.")
    duct_air(); loop_air()
    return "HVAC: central air"


def heat_pump():
    house()
    p = Part("air-handler", "Air handler", "equipment", "#9aa3ad", [0, -300, 900], "The indoor unit: a blower and a coil in one cabinet. There is no flame: the heat comes from the outdoor unit.", "3 ton, variable speed (example)", NO)
    cabinet(p, 560, 1500, 740, (-3600, 750, 2400))
    p.box(500, 560, 10, (-3600, 1180, 2775), mat("#8a939d"))                  # coil access door
    for z in (2300, 2380): p.rod((-3880, 1300, z), (-3960, 1300, z), 12, mat(COPPER))
    p = Part("strips", "Emergency heat strips", "emergency heat", "#d8463a", [0, 350, 900], "Electric heating elements in the air handler. They help when it is too cold for the heat pump alone (auxiliary heat), and carry the house by themselves if the outdoor unit fails (emergency heat). They cost far more to run.", "10 kW, own 60 A circuit (example)", [{"title": "Wiring diagram", "confidence": "not-found"}])
    p.box(520, 20, 600, (-3600, 1515, 2400), mat("#6b3a34"))                 # element rack
    for k in range(4):                                                     # coiled elements, glowing
        for j in range(5): p.ring((-3790 + k * 125, 1560, 2160 + j * 120), 40, 7, seg=14)
    p.box(300, 420, 120, (-3600, 1250, 2840), mat("#40464e"), bevel=4)       # breaker box on the front
    for dx in (-60, 60): p.box(50, 110, 10, (-3600 + dx, 1290, 2905), mat("#1b1f24"))
    p.pipe([(-3600, 1460, 2840), (-3600, 2380, 2840), (-2800, 2380, 2840)], 12, mat(DARK))  # its own circuit
    ducts()
    outdoor("Outdoor unit (heat pump)", "3 ton, with reversing valve (example)", "It looks like an air conditioner and is one in summer. In winter a reversing valve runs it backwards, so it takes heat from outside and brings it in. It defrosts itself from time to time.")
    lineset("Two copper lines between the outdoor unit and the indoor coil. In heating the large line is the hot one."); drain()
    t = thermostat("heat pump type, with an EM HEAT setting (example)", "A heat pump needs a thermostat made for one. Its emergency heat setting locks the outdoor unit out and runs the strips alone.")
    t.box(30, 12, 4, (360, 1530, 2586), mat("#d8463a"))                       # EM HEAT light
    duct_air(); loop_air()
    return "HVAC: heat pump, emergency heat"


def splits():
    house()
    outdoor("Outdoor unit (multi-zone)", "36,000 BTU/h, 4 zones (example)", "One outdoor unit serves all four indoor heads. It heats and cools: there are no ducts and no furnace.")
    p = Part("heads", "Indoor heads", "equipment", "#f4f4f0", [0, 300, -900], "A wall-mounted head high on the outside wall of each room. It takes room air in at the top and blows it out at the bottom.", "9,000 BTU/h each (example)", [{"title": "Installation", "confidence": "not-found"}, {"title": "User guide", "confidence": "not-found"}])
    for x in HEADS:
        p.box(820, 290, 210, (x, 2050, -3340), bevel=30)
        p.box(760, 30, 20, (x, 1930, -3230), mat("#d9dcdf"), bevel=4)         # the vane
        p.box(740, 26, 6, (x, 1955, -3242), mat("#3a424c"))                   # outlet slot
        for k in range(8): p.box(740, 6, 14, (x, 2196, -3420 + k * 22), mat("#c9ccd0"))  # intake grille on top
        p.box(14, 14, 4, (x + 320, 2010, -3234), mat("#36c46a"))              # running light
    p = Part("linesets", "Refrigerant lines", "refrigerant", COPPER, [0, 500, 0], "A pair of insulated copper lines from the outdoor unit to each head, run in the roof space and down the wall, with a cable alongside.", "1/4 in and 3/8 in to each head (example)")
    cover = mat("#e6e1d6")
    p.pipe([(-4895, 300, 2400), (-4700, 300, 2400), (-4700, 900, 2400), (-4420, 900, 2400), (-4420, 2330, 2400), (-4420, 2330, -3440)], 30, cover)  # line-set cover up the wall
    p.pipe([(-4420, 2330, -3440), (3200, 2330, -3440)], 30, mat(FOAM))
    for x in HEADS: p.rod((x, 2330, -3440), (x, 2200, -3440), 22, mat(FOAM))
    p.rod((-4895, 300, 2400), (-4940, 300, 2400), 36, mat(BRASS))
    p = Part("drains", "Condensate drains", "drain", "#dfe6ea", [0, -300, -1200], "Each head drains by gravity through the wall behind it. A head on an inside wall would need a pump.", "5/8 in hose")
    for x in HEADS: p.pipe([(x + 330, 1950, -3440), (x + 330, 1950, -3580), (x + 330, 250, -3580)], 10, n=8)
    p = Part("remotes", "Remote controls", "controls", WHITE, [0, 0, 700], "Each head has its own remote and its own set temperature: every room is a zone.", "one a head")
    for x in HEADS:
        p.box(60, 150, 22, (x + 700, 1400, -3440), bevel=6)
        p.box(44, 40, 4, (x + 700, 1430, -3429), mat("#1b2a3a"))
        p.box(70, 30, 12, (x + 700, 1310, -3445), mat("#c9ccd0"))              # wall holder
    for x in HEADS:
        air("supply", [(x, 1930, -3200), (x, 1500, -2400), (x, 900, -900)])
        air("return", [(x, 1300, -700), (x, 2260, -2300), (x, 2200, -3300)])
    air("refrigerant", [(-4900, 900, 2400), (-4420, 900, 2400), (-4420, 2330, 2400), (-4420, 2330, -3440), (3200, 2330, -3440)])
    return "HVAC: ductless splits"


def boiler():
    house()
    RED, BLUE = "#d8463a", "#4f86b8"
    p = Part("boiler", "Boiler", "equipment", "#b05a48", [0, -300, 900], "Heats water, not air. The hot water is pumped round the house and gives up its heat in each room.", "100,000 BTU/h, gas (example)", NO)
    p.box(520, 800, 620, (-3700, 400, 2600), bevel=10)
    p.box(440, 300, 10, (-3700, 560, 2915), mat("#8e4536"))                   # front cover
    p.box(140, 60, 4, (-3700, 680, 2921), mat("#1b2a3a"))                     # display
    p.rod((-3560, 420, 2912), (-3560, 420, 2930), 38, mat(WHITE), 24)         # pressure and temperature gauge
    p.rod((-3560, 420, 2930), (-3560, 420, 2934), 32, mat("#1b1f24"), 24)
    p.pipe([(-3550, 300, 2290), (-3550, 300, 2150), (-3150, 300, 2150), (-3150, 0, 2150)], 14, mat(BRASS))  # gas line
    p.box(50, 70, 50, (-3150, 200, 2150), mat("#d64a2a"))
    p = Part("flue", "Flue", "venting", "#e9e9e2", [-700, 400, 0], "Takes the burnt gas outside. What it is made of depends on the boiler: read the installation instructions.", "as the maker says")
    p.pipe([(-3700, 800, 2600), (-3700, 1700, 2600), (-4650, 1700, 2600)], 60, n=20)
    p.rod((-4650, 1700, 2600), (-4700, 1700, 2600), 75, mat("#9aa3ad"), 20)   # terminal cap
    p = Part("pumps", "Circulators and tank", "equipment", "#3f6f4f", [600, 0, 600], "A circulator pump for each zone, and an expansion tank that takes up the water's swelling as it heats.", "2 zones (example)")
    for z in (2400, 2700):
        p.rod((-3250, 1000, z - 80), (-3250, 1000, z + 80), 70, None, 20)
        p.box(110, 110, 120, (-3150, 1000, z), mat("#2f5640"), bevel=6)       # motor
    p.rod((-3050, 290, 3050), (-3050, 710, 3050), 150, mat("#8f9aa5"), 28)    # expansion tank
    p.ball((-3050, 710, 3050), 150, mat("#8f9aa5")); p.ball((-3050, 290, 3050), 150, mat("#8f9aa5"))
    p.pipe([(-3050, 860, 3050), (-3050, 1000, 3050), (-3250, 1000, 3050)], 12, mat(COPPER))
    p = Part("supply-pipe", "Hot water out", "hot water", RED, [0, 400, 0], "Hot water from the boiler: to the baseboards along the outside wall, and to the coil in the air handler.", "3/4 in copper or PEX, about 80 C (example)")
    p.pipe([(-3440, 700, 2600), (-3250, 700, 2600), (-3250, 1000, 2600)], 25)
    p.pipe([(-3250, 1000, 2250), (-3250, 1000, 3050)], 25)                     # header across the circulators
    p.pipe([(-3250, 1000, 2250), (-3250, 300, 2250), (-3250, 300, -3300), (3250, 300, -3300)], 25)     # zone 1, to the baseboards
    p.pipe([(-3250, 1000, 2850), (-3250, 1200, 2850), (-360, 1200, 2850)], 25)                        # zone 2, to the coil
    p = Part("return-pipe", "Cooler water back", "hot water", BLUE, [0, 200, 0], "The water comes back cooler, having warmed the rooms, to be heated again.", "3/4 in, about 65 C (example)")
    p.pipe([(3250, 300, -3300), (3300, 180, -3300), (3300, 180, 3000), (-3600, 180, 3000), (-3600, 180, 2910)], 25)
    p.pipe([(-360, 1050, 2950), (-3300, 1050, 2950), (-3300, 500, 2950), (-3300, 500, 2850), (-3440, 500, 2850)], 25)
    p = Part("baseboards", "Baseboard heaters", "hot water", "#e9e2d0", [0, 200, -900], "Zone 1. Finned pipe in a low cover along the outside wall of each room. Room air rises through the fins by itself: no fan.", "5 lengths, about 1.5 m each")
    for x in BX:
        p.box(1100, 200, 80, (x, 150, -3380), bevel=6)
        for k in range(18): p.box(30, 6, 60, (x - 510 + k * 60, 252, -3380), mat("#7d7668"))   # top slots
        for dx in (-560, 560): p.box(20, 210, 90, (x + dx, 150, -3380), mat("#cfc6b0"))          # end caps
    p = Part("hydro-coil", "Heating coil and blower", "equipment", "#7fa8c9", [0, 300, 900], "Zone 2. A small air handler with a hot-water coil in it: the boiler's water heats air, which a blower sends through a short duct. The same cabinet can take a cooling coil.", "40,000 BTU/h coil (example)", [{"title": "Installation", "confidence": "not-found"}])
    p.box(520, 600, 600, (-100, 1150, 2900), bevel=8)
    p.box(440, 240, 10, (-100, 1020, 2595), mat("#6a93b4"))
    for i in range(5): p.box(380, 12, 10, (-100, 1220 + i * 40, 2597), mat(DARK))
    p = Part("coil-duct", "Duct from the coil", "supply", "#e07a2c", [0, 500, 0], "A short duct from the coil to two registers in the living space.", "300 x 200 mm")
    p.box(300, 500, 300, (-100, 1700, 2900)); p.box(3600, 200, 300, (1500, Y, 2900))
    p.box(20, 220, 320, (3300, Y, 2900), mat("#b35e1c"))
    for x in (1500, 3200): p.box(160, 180, 160, (x, Y + 60, 2900), mat("#c9b48e")); register(p, x, 2900, m=mat("#f4d9b0"))
    thermostat("one a zone (example)", "Each zone has its own thermostat. It starts that zone's circulator; the boiler fires to keep its water hot.", cable_to=(-3150, 1100))
    air("hot", [(-3250, 800, 2600), (-3250, 1000, 2600), (-3250, 1000, 2250), (-3250, 300, 2250), (-3250, 300, -3300), (3250, 300, -3300)])
    air("cool", [(3300, 180, -3300), (3300, 180, 3000), (-3600, 180, 3000), (-3600, 180, 2910)])
    air("hot", [(-3250, 1000, 2600), (-3250, 1000, 2850), (-3250, 1200, 2850), (-360, 1200, 2850)])
    air("cool", [(-360, 1050, 2950), (-3300, 1050, 2950), (-3300, 500, 2950), (-3440, 500, 2850)])
    for x in (1500, 3200): air("supply", [(-100, 1300, 2900), (-100, Y, 2900), (x, Y, 2900), (x, 2300, 2900), (x, 1700, 2900)])
    for x in BX: air("supply", [(x, 250, -3300), (x, 900, -3150), (x, 1700, -2700)])
    return "HVAC: boiler and heating coil"


BUILD = {"central-air": central_air, "heat-pump": heat_pump, "splits": splits, "boiler": boiler}
if SYSTEM not in BUILD: sys.exit("system is one of " + ", ".join(BUILD))
title = BUILD[SYSTEM]()
scene["id"] = "hvac-detailed-" + SYSTEM; scene["size"] = 0.6; scene["title"] = title
scene["sim"] = "sim.json"  # written beside the model by sim_hvac.py: python sim_hvac.py <system> <its folder> --frame-s 40
scene["note"] = ("An example made for the VR Portal: the detailed version of models/example-hvac, not a real house, and its "
                 "equipment is not real equipment. Made by models/hvac-detailed/make_hvac.py and scripts/blender_to_model.py: "
                 "change those, not this.")
bpy.ops.wm.save_as_mainfile(filepath=out)
print("HVAC_OK %s: %d parts, %d objects -> %s" % (SYSTEM, ORDER[0], len(scene.objects), out))
