// Wild Rally — "look" proposals: each combines a MODELING change (proportions / geometry), a TEXTURE
// (procedural, object-space: the models have no UVs) and a SHADER. Same assets, same game.
// Default is 'anime' (chosen 2026-12-01). ?look=cg|plush|fur|lowpoly|clay switches for comparison.
import * as THREE from '../vendor/three.module.min.js';
import { ShaderPass } from '../vendor/jsm/postprocessing/ShaderPass.js';

export const LOOKS = ['cg', 'anime', 'plush', 'fur', 'lowpoly', 'clay'];
export const LOOK = (() => { const q = new URLSearchParams(location.search); const s = q.get('look') || q.get('style'); return LOOKS.includes(s) ? s : 'anime'; })();

// ---------- modeling: per-part proportion (scale about the part's own joint), applied to the geometry once ----------
const PROPS = {
  anime: {},   // proportions now come from the chibi pass in characters.js (2026-12-01)
  plush: { head: [1.13, 1.1, 1.13], arm: [1.18, 1, 1.18], leg: [1.15, 1, 1.15], body: [1.1, 1, 1.1], tail: [1.3, 1.3, 1.3] }, // stuffed: big head, stubby fat limbs
  fur: {},
  lowpoly: { head: [1.04, 1.04, 1.04] },
  clay: { head: [1.05, 1.05, 1.05], arm: [1.08, 1, 1.08], leg: [1.08, 1, 1.08] },
}[LOOK] || {};

const GLSL_NOISE = `
float lk_h(vec3 p){ return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float lk_n(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(lk_h(i),lk_h(i+vec3(1,0,0)),f.x),mix(lk_h(i+vec3(0,1,0)),lk_h(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(lk_h(i+vec3(0,0,1)),lk_h(i+vec3(1,0,1)),f.x),mix(lk_h(i+vec3(0,1,1)),lk_h(i+vec3(1,1,1)),f.x),f.y),f.z); }
vec3 lk_grad(vec3 q){ float e=0.06; return vec3(lk_n(q+vec3(e,0,0))-lk_n(q-vec3(e,0,0)), lk_n(q+vec3(0,e,0))-lk_n(q-vec3(0,e,0)), lk_n(q+vec3(0,0,e))-lk_n(q-vec3(0,0,e)))/(2.0*e); }
float lk_lum(vec3 c){ return dot(c, vec3(0.2126,0.7152,0.0722)); }
`;

