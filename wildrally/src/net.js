// Online play for up to 4 people (host + up to 3 guests). Two ways to connect, chosen by where the page runs:
//  - on claude.ai: the artifact "room" capability (presence only; needs signed-in, invited viewers)
//  - anywhere else (e.g. GitHub Pages): PeerJS / WebRTC, browser to browser, no account needed
// Both carry the same thing: each side's "presence", one object it keeps current.
//   host : { r:'h', id, c, o, mode, slots:[{id,c,o}|null x4], st, s (snapshot), e (recent events) }
//   guest: { r:'g', id, c, o, i (input: position + recent button presses) }
// The host runs the whole match; each guest moves its own player locally (no lag) and draws the rest
// from the host's snapshots. `?netmock=ms` fakes the room between tabs, `?peermock=ms` fakes PeerJS.

export const NET = {
  kind: null,          // 'room' | 'peer'
  role: null,          // 'host' | 'guest' | null
  code: '', myId: '',
  me: null,
  others: new Map(),   // id -> latest presence of the other side(s)
  status: 'idle',      // idle | connecting | waiting | ready | playing | left | full | error
  onChange: null,
  evSeq: 0, evs: [],   // host: outgoing events
  lastEv: 0,           // guest: last applied event seq
  actSeq: 0, acts: [], // guest: outgoing button presses
  lastAct: {},         // host: last applied press per guest id
  lastSnap: null, snapAt: 0, // guest: latest snapshot (host world)
};
const PEER_PREFIX = 'wildrally-v1-';
const PEERJS_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
const q = new URLSearchParams(location.search);

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newCode() { let s = ''; for (let i = 0; i < 4; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; }
export function cleanCode(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); }
const rid = () => Math.random().toString(36).slice(2, 10);

function set(status) { NET.status = status; if (NET.onChange) NET.onChange(status); }
function changed() { if (NET.onChange) NET.onChange(NET.status); }

// ---------------- which way can this page connect? ----------------
let lobbyRoom = null, kindTried = false;
async function detect() {
  if (kindTried) return NET.kind;
  kindTried = true;
  if (q.has('netmock')) { lobbyRoom = mockRoom(+q.get('netmock') || 0); NET.kind = 'room'; return NET.kind; }
  if (q.has('peermock')) { window.Peer = mockPeerClass(+q.get('peermock') || 0); NET.kind = 'peer'; return NET.kind; }
  try {
    if (typeof claude !== 'undefined' && claude.use) {
      lobbyRoom = await claude.use('room');
      if (lobbyRoom) { NET.kind = 'room'; return NET.kind; }
    }
  } catch (e) { lobbyRoom = null; }
  if (/(^|\.)claude\.(ai|com)$/.test(location.hostname) || location.ancestorOrigins?.[0]?.includes('claude')) return (NET.kind = null); // inside claude: WebRTC is blocked
  if (!window.Peer) await new Promise((res) => { const s = document.createElement('script'); s.src = PEERJS_URL; s.onload = res; s.onerror = res; document.head.appendChild(s); });
  NET.kind = window.Peer ? 'peer' : null;
  return NET.kind;
}
export async function onlineAvailable() { return !!(await detect()); }

// ---------------- link: the one thing both ways implement ----------------
let link = null; // { send(full presence), close() }
let beat = 0, lastSeen = new Map();

