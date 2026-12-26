// The big-rig job. A semi lies on its side; air cushions, two ground winches and a crane roll it back onto its wheels.
// Solved in the cross-section: the rig is one stiff body that can slide, lift and roll, but not twist along its length.
// Lying down: u runs from the tires (0) to the roof (4.1), along +z. w runs up from the side on the road (0) to the other side (2.6).
import { clamp, ease, lerp } from './sim.js';
const G = 9.81, D = Math.PI / 180, H = 1 / 960;
export const RIGG = { hgt: 4.1, wid: 2.6, empty: 15000, legal: 36300, floor: 1.2 };
export const BIG = { mass: 42000, rated: 45500, z: -5.6, base: 2.3, edge: -1.0, back: -9.4, fair: [-4.2, 1.0], moment: 1478e3 /* rated, 150.7 t.m class */, hook: 392e3, winch: 60e3, winches: 2, beam: 2600, bags: 5, bag: 75e3 /* each, flat */, bagH: 2.4, bagU: 2.6, windMax: 30, len: 12.4 };
export const BIGDEF = { mass: RIGG.legal, wind: 15, shift: 0, wet: false, air: true };
export class BigSim {
  constructor(o = {}) {
    this.opt = { ...BIGDEF, cut: 0, burst: 0, ...o }; const m = this.m = this.opt.mass, c = m - RIGG.empty, h = 2.05 + (c > 0 ? 0 : 0);
    this.cg = [(RIGG.empty * 1.25 + c * h) / m, (RIGG.empty * 1.3 + c * (1.3 - this.opt.shift)) / m]; this.I = m * 1.7;
    this.a = 0; this.w = 0; this.p = [this.cg[0], this.cg[1]]; this.v = [0, 0]; this.con = {}; this.t = 0; this.pt = 0; this.phase = 0; this.log = []; this.done = false; this.stopped = null; this.alarm = '';
    this.crane = { max: BIG.hook * .8, T: 0, cmd: 0, L0: 0, rate: 0, k: 8e5 /* straps and rope stretch together */, on: false }; this.win = { max: BIG.winch * 2, T: 0, cmd: 0, L0: 0, rate: 0, k: 5e5, on: false }; this.air = { F: 0, h: 0, want: 0, n: BIG.bags };
    this.head = [-3.6, 5.2]; this.headT = [-3.6, 5.2]; this.goal = 0; this.jack = 0; this.x = -34; this.robot = 0; this.beamOn = 0; this.strap = 0;
    this.moment = 0; this.maxM = 0; this.minSF = 99; this.sf = 99; this.slide = 99; this.minSlide = 99; this.peakC = this.peakW = this.peakA = 0; this.maxRate = 0; this.joules = 0; this.measured = 0; this.acc = 0; this.drift = 0;
  }
  get plan() { return BIGPLAN; }
  // point on the rig (u, w) to the road's (z, y)
  at(u, w) { const c = Math.cos(this.a), s = Math.sin(this.a), a = u - this.cg[0], b = w - this.cg[1]; return [this.p[0] + a * c - b * s, this.p[1] + a * s + b * c]; }
  push(f, p, S) { S.F[0] += f[0]; S.F[1] += f[1]; S.M += (p[0] - this.p[0]) * f[1] - (p[1] - this.p[1]) * f[0]; }
  vel(p) { return [this.v[0] - this.w * (p[1] - this.p[1]), this.v[1] + this.w * (p[0] - this.p[0])]; }
  // moment about the downhill tire edge, positive = rolls it upright
  lever(p, f) { const o = this.at(0, 0); return (p[0] - o[0]) * f[1] - (p[1] - o[1]) * f[0]; }
  tick() {
    const S = { F: [0, -this.m * G], M: 0 }, o = this.at(0, 0), A = this.at(RIGG.hgt, RIGG.wid), mu = this.opt.wet ? .45 : .7; this.A = A;
    // road contacts: tires (soft) and the trailer's side (stiff)
    let pin = 0; for (const [k, u, w, K] of [['tr', 0, 0, 4.5e6], ['tl', 0, RIGG.wid, 4.5e6], ['s1', RIGG.floor, 0, 5e6], ['s2', RIGG.hgt, 0, 5e6]]) {
      const p = this.at(u, w), pen = -p[1]; if (pen <= 0) { delete this.con[k]; continue; } const v = this.vel(p), N = Math.max(0, K * pen - 9e4 * v[1]), a = this.con[k] ??= { z: p[0] }; let f = -2.5e6 * (p[0] - a.z) - 6e4 * v[0]; if (Math.abs(f) > mu * N) { f = Math.sign(f) * mu * N; a.z = p[0]; } a.N = N; pin += N; this.push([f, N], p, S);
    }
    // wind, blowing from the roof side toward the truck, on the rig's side or roof
    const gust = 1 + .3 * Math.sin(this.t * .7) * Math.sin(this.t * 1.9 + 1), V = this.opt.wind * .447 * gust, tall = Math.abs(Math.sin(this.a)) * RIGG.hgt + Math.cos(this.a) * RIGG.wid; this.push([-.5 * 1.22 * V * V * 1.2 * 19 * tall, 0], this.p, S);
    // cushions push square to the trailer's side, less as they rise
    const b = this.at(BIG.bagU, 0), hb = Math.max(0, b[1]), cap = this.air.n * BIG.bag * clamp(1 - hb / BIG.bagH, 0, 1); this.airCap = cap; this.air.h += clamp(this.air.want - this.air.h, -.4 * H, .2 * H); this.air.F = this.a > 60 * D ? 0 : clamp(6e5 * (this.air.h - hb) + 6e4 * clamp(-this.vel(b)[1], -1, 1) * (this.air.h > hb ? 1 : 0), 0, cap); /* a filled cushion is an air spring */ this.push([-Math.sin(this.a) * this.air.F, Math.cos(this.a) * this.air.F], b, S); this.peakA = Math.max(this.peakA, this.air.F);
    // lines
    const line = (l, src) => { const r = [src[0] - A[0], src[1] - A[1]], L = Math.hypot(...r), u = [r[0] / L, r[1] / L]; l.len = L; l.u = u; if (!l.on) { l.T = 0; l.L0 = L; l.rate = 0; return; } const v = this.vel(A), pv = l.prev ? (L - l.prev) / H : 0; l.prev = L; l.T = L > l.L0 ? Math.max(0, l.k * (L - l.L0) + 3e4 * clamp(pv - l.rate, -1, 1)) : 0; this.push([u[0] * l.T, u[1] * l.T], A, S); l.pv = (l.pv || 0) + (clamp(pv, -1, 1) - (l.pv || 0)) * .02; const c = l.want == null ? clamp(l.pv + (l.T - l.cmd) * 8e-6, -.6, .6) : clamp(l.wv + 6 * (l.want - l.L0) + Math.max(0, l.T - l.max) * 3e-5, -.6, .6); if (l.rate < 0) this.joules += l.T * -l.rate * H / .7; l.rate += clamp(c - l.rate, -8 * H, 8 * H); l.L0 += l.rate * H; };
    line(this.crane, this.head); this.win.k = 5e5 * (this.opt.cut ? .5 : 1); this.win.max = BIG.winch * (this.opt.cut ? 1 : 2); line(this.win, BIG.fair);
    for (let i = 0; i < 2; i++) this.head[i] += clamp(this.headT[i] - this.head[i], -.7 * H, .7 * H);
    this.v[0] += S.F[0] / this.m * H; this.v[1] += S.F[1] / this.m * H; this.w += S.M / this.I * H; this.p[0] += this.v[0] * H; this.p[1] += this.v[1] * H; this.a += this.w * H;
    // load on the truck
    const T = this.crane.T, cz = this.crane.on ? -this.crane.u[0] * T : 0, cy = (this.crane.on ? this.crane.u[1] * T : 0) + (this.beamOn ? BIG.beam * G : 0), W = this.win.T, wz = -this.win.u[0] * W, wy = -this.win.u[1] * W; // wz pulls the truck toward the rig, wy down
    this.moment = Math.abs((this.head[0] - BIG.z) * cy + cz * (this.head[1] - BIG.base)); if (this.crane.on || this.beamOn) this.maxM = Math.max(this.maxM, this.moment); const w0 = BIG.mass * G;
    const over = cy * Math.max(0, this.head[0] - BIG.edge) + Math.max(0, cz) * this.head[1] + Math.max(0, wz) * BIG.fair[1], hold = w0 * (BIG.edge - BIG.z) + cy * Math.max(0, BIG.edge - this.head[0]) + Math.max(0, -wy) * 0; this.sf = over > 1e3 ? Math.min(20, hold / over) : 20; const side = Math.abs(cz + wz); this.slide = side > 500 ? Math.min(20, mu * (w0 + cy) / side) : 20;
    if (this.crane.on) { this.minSF = Math.min(this.minSF, this.sf); this.minSlide = Math.min(this.minSlide, this.slide); this.peakC = Math.max(this.peakC, T); this.peakW = Math.max(this.peakW, W / (this.opt.cut ? 1 : 2)); } this.maxRate = Math.max(this.maxRate, Math.abs(this.w)); this.drift = o[0];
    this.t += H; this.pt += H; const ph = BIGPLAN[this.phase];
    if (!this.done) { if (this.crane.on && this.t > 1) { if (this.moment > BIG.moment) this.stop('Crane limit', 'The crane reached its rated load, so every winch locked. It calls for a second truck.'); else if (this.sf < 1.3 || this.slide < 1.25) this.stop('Footing', 'The truck was close to tipping or sliding, so every winch locked. It calls for a second truck.'); }
      if (!this.done && ph.tick(this, H)) { this.log.push([ph.id, this.t]); this.phase++; this.pt = 0; if (this.phase >= BIGPLAN.length) { this.phase--; this.done = true; } else BIGPLAN[this.phase].enter?.(this); } }
  }
  stop(title, why) { this.stopped = { title, why }; this.done = true; this.log.push(['STOP ' + title, this.t]); this.crane.cmd = this.crane.T; this.win.cmd = this.win.T; }
  // weight moment about the tire edge that has to be beaten; negative once it is past the balance point
  need() { return this.m * G * (this.p[0] - this.at(0, 0)[0]); }
  // Move the target angle and share the work between cushions, winches and crane.
  roll(to, rate, dt) {
    this.gv = (this.gv || 0) + clamp(Math.min(rate, Math.max(0, to - this.goal) * 1.5) - (this.gv || 0), -2 * D * dt, 1 * D * dt); this.goal += this.gv * dt; const W = this.seen * G, o = this.at(0, 0), cgz = this.p[0] - o[0], err = this.goal - this.a; let M = W * cgz + this.I * 1.2 * err; const A = this.A, deg = this.a / D, wl = this.lever(A, this.win.u), cl = this.crane.on ? this.lever(A, this.crane.u) : 0, wcap = BIG.winch * (this.opt.cut ? 1 : 2) * .92; let ac = 0, wc = 0, cc = 0;
    if (this.air.on && deg < 44) { ac = clamp(M * (this.crane.on ? .8 : 1) / BIG.bagU, 0, this.airCap * .92); } this.air.want = this.air.on && this.goal < 47 * D ? BIG.bagU * Math.sin(this.goal) + ac / 6e5 : 0; M -= Math.min(this.air.F, ac * 1.1) * BIG.bagU;
    if (this.crane.on) {
      // the crane leans one way to help, then leans back to be the brake
      const lean = lerp(-.3, 2, ease((deg - 16) / 16)) - (deg > 75 ? 1.6 * ease((deg - 75) / 12) : 0); this.headT = [A[0] + lean, clamp(A[1] + 3.6, 5.4, 9)];
      if (cl > .9) { cc = clamp(M * .45 / cl, 2e4, BIG.hook * .8); wc = clamp((M - cc * cl) / wl, 4e3, wcap); cc = clamp((M - wc * wl) / cl, 2e4, BIG.hook * .8); }
      else { cc = 4.5e4; wc = clamp((M - cc * cl) / wl, 4e3, wcap); if (cl < -.25) cc = clamp((M - wc * wl) / cl, 1.5e4, BIG.hook * .8); }
    }
    this.crane.cmd += clamp(cc - this.crane.cmd, -1.2e5 * dt, 1.2e5 * dt); this.win.cmd += clamp(wc - this.win.cmd, -8e4 * dt, 8e4 * dt);
    if (this.crane.on) { const c = Math.cos(this.goal), n = Math.sin(this.goal), g = [o[0] + RIGG.hgt * c - RIGG.wid * n, o[1] + RIGG.hgt * n + RIGG.wid * c], far = q => Math.hypot(q[0] - g[0], q[1] - g[1]); if (cl < -.3 && !this.brake) { this.brake = true; this.trim = this.crane.L0 - far(this.head); } if (!this.air.on && !this.brake) { this.wtrim ??= this.win.L0 - far(BIG.fair); this.wtrim += clamp((this.win.T - wc) * 3e-6, -.15, .15) * dt; this.win.wv = 0; this.win.want = far(BIG.fair) + this.wtrim; } else this.win.want = null; if (this.brake) { const w = far(this.head) + this.trim + (this.trimV = (this.trimV || 0) + clamp(((M - wc * wl) / (cl < -.25 ? cl : -9e9) - this.crane.T) * -2e-7 * dt, -.05 * dt, .05 * dt)); this.crane.wv = clamp((w - (this.crane.want ?? w)) / dt, -.5, .5); this.crane.want = w; } }
  }
  frame(dt) { this.acc += dt; while (this.acc >= H) { this.acc -= H; this.tick(); } }
}
const kN = n => Math.round(n / 1000) + ' kN', tn = n => (n / 1000).toFixed(1) + ' tonnes', deg = s => Math.round(s.a / D);
export const BIGPLAN = [
  { id: 'arrive', name: 'Pull up beside it', tick(s) { s.x = lerp(-34, 0, 1 - (1 - Math.min(1, s.pt / 8)) ** 2); return s.pt > 8.3; }, say: s => `A loaded semi is on its side across the shoulder and a lane: ${tn(s.opt.mass)}. The truck parks on the wheel side.` },
  { id: 'brace', name: 'Set the jacks', tick(s) { s.jack = ease(s.pt / 3.5); if (s.pt > 4.5 && s.opt.wind > BIG.windMax) s.stop('Too windy', `A trailer this tall is a sail. Over ${BIG.windMax} mph it waits.`); return s.pt > 5; }, say: () => 'The jacks reach low, under where the trailer floor will swing, between its axles.' },
  { id: 'bags', name: 'Slide in the cushions', tick(s) { s.robot = clamp(s.pt / 7, 0, 1); if (s.pt > 7.5 && !s.opt.air) { s.air.on = false; s.seen = s.m; return true; } if (s.pt > 7.5) s.air.on = true; return s.pt > 8; }, say: s => s.opt.air ? 'The tow robot pushes five flat air cushions along the trailer. They spread the push, because trailer walls tear easily.' : 'No cushions this time. The crane and winches have to do it all, pulling on the straps.' },
  { id: 'weigh', name: 'Raise it a little and weigh it', enter(s) { s.goal = 0; s.seen = RIGG.empty; }, tick(s, dt) {
      if (!s.opt.air) { s.seen = s.m; if (s.m > 30000) { s.stop('Needs the cushions', 'Without air under it, the straps would have to carry the whole load on thin trailer walls. It will not try that above 30 tonnes.'); return false; } return true; } s.air.want = Math.min(.9, s.pt * .07); if (s.air.F > .97 * s.airCap && s.a < 1 * D && s.pt > 6) { s.stop('Too heavy', `All ${s.air.n} cushions are at full push and it won't rise. It needs a second truck, or the cargo taken off first.`); return false; }
      if (s.a > 3 * D) { s.seen = s.air.F * BIG.bagU / G / (s.p[0] - s.at(0, 0)[0]); s.measured = s.seen; s.goal = s.a; if (s.seen > BIG.rated) { s.stop('Too heavy', `It weighs ${tn(s.seen)}, over the ${BIG.rated / 1000} tonnes this truck may roll. It needs a second truck, or the cargo taken off first.`); return false; } return true; } return false; },
    say: s => `Only air is lifting so far: ${kN(s.air.F)}. The pressure it takes tells the truck the weight before the crane touches anything.` },
  { id: 'strap', name: 'Pass the straps under', enter(s) { s.hold = s.a; }, tick(s, dt) { if (s.opt.air) s.roll(s.hold, .02, dt); s.beamOn = 1; const A = s.at(RIGG.hgt, RIGG.wid); s.headT = [A[0] - .3, A[1] + 3.6]; s.crane.cmd = s.win.cmd = 0; s.strap = ease((s.pt - 13) / 4); if (s.pt > 18) { s.crane.on = s.win.on = true; s.crane.L0 = s.crane.len; s.win.L0 = s.win.len; s.goal = s.a; return true; } return false; },
    say: s => s.measured ? `${tn(s.measured)}. The gap lets the robot pull eight wide straps under. The long spider spreads them along the trailer.` : 'The long spider spreads eight wide straps along the trailer. With no gap, a crew would have to dig them under.' },
  { id: 'roll', name: 'Roll it up', tick(s, dt) { s.roll(46 * D, 2.2 * D, dt); if (s.pt > 9 && s.a < 6 * D && s.goal > 20 * D) s.stop('Won\'t roll', 'Winches and crane are at their limits and it is not coming up. It holds and calls for a second truck.'); return s.a > 45 * D; }, say: s => `${deg(s)}°. ${s.air.F > 2e4 ? `Cushions push ${kN(s.air.F)}, ` : ''}winches pull ${kN(s.win.T)}, crane lifts ${kN(s.crane.T)}.` },
  { id: 'over', name: 'Ease it past the balance point', tick(s, dt) { s.roll(66 * D, 1.6 * D, dt); return s.a > 65 * D; }, say: s => s.need() > 0 ? `${deg(s)}°. The crane leans back and becomes the brake while the winches still pull.` : `${deg(s)}°. Past balance. Now it wants to fall onto its wheels, and the crane won't let it.` },
  { id: 'lower', name: 'Lower it onto its wheels', tick(s, dt) { s.roll(96 * D, (s.a > 76 * D ? .9 : 1.6) * D, dt); if (s.con.tl && s.a > 86 * D) s.land ??= Math.abs(s.w) / D; if (s.con.tl && s.con.tl.N > .25 * s.m * G) s.rest = (s.rest || 0) + dt; return s.rest > 2; }, say: s => `${deg(s)}°. The crane holds back ${kN(s.crane.T)} so the tires touch down softly.` },
  { id: 'free', name: 'Let go', tick(s, dt) { s.crane.want = null; s.crane.cmd = Math.max(0, s.crane.cmd - 6e4 * dt); s.win.cmd = Math.max(0, s.win.cmd - 4e4 * dt); if (s.pt > 5) { s.crane.on = s.win.on = false; s.strap = 1 - ease((s.pt - 5) / 2); s.headT = [-3.6, 5.2]; } return s.pt > 16; }, say: s => `On its wheels, ${Math.abs(90 - s.a / D).toFixed(1)}° off level. A person checks the frame, axles and cargo before anyone tows it.` },
  { id: 'pack', name: 'Pack up and leave', tick(s) { s.jack = 1 - ease(s.pt / 3); s.robot = Math.max(0, 1 - s.pt / 2); if (s.pt > 4) s.x = 46 * ((s.pt - 4) / 7) ** 2; return s.pt > 11; }, say: s => `Done. Crane peaked at ${Math.round(s.maxM / BIG.moment * 100)}% of its limit. A heavy tow truck takes the rig from here.` }];
