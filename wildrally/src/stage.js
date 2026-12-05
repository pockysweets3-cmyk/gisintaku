// Wild Rally — anime stadium around the court (2026-12-02): a horseshoe bowl of stepped stands
// (open at the camera end), a canopy roof and scoreboard over the far stand, floodlight towers,
// umpire chair, player benches with parasols, ad boards, chibi spectators, lollipop trees,
// rounded hills and puffy clouds. Everything is simple flat-coloured geometry so the toon look
// (looks.js) turns it into cel paint; props carry userData.outlineW for an ink line.
import * as THREE from '../vendor/three.module.min.js';

const MCACHE = new Map(); // plain colours are shared, so still props can be merged into few meshes
const M = (c, o) => { if (o) return new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, ...o }); if (!MCACHE.has(c)) MCACHE.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 })); return MCACHE.get(c); };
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

// ---------------- the house (2026-12-05): the court stands in a big living room ----------------
// Everyday furniture at its real size around a normal court: wooden floor, papered walls with tall
// windows and curtains, a wall TV showing the scoreboard, bookshelves, sofas and armchairs (the
// spectators sit on them), rugs, coffee tables, potted plants, lamps and a high ceiling with lights.
// Walls and ceiling are one-sided planes facing in, so a camera outside the room sees straight through.
function canvasTex(w, h, draw, rep) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (rep) t.repeat.set(rep[0], rep[1]); t.anisotropy = 4; return t;
}
const woodTex = (rep) => canvasTex(256, 256, (x, w, h) => { // light oak planks
  const cols = ['#c8955c', '#bf8a52', '#d0a068', '#c48f57'];
  for (let r = 0; r < 8; r++) for (let k = 0; k < 3; k++) {
    const off = (r % 2) * 40 + k * 110 - 30; x.fillStyle = cols[(r * 3 + k) % 4]; x.fillRect(off, r * 32, 110, 32);
    x.fillStyle = 'rgba(80,45,20,.10)'; for (let s = 0; s < 4; s++) x.fillRect(off + 8, r * 32 + 6 + s * 6, 90, 1);
    x.fillStyle = 'rgba(70,40,18,.55)'; x.fillRect(off, r * 32, 2, 32);
  }
  x.fillStyle = 'rgba(70,40,18,.5)'; for (let r = 0; r <= 8; r++) x.fillRect(0, r * 32, w, 2);
}, rep);
const paperTex = (rep) => canvasTex(128, 128, (x, w, h) => { // cream wallpaper, soft stripes and little dots
  x.fillStyle = '#f6ead2'; x.fillRect(0, 0, w, h);
  x.fillStyle = '#efdcbc'; x.fillRect(0, 0, 40, h);
  x.fillStyle = '#e7c98f'; for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(84, 16 + i * 32, 4, 0, 7); x.fill(); }
}, rep);