export async function open(role, code, info) {
  await leave();
  if (!(await detect())) { set('error'); return false; }
  set('connecting');
  Object.assign(NET, { role, code, others: new Map(), evSeq: 0, evs: [], lastEv: 0, actSeq: 0, acts: [], lastAct: {}, lastSnap: null });
  NET.myId = NET.myId || rid();
  NET.me = { r: role === 'host' ? 'h' : 'g', id: NET.myId, ...info };
  try { link = NET.kind === 'room' ? await roomLink(code) : await peerLink(role, code); }
  catch (e) { link = null; set(e && e.message === 'no-room' ? 'noroom' : 'error'); return false; }
  link.send(NET.me);
  clearInterval(beat);
  beat = setInterval(() => { // keep presence fresh (peer messages may drop) and notice silent leavers
    if (!link) return;
    if (NET.status !== 'playing') link.send(NET.me);
    const now = performance.now();
    for (const [id, t] of lastSeen) if (now - t > 6000) { lastSeen.delete(id); if (NET.others.delete(id)) onLeft(); }
  }, 400);
  set(role === 'host' ? 'waiting' : 'connecting');
  return true;
}
function onPresence(id, pres) {
  if (!pres || !pres.r || pres.id === NET.myId) return;
  if (NET.role === 'host' && pres.r !== 'g') return;
  if (NET.role === 'guest' && pres.r !== 'h') return;
  lastSeen.set(id, performance.now());
  NET.others.set(id, pres);
  if (NET.role === 'guest' && pres.s) { NET.lastSnap = pres.s; NET.snapAt = performance.now(); }
  if (NET.status === 'connecting' || NET.status === 'waiting') set('ready'); else changed();
}
function onLeft() { if (NET.status === 'playing') set(NET.role === 'guest' || !NET.others.size ? 'left' : 'playing'); else changed(); }
export async function leave() {
  clearInterval(beat); lastSeen = new Map();
  const l = link; link = null; NET.role = null; NET.others = new Map();
  if (l) { try { await l.close(); } catch (e) { /* gone already */ } }
  set('idle');
}
export function patch(p) { if (!NET.me) return; Object.assign(NET.me, p); if (link) link.send(NET.me, p); }
export const host = () => [...NET.others.values()][0] || null; // guest: the host's presence
export const guests = () => [...NET.others.values()];

// host: events ride along with the snapshot; the last ~2.4 KB of them stay in presence
export function hostEvent(ev) { NET.evs.push([++NET.evSeq, ...ev]); }
export function hostSend(snapshot) {
  let evs = NET.evs;
  while (evs.length > 1 && JSON.stringify(evs).length > 2400) evs = evs.slice(1);
  NET.evs = evs.slice(-40);
  patch({ s: snapshot, e: NET.evs });
}
// guest: button presses (sequence numbered, the host applies each once)
export function guestAct(a) { NET.acts.push([++NET.actSeq, ...a]); if (NET.acts.length > 12) NET.acts.shift(); }
export function guestSend(input) { patch({ i: { ...input, a: NET.acts } }); }
// host: new presses from one guest
export function takeActs(g) {
  const i = g && g.i; if (!i || !i.a) return [];
  const last = NET.lastAct[g.id] || 0;
  const out = i.a.filter((a) => a[0] > last);
  if (out.length) NET.lastAct[g.id] = out[out.length - 1][0];
  return out;
}
// guest: new events from the host
export function takeEvents() {
  const h = host(), e = h && h.e; if (!e) return [];
  const out = e.filter((x) => x[0] > NET.lastEv);
  if (out.length) NET.lastEv = out[out.length - 1][0];
  return out;
}

// ---------------- way 1: claude.ai room (named room per code) ----------------
async function roomLink(code) {
  const room = await lobbyRoom.join('wr-' + code.toLowerCase());
  room.onPeers((ch) => {
    const here = new Set();
    for (const p of ch.peers) { if (p.isMe || !p.presence) continue; here.add(p.peer); onPresence(p.peer, p.presence); }
    for (const id of [...NET.others.keys()]) if (!here.has(id)) { NET.others.delete(id); lastSeen.delete(id); onLeft(); }
  }, () => set('error'));
  return {
    send: (full, part) => { room.presence(part || full).catch(() => {}); },
    close: () => room.leave(),
  };
}

// ---------------- way 2: PeerJS (WebRTC). The host is reachable as PEER_PREFIX + code ----------------
function peerLink(role, code) {
  return new Promise((resolve, reject) => {
    const conns = new Map();
    const opts = { debug: 0, config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }] } };
    const peer = role === 'host' ? new window.Peer(PEER_PREFIX + code.toLowerCase(), opts) : new window.Peer(opts);
    let done = false;
    const wire = (c) => {
      c.on('data', (d) => { if (d && typeof d === 'object') onPresence(c.peer, d); });
      c.on('close', () => { conns.delete(c.peer); if (NET.others.delete(c.peer)) onLeft(); else if (role === 'guest') { set('left'); } });
      c.on('error', () => {});
    };
    const api = {
      send: (full) => { for (const c of conns.values()) if (c.open) { try { c.send(full); } catch (e) { /* closed */ } } },
      close: () => { for (const c of conns.values()) c.close(); peer.destroy(); },
    };
    peer.on('error', (e) => {
      const t = e && e.type;
      if (!done) { done = true; peer.destroy(); reject(new Error(t === 'peer-unavailable' ? 'no-room' : t === 'unavailable-id' ? 'taken' : 'error')); return; }
      if (t === 'peer-unavailable') set('noroom');
    });
    peer.on('open', () => {
      if (role === 'host') {
        peer.on('connection', (c) => { conns.set(c.peer, c); wire(c); c.on('open', () => c.send(NET.me)); });
        done = true; resolve(api);
      } else {
        const c = peer.connect(PEER_PREFIX + code.toLowerCase(), { reliable: false, serialization: 'json' });
        conns.set(c.peer, c); wire(c);
        c.on('open', () => { if (!done) { done = true; resolve(api); } c.send(NET.me); });
        setTimeout(() => { if (!done) { done = true; peer.destroy(); reject(new Error('no-room')); } }, 12000);
      }
    });
  });
}

