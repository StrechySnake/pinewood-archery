"""Models the bow, arrow, range furniture and trees; writes assets/models.bin + models.json"""
import bpy, bmesh, numpy as np, math, json, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
OUT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','assets'))
rng=np.random.default_rng(3); blob=bytearray(); index={}
def emit(name,pos,nor,uv,col,idx):
    # everything is written Y-up: (x,y,z)blender -> (x,z,-y)
    f=lambda a:np.stack([a[:,0],a[:,2],-a[:,1]],1)
    e={'n':len(pos),'i':len(idx)}
    for k,a in (('position',f(pos).astype('<f4')),('normal',np.round(f(nor)*127).clip(-127,127).astype('i1')),('uv',uv.astype('<f4')),('color',(np.clip(col,0,1)*255).astype('u1')),('index',np.asarray(idx).astype('<u4'))):
        while len(blob)%4: blob.append(0)
        e[k]=len(blob); blob.extend(a.tobytes())
    index[name]=e; print(f'{name:14s} {len(idx)//3:6d} tris')
MAT={}
def mat(name,c):
    m=bpy.data.materials.new(name); MAT[name]=c; return m
bpy.ops.wm.read_factory_settings(use_empty=True)
# materials are grouped into runtime shaders by suffix: _m metal, _s satin, _r rough
for n,c in {'riser_m':(.012,.03,.085),'alu_m':(.5,.5,.52),'dark_m':(.02,.02,.022),'carbon_s':(.012,.012,.014),'grip_r':(.10,.045,.02),'rubber_r':(.015,.015,.016),'red_s':(.55,.02,.02),
 'wood_r':(.23,.14,.075),'wood2_r':(.17,.10,.055),'foam_r':(.34,.29,.2),'foam2_r':(.27,.22,.145),'leather_r':(.085,.038,.018),'white_r':(.75,.75,.72),'nock_s':(.9,.25,.02),'vane_s':(.95,.75,.05),'vane2_s':(.85,.85,.85),'rock_r':(.17,.17,.155),'roof_r':(.075,.06,.05),'glow_s':(1.,.12,.03)}.items(): mat(n,c)
objs=[]
def link(me,name,m,mods=()):
    o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); me.materials.append(bpy.data.materials[m]); objs.append(o); return o
def bev(o,w,s=2,ang=40):
    b=o.modifiers.new('b','BEVEL'); b.width=w; b.segments=s; b.limit_method='ANGLE'; b.angle_limit=math.radians(ang); b.harden_normals=False; return o
def box(sx,sy,sz,loc,m,rot=(0,0,0),b=.003):
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(sx,sy,sz),verts=bm.verts); me=bpy.data.meshes.new('b'); bm.to_mesh(me); o=link(me,'box',m); o.location=loc; o.rotation_euler=rot
    return bev(o,b,1) if b else o
def cyl(p,q,r,m,r2=None,k=16,b=0):
    p,q=Vector(p),Vector(q); d=q-p; bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=k,radius1=r,radius2=r if r2 is None else r2,depth=d.length); me=bpy.data.meshes.new('c'); bm.to_mesh(me); o=link(me,'cyl',m)
    o.matrix_world=Matrix.Translation((p+q)/2)@d.to_track_quat('Z','Y').to_matrix().to_4x4()
    return bev(o,b) if b else o
def loft(rings,m,caps=True):
    k=len(rings[0]); v=[tuple(p) for r in rings for p in r]; f=[[i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j] for i in range(len(rings)-1) for j in range(k)]
    if caps: f+=[list(range(k))[::-1],[(len(rings)-1)*k+j for j in range(k)]]
    me=bpy.data.meshes.new('l'); me.from_pydata(v,[],f); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); return link(me,'loft',m)
def torus(c,R,r,m,k=28,j=8,axis='y'):
    rings=[]
    for a in range(k+1):
        t=2*math.pi*a/k; rings.append([(c[0]+(R+r*math.cos(u))*math.cos(t),c[1]+r*math.sin(u),c[2]+(R+r*math.cos(u))*math.sin(t)) for u in np.arange(j)*2*math.pi/j])
    return loft(rings,m,False)
