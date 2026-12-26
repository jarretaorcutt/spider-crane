// Physics and autopilot for the recovery truck. No graphics in here, so it can be tested on its own.
// Units: metres, kilograms, newtons, seconds. x = truck forward, y = up, z = truck's right (the working side).
const G = 9.81, H = 1 / 480;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = a => Math.hypot(a[0], a[1], a[2]);
export const lerp = (a, b, t) => a + (b - a) * t;
export const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const unit = a => { const l = len(a) || 1; return mul(a, 1 / l); };
export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qaxis = (x, y, z, a) => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; };
const qnorm = q => { const l = Math.hypot(...q); return q.map(v => v / l); };
const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const rot = (q, v) => { const u = [q[0], q[1], q[2]], t = mul(cross(u, v), 2); return add(add(v, mul(t, q[3])), cross(u, t)); };
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

// ---------- the truck, in its own coordinates (origin on the ground, mid chassis) ----------
export const TRUCK = {
  mass: 13400, boomMass: 1700, com: [0.3, 1.0, 0], deckY: 0.95, deck: [-4.15, 0.95], deckX: -1.6,
  base: [1.9, 1.9, 0], L1: 2.4, L2min: 1.5, L2max: 6.4, wrist: 0.42,
  jackX: [2.35, -4.0], ratedMoment: 384e3 /* 39.2 t.m class */, lineLimit: 22.8e3 /* 5:1 on 114 kN rope */, winch: 0.6, pad: 1.21 /* m2 under each jack */,
  fair: [0.3, 0.75, 1.2], roller: [0.3, 0.42, 3.7], haul: 45e3 /* most the ground winch may pull: 22.5 kN on each of two hooks */, windMax: 45,
  head: [1.36, 1.0]                       // half spacing of the four line outlets
};
// ---------- the car, about its centre of mass (nose-heavy, so the mass sits ahead of mid wheelbase) ----------
export const CAR = { r: 0.33, cg: 0.56, mid: -0.15, half: [2.25, 0, 0.91], hubY: -0.23,
  wheels: [[1.21, -0.23, -0.8], [1.21, -0.23, 0.8], [-1.51, -0.23, -0.8], [-1.51, -0.23, 0.8]],
  tow: [-2.2, -0.2, 0], sill: [[.5, -.36, -.62], [.5, -.36, .62], [-.8, -.36, -.62], [-.8, -.36, .62]] };
// ---------- the spider: one steel frame on four lines. Four legs cradle the wheels, four catch legs wait 3 cm under the sills. Its origin is where the car's centre of mass sits when gripped ----------
export const RIG = { mass: 700, I: [500, 1000, 850], com: [-.15, .9, 0], gap: .03, wheelMax: 14e3, eye: [[1.21, 1.3, -1.0], [1.21, 1.3, 1.0], [-1.51, 1.3, -1.0], [-1.51, 1.3, 1.0]] };
// numbers that change with the size of truck: carry = head height while carrying, dep = head to car centre with the lines reeled in
export const SET = { model: 'std', carry: 3.8, dep: 1.75, high: 4.0, down: 3.0, workZ: 2.78, area: 5.5, mI: [.36, 1.75, 1.6], tI: [12000, 72000, 70000], proof: 75e3, maxLoad: 1e9, stiff: 1 /* legs */, rope: 1 };
const HULL = [];
for (const s of [-1, 1]) HULL.push([2.0, -0.32, .8 * s], [-2.3, -0.32, .8 * s], [2.1, 0.05, .75 * s], [-2.4, 0.15, .75 * s], [.5, .86, .6 * s], [-1.4, .86, .6 * s]);

// ---------- the bigger version, for full-size pickups with dual rear wheels ----------
const hdHull = []; for (const s of [-1, 1]) hdHull.push([3.0, -.2, .95 * s], [-3.7, -.2, .95 * s], [3.0, .5, .9 * s], [-3.7, .65, .95 * s], [.6, 1.27, .7 * s], [-.9, 1.27, .7 * s]);
const copy = o => ({ ...o }), MODELS = { std: { TRUCK: copy(TRUCK), CAR: copy(CAR), RIG: copy(RIG), SET: copy(SET), HULL: HULL.slice() }, hd: {
  TRUCK: { mass: 22000, boomMass: 3700, com: [-.8, 1.0, 0], deckY: 1.0, deck: [-5.55, 1.5], deckX: -2.0, base: [2.45, 2.05, 0], L1: 2.8, L2min: 2.0, L2max: 8, jackX: [2.95, -6.15], ratedMoment: 838.8e3 /* 85.5 t.m, PK 92002 SH class */, lineLimit: 40e3 /* 16 mm rope, 5:1 */, pad: 1.69, head: [2.1, 1.1] },
  CAR: { r: .405, cg: .75, mid: -.35, half: [3.38, 0, 1.0], hubY: -.345, wheels: [[1.84, -.345, -.87], [1.84, -.345, .87], [-2.53, -.345, -.94], [-2.53, -.345, .94]], tow: [-3.6, -.2, 0], sill: [[.75, -.25, -.45], [.75, -.25, .45], [-1.35, -.25, -.45], [-1.35, -.25, .45]] },
  RIG: { mass: 1200, I: [1500, 5000, 4400], com: [-.35, 1.15, 0], wheelMax: 40e3, eye: [[1.84, 1.6, -1.1], [1.84, 1.6, 1.1], [-2.53, 1.6, -1.2], [-2.53, 1.6, 1.2]], zf: 1.12, zr: 1.36 },
  SET: { model: 'hd', carry: 4.35, dep: 2.1, high: 5.05, down: 3.55, workZ: 3.5, area: 11, mI: [.6, 4.1, 3.9], tI: [22000, 250000, 245000], proof: 130e3, maxLoad: 6800, stiff: 2.2, rope: 1.78 }, HULL: hdHull } };
export function useModel(n) { if (SET.model === n) return; const a = MODELS.std, b = MODELS[n]; for (const [o, k] of [[TRUCK, 'TRUCK'], [CAR, 'CAR'], [RIG, 'RIG'], [SET, 'SET']]) Object.assign(o, a[k], b[k]); HULL.splice(0, HULL.length, ...b.HULL); }

// ---------- ground ----------
const smin = (a, b, k) => .5 * (a + b - Math.sqrt((a - b) ** 2 + k * k)), smax = (a, b, k) => .5 * (a + b + Math.sqrt((a - b) ** 2 + k * k));
const bump = (x, z) => .16 * Math.sin(x * .9 + z * .5) * Math.sin(z * .8 - x * .3) + .07 * Math.sin(x * 2.3 + 1) * Math.sin(z * 2.1);
export const GROUND = {
  ditch(x, z) {
    const slope = smin(0, -.72 * (z - 3.9), .5) + .06;
    let y = smax(slope, -7 + .62 * (z - 14.2), 1.0);
    if (z < -5.6) y += 2.4 * (-z - 5.6) * clamp((-z - 5.6) / 1.5, 0, 1) + 1.2 * bump(x * .7, z * .6) * clamp(-z - 5.6, 0, 3);
    return y + bump(x, z) * clamp((z - 4.4) / 2, 0, 1);
  },
  city: (x, z) => z > 3.95 || z < -9.3 ? .15 : 0,
  studio: () => 0, junk: () => 0
};

