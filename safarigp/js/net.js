'use strict';
/* P2Pマルチプレイ。
   - 部屋を作った人(ホスト)がCPUの動物とコースの仕掛けを受け持つ。
   - 各自が自分の動物を自分の画面で動かし、位置を1秒に20回送り合う(操作の遅れが出ない)。
   - 「落とされる・滑る・流される」は、やられる側の画面で判定する。能力やアイテムは出来事として全員に配る。 */

const ROOM_PREFIX = 'bousou-safari-gp-', CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', NST = ['ride', 'thrown', 'foot', 'fall', 'rescue'];
const PEER_URLS = ['https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js', 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'];

const cleanName = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').trim().slice(0, 10);
const escH = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const inRace = () => G.mode === 'count' || G.mode === 'race' || G.mode === 'result';
const NET = {
  name: (() => { try { return cleanName(localStorage.getItem('safarigp_name')); } catch (e) { return ''; } })(),
  on: false, host: false, me: 0, code: '', mem: [], phase: 'lobby', tr: null, cnt: 0, acc: 0, keys: {}, seen: {}, pg: 0, lat: 0.05, rtts: [], rk: null,
  uid() { return (this.me + 1) * 100000 + ++this.cnt; },
  ev(e) { if (!this.on || !this.tr) return; if (this.host) this.tr.all({ t: 'ev', e }); else this.tr.to('host', { t: 'ev', e }); },
  mock() { return /[?&]net=bc/.test(location.search); },
  supported() { if (this.mock()) return true; try { if (window.self !== window.top) return false; } catch (e) { return false; } return typeof RTCPeerConnection !== 'undefined'; },

  /* ---- 部屋 ---- */
  create(cb) {
    this.close(); this.code = Array.from({ length: 5 }, () => CODE_CHARS[(Math.random() * CODE_CHARS.length) | 0]).join('');
    this.open(true, (err) => { if (err) { this.close(); return cb(err); } this.on = true; this.host = true; this.me = 0; this.phase = 'lobby'; this.mem = [{ id: 0, animal: G.sel, name: this.name }]; cb(null); });
  },
  join(code, cb) {
    this.close(); this.code = code.toUpperCase().replace(/[^A-Z0-9]/g, ''); this.joinCb = cb;
    this.open(false, (err) => { if (err) { this.close(); return cb(err); } this.tr.to('host', { t: 'jn', n: this.name }); this.joinT = setTimeout(() => { if (!this.on) { this.close(); cb('timeout'); } }, 12000); });
  },
  close() { clearTimeout(this.joinT); if (this.tr) { try { this.tr.close(); } catch (e) {} } this.tr = null; this.on = false; this.host = false; this.me = 0; this.mem = []; this.keys = {}; this.seen = {}; this.phase = 'lobby'; },
  open(host, cb) {
    const h = { join: (k) => this.onJoin(k), leave: (k) => this.onLeave(k), msg: (k, m) => this.onMsg(k, m) };
    if (this.mock()) { this.tr = mockTransport(this.code, host, h); return setTimeout(() => cb(null), 30); }
    loadPeer((ok) => { if (!ok) return cb('lib'); peerTransport(this.code, host, h, (err, tr) => { if (err) return cb(err); this.tr = tr; cb(null); }); });
  },
  room() { if (this.host && this.tr) this.tr.all({ t: 'rm', m: this.mem.map((m) => ({ id: m.id, animal: m.animal, name: m.name || '' })), ph: this.phase }); UI.room(); },
  freeAnimal(want, id) { const used = this.mem.filter((m) => m.id !== id).map((m) => m.animal); if (want !== undefined && !used.includes(want)) return want; for (let i = 0; i < ANIMALS.length; i++) if (!used.includes(i)) return i; return 0; },
  pick(animal) { // 自分の動物を選ぶ(ほかの人と同じ動物は選べない)
    if (!this.on) return;
    if (this.host) { const m = this.mem[0]; m.animal = this.freeAnimal(animal, 0); G.sel = m.animal; this.room(); } else this.tr.to('host', { t: 'pk', a: animal });
  },
  nextFree(from, d) { const used = this.mem.filter((m) => m.id !== this.me).map((m) => m.animal); let a = from; for (let i = 0; i < ANIMALS.length; i++) { a = (a + d + ANIMALS.length) % ANIMALS.length; if (!used.includes(a)) return a; } return from; },

  onJoin(key) {
    if (!this.host) return;
    if (this.mem.length >= ANIMALS.length) { this.tr.to(key, { t: 'no', why: 'full' }); return; }
    let id = 1; while (this.mem.some((m) => m.id === id)) id++;
    const m = { id, animal: this.freeAnimal(undefined, id), key }; this.mem.push(m); this.keys[key] = m; this.seen[key] = performance.now();
    this.tr.to(key, { t: 'hi', me: id }); this.room();
  },
  onLeave(key) {
    if (this.host) {
      const m = this.keys[key]; if (!m) return; delete this.keys[key]; delete this.seen[key]; this.mem = this.mem.filter((x) => x !== m);
      for (const r of G.racers) if (r.owner === m.id) { r.owner = -1; r.local = true; r.net = null; if (r.ab && r.ab.ghost) r.ab = null; } // 抜けた人の動物はCPUが引き継ぐ
      this.room(); UI.msg('1人が部屋を出ました');
    } else if (key === 'host') {
      const racing = this.on && (G.mode === 'count' || G.mode === 'race' || G.mode === 'result');
      for (const r of G.racers) { r.local = true; r.net = null; if (!r.isPlayer) r.owner = -1; if (r.ab && r.ab.ghost) r.ab = null; } // 残りはこの画面のCPUにして走り続ける
      const was = this.on; this.close();
      if (was) { UI.msg('部屋を作った人との接続が切れました'); if (!racing) UI.leave(); UI.room(); } else if (this.joinCb) { const cb = this.joinCb; this.joinCb = null; cb('lost'); }
    }
  },
  onMsg(key, m) {
    if (!m || typeof m !== 'object') return; this.seen[key] = performance.now();
    if (this.host) {
      const mm = this.keys[key];
      if (m.t === 'jn') { if (mm) { mm.name = cleanName(m.n); this.room(); } return; } if (!mm) { this.tr.to(key, { t: 'no', why: 'lost' }); return; } // 一度切れたと判断した相手には、そのことを知らせる
      if (m.t === 'pk') { mm.animal = this.freeAnimal(m.a | 0, mm.id); this.room(); }
      else if (m.t === 'st') { const r = G.racers.find((q) => q.owner === mm.id); if (r && !r.local && m.r) applySnap(r, m.r, m.T); }
      else if (m.t === 'ev') { if (!evOk(mm, m.e)) return; if (inRace()) handleEv(m.e); this.tr.all({ t: 'ev', e: m.e }, key); } // ホストが確かめてから全員に配る
      else if (m.t === 'pg' && m.c) this.tr.to(key, { t: 'pp', c: m.c });
    } else {
      if (m.t === 'hi') { clearTimeout(this.joinT); this.me = m.me; this.on = true; const cb = this.joinCb; this.joinCb = null; if (cb) cb(null); }
      else if (m.t === 'no') { if (this.on) return this.onLeave('host'); const cb = this.joinCb; this.joinCb = null; this.close(); if (cb) cb(m.why); }
      else if (!this.on) return;
      else if (m.t === 'rm') { this.mem = (m.m || []).map((x) => ({ id: x.id | 0, animal: x.animal | 0, name: cleanName(x.name) })); this.phase = m.ph; const me = this.mem.find((x) => x.id === this.me); if (me && me.animal !== G.sel && G.mode === 'title') UI.setAnimal(me.animal); UI.room(); }
      else if (m.t === 'go') { this.phase = 'race'; UI.startNet(m.seed, m.ro); }
      else if (m.t === 'lb') { this.phase = 'lobby'; UI.leaveRace(); }
      else if (m.t === 'sn') this.onSnap(m);
      else if (m.t === 'pp') { const rtt = (performance.now() - m.c) / 1000; if (rtt > 0 && rtt < 3) { this.rtts.push(rtt); if (this.rtts.length > 8) this.rtts.shift(); this.lat = Math.min(...this.rtts) / 2; } } // 片道の遅れ = いちばん速かった往復の半分
      else if (m.t === 'ev') { if (inRace() && this.phase === 'race') handleEv(m.e); }
    }
  },
  onSnap(m) {
    if (G.mode !== 'count' && G.mode !== 'race' && G.mode !== 'result') return;
    if (G.mode === 'count') { if (m.md === 1) G.cd = Math.min(G.cd, 0.001); else if (Math.abs(G.cd - m.cd) > 0.08) G.cd = m.cd; }
    else if (m.md === 1) { const d = m.T + this.lat - G.raceT; if (Math.abs(d) > 0.3) G.raceT += d; else if (Math.abs(d) > 0.01) G.raceT += d * 0.3; } // 時計をホストに合わせる。全員のゴール時刻と位置の見積もりが同じ物差しになる
    if (m.rk) this.rk = { o: m.rk, t: G.t };
    for (const a of m.r) { const r = G.racers.find((q) => q.id === a[0]); if (r && !r.local) applySnap(r, a, m.T); }
  },

  /* ---- レース ---- */
  start(newSeed) { // ホストだけ。全員のレースを始める
    if (!this.host) return;
    const seed = newSeed ? (Math.random() * 1e6) | 0 : G.seed, hum = this.mem.map((m) => ({ a: m.animal, o: m.id })), used = hum.map((h) => h.a);
    const cpu = ANIMALS.map((_, i) => i).filter((i) => !used.includes(i)); for (let i = cpu.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [cpu[i], cpu[j]] = [cpu[j], cpu[i]]; }
    cpu.length = Math.max(0, TUNE.racers - hum.length); for (let i = 0; i < cpu.length; i++) cpu[i] = { a: cpu[i], o: -1 }; // 6人より少ないときだけ、残りの動物からくじでCPUを入れる。部屋は動物の数(10)まで
    const ro = [...cpu.slice(0, 2), ...hum, ...cpu.slice(2)];
    this.phase = 'race'; this.tr.all({ t: 'go', seed, ro }); UI.startNet(seed, ro); this.room();
  },
  lobby() { if (!this.host) return; this.phase = 'lobby'; this.tr.all({ t: 'lb' }); UI.leaveRace(); this.room(); },
  tick(dt) {
    if (!this.on || !this.tr) return;
    this.pg += dt; if (this.pg > 2) { // 生存確認。9秒音沙汰がなければ切れたとみなす
      this.pg = 0; const now = performance.now();
      if (this.host) { this.tr.all({ t: 'pg' }); for (const key in this.keys) if (now - (this.seen[key] || now) > 9000) { this.tr.to(key, { t: 'no', why: 'lost' }); this.onLeave(key); } }
      else { this.tr.to('host', { t: 'pg', c: now }); if (now - (this.seen.host || now) > 9000) { this.onLeave('host'); return; } }
    }
    this.acc += dt; if (this.acc < 0.05) return; this.acc = 0;
    if (G.mode !== 'count' && G.mode !== 'race' && G.mode !== 'result') return;
    const md = G.mode === 'count' ? 0 : 1, T = +G.raceT.toFixed(3);
    const rk = this.host ? G.racers.slice().sort((a, b) => a.rank - b.rank).map((r) => r.id) : null; // 順位はホストが決めて配る
    if (this.host) { for (const key in this.keys) { const id = this.keys[key].id; this.tr.to(key, { t: 'sn', T, cd: +G.cd.toFixed(3), md, rk, r: G.racers.filter((r) => r.owner !== id).map(packR) }); } }
    else if (G.player) this.tr.to('host', { t: 'st', T, r: packR(G.player) });
  },
};

/* ---- 1頭ぶんの状態を小さな配列にして送る ---- */
function packR(r) {
  const f = (r.air ? 1 : 0) | (r.drift.on ? 2 : 0) | (r.drift.dir > 0 ? 4 : 0) | (r.boostT > 0 ? 8 : 0) | (r.shieldT > 0 ? 16 : 0) | (r.invT > 0 ? 32 : 0) | (r.faceBack ? 64 : 0) | (r.fin ? 128 : 0) | (r.gauge >= 1 ? 256 : 0)
    | (r.spinT > 0 ? 512 : 0) | (r.washT > 0 ? 1024 : 0) | (r.call ? 2048 : 0) | (r.call && r.call.chest > 0 ? 4096 : 0) | (r.footT < 0.45 ? 8192 : 0) | (r.fdir < 0 ? 16384 : 0) | (r.onIce ? 32768 : 0);
  const n = (v, k) => Math.round(v * k) / k;
  return [r.id, NST.indexOf(r.state), n(r.s, 100), n(r.x, 100), n(r.y, 100), n(r.v, 10), n(r.al, 1000), n(r.rs, 100), n(r.rx, 100), n(r.ry, 100), f, r.drift.lvl, n(r.finT, 100)];
}
/* ---- 届いた状態を、よその動物に当てはめる ---- */
function applySnap(r, a, T) {
  const n = r.net || (r.net = { T: -1, vs: 0, vx: 0, vy: 0, vrs: 0, vrx: 0, vry: 0 }), st = NST[a[1]] || 'ride', prev = r.state, f = a[10], dT = T - n.T;
  if (dT < -0.001 && dT > -5) return; // 古い便は捨てる
  if (dT > 0.01 && dT < 0.5 && st === prev) { n.vs = (a[2] - n.s) / dT; n.vx = (a[3] - n.x) / dT; n.vy = (a[4] - n.y) / dT; n.vrs = (a[7] - n.rs) / dT; n.vrx = (a[8] - n.rx) / dT; n.vry = (a[9] - n.ry) / dT; }
  else { n.vs = st === 'ride' ? a[5] : 0; n.vx = n.vy = n.vrs = n.vrx = n.vry = 0; }
  n.s = a[2]; n.x = a[3]; n.y = a[4]; n.rs = a[7]; n.rx = a[8]; n.ry = a[9]; n.T = T; n.recv = G.t;
  r.v = a[5]; r.al = a[6]; r.air = !!(f & 1); r.drift.on = !!(f & 2); r.drift.dir = f & 4 ? 1 : -1; r.drift.lvl = a[11];
  r.boostT = f & 8 ? 0.3 : 0; r.shieldT = f & 16 ? 1 : 0; r.invT = f & 32 ? 0.3 : 0; r.faceBack = !!(f & 64); r.gauge = f & 256 ? 1 : 0; r.spinT = f & 512 ? 0.2 : 0; r.washT = f & 1024 ? 0.2 : 0;
  r.call = f & 2048 ? { chest: f & 4096 ? 1 : 0 } : null; r.footT = f & 8192 ? 0 : 1; r.fdir = f & 16384 ? -1 : 1; r.onIce = !!(f & 32768);
  if (f & 128 && !r.fin) { r.fin = true; r.finT = a[12]; }
  if (st !== prev) {
    r.state = st; r.s = n.s; r.x = n.x; r.y = n.y; r.rs = n.rs; r.rx = n.rx; r.ry = n.ry;
    if (st === 'thrown' && prev === 'ride') { r.ab = null; fx('hit_orange', { s: r.s, x: r.x, y: r.y + 2.2, size: 9 }); shakeAt(r.s, TUNE.shake.mid); sndAt('hit', r.s); }
    else if (st === 'ride' && (prev === 'foot' || prev === 'thrown')) { r.squash = 1; fx('dust_landing', { s: r.s, x: r.x, size: 7, mode: 'up' }); fx('sparkle_gold', { s: r.s, x: r.x, y: 3, size: 6 }); sndAt('mount', r.s); }
    else if (st === 'rescue') fx('teleport', { s: r.s, x: 0, size: 16, mode: 'up' });
    else if (st === 'fall') r.fallT = 0;
    if (st !== 'ride' && r.ab) r.ab = null;
  }
}
/* ---- よその動物を、届いた位置へなめらかに寄せる ---- */
function ghostUpdate(r, dt) {
  const n = r.net;
  if (n && n.recv !== undefined) {
    const e = G.mode === 'race' || G.mode === 'result' ? clamp(G.raceT - n.T, 0, 0.6) : Math.min(0.25, G.t - n.recv), k = Math.min(1, 14 * dt);
    const go = (key, target, snapAt) => { r[key] = Math.abs(target - r[key]) > snapAt ? target : r[key] + (target - r[key]) * k; };
    go('s', n.s + n.vs * e, 30); go('x', n.x + n.vx * e, 9); go('y', n.y + n.vy * e, 16); go('rs', n.rs + n.vrs * e, 30); go('rx', n.rx + n.vrx * e, 9); go('ry', Math.max(0, n.ry + n.vry * e), 16);
  }
  if (r.state === 'fall') r.fallT += dt;
  if (r.spinT > 0 || r.washT > 0 || r.state === 'fall') r.vyaw += dt * 13; else r.vyaw *= Math.exp(-8 * dt);
  r.ph += dt * (r.air ? 6 : 4 + r.v * 0.42); if (r.state === 'foot' && n && Math.abs(n.vrs) + Math.abs(n.vrx) > 1) r.fph += dt * 17;
  r.squash *= Math.exp(-7 * dt); r.lean += ((r.drift.on ? r.drift.dir * 0.3 : clamp(r.al * 0.4, -0.16, 0.16)) - r.lean) * Math.min(1, 8 * dt);
  r.slide += ((r.def.id === 'penguin' && ((r.onIce && isOn(r)) || (r.ab && r.ab.k === 'ice')) ? 1 : 0) - r.slide) * Math.min(1, 7 * dt);
  if (r.ab) updAbility(r, dt);
  if (r.drift.on && !r.air && r.drift.lvl > 0 && Math.random() < 0.6) { const col = [[0.4, 0.9, 1, 1], [1, 0.62, 0.15, 1], [1, 0.35, 0.6, 1]][r.drift.lvl - 1]; puff(TRK.pos(r.s - 1.4, r.x + r.drift.dir * 0.8, 0.3), [rand(-3, 3), rand(3, 8), rand(-3, 3)], { life: 0.32, size: 0.4, col, grav: 16 }); }
}
/* ---- 出来事(能力・アイテム・拾った物)を再現する ---- */
/* ホストが、参加者から届いた出来事を確かめる。自分の動物の分だけ、ルールどおりの回数だけ通す(開発者ツールからの不正な隕石などを止める) */
function evOk(mm, e) {
  if (!e || typeof e !== 'object' || !inRace()) return false;
  const r = G.racers.find((q) => q.owner === mm.id); if (!r) return false;
  const now = G.raceT;
  switch (e.e) {
    case 'ab': if (e.id !== r.id || now - (mm.abT == null ? -99 : mm.abT) < 4.5) return false; mm.abT = now; return true;
    case 'sh': return e.id === r.id && mm.abT != null && now - mm.abT < 8 && +e.R > 0 && +e.R <= 15;
    case 'bx': { const b = TRK.F.boxes[e.i]; if (!b || Math.abs(ridS(r) - b.s) > 60) return false; mm.item = 1; return true; }
    case 'dg': case 'hv': case 'mt': if (e.by !== r.id || !mm.item) return false; mm.item = 0; return true;
    case 'ap': case 'dx': case 'hx': return true;
  }
  return false;
}
function handleEv(e) {
  if (!e || !TRK || !G.racers.length) return;
  const R = (id) => G.racers.find((r) => r.id === id), byU = (list, u) => list.findIndex((o) => o.u === u);
  if (e.e === 'ab') { const r = R(e.id); if (!r || r.local) return; r.s = e.s; r.x = e.x; if (r.net) { r.net.s = e.s; r.net.x = e.x; } if (r.state !== 'ride') r.state = 'ride'; useAbility(r, { tg: e.tg }); }
  else if (e.e === 'sh') {
    const r = R(e.id); if (!r) return;
    for (const o of G.racers) if (o.local && o !== r && isOn(o) && Math.abs(o.s - e.s) < e.R && Math.abs(o.x - e.x) < e.R && o.y < 5) throwOff(o, r, Math.sign(o.s - e.s) * 12);
    fx('shockwave_orange', { s: e.s, x: e.x, y: 0.2, size: e.R * 2.6, mode: 'ground' }); fx('dust_landing', { s: e.s, x: e.x, size: 16, mode: 'up' }); shakeAt(e.s, TUNE.shake.big); sndAt('explosion', e.s, { vol: 0.7 });
    if (r.ab && r.ab.ghost) r.ab = null;
  }
  else if (e.e === 'dg') { G.dungs.push({ u: e.u, s: e.s, x: e.x, t: 0, owner: R(e.by) }); sndAt('drop', e.s); }
  else if (e.e === 'dx') { const i = byU(G.dungs, e.u); if (i >= 0) { const d = G.dungs[i]; fx('dust_landing', { s: d.s, x: d.x, size: 7, mode: 'up' }); G.dungs.splice(i, 1); } }
  else if (e.e === 'hv') { G.hives.push({ u: e.u, s: e.s, x: e.x, v: e.v, t: 0, owner: R(e.by), tg: e.tg >= 0 ? R(e.tg) || null : null }); sndAt('buzz', e.s); }
  else if (e.e === 'hx') { const i = byU(G.hives, e.u); if (i >= 0) { const h = G.hives[i]; fx('hit_orange', { s: h.s, x: h.x, y: 2, size: 8 }); G.hives.splice(i, 1); } }
  else if (e.e === 'mt') {
    const tg = e.tg >= 0 ? R(e.tg) : null, m = { s: tg ? ridS(tg) : e.s, x: tg ? ridX(tg) : e.x, t: 0, T: e.T, id: e.id }; if (tg) m.tg = tg; G.meteors.push(m);
    if (G.player && ((tg && tg.isPlayer) || (!tg && Math.abs(e.s - ridS(G.player)) < 45))) SND.play('warn', { vol: 0.6 });
  }
  else if (e.e === 'ap') { const a = TRK.F.apples[e.i]; if (a && !a.taken) { a.taken = true; fx('sparkle_gold', { s: a.s, x: a.x, y: a.y + 1.4, size: 3.2 }); } }
  else if (e.e === 'bx') { const b = TRK.F.boxes[e.i]; if (b) { if (b.t <= 0) fx('sparkle_gold', { s: b.s, x: b.x, y: 2, size: 7 }); b.t = 3.5; } }
}

/* ---- 回線: PeerJS(WebRTC)。合図のやり取りだけ公開の無料サーバーを使い、ゲームの通信は相手と直接つなぐ ---- */
const peerLib = () => window.Peer || (window.peerjs && (window.peerjs.Peer || window.peerjs.default)) || null;
function loadPeer(cb, i) {
  if (peerLib()) return cb(true); i = i || 0; if (i >= PEER_URLS.length) return cb(false);
  const s = document.createElement('script'); s.src = PEER_URLS[i]; s.onload = () => (peerLib() ? cb(true) : loadPeer(cb, i + 1)); s.onerror = () => loadPeer(cb, i + 1); document.head.appendChild(s);
}
function peerTransport(code, host, h, cb) {
  const id = ROOM_PREFIX + code, links = {}; let done = false, hostConn = null;
  const fin = (err, tr) => { if (done) return; done = true; cb(err, tr); };
  const Peer = peerLib(); let peer; try { peer = host ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 }); } catch (e) { return fin('webrtc'); }
  const tr = {
    to(key, m) { const c = key === 'host' ? hostConn : links[key]; if (c && c.open) { try { c.send(m); } catch (e) {} } },
    all(m, except) { for (const k in links) if (k !== except) this.to(k, m); },
    close() { try { peer.destroy(); } catch (e) {} },
  };
  const wire = (c, key) => { c.on('data', (d) => h.msg(key, d)); c.on('close', () => { delete links[key]; h.leave(key); }); c.on('error', () => {}); };
  peer.on('open', () => {
    if (host) return fin(null, tr);
    hostConn = peer.connect(id, { reliable: true, serialization: 'json' }); wire(hostConn, 'host');
    hostConn.on('open', () => fin(null, tr));
    setTimeout(() => fin('timeout'), 15000);
  });
  peer.on('connection', (c) => { if (!host) { c.close(); return; } c.on('open', () => { links[c.peer] = c; h.join(c.peer); }); wire(c, c.peer); });
  peer.on('disconnected', () => { try { if (!peer.destroyed) peer.reconnect(); } catch (e) {} }); // 合図用サーバーと切れても、つながっている相手との通信は続く
  peer.on('error', (err) => { const t = (err && err.type) || 'error'; if (!done) { fin(t === 'unavailable-id' ? 'taken' : t === 'peer-unavailable' ? 'noroom' : t === 'browser-incompatible' ? 'webrtc' : 'net'); try { peer.destroy(); } catch (e) {} } });
  setTimeout(() => fin('timeout'), 20000);
}
/* ---- 確認用の模擬回線(同じブラウザの別タブ同士)。URLに ?net=bc を付けたときだけ使う ---- */
function mockTransport(code, host, h) {
  const ch = new BroadcastChannel(ROOM_PREFIX + code), me = host ? 'host' : 'c' + Math.random().toString(36).slice(2, 8), known = {};
  ch.onmessage = (ev) => {
    const d = ev.data; if (!d || d.to !== me) return;
    if (d.bye) { if (known[d.from]) { delete known[d.from]; h.leave(host ? d.from : 'host'); } return; }
    if (host && !known[d.from]) { known[d.from] = 1; h.join(d.from); } if (!host) known.host = 1;
    h.msg(host ? d.from : 'host', d.m);
  };
  return {
    to(key, m) { const lag = +(new URLSearchParams(location.search).get('lag') || 0); if (lag) setTimeout(() => ch.postMessage({ from: me, to: key, m }), lag * (0.8 + Math.random() * 0.4)); else ch.postMessage({ from: me, to: key, m }); }, /* ?lag=ミリ秒 で回線の遅れをまねる(試験用) */
    all(m, except) { for (const k in known) if (k !== except) this.to(k, m); },
    close() { for (const k in known) ch.postMessage({ from: me, to: k, bye: 1 }); if (!host) ch.postMessage({ from: me, to: 'host', bye: 1 }); setTimeout(() => ch.close(), 50); },
  };
}
window.addEventListener('pagehide', () => { if (NET.tr) NET.close(); });