def smooth(x,xs,ys): 
    i=min(len(xs)-2,max(0,np.searchsorted(xs,x)-1)); t=np.clip((x-xs[i])/(xs[i+1]-xs[i]),0,1); t=t*t*(3-2*t); return ys[i]+(ys[i+1]-ys[i])*t
def flush(name,ao=.25,jitter=0,rays=40,origin=None):
    """join current objects, compute ray-traced AO per corner-vertex, export"""
    global objs
    dg=bpy.context.evaluated_depsgraph_get(); P=[];N=[];U=[];C=[];S=[]
    for o in objs:
        oe=o.evaluated_get(dg); me=bpy.data.meshes.new_from_object(oe); mw=o.matrix_world if o.matrix_world!=Matrix() else o.matrix_basis
        me.transform(mw); bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
        me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(38))
        mn=me.materials[0].name; c=np.array(MAT[mn])*(1+rng.normal(0,jitter)); kind={'m':0,'s':1,'r':2}[mn[-1]]
        cn=me.corner_normals
        for l in me.loops:
            p=me.vertices[l.vertex_index].co; P.append(p[:]); N.append(cn[l.index].vector[:]); C.append((*c,kind/2))
    P=np.array(P);N=np.array(N);C=np.array(C); 
    key=np.round(np.hstack([P*1e5,N*60,C*200])).astype(np.int64); _,ix,inv=np.unique(key,axis=0,return_index=True,return_inverse=True); inv=inv.ravel()
    p,n,c=P[ix],N[ix],C[ix].copy(); tris=inv.reshape(-1,3); tris=tris[(tris[:,0]!=tris[:,1])&(tris[:,1]!=tris[:,2])&(tris[:,0]!=tris[:,2])]
    bv=BVHTree.FromPolygons(p.tolist(),tris.tolist()); d=rng.normal(size=(rays,3)); d/=np.linalg.norm(d,axis=1)[:,None]
    for i in range(len(p)):
        nn=Vector(n[i]); q=Vector(p[i])+nn*ao*.004; h=0;w=0
        for r in d:
            r=Vector(r); k=r.dot(nn)
            if k<0: r=-r;k=-k
            w+=k; hit=bv.ray_cast(q,r,ao)
            if hit[0] is not None: h+=k*(1-hit[3]/ao)
        c[i,:3]*=(1-.8*h/max(w,1e-6))
    # sRGB-encode the colour for 8-bit storage
    c[:,:3]=np.clip(c[:,:3],0,1)**(1/2.2)
    # triplanar-ish UV for wood grain / noise
    a=np.abs(n); u=np.where(a[:,:1]>.7,p[:,1:2],p[:,:1]); v=np.where(a[:,2:]>.7,p[:,1:2],p[:,2:]); emit(name,p,n,np.hstack([u,v]),c,tris.ravel())
    for o in objs: bpy.data.objects.remove(o,do_unlink=True)
    objs=[]

# ---------- riser (origin = arrow rest; forward = +Y, up = +Z; right-handed) ----------
Z=np.array([-.3575,-.315,-.25,-.17,-.115,-.06,-.02,.012,.05,.13,.19,.235,.2775])
Yc=[.040,.040,.036,.024,.012,.010,.012,.010,.006,.016,.030,.040,.040]
Dp=[.042,.040,.036,.040,.040,.030,.036,.044,.038,.036,.036,.040,.042]
X0=[-.021,-.021,-.015,-.013,-.013,-.012,-.013,.0045,.0055,.0055,-.004,-.02,-.021]
X1=[.021,.021,.016,.016,.016,.013,.017,.026,.027,.026,.022,.021,.021]
rings=[]
for z in np.linspace(Z[0],Z[-1],64):
    y,d,a,b=(smooth(z,Z,np.array(q)) for q in (Yc,Dp,X0,X1)); h=d/2; ch=.0035
    rings.append([(a+ch,y-h,z),(b-ch,y-h,z),(b,y-h+ch,z),(b,y+h-ch,z),(b-ch,y+h,z),(a+ch,y+h,z),(a,y+h-ch,z),(a,y-h+ch,z)])