const body = (m, I, p, q) => ({ m, I, p, q, v: [0, 0, 0], w: [0, 0, 0], F: [0, 0, 0], T: [0, 0, 0] });
const push = (b, f, at) => { b.F = add(b.F, f); b.T = add(b.T, cross(sub(at, b.p), f)); };
const velAt = (b, at) => add(b.v, cross(b.w, sub(at, b.p)));
function step(b) {
  b.v = add(b.v, mul(b.F, H / b.m)); b.p = add(b.p, mul(b.v, H));
  const qi = qinv(b.q), wl = rot(qi, b.w), Tl = rot(qi, b.T), I = b.I, g = cross(wl, [I[0] * wl[0], I[1] * wl[1], I[2] * wl[2]]);
  b.w = mul(rot(b.q, [0, 1, 2].map(i => wl[i] + H * (Tl[i] - g[i]) / I[i])), 1 - .15 * H);
  const d = qmul([b.w[0], b.w[1], b.w[2], 0], b.q); b.q = qnorm(b.q.map((v, i) => v + .5 * H * d[i]));
  b.F = [0, 0, 0]; b.T = [0, 0, 0];
}

export const DEFAULTS = { ditch: { mass: 1840, wind: 38, mud: .5, soil: 150 }, city: { mass: 1610, wind: 6, mud: 0, soil: 2000 }, studio: { mass: 1700, wind: 0, mud: 0, soil: 2000 }, junk: { mass: 3610, wind: 8, mud: 0, soil: 150 } };
export const MILES = 25, KWH_MILE = 2.6;

export class Sim {
  constructor(site, opt = {}) {
    useModel(site === 'junk' ? 'hd' : 'std'); this.site = site; this.place = 'lot'; this.stow = 0; this.opt = { ...DEFAULTS[site], sway: true, fail: -1, cut: -1, ...opt };
    this.ground = GROUND[site]; this.t = 0; this.acc = 0; this.phase = 0; this.pt = 0; this.done = false; this.note = '';
    const start = site === 'studio' ? 0 : -34;
    this.truck = body(TRUCK.mass, SET.tI, add(TRUCK.com, [start, 0, 0]), [0, 0, 0, 1]);
    this.truck.dyn = false; this.drive = { x: start, z: 0, v: 0, steer: 0 }; this.jackOut = 0; this.jackDown = 0; this.jackN = [0, 0, 0, 0];
    this.jackZ = site === 'city' ? [-1.95, 1.2] : site === 'junk' ? [-2.6, 2.6] : [-2.6, 2.3];
    this.head = { p: [TRUCK.deckX, TRUCK.deckY + CAR.cg + SET.dep - .01, 0], v: [0, 0, 0], yaw: 0, yawV: 0, tgt: [TRUCK.deckX, TRUCK.deckY + CAR.cg + SET.dep - .01, 0], yawT: 0, vmax: .7 };
    this.lines = [0, 1, 2, 3].map(() => ({ L0: .3, T: 0, mode: 'free', set: 0, rate: 0, len: .3 }));
    this.rig = body(RIG.mass, RIG.I, [0, 0, 0], [0, 0, 0, 1]); this.rigLock = { p: [TRUCK.deckX - CAR.mid, TRUCK.deckY + CAR.cg, 0], q: [0, 0, 0, 1] };
    this.grips = [0, 1, 2, 3].map(() => ({ on: false, off: [0, 0, 0], load: 0, pad: 0, lost: false })); this.latched = false; this.legs = 1; this.alarm = ''; this.stopped = null; this.maxPad = 0; this.maxGrip = 0;
    this.haul = { on: false, T: 0, L0: 0, lim: 0, max: 0 }; this.crawler = { p: [.3, 0, 2.6], up: [0, 1, 0], fwd: [0, 0, 1], out: 0, hooked: false }; this.maxM = 0; this.maxJack = 0; this.rigTilt = 0;
    this.gap = 9; this.minGap = 9; this.peakT = 0; this.peakSum = 0; this.minSF = 99; this.sf = 99; this.measured = 0; this.moment = 0; this.tilt = 0; this.maxOver = 0; this.windNow = [0, 0, 0]; this.rock = false; this.carLock = null; this.joules = 0;
    this.carX = site === 'ditch' ? .3 : TRUCK.deckX;
    const m = this.opt.mass, c = this.car = body(m, SET.mI.map(k => k * m), [0, 0, 0], [0, 0, 0, 1]);
    c.con = {};
    if (site === 'ditch') { c.q = qmul(qaxis(0, 1, 0, -Math.PI / 2 + .3), qaxis(0, 0, 1, -.5)); c.p = [this.carX, this.ground(this.carX, 11) + 1.0, 11]; }
    else c.p = [TRUCK.deckX - CAR.mid, CAR.cg, SET.workZ];
    if (site !== 'studio') { const mud = this.opt.mud; this.opt.mud = 0; this.settling = true; for (let i = 0; i < 480 * 5; i++) this.physics(); this.opt.mud = mud; this.settling = false; c.v = [0, 0, 0]; c.w = [0, 0, 0]; }
    this.t = 0; this.minGap = 9; this.car0 = c.p.slice(); this.log = [];
    this.plan = site === 'studio' ? [] : PLAN[site]; this.plan[0]?.enter?.(this);
    this.anchorPrev = null;
  }
  setMass(m) { const c = this.car; this.opt.mass = m; c.m = m; c.I = SET.mI.map(k => k * m); }
  // truck design coordinates -> world
  t2w(d) { return add(this.truck.p, rot(this.truck.q, sub(d, TRUCK.com))); }
  w2t(p) { return add(rot(qinv(this.truck.q), sub(p, this.truck.p)), TRUCK.com); }
  r2w(l) { return add(this.rig.p, rot(this.rig.q, sub(l, RIG.com))); }
  mid() { return this.latched || this.rigLock ? this.c2w([CAR.mid, 0, 0]) : this.r2w([CAR.mid, 0, 0]); }
  c2w(l) { return add(this.car.p, rot(this.car.q, l)); }
  headW() { return this.t2w(this.head.p); }
  anchor(i, h = this.headW()) { const [a, b] = TRUCK.head; return add(h, rot(qaxis(0, 1, 0, this.head.yaw), [i < 2 ? a : -a, 0, i % 2 ? b : -b])); }
  // how far the hanging car sits from where the plan wants it (wind lean)
  offset() { const m = this.mid(), h = this.head.tgt; return [m[0] - h[0], m[2] - h[2]]; }
  carYaw() { const f = rot(this.car.q, [1, 0, 0]); return Math.atan2(-f[2], f[0]); }
  carPitch() { return Math.asin(clamp(rot(this.car.q, [1, 0, 0])[1], -1, 1)); }
  // knuckle boom: two links, the second telescopes
  ik(p = this.head.p) {
    const dx = p[0] - TRUCK.base[0], dz = p[2], r = Math.hypot(dx, dz), h = p[1] + TRUCK.wrist - TRUCK.base[1];
    const L = th => Math.hypot(r - TRUCK.L1 * Math.cos(th), h - TRUCK.L1 * Math.sin(th));
    let a = .6, b = 1.5; if (L(a) < TRUCK.L2min + .1) { for (let i = 0; i < 24; i++) { const m = (a + b) / 2; L(m) < TRUCK.L2min + .1 ? a = m : b = m; } a = b; }
    return { slew: Math.atan2(-dz, dx), r, th1: a, L2: L(a), th2: Math.atan2(h - TRUCK.L1 * Math.sin(a), r - TRUCK.L1 * Math.cos(a)) };
  }
  normal(x, z) { const e = .05, g = this.ground; return unit([(g(x - e, z) - g(x + e, z)) / (2 * e), 1, (g(x, z - e) - g(x, z + e)) / (2 * e)]); }

