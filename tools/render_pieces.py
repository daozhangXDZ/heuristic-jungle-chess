"""Run with Blender 5.x -b -t 6 -P tools/render_pieces.py.
Original models. One transparent orthographic portrait per species."""
import bpy
import os
import sys
from mathutils import Vector, Euler
from math import pi, sin, cos, sqrt

TAU=2*pi
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=16
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.resolution_x=scene.render.resolution_y=360
scene.render.resolution_percentage=100
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.54,.61,.77,1)
scene.world.node_tree.nodes.get('Background').inputs[1].default_value=.8
bpy.ops.object.camera_add(location=(0,-12,1.2))
cam=bpy.context.object
scene.camera=cam
cam.data.type='ORTHO'
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
def light(pos,energy,size,color):
    bpy.ops.object.light_add(type='AREA',location=pos)
    ob=bpy.context.object
    ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()
    ob.data.energy=energy
    ob.data.shape='DISK'
    ob.data.size=size
    ob.data.color=color
light((-3.5,-4,6),650,4.5,(1,.87,.7))
light((4,-4,1.5),275,4,(.70,.83,1))
light((1,2.5,4.5),780,3.5,(1,.88,.62))
light((-2,-1,-3),75,3,(1,.64,.49))
colors={}
def material(c):
    if c not in colors:
        m=bpy.data.materials.new(c)
        m.use_nodes=True
        bs=m.node_tree.nodes.get('Principled BSDF')
        rgb=[(int(c[i:i+2],16)/255)**2.2 for i in (0,2,4)]+[1]
        bs.inputs['Base Color'].default_value=rgb
        bs.inputs['Roughness'].default_value=.24 if c==eye else .46
        bs.inputs['Specular IOR Level'].default_value=.32 if c==eye else .21
        if c==glint:
            bs.inputs['Emission Color'].default_value=(1,1,1,1)
            bs.inputs['Emission Strength'].default_value=1.5
        colors[c]=m
    return colors[c]
def finish(o,c):
    o.data.materials.append(material(c))
    for f in o.data.polygons: f.use_smooth=True
    return o
def ball(c,x,y,z,w,d,h,a=0,shape=1):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32,location=(x,y,z))
    o=bpy.context.object
    if shape!=1:
        for v in o.data.vertices:
            v.co=Vector([abs(u)**shape*(1 if u>0 else -1) for u in v.co])
    o.scale=(w,d,h)
    o.rotation_euler[1]=a
    return finish(o,c)
def mesh(c,vs,faces,smooth=2):
    data=bpy.data.meshes.new('sculpt')
    data.from_pydata(vs,[],faces)
    o=bpy.data.objects.new('sculpt',data)
    bpy.context.collection.objects.link(o)
    if smooth:
        mod=o.modifiers.new('round','SUBSURF')
        mod.levels=mod.render_levels=smooth
    return finish(o,c)
def tuft(c,levels,n=16):
    vs=[];fs=[]
    for j,(x,y,z,w,d) in enumerate(levels):
        for i in range(n):
            a=TAU*i/n
            vs.append((x+w*cos(a),y+d*sin(a),z))
            k=j*n+i; l=j*n+(i+1)%n
            if j: fs.append((k-n,l-n,l,k))
    fs.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
    return mesh(c,vs,fs)
def stroke(c,pts,r=.03):
    curve=bpy.data.curves.new('stroke','CURVE')
    curve.dimensions='3D';curve.resolution_u=6;curve.bevel_depth=r;curve.bevel_resolution=4;curve.use_fill_caps=True
    path=curve.splines.new('BEZIER')
    path.bezier_points.add(len(pts)-1)
    for b,pt in zip(path.bezier_points,pts):
        b.co=pt[:3];b.radius=pt[3] if len(pt)==4 else 1
        b.handle_left_type=b.handle_right_type='AUTO'
    o=bpy.data.objects.new('stroke',curve)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material(c))
    return o
cream='FFF0CE'; white='FFF9F0'; brown='542415'; cocoa='331911'; ink='211522'; eye='10091A'; glint='FFFDFC'; pink='FF6973'
def ears(c,x,z,r,inner):
    for s in [-1,1]:
        ball(c,x*s,-.03,z,r,r*.55,r,-s*.3)
        ball(inner,x*s,-.115,z,r*.72,r*.46,r*.75,-s*.3)
def pointed(c,inside,x=.88):
    for s in [-1,1]:
        tuft(c,[(.5*s,.02,.27,.48,.34),(.61*s,-.02,.68,.39,.285),(x*s,.01,1.27,.13,.13),(x*s,-.01,1.29,.03,.03)])
        tuft(inside,[(.59*s,-.22,.49,.29,.105),(.64*s,-.24,.76,.2,.065),((x-.025)*s,-.118,1.119,.04,.03)])