// Inject object-space position/normal varyings plus look-specific code into a lit material.
function inject(m, { vtx = '', col = '', nrm = '', light = '', uniforms = {}, key }) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    const decl = Object.keys(uniforms).map((k) => `uniform ${typeof uniforms[k].value === 'number' ? 'float' : 'vec3'} ${k};`).join('\n');
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLP; varying vec3 vLN;\n${decl}\n${GLSL_NOISE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvLP = position; vLN = objectNormal;\n${vtx}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vLP; varying vec3 vLN; uniform mat3 normalMatrix;\n${decl}\n${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${col}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${nrm}`)
      .replace('#include <opaque_fragment>', `${light}\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => key;
  return m;
}

const isEye = (n) => /^(eye|pupil)/.test(n);
// keep the source's texture maps (court lines, Poly Haven normal/roughness) so the court stays a court
function keepMaps(n, m) {
  if (m.map) { n.map = m.map; if (m.userData && m.userData.team !== undefined) m.map.anisotropy = 8; }
  if (m.normalMap && 'normalMap' in n) { n.normalMap = m.normalMap; if (m.normalScale) n.normalScale = m.normalScale.clone(); }
  if (m.roughnessMap && 'roughnessMap' in n) n.roughnessMap = m.roughnessMap;
  if (m.alphaMap) n.alphaMap = m.alphaMap; if (m.alphaTest) n.alphaTest = m.alphaTest;
  if (m.vertexColors) n.vertexColors = true;
  return n;
}
const isFur = (n) => /^(fur|white|ear_in|muzzle)/.test(n);
let RAMP2, RAMP_SOFT;

// ---------- the five looks: material builders ----------
// A スポーツアニメ: 2-band cel + hatching + hard rim, plus object-space textures per material and part
// (the models have no UVs). Fur gets a jagged, tufted shadow edge; the kit gets knit, side panels,
// sock stripes, shorts piping and white soles; eyes get an anime gradient and sparkle; cheeks get hatch
// lines; racket strings become a real see-through net.
function animeMat(m, ch, part) {
  const nm = m.name || '';
  const n = new THREE.MeshToonMaterial({ name: nm, color: m.color.clone(), gradientMap: isEye(nm) ? null : RAMP2, transparent: m.transparent, opacity: m.opacity, side: m.side });
  if (m.emissive) { n.emissive = m.emissive.clone(); n.emissiveIntensity = (m.emissiveIntensity || 0) * 0.6; }
  if (!ch) return n;
  const furry = /^(fur|white|muzzle|ear_in|acc_|turtle)/.test(nm);
  let col = '', nrm = '', extra = '', kind = 'x';
  if (furry) { kind = 'fur';
    nrm = `normal = normalize(normal - normalMatrix * (lk_grad(vLP * 16.0) * 0.32 + lk_grad(vLP * 46.0) * 0.12));`; }   // tufted shadow edge
  else if (/^team/.test(nm)) { kind = 'team_' + part;
    col = `{ vec2 g = fract(vLP.xy * 95.0) - 0.5; diffuseColor.rgb *= 0.93 + 0.07 * step(0.22, length(g)); }`;            // knit
    if (part === 'body') col += `\n if (abs(vLP.x) > 0.175) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.32);`;   // side panels
    if (part === 'leg') col += `\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.75 * step(0.55, fract(vLP.y * 26.0)));`; // sock stripes
    if (part === 'head') col += `\n diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.8 * (1.0 - step(0.012, abs(fract(vLP.y * 9.0) - 0.5))));`; }
  else if (/^shorts/.test(nm)) { kind = 'shorts';
    col = `diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.85 * (1.0 - step(0.011, abs(abs(vLP.x) - 0.2))));`; }      // piping
  else if (/^shoe/.test(nm)) { kind = 'shoe';
    col = `{ float sole = step(vLP.y, -0.183); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97), sole);
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.75, (1.0 - sole) * step(0.6, fract(vLP.z * 40.0)) * step(0.05, vLP.z)); }`; } // laces
  else if (/^(eye_|pupil)/.test(nm) && !/^eye_white/.test(nm)) { kind = 'eye';
    extra = `{ vec3 nv = normalize(normal); outgoingLight *= mix(1.2, 0.5, smoothstep(-0.25, 0.55, nv.y));            // darker at the top
               outgoingLight += vec3(1.0) * smoothstep(0.955, 0.975, dot(nv, normalize(vec3(-0.45, 0.55, 0.7))));       // big sparkle
               outgoingLight += vec3(0.8) * smoothstep(0.975, 0.99, dot(nv, normalize(vec3(0.4, -0.35, 0.85)))); }`; }   // small one
  else if (/^(eye_white|eyeshine)/.test(nm)) { kind = 'eyewhite';  // stays white after ACES: lifted above 1, soft shade only under the upper lid
    extra = `{ vec3 nv = normalize(normal); outgoingLight = diffuseColor.rgb * mix(2.4, 1.55, smoothstep(0.35, 0.85, nv.y)); }`; }
  else if (/^blush/.test(nm)) { kind = 'blush';
    col = `diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.62, step(0.62, fract((vLP.x - vLP.y) * 70.0)));`; } // ///
  else if (/^strings/.test(nm)) { kind = 'strings';
    col = `{ vec2 g = fract(vLP.xy * 55.0); if (min(g.x, g.y) > 0.22) discard; }`; }                                       // net
  if (m.userData && m.userData.team !== undefined) { // Spellcast3D textured model: the magenta shirt becomes the team colour
    kind = 'sc'; n.userData.team = m.userData.team;
    col = `{ vec3 c = diffuseColor.rgb; float mg = clamp((min(c.r, c.b) - c.g) * 9.0 - 0.25, 0.0, 1.0) * step(c.g * 1.6, c.r);
             diffuseColor.rgb = mix(c, uTeam * clamp(lk_lum(c) / 0.16, 0.45, 1.25), mg); }`;
    n.gradientMap = RAMP_SOFT; // the painted texture already carries shading: only a soft second band
    n.side = THREE.DoubleSide; // the part split leaves open cuts: show the painted inside, not the black ink hull behind it
    return inject(n, { key: 'anime_sc', col, uniforms: { uTeam: { value: new THREE.Color(m.userData.team) } }, light: `
    { float L = lk_lum(outgoingLight), D = lk_lum(diffuseColor.rgb) + 1e-3;
      if (L < D * 0.85) outgoingLight *= vec3(0.9, 0.9, 1.06);                     // cool cel shadow like the reference art
      float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
      outgoingLight += smoothstep(0.68, 0.78, rim) * diffuseColor.rgb * 0.22; }` });
  }
  if (isEye(nm) && kind !== 'eye' && kind !== 'eyewhite') return n;
  const light = kind === 'eye' || kind === 'eyewhite' ? extra : `
    { float L = lk_lum(outgoingLight), D = lk_lum(diffuseColor.rgb) + 1e-3;
      vec2 sp = gl_FragCoord.xy; float hatch = step(0.55, fract((sp.x + sp.y) / 5.0));
      if (L < D * 0.55) outgoingLight *= mix(1.0, 0.78, hatch);                       // hatched shadow
      float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
      outgoingLight += step(0.72, rim) * diffuseColor.rgb * 0.45; }`;
  if (kind === 'strings') n.side = THREE.DoubleSide;
  return inject(n, { key: 'anime_' + kind, col, nrm, light });
}
function plushMat(m, ch) {
  const n = new THREE.MeshPhysicalMaterial({ name: m.name, color: m.color.clone(), roughness: isEye(m.name) ? 0.2 : 1, metalness: 0, transparent: m.transparent, opacity: m.opacity, side: m.side,
    sheen: isEye(m.name) || !ch ? 0 : 1, sheenRoughness: 0.85, sheenColor: new THREE.Color(0xffffff).lerp(m.color, 0.4), clearcoat: isEye(m.name) ? 1 : 0, envMapIntensity: 0.5 });
  if (m.emissive) { n.emissive = m.emissive.clone(); n.emissiveIntensity = (m.emissiveIntensity || 0) * 0.4; }
  if (isEye(m.name)) return n;
  return inject(n, { key: 'plush' + (ch ? 'c' : ''), uniforms: { uSeam: { value: ch ? 1 : 0 } },
    vtx: ch ? 'transformed += objectNormal * 0.008;' : '',
    col: `{ float f = lk_n(vLP * 210.0) * 0.6 + lk_n(vLP * 60.0) * 0.4;                  // felt fibres
            diffuseColor.rgb *= uSeam > 0.5 ? 0.88 + f * 0.22 : 0.95 + f * 0.08;
            float seam = uSeam * (1.0 - step(0.0045, abs(vLP.x))) * step(0.5, fract(vLP.y * 55.0));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, seam); }`,
    nrm: `normal = normalize(normal - normalMatrix * lk_grad(vLP * 160.0) * 0.05);`,
    light: `{ float rim = 1.0 - abs(dot(normalize(normal), normalize(vViewPosition)));
              outgoingLight += pow(rim, 2.5) * diffuseColor.rgb * 0.35; }` });              // fuzzy halo at the edge
}
function furBaseMat(m) {
  const n = new THREE.MeshPhysicalMaterial({ name: m.name, color: m.color.clone(), roughness: isEye(m.name) ? 0.05 : 0.75, metalness: 0, transparent: m.transparent, opacity: m.opacity, side: m.side,
    sheen: isFur(m.name) ? 0.8 : 0, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff), clearcoat: isEye(m.name) ? 1 : 0, envMapIntensity: isEye(m.name) ? 1.4 : 0.8 });
  if (m.emissive) { n.emissive = m.emissive.clone(); n.emissiveIntensity = m.emissiveIntensity || 0; }
  if (!isFur(m.name)) return n;
  return inject(n, { key: 'furbase', col: 'diffuseColor.rgb *= 0.72 + lk_n(vLP * 220.0) * 0.18;' }); // dark undercoat between hairs
}
const SHELLS = 12, FUR_LEN = 0.016;
function furShellMat(base, layer) {
  const n = new THREE.MeshPhysicalMaterial({ name: base.name + '_shell', color: base.color.clone(), roughness: 0.8, sheen: 0.9, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xffffff), envMapIntensity: 0.8 });
  const t = (layer + 1) / SHELLS;
  return inject(n, { key: 'furshell', uniforms: { uT: { value: t }, uLen: { value: FUR_LEN } },
    vtx: `transformed += objectNormal * uT * uLen + vec3(0.0, -1.0, 0.0) * uT * uT * uLen * 0.35;`,   // hairs droop a little
    col: `{ vec3 q = vLP * 240.0; vec3 c = floor(q); vec3 f = fract(q) - 0.5;
            float h = lk_h(c); float r = length(f);
            if (h < uT * 0.75 || r > 0.62 * (1.0 - uT * 0.6)) discard;                        // a strand: thins and thins out toward the tip
            diffuseColor.rgb *= mix(0.78, 1.12, uT); }` });
}
function lowpolyMat(m) {
  const n = new THREE.MeshStandardMaterial({ name: m.name, color: m.color.clone(), roughness: isEye(m.name) ? 0.2 : 0.6, metalness: 0, flatShading: true, transparent: m.transparent, opacity: m.opacity, side: m.side, envMapIntensity: 0.7 });
  if (m.emissive) { n.emissive = m.emissive.clone(); n.emissiveIntensity = m.emissiveIntensity || 0; }
  if (isEye(m.name)) return n;
  return inject(n, { key: 'lowpoly', col: `{ vec3 fn = normalize(cross(dFdx(vLP), dFdy(vLP)));            // one colour chip per facet
     diffuseColor.rgb *= 0.9 + lk_h(floor(fn * 9.0)) * 0.18; }` });
}
function clayMat(m, ch) {
  const n = new THREE.MeshStandardMaterial({ name: m.name, color: m.color.clone().offsetHSL(0, 0.1, -0.02), roughness: isEye(m.name) ? 0.25 : 0.9, metalness: 0, transparent: m.transparent, opacity: m.opacity, side: m.side, envMapIntensity: 0.45 });
  if (m.emissive) { n.emissive = m.emissive.clone(); n.emissiveIntensity = (m.emissiveIntensity || 0) * 0.5; }
  if (isEye(m.name)) return n;
  return inject(n, { key: 'clay' + (ch ? 'c' : ''), uniforms: { uCh: { value: ch ? 1 : 0 } },
    vtx: ch ? 'transformed += objectNormal * ((lk_n(position * 5.0) - 0.5) * 0.045 + (lk_n(position * 13.0) - 0.5) * 0.015);' : '',  // lumpy, hand-shaped surface
    col: 'diffuseColor.rgb *= 0.94 + lk_n(vLP * 18.0) * 0.1;',                                  // smudges
    nrm: `{ vec3 q = vLP * 14.0; float w = lk_n(q) * 6.2831;
            vec3 g = lk_grad(vLP * 9.0) * 0.06 * uCh;
            float ridge = sin((length(vLP.xy * 40.0 + vec2(cos(w), sin(w)) * 3.0)) * 6.0);    // fingerprint ridges
            g += vec3(ridge) * 0.012 * uCh * lk_n(vLP * 5.0);
            normal = normalize(normal - normalMatrix * g); }` });
}