  hole() { if (!this.car0) return 1; const d = len(sub(this.car.p, this.car0)); return 1 - .75 * ease((d - 1) / 1.5); }
  contact(key, p, r, k, c, wheel) {
    const car = this.car, S = car.con; let n, pen, deck = false, off = this.w2t(p);
    if (off[0] > TRUCK.deck[0] && off[0] < TRUCK.deck[1] && Math.abs(off[2]) < 1.2 && off[1] > TRUCK.deckY - .3) { n = rot(this.truck.q, [0, 1, 0]); pen = TRUCK.deckY + r - off[1]; deck = true; }
    else { n = this.site === 'city' ? [0, 1, 0] : this.normal(p[0], p[2]); pen = (this.ground(p[0], p[2]) - p[1]) * n[1] + r; }
    if (pen <= 0) { delete S[key]; return; }
    const at = sub(p, mul(n, r - pen)); let v = velAt(car, at); if (deck) v = sub(v, velAt(this.truck, at));
    const vn = dot(v, n), N = Math.max(0, k * pen - c * vn), vt = sub(v, mul(n, vn));
    let s = S[key]; if (!s || s.deck !== deck) s = S[key] = { a: at, deck }; if (deck) s.a = add(s.a, mul(velAt(this.truck, at), H));
    let d = sub(at, s.a); d = sub(d, mul(n, dot(d, n)));
    const mu = deck ? .8 : this.site === 'ditch' ? (wheel ? .5 : .4) : .75, bond = wheel && !deck && this.site === 'ditch' ? this.opt.mud * this.hole() * N * 1.2 : 0; // extra drag, as a multiple of the weight on that wheel
    const max = mu * N + bond; let f = add(mul(d, -9e4), mul(vt, -3e3)); const fl = len(f);
    if (fl > max) { f = mul(f, max / fl); const keep = max / 9e4, dl = len(d); if (dl > keep) { s.a = add(s.a, mul(d, 1 - keep / dl)); } }
    f = add(f, mul(n, N)); push(car, f, at); if (deck && this.truck.dyn) push(this.truck, mul(f, -1), at);
  }

