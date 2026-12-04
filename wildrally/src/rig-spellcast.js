// Wild Rally — give a one-piece Spellcast3D character mesh the skeleton the game animates
// (body > head / armR / armL / leg1 / leg-1, racket in the right hand). The mesh stays ONE closed surface
// (tools/rebake_glb.py) and is skinned to six bones; the joints are found from the shape itself:
//   neck  = the narrowest slice between torso and head
//   hips  = where a gap opens between the two legs
//   arms  = beyond the first empty gap left/right of the torso, between hips and neck
// Weights fade across each joint over a few cm, so the surface bends there and never opens.
import * as THREE from '../vendor/three.module.min.js';

export const TARGET_H = 1.16; // same height as the chibi Blender models
// the models come pre-rebuilt as one closed smooth surface (tools/rebake_glb.py)
export const DROP_FOLDS = false; // drop triangles wound against the model's own normals

function mergedGeometry(root) {
  // collect every mesh into one non-indexed geometry with position/normal/uv, in root space
  const pos = [], nor = [], uv = []; let material = null;
  root.updateMatrixWorld(true);
  root.traverse((m) => {
    if (!m.isMesh) return;
    material = material || m.material;
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    // quantized glTF (int16 positions/normals, uint16 uvs): turn every attribute back into plain floats first
    for (const name of ['position', 'normal', 'uv']) {
      const a = g.attributes[name]; if (!a || a.array instanceof Float32Array && !a.isInterleavedBufferAttribute) continue;
      const f = new Float32Array(a.count * a.itemSize);
      for (let i = 0; i < a.count; i++) { f[i * a.itemSize] = a.getX(i); if (a.itemSize > 1) f[i * a.itemSize + 1] = a.getY(i); if (a.itemSize > 2) f[i * a.itemSize + 2] = a.getZ(i); }
      g.setAttribute(name, new THREE.BufferAttribute(f, a.itemSize));
    }
    g.applyMatrix4(m.matrixWorld);
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const x of g.attributes.position.array) pos.push(x); for (const x of g.attributes.normal.array) nor.push(x);
    if (g.attributes.uv) for (const x of g.attributes.uv.array) uv.push(x); else for (let i = 0; i < g.attributes.position.count; i++) uv.push(0, 0);
  });
  const P = new Float32Array(pos), N = new Float32Array(nor), U = new Float32Array(uv);
  // generated meshes come with some triangles wound backwards: turn each one to agree with its
  // vertex normals (they point outwards), or it is culled and the ink hull shows through as black shards
  let flipped = 0; const flipMask = new Uint8Array(P.length / 9);
  for (let i = 0; i < P.length; i += 9) {
    const ex = P[i + 3] - P[i], ey = P[i + 4] - P[i + 1], ez = P[i + 5] - P[i + 2];
    const fx = P[i + 6] - P[i], fy = P[i + 7] - P[i + 1], fz = P[i + 8] - P[i + 2];
    const cx = ey * fz - ez * fy, cy = ez * fx - ex * fz, cz = ex * fy - ey * fx;
    const nx = N[i] + N[i + 3] + N[i + 6], ny = N[i + 1] + N[i + 4] + N[i + 7], nz = N[i + 2] + N[i + 5] + N[i + 8];
    if (cx * nx + cy * ny + cz * nz < 0) {
      flipped++; flipMask[i / 9] = 1;
      for (const A of [P, N]) for (let k = 0; k < 3; k++) { const t = A[i + 3 + k]; A[i + 3 + k] = A[i + 6 + k]; A[i + 6 + k] = t; }
      const j = (i / 9) * 6; for (let k = 0; k < 2; k++) { const t = U[j + 2 + k]; U[j + 2 + k] = U[j + 4 + k]; U[j + 4 + k] = t; }
    }
  }
  return { pos: P, nor: N, uv: U, material, flipped, flipMask };
}

// x-occupancy of the surface in a y band: every triangle that touches the band marks the bins it spans
// (vertices alone are too sparse and leave false gaps), as counts in nb bins over [-W, W]
function occupancy(P, y0, y1, W, nb) {
  const occ = new Uint16Array(nb);
  for (let i = 0; i < P.length; i += 9) {
    const ya = P[i + 1], yb = P[i + 4], yc = P[i + 7];
    if (Math.max(ya, yb, yc) < y0 || Math.min(ya, yb, yc) >= y1) continue;
    const xa = Math.min(P[i], P[i + 3], P[i + 6]), xb = Math.max(P[i], P[i + 3], P[i + 6]);
    const b0 = Math.max(0, Math.floor(((xa + W) / (2 * W)) * nb)), b1 = Math.min(nb - 1, Math.floor(((xb + W) / (2 * W)) * nb));
    for (let b = b0; b <= b1; b++) occ[b]++;
  }
  return occ;
}