r=loft(rings,'riser_m')
bm=bmesh.new()
def slot(z0,z1,y0,y1,w):
    n=10; pts=[]; a=math.atan2(y1-y0,z1-z0)
    for i in range(n+1): t=math.pi*i/n+a; pts.append((y1-w*math.sin(t-a)*0+w*math.cos(t+math.pi/2-2*a+0)*-1 if 0 else y1+w*math.cos(math.pi*i/n),z1+w*math.sin(math.pi*i/n)))
    for i in range(n+1): pts.append((y0-w*math.cos(math.pi*i/n),z0-w*math.sin(math.pi*i/n)))
    A=[bm.verts.new((-.08,y,z)) for y,z in pts]; B=[bm.verts.new((.08,y,z)) for y,z in pts]; bm.faces.new(A); bm.faces.new(B[::-1]); k=len(pts)
    for i in range(k): bm.faces.new((A[i],B[i],B[(i+1)%k],A[(i+1)%k]))
for s in [(-.295,-.26,.040,.037,.0095),(-.235,-.20,.035,.029,.0095),(-.178,-.15,.026,.019,.009),(.065,.10,.008,.012,.008),(.125,.155,.0155,.022,.0085),(.18,.21,.029,.036,.009)]: slot(*s)
bmesh.ops.recalc_face_normals(bm,faces=bm.faces); cm=bpy.data.meshes.new('cut'); bm.to_mesh(cm); cut=bpy.data.objects.new('cut',cm); bpy.context.collection.objects.link(cut)
bo=r.modifiers.new('x','BOOLEAN'); bo.operation='DIFFERENCE'; bo.object=cut; bo.solver='EXACT'; bev(r,.0012,1,50)
# grip
rings=[]
for i in range(15):
    t=i/14; z=-.03-.105*t; w=.0125+.004*math.sin(t*3)+.004*t; d0=-.022-.012*math.sin(t*math.pi*.9)-.012*t*t; d1=.016+.004*t
    rings.append([((w if abs(math.cos(a))<9 else 0)*math.copysign(abs(math.cos(a))**.7,math.cos(a)),(d0+d1)/2+(d1-d0)/2*math.copysign(abs(math.sin(a))**.8,math.sin(a)),z) for a in np.arange(16)*math.pi/8])
loft(rings,'grip_r')
for z,s in ((.262,1),(-.342,-1)):
    cyl((0,.058,z),(0,.070,z),.0105,'alu_m',b=.0015); cyl((0,.068,z),(0,.074,z),.006,'dark_m',k=6); box(.040,.020,.036,(0,.018,z),'dark_m',b=.003)
# plunger, rest, clicker
cyl((.004,.012,.0),(.036,.012,.0),.0045,'alu_m',b=.0008); cyl((.030,.012,0),(.042,.012,0),.0065,'dark_m',k=14); cyl((-.001,.012,-.0045),(.006,.012,-.0045),.0006,'alu_m',k=6)
box(.0006,.004,.075,(-.0032,.030,.030),'alu_m',b=0)
# sight frame
box(.006,.19,.012,(.034,.09,.055),'dark_m',b=.001); box(.014,.03,.024,(.030,.01,.055),'dark_m'); box(.008,.010,.175,(.034,.182,.075),'alu_m',b=.001); 
for i in range(17): box(.0085,.0104,.0008 if i%4 else .0016,(.034,.182,.0+.0095*i),'dark_m',b=0)
# stabilisers
cyl((0,.03,-.175),(0,.15,-.178),.0095,'carbon_s',b=.001); cyl((0,.145,-.178),(0,.168,-.178),.0135,'alu_m',b=.002); cyl((0,.165,-.178),(0,.86,-.186),.0075,'carbon_s'); cyl((0,.86,-.186),(0,.885,-.186),.0095,'rubber_r',b=.002); cyl((0,.885,-.186),(0,.93,-.1865),.014,'alu_m',b=.002)
for s in(1,-1): cyl((0,.156,-.178),(s*.19,-.11,-.215),.0065,'carbon_s'); cyl((s*.19,-.11,-.215),(s*.202,-.127,-.2173),.0085,'rubber_r',b=.002); cyl((s*.202,-.127,-.2173),(s*.222,-.155,-.221),.0135,'alu_m',b=.002)
flush('riser',.12)
# sight block and aperture (origin = aperture centre, sits at y=+.182)
torus((0,0,0),.0062,.0008,'dark_m'); cyl((.0068,0,0),(.026,0,0),.0013,'dark_m',k=8); box(.018,.016,.022,(.034,0,0),'dark_m',b=.002); cyl((.043,0,0),(.054,0,0),.006,'alu_m',b=.001)
flush('sight',.02)
bm=bmesh.new(); bmesh.ops.create_uvsphere(bm,u_segments=10,v_segments=8,radius=.0008); me=bpy.data.meshes.new('d'); bm.to_mesh(me); link(me,'dot','glow_s'); 
for a in range(3):
    t=a*2*math.pi/3+math.pi/2; cyl((0,0,0),(.0062*math.cos(t),0,.0062*math.sin(t)),.00018,'dark_m',k=4)
