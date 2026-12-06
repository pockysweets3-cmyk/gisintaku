'use strict';
// ===== net: 1対1のオンライン対戦(P2P)。PeerJS(WebRTC)で相手と直接つなぐ =====
// 送るもの: チーム、投球、スイングの結果、打球後の操作と状態。受け取ったものは形と範囲を確かめてから使う
(function () {
  const C = BB.C, PFX = 'hoshizora-nighter-v1-';
  const N = BB.Net = { tp: null, role: null, q: {}, peerTeam: null, innings: 3, state: 'idle', code: '', cb: {} };
  const test = /[?&]bc=1/.test(location.search);
  const lag = +((/[?&]lag=(\d+)/.exec(location.search) || [])[1] || 0); let lagT = 0; // 確認用: 届くまでの遅れ(ミリ秒)をまねる
  N.available = () => test || (!!window.RTCPeerConnection && !/claudeusercontent|claude\.ai$/.test(location.hostname));
  const num = (v, a, b, d) => (typeof v === 'number' && isFinite(v)) ? Math.min(b, Math.max(a, v)) : d;
  const str = (v, n, d) => typeof v === 'string' && v.length ? v.slice(0, n) : d;
  const hex = (v, d) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : d;
  function cleanPlayer(p, i) {
    p = p || {}; const P = p.type === 'P'; const pitches = {};
    if (p.pitches && typeof p.pitches === 'object') for (const k in C.PITCHES) if (k !== 'ST' && p.pitches[k] && Object.keys(pitches).length < BB.MAX_BREAK) pitches[k] = Math.round(num(p.pitches[k], 1, 5, 1));
    const lk = p.look || {};
    return { id: 'net' + i, name: str(p.name, 8, '選手'), type: P ? 'P' : 'F', pos: ['C', 'IF', 'OF', 'P'].includes(p.pos) ? p.pos : 'IF', hand: p.hand === 'L' ? 'L' : 'R', bats: p.bats === 'L' ? 'L' : 'R', arch: str(p.arch, 6, ''),
      meet: Math.round(num(p.meet, 1, 99, 30)), power: Math.round(num(p.power, 1, 99, 30)), speed: Math.round(num(p.speed, 1, 99, 30)), field: Math.round(num(p.field, 1, 99, 30)), arm: Math.round(num(p.arm, 1, 99, 30)),
      velo: Math.round(num(p.velo, 100, 165, 125)), control: Math.round(num(p.control, 1, 99, 30)), stamina: Math.round(num(p.stamina, 1, 99, 30)), pitches, best: p.best === 'ST' || pitches[p.best] ? p.best : undefined, trait: C.TRAITS[p.trait] ? p.trait : null, pot: 0,
      look: { skin: hex(lk.skin, '#f3c9a2'), build: num(lk.build, 0.9, 1.12, 1), tall: num(lk.tall, 0.92, 1.1, 1) }, fid: str(p.id, 40, 'x' + i) };
  }
  function cleanTeam(t) {
    if (!t || !Array.isArray(t.lineup) || t.lineup.length !== 9 || !t.pitcher) return null;
    const slots = C.SLOTS.slice(), lineup = [];
    for (let i = 0; i < 9; i++) { const it = t.lineup[i] || {}, k = slots.indexOf(it.slot); if (k < 0) return null; slots.splice(k, 1); lineup.push({ slot: it.slot, p: cleanPlayer(it.p, i) }); }
    const col = t.colors || {}; const name = str(t.name, 12, 'あいて');
    return { key: 'net', name, short: name.slice(0, 4), str: 50, colors: { cap: hex(col.cap, '#2f7fd1'), uni: hex(col.uni, '#f4f6fb'), acc: hex(col.acc, '#ffb627') }, lineup, pitcher: cleanPlayer(Object.assign({}, t.pitcher, { type: 'P' }), 9), isUser: false, remote: true };
  }
  N.cleanPitch = function (p) {
    if (!p || !C.PITCHES[p.type]) return null; const xy = (o, a, b) => ({ x: num(o && o.x, -a, a, 0), y: num(o && o.y, -b, b, 0.8) });
    const cross = xy(p.cross, 0.95, 1.9);
    return { type: p.type, name: C.PITCHES[p.type].name, kmh: Math.round(num(p.kmh, 60, 175, 120)), T: num(p.T, 0.4, 2.5, 0.8), rel: { x: num(p.rel && p.rel.x, -0.6, 0.6, -0.48), y: 1.72 }, cross, b: { x: num(p.b && p.b.x, -0.6, 0.6, 0), y: num(p.b && p.b.y, -0.8, 0.3, 0) }, hump: num(p.hump, 0, 0.5, 0),
      inZone: !!p.inZone, miss: !!p.miss, power: num(p.power, 0, 1, 1), breakMag: num(p.breakMag, 0, 1, 0), aim: xy(p.aim, 0.7, 1.6) };
  };
  N.cleanCon = function (c) { if (!c) return null; const phi = num(c.phi, -120, 120, 0); return { bunt: !!c.bunt, kind: Math.abs(phi) > 45 ? 'foul' : 'inplay', ev: num(c.ev, c.bunt ? 15 : 30, c.bunt ? 60 : 200, 100), la: num(c.la, -38, 78, 10), phi, just: !!c.just, dt: num(c.dt, -1, 1, 0), n: num(c.n, 0, 2, 0.5), q: num(c.q, 0, 1, 0.5), strong: !!c.strong }; };
  N.take = function (k) { const a = N.q[k]; return a && a.length ? a.shift() : undefined; };
  N.send = function (o) { try { if (N.tp) N.tp.send(o); } catch (e) { } };
  function incoming(d) {
    if (!d || typeof d !== 'object' || typeof d.k !== 'string' || d.k.length > 6) return;
    N.lastRx = Date.now(); if (d.k === 'hb') return;
    if (d.k === 'hello') { if (N.state !== 'wait') return; const t = cleanTeam(d.team); if (!t || d.v !== 1) { N.close(); if (N.cb.onError) N.cb.onError('相手のデータを読めない'); return; } N.peerTeam = t; if (N.role === 'guest') N.innings = [3, 6, 9].includes(d.innings) ? d.innings : 3; N.state = 'ready'; if (N.cb.onReady) N.cb.onReady(); return; }
    const a = N.q[d.k] || (N.q[d.k] = []); if (a.length < 200) a.push(d);
  }
  function opened() { const s = BB.G.save; N.q = {}; N.lastRx = Date.now(); N.send({ k: 'hello', v: 1, team: BB.userTeam(s), innings: s.innings }); if (N.role === 'host') N.innings = s.innings; }
  function closed() { const was = N.state; N.close(); if (was !== 'idle' && N.cb.onClose) N.cb.onClose(); }
  // 相手が黙って消えたときのために、2秒ごとに合図を送り、10秒届かなければ切れたとみなす
  setInterval(() => { if (!N.tp || N.state !== 'ready') return; N.send({ k: 'hb' }); if (Date.now() - N.lastRx > 10000) closed(); }, 2000);
  window.addEventListener('pagehide', () => N.close());
  N.close = function () { const t = N.tp; N.tp = null; N.state = 'idle'; N.q = {}; try { if (t) t.close(); } catch (e) { } try { if (N.peer) N.peer.destroy(); } catch (e) { } N.peer = null; };
  function loadPeer() { return new Promise((res, rej) => { if (window.Peer) return res(); const s = document.createElement('script'); s.src = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = () => window.Peer ? res() : rej(new Error('peer')); s.onerror = () => rej(new Error('peer')); document.head.appendChild(s); }); }
  function wire(c) { c.on('open', () => { N.tp = { send: o => c.send(o), close: () => c.close() }; opened(); }); c.on('data', incoming); c.on('close', closed); c.on('error', closed); }
  // 確認用: 同じブラウザの2つのタブを BroadcastChannel でつなぐ(?bc=1)
  function bcStart(code, role) { const ch = new BroadcastChannel('nighter-' + code); N.tp = { send: o => ch.postMessage({ f: role, d: JSON.parse(JSON.stringify(o)) }), close: () => { try { ch.postMessage({ f: role, bye: 1 }); ch.close(); } catch (e) { } } };
    ch.onmessage = e => { const m = e.data; if (!m || m.f === role) return; if (m.bye) return closed(); if (m.hi) { if (role === 'host') { ch.postMessage({ f: role, hi: 1 }); } opened(); return; } if (lag) { lagT = Math.max(lagT, performance.now() + lag * (0.6 + Math.random() * 0.8)); setTimeout(() => incoming(m.d), lagT - performance.now()); } else incoming(m.d); }; if (role === 'guest') ch.postMessage({ f: role, hi: 1 }); }
  N.host = async function () {
    N.close(); N.role = 'host'; N.state = 'wait'; N.code = String(1000 + Math.floor(Math.random() * 9000));
    if (test) return bcStart(N.code, 'host');
    try { await loadPeer(); } catch (e) { N.state = 'idle'; if (N.cb.onError) N.cb.onError('通信の部品を読み込めない'); return; }
    const p = N.peer = new window.Peer(PFX + N.code, { debug: 0 });
    p.on('connection', c => { if (N.tp) { c.close(); return; } wire(c); });
    p.on('disconnected', () => { try { if (N.peer === p && !p.destroyed) p.reconnect(); } catch (e) { } });
    p.on('error', e => { if (e && e.type === 'unavailable-id') { N.host().then(() => N.cb.onChange && N.cb.onChange()); return; } if (N.state !== 'idle' && !N.tp) { N.state = 'idle'; if (N.cb.onError) N.cb.onError('部屋を作れない'); } });
  };
  N.join = async function (code) {
    N.close(); N.role = 'guest'; N.state = 'wait'; N.code = code;
    setTimeout(() => { if (N.role === 'guest' && N.state === 'wait' && N.code === code) { N.close(); if (N.cb.onError) N.cb.onError('その番号の部屋がない'); } }, 12000);
    if (test) return bcStart(code, 'guest');
    try { await loadPeer(); } catch (e) { N.state = 'idle'; if (N.cb.onError) N.cb.onError('通信の部品を読み込めない'); return; }
    const p = N.peer = new window.Peer({ debug: 0 });
    p.on('open', () => wire(p.connect(PFX + code, { reliable: true })));
    p.on('error', e => { if (N.state !== 'idle' && !N.tp) { N.state = 'idle'; if (N.cb.onError) N.cb.onError(e && e.type === 'peer-unavailable' ? 'その番号の部屋がない' : 'つながらない'); } });
  };
})();
