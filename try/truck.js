// The recovery truck and crane in both sizes, and the other loads it can hang. Shapes only: positions come from sim.js.
// One builder makes both trucks, so they share every design detail and differ only in the numbers in SIZES.
import * as THREE from 'three';
import { MAT, std, mesh, box, cyl, slab, curve, fuse } from './kit.js';
import { wheel } from './cars.js';
import { TRUCK, CAR, clamp, lerp } from './sim.js';
const V3 = THREE.Vector3, M4 = THREE.Matrix4, PI = Math.PI, H = PI / 2, SIDES = [-1, 1], v2 = (x, y) => new V3(x, y, 0);
const TX = (x, y, z) => new M4().makeTranslation(x, y, z), RX = a => new M4().makeRotationX(a), RY = a => new M4().makeRotationY(a), RZ = a => new M4().makeRotationZ(a);

// ---------- drawn textures ----------
const canvas = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
// turn a height picture into a normal map, so tread and bark catch the light properly
function bumps(n, height, k) {
  const h = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = height(x / n, y / n);
  const c = canvas(n, n, g => { const d = g.createImageData(n, n), at = (x, y) => h[((y + n) % n) * n + (x + n) % n]; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k, l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4; d.data[i] = (dx / l * .5 + .5) * 255; d.data[i + 1] = (dy / l * .5 + .5) * 255; d.data[i + 2] = (1 / l * .5 + .5) * 255; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); });
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
const lug = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a), u = Math.abs(x * c + y * s) / .2, w = Math.abs(y * c - x * s) / .055; return clamp((1 - Math.hypot(u, w)) * 3, 0, 1); };
const treadMap = bumps(128, (x, y) => Math.max(lug(x - .25, y - .25, PI / 4), lug(x - .75, y - .75, PI / 4), lug(x - .75, y - .25, -PI / 4), lug(x - .25, y - .75, -PI / 4)), 2.2); treadMap.repeat.set(11, 11);
const barkMap = bumps(256, (x, y) => { const w = Math.sin(y * PI * 2 * 3 + Math.sin(x * PI * 2 * 2) * 1.6) * .25; return Math.abs(Math.sin((x * 9 + w) * PI)) ** .5 * (.7 + .3 * Math.sin(y * PI * 2 * 7 + Math.floor(x * 9 + w) * 2.1)); }, 3);
// every sticker on the truck lives on one sheet: [x, y, width, height] in pixels
const SHEET = { chev: [0, 0, 1024, 128], tape: [0, 130, 1024, 60], hv: [0, 192, 256, 256], crush: [256, 192, 256, 256], capS: [512, 192, 512, 128], capL: [512, 320, 512, 128], chart: [0, 448, 256, 256], step: [256, 448, 256, 128], jack: [256, 576, 256, 128], tie: [512, 448, 256, 128], hot: [512, 576, 256, 128], amber: [768, 448, 256, 256], unit: [0, 704, 512, 256] };
const sheet = new THREE.CanvasTexture(canvas(1024, 1024, g => {
  const at = k => { const [x, y, w, h] = SHEET[k]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); return [w, h]; }, R = '#d8341a', W = '#eceeea', K = '#15181a', Y = '#f4b81c';
  const label = (k, head, col, lines, ink = K) => { const [w, h] = at(k); g.fillStyle = W; g.fillRect(0, 0, w, h); g.fillStyle = col; g.fillRect(0, 0, w, h * .34); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 ${h * .24}px Arial`; g.fillText(head, w / 2, h * .18); g.fillStyle = K; lines.forEach((t, i) => { g.font = `600 ${h * .16}px Arial`; g.fillText(t, w / 2, h * (.5 + i * .2)); }); g.strokeStyle = K; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4); g.restore(); };
  { const [w, h] = at('chev'); g.fillStyle = W; g.fillRect(0, 0, w, h); g.fillStyle = R; for (let x = -h; x < w; x += 128) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 64, 0); g.lineTo(x + 64, h); g.fill(); } g.restore(); }
  { const [w, h] = at('tape'); for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? W : R; g.fillRect(i * 128, 0, 128, h); } g.strokeStyle = 'rgba(0,0,0,.13)'; g.lineWidth = 2; for (let i = -4; i < 72; i++) { g.beginPath(); g.moveTo(i * 15, 0); g.lineTo(i * 15 + h, h); g.moveTo(i * 15 + h, 0); g.lineTo(i * 15, h); g.stroke(); } g.restore(); }
  { const [w, h] = at('hv'); g.fillStyle = Y; g.fillRect(0, 0, w, h); g.fillStyle = K; g.beginPath(); g.moveTo(128, 18); g.lineTo(232, 190); g.lineTo(24, 190); g.fill(); g.fillStyle = Y; g.beginPath(); g.moveTo(128, 44); g.lineTo(210, 178); g.lineTo(46, 178); g.fill(); g.fillStyle = K; g.beginPath(); g.moveTo(140, 66); g.lineTo(106, 124); g.lineTo(128, 124); g.lineTo(114, 170); g.lineTo(154, 108); g.lineTo(131, 108); g.fill(); g.font = '800 40px Arial'; g.textAlign = 'center'; g.fillText('800 V DC', 128, 236); g.restore(); }
  label('crush', 'WARNING', '#ef7d1a', ['Keep clear', 'of the boom', 'and jacks']); label('step', 'NO STEP', Y, ['Keep off', 'this cover']); label('jack', 'JACK', '#2d6fb0', ['Max load', 'on the pad'], W); label('tie', 'TIE DOWN', W, ['Rated point', 'each side']); label('hot', 'COOLANT', '#2d6fb0', ['Do not open', 'when hot'], W);
  for (const [k, n] of [['capS', '39 t·m'], ['capL', '85 t·m']]) { const [w, h] = at(k); g.fillStyle = W; g.fillRect(0, 0, w, h); g.fillStyle = K; g.textBaseline = 'middle'; g.font = '800 104px Arial'; g.textAlign = 'center'; g.fillText(n, w / 2, h / 2 + 6); g.restore(); }
  { const [w, h] = at('chart'); g.fillStyle = W; g.fillRect(0, 0, w, h); g.strokeStyle = '#9aa2a6'; g.lineWidth = 2; for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(i * 32, 40); g.lineTo(i * 32, h - 12); g.moveTo(12, 30 + i * 27); g.lineTo(w - 12, 30 + i * 27); g.stroke(); } g.strokeStyle = R; g.lineWidth = 7; g.beginPath(); for (let i = 0; i < 40; i++) { const x = 26 + i * 5.4, y = 230 - 170 / (1 + i * .11); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); g.fillStyle = K; g.font = '800 26px Arial'; g.textAlign = 'center'; g.fillText('LOAD CHART', w / 2, 28); g.strokeStyle = K; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4); g.restore(); }
  { const [w, h] = at('amber'); g.fillStyle = Y; g.fillRect(0, 0, w, h); g.fillStyle = K; for (let x = -h; x < w; x += 85) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 42, 0); g.lineTo(x + 42, h); g.fill(); } g.restore(); }
})); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8;

// ---------- paint and metal ----------
const phys = (from, o) => new THREE.MeshPhysicalMaterial({ color: from.color.clone(), roughness: from.roughness, metalness: from.metalness, ...o });
// Road film: dust gathers low on the body and unevenly, and dulls the shine where it sits. lo = height where it is worst, hi = where it ends.
function grime(m, lo, hi, amt, tone = 0x625a4e) {
  const U = { gA: { value: new V3(lo, hi, amt) }, gC: { value: new THREE.Color(tone) } }; m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvG = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vG; uniform vec3 gA, gC; float gK;
float gh(vec3 p){ p = fract(p * .3183 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float gn(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(gh(i), gh(i + vec3(1,0,0)), f.x), mix(gh(i + vec3(0,1,0)), gh(i + vec3(1,1,0)), f.x), f.y), mix(mix(gh(i + vec3(0,0,1)), gh(i + vec3(1,0,1)), f.x), mix(gh(i + vec3(0,1,1)), gh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{ float n = gn(vG * 4.) * .55 + gn(vG * 13.) * .3 + gn(vG * 41.) * .15; gK = clamp((gA.y - vG.y + (n - .5) * (gA.y - gA.x) * .9) / (gA.y - gA.x), 0., 1.); gK = gK * gK * gA.z * (.55 + .9 * n); diffuseColor.rgb = mix(diffuseColor.rgb, gC, min(gK, .85)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .92, min(gK * 1.3, 1.));');
  }; m.customProgramCacheKey = () => 'truck-grime'; return m;
}
const SH = MAT.shell, RD = MAT.red, coat = { clearcoat: .7, clearcoatRoughness: .12 };
const M = {
  shell: phys(SH, coat), red: phys(RD, coat), graph: std(0x2b3034, .52, .45), steel: std(0x8d959a, .34, .85), chrome: MAT.chrome, dark: std(0x15181a, .62, .15), glass: new THREE.MeshPhysicalMaterial({ color: 0x05080a, roughness: .04, metalness: .2, clearcoat: 1, clearcoatRoughness: .02 }),
  body: grime(phys(SH, coat), .35, 1.1, .5), belt: grime(phys(RD, coat), .35, 1.1, .5), chas: grime(std(0x2b3034, .55, .4), .1, .95, .42), pack: grime(std(0x767f85, .42, .7), .15, .9, .5), soot: grime(std(0x15181a, .7, .1), .05, .85, .38),
  tread: std(0x737b80, .42, .75, { normalMap: treadMap }), hv: std(0xff6a00, .5, 0), hose: std(0x101214, .5, 0), pad: std(0xd9d3bd, .6), brass: std(0xc79a3a, .3, .9), rope: std(0xe6e8df, .85), sign: std(0xffffff, .5, 0, { map: sheet, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), mark: std(0xffa030, .3, 0, { emissive: 0xff8000, emissiveIntensity: .7 }), lamp: MAT.lamp, tail: MAT.tail, eye: MAT.eye
};

// Moving parts are many small groups, and each material in a group costs a draw. So all their bare metal, rubber and plastic share this one:
// colour rides on the vertices, roughness and metalness ride in the unused texture coordinates.
M.mix = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 }); M.mix.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRM = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vRM;').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRM.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRM.y;'); }; M.mix.customProgramCacheKey = () => 'truck-mix';
const PLAIN = new Map([M.graph, M.steel, M.dark, M.hv, M.hose, M.pad, M.brass, M.rope].map(m => [m, [m.color, m.roughness, m.metalness]])); PLAIN.set(M.chrome, [new THREE.Color(0xe8edf0), .12, 1]);
function weld(root) { root.traverse(o => { const q = o.isMesh && PLAIN.get(o.material); if (!q) return; const g = o.geometry, n = g.attributes.position.count, c = new Float32Array(n * 3), u = new Float32Array(n * 2); for (let i = 0; i < n; i++) { q[0].toArray(c, i * 3); u[i * 2] = q[1]; u[i * 2 + 1] = q[2]; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); o.material = M.mix; }); return fuse(root); }

// ---------- shape helpers ----------
// Flat-faced solid from quads and triangles. Each face turns itself away from the point c, so convex pieces never come out inside out. UVs are in metres.
function solid() {
  const p = [], n = [], t = [], a = new V3(), b = new V3(), q = new V3(); const tri = (A, B, C, c) => {
    a.subVectors(B, A); b.subVectors(C, A); q.crossVectors(a, b).normalize(); if (c && q.dot(a.subVectors(A, c)) < 0) { [B, C] = [C, B]; q.negate(); }
    const ax = Math.abs(q.x), ay = Math.abs(q.y), az = Math.abs(q.z); for (const V of [A, B, C]) { p.push(V.x, V.y, V.z); n.push(q.x, q.y, q.z); ay >= ax && ay >= az ? t.push(V.x, V.z) : ax >= az ? t.push(V.z, V.y) : t.push(V.x, V.y); }
  };
  return { tri, quad(A, B, C, D, c) { tri(A, B, C, c); tri(A, C, D, c); }, geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(t, 2)); return g; } };
}
// a box with cut edges that catch the light
function cbox(w, h, d, m, p, parent, r, c = Math.min(w, h, d) * .12) {
  if (Math.min(w, h, d) < .022 && m !== M.tread) return box(w, h, d, m, p, parent, r);
  const s = solid(), O = new V3(), X = w / 2, Y = h / 2, Z = d / 2, f = (k, x, y, z) => new V3(x * (k === 0 ? X : X - c), y * (k === 1 ? Y : Y - c), z * (k === 2 ? Z : Z - c));
  for (const a of SIDES) { s.quad(f(0, a, -1, -1), f(0, a, 1, -1), f(0, a, 1, 1), f(0, a, -1, 1), O); s.quad(f(1, -1, a, -1), f(1, 1, a, -1), f(1, 1, a, 1), f(1, -1, a, 1), O); s.quad(f(2, -1, -1, a), f(2, 1, -1, a), f(2, 1, 1, a), f(2, -1, 1, a), O); for (const b of SIDES) { s.quad(f(0, a, b, -1), f(1, a, b, -1), f(1, a, b, 1), f(0, a, b, 1), O); s.quad(f(1, -1, a, b), f(2, -1, a, b), f(2, 1, a, b), f(1, 1, a, b), O); s.quad(f(0, a, -1, b), f(2, a, -1, b), f(2, a, 1, b), f(0, a, 1, b), O); for (const e of SIDES) s.tri(f(0, a, b, e), f(1, a, b, e), f(2, a, b, e), O); } }
  return mesh(s.geo(), m, p, parent, r);
}
// pull a row of cross-sections along x: each is [x, [[y, z], ...]] with the same number of points
function loft(secs, m, parent, p, r) {
  const s = solid(), P = secs.map(([x, l]) => l.map(q => new V3(x, q[0], q[1]))), mid = l => l.reduce((a, b) => a.add(b), new V3()).multiplyScalar(1 / l.length), C = P.map(mid);
  for (let i = 0; i < P.length - 1; i++) { const c = C[i].clone().add(C[i + 1]).multiplyScalar(.5); P[i].forEach((A, j) => { const k = (j + 1) % P[i].length; s.quad(A, P[i][k], P[i + 1][k], P[i + 1][j], c); }); }
  const e = P.length - 1, c = C[0].clone().add(C[e]).multiplyScalar(.5); for (const [l, o] of [[P[0], C[0]], [P[e], C[e]]]) l.forEach((A, j) => s.tri(o, A, l[(j + 1) % l.length], c)); return mesh(s.geo(), m, p, parent, r);
}
// boom section: crisp top edges, deep folds along the bottom
const hexa = (h, w, y = 0, c = .014, b = Math.min(h, w) * .3) => { const t = y + h / 2, o = y - h / 2, z = w / 2; return [[t, -z + c], [t, z - c], [t - c, z], [o + b, z], [o, z - b * .8], [o, -z + b * .8], [o + b, -z], [t - c, -z]]; };
// plate shaped like a link: two round ends joined by straight edges, z = middle of its thickness
function link(ax, ay, ra, bx, by, rb, th, m, parent, z = 0, bev = .008) {
  const d = Math.hypot(bx - ax, by - ay), be = Math.atan2(by - ay, bx - ax), al = Math.acos(clamp((ra - rb) / d, -1, 1)), s = new THREE.Shape(); s.absarc(ax, ay, ra - bev, be + al, be - al + 2 * PI, false); s.absarc(bx, by, rb - bev, be - al, be + al, false); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: th - 2 * bev, bevelSize: bev, bevelThickness: bev, bevelSegments: 1, curveSegments: 9 }); g.translate(0, 0, -th / 2 + bev); return mesh(g, m, [0, 0, z], parent);
}
// spun shape: [radius, height] points listed from the bottom up
const rod = (r, l, m, p, parent, ax = 'y', seg = 20) => cyl(r, l, m, p, parent, ax === 'z' ? [H, 0, 0] : ax === 'x' ? [0, 0, H] : null, seg);
const turn = (pts, m, p, parent, ax = 'y', seg = 28) => { const g = new THREE.LatheGeometry(pts.map(q => new THREE.Vector2(q[0], q[1])), seg); return mesh(g, m, p, parent, ax === 'z' ? [H, 0, 0] : ax === 'Z' ? [-H, 0, 0] : ax === 'x' ? [0, 0, -H] : null); };
const bolt = (p, ax, r, parent, m = M.steel) => { rod(r, r * 1.1, m, p, parent, ax, 6); if (r > .0115) rod(r * 1.4, r * .5, m, p, parent, ax, 9); };
// a pivot pin across the boom, with a domed cap, a keeper plate and its two bolts on each end
function pin(x, y, r, len, parent) { rod(r, len, M.steel, [x, y, 0], parent, 'z', 24); for (const s of SIDES) { const z = s * len / 2; turn([[r * 1.22, -.02], [r * 1.22, -.012], [r * 1.18, 0], [r * .8, .01], [0, .012]], M.graph, [x, y, z], parent, s > 0 ? 'z' : 'Z', 24); cbox(r * 2.5, r * .5, .008, M.steel, [x, y, z + s * .016], parent); for (const e of SIDES) bolt([x + e * r * .95, y, z + s * .024], 'z', r * .13, parent); } }
const pipe = (pts, r, m, parent, n = 24, sides = 7) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new V3(...p)), false, 'catmullrom', .3), n, r, sides), m, null, parent);
function sign(k, w, h, p, r, parent, rep = 1) { const g = new THREE.PlaneGeometry(w, h), [x, y, W, D] = SHEET[k], u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, (x + 2 + u.getX(i) * (W - 4) * rep) / 1024, 1 - (y + D - 2 - u.getY(i) * (D - 4)) / 1024); const o = mesh(g, M.sign, p, parent, r); o.castShadow = false; return o; }
// fuse a part, then draw n copies of it that can each move
function many(part, n, parent) {
  part.updateMatrixWorld(true); const more = []; part.traverse(o => { if (o.isInstancedMesh) more.push(o); });
  for (const o of more) { const m = new M4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const c = new THREE.Mesh(o.geometry, o.material); c.applyMatrix4(m); c.applyMatrix4(o.matrix); o.parent.add(c); } o.removeFromParent(); }
  weld(part); const l = part.children.filter(c => c.isMesh).map(c => { const o = new THREE.InstancedMesh(c.geometry, c.material, n); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; parent.add(o); return o; });
  return { l, set(i, m) { for (const o of l) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; } } };
}
// hoses that bend with the joints: one mesh, reshaped every frame. Each hose is four control points and a radius.
function hoses(n, parent, seg = 16, sides = 6) {
  const N = n * (seg + 1) * sides, g = new THREE.BufferGeometry(), p = new Float32Array(N * 3), q = new Float32Array(N * 3), ix = []; for (let h = 0; h < n; h++) for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const o = h * (seg + 1) * sides, a = o + i * sides + j, b = o + i * sides + (j + 1) % sides; ix.push(a, b, a + sides, b, b + sides, a + sides); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(q, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(N * 2), 2)); g.setIndex(ix); const o = mesh(g, M.hose, null, parent); o.frustumCulled = false; const c = new V3(), t = new V3(), a = new V3(), b = new V3(), z = new V3(0, 0, 1), x = new V3(1, 0, 0);
  o.lay = l => { let k = 0; for (const [A, B, C, D, r] of l) for (let i = 0; i <= seg; i++) { bez(A, B, C, D, i / seg, c, t); a.crossVectors(t, Math.abs(t.z) > .9 ? x : z).normalize(); b.crossVectors(t, a); for (let j = 0; j < sides; j++, k += 3) { const w = j / sides * 2 * PI, cs = Math.cos(w), sn = Math.sin(w), nx = a.x * cs + b.x * sn, ny = a.y * cs + b.y * sn, nz = a.z * cs + b.z * sn; q[k] = nx; q[k + 1] = ny; q[k + 2] = nz; p[k] = c.x + nx * r; p[k + 1] = c.y + ny * r; p[k + 2] = c.z + nz * r; } } g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; };
  return o;
}
function bez(A, B, C, D, t, p, d) { const u = 1 - t; p.set(0, 0, 0).addScaledVector(A, u * u * u).addScaledVector(B, 3 * u * u * t).addScaledVector(C, 3 * u * t * t).addScaledVector(D, t * t * t); d.set(0, 0, 0).addScaledVector(A, -u * u).addScaledVector(B, u * u - 2 * u * t).addScaledVector(C, 2 * u * t - t * t).addScaledVector(D, t * t).normalize(); }
// A hydraulic cylinder in two parts that slide: a barrel from its base eye, and a rod from its own eye. Nothing is stretched.
function ram(rb, rr, lb, lr, eye, parent, wide = 1.1) {
  const a = new THREE.Group(), b = new THREE.Group(); link(0, 0, eye, eye * 1.5, 0, rb * .9, eye * wide, M.graph, a); rod(eye * .55, eye * (wide + .4), M.steel, [0, 0, 0], a, 'z'); const s = eye * 1.3;
  turn([[0, s], [rb * .86, s], [rb, s + .02], [rb, lb - .1], [rb * 1.02, lb - .1]], M.graph, null, a, 'x', 26); turn([[rb * 1.02, lb - .1], [rb * 1.16, lb - .095], [rb * 1.16, lb - .045], [rb * 1.08, lb - .035], [rb * 1.08, lb - .008], [rb * .98, lb], [rr, lb]], M.steel, null, a, 'x', 26); turn([[rr * 1.02, lb - .002], [rr * 1.3, lb], [rr * 1.25, lb + .012], [rr, lb + .014]], M.dark, null, a, 'x', 20);
  turn([[rb, s + .05], [rb * 1.07, s + .055], [rb * 1.07, s + .085], [rb, s + .09]], M.steel, null, a, 'x', 26); for (const x of [s + .09, lb - .14]) { rod(rb * .24, rb * .5, M.steel, [x, rb * 1.12, 0], a, 'y', 6); rod(rb * .18, rb * .3, M.brass, [x, rb * 1.45, 0], a, 'y', 8); } pipe([[s + .09, rb * 1.55, 0], [s + .15, rb * 1.62, 0], [lb - .2, rb * 1.62, 0], [lb - .14, rb * 1.55, 0]], rb * .1, M.steel, a, 16, 6); cbox(rb * .8, rb * .55, rb * .6, M.steel, [s + .22, rb * 1.4, 0], a);
  rod(rr, lr - eye * .7, M.chrome, [-(lr + eye * .7) / 2, 0, 0], b, 'x', 24); link(0, 0, eye, -eye * 1.35, 0, rr * 1.15, eye * wide, M.graph, b); rod(eye * .55, eye * (wide + .4), M.steel, [0, 0, 0], b, 'z'); weld(a); weld(b); parent.add(a, b);
  return (A, B) => { const w = Math.atan2(B.y - A.y, B.x - A.x); a.position.copy(A); b.position.copy(B); a.rotation.z = b.rotation.z = w; };
}

// ---------- the two sizes ----------
const SIZES = {
  car: { axle: [3.1, .4], wr: .4, wf: .385, rear: [-2.1, -3.15], wb: .3, hz: 1.03, half: 1.2, rail: [.42, .66, .85, -4.1, 3.55], arch: .5, nose: { x: [-.56, 0, .52, 1.17], X: [-.56, 0, .52, 1.17], y: 1, y0: .42, z: 1 }, packs: [1.42, .4, -.62], pack: [.94, .5, .56, .53, .85], lane: [.8, .34], pan: [-1.25, 2.5, .92], tail: -4.16, jack: { y: .72, h: .15, w: .125, o: .073, p: .365, lift: .22, z0: 1.02, r: .078, top: .845 }, ped: [.85, 1.2], k: 1, st: 1.5, lap: .05, sh: i => .3 - i * .04, lift: [[.36, -.38], [1.45, -.2], .98, 1.0], ext: [1.15, 1.12], slot: .34, cap: 'capS' },
  big: { axle: [4.0, .47], wr: .47, wf: .385, rear: [-2.7, -3.85, -5.0], wb: .4, hz: 1.04, half: 1.25, rail: [.45, .7, .955, -6.35, 4.5], arch: .58, nose: { x: [-.56, 0, .52, 1.17], X: [-.64, 0, .615, 1.22], y: 1.205, y0: .5, z: 1.05 }, packs: [2.2, 1.02, -.06, -1.14], pack: [1.0, .56, .58, .57, .9], lane: [.9, .58], pan: [-1.4, 3.6, 1.1], tail: -6.38, jack: { y: .78, h: .18, w: .145, o: .083, p: .433, lift: .2, z0: 1.0, r: .095, top: .9 }, ped: [.955, 1.27], k: 1.3, st: 2, lap: .06, sh: i => .4 - i * .05, lift: [[.42, -.46], [1.7, -.26], 1.18, 1.18], ext: [1.32, 1.28], slot: .4, cap: 'capL' }
};

// ---------- front pod: no cab, just sensors, computers and cooling ----------
// One smooth surface S(a, s). a runs around the pod: 0-1 left to right along one flank, 1-3 across the nose, 3-4 back down the other flank. s climbs from the sill to the crown.
// Every panel is cut out of that surface with a real gap and a folded edge, over a dark inner skin.
function pod(g, C) {
  const [ax, ay] = C.axle, N = C.nose, XB = -.56;
  const KEY = [[.42, 1.03, .52, 1.09], [.5, 1.13, .52, 1.13], [.62, 1.16, .52, 1.152], [.76, 1.125, .52, 1.15], [.9, 1.135, .52, 1.152], [.99, 1.18, .52, 1.166], [1.07, 1.185, .51, 1.168], [1.13, 1.14, .49, 1.15], [1.55, .92, .32, 1.1], [1.68, .825, .24, 1.06], [1.775, .69, .14, .985], [1.845, .5, .02, .85], [1.875, .26, -.1, .6], [1.888, -.1, -.3, .001]];
  // smooth curve through the key rows, measured along its own length so the crown stays round
  const LL = KEY.reduce((l, k, i) => { l.push(i ? l[i - 1] + Math.hypot(...k.map((v, j) => v - KEY[i - 1][j])) : 0); return l; }, []), top = KEY.length - 1, slope = (i, j) => { const a = Math.max(0, i - 1), b = Math.min(top, i + 1); return (KEY[b][j] - KEY[a][j]) / (LL[b] - LL[a]); };
  const row = s => { const i = clamp(Math.floor(s), 0, top - 1), t = s - i, h = LL[i + 1] - LL[i], p = t * t, q = p * t; return KEY[i].map((b, j) => b * (2 * q - 3 * p + 1) + slope(i, j) * h * (q - 2 * p + t) + KEY[i + 1][j] * (3 * p - 2 * q) + slope(i + 1, j) * h * (q - p)); };
  const sAt = y => { let a = 0, b = top; for (let i = 0; i < 30; i++) { const m = (a + b) / 2; row(m)[0] < y ? a = m : b = m; } return a; };
  const mx = d => { for (let i = 0; i < 3; i++) if (d <= N.x[i + 1] || i === 2) return N.X[i] + (d - N.x[i]) / (N.x[i + 1] - N.x[i]) * (N.X[i + 1] - N.X[i]); };
  const map = (d, y, z) => new V3(ax + mx(d), N.y0 + (y - .42) * N.y, z * N.z);
  const S = (a, s) => { const [y, xf, xr, w] = row(s); if (a <= 1 || a >= 3) { const t = a <= 1 ? a : 4 - a; return map(XB + (xr - XB) * t, y, a <= 1 ? w : -w); } const q = (2 - a) * H, c = Math.cos(q), n = Math.sin(q), r = (Math.abs(c) ** 3.4 + Math.abs(n) ** 3.4) ** (-1 / 3.4); return map(xr + (xf - xr) * r * c, y, w * r * n); };
  const nor = (a, s) => { const e = .004, u = S(Math.min(4, a + e), s).sub(S(Math.max(0, a - e), s)), v = S(a, Math.min(top - .02, s + e)).sub(S(a, Math.max(0, Math.min(top - .03, s - e)))); return v.cross(u).normalize().negate(); };
  const flip = nor(2, 3).x < 0 ? -1 : 1, at = (a, y, off = 0) => { const s = sAt(y); return S(a, s).addScaledVector(nor(a, s), off * flip); };
  // a panel with corners [a, y] in order: bottom start, bottom end, top end, top start
  const panel = (q, m, off = 0, lip = .022, nu = 14, nv = 5, parent = g) => {
    const [s0, s1, s2, s3] = q.map(c => sAt(c[1])), P = [], NN = [], pos = [], nn = [], uv = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, a = lerp(lerp(q[0][0], q[1][0], u), lerp(q[3][0], q[2][0], u), v), s = lerp(lerp(s0, s1, u), lerp(s3, s2, u), v), n = nor(a, s).multiplyScalar(flip), p = S(a, s).addScaledVector(n, off); P.push(p); NN.push(n); pos.push(...p); nn.push(...n); uv.push(u, v); }
    const w = nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = j * w + i; ix.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(ix);
    { const [A, B, D] = [P[0], P[w], P[1]], f = B.clone().sub(A).cross(D.clone().sub(A)); if (f.dot(NN[0]) < 0) { for (let i = 0; i < ix.length; i += 3) [ix[i + 1], ix[i + 2]] = [ix[i + 2], ix[i + 1]]; G.setIndex(ix); } } mesh(G, m, null, parent);
    if (lip) { const s = solid(), edge = []; for (let i = 0; i < nu; i++) edge.push([i, i + 1, w], [nv * w + i, nv * w + i + 1, -w]); for (let j = 0; j < nv; j++) edge.push([j * w, (j + 1) * w, 1], [j * w + nu, (j + 1) * w + nu, -1]); for (const [i, k, inn] of edge) s.quad(P[i], P[k], P[k].clone().addScaledVector(NN[k], -lip), P[i].clone().addScaledVector(NN[i], -lip), P[i + inn].clone().addScaledVector(NN[i], -lip / 2)); mesh(s.geo(), m, null, parent); }
  };
  const both = f => { f(a => a); f(a => 4 - a); }, box4 = (a0, a1, y0, y1) => [[a0, y0], [a1, y0], [a1, y1], [a0, y1]];
  // inner skin, back wall and floor
  panel(box4(0, 4, .975, 1.8875), M.dark, -.02, 0, 60, 24); panel(box4(1, 3, .425, .98), M.dark, -.02, 0, 40, 6);
  { const s = solid(), c = map(0, 1.1, 0), O = i => { const [y, , , w] = row(i); return [map(XB, y, w), map(XB, y, -w)]; }; for (let i = 0; i < top * 4; i++) { const [a, b] = O(i / 4), [d, e] = O((i + 1) / 4); s.quad(a, b, e, d, c); } mesh(s.geo(), M.chas, null, g); }
  const B = map(XB, 1.45, 0).x, T = (d, y, z) => map(d, y, z).toArray();
  for (let i = 0; i < 9; i++) cbox(.03, .03, 1.5 * N.z, M.graph, [B - .012, map(0, 1.05 + i * .075, 0).y, 0], g, [0, 0, -.5]); cbox(.02, .78 * N.y, 1.66 * N.z, M.dark, [B - .002, map(0, 1.35, 0).y, 0], g);
  // flanks around the wheel arch, with a rolled lip and an inner liner
  const R = C.arch, zAt = y => map(0, 0, row(sAt((y - N.y0) / N.y + .42))[3]).z, x0 = map(XB, 0, 0).x + .004, x1 = map(row(2)[2], 0, 0).x - .004, y0 = N.y0 + .004, y1 = N.y0 + (.962 - .42) * N.y, th0 = Math.asin(clamp((y0 - ay) / R, -1, 1));
  for (const s of SIDES) {
    const n = 44, k = 5, pos = [], nn = [], uv = [], ix = [], out = []; const cor = [Math.atan2(y1 - ay, x1 - ax), Math.atan2(y1 - ay, x0 - ax)], ts = [...Array(n + 1)].map((_, i) => lerp(th0, PI - th0, i / n)); for (const c of cor) { let b = 0; ts.forEach((t, i) => { if (Math.abs(t - c) < Math.abs(ts[b] - c)) b = i; }); ts[b] = c; }
    ts.forEach(t => { const c = Math.cos(t), q = Math.sin(t), lim = Math.min(c > 1e-4 ? (x1 - ax) / c : c < -1e-4 ? (x0 - ax) / c : 9, q > 1e-4 ? (y1 - ay) / q : 9, q < -1e-4 ? (y0 - ay) / q : 9); for (let j = 0; j <= k; j++) { const r = lerp(R, Math.max(R, lim), j / k), x = ax + c * r, y = Math.max(y0, ay + q * r), dz = (zAt(y + .01) - zAt(y - .01)) / .02; pos.push(x, y, s * zAt(y)); const v = new V3(0, -dz, 1).normalize(); nn.push(0, v.y, s * v.z); uv.push(x, y); if (j === k) out.push(new V3(x, y, s * zAt(y))); } });
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = i * (k + 1) + j, b = a + k + 1; s > 0 ? ix.push(a, a + 1, b, b, a + 1, b + 1) : ix.push(a, b, a + 1, b, b + 1, a + 1); }
    const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3)); G.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); G.setIndex(ix); mesh(G, M.body, null, g);
    { const e = solid(), c = new V3(ax, ay, s * .9); for (let i = 0; i < out.length - 1; i++) { const d = new V3(0, 0, -s * .03); e.quad(out[i], out[i + 1], out[i + 1].clone().add(d), out[i].clone().add(d), c); } mesh(e.geo(), M.body, null, g); }
    // the lip: a swept profile that stands proud of the flank and rolls back into the arch
    const prof = [[-.012, .92], [-.012, 1.225], [.004, 1.235], [.03, 1.225], [.052, 1.19], [.058, 1.1]].map(q => [R + q[0], q[1] * (C.half + .02) / 1.22]), e = solid(), m = 40, pt = (i, j) => { const t = lerp(th0 - .06, PI - th0 + .06, i / m); return new V3(ax + Math.cos(t) * prof[j][0], ay + Math.sin(t) * prof[j][0], s * prof[j][1]); };
    for (let i = 0; i < m; i++) for (let j = 0; j < prof.length - 1; j++) { const t = (i + .5) / m * PI, rm = j ? R + .02 : R + .3; e.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), new V3(ax + Math.cos(t) * rm, ay + Math.sin(t) * rm, s * (j ? 1.12 : 1.05))); } mesh(e.geo(), M.soot, null, g);
    const li = new THREE.CylinderGeometry(R + .005, R + .005, .5, 36, 1, true, H - .1, PI + .2); li.scale(-1, 1, 1); mesh(li, M.soot, [ax, ay, s * .86], g, [H, 0, 0]).geometry.computeVertexNormals(); cbox(R * 2 + .06, R + .05, .03, M.soot, [ax, ay + R / 2, s * .6], g);
  }
  // colour: white flanks and roof, one signal-red belt, black glass band, light line between them
  panel(box4(1.0, 3.0, .424, .444), M.graph, .024, .05, 40, 1);
  both(q => { const f = (a0, a1, y0, y1, m, o, l, u, v) => panel([[q(a0), y0], [q(a1), y0], [q(a1), y1], [q(a0), y1]], m, o, l, u, v);
    f(.012, .5, .972, 1.066, M.belt, .004); f(.51, 1.0, .972, 1.066, M.belt, .004, .022, 10); panel([[q(.012), 1.076], [q(.56), 1.076], [q(.87), 1.66], [q(.012), 1.66]], M.body, 0, .025, 10, 12); panel([[q(.57), 1.076], [q(.98), 1.076], [q(.98), 1.118], [q(.57), 1.118]], M.body, 0, .02, 8, 2);
    f(1.0, 1.6, .425, .648, M.soot, .006, .03, 16, 5);
    // headlamps: three projectors at each end of one dark mask, with the turn signal under them
    for (let i = 0; i < 3; i++) { const a = q(1.27 + i * .115), p = at(a, .808, .009), n = at(a, .808, .03).sub(p).normalize(), r = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n)), e = [r.x, r.y, r.z]; mesh(new THREE.CylinderGeometry(.037, .04, .014, 24), M.chrome, p.toArray(), g, e); mesh(new THREE.CylinderGeometry(.028, .028, .018, 20), M.lamp, p.toArray(), g, e); }
    panel([[q(1.16), .757], [q(1.56), .757], [q(1.56), .764], [q(1.155), .764]], M.mark, .011, .008, 14, 1);
    // cooling louvres and a flush service door behind the glass
    for (let i = 0; i < 7; i++) f(.1, .4, 1.18 + i * .055, 1.21 + i * .055, M.dark, .004, .02, 3, 1);
    f(.045, .47, 1.125, 1.128, M.dark, .002, 0, 4, 1); f(.045, .47, 1.6, 1.603, M.dark, .002, 0, 4, 1); f(.045, .05, 1.125, 1.603, M.dark, .002, 0, 1, 6); f(.465, .47, 1.125, 1.603, M.dark, .002, 0, 1, 6); f(.42, .445, 1.3, 1.42, M.dark, .004, .015, 1, 2);
  });
  panel(box4(1.012, 2.988, .972, 1.066), M.belt, .004, .022, 50); panel(box4(1.02, 2.98, .66, .962), M.body, 0, .025, 50, 8); panel([[1.14, .742], [2.86, .742], [2.92, .872], [1.08, .872]], M.glass, .007, .016, 60, 5); panel(box4(1.93, 2.07, .765, .85), M.dark, .016, .012, 6, 2); panel([[1.72, .755], [1.88, .755], [1.88, .761], [1.72, .761]], M.lamp, .012, .008, 6, 1); panel([[2.12, .755], [2.28, .755], [2.28, .761], [2.12, .761]], M.lamp, .012, .008, 6, 1);
  panel(box4(.99, 3.01, 1.0795, 1.113), M.dark, -.002, .01, 50, 1); panel(box4(1.01, 2.99, 1.09, 1.102), M.lamp, .006, .012, 60, 1);
  panel([[.6, 1.124], [3.4, 1.124], [3.115, 1.655], [.885, 1.655]], M.glass, .002, .025, 72, 12);
  panel(box4(.012, 3.988, 1.672, 1.9), M.body, 0, .025, 80, 18); panel(box4(.8, 3.2, 1.664, 1.671), M.dark, .004, .01, 50, 1);
  // bumper: intake with slats, tow eyes, sensor strip, underrun bar
  panel(box4(1.61, 2.39, .425, .648), M.soot, .0, .03, 20, 5); for (let i = 0; i < 4; i++) panel(box4(1.66, 2.34, .468 + i * .042, .484 + i * .042), M.graph, .014, .03, 16, 1); both(q => { const p = at(q(1.42), .53, .012), t = at(q(1.42), .53, .05).sub(p); const r = Math.atan2(-t.z, t.x); mesh(new THREE.TorusGeometry(.03, .009, 8, 20), M.steel, p.toArray(), g, [0, r + H, 0]); panel([[q(1.12), .5], [q(1.3), .5], [q(1.3), .56], [q(1.12), .56]], M.glass, .012, .02, 6, 2); });
  cbox(.07, .09, 1.75, M.chas, [map(.86, 0, 0).x, N.y0 + .02, 0], g);
  // plate blank, and two cameras behind the glass
  { const p = at(2, .6, .02); cbox(.012, .1, .32, M.shell, p.toArray(), g); } for (const a of [1.86, 2, 2.14]) { const p = at(a, 1.53, .004), n = at(a, 1.53, .03).sub(p).normalize(), e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), n)); mesh(new THREE.CylinderGeometry(.026, .03, .012, 22), M.graph, p.toArray(), g, [e.x, e.y, e.z]); mesh(new THREE.CylinderGeometry(a === 2 ? .012 : .017, .017, .016, 18), M.eye, p.toArray(), g, [e.x, e.y, e.z]); }
  // spinning lidars on the roof corners, a long-range one in a low fairing, wing cameras where mirrors would be
  const lidar = (p, k) => { const [x, y, z] = p, o = new THREE.Group(); o.position.set(x, y, z); g.add(o); turn([[.085, -.06], [.1, 0], [.092, .012], [.078, .02]], M.graph, null, o, 'y', 30); turn([[.078, .02], [.08, .03], [.08, .085], [.078, .095]], M.glass, null, o, 'y', 30); turn([[.0802, .05], [.0806, .056]], M.eye, null, o, 'y', 30); turn([[.086, .092], [.088, .1], [.082, .114], [.05, .122], [0, .124]], M.graph, null, o, 'y', 30); for (let i = 0; i < 16; i++) { const a = i / 16 * 2 * PI; cbox(.012, .012, .004, M.graph, [Math.cos(a) * .088, .104, Math.sin(a) * .088], o, [0, -a, 0]); } o.scale.setScalar(k); };
  for (const s of SIDES) { const p = T(.62, 1.86, s * .8); lidar(p, N.y); const c = map(.36, 1.6, s * 1.15); cbox(.13, .035, .2, M.graph, [c.x, c.y, c.z - s * .02], g, [0, 0, 0], .01); loft([[-.1, hexa(.07, .05, 0, .012, .02)], [.04, hexa(.1, .075, 0, .015, .03)], [.075, hexa(.085, .06, 0, .015, .025)]], M.graph, g, [c.x, c.y, c.z + s * .1]); rod(.026, .012, M.glass, [c.x + .078, c.y, c.z + s * .1], g, 'x', 18); rod(.012, .014, M.eye, [c.x + .079, c.y, c.z + s * .1], g, 'x', 14); cbox(.05, .016, .004, M.mark, [c.x, c.y, c.z + s * .14], g); }
  { const f = T(.36, 1.885, 0); loft([[-.2, hexa(.05, 1.0, .01, .012, .01)], [.06, hexa(.13, 1.12, .03, .02, .01)], [.13, hexa(.11, 1.1, .025, .02, .01)]], M.graph, g, f); for (const z of [-.42, -.2, .2, .42]) { rod(.03, .02, M.glass, [f[0] + .13, f[1] + .035, z], g, 'x', 20); rod(.013, .024, M.eye, [f[0] + .13, f[1] + .035, z], g, 'x', 12); } cbox(.02, .06, .2, M.glass, [f[0] + .132, f[1] + .035, 0], g); }
  // grab rails and two aerials
  for (const s of SIDES) { const z = s * 1.165 * N.z, x = map(-.5, 0, 0).x, a = map(0, 1.15, 0).y, b = map(0, 1.58, 0).y; pipe([[x, a, z - s * .05], [x, a + .01, z + s * .035], [x, a + .06, z + s * .045], [x, b - .06, z + s * .02], [x, b - .01, z + s * .005], [x, b, z - s * .08]], .012, M.steel, g, 30, 8); const p = T(-.42, 1.87, s * .45); rod(.022, .03, M.dark, p, g); rod(.004, .3, M.dark, [p[0], p[1] + .15, p[2]], g, 'y', 6); }
  return map;
}

// ---------- chassis, axles, batteries, deck ----------
function chassis(g, C, T) {
  const [rz, r0, r1, xb, xf] = C.rail, k = C.k, J = C.jack, rh = r1 - r0, wy = C.wr, deck = T.deckY, [d0, d1] = T.deck, [px, py] = [T.base[0], C.ped[0]];
  // ladder frame: pressed C-rails, riveted cross-members
  for (const s of SIDES) {
    { const L = xf - xb, x = (xb + xf) / 2, y = (r0 + r1) / 2; cbox(L, rh, .012, M.chas, [x, y, s * (rz + .039)], g, null, .003); for (const e of [r0 + .006, r1 - .006]) cbox(L, .012, .09, M.chas, [x, e, s * rz], g, null, .003); }
    for (let x = xb + .15; x < xf - .1; x += .3) for (const y of [r0 + .04, r1 - .04]) bolt([x, y, s * (rz + .046)], 'z', .009, g);
    for (const x of T.jackX) cbox(.5, rh + .03, .014, M.chas, [x, (r0 + r1) / 2, s * (rz + .055)], g);
    pipe([[xb + .3, r0 + .07, s * (rz + .075)], [0, r0 + .06, s * (rz + .08)], [xf - .6, r0 + .07, s * (rz + .075)]], .012, M.hose, g, 40, 6); pipe([[xb + .3, r0 + .11, s * (rz + .07)], [xf - .6, r0 + .11, s * (rz + .07)]], .008, M.steel, g, 30, 6);
  }
  for (let x = xb + .25; x < xf - .2; x += .62) { cbox(.07, rh * .72, rz * 2 - .08, M.chas, [x, (r0 + r1) / 2, 0], g); }
  // orange high-voltage run down the middle, clipped to the cross-members
  for (const z of [-.05, .05]) pipe([[xf - .5, r1 - .05, z], [1.2, r0 + .05, z * 1.6], [-.5, r0 + .04, z * 1.6], [C.rear.at(-1), r0 + .06, z]], .019, M.hv, g, 50, 8);
  // axles: each has its own motor and gearbox, air springs, dampers and arms
  for (const [i, x] of [C.axle[0], ...C.rear].entries()) {
    const w = i ? C.wb : C.wf, zi = C.hz - w / 2 - .03; turn([[.055, -zi], [.06, -.34], [.09, -.28], [.15, -.12], [.165, 0], [.15, .12], [.09, .28], [.06, .34], [.055, zi]].map(q => [q[0] * k ** .5, q[1]]), M.chas, [x, wy, 0], g, 'z', 22); rod(.13 * k ** .5, .34, M.pack, [x + .2, wy + .03, .02], g, 'z', 24); for (let j = 0; j < 7; j++) rod(.138 * k ** .5, .012, M.pack, [x + .2, wy + .03, -.12 + j * .045], g, 'z', 24); pipe([[x + .2, wy + .16, .1], [x + .16, wy + .26, .06], [x + .1, r0 + .06, .05]], .017, M.hv, g, 12, 7); bolt([x, wy + .165 * k ** .5, 0], 'y', .014, g);
    for (const s of SIDES) {
      const z = s * (rz + .16); turn([[.08, 0], [.095, .02], [.075, .045], [.095, .07], [.075, .095], [.09, .12], [.08, .15]].map(q => [q[0], q[1] * (r0 - wy + .02) / .15]), M.hose, [x - .15, wy + .06, z], g, 'y', 20); cbox(.2, .02, .17, M.chas, [x - .15, wy + .06 + (r0 - wy + .02), z], g); cbox(.62, .05, .07, M.chas, [x + .02, wy - .02, z], g, [0, 0, -.06]); link(x + .3, wy - .04, .05, x + .34, r0 + .06, .05, .05, M.chas, g, s * (rz + .09)); rod(.028, .2, M.dark, [x + .13, wy + .17, z + s * .06], g, 'y', 14); rod(.014, .32, M.steel, [x + .13, wy + .18, z + s * .06], g, 'y', 10);
      rod(.085, .12, M.chas, [x - .02, wy + .1, s * (zi - .16)], g, 'z', 20); rod(.17 * k ** .5, .03, M.steel, [x, wy, s * (zi + .01)], g, 'z', 28); cbox(.1, .13, .09, M.red, [x + .15, wy + .06, s * (zi + .01)], g);
    } pipe([[x - .24, wy - .02, -zi + .05], [x - .24, wy - .02, zi - .05]], .017, M.steel, g, 6, 8);
  }
  // battery packs: ribbed cases on hangers, lid bolts, orange service plug and leads
  const [pw, ph, pd, pyc, pz] = C.pack; C.packs.forEach((x, i) => SIDES.forEach(s => {
    const cut = C === SIZES.car && s > 0 && i === 1, h = cut ? .28 : ph, y = cut ? pyc - ph / 2 + h / 2 : pyc, zo = s * (pz + pd / 2); cbox(pw, h - .05, pd, M.pack, [x, y - .02, s * pz], g, null, .03); cbox(pw + .02, .05, pd + .02, M.chas, [x, y + h / 2 - .03, s * pz], g, null, .012);
    const n = 15; for (let j = 0; j < n; j++) { const fx = x - pw / 2 + .1 + j * (pw - .2) / (n - 1); if (Math.abs(fx - x) < .1 && !cut) continue; cbox(.014, h - .13, .035, M.pack, [fx, y - .025, zo + s * .012], g, null, .004); }
    for (let j = 0; j < 7; j++) bolt([x - pw / 2 + .06 + j * (pw - .12) / 6, y + h / 2 - .03, zo + s * .012], 'z', .008, g); for (const e of SIDES) { cbox(.05, h + .02, .05, M.chas, [x + e * (pw / 2 - .015), y - .01, zo - s * .015], g); cbox(.05, .05, pd * .9, M.chas, [x + e * pw * .3, y - h / 2 + .0, s * pz], g); }
    if (!cut) { cbox(.15, .2, .03, M.dark, [x, y + .02, zo + s * .012], g); rod(.042, .04, M.hv, [x, y + .055, zo + s * .035], g, 'z', 20); cbox(.09, .022, .024, M.hv, [x, y + .055, zo + s * .06], g); sign('hv', .1, .1, [x, y - .16, zo + s * .006], [0, s > 0 ? 0 : PI, 0], g); }
    if (i < C.packs.length - 1) { const nx = C.packs[i + 1] + pw / 2, a = x - pw / 2, yy = pyc + (cut ? -.12 : .06); for (const o of [0, .05]) pipe([[a + .05, yy - o, s * (pz + .12)], [(a + nx) / 2, yy - o - .03, s * (pz + .14)], [nx - .05, yy - o, s * (pz + .12)]], .016, M.hv, g, 10, 7); }
  }));
  // side guard rail under the packs, and mudguards with flaps over the back wheels
  for (const s of SIDES) { const a = C.packs.at(-1) - pw / 2, b = C.packs[0] + pw / 2, z = s * (C.half - .035); cbox(b - a, .05, .03, M.chas, [(a + b) / 2, pyc - ph / 2 - .035, z], g); cbox(b - a + .02, .035, .012, M.belt, [(a + b) / 2, pyc + ph / 2 + .022, s * (C.half - .012)], g); for (let x = a + .3; x < b; x += .75) cbox(.05, .024, .014, M.mark, [x, pyc - ph / 2 - .035, z + s * .017], g);
    const back = C.rear.at(-1) - C.wr - .07; for (const x of [back, C.axle[0] - C.arch - .02]) { cbox(.012, C.wr * 1.05, C.wb, M.hose, [x, C.wr * .82, s * C.hz], g); cbox(.03, .04, C.wb, M.steel, [x, C.wr * 1.32, s * C.hz], g); } }
  // equipment behind the pod: hydraulic tank and valve block on the left, pump and cooler on the right
  const ex = px, ez = C.half - .3, ey = pyc + ph / 2 + .03; {
    const w = .8 * k ** .5, top = py + .32 * k ** .5, mid = (ey + top) / 2, hh = top - ey; cbox(w, hh, .46, M.graph, [ex, mid, -ez], g, null, .05); for (const x of [-.28, .28]) cbox(.03, hh + .02, .47, M.steel, [ex + x * k ** .5, mid, -ez], g, null, .006); rod(.045, .05, M.dark, [ex + .2, top + .02, -ez], g, 'y', 20); rod(.014, .14, M.brass, [ex - .1, mid, -ez - .236], g, 'y', 12); cbox(.05, .2, .012, M.steel, [ex - .1, mid, -ez - .23], g); sign('hot', .16, .08, [ex + .05, mid + .04, -ez - .2315], [0, PI, 0], g);
    cbox(w, hh, .46, M.shell, [ex, mid, ez], g, null, .05); for (let i = 0; i < 9; i++) cbox(w - .16, .012, .02, M.dark, [ex, ey + .07 + i * (hh - .13) / 8, ez + .231], g); cbox(w + .02, .02, .48, M.tread, [ex, top + .008, ez], g, null, .004); for (const x of [-.2, .2]) cbox(.06, .05, .02, M.steel, [ex + x, top - .02, ez + .236], g); for (const s of SIDES) { rod(.125, .012, M.dark, [ex + s * (w / 2 + .003), mid + .01, ez], g, 'x', 30); for (const q of [.035, .07, .105, .13]) mesh(new THREE.TorusGeometry(q, .004, 5, 28), M.steel, [ex + s * (w / 2 + .011), mid + .01, ez], g, [0, H, 0]); for (let i = 0; i < 3; i++) box(.006, .26, .008, M.steel, [ex + s * (w / 2 + .012), mid + .01, ez], g, [i * PI / 3, 0, 0]); }
    for (let i = 0; i < 6; i++) { cbox(.06, .13, .12, M.steel, [px - .38 * k - .0, py + .1, -.27 + i * .07 - .02 * i], g); } }
  // crane pedestal and slewing ring: bolted outer race, cut gear teeth, worm drive
  const [p0, p1] = C.ped, rr = .42 * k ** .8, q = (x, z, c) => [[z, -x + c], [z, x - c], [z - c, x], [-z + c, x], [-z, x - c], [-z, -x + c], [-z + c, -x], [z - c, -x]]; { const o = new THREE.Group(); o.position.set(px, p0, 0); o.rotation.z = H; loft([[-.02, q(.62 * k ** .6, .5 * k ** .6, .06)], [.1, q(.6 * k ** .6, .48 * k ** .6, .06)], [p1 - p0 - .03, q(rr * 1.02, rr * 1.02, rr * .42)], [p1 - p0, q(rr * 1.02, rr * 1.02, rr * .42)]], M.graph, o); g.add(o); }
  for (const s of SIDES) for (const e of SIDES) { const o = cbox(.02, (p1 - p0) * .8, .3, M.graph, [px + e * .3, p0 + (p1 - p0) * .4, s * rr * 1.12], g, [s * .35, 0, 0]); bolt([px + e * .42 * k ** .6, p0 + .012, s * .53 * k ** .6], 'y', .018, g); }
  rod(rr, .035, M.steel, [px, p1 + .017, 0], g, 'y', 48); { const n = 64, sh = new THREE.Shape(), r1 = rr * .93, r2 = rr * .985; for (let i = 0; i < n; i++) for (const [a, r] of [[-.24, r1], [-.12, r2], [.12, r2], [.24, r1]]) { const w = (i + a * 2) / n * 2 * PI; i || a !== -.24 ? sh.lineTo(Math.cos(w) * r, Math.sin(w) * r) : sh.moveTo(Math.cos(w) * r, Math.sin(w) * r); } const e = new THREE.ExtrudeGeometry(sh, { depth: .045, bevelEnabled: false }); mesh(e, M.steel, [px, p1 + .08, 0], g, [H, 0, 0]); }
  for (let i = 0; i < 28; i++) { const a = i / 28 * 2 * PI; bolt([px + Math.cos(a) * rr * .965, p1 + .04, Math.sin(a) * rr * .965], 'y', .011, g); }
  for (const s of SIDES) { rod(.07, .34, M.dark, [px + .1, p1 + .055, s * (rr + .07)], g, 'x', 22); rod(.085, .06, M.steel, [px + .02, p1 + .055, s * (rr + .07)], g, 'x', 22); for (let i = 0; i < 6; i++) rod(.077, .01, M.graph, [px + .12 + i * .024, p1 + .055, s * (rr + .07)], g, 'x', 22); pipe([[px + .27, p1 + .055, s * (rr + .07)], [px + .36, p1 + .02, s * (rr + .02)], [px + .4, p0 + .1, s * .3]], .015, M.hv, g, 12, 7); }
  // outrigger sleeves: one box each way, side by side, welded through the frame
  for (const x of T.jackX) for (const s of SIDES) { const L = 1.74, w = J.w + .035, h = J.h + .035; for (const [a, b, y, z] of [[.016, h, 0, w / 2 - .008], [.016, h, 0, -w / 2 + .008]]) cbox(a, b, L, M.chas, [x + s * J.o + z, J.y, 0], g, null, .003); for (const e of SIDES) { cbox(w, .016, L, M.chas, [x + s * J.o, J.y + e * (h / 2 - .008), 0], g, null, .003); cbox(w + .03, h + .03, .035, M.steel, [x + s * J.o, J.y, e * (L / 2 - .018)], g, null, .006); } }
  // deck: tread plate between steel wheel lanes, a sunk drip pan, side rails with tie-down slots and lights
  const L = d1 - d0, dx = (d0 + d1) / 2, [lz, lw] = C.lane, hw = C.half, th = C === SIZES.big ? .03 : .045; cbox(L, th, hw * 2 - .08, M.tread, [dx, deck - th / 2 - .004, 0], g, null, .006);
  for (const s of SIDES) {
    cbox(L - .12, .014, lw, M.steel, [dx, deck - .006, s * lz], g, null, .004); for (const e of SIDES) cbox(L - .1, .02, .018, M.graph, [dx, deck - .001, s * lz + e * (lw / 2 + .008)], g); for (let x = d0 + .2; x < d1 - .1; x += .14) cbox(.03, .006, lw - .06, M.graph, [x, deck + .003, s * lz], g, null, .002);
    cbox(L + .02, .115, .04, M.belt, [dx, deck - .035, s * (hw - .018)], g, null, .01); cbox(L + .02, .016, .07, M.steel, [dx, deck + .024, s * (hw - .03)], g, null, .005); for (let x = d0 + .35; x < d1 - .2; x += .62) { cbox(.13, .045, .012, M.dark, [x, deck - .03, s * (hw + .001)], g, null, .003); cbox(.05, .02, .012, M.mark, [x + .31, deck - .06, s * (hw + .002)], g, null, .004); } sign('tape', L * .92, .03, [dx, deck + .004, s * (hw + .0035)], [0, s > 0 ? 0 : PI, 0], g);
    for (let x = d0 + .3; x < d1; x += .55) cbox(.05, .07, hw - rz - .05, M.chas, [x, deck - th - .035 + (th < .04 ? .005 : 0), s * (hw + rz) / 2], g); sign('tie', .12, .06, [d0 + .28, deck - .03, s * (hw + .0035)], [0, s > 0 ? 0 : PI, 0], g);
  }
  { const [mx, ml, mw] = C.pan; cbox(ml, .006, mw, M.dark, [mx, deck - .001, 0], g, null, .002); for (const s of SIDES) { cbox(ml + .04, .035, .02, M.steel, [mx, deck + .012, s * mw / 2], g, null, .006); cbox(.02, .035, mw, M.steel, [mx + s * ml / 2, deck + .012, 0], g, null, .006); } rod(.05, .008, M.steel, [mx - ml / 2 + .12, deck + .004, 0], g, 'y', 20); for (let i = 0; i < 5; i++) cbox(.07, .004, .006, M.dark, [mx - ml / 2 + .12, deck + .0095, -.024 + i * .012], g); }
  // low front board, so nothing on the deck can slide into the crane
  { const bx = d1 + .02, bh = C === SIZES.big ? .26 : .3; for (const s of SIDES) { cbox(.05, bh + .1, .06, M.graph, [bx, deck + bh / 2 - .04, s * (hw - .1)], g); cbox(.05, bh + .1, .05, M.graph, [bx, deck + bh / 2 - .04, s * .3], g); } cbox(.055, .05, hw * 2 - .14, M.red, [bx, deck + bh, 0], g); for (let i = 0; i < 4; i++) cbox(.02, .02, hw * 2 - .2, M.graph, [bx, deck + .045 + i * (bh - .06) / 4, 0], g); }
  // tail: lights, reflective chevrons, underrun bar
  const xt = C.tail; if (C === SIZES.big) { const l = d0 - xt, a = Math.atan2(.055, l); cbox(l + .02, .02, hw * 2 - .06, M.tread, [(d0 + xt) / 2, deck - .04, 0], g, [0, 0, a], .004); for (const s of SIDES) cbox(l, .12, .03, M.belt, [(d0 + xt) / 2, deck - .085, s * (hw - .02)], g, [0, 0, a], .008); }
  const ty = C === SIZES.big ? deck - .15 : deck - .1; cbox(.05, .16, hw * 2 - .02, M.chas, [xt, ty, 0], g); sign('chev', hw * 1.16, .13, [xt - .027, ty, 0], [0, -H, 0], g); for (const s of SIDES) { const z = s * (hw - .22); cbox(.05, .13, .38, M.dark, [xt - .02, ty, z], g, null, .015); [[.115, M.tail, .1], [0, M.tail, .1], [-.115, M.mark, .1]].forEach(([o, m, w]) => cbox(.014, .085, w, m, [xt - .046, ty, z + s * o], g, null, .004)); cbox(.012, .02, .3, M.lamp, [xt - .046, ty - .056, z], g, null, .003);
    cbox(.04, r0 - .42, .05, M.chas, [xt + .03, (r0 + .47) / 2, s * .55], g); } cbox(.07, .1, 1.56, M.chas, [xt + .02, .5, 0], g); sign('tape', 1.5, .05, [xt - .016, .5, 0], [0, -H, 0], g); cbox(.012, .11, .34, M.shell, [xt - .02, .62, 0], g);
  sign('crush', .15, .15, [px + .29 * k ** .5, py + .12, -hw + .068], [0, PI, 0], g);
}

// ---------- the crane: column, main boom, knuckle linkage, telescope, rotator, line head ----------
function crane(g, C, T, P) {
  const k = C.k, L1 = T.L1, w0 = C.sh(0) * .82 / 2, dz = w0 + .011, slew = P.slew = new THREE.Group(), still = new THREE.Group(); slew.position.set(T.base[0], T.base[1], 0); g.add(slew); slew.add(still);
  const yb = C.ped[1] - T.base[1] + .08, rr = .42 * k ** .8, oct = (x, z, c) => [[z, -x + c], [z, x - c], [z - c, x], [-z + c, x], [-z, x - c], [-z, -x + c], [-z + c, -x], [z - c, -x]];
  // column: bolted flange, forged neck, two ears that carry the boom pin
  rod(rr * .9, .04, M.red, [0, yb + .02, 0], still, 'y', 44); for (let i = 0; i < 20; i++) { const a = i / 20 * 2 * PI; bolt([Math.cos(a) * rr * .82, yb + .045, Math.sin(a) * rr * .82], 'y', .012, still); }
  { const o = new THREE.Group(); o.rotation.z = H; o.position.y = yb + .03; const hN = -yb - .2 * k; loft([[0, oct(rr * .72, rr * .72, rr * .3)], [hN * .3, oct(.27 * k, .25 * k, .08)], [hN * .75, oct(.24 * k, .22 * k, .06)], [hN, oct(.24 * k, .2 * k, .06)]], M.red, o); still.add(o); }
  for (const s of SIDES) { const z = s * (dz + .055 * k); link(-.02, yb + .16, .2 * k, 0, 0, .15 * k, .05 * k, M.red, still, z, .012); link(.02, yb + .2, .1 * k, 0, -.02, .09 * k, .03, M.red, still, z + s * .035 * k, .008); turn([[.135 * k, 0], [.135 * k, .02], [.12 * k, .03], [.08 * k, .032]], M.steel, [0, 0, z + s * .025 * k], still, s > 0 ? 'z' : 'Z', 30); link(C.lift[0][0], C.lift[0][1], .085 * k, 0, C.lift[0][1] - .02, .16 * k, .035 * k, M.red, still, s * .1 * k); }
  pin(0, 0, .062 * k, (dz + .1 * k) * 2, still); { const e = new THREE.Group(); pin(C.lift[0][0], C.lift[0][1], .042 * k, .27 * k, e); still.add(e); }
  // valve block and hose fittings on the back of the column
  cbox(.12, .22 * k, .3 * k, M.steel, [-.29 * k, yb + .24 * k, 0], still, null, .01); for (let i = 0; i < 4; i++) for (const s of SIDES) { rod(.017, .05, M.brass, [-.29 * k, yb + .15 * k + i * .055, s * .17 * k], still, 'z', 8); } cbox(.14, .1, .16, M.dark, [-.3 * k, yb + .41 * k, 0], still, null, .01); sign('crush', .13, .13, [.02, yb + .16, dz + .055 * k + .045 * k], null, still); sign('crush', .13, .13, [.02, yb + .16, -dz - .055 * k - .045 * k], [0, PI, 0], still); weld(still);

  // main boom: folded and welded plate, doublers at the root, fork at the knuckle
  const b1 = P.b1 = new THREE.Group(), zb = w0 + .046 * k; slew.add(b1); const W = w0 * 2 + .012, he = .15 * k, S1 = [[-.13 * k, .22, 0], [.08 * k, .29, 0], [.4 * k, .36, 0], [.78 * k, .41, 0], [L1 * .62, .36, .005], [L1 - .24 * k, .29, 0]]; loft(S1.map(([x, h, y]) => [x, hexa(h * k, W, y * k, .014, .075 * k)]), M.red, b1);
  const topAt = x => { for (let i = 0; i < S1.length - 1; i++) if (x <= S1[i + 1][0]) return lerp(S1[i][1], S1[i + 1][1], (x - S1[i][0]) / (S1[i + 1][0] - S1[i][0])) * k / 2; return he; };
  for (const s of SIDES) {
    const z = s * (W / 2 + .006); link(0, 0, .13 * k, .62 * k, -.01, .09 * k, .014, M.red, b1, z, .004); link(L1 - .62 * k, 0, .1 * k, L1, 0, .15 * k, .032 * k, M.red, b1, s * (dz + .016 * k), .008); turn([[.12 * k, 0], [.12 * k, .016], [.1 * k, .024], [.07 * k, .025]], M.steel, [L1, 0, s * (dz + .032 * k)], b1, s > 0 ? 'z' : 'Z', 30);
    pipe(S1.map(([x, h]) => [x, h * k / 2 - .012, s * (W / 2 + .002)]), .006, M.red, b1, 30, 5); for (const x of [.8 * k]) cbox(.014, topAt(x) * 1.15, .012, M.red, [x, .02, s * (W / 2 + .004)], b1, null, .003);
    link(C.lift[1][0], C.lift[1][1], .075 * k, C.lift[1][0], -.1 * k, .15 * k, .024 * k, M.red, b1, s * .072 * k); link(L1 - .34 * k, .19 * k, .05 * k, L1 - .34 * k, .06 * k, .1 * k, .02 * k, M.red, b1, s * .075 * k); link(C.k * .62, .27 * k, .05 * k, C.k * .62, .1 * k, .13 * k, .018 * k, M.red, b1, s * .06 * k);
    // white flash with the rating, load chart by the root
    const mid = L1 * .52, l = L1 * .24; slab(curve([[-l / 2 - .06, -.055 * k], [l / 2, -.055 * k], [l / 2 + .06, .055 * k], [-l / 2, .055 * k]]), .006, .002, M.shell, b1, [mid, .02 * k, s * (W / 2 + .004)]); sign(C.cap, .32 * k, .08 * k, [mid, .02 * k, s * (W / 2 + .0085)], [0, s > 0 ? 0 : PI, 0], b1); sign('chart', .13 * k, .13 * k, [.52 * k, .0, s * (W / 2 + .0145)], [0, s > 0 ? 0 : PI, 0], b1); sign('amber', .05, .16 * k, [L1 - .3 * k, 0, s * (dz + .0335 * k)], null, b1).rotation.y = s > 0 ? 0 : PI;
  }
  pin(C.lift[1][0], C.lift[1][1], .036 * k, .18 * k, b1); pin(L1, 0, .058 * k, (dz + .05 * k) * 2, b1); pin(L1 - .34 * k, .19 * k, .024 * k, .19 * k, b1); pin(.62 * k, .27 * k, .024 * k, .15 * k, b1);
  // hard lines along the flank, with clamps
  const zl = W / 2 + .03, xa = .36 * k, xe = L1 - .72 * k; for (let i = 0; i < 4; i++) { const y = (.02 + i * .03) * k + .045 * k; pipe([[xa, y, zl], [(xa + xe) / 2, y, zl], [xe, y, zl]], .0085, M.steel, b1, 4, 7); for (const x of [xa, xe]) rod(.0135, .035, M.brass, [x, y, zl], b1, 'x', 6); } for (const x of [xa + .15, L1 * .42, xe - .15]) cbox(.035, .125 * k, .034, M.dark, [x, .11 * k, zl - .006], b1, null, .006);
  cbox(.18, .06, zb + .115 - W / 2, M.dark, [xe + .05, -.02, -(W / 2 + zb + .115) / 2], b1, null, .008); cbox(.006, he * 1.2, W * .72, M.dark, [L1 - .24 * k + .002, .01, 0], b1);
  // work light under the boom
  P.flood = cbox(.1, .035, .2, M.lamp, [L1 * .8, -.2 * k - .05, 0], b1, [0, 0, .1]); cbox(.13, .06, .24, M.graph, [L1 * .8, -.2 * k - .018, 0], b1, [0, 0, .1]); for (let i = 0; i < 5; i++) cbox(.1, .025, .008, M.graph, [L1 * .8, -.2 * k + .02, -.08 + i * .04], b1, [0, 0, .1]); P.flood.removeFromParent(); weld(b1); b1.add(P.flood);

  // telescope: each section slides out of the one before, on nylon pads, pushed by its own cylinder along the side
  const b2 = P.b2 = new THREE.Group(); slew.add(b2); P.stages = []; const end = i => C.st - (4 - i) * C.lap, slot = i => [i % 2 ? -1 : 1, (i < 2 ? 1 : -1) * .052 * k], rb = .031 * k;
  for (let i = 0; i < 5; i++) {
    const h = C.sh(i), w = h * .82, e = end(i), st = new THREE.Group(), tip = i === 4; loft([[i ? .02 : .0, hexa(h, w, 0, .01)], [tip ? e - .14 : e, hexa(h, w, 0, .01)]], i ? M.shell : M.red, st);
    if (!tip) { loft([[e - .07, hexa(h + .034, w + .034, 0, .014)], [e - .01, hexa(h + .034, w + .034, 0, .014)]], M.graph, st); loft([[e - .012, hexa(h - .006, w - .006, 0, .01)], [e + .006, hexa(h - .012, w - .012, 0, .01)]], M.pad, st); for (const s of SIDES) { for (const y of [-.2, .2]) bolt([e - .04, y * h, s * (w / 2 + .02)], 'z', .009, st); bolt([e - .04, h / 2 + .02, s * w * .28], 'y', .009, st); } }
    if (i < 4) { const [s, y] = slot(i), lb = C.ext[0]; turn([[0, 0], [rb, 0], [rb, lb - .06], [rb * 1.2, lb - .055], [rb * 1.2, lb - .01], [rb * .6, lb]], M.graph, [e - .02 - lb, y, s * zb], st, 'x', 16); cbox(.05, rb * 2.5, zb - w / 2 + rb, M.steel, [e - .04, y, s * (w / 2 + zb + rb) / 2], st, null, .005); }
    if (i) { const [s, y] = slot(i - 1), x = tip ? e - .2 : e - .04; rod(rb * .55, C.ext[1], M.chrome, [x - C.ext[1] / 2, y, s * zb], st, 'x', 14); cbox(.045, rb * 1.9, zb - w / 2 + rb * .8, M.steel, [x, y, s * (w / 2 + zb + rb * .8) / 2], st, null, .005); rod(rb * .75, .03, M.steel, [x + .035, y, s * zb], st, 'x', 6); }
    // roller that carries the head's supply line
    const yr = C.sh(0) / 2 + .045 * k; if (i) { const x = tip ? e - .22 : e - .04; for (const z of SIDES) cbox(.03, yr - h / 2 + .02, .008, M.steel, [x, (yr + h / 2) / 2, z * .035], st, null, .002); rod(.016, .06, M.pad, [x, yr - .016, 0], st, 'z', 12); }
    if (!i) {
      for (const s of SIDES) { link(0, 0, .135 * k, .34 * k, 0, .1 * k, .008, M.red, st, s * (w / 2 + .003), .003); link(.34 * k, .19 * k, .05 * k, .34 * k, .05 * k, .11 * k, .02 * k, M.red, st, s * .075 * k); sign('tape', C.st * .5, .035 * k, [C.st * .55, -.0, s * (w / 2 + .0015)], [0, s > 0 ? 0 : PI, 0], st); pipe([[.3, h / 2 - .01, s * (w / 2 + .001)], [e - .08, h / 2 - .01, s * (w / 2 + .001)]], .005, M.red, st, 3, 5); }
      pin(.34 * k, .19 * k, .024 * k, .19 * k, st); const x = .74 * k, y = h / 2 + .19 * k, r = .165 * k; for (const s of SIDES) { turn([[0, 0], [r, 0], [r, .006], [r * .5, .012], [0, .012]], M.graph, [x, y, s * .04 - .006], st, 'z', 32); for (let j = 0; j < 6; j++) { const a = j / 6 * 2 * PI; rod(r * .16, .016, M.dark, [x + Math.cos(a) * r * .66, y + Math.sin(a) * r * .66, s * .044], st, 'z', 14); } } for (let j = 0; j < 4; j++) mesh(new THREE.TorusGeometry(r * .86, .011, 6, 30), M.hose, [x, y, -.03 + j * .02], st); rod(r * .3, .13, M.steel, [x, y, 0], st, 'z', 18); cbox(.16, .02, .12, M.steel, [x, h / 2 + .01, 0], st); for (const s of SIDES) link(x, h / 2 + .02, .05, x, y, .035, .01, M.steel, st, s * .058, .002);
      for (let j = 0; j < 4; j++) rod(.0135, .04, M.brass, [.5 * k, h / 2 + .014 + .0, (-.045 + j * .03) * k], st, 'x', 6); cbox(.05, .03, .15 * k, M.dark, [.52 * k, h / 2 + .012, 0], st, null, .004); cbox(.09, .05, .1, M.dark, [.62 * k, 0, -zb - .075], st, null, .008); cbox(.04, .03, .1, M.steel, [.62 * k, .0, -zb - .03], st, null, .004);
    }
    if (tip) { for (const s of SIDES) link(e - .2, 0, h * .46, e, 0, .062 * k ** .5, .016, M.shell, st, s * (w / 2 - .004), .004); pin(e, 0, .026 * k ** .5, w + .05, st); cbox(.07, .05, .05, M.dark, [e - .16, -h / 2 - .02, 0], st); rod(.016, .02, M.eye, [e - .16, -h / 2 - .05, 0], st, 'y', 14); }
    weld(st); b2.add(st); P.stages.push(st);
  }

  // cylinders and the knuckle's two pairs of links
  const lift = ram(.082 * k, .047 * k, C.lift[2], C.lift[3], .055 * k, slew, 1.9), kn = [L1 - .62 * k - .26 * k, 0], ext = ram(.064 * k, .036 * k, kn[0] * .73, kn[0] * .7, .036 * k, slew), ll = .46 * k, la = new THREE.Group(), lb = new THREE.Group();
  for (const [o, z] of [[la, .054 * k], [lb, .1 * k]]) { for (const s of SIDES) link(0, 0, .045 * k, ll, 0, .042 * k, .02 * k, M.graph, o, s * z, .004); } pin(ll, 0, .023 * k, .25 * k, la); weld(la); weld(lb); slew.add(la, lb); P.links = [la, lb];
  // cable chain across the knuckle, and every flexible hose
  const N = 22, one = new THREE.Group(); for (const s of SIDES) link(-.017, 0, .021, .017, 0, .021, .008, M.dark, one, s * .034, .002); for (const y of [-.016, .016]) cbox(.018, .006, .064, M.graph, [0, y, 0], one, null, .001); const chain = many(one, N, slew), hz = hoses(12, slew);
  const c = new V3(), t = new V3(), m = new M4(), u = new V3(), t2 = new V3();

  // wrist: yoke on the boom pin, rotator with its motor, then the line head
  const wr = P.wrist = new THREE.Group(), yoke = P.yoke = new THREE.Group(); g.add(wr); wr.add(yoke); const kw = k ** .6; link(0, T.wrist, .05 * kw, 0, .3, .055 * kw, .045 * k, M.graph, yoke, 0, .006); rod(.085 * kw, .03, M.steel, [0, .275, 0], yoke, 'y', 28); turn([[.1 * kw, .13], [.13 * kw, .14], [.13 * kw, .19], [.11 * kw, .205], [.11 * kw, .245], [.085 * kw, .26]], M.graph, null, yoke, 'y', 32); for (let i = 0; i < 10; i++) { const a = i / 10 * 2 * PI; bolt([Math.cos(a) * .12 * kw, .193, Math.sin(a) * .12 * kw], 'y', .008, yoke); } rod(.045, .14, M.dark, [.17 * kw, .2, 0], yoke, 'y', 20); cbox(.12, .05, .08, M.steel, [.12 * kw, .155, 0], yoke); for (const z of [-.045, -.015, .015, .045]) rod(.012, .03, M.brass, [.09 * kw, .27, z], yoke, 'x', 6); weld(yoke);
  const hd = P.head = new THREE.Group(), fr = new THREE.Group(); wr.add(hd); hd.add(fr); const [a, b] = T.head, sl = C.slot, R = .088 * kw, zd = b - .42 * kw, dr = .082 * kw, fl = .122 * kw;
  // twin spine rails leave a slot, so the boom can come up through the head when it is folded over the deck
  for (const s of SIDES) { loft([[-a - .14 * kw, hexa(.1 * kw, .075, 0, .01, .02)], [-a * .5, hexa(.13 * kw, .085, 0, .01, .03)], [-.3, hexa(.16 * kw, .09, 0, .01, .03)], [.3, hexa(.16 * kw, .09, 0, .01, .03)], [a * .5, hexa(.13 * kw, .085, 0, .01, .03)], [a + .14 * kw, hexa(.1 * kw, .075, 0, .01, .02)]], M.shell, fr, [0, 0, s * sl]); for (const e of SIDES) { sign('chev', .5, .06, [e * a * .62, 0, s * (sl + .0445)], [0, s > 0 ? 0 : PI, 0], fr, .5); cbox(.34, .012, .035, M.lamp, [e * a * .5, -.066 * kw - .012, s * sl], fr, null, .003); cbox(.38, .02, .06, M.graph, [e * a * .5, -.062 * kw, s * sl], fr, null, .004); } pipe([[-a, .06 * kw, s * (sl - .02)], [-.3, .09 * kw, s * (sl - .02)], [.3, .09 * kw, s * (sl - .02)], [a, .06 * kw, s * (sl - .02)]], .012, M.hv, fr, 24, 7); }
  { const q = z => hexa(.15 * kw, z, .02, .02, .03), o = new THREE.Group(); loft([[-.26 * kw, q(sl * 2 - .06)], [-.16 * kw, q(sl * 2 + .06)], [.16 * kw, q(sl * 2 + .06)], [.26 * kw, q(sl * 2 - .06)]], M.red, o); fr.add(o); turn([[.15 * kw, .09 * kw], [.15 * kw, .115], [.1 * kw, .128], [.0, .13]], M.steel, null, fr, 'y', 36); for (let i = 0; i < 12; i++) { const w = i / 12 * 2 * PI; bolt([Math.cos(w) * .13 * kw, .118, Math.sin(w) * .13 * kw], 'y', .009, fr); } cbox(.2, .07, .16, M.dark, [0, -.09 * kw, 0], fr); for (const x of [-.06, 0, .06]) rod(.018, .02, M.eye, [x, -.09 * kw - .042, 0], fr, 'y', 16); for (const s of SIDES) { cbox(.24, .09, .15, M.dark, [s * .33 * kw, .03, 0], fr, null, .012); for (let i = 0; i < 6; i++) cbox(.012, .022, .14, M.graph, [s * .33 * kw - .08 + i * .032, .085, 0], fr, null, .003); sign('hv', .07, .07, [s * (.33 * kw + .121), .03, 0], [0, s * H, 0], fr); } }
  // four winches: drum and gearbox between two side plates, a grooved sheave at the corner, a load pin through it
  const wd = .1; for (const sx of SIDES) {
    // the bar nearest the crane stops at the spine rails: the folded knuckle sits in that gap on the road
    const open = sx > 0, h = .085 * kw, hole = (sh, z, r) => { const o = new THREE.Path(); o.absarc(z, 0, r, 0, 2 * PI, true); sh.holes.push(o); }, zi = sl - .055;
    for (const e of SIDES) for (const s of open ? SIDES : [0]) { const [p, q] = s ? [s > 0 ? zi : -b + .02, s > 0 ? b - .02 : -zi] : [-b + .02, b - .02], cut = v => Math.abs(v) > b - .1, sh = curve([[p, cut(p) ? -h * .5 : -h], [p + .1, -h], [q - .1, -h], [q, cut(q) ? -h * .5 : -h], [q, cut(q) ? h * .5 : h], [q - .1, h], [p + .1, h], [p, cut(p) ? h * .5 : h]]); if (!s) hole(sh, 0, h * .55); for (const w of s ? [s] : SIDES) hole(sh, w * (zd + .2 * kw), h * .4); slab(sh, .018, .003, M.shell, fr, [sx * a + e * wd, 0, 0]).rotation.y = -H; }
    for (const z of open ? [-b + .2 * kw, -zi - .02, zi + .02, b - .2 * kw] : [-b + .2 * kw, -sl * .4, sl * .4, b - .2 * kw]) rod(.016, wd * 2, M.steel, [sx * a, -.05 * kw, z], fr, 'x', 12);
    if (open) for (const s of SIDES) cbox(wd * 2 + .02, .13 * kw, .02, M.shell, [a, 0, s * zi], fr, null, .003);
    for (const s of SIDES) {
      const x = sx * a, z = s * zd, zs = s * (b - R), inn = -sx; rod(.03, wd * 2 + .05, M.steel, [x, 0, zs], fr, 'x', 18); rod(.024, .03, M.brass, [x + sx * (wd + .035), 0, zs], fr, 'x', 6); rod(.012, .05, M.dark, [x + sx * (wd + .065), 0, zs], fr, 'x', 8); pipe([[x + sx * (wd + .08), 0, zs], [x + sx * (wd + .1), .05, zs - s * .06], [x + sx * (wd + .03), .1 * kw, zs - s * .16], [x, .1 * kw, zs - s * .28]], .006, M.dark, fr, 12, 5); cbox(.03, .03, .16 * kw, M.graph, [x, R + .035, zs], fr, null, .006); for (const e of SIDES) cbox(.02, .1, .05, M.graph, [x + e * (wd - .012), R * .6, zs], fr, null, .004);
      const gx = x + inn * (wd + .01); rod(.115 * kw, .06, M.graph, [gx + inn * .03, 0, z], fr, 'x', 26); rod(.088 * kw, .07, M.steel, [gx + inn * .09, 0, z], fr, 'x', 26); rod(.075 * kw, .2 * kw, M.dark, [gx + inn * (.12 + .1 * kw), 0, z], fr, 'x', 24); for (let i = 0; i < 7; i++) rod(.084 * kw, .009, M.dark, [gx + inn * (.145 + i * .024 * kw), 0, z], fr, 'x', 24); rod(.06 * kw, .03, M.red, [gx + inn * (.13 + .2 * kw), 0, z], fr, 'x', 20); for (let i = 0; i < 8; i++) { const w = i / 8 * 2 * PI; bolt([gx + inn * .062, Math.cos(w) * .1 * kw, z + Math.sin(w) * .1 * kw], 'x', .007, fr); } cbox(.07, .045, .05, M.hv, [gx + inn * .2, .085 * kw, z], fr); pipe([[gx + inn * .2, .1 * kw, z], [gx + inn * .26, .14 * kw, z - s * .05], [gx + inn * .22, .07 * kw, s * (sl + .01)]], .012, M.hv, fr, 12, 7); rod(.06 * kw, .04, M.steel, [x + sx * (wd + .02), 0, z], fr, 'x', 22);
      const pts = [[x, R + .013, z + s * .02], [x, R + .013, zs]]; for (let i = 1; i <= 5; i++) { const w = i / 5 * H; pts.push([x, Math.cos(w) * (R + .013), zs + s * Math.sin(w) * (R - .0)]); } pts.push([x, -.12, s * b]); pipe(pts, .0125 * kw, M.rope, fr, 30, 7); for (const e of SIDES) rod(.012, .07, M.pad, [x, -.085 * kw, s * b + e * .027 * kw], fr, 'x', 10); cbox(.012, .06, .09, M.graph, [x + .045, -.075 * kw, s * (b - .01)], fr, null, .003); cbox(.012, .06, .09, M.graph, [x - .045, -.075 * kw, s * (b - .01)], fr, null, .003);
      sign('amber', .07, .1 * kw, [x + sx * (wd + .0105), 0, s * (b - .3 * kw)], [0, sx * H, 0], fr); cbox(.02, .016, .05, M.mark, [x + sx * (wd + .02), .05, s * (sl + .0)], fr, null, .003);
    }
  } weld(fr);
  // the parts of the winches that turn
  const dg = new THREE.Group(), sg = new THREE.Group(); rod(dr, wd * 1.7, M.steel, null, dg, 'x', 26); for (const e of SIDES) { turn([[dr, -.007], [fl, -.007], [fl, .007], [dr, .007]], M.steel, [e * wd * .84, 0, 0], dg, 'x', 28); for (let i = 0; i < 5; i++) { const w = i / 5 * 2 * PI; rod(.012, .017, M.dark, [e * wd * .84, Math.cos(w) * fl * .83, Math.sin(w) * fl * .83], dg, 'x', 10); } } for (let i = 0; i < 6; i++) mesh(new THREE.TorusGeometry(dr + .008, .0125, 6, 28), M.rope, [-wd * .72 + i * wd * .288, 0, 0], dg, [0, H, 0]);
  turn([[.02, -.026], [R + .012, -.026], [R + .012, -.018], [R - .003, 0], [R + .012, .018], [R + .012, .026], [.02, .026]], M.steel, null, sg, 'x', 30); for (let i = 0; i < 5; i++) { const w = i / 5 * 2 * PI; rod(R * .2, .054, M.dark, [0, Math.cos(w) * R * .55, Math.sin(w) * R * .55], sg, 'x', 12); } const drums = many(dg, 4, hd), sheaves = many(sg, 4, hd);

  return s => {
    const q = s.ik(), on = (th, x, y, o) => v2(Math.cos(th) * x - Math.sin(th) * y, Math.sin(th) * x + Math.cos(th) * y).add(o || v2(0, 0)), B1 = (x, y) => on(q.th1, x, y), e = B1(L1, 0), B2 = (x, y) => on(q.th2, x, y, e), out = (q.L2 - C.st) / 4, Z = (v, z) => (v.z = z, v);
    slew.rotation.y = q.slew; b1.rotation.z = q.th1; b2.position.copy(e); b2.rotation.z = q.th2; P.stages.forEach((o, i) => o.position.x = out * i); lift(v2(...C.lift[0]), B1(...C.lift[1]));
    // the two links and the cylinder all meet at one pin
    const A = B1(L1 - .34 * k, .19 * k), D = B2(.34 * k, .19 * k), d = D.clone().sub(A), n = d.length(), J = A.clone().add(D).multiplyScalar(.5).addScaledVector(v2(-d.y, d.x).multiplyScalar(1 / n), Math.sqrt(Math.max(0, ll * ll - n * n / 4))); la.position.copy(A); la.rotation.z = Math.atan2(J.y - A.y, J.x - A.x); lb.position.copy(D); lb.rotation.z = Math.atan2(J.y - D.y, J.x - D.x); ext(B1(.62 * k, .27 * k), J);
    wr.position.set(...s.head.p); wr.quaternion.copy(g.quaternion).invert(); yoke.rotation.y = q.slew; hd.rotation.y = s.head.yaw;
    // hoses: column to boom, over the knuckle, along the telescope, down to the rotator
    const l = [], tip = B2(q.L2, 0), z1 = dz + .13 * k; for (let i = 0; i < 4; i++) { const y = (.065 + i * .03) * k; l.push([v2(-.29 * k, yb + .15 * k + i * .055).setZ(.19 * k), v2(-.34 * k, yb + .3 * k + i * .06).setZ(z1 + .1 * k), Z(B1(-.12 * k, y + .06 * k), z1 + .04 * k + i * .006), Z(B1(xa, y), zl), .0115 * k ** .5]);
      const f = Z(B1(xe, y), zl), h = Z(B2(.48 * k, C.sh(0) / 2 + .014), (-.045 + i * .03) * k); l.push([f, Z(B1(xe + .42 * k, y + .02 * k), z1 + .06 * k), Z(B2(-.02 * k, (.34 + i * .02) * k), z1 * .75), h, .0115 * k ** .5]); }
    const yr = C.sh(0) / 2 + .045 * k; { const f = Z(B2(.74 * k - .1, yr + .012), 0), h = Z(B2(q.L2 - .22, yr + .012), 0), d = h.clone().sub(f); l.push([f, f.clone().addScaledVector(d, .33), f.clone().addScaledVector(d, .67), h, .013]); for (const z of [-.02, 0, .02]) l.push([h.clone().setZ(z * .4), Z(B2(q.L2 + .1 * kw, yr + .07), z * 2), v2(tip.x + .34 * kw, tip.y - .06).setZ(z * 2), v2(tip.x + .1 * kw, tip.y - .15).setZ(z * 1.8), .009]); } hz.lay(l);
    const c0 = Z(B1(xe + .12, -.02), -zb - .075), c3 = Z(B2(.62 * k - .04, 0), -zb - .075), c1 = Z(B1(xe + .48 * k, .1 * k), -zb - .075), c2 = Z(B2(.12 * k, .22 * k), -zb - .075); for (let i = 0; i < N; i++) { bez(c0, c1, c2, c3, (i + .5) / N, c, t); bez(c0, c1, c2, c3, (i + 1) / N, u, t2); const st = u.distanceTo(c) * 2 / .042; m.makeRotationZ(Math.atan2(t.y, t.x)); m.scale(new V3(st, 1, 1)); m.setPosition(c); chain.set(i, m); }
    for (let i = 0; i < 4; i++) { const sx = i < 2 ? 1 : -1, sz = i % 2 ? 1 : -1, len = s.lines[i]?.len || 0, w = sz * len; drums.set(i, m.makeRotationX(w / (dr + .008)).setPosition(sx * a, 0, sz * zd)); sheaves.set(i, m.makeRotationX(w / R).setPosition(sx * a, 0, sz * (b - R))); }
  };
}

// ---------- outriggers: beam, jack cylinder, and a pad that unfolds like a map ----------
function outriggers(g, C, T, P) {
  const J = C.jack, n = 4, beam = new THREE.Group(), leg = new THREE.Group(), shaft = new THREE.Group(), L = 1.86, bot = J.y - J.h / 2 - (J.top - J.y) * 1.6 - .1;
  cbox(J.w, J.h, L, M.red, [J.o, J.y, -L / 2], beam, null, .012); sign('tape', L * .8, .04, [J.o + J.w / 2 + .0015, J.y, -L / 2], [0, H, 0], beam); cbox(J.o * 2 + J.w * 1.02, J.h + .04, J.r * 2.7, M.red, [0, J.y, 0], beam, null, .02); cbox(J.o * 2 + J.w * .7, J.h * .55, .02, M.graph, [0, J.y, J.r * 1.35 + .008], beam, null, .004); cbox(.09, .02, .012, M.mark, [0, J.y + J.h * .1, J.r * 1.35 + .022], beam, null, .003);
  turn([[J.r * 1.12, bot], [J.r * 1.16, bot + .006], [J.r * 1.16, bot + .05], [J.r, bot + .056], [J.r, J.top - .02], [J.r * .9, J.top], [0, J.top]], M.graph, null, leg, 'y', 28); turn([[J.r * .7, bot - .012], [J.r * .95, bot - .012], [J.r * .95, bot + .002]], M.dark, null, leg, 'y', 24); cbox(.05, .05, .05, M.steel, [J.r + .02, bot + .1, 0], leg); rod(.011, .03, M.brass, [J.r + .02, bot + .14, 0], leg, 'y', 6); pipe([[J.r + .02, bot + .15, 0], [J.r + .05, bot + .22, 0], [J.r + .03, J.y - J.h / 2 + .02, -.05]], .009, M.hose, leg, 10, 6); weld(leg); P.jackLegs = leg;
  rod(J.r * .66, .46, M.chrome, [0, .28, 0], shaft, 'y', 24); turn([[J.r * 1.5, .038], [J.r * 1.45, .06], [J.r * 1.0, .085], [J.r * .75, .1], [0, .1]], M.graph, null, shaft, 'y', 26); for (let i = 0; i < 6; i++) { const a = i / 6 * 2 * PI; bolt([Math.cos(a) * J.r * 1.27, .062, Math.sin(a) * J.r * 1.27], 'y', .009, shaft); }
  const p = J.p, plate = new THREE.Group(); cbox(p - .004, .026, p - .004, M.graph, [0, .015, 0], plate, null, .006); cbox(p - .05, .006, p - .05, M.tread, [0, .03, 0], plate, null, .002); for (const s of SIDES) { cbox(.024, .012, p - .02, M.steel, [s * (p / 2 - .016), .032, 0], plate, null, .003); cbox(p - .02, .012, .024, M.steel, [0, .032, s * (p / 2 - .016)], plate, null, .003); cbox(.02, .008, p - .05, M.steel, [s * p * .25, -.001, 0], plate); cbox(p - .05, .008, .02, M.steel, [0, -.001, s * p * .25], plate); } sign('amber', p * .4, p * .4, [0, .0015, 0], [H, 0, 0], plate);
  const B = many(beam, n, g), G = many(leg, n, g), S = many(shaft, n, g), F = many(plate, n * 9, g), base = new M4(), m = new M4(); P.jacks = [B, G, S, F];
  return s => {
    let k = 0; const u = clamp(s.jackDown / .5, 0, 1), d = clamp((s.jackDown - .4) / .6, 0, 1), fx = 1 - clamp(u * 2, 0, 1), fz = 1 - clamp(u * 2 - 1, 0, 1), y = .004 + J.lift * (1 - d);
    T.jackX.forEach((x, j) => SIDES.forEach((sd, i) => {
      const z = sd * (J.z0 + (Math.abs(s.jackZ[i]) - J.z0) * s.jackOut), id = j * 2 + i; base.makeRotationY(sd > 0 ? 0 : PI).setPosition(x, 0, z); B.set(id, base); G.set(id, base); base.setPosition(x, y, z); S.set(id, base);
      for (const cx of [0, -1, 1]) { const col = base.clone(); if (cx) col.multiply(TX(cx * p / 2, 0, 0)).multiply(RZ(cx * fx * H)).multiply(TX(cx * p / 2, 0, 0)); F.set(k++, col); for (const cz of SIDES) { m.copy(col).multiply(TX(0, 0, cz * (p / 2 + (cx > 0 ? .022 : cx ? .045 : 0) * fz))).multiply(RX(-cz * fz * H)).multiply(TX(0, 0, cz * p / 2)); F.set(k++, m); } }
    }));
  };
}

// ---------- ground winch: swings a roller out to the road's edge so the pull stays low and off the crane ----------
function groundWinch(g, T, P) {
  const [fx, fy, fz] = T.fair, st = new THREE.Group(), y0 = fy - .06; g.add(st);
  cbox(.94, .02, .6, M.chas, [fx + .1, .575, fz - .37], st); for (const s of SIDES) cbox(.018, .24, .3, M.red, [fx + s * .125, .69, fz - .3], st, null, .004);
  P.drum = rod(.05, .22, M.steel, [fx, .7, fz - .28], st, 'x', 24); for (let i = 0; i < 9; i++) mesh(new THREE.TorusGeometry(.062, .013, 6, 22), M.rope, [fx - .096 + i * .024, .7, fz - .28], st, [0, H, 0]); for (const s of SIDES) rod(.095, .01, M.steel, [fx + s * .112, .7, fz - .28], st, 'x', 26);
  rod(.075, .3, M.dark, [fx + .36, .7, fz - .28], st, 'x', 22); for (let i = 0; i < 9; i++) rod(.083, .01, M.dark, [fx + .27 + i * .027, .7, fz - .28], st, 'x', 22); rod(.09, .07, M.graph, [fx + .175, .7, fz - .28], st, 'x', 24); pipe([[fx + .45, .76, fz - .28], [fx + .5, .8, fz - .4], [fx + .4, .8, fz - .6]], .014, M.hv, st, 12, 7); pipe([[fx, .76, fz - .28], [fx, .757, fz - .1], [fx, .75, fz]], .015, M.rope, st, 4, 7);
  for (const y of [.722, .792]) rod(.02, .26, M.steel, [fx, y, fz - .045], st, 'x', 16); for (const s of SIDES) { cbox(.02, .14, .07, M.steel, [fx + s * .14, .75, fz - .045], st); sign('amber', .2, .035, [fx + s * .3, .6, fz - .02], null, st); } weld(st);
  const arm = P.arm = new THREE.Group(), S = []; g.add(arm); for (let i = 0; i < 3; i++) { const o = new THREE.Group(), h = .1 - i * .018, w = .06 - i * .013; for (const s of SIDES) { cbox(w, h, .86, i ? M.shell : M.red, [s * .19, 0, -.43], o, null, .006); cbox(w + .014, h + .014, .05, M.graph, [s * .19, 0, -.025], o, null, .005); } if (i < 2) cbox(.34, .03, .04, M.graph, [0, -h / 2 - .01, -.03], o); weld(o); arm.add(o); S.push(o); }
  const end = new THREE.Group(), foot = new THREE.Group(); arm.add(end, foot); rod(.05, .24, M.steel, [0, -.05, 0], end, 'x', 26); for (const s of SIDES) { rod(.075, .012, M.steel, [s * .115, -.05, 0], end, 'x', 26); cbox(.03, .16, .13, M.red, [s * .15, -.08, 0], end, null, .008); rod(.034, .22, M.graph, [s * .19, -.2, 0], end, 'y', 20); rod(.022, .26, M.chrome, [s * .19, .14, 0], foot, 'y', 18); rod(.05, .03, M.graph, [s * .19, .035, 0], foot, 'y', 20); } rod(.02, .42, M.steel, [0, -.05, 0], end, 'x', 14);
  cbox(.62, .024, .42, M.graph, [0, .012, 0], foot, null, .006); cbox(.56, .008, .36, M.tread, [0, .026, 0], foot, null, .002); weld(end); weld(foot); const A = new V3(fx, y0, fz), B = new V3(), d = new V3();
  return s => {
    arm.visible = s.site === 'ditch'; if (!arm.visible) return; const e = s.jackOut, z = fz + .1 + (T.roller[2] - fz - .1) * e, y = fy + (T.roller[1] - fy) * e, gy = Math.min(y - .12, s.ground(s.truck.p[0] + fx, z) - s.truck.p[1] + T.com[1]);
    B.set(fx, y - .07, z); d.subVectors(B, A); S.forEach((o, i) => { o.position.copy(A).addScaledVector(d, (i + 1) / 3); o.rotation.x = -Math.atan2(d.y, d.z); }); end.position.set(fx, y, z); foot.position.set(fx, lerp(y - .3, gy, s.jackDown), z);
  };
}

// ---------- the whole truck ----------
function build(C) {
  const g = new THREE.Group(), T = { ...TRUCK }, P = {}, still = new THREE.Group(); g.add(still); g.name = 'truck'; g.parts = P;
  const map = pod(still, C); chassis(still, C, T); const lamps = SIDES.map(s => { const p = map(-.43, 1.9, s * .66).toArray(); cbox(.13, .03, .34, M.graph, [p[0], p[1] - .02, p[2]], still, null, .01); return p; }); weld(still);
  P.beacons = lamps.map(p => cbox(.1, .055, .3, MAT.beacon.clone(), [p[0], p[1] + .02, p[2]], g, null, .018));
  const moveCrane = crane(g, C, T, P), moveJacks = outriggers(g, C, T, P), moveArm = C === SIZES.car ? groundWinch(g, T, P) : null;
  // wheels, all steered: every wheel is one drawing repeated
  const set = (xs, w) => { const o = new THREE.Group(); o.add(wheel(C.wr, w)); const at = xs.flatMap(x => SIDES.map(s => [x, C.wr, s * C.hz, s])); return { at, im: many(o, at.length, g) }; }, wheels = P.wheels = [set([C.axle[0]], C.wf), set(C.rear, C.wb)], m = new M4();
  // wheel locks: curved chocks that rise out of the deck and close on the tyre
  const lock = new THREE.Group(), r = CAR.r, off = C === SIZES.car ? .42 : .46, arc = [...Array(9)].map((_, i) => { const a = lerp(-66, -30, i / 8) * PI / 180; return [-off + Math.cos(a) * (r + .012), r + Math.sin(a) * (r + .012)]; }), hi = arc.at(-1); slab(curve([[arc[0][0] - .01, 0], ...arc, [hi[0] + .05, hi[1] + .006], [.03, .05], [.05, 0]]), 1, .012, M.red, lock); for (let i = 1; i < 8; i += 2) rod(.008, .94, M.steel, [arc[i][0] - .002, arc[i][1] - .002, 0], lock, 'z', 8); cbox(.22, .012, .5, M.graph, [-.02, .006, 0], lock); sign('amber', .9, .05, [.043, .03, 0], [0, H, 0], lock);
  const spots = CAR.wheels.flatMap(w => SIDES.map(s => [T.deckX - CAR.mid + w[0], s, w[2], C === SIZES.car ? .32 : Math.abs(w[2]) > .9 ? .54 : .3])), L = P.locks = many(lock, spots.length, g); let roll = 0, last = null, lk = 0;
  g.update = (s, t, dt) => {
    g.position.set(...s.t2w([0, 0, 0])); g.quaternion.set(...s.truck.q); moveCrane(s); moveJacks(s); moveArm?.(s);
    const x = s.truck.p[0]; if (last !== null && Math.abs(x - last) < 5) roll -= (x - last) / C.wr; last = x; const st = -s.drive.steer * (s.drive.v ? 1 : 0); for (const w of wheels) w.at.forEach(([a, b, c, sd], i) => { m.makeRotationZ(roll).premultiply(RY(st)); if (sd < 0) m.multiply(RY(PI)); m.setPosition(a, b, c); w.im.set(i, m); });
    const f = (Math.sin(t * 5) + 1) / 2; P.beacons.forEach((q, i) => q.material.emissiveIntensity = .4 + 2.6 * (i ? 1 - f : f));
    lk += ((s.carLock ? 1 : 0) - lk) * Math.min(1, dt * 4); spots.forEach(([a, sd, z, w], i) => L.set(i, m.makeScale(1, 1, w).premultiply(RY(sd > 0 ? 0 : PI)).setPosition(a + sd * (off + .2 - .2 * lk), T.deckY + .002 - .1 * (1 - lk), z)));
  };
  return g;
}
// car-size: 8.5 m, three axles
export const makeTruck = () => build(SIZES.car);
// pickup-size: 11.4 m, four axles, same moves. Build it while the pickup sizes are active.
export const makeHauler = () => build(SIZES.big);

// ---------- other loads the same truck can carry ----------
export function makeKit(kind) {
  const g = new THREE.Group(), still = new THREE.Group(), bark = std(0x6a5240, .95, 0, { normalMap: barkMap }), cut = std(0xc79f68, .85), pine = std(0xc2a075, .85), sling = std(0x7a3fb0, .8); g.add(still); let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const log = (pts, r0, r1, m, seg = 24, sides = 14) => { const c = new THREE.CatmullRomCurve3(pts.map(p => new V3(...p))), geo = new THREE.TubeGeometry(c, seg, 1, sides), p = geo.attributes.position, u = geo.attributes.uv, q = new V3(), len = c.getLength(); for (let i = 0; i <= seg; i++) { c.getPointAt(i / seg, q); const r = lerp(r0, r1, i / seg); for (let j = 0; j <= sides; j++) { const k = i * (sides + 1) + j, w = r * (1 + .05 * Math.sin(j * 2 * PI / sides * 3 + i * .7)); p.setXYZ(k, q.x + (p.getX(k) - q.x) * w, q.y + (p.getY(k) - q.y) * w, q.z + (p.getZ(k) - q.z) * w); u.setXY(k, u.getY(k) * 2, i / seg * len * .9); } } return mesh(geo, m, null, still); };
  const loop = (x, r, y, z) => { pipe([[x, y, -z], [x, y * .45, -r - .012], [x, -r * .5, -r * .95], [x, -r - .012, 0], [x, -r * .5, r * .95], [x, y * .45, r + .012], [x, y, z]], .018, sling, still, 40, 6); for (const s of SIDES) mesh(new THREE.TorusGeometry(.035, .011, 8, 18), M.steel, [x, y, s * z], still); };
  if (kind === 'tree') {
    log([[-2.1, 0, 0], [-1, .03, .02], [0, 0, 0], [1.1, -.02, .03], [2.2, .04, -.04]], .25, .17, bark, 36, 18); for (const [x, r, y, z] of [[-2.1, .25, 0, 0]]) { rod(r * .97, .02, cut, [x - .003, y, z], still, 'x', 24); for (const k of [.25, .5, .75]) mesh(new THREE.TorusGeometry(r * k, .003, 4, 24), bark, [x - .014, y, z], still, [0, H, 0]); }
    const leaf = std(0x4d7a35, .8, 0, { side: THREE.DoubleSide }), leaf2 = std(0x6d9340, .8, 0, { side: THREE.DoubleSide }), pos = [[], []], puff = (x, y, z, r, n) => { for (let i = 0; i < n; i++) { const a = rnd() * 2 * PI, b = Math.acos(2 * rnd() - 1), q = r * rnd() ** .4, c = new V3(x + Math.sin(b) * Math.cos(a) * q, y + Math.cos(b) * q * .8, z + Math.sin(b) * Math.sin(a) * q), u = new V3(rnd() - .5, rnd() - .5, rnd() - .5).normalize(), v = new V3(rnd() - .5, rnd() - .5, rnd() - .5).cross(u).normalize(), l = .05 + rnd() * .04, o = pos[rnd() > .6 ? 1 : 0]; const [A, B, D, E] = [c.clone().addScaledVector(u, -l), c.clone().addScaledVector(v, l * .45), c.clone().addScaledVector(u, l), c.clone().addScaledVector(v, -l * .45)]; o.push(A, B, D, A, D, E); } };
    for (const [x, a, l, up] of [[1.0, .9, 1.2, .5], [.3, -1.0, 1.0, .35], [1.6, -.7, 1.1, .8], [2.1, .35, 1.0, .5], [-.5, 1.2, .55, .3], [1.9, 2.4, .8, .1]]) { const e = [x + l * .75, l * up, Math.sin(a) * l], mid = [x + l * .3, l * up * .35, Math.sin(a) * l * .55]; log([[x, 0, 0], mid, e], .075, .025, bark, 10, 9); puff(...e, .42, 420); puff(e[0] + .25, e[1] + .12, e[2] * .8, .32, 260); log([mid, [mid[0] + .3, mid[1] + .3, mid[2] * 1.1], [mid[0] + .5, mid[1] + .42, mid[2] * .7]], .03, .012, bark, 6, 6); puff(mid[0] + .5, mid[1] + .42, mid[2] * .7, .28, 220); }
    pos.forEach((l, i) => { const o = new THREE.BufferGeometry().setFromPoints(l); o.computeVertexNormals(); o.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(l.length * 2), 2)); mesh(o, i ? leaf2 : leaf, null, still); }); for (const x of [-1.2, 1.2]) loop(x, x < 0 ? .235 : .2, .3, .3); g.grab = [1.2, .3, .3];
  }
  if (kind === 'pole') {
    log([[-5, 0, 0], [0, 0, 0], [5, 0, 0]], .165, .115, std(0x7a6148, .92, 0, { normalMap: barkMap, normalScale: new THREE.Vector2(.35, .35) }), 20, 20); rod(.158, .02, cut, [-5.002, 0, 0], still, 'x', 22); rod(.112, .02, M.steel, [5.004, 0, 0], still, 'x', 20);
    cbox(.1, .12, 2.4, pine, [4.35, .17, 0], still); for (const s of SIDES) { const o = cbox(.012, .035, .95, M.steel, [4.27, .02, s * .4], still, [s * .33, 0, 0]); o.castShadow = true; } rod(.012, .36, M.steel, [4.35, .1, 0], still, 'y', 8);
    for (const z of [-1.08, -.45, .45, 1.08]) { rod(.012, .1, M.steel, [4.35, .27, z], still, 'y', 8); turn([[.03, 0], [.065, .01], [.06, .03], [.035, .045], [.055, .055], [.05, .075], [.028, .09], [.03, .115], [.018, .13], [0, .132]], MAT.shell, [4.35, .28, z], still, 'y', 18); }
    rod(.17, .62, M.pack, [3.2, .28, .02], still, 'x', 28); for (const x of [-.31, .31]) rod(.18, .025, M.pack, [3.2 + x, .28, .02], still, 'x', 28); for (const x of [3.0, 3.4]) cbox(.05, .14, .18, M.steel, [x, .1, 0], still); for (let i = 0; i < 9; i++) for (const s of SIDES) rod(.011, .16, M.steel, [-3.6 + i * .42, s * .02, s * .2], still, 'z', 8);
    for (const x of [-1.2, 1.2]) loop(x, .15, .2, .2); g.grab = [1.2, .2, .2];
  }
  if (kind === 'supply') {
    for (let i = 0; i < 6; i++) for (let j = 0; j < 9; j++) { const w = .138; cbox(2.6 + (rnd() - .5) * .03, .135, w, j % 3 === i % 3 ? cut : pine, [(rnd() - .5) * .02, -.44 + i * .166, -.58 + j * .145], still, null, .006); } for (let i = 1; i < 6; i++) for (const x of [-.95, 0, .95]) cbox(.05, .03, 1.29, pine, [x, -.44 + i * .166 - .083, 0], still, null, .004);
    for (const z of [-.5, 0, .5]) cbox(2.6, .1, .1, cut, [0, -.565, z], still, null, .006); for (const x of [-1.2, -.6, 0, .6, 1.2]) cbox(.11, .022, 1.32, pine, [x, -.626, 0], still, null, .004);
    for (const x of [-.8, .8]) { for (const y of [.465, -.64]) cbox(.05, .006, 1.34, sling, [x, y, 0], still, null, .002); for (const s of SIDES) { cbox(.05, 1.1, .006, sling, [x, -.088, s * .668], still, null, .002); cbox(.09, .09, .09, M.dark, [x, .43, s * .63], still, null, .02); } }
    // lifting rails under the stack, with a shackle where each line hooks on
    for (const x of [-1.25, 1.25]) { cbox(.07, .07, 1.46, M.graph, [x, -.665, 0], still); for (const s of SIDES) { cbox(.05, .3, .024, M.graph, [x, -.52, s * .72], still, null, .005); mesh(new THREE.TorusGeometry(.036, .011, 8, 18), M.steel, [x, -.335, s * .72], still, [0, H, 0]); } } g.grab = [1.25, .72, -.3];
  }
  fuse(still); return g;
}
