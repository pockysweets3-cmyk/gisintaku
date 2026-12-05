// Wild Rally — anime stadium around the court (2026-12-02): a horseshoe bowl of stepped stands
// (open at the camera end), a canopy roof and scoreboard over the far stand, floodlight towers,
// umpire chair, player benches with parasols, ad boards, chibi spectators, lollipop trees,
// rounded hills and puffy clouds. Everything is simple flat-coloured geometry so the toon look
// (looks.js) turns it into cel paint; props carry userData.outlineW for an ink line.
import * as THREE from '../vendor/three.module.min.js';

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...o });
const ink = (m, w = 0.04) => { m.userData.outlineW = w; return m; };

// sweep a stepped profile along a 2D path (x,z) with outward normals -> stands
function sweepStands(path, tiers, rise, tread, front) {
  const pos = [], col = [], idx = [];
  const prof = [[0, 0], [0, front]]; // outward offset, height
  for (let t = 0; t < tiers; t++) { const h = front + t * rise, d = 0.35 + t * tread; prof.push([d, h], [d, h + rise]); }
  const last = prof[prof.length - 1]; prof.push([last[0] + tread, last[1]], [last[0] + tread, 0]);
  const cTread = [new THREE.Color(0x3d6fd6), new THREE.Color(0x4f86ea)], cRiser = new THREE.Color(0xf4f6ff), cFront = new THREE.Color(0x1f3f9a);
  const crowd = [];
  for (let i = 0; i < path.length; i++) {
    const [x, z, nx, nz] = path[i];
    for (const [d, h] of prof) { pos.push(x + nx * d, h, z + nz * d); }
  }
  const P = prof.length;
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < P - 1; k++) {
    const a = i * P + k, b = a + 1, c = a + P, d = c + 1; idx.push(a, c, b, b, c, d);
  }
  // colours per vertex (by which segment of the profile it starts)
  for (let i = 0; i < path.length; i++) for (let k = 0; k < P; k++) {
    const c = k < 2 ? cFront : k % 2 === 0 ? cRiser : cTread[(k >> 1) % 2]; col.push(c.r, c.g, c.b);
  }
  // crowd seats along each tread
  for (let i = 0; i < path.length; i += 1) for (let t = 0; t < tiers; t++) {
    if (Math.random() < 0.18) continue;
    const [x, z, nx, nz] = path[i]; const d = 0.35 + t * tread + tread * 0.5, h = front + t * rise + rise;
    crowd.push(new THREE.Vector3(x + nx * d + (Math.random() - 0.5) * 0.15, h, z + nz * d));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, M(0xffffff, { vertexColors: true, side: THREE.DoubleSide, flatShading: true }));
  mesh.receiveShadow = true;
  return { mesh, crowd };
}

// rounded-rectangle horseshoe around the court, open at +z (the camera end)
function horseshoe(ax, az, r, step) {
  const pts = [];
  const seg = (x0, z0, x1, z1, nx, nz) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / step)); for (let i = 0; i < n; i++) { const t = i / n; pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, nx, nz]); } };
  const arc = (cx, cz, a0, a1) => { const n = Math.max(2, Math.round((Math.abs(a1 - a0) * r) / step)); for (let i = 0; i < n; i++) { const a = a0 + (a1 - a0) * (i / n); pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r, Math.cos(a), Math.sin(a)]); } };
  seg(-ax, az * 0.62, -ax, -az + r, -1, 0);           // left side, from near the camera to the far corner
  arc(-ax + r, -az + r, Math.PI, Math.PI * 1.5);      // far-left corner
  seg(-ax + r, -az, ax - r, -az, 0, -1);               // far end
  arc(ax - r, -az + r, Math.PI * 1.5, Math.PI * 2);    // far-right corner
  seg(ax, -az + r, ax, az * 0.62, 1, 0);               // right side
  pts.push([ax, az * 0.62, 1, 0]);
  return pts;
}