  physics() {
    const { car, truck, head } = this; this.t += H;
    // --- crane tip: rate and acceleration limited servo, with sway damping laid over the plan
    let tg = head.tgt, fx = 0, fz = 0; const I = this.lean ??= [0, 0], sway = this.hoisting && this.opt.sway;
    if (sway) { // follow the swing to damp it, and shift upwind by the average lean so the car hangs over the target
      const m = this.mid(), d = [m[0] - head.p[0], m[2] - head.p[2]];
      for (const j of [0, 1]) I[j] = clamp(I[j] + (d[j] - I[j]) * H / 3, -.8, .8);
      fx = clamp(1.4 * (d[0] - I[0]), -.4, .4); fz = clamp(1.4 * (d[1] - I[1]), -.4, .4); tg = [tg[0] - I[0], tg[1], tg[2] - I[1]];
    } else for (const j of [0, 1]) I[j] *= 1 - .5 * H;
    const d = sub(tg, head.p), dl = len(d), vw = Math.min(head.vmax, Math.sqrt(2 * .45 * dl) * .8, dl * (sway ? 1 : 2.5)), dv = sub(add(mul(d, dl ? vw / dl : 0), [fx, 0, fz]), head.v), dvl = len(dv), am = (sway ? 1.8 : .9) * H;
    head.v = add(head.v, dvl > am ? mul(dv, am / dvl) : dv); head.p = add(head.p, mul(head.v, H));
    const ye = wrap(head.yawT - head.yaw), yv = clamp(ye * 1.2, -.32, .32); head.yawV += clamp(yv - head.yawV, -.4 * H, .4 * H); head.yaw += head.yawV * H;
    // --- wind, with gusts
    const mph = this.opt.wind * .447, gust = .62 + .38 * Math.sin(this.t * .53) * Math.sin(this.t * .19 + 1) + .18 * Math.sin(this.t * 1.7), V = mph * gust;
    this.windNow = [V * .75, 0, V * -.66]; this.V = V;
    // --- lines
    const hw = this.headW(), A = [0, 1, 2, 3].map(i => this.anchor(i, hw)); let sum = [0, 0, 0], M = 0;
    this.lines.forEach((l, i) => {
      const on = !this.rigLock && !l.cut, e = this.r2w(RIG.eye[i]), r = sub(A[i], e), L = l.len = len(r);
      if (!on) { l.T = 0; l.L0 = L * 1.01; l.k = 1e5; return; }
      const k = l.k = SET.rope / (Math.max(L, .5) / 3.7e6 + 1 / 1.6e5), u = mul(r, 1 / L), va = this.anchorPrev ? mul(sub(A[i], this.anchorPrev[i]), 1 / H) : [0, 0, 0];
      const rate = dot(sub(va, velAt(this.rig, e)), u) - l.rate;
      l.T = L > l.L0 ? Math.max(0, k * (L - l.L0) + 5e3 * SET.stiff * rate) : 0; if (l.T > this.peakT) this.peakT = l.T;
      const f = mul(u, l.T); push(this.rig, f, e); if (truck.dyn) push(truck, mul(f, -1), A[i]); sum = add(sum, f);
      // winch control
      let c = 0;
      if (l.mode === 'tension') c = clamp((l.T - l.set) * 9e-5, -TRUCK.winch, TRUCK.winch);
      else if (l.mode === 'pose') c = clamp(5 * (l.want - l.T / k - l.L0), -.45, .45);
      if (l.rate < 0) this.joules += l.T * -l.rate * H / .7;
      l.rate += clamp(c - l.rate, -3 * H, 3 * H); l.L0 = Math.max(.3, l.L0 + l.rate * H);
    });
    this.anchorPrev = A; this.pull = sum;
    if (!this.settling) { const lift = sum[1] + TRUCK.boomMass * G * .5; this.joules += (Math.max(0, lift * head.v[1] + sum[2] * head.v[2] + sum[0] * head.v[0]) / .35 + 3500 + (truck.dyn ? 4000 : 0) + 1000) * H; }
    this.haulLine(); this.couple(V);
    // --- car
    if (this.carLock) { car.p = this.t2w(this.carLock.p); car.q = qmul(truck.q, this.carLock.q); car.v = truck.v.slice(); car.w = [0, 0, 0]; car.F = [0, 0, 0]; car.T = [0, 0, 0]; }
    else if (this.site !== 'studio') {
      push(car, [0, -car.m * G, 0], car.p);
      const q = .5 * 1.22 * Math.abs(V) * V * SET.area, up = clamp((car.p[1] + 6) / 7, .25, 1); push(car, mul([.75, 0, -.66], q * up), this.c2w([-.15, .15, 0]));
      const kw = car.m * 90, rw = CAR.r + G / 4 / 90;
      CAR.wheels.forEach((w, i) => this.contact(i, this.c2w(w), rw, kw, car.m * 5, true));
      HULL.forEach((h, i) => this.contact('h' + i, this.c2w(h), .04, 1.2e5, 6e3, false));
      if (this.site === 'city') { // bumpers of the cars parked in front and behind
        let lo = 9, hi = -9; for (const h of HULL) { const p = this.c2w(h), e = p[0]; if (p[1] < 1.35 && Math.abs(p[2] - 2.78) < 1.6) { if (e < lo) lo = e; if (e > hi) hi = e;
          const F0 = TRUCK.deckX + 2.25 + .38, B0 = TRUCK.deckX - 2.25 - .38; if (e > F0) push(car, [-1.5e5 * (e - F0), 0, 0], p); if (e < B0) push(car, [1.5e5 * (B0 - e), 0, 0], p); } }
        if (hi > -9) { this.gap = Math.min(TRUCK.deckX + 2.63 - hi, lo - (TRUCK.deckX - 2.63)); this.minGap = Math.min(this.minGap, Math.max(0, this.gap)); } else this.gap = 9;
      }
      step(car);
    }
    // --- truck on its four jacks
    if (truck.dyn) {
      push(truck, [0, -truck.m * G, 0], truck.p);
      const b = mix(this.t2w(TRUCK.base), hw, .45); push(truck, [0, -TRUCK.boomMass * G, 0], b);
      if (this.rigLock) push(truck, [0, -RIG.mass * G, 0], this.t2w([TRUCK.deckX, 1, 0]));
      this.feet.forEach((f, i) => {
        const want = sinkOf(this.jackN[i], this.opt.soil); if (want > f.sink) f.sink = Math.min(want, f.sink + .03 * H); // soil under the pad gives way and stays down
        const at = this.t2w(f.d), v = velAt(truck, at), e = sub(at, f.w), N = Math.max(0, 3e6 * (f.pre - e[1] - (f.sink - f.sink0)) - 1.3e5 * v[1]);
        let h = [-3e6 * e[0] - 1.3e5 * v[0], 0, -3e6 * e[2] - 1.3e5 * v[2]]; const hl = len(h), hm = .65 * N; if (hl > hm) h = mul(h, hm / hl);
        this.jackN[i] = N; if (N > this.maxJack) this.maxJack = N; push(truck, [h[0], N, h[2]], at);
      });
      step(truck); this.safety(hw, b, sum);
    } else { this.jackN = [0, 0, 0, 0]; }
  }
  // Ground winch: truck, over a roller at the road's edge, down to a two-hook bridle on the car's rear frame.
  haulLine() {
    const w = this.haul; if (!w.on) { w.T = 0; return; }
    const car = this.car, e = this.c2w(CAR.tow), a = this.t2w(TRUCK.roller), r = sub(a, e), L = len(r), u = mul(r, 1 / L), k = 2.5e5; if (!w.L0) w.L0 = L;
    w.T = L > w.L0 ? Math.max(0, k * (L - w.L0) + 8e3 * (-dot(velAt(car, e), u))) : 0; w.max = Math.max(w.max, w.T); push(car, mul(u, w.T), e);
    if (this.truck.dyn) push(this.truck, [-u[0] * w.T, 0, -u[2] * w.T], this.t2w(TRUCK.fair)); // the roller's downward push goes into its own ground pad
    const v = w.lim ? .4 * clamp((w.lim - w.T) / 4000, -.5, 1) : 0; w.L0 = Math.max(.4, w.L0 - v * H); if (v > 0) this.joules += w.T * v * H / .7;
  }
  // The spider's hold on the car: springy cradles at the wheels, and catch pads that only touch if the car drops 3 cm.
  couple(V) {
    const { rig, car, truck } = this;
    if (this.rigLock) { rig.q = qmul(truck.q, this.rigLock.q); rig.p = add(this.t2w(this.rigLock.p), rot(rig.q, RIG.com)); rig.v = truck.v.slice(); rig.w = [0, 0, 0]; rig.F = [0, 0, 0]; rig.T = [0, 0, 0]; return; }
    push(rig, [0, -RIG.mass * G, 0], rig.p); push(rig, mul([.75, 0, -.66], .5 * 1.22 * Math.abs(V) * V * 1.6 * clamp((rig.p[1] + 6) / 7, .25, 1)), rig.p);
    const up = rot(rig.q, [0, 1, 0]);
    if (this.latched) for (let i = 0; i < 4; i++) {
      const g = this.grips[i];
      if (g.on) { g.off = mul(g.off, 1 - 1.2 * H); const P = this.c2w(CAR.wheels[i]), R = this.r2w(add(CAR.wheels[i], g.off)), f0 = add(mul(sub(R, P), 6e5 * SET.stiff), mul(sub(velAt(rig, P), velAt(car, P)), 1.1e4 * SET.stiff)), fu = dot(f0, up), fx = rot(rig.q, [1, 0, 0]), ff = dot(f0, fx), cap = 600 + .85 * Math.max(0, fu), f = add(add(f0, mul(up, Math.max(0, -1500 - fu))), mul(fx, clamp(ff, -cap, cap) - ff)); /* the cradle lifts, holds fore and aft in step with the weight on it, and barely holds down */ this.maxSlide = Math.max(this.maxSlide || 0, Math.abs(dot(sub(R, P), fx))); push(car, f, P); push(rig, mul(f, -1), P); g.f = f; g.load += (dot(f, up) - g.load) * .05; this.maxGrip = Math.max(this.maxGrip, g.load); } else g.load = 0;
      const S = this.c2w(CAR.sill[i]), pen = dot(sub(this.r2w(CAR.sill[i]), S), up) - RIG.gap; g.pad = 0;
      if (pen > 0 && this.catching) { const vr = sub(velAt(rig, S), velAt(car, S)), vn = dot(vr, up), N = Math.max(0, SET.stiff * (6e5 * pen + 1.1e4 * vn)); let t = mul(sub(vr, mul(up, vn)), 8e3); const tl = len(t); if (tl > .5 * N) t = mul(t, .5 * N / tl); const f = add(mul(up, N), t); push(car, f, S); push(rig, mul(f, -1), S); g.pad = N; this.maxPad = Math.max(this.maxPad, N); }
    }
    step(rig); this.rigTilt = Math.acos(clamp(dot(rot(car.q, [0, 1, 0]), up), -1, 1)) * 57.3;
  }
  latch() { this.latched = true; const qi = qinv(this.rig.q); this.grips.forEach((g, i) => { g.on = true; g.off = sub(add(rot(qi, sub(this.c2w(CAR.wheels[i]), this.rig.p)), RIG.com), CAR.wheels[i]); }); }
  crawlHome(dt) { // steer clear of the line, then drive back to its bay
    const c = this.crawler, side = TRUCK.roller[0] + 1.9, t = c.p[2] > 3 ? (Math.abs(c.p[0] - side) > .1 && c.p[2] > 5 ? [side, c.p[2] - .3] : [side, 2.6]) : [.3, 1.6], d = [t[0] - c.p[0], t[1] - c.p[2]], L = Math.hypot(...d);
    if (L < .08) { if (c.p[2] < 2) c.out = Math.max(0, c.out - dt); return; } const v = Math.min(L, .8 * dt); c.p = [c.p[0] + d[0] / L * v, 0, c.p[2] + d[1] / L * v]; c.fwd = unit([d[0], 0, d[1]]); c.p[1] = this.ground(c.p[0], c.p[2]); c.up = this.normal(c.p[0], c.p[2]);
  }
  loseGrip(i) { this.grips[i].on = false; this.grips[i].lost = true; }
  refuse(title, why) { this.stopped = { title, why }; this.haul.lim = 0; this.done = true; this.log.push(['STOP ' + title, this.t]); }
  // How close the truck is to tipping: holding moment over tipping moment, about each side of the jack footprint.
  safety(hw, boom, pull) {
    const [xf, xr] = TRUCK.jackX, [zl, zr] = this.jackZ, W = TRUCK.mass * G; let sf = 99, over = 0;
    const w = this.haul, hu = w.T ? unit(sub(this.t2w(TRUCK.roller), this.c2w(CAR.tow))) : [0, 0, 0], loads = [[this.t2w(TRUCK.fair), [-hu[0] * w.T, 0, -hu[2] * w.T]], [hw, mul(pull, -1)], [boom, [0, -TRUCK.boomMass * G, 0]]];
    for (const [ax, s, e] of [[2, 1, zr], [2, -1, zl], [0, 1, xf], [0, -1, xr]]) {
      const c = this.t2w(TRUCK.com); let hold = W * (e - c[ax]) * s, tip = 0;
      for (const [p, f] of loads) { const m = -f[1] * (p[ax] - e) * s + f[ax] * s * p[1]; m > 0 ? tip += m : hold -= m; }
      if (tip > 1000 && hold / tip < sf) { sf = hold / tip; over = tip; }
    }
    this.sf = lerp(this.sf, Math.min(sf, 20), .02); this.over = over; if (this.pt > 1 || this.phase > 2) this.minSF = Math.min(this.minSF, this.sf);
    const base = this.t2w(TRUCK.base), r1 = sub(hw, base), rz = Math.hypot(r1[0], r1[2]) || 1, o = [r1[0] / rz, r1[2] / rz], F = mul(pull, -1);
    this.moment = Math.max(0, -F[1] * rz + (F[0] * o[0] + F[2] * o[1]) * (hw[1] + TRUCK.wrist - base[1]) + TRUCK.boomMass * G * rz * .45);
    this.maxM = Math.max(this.maxM, this.moment);
    this.pressure = this.moment / .55 / .0201 / 1e5; // one 160 mm lift cylinder on a 0.55 m lever, in bar
    const up = rot(this.truck.q, [0, 1, 0]); this.tilt = Math.acos(clamp(up[1], -1, 1)) * 57.3;
  }
  brace() {
    const z = this.jackZ; this.feet = [0, 1, 2, 3].map(i => { const d = [TRUCK.jackX[i < 2 ? 0 : 1], 0, z[i % 2]]; const sink = sinkOf(SET.proof, this.opt.soil); return { d, w: this.t2w(d), pre: 0, sink, sink0: sink }; }); // the proof press sank the pads this far, then the jacks levelled up
    const truckWeight = TRUCK.mass * G, W = truckWeight + (TRUCK.boomMass + RIG.mass) * G; const cx = (truckWeight * TRUCK.com[0] + TRUCK.boomMass * G * .3 + RIG.mass * G * TRUCK.deckX) / W, f = (cx - TRUCK.jackX[1]) / (TRUCK.jackX[0] - TRUCK.jackX[1]), r = -z[0] / (z[1] - z[0]);
    this.feet.forEach((q, i) => q.pre = W * (i < 2 ? f : 1 - f) * (i % 2 ? r : 1 - r) / 3e6);
    this.truck.dyn = true; this.truck.v = [0, 0, 0]; this.truck.w = [0, 0, 0];
  }
  setDrive(x, z = 0) {
    const d = this.drive, ov = d.x; d.v = (x - ov) / H; d.steer = Math.atan2(z - d.z, Math.max(1e-6, Math.abs(x - ov))); d.x = x; d.z = z;
    this.truck.p = add(TRUCK.com, [x, 0, z]); this.truck.q = [0, 0, 0, 1]; this.truck.v = [d.v, 0, 0]; this.truck.w = [0, 0, 0];
  }
  // Aim all four lines at one spider pose: directly under the head, "depth" below it, at this pitch.
  aim(depth, pitch) {
    const h = this.headW(), q = qmul(qaxis(0, 1, 0, this.head.yaw), qaxis(0, 0, 1, pitch)), c = add([h[0], h[1] - depth, h[2]], rot(qaxis(0, 1, 0, this.head.yaw), [-CAR.mid, 0, 0]));
    const T = this.lines.map(l => l.T), warp = (T[0] + T[3] - T[1] - T[2]) / 4;
    this.lines.forEach((l, i) => { l.mode = 'pose'; l.want = len(sub(this.anchor(i, h), add(c, rot(q, RIG.eye[i])))) + (i === 0 || i === 3 ? 1 : -1) * clamp(warp * 1.2e-5, -.08, .08); });
  }
  // the tow robot: a small tracked machine that carries the winch hooks down to the car
  moveCrawler(dt) {
    const c = this.crawler, end = this.c2w([-2.75, 0, 0]), d = [end[0] - c.p[0], end[2] - c.p[2]], L = Math.hypot(...d); c.out = Math.min(1, c.out + dt);
    if (L > .05) { const v = Math.min(L, .55 * dt); c.p = [c.p[0] + d[0] / L * v, 0, c.p[2] + d[1] / L * v]; c.fwd = unit([d[0], 0, d[1]]); c.wait = 0; } else c.wait = (c.wait || 0) + dt;
    c.p[1] = this.ground(c.p[0], c.p[2]); c.up = this.normal(c.p[0], c.p[2]); return c.wait > 3;
  }
  // Hard stops, checked every step while anything hangs from the crane.
  guard() {
    if (this.moment > TRUCK.ratedMoment) return this.refuse('Crane limit', 'The crane reached its rated load. It locks every joint and winch and calls for help.');
    if (this.tilt > 2) return this.refuse('Truck leaning', 'A jack pad is sinking and the truck leaned 2°. It locks everything and calls for help.');
    if (this.sf < 1.3 && this.pt > .5) return this.refuse('Tipping margin', 'The tipping margin fell below 1.3 to 1. It locks everything and calls for help.');
  }
  frame(dt) { // advance by real time
    if (this.done) return; this.acc += Math.min(dt, .25);
    while (this.acc >= H) { this.acc -= H; this.tick(); }
  }
  tick() {
    const ph = this.plan[this.phase]; this.pt += H;
    if (this.opt.fail >= 0 && ph?.id === 'swing' && this.pt > 1 && !this.grips[this.opt.fail].lost) this.loseGrip(+this.opt.fail);
    if (this.opt.cut >= 0 && ph?.id === 'swing' && this.pt > 1) this.lines[this.opt.cut].cut = true;
    if (this.latched && !this.carLock && !this.alarm && ['swing', 'set'].includes(ph?.id)) { // load cells: one corner has gone quiet
      const i = this.grips.findIndex((g, k) => g.load < 300 && g.lost), j = this.lines.findIndex(l => l.cut); if (i >= 0) this.alarm = 'grip'; else if (j >= 0) this.alarm = 'line'; if (this.alarm) this.head.vmax = .25; }
    if (this.crawler.hooked || this.crawler.back) { this.crawler.back = true; this.crawlHome(H); }
    if (this.hoisting && this.truck.dyn && !this.done && !this.carLock) this.guard();
    if (ph && !this.done) { const fin = ph.tick(this, H); if (fin) { this.log.push([ph.id, this.t]); if (this.phase < this.plan.length - 1) { this.phase++; this.pt = 0; this.plan[this.phase].enter?.(this); } else this.done = true; } }
    this.physics();
    const t = this.lines.reduce((a, l) => a + l.T, 0); this.sumT = t; this.peakSum = Math.max(this.peakSum, t);
  }
}
export const sinkOf = (N, soil) => { const q = Math.min(.97, N / TRUCK.pad / 1000 / soil); return .01 * q / (1 - q); };
const near = (s, e = .06) => len(sub(add(s.head.tgt, s.hoisting && s.opt.sway && s.lean ? [-s.lean[0], 0, -s.lean[1]] : [0, 0, 0]), s.head.p)) < e && Math.abs(wrap(s.head.yawT - s.head.yaw)) < .03;
const kN = n => (n / 1000).toFixed(1) + ' kN', kg = n => (Math.round(n * 2.2046 / 10) * 10).toLocaleString('en-US') + ' lb';

