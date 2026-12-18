# Run: blender -b -P blender_fix_holes.py -- <in.stl> <out.stl>
# Fills the motor plate's four 4 mm holes (a 32 mm square) and cuts them again on a 31 mm square (NEMA 17), about the
# same centre as the 24.4 mm hole, with exact booleans. Worked near the origin for precision; tiny seams merged after.
import bpy, sys, bmesh
args = sys.argv[sys.argv.index('--') + 1:]
src, out = args
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.stl_import(filepath=src)
foot = bpy.context.selected_objects[0]
bpy.context.view_layer.objects.active = foot
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.0005); bpy.ops.object.mode_set(mode='OBJECT')
bm=bmesh.new(); bm.from_mesh(foot.data); print('START',round(bm.calc_volume(),1),sum(1 for e in bm.edges if not e.is_manifold)); bm.free()
import mathutils
OFF = mathutils.Vector((1011.21, 948.23, 22.0))
foot.data.transform(mathutils.Matrix.Translation(-OFF))
CX, Y0, Y1 = 0.0, 944.48 - OFF.y, 951.98 - OFF.y

def cyl(name, x, z, r, y0, y1):
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=y1 - y0, location=(x, (y0 + y1) / 2, z), rotation=(1.5707963, 0, 0))
    o = bpy.context.active_object; o.name = name; return o

def boolean(target, tool, op):
    m = target.modifiers.new(name=tool.name, type='BOOLEAN'); m.operation = op; m.object = tool; m.solver = 'EXACT'; m.use_hole_tolerant = True
    bpy.context.view_layer.objects.active = target; bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.data.objects.remove(tool, do_unlink=True)
    bm=bmesh.new(); bm.from_mesh(target.data); import mathutils
    ys=[v.co.y for v in bm.verts]; print('STEP',op,round(bm.calc_volume(),1),round(min(ys),2),round(max(ys),2), sum(1 for e in bm.edges if not e.is_manifold)); bm.free()

for sx in (-1, 1):
    for z in (6.0, 38.0):
        boolean(foot, cyl('plug', CX + 16 * sx, z - OFF.z, 2.3, Y0 - 0.02, Y1 + 0.02), 'UNION')   # fill the old hole (2.3 > 2: no thin ring left)
for sx in (-1, 1):
    for z in (6.5, 37.5):
        boolean(foot, cyl('hole', CX + 15.5 * sx, z - OFF.z, 2.0, Y0 - 5, Y1 + 5), 'DIFFERENCE')
bpy.context.view_layer.objects.active = foot
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=0.01); bpy.ops.mesh.dissolve_degenerate(threshold=0.01); bpy.ops.mesh.select_all(action='DESELECT'); bpy.ops.mesh.select_non_manifold(); bpy.ops.mesh.fill_holes(sides=0); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.quads_convert_to_tris(); bpy.ops.object.mode_set(mode='OBJECT')
foot.data.transform(mathutils.Matrix.Translation(OFF))
bpy.ops.object.select_all(action='DESELECT'); foot.select_set(True)
bpy.ops.wm.stl_export(filepath=out, export_selected_objects=True, ascii_format=False)
bm=bmesh.new(); bm.from_mesh(foot.data)
import collections
bad=[e for e in bm.edges if not e.is_manifold]
print('BADLEN',len(bad),'wire',sum(1 for e in bad if not e.link_faces),'one',sum(1 for e in bad if len(e.link_faces)==1),'many',sum(1 for e in bad if len(e.link_faces)>2))
for e in bad[:8]:
    c=(e.verts[0].co+e.verts[1].co)/2; print('BAD',round(c.x-CX-OFF.x,2),round(c.y,2),round(c.z,2),round(e.calc_length(),4),len(e.link_faces))
print('DONE', len(foot.data.polygons))