function adTexture(cols, word) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 64; const x = cv.getContext('2d');
  const w = 512 / cols.length;
  cols.forEach((c, i) => { x.fillStyle = c; x.fillRect(i * w, 0, w, 64); x.fillStyle = 'rgba(255,255,255,.95)'; x.font = '900 30px "Dela Gothic One", system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(word, i * w + w / 2, 34); });
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
function scoreTexture() {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const x = cv.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#1b2b6b'); g.addColorStop(1, '#0d1638'); x.fillStyle = g; x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#ffd23f'; x.font = '900 64px "Dela Gothic One", system-ui, sans-serif'; x.textAlign = 'center'; x.fillText('WILD RALLY', 256, 100);
  x.fillStyle = '#ff5e7a'; x.fillRect(96, 140, 140, 70); x.fillStyle = '#6fd3ff'; x.fillRect(276, 140, 140, 70);
  x.fillStyle = '#fff'; x.font = '900 56px system-ui'; x.fillText('VS', 256, 195);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildStadium(g, COURT, R = Math.random) {
  const ax = COURT.DHW + 7.2, az = COURT.HL + 7.2;
  const path = horseshoe(ax, az, 5.5, 0.85);
  const { mesh: stands, crowd } = sweepStands(path, 7, 0.62, 0.95, 1.25);
  g.add(stands);
  // ad boards on the front wall of the stands, plus low boards behind each baseline
  const ad = new THREE.MeshBasicMaterial({ map: adTexture(['#ff5e7a', '#2e7bff'], 'WILD RALLY') });
  for (const s of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(2 * COURT.DHW + 6, 0.9, 0.15), [M(0xffffff), M(0xffffff), M(0xffffff), M(0xffffff), ad, ad]);
    b.material[4].map.repeat.set(3, 1); b.position.set(0, 0.45, s * (COURT.HL + 5.2)); g.add(b);
  }
  // canopy roof over the far stand: a sloped sheet, high at the court edge, on a row of pillars
  const roof = new THREE.Mesh(new THREE.BoxGeometry(2 * ax - 2, 0.25, 8.5), M(0xffffff)); roof.position.set(0, 9, -az - 3.2); roof.rotation.x = -0.15; g.add(ink(roof, 0.05));
  const edge = new THREE.Mesh(new THREE.BoxGeometry(2 * ax - 2, 0.4, 0.4), M(0xff5e7a)); edge.position.set(0, 9.65, -az + 1.05); g.add(ink(edge));
  for (let i = -3; i <= 3; i++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 8.6, 10), M(0xe8ecf8)); p.position.set(i * (ax - 3) / 3, 4.3, -az - 6.2); g.add(ink(p)); }
  // scoreboard above the far stand
  const sb = new THREE.Group(); sb.position.set(0, 12.6, -az - 5.6);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(8.6, 4.6, 0.6), M(0x232a48)); sb.add(ink(frame, 0.06));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(8, 4), new THREE.MeshBasicMaterial({ map: scoreTexture() })); screen.position.z = 0.31; sb.add(screen);
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 4, 0.4), M(0x232a48)); leg.position.set(s * 3, -4.2, -0.1); sb.add(ink(leg)); }
  g.add(sb);
  // floodlight towers in the four corners
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const tw = new THREE.Group(); tw.position.set(sx * (ax + 3.2), 0, sz * (az + (sz > 0 ? -2 : 3)));
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.38, 16, 10), M(0xdfe5f5)); pole.position.y = 8; tw.add(ink(pole));
    const head = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 0.5), M(0x2b3150)); head.position.set(0, 16.4, 0); head.lookAt(new THREE.Vector3(-sx * 20, 0, -sz * 30)); tw.add(ink(head));
    const lamps = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.2), new THREE.MeshBasicMaterial({ color: 0xfffbe0 })); lamps.position.copy(head.position); lamps.quaternion.copy(head.quaternion); lamps.translateZ(0.26); tw.add(lamps);
    g.add(tw);
  }
  // umpire chair at the net
  const ump = new THREE.Group(); ump.position.set(-(COURT.DHW + 1.3), 0, 0);
  const legM = M(0x2d6b4a);
  for (const [lx, lz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 8), legM); l.position.set(lx, 1.1, lz); ump.add(ink(l, 0.025)); }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.95), M(0x2d6b4a)); seat.position.y = 2.2; ump.add(ink(seat));
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.8, 0.1), M(0x2d6b4a)); back.position.set(-0.45, 2.6, 0); back.rotation.y = Math.PI / 2; ump.add(ink(back));
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.9, 0.35, 24, 1, true), M(0xffffff, { side: THREE.DoubleSide })); shade.position.y = 3.35; ump.add(ink(shade, 0.03));
  g.add(ump);
  // benches with parasols on the other side
  for (const s of [-1, 1]) {
    const bench = new THREE.Group(); bench.position.set(COURT.DHW + 1.6, 0, s * 1.8);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 1.8), M(s < 0 ? 0xff5e7a : 0x6fd3ff)); top.position.y = 0.5; bench.add(ink(top, 0.025));
    for (const lz of [-0.7, 0.7]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.08), M(0xf4f6ff)); l.position.set(0, 0.25, lz); bench.add(l); }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 8), M(0xffffff)); pole.position.set(0.45, 1.2, 0); bench.add(pole);
    const umb = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.45, 8, 1, true), M(s < 0 ? 0xff5e7a : 0x6fd3ff, { side: THREE.DoubleSide })); umb.position.set(0.45, 2.45, 0); bench.add(ink(umb, 0.03));
    g.add(bench);
  }
  // lollipop trees and rounded hills
  const leafCols = [0x37b34a, 0x48c35a, 0x2e9e46];
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + R() * 0.1, rr = 36 + R() * 9;
    const tr = new THREE.Group(); tr.position.set(Math.cos(a) * rr, 0, Math.sin(a) * rr * 1.1);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.4, 2.6, 8), M(0x8a5a36)); trunk.position.y = 1.3; tr.add(trunk);
    const s = 2.2 + R() * 1.3;
    const crown = new THREE.Mesh(new THREE.SphereGeometry(s, 20, 14), M(leafCols[i % 3])); crown.position.y = 2.4 + s * 0.85; tr.add(ink(crown, 0.08));
    g.add(tr);
  }
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3, rr = 78 + R() * 12, s = 18 + R() * 14;
    const h = new THREE.Mesh(new THREE.SphereGeometry(s, 24, 12), M(i % 2 ? 0x7ccf6a : 0x66bf5c)); h.scale.y = 0.42; h.position.set(Math.cos(a) * rr, -2, Math.sin(a) * rr); g.add(h);
  }
  // puffy clouds
  const cloudM = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, emissive: 0xdfe9ff, emissiveIntensity: 0.35 });
  for (let i = 0; i < 9; i++) {
    const cl = new THREE.Group(); const a = R() * Math.PI * 2, rr = 70 + R() * 40;
    cl.position.set(Math.cos(a) * rr, 26 + R() * 16, -Math.abs(Math.sin(a)) * rr - 10);
    for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.SphereGeometry(3 + R() * 3, 16, 10), cloudM); b.position.set((k - 2) * 3.6, (R() - 0.3) * 2, R() * 2); b.scale.y = 0.8; cl.add(b); }
    g.add(cl);
  }
  return crowd;
}