def eyes(x=.45,y=-.76,z=-.04,w=.122,h=.166,brows=0):
    for s in [-1,1]:
        ball(eye,s*x,y,z,w,.087,h,-.07*s)
        ball(glint,s*x-.033,y-.08,z+.057,.041,.018,.044)
        if brows:
            ball(ink,s*x*.94,y+.025,z+.235,.165,.057,.056,-brows*s)
def snout(c=cream,nose=cocoa,w=.31,z=-.36,ny=-1.05):
    for s in [-1,1]:
        ball(c,.169*s,ny+.232,z,w,.216,.254,.09*s)
    ball(nose,0,ny,z+.132,.153,.097,.098,shape=.84)
    stroke(cocoa,[(0,ny-.013,z+.125),(0,ny-.013,z-.015)],.022)
    for s in [-1,1]:
        stroke(cocoa,[(0,ny-.013,z-.013),(.09*s,ny-.002,z-.062),(.19*s,ny+.022,z-.04,.36)],.023)
def head(c,w=1,d=.81,h=.84,z=-.01):
    ball(c,0,0,z,w,d,h,shape=.87)
def mouse():
    c='AC9AC6'
    ears(c,.77,.62,.56,'FF8798')
    head(c,.91,.79,.825)
    for s in [-1,1]:
        ball('FC8090',s*.578,-.639,-.26,.143,.049,.071)
        for i in [0,1]:
            stroke('5D4768',[(.32*s,-.954,-.389),(.72*s,-.86,-.37-i*.075),(.963*s,-.77,-.293-i*.206,.22)],.012)
    eyes(.383,-.742,.022,.14,.179)
    ball(white,0,-.872,-.614,.121,.084,.134,shape=.61)
    snout(cream,'EC4568',.263,-.343)
def cat():
    c='FFF1D7'
    pointed('F99331','F77972')
    head(c,1,.788,.825)
    for s in [-1,1]:
        for i in range(2):
            stroke(brown,[(.385*s,-.927,-.357),(.748*s,-.705,-.31-i*.105),(1.085*s,-.522,-.22-i*.269,.33)],.016)
        ball('FFA065',s*.654,-.602,-.253,.129,.048,.066)
    for i in [-1,0,1]:
        ball('EE7C21',i*.223,-.426,.636,.082,.194,.203,-i*.21)
    eyes(.423,-.726,.013,.131,.171)
    snout(white,'D04451',.291,-.324,-1.018)
def dog():
    c='D27825'; d='733214'
    head(c,.94,.784,.858)
    for s in [-1,1]:
        ball(d,.898*s,-.05,.073,.34,.344,.731,-s*.251,shape=.84)
    ball('FFF0D5',0,-.618,-.037,.34,.22,.61)
    ball(d,-.447,-.598,.085,.304,.19,.372,-.23)
    eyes(.393,-.779,.008)
    ball(cocoa,0,-.837,-.497,.232,.116,.199)
    ball('FF5667',0,-.947,-.585,.137,.089,.211,shape=.77)
    snout(cream,ink,.342,-.315,-1.098)
def wolf():
    c='677BA0';d='3D4B6A'
    pointed(d,'AE6471',.792)
    head(c)
    for s in [-1,1]:
        tuft(c,[(.53*s,0,-.679,.228,.192),(.685*s,-.023,-.381,.461,.338),(1.105*s,.04,.067,.102,.066)])
        ball('E5EDF7',.491*s,-.576,-.386,.513,.186,.303,-s*.365)
    tuft(d,[(0,-.804,-.197,.057,.027),(0,-.799,.137,.196,.056),(0,-.682,.635,.42,.085),(0,-.375,.84,.199,.043)])
    eyes(.427,-.778,.012,.118,.143,.34)
    snout('F9F6E9',ink,.311,-.342,-1.095)
def leopard():
    c='FFBD1F';d='491D12'
    ears(d,.689,.605,.335,'EA7622')
    head(c)
    for s in [-1,1]:
        for x,y,z,r in [(.662,-.53,.447,.113),(.839,-.445,.228,.09),(.883,-.359,-.019,.103),(.773,-.519,-.26,.087),(.261,-.648,.515,.081)]:
            ball(d,x*s,y,z,r,r*.72,r*.91,s*.22)
        ball(cream,s*.41,-.72,-.08,.225,.063,.23)
    ball(d,0,-.73,.388,.097,.066,.119)
    eyes(.418,-.782,.026)
    snout(cream,ink)
    for s in [-1,1]:
        for x,z in [(.231,-.357),(.32,-.423),(.261,-.466)]:
            ball(brown,x*s,-1.028+.1*(x-.2),z,.024,.023,.024)