const arrive = { id: 'arrive', name: 'Drive in', enter(s) { s.from = s.drive.x; }, tick(s) { const T = 7.5, t = Math.min(1, s.pt / T), e = 1 - (1 - t) ** 2.2; s.setDrive(s.from * (1 - e), s.site === 'city' ? -.55 * (1 - ease((t - .45) / .5)) : 0); return s.pt > T + .4; },
  say: s => s.site === 'city' ? 'No cab, no driver. All six wheels steer, so it slides sideways into the lane right beside the parked car.' : 'No cab, no driver. It creeps along the shoulder, scanning the slope, and stops level with the car.' };
const brace = { id: 'brace', name: 'Set the jacks', tick(s, dt) { s.jackOut = ease(s.pt / 1.8); s.jackDown = ease((s.pt - 1.6) / 1.4); if (s.pt > 4 && !s.truck.dyn) { s.drive.v = 0;
    if (sinkOf(SET.proof, s.opt.soil) > .05) { s.refuse('Ground too soft', `It pressed each jack pad down hard before lifting anything, and the shoulder gave way under ${Math.round(SET.proof / 1e3 / TRUCK.pad)} kPa. It won't lift here.`); return false; } s.brace(); }
    if (s.pt > 5 && s.opt.wind > TRUCK.windMax) { s.refuse('Too windy', `Wind is over ${TRUCK.windMax} mph. It stays braced and waits for a lull.`); return false; } return s.pt > 5; },
  say: s => s.site === 'city' ? 'Curb side has no room, so those two jacks drop straight down. The street side goes out 1.3 m, pad included.' : 'All four jacks go wide on pads 1.1 m across. It presses each one down hard first, to prove the ground will hold.' };