flush('dot',.001)
# ---------- arrow (origin = nock groove, tip along +Y) ----------
L=.735; R=.0028
cyl((0,.012,0),(0,L-.03,0),R,'carbon_s',k=8); cyl((0,L-.03,0),(0,L-.012,0),R*1.02,'alu_m',k=8); cyl((0,L-.012,0),(0,L,0),R*1.02,'alu_m',.0004,k=8); cyl((0,.004,0),(0,.013,0),R*.85,'nock_s',R*1.02,k=8)
for s in(1,-1): box(.0012,.012,.004,(s*.0021,.0,0),'nock_s',b=0)
cyl((0,.10,0),(0,.13,0),R*1.03,'vane_s',k=8)
for a in range(3):
    t=a*2*math.pi/3+math.pi/2; K=7; v=[];f=[]
    for i in range(K):
        u=i/(K-1); y=.03+.045*u; h=.0085*math.sin(math.pi*min(1,(1-u)*.62+.0))**.8 if u>0 else .0078; h=.0085*(1-u)**.55
        for j in range(3):
            q=j/2; tt=t+q*q*.55; rr=R+h*q; v.append((rr*math.cos(tt),y,rr*math.sin(tt)))
    for i in range(K-1):
        for j in range(2): f.append([i*3+j,i*3+j+1,(i+1)*3+j+1,(i+1)*3+j])
    me=bpy.data.meshes.new('v'); me.from_pydata(v,[],f); link(me,'v','vane_s' if a==0 else 'vane2_s')
flush('arrow',.004)
# ---------- quiver ----------
rings=[]
for i in range(9):
    t=i/8; z=-.46*t; s=1-.22*t
    rings.append([(.055*s*math.copysign(abs(math.cos(a))**.75,math.cos(a)),.038*s*math.copysign(abs(math.sin(a))**.75,math.sin(a)),z) for a in np.arange(20)*math.pi/10])
o=loft(rings,'leather_r'); bm=bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); bm.faces.remove(bm.faces[-2]); bm.to_mesh(o.data); so=o.modifiers.new('s','SOLIDIFY'); so.thickness=.004
box(.13,.012,.045,(0,.045,-.05),'dark_m'); box(.1,.088,.02,(0,0,-.03),'grip_r'); box(.09,.075,.02,(0,0,-.33),'grip_r'); flush('quiver',.1)
# ---------- target butt: stacked foam strips in a frame, leaning 15 degrees ----------
tilt=math.radians(15); TM=Matrix.Rotation(-tilt,4,'X')
def T(o): o.matrix_world=TM@o.matrix_basis; return o
def place(o):
    bpy.context.view_layer.update(); o.matrix_world=TM@o.matrix_world
n0=len(objs)
for i in range(26):
    z=-.65+.05*(i+.5); box(1.3+rng.normal(0,.004),.2+rng.normal(0,.003),.0485,(rng.normal(0,.003),.102+rng.normal(0,.0015),z),'foam_r' if i%2 else 'foam2_r',b=.004)