// chibi spectators: a round body + a big head per seat, two instanced meshes that bounce together
export function buildCrowd(g, seats, lite = false) {
  const cols = [0xffd23f, 0xff5e7a, 0x6fd3ff, 0xffffff, 0x9bff7a, 0xff9a3d, 0xc79bff, 0x8a5a36, 0xf2c79b];
  // phones: far fewer triangles per fan (they are small on screen anyway)
  const body = new THREE.InstancedMesh(lite ? new THREE.CapsuleGeometry(0.2, 0.18, 2, 6) : new THREE.CapsuleGeometry(0.2, 0.18, 4, 10), M(0xffffff), seats.length);
  const head = new THREE.InstancedMesh(lite ? new THREE.SphereGeometry(0.23, 8, 6) : new THREE.SphereGeometry(0.23, 14, 10), M(0xffffff), seats.length);
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  seats.forEach((p, i) => {
    m4.makeTranslation(p.x, p.y + 0.3, p.z); body.setMatrixAt(i, m4); body.setColorAt(i, c.set(cols[i % cols.length]));
    m4.makeTranslation(p.x, p.y + 0.72, p.z); head.setMatrixAt(i, m4); head.setColorAt(i, c.set(cols[(i * 7 + 3) % cols.length]));
  });
  g.add(body); g.add(head);
  return { body, head };
}