const tgtMid = s => { const m = s.c2w([CAR.mid, 0, 0]); return [m[0], m[2]]; };
// Lower the spider over the car, matching its angle, then close the legs.
const gripOn = { id: 'grip', name: 'Grip the wheels', enter(s) { s.up = .9; s.fix = 0; s.head.vmax = .35; }, tick(s, dt) {
    const h = s.head, m = tgtMid(s), o = s.r2w([0, 0, 0]), c = s.car.p, off = Math.hypot(o[0] - c[0], o[2] - c[2]); h.tgt = [m[0], s.gripY, m[1]]; h.yawT = s.carYaw();
    if (s.latched) { s.legs = clamp(s.legs + dt * .6, 0, 1); s.lines.forEach(l => { l.mode = 'tension'; l.set = RIG.mass * G / 4; }); s.catching = s.wait > 3; return (s.wait += dt) > 3.6; }
    s.pitch += clamp(s.carPitch() - s.pitch, -.3 * dt, .3 * dt); if (off < .18 || s.up > .6) s.up = Math.max(0, s.up - .22 * dt); s.fix = clamp(s.fix + (c[1] + s.up - o[1]) * dt * .8, -.6, .6);
    s.aim(h.p[1] - c[1] - s.up - s.fix, s.pitch); const e = len(sub(o, c)); if (s.up === 0 && e < .1 && len(sub(s.rig.v, s.car.v)) < .15) { s.latch(); s.wait = 0; } if (s.pt > 60) s.refuse('No clean grip', 'The wind will not let the spider settle over the wheels. It backs off and waits.'); return false; },
  say: s => s.latched ? 'Two fingers close under each tire and lock. Four catch legs swing in 3 cm under the body, ready if a grip ever lets go.' : 'The spider comes down over the car and tilts to match it. Its legs reach past the doors, so nobody has to get close.' };
// Raise the car a hand's width, weigh it, and decide.
const weigh = { id: 'weigh', name: 'Weigh it', enter(s) { s.y0 = s.car.p[1]; s.depth = s.headW()[1] - s.r2w([0, 0, 0])[1]; s.head.vmax = .2; s.wait = 0; s.back = null; }, tick(s, dt) {
    const h = s.head, up = s.car.p[1] - s.y0, m = tgtMid(s), clear = !Object.keys(s.car.con).length, worst = Math.max(...s.grips.map(g => g.load)); h.tgt = [m[0], s.gripY, m[1]];
    if (s.back) { s.depth += .08 * dt; s.aim(s.depth, s.pitch); if (s.sumT < RIG.mass * G * 1.6 || s.pt > 60) s.refuse(...s.back); return false; }
    if (s.wait > 1.5 && s.measured > SET.maxLoad) s.back = ['Too heavy', `It weighs ${kg(s.measured)}, and this truck may carry ${kg(SET.maxLoad)}. It set the pickup back down.`];
    else if (s.moment > .9 * TRUCK.ratedMoment) s.back = ['Too heavy', `Lifting this car would take over 90% of what the crane is rated for, out at this reach. It set the car back down.`];
    else if (worst > .8 * RIG.wheelMax) s.back = ['Too heavy', `One wheel is carrying ${kN(worst)}, too close to the ${kN(RIG.wheelMax)} a grip may hold. It set the car back down.`];
    else if (s.sf < 1.5) s.back = ['Too heavy', 'The tipping margin fell below 1.5 to 1 before the car was even clear. It set the car back down.'];
    if (!clear) s.airY = s.car.p[1]; const high = clear && s.car.p[1] > s.airY + .08; if (!high && !s.wait) s.depth -= .09 * dt; s.aim(s.depth, s.pitch); if (high || s.wait) { s.wait += dt; s.measured = lerp(s.measured || s.sumT / G - RIG.mass, s.sumT / G - RIG.mass, .004); } if (s.pt > 60) s.refuse('Not lifting', 'The car is not coming up. It backs off and calls for help.'); return s.wait > 2.5; },
  say: s => s.back ? 'Too much. It is setting the car back down.' : s.wait > .2 ? `Just off the ground, it stops. Every grip now holds its full share, and the car weighs ${kg(s.measured)}.` : `It lifts slowly and watches every load cell. ${kN(s.sumT)} so far.` };
const caught = s => s.alarm === 'grip' ? `A wheel grip let go. ${s.maxPad > 0 ? 'The car settled onto its catch leg' : 'The other three hold the car, with the catch legs waiting just below'}, tipped ${s.rigTilt.toFixed(1)}°. It slows down and heads for the deck, the closest safe place.` : s.alarm === 'line' ? 'A line is gone. The other three hold the spider, and it slows down and heads for the deck.' : '';
const setdown = { id: 'set', name: 'Set it on the deck', enter(s) { s.head.vmax = s.alarm ? .2 : .3; }, tick(s, dt) {
  const h = s.head, e = s.offset(), err = Math.hypot(...e), sp = Math.hypot(s.car.v[0], s.car.v[2]), low = s.car.p[1] < TRUCK.deckY + CAR.cg + .12, W = s.measured * G;
  s.depth = SET.dep; s.aim(SET.dep, 0); s.lull = !s.settled && !low && (err > .15 || sp > .22);
  h.tgt = [TRUCK.deckX, s.settled || (s.lull ? h.p[1] : SET.down), 0]; if (!s.settled && s.sumT < RIG.mass * G + W * .12) s.settled = h.p[1];
  if (s.settled) { s.hold = (s.hold || 0) + dt; s.hoisting = false; if (s.hold > 1.2) s.lines.forEach(l => { l.mode = 'tension'; l.set = 900; }); if (s.hold > 2.6) { s.landErr = Math.hypot(s.w2t(s.c2w([CAR.mid, 0, 0]))[0] - TRUCK.deckX, s.w2t(s.car.p)[2]); const qi = qinv(s.truck.q); s.carLock = { p: s.w2t(s.car.p), q: qmul(qi, s.car.q) }; s.rigLock = { p: s.w2t(s.r2w([0, 0, 0])), q: qmul(qi, s.rig.q) }; return true; } } return false; },
  say: s => s.settled ? 'Lines went slack, so the deck has the weight. Wheel locks close.' : s.lull && !s.opt.sway ? 'It will not lower a swinging car. Turn sway control on and it steadies in seconds.' : s.lull ? 'A gust has it off center. Holding still until it hangs true over the deck.' : caught(s) || `Lowering slowly and waiting for the lines to lose the load: ${kN(Math.max(0, s.sumT - RIG.mass * G))} left.` };