function sofa(g, x, z, rotY, len, col, seats) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = rotY;
  const base = new THREE.Mesh(new THREE.BoxGeometry(len, 0.45, 1.0), M(col)); base.position.y = 0.3; s.add(ink(base, 0.03));
  const back = new THREE.Mesh(new THREE.BoxGeometry(len, 0.75, 0.28), M(col)); back.position.set(0, 0.8, -0.38); s.add(ink(back, 0.03));
  for (const sx of [-1, 1]) { const arm = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.62, 1.0), M(col)); arm.position.set(sx * (len / 2 - 0.13), 0.55, 0); s.add(ink(arm, 0.03)); }
  const n = Math.max(1, Math.round((len - 0.5) / 0.75)), cw = (len - 0.55) / n;
  const cush = M(new THREE.Color(col).offsetHSL(0, -0.05, 0.08).getHex());
  for (let i = 0; i < n; i++) {
    const cx = -len / 2 + 0.27 + cw * (i + 0.5);
    const c = new THREE.Mesh(new THREE.BoxGeometry(cw - 0.05, 0.16, 0.8), cush); c.position.set(cx, 0.6, 0.05); s.add(c);
    if (seats) { const p = new THREE.Vector3(cx, 0.68, 0.05).applyMatrix4(new THREE.Matrix4().makeRotationY(rotY)); seats.push({ x: x + p.x, y: 0.42, z: z + p.z }); }
  }
  for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.12, 6), M(0x5b3a22)); l.position.set(lx * (len / 2 - 0.1), 0.06, lz * 0.4); s.add(l); }
  g.add(s); return s;
}
function plant(g, x, z, h, R) {
  const p = new THREE.Group(); p.position.set(x, 0, z);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 0.7, 12), M(0xd9653b)); pot.position.y = 0.35; p.add(ink(pot, 0.03));
  const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.04, 12), M(0x4a2f1c)); soil.position.y = 0.69; p.add(soil);
  const leafM = [M(0x2f9e4f), M(0x3fb85c), M(0x28864a)];
  for (let i = 0; i < 9; i++) { // big monstera-ish leaves on short stems
    const a = (i / 9) * Math.PI * 2 + R() * 0.4, up = 0.6 + R() * 0.8, r = 0.25 + R() * 0.35;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.36 + R() * 0.14, 10, 6), leafM[i % 3]);
    leaf.scale.set(1, 0.18, 1.5); leaf.position.set(Math.cos(a) * r, 0.7 + up * h, Math.sin(a) * r); leaf.rotation.set(0.5 * Math.sin(a), -a, 0.5 * Math.cos(a));
    p.add(ink(leaf, 0.025));
  }
  g.add(p);
}
function lamp(g, x, z) {
  const l = new THREE.Group(); l.position.set(x, 0, z);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.06, 16), M(0x2b2f3a)); foot.position.y = 0.03; l.add(foot);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.7, 8), M(0x2b2f3a)); pole.position.y = 0.9; l.add(pole);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.45, 16, 1, true), M(0xfff3d6, { emissive: 0xffd88a, emissiveIntensity: 0.6, side: THREE.DoubleSide })); shade.position.y = 1.85; l.add(ink(shade, 0.025));
  g.add(l);
}
function shelf(g, x, z, rotY, R) {
  const s = new THREE.Group(); s.position.set(x, 0, z); s.rotation.y = rotY;
  const woodM = M(0x8a5a36);
  const back = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.4, 0.06), woodM); back.position.set(0, 1.2, -0.17); s.add(back);
  for (const sx of [-1, 1]) { const side = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.4, 0.4), woodM); side.position.set(sx * 1.17, 1.2, 0); s.add(ink(side, 0.025)); }
  const bookCols = [0xe8455a, 0x2e7bff, 0xffd23f, 0x3fb85c, 0xf4f6ff, 0x7a4fd0, 0xff9a3d];
  for (let r = 0; r < 5; r++) {
    const y = 0.05 + r * 0.58; const b = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.05, 0.4), woodM); b.position.y = y; s.add(ink(b, 0.02));
    let bx = -1.08;
    while (bx < 1.0) {
      const w = 0.06 + R() * 0.08, h = 0.3 + R() * 0.16;
      if (R() < 0.12) { bx += 0.15; continue; }
      const bk = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.28), M(bookCols[Math.floor(R() * bookCols.length)])); bk.position.set(bx + w / 2, y + 0.03 + h / 2, 0.02); s.add(bk); bx += w + 0.01;
    }
  }
  g.add(s);
}
function windowOn(g, x, z, rotY, w, h, y0, curtain) {
  const wg = new THREE.Group(); wg.position.set(x, 0, z); wg.rotation.y = rotY;
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: 0xbfe6ff })); glass.position.set(0, y0 + h / 2, 0.02); wg.add(glass);
  const fr = M(0xffffff);
  for (const [fx, fy, fw, fh] of [[0, y0, w + 0.3, 0.2], [0, y0 + h, w + 0.3, 0.2], [-w / 2, y0 + h / 2, 0.2, h], [w / 2, y0 + h / 2, 0.2, h], [0, y0 + h / 2, 0.12, h], [0, y0 + h * 0.55, w, 0.12]]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, 0.16), fr); b.position.set(fx, fy, 0.08); wg.add(ink(b, 0.02));
  }
  for (const sx of [-1, 1]) { // curtains: a gathered drape on each side
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, h + 1.2, 10, 1), M(curtain)); c.scale.z = 0.35; c.position.set(sx * (w / 2 + 0.45), y0 + (h + 1.2) / 2 - 0.4, 0.3); wg.add(ink(c, 0.03));
  }
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, w + 2.4, 8), M(0x8a5a36)); rod.rotation.z = Math.PI / 2; rod.position.set(0, y0 + h + 0.75, 0.32); wg.add(rod);
  g.add(wg);
}
function frame(g, x, y, z, rotY, w, h, col) {
  const f = new THREE.Group(); f.position.set(x, y, z); f.rotation.y = rotY;
  const border = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.08), M(0x8a5a36)); f.add(ink(border, 0.02));
  const pic = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.25, h - 0.25), new THREE.MeshBasicMaterial({ map: canvasTex(64, 48, (x2, W, H) => {
    x2.fillStyle = '#bfe6ff'; x2.fillRect(0, 0, W, H); x2.fillStyle = col; x2.beginPath(); x2.moveTo(0, H); x2.lineTo(W * 0.35, H * 0.35); x2.lineTo(W * 0.6, H * 0.7); x2.lineTo(W * 0.8, H * 0.45); x2.lineTo(W, H); x2.fill();
    x2.fillStyle = '#ffd23f'; x2.beginPath(); x2.arc(W * 0.78, H * 0.22, 5, 0, 7); x2.fill();
  }) })); pic.position.z = 0.045; f.add(pic);
  g.add(f);
}
function rug(g, x, z, w, d, c1, c2) {
  const t = canvasTex(128, 128, (x2, W, H) => { x2.fillStyle = c1; x2.fillRect(0, 0, W, H); x2.strokeStyle = c2; x2.lineWidth = 8; x2.strokeRect(10, 10, W - 20, H - 20); x2.lineWidth = 3; x2.strokeRect(24, 24, W - 48, H - 48); });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ map: t, roughness: 1 })); m.rotation.x = -Math.PI / 2; m.position.set(x, 0.012, z); m.receiveShadow = true; g.add(m);
}
function coffeeTable(g, x, z, R) {
  const t = new THREE.Group(); t.position.set(x, 0, z);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.8), M(0x9b6a3f)); top.position.y = 0.45; t.add(ink(top, 0.02));
  for (const [lx, lz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.3], [0.6, 0.3]]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.42, 0.07), M(0x6e4527)); l.position.set(lx, 0.21, lz); t.add(l); }
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), M(0xffffff)); mug.position.set(-0.3, 0.55, 0.1); t.add(mug);
  const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M(0x6fd3ff, { side: THREE.DoubleSide })); bowl.position.set(0.3, 0.65, -0.05); t.add(bowl);
  for (let i = 0; i < 3; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M([0xff5e3a, 0xffd23f, 0x9bff7a][i])); f.position.set(0.26 + i * 0.05, 0.58, -0.05 + (i - 1) * 0.04); t.add(f); }
  g.add(t);
}

