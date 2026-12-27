// Bow energetics, arrow flight and wind. SI units, no rendering dependencies.
export const G = 9.80665, RHO = 1.225, LBF = 4.44822;
export const BRACE = 0.22;            // string to pivot at rest (m), about 8.75 in
export const REF_DRAW = 0.667;        // pivot to nock at the 28 in AMO draw the limbs are rated at
export const ARROW = { L: 0.735, com: 0.445, r: 0.00275, mass: 0.0182, cd: 2.0, cn: 26 };
const VIRTUAL = 0.0062, HYST = 0.92;  // mass of moving limb/string felt by the arrow; limb hysteresis

/** Recurve draw-force curve (N): steep at first, flat through the middle, stacking past the reference draw. */
export function drawForce(draw, lbs) {
  const u = Math.max(0, (draw - BRACE) / (REF_DRAW - BRACE));
  return lbs * LBF * (1.28 * u - 0.42 * u * u + 0.14 * u * u * u);
}
export function storedEnergy(draw, lbs) {
  const s = REF_DRAW - BRACE, u = Math.max(0, (draw - BRACE) / s);
  return lbs * LBF * s * (0.64 * u ** 2 - 0.14 * u ** 3 + 0.035 * u ** 4);
}
export const launchSpeed = (draw, lbs, mass = ARROW.mass) => Math.sqrt(2 * HYST * storedEnergy(draw, lbs) / (mass + VIRTUAL));

// ---- wind -------------------------------------------------------------
const hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return (s - Math.floor(s)) * 2 - 1; };
const vnoise = x => { const i = Math.floor(x), f = x - i, t = f * f * f * (f * (f * 6 - 15) + 10); return hash(i) * (1 - t) + hash(i + 1) * t; };
/**
 * Mean wind plus gusts that travel downwind with the flow, so upwind flags move first.
 * u: mean speed at 2 m height, dir: direction it blows toward (rad, 0 = +x, clockwise seen from above toward +z), gust: relative strength.
 */
export class Wind {
  constructor(o = {}) { this.set(o); }
  set({ u = 0, dir = 0, gust = 0.3, seed = 1, swing = 0.25 }) { Object.assign(this, { u, dir, gust, seed, swing }); return this; }
  at(x, y, z, t, out) {
    if (this.u <= 0) { out[0] = out[1] = out[2] = 0; return out; }
    const c = Math.cos(this.dir), s = Math.sin(this.dir), along = x * c + z * s, across = -x * s + z * c;
    const q = t - along / Math.max(this.u, 0.8), k = this.seed * 57.3;
    const g = 1 + this.gust * (0.95 * vnoise(q / 7 + k) + 0.55 * vnoise(q / 2.3 + k * 2 + across * 0.02) + 0.22 * vnoise(q / 0.7 + k * 3));
    const a = this.dir + this.swing * (vnoise(q / 9 + k * 4) + 0.5 * vnoise(q / 2.7 + k * 5));
    const prof = Math.log((Math.max(y, 0) + 0.06) / 0.06) / Math.log(2.06 / 0.06); // log profile over grass
    const v = this.u * Math.max(0, g) * Math.min(prof, 1.6);
    out[0] = v * Math.cos(a); out[1] = v * 0.12 * vnoise(q / 1.3 + k * 6); out[2] = v * Math.sin(a);
    return out;
  }
}

