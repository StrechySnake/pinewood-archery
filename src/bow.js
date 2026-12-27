// The recurve: riser from Blender, limbs and string solved every frame from the draw.
import * as THREE from 'three';
import { BRACE } from './physics.js';
import { patch } from './world.js';
const SEG = 18, LIMB = 0.545, CY = -0.04;
// limb outline angle from vertical (toward the archer is +) at brace height; the tip third recurves away
const phi0 = s => 0.20 + 0.34 * Math.sin(Math.min(1, s / .62) * Math.PI / 2) - (s > .62 ? 1.05 * ((s - .62) / .38) ** 1.35 : 0);
const flex = s => Math.min(1, s / .7) ** .8;   // where the limb does its bending
function chain(theta, out) { let y = .3175, z = -.045; out[0] = y; out[1] = z; for (let i = 1; i <= SEG; i++) { const s = (i - .5) / SEG, a = phi0(s) + theta * flex(s); y += Math.cos(a) * LIMB / SEG; z += Math.sin(a) * LIMB / SEG; out[i * 2] = y; out[i * 2 + 1] = z; } return out; }
const tmp = new Float32Array((SEG + 1) * 2);
const strLen = (theta, ny, nz) => { chain(theta, tmp); const y = tmp[SEG * 2], z = tmp[SEG * 2 + 1]; return Math.hypot(y - ny, z - nz) + Math.hypot(y + ny, z - nz); };
const NOCK_Y = -CY, S0 = strLen(0, NOCK_Y, BRACE);

export class Bow {
  constructor(A, mat) {
    this.g = new THREE.Group(); this.mirror = new THREE.Group(); this.g.add(this.mirror);
    const mesh = n => { const m = new THREE.Mesh(A.geo[n], mat); m.frustumCulled = false; this.mirror.add(m); return m; };
    mesh('riser'); this.sight = new THREE.Group(); this.mirror.add(this.sight); const s = new THREE.Mesh(A.geo.sight, mat); this.dot = new THREE.Mesh(A.geo.dot, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false })); this.sight.add(s, this.dot); s.frustumCulled = this.dot.frustumCulled = false;
    const n = (SEG + 1) * 8, idx = []; for (let i = 0; i < SEG; i++) for (let f = 0; f < 4; f++) { const a = i * 8 + f * 2; idx.push(a, a + 8, a + 1, a + 1, a + 8, a + 9); }
    this.limbs = [1, -1].map(sg => { const g = new THREE.BufferGeometry(), c = new Float32Array(n * 3), x = new Float32Array(n); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); for (let i = 0; i <= SEG; i++) for (let k = 0; k < 8; k++) { const s = i / SEG, stripe = (s > .16 && s < .19) || (s > .205 && s < .215), white = k === 2 || k === 3 || k === 6 || k === 7; c.set(stripe ? [.7, .03, .02] : white ? [.62, .62, .6] : [.02, .02, .025], (i * 8 + k) * 3); x[i * 8 + k] = .5; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aux', new THREE.BufferAttribute(x, 1)); g.setIndex(sg > 0 ? idx : idx.slice().reverse()); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; this.mirror.add(m); m.sg = sg; return m; });
    // at full draw the string is centimetres from the eye, far out of focus: fade it the way a blurred thread looks
    const blur = [['#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a*=smoothstep(.02,.42,length(vWP-uHead))*.92+.08;']], thread = c => patch(new THREE.MeshStandardMaterial({ color: c, roughness: .85, transparent: true }), { frag: blur }), sm = thread(0xd8d4c4), sv = thread(0x181818), cg = new THREE.CylinderGeometry(1, 1, 1, 6); this.str = [0, 1].map(() => { const m = new THREE.Mesh(cg, sm); m.frustumCulled = false; this.mirror.add(m); return m; }); this.srv = [0, 1].map(() => { const m = new THREE.Mesh(cg, sv); m.frustumCulled = false; this.mirror.add(m); return m; });
    this.nock = new THREE.Vector3(0, 0, BRACE); this.theta = 0; this.vib = 0; this.vt = 0; this.shape(BRACE, 0, 0);
  }
  /** draw: pivot-to-nock distance. */
  update(draw, dt) { this.vt += dt; this.vib *= Math.exp(-dt * 9); const buzz = this.vib * Math.sin(this.vt * 2 * Math.PI * 38); this.shape(Math.max(BRACE, draw), draw > BRACE + .01 ? 0 : buzz, draw > BRACE + .01 ? 0 : buzz * .5); }
  twang(k) { this.vib = .022 * k; this.vt = 0; }
  setPin(p) { this.sight.position.set(p[0], p[1], p[2]); }
  shape(draw, zoff, lim) {
    const nz = draw + zoff; let a = -.25, b = 1.4; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; strLen(m, NOCK_Y, draw) > S0 ? a = m : b = m; } const th = (a + b) / 2 + lim * .6; this.theta = th; const P = chain(th, new Float32Array((SEG + 1) * 2));
    for (const m of this.limbs) { const p = m.geometry.attributes.position; for (let i = 0; i <= SEG; i++) { const s = i / SEG, w = .021 - .0145 * s ** 1.3, t = .0045 - .0025 * s, j = Math.min(SEG - 1, i), dy = P[j * 2 + 2] - P[j * 2], dz = P[j * 2 + 3] - P[j * 2 + 1], l = Math.hypot(dy, dz), ny = -dz / l * t, n2 = dy / l * t, y = P[i * 2], z = P[i * 2 + 1], Y = q => m.sg * q + CY;
      const q = [[-w, 1], [w, 1], [w, 1], [w, -1], [w, -1], [-w, -1], [-w, -1], [-w, 1]]; q.forEach(([x, k], c) => p.setXYZ(i * 8 + c, x, Y(y + ny * k), z + n2 * k)); } p.needsUpdate = true; m.geometry.computeVertexNormals(); }
    this.nock.set(0, 0, nz); const ty = P[SEG * 2], tz = P[SEG * 2 + 1] + .004, A = this._a ??= new THREE.Vector3(), d = this._d ??= new THREE.Vector3(), Yx = new THREE.Vector3(0, 1, 0);
    [1, -1].forEach((sg, i) => { A.set(0, sg * ty + CY, tz); d.copy(A).sub(this.nock); const L = d.length(); d.normalize(); const place = (m, l0, l1, r) => { m.position.copy(this.nock).addScaledVector(d, (l0 + l1) / 2); m.quaternion.setFromUnitVectors(Yx, d); m.scale.set(r, l1 - l0, r); }; place(this.str[i], .1, L, .0011); place(this.srv[i], 0, .1, .0015); });
  }
}
