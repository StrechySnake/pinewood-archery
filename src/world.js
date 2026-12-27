// Forest, terrain, sky and light. Everything that sways reads the same wind the arrow flies through.
import * as THREE from 'three';

export const U = {              // uniforms shared by every material
  uTime: { value: 0 }, uWind: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
  uGlow: { value: new THREE.Color() }, uHead: { value: new THREE.Vector3() }, uMist: { value: 0 }, uFogBase: { value: 0 },
};
const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise2 = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v; };
const fbm = (x, y) => noise2(x, y) * .55 + noise2(x * 2.1 + 7, y * 2.1) * .28 + noise2(x * 4.3, y * 4.3 + 3) * .17;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Sun-tinted distance fog plus low-lying mist, foliage sway, all injected into stock materials. */
export function patch(mat, o = {}) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      uniform float uTime; uniform vec3 uWind; uniform vec3 uHead; varying vec3 vWP; ${o.sway || o.aux ? 'attribute float aux; varying float vAux;' : ''} ${o.head || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${o.sway || o.aux ? 'vAux=aux;' : ''}
      ${o.sway ? `{ mat4 im=${o.instanced === false ? 'mat4(1.)' : 'instanceMatrix'}; vec3 ip=im[3].xyz; float ws=length(uWind.xz); vec3 wd=uWind/max(ws,.01);
        float ph=dot(ip.xz,vec2(.35,.27)); vec3 wv=(im*vec4(position,1.)).xyz;
        float lean=(${o.lean || '.02'})*ws*(.7+.3*sin(uTime*1.1+ph));
        float flut=(${o.flut || '.012'})*(.25+ws*.5)*sin(uTime*(2.1+ws*.35)+dot(wv,vec3(1.7,1.3,1.9)));
        vec3 off=(wd*lean+vec3(.6,.35,.7)*flut)*aux; float sc=length(im[1].xyz); transformed+=(off*mat3(im))/(sc*sc); }` : ''} ${o.vert || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 q=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        q=instanceMatrix*q;
      #endif
      vWP=(modelMatrix*q).xyz; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform vec3 uSun; uniform vec3 uGlow; uniform float uMist; uniform float uFogBase; uniform vec3 uHead; varying vec3 vWP; ${o.sway || o.aux ? 'varying float vAux;' : ''} ${o.fhead || ''}`)
      .replace('#include <fog_fragment>', `
      #ifdef USE_FOG
      { vec3 fv=vWP-uHead; float fd=length(fv); vec3 fdir=fv/max(fd,.001);
        float m=uMist*exp(-max(vWP.y-uFogBase,0.)*.38);
        float ff=1.-exp(-(fd*fogDensity)*(fd*fogDensity)-fd*m);
        float sg=pow(max(dot(fdir,uSun),0.),6.);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor+uGlow*sg,ff); }
      #endif`);
    if (o.frag) for (const [a, b] of o.frag) s.fragmentShader = s.fragmentShader.replace(a, b);
  };
  mat.customProgramCacheKey = () => JSON.stringify([o.sway, o.lean, o.flut, o.aux, o.instanced, o.vert, o.head, o.fhead, o.frag]);
  return mat;
}