const pack = { id: 'pack', name: 'Pack up', enter(s) { s.head.vmax = .7; }, tick(s, dt) { if (s.truck.dyn) { s.truck.dyn = false; s.setDrive(0, 0); s.drive.v = 0; } s.jackDown = 1 - ease(s.pt / 1.3); s.jackOut = 1 - ease((s.pt - 1.1) / 1.6); return s.pt > 3.1; }, say: () => 'The spider stays on and ties the car down. Jacks come up.' };
const leave = { id: 'leave', name: 'Drive off', tick(s) { const T = 7; s.setDrive(38 * (Math.min(1, s.pt / T)) ** 2.1, 0); return s.pt > T; }, say: s => `Done. ${kg(s.opt.mass)} car, crane peaked at ${Math.round(s.maxM / TRUCK.ratedMoment * 100)}% of its limit, tightest tipping margin ${s.minSF.toFixed(1)} to 1.` };
const swing = { id: 'swing', name: 'Swing it over', enter(s) { s.head.vmax = s.alarm ? .25 : .55; s.leg = 0; }, tick(s) {
  s.aim(s.depth = SET.dep, 0); const h = s.head;
  if (s.leg === 0) { h.yawT = 0; h.tgt = [TRUCK.deckX, SET.carry, s.site === 'ditch' ? 5.2 : SET.workZ]; if (near(s, .25)) s.leg = 1; }
  else { h.tgt = [TRUCK.deckX, SET.carry, 0]; if (Math.hypot(...s.offset()) < .2 && Math.hypot(s.car.v[0], s.car.v[2]) < .2) return true; if (!s.opt.sway && s.pt > 25) return true; } return false; },
  say: s => caught(s) || (s.opt.sway ? 'The crane tip leads and trails the load to cancel the swing, the way you steady a bucket by moving your hand.' : 'Sway control is off. Watch the car swing.') };
const lift = { id: 'lift', name: 'Lift and level', enter(s) { s.head.vmax = .06; }, tick(s, dt) {
    const h = s.head; if (s.site !== 'ditch') h.tgt = [TRUCK.deckX, SET.carry, SET.workZ]; else h.tgt = [s.liftX ??= tgtMid(s)[0], SET.carry, 5.4];
    const soft = ease(s.pt / 2.5); const gentle = s.site === "junk" ? .6 : 1; h.vmax = .06 + .39 * soft * gentle; s.depth = Math.max(SET.dep, s.depth - (s.site !== "ditch" ? .25 : .45) * soft * gentle * dt); if (s.pt > 1) s.pitch += clamp(-s.pitch, -.12 * dt, .12 * dt); s.aim(s.depth, s.pitch);
    return (s.depth <= SET.dep && Math.abs(s.carPitch()) < .05 && near(s, .4)) || s.pt > 60; },
  say: s => { const g = s.grips.map(q => q.load), f = (g[0] + g[1]) / Math.max(1, g[0] + g[1] + g[2] + g[3]); return s.site === 'city' ? `${kg(s.measured)}, ${Math.round(f * 100)}% of it on the front wheels. The front lines pull harder so it rises flat between the bumpers.` : `Each of the four lines trims its own length to bring the nose up level. The crane is at ${Math.round(s.moment / TRUCK.ratedMoment * 100)}% of its limit.`; } };
const reach = { id: 'reach', name: 'Bring the spider over', enter(s) { s.rigLock = null; s.anchorPrev = null; s.lines.forEach(l => { l.L0 = l.want = l.len; l.rate = 0; }); s.hoisting = true; s.pitch = 0; s.head.vmax = .7; s.leg = 0; s.lines.forEach(l => { l.mode = 'pose'; }); }, tick(s, dt) {
    const h = s.head, m = tgtMid(s); s.gripY = s.site !== 'ditch' ? SET.carry : 3.0; s.aim(SET.dep, s.pitch); s.legs = Math.max(0, s.legs - dt * .8);
    if (s.leg === 0) { h.tgt = [TRUCK.deckX, SET.high, 0]; if (h.p[1] > SET.high - .15) s.leg = 1; } else if (s.site === 'ditch' && s.leg === 1) { h.tgt = [TRUCK.deckX, 4.0, 4.6]; if (h.p[2] > 3.6) s.leg = 2; }
    else { h.tgt = [m[0], s.site === 'ditch' ? 3.8 : SET.high, m[1]]; h.yawT = s.carYaw(); if (near(s, .2)) return true; } return s.pt > 50; },
  say: s => s.site === 'city' ? 'Fifteen inches of bumper gap at each end, so towing it out is impossible. The boom stays under 4.5 m and carries the spider right over the roof.' : 'Now the crane picks up the spider and carries it out over the car, close to the road where the reach is short.' };

// ---------- the junkyard run: pick up, haul, unload ----------
const T0 = () => TRUCK.deckY + CAR.cg;
const place = { id: 'down', name: 'Set it in the yard', enter(s) { s.settled = 0; s.hold = 0; s.head.vmax = s.alarm ? .2 : .3; }, tick(s, dt) {
    const h = s.head, err = Math.hypot(...s.offset()), sp = Math.hypot(s.car.v[0], s.car.v[2]), low = s.car.p[1] < CAR.cg + .12, W = s.measured * G; s.aim(SET.dep, 0); s.lull = !s.settled && !low && (err > .15 || sp > .22);
    h.tgt = [TRUCK.deckX, s.settled || (s.lull ? h.p[1] : CAR.cg + SET.dep - .3), SET.workZ]; if (s.pt > 90) { s.refuse('Won\'t settle', 'The pickup keeps swinging, so it will not lower it. It holds still and calls for help. Turn sway control on and it steadies in seconds.'); return false; } if (!s.settled && s.sumT < RIG.mass * G + W * .12) s.settled = h.p[1];
    if (s.settled) { s.hold += dt; s.hoisting = false; if (s.hold > 1.2) { s.lines.forEach(l => { l.mode = 'tension'; l.set = RIG.mass * G / 4; }); return s.hold > 2.6; } } return false; },
  say: s => s.settled ? 'The ground has the weight now. The lines only hold up the spider.' : `Lowering into the slot the yard worker picked. ${kN(Math.max(0, s.sumT - RIG.mass * G))} left on the lines.` };
