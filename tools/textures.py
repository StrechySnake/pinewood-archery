"""Renders foliage cards and forest-floor textures from modelled geometry (Blender/Cycles)."""
import bpy, numpy as np, math, sys, os
from PIL import Image
from scipy import ndimage as ndi
OUT=os.path.abspath(os.path.join(os.path.dirname(__file__),'..','assets')); TMP='/tmp/tex'; os.makedirs(TMP,exist_ok=True)
rng=np.random.default_rng(7)

class M:
    """mesh accumulator with per-face colours"""
    def __init__(s): s.v=[];s.f=[];s.c=[];s.n=0
    def add(s,v,f,c):
        v=np.asarray(v,float); s.v.append(v)
        for q in f: s.f.append([i+s.n for i in q]); s.c.append(c)
        s.n+=len(v)
    def obj(s,name,rough=.7,trans=.0):
        me=bpy.data.meshes.new(name); me.from_pydata(np.concatenate(s.v).tolist(),[],s.f)
        a=me.color_attributes.new('Col','FLOAT_COLOR','CORNER')
        cnt=[len(f) for f in s.f]; cols=np.repeat(np.array([(*c,1) for c in s.c]),cnt,axis=0)
        a.data.foreach_set('color',cols.ravel().astype('f4'))
        m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
        t=nt.nodes.new('ShaderNodeVertexColor'); t.layer_name='Col'
        nt.links.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=rough
        if trans:
            tr=nt.nodes.new('ShaderNodeBsdfTranslucent'); mx=nt.nodes.new('ShaderNodeMixShader'); mx.inputs[0].default_value=trans
            nt.links.new(t.outputs[0],tr.inputs[0]); nt.links.new(b.outputs[0],mx.inputs[1]); nt.links.new(tr.outputs[0],mx.inputs[2])
            nt.links.new(mx.outputs[0],nt.nodes['Material Output'].inputs[0])
        me.materials.append(m); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o); return o

def reset(w,h,sx,cx=0,cy=0,sun=2.2,amb=.75,transp=True,samples=64):
    bpy.ops.wm.read_factory_settings(use_empty=True); s=bpy.context.scene
    s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=False; s.render.film_transparent=transp
    s.render.resolution_x=w; s.render.resolution_y=h; s.view_settings.view_transform='Standard'
    s.render.image_settings.file_format='PNG'; s.render.image_settings.color_mode='RGBA'
    c=bpy.data.cameras.new('c'); c.type='ORTHO'; c.ortho_scale=sx; co=bpy.data.objects.new('c',c); co.location=(cx,cy,5); bpy.context.collection.objects.link(co); s.camera=co
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True; wd.node_tree.nodes['Background'].inputs[0].default_value=(1,1,1,1); wd.node_tree.nodes['Background'].inputs[1].default_value=amb
    l=bpy.data.lights.new('l','SUN'); l.energy=sun; l.angle=.4; lo=bpy.data.objects.new('l',l); lo.rotation_euler=(.5,.35,0); bpy.context.collection.objects.link(lo)
def render(p): bpy.context.scene.render.filepath=p; bpy.ops.render.render(write_still=True)
def normals(p):
    m=bpy.data.materials.new('N'); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    g=nt.nodes.new('ShaderNodeNewGeometry'); a=nt.nodes.new('ShaderNodeVectorMath'); a.operation='MULTIPLY_ADD'; a.inputs[1].default_value=(.5,)*3; a.inputs[2].default_value=(.5,)*3
    e=nt.nodes.new('ShaderNodeEmission'); o=nt.nodes.new('ShaderNodeOutputMaterial')
    nt.links.new(g.outputs['Normal'],a.inputs[0]); nt.links.new(a.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],o.inputs[0])
    s=bpy.context.scene; bpy.context.view_layer.material_override=m; s.view_settings.view_transform='Raw'; s.cycles.samples=16; render(p)