for s in(1,-1): box(.05,.23,1.42,(s*.68,.105,0),'wood_r',b=.006)
box(1.42,.23,.045,(0,.105,.69),'wood_r',b=.006); box(1.42,.23,.045,(0,.105,-.69),'wood_r',b=.006)
for o in objs[n0:]: place(o)
for s in(1,-1):
    box(.07,.07,2.15,(s*.60,.10,-.33),'wood2_r',(-tilt,0,0),.006).location=(s*.76,.17,-.30); box(.06,.06,2.0,(s*.76,.72,-.40),'wood2_r',(.42,0,0),.006); box(.045,.62,.06,(s*.76,.42,-.95),'wood2_r',b=.005)
box(1.6,.05,.07,(0,-.02,-.86),'wood2_r',b=.005); flush('butt',.5,.1)
# ---------- notice board ----------
for s in(1,-1): box(.09,.09,2.35,(s*.92,.03,1.1),'wood2_r',b=.01)
box(1.76,.035,1.16,(0,.03,1.42),'wood_r',b=.004)
for z in(.80,2.04): box(1.84,.07,.07,(0,.015,z),'wood2_r',b=.008)
for s in(1,-1):
    for i in range(5): box(2.3,.13,.018,(0,.03+s*(.055+i*.095),2.52-i*.055),'roof_r',(-s*.52,0,0),.003)
    box(.05,.05,.5,(s*.75,.03,2.22),'wood2_r',(0,s*.8,0),.005)
flush('board',.5,.12)
# ---------- bow stand / bench / post / scope ----------
for i in range(3): box(1.6,.12,.045,(0,-.14+.14*i,.45),'wood_r',b=.008)
for s in(1,-1): box(.09,.36,.40,(s*.6,0,.21),'wood2_r',b=.01)
flush('bench',.4,.1)
box(.10,.10,1.0,(0,0,.4),'wood_r',b=.012); box(.106,.106,.05,(0,0,.86),'white_r',b=.012); flush('post',.3,.05)
cyl((0,-.17,1.42),(0,.16,1.42),.035,'dark_m',.04,k=24,b=.004); cyl((0,.16,1.42),(0,.22,1.42),.046,'dark_m',k=24,b=.003); cyl((0,-.17,1.42),(0,-.23,1.46),.022,'rubber_r',k=18,b=.003); cyl((0,0,1.32),(0,0,1.39),.018,'alu_m',k=12)
for a in range(3): t=a*2.094+.5; cyl((0,0,1.33),(.42*math.cos(t),.42*math.sin(t),0),.012,'dark_m',.009,k=8)
flush('scope',.2)
# ---------- rocks, log, stump ----------
from mathutils import noise
for k in range(3):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=4,radius=1); off=Vector((k*9.1,3,1))
    for v in bm.verts:
        q=v.co.copy(); d=1+.45*noise.noise(q*.9+off)+.16*noise.noise(q*2.6+off)+.05*noise.noise(q*7+off); c=noise.cell_vector(q*1.5+off); v.co=q*d; v.co.z*=.62; v.co+=Vector(c)*.03
    me=bpy.data.meshes.new('r'); bm.to_mesh(me); o=link(me,'r','rock_r'); dm=o.modifiers.new('d','DECIMATE'); dm.ratio=.3; flush(f'rock{k}',.8)

# ================= trees (written directly, foliage normals are bent outward) =================
class G:
    def __init__(s): s.p=[];s.n=[];s.u=[];s.c=[];s.i=[];s.k=0
    def add(s,p,n,u,c,i): s.p.append(np.asarray(p,float));s.n.append(np.asarray(n,float));s.u.append(np.asarray(u,float));s.c.append(np.asarray(c,float));s.i.append(np.asarray(i).ravel()+s.k);s.k+=len(p)
    def out(s,name):
        n=np.concatenate(s.n); n/=np.linalg.norm(n,axis=1)[:,None]+1e-9; emit(name,np.concatenate(s.p),n,np.concatenate(s.u),np.concatenate(s.c),np.concatenate(s.i))
