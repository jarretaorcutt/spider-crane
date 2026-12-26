// The spider, its wheel grips, the tow robot and the ropes. Shapes only: positions come from sim.js.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT, std } from './kit.js';
import { TRUCK, CAR, RIG, SET, clamp, lerp } from './sim.js';
import { FIN, lowFit } from './grip.js';
const V3 = THREE.Vector3, PI = Math.PI, H = PI / 2;

// ---------- one paint shader for every part ----------
// Each rigid piece is merged into a single mesh. Colour, roughness, metalness, glow and dirt travel with the vertices, so a piece costs one draw call however many finishes it has.
const F = {
  white: std(MAT.shell.color, .3, .04), red: std(MAT.red.color, .3, .06), graph: std(0x2e3336, .5, .3), cast: std(0x3a4044, .62, .6), steel: std(0x9aa1a5, .34, .92), zinc: std(0xb9bec0, .28, .95),
  chrome: std(0xeef1f3, .09, 1), rub: std(0x131416, .9), cable: std(0x18191b, .62), orange: std(0xe8660c, .5), satin: std(0x646c70, .42, .7), glass: std(0x05080b, .06, .3), alu: std(0xc3c8ca, .4, .85), brass: std(0xb8913f, .35, .9), yellow: std(0xf0b414, .5)
};
F.eye = Object.assign(std(0x12b8e8), { glow: 1.5 }); F.lamp = Object.assign(std(0xfff1d8), { glow: 2.6 }); F.amber = Object.assign(std(0xff8a10), { glow: 1.1 });
F.load = Object.assign(std(0x9aa1a5, .3, .92), { glow: -1 }); F.padload = Object.assign(std(0x1a1b1d, .86), { glow: -1 });
const skin = () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xff3a14, emissiveIntensity: 0 }); m.customProgramCacheKey = () => 'spider-skin';
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; varying vec4 vAux; varying vec3 vLp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAux = aux; vLp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec4 vAux; varying vec3 vLp;
float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y), mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float nA = n3(vLp * 9.) * .6 + n3(vLp * 31.) * .4, nB = n3(vLp * 95.), dirt = clamp(vAux.w * (.35 + 1.5 * nA) - .18, 0., .8) * step(vAux.z, .01);
diffuseColor.rgb *= .95 + .1 * nA; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.105, .078, .052) * (.7 + .6 * nB), dirt);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(vAux.x + (nA - .5) * .16, .93, dirt), .05, 1.);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vAux.y * (1. - dirt);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = emissive * max(-vAux.z, 0.) + vColor * max(vAux.z, 0.);');
  }; return m;
};
const SKIN = skin();
// Merge a group into one mesh (plus one for printed labels). dirt(p) gives 0 to 1 for a point.
function bake(root, dirt = () => .12, mat = SKIN) {
  root.updateMatrixWorld(true); const list = [], prints = [], v = new V3();
  root.traverse(o => {
    if (!o.isMesh) return; const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(); g.clearGroups(); g.applyMatrix4(o.matrixWorld); const n = g.attributes.position.count;
    if (o.matrixWorld.determinant() < 0) for (const a of Object.values(g.attributes)) { const k = a.itemSize, A = a.array; for (let i = 0; i < n; i += 3) for (let j = 0; j < k; j++) { const t = A[(i + 1) * k + j]; A[(i + 1) * k + j] = A[(i + 2) * k + j]; A[(i + 2) * k + j] = t; } }
    if (o.material.map) return prints.push(g);
    const m = o.material, c = new Float32Array(n * 3), x = new Float32Array(n * 4), P = g.attributes.position;
    for (let i = 0; i < n; i++) { c.set([m.color.r, m.color.g, m.color.b], i * 3); v.fromBufferAttribute(P, i); x.set([m.roughness, m.metalness, m.glow || 0, dirt(v)], i * 4); }
    g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('aux', new THREE.BufferAttribute(x, 4)); list.push(g);
  });
  const o = new THREE.Mesh(mergeGeometries(list), mat); o.castShadow = o.receiveShadow = true; if (prints.length) { const d = new THREE.Mesh(mergeGeometries(prints), PRINT()); d.receiveShadow = true; o.add(d); } return o;
}
const again = (o, x = 1, z = 1) => { const q = o.clone(); q.scale.set(x, 1, z); return q; };

// ---------- shape tools ----------
const put = (g, m, p, parent, r) => { const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); parent.add(o); return o; };
const geo = (P, N) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); if (N) g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); return g; };
// a turned part about the z axis: [radius, z] points from low z to high z. Corners stay crisp, like something off a lathe.
const lathe = (prof, seg = 24) => {
  const P = [], N = []; for (let k = 1; k < prof.length; k++) { const [r0, z0] = prof[k - 1], [r1, z1] = prof[k], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z1 - z0) / l, nz = (r0 - r1) / l;
    for (let i = 0; i < seg; i++) { const a = i / seg * 2 * PI, b = (i + 1) / seg * 2 * PI, q = (r, t, z) => [r * Math.cos(t), r * Math.sin(t), z], n = t => [nr * Math.cos(t), nr * Math.sin(t), nz]; if (r0 > 0) { P.push(...q(r0, a, z0), ...q(r0, b, z0), ...q(r1, b, z1)); N.push(...n(a), ...n(b), ...n(b)); } if (r1 > 0) { P.push(...q(r0, a, z0), ...q(r1, b, z1), ...q(r1, a, z1)); N.push(...n(a), ...n(b), ...n(a)); } } }
  return geo(P, N);
};
const turn = (prof, m, p, parent, r, seg) => put(lathe(prof, seg), m, p, parent, r);
const rod = (r, a, b, m, p, parent, rot, seg = 20, c = Math.min(r * .18, .004)) => turn([[0, a], [r - c, a], [r, a + c], [r, b - c], [r - c, b], [0, b]], m, p, parent, rot, seg);
// outline with rounded corners: points are [x, y] or [x, y, radius]
const round = (pts, R = .01, S = THREE.Shape) => { const s = new S(), n = pts.length; pts.forEach((p, i) => { const a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]), r = Math.min(p[2] ?? R, la * .48, lb * .48), A = [p[0] + (a[0] - p[0]) * r / la, p[1] + (a[1] - p[1]) * r / la], B = [p[0] + (b[0] - p[0]) * r / lb, p[1] + (b[1] - p[1]) * r / lb]; i ? s.lineTo(...A) : s.moveTo(...A); s.quadraticCurveTo(p[0], p[1], ...B); }); s.closePath(); return s; };
const ring = (x, y, r) => { const h = new THREE.Path(); h.absarc(x, y, r, 0, 2 * PI, true); return h; };
// a plate cut from an outline, z0 to z1, with a chamfered edge
const plate = (shape, z0, z1, m, parent, c = .003, seg = 4, p, r) => { const g = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - 2 * c, bevelEnabled: c > 0, bevelSize: c, bevelOffset: -c, bevelThickness: c, bevelSegments: 1, curveSegments: seg }); g.translate(0, 0, z0 + c); return put(toCreasedNormals(g, .5), m, p, parent, r); };
const block = (w, h, d, m, p, parent, r, c = Math.min(.005, w * .2, h * .2, d * .2)) => { if (Math.min(w, h, d) <= .0125) return put(new THREE.BoxGeometry(w, h, d), m, p, parent, r); const x = w / 2, y = h / 2, s = new THREE.Shape([[x - c, -y], [x, c - y], [x, y - c], [x - c, y], [c - x, y], [-x, y - c], [-x, c - y], [c - x, -y]].map(q => new THREE.Vector2(...q))), g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * c, bevelEnabled: true, bevelSize: c, bevelOffset: -c, bevelThickness: c, bevelSegments: 1, curveSegments: 1 }); g.translate(0, 0, c - d / 2); return put(g, m, p, parent, r); };
// skin over a row of loops, capped at both ends
const loft = (loops, m, parent, crease = .55) => {
  const P = [], n = loops[0].length, t = (a, b, c) => P.push(...a.toArray(), ...b.toArray(), ...c.toArray()); for (let k = 1; k < loops.length; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, [A, B] = [loops[k - 1], loops[k]]; t(A[i], A[j], B[j]); t(A[i], B[j], B[i]); }
  for (const [L, f] of [[loops[0], 1], [loops[loops.length - 1], 0]]) { const c = L.reduce((a, b) => a.add(b), new V3()).multiplyScalar(1 / n); for (let i = 0; i < n; i++) { const j = (i + 1) % n; f ? t(c, L[j], L[i]) : t(c, L[i], L[j]); } }
  let vol = 0; const a = new V3(), b = new V3(), c = new V3(); for (let i = 0; i < P.length; i += 9) vol += a.fromArray(P, i).dot(b.fromArray(P, i + 3).cross(c.fromArray(P, i + 6))); if (vol < 0) for (let i = 0; i < P.length; i += 9) for (let j = 0; j < 3; j++) [P[i + 3 + j], P[i + 6 + j]] = [P[i + 6 + j], P[i + 3 + j]];
  return put(toCreasedNormals(geo(P), crease), m, null, parent);
};
// a chamfered bar along a curve. size(t) = [width, height, lift off the curve, sideways]
const bar = (path, size, m, parent, n = 14, c = .006) => { const cv = path.getPoint ? path : new THREE.CatmullRomCurve3(path), Y = new V3(0, 1, 0), L = []; for (let k = 0; k <= n; k++) { const t = k / n, o = cv.getPoint(t), d = cv.getTangent(t), s = new V3().crossVectors(d, Y).normalize(), u = new V3().crossVectors(s, d), [w, h, dy = 0, dx = 0] = size(t), x = w / 2, y = h / 2, e = Math.min(c, x * .5, y * .5); L.push([[x - e, -y], [x, e - y], [x, y - e], [x - e, y], [e - x, y], [-x, y - e], [-x, e - y], [e - x, -y]].map(q => o.clone().addScaledVector(s, q[0] + dx).addScaledVector(u, q[1] + dy))); } return loft(L, m, parent, .4); };
const hose = (pts, r, m, parent, n = 18, seg = 6) => put(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new V3(...p))), n, r, seg), m, null, parent);
// hex bolt with a washer, head pointing along +z
const BOLT = new Map(), bolt = (r, p, parent, rot, m = F.zinc) => { if (!BOLT.has(r)) BOLT.set(r, r < .0058 ? lathe([[r, 0], [r, r * .85], [r * .82, r], [0, r]], 6) : mergeGeometries([lathe([[r * 1.45, 0], [r * 1.45, r * .22], [r, r * .22]], 9), lathe([[r, r * .22], [r, r * .85], [r * .82, r], [0, r]], 6)])); return put(BOLT.get(r), m, p, parent, rot); };
const bolts = (n, R, r, z, parent, a0 = 0, rot, c = [0, 0]) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * 2 * PI; bolt(r, [c[0] + Math.cos(a) * R, c[1] + Math.sin(a) * R, z], parent, rot); } };

