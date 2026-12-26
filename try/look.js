// The camera, the sky and the light: one look for every scene. Falls back to plain drawing by itself on a slow machine.
import * as THREE from 'three';
import { NOISE } from './kit.js';
const V3 = THREE.Vector3, C = THREE.Color, clamp = (x, a, b) => Math.max(a, Math.min(b, x)), lum = c => c.r * .2126 + c.g * .7152 + c.b * .0722;

// ---------- sky ----------
const SKY_F = `uniform vec3 top, low, ground, sunCol, sunDir; uniform float haze, clouds, glow, gain, disc; uniform sampler2D noise; varying vec3 vD;
#include <common>
void main() {
  vec3 d = normalize(vD); float y = d.y, s = max(0.0, dot(d, sunDir)); vec3 c = mix(low, top, 1.0 - exp(-max(y, 0.0) * mix(5.5, 2.2, haze)));
  float ring = pow(s, 6.0) * .22 + pow(s, 48.0) * .4 + pow(s, 600.0) * .9; c += sunCol * ring * glow;
  if (y > .015) { vec2 p = d.xz / (y + .22); float n = texture2D(noise, p * .055 + .13).g * .55 + texture2D(noise, p * .17 + .41).g * .3 + texture2D(noise, p * .61).r * .15; float k = smoothstep(.5, .78, n) * smoothstep(.015, .22, y) * clouds; vec3 lit = mix(low * 1.05, vec3(lum0(low)) * 1.15, .4) + sunCol * (.12 + pow(s, 5.0) * .55) * glow; c = mix(c, lit, k * .8); }
  c += sunCol * smoothstep(.99982, .99998, s) * disc * 5.0;
  c = mix(c, ground, smoothstep(.0, -.06, y) * step(.5, gain)); gl_FragColor = vec4(c * abs(gain), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('#include <common>', '#include <common>\nfloat lum0(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }');
const skyMat = () => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, fragmentShader: SKY_F, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(position * 100.0 + cameraPosition, 1.0); gl_Position = p; }', uniforms: { top: { value: new C() }, low: { value: new C() }, ground: { value: new C() }, sunCol: { value: new C() }, sunDir: { value: new V3(0, 1, 0) }, haze: { value: .4 }, clouds: { value: .5 }, glow: { value: 1 }, gain: { value: -1 }, disc: { value: 1 }, noise: { value: NOISE } } });

// ---------- full-screen steps ----------
const QUAD = 'varying vec2 vU; void main() { vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const fx = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: QUAD, fragmentShader: frag, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), defines, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending });
const VIEWZ = 'uniform sampler2D tDepth; uniform vec4 P; /* near, far, 1/proj00, 1/proj11 */ float vz(float d) { return P.x * P.y / (P.y - d * (P.y - P.x)); } float zAt(vec2 u) { return vz(texture2D(tDepth, u).x); } vec3 at(vec2 u, float z) { return vec3((u * 2.0 - 1.0) * P.zw * z, -z); }\n';
// Contact shading worked out from the depth picture alone, so the scene is only drawn once.
const AO_F = `varying vec2 vU; uniform vec2 px; uniform float radius, scale; ${VIEWZ}
void main() {
  float z = zAt(vU); if (z > 110.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; } vec3 p = at(vU, z);
  vec2 ex = vec2(px.x, 0.0), ey = vec2(0.0, px.y); vec3 r = at(vU + ex, zAt(vU + ex)) - p, l = p - at(vU - ex, zAt(vU - ex)), t = at(vU + ey, zAt(vU + ey)) - p, b = p - at(vU - ey, zAt(vU - ey));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)); float R = radius, pr = clamp(scale * R / z, 5.0, 110.0), a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832, o = 0.0, bias = .004 + z * .0022;
  for (int i = 0; i < TAPS; i++) { float f = (float(i) + .6) / float(TAPS), th = a + f * 6.2832 * 3.0 * 1.61; vec2 u = vU + vec2(cos(th), sin(th)) * f * f * pr * px; if (u.x < 0.0 || u.y < 0.0 || u.x > 1.0 || u.y > 1.0) continue; vec3 v = at(u, zAt(u)) - p; float q = dot(v, v), h = max(0.0, 1.0 - q / (R * R)); o += h * h * max(0.0, dot(v, n) - bias) / sqrt(q + 1e-4); }
  gl_FragColor = vec4(clamp(1.0 - o * 2.1 / float(TAPS), 0.0, 1.0), z, 0.0, 1.0);
}`;
const BLUR_F = `varying vec2 vU; uniform sampler2D tA; uniform vec2 dir; void main() { vec4 c = texture2D(tA, vU); float s = c.x * .2, w = .2; for (int i = 1; i < 5; i++) { float g = exp(-float(i * i) * .1) * .2; for (int k = -1; k < 2; k += 2) { vec4 q = texture2D(tA, vU + dir * float(i * k)); float m = g * max(0.0, 1.0 - abs(q.y - c.y) / (.03 + c.y * .012)); s += q.x * m; w += m; } } gl_FragColor = vec4(s / w, c.y, 0.0, 1.0); }`;
const PRE_F = `varying vec2 vU; uniform sampler2D tC; uniform vec2 px; uniform float expo, thr; void main() { vec3 s = vec3(0.0); float w = 0.0; for (int i = 0; i < 4; i++) { vec3 c = min(texture2D(tC, vU + (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * px).rgb * expo, vec3(24.0)); float l = max(c.r, max(c.g, c.b)), k = 1.0 / (1.0 + l); s += c * max(0.0, l - thr) / max(l, 1e-4) * k; w += k; } gl_FragColor = vec4(s / w, 1.0); }`;
const DOWN_F = `varying vec2 vU; uniform sampler2D tC; uniform vec2 px; void main() { vec3 s = texture2D(tC, vU).rgb * 4.0; for (int i = 0; i < 4; i++) s += texture2D(tC, vU + (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * px).rgb; gl_FragColor = vec4(s / 8.0, 1.0); }`;
const UP_F = `varying vec2 vU; uniform sampler2D tC, tB; uniform vec2 px; void main() { vec3 s = vec3(0.0); for (int i = 0; i < 4; i++) { s += texture2D(tC, vU + (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * px).rgb * 2.0; } s += (texture2D(tC, vU + vec2(px.x * 2.0, 0.0)).rgb + texture2D(tC, vU - vec2(px.x * 2.0, 0.0)).rgb + texture2D(tC, vU + vec2(0.0, px.y * 2.0)).rgb + texture2D(tC, vU - vec2(0.0, px.y * 2.0)).rgb); gl_FragColor = vec4(texture2D(tB, vU).rgb + s / 12.0 * .85, 1.0); }`;
const OUT_F = `varying vec2 vU; uniform sampler2D tC, tA, tB; uniform vec2 ha; uniform float bloom, aoK, aspect; ${VIEWZ}
#include <common>
#include <tonemapping_pars_fragment>
void main() {
  vec3 c = texture2D(tC, vU).rgb; float ao = 1.0;
  #ifdef AO
  float z = zAt(vU), w = 1e-4, s = 1e-4; for (int i = 0; i < 4; i++) { vec4 q = texture2D(tA, vU + (vec2(float(i & 1), float(i >> 1)) - .5) * ha); float k = 1.0 / (.02 + abs(q.y - z) / z * 40.0); s += q.x * k; w += k; } ao = mix(1.0, s / w, aoK * (1.0 - smoothstep(45.0, 100.0, z))); float l = dot(c, vec3(.2126, .7152, .0722)); ao = mix(ao, 1.0, .55 * smoothstep(.6, 2.0, l)); c *= mix(vec3(ao), vec3(1.0), (1.0 - ao) * c / (c + .6) * .6);
  #endif
  c += texture2D(tB, vU).rgb * bloom / toneMappingExposure; vec2 v = (vU - .5) * vec2(mix(1.0, aspect, .35), 1.0); c *= 1.0 - .34 * smoothstep(.25, 1.1, dot(v, v) * 1.6);
  c = TONE(c); c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.05); c = c * mix(vec3(.985, .995, 1.02), vec3(1.012, 1.0, .985), smoothstep(.1, .8, dot(c, vec3(.333)))); 
  c = mix(pow(max(c, 0.0), vec3(.41666)) * 1.055 - .055, c * 12.92, vec3(lessThanEqual(c, vec3(.0031308)))); gl_FragColor = vec4(c + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.0, 1.0);
}`;

export function setupLook(R, scene, camera) {
  const phone = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 820, gl = R.getContext(), can = R.capabilities.isWebGL2 && !!(R.extensions.get('EXT_color_buffer_float') || R.extensions.get('EXT_color_buffer_half_float'));
  let level = !can || phone ? 1 : 3, locked = false, W = 1, H = 1, ratio = 1, night = 0, bloomK = 1, dirty = true, first = true; R.toneMapping = THREE.ACESFilmicToneMapping;
  // ---- sky dome
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), skyMat()); dome.frustumCulled = false; dome.renderOrder = -1e4; dome.name = 'sky'; dome.raycast = () => { }; const U = dome.material.uniforms; scene.add(dome);
  const pm = new THREE.PMREMGenerator(R), envs = new Map();
  function makeEnv(L) { // the same sky with a floor under it and a few soft boxes, so paint and chrome have something to show
    const s = new THREE.Scene(), d = new THREE.Mesh(dome.geometry, skyMat()), u = d.material.uniforms; for (const k in U) u[k].value = U[k].value?.clone && k !== 'noise' ? U[k].value.clone() : U[k].value; u.gain.value = 1; u.disc.value = 0; d.frustumCulled = false; s.add(d);
    const b = (w, h, x, y, z, k, col) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); }, key = new C(1, 1, 1).lerp(L.sunCol, .5), base = (.35 + lum(L.low)) * L.box; key.multiplyScalar(1 / Math.max(.2, lum(key)));
    const e = L.dir.clone().setY(Math.max(.35, L.dir.y)).normalize().multiplyScalar(9); b(5, 3, e.x, e.y, e.z, base * 5, key); b(9, .7, -e.z * .8, 5, e.x * .8, base * 3.2, new C(.92, .96, 1)); b(9, .7, e.z * .8, 5, -e.x * .8, base * 2.4, new C(.92, .96, 1)); const t = pm.fromScene(s, .012, .1, 200).texture; s.traverse(o => o.isMesh && o !== d && (o.geometry.dispose(), o.material.dispose())); d.material.dispose(); return t;
  }
  // ---- sun and its shadow
  let sun = null; const sunOff = new V3(), focus = new V3(), q = new V3(), rx = new V3(), ry = new V3(), up = new V3(0, 1, 0), SIZES = [5, 7.5, 11, 16, 23, 32]; let half = 16;
  const findSun = world => { let best = null; world.traverse(o => { if (o.isDirectionalLight && o.castShadow && (!best || o.intensity > best.intensity)) best = o; }); return best; };
  const sized = () => { if (!sun) return; const n = level === 3 ? 4096 : level === 0 ? 1024 : 2048; if (sun.shadow.mapSize.x !== n) { sun.shadow.mapSize.set(n, n); sun.shadow.map?.dispose(); sun.shadow.map = null; } };

  function apply(world) {
    const K = world.look || {}, col = (v, d) => v == null ? d : new C(v); sun = findSun(world); if (sun) { sun.userData.dir ??= sun.position.clone().sub(sun.target.position).normalize(); if (K.sunDir) sun.userData.dir = new V3(...(K.sunDir.isVector3 ? K.sunDir.toArray() : K.sunDir)).normalize(); if (K.sunColor != null) sun.color.set(K.sunColor); if (K.sunPower != null) sun.intensity = K.sunPower; if (!sun.target.parent) sun.parent.add(sun.target); sunOff.copy(sun.userData.dir); sized(); }
    const low = col(K.skyLow, new C(world.sky)), dark = lum(low) < .09, d = low.clone(), h = {}; d.getHSL(h); const top = col(K.skyTop, new C().setHSL(.585, clamp(h.s * 1.5 + .18, 0, .6), h.l * (dark ? .45 : .58))), sc = col(K.sunColor, sun ? sun.color.clone() : new C(1, .95, .85)), gr = col(K.ground, new C(.16, .155, .14).lerp(low, .15).multiplyScalar(dark ? .3 : 1)); night = K.night === true ? 1 : +(K.night ?? (dark ? 1 : 0));
    U.top.value.copy(top); U.low.value.copy(low); U.ground.value.copy(gr); U.sunCol.value.copy(sc); U.sunDir.value.copy(sun ? sun.userData.dir : new V3(.3, .5, .2).normalize()); U.haze.value = K.haze ?? .45; U.clouds.value = K.clouds ?? .6; U.glow.value = K.glow ?? lerp(1, .12, night); U.disc.value = night > .5 ? 0 : 1; U.gain.value = -1;
    scene.background = low.clone(); const [a, b] = world.fog || [50, 160], hz = K.haze ?? .45; scene.fog = new THREE.Fog(low.clone(), a * (1.2 - hz * .45), b); dome.visible = K.dome !== false;
    if (!envs.has(world)) envs.set(world, makeEnv({ dir: U.sunDir.value, low, sunCol: sc, box: K.box ?? (K.dome === false ? 2.6 : 1) /* indoors the soft boxes are the light */ })); scene.environment = envs.get(world); const k = (world.env ?? .5) * (K.envGain ?? 1.5); scene.traverse(o => { for (const m of o.isMesh ? [].concat(o.material) : []) if (m.isMeshStandardMaterial) m.envMapIntensity = k * (m.userData.env ?? 1); });
    // the sky picture already gives soft light from everywhere, so the old flat fill light steps back
    world.traverse(o => { if (o.isHemisphereLight || o.isAmbientLight) { o.userData.full ??= o.intensity; o.intensity = o.userData.full * (K.fill ?? .4); } });
    R.toneMappingExposure = world.exposure ?? 1; bloomK = K.bloom ?? 1; scene.userData.quality = level; dirty = true; skip = 40; dts.length = 0;
  }
  const lerp = (a, b, k) => a + (b - a) * k;

  function update(time, at) {
    if (at) focus.copy(at); if (!sun) return; const want = camera.position.distanceTo(focus) * .95, i = SIZES.findIndex(s => s >= want), pick = SIZES[i < 0 ? SIZES.length - 1 : i]; if (dirty || pick > half || want < half * .55) half = pick; dirty = false;
    const c = sun.shadow.camera, texel = 2 * half / sun.shadow.mapSize.x, n = sun.userData.dir; if (c.right !== half) { c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 140; c.updateProjectionMatrix(); }
    // step the box in whole shadow pixels, measured in the light's own axes, so edges stay still
    rx.crossVectors(Math.abs(n.y) > .999 ? q.set(0, 0, 1) : up, n).normalize(); ry.crossVectors(n, rx); const u = Math.round(focus.dot(rx) / texel) * texel, v = Math.round(focus.dot(ry) / texel) * texel, w = focus.dot(n); sun.target.position.set(0, 0, 0).addScaledVector(rx, u).addScaledVector(ry, v).addScaledVector(n, Math.round(w)); sun.position.copy(sun.target.position).addScaledVector(n, 70); sun.target.updateMatrixWorld(); sun.shadow.bias = -clamp(texel * Math.sqrt(1 - n.y * n.y) / Math.max(.08, n.y) / 139 * .9, .00008, .0012); /* a low sun needs more */ sun.shadow.normalBias = clamp(texel * 2, .008, .05);
  }

  // ---- the camera chain
  let rt, aoA, aoB, mips, ups; const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad); qs.matrixWorldAutoUpdate = false;
  const v2 = () => new THREE.Vector2(), P = new THREE.Vector4(), ao = fx(AO_F, { tDepth: null, P, px: v2(), radius: .8, scale: 1 }, { TAPS: 16 }), blur = fx(BLUR_F, { tA: null, dir: v2() }), pre = fx(PRE_F, { tC: null, px: v2(), expo: 1, thr: 1.15 }), down = fx(DOWN_F, { tC: null, px: v2() }), upm = fx(UP_F, { tC: null, tB: null, px: v2() }), out = fx(OUT_F, { tC: null, tA: null, tB: null, tDepth: null, P, ha: v2(), bloom: 1, aoK: .9, aspect: 1, toneMappingExposure: 1 }, { AO: 1, TONE: 'ACESFilmicToneMapping' });
  const half4 = (w, h) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, depthBuffer: false }), run = (m, target) => { quad.material = m; R.setRenderTarget(target); R.render(qs, qc); }, free = () => { for (const t of [rt, aoA, aoB, ...(mips || []), ...(ups || [])]) t?.dispose(); rt?.depthTexture?.dispose(); rt = null; };
  function build() {
    free(); const w = Math.floor(W * ratio), h = Math.floor(H * ratio), dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: level === 3 ? 4 : 2, depthTexture: dt }); const a = w >> 1, b = h >> 1; aoA = half4(a, b); aoB = half4(a, b); for (const t of [aoA, aoB]) t.texture.minFilter = t.texture.magFilter = THREE.NearestFilter; mips = []; ups = []; for (let i = 0; i < 6; i++) { mips.push(half4(w >> i + 1, h >> i + 1)); if (i < 5) ups.push(half4(w >> i + 1, h >> i + 1)); }
    ao.defines.TAPS = level === 3 ? 18 : 9; ao.needsUpdate = true; first = true;
  }
  function chain() {
    if (!rt) build(); const w = rt.width, h = rt.height, e = camera.projectionMatrix.elements; R.setRenderTarget(rt); R.info.autoReset = true; R.render(scene, camera); R.info.autoReset = false; /* counts show the scene, not the camera steps */ P.set(camera.near, camera.far, 1 / e[0], 1 / e[5]);
    const A = ao.uniforms, B = blur.uniforms; A.tDepth.value = rt.depthTexture; A.px.value.set(1 / aoA.width, 1 / aoA.height); A.scale.value = aoA.height * .5 * e[5]; run(ao, aoA); B.tA.value = aoA.texture; B.dir.value.set(1 / aoA.width, 0); run(blur, aoB); B.tA.value = aoB.texture; B.dir.value.set(0, 1 / aoA.height); run(blur, aoA);
    pre.uniforms.tC.value = rt.texture; pre.uniforms.px.value.set(1 / w, 1 / h); pre.uniforms.expo.value = R.toneMappingExposure; pre.uniforms.thr.value = lerp(1.35, .9, night); run(pre, mips[0]); for (let i = 1; i < 6; i++) { down.uniforms.tC.value = mips[i - 1].texture; down.uniforms.px.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height); run(down, mips[i]); } let last = mips[5]; for (let i = 4; i >= 0; i--) { upm.uniforms.tC.value = last.texture; upm.uniforms.tB.value = mips[i].texture; upm.uniforms.px.value.set(.75 / last.width, .75 / last.height); run(upm, ups[i]); last = ups[i]; }
    const O = out.uniforms; O.tC.value = rt.texture; O.tA.value = aoA.texture; O.tB.value = last.texture; O.tDepth.value = rt.depthTexture; O.ha.value.set(1 / aoA.width, 1 / aoA.height); O.bloom.value = .11 * bloomK; O.aspect.value = w / h; O.toneMappingExposure.value = R.toneMappingExposure; run(out, null);
    if (first) { first = false; const er = gl.getError(); if (er && er !== gl.CONTEXT_LOST_WEBGL) throw new Error('post chain, GL error ' + er); }
  }
  // Watch the real time between frames. Two slow stretches in a row drop one step; it never climbs back, so it can't flicker.
  const dts = []; let lastT = 0, slow = 0, skip = 60;
  const step = n => { level = scene.userData.quality = n; sized(); size(); console.info('look: quality ' + n); }, watch = () => { const n = performance.now(), d = n - lastT; lastT = n; if (locked || level === 0 || document.hidden || d > 400 || d < 1) return; if (skip > 0) { skip--; return; } dts.push(d); if (dts.length < 50) return; const m = dts.sort((a, b) => a - b)[25]; dts.length = 0; slow = m > 27 ? slow + 1 : 0; if (slow > 1) { slow = 0; skip = 30; step(level - 1); } };
  const size = () => { ratio = Math.min(ratio0, [1, 1.5, 1.25, 1.75][level]); R.setPixelRatio(ratio); R.setSize(W, H, false); free(); }; let ratio0 = 1;
  return {
    apply, update, resize(w, h, pr = 1) { W = w; H = h; ratio0 = pr; size(); skip = Math.max(skip, 20); },
    render() { watch(); if (level >= 2) { try { chain(); return; } catch (e) { console.warn('look: plain drawing instead,', e.message); R.setRenderTarget(null); free(); level = scene.userData.quality = 1; size(); } } R.setRenderTarget(null); R.info.autoReset = true; R.render(scene, camera); },
    quality(n) { if (n == null) return level; locked = true; if (!can) n = Math.min(n, 1); if (n !== level) step(clamp(n, 0, 3)); return level; }
  };
}