// ---- arrow --------------------------------------------------------------
const K_VANE = (2 * Math.PI / 18) ** 2, C_VANE = 2 * 0.16 * (2 * Math.PI / 18); // ~18 m weathercock wavelength, lightly damped
const w = [0, 0, 0];
export class Arrow {
  constructor() { this.p = [0, 0, 0]; this.v = [0, 0, 0]; this.a = [0, 0, -1]; this.w = [0, 0, 0]; this.t = 0; this.spin = 0; this.mass = ARROW.mass; }
  /** p: centre of mass, v: velocity, a: unit shaft axis */
  launch(p, v, a, mass = ARROW.mass) {
    for (let i = 0; i < 3; i++) { this.p[i] = p[i]; this.v[i] = v[i]; this.a[i] = a[i]; this.w[i] = 0; }
    this.t = 0; this.spin = 0; this.mass = mass; return this;
  }
  get speed() { return Math.hypot(...this.v); }
  tip(o = [0, 0, 0]) { const k = ARROW.L - ARROW.com; for (let i = 0; i < 3; i++) o[i] = this.p[i] + this.a[i] * k; return o; }
  /** groundY lets the wind profile follow the terrain */
  step(dt, wind, t, groundY = 0) {
    const { p, v, a, w: om } = this;
    if (wind) wind.at(p[0], p[1] - groundY, p[2], t, w); else w[0] = w[1] = w[2] = 0;
    const rx = v[0] - w[0], ry = v[1] - w[1], rz = v[2] - w[2], s = Math.hypot(rx, ry, rz) || 1e-6;
    const ux = rx / s, uy = ry / s, uz = rz / s, q = 0.5 * RHO * Math.PI * ARROW.r ** 2 * s * s / this.mass;
    // component of the shaft axis perpendicular to the airflow = sin(angle of attack), with direction
    const d = a[0] * ux + a[1] * uy + a[2] * uz, nx = a[0] - d * ux, ny = a[1] - d * uy, nz = a[2] - d * uz, s2 = nx * nx + ny * ny + nz * nz;
    const cd = ARROW.cd * (1 + 25 * s2), L = q * ARROW.cn;
    v[0] += dt * (-q * cd * ux + L * nx); v[1] += dt * (-q * cd * uy + L * ny - G); v[2] += dt * (-q * cd * uz + L * nz);
    for (let i = 0; i < 3; i++) p[i] += v[i] * dt;
    // fletching torque: a x u turns the shaft into the airflow
    const k = K_VANE * s * s, c = C_VANE * s;
    om[0] += dt * (k * (a[1] * uz - a[2] * uy) - c * om[0]); om[1] += dt * (k * (a[2] * ux - a[0] * uz) - c * om[1]); om[2] += dt * (k * (a[0] * uy - a[1] * ux) - c * om[2]);
    const ax = a[0] + dt * (om[1] * a[2] - om[2] * a[1]), ay = a[1] + dt * (om[2] * a[0] - om[0] * a[2]), az = a[2] + dt * (om[0] * a[1] - om[1] * a[0]), m = Math.hypot(ax, ay, az);
    a[0] = ax / m; a[1] = ay / m; a[2] = az / m;
    this.spin += dt * Math.min(this.t * 900, 260); this.t += dt;
  }
}
export const DT = 1 / 1000;

/** Launch angle (rad above the straight line to the target) for still air on level ground. rise: target height above the arrow rest. */
const probe = new Arrow();
export function solveElevation(dist, speed, rise = 0, mass) {
  const miss = th => {
    probe.launch([0, 0, 0], [0, Math.sin(th) * speed, -Math.cos(th) * speed], [0, Math.sin(th), -Math.cos(th)], mass);
    let py = 0, pz = 0;
    while (probe.p[2] > -dist && probe.t < 5) { py = probe.p[1]; pz = probe.p[2]; probe.step(DT, null, 0); }
    const f = (-dist - pz) / (probe.p[2] - pz); return py + (probe.p[1] - py) * f - rise;
  };
  let a = 0.01, b = 0.12, fa = miss(a), fb = miss(b);
  for (let i = 0; i < 8 && Math.abs(fb) > 1e-5; i++) { const c = b - fb * (b - a) / (fb - fa); a = b; fa = fb; b = c; fb = miss(b); }
  return b - Math.atan2(rise, dist);
}
/**
 * Where the sight aperture must sit in the bow frame (origin = rest, arrow along -z).
 * eye: dominant eye in that frame at full draw.
 */
export function sightPin(eye, theta, dist, pinZ = -0.182) {
  // line of sight from the eye to a target `dist` ahead, pitched down by theta relative to the arrow
  const ty = -Math.tan(theta) * dist, k = (pinZ - eye[2]) / (-dist - eye[2]);
  return [eye[0] + (0 - eye[0]) * k, eye[1] + (ty - eye[1]) * k, pinZ];
}

// ---- faces ----------------------------------------------------------------
export const FACES = { t122: { d: 1.22, type: 'target' }, t80: { d: 0.80, type: 'target' }, t40: { d: 0.40, type: 'target' }, f80: { d: 0.80, type: 'field' }, f60: { d: 0.60, type: 'field' } };
/** A shaft that touches a line takes the higher value. Returns {score, label}. */
export function score(face, x, y) {
  const F = FACES[face], r = Math.max(0, Math.hypot(x, y) - ARROW.r), R = F.d / 2;
  if (F.type === 'field') { const q = r / R; if (q <= 0.1) return { score: 6, label: '6' }; const n = 5 - Math.floor((q - 1e-9) / 0.2); return n > 0 ? { score: n, label: '' + n } : { score: 0, label: 'M' }; }
  if (r <= R * 0.05) return { score: 10, label: 'X' };
  const n = 10 - Math.floor((r - 1e-9) / (R / 10)); return n > 0 ? { score: n, label: '' + n } : { score: 0, label: 'M' };
}