// The mesh arrives as a triangle soup split at every UV seam: weld corners by position so every point gets
// one smooth normal and one set of skin weights (otherwise the seams would split open when the bones move).
function weld(P) {
  const map = new Map(), V = [], idx = new Uint32Array(P.length / 3);
  for (let c = 0; c < idx.length; c++) {
    const k = P[c * 3].toFixed(5) + ',' + P[c * 3 + 1].toFixed(5) + ',' + P[c * 3 + 2].toFixed(5);
    let id = map.get(k);
    if (id === undefined) { id = V.length / 3; map.set(k, id); V.push(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]); }
    idx[c] = id;
  }
  return { V: new Float32Array(V), idx };
}



export function rigSpellcast(src, { yaw = 0 } = {}) {
  let { pos: P, nor: N, uv: U, material, flipped, flipMask } = mergedGeometry(src);
  // normalise: optional yaw so the face looks at +z, feet on y=0, centred, height TARGET_H
  const rot = new THREE.Matrix4().makeRotationY(yaw);
  const v = new THREE.Vector3();
  for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).applyMatrix4(rot); P[i] = v.x; P[i + 1] = v.y; P[i + 2] = v.z; v.set(N[i], N[i + 1], N[i + 2]).applyMatrix4(rot); N[i] = v.x; N[i + 1] = v.y; N[i + 2] = v.z; }
  const box = new THREE.Box3(); for (let i = 0; i < P.length; i += 3) box.expandByPoint(v.set(P[i], P[i + 1], P[i + 2]));
  const s = TARGET_H / (box.max.y - box.min.y), cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2;
  for (let i = 0; i < P.length; i += 3) { P[i] = (P[i] - cx) * s; P[i + 1] = (P[i + 1] - box.min.y) * s; P[i + 2] = (P[i + 2] - cz) * s; }
  const H = TARGET_H, W = Math.max(box.max.x - box.min.x, 0.01) * s * 0.5 + 0.01;

  // neck: narrowest slice (by occupied width) between 0.36H and 0.64H (long ears push the head up)
  const NB = 64, slices = 30;
  const width = (y0, y1) => { const o = occupancy(P, y0, y1, W, NB); let a = -1, b = -1; for (let k = 0; k < NB; k++) if (o[k]) { if (a < 0) a = k; b = k; } return a < 0 ? 0 : (b - a + 1) / NB * 2 * W; };
  let neckY = 0.55 * H, best = Infinity;
  for (let k = 0; k < slices; k++) { const y = H * (0.36 + 0.28 * k / slices); const w = width(y, y + H * 0.02); if (w > 0 && w < best) { best = w; neckY = y; } }
  // hips: highest slice below 0.40H whose middle bin is empty (gap between the legs)
  let hipY = 0.22 * H;
  for (let k = 0; k < 40; k++) {
    const y = H * (0.40 - k * 0.008); const o = occupancy(P, y, y + H * 0.015, W, NB);
    const mid = NB / 2; if (!o[mid - 1] && !o[mid]) { hipY = y; break; }
  }
  // arms: in the torso band, walk out from the middle to the first empty bin on each side (median over slices)
  const edgesL = [], edgesR = [];
  for (let k = 1; k < 9; k++) {
    const y = hipY + (neckY - hipY) * (k / 10); const o = occupancy(P, y, y + H * 0.02, W, NB);
    let r = NB / 2; while (r < NB && o[r]) r++; let l = NB / 2 - 1; while (l >= 0 && o[l]) l--;
    if (r < NB - 1) edgesR.push(((r + 0.5) / NB) * 2 * W - W); if (l > 0) edgesL.push(((l + 0.5) / NB) * 2 * W - W);
  }
  const med = (a, d) => (a.length ? a.sort((x, y) => x - y)[Math.floor(a.length / 2)] : d);
  const torsoR = med(edgesR, W * 0.55), torsoL = med(edgesL, -W * 0.55);

  // ONE surface, ONE skeleton: the model stays a single closed mesh and six bones bend it. Nothing is cut,
  // so no joint can open and show through when a limb moves (the old cut-into-parts rig did).
  const { V, idx } = weld(P); const nc = idx.length, nv = V.length / 3;
  // one smooth normal per welded point (averaged across uv seams): shading and the ink hull stay seamless
  const VN = new Float32Array(V.length);
  for (let c = 0; c < nc; c++) for (let k = 0; k < 3; k++) VN[idx[c] * 3 + k] += N[c * 3 + k];
  for (let i = 0; i < VN.length; i += 3) { const l = Math.hypot(VN[i], VN[i + 1], VN[i + 2]) || 1; VN[i] /= l; VN[i + 1] /= l; VN[i + 2] /= l; }

  // skin weights: each region follows its bone, and across each joint the weight fades over a few cm,
  // so the surface bends there instead of breaking
  const BONES = ['body', 'head', 'armR', 'armL', 'leg1', 'leg-1'];
  const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bNeck = 0.035, bHip = 0.035, bArm = 0.03, bMid = 0.02;
  // which points really belong to an arm / a leg: beyond the torso edge there can also be a tail or the
  // side of a shell, so take connected lumps of the surface and keep the frontmost lump on each side as
  // the arm, and the lumps that reach the floor as the legs. Weights then only go to points inside their range.
  const nbr = Array.from({ length: nv }, () => []);
  for (let c = 0; c < nc; c += 3) { const a = idx[c], b = idx[c + 1], d = idx[c + 2]; nbr[a].push(b, d); nbr[b].push(a, d); nbr[d].push(a, b); }
  const lumps = (inRegion) => {
    const lab = new Int32Array(nv).fill(-1), out = [];
    for (let i = 0; i < nv; i++) {
      if (lab[i] >= 0 || !inRegion(i)) continue;
      const L = { verts: [i], box: new THREE.Box3(), z: 0 }; lab[i] = out.length;
      for (let q = 0; q < L.verts.length; q++) for (const j of nbr[L.verts[q]]) if (lab[j] < 0 && inRegion(j)) { lab[j] = out.length; L.verts.push(j); }
      for (const j of L.verts) { L.box.expandByPoint(v.set(V[j * 3], V[j * 3 + 1], V[j * 3 + 2])); L.z += V[j * 3 + 2]; }
      L.z /= L.verts.length; out.push(L);
    }
    return out;
  };
  const inside = (box, i) => box && !box.isEmpty() && box.containsPoint(v.set(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]));
  const inBand = (i) => V[i * 3 + 1] > hipY - bHip && V[i * 3 + 1] < neckY + bNeck;
  const armRange = (side) => {
    const ls = lumps((i) => inBand(i) && (side > 0 ? V[i * 3] > torsoR + bArm * 0.5 : V[i * 3] < torsoL - bArm * 0.5)).filter((L) => L.verts.length >= 12);
    if (!ls.length) return null;
    const best = ls.reduce((a, b) => (b.z > a.z ? b : a));
    return best.box.clone().expandByScalar(0.025);
  };
  const legRange = lumps((i) => V[i * 3 + 1] < hipY - bHip * 0.5).filter((L) => L.box.min.y < 0.1 && L.verts.length >= 12)
    .reduce((b, L) => b.union(L.box), new THREE.Box3()).expandByScalar(0.02);
  let armRangeL = armRange(1), armRangeR = armRange(-1);
  // the bodies are near-symmetric: an arm that was not found, or whose lump is far bigger than the other
  // arm's, or much deeper front-to-back (it ran into a shell or the body), takes the other arm's range mirrored
  const mirror = (b) => new THREE.Box3(new THREE.Vector3(-b.max.x, b.min.y, b.min.z), new THREE.Vector3(-b.min.x, b.max.y, b.max.z));
  const vol = (b) => { const d = b.getSize(new THREE.Vector3()); return d.x * d.y * d.z; };
  if (!armRangeL && armRangeR) armRangeL = mirror(armRangeR);
  else if (!armRangeR && armRangeL) armRangeR = mirror(armRangeL);
  else if (armRangeL && armRangeR) {
    const depth = (b) => b.max.z - b.min.z; // an arm is short front-to-back; a shell side is deep
    if (vol(armRangeL) > 1.5 * vol(armRangeR) || depth(armRangeL) > 1.4 * depth(armRangeR)) armRangeL = mirror(armRangeR);
    else if (vol(armRangeR) > 1.5 * vol(armRangeL) || depth(armRangeR) > 1.4 * depth(armRangeL)) armRangeR = mirror(armRangeL);
  }
  // head: the biggest lump above the neck (a shell or a hood that reaches up there stays with the body)
  const headLumps = lumps((i) => V[i * 3 + 1] > neckY + bNeck * 0.5);
  // head: a column around the top of the biggest lump above the neck, down through the neck (a shell or hood that reaches up beside or behind the head stays with the body)
  let headBall = null;
  if (headLumps.length) {
    const hl = headLumps.reduce((a, b) => (b.verts.length > a.verts.length ? b : a));
    const top = hl.box.max.y, cut = neckY + (top - neckY) * 0.45, c = new THREE.Vector3(); let n = 0;
    for (const j of hl.verts) if (V[j * 3 + 1] > cut) { c.x += V[j * 3]; c.y += V[j * 3 + 1]; c.z += V[j * 3 + 2]; n++; }
    if (n) { c.divideScalar(n); let r = 0; for (const j of hl.verts) if (V[j * 3 + 1] > cut) r = Math.max(r, Math.hypot(V[j * 3] - c.x, V[j * 3 + 2] - c.z)); headBall = { c, r: r * 1.12 }; }
  }
  // in front of the head's centre everything within its width is head (faces point forward, and long ears
  // pull the centre back); behind it only what lies within the radius (a shell or hood sits behind)
  const inHead = (i) => {
    if (!headBall) return true; const { c, r } = headBall, dx = V[i * 3] - c.x, dz = V[i * 3 + 2] - c.z;
    return Math.abs(dx) < r && (dz > 0 || Math.hypot(dx, dz) < r);
  };
  const SI = new Uint16Array(nv * 4), SW = new Float32Array(nv * 4);
  const armBox = { armR: new THREE.Box3(), armL: new THREE.Box3() }, legX = { leg1: [0, 0], 'leg-1': [0, 0] };
  const w = new Float32Array(6);
  for (let i = 0; i < nv; i++) {
    const x = V[i * 3], y = V[i * 3 + 1];
    const h = inHead(i) ? sm(neckY - bNeck, neckY + bNeck, y) : 0; // head
    const aL = inside(armRangeL, i) ? sm(torsoR - bArm, torsoR + bArm, x) : 0; // arms: beyond the torso edge, in the arm's range
    const aR = inside(armRangeR, i) ? 1 - sm(torsoL - bArm, torsoL + bArm, x) : 0;
    const arm = Math.min(1, aL + aR);
    const below = inside(legRange, i) ? 1 - sm(hipY - bHip, hipY + bHip, y) : 0; // legs: under the hips, in the legs' range
    const side = sm(-bMid, bMid, x);                               // leg1 is the +x leg
    const rest = 1 - h;
    w[0] = rest * (1 - arm) * (1 - below);
    w[1] = h;
    w[2] = rest * (arm > 0 ? aR / (aL + aR) * arm : 0);
    w[3] = rest * (arm > 0 ? aL / (aL + aR) * arm : 0);
    w[4] = rest * (1 - arm) * below * side;
    w[5] = rest * (1 - arm) * below * (1 - side);
    // keep the 4 biggest
    const ord = [0, 1, 2, 3, 4, 5].sort((p, q) => w[q] - w[p]).slice(0, 4);
    let sum = 0; for (const k of ord) sum += w[k];
    ord.forEach((k, j) => { SI[i * 4 + j] = k; SW[i * 4 + j] = sum > 0 ? w[k] / sum : (j === 0 ? 1 : 0); });
    const top = ord[0];
    if (top === 2 || top === 3) armBox[BONES[top]].expandByPoint(v.set(x, y, V[i * 3 + 2]));
    if (top === 4 || top === 5) { const lx = legX[BONES[top]]; lx[0] += x; lx[1]++; }
  }
  // joints
  const pivots = {
    head: new THREE.Vector3(0, neckY, 0),
    leg1: new THREE.Vector3(legX.leg1[1] ? legX.leg1[0] / legX.leg1[1] : 0.1, hipY, 0),
    'leg-1': new THREE.Vector3(legX['leg-1'][1] ? legX['leg-1'][0] / legX['leg-1'][1] : -0.1, hipY, 0),
    armL: new THREE.Vector3(torsoR, armBox.armL.isEmpty() ? neckY - 0.05 : armBox.armL.max.y - 0.03, 0),
    armR: new THREE.Vector3(torsoL, armBox.armR.isEmpty() ? neckY - 0.05 : armBox.armR.max.y - 0.03, 0),
  };

  // geometry: per corner (uv seams stay split), but position, normal and weights come from the welded point,
  // so the two sides of a seam always move together
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(nc * 3), nor = new Float32Array(nc * 3), si = new Uint16Array(nc * 4), sw = new Float32Array(nc * 4);
  for (let c = 0; c < nc; c++) {
    const vi = idx[c];
    for (let k = 0; k < 3; k++) { pos[c * 3 + k] = V[vi * 3 + k]; nor[c * 3 + k] = VN[vi * 3 + k]; }
    for (let k = 0; k < 4; k++) { si[c * 4 + k] = SI[vi * 4 + k]; sw[c * 4 + k] = SW[vi * 4 + k]; }
  }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('inkNormal', new THREE.BufferAttribute(nor, 3)); // the ink hull follows the smooth normals
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
  g.computeBoundingSphere(); g.computeBoundingBox();

  // bones keep the part names the game animates (body > head / armR / armL / leg1 / leg-1)
  const bodyBone = new THREE.Bone(); bodyBone.name = 'body';
  const limbs = {};
  for (const k of BONES.slice(1)) { const b = new THREE.Bone(); b.name = k; b.position.copy(pivots[k]); bodyBone.add(b); limbs[k] = b; }
  const mesh = new THREE.SkinnedMesh(g, material); mesh.name = 'sc_skin'; mesh.castShadow = true;
  const rig = new THREE.Group(); rig.name = 'sc_rig'; rig.add(mesh); rig.add(bodyBone);
  rig.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([bodyBone, ...BONES.slice(1).map((k) => limbs[k])]));
  const handY = armBox.armR.isEmpty() ? -0.2 : armBox.armR.min.y - pivots.armR.y + 0.04;
  const bx = (b) => (b ? [b.min.toArray().map((q) => +q.toFixed(2)), b.max.toArray().map((q) => +q.toFixed(2))] : null);
  return { body: rig, limbs, handY, stats: { flipped, verts: nv, neckY, hipY, torsoL, torsoR, tris: nc / 3, armL: bx(armRangeL), armR: bx(armRangeR), head: headBall && [headBall.c.toArray().map((q) => +q.toFixed(2)), +headBall.r.toFixed(2)], zRange: [g.boundingBox.min.z, g.boundingBox.max.z].map((q) => +q.toFixed(2)) } };
}

