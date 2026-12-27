// Skinned hands posed procedurally: a relaxed bow grip, a three-finger hook on the string, a pinch for carrying an arrow.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
const F = { thumb: ['thumb-metacarpal', 'thumb-phalanx-proximal', 'thumb-phalanx-distal', 'thumb-tip'] };
for (const f of ['index', 'middle', 'ring', 'pinky']) F[f] = ['metacarpal', 'phalanx-proximal', 'phalanx-intermediate', 'phalanx-distal', 'tip'].map(s => `${f}-finger-${s}`);
// per finger: curl of each joint after the first (radians); thumb adds a sideways swing
const POSES = {
  bow: { thumb: [0, .25, .3], thumbSwing: .2, index: [.8, 1.0, .5], middle: [1.0, 1.1, .6], ring: [1.15, 1.15, .7], pinky: [1.25, 1.2, .7] },
  hook: { thumb: [.3, .7, .7], thumbSwing: -.2, index: [.18, 1.35, .75], middle: [.22, 1.35, .8], ring: [.25, 1.3, .8], pinky: [1.35, 1.4, .9] },
  pinch: { thumb: [.2, .35, .3], thumbSwing: 0, index: [.75, .75, .35], middle: [.85, .85, .4], ring: [1.0, .9, .5], pinky: [1.1, .9, .5] },
  open: { thumb: [0, .1, .1], thumbSwing: .1, index: [.15, .2, .15], middle: [.2, .25, .15], ring: [.25, .25, .2], pinky: [.25, .3, .2] },
};
export class Hand {
  constructor(side, root) {
    this.side = side; this.g = new THREE.Group(); this.g.add(root); root.updateMatrixWorld(true); this.J = {}; this.B = {};
    root.traverse(o => { if (o.isMesh) { o.frustumCulled = false; o.material = new THREE.MeshStandardMaterial({ color: 0xa8745a, roughness: .62 }); } if (/^(wrist|thumb|index|middle|ring|pinky)/.test(o.name)) { this.J[o.name] = o; this.B[o.name] = o.matrixWorld.clone(); } });
    // re-express everything relative to the wrist
    this.root = root; const inv = this.B.wrist.clone().invert(); this.fix = inv; this.cur = {}; this.cache = {}; this.set('open', 1);
  }
  static async load(side) { const g = await new GLTFLoader().loadAsync(`assets/${side}.glb`); return new Hand(side, g.scene); }
  #solve(name) {
    if (this.cache[name]) return this.cache[name]; const P = POSES[name], out = { wrist: this.B.wrist.clone() }, m = new THREE.Matrix4(), r = new THREE.Matrix4(), r2 = new THREE.Matrix4();
    for (const [f, js] of Object.entries(F)) { let par = this.B.wrist, cur = out.wrist; js.forEach((j, i) => { m.copy(par).invert().multiply(this.B[j]); const M = cur.clone().multiply(m); let a = 0; if (f === 'thumb') { a = P.thumb[i] || 0; if (i === 0) M.multiply(r2.makeRotationY((this.side === 'left' ? 1 : -1) * P.thumbSwing)); } else if (i >= 1 && i <= 3) a = P[f][i - 1]; if (a) M.multiply(r.makeRotationX(-a)); out[j] = M; par = this.B[j]; cur = M; }); }
    return this.cache[name] = Object.fromEntries(Object.entries(out).map(([k, M]) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); M.decompose(p, q, s); return [k, { p, q, s }]; }));
  }
  /** Blend toward a pose; k = 1 snaps. */
  set(name, k = .25) {
    const T = this.#solve(name), M = this._m ??= new THREE.Matrix4(), I = this._i ??= new THREE.Matrix4(); this.pose = name;
    for (const j in T) { const c = this.cur[j] ??= { p: T[j].p.clone(), q: T[j].q.clone(), s: T[j].s.clone() }; c.p.lerp(T[j].p, k); c.q.slerp(T[j].q, k); }
    // bind-space world matrices -> local, parents first
    const W = {}; for (const j in this.cur) W[j] = new THREE.Matrix4().compose(this.cur[j].p, this.cur[j].q, this.cur[j].s);
    for (const j in W) { const o = this.J[j], par = o.parent; if (W[par.name]) I.copy(W[par.name]).invert(); else { this.parInv ??= {}; I.copy(this.parInv[j] ??= par.matrixWorld.clone().premultiply(this.g.matrixWorld.clone().invert()).invert()); } M.copy(I).multiply(W[j]); M.decompose(o.position, o.quaternion, o.scale); }
  }
  /** Put the wrist at p with the fingers along f and the back of the hand toward b (world space). */
  place(p, f, b) {
    const z = (this._z ??= new THREE.Vector3()).copy(f).negate().normalize(), x = (this._x ??= new THREE.Vector3()).crossVectors(b, z).normalize(), y = (this._y ??= new THREE.Vector3()).crossVectors(z, x);
    const M = (this._w ??= new THREE.Matrix4()).makeBasis(x, y, z).setPosition(p).multiply(this.fix); M.decompose(this.g.position, this.g.quaternion, this.g.scale);
  }
}
