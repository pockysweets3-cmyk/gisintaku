'use strict';
// ===== render: three.js の球場・選手・カメラと、2D オーバーレイ(ゾーン・エフェクト) =====
(function () {
  const { clamp, lerp, rr, rnd, gauss } = BB.u; const C = BB.C; const T = window.THREE;
  const R = BB.R = { ready: false, fx: [], floats: [], shake: 0, flash: 0, camMode: 'title', chars: {}, trail: [] };
  const DEG = Math.PI / 180;
  const V = (x, z, y) => new T.Vector3(x, y || 0, -z);
  const ease = t => t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t);
  const seg = (u, a, b) => clamp((u - a) / (b - a), 0, 1);
  BB.wallDist = function (phi) { const a = Math.abs(phi); return a <= Math.PI / 4 ? BB.fenceDist(phi) : 20 + 77 * Math.exp(-(a - Math.PI / 4) / (22 * DEG)); };

  function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if ('colorSpace' in t) t.colorSpace = 'srgb'; return t; }

  // ---------- 球場 ----------
  function drawField(g, S) {
    const span = 170, ox = -85, oz = -30, k = S / span; // world x:[-85,85] simZ:[-30,140]
    const X = x => (x - ox) * k, Y = z => S - (z - oz) * k;
    g.fillStyle = '#0b1612'; g.fillRect(0, 0, S, S);
    const wallPath = (inset) => { g.beginPath(); for (let i = 0; i <= 360; i++) { const p = (-180 + i) * DEG, r = BB.wallDist(p) - inset; const x = Math.sin(p) * r, z = Math.cos(p) * r; if (i === 0) g.moveTo(X(x), Y(z)); else g.lineTo(X(x), Y(z)); } g.closePath(); };
    wallPath(0); g.fillStyle = '#9a6238'; g.fill();           // 警告帯(土)
    g.save(); wallPath(4.2); g.clip();
    g.fillStyle = '#1d8246'; g.fillRect(0, 0, S, S);
    g.globalAlpha = 0.5; g.fillStyle = '#27984f';
    for (let i = 0; i < 30; i += 2) { g.beginPath(); g.arc(X(0), Y(0), (i + 1) * 5.2 * k, 0, 7); g.arc(X(0), Y(0), i * 5.2 * k, 7, 0, true); g.fill(); }
    g.globalAlpha = 0.42; g.fillStyle = '#35ad5f'; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, rad = i % 2 ? 9.5 : 23; g.lineTo(X(Math.sin(a) * rad), Y(84 - Math.cos(a) * rad)); } g.closePath(); g.fill();
    g.globalAlpha = 1; g.restore();
    // 内野の土
    g.save(); g.beginPath(); g.moveTo(X(0), Y(-4)); g.lineTo(X(-70), Y(62)); g.lineTo(X(70), Y(62)); g.closePath(); g.clip();
    g.fillStyle = '#a86d3f'; g.beginPath(); g.arc(X(0), Y(18.44), 29.5 * k, 0, 7); g.fill(); g.restore();
    const B = C.BASES; g.fillStyle = '#1f8a4a'; g.beginPath(); g.moveTo(X(0), Y(3.2)); g.lineTo(X(B[1].x - 3.2), Y(B[1].z)); g.lineTo(X(0), Y(B[2].z - 3.2)); g.lineTo(X(B[3].x + 3.2), Y(B[3].z)); g.closePath(); g.fill();
    g.fillStyle = '#a86d3f';
    [[0, 18.44, 2.9], [0, 0, 4.3], [B[1].x, B[1].z, 2.4], [B[2].x, B[2].z, 2.4], [B[3].x, B[3].z, 2.4]].forEach(c => { g.beginPath(); g.arc(X(c[0]), Y(c[1]), c[2] * k, 0, 7); g.fill(); });
    g.strokeStyle = '#a86d3f'; g.lineWidth = 1.9 * k; g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(B[1].x), Y(B[1].z)); g.moveTo(X(0), Y(0)); g.lineTo(X(B[3].x), Y(B[3].z)); g.stroke();
    // 土のむら
    for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(60,35,15,' + rr(0.03, 0.08) + ')'; const a = rr(-0.8, 0.8), r = rr(0, 48); g.fillRect(X(Math.sin(a) * r), Y(Math.cos(a) * r), rr(1, 4), rr(1, 3)); }
    // 白線
    g.strokeStyle = '#f4f1e6'; g.lineWidth = Math.max(1.6, 0.14 * k); g.beginPath();
    const f = BB.fenceDist(Math.PI / 4) / Math.SQRT2; g.moveTo(X(0), Y(0)); g.lineTo(X(f), Y(f)); g.moveTo(X(0), Y(0)); g.lineTo(X(-f), Y(f)); g.stroke();
  }
  function drawPlateDecal(g, S) { // 8m 四方
    const k = S / 8, X = x => (x + 4) * k, Y = z => S - (z + 4) * k;
    g.clearRect(0, 0, S, S);
    const gr = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.5); gr.addColorStop(0, 'rgba(168,109,63,1)'); gr.addColorStop(0.85, 'rgba(168,109,63,1)'); gr.addColorStop(1, 'rgba(168,109,63,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 500; i++) { g.fillStyle = 'rgba(60,35,15,' + rr(0.03, 0.09) + ')'; g.fillRect(rr(0, S), rr(0, S), rr(2, 9), rr(1, 4)); }
    g.strokeStyle = '#f4f1e6'; g.lineWidth = 0.07 * k;
    [[-1.55, -0.55], [0.45, 1.65]].forEach(b => { g.strokeRect(X(b[0] < 0 ? -1.6 : 0.5), Y(1.3), 1.1 * k, 1.9 * k); });
    g.beginPath(); g.moveTo(X(0), Y(0)); g.lineTo(X(4), Y(4)); g.moveTo(X(0), Y(0)); g.lineTo(X(-4), Y(4)); g.stroke();
    g.fillStyle = '#f7f4ea'; g.beginPath(); g.moveTo(X(-0.26), Y(0.52)); g.lineTo(X(0.26), Y(0.52)); g.lineTo(X(0.26), Y(0.28)); g.lineTo(X(0), Y(0.05)); g.lineTo(X(-0.26), Y(0.28)); g.closePath(); g.fill();
  }
  function crowdTex() {
    return canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = '#121a33'; g.fillRect(0, 0, w, h);
      const cols = ['#e8e4d8', '#ffb627', '#ff5a4a', '#53b7ff', '#3ddc84', '#c9cfe6', '#7d86a8', '#f29fc5'];
      for (let y = 6; y < h; y += 9) for (let x = (y % 18) / 2; x < w; x += 7) { if (rnd() < 0.2) continue; g.fillStyle = cols[Math.floor(rnd() * cols.length)]; g.globalAlpha = rr(0.35, 0.9); g.fillRect(x + rr(-1, 1), y + rr(-1, 1), 4, 5); }
      g.globalAlpha = 1; g.fillStyle = 'rgba(8,12,28,0.35)'; for (let y = 0; y < h; y += 36) g.fillRect(0, y, w, 3);
    });
  }
  function glowTex() { return canvasTex(128, 128, (g) => { const gr = g.createRadialGradient(64, 64, 2, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,244,210,0.55)'); gr.addColorStop(1, 'rgba(255,240,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }); }

  // ---------- 世界観: 夜市のある町の球場(月・天の川・流れ星・町の灯り・観覧車・提灯・看板・花火) ----------
  const ADS = [['ほしぞら牛乳', '#f4f1e6', '#1d3f8f'], ['月見そば つきや', '#1b2140', '#ffcb3d'], ['銭湯 ながれ星', '#b3261e', '#fff3d6'], ['すばる電器', '#0f5132', '#f4f1e6'], ['天の川サイダー', '#bfe6ff', '#12305f'], ['夜ふかし書店', '#2a1b3d', '#f29fc5'], ['ほうき星タクシー', '#ffcb3d', '#1b2140'], ['一番星ベーカリー', '#f4f1e6', '#b3261e']];
  function drawAds(g, w, h) {
    const pw = w / ADS.length; g.textAlign = 'center'; g.textBaseline = 'middle';
    ADS.forEach((a, i) => { g.fillStyle = a[1]; g.fillRect(i * pw, 0, pw, h); g.fillStyle = a[2]; g.font = '900 30px "Zen Kaku Gothic New","Hiragino Sans","Noto Sans JP",sans-serif'; g.fillText(a[0], (i + 0.5) * pw, h * 0.56, pw - 26); g.fillRect(i * pw + 8, h - 9, pw - 16, 2); g.fillStyle = '#0e3423'; g.fillRect(i * pw, 0, 3, h); });
    g.fillStyle = '#ffcb3d'; g.fillRect(0, 0, w, 5);
  }
  function adsTex() {
    const c = document.createElement('canvas'); c.width = 2048; c.height = 64; const g = c.getContext('2d'); drawAds(g, 2048, 64);
    const t = new T.CanvasTexture(c); if ('colorSpace' in t) t.colorSpace = 'srgb'; t.wrapS = T.RepeatWrapping;
    try { if (document.fonts && document.fonts.load) document.fonts.load('900 30px "Zen Kaku Gothic New"', ADS.map(a => a[0]).join('')).then(() => { drawAds(g, 2048, 64); t.needsUpdate = true; }).catch(() => { }); } catch (e) { }
    return t;
  }
  function buildWorld(scene, gt) {
    const W = R.world = { t: 0, next: 4, fw: [], q: [], gond: [] };
    const dir = (az, el, r) => [Math.sin(az) * Math.cos(el) * r, Math.sin(el) * r, -Math.cos(az) * Math.cos(el) * r];
    const spr = (tex, p, sx, sy, op, rot) => { const s = new T.Sprite(new T.SpriteMaterial({ map: tex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: op, rotation: rot || 0 })); s.position.set(p[0], p[1], p[2]); s.scale.set(sx, sy, 1); scene.add(s); return s; };
    const pts = (arr, color, size, op) => { const g = new T.BufferGeometry(), at = new T.Float32BufferAttribute(arr, 3); g.setAttribute('position', at); const p = new T.Points(g, new T.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity: op == null ? 1 : op, blending: T.AdditiveBlending, depthWrite: false, map: gt })); p.frustumCulled = false; p.at = at; return p; };
    // 三日月と天の川
    spr(canvasTex(256, 256, (g) => { g.fillStyle = '#ffeeb0'; g.beginPath(); g.arc(128, 128, 74, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(162, 106, 68, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-over'; const gr = g.createRadialGradient(112, 142, 16, 112, 142, 120); gr.addColorStop(0, 'rgba(255,226,150,0.32)'); gr.addColorStop(1, 'rgba(255,226,150,0)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256); }), dir(-0.6, 0.33, 372), 62, 62, 1);
    spr(canvasTex(512, 160, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(90,110,200,0)'); gr.addColorStop(0.5, 'rgba(120,140,230,0.22)'); gr.addColorStop(1, 'rgba(90,110,200,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h); for (let i = 0; i < 1500; i++) { const x = rr(0, w), y = h / 2 + gauss() * h * 0.13, e = Math.min(1, x / 90, (w - x) / 90); g.fillStyle = 'rgba(' + (rnd() < 0.2 ? '255,214,170' : '214,226,255') + ',' + rr(0.15, 0.9) * e + ')'; const s = rnd() < 0.06 ? 2.2 : 1; g.fillRect(x, y, s, s); } g.globalCompositeOperation = 'destination-in'; const mk = g.createLinearGradient(0, 0, w, 0); mk.addColorStop(0, 'rgba(0,0,0,0)'); mk.addColorStop(0.25, 'rgba(0,0,0,1)'); mk.addColorStop(0.75, 'rgba(0,0,0,1)'); mk.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = mk; g.fillRect(0, 0, w, h); }), dir(0.5, 0.72, 376), 470, 147, 0.8, -0.55);
    // 町の灯り
    const sk = canvasTex(2048, 256, (g, w, h) => { let x = 0; while (x < w) { const bw = rr(26, 72), bh = rr(46, 170) * (rnd() < 0.14 ? 1.3 : 1); g.globalAlpha = 1; g.fillStyle = ['#0b1330', '#0e1838', '#0a102a', '#101b40'][Math.floor(rnd() * 4)]; g.fillRect(x, h - bh, bw, bh); for (let yy = h - bh + 8; yy < h - 6; yy += 12) for (let xx = 5; xx < bw - 7; xx += 9) if (rnd() < 0.3) { g.globalAlpha = rr(0.45, 1); g.fillStyle = rnd() < 0.8 ? '#ffd98a' : '#9fd0ff'; g.fillRect(x + xx, yy, 4, 6); } if (bh > 150) { g.globalAlpha = 1; g.fillStyle = '#ff4d3d'; g.fillRect(x + bw / 2 - 2, h - bh - 5, 4, 4); } x += bw + rr(0, 5); } });
    sk.wrapS = T.RepeatWrapping; sk.repeat.set(3, 1);
    const ring = new T.Mesh(new T.CylinderGeometry(336, 336, 96, 64, 1, true), new T.MeshBasicMaterial({ map: sk, transparent: true, side: T.BackSide, depthWrite: false })); ring.position.y = 46; scene.add(ring);
    // 観覧車
    const fg = new T.Group(), az = -0.5, fr = 232, RAD = 27; fg.position.set(Math.sin(az) * fr, 41, -Math.cos(az) * fr); fg.rotation.y = -az; scene.add(fg);
    const wheel = W.wheel = new T.Group(); fg.add(wheel); const dm = new T.MeshBasicMaterial({ color: 0x27325e });
    for (let i = 0; i < 6; i++) { const s = new T.Mesh(new T.BoxGeometry(0.5, RAD * 2, 0.5), dm); s.rotation.z = i * Math.PI / 6; wheel.add(s); }
    const la = [], lb = []; for (let i = 0; i < 48; i++) { const a = i / 48 * 6.2832; (i % 2 ? la : lb).push(Math.cos(a) * RAD, Math.sin(a) * RAD, 0); if (i % 2) lb.push(Math.cos(a) * RAD * 0.5, Math.sin(a) * RAD * 0.5, 0); }
    wheel.add(pts(la, 0xffc857, 3.4)); wheel.add(pts(lb, 0xff7eb6, 3.0));
    const gc = [0xff5a4a, 0xffcb3d, 0x53b7ff, 0x3ddc84, 0xf29fc5, 0xf4f1e6];
    for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832, b = new T.Mesh(new T.BoxGeometry(3.4, 3, 2.4), new T.MeshBasicMaterial({ color: gc[i % 6] })); b.position.set(Math.cos(a) * RAD, Math.sin(a) * RAD, 0); wheel.add(b); W.gond.push(b); }
    [-1, 1].forEach(s => { const l = new T.Mesh(new T.BoxGeometry(1.1, 46, 1.1), dm); l.position.set(s * 6.5, -22, 0); l.rotation.z = s * 0.29; fg.add(l); });
    // 提灯: 外野フェンスの上と、スタンドのへり
    const cols = [[], [], []], N = 190, a0 = -126 * DEG, a1 = 126 * DEG;
    for (let i = 0; i <= N; i++) { const p = lerp(a0, a1, i / N), r = BB.wallDist(p), sx = Math.sin(p), cz = Math.cos(p), sag = Math.sin((i % 10) / 10 * Math.PI); cols[i % 3].push(sx * (r + 0.7), C.FENCE_H + 2.5 - sag * 0.8, -cz * (r + 0.7)); if (i % 2 === 0) cols[(i / 2) % 3].push(sx * (r + 30), 21.6 - sag * 1.5, -cz * (r + 30)); }
    [0xffb347, 0xff6f91, 0x7fd6ff].forEach((c, i) => scene.add(pts(cols[i], c, 2.4, 1)));
    // 流れ星
    const sg = new T.BufferGeometry(), sa = new Float32Array(12), sat = new T.Float32BufferAttribute(sa, 3); sg.setAttribute('position', sat); sg.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 0, 1, 1, 0, 1, 1], 2)); sg.setIndex([0, 2, 1, 1, 2, 3]);
    const sm = new T.Mesh(sg, new T.MeshBasicMaterial({ map: canvasTex(64, 8, (g) => { const gr = g.createLinearGradient(0, 0, 64, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,1)'); g.fillStyle = gr; g.fillRect(0, 2, 64, 4); }), transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); sm.frustumCulled = false; sm.visible = false; scene.add(sm);
    W.star = { m: sm, at: sat, a: sat.array || sa, t: 9 };
    // 花火
    for (let i = 0; i < 6; i++) { const n = 80, arr = new Float32Array(n * 3), p = pts(arr, 0xffffff, 3.2, 0); p.visible = false; scene.add(p); W.fw.push({ p, a: p.at.array || arr, v: new Float32Array(n * 3), n, t: 9 }); }
  }
  R.fireworks = function (n) { const W = R.world; if (W) for (let i = 0; i < n; i++) W.q.push(W.t + i * 0.42 + rr(0, 0.2)); };
  function worldTick(dt) {
    const W = R.world; W.t += dt;
    W.wheel.rotation.z += dt * 0.05; for (const b of W.gond) b.rotation.z = -W.wheel.rotation.z;
    const S = W.star;
    if (W.t > W.next) { W.next = W.t + rr(5, 13); const az = rr(-1.3, 1.3), el = rr(0.3, 0.85), ce = Math.cos(el), d = [Math.sin(az) * ce, Math.sin(el), -Math.cos(az) * ce], hl = Math.hypot(d[2], d[0]), h = [d[2] / hl, 0, -d[0] / hl], u = [d[1] * h[2] - d[2] * h[1], d[2] * h[0] - d[0] * h[2], d[0] * h[1] - d[1] * h[0]], a = rr(0.3, 0.9), s = rnd() < 0.5 ? -1 : 1;
      S.t = 0; S.p = d.map(v => v * 374); S.mv = [0, 1, 2].map(i => h[i] * Math.cos(a) * s - u[i] * Math.sin(a)); const m = S.mv; S.n = [m[1] * d[2] - m[2] * d[1], m[2] * d[0] - m[0] * d[2], m[0] * d[1] - m[1] * d[0]]; }
    if (S.t < 0.7) { S.t += dt; const k = S.t / 0.7, len = 40 * Math.sin(Math.min(1, k * 1.6) * Math.PI / 2), tr = 230 * S.t, w = 0.9, A = S.a; for (let i = 0; i < 3; i++) { const hd = S.p[i] + S.mv[i] * tr, tl = hd - S.mv[i] * len; A[i] = tl - S.n[i] * w; A[3 + i] = tl + S.n[i] * w; A[6 + i] = hd - S.n[i] * w; A[9 + i] = hd + S.n[i] * w; } S.at.needsUpdate = true; S.m.material.opacity = Math.sin(k * Math.PI); S.m.visible = true; } else S.m.visible = false;
    while (W.q.length && W.q[0] <= W.t) { W.q.shift(); const f = W.fw.find(f => f.t > 1.9) || W.fw[0], az = rr(-0.75, 0.75), r = rr(150, 200), cx = Math.sin(az) * r, cy = rr(52, 86), cz = -Math.cos(az) * r, sp = rr(13, 22);
      f.t = 0; f.p.material.color.set([0xffcb3d, 0xff6f91, 0x7fd6ff, 0x9dffb0, 0xfff3d6][Math.floor(rnd() * 5)]); f.p.visible = true;
      for (let i = 0; i < f.n; i++) { const th = rr(0, 6.2832), cp = rr(-1, 1), sn = Math.sqrt(1 - cp * cp), v = sp * (rnd() < 0.3 ? 0.55 : 1); f.a[i * 3] = cx; f.a[i * 3 + 1] = cy; f.a[i * 3 + 2] = cz; f.v[i * 3] = Math.cos(th) * sn * v; f.v[i * 3 + 1] = cp * v; f.v[i * 3 + 2] = Math.sin(th) * sn * v; } }
    for (const f of W.fw) { if (f.t > 1.9) { f.p.visible = false; continue; } f.t += dt; const dr = Math.exp(-1.5 * dt); for (let i = 0; i < f.n * 3; i += 3) { f.v[i] *= dr; f.v[i + 1] = f.v[i + 1] * dr - 5 * dt; f.v[i + 2] *= dr; f.a[i] += f.v[i] * dt; f.a[i + 1] += f.v[i + 1] * dt; f.a[i + 2] += f.v[i + 2] * dt; } f.p.at.needsUpdate = true; f.p.material.opacity = clamp(1.25 - f.t / 1.5, 0, 1); }
  }
  // 選手ごとのフォーム: 投げる腕の高さ・足の上げ方・構え。選手の番号から決まるので、いつ見ても同じ
  const F0 = { slot: 0, kick: 1, stance: 0, wag: 1 };
  R.formOf = function (p) { const s = String((p && (p.fid || p.id || p.name)) || ''); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } h >>>= 0; const a = h % 100; return { slot: a < 36 ? 0 : a < 68 ? 1 : a < 88 ? 2 : 3, kick: 0.72 + ((h >>> 8) % 56) / 100, stance: (h >>> 16) % 4, wag: 0.6 + ((h >>> 20) % 10) / 6 }; };

  function buildStadium(scene) {
    const maxAn = R.renderer.capabilities.getMaxAnisotropy ? R.renderer.capabilities.getMaxAnisotropy() : 1;
    const ft = canvasTex(2048, 2048, drawField); ft.anisotropy = maxAn;
    const ground = new T.Mesh(new T.PlaneGeometry(170, 170), new T.MeshBasicMaterial({ map: ft }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, 0, -55); scene.add(ground);
    const outer = new T.Mesh(new T.CircleGeometry(420, 40), new T.MeshBasicMaterial({ color: 0x070c18 })); outer.rotation.x = -Math.PI / 2; outer.position.y = -0.05; scene.add(outer);
    const dt = canvasTex(1024, 1024, drawPlateDecal); dt.anisotropy = maxAn;
    const decal = new T.Mesh(new T.PlaneGeometry(8, 8), new T.MeshBasicMaterial({ map: dt, transparent: true, depthWrite: false })); decal.rotation.x = -Math.PI / 2; decal.position.set(0, 0.012, 0); decal.renderOrder = 1; scene.add(decal);
    // ベース
    const bm = new T.MeshBasicMaterial({ color: 0xf7f4ea });
    for (let i = 1; i <= 3; i++) { const b = new T.Mesh(new T.BoxGeometry(0.5, 0.09, 0.5), bm); const p = C.BASES[i]; b.position.copy(V(p.x, p.z, 0.045)); b.rotation.y = Math.PI / 4; scene.add(b); }
    const mound = new T.Mesh(new T.SphereGeometry(2.8, 20, 8, 0, 7, 0, Math.PI / 2), new T.MeshBasicMaterial({ color: 0xb0733f })); mound.scale.y = 0.09; mound.position.copy(V(0, C.MOUND_Z, 0)); scene.add(mound);
    const rub = new T.Mesh(new T.BoxGeometry(0.6, 0.04, 0.15), bm); rub.position.copy(V(0, C.MOUND_Z, 0.27)); scene.add(rub);
    // フェンスと観客席
    const N = 150, a0 = -128 * DEG, a1 = 128 * DEG; const wp = [], wu = [], wi = [], sp = [], su = [], si = [], rp = [], ri = [];
    for (let i = 0; i <= N; i++) {
      const p = lerp(a0, a1, i / N), r = BB.wallDist(p), sx = Math.sin(p), cz = Math.cos(p);
      wp.push(sx * r, 0, -cz * r, sx * r, C.FENCE_H, -cz * r); wu.push(i / N * 4, 0, i / N * 4, 1);
      const r1 = r + 1.2, r2 = r + 30; sp.push(sx * r1, C.FENCE_H + 0.4, -cz * r1, sx * r2, 19, -cz * r2); su.push(i / 6, 0, i / 6, 1);
      rp.push(sx * r2, 19, -cz * r2, sx * (r2 + 1), 0, -cz * (r2 + 1));
      if (i < N) { const a = i * 2; wi.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); si.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); ri.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const mk = (pos, uv, idx, mat) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); if (uv) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); const m = new T.Mesh(g, mat); scene.add(m); return m; };
    const wt = adsTex();
    mk(wp, wu, wi, new T.MeshBasicMaterial({ map: wt, side: T.DoubleSide }));
    const ct = crowdTex(); ct.wrapS = T.RepeatWrapping; ct.repeat.set(1.4, 1);
    R.crowdMat = new T.MeshBasicMaterial({ map: ct, side: T.DoubleSide });
    mk(sp, su, si, R.crowdMat);
    mk(rp, null, ri, new T.MeshBasicMaterial({ color: 0x0a0f20, side: T.DoubleSide }));
    // 照明塔
    const gt = glowTex();
    [-104, -62, -22, 22, 62, 104].forEach(d => {
      const p = d * DEG, r = BB.wallDist(p) + 34, x = Math.sin(p) * r, z = Math.cos(p) * r;
      const pole = new T.Mesh(new T.CylinderGeometry(0.5, 0.8, 44, 6), new T.MeshBasicMaterial({ color: 0x1a2240 })); pole.position.copy(V(x, z, 22)); scene.add(pole);
      const panel = new T.Mesh(new T.BoxGeometry(11, 6, 0.6), new T.MeshBasicMaterial({ color: 0xfff6d8 })); panel.position.copy(V(x, z, 45)); panel.lookAt(0, 0, -40); scene.add(panel);
      const s = new T.Sprite(new T.SpriteMaterial({ map: gt, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.85 })); s.scale.set(46, 46, 1); s.position.copy(V(x * 0.97, z * 0.97, 45)); scene.add(s);
    });
    // 電光掲示板
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 192; R.boardCanvas = sc; R.boardTex = new T.CanvasTexture(sc); if ('colorSpace' in R.boardTex) R.boardTex.colorSpace = 'srgb';
    const board = new T.Mesh(new T.BoxGeometry(34, 12.8, 1.5), [0, 0, 0, 0, 1, 0].map(i => new T.MeshBasicMaterial(i ? { map: R.boardTex } : { color: 0x0c1226 })));
    board.position.copy(V(0, BB.fenceDist(0) + 22, 21)); scene.add(board);
    const legs = new T.Mesh(new T.BoxGeometry(30, 15, 1), new T.MeshBasicMaterial({ color: 0x0c1226 })); legs.position.copy(V(0, BB.fenceDist(0) + 22.4, 7.5)); scene.add(legs);
    R.drawBoard(null);
    buildWorld(scene, gt);
    // 空
    const sky = new T.Mesh(new T.SphereGeometry(400, 24, 12), new T.MeshBasicMaterial({ side: T.BackSide, map: canvasTex(16, 256, (g) => { const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#03060f'); gr.addColorStop(0.42, '#0a1230'); gr.addColorStop(0.5, '#1c2c5c'); gr.addColorStop(0.53, '#2b3f72'); gr.addColorStop(1, '#0a1022'); g.fillStyle = gr; g.fillRect(0, 0, 16, 256); }) })); scene.add(sky);
    const st = []; for (let i = 0; i < 500; i++) { const a = rr(0, 6.283), e = rr(0.12, 1.4), r = 380; st.push(Math.cos(a) * Math.cos(e) * r, Math.sin(e) * r, Math.sin(a) * Math.cos(e) * r); }
    const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(st, 3)); scene.add(new T.Points(sg, new T.PointsMaterial({ color: 0xcfd8ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.8 })));
  }
  R.drawBoard = function (m) {
    const c = R.boardCanvas; if (!c) return; const g = c.getContext('2d'); g.fillStyle = '#070b16'; g.fillRect(0, 0, 512, 192);
    g.font = '700 30px "DotGothic16","Noto Sans JP",sans-serif'; g.textBaseline = 'middle';
    if (!m) { g.fillStyle = '#ffb627'; g.textAlign = 'center'; g.font = '700 64px "DotGothic16",sans-serif'; g.fillText('PLAY BALL', 256, 100); R.boardTex.needsUpdate = true; return; }
    const n = Math.max(m.innings, m.inning); const x0 = 190, cw = Math.min(40, 250 / n);
    g.fillStyle = '#8b93ab'; g.textAlign = 'center'; for (let i = 0; i < n; i++) g.fillText(String(i + 1), x0 + cw * (i + 0.5), 36); g.fillText('計', 478, 36);
    for (let t = 0; t < 2; t++) {
      const y = 92 + t * 56; g.textAlign = 'left'; g.fillStyle = '#f4f1e6'; g.fillText(m.teams[t].short, 14, y);
      g.textAlign = 'center'; g.fillStyle = '#ffb627'; for (let i = 0; i < n; i++) { const v = m.line[t][i]; if (v != null && (i < m.inning - 1 || t <= m.half || m.over)) g.fillText(String(v), x0 + cw * (i + 0.5), y); }
      g.font = '700 40px "DotGothic16",sans-serif'; g.fillText(String(m.score[t]), 478, y); g.font = '700 30px "DotGothic16","Noto Sans JP",sans-serif';
    }
    R.boardTex.needsUpdate = true;
  };

  // ---------- 選手 ----------
  const GEO = {};
  function geos() {
    GEO.leg = new T.CylinderGeometry(0.078, 0.066, 0.5, 10); GEO.shoe = new T.BoxGeometry(0.14, 0.09, 0.24);
    GEO.body = new T.CylinderGeometry(0.185, 0.215, 0.44, 14); GEO.head = new T.SphereGeometry(0.25, 20, 16);
    GEO.cap = new T.SphereGeometry(0.262, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5); GEO.brim = new T.CylinderGeometry(0.17, 0.17, 0.025, 16, 1, false, -Math.PI / 2, Math.PI);
    GEO.eye = new T.SphereGeometry(0.03, 8, 8); GEO.arm = new T.CylinderGeometry(0.062, 0.054, 0.32, 8); GEO.hand = new T.SphereGeometry(0.072, 10, 8);
    GEO.glove = new T.SphereGeometry(0.125, 12, 10); GEO.bat = new T.CylinderGeometry(0.052, 0.026, 1.0, 10); GEO.shadow = new T.CircleGeometry(0.36, 16);
    GEO.belt = new T.CylinderGeometry(0.218, 0.218, 0.05, 14);
  }
  const SHM = () => new T.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
  function makeChar(scene) {
    const m = { uni: new T.MeshLambertMaterial({ color: 0xffffff }), cap: new T.MeshLambertMaterial({ color: 0xff0000 }), skin: new T.MeshLambertMaterial({ color: 0xf3c9a2 }), dark: new T.MeshLambertMaterial({ color: 0x1a1a22 }), glove: new T.MeshLambertMaterial({ color: 0x8a4b22 }), bat: new T.MeshLambertMaterial({ color: 0xe0b070 }) };
    const root = new T.Group(); const c = { root, m, mode: 'idle', t: 0, ph: rr(0, 6), x: 0, z: 0, face: 0, alpha: 1, lefty: false, batL: false, visible: true, batY: 0.34, speed: 0 };
    const add = (parent, geo, mat, x, y, z) => { const me = new T.Mesh(geo, mat); me.position.set(x || 0, y || 0, z || 0); parent.add(me); return me; };
    const body = c.body = new T.Group(); root.add(body);
    c.legL = new T.Group(); c.legL.position.set(0.11, 0.52, 0); body.add(c.legL); add(c.legL, GEO.leg, m.uni, 0, -0.25, 0); add(c.legL, GEO.shoe, m.dark, 0, -0.5, 0.04);
    c.legR = new T.Group(); c.legR.position.set(-0.11, 0.52, 0); body.add(c.legR); add(c.legR, GEO.leg, m.uni, 0, -0.25, 0); add(c.legR, GEO.shoe, m.dark, 0, -0.5, 0.04);
    c.torso = new T.Group(); c.torso.position.set(0, 0.52, 0); body.add(c.torso);
    add(c.torso, GEO.body, m.uni, 0, 0.22, 0); add(c.torso, GEO.belt, m.dark, 0, 0.03, 0);
    c.head = new T.Group(); c.head.position.set(0, 0.67, 0); c.torso.add(c.head);
    add(c.head, GEO.head, m.skin); add(c.head, GEO.cap, m.cap, 0, 0.03, 0); const br = add(c.head, GEO.brim, m.cap, 0, 0.05, 0.17); br.scale.z = 1.25;
    add(c.head, GEO.eye, m.dark, 0.09, -0.03, 0.228); add(c.head, GEO.eye, m.dark, -0.09, -0.03, 0.228);
    const mkArm = (x) => { const a = new T.Group(); a.position.set(x, 0.38, 0); c.torso.add(a); add(a, GEO.arm, m.uni, 0, -0.16, 0); add(a, GEO.hand, m.skin, 0, -0.35, 0); return a; };
    c.armL = mkArm(0.25); c.armR = mkArm(-0.25);
    c.gloveL = add(c.armL, GEO.glove, m.glove, 0, -0.38, 0.02); c.gloveR = add(c.armR, GEO.glove, m.glove, 0, -0.38, 0.02); c.gloveL.scale.set(1, 1.1, 0.7); c.gloveR.scale.set(1, 1.1, 0.7); c.gloveR.visible = false;
    c.batPivot = new T.Group(); c.batPivot.position.set(0, 0.34, 0.2); c.torso.add(c.batPivot); c.bat = add(c.batPivot, GEO.bat, m.bat, 0, 0.43, 0); c.batPivot.visible = false;
    c.shadow = new T.Mesh(GEO.shadow, SHM()); c.shadow.rotation.x = -Math.PI / 2; c.shadow.position.y = 0.03; scene.add(c.shadow);
    scene.add(root);
    c.setTeam = (col, skin) => { m.uni.color.set(col.uni); m.cap.color.set(col.cap); if (skin) m.skin.color.set(skin); };
    c.setAlpha = (a) => { if (c.alpha === a) return; c.alpha = a; for (const k in m) { m[k].transparent = a < 1; m[k].opacity = a; m[k].depthWrite = a >= 1; } };
    c.setRole = (role, lefty) => { c.lefty = !!lefty; c.batPivot.visible = role === 'bat'; const g = role !== 'bat' && role !== 'run'; c.gloveL.visible = g && !lefty; c.gloveR.visible = g && lefty; };
    c.show = (v) => { c.visible = v; root.visible = v; c.shadow.visible = v; };
    c.setMode = (mode) => { if (c.mode !== mode) { c.mode = mode; c.t = 0; } };
    return c;
  }
  function poseChar(c, dt) {
    c.t += dt; c.ph += dt * (2 + c.speed * 1.9);
    const L = c.legL.rotation, Rr = c.legR.rotation, AL = c.armL.rotation, AR = c.armR.rotation, To = c.torso.rotation, B = c.body;
    let lx = 0, rx = 0, lz = 0, rz = 0, alx = 0, arx = 0, alz = 0.14, arz = -0.14, tx = 0, ty = 0, tz = 0, hx = 0, by = 0, bz = 0, brx = 0;
    const fm = c.form || F0;
    const mir = c.lefty; // 投げる腕を左右入れ替える
    switch (c.mode) {
      case 'idle': by = Math.sin(c.ph * 0.8) * 0.008; tx = 0.04; break;
      case 'ready': tx = 0.3; alx = -0.55; arx = -0.55; lz = 0.2; rz = -0.2; by = -0.05 + Math.sin(c.ph * 2) * 0.01; break;
      case 'run': { const s = Math.sin(c.ph * 1.0), k = clamp(c.speed / 6, 0.3, 1); lx = s * 0.95 * k; rx = -s * 0.95 * k; alx = -s * 0.9 * k - 0.2; arx = s * 0.9 * k - 0.2; tx = 0.22 * k; by = Math.abs(Math.cos(c.ph)) * 0.05 * k; break; }
      case 'squat': by = -0.26; lx = -1.25; rx = -1.25; lz = 0.55; rz = -0.55; tx = 0.18; alx = -1.35; arx = -0.5; break;
      case 'cheer': { const j = Math.abs(Math.sin(c.t * 7)); by = j * 0.22; alx = -2.9; arx = -2.9; alz = 0.35; arz = -0.35; lx = -j * 0.3; rx = -j * 0.3; break; }
      case 'sad': tx = 0.42; alx = 0.1; arx = 0.1; break;
      case 'dive': { const u = clamp(c.t / 0.35, 0, 1); brx = u * 1.35; by = u * 0.04 + Math.sin(u * Math.PI) * 0.25; alx = -2.8; arx = -2.8; break; }
      case 'catch': { const u = clamp(c.t / 0.25, 0, 1); alx = arx = -2.6 * u; by = Math.sin(u * Math.PI) * 0.08; break; }
      case 'throw': { const u = clamp(c.t / 0.42, 0, 1); const w = lerp(1.2, 5.2, ease(u)); arx = w; alx = -0.9 + u; ty = lerp(-0.9, 0.6, ease(u)); tx = u * 0.35; lx = -0.5 * (1 - u); break; }
      case 'pitch': {
        const u = c.uMan != null ? c.uMan : clamp(c.t / (c.dur || 1), 0, 1.6);
        const a = ease(seg(u, 0, 0.38)), b = ease(seg(u, 0.38, 0.64)), w = ease(seg(u, 0.6, 0.8)), f = ease(seg(u, 0.8, 1.1));
        lx = -1.45 * a * fm.kick + 1.05 * b + 0.2 * f; rx = 0.25 * b + 0.5 * w; ty = -1.15 * a + 1.75 * w; tx = -0.08 * a + 0.2 * b + 0.42 * w;
        arx = lerp(lerp(-1.2 * a, 1.1, b), 5.0, w); alx = lerp(-1.2 * a, -0.4, w); bz = 0.55 * b + 0.15 * w; by = -0.06 * b;
        if (fm.slot === 1) { tz = -0.26 * w; arz = -0.14 - 0.5 * w; }
        else if (fm.slot === 2) { tx += 0.15 * b + 0.3 * w; tz = -0.45 * w; arx = lerp(lerp(-1.2 * a, 1.1, b), 3.5, w); arz = -0.14 - 1.2 * w * (1 - 0.6 * f); }
        else if (fm.slot === 3) { tx += 0.2 * b + 0.55 * w * (1 - 0.5 * f); by -= 0.18 * w * (1 - f); arx = lerp(lerp(-1.2 * a, 0.9, b), 2.4, w); arz = -0.14 - 0.9 * w; tz = -0.25 * w; }
        break;
      }
      case 'stance': ty = -0.55 + Math.sin(c.ph * 1.6) * 0.03; alx = -1.45; arx = -1.45; alz = -0.35; arz = -0.25; lz = 0.16; rz = -0.16; tx = 0.1; by = -0.03;
        if (fm.stance === 1) { tx = 0.3; lz = 0.42; rz = -0.42; lx = -0.35; rx = -0.35; by = -0.075; } else if (fm.stance === 2) { tx = 0.02; lz = 0.08; rz = -0.08; by = 0; alx = -1.75; arx = -1.75; } else if (fm.stance === 3) { ty = -0.28 + Math.sin(c.ph * 1.6) * 0.05; lz = 0.3; rz = -0.1; by = -0.035; }
        break;
      case 'swing': {
        const u = clamp(c.t / 0.34, 0, 1); const k = u < 0.27 ? 0.52 * (u / 0.27) * (u / 0.27) : 0.52 + 0.48 * ease((u - 0.27) / 0.73) * 1;
        ty = lerp(-1.05, 2.0, k); alz = -0.3; arz = -0.2; tx = 0.14; lz = 0.22; rz = -0.22; lx = -0.2 * k; by = -0.05;
        { const kk = ease(seg(u, 0, 0.3)), a0 = fm.stance === 2 ? 1.75 : 1.45, a1 = Math.acos(clamp((0.38 - c.batY) / 0.35, -1, 1)); alx = arx = -lerp(a0, a1, kk); } break;
      }
      case 'scoop': { const k = ease(clamp(c.t / 0.2, 0, 1)); tx = 1.0 * k; lx = -0.9 * k; rx = -0.9 * k; lz = 0.3 * k; rz = -0.3 * k; by = -0.21 * k; alx = -0.75 * k; arx = -0.75 * k; break; }
      case 'jump': { const u = clamp(c.t / 0.5, 0, 1), j = Math.sin(u * Math.PI); by = j * 0.62; alx = -3.05; arx = -0.5; alz = 0.08; lx = -0.5 * j; rx = 0.25 * j; tx = -0.08; break; }
      case 'slide': { const k = ease(clamp(c.t / 0.2, 0, 1)); brx = 1.38 * k; by = 0.04 * k; alx = -3.0; arx = -3.0; lx = 0.15; rx = -0.1; break; }
      case 'pump': { const u = clamp(c.t / 0.7, 0, 1), k = ease(seg(u, 0, 0.25)), d = ease(seg(u, 0.3, 0.55)); arx = -2.7 * k + 1.35 * d; arz = -0.3; alx = -0.5 * k; ty = 0.5 * k - 0.9 * d; tx = 0.25 * d; by = Math.sin(seg(u, 0, 0.4) * Math.PI) * 0.1; lx = -0.5 * d; break; }
      case 'slump': { const k = ease(clamp(c.t / 0.5, 0, 1)); tx = 0.5 * k; hx = 0.45 * k; alx = 0.12; arx = 0.12; by = -0.02 * k; break; }
      case 'hrjog': { const s = Math.sin(c.ph); lx = s * 0.6; rx = -s * 0.6; alx = -s * 0.5 - 0.2; arx = -2.85 + Math.sin(c.t * 6) * 0.12; arz = -0.25; tx = 0.08; by = Math.abs(Math.cos(c.ph)) * 0.04; break; }
      case 'bunt': { const k = ease(clamp(c.t / 0.16, 0, 1)); ty = lerp(-0.55, 0.75, k); tx = 0.22 * k; lz = 0.24; rz = -0.24; lx = -0.3 * k; rx = -0.3 * k; by = -0.06 * k; alz = -0.25; arz = 0.25; alx = arx = -lerp(1.45, Math.acos(clamp((0.38 - c.batY) / 0.35, -1, 1)), k); break; }
      case 'walk': { const s = Math.sin(c.ph * 0.9); lx = s * 0.5; rx = -s * 0.5; alx = -s * 0.4; arx = s * 0.4; break; }
    }
    const sgn = (c.mode === 'pitch' || c.mode === 'throw' || c.mode === 'pump' || c.mode === 'jump') && mir ? -1 : 1;
    if (sgn < 0) { let t = lx; lx = rx; rx = t; t = alx; alx = arx; arx = t; ty = -ty; tz = -tz; t = alz; alz = -arz; arz = -t; }
    if (c.mode === 'stance' || c.mode === 'swing' || c.mode === 'bunt') { if (c.batL) ty = -ty; }
    L.x = lx; Rr.x = rx; L.z = lz; Rr.z = rz; AL.x = alx; AR.x = arx; AL.z = alz; AR.z = arz; To.x = tx; To.y = ty; To.z = tz; c.head.rotation.x = hx;
    B.position.y = by; B.position.z = bz; B.rotation.x = brx;
    // バット
    if (c.batPivot.visible) {
      const P = c.batPivot, bl = c.batL ? -1 : 1;
      // 握りは両手の位置に置く(腕の角度から求める)。高めや低めを振ってもバットが手から離れない
      const ha = -(AL.x + AR.x) / 2, hy = 0.38 - 0.35 * Math.cos(ha), hz = 0.35 * Math.sin(ha) - 0.03;
      if (c.mode === 'swing') { const u = clamp(c.t / 0.34, 0, 1), k = ease(seg(u, 0, 0.3)); const tl = [0.75, 0.95, 0.36, 0.6][fm.stance]; P.rotation.set(lerp(-0.25, Math.PI / 2, k), 0, lerp(tl * bl, 0, k)); P.position.set(lerp(-0.1 * bl, 0, k), hy, hz); }
      else if (c.mode === 'stance') { P.rotation.set(-0.25, 0, [0.75, 0.95, 0.36, 0.6][fm.stance] * bl + Math.sin(c.ph * 1.6) * 0.05 * fm.wag); P.position.set(-0.1 * bl, hy, hz); }
      else if (c.mode === 'bunt') { const k = ease(clamp(c.t / 0.16, 0, 1)); P.rotation.set(lerp(-0.25, 0.12, k), 0, lerp(0.75 * bl, 1.5 * bl, k)); P.position.set(lerp(-0.1 * bl, 0.3 * bl, k), hy, hz); }
      else { P.rotation.set(1.9, 0, 0.3); P.position.set(0.2, 0.1, 0.1); }
    }
    const mr2 = c.x * c.x + (c.z - C.MOUND_Z) * (c.z - C.MOUND_Z), gy = mr2 < 7.84 ? 0.25 * Math.sqrt(1 - mr2 / 7.84) : 0; // マウンドの高さ
    c.root.position.set(c.x, gy, -c.z); c.root.rotation.y = c.face; c.shadow.position.x = c.x; c.shadow.position.z = -c.z; c.shadow.position.y = 0.03 + gy;
  }
  R.faceTo = function (c, x, z) { c.face = Math.atan2(x - c.x, -(z - c.z)); };

  // ---------- 初期化 ----------
  R.init = function (gl, ov) {
    R.gl = gl; R.ov = ov; R.g = ov.getContext('2d');
    const r = R.renderer = new T.WebGLRenderer({ canvas: gl, antialias: true, powerPreference: 'high-performance' });
    if ('outputColorSpace' in r) r.outputColorSpace = 'srgb';
    const scene = R.scene = new T.Scene(); scene.background = new T.Color(0x070c18);
    R.cam = new T.PerspectiveCamera(30, 1, 0.1, 1200);
    scene.add(new T.HemisphereLight(0xdfe8ff, 0x6f8f7a, 2.6));
    const d1 = new T.DirectionalLight(0xfff3d6, 2.4); d1.position.set(-30, 70, 60); scene.add(d1);
    const d2 = new T.DirectionalLight(0xcfe0ff, 1.0); d2.position.set(50, 60, -80); scene.add(d2);
    geos(); buildStadium(scene);
    C.SLOTS.filter(s => s !== 'DH').concat(['P']).forEach(s => { R.chars[s] = makeChar(scene); });
    ['bat', 'r1', 'r2', 'r3', 'r4'].forEach(s => { R.chars[s] = makeChar(scene); R.chars[s].show(false); });
    R.ball = new T.Mesh(new T.SphereGeometry(0.06, 14, 10), new T.MeshBasicMaterial({ color: 0xffffff })); scene.add(R.ball); R.ball.visible = false;
    R.ballSh = new T.Mesh(new T.CircleGeometry(0.11, 12), SHM()); R.ballSh.rotation.x = -Math.PI / 2; R.ballSh.position.y = 0.035; scene.add(R.ballSh); R.ballSh.visible = false;
    R.mitt = new T.Mesh(new T.SphereGeometry(0.12, 14, 10), new T.MeshBasicMaterial({ color: 0xa5602c, transparent: true, opacity: 0.6, depthWrite: false })); R.mitt.scale.set(1, 1.1, 0.5); scene.add(R.mitt); R.mitt.visible = false;
    R.camPos = new T.Vector3(0, 30, 60); R.camLook = new T.Vector3(0, 0, -40); R.camFov = 30;
    R.sheets = {}; ['hit_orange', 'hit_blue', 'shockwave_orange', 'dust_landing', 'sparkle_gold', 'buff_up', 'confetti'].forEach(id => { const im = new Image(); im.src = 'fx/' + id + '.webp'; R.sheets[id] = im; });
    R.FXD = { hit_orange: { f: 16, add: 1 }, hit_blue: { f: 16, add: 1 }, shockwave_orange: { f: 16, add: 1 }, dust_landing: { f: 24, add: 0 }, sparkle_gold: { f: 20, add: 1 }, buff_up: { f: 24, add: 1 }, confetti: { f: 32, add: 0 } };
    R.resize(); R.resetField(); R.ready = true;
  };
  R.resize = function () {
    const w = window.innerWidth, h = window.innerHeight, pr = Math.min(window.devicePixelRatio || 1, 1.75);
    R.w = w; R.h = h; R.pr = pr; R.renderer.setPixelRatio(pr); R.renderer.setSize(w, h, false);
    R.ov.width = Math.round(w * pr); R.ov.height = Math.round(h * pr); R.cam.aspect = w / h; R.portrait = h > w;
  };
  R.plateFov = function () { return Math.max(25, 2 * Math.atan((R.portrait ? 0.2 : 0.27) / R.cam.aspect) / DEG); };

  // 守備位置に戻す
  R.resetField = function () {
    for (const s in C.FPOS) { const c = R.chars[s]; const p = C.FPOS[s]; c.x = p.x; c.z = p.z; c.face = 0; c.speed = 0; c.setMode(s === 'C' ? 'squat' : s === 'P' ? 'idle' : 'ready'); c.show(true); c.setAlpha(1); c.setRole('field', c.lefty); if (s !== 'C' && s !== 'P') R.faceTo(c, 0, 0); }
    R.chars.P.z = C.MOUND_Z; R.chars.C.face = Math.PI;
    R.chars.C.show(R.camMode !== 'plate');
  };
  R.setTeams = function (fld, bat) {
    R.fldTeam = fld; R.batTeam = bat;
    const map = {}; fld.lineup.forEach(it => { if (it.slot !== 'DH') map[it.slot] = it.p; }); map.P = fld.pitcher;
    for (const s in map) { const c = R.chars[s]; c.setTeam(fld.colors, map[s].look.skin); c.lefty = map[s].hand === 'L'; c.form = R.formOf(map[s]); c.root.scale.setScalar(map[s].look.tall); c.setRole('field', c.lefty); }
    ['bat', 'r1', 'r2', 'r3', 'r4'].forEach(s => R.chars[s].setTeam(bat.colors));
    R.resetField();
  };
  R.setBatter = function (p) {
    const c = R.chars.bat; c.batL = p.bats === 'L'; c.form = R.formOf(p); c.setTeam(R.batTeam.colors, p.look.skin); c.root.scale.setScalar(p.look.tall); c.setRole('bat'); c.show(true); c.setAlpha(1);
    c.x = c.batL ? 1.0 : -1.0; c.z = 0.42; c.face = c.batL ? -Math.PI / 2 : Math.PI / 2; c.speed = 0; c.setMode('stance');
  };
  // 塁上の走者を表示
  R.setRunners = function (bases) {
    for (let i = 0; i < 3; i++) { const c = R.chars['r' + (i + 1)]; const p = bases[i]; if (!p) { c.show(false); continue; } const b = C.BASES[i + 1], n = C.BASES[(i + 2) % 4]; c.setTeam(R.batTeam.colors, p.look.skin); c.setRole('run'); c.show(true); c.setAlpha(1); const dx = n.x - b.x, dz = n.z - b.z, l = Math.hypot(dx, dz); c.x = b.x + dx / l * 2.5; c.z = b.z + dz / l * 2.5; c.speed = 0; c.setMode('ready'); R.faceTo(c, 0, 0); }
    R.chars.r4.show(false);
  };

  // ---------- カメラ ----------
  R.setCam = function (mode, snap) { R.camMode = mode; R.camSnap = !!snap; if (R.chars.C) R.chars.C.show(mode !== 'plate'); };
  function updateCam(dt) {
    let pos, look, fov, k = 4;
    const t = performance.now() / 1000;
    if (R.camMode === 'title') { const a = t * 0.05; pos = new T.Vector3(Math.sin(a) * 58, 30 + Math.sin(t * 0.11) * 5, -44 + Math.cos(a) * 66); look = new T.Vector3(0, 2, -44); fov = R.portrait ? 62 : 40; k = 1.5; }
    else if (R.camMode === 'plate') { pos = new T.Vector3(0, 1.78, 4.7); look = new T.Vector3(0, R.portrait ? 0.62 : 0.4, -5.3); fov = R.plateFov(); k = 7; }
    else if (R.camMode === 'mound') { // 投手の後ろ。投げる動きが見えるよう全身を入れ、ゾーンは投手と重ならない位置に置く
      const sd = R.moundSide || 1, a = R.cam.aspect;
      if (R.portrait) { // 上の表示(得点板と選手の札)の下に、打者のバットの先まで収まるように向きを決める
        const tv = Math.max(0.0314 / a, 0.068), ac = Math.atan(1.7 / 38.04) + (0.5 - 134 / R.h) * 2 * Math.atan(tv);
        pos = new T.Vector3(0, 3.6, -C.MOUND_Z - 20); look = new T.Vector3(0, 3.6 - Math.tan(ac) * 38.04, -C.PLATE_Z); fov = 2 * Math.atan(tv) / DEG; }
      else { pos = new T.Vector3(-1.6 * sd, 2.4, -C.MOUND_Z - 20); look = new T.Vector3(0.66 * sd, 0.21, -C.PLATE_Z); fov = 2 * Math.atan(Math.max(0.0402, 0.0577 / a)) / DEG; }
      k = 7;
    }
    else if (R.camMode === 'batter') { pos = new T.Vector3(R.camSide * 3.4, 1.7, -3.2); look = new T.Vector3(R.camSide * -0.5, 1.0, 0.3); fov = R.portrait ? 52 : 34; k = 3; }
    else { // play
      const b = R.focus || { x: 0, y: 0, z: 40 }; const d = Math.hypot(b.x, b.z);
      const hx = b.x * 0.72, hz = b.z * 0.72;
      look = new T.Vector3(hx, Math.min(b.y, 30) * 0.45 + 1, -hz - 4);
      pos = new T.Vector3(hx * 0.45, 17 + d * 0.16, -hz + 36 + d * 0.2); fov = R.portrait ? 58 : 38; k = R.camK || 3.2;
    }
    R.camSettled = R.camSnap || R.camPos.distanceTo(pos) < 0.8;
    if (R.camSnap) { R.camPos.copy(pos); R.camLook.copy(look); R.camFov = fov; R.camSnap = false; }
    else { const f = 1 - Math.exp(-k * dt); R.camPos.lerp(pos, f); R.camLook.lerp(look, f); R.camFov = lerp(R.camFov, fov, f); }
    const cam = R.cam; cam.position.copy(R.camPos);
    if (R.shake > 0.001) { const s = R.shake; cam.position.x += (rnd() - 0.5) * s; cam.position.y += (rnd() - 0.5) * s * 1.4; R.shake *= Math.exp(-9 * dt); }
    cam.fov = R.camFov; cam.updateProjectionMatrix(); cam.lookAt(R.camLook);
  }
  // sim 座標 → 画面 px
  const tmp = new T.Vector3();
  R.project = function (x, y, z) { tmp.set(x, y, -z).project(R.cam); return { x: (tmp.x * 0.5 + 0.5) * R.w, y: (-tmp.y * 0.5 + 0.5) * R.h, vis: tmp.z < 1 }; };
  const ray = new T.Raycaster(), ndc = new T.Vector2();
  R.screenToZone = function (px, py) { // 画面 → ゾーン面(simZ = PLATE_Z)
    ndc.set(px / R.w * 2 - 1, -(py / R.h * 2 - 1)); ray.setFromCamera(ndc, R.cam); const o = ray.ray.origin, d = ray.ray.direction; const t = (-C.PLATE_Z - o.z) / d.z; return { x: o.x + d.x * t, y: o.y + d.y * t };
  };
  R.pxPerM = function () { const a = R.project(0, 0.8, C.PLATE_Z), b = R.project(1, 0.8, C.PLATE_Z); return Math.abs(b.x - a.x); };

  // ---------- ボール ----------
  R.setBall = function (p, trail) { // p: sim 座標 {x,y,z} か null
    if (!p) { R.ball.visible = false; R.ballSh.visible = false; R.trail.length = 0; return; }
    R.ball.visible = true; R.ball.position.set(p.x, p.y, -p.z); R.ball.scale.setScalar(R.camMode === 'play' ? 2.3 : 1); R.ballSh.visible = true; R.ballSh.position.x = p.x; R.ballSh.position.z = -p.z;
    const s = clamp(1 + p.y * 0.06, 1, 3); R.ballSh.scale.setScalar(s); R.ballSh.material.opacity = clamp(0.4 - p.y * 0.012, 0.1, 0.4);
    if (trail) { R.trail.push({ x: p.x, y: p.y, z: p.z }); if (R.trail.length > 14) R.trail.shift(); } else R.trail.length = 0;
  };

  // ---------- エフェクト ----------
  R.fxAt = function (id, x, y, z, size, o) { R.fx.push(Object.assign({ id, x, y, z, size, t: 0, speed: 1 }, o || {})); };
  R.fxScreen = function (id, sx, sy, sizePx, o) { R.fx.push(Object.assign({ id, sx, sy, sizePx, t: 0, speed: 1 }, o || {})); };
  R.float = function (text, x, y, z, color) { R.floats.push({ text, x, y, z, t: 0, color: color || '#f4f1e6' }); };
  R.zoneState = null; // {cursor:{x,y,rx,ry,strong}, marker:{x,y,k}, gauge:{...}, aim:{x,y}, show:true, result:{x,y,kind}}
  function drawOverlay(dt) {
    const g = R.g, pr = R.pr; g.setTransform(pr, 0, 0, pr, 0, 0); g.clearRect(0, 0, R.w, R.h);
    const zs = R.zoneState;
    if (zs && zs.show && (R.camMode === 'plate' || R.camMode === 'mound')) {
      const Z = C.ZONE, zc = C.PLATE_Z; const a = R.project(Z.x0, Z.y1, zc), b = R.project(Z.x1, Z.y0, zc); const w = Math.abs(b.x - a.x), h = b.y - a.y, x0 = Math.min(a.x, b.x); if (a.vis && b.vis && w > 8 && h > 8 && R.camSettled) {
      g.lineWidth = 2; g.strokeStyle = 'rgba(244,241,230,0.75)'; g.strokeRect(x0, a.y, w, h);
      g.lineWidth = 1; g.strokeStyle = 'rgba(244,241,230,0.22)'; g.beginPath(); for (let i = 1; i < 3; i++) { g.moveTo(x0 + w * i / 3, a.y); g.lineTo(x0 + w * i / 3, a.y + h); g.moveTo(x0, a.y + h * i / 3); g.lineTo(x0 + w, a.y + h * i / 3); } g.stroke();
      const ppm = w / (Z.x1 - Z.x0);
      if (zs.marks) for (const mk of zs.marks) { const p = R.project(mk.x, mk.y, zc); g.globalAlpha = mk.a; g.fillStyle = mk.color; g.beginPath(); g.arc(p.x, p.y, 0.037 * ppm, 0, 7); g.fill(); g.globalAlpha = 1; }
      if (zs.aim) { const p = R.project(zs.aim.x, zs.aim.y, zc); g.strokeStyle = '#ffb627'; g.lineWidth = 2.5; g.beginPath(); g.arc(p.x, p.y, 0.05 * ppm, 0, 7); g.stroke(); g.beginPath(); g.moveTo(p.x - 0.09 * ppm, p.y); g.lineTo(p.x - 0.03 * ppm, p.y); g.moveTo(p.x + 0.03 * ppm, p.y); g.lineTo(p.x + 0.09 * ppm, p.y); g.moveTo(p.x, p.y - 0.09 * ppm); g.lineTo(p.x, p.y - 0.03 * ppm); g.moveTo(p.x, p.y + 0.03 * ppm); g.lineTo(p.x, p.y + 0.09 * ppm); g.stroke();
        if (zs.breakTo) { const q = R.project(zs.breakTo.x, zs.breakTo.y, zc); g.setLineDash([4, 5]); g.strokeStyle = 'rgba(255,182,39,0.7)'; g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(p.x, p.y); g.stroke(); g.setLineDash([]); }
        if (zs.gauge != null) { const u = zs.gauge; const rad = (0.05 + Math.max(0, 1 - u) * 0.42) * ppm; g.lineWidth = 4; g.strokeStyle = u > 1.075 ? '#ff4d3d' : u >= 0.93 ? '#3ddc84' : '#f4f1e6'; g.beginPath(); g.arc(p.x, p.y, Math.max(1, u > 1 ? (0.05 - Math.min(0.03, (u - 1) * 0.12)) * ppm : rad), 0, 7); g.stroke(); }
      }
      if (zs.marker) { const p = R.project(zs.marker.x, zs.marker.y, zc); const rad = (0.045 + Math.max(0, 1 - zs.marker.k) * 0.12) * ppm; g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,' + (0.25 + zs.marker.k * 0.6) + ')'; g.beginPath(); g.arc(p.x, p.y, rad, 0, 7); g.stroke(); }
      if (zs.cursor) {
        const cu = zs.cursor, p = R.project(cu.x, cu.y, zc); const rx = cu.rx * ppm, ry = cu.ry * ppm; const col = cu.strong ? '#ff6a3d' : '#ffb627';
        g.fillStyle = cu.strong ? 'rgba(255,106,61,0.16)' : 'rgba(255,182,39,0.14)'; g.strokeStyle = col; g.lineWidth = 2.5; g.beginPath(); if (cu.bunt) { const w = rx * 1.3, h2 = Math.max(5, ry * 0.3); g.moveTo(p.x - w, p.y - h2); g.lineTo(p.x + w, p.y - h2); g.arc(p.x + w, p.y, h2, -1.5708, 1.5708); g.lineTo(p.x - w, p.y + h2); g.arc(p.x - w, p.y, h2, 1.5708, 4.7124); } else g.ellipse(p.x, p.y, rx, ry, 0, 0, 7); g.fill(); g.stroke();
        g.fillStyle = col; g.beginPath(); g.ellipse(p.x, p.y, rx * 0.22, ry * 0.22, 0, 0, 7); g.fill();
      }
    } }
    if (R.landMark && R.camMode === 'play') { const lm = R.landMark, p = R.project(lm.x, 0.05, lm.z), q = R.project(lm.x + 1, 0.05, lm.z); if (p.vis && q.vis) { const r = Math.abs(q.x - p.x) * (1.2 + (1 - lm.k) * 2.2); g.strokeStyle = 'rgba(255,182,39,' + (0.35 + lm.k * 0.6) + ')'; g.lineWidth = 3; g.beginPath(); g.ellipse(p.x, p.y, r, r * 0.42, 0, 0, 7); g.stroke(); } }
    // 球の軌跡
    if (R.trail.length > 2 && R.ball.visible) { g.lineCap = 'round'; for (let i = 1; i < R.trail.length; i++) { const a = R.trail[i - 1], b = R.trail[i]; const pa = R.project(a.x, a.y, a.z), pb = R.project(b.x, b.y, b.z); if (!pa.vis || !pb.vis) continue; g.strokeStyle = 'rgba(255,255,255,' + (i / R.trail.length * 0.5) + ')'; g.lineWidth = 1 + i / R.trail.length * 4; g.beginPath(); g.moveTo(pa.x, pa.y); g.lineTo(pb.x, pb.y); g.stroke(); } }
    // スプライト
    for (let i = R.fx.length - 1; i >= 0; i--) {
      const f = R.fx[i], d = R.FXD[f.id], im = R.sheets[f.id]; f.t += dt * f.speed; const fr = Math.floor(f.t * 30);
      if (fr >= d.f) { R.fx.splice(i, 1); continue; } if (fr < 0 || !im || !im.complete || !im.naturalWidth) continue;
      let sx, sy, size;
      if (f.sx != null) { sx = f.sx; sy = f.sy; size = f.sizePx; } else { const p = R.project(f.x, f.y, f.z); if (!p.vis) continue; const q = R.project(f.x + 1, f.y, f.z), q2 = R.project(f.x, f.y + 1, f.z); size = f.size * Math.max(Math.hypot(q.x - p.x, q.y - p.y), Math.hypot(q2.x - p.x, q2.y - p.y)); sx = p.x; sy = p.y - (f.ground ? size * 0.3 : 0); }
      const cs = im.naturalWidth / 8; g.globalCompositeOperation = d.add ? 'lighter' : 'source-over'; g.globalAlpha = f.alpha || 1;
      g.drawImage(im, (fr % 8) * cs, Math.floor(fr / 8) * cs, cs, cs, sx - size / 2, sy - size / 2, size, size);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
    // 塁上の判定の文字
    for (let i = R.floats.length - 1; i >= 0; i--) {
      const f = R.floats[i]; f.t += dt; if (f.t > 1.3) { R.floats.splice(i, 1); continue; }
      const p = R.project(f.x, f.y + 2.2 + ease(f.t / 0.3) * 0.8, f.z); if (!p.vis) continue; const s = 1 + (1 - ease(f.t / 0.15)) * 0.6;
      g.globalAlpha = f.t > 1 ? (1.3 - f.t) / 0.3 : 1; g.font = '900 ' + Math.round(24 * s) + 'px "Zen Kaku Gothic New","Noto Sans JP",sans-serif'; g.textAlign = 'center'; g.lineWidth = 4; g.strokeStyle = '#0a1022'; g.strokeText(f.text, p.x, p.y); g.fillStyle = f.color; g.fillText(f.text, p.x, p.y); g.globalAlpha = 1;
    }
    if (R.flash > 0.01) { g.fillStyle = 'rgba(255,246,220,' + Math.min(0.7, R.flash) + ')'; g.fillRect(0, 0, R.w, R.h); R.flash *= Math.exp(-7 * dt); }
  }

  R.frame = function (dt, animDt) {
    for (const k in R.chars) { const c = R.chars[k]; if (c.visible) poseChar(c, animDt); }
    if (R.crowdMat && R.cheer > 0) { R.crowdMat.map.offset.y = Math.sin(performance.now() / 60) * 0.012 * Math.min(1, R.cheer); R.cheer -= dt; }
    if (R.world) worldTick(dt);
    updateCam(dt); R.renderer.render(R.scene, R.cam); drawOverlay(dt);
  };
})();