// ---------- geometry ops ----------
const geoDone = new Map();
function partOf(o) { for (let p = o; p; p = p.parent) { const m = /^(head|arm|leg|body|tail|racket)/.exec(p.name || ''); if (m) return m[1]; } return null; }
function shapeGeometry(o) {
  const g = o.geometry; if (geoDone.has(g.uuid)) { o.geometry = geoDone.get(g.uuid); return; }
  let out = g;
  const part = partOf(o), s = PROPS[part];
  if (s && part !== 'racket') { out = g.clone(); out.scale(s[0], s[1], s[2]); }
  if (LOOK === 'lowpoly' && part !== 'racket' && !/^(eye|pupil|blush|nose|mouth)/.test(o.material.name || '')) out = cluster(out, 0.045);
  geoDone.set(g.uuid, out); o.geometry = out;
}
function cluster(g, cell) { // vertex clustering: snap to a grid, then flat facets
  const n = g.index ? g.toNonIndexed() : g.clone();
  const p = n.attributes.position;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, Math.round(p.getX(i) / cell) * cell, Math.round(p.getY(i) / cell) * cell, Math.round(p.getZ(i) / cell) * cell);
  n.deleteAttribute('normal'); n.computeVertexNormals(); return n;
}
const NOINK = new URLSearchParams(location.search).has('noink');
function outlineHull(mesh, color, w) {
  if (NOINK) w = 0.00001;
  // width goes in as a uniform: the shader text is shared by every hull, so a baked-in number would be
  // reused from whichever hull compiled first (the thick stage-prop lines ended up on the characters)
  const o = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  const uW = { value: w };
  // Spellcast characters carry their own smooth 'inkNormal' (welded across uv seams, so the hull never tears)
  const own = !!mesh.geometry.attributes.inkNormal;
  o.onBeforeCompile = (sh) => {
    sh.uniforms.uInkW = uW;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uInkW;' + (own ? '\nattribute vec3 inkNormal;' : ''))
      .replace('#include <begin_vertex>', own ? '#include <begin_vertex>\n transformed += inkNormal * uInkW;' : '#include <begin_vertex>\n transformed += normalize(normal) * uInkW;');
  };
  o.customProgramCacheKey = () => (own ? 'inkhull_own' : 'inkhull');
  // a skinned character needs a skinned hull on the same bones, or the line would stay in the rest pose
  const h = mesh.isSkinnedMesh ? new THREE.SkinnedMesh(mesh.geometry, o) : new THREE.Mesh(mesh.geometry, o);
  if (mesh.isSkinnedMesh) h.bind(mesh.skeleton, mesh.bindMatrix);
  h.userData.isOutline = h.userData.styled = true; h.castShadow = false; h.raycast = () => {}; return h;
}