export function buildHouse(g, COURT, R = Math.random) {
  const X = COURT.DHW + 10, ZF = COURT.HL + 11, ZN = COURT.HL + 13, H = 15;
  const seats = [];
  // floor, walls, ceiling
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, ZF + ZN), new THREE.MeshStandardMaterial({ map: woodTex([2 * X / 3.2, (ZF + ZN) / 3.2]), roughness: 0.55 }));
  floor.rotation.x = -Math.PI / 2; floor.position.set(0, -0.005, (ZN - ZF) / 2); floor.receiveShadow = true; g.add(floor);
  const wall = (w, x, z, rotY) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), new THREE.MeshStandardMaterial({ map: paperTex([w / 1.6, H / 1.6]), roughness: 0.9 }));
    m.position.set(x, H / 2, z); m.rotation.y = rotY; m.receiveShadow = true; g.add(m);
    const skirting = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, 0.06), M(0xffffff)); skirting.position.set(x, 0.15, z); skirting.rotation.y = rotY; skirting.translateZ(0.03); g.add(skirting);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.08), M(0xffffff)); rail.position.set(x, 3.2, z); rail.rotation.y = rotY; rail.translateZ(0.04); g.add(rail);
  };
  wall(2 * X, 0, -ZF, 0);                 // far wall (faces the court)
  wall(2 * X, 0, ZN, Math.PI);            // near wall (behind the camera)
  wall(ZF + ZN, -X, (ZN - ZF) / 2, Math.PI / 2);
  wall(ZF + ZN, X, (ZN - ZF) / 2, -Math.PI / 2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, ZF + ZN), M(0xfbf5ea)); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, H, (ZN - ZF) / 2); g.add(ceil);
  for (const [lx, lz] of [[-6, -10], [6, -10], [-6, 4], [6, 4]]) { // ceiling lights
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 24), new THREE.MeshBasicMaterial({ color: 0xfff8e6 })); disc.position.set(lx, H - 0.06, lz); g.add(disc);
  }
  // far wall: tall windows either side of a big wall TV that shows the scoreboard
  windowOn(g, -9.5, -ZF, 0, 3.4, 6, 1.2, 0xe8455a);
  windowOn(g, 9.5, -ZF, 0, 3.4, 6, 1.2, 0xe8455a);
  const tv = new THREE.Group(); tv.position.set(0, 5.4, -ZF + 0.2);
  const bezel = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.4, 0.25), M(0x1b1e27)); tv.add(ink(bezel, 0.04));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(7.8, 4), new THREE.MeshBasicMaterial({ map: scoreTexture() })); screen.position.z = 0.13; tv.add(screen);
  g.add(tv);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(7, 0.9, 0.9), M(0x8a5a36)); cab.position.set(0, 0.45, -ZF + 0.5); g.add(ink(cab, 0.03));
  for (let i = -2; i <= 2; i++) { const knob = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.6, 0.02), M(0xa8774a)); knob.position.set(i * 1.35, 0.45, -ZF + 0.96); g.add(knob); }
  // a long sofa behind the far baseline, rug and coffee table in front of it
  rug(g, 0, -ZF + 4.2, 9, 4.2, '#2e7bff', '#ffd23f');
  sofa(g, -2.2, -ZF + 3.1, 0, 3.4, 0xf2b33d, seats); sofa(g, 2.2, -ZF + 3.1, 0, 3.4, 0xf2b33d, seats);
  // left side (umpire chair side): bookshelves on the wall, sofas and an armchair facing the court
  shelf(g, -X + 0.25, -14, Math.PI / 2, R); shelf(g, -X + 0.25, -11.4, Math.PI / 2, R);
  shelf(g, -X + 0.25, 10, Math.PI / 2, R);
  frame(g, -X + 0.06, 6.5, -4, Math.PI / 2, 2.6, 1.9, '#3fb85c'); frame(g, -X + 0.06, 6.2, 4.5, Math.PI / 2, 1.8, 2.4, '#7a4fd0');
  sofa(g, -X + 2.2, -7, Math.PI / 2, 3.2, 0x2fa39a, seats); sofa(g, -X + 2.2, 6.2, Math.PI / 2, 3.2, 0x2fa39a, seats);
  sofa(g, -X + 2.4, -0.6, Math.PI / 2, 1.3, 0xff7a6b, seats);
  rug(g, -X + 3.6, -0.3, 3.2, 12, '#ff9a3d', '#fff3e0');
  coffeeTable(g, -X + 4.2, -7, R);
  // right side: windows with curtains, sofas, a coffee table
  windowOn(g, X, -6, -Math.PI / 2, 3.6, 6, 1.2, 0x2e7bff);
  windowOn(g, X, 6, -Math.PI / 2, 3.6, 6, 1.2, 0x2e7bff);
  sofa(g, X - 2.2, -6, -Math.PI / 2, 3.4, 0xff7a6b, seats); sofa(g, X - 2.2, 6, -Math.PI / 2, 3.4, 0xff7a6b, seats);
  sofa(g, X - 2.4, 0, -Math.PI / 2, 1.3, 0xf2b33d, seats);
  rug(g, X - 3.6, 0, 3.2, 14, '#7a4fd0', '#ffd23f');
  coffeeTable(g, X - 4.3, 6, R);
  // corners: plants and floor lamps; a clock high on the far wall
  for (const [px, pz] of [[-X + 1.2, -ZF + 1.2], [X - 1.2, -ZF + 1.2], [-X + 1.2, ZN - 3], [X - 1.2, ZN - 3], [-5.8, -ZF + 1.3], [5.8, -ZF + 1.3]]) plant(g, px, pz, 1.2 + R() * 0.8, R);
  for (const [lx, lz] of [[-X + 1.4, -10], [X - 1.4, -10], [-X + 1.4, 2.6], [X - 1.4, 2.6]]) lamp(g, lx, lz);
  const clock = new THREE.Group(); clock.position.set(0, 10.6, -ZF + 0.1);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.12, 32), M(0xffffff)); face.rotation.x = Math.PI / 2; clock.add(ink(face, 0.05));
  for (const [len, rot] of [[0.7, 0.4], [0.95, 2.2]]) { const hand = new THREE.Mesh(new THREE.BoxGeometry(0.08, len, 0.03), M(0x1b1e27)); hand.position.set(Math.sin(rot) * len / 2, Math.cos(rot) * len / 2, 0.09); hand.rotation.z = -rot; clock.add(hand); }
  g.add(clock);
  // umpire chair at the net, as at the stadium (no parasols indoors)
  const ump = new THREE.Group(); ump.position.set(-(COURT.DHW + 1.3), 0, 0);
  const legM = M(0x2d6b4a);
  for (const [lx, lz] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.2, 8), legM); l.position.set(lx, 1.1, lz); ump.add(ink(l, 0.025)); }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.95), legM); seat.position.y = 2.2; ump.add(ink(seat));
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.8, 0.1), legM); back.position.set(-0.45, 2.6, 0); back.rotation.y = Math.PI / 2; ump.add(ink(back));
  g.add(ump);
  return seats;
}
