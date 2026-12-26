// Shared materials and shape helpers.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
const V3 = THREE.Vector3, clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- surface detail shared by every material ----------
// One small tiling noise picture: r = fine grain, g = soft blotches, b and a = slope of a bumpy skin.
export const NOISE = (() => {
  const N = 128, rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })(), grids = {}, f = new Float32Array(N * N), b = new Float32Array(N * N), h = new Float32Array(N * N);
  const val = (x, y, p) => { const g = grids[p] ??= Float32Array.from({ length: p * p }, rnd), u = x / N * p, v = y / N * p, i = Math.floor(u), j = Math.floor(v), sm = t => t * t * (3 - 2 * t), a = sm(u - i), c = sm(v - j), q = (m, n) => g[(m % p) + (n % p) * p]; return (q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - c) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * c; };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = x + y * N; f[k] = val(x, y, 32) * .4 + val(x, y, 64) * .35 + val(x, y, 128) * .25; b[k] = val(x, y, 4) * .5 + val(x, y, 8) * .28 + val(x, y, 16) * .14 + val(x, y, 32) * .08; h[k] = val(x, y, 16) * .5 + val(x, y, 32) * .3 + val(x, y, 64) * .2; }
  const d = new Uint8Array(N * N * 4), at = (x, y) => h[((x + N) % N) + ((y + N) % N) * N]; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = x + y * N; d[k * 4] = clamp((f[k] - .5) * 1.5 + .5, 0, 1) * 255; d[k * 4 + 1] = clamp((b[k] - .5) * 1.7 + .5, 0, 1) * 255; d[k * 4 + 2] = clamp((at(x + 1, y) - at(x - 1, y)) * 2 + .5, 0, 1) * 255; d[k * 4 + 3] = clamp((at(x, y + 1) - at(x, y - 1)) * 2 + .5, 0, 1) * 255; }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
})();
const HEAD = `uniform vec4 kA; uniform vec4 kB; uniform vec3 kDirt; uniform sampler2D kNoise; varying vec3 vKP; varying vec3 vKN; varying float vSoil; uniform mat3 normalMatrix;
vec4 kTri(vec3 p, vec3 w) { return texture2D(kNoise, p.zy) * w.x + texture2D(kNoise, p.xz) * w.y + texture2D(kNoise, p.xy) * w.z; }
`;
const COLOR = `#include <color_fragment>
vec3 kN = normalize(vKN), kW = pow(abs(kN), vec3(4.0)); kW /= kW.x + kW.y + kW.z;
vec4 kF = kTri(vKP * kA.x * mix(vec3(1.0), vec3(.05, 1.0, 1.0), kB.y), kW), kC = kTri(vKP * kB.w + .37, kW);
float kSoil = kB.x * smoothstep(.42, .95, vSoil * .85 + max(0.0, -kN.y) * .16 + (kC.g - .5) * .75 + (kF.g - .5) * .3 + .1);
float kCurv = (length(dFdx(vKN)) + length(dFdy(vKN))) / max(1e-5, length(dFdx(vKP)) + length(dFdy(vKP)));
float kWear = kA.w * smoothstep(45.0, 160.0, kCurv) * smoothstep(.45, .7, kC.r * .4 + kF.g * .6);
diffuseColor.rgb *= 1.0 + (kC.g - .5) * kB.z; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.33, .33, .32), kWear); diffuseColor.rgb = mix(diffuseColor.rgb, kDirt, kSoil * .82);
`;
function patch(sh, u) {
  Object.assign(sh.uniforms, u, { kNoise: { value: NOISE } });
  sh.vertexShader = 'attribute float soil; varying vec3 vKP; varying vec3 vKN; varying float vSoil;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
vec3 kS = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
#ifdef USE_INSTANCING
kS *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#endif
vKP = position * kS; vKN = normal; vSoil = soil;`);
  sh.fragmentShader = HEAD + sh.fragmentShader.replace('#include <color_fragment>', COLOR)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.0 + (kF.r - .5) * kA.y * 1.6 + (kC.g - .5) * kA.y * 1.4), .03, 1.0); roughnessFactor = mix(mix(roughnessFactor, .5, kWear), .95, kSoil);')
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(mix(metalnessFactor, .7, kWear), 0.0, kSoil * .85);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nvec2 kG = (kF.ba - .5) * kA.z; normal = normalize(normal + normalMatrix * (vec3(0.0, kG.y, kG.x) * kW.x + vec3(kG.x, 0.0, kG.y) * kW.y + vec3(kG.x, kG.y, 0.0) * kW.z));')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - max(kSoil, kWear); material.clearcoatRoughness = clamp(material.clearcoatRoughness + (kC.g - .4) * .06, .02, 1.0);\n#endif');
}
// Give any standard or physical material the shared skin. o: grain = repeats per metre, rough and bump = how strong, wear = bright edges, dirt = 0..1, streak = brushed along x, blotch = colour drift, patch = blotches per metre (use about .05 for land).
export function detail(m, o = {}) {
  const { grain = 6, rough = .15, bump = .02, wear = 0, dirt = 0, streak = 0, blotch = .05, patch: size = .47, soil = 0x4a4034 } = o, u = { kA: { value: new THREE.Vector4(grain, rough, bump, wear) }, kB: { value: new THREE.Vector4(dirt, streak, blotch, size) }, kDirt: { value: new THREE.Color(soil) } }, mine = sh => patch(sh, u);
  m.onBeforeCompile = mine; m.customProgramCacheKey = function () { return this.onBeforeCompile === mine ? 'kit' : this.onBeforeCompile.toString(); }; m.detail = u;
  m.clone = function () { return detail(new this.constructor().copy(this), o); }; return m;
}
export const std = (color, rough = .5, metal = 0, extra = {}) => detail(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }));
// clear-coat bodywork in any colour
export const paint = (color, o = {}) => detail(new THREE.MeshPhysicalMaterial({ color, roughness: o.rough ?? .42, metalness: o.metal ?? 0, clearcoat: o.coat ?? 1, clearcoatRoughness: o.coatRough ?? .05 }), { grain: 5, rough: .15, bump: .006, wear: .35, dirt: .75, blotch: .03, ...o.detail });
const metal = (color, rough, met, o) => detail(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: met }), o), glow = (color, emissive, k, rough = .25) => new THREE.MeshStandardMaterial({ color, roughness: rough, emissive, emissiveIntensity: k });
export const MAT = {
  shell: paint(0xe9e6de), red: paint(0xd8340f), dark: metal(0x17191b, .52, .1, { grain: 9, rough: .3, bump: .05, wear: .3, dirt: .7 }) /* satin black powder coat */,
  steel: metal(0x979da1, .36, .92, { grain: 7, rough: .35, bump: .012, streak: 1, wear: .15, dirt: .5, blotch: .06 }) /* brushed */, rail: metal(0x2c3134, .5, .35, { grain: 7, rough: .35, bump: .06, wear: .35, dirt: .95 }) /* graphite chassis */,
  chrome: metal(0xe9eef0, .09, 1, { grain: 4, rough: .5, bump: .003 }), glass: detail(new THREE.MeshPhysicalMaterial({ color: 0x070b0e, roughness: .06, metalness: 0, clearcoat: 1, clearcoatRoughness: .02, reflectivity: .7 }), { grain: 3, rough: .3, bump: .002, dirt: .35, blotch: 0 }),
  rubber: metal(0x141517, .88, 0, { grain: 10, rough: .2, bump: .09, dirt: .6, blotch: .25, soil: 0x57503f }), rim: metal(0xbfc4c6, .28, .95, { grain: 6, rough: .4, bump: .01, wear: .1, dirt: .5 }), deck: metal(0x474c50, .62, .6, { grain: 6, rough: .5, bump: .08, wear: .4, dirt: .5, blotch: .2 }),
  battery: metal(0x59636a, .42, .75, { grain: 7, rough: .45, bump: .03, wear: .25, dirt: .85 }), lamp: glow(0xffffff, 0xfff3dd, 2.4), tail: glow(0x7a0c08, 0xff2010, .9), beacon: glow(0xff9a1a, 0xff8a00, 1), eye: glow(0x062a30, 0x3fe0ff, 1.8, .15), hazard: glow(0xffa030, 0xff8000, 1),
  // extra, for anyone who wants them
  cast: metal(0x54585a, .62, .8, { grain: 11, rough: .4, bump: .22, wear: .4, dirt: .6, blotch: .2 }), zinc: metal(0xb9b19a, .38, .9, { grain: 9, rough: .5, bump: .02, dirt: .4 }), brass: metal(0xb98f45, .3, 1, { grain: 8, rough: .4, bump: .01 }),
  hose: metal(0x101113, .6, 0, { grain: 22, rough: .3, bump: .2, dirt: .3 }), weld: metal(0x6f7274, .5, .8, { grain: 24, rough: .5, bump: .35 }), amber: glow(0x9a5200, 0xff8a10, .5), pad: metal(0x1d1f20, .95, 0, { grain: 14, rough: .1, bump: .2, dirt: .5 })
};
export const mesh = (g, m, p, parent, r) => { const o = new THREE.Mesh(g, m); if (p) o.position.set(...p); if (r) o.rotation.set(...r); o.castShadow = o.receiveShadow = true; parent?.add(o); return o; };

// A box with softened edges. Flat faces keep flat normals and only the narrow chamfer blends between them, so 24 points and 44 triangles read as a rounded machined edge.
const FACES = [[0, 1, 2, 1], [0, 1, 2, -1], [1, 2, 0, 1], [1, 2, 0, -1], [2, 0, 1, 1], [2, 0, 1, -1]];
export function boxGeo(w, h, d, c) {
  const m = Math.min(w, h, d); c ??= m < .018 || m > 3 ? 0 : clamp(m * .15, .0025, m > 1 ? .022 : .012); if (!(c > 0)) return new THREE.BoxGeometry(w, h, d); c = Math.min(c, m * .45);
  const S = [w / 2, h / 2, d / 2], P = [], N = [], U = [], I = [], id = {}, key = (f, s) => f + ':' + s.join(), tri = (a, b, e) => { const g = i => new V3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), A = g(a), n = g(b).sub(A).cross(g(e).sub(A)); n.dot(A.add(g(b)).add(g(e))) > 0 ? I.push(a, b, e) : I.push(a, e, b); };
  FACES.forEach(([n, u, v, s]) => { for (const a of [-1, 1]) for (const b of [-1, 1]) { const p = [0, 0, 0], q = [0, 0, 0], sg = [0, 0, 0]; sg[n] = s; sg[u] = a; sg[v] = b; p[n] = s * S[n]; p[u] = a * (S[u] - c); p[v] = b * (S[v] - c); q[n] = s; id[key(n, sg)] = P.length / 3; P.push(...p); N.push(...q); const X = n === 0 ? -s * p[2] / d : p[0] / w * (n === 2 ? s : 1), Y = n === 1 ? -s * p[2] / d : p[1] / h; U.push(X + .5, Y + .5); } const k = (a, b) => { const sg = [0, 0, 0]; sg[n] = s; sg[u] = a; sg[v] = b; return id[key(n, sg)]; }; tri(k(-1, -1), k(1, -1), k(1, 1)); tri(k(-1, -1), k(1, 1), k(-1, 1)); });
  for (const [a, b, e] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of [-1, 1]) for (const t of [-1, 1]) { const q = (f, z) => { const g = [0, 0, 0]; g[a] = s; g[b] = t; g[e] = z; return id[key(f, g)]; }; tri(q(a, -1), q(b, -1), q(b, 1)); tri(q(a, -1), q(b, 1), q(a, 1)); }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(id[key(0, [x, y, z])], id[key(1, [x, y, z])], id[key(2, [x, y, z])]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
// A cylinder with the same trick on both rims. r = bottom radius, r2 = top radius.
export function cylGeo(r, h, seg = 20, r2 = r, c) {
  const m = Math.min(r, r2); c ??= m < .03 || h < .012 || m > 2 ? 0 : clamp(Math.min(m, h) * .14, .002, .012); if (!(c > 0)) return new THREE.CylinderGeometry(r2, r, h, seg); c = Math.min(c, h * .45, m * .45);
  const P = [], N = [], U = [], I = [], sl = (r - r2) / h, nl = Math.hypot(1, sl), ring = (R, y, cap) => { const s = P.length / 3; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, x = Math.sin(a), z = Math.cos(a); P.push(x * R, y, z * R); cap ? N.push(0, cap, 0) : N.push(x / nl, sl / nl, z / nl); cap ? U.push(z * .5 + .5, x * .5 * cap + .5) : U.push(i / seg, y / h + .5); } return s; }, band = (a, b) => { for (let i = 0; i < seg; i++) I.push(a + i, b + i, a + i + 1, b + i, b + i + 1, a + i + 1); };
  const y = h / 2, t0 = ring(r2 - c, y, 1), t1 = ring(r2 + sl * c, y - c), b1 = ring(r - sl * c, c - y), b0 = ring(r - c, -y, -1); band(t0, t1); band(t1, b1); band(b1, b0); for (let i = 1; i < seg - 1; i++) { I.push(t0, t0 + i, t0 + i + 1); I.push(b0, b0 + i + 1, b0 + i); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
export const box = (w, h, d, m, p, parent, r) => mesh(Array.isArray(m) ? new THREE.BoxGeometry(w, h, d) : boxGeo(w, h, d), m, p, parent, r);
export const cyl = (r, h, m, p, parent, r3, seg = 20, r2 = r) => mesh(Array.isArray(m) ? new THREE.CylinderGeometry(r2, r, h, seg) : cylGeo(r, h, seg, r2), m, p, parent, r3);
// side profile (x, y points) pulled across the width, with a soft edge
export function slab(shape, width, bevel, m, parent, p, seg = 10) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(.01, width - 2 * bevel), bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: seg });
  g.translate(0, 0, -width / 2 + bevel); return mesh(g, m, p, parent);
}
export const poly = pts => new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
export function curve(pts, closed = true) { const s = new THREE.Shape(); s.moveTo(...pts[0]); for (const p of pts.slice(1)) p.length === 4 ? s.quadraticCurveTo(...p) : s.lineTo(...p); if (closed) s.closePath(); return s; }

// ---------- small hardware ----------
// n bolt heads in a circle of radius R, facing up (+y) unless turned with r3. One merged mesh.
export function boltCircle(n, R, r, h, m, p, parent, r3, washer = true) {
  const l = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, x = Math.cos(a) * R, z = Math.sin(a) * R; l.push(new THREE.CylinderGeometry(r * .94, r, h, 6).rotateY(a * 3.3).translate(x, h / 2 + (washer ? h * .2 : 0), z)); if (washer) l.push(new THREE.CylinderGeometry(r * 1.45, r * 1.5, h * .25, 12).translate(x, h * .12, z)); }
  return mesh(mergeGeometries(l), m, p, parent, r3);
}
// A hose or pipe through points [x, y, z] with a crimped fitting and nut at each end. o: fit = fitting material or false, seg, sides, ring = extra clamps along it (0..1).
export function hose(pts, r, m, parent, o = {}) {
  const c = new THREE.CatmullRomCurve3(pts.map(p => p.isVector3 ? p : new V3(...p)), false, 'centripetal'), g = new THREE.Group(); mesh(new THREE.TubeGeometry(c, o.seg ?? Math.max(8, Math.round(c.getLength() / Math.max(.04, r * 4))), r, o.sides ?? 8, false), m || MAT.hose, null, g); const up = new V3(0, 1, 0), put = (geo, mat, t, off) => { const q = mesh(geo, mat, null, g), T = c.getTangent(t); q.position.copy(c.getPoint(t)).addScaledVector(T, off); q.quaternion.setFromUnitVectors(up, T); };
  if (o.fit !== false) for (const [t, s] of [[0, 1], [1, -1]]) { put(cylGeo(r * 1.35, r * 4, 10, r * 1.35, 0), o.fit || MAT.zinc, t, s * r * 3); put(new THREE.CylinderGeometry(r * 1.75, r * 1.75, r * 1.5, 6), o.fit || MAT.zinc, t, s * r * .5); }
  for (const t of o.ring || []) put(cylGeo(r * 1.6, r * 1.6, 10, r * 1.6, 0), MAT.dark, t, 0); parent?.add(g); return g;
}
// A flat plate w by h and t thick with cut corners, standing in x-y with its face toward z. holes = [[x, y, r], ...]
export function plate(w, h, t, corner, m, p, parent, r3, holes = []) {
  const a = w / 2, b = h / 2, c = Math.min(corner, a * .9, b * .9), s = poly([[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]]); for (const [x, y, r] of holes) { const q = new THREE.Path(); q.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(q); }
  const e = Math.min(t * .25, .004), g = new THREE.ExtrudeGeometry(s, { depth: t - 2 * e, bevelEnabled: true, bevelSize: e, bevelOffset: -e, bevelThickness: e, bevelSegments: 1, curveSegments: 8 }); g.translate(0, 0, -t / 2 + e); return mesh(g, m, p, parent, r3);
}
// A weld bead through points
export const weld = (pts, r, parent, m = MAT.weld) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)), false, 'catmullrom', 0), n = Math.max(4, Math.min(80, Math.round(c.getLength() / r / 1.6))), g = new THREE.TubeGeometry(c, n, r, 5, false), P = g.attributes.position; for (let i = 0; i <= n; i++) { const o = c.getPointAt(i / n), k = i % 2 ? .8 : 1.1; for (let j = 0; j <= 5; j++) { const q = i * 6 + j; P.setXYZ(q, o.x + (P.getX(q) - o.x) * k, o.y + (P.getY(q) - o.y) * k, o.z + (P.getZ(q) - o.z) * k); } } g.computeVertexNormals(); return mesh(g, m, null, parent); };
// A printed sticker: draw(ctx, W, H) paints a canvas, shown on a w by h metre plane facing +z. Pass key to share one picture between many.
const DECALS = {};
export function decalMat(draw, w, h, key, px = 256) {
  if (key && DECALS[key]) return DECALS[key]; const W = px, H = Math.max(16, Math.round(px * h / w)), c = document.createElement('canvas'); c.width = W; c.height = H; draw(c.getContext('2d'), W, H); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: .45, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false }); if (key) DECALS[key] = m; return m;
}
export const decal = (draw, w, h, p, parent, r3, key, px) => { const o = mesh(new THREE.PlaneGeometry(w, h), decalMat(draw, w, h, key, px), p, parent, r3); o.castShadow = false; return o; };
// ready-made drawings for decal(): slanted hazard stripes, and a yellow warning triangle
export const STRIPES = (a = '#e8e4da', b = '#d8340f', n = 6) => (x, W, H) => { x.fillStyle = a; x.fillRect(0, 0, W, H); x.fillStyle = b; const s = W / n; for (let i = -Math.ceil(H / s) - 1; i < n + 1; i++) { x.beginPath(); x.moveTo(i * s, H); x.lineTo(i * s + s / 2, H); x.lineTo(i * s + s / 2 + H, 0); x.lineTo(i * s + H, 0); x.fill(); } };
export const WARN = (x, W, H) => { x.fillStyle = '#f2b400'; x.fillRect(0, 0, W, H); const s = Math.min(W, H); x.translate(s / 2, H / 2); x.fillStyle = '#141414'; x.beginPath(); x.moveTo(0, -s * .4); x.lineTo(s * .42, s * .34); x.lineTo(-s * .42, s * .34); x.fill(); x.fillStyle = '#f2b400'; x.beginPath(); x.moveTo(0, -s * .26); x.lineTo(s * .3, s * .27); x.lineTo(-s * .3, s * .27); x.fill(); x.fillStyle = '#141414'; x.fillRect(-s * .035, -s * .12, s * .07, s * .22); x.fillRect(-s * .035, s * .14, s * .07, s * .07); for (let i = 0; i < 4 && W > H * 1.5; i++) x.fillRect(s * .62, -H * .3 + i * H * .17, (W - s * 1.3) * (i === 3 ? .6 : 1), H * .07); };

// Mark how close each point is to the road, so the shared skin puts dirt low down. road and reach are heights in the group's own frame.
const soilOn = (g, road, reach) => { const P = g.attributes.position, a = new Float32Array(P.count); if (road === false) a.fill(.45); else if (reach) for (let i = 0; i < a.length; i++) a[i] = clamp(1 - (P.getY(i) - road) / reach, 0, 1); g.setAttribute('soil', new THREE.BufferAttribute(a, 1)); };
export function grime(root, road = 0, reach = .8) { root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), v = new V3(), M = new THREE.Matrix4(); root.traverse(o => { if (!o.isMesh) return; M.copy(inv).multiply(o.matrixWorld); const P = o.geometry.attributes.position, a = new Float32Array(P.count); for (let i = 0; i < a.length; i++) a[i] = clamp(1 - (v.fromBufferAttribute(P, i).applyMatrix4(M).y - road) / reach, 0, 1); o.geometry.setAttribute('soil', new THREE.BufferAttribute(a, 1)); }); return root; }

// Merge everything under a group that never moves on its own, one mesh per material. Keeps busy streets cheap to draw.
// o.road and o.reach say where the dirt starts and how high it climbs; left out, tall groups get it at their feet. road: false = the same thin dirt all over, which is also what anything centred on its own axle gets.
export function fuse(root, keep = [], o = {}) {
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert(), by = new Map(), gone = [], M = new THREE.Matrix4(); let lo = 1e9, hi = -1e9;
  const take = q => {
    const s = q.geometry, g = new THREE.BufferGeometry(); M.copy(inv).multiply(q.matrixWorld); if (!s.attributes.normal) s.computeVertexNormals(); const n = s.attributes.position.count; for (const k of ['position', 'normal', 'uv', 'color']) if (s.attributes[k]) g.setAttribute(k, s.attributes[k].clone()); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const I = s.index ? Array.from(s.index.array) : Array.from({ length: n }, (_, i) => i); g.applyMatrix4(M); if (M.determinant() < 0) for (let i = 0; i < I.length; i += 3) [I[i], I[i + 1]] = [I[i + 1], I[i]]; g.setIndex(I); g.computeBoundingBox(); lo = Math.min(lo, g.boundingBox.min.y); hi = Math.max(hi, g.boundingBox.max.y); return g;
  };
  const walk = q => { if (keep.includes(q)) return; if (q.isMesh && !q.isInstancedMesh && !Array.isArray(q.material)) { const g = take(q); by.has(q.material) ? by.get(q.material).push(g) : by.set(q.material, [g]); gone.push(q); } q.children.forEach(walk); };
  walk(root); gone.forEach(q => q.removeFromParent()); const road = o.road ?? (Math.abs(lo + hi) < .03 && hi < .8 ? false : lo), reach = o.reach ?? (hi - lo > .6 ? Math.min(.9, (hi - lo) * .45) : 0);
  for (const [m, l] of by) { const tint = l.some(g => g.attributes.color); for (const g of l) { soilOn(g, road, reach); if (tint && !g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); } const q = new THREE.Mesh(mergeGeometries(l), m); q.castShadow = q.receiveShadow = true; root.add(q); } return root;
}
export const setBetween = (o, a, b) => { o.position.copy(a).add(b).multiplyScalar(.5); const d = b.clone().sub(a), l = d.length() || 1e-3; o.scale.y = l; o.quaternion.setFromUnitVectors(new V3(0, 1, 0), d.multiplyScalar(1 / l)); };