def bleed(src,dst,q=88):
    a=np.asarray(Image.open(src).convert('RGBA')).astype(float); al=a[...,3]
    idx=ndi.distance_transform_edt(al<128,return_distances=False,return_indices=True); rgb=a[...,:3][idx[0],idx[1]]
    rgb=np.where(al[...,None]>200,a[...,:3],rgb)
    Image.fromarray(np.dstack([rgb,al]).astype('uint8')).save(dst,quality=q,alpha_quality=95,exact=True,method=6); print(dst,os.path.getsize(dst)//1024,'KB')

def rod(m,p,q,r0,r1,c,k=5):
    p,q=np.array(p,float),np.array(q,float); d=q-p; L=np.linalg.norm(d)+1e-9; d/=L
    u=np.cross(d,[0,0,1] if abs(d[2])<.9 else [1,0,0]); u/=np.linalg.norm(u); w=np.cross(d,u)
    a=np.arange(k)*2*math.pi/k; ring=np.cos(a)[:,None]*u+np.sin(a)[:,None]*w
    m.add(np.vstack([p+ring*r0,q+ring*r1]),[[i,(i+1)%k,k+(i+1)%k,k+i] for i in range(k)],c)
LEAF=np.array([(0,0),(.12,.16),(.3,.27),(.52,.27),(.75,.17),(.9,.07),(1,0)])
def leaf(m,p,ang,s,c,tilt=.4,roll=None,curl=.12,w=1.):
    n=len(LEAF); x=LEAF[:,0]; y=LEAF[:,1]*w
    v=np.vstack([np.c_[x,0*x,-curl*x*x],np.c_[x,y,-curl*x*x+y*.35],np.c_[x,-y,-curl*x*x+y*.35]])*s
    rx=rng.normal(0,tilt) if roll is None else roll; ry=rng.normal(0,tilt)
    cx,sx,cy,sy,cz,sz=math.cos(rx),math.sin(rx),math.cos(ry),math.sin(ry),math.cos(ang),math.sin(ang)
    R=np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
    f=[];
    for i in range(n-1): f+= [[i,i+1,n+i+1,n+i],[i+1,i,2*n+i,2*n+i+1]]
    m.add(v@R.T+np.array(p),f,c)
def jit(c,a=.2):
    k=1+rng.normal(0,a); h=rng.normal(0,a*.3); return (max(.002,c[0]*k*(1+h)),max(.002,c[1]*k),max(.002,c[2]*k*(1-h)))

def conifer(name,length,nlen,col,dens,subs,thick=.035,tuft=False):
    # branch grows along +X from 0..1, in a 1 x 0.5 frame
    reset(1024,512,1.0,.5,0,samples=48); m=M(); wood=(.06,.035,.02)
    def twig(p,ang,L,r):
        n=max(3,int(L/.03)); pts=[np.array(p,float)]
        for i in range(n):
            ang+=rng.normal(0,.03); pts.append(pts[-1]+np.array([math.cos(ang),math.sin(ang),rng.normal(0,.08)])*L/n)
        for i in range(n): rod(m,pts[i],pts[i+1],r*(1-i/n*.7),r*(1-(i+1)/n*.7),jit(wood))
        nn=int(L*dens)
        for i in range(nn):
            t=rng.uniform(.75 if tuft else .0,1); k=min(n-1,int(t*n)); q=pts[k]+(pts[k+1]-pts[k])*(t*n-k)
            az=rng.uniform(0,2*math.pi); fwd=rng.uniform(.5,1.1) if not tuft else rng.uniform(.15,1.3)
            d=np.array([math.cos(fwd),math.sin(fwd)*math.cos(az),math.sin(fwd)*math.sin(az)*.7]); c,s=math.cos(ang),math.sin(ang)
            d=np.array([d[0]*c-d[1]*s,d[0]*s+d[1]*c,d[2]]); l=nlen*rng.uniform(.7,1.1)
            rod(m,q,q+d*l,nlen*thick,nlen*thick*.4,jit(col,.25),3)
        return pts
    main=twig((0.0,0,0),0,.9,.007)
    for i in range(subs):
        t=.08+.84*i/subs; k=min(len(main)-2,int(t*(len(main)-1))); side=1 if i%2 else -1
        L=(.235*(1-t)**.7+.05)*rng.uniform(.8,1.1); a=side*rng.uniform(.65,.95)
        P=twig(main[k],a,L,.004)
        if L>.12:
            for j in range(int(L/.045)):
                q=P[min(len(P)-2,1+j*len(P)//max(1,int(L/.045)))]; twig(q,a+(1 if j%2 else -1)*rng.uniform(.5,.8),L*rng.uniform(.25,.42),.0025)
    m.obj('b',.6,.15); render(f'{TMP}/{name}.png'); bleed(f'{TMP}/{name}.png',f'{OUT}/{name}.webp')

def broad(name,col,n):
    reset(1024,1024,1.0,.5,0,samples=48); m=M()
    def br(p,a,L,r,d):
        k=6; q=np.array(p,float)
        for i in range(k):
            a+=rng.normal(0,.12); e=q+np.array([math.cos(a),math.sin(a),rng.normal(0,.12)])*L/k; rod(m,q,e,r*(1-i/k*.6),r*(1-(i+1)/k*.6),jit((.07,.05,.035)))
            q=e
            if d<2 and i>0:
                for s in (1,-1): br(q,a+s*rng.uniform(.5,1),L*rng.uniform(.38,.55)*(1-i/k*.4),r*.5,d+1)
            if d>=1 or i>3:
                for s in range(n): leaf(m,q+np.array([0,0,rng.uniform(-.05,.06)]),a+rng.uniform(-1.5,1.5),rng.uniform(.045,.075),jit(col,.25),.55)
    br((0,0,0),0,.72,.008,0)
    m.obj('b',.5,.35); render(f'{TMP}/{name}.png'); bleed(f'{TMP}/{name}.png',f'{OUT}/{name}.webp')

def grass(name):
    reset(1024,512,1.0,.5,.25,samples=48); m=M()
    for i in range(260):
        x=rng.normal(.5,.17); 
        if not .06<x<.94: continue
        h=rng.uniform(.16,.44)*(1-1.1*abs(x-.5)); lean=(x-.5)*1.1+rng.normal(0,.22); w=rng.uniform(.0035,.007); z=rng.uniform(-.2,.2)
        dry=rng.random()<.16; c=jit((.22,.17,.06) if dry else (.055,.12,.018),.3); K=7; v=[];f=[]
        for k in range(K+1):
            t=k/K; px=x+lean*h*t**2; py=h*t*(1-.25*abs(lean)*t); ww=w*(1-t**2)+.0004; v+=[(px-ww,py,z),(px+ww,py,z+ww)]
        for k in range(K): f.append([2*k,2*k+1,2*k+3,2*k+2])
        m.add(v,f,c)
        if rng.random()<.05:
            for j in range(9): leaf(m,(px,py-.008*j,z+.01),1.57+rng.normal(0,.5),.013,jit((.3,.22,.1)),.3)
    m.obj('g',.6,.3); render(f'{TMP}/{name}.png'); bleed(f'{TMP}/{name}.png',f'{OUT}/{name}.webp')
def fern(name):
    reset(1024,512,1.0,.5,0,samples=48); m=M(); q=np.array([0.,0,0]); N=44
    for i in range(N):
        t=i/N; e=np.array([(i+1)/N*.97,.04*math.sin(t*2.5),0]); rod(m,q,e,.004*(1-t)+.0008,.004*(1-t)+.0006,(.09,.10,.03)); q=e
        if t<.07: continue
        L=.23*math.sin(math.pi*min(1,(t+.12)*.92))**.8*(1-t*.35)
        for s in (1,-1):
            a=s*(1.25-.35*t); K=max(3,int(L/.0125)); d=np.array([math.cos(a),math.sin(a),0])
            rod(m,e,e+d*L,.0014,.0005,(.07,.10,.02),3)
            for k in range(K):
                u=(k+.5)/K; p=e+d*L*u
                for s2 in (1,-1): leaf(m,p,a+s2*1.1,.031*(1-u*.8)*(1-t*.5)+.004,jit((.06,.15,.018),.16),.2,w=.9)
    m.obj('g',.6,.3); render(f'{TMP}/{name}.png'); bleed(f'{TMP}/{name}.png',f'{OUT}/{name}.webp')

def fbm(n,o=6,base=4,per=.55):
    out=np.zeros((n,n)); a=1
    for i in range(o):
        k=base*2**i
        if k>n//2: break
        g=rng.normal(size=(k,k)); out+=a*ndi.zoom(np.pad(g,3,mode='wrap'),n/k,order=3,mode='grid-wrap',grid_mode=True)[3*n//k:3*n//k+n,3*n//k:3*n//k+n]; a*=per
    return (out-out.min())/(out.max()-out.min())

def floor(name,kind):
    S=2.0; reset(2048,2048,S,S/2,S/2,sun=2.4,amb=.8,transp=False,samples=40); m=M()
    n=160; H=fbm(n,5,4); g=np.linspace(0,S,n+1); Hw=np.pad(H,(0,1),mode='wrap'); C=np.pad(fbm(n,6,6),(0,1),mode='wrap')
    h=lambda x,y:Hw[min(n,int(y%S/S*n)),min(n,int(x%S/S*n))]*.09
    X,Y=np.meshgrid(g,g); V=np.c_[X.ravel(),Y.ravel(),Hw.ravel()*.09]
    f=[];cc=[]
    for j in range(n):
        for i in range(n):
            a=j*(n+1)+i; f.append([a,a+1,a+n+2,a+n+1]); k=.5+C[j,i]; cc.append((.045*k,.03*k,.018*k))
    m.v.append(V); m.f=f; m.c=cc; m.n=len(V)
    def wrap(x,y,r,fn):
        for dx in ((0,S) if x<r else (0,-S) if x>S-r else (0,)):
            for dy in ((0,S) if y<r else (0,-S) if y>S-r else (0,)):
                st=rng.bit_generator.state if (dx or dy)==0 else None
                rng.bit_generator.state=wrap.s; fn(x+dx,y+dy)
    def scatter(N,r,fn,mask=None):
        for _ in range(N):
            x,y=rng.uniform(0,S,2)
            if mask is not None and rng.random()>mask(x,y): continue
            wrap.s=rng.bit_generator.state; wrap(x,y,r,fn)
    cl=np.clip((fbm(n,4,5)-.35)*2.5,0,1); cm=lambda x,y:cl[int(y/S*n)%n,int(x/S*n)%n]
    if kind=='litter':
        def needle(x,y):
            a=rng.uniform(0,6.28); L=rng.uniform(.03,.065); z=h(x,y)+rng.uniform(.002,.014); d=np.array([math.cos(a),math.sin(a),rng.normal(0,.12)])*L
            rod(m,(x,y,z),np.array([x,y,z])+d,.0009,.0007,jit((.17,.075,.026),.35),3)
        scatter(30000,.07,needle)
        def lf(x,y): leaf(m,(x,y,h(x,y)+rng.uniform(.008,.022)),rng.uniform(0,6.28),rng.uniform(.045,.085),jit([(.2,.09,.03),(.26,.14,.045),(.12,.06,.03),(.3,.17,.05)][rng.integers(4)],.3),.3,curl=rng.uniform(-.3,.4))
        scatter(420,.1,lf)
        def moss(x,y):
            z=h(x,y)+.004
            for _ in range(8):
                a=rng.uniform(0,6.28); rod(m,(x+rng.normal(0,.008),y+rng.normal(0,.008),z),(x+math.cos(a)*.011,y+math.sin(a)*.011,z+.012),.0016,.0006,jit((.05,.085,.012),.3),3)
        scatter(5200,.03,moss,lambda x,y:cm(x,y)*.8)
    else:
        def bl(x,y):
            z=h(x,y); a=rng.uniform(0,6.28); L=rng.uniform(.025,.075); dry=rng.random()<.2; c=jit((.2,.16,.06) if dry else (.05,.105,.016),.33)
            p=np.array([x,y,z]); up=rng.uniform(.3,1.1)
            for k in range(3):
                q=p+np.array([math.cos(a),math.sin(a),up-(k*.5)])*L/3; rod(m,p,q,.0018*(1-k*.25),.0018*(1-(k+1)*.28),c,3); p=q
        scatter(34000,.08,bl)
        def cv(x,y):
            z=h(x,y)+.03
            for k in range(3): leaf(m,(x,y,z),k*2.09+rng.uniform(0,.3),.014,jit((.055,.13,.025),.2),.1,w=1.4)
        scatter(900,.03,cv,cm)
        def lf(x,y): leaf(m,(x,y,h(x,y)+.03),rng.uniform(0,6.28),rng.uniform(.03,.06),jit((.25,.13,.045),.3),.3,curl=.2)
        scatter(45,.1,lf)
    def tw(x,y):
        a=rng.uniform(0,6.28); L=rng.uniform(.06,.2); p=np.array([x,y,h(x,y)+.016]); c=jit((.09,.06,.04),.3)
        for k in range(4):
            a+=rng.normal(0,.2); q=p+np.array([math.cos(a),math.sin(a),0])*L/4; rod(m,p,q,.0032*(1-k*.18),.0032*(1-(k+1)*.18),c,6); p=q
    scatter(60 if kind=='litter' else 6,.22,tw)
    m.obj('f',.85); render(f'{TMP}/{name}.png'); normals(f'{TMP}/{name}_n.png')
    a=Image.open(f'{TMP}/{name}.png').convert('RGB').resize((1024,1024),Image.LANCZOS); a.save(f'{OUT}/{name}.webp',quality=86)
    Image.open(f'{TMP}/{name}_n.png').convert('RGB').resize((1024,1024),Image.LANCZOS).save(f'{OUT}/{name}_n.webp',quality=86)

def bark(name,kind):
    n=1024; y,x=np.mgrid[0:n,0:n]/n
    w1,w2=fbm(n,5,4)-.5,fbm(n,5,4)-.5
    if kind=='pine':
        N=150; P=rng.uniform(0,1,(N,2)); d1=np.full((n,n),9.);d2=d1.copy();idx=np.zeros((n,n),int)
        X=x+w1*.10; Y=y+w2*.16
        for i,(a,b) in enumerate(P):
            dx=(X-a+.5)%1-.5; dy=((Y-b+.5)%1-.5)*.42; d=np.sqrt(dx*dx+dy*dy)
            d2=np.where(d<d1,d1,np.minimum(d2,d)); idx=np.where(d<d1,i,idx); d1=np.minimum(d1,d)
        e=np.clip((d2-d1)/.022,0,1); f=fbm(n,7,8,.7); H=e**.6*(.75+.25*rng.random(N)[idx])+f*.28
        t=np.clip(H/1.2,0,1)[...,None]; tint=rng.uniform(.8,1.2,N)[idx][...,None]*(.75+.5*f[...,None])
        col=(np.array([.028,.02,.016])*(1-t)+np.array([.27,.165,.105])*t*tint)
    else: # beech / birch style smooth grey bark with lenticels
        f=fbm(n,7,4,.6); s=ndi.zoom(np.pad(rng.normal(size=(128,24)),((2,2),(2,2)),mode='wrap'),(n/128,n/24),order=3); s=s[16:16+n,85:85+n] if s.shape[1]>=85+n else s[:n,:n]
        len_=np.clip(s-1.15,0,1); H=.6+f*.35-len_*.6; k=(.7+.6*f)[...,None]; mo=np.clip((fbm(n,6,4)-.55)*4,0,1)[...,None]
        col=np.array([.30,.28,.245])*k*(1-.8*np.clip(len_*2,0,1)[...,None]); col=col*(1-mo*.6)+np.array([.10,.13,.05])*mo*.6
    srgb=np.clip(np.where(col<=.0031308,col*12.92,1.055*np.maximum(col,1e-6)**(1/2.4)-.055),0,1)
    Image.fromarray((srgb*255).astype('uint8')).resize((512,512),Image.LANCZOS).save(f'{OUT}/{name}.webp',quality=88)
    H=ndi.gaussian_filter(H,1.2,mode='wrap'); st=14 if kind=='pine' else 7; gx=(np.roll(H,-1,1)-np.roll(H,1,1))*st; gy=(np.roll(H,-1,0)-np.roll(H,1,0))*st
    v=np.dstack([-gx,gy,np.ones_like(gx)]); v/=np.linalg.norm(v,axis=2,keepdims=True)
    Image.fromarray(((v*.5+.5)*255).astype('uint8')).resize((512,512),Image.LANCZOS).save(f'{OUT}/{name}_n.webp',quality=88)

J={'spruce':lambda:conifer('spruce',1,.026,(.03,.075,.024),1150,30,thick=.05),'pine':lambda:conifer('pine',1,.075,(.035,.085,.026),300,16,tuft=True),
 'beech':lambda:broad('beech',(.07,.17,.022),2),'grass':lambda:grass('grass'),'fern':lambda:fern('fern'),'litter':lambda:floor('litter','litter'),'turf':lambda:floor('turf','turf'),
 'bark':lambda:(bark('bark_pine','pine'),bark('bark_beech','beech'))}
for k in (sys.argv[1:] or J): J[k]()