// ---------- scene walk ----------
const matDone = new Map();
const isCharacter = (o) => { for (let p = o; p; p = p.parent) if (p.name && p.name.startsWith('char_')) return true; return false; };
function convert(m, ch, part) {
  const key = m.uuid + (ch ? 'c' + (LOOK === 'anime' ? part : '') : ''); if (matDone.has(key)) return matDone.get(key);
  const n = keepMaps(LOOK === 'anime' ? animeMat(m, ch, part) : LOOK === 'plush' ? plushMat(m, ch) : LOOK === 'fur' ? furBaseMat(m) : LOOK === 'lowpoly' ? lowpolyMat(m) : clayMat(m, ch), m);
  matDone.set(key, n); return n;
}
const shellMats = new Map();
export function restyle(scene) {
  if (LOOK === 'cg') return;
  const todo = [];
  scene.traverse((o) => { if (o.isMesh && !o.userData.styled && !o.userData.isOutline) todo.push(o); });
  for (const o of todo) {
    o.userData.styled = true;
    const m = o.material;
    if (!m || Array.isArray(m) || !(m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) continue;
    const ch = isCharacter(o);
    if (ch) shapeGeometry(o);
    else if (LOOK === 'lowpoly' && o.geometry.attributes.position.count > 120) {
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const r = o.geometry.boundingSphere.radius;
      if (r < 1.5) { const k = o.geometry.uuid; if (!geoDone.has(k)) geoDone.set(k, cluster(o.geometry, r * 0.45)); o.geometry = geoDone.get(k); }
    }
    o.material = convert(m, ch, ch ? partOf(o) : null);
    if (!ch && LOOK === 'anime' && o.userData.outlineW) o.add(outlineHull(o, new THREE.Color(0x1d2033), o.userData.outlineW)); // stage props get an ink line
    if (!ch || m.transparent) continue;
    if (LOOK === 'anime' && !/^(strings|eye|pupil|blush)/.test(m.name || '')) o.add(outlineHull(o, (m.map || (m.userData && m.userData.team !== undefined)) ? new THREE.Color(0x2b1d1f) : new THREE.Color(m.color).multiplyScalar(0.25).lerp(new THREE.Color(0x14101a), 0.4), (m.map || (m.userData && m.userData.team !== undefined)) ? 0.009 : 0.014));
    if (LOOK === 'plush') o.add(outlineHull(o, new THREE.Color(m.color).multiplyScalar(0.55), 0.004));
    if (LOOK === 'fur' && isFur(m.name)) {
      if (!shellMats.has(m.uuid)) shellMats.set(m.uuid, Array.from({ length: SHELLS }, (_, i) => furShellMat(m, i)));
      for (const sm of shellMats.get(m.uuid)) { const s = new THREE.Mesh(o.geometry, sm); s.userData.styled = s.userData.isOutline = true; s.castShadow = false; s.raycast = () => {}; o.add(s); }
    }
  }
}

// ---------- post + renderer ----------
const V = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }';
const grade = (body) => ({ uniforms: { tDiffuse: { value: null } }, vertexShader: V, fragmentShader: `uniform sampler2D tDiffuse; varying vec2 vUv;
  float hh(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
  void main(){ vec3 c = texture2D(tDiffuse, vUv).rgb; float L = dot(c, vec3(0.2126,0.7152,0.0722)); ${body} gl_FragColor = vec4(max(c, 0.0), 1.0); }` });
