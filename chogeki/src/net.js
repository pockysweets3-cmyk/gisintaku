// P2P online play: two browsers talk directly over WebRTC (PeerJS).
// Only the first handshake goes through the free PeerJS signalling server; match data flows peer to peer.
// The host runs the match; the guest sends its controls and draws what the host sends back.
// Debug transport: ?net=bc uses BroadcastChannel between tabs of the same browser (tests, no internet).
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/+esm';
const PREFIX = 'chogeki-fb-v1-';
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 4 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join('');
export const cleanCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);

export function createNet() {
  const debugBC = new URLSearchParams(location.search).get('net') === 'bc';
  let Peer = null, peer = null, conn = null, bc = null, myId = Math.random().toString(36).slice(2);
  const net = {
    role: null,          // 'host' | 'guest' | null
    status: 'idle',      // idle | loading | waiting | joining | open | notfound | failed | blocked | lost | full
    code: '',
    get connected() { return net.status === 'open'; },
    onMessage: null, onStatus: null,
    host, join, leave, send,
  };
  const setStatus = s => { net.status = s; if (net.onStatus) net.onStatus(s); };
  const deliver = m => { if (net.onMessage) net.onMessage(m); };

  async function loadPeer() {
    if (Peer) return Peer;
    const mod = await import(PEERJS);
    Peer = mod.Peer || mod.default; return Peer;
  }
  function wire(c) {
    conn = c;
    c.on('data', d => deliver(d));
    c.on('close', () => { if (conn === c) { conn = null; setStatus('lost'); } });
    c.on('error', () => { if (conn === c) { conn = null; setStatus('lost'); } });
  }

  // ---- BroadcastChannel stand-in (same browser only) ----
  function bcOpen(code) {
    bc = new BroadcastChannel('chogeki-net-' + code);
    bc.onmessage = e => {
      const m = e.data; if (!m || m.from === myId) return;
      if (m.k === 'hello' && net.role === 'host') {
        if (net.connected) { bc.postMessage({ from: myId, k: 'full', to: m.from }); return; }
        net.peerId = m.from; bc.postMessage({ from: myId, k: 'welcome', to: m.from }); setStatus('open');
      } else if (m.to && m.to !== myId) return;
      else if (m.k === 'welcome' && net.role === 'guest') { net.peerId = m.from; setStatus('open'); }
      else if (m.k === 'full') setStatus('full');
      else if (m.k === 'bye') setStatus('lost');
      else if (m.k === 'd' && m.from === net.peerId) deliver(m.d);
    };
  }

  async function host() {
    leave(); net.role = 'host'; net.code = newCode(); setStatus('loading');
    if (debugBC) { bcOpen(net.code); setStatus('waiting'); return; }
    if (!window.RTCPeerConnection) { setStatus('blocked'); return; }
    try { await loadPeer(); } catch (e) { setStatus('blocked'); return; }
    const tryOpen = () => {
      peer = new Peer(PREFIX + net.code);
      peer.on('open', () => setStatus('waiting'));
      peer.on('connection', c => {
        if (conn) { c.on('open', () => { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); }); return; }
        c.on('open', () => { wire(c); setStatus('open'); });
      });
      peer.on('error', err => {
        if (err && err.type === 'unavailable-id') { peer.destroy(); net.code = newCode(); tryOpen(); return; }
        if (!net.connected) setStatus('failed');
      });
      peer.on('disconnected', () => { if (peer && !peer.destroyed) try { peer.reconnect(); } catch (e) { /* signalling only */ } });
    };
    tryOpen();
  }

  async function join(code) {
    leave(); net.role = 'guest'; net.code = cleanCode(code); setStatus('joining');
    if (debugBC) {
      bcOpen(net.code);
      const ask = () => { if (net.status === 'joining') { bc.postMessage({ from: myId, k: 'hello' }); setTimeout(ask, 400); } };
      ask(); setTimeout(() => { if (net.status === 'joining') setStatus('notfound'); }, 6000); return;
    }
    if (!window.RTCPeerConnection) { setStatus('blocked'); return; }
    try { await loadPeer(); } catch (e) { setStatus('blocked'); return; }
    peer = new Peer();
    peer.on('open', () => {
      const c = peer.connect(PREFIX + net.code, { reliable: true, serialization: 'json' });
      c.on('open', () => { wire(c); setStatus('open'); });
      c.on('data', d => { if (d && d.t === 'full') setStatus('full'); });
      setTimeout(() => { if (net.status === 'joining') setStatus('failed'); }, 15000);
    });
    peer.on('error', err => {
      if (net.connected) return;
      setStatus(err && err.type === 'peer-unavailable' ? 'notfound' : 'failed');
    });
  }

  function send(m) {
    if (!net.connected) return;
    if (bc) { bc.postMessage({ from: myId, to: net.peerId, k: 'd', d: m }); return; }
    if (conn && conn.open) conn.send(m);
  }

  function leave() {
    if (bc) { try { bc.postMessage({ from: myId, to: net.peerId, k: 'bye' }); bc.close(); } catch (e) { /* closed */ } bc = null; }
    if (conn) { try { conn.close(); } catch (e) { /* closed */ } conn = null; }
    if (peer) { try { peer.destroy(); } catch (e) { /* gone */ } peer = null; }
    net.role = null; net.peerId = null; net.status = 'idle';
  }
  addEventListener('pagehide', leave);
  return net;
}