// printed labels: one small sheet drawn once
let sheet; const PRINT = () => sheet ||= (() => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 512; const x = c.getContext('2d'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#f2b20f'; x.fillRect(0, 0, 256, 256); x.fillStyle = '#111';
  x.beginPath(); x.moveTo(128, 18); x.lineTo(226, 176); x.lineTo(30, 176); x.fill(); x.fillStyle = '#f2b20f'; x.beginPath(); x.moveTo(128, 50); x.lineTo(200, 164); x.lineTo(56, 164); x.fill(); x.fillStyle = '#111'; x.fillRect(80, 142, 96, 12); x.fillRect(80, 98, 96, 12); x.beginPath(); x.moveTo(114, 110); x.lineTo(142, 110); x.lineTo(128, 128); x.fill(); x.fillRect(122, 80, 12, 24); x.font = '700 28px Arial'; x.fillText('PINCH POINT', 128, 204); x.fillText('KEEP CLEAR', 128, 236);
  for (const [i, t] of [[0, '14 kN'], [1, '40 kN']]) { const X = 256, Y = i * 128; x.fillStyle = '#d6d9da'; x.fillRect(X, Y, 256, 128); x.strokeStyle = '#22272a'; x.lineWidth = 5; x.strokeRect(X + 7, Y + 7, 242, 114); x.fillStyle = '#22272a'; x.font = '700 25px Arial'; x.fillText('MAX PER WHEEL', X + 128, Y + 34); x.font = '700 60px Arial'; x.fillText(t, X + 128, Y + 83); }
  x.fillStyle = '#f0b414'; x.fillRect(0, 256, 512, 64); x.fillStyle = '#131517'; for (let i = -1; i < 9; i++) { x.beginPath(); x.moveTo(i * 64, 320); x.lineTo(i * 64 + 32, 320); x.lineTo(i * 64 + 96, 256); x.lineTo(i * 64 + 64, 256); x.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return std(0xffffff, .5, 0, { map: t, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
})();
const AREA = { pinch: [0, .5, .5, 1], load14: [.5, .75, 1, 1], load40: [.5, .5, 1, .75], stripe: [0, .375, 1, .5] };
const label = (k, w, h, p, parent, r) => { const g = new THREE.PlaneGeometry(w, h), [a, b, c, d] = AREA[k], u = g.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, a + (c - a) * u.getX(i), b + (d - b) * u.getY(i)); return put(g, PRINT(), p, parent, r); };

// ---------- the grip: a hub on the end of a wheel leg, with two steel fingers. Wheel centre is the origin, x = car's nose, z = out from the car ----------
// Layers across the hub, out from the wheel: rim pads, inner plate, the two arms, outer plate, drive motor.
export function makeClaw(z0 = .19, W = FIN.reach, parts = {}) {
  const g = new THREE.Group(), od = FIN.od / 2, k = FIN.od > .06 ? 1.2 : 1, za = z0 + .005, SL = k > 1 ? .27 : .2, P0 = [.118 * k, .078 * k], P1 = [.155 * k, .068 * k]; g.name = 'grip'; g.fingers = {};
  const low = () => .36;
  if (!parts.hub) {
    let S = new THREE.Group(); const side = z => [[.074, -.045, .03], [.092, .02, .03], [.135, .052, .014], [.142, .1, .016], [.058, .178, .02]].map(q => [q[0] * k, q[1] * k, q[2]]), R = side(), out = round([[0, -.092 * k, .06], [.066 * k, -.074 * k, .04], ...R, ...R.slice().reverse().map(q => [-q[0], q[1], q[2]]), [-.066 * k, -.074 * k, .04]]);
    plate(out, z0 + .042, z0 + .08, F.red, S, .005, 8); plate(out, z0 - .05, z0 - .032, F.graph, S, .003, 8); block(.105 * k, .075 * k, .075, F.red, [0, .13 * k, z0 + .006], S); rod(.03, z0 - .04, z0 + .05, F.steel, null, S);
    for (const s of [-1, 1]) { rod(.013 * k, z0 - .056, z0 + .086, F.zinc, [s * P0[0], P0[1], 0], S, null, 16); bolt(.008, [s * P0[0], P0[1], z0 + .086], S); for (const y of [.115, .152]) bolt(.0065, [s * .036 * k, y * k, z0 + .08], S); }
    // drive motor: finned barrel, end cap, status ring
    const f = [[0, z0 + .08], [.064 * k, z0 + .08], [.064 * k, z0 + .106], [.054 * k, z0 + .106]]; for (let i = 2; i < 6; i++) f.push([.054 * k, z0 + .09 + i * .0085], [.054 * k, z0 + .0935 + i * .0085], [.063 * k, z0 + .0935 + i * .0085], [.063 * k, z0 + .0985 + i * .0085]); f.push([.06 * k, z0 + .144], [.056 * k, z0 + .152], [0, z0 + .152]); turn(f, F.graph, null, S, null, 36);
    turn([[.03 * k, z0 + .15], [.045 * k, z0 + .15], [.045 * k, z0 + .1545], [.038 * k, z0 + .1545], [.038 * k, z0 + .152]], F.eye, null, S, null, 36); rod(.034 * k, z0 + .15, z0 + .158, F.zinc, null, S, null, 28); bolts(6, .0505 * k, .0045, z0 + .152, S); bolts(3, .02 * k, .004, z0 + .158, S, .5);
    
    // rubber stops that meet the rim
    for (let i = 0; i < 3; i++) { const a = H + i * 2 * PI / 3; rod(.021, z0 - .062, z0 - .048, F.rub, [Math.cos(a) * .058 * k, Math.sin(a) * .058 * k, 0], S, null, 18); } turn([[0, z0 - .054], [.026, z0 - .054], [.03, z0 - .05]], F.steel, null, S);
    parts.hub = bake(S, low);
    // arm: box sleeve with pockets, half a hinge ring at the hub
    S = new THREE.Group(); const w = .05 * k, e = .043 * k; plate(round([[.085 * k, -w, .012], [SL, -e, .008], [SL, e, .008], [.085 * k, w, .012]]), za - .034, za + .034, F.white, S, .005); for (const z of [-1, 1]) { const x0 = .105 * k, x1 = SL - .04; plate(round([[x0, -.024 * k], [x1, -.02 * k], [x1, .02 * k], [x0, .024 * k]], .012), z > 0 ? za + .0335 : za - .0355, z > 0 ? za + .0355 : za - .0335, F.graph, S, .0005); } 
    plate(round([[SL - .03, -e - .007, .008], [SL + .006, -e - .007, .008], [SL + .006, e + .007, .008], [SL - .03, e + .007, .008]]), za - .04, za + .04, F.graph, S, .004); for (const y of [-.026, .026]) bolt(.006, [SL - .012, y * k, za + .04], S);
    parts.arm = [1, -1].map(s => { const A = S.clone(); rod(.076 * k, s > 0 ? za - .034 : za + .001, s > 0 ? za - .001 : za + .034, F.white, null, A, null, 32, .003); for (const z of [-.03, .022]) plate(round([[.1 * k, s * .035 * k, .008], [P1[0] + .022 * k, s * .035 * k, .008], [P1[0] + .014 * k, s * (P1[1] + .016 * k), .012], [P1[0] - .016 * k, s * (P1[1] + .016 * k), .012]]), za + z, za + z + .008, F.white, A, .001); rod(.01 * k, za - .033, za + .033, F.zinc, [P1[0], s * P1[1], 0], A, null, 14); return bake(A, low); });
    // sliding bar and the block that carries the finger's pin
    S = new THREE.Group(); block(.24, .056 * k, FIN.arm, F.steel, [-.128, 0, za], S, null, .004); plate(round([[-.075, -.034 * k, .01], [.01, -od - .007, .02], [.03, 0, .02], [.01, od + .007, .02], [-.075, .034 * k, .01]]), za - .01, za + .036, F.graph, S, .004); turn([[0, za + .036], [od * .95, za + .036], [od * .95, za + .066], [od * .8, za + .072], [0, za + .072]], F.graph, null, S); rod(od * .5, za + .07, za + .076, F.zinc, null, S); bolts(4, od * .74, .003, za + .071, S, .7); parts.slide = bake(S, low);
    // finger: turned steel, diamond knurl where the tire sits, never larger than the size the strength check uses
    S = new THREE.Group(); rod(od + .006, -.034, .034, F.graph, null, S, [H, 0, 0], 28, .004); for (const s of [-1, 1]) rod(od * .55, .032, .037, F.zinc, null, S, [s * H, 0, 0], 16); turn([[0, -W], [od * .5, -W], [od * .5, -W + .004], [od - .004, -W + .004], [od, -W + .008], [od, -W + .034], [od - .003, -W + .034]], F.load, null, S, null, 40); turn([[od - .003, -.064], [od, -.064], [od, -.02], [od - .004, -.016]], F.load, null, S, null, 40);
    { const n = k > 1 ? 24 : 28, L = W - .098, rows = Math.round(L / (2 * PI * od / n)), P = [], tri = x => Math.abs((x % 1 + 1) % 1 - .5) * 2, q = (i, j) => { const u = j / 4, v = i / 4, d = Math.max(tri(u + v), tri(u - v)), r = od - .0026 * d, a = j / n * 2 * PI; return [r * Math.cos(a), r * Math.sin(a), -W + .034 + L * i / rows]; }; for (let i = 0; i < rows; i++) for (let j = 0; j < n; j++) { const a = q(i, j), b = q(i, j + 1), c = q(i + 1, j + 1), d = q(i + 1, j); P.push(...a, ...b, ...c, ...a, ...c, ...d); } const K = geo(P); K.computeVertexNormals(); put(K, F.load, null, S); } parts.finger = bake(S, () => .3);
    // hooked tip, curling up behind the tire
    S = new THREE.Group(); plate(round([[od * .92, -od * .5, .012], [od * .92, od * .5, .012], [-od * .4, od * .95, .016], [-od - FIN.lip * .6, .024, .012], [-od - FIN.lip, .012, .01], [-od - FIN.lip, -.012, .01], [-od - FIN.lip * .6, -.024, .012], [-od * .4, -od * .95, .016]]), -W - .001, -W + .021, F.load, S, .004, 6); bolt(.009, [0, 0, -W], S, [PI, 0, 0]); parts.lip = bake(S, () => .3);
    // short electric actuator that opens each arm to suit the tire
    S = new THREE.Group(); rod(.017 * k, -.014, .014, F.graph, null, S, null, 18); turn([[.008, .008], [.021, .012], [.021, .078], [.024, .08], [.024, .095], [.018, .099], [0, .099]].map(q => [q[0] * k, q[1] * k]), F.cast, null, S, [-H, 0, 0], 22); parts.barrel = bake(S, low);
    S = new THREE.Group(); rod(.0155 * k, -.013, .013, F.steel, null, S, null, 18); turn([[0, .004], [.0105, .004], [.0105, .105], [0, .105]].map(q => [q[0] * k, q[1] * k]), F.chrome, null, S, [H, 0, 0], 16); parts.rod = bake(S, () => .05);
  }
  const use = (o, p, sh = true) => { const q = o.clone(); q.castShadow = sh; p.add(q); return q; }; use(parts.hub, g);
  for (const [name, a] of [['front low', FIN.low], ['back low', -FIN.low]]) {
    // the sleeve turns at the hub and the bar slides in it, so the finger moves in for a small tire and out for a large one
    const s = Math.sign(a), arm = new THREE.Group(), slide = new THREE.Group(), piv = new THREE.Group(), spin = new THREE.Group(), lip = new THREE.Group(), m = skin(); g.add(arm, piv); arm.add(slide); piv.add(spin); spin.add(lip);
    use(parts.arm[s > 0 ? 0 : 1], arm); use(parts.slide, slide); use(parts.finger, spin).material = m; use(parts.lip, lip, false).material = m; g.fingers[name] = { piv, spin, lip, arm, slide, m, side: s, z: z0 - .005, barrel: use(parts.barrel, g, false), rod: use(parts.rod, g, false) };
  }
  g.fit = (r, low, rl = r) => { for (const n in g.fingers) {
    const f = g.fingers[n], s = f.side, q = s * low / 57.296, R = rl + FIN.od / 2, th = q - H, c = Math.cos(th), i = Math.sin(th); f.arm.rotation.z = f.lip.rotation.z = th; f.slide.position.x = R; f.piv.position.set(c * R, i * R, f.z);
    const x = P1[0] * c - s * P1[1] * i, y = P1[0] * i + s * P1[1] * c, X = s * P0[0], t = Math.atan2(X - x, y - P0[1]); f.barrel.position.set(X, P0[1], za); f.rod.position.set(x, y, za); f.barrel.rotation.z = f.rod.rotation.z = t; } };
  g.fit(CAR.r, lowFit(CAR.r).ang);
  g.pose = (low, load) => { for (const n in g.fingers) { const f = g.fingers[n]; f.piv.rotation.y = -f.side * H * (1 - low); f.m.emissiveIntensity = load ? Math.min(1, load[n] / 16000) * .06 : 0; } };
  g.pose(0); return g;
}

// ---------- the spider: a body over the car's roof and eight legs. Origin = the car's centre of mass once it is held ----------
const BOW = .165; // the ropes end this far above RIG.eye, in the bow of the shackle
const FOLDIN = .14, narrow = f => 1 - FOLDIN * clamp((f - .5) * 2, 0, 1); // the folded spider is narrower, for the road. It draws in late, once the legs are above the sheet metal
// a leg cut from plate: truss pockets right through, dark web down the middle. Origin at its pin, hanging down to -L.
function strut(S, L, w0, w1, d, solid, cells, m, head) {
  const at = y => lerp(w0, w1, clamp(-y / L, 0, 1)) / 2, s = round([[-at(-.1), -.1, .03], [-at(-L), -L, .008], [at(-L), -L, .008], [at(-.1), -.1, .03], [head * .95, .02, .05], [head * .62, head * .95, .06], [-head * .62, head * .95, .06], [-head * .95, .02, .05]]), t = .19 * w0, y0 = -head * 1.5, y1 = -(L - solid), h = (y0 - y1) / cells;
  for (let i = 0; i < cells; i++) { const a = y0 - i * h - t * .45, b = y0 - (i + 1) * h + t * .45, u = i % 2 ? 1 : -1, ax = at(a) - t, bx = at(b) - t, c = t * .75; s.holes.push(round([[u * -ax, a], [u * (ax - c * 1.6), a], [u * -bx, b + c * 1.4]], .012, THREE.Path), round([[u * ax, a - c * 1.4], [u * bx, b], [u * (c * 1.6 - bx), b]], .012, THREE.Path)); }
  plate(s, -d / 2, d / 2, m, S, .004, 3); plate(round([[-at(0) + .012, y0], [-at(y1) + .012, y1 - .02], [at(y1) - .012, y1 - .02], [at(0) - .012, y0]]), -.006, .006, F.graph, S, .001); return at;
}
const MADE = {}; // finished pieces by size, so the grip view and the job share one copy
export function makeRig() {
  const all = new THREE.Group(), g = new THREE.Group(), hd = SET.model === 'hd', k = hd ? 1.2 : 1, Zs = i => hd ? (i < 2 ? RIG.zf : RIG.zr) : 1.02, top = RIG.eye[0][1], X0 = CAR.mid, Ky = top - .06, Cy = top - .17, LOW = .16; all.name = 'spider'; all.add(g); g.folds = [];
  // each leg hangs from its knee, so it can swing up flat for the road
  const fold = (K, dir, tuck) => { const p = new THREE.Group(), q = new THREE.Group(); p.position.copy(K); q.position.copy(K).negate(); p.add(q); g.add(p); const f = { p, dir, tuck, z: K.z }; g.folds.push(f); return [q, f]; };
  const still = new THREE.Group(), sub = (x, y, z, sx = 1, sz = 1, s = 1) => { const o = new THREE.Group(); o.position.set(x, y, z); o.scale.set(sx * s, s, sz * s); still.add(o); return o; };

  // ----- body: cast tray, painted cowl with a light line, sensor head in front, battery behind
  const B = sub(X0, top, 0, 1, 1, hd ? 1.22 : 1), up = [-H, 0, 0], plan = (a, b, c) => round([[a - c, -b], [a, c - b], [a, b - c], [a - c, b], [c - a, b], [-a, b - c], [-a, c - b], [c - a, -b]], .03);
  plate(plan(.64, .3, .17), -.125, -.045, F.cast, B, .008, 4, null, up); plate(plan(.66, .32, .17), -.05, -.028, F.graph, B, .003, 4, null, up); plate(plan(.5, .2, .1), -.14, -.12, F.graph, B, .004, 4, null, up);
  for (const s of [-1, 1]) { for (let i = 0; i < 8; i++) bolt(.007, [-.42 + i * .12, -.028, s * .307], B, up); for (let i = 0; i < 7; i++) block(.012, .055, .012, F.cast, [-.36 + i * .12, -.085, s * .302], B); }
  const loop = (a, b, y, r, n = 9) => { const L = []; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i < n; i++) { const t = (a0 + i / (n - 1)) * H; L.push(new V3(sx * (a - r) + r * Math.cos(t), y, sz * (b - r) + r * Math.sin(t))); } return L; };
  loft([loop(.6, .272, -.03, .13), loop(.602, .275, .012, .13), loop(.594, .267, .016, .125)], F.red, B); loft([loop(.592, .265, .01, .125), loop(.592, .265, .026, .125)], F.eye, B); loft([loop(.594, .267, .022, .125), loop(.6, .273, .026, .13), loop(.592, .266, .06, .13), loop(.572, .25, .092, .125), loop(.54, .222, .118, .12), loop(.49, .178, .137, .1), loop(.44, .135, .145, .08)], F.red, B, .5);
  // service hatch, grab handles, cooling slots
  plate(plan(.27, .115, .035), .143, .156, F.white, B, .003, 4, [-.08, 0, 0], up); for (const x of [-.24, -.08, .08]) for (const s of [-1, 1]) bolt(.005, [-.08 + x, .156, s * .095], B, up); for (let i = 0; i < 9; i++) block(.012, .008, .13, F.graph, [-.22 + i * .034, .157, 0], B);
  for (const s of [-1, 1]) { hose([[-.2, .1, s * .235], [-.2, .15, s * .243], [-.18, .163, s * .245], [.1, .163, s * .245], [.12, .15, s * .243], [.12, .1, s * .235]], .008, F.graph, B, 26); for (let i = 0; i < 7; i++) block(.026, .034, .01, F.graph, [.2 + i * .038, .064, s * (.262 - Math.max(0, i - 4) * .004)], B, [s * -.42, 0, .0]); label('pinch', .07, .07, [-.36, .061, s * .2675], B, [s > 0 ? -.33 : .33, s > 0 ? 0 : PI, 0]); }
  // battery: ribbed aluminium case on rails, two latches, orange high-voltage leads
  block(.32, .15, .42, F.alu, [-.8, -.02, 0], B, null, .012); for (let i = 0; i < 13; i++) block(.31, .012, .008, F.alu, [-.8, .058, -.18 + i * .03], B, null, .002); for (let i = 0; i < 9; i++) block(.01, .115, .014, F.alu, [-.962, -.02, -.16 + i * .04], B, null, .003); for (const s of [-1, 1]) { block(.36, .03, .05, F.graph, [-.78, -.108, s * .15], B); block(.05, .075, .016, F.red, [-.8, .0, s * .216], B); rod(.006, -.03, .03, F.zinc, [-.8, .035, s * .222], B, [0, H, 0], 10); rod(.02, 0, .035, F.orange, [-.965, .035, s * .1], B, [0, -H, 0], 16); hose([[-.995, .035, s * .1], [-1.03, .0, s * .13], [-1.0, -.07, s * .19], [-.9, -.1, s * .235], [-.66, -.09, s * .24]], .012, F.orange, B, 24); }
  // sensor head: glass visor, two range cameras, two wide lenses, work lights, lidar puck
  loft([[.56, .19, -.09, .075], [.66, .185, -.092, .078], [.74, .165, -.08, .062], [.768, .15, -.066, .05]].map(([x, b, y0, y1]) => [[y0, -b + .03], [y0, b - .03], [y0 + .03, b], [y1 - .03, b], [y1, b - .03], [y1, -b + .03], [y1 - .03, -b], [y0 + .03, -b]].map(q => new V3(x, ...q))), F.graph, B, .3); block(.012, .084, .27, F.glass, [.77, -.004, 0], B, null, .005);
  const out = [0, H, 0]; for (const s of [-1, 1]) { turn([[.034, 0], [.034, .012], [.029, .015], [.027, .009], [0, .009]], F.zinc, [.774, .002, s * .052], B, out, 28); rod(.0265, .008, .0105, F.glass, [.774, .002, s * .052], B, out, 24); turn([[.014, .0105], [.018, .0105], [.018, .012], [.014, .012], [.014, .0105]], F.eye, [.774, .002, s * .052], B, out, 28); turn([[.017, 0], [.017, .008], [.014, .009], [.012, .005], [0, .005]], F.zinc, [.774, .002, s * .108], B, out, 20); block(.02, .022, .075, F.lamp, [.757, -.074, s * .085], B, [0, 0, -.2]); block(.03, .034, .09, F.graph, [.746, -.076, s * .085], B, [0, 0, -.2]); }
  turn([[0, .1], [.05, .1], [.05, .132], [.046, .134]], F.graph, [.42, .0, 0], B, up, 30); turn([[.043, .132], [.043, .162]], F.glass, [.42, 0, 0], B, up, 30); turn([[.043, .162], [.047, .162], [.047, .172], [.04, .177], [0, .177]], F.graph, [.42, 0, 0], B, up, 30); turn([[.036, .13], [.036, .15]], F.graph, [-.45, 0, 0], B, up, 24); turn([[.032, .15], [.032, .172], [.022, .182], [0, .184]], F.amber, [-.45, 0, 0], B, up, 24);

  // ----- four wheel legs: forged arm out to a geared knee under each line, then straight down outside the wheel
  g.claws = []; g.shins = []; g.pads = []; const Lw = Ky - LOW; let { leg, shin } = MADE[SET.model] ||= {}; const kit = MADE[SET.model], claw = kit.claw ||= {};
  if (!leg) { // the leg, drawn once for the front right corner (x toward the car's end, z out) and mirrored
    let S = new THREE.Group(); const w0 = .15 * k, w1 = .118 * k, at = strut(S, Lw, w0, w1, .1, .24, hd ? 5 : 4, F.white, .084 * k), d = .05;
    turn([[0, d], [.068 * k, d], [.068 * k, d + .012], [.06 * k, d + .018], [.034 * k, d + .018], [.034 * k, d + .026], [.028 * k, d + .03], [0, d + .03]], F.graph, null, S, null, 36); bolts(8, .05 * k, .006, d + .018, S);
    // sliding collar with wear pads and clamp bolts
    const yb = -Lw; for (const [y, h] of [[yb + .035, .07], [yb + .2, .035]]) { block(w1 + .026, h, .126, F.graph, [0, y, 0], S, null, .006); for (const x of [-.4, .4]) bolt(.007, [x * w1, y, .063], S); } block(w1 - .02, .014, .1, F.brass, [0, yb - .004, 0], S);
    // linear actuator that slides the grip up and down
    const ax = .112 * k, y0 = yb + .05, y1 = yb + .6; turn([[.012, 0], [.024, 0], [.03, .004], [.03, .035], [.025, .04], [.025, .5], [.031, .505], [.031, .56], [.024, .568], [0, .568]], F.cast, [ax, y0, 0], S, up, 26); turn([[.026, .43], [.0262, .43], [.0262, .46], [.026, .46]], F.yellow, [ax, y0, 0], S, up, 26); rod(.022, .3, .56, F.graph, [ax, y0, .047], S, up, 20); block(.05, .05, .09, F.graph, [ax, y0 + .53, .022], S); for (const y of [y0 + .02, y0 + .4]) { block(.075, .03, .064, F.graph, [ax - .012, y, 0], S); bolt(.006, [ax, y, .032], S); }
    // cable run down the other edge, clipped every hand's width, into the sliding conduit
    const cx = -.075 * k, C = [[-.02, -.06, .058], [-.05 * k, -.13, .058], [cx - .012, -.24, .03]]; for (const [o, m, r] of [[0, F.cable, .009], [.018, F.orange, .007]]) hose([...C.map(q => [q[0], q[1], q[2] - o]), [-at(-.5) - .012, -.5, .014 - o], [-at(yb + .3) - .012, yb + .3, .014 - o], [-at(yb + .1) - .016, yb + .12, .014 - o]], r, m, S, 24); for (let y = -.32; y > yb + .27; y -= .16) block(.03, .016, .05, F.graph, [-at(y) - .008, y, .006], S, null, .003); rod(.018, 0, .1, F.graph, [-at(yb) - .02, yb + .05, .006], S, up, 18);
    leg = bake(S, p => .1 + .35 * clamp((p.y + Lw * .55) / (-Lw * .45), 0, 1));
    // the shin that slides out of it. Origin = wheel centre
    S = new THREE.Group(); const T = LOW + .08 - CAR.hubY; block(.074 * k, T - .188 * k, .056, F.steel, [0, (T + .188 * k) / 2, 0], S, null, .004); { const y = .268, o = round([[-.036 * k, y, .012], [.036 * k, y, .012], [.036 * k, .1, .03], [.082 * k, .03, .05], [.082 * k, -.05, .06], [0, -.105 * k, .07], [-.082 * k, -.05, .06], [-.082 * k, .03, .05], [-.036 * k, .1, .03]]); o.holes.push(ring(0, 0, .0655 * k)); plate(o, .054, .074, F.white, S, .004, 8); block(.07 * k, .07, .03, F.white, [0, y - .037, .04], S); for (const x of [-1, 1]) for (const v of [-.016, -.056]) bolt(.0065, [x * .021 * k, y + v, .074], S); } for (let i = 0; i < 9; i++) block(.004, .003, .002, F.graph, [.02, .24 + i * .02, .0285], S, null, .0004); turn([[0, .2 * k], [.0125, .2 * k], [.0125, T + .05], [0, T + .05]], F.chrome, [ax, 0, 0], S, up, 18); rod(.018, -.016, .016, F.steel, [ax, .214 * k, 0], S, null, 18); block(ax, .03, .03, F.graph, [ax / 2, .214 * k, .0], S);  hose([[-at(yb) - .02, T - .06, .006], [-at(yb) - .02, .24, .006], [-.095 * k, .16 * k, .03], [-.09 * k, .09 * k, .09], [-.05 * k, .035 * k, .096], [-.02 * k, .02 * k, .09]], .011, F.cable, S, 20); shin = bake(S, () => .2);
  }
  CAR.wheels.forEach((w, i) => {
    const s = Math.sign(w[2]), e = Math.sign(w[0] - X0), Z = Zs(i), K = new V3(w[0], Ky, s * Z), zo = Math.abs(RIG.eye[i][2]) - Z, far = zo < -.05, A = sub(w[0], Ky, 0, e, s), J = new THREE.Group(); J.position.z = Z; A.add(J);
    // knee: geared drive with a bolted cover, worm motor standing beside it
    const zi = far ? -.215 : -.165, R = .1 * k; turn([[0, zi - .012], [.05 * k, zi - .012], [.055 * k, zi], [R - .008, zi], [R, zi + .008], [R, -.09], [R + .008, -.086], [R + .008, -.066], [R - .004, -.06], [0, -.06]], F.red, null, J, null, 40); bolts(12, R * .82, .0055, -zi, J, 0, [0, PI, 0]); J.children.slice(-12).forEach(o => { o.position.z = zi; }); bolts(10, R + .001, .005, -.064, J); rod(.03 * k, -.07, .06, F.steel, null, J);
    turn([[0, -.12], [.03, -.12], [.034, -.116], [.034, -.07], [.04, -.066], [.04, .05], [.034, .056], [.034, .14], [.028, .147], [0, .147]].map(q => [q[0] * k, q[1] * k]), F.graph, [.112 * k, 0, -.112], J, up, 26); for (let q = 0; q < 6; q++) turn([[.034, .064 + q * .012], [.038, .064 + q * .012], [.038, .069 + q * .012], [.034, .069 + q * .012]].map(q => [q[0] * k, q[1] * k]), F.graph, [.112 * k, 0, -.112], J, up, 24); block(.05 * k, .07, .07, F.red, [.075 * k, 0, -.112], J);
    // lifting point: a yoke over the knee and a bow shackle in line with the rope
    if (far) block(.09, .07, .1, F.graph, [0, R + .012, zo], J, null, .01); else { for (const [z0, z1] of [[-.1, -.082], [.083, .101]]) plate(round([[-.055, z0 > 0 ? -.05 : .06, .05], [.055, z0 > 0 ? -.05 : .06, .05], [.04, .148, .012], [-.04, .148, .012]]), z0, z1, F.graph, J, .003, 8); block(.08, .032, .2, F.graph, [0, .132, 0], J, null, .008); rod(.026, .098, .108, F.zinc, null, J); bolts(3, .014, .0045, .108, J); }
    const lug = round([[-.038, .13, .01], [.038, .13, .01], [.026, .19, .024], [-.026, .19, .024]]); lug.holes.push(ring(0, .166, .0135)); plate(lug, -.011, .011, F.steel, J, .002, 8, [0, 0, zo], [0, H, 0]);
    { const Q = new THREE.Group(), y = .166, r = .0085, a = .024; Q.position.z = zo; J.add(Q); hose([[-a, y, 0], [-a - .004, y + .02, 0], [-a - .002, y + .038, 0], [-.013, y + .054, 0], [0, y + .058, 0], [.013, y + .054, 0], [a + .002, y + .038, 0], [a + .004, y + .02, 0], [a, y, 0]], r, F.zinc, Q, 24, 8); rod(.0095, -.044, .036, F.zinc, [0, y, 0], Q, out, 16); for (const x of [-a, a]) rod(.0155, -.007, .007, F.zinc, [x, y, 0], Q, out, 18); rod(.015, .034, .046, F.red, [0, y, 0], Q, out, 6); }
    // forged I-section arm from the body to the knee
    const p = (x, y, z) => new V3((x - w[0]) * e, y - Ky, z), at = [p(X0 + e * .4 * k, top - .035, .2 * k), p(lerp(X0 + e * .4, w[0], .33), top + .035, lerp(.2, Z - .1, .34)), p(lerp(X0 + e * .4, w[0], .7), top + .05, lerp(.2, Z - .1, .72)), p(w[0] - e * .015, Ky + .005, Z - .125)], cv = new THREE.CatmullRomCurve3(at), h = t => lerp(.165, .098, t) * k, W = t => lerp(.15, .084, t) * k, tf = .019 * k;
    const cw = { getPoint: t => cv.getPoint(t * .9), getTangent: t => cv.getTangent(t * .9) }; bar(cw, t => [W(t), tf, (h(t) - tf) / 2], F.white, A, 20, .005); bar(cw, t => [W(t), tf, (tf - h(t)) / 2], F.white, A, 20, .005); bar(cw, t => [.024 * k, h(t) - tf], F.white, A, 20, .002); for (const t of [.2, .4, .6, .8]) bar([cv.getPoint(t - .006), cv.getPoint(t + .006)], () => [W(t) * .92, h(t) - tf], F.white, A, 1, .001);
    bar([cv.getPoint(.85), cv.getPoint(.985)], () => [W(.9) + .022, h(.9) + .02], F.graph, A, 1, .008);
    // bolted foot of the arm, then the cable loom lying in the channel
    bar([cv.getPoint(0), cv.getPoint(.075)], () => [W(0) + .03, h(0) + .022], F.graph, A, 1, .01); { const q = cv.getPoint(.038), t = cv.getTangent(.038), n = new V3(-t.z, 0, t.x).normalize(); for (const u of [-1, 1]) for (const v of [-1, 1]) { const o = bolt(.009 * k, q.clone().addScaledVector(n, u * .058 * k).addScaledVector(t, v * .016).toArray(), A, up); o.position.y += h(0) / 2 + .009; } }
    for (const u of [-1, 1]) for (const [dy, m, r] of [[.018, F.cable, .009], [-.004, F.orange, .008], [-.024, F.cable, .007]]) { if (u < 0 && r < .008) continue; const L = []; for (let j = 0; j <= 12; j++) { const t = .09 + j * .066, q = cv.getPoint(t), d = cv.getTangent(t), n = new V3(-d.z, 0, d.x).normalize(); q.addScaledVector(n, u * (.024 * k + r)); q.y += dy * k; L.push(q); } hose(L, r, m, A, 24, 5); }
    const [q] = fold(K, i < 2 ? -1 : 1, 0), o = again(leg, e, s); o.position.copy(K); q.add(o);
    const name = hd ? 'load40' : 'load14', d = new THREE.Group(); label(name, .066, .033, [w[0], LOW + .135, s * (Z + .0505)], d, [0, s > 0 ? 0 : PI, 0]); label('stripe', .1 * k, .022, [w[0], LOW + .036, s * (Z + .0635)], d, [0, s > 0 ? 0 : PI, 0]); const l = mergeGeometries(d.children.map(c => { c.updateMatrix(); return c.geometry.applyMatrix4(c.matrix); })); q.add(new THREE.Mesh(l, PRINT()));
    const n = again(shin, e, s), z0 = Z - Math.abs(w[2]) - .03, c = hd ? makeClaw(z0, z0 + (i < 2 ? .16 : .33), claw[i < 2 ? 'a' : 'b'] ||= {}) : makeClaw(z0, FIN.reach, claw.a ||= {}); n.position.set(w[0], w[1], s * Z); c.position.set(...w); c.scale.z = s; q.add(c, n); g.claws.push(c); g.shins.push(n);
  });

  // ----- four catch legs: slimmer, down beside the doors, with a padded foot that swings in under the sill
  const p0 = CAR.sill[0], Zc = Zs(0), Lc = Cy - p0[1], reach = Zc - Math.abs(p0[2]); let { cleg, cfoot, cslide } = kit;
  if (!cleg) {
    let S = new THREE.Group(); const at = strut(S, Lc - .02, .098 * k, .072 * k, .06, .14, 6, F.satin, .056 * k); turn([[0, .03], [.044 * k, .03], [.044 * k, .042], [.036 * k, .048], [0, .048]], F.red, null, S, null, 30); bolts(6, .03 * k, .0045, .048, S); const yb = -Lc;
    hose([[.0, -.06, .034], [.04 * k, -.16, .03], [at(-.4) + .008, -.4, .01], [at(yb + .2) + .008, yb + .2, .01], [.05, yb + .1, .008], [.02, yb + .07, .0]], .007, F.cable, S, 20); for (let y = -.25; y > yb + .2; y -= .17) block(.024, .014, .034, F.steel, [at(y) + .004, y, .008], S, null, .002);
    turn([[0, -.02], [.05, -.02], [.054, -.016], [.054, .03], [.047, .036], [.047, .1], [.04, .108], [0, .108]], F.red, [0, yb, 0], S, up, 32); bolts(8, .05, .004, 0, S); S.children.slice(-8).forEach((o, i) => { const a = i * PI / 4; o.position.set(Math.cos(a) * .0485, yb + .031, Math.sin(a) * .0485); o.rotation.set(-H, 0, 0); });
    cleg = bake(S, p => .1 + .4 * clamp((-p.y - Lc * .6) / (Lc * .4), 0, 1));
    // the slide that lets the leg tuck in when the spider folds
    S = new THREE.Group(); block(.062 * k, .062 * k, .3, F.steel, [0, 0, -.2], S, null, .005); rod(.056 * k, -.056, -.032, F.graph, null, S, null, 30, .004); rod(.05 * k, -.13, -.054, F.graph, null, S, null, 30, .006); cslide = bake(S);
    // foot. Its pad stops RIG.gap below the sill until it is needed
    S = new THREE.Group(); turn([[0, -.042], [.034, -.042], [.044, -.036], [.044, .052], [0, .052]], F.steel, null, S, up, 28); bolts(5, .024, .004, 0, S); S.children.slice(-5).forEach((o, i) => { const a = i * 2 * PI / 5; o.position.set(Math.cos(a) * .024, -.042, Math.sin(a) * .024); o.rotation.set(H, 0, 0); });
    bar([new V3(0, 0, -.02), new V3(0, -.002, -reach * .5), new V3(0, -.002, -reach - .05)], t => [lerp(.09, .07, t), lerp(.062, .04, t)], F.graph, S, 6, .006); for (const x of [-1, 1]) bar([new V3(x * .034, .028, -.05), new V3(x * .034, .018, -reach + .08)], () => [.012, .02], F.graph, S, 1, .002);
    block(.21, .016, .17, F.steel, [0, .02, -reach], S, null, .004); block(.2, .012, .16, F.padload, [0, .032, -reach], S, null, .003); for (let i = 0; i < 9; i++) block(.013, .012, .155, F.padload, [-.088 + i * .022, .039, -reach], S, null, .003); for (const x of [-1, 1]) for (const z of [-1, 1]) bolt(.006, [x * .08, .012, -reach + z * .065], S, [H, 0, 0]); cfoot = bake(S, () => .4);
  }
  CAR.sill.forEach((p, i) => {
    const s = Math.sign(p[2]), e = Math.sign(p[0] - X0), Z = Zc, K = new V3(p[0], Cy, s * Z), A = sub(p[0], Cy, 0, e, s), v = (x, y, z) => new V3((x - p[0]) * e, y - Cy, z);
    const zc = Z - .52, cv = new THREE.CatmullRomCurve3([v(X0 + e * .16 * k, top - .09, .27 * k), v(lerp(X0 + e * .16, p[0], .5), top - .12, lerp(.27, zc, .55)), v(p[0] - e * .02, Cy, zc + .01)]); bar(cv, t => [lerp(.1, .08, t) * k, lerp(.09, .085, t) * k], F.graph, A, 8, .008);
    block(.084 * k, .084 * k, .25, F.graph, [0, 0, Z - .4], A, null, .008); for (const z of [Z - .5, Z - .29]) block(.1 * k, .1 * k, .024, F.red, [0, 0, z], A, null, .006); for (const x of [-1, 1]) bolt(.006, [x * .025, .042 * k, Z - .4], A, up);
    const [q, f] = fold(K, i < 2 ? 1 : -1, .2), o = again(cleg, e, s), l = again(cslide, 1, s); o.position.copy(K); q.add(o); l.position.copy(K); g.add(l); f.slide = l;
    const foot = new THREE.Group(), y = p[1] - RIG.gap, m = skin(); foot.position.set(p[0], y - .045, s * Z); q.add(foot); const n = again(cfoot, 1, s); n.material = m; foot.add(n); g.pads.push({ foot, m, side: s * e });
  });
  Object.assign(kit, { leg, shin, cleg, cfoot, cslide, still: kit.still || bake(still, () => .1) }); g.add(kit.still.clone());
  g.reach = (i, y) => { g.claws[i].position.y = g.shins[i].position.y = y; }; CAR.wheels.forEach((w, i) => g.reach(i, w[1]));
  g.catch = (t, load = [], rear = t) => g.pads.forEach((p, i) => { p.foot.rotation.y = p.side * H * (1 - (i < 2 ? t : rear)); p.m.emissiveIntensity = Math.min(1, (load[i] || 0) / 4000) * .5; });
  g.stow = f => { const u = .6 * clamp(f / .15, 0, 1) + .4 * clamp((f - .66) * 3, 0, 1); g.scale.z = narrow(f); for (const l of g.folds) { l.p.rotation.z = l.dir * f * H; l.p.position.z = l.z - Math.sign(l.z) * l.tuck * u; if (l.slide) l.slide.position.z = l.p.position.z; } g.claws.forEach((c, i) => { c.rotation.z = (i < 2 ? 1 : -1) * f * H; }); }; for (const n of ['claws', 'reach', 'catch', 'stow', 'folds']) all[n] = g[n];
  // on the road the rear feet swing in flat; the front ones stay out of the crane's way
  all.update = s => { all.position.set(...s.r2w([0, 0, 0])); all.quaternion.set(...s.rig.q); if (hd) g.stow(s.stow || 0); const e = Math.min(1, s.legs * 1.6), k = Math.max(0, s.legs * 2.5 - 1.5); s.grips.forEach((q, i) => { q.open = Math.min(1, (q.open || 0) + (q.lost ? .12 : -1)); if (q.open < 0) q.open = 0; g.claws[i].pose(e * (1 - q.open), q.load > 100 ? { 'front low': q.load * .7, 'back low': q.load * .7 } : null); }); g.catch(k, s.grips.map(q => q.pad), Math.max(k, hd ? clamp((s.stow || 0) * 3 - 2, 0, 1) : 0)); };
  return all;
}

// ---------- winch hook, point down, eye at the origin ----------
const winchHook = (S, m = F.red) => { const c = new THREE.CatmullRomCurve3([[0, -.03, 0], [.004, -.06, 0], [.03, -.085, 0], [.036, -.12, 0], [.008, -.146, 0], [-.026, -.136, 0], [-.036, -.108, 0]].map(p => new V3(...p))), L = []; for (let i = 0; i <= 18; i++) { const t = i / 18, p = c.getPoint(t), d = c.getTangent(t), n = new V3(-d.y, d.x, 0), r = lerp(.013, .015, Math.sin(t * PI)) * (t > .8 ? 1 - (t - .8) * 2.8 : 1), q = []; for (let j = 0; j < 10; j++) { const a = j / 10 * 2 * PI; q.push(p.clone().addScaledVector(n, Math.cos(a) * r * 1.2).add(new V3(0, 0, Math.sin(a) * r))); } L.push(q); } loft(L, m, S, 1.2); put(new THREE.TorusGeometry(.02, .009, 8, 20), m, [0, -.012, 0], S); block(.006, .062, .014, F.zinc, [-.016, -.083, 0], S, [0, 0, -.5], .002); };

// ---------- the tow robot: small, tracked, carries the winch hooks down the slope ----------
export function makeCrawler() {
  const g = new THREE.Group(), S = new THREE.Group(), up = [-H, 0, 0], ax = [0, 0, 0], out = [0, H, 0]; g.name = 'tow robot'; const mud = p => clamp(.95 - p.y * 2.1, .12, .8);
  // tub and deck
  plate(round([[-.36, .13, .02], [.3, .13, .03], [.42, .2, .03], [.39, .27, .02], [-.4, .29, .02], [-.42, .2, .03]]), -.165, .165, F.red, S, .008); block(.66, .014, .3, F.graph, [-.03, .294, 0], S); for (const x of [-.32, -.12, .08, .26]) for (const s of [-1, 1]) bolt(.006, [x, .301, s * .135], S, up);
  block(.26, .075, .24, F.alu, [-.02, .338, 0], S, null, .01); for (let i = 0; i < 11; i++) block(.24, .012, .007, F.alu, [-.02, .381, -.1 + i * .02], S, null, .002); for (const s of [-1, 1]) { rod(.013, 0, .03, F.orange, [.11, .34, s * .07], S, out, 14); hose([[.14, .34, s * .07], [.17, .335, s * .07], [.18, .3, s * .09]], .008, F.orange, S, 12); block(.34, .03, .02, F.graph, [0, .235, s * .172], S); }
  // front: lamps behind a bull bar, camera mast
  hose([[.38, .16, -.13], [.45, .19, -.13], [.455, .28, -.12], [.45, .3, -.08], [.45, .3, .08], [.455, .28, .12], [.45, .19, .13], [.38, .16, .13]], .011, F.graph, S, 40, 8); for (const s of [-1, 1]) { turn([[0, 0], [.03, 0], [.034, .006], [.034, .034], [.03, .038], [.028, .032]], F.graph, [.38, .245, s * .085], S, out, 24); rod(.028, .028, .034, F.lamp, [.38, .245, s * .085], S, out, 22); }
  rod(.016, .3, .5, F.steel, [.2, 0, 0], S, up, 18); rod(.026, .3, .33, F.graph, [.2, 0, 0], S, up, 18); block(.075, .06, .15, F.graph, [.21, .53, 0], S, null, .01); block(.006, .042, .13, F.glass, [.249, .531, 0], S); for (const s of [-1, 1]) { turn([[.018, 0], [.018, .008], [.015, .01], [.013, .006], [0, .006]], F.zinc, [.25, .531, s * .036], S, out, 20); turn([[.007, .007], [.0095, .007], [.0095, .0085], [.007, .0085]], F.eye, [.25, .531, s * .036], S, out, 18); } rod(.017, .56, .585, F.amber, [.2, 0, 0], S, up, 18); hose([[.185, .5, .02], [.165, .44, .03], [.17, .36, .03], [.15, .31, .03]], .005, F.cable, S, 14);
  // tow post at the back: the winch line's shackle point, on a braced plate
  for (const s of [-1, 1]) plate(round([[-.34, .29], [-.17, .29], [-.23, .35, .02], [-.29, .35, .02]]), s * .04 - .006, s * .04 + .006, F.graph, S, .002); rod(.012, -.055, .055, F.zinc, [-.26, .33, 0], S, ax, 16); for (const s of [-1, 1]) block(.1, .03, .016, F.graph, [-.3, .31, s * .115], S);
  // track frames with road wheels and rollers
  const tc = .25; for (const s of [-1, 1]) { block(.62, .055, .05, F.cast, [0, .135, s * tc], S, null, .008); for (const x of [-.18, .18]) block(.07, .05, .1, F.cast, [x, .19, s * .19], S); for (let i = 0; i < 4; i++) for (const u of [-1, 1]) { const z = s * tc + u * .036; turn([[0, -.013], [.022, -.013], [.024, -.006], [.046, -.006], [.048, -.013], [.066, -.013], [.066, .013], [.048, .013], [.046, .006], [.024, .006], [.022, .013], [0, .013]], F.cast, [-.255 + i * .17, .096, z], S, ax, 26); bolts(5, .035, .003, z + .006, S, 0, ax, [-.255 + i * .17, .096]); bolts(5, .035, .003, z - .006, S, 0, [PI, 0, 0], [-.255 + i * .17, .096]); } for (const x of [-.13, .13]) rod(.022, -.045, .045, F.cast, [x, .222, s * tc], S, ax, 16); turn([[0, -.03], [.078, -.03], [.08, -.024], [.08, .024], [.078, .03], [0, .03]], F.cast, [-.4, .165, s * tc], S, ax, 30); rod(.03, -.055, .055, F.red, [-.4, .165, s * tc], S, ax, 20); rod(.034, -.074, .062, F.graph, [.4, .165, s * tc], S, ax, 20); }
  g.add(bake(S, mud));
  // sprockets turn and the links run as it drives
  const T = new THREE.Group(), star = new THREE.Shape(), n = 13; for (let i = 0; i < n * 4; i++) { const a = i / (n * 4) * 2 * PI, r = i % 4 < 2 ? .092 : .076; star[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); } star.closePath(); for (let i = 0; i < 6; i++) star.holes.push(ring(Math.cos(i * PI / 3) * .05, Math.sin(i * PI / 3) * .05, .011)); plate(star, -.012, .012, F.steel, T, .002, 6); bolts(6, .05, .005, .012, T, PI / 6); const sp = bake(T, () => .45), sprockets = [-1, 1].map(s => { const o = sp.clone(); o.position.set(.4, .165, s * tc); g.add(o); return o; });
  const R = .098, belt = new THREE.CurvePath(), pts = []; { const add = (cx, cy, r, a, b, m) => { for (let i = 0; i <= m; i++) { const t = lerp(a, b, i / m); pts.push(new V3(cx + r * Math.cos(t), cy + r * Math.sin(t), 0)); } }; add(.4, .165, R, H, -H + .5, 10); add(.27, .096 + .02, .098, -H + .5, -H, 3); add(-.27, .096 + .02, .098, -H, -H - .5, 3); add(-.4, .165, R, -H - .5, -3 * H, 10); } for (let i = 0; i < pts.length; i++) belt.add(new THREE.LineCurve3(pts[i], pts[(i + 1) % pts.length]));
  const len = belt.getLength(), N = Math.round(len / .043), pitch = len / N, K = new THREE.Group(); block(pitch * 1.04, .013, .145, F.rub, null, K, null, .003); for (const s of [-1, 1]) block(.013, .019, .068, F.rub, [s * .006, .012, s * .034], K, null, .003); block(.012, .012, .02, F.rub, [0, -.01, 0], K, null, .002); rod(.005, -.076, .076, F.steel, [pitch / 2, 0, 0], K, ax, 8);
  const lk = bake(K, () => .75), im = new THREE.InstancedMesh(lk.geometry, SKIN, N * 2), o = new THREE.Object3D(); im.castShadow = im.receiveShadow = true; g.add(im); const lay = d => { for (let i = 0; i < N; i++) { const u = (((i / N - d / len) % 1) + 1) % 1, p = belt.getPointAt(u), q = belt.getPointAt((u + .004) % 1); o.rotation.z = Math.atan2(q.y - p.y, q.x - p.x); for (const s of [0, 1]) { o.position.set(p.x, p.y, s ? tc : -tc); o.updateMatrix(); im.setMatrixAt(i * 2 + s, o.matrix); } } im.instanceMatrix.needsUpdate = true; for (const q of sprockets) q.rotation.z = -d / .085; }; lay(0); im.computeBoundingSphere();
  // the two hooks it carries out
  const hk = new THREE.Group(); for (const s of [-1, 1]) { const q = new THREE.Group(); q.position.set(-.25, .335, s * .115); q.rotation.z = -H; hk.add(q); winchHook(q); } const hooks = bake(hk, () => .15); hooks.visible = false; g.add(hooks);
  const f = new V3(), u = new V3(), r = new V3(), m = new THREE.Matrix4(), was = new V3(); let run = 0;
  g.update = s => { const c = s.crawler; g.visible = s.site === 'ditch' && c.out > .02; if (!g.visible) return; u.set(...c.up).normalize(); f.set(...c.fwd); f.addScaledVector(u, -f.dot(u)).normalize(); r.crossVectors(f, u); m.makeBasis(f, u, r); g.quaternion.setFromRotationMatrix(m); was.copy(g.position); g.position.set(...c.p); g.scale.setScalar(.3 + .7 * c.out); hooks.visible = !c.hooked && !c.back; const d = was.sub(g.position).dot(f) * -1; if (d && Math.abs(d) < .5) lay(run = (run + d) % len); };
  return g;
}

// ---------- ropes: braided synthetic line laid along a sagging curve, ending in a splice and a steel thimble ----------
export function makeRopes() {
  const N = 16, SEG = N * 4 + 40, G0 = new THREE.CylinderGeometry(.012, .012, 1, 12, 1, true), M = std(0xffffff, .72), start = new THREE.InstancedBufferAttribute(new Float32Array(SEG), 1); G0.setAttribute('start', start); M.customProgramCacheKey = () => 'braid';
  // the weave is worked out in the shader: strands crossing both ways, each one rounded
  M.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float start; varying vec2 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = vec2(uv.x, start + uv.y * length(instanceMatrix[1].xyz));');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec2 vB;
vec3 weave(vec2 b){ vec2 q = vec2(b.x * 6. + b.y * 42., b.x * 6. - b.y * 42.); float over = step(.5, fract((floor(q.x) + floor(q.y)) * .5)); float e = over > .5 ? fract(q.x) : fract(q.y), l = over > .5 ? fract(q.y) : fract(q.x); return vec3(sin(e * 3.1416), (e - .5) * (over > .5 ? 1. : -1.), sin(l * 3.1416)); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 wv = weave(vB); float fade = clamp(1.6 - length(fwidth(vB * vec2(6., 42.))) * 1.6, 0., 1.); diffuseColor.rgb *= mix(.8, .38 + .5 * sqrt(wv.x) + .16 * wv.z, fade); diffuseColor.rgb *= .94 + .12 * fract(sin(dot(floor(vB * vec2(60., 9.)), vec2(12.9, 78.2))) * 43758.5) * fade;`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + cross(normal, vec3(0., 1., 0.)) * wv.y * .9 * fade);');
  };
  const im = new THREE.InstancedMesh(G0, M, SEG); im.frustumCulled = false; im.castShadow = im.receiveShadow = true;
  // thimble with the rope's own eye around it, throat pointing up. Origin = where it bears on the shackle
  const eye = new THREE.Group(), tear = r => { const p = [[0, .066], [.012, .05], [.021, .03], [.018, .008], [0, 0], [-.018, .008], [-.021, .03], [-.012, .05], [0, .066]].map(([x, y]) => { const l = Math.hypot(x, y - .024) || 1; return new V3(0, y + (y - .024) / l * r, x + x / l * r); }); return new THREE.CatmullRomCurve3(p); }; put(new THREE.TubeGeometry(tear(.004), 36, .0065, 8), F.zinc, null, eye); put(new THREE.TubeGeometry(tear(.013), 40, .0105, 9), std(0xc9cbc2, .8), null, eye); turn([[.012, .076], [.019, .08], [.0195, .115], [.016, .15], [.012, .17]], std(0x2a2d30, .7), null, eye, [-H, 0, 0], 18); const eyes = new THREE.InstancedMesh(bake(eye, () => .1).geometry, SKIN, 8); eyes.frustumCulled = false; eyes.castShadow = true;
  const hk = new THREE.Group(); { const q = new THREE.Group(); q.rotation.z = 0; hk.add(q); winchHook(q); } const hooks = new THREE.InstancedMesh(bake(hk, () => .3).geometry, SKIN, 2); hooks.frustumCulled = false; hooks.castShadow = true; im.add(eyes, hooks);
  const o = new THREE.Object3D(), c = new THREE.Color(), lo = new THREE.Color(0xd3d5cb), mid = new THREE.Color(0xd9bd92), hi = new THREE.Color(0xc48a60), up = new V3(0, 1, 0), d = new V3(); let n = 0, ne = 0, nh = 0;
  const tint = x => { x = Math.min(1, x); c.copy(lo); x < .5 ? c.lerp(mid, x * 1.2) : c.lerp(mid, .6).lerp(hi, (x - .5) * 1.3); };
  const seg = (A, B, wide, L) => { d.copy(B).sub(A); const h = d.length(); if (h < 1e-4 || n >= SEG) return 0; o.position.copy(A).add(B).multiplyScalar(.5); o.quaternion.setFromUnitVectors(up, d.multiplyScalar(1 / h)); o.scale.set(wide, h, wide); o.updateMatrix(); im.setMatrixAt(n, o.matrix); start.setX(n, L); im.setColorAt(n++, c); return h; };
  const run = (s, A, E, sag, k, wide = 1, L = 0) => { let prev = A; for (let j = 1; j <= k; j++) { const t = j / k, q = A.clone().lerp(E, t); q.y -= 4 * sag * t * (1 - t); if (sag && s.site !== 'studio') q.y = Math.max(q.y, s.ground(q.x, q.z) + (t < 1 ? .03 : 0)); L += seg(prev, q, wide, L); prev = q; } return L; };
  const fit = (mesh, i, P, dir, flip) => { o.position.copy(P); o.quaternion.setFromUnitVectors(up, dir); if (flip) o.rotateY(H); o.scale.setScalar(flip ? 1.25 : 1); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); };
  im.update = s => {
    n = ne = nh = 0; const nar = SET.model === 'hd' ? narrow(s.stow || 0) : 1; s.lines.forEach((l, i) => { if (l.cut) return; const A = new V3(...s.anchor(i)).add(new V3(0, -.1, 0)), B = new V3(...(l.end || s.r2w([RIG.eye[i][0], RIG.eye[i][1] + BOW, RIG.eye[i][2] * nar]))), slack = Math.max(0, l.L0 - l.len), dir = A.clone().sub(B), D = dir.length(); dir.multiplyScalar(1 / D); tint(l.T / 14000);
      // straight and thicker where the tail is buried in the splice, then the running line
      fit(eyes, ne++, B, dir); const E = B.clone().addScaledVector(dir, Math.min(.08, D * .3)), J = B.clone().addScaledVector(dir, Math.min(.34, D * .5)); seg(J, E, 1.32, 0); run(s, A, J, l.T > 60 ? 0 : Math.min(1.2, Math.sqrt(.375 * D * slack)), N); });
    const w = s.haul, cr = s.crawler; if (s.site === 'ditch' && (w.on || (cr.out > 0 && !cr.back))) { // ground winch line
      const R = new V3(...s.t2w(TRUCK.roller)), hs = [-.42, .42].map(z => new V3(...s.c2w([CAR.tow[0], CAR.tow[1], z]))); tint(w.T / 40000); run(s, new V3(...s.t2w(TRUCK.fair)), R, 0, 1, 1.25);
      if (w.on) { const m = hs[0].clone().add(hs[1]).multiplyScalar(.5), y = m.clone().lerp(R, Math.min(.5, .9 / m.distanceTo(R))); run(s, R, y, w.T > 200 ? 0 : .3, 12, 1.25); for (const h of hs) { const q = y.clone().sub(h).normalize(), e = h.clone().addScaledVector(q, .34); run(s, y, e, 0, 1); fit(hooks, nh++, e, q, true); } }
      else { const u = new V3(...cr.up).normalize(), back = new V3(...cr.fwd); back.addScaledVector(u, -back.dot(u)).normalize(); run(s, R, new V3(...cr.p).addScaledVector(new V3(...cr.up), .33).addScaledVector(back, -.26), .35, 12, 1.25); } }
    im.count = n; eyes.count = ne; hooks.count = nh; start.needsUpdate = im.instanceMatrix.needsUpdate = im.instanceColor.needsUpdate = eyes.instanceMatrix.needsUpdate = hooks.instanceMatrix.needsUpdate = true;
  };
  return im;
}