// ---------------------------------------------------------------- assets
export async function loadAssets(onProgress) {
  const names = ['spruce', 'pine', 'beech', 'grass', 'fern', 'litter', 'litter_n', 'turf', 'turf_n', 'bark_pine', 'bark_pine_n', 'bark_beech', 'bark_beech_n'];
  let done = 0; const total = names.length + 2, tick = x => (onProgress(++done / total), x), T = {};
  const tl = new THREE.TextureLoader();
  const [idx, bin] = await Promise.all([fetch('assets/models.json').then(r => r.json()), fetch('assets/models.bin').then(r => r.arrayBuffer()).then(tick),
    ...names.map(n => tl.loadAsync(`assets/${n}.webp`).then(t => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (!n.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace;
      if (['spruce', 'pine', 'beech', 'grass', 'fern'].includes(n)) t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; T[n] = t; tick();
    }))]);
  tick(); const geo = {};
  for (const [k, e] of Object.entries(idx)) {
    const g = new THREE.BufferGeometry(), raw = /_(b|l)$|^log/.test(k), c = new Uint8Array(bin, e.color, e.n * 4), col = new Float32Array(e.n * 3), aux = new Float32Array(e.n);
    for (let i = 0; i < e.n; i++) { for (let j = 0; j < 3; j++) { const v = c[i * 4 + j] / 255; col[i * 3 + j] = raw ? v : v ** 2.2; } aux[i] = c[i * 4 + 3] / 255; }
    const nn = new Float32Array(e.n * 3), ni = new Int8Array(bin, e.normal, e.n * 3); for (let i = 0; i < nn.length; i++) nn[i] = ni[i] / 127;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, e.position, e.n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, e.uv, e.n * 2), 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 1));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(bin, e.index, e.i), 1)); geo[k] = g;
  }
  return { T, geo };
}
/** One material for all props: vertex colour, with roughness/metalness picked by the aux attribute (0 metal, .5 satin, 1 rough). */
export const propMaterial = (o = {}) => patch(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), { aux: true, frag: [
  ['#include <roughnessmap_fragment>', 'float roughnessFactor = vAux<.25?.3:(vAux<.75?.38:.88);'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = vAux<.25?.85:0.;']] });

// ---------------------------------------------------------------- terrain
export const STATIONS = { lane: { x: 0, z: 0, len: 96 }, hollow: { x: 120, z: 0, len: 78 } };
const X0 = -100, X1 = 215, Z0 = -150, Z1 = 65, STEP = 1.75, NX = Math.round((X1 - X0) / STEP), NZ = Math.round((Z1 - Z0) / STEP);
const hollowY = z => { const s = -z; return 9 - 8 * sstep(1, 38, s) + 11 * sstep(36, 74, s) + 3 * sstep(74, 120, s); };
/** 0 inside a shooting corridor, 1 in the forest */
export const forestness = (x, z) => {
  const e = (noise2(x * .13, z * .13) - .5) * 5;
  const a = Math.max(sstep(7.5, 13, Math.abs(x) + e), sstep(92, 100, -z), sstep(9, 14, z + e)), b = Math.max(sstep(6, 11, Math.abs(x - 120) + e), sstep(76, 84, -z), sstep(8, 12, z + e));
  return Math.min(a, b);
};
const rawH = (x, z) => {
  const hill = (fbm(x * .018 + 3, z * .018) - .45) * 17, small = (fbm(x * .11, z * .11) - .5) * 1.1;
  const kA = Math.max(sstep(9, 34, Math.abs(x)), sstep(98, 125, -z), sstep(10, 40, z)), ground = (hill + 1.5) * kA + small * (.18 + .82 * kA);
  const kB = 1 - sstep(16, 48, Math.abs(x - 120)); return ground * (1 - kB) + (hollowY(z) + small * .35) * kB;
};
const HG = new Float32Array((NX + 1) * (NZ + 1));
for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) HG[j * (NX + 1) + i] = rawH(X0 + i * STEP, Z0 + j * STEP);
export function heightAt(x, z) {
  const u = Math.min(NX - .001, Math.max(0, (x - X0) / STEP)), v = Math.min(NZ - .001, Math.max(0, (z - Z0) / STEP)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * (NX + 1) + i;
  const a = HG[k], b = HG[k + 1], c = HG[k + NX + 1], d = HG[k + NX + 2];
  return f + g < 1 ? a + (b - a) * f + (c - a) * g : d + (c - d) * (1 - f) + (b - d) * (1 - g);
}

const LIGHTS = {
  morning: { el: 31, az: 163, sun: [1, .80, .56], si: 4.2, sky: [.22, .42, .80], hor: [.80, .82, .80], fog: [.56, .65, .68], fd: .0068, mist: .0015, cloud: .38, exp: .92, env: .62 },
  midday: { el: 54, az: 205, sun: [1, .94, .84], si: 4.4, sky: [.14, .34, .78], hor: [.62, .76, .88], fog: [.50, .63, .73], fd: .0055, mist: 0, cloud: .45, exp: .86, env: .66 },
  mist: { el: 24, az: 18, sun: [1, .74, .48], si: 3.2, sky: [.42, .54, .70], hor: [.90, .86, .78], fog: [.70, .73, .72], fd: .0085, mist: .012, cloud: .3, exp: .92, env: .75 },
  overcast: { el: 45, az: 200, sun: [.9, .95, 1], si: 1.2, sky: [.50, .57, .66], hor: [.74, .78, .82], fog: [.52, .58, .62], fd: .0075, mist: .001, cloud: .97, exp: .98, env: 1.0 },
  golden: { el: 19, az: 344, sun: [1, .58, .27], si: 4.6, sky: [.20, .34, .62], hor: [1.0, .70, .42], fog: [.62, .54, .46], fd: .0068, mist: .0025, cloud: .5, exp: .95, env: .6 },
};

export class World {
  constructor(renderer, scene, A) {
    this.r = renderer; this.scene = scene; this.A = A; this.density = 1; this.trees = [];
    scene.fog = new THREE.FogExp2(0x889999, .007);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; const c = this.sun.shadow.camera;
    this.sun.shadow.mapSize.set(4096, 4096); c.near = 1; c.far = 260; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .05; scene.add(this.sun, this.sun.target);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
    this.dyn = new THREE.Group(); scene.add(this.dyn);
    this.#terrain(); this.#materials(); this.#impostors(); this.#plant(); this.#sky(); this.#leaves();
  }
  #terrain() {
    const n = (NX + 1) * (NZ + 1), pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), aux = new Float32Array(n), idx = [];
    for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NX; i++) { const k = j * (NX + 1) + i, x = X0 + i * STEP, z = Z0 + j * STEP; pos.set([x, HG[k], z], k * 3); uv.set([x / 2, z / 2], k * 2); aux[k] = forestness(x, z); if (i < NX && j < NZ) idx.push(k, k + NX + 1, k + 1, k + 1, k + NX + 1, k + NX + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aux', new THREE.BufferAttribute(aux, 1)); g.setIndex(idx); g.computeVertexNormals();
    const { T } = this.A, m = new THREE.MeshStandardMaterial({ map: T.turf, normalMap: T.turf_n, roughness: 1, normalScale: new THREE.Vector2(.9, .9) });
    U.tLit = { value: T.litter }; U.tLitN = { value: T.litter_n };
    patch(m, { aux: true, fhead: `uniform sampler2D tLit; uniform sampler2D tLitN; float gB;
      float gh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}`, frag: [
      ['#include <map_fragment>', `{ vec2 w=vWP.xz; float n1=gn(w*.23),n2=gn(w*1.1+9.),n3=gn(w*.06);
        vec2 r2=mat2(.8,.6,-.6,.8)*vMapUv*.37;
        vec3 tu=mix(texture2D(map,vMapUv).rgb,texture2D(map,r2).rgb,.45)*vec3(1.75,1.72,1.35); vec3 li=mix(texture2D(tLit,vMapUv).rgb,texture2D(tLit,r2).rgb,.4)*1.25;
        tu=mix(tu,tu*vec3(1.35,1.12,.72),n1*.75); tu*=.72+.5*n2; li*=.65+.7*n1;
        float hgt=dot(li,vec3(.4))-dot(tu,vec3(.3)); gB=smoothstep(.32,.68,vAux+(n2-.5)*.55+hgt*.5);
        diffuseColor.rgb=mix(tu,li,gB)*(.8+.4*n3); diffuseColor.rgb*=1.-.28*smoothstep(.5,1.,vAux); }`],
      ['#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps.replaceAll('texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0', 'mix(texture2D(normalMap,vNormalMapUv).xyz,texture2D(tLitN,vNormalMapUv).xyz,gB)*2.-1.')]] });
    this.ground = new THREE.Mesh(g, m); this.ground.receiveShadow = true; this.ground.matrixAutoUpdate = false; this.scene.add(this.ground);
  }
  #materials() {
    const { T } = this.A, fol = (map, o, tint = 1) => patch(new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42, alphaToCoverage: true, color: new THREE.Color(tint * 1.12, tint, tint * .74) }), { sway: true, ...o, fhead: 'uniform vec3 uTr;', frag: [
      // light bleeding through needles when looking toward the sun
      ['#include <opaque_fragment>', `{ vec3 vd=normalize(vWP-uHead); float bk=pow(max(dot(vd,uSun),0.),3.); outgoingLight+=diffuseColor.rgb*uGlow*bk*1.6*vAux; }\n#include <opaque_fragment>`],
      ['#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'], ['uniform vec3 uTr;', '']] });
    const bark = (n, s) => patch(new THREE.MeshStandardMaterial({ map: T[n], normalMap: T[n + '_n'], vertexColors: true, roughness: .95, normalScale: new THREE.Vector2(s, s) }), {});
    const bp = bark('bark_pine', 1.3), bb = bark('bark_beech', .8), sp = fol(T.spruce, { lean: '.05', flut: '.03' }, 2.0), pi = fol(T.pine, { lean: '.05', flut: '.03' }, 1.9), be = fol(T.beech, { lean: '.06', flut: '.045' }, 1.55);
    this.kinds = [['spruce0', bp, sp, 23, 11], ['spruce1', bp, sp, 19, 9.6], ['pine0', bp, pi, 25, 14], ['pine1', bp, pi, 22, 13], ['beech0', bb, be, 22, 18], ['beech1', bb, be, 17, 14], ['sapling', bp, sp, 3.2, 2.2]].map(([n, b, l, h, w]) => ({ n, b, l, h, w, gb: this.A.geo[n + '_b'], gl: this.A.geo[n + '_l'] }));
    const tuft = (planes, w, h, bend) => { const p = [], u = [], a = [], n = [], c = [], ix = []; for (let k = 0; k < planes; k++) { const t = k * Math.PI / planes + .2, cx = Math.cos(t), cz = Math.sin(t); for (let i = 0; i <= 2; i++) for (const s of [-.5, .5]) { const y = i / 2; p.push(cx * w * s - cz * bend * y * y, y * h, cz * w * s + cx * bend * y * y); u.push(s + .5, y); a.push(y * y); n.push(cx * s * .5, 1, cz * s * .5); const q = .45 + .55 * y; c.push(q, q, q); } const o = k * 6; for (const r of [0, 2]) ix.push(o + r, o + r + 1, o + r + 3, o + r, o + r + 3, o + r + 2); }
      const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', p, 3], ['uv', u, 2], ['aux', a, 1], ['normal', n, 3], ['color', c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); g.setIndex(ix); return g; };
    this.grassG = tuft(3, 1.05, .52, .08); this.grassM = fol(T.grass, { lean: '.045', flut: '.035' }, 1.7);
    // ferns: arching fronds in a rosette
    { const p = [], u = [], a = [], n = [], c = [], ix = []; let o = 0; for (let k = 0; k < 7; k++) { const t = k * .898 + .3 * h2(k, 1), cx = Math.cos(t), cz = Math.sin(t), L = .75 + .25 * h2(k, 2); for (let i = 0; i <= 4; i++) { const q = i / 4, r = L * Math.sin(q * 1.35) * .8, y = L * (.95 * Math.sin(q * 2.2)) * .62; for (const s of [-.5, .5]) { p.push(cx * r - cz * s * .42 * L, y, cz * r + cx * s * .42 * L); u.push(q, s + .5); a.push(q); n.push(cx * .4, 1, cz * .4); const w = .4 + .6 * q; c.push(w, w, w); } } for (let i = 0; i < 4; i++) { const b = o + i * 2; ix.push(b, b + 1, b + 3, b, b + 3, b + 2); } o += 10; }
      const g = new THREE.BufferGeometry(); for (const [k, v, s] of [['position', p, 3], ['uv', u, 2], ['aux', a, 1], ['normal', n, 3], ['color', c, 3]]) g.setAttribute(k, new THREE.Float32BufferAttribute(v, s)); g.setIndex(ix); this.fernG = g; this.fernM = fol(T.fern, { lean: '.03', flut: '.02' }, 1.55); }
    this.rockM = propMaterial(); this.logM = bb;
  }
  /** Photograph each tree once into an atlas; anything past ~26 m is drawn as a single camera-facing quad. */
  #impostors() {
    const W = 512, H = 1024, rt = new THREE.WebGLRenderTarget(W * 4, H * 2, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 }); rt.texture.anisotropy = 4;
    const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -60, 60), r = this.r, tc = r.toneMapping, cc = new THREE.Color(); r.getClearColor(cc); const ca = r.getClearAlpha(); r.toneMapping = THREE.NoToneMapping;
    r.setRenderTarget(rt); r.setClearColor(0x1a2412, 0); r.clear(); r.autoClear = false; const sh = r.shadowMap.enabled; 
    // one render call only: Quest's browser throws the multisample buffer away after each one
    this.kinds.forEach((k, i) => {
      if (k.n === 'sapling') return; const flat = m => new THREE.MeshBasicMaterial({ map: m.map, vertexColors: true, color: m.color, side: THREE.DoubleSide, alphaTest: m.alphaTest });
      for (const [g, m] of [[k.gb, k.b], [k.gl, k.l]]) { const o = new THREE.Mesh(g, flat(m)); o.position.set((i % 4) + .5, (i >> 2) + .025, 0); o.scale.set(1 / k.w, .95 / k.h, 1); s.add(o); } k.cell = [(i % 4) / 4, (i >> 2) / 2];
    });
    cam.left = 0; cam.right = 4; cam.top = 2; cam.bottom = 0; cam.updateProjectionMatrix(); r.render(s, cam);
    r.setRenderTarget(null); r.setClearColor(cc, ca); r.autoClear = true; r.toneMapping = tc; r.shadowMap.enabled = sh; this.atlas = rt.texture;
    const g = new THREE.PlaneGeometry(1, 1); g.translate(0, .5, 0); g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(4 * 3000), 4)); this.impG = g;
    const head = 'attribute vec4 cell; varying vec2 vC; varying float vTop;', m = new THREE.MeshLambertMaterial({ map: this.atlas, alphaTest: .4, alphaToCoverage: true, side: THREE.DoubleSide });
    const bill = right => `{ vec3 ip=instanceMatrix[3].xyz; float sx=length(instanceMatrix[0].xyz), sy=length(instanceMatrix[1].xyz); vec3 rt=${right}; float ws=length(uWind.xz);
        vec3 w=rt*position.x*sx+vec3(0.,position.y*sy,0.); w.xz+=uWind.xz*.03*position.y*position.y*(.7+.3*sin(uTime*1.1+ip.x)); transformed=(w*mat3(instanceMatrix))/vec3(sx*sx,sy*sy,sx*sx); vC=cell.xy+vec2(cell.z>0.?uv.x:1.-uv.x,.025+uv.y*.95)*vec2(.25,.5); vTop=uv.y; }`;
    const face = 'normalize(vec3(uHead.z-ip.z,0.,ip.x-uHead.x))';
    patch(m, { head, vert: bill(face), fhead: 'varying vec2 vC; varying float vTop;', frag: [['#include <map_fragment>', 'diffuseColor*=texture2D(map,vC); diffuseColor.rgb/=max(diffuseColor.a,.35);'], ['#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;'],
      ['#include <opaque_fragment>', '{ vec3 vd=normalize(vWP-uHead); outgoingLight+=diffuseColor.rgb*uGlow*pow(max(dot(vd,uSun),0.),3.)*1.2; }\n#include <opaque_fragment>']] });
    const obc = m.onBeforeCompile; m.onBeforeCompile = sh2 => { obc(sh2); // round the card: normals fan outward across its width
      sh2.vertexShader = sh2.vertexShader.replace('#include <beginnormal_vertex>', `vec3 objectNormal; { vec3 ip=instanceMatrix[3].xyz; vec3 rt=${face}; vec3 fw=vec3(-rt.z,0.,rt.x); if(dot(fw,uHead-ip)<0.) fw=-fw; vec3 wn=normalize(rt*(uv.x-.5)*2.2+fw*.7+vec3(0.,.25+.6*uv.y,0.)); objectNormal=wn*mat3(instanceMatrix); }`); };
    this.impM = m;
    const dm = new THREE.MeshDepthMaterial({ map: this.atlas, alphaTest: .4, side: THREE.DoubleSide }); if (THREE.RGBADepthPacking) dm.depthPacking = THREE.RGBADepthPacking;
    dm.onBeforeCompile = s2 => { Object.assign(s2.uniforms, U); s2.vertexShader = s2.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uWind; uniform vec3 uSun;' + head).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + bill('normalize(vec3(uSun.z,0.,-uSun.x))')); s2.fragmentShader = s2.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vC;').replace('#include <map_fragment>', 'diffuseColor*=texture2D(map,vC);'); };
    this.impD = dm;
  }
  #plant() {
    const R = mulberry(11), S = 4.7;
    for (let z = Z0 + 4; z < Z1 - 3; z += S) for (let x = X0 + 4; x < X1 - 3; x += S) {
      const px = x + R() * S, pz = z + R() * S, f = forestness(px, pz), q = R(), t = R(); if (f < .8 || q > .74) continue;
      const g = fbm(px * .03 + 40, pz * .03), edge = forestness(px + 5, pz) < .5 || forestness(px - 5, pz) < .5; let k = g < .42 ? (t < .62 ? 0 : t < .8 ? 1 : 3) : g < .58 ? (t < .6 ? 2 : t < .85 ? 3 : 1) : (t < .55 ? 4 : t < .85 ? 5 : 2); if (edge && t > .72) k = t > .86 ? 5 : 1;
      const s = .78 + R() * .42; this.trees.push({ x: px, z: pz, y: heightAt(px, pz) - .05, k, s, sy: s * (.92 + R() * .18), a: R() * 6.28, tint: .82 + R() * .36, r: [.24, .19, .27, .23, .27, .16][k] * s });
    }
    this.saplings = []; for (let i = 0; i < 1500; i++) { const x = X0 + R() * (X1 - X0), z = Z0 + R() * (Z1 - Z0), f = forestness(x, z); if (f > .75 && fbm(x * .06, z * .06 + 9) > .5) this.saplings.push({ x, z, y: heightAt(x, z), k: 6, s: .45 + R() * .9, a: R() * 6.28, tint: .85 + R() * .4 }); }
    this.seed = R;
  }
  /** Solid trunks near a segment, for arrow hits. */
  trunksNear(x, z, r) { return this.trees.filter(t => Math.abs(t.x - x) < r && Math.abs(t.z - z) < r); }
  #inst(g, m, list, fn, o = {}) {
    if (!list.length) return; const im = new THREE.InstancedMesh(g, m, list.length), M = new THREE.Matrix4(), c = new THREE.Color(); im.frustumCulled = false; im.castShadow = !!o.cast; im.receiveShadow = o.recv !== false;
    list.forEach((t, i) => { fn(t, M); im.setMatrixAt(i, M); if (o.tint !== false) im.setColorAt(i, c.setRGB(t.tint * (o.warm ? 1 + (t.tint - 1) * .8 : 1), t.tint, t.tint * .95)); }); im.matrixAutoUpdate = false; this.dyn.add(im); return im;
  }
  /** Rebuild the instance sets around a shooting station and re-light the scene. */
  setup(stationId, lightId) {
    const st = STATIONS[stationId], L = LIGHTS[lightId]; this.station = st; this.light = L;
    this.dyn.children.slice().forEach(c => { this.dyn.remove(c); c.dispose?.(); });
    const q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), d = t => Math.hypot(t.x - st.x, t.z - st.z), put = (t, M) => M.compose(p.set(t.x, t.y, t.z), q.setFromEuler(e.set(0, t.a, 0)), s.set(t.s, t.sy || t.s, t.s));
    const NEAR = 25, near = this.trees.filter(t => d(t) < NEAR), far = this.trees.filter(t => { const k = d(t); return k >= NEAR && k < 135; }).sort((a, b) => d(a) - d(b));
    this.kinds.forEach((k, i) => { const l = i === 6 ? this.saplings.filter(t => d(t) < 34) : near.filter(t => t.k === i); this.#inst(k.gb, k.b, l, put, { cast: true }); this.#inst(k.gl, k.l, l, put, { cast: true, warm: true }); });
    const g = this.impG.clone(), cells = new Float32Array(far.length * 4); far.forEach((t, i) => cells.set([...this.kinds[t.k].cell, t.a > 3.14 ? 1 : -1, 0], i * 4)); g.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 4));
    const im = this.#inst(g, this.impM, far, (t, M) => M.compose(p.set(t.x, t.y, t.z), q.identity(), s.set(this.kinds[t.k].w * t.s, this.kinds[t.k].h * t.sy, this.kinds[t.k].w * t.s)), { cast: true, warm: true }); if (im) im.customDepthMaterial = this.impD;
    // undergrowth
    const R = mulberry(5), gr = [], fe = [], ro = [[], [], []];
    for (let i = 0; i < 26000 && gr.length < 3600; i++) { const a = R() * 6.28, r = 2 + 52 * R() ** 1.3, x = st.x + Math.cos(a) * r, z = st.z - 8 + Math.sin(a) * r, f = forestness(x, z), n = noise2(x * .35, z * .35); if (f < .12 || f > .92 || n < .3) continue; if (Math.hypot(x - st.x, z - st.z) < 2.6) continue; gr.push({ x, z, y: heightAt(x, z) - .03, a: R() * 6.28, s: (.5 + R() * .7) * (.6 + n * .7), tint: .8 + R() * .5 }); }
    for (let i = 0; i < 9000 && fe.length < 620; i++) { const a = R() * 6.28, r = 3 + 36 * R(), x = st.x + Math.cos(a) * r, z = st.z - 6 + Math.sin(a) * r, f = forestness(x, z); if (f < .7 || fbm(x * .16 + 5, z * .16) < .47) continue; fe.push({ x, z, y: heightAt(x, z) - .02, a: R() * 6.28, s: .55 + R() * .75, tint: .75 + R() * .5 }); }
    for (let i = 0; i < 900; i++) { const x = st.x + (R() - .5) * 90, z = st.z + 15 - R() * 95, f = forestness(x, z); if (f < .55 || fbm(x * .12, z * .12 + 20) < .56) continue; const k = i % 3, sc = .12 + .6 * R() ** 3; ro[k].push({ x, z, y: heightAt(x, z) - sc * .12, a: R() * 6.28, s: sc, tint: .8 + R() * .5 }); }
    this.grass = this.#inst(this.grassG, this.grassM, gr, put, { warm: true }); this.ferns = this.#inst(this.fernG, this.fernM, fe, put, { warm: true }); this.nGrass = gr.length; this.nFern = fe.length; this.setDensity(this.density);
    ro.forEach((l, k) => this.#inst(this.A.geo['rock' + k], this.rockM, l, put, { cast: true }));
    const logs = [[-11.5, -9, .5], [12.5, -21, 1.2], [-14, -34, 2.4], [10.5, 6, 2.8]].map(([x, z, a]) => ({ x: st.x + x, z: z, y: heightAt(st.x + x, z), a, s: 1, tint: .7 })); this.#inst(this.A.geo.log, this.logM, logs, put, { cast: true });
    this.#relight();
  }
  setDensity(k) { this.density = k; if (this.grass) this.grass.count = Math.round(this.nGrass * k); if (this.ferns) this.ferns.count = Math.round(this.nFern * (.4 + .6 * k)); }
  #relight() {
    const L = this.light, st = this.station, el = L.el * Math.PI / 180, az = L.az * Math.PI / 180, dir = U.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    const c = new THREE.Vector3(st.x, heightAt(st.x, st.z), st.z - 34); this.sun.position.copy(c).addScaledVector(dir, 130); this.sun.target.position.copy(c); this.sun.target.updateMatrixWorld(); this.sun.color.setRGB(...L.sun); this.sun.intensity = L.si;
    const k = this.sun.shadow.camera, r = 56; k.left = -r; k.right = r; k.top = r; k.bottom = -r; k.updateProjectionMatrix(); this.r.shadowMap.needsUpdate = true;
    this.scene.fog.color.setRGB(...L.fog); this.scene.fog.density = L.fd; U.uMist.value = L.mist; U.uFogBase.value = heightAt(st.x, st.z - 30); U.uGlow.value.setRGB(...L.sun).multiplyScalar(.32 * Math.min(1, L.si / 3)); this.r.toneMappingExposure = L.exp;
    const u = this.skyQ.material.uniforms; u.sky.value.setRGB(...L.sky); u.hor.value.setRGB(...L.hor); u.sunC.value.setRGB(...L.sun).multiplyScalar(L.si); u.sun.value.copy(dir); u.cloud.value = L.cloud;
    const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; const xr = this.r.xr.enabled; this.r.xr.enabled = false; const prev = this.r.getRenderTarget(), au = this.r.shadowMap.needsUpdate; this.r.shadowMap.needsUpdate = false;
    u.ibl.value = 0; this.r.setRenderTarget(this.skyRT); this.r.render(this.skyS, this.skyCam); u.ibl.value = 1; this.r.setRenderTarget(this.iblRT); this.r.render(this.skyS, this.skyCam); this.r.setRenderTarget(prev);
    this.env?.dispose(); this.env = this.pm.fromEquirectangular(this.iblRT.texture); this.scene.environment = this.env.texture; this.scene.environmentIntensity = L.env; this.r.toneMapping = tm; this.r.xr.enabled = xr; this.r.shadowMap.needsUpdate = au;
    // Lambert foliage ignores the environment map, so give it a matching hemisphere fill
    this.hemi.color.setRGB(...L.sky).lerp(new THREE.Color(...L.hor), .5); this.hemi.groundColor.setRGB(.11, .12, .06); this.hemi.intensity = 1.5 * L.env;
  }
  #sky() {
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x222211, 1); this.scene.add(this.hemi); this.pm = new THREE.PMREMGenerator(this.r);
    const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, depthBuffer: false }; this.skyRT = new THREE.WebGLRenderTarget(2048, 1024, o); this.iblRT = new THREE.WebGLRenderTarget(512, 256, o); this.skyRT.texture.mapping = this.iblRT.texture.mapping = THREE.EquirectangularReflectionMapping; this.skyRT.texture.wrapS = THREE.RepeatWrapping;
    const m = new THREE.ShaderMaterial({ depthTest: false, uniforms: { sky: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunC: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, cloud: { value: .4 }, ibl: { value: 0 } }, vertexShader: 'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `
      varying vec2 v; uniform vec3 sky,hor,sunC,sun; uniform float cloud,ibl;
      float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
      float fb(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n(p);p=p*2.03+vec3(1.7,.3,2.1);a*=.5;}return s;}
      float dens(vec3 d){vec2 p=d.xz/(d.y+.12)*1.15;float w=fb(vec3(p*.7,3.));float c=fb(vec3(p+w*.7,7.));return smoothstep(1.-cloud*.82,1.18-cloud*.62,c+.22);}
      void main(){ float ph=(v.x-.5)*6.2831853,th=(v.y-.5)*3.1415927; vec3 d=vec3(cos(th)*cos(ph),sin(th),cos(th)*sin(ph)); float y=max(d.y,0.),sd=max(dot(d,sun),0.);
        vec3 c=mix(hor,sky,1.-exp(-y*3.6)); c+=sunC*(.10*pow(sd,8.)+.22*pow(sd,64.)+.5*pow(sd,700.)); c+=sunC*.05*pow(1.-y,5.)*pow(sd,2.);
        if(d.y>.0){ float k=dens(d); float l=dens(normalize(d+sun*.10)); vec3 lit=mix(hor*.72+sky*.2,vec3(1.02)*mix(vec3(1.),sunC/4.,.55),clamp(1.-l*.85+.25*pow(sd,4.),0.,1.)); lit+=sunC*.18*pow(sd,10.)*(1.-k*.6); c=mix(c,lit,k*smoothstep(0.02,.22,d.y)); }
        c+=sunC*5.*smoothstep(.99992,.99997,dot(d,sun))*(1.-step(.9,cloud));
        if(ibl>.5){ float tree=smoothstep(.55,.15,d.y); c=mix(c,vec3(.07,.10,.05)*(.6+hor),tree*.85); c=mix(c,vec3(.075,.07,.04),smoothstep(.05,-.15,d.y)); }
        gl_FragColor=vec4(c,1.); }` });
    this.skyQ = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); this.skyQ.frustumCulled = false; this.skyS = new THREE.Scene(); this.skyS.add(this.skyQ); this.skyCam = new THREE.Camera();
    // PMREM reads equirects with u = atan(z,x); the dome repeats that mapping
    const dm = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: this.skyRT.texture } }, vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: `varying vec3 d; uniform sampler2D t; void main(){ vec3 n=normalize(d); vec2 uv=vec2(atan(n.z,n.x)*.15915494+.5,asin(clamp(n.y,-1.,1.))*.31830989+.5); gl_FragColor=vec4(texture2D(t,uv).rgb,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), dm); this.dome.frustumCulled = false; this.dome.renderOrder = 5; this.scene.add(this.dome);
  }
  /** Drifting leaves: a wind cue you can actually watch. */
  #leaves() {
    const g = new THREE.PlaneGeometry(.07, .045, 2, 1); g.attributes.position.setZ(0, .012); g.attributes.position.setZ(2, .012); const m = patch(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, color: 0xffffff }));
    this.leaf = new THREE.InstancedMesh(g, m, 90); this.leaf.frustumCulled = false; this.leafS = []; const c = new THREE.Color(); for (let i = 0; i < 90; i++) { this.leafS.push({ p: new THREE.Vector3(0, -99, 0), r: Math.random() * 6, w: 1 + Math.random() * 3 }); this.leaf.setColorAt(i, c.setHSL(.07 + Math.random() * .1, .65, .16 + Math.random() * .12)); } this.scene.add(this.leaf);
  }
  update(dt, t, wind, head) {
    U.uTime.value = t; U.uHead.value.copy(head); const o = this._w ??= [0, 0, 0]; wind.at(this.station.x, 3, this.station.z - 6, t, o); U.uWind.value.set(...o);
    const M = this._m ??= new THREE.Matrix4(), q = this._q ??= new THREE.Quaternion(), e = this._e ??= new THREE.Euler(), s = this._s ??= new THREE.Vector3(1, 1, 1);
    this.leafS.forEach((l, i) => { const st = this.station, gy = heightAt(l.p.x, l.p.z); if (l.p.y < gy + .02 || Math.abs(l.p.x - st.x) > 32 || l.p.z > st.z + 16 || l.p.z < st.z - 62) { if (l.p.y > gy + .02 || l.p.y < -50 || Math.random() < dt * .5) { l.p.set(st.x + (Math.random() - .5) * 46, 0, st.z + 10 - Math.random() * 64); l.p.y = heightAt(l.p.x, l.p.z) + 1 + Math.random() * 11; } } else { wind.at(l.p.x, l.p.y - gy, l.p.z, t, o); l.p.x += (o[0] + Math.sin(t * l.w + l.r) * .35) * dt; l.p.z += (o[2] + Math.cos(t * l.w * .8 + l.r) * .35) * dt; l.p.y += (-.75 - .3 * Math.sin(t * l.w * 1.7 + l.r) + o[1]) * dt; l.r += dt * .4; }
      const live = l.p.y > gy + .03; q.setFromEuler(e.set(live ? Math.sin(t * l.w + l.r) * 1.1 : 0, l.r * 2, live ? Math.cos(t * l.w * 1.3) : 0)); this.leaf.setMatrixAt(i, M.compose(l.p, q, s)); }); this.leaf.instanceMatrix.needsUpdate = true;
  }
}