const JUNK = [
  { ...arrive, say: () => 'A dead one-ton diesel: flat tires, no brakes, nothing rolls. The truck stops beside it, so it never needs a push.' },
  { ...brace, say: () => 'Pads 1.3 m across go out past both ends of the pickup. It presses each one down hard first, to prove the ground will hold.' },
  { ...reach, say: () => 'The bigger spider reaches 4.4 m from front leg to back leg and clears the roof on the way over.' },
  { ...gripOn, say: s => s.latched ? 'Long fingers at the back slide under both dual tires at once. Four catch legs swing in under the steel frame, not the body.' : 'The front legs run close to the body. The back legs sit wider, to clear the dual-wheel fenders.' },
  { ...weigh, say: s => s.back ? 'Too much. It is setting the pickup back down.' : s.wait > .2 ? `Just off the ground, it stops and weighs it: ${kg(s.measured)}.` : `Lifting slowly. ${kN(s.sumT)} on the lines so far.` },
  { ...lift, name: 'Lift and level', say: s => `The engine is up front, so the front lines pull harder and keep it flat. The crane is at ${Math.round(s.moment / TRUCK.ratedMoment * 100)}% of its limit.` },
  { ...swing, say: s => caught(s).replace('The car', 'The pickup').replace('hold the car', 'hold the pickup') || 'It carries the pickup over its own deck, and the crane tip moves to cancel the swing.' },
  { ...setdown, say: s => s.settled ? 'The deck has the weight. Wheel locks close, and a pan under it catches any oil, coolant or diesel.' : caught(s) || `Lowering until the lines lose the load: ${kN(Math.max(0, s.sumT - RIG.mass * G))} left.` },
  { id: 'fold', name: 'Fold up for the road', tick(s, dt) { s.stow = ease((s.pt - .6) / 3); s.legs = 1 - ease(s.pt / .6); if (s.truck.dyn) { s.truck.dyn = false; s.setDrive(0, 0); s.drive.v = 0; } s.jackDown = 1 - ease((s.pt - 2) / 1.3); s.jackOut = 1 - ease((s.pt - 3.1) / 1.6); return s.pt > 5.2; }, say: () => 'The deck locks have the pickup now, so the spider lets go and folds its legs up over the roof. That brings it back to legal road width.' },
  { id: 'haul', name: 'Haul it', enter(s) { s.kwh0 = s.joules; }, tick(s) { const T = 7; if (s.place === 'lot') { s.setDrive(46 * Math.min(1, s.pt / T) ** 2.1, 0); if (s.pt > T) { s.joules += MILES * KWH_MILE * 3.6e6; s.place = 'yard'; s.drive.x = -34; s.setDrive(-34, 0); s.pt = 0; } return false; } const t = Math.min(1, s.pt / 7.5); s.setDrive(-34 * (1 - t) ** 2.2, 0); return s.pt > 7.9; },
    say: s => s.place === 'lot' ? `Off to the junkyard with ${kg(s.measured)} on the deck. All four pickup wheels are locked down.` : `${MILES} miles later, about ${Math.round(MILES * KWH_MILE)} kWh used. A yard worker checks the paperwork and points to a slot.` },
  { id: 'brace2', name: 'Jacks down again', enter(s) { s.leg = 0; }, tick(s) { s.jackOut = ease(s.pt / 1.8); s.jackDown = ease((s.pt - 1.6) / 1.4); s.stow = 1 - ease((s.pt - .5) / 3); if (s.pt > 3.6 && !s.truck.dyn) { s.drive.v = 0; s.brace(); } s.legs = ease((s.pt - 4) / 1.6); return s.pt > 6; }, say: () => 'Same routine in reverse. Jacks out, legs down, and the fingers close under the tires again.' },
  { id: 'off', name: 'Lift it off', enter(s) { s.rigLock = s.carLock = null; s.anchorPrev = null; s.car.con = {}; for (const b of [s.car, s.rig]) { b.v = [0, 0, 0]; b.w = [0, 0, 0]; } s.latch(); s.catching = true; s.lines.forEach((l, i) => { l.len = len(sub(s.anchor(i), s.r2w(RIG.eye[i]))); l.L0 = l.want = l.len; l.rate = 0; }); s.hoisting = true; s.depth = s.headW()[1] - s.r2w([0, 0, 0])[1]; }, tick(s, dt) {
      const h = s.head, on = ease(s.pt / 3); h.vmax = .05 + .2 * on; s.depth += clamp(SET.dep - s.depth, -.1 * dt, .1 * dt); s.aim(s.depth, 0); h.tgt = [TRUCK.deckX, SET.carry, 0]; return s.pt > 3 && near(s, .12) && Math.hypot(...s.offset()) < .2; }, say: s => `Straight up off the deck. ${kN(s.sumT)} on the lines.` },
  { id: 'out', name: 'Swing it out', enter(s) { s.head.vmax = .5; }, tick(s) { s.aim(SET.dep, 0); s.head.tgt = [TRUCK.deckX, SET.carry, SET.workZ]; if (s.pt > 60) s.refuse('Won\'t settle', 'The pickup keeps swinging, so it will not lower it. It holds still and calls for help. Turn sway control on and it steadies in seconds.'); return near(s, .15) && Math.hypot(...s.offset()) < .2 && Math.hypot(s.car.v[0], s.car.v[2]) < .2; }, say: s => `Out over the slot. Tipping margin ${s.sf.toFixed(1)} to 1.` },
  place,
  { id: 'letgo', name: 'Let go', tick(s, dt) { if (s.pt > .3) s.catching = false; if (s.pt > 1.2 && s.latched) { s.latched = false; s.grips.forEach(g => { g.on = false; g.load = 0; g.pad = 0; }); } s.legs = 1 - ease(s.pt / 1.6); if (s.pt < 2) return false; if (!s.up1) { s.up1 = 1; s.hoisting = true; s.rise = s.headW()[1] - s.r2w([0, 0, 0])[1]; s.head.vmax = .45; } s.rise += clamp(SET.dep - s.rise, -.2 * dt, .2 * dt); s.aim(s.rise, 0); s.head.tgt = [TRUCK.deckX, SET.high, SET.workZ]; return near(s, .15); }, say: () => 'The fingers open, the legs swing clear and the spider lifts straight up off the pickup.' },
  { id: 'home', name: 'Bring the spider home', enter(s) { s.leg = 0; s.head.vmax = .6; }, tick(s) { s.aim(SET.dep, 0); const h = s.head; h.tgt = s.leg ? [TRUCK.deckX, T0() + SET.dep, 0] : [TRUCK.deckX, SET.high, 0]; if (!s.leg && near(s, .12)) s.leg = 1; if (s.leg && near(s, .06) && len(s.rig.v) < .1) { s.hoisting = false; s.rigLock = { p: [TRUCK.deckX - CAR.mid, T0(), 0], q: [0, 0, 0, 1] }; return true; } return false; }, say: () => 'The yard drains the fluids and pulls the battery before anything gets crushed.' },
  { ...pack, tick(s, dt) { s.stow = ease(s.pt / 2.6); return pack.tick(s, dt); }, say: () => 'Spider folded, jacks up.' },
  { ...leave, say: s => `Delivered. ${kg(s.measured)} pickup, crane peaked at ${Math.round(s.maxM / TRUCK.ratedMoment * 100)}% of its limit, tightest tipping margin ${s.minSF.toFixed(1)} to 1, ${Math.round(s.joules / 3.6e6)} kWh in all.` }];

export const PLAN = {
  junk: JUNK,
  ditch: [arrive, brace,
    { id: 'hook', name: 'Send the hooks down', enter(s) { s.crawler.p = [TRUCK.roller[0], 0, 2.6]; }, tick(s, dt) { if (s.moveCrawler(dt)) { s.crawler.hooked = true; return true; } return s.pt > 60; }, say: s => s.crawler.wait > 0 ? 'It clips two hooks to the frame at the back of the car, not to the wheels.' : `The car is ${Math.abs(s.car.p[1]).toFixed(1)} m below the road, nose down. A small tracked robot takes the winch line down to it.` },
    { id: 'pull', name: 'Winch it uphill', enter(s) { s.haul.on = true; s.haul.L0 = 0; s.stall = 0; }, tick(s, dt) {
        const c = s.car, spd = len(c.v), w = s.haul; w.lim = Math.min(TRUCK.haul, 3000 + 4500 * s.pt); s.stall = w.T > TRUCK.haul * .9 && spd < .03 ? s.stall + dt : 0;
        if (s.stall > 4) { s.refuse('Stuck too deep', `The winch reached its ${kN(TRUCK.haul)} limit and the car isn't moving. Pulling harder could tear the hooks out, so it stops and calls a crew.`); return false; }
        if (c.p[2] < 6.1) { w.lim = 0; return true; } if (s.pt > 150) s.refuse('Stuck too deep', 'The car stopped coming. It holds the line and calls a crew.'); return false; },
      say: s => `One winch does all the dragging, straight up the slope. ${kN(s.haul.T)} now, and it stops at ${kN(TRUCK.haul)}. The crane carries none of this.` },
    reach, gripOn, weigh,
    { ...lift, enter(s) { lift.enter(s); s.haul.on = false; s.crawler.hooked = false; } },
    swing, setdown, pack, leave],
  city: [arrive, brace, reach, gripOn, weigh, { ...lift, name: 'Straight up' }, swing, setdown, pack, leave]
};