const POST = {
  anime: grade('c = mix(vec3(L), c, 1.2);'),
  plush: grade('c = mix(vec3(L), c, 1.05) * vec3(1.04, 1.0, 0.95); c *= mix(0.8, 1.0, smoothstep(0.9, 0.4, length(vUv - 0.5)));'),
  fur: null,
  lowpoly: grade('c = mix(vec3(L), c, 1.12);'),
  clay: grade('c = mix(vec3(L), c, 1.1) * vec3(1.07, 1.0, 0.88); c += (hh(gl_FragCoord.xy) - 0.5) * 0.04; c *= mix(0.62, 1.0, smoothstep(0.85, 0.3, length(vUv - 0.5)));'),
};
export function setupStyle({ renderer, composer, bloom }) {
  if (LOOK === 'cg') return;
  const d = new Uint8Array([85, 85, 85, 255, 255, 255, 255, 255]);
  RAMP2 = new THREE.DataTexture(d, 2, 1); RAMP2.minFilter = RAMP2.magFilter = THREE.NearestFilter; RAMP2.needsUpdate = true;
  RAMP_SOFT = new THREE.DataTexture(new Uint8Array([200, 200, 200, 255, 255, 255, 255, 255]), 2, 1); RAMP_SOFT.minFilter = RAMP_SOFT.magFilter = THREE.NearestFilter; RAMP_SOFT.needsUpdate = true;
  renderer.toneMappingExposure = { anime: 1.05, plush: 1.0, fur: 0.95, lowpoly: 1.0, clay: 1.0 }[LOOK];
  bloom.strength = { anime: 0.1, plush: 0.08, fur: 0.18, lowpoly: 0.06, clay: 0.04 }[LOOK];
  const out = composer.passes[composer.passes.length - 1];
  if (POST[LOOK]) composer.insertPass(new ShaderPass(POST[LOOK]), composer.passes.indexOf(out));
}
export const STYLE = LOOK;