def tube(g,pts,rad,k=9,vs=1.2,us=2,flare=0,ph=0,shade=lambda z:1):
    pts=np.array(pts,float); P=[];N=[];U=[];C=[];I=[]; L=0
    for i,(p,r) in enumerate(zip(pts,rad)):
        d=pts[min(i+1,len(pts)-1)]-pts[max(i-1,0)]; d/=np.linalg.norm(d); a=np.cross(d,[0,1,0] if abs(d[1])<.9 else [1,0,0]); a/=np.linalg.norm(a); b=np.cross(d,a)
        if i: L+=np.linalg.norm(p-pts[i-1])
        for j in range(k+1):
            t=2*math.pi*j/k; rr=r*(1+flare*math.exp(-p[2]*2.6)*(.55+.45*math.cos(5*t+ph))); o=a*math.cos(t)+b*math.sin(t); P.append(p+o*rr);N.append(o);U.append((us*j/k,L/vs)); s=shade(p[2]); C.append((s,s,s,0))
    for i in range(len(pts)-1):
        for j in range(k): q=i*(k+1)+j; I+=[q,q+1,q+k+2,q,q+k+2,q+k+1]
    g.add(P,N,U,C,I)
def card(g,p,d,up,L,W,droop,center,sh,segs=3,crown=None):
    """branch card: starts at p along d; bends down by droop"""
    p=np.array(p,float); d=np.array(d,float); d/=np.linalg.norm(d); s=np.cross(d,up); s/=np.linalg.norm(s); P=[];N=[];U=[];C=[];I=[]
    for i in range(segs+1):
        t=i/segs; q=p+d*L*t+np.array([0,0,-droop*L*t*t])
        for j in(-1,1):
            v=q+s*W*.5*j; P.append(v); n=v-center; n=n/(np.linalg.norm(n)+1e-6)+np.array([0,0,.45]); N.append(n); U.append((t,.5+.5*j)); k=sh*(.45+.55*t); C.append((k,k,k,.25+.75*t))
    for i in range(segs): q=2*i; I+=[q,q+1,q+3,q,q+3,q+2]
    g.add(P,N,U,C,I)
def trunk(h,r,bend,ph,n=12,k=11):
    z=np.concatenate([[-.4,0,.12,.35,.8],np.linspace(1.6,h,n)]); x=np.sin(z/h*2.2+ph)*bend*z/h; y=np.cos(z/h*1.7+ph)*bend*z/h; x-=x[1]; y-=y[1]
    return np.c_[x,y,z], r*(1-np.clip(z/h,0,1))**.75+.012, lambda q:(np.interp(q,z,x),np.interp(q,z,y))
def spruce(name,h,r,base,dens=1,whorl=.55,wide=.19):
    b=G();l=G(); P,Rr,at=trunk(h,r,.25,rng.uniform(0,6)); tube(b,P,Rr,flare=.55,shade=lambda z:np.interp(z,[0,.4,base,h],[.5,.95,.8,.45])); z=base; a=0
    while z<h-.25:
        t=(z-base)/(h-base); R=max(.25,wide*h*(1-t)**.85*np.interp(t,[0,.08],[.7,1])); m=int(max(4,round((7 if h>6 else 6)*dens)))
        for j in range(m):
            a+=2*math.pi/m+rng.normal(0,.12); L=R*rng.uniform(.8,1.12); x,y=at(z); d=np.array([math.cos(a),math.sin(a),np.interp(t,[0,.6,1],[-.18,.12,.9])]); up=np.array([-d[1]*rng.normal(0,.3),d[0]*rng.normal(0,.3),1])
            card(l,(x,y,z+rng.uniform(-.2,.2)),d,up,L,L*.62,.20,np.array([x,y,z-1.2]),np.interp(t,[0,1],[.62,1.0]),3)
        a+=.4; z+=whorl*np.interp(t,[0,1],[1.15,.55])*(h/20)**.5
    for q in range(3): card(l,(*at(h-.7),h-h*.045),(rng.normal(0,.05),rng.normal(0,.05),1),(math.cos(q*2.1),math.sin(q*2.1),0),h*.055,h*.014,0,np.array([*at(h),h-3]),1,1)
    if base>2:
        for i in range(16): zz=rng.uniform(1.4,base); aa=rng.uniform(0,6.28); x,y=at(zz); ln=rng.uniform(.3,1.1); tube(b,[(x,y,zz),(x+math.cos(aa)*ln*.6,y+math.sin(aa)*ln*.6,zz+rng.uniform(-.1,.1)),(x+math.cos(aa)*ln,y+math.sin(aa)*ln,zz-rng.uniform(0,.3))],[.018,.011,.004],4,us=.3,shade=lambda z:.7)
    b.out(name+'_b'); l.out(name+'_l')