// ---------------- local test doubles ----------------
function mockRoom(delay) {
  const me = rid();
  return {
    async join(name) {
      const bc = new BroadcastChannel('wr-mock-' + name);
      const peers = new Map(); let mine = {}; const subs = [];
      const emitPeers = () => { const list = [{ peer: me, isMe: true, presence: mine }, ...[...peers.entries()].map(([peer, presence]) => ({ peer, isMe: false, presence }))]; for (const f of subs) f({ peers: list }); };
      bc.onmessage = (m) => setTimeout(() => {
        const d = m.data;
        if (d.t === 'p') { peers.set(d.peer, d.s); emitPeers(); }
        else if (d.t === 'bye') { peers.delete(d.peer); emitPeers(); }
        else if (d.t === 'hi') bc.postMessage({ t: 'p', peer: me, s: mine });
      }, delay);
      bc.postMessage({ t: 'hi' });
      return {
        async presence(p) { mine = { ...mine, ...p }; bc.postMessage({ t: 'p', peer: me, s: mine }); },
        onPeers(f) { subs.push(f); setTimeout(emitPeers, 0); return () => {}; },
        async leave() { bc.postMessage({ t: 'bye', peer: me }); bc.close(); },
      };
    },
  };
}
// a fake PeerJS over BroadcastChannel: ids are global names, connections are message pairs
function mockPeerClass(delay) {
  const bc = new BroadcastChannel('wr-peermock');
  const local = new Map(); // my peer ids -> peer object
  const later = (f) => setTimeout(f, delay);
  class Conn {
    constructor(peer, from, to, id) { this.peer = to; this._from = from; this._id = id; this.open = false; this.h = {}; peer._conns.set(id, this); }
    on(k, f) { (this.h[k] = this.h[k] || []).push(f); }
    _emit(k, v) { for (const f of this.h[k] || []) f(v); }
    send(d) { if (Math.random() < 0.03) return; bc.postMessage({ t: 'd', to: this.peer, from: this._from, id: this._id, d: JSON.parse(JSON.stringify(d)) }); } // 3% loss, like an unreliable channel
    close() { bc.postMessage({ t: 'x', to: this.peer, id: this._id }); this.open = false; this._emit('close'); }
  }
  class Peer {
    constructor(id, opts) { if (typeof id === 'object') id = null; this.id = id || 'p' + rid(); this.h = {}; this._conns = new Map(); local.set(this.id, this); later(() => this._emit('open', this.id)); }
    on(k, f) { (this.h[k] = this.h[k] || []).push(f); }
    _emit(k, v) { for (const f of this.h[k] || []) f(v); }
    connect(to) {
      const id = rid(), c = new Conn(this, this.id, to, id);
      bc.postMessage({ t: 'c', to, from: this.id, id });
      setTimeout(() => { if (!c.open) this._emit('error', { type: 'peer-unavailable' }); }, delay * 4 + 6000);
      return c;
    }
    destroy() { for (const c of this._conns.values()) c.close(); local.delete(this.id); }
  }
  bc.onmessage = (m) => later(() => {
    const d = m.data, p = local.get(d.to); if (!p) return;
    if (d.t === 'c') { const c = new Conn(p, p.id, d.from, d.id); c.open = true; bc.postMessage({ t: 'ok', to: d.from, id: d.id }); p._emit('connection', c); later(() => c._emit('open')); }
    else if (d.t === 'ok') { const c = p._conns.get(d.id); if (c) { c.open = true; c._emit('open'); } }
    else if (d.t === 'd') { const c = p._conns.get(d.id); if (c) c._emit('data', d.d); }
    else if (d.t === 'x') { const c = p._conns.get(d.id); if (c) { c.open = false; c._emit('close'); } }
  });
  return Peer;
}