// racket: scale the generated racket to ~0.6m, grip end at the hand, head up
export function rigRacket(src) {
  const { pos: P, nor: N, uv: U, material } = mergedGeometry(src);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.computeBoundingBox(); const b = g.boundingBox, h = b.max.y - b.min.y;
  const s = 0.62 / h; g.translate(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2); g.scale(s, s, s); g.translate(0, -0.12, 0);
  g.computeBoundingSphere();
  const racket = new THREE.Group(); racket.name = 'racket';
  const m = new THREE.Mesh(g, material); m.name = 'racket_frame'; m.castShadow = true; racket.add(m);
  return racket;
}

// clean anime racket (the generated one had muddy strings): yellow oval frame, see-through string grid, black grip
let STR_TEX = null;
export function animeRacket(color = 0xffd21f) {
  if (!STR_TEX) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
    x.strokeStyle = 'rgba(255,255,255,0.95)'; x.lineWidth = 2.2;
    for (let i = 4; i < 128; i += 10) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 128); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(128, i); x.stroke(); }
    STR_TEX = new THREE.CanvasTexture(cv); STR_TEX.colorSpace = THREE.SRGBColorSpace;
  }
  const g = new THREE.Group(); g.name = 'racket';
  const fm = new THREE.MeshStandardMaterial({ color, roughness: 0.5, name: 'racketFrame' });
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.022, 10, 40), fm);
  frame.name = 'racket_frame'; frame.scale.set(1, 1.3, 1); frame.position.y = 0.36; frame.castShadow = true; g.add(frame);
  const str = new THREE.Mesh(new THREE.CircleGeometry(0.148, 32), new THREE.MeshBasicMaterial({ map: STR_TEX, transparent: true, alphaTest: 0.3, side: THREE.DoubleSide, depthWrite: true }));
  str.name = 'racket_strings'; str.scale.set(1, 1.3, 1); str.position.y = 0.36; g.add(str);
  for (const sx of [-1, 1]) { // throat
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.17, 8), fm);
    t.position.set(sx * 0.04, 0.1, 0); t.rotation.z = sx * 0.33; t.castShadow = true; g.add(t);
  }
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.024, 0.2, 10), new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.7, name: 'grip' }));
  grip.position.y = -0.04; grip.castShadow = true; g.add(grip);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.025, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, name: 'gripCap' }));
  cap.position.y = -0.145; g.add(cap);
  return g;
}