def tiger():
    c='FF8009';d='341716'
    ears(d,.714,.636,.334,'F9A141')
    head(c,1.038,.84,.9)
    for s in [-1,1]:
        ball(cream,.543*s,-.594,-.413,.469,.187,.27,-s*.353)
        for j in range(2):
            z=.183-.313*j
            stroke(d,[(1.016*s,-.11,z+.06),(s*.893,-.481,z),(.645*s,-.683,z-.013,.04)],.106)
        ball(cream,.421*s,-.764,-.041,.208,.065,.251)
    for s in [-1,0,1]:
        stroke(d,[(.44*s,-.311,.769),(.321*s,-.598,.59),(.191*s,-.802,.195+.133*abs(s),.029)],.107)
    eyes(.427,-.816,-.021,.116,.148,.33)
    snout(white,d,.33,-.394,-1.09)
def lion():
    c='FFAA1B'
    ball('A3310F',0,.16,-.056,1.255,.634,1.277)
    for j in range(12):
        a=TAU*j/12
        ball('C73D08' if j not in (0,1,11) else 'DE4D08',sin(a)*1.008,.023,cos(a)*1.014-.061,.392,.457,.48,a,shape=.89)
    for s in [-1,1]:
        ball(c,.721*s,-.434,.638,.31,.225,.318)
        ball('923516',.715*s,-.571,.651,.22,.128,.214)
    ball(c,0,-.35,-.046,.968,.797,.893,shape=.876)
    for s in [-1,1]:
        ball(cream,s*.426,-1.029,-.095,.211,.078,.228)
    tuft('E04C08',[(.073,-.977,.36,.063,.021),(-.072,-.88,.546,.306,.154),(-.009,-.628,.929,.507,.29),(.353,-.522,1.237,.084,.107)])
    eyes(.422,-1.103,-.041,.121,.146,.36)
    ball(cream,0,-1.018,-.599,.385,.176,.213)
    snout(cream,cocoa,.343,-.377,-1.386)
def elephant():
    c='83B3D8'
    for s in [-1,1]:
        ball('7099C8',.931*s,.037,.095,.657,.37,.853,s*.163,shape=.846)
        ball('E78896',.979*s,-.143,.092,.456,.24,.677,s*.163)
    head(c,.96,.856,.987,.05)
    eyes(.473,-.791,.005,.12,.16)
    for s in [-1,1]:
        stroke(white,[(s*.349,-.646,-.479),(s*.493,-1.012,-.591,.773),(s*.625,-1.121,-.329,.029)],.149)
        ball('47618A',s*.475,-.78,.304,.132,.046,.041,-s*.15)
    stroke(c,[(0,-.684,-.078,1.12),(0,-.994,-.507,.924),(-.006,-1.121,-.948,.697),(-.29,-1.175,-1.039,.56),(-.405,-1.24,-.847,.647)],.29)
    ball('487699',-.411,-1.252,-.835,.104,.116,.046,-.15)
    for z in [-.35,-.535]:
        y=-1.234-(abs(z)-.35)*.29
        stroke('648DB7',[(-.149,y+.018,z,.04),(0,y-.026,z-.033),(.149,y+.018,z,.04)],.022)

species=[mouse,cat,dog,wolf,leopard,tiger,lion,elephant]
outdir=os.getenv('PIECE_OUTPUT','/tmp/dsq-pieces')
os.makedirs(outdir,exist_ok=True)
for i,maker in enumerate(species,1):
    if '--' in sys.argv and str(i) not in sys.argv[sys.argv.index('--')+1:]: continue
    for o in list(scene.objects):
        if o.type in ['CURVE','MESH']: bpy.data.objects.remove(o,do_unlink=True)
    maker()
    bpy.context.view_layer.update()
    # Frame the entire silhouette with a consistent optical margin.
    deps=bpy.context.evaluated_depsgraph_get()
    inv=cam.rotation_euler.to_matrix().inverted()
    pts=[]
    for ob in scene.objects:
        if ob.type not in ['MESH','CURVE']: continue
        ev=ob.evaluated_get(deps)
        me=ev.to_mesh()
        pts.extend(inv @ (ob.matrix_world @ v.co) for v in me.vertices)
        ev.to_mesh_clear()
    left,right=min(p.x for p in pts),max(p.x for p in pts)
    bot,top=min(p.y for p in pts),max(p.y for p in pts)
    cam.data.ortho_scale=max(top-bot,right-left)*1.028
    cam.location=inv.inverted() @ Vector(((left+right)/2,(top+bot)/2,12))
    scene.render.filepath=os.path.join(outdir,f'{i}.png')
    bpy.ops.render.render(write_still=True)