def branched(name,h,r,base,kind):
    b=G();l=G(); ph=rng.uniform(0,6); P,Rr,at=trunk(h*(.97 if kind=='pine' else .9),r,.6 if kind=='pine' else .9,ph); tube(b,P,Rr,flare=.5 if kind=='pine' else .9,ph=ph,shade=lambda z:np.interp(z,[0,.4,base,h],[.5,1,.9,.5])); n=20 if kind=='pine' else 22; a=0
    cz=h*.72 if kind=='pine' else h*.62; H=h-base
    for i in range(n):
        t=(i+.5)/n; z=base+H*.92*t; a+=2.4+rng.normal(0,.3); x,y=at(z); prof=math.sin(math.pi*(.18+.80*t))**.7; L=(.17 if kind=='pine' else .27)*h*prof*rng.uniform(.8,1.2); el=np.interp(t,[0,1],[.12,.9]) if kind=='pine' else np.interp(t,[0,1],[.35,1.2])
        d=np.array([math.cos(a),math.sin(a),el]); d/=np.linalg.norm(d); q=np.array([x,y,z]); pts=[q]; K=5
        for k in range(K): d=d+rng.normal(0,.13,3)+np.array([0,0,.03]); d/=np.linalg.norm(d); pts.append(pts[-1]+d*L/K)
        r0=float(np.interp(z,P[:,2],Rr))*.55+.012; tube(b,pts,np.linspace(r0,.012,K+1),5,us=.6,shade=lambda z:.62); c=np.array([x*.5,y*.5,cz])
        for k in range(1,K+1):
            for m in range((4 if k>1 else 2) if kind=='pine' else 4):
                aa=a+rng.uniform(-1.5,1.5); e=np.array([math.cos(aa),math.sin(aa),rng.uniform(-.1,.7)]); up=rng.normal(size=3)*.55+np.array([0,0,1]); cl=(h*.062 if kind=='pine' else h*.095)*rng.uniform(.8,1.25)
                rad=np.linalg.norm((pts[k]-c)/np.array([1,1,.8])); sh=np.clip(.42+.6*rad/(h*.3),.4,1); card(l,pts[k]+rng.normal(0,.12,3),e,up,cl,cl*(.62 if kind=='pine' else 1),.12,c,sh,2)
    if kind=='pine':
        for i in range(9): zz=rng.uniform(2.2,base); aa=rng.uniform(0,6.28); x,y=at(zz); ln=rng.uniform(.25,.9); tube(b,[(x,y,zz),(x+math.cos(aa)*ln,y+math.sin(aa)*ln,zz+rng.uniform(-.2,.15))],[.03,.008],4,us=.3,shade=lambda z:.7)
    b.out(name+'_b'); l.out(name+'_l')
spruce('spruce0',21,.24,2.6); spruce('spruce1',17,.19,1.1,wide=.21); spruce('sapling',2.6,.03,.15,1,.42,.27)
branched('pine0',23,.27,10.5,'pine'); branched('pine1',20,.23,8.5,'pine'); branched('beech0',19,.27,5.0,'beech'); branched('beech1',14,.16,3.2,'beech')
g=G(); tube(g,[(-2.2,0,.17),(-1,.05,.19),(.3,0,.18),(1.6,-.08,.15),(2.4,-.1,.13)],[.21,.2,.185,.165,.15],12,us=2,shade=lambda z:.8); g.out('log')
open(OUT+'/models.bin','wb').write(blob); json.dump(index,open(OUT+'/models.json','w')); print(len(blob)//1024,'KB')
