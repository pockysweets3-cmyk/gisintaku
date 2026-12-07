// net.js — オンライン対戦(第17版)。DOM・three.js を使わない。
// しくみ(ロックステップ): 試合の計算はどこにも預けず、全員の画面で「同じ初期状態・同じ入力」から同じ試合を進める。
// 送るのは自分の入力だけ(1秒に30回、数百バイト)。入力は少し先のコマぶんとして送り、全員ぶんそろったコマから進める。
// 通信は「届かないことがある・順番が入れ替わることがある」前提: 毎回、直近の入力をまとめて送り直す。
// 通信の口(transport)は差し替えられる: { id, send(msg), onmsg(msg, from), close() }。
export const NET_VER = 3, GROUP = 2, WINDOW = 16, MAX_SEATS = 4;
const HELLO_MS = 400, PEER_TIMEOUT = 3200, DROP_MS = 5000, NONE = -32768;

// ---- 入力を小さな整数の並びにする。自分の入力も必ずこれを通す(全員が同じ値で計算するため) ----
const cl = (v, a, b) => (v < a ? a : v > b ? b : v);
export const NEUTRAL = [0, 0, 0, 0, 120, NONE];
export function packInput(o) {
  const b = (o.cast ? 1 : 0) | (o.special ? 2 : 0) | (o.dodge ? 4 : 0) | (o.jump ? 8 : 0) | (o.pick ? 16 : 0) | (o.ult ? 32 : 0) | (o.hasAim ? 64 : 0) | (o.hold ? 128 : 0) | (o.holdS ? 256 : 0);
  let a = o.aim || 0; a = Math.atan2(Math.sin(a), Math.cos(a));
  return [b, Math.round(cl(o.mx || 0, -1, 1) * 7), Math.round(cl(o.mz || 0, -1, 1) * 7), Math.round(a * 2000), Math.round(cl(o.aimDist || 0, 0, 80) * 10), o.aimY == null ? NONE : Math.round(cl(o.aimY, -50, 200) * 10)];
}
export function unpackInput(a) {
  const b = a[0];
  return { mx: a[1] / 7, mz: a[2] / 7, aim: a[3] / 2000, aimDist: a[4] / 10, aimY: a[5] === NONE ? null : a[5] / 10,
    cast: !!(b & 1), special: !!(b & 2), dodge: !!(b & 4), jump: !!(b & 8), pick: !!(b & 16), ult: !!(b & 32), hasAim: !!(b & 64), hold: !!(b & 128), holdS: !!(b & 256) };
}
// 受け取ったものは信用しない: 形と範囲を確かめてから使う
const okInt = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
const okInput = (a) => Array.isArray(a) && a.length === 6 && okInt(a[0], 0, 511) && okInt(a[1], -7, 7) && okInt(a[2], -7, 7) && okInt(a[3], -6400, 6400) && okInt(a[4], 0, 800) && (a[5] === NONE || okInt(a[5], -500, 2000));
const okEls = (e) => Array.isArray(e) && e.length === 3 && e.every((v) => okInt(v, 1, 10)); // 属性は10(第21版で獣・刃を足したのに 8 のままで、獣・刃を選ぶと相手に伝わらなかった)
const okId = (s) => typeof s === 'string' && s.length > 0 && s.length <= 40;
export const cleanName = (n) => String(n == null ? '' : n).replace(/[\u0000-\u001f<>&"'`\\]/g, '').trim().slice(0, 10); // 名前: 10文字まで。記号の一部と制御文字は落とす
const okName = (n) => typeof n === 'string' && n.length <= 10 && cleanName(n) === n;
function okCfg(c) {
  return c && okInt(c.mid, 0, 2e9) && okInt(c.seed, 0, 0x7fffffff) && ['easy', 'normal', 'hard'].includes(c.diff) && okInt(c.delay, 2, 14)
    && Array.isArray(c.seats) && c.seats.length >= 1 && c.seats.length <= MAX_SEATS && c.seats.every(okId) && new Set(c.seats).size === c.seats.length
    && Array.isArray(c.els) && c.els.length === c.seats.length && c.els.every(okEls)
    && (c.names === undefined || (Array.isArray(c.names) && c.names.length === c.seats.length && c.names.every(okName)));
}

// 試合の状態の指紋(ずれの検出用)。小数の誤差を拾えるよう、位置は1/1000mまで見る
export function hashState(s) {
  let h = s.rngS | 0;
  const mix = (v) => { h = (Math.imul(h ^ (v | 0), 0x45d9f3b) + 0x9e3779b9) | 0; };
  for (const e of s.ents) { mix(Math.round(e.x * 1000)); mix(Math.round(e.z * 1000)); mix(Math.round(e.y * 1000)); mix(Math.round(e.hp * 10)); mix(Math.round(e.mana * 10)); mix(Math.round(e.ult * 10)); mix(e.alive ? 1 : 0); }
  mix(s.projs.length); mix(s.props.length); mix(s.zones.length); mix(s.round); mix(Math.round(s.fightT * 60));
  for (const p of s.props) { mix(Math.round(p.x * 100)); mix(Math.round(p.z * 100)); }
  return h;
}

export function createSession(tp, cb = {}, clock = () => performance.now()) {
  let name = '';
  const me = tp.id, peers = new Map(); // id → { id, els, last, rtt, st }
  let els = [1, 5, 3], state = 'lobby', cfg = null, seat = -1, lastMid = -1, helloAt = -1e9, closed = false;
  let inputs = [], drops = {}, heard = [], maxG = [], myHash = null, hashes = new Map(), desync = false, lastSimG = 0, blame = [], lastPoll = 0;
  const echo = {}; // 相手の hello の時刻を送り返して、往復の時間を測る
  const ids = () => [me, ...peers.keys()].sort();
  const seatIds = () => ids().slice(0, MAX_SEATS);
  const hostId = () => ids()[0];
  const changed = () => cb.onLobby && cb.onLobby(api);
  function hello() {
    helloAt = clock(); const e = {}; const t = clock();
    for (const k in echo) e[k] = [echo[k][0], Math.round(t - echo[k][1])];
    tp.send({ k: 'h', v: NET_VER, id: me, els, nm: name, st: state === 'play' ? cfg : null, t: Math.round(t), e });
  }
  function begin(c) {
    if (!okCfg(c) || !c.seats.includes(me) || c.mid === lastMid) return;
    cfg = c; lastMid = c.mid; seat = c.seats.indexOf(me); state = 'play';
    inputs = c.seats.map(() => new Map()); drops = {}; heard = c.seats.map(() => clock()); maxG = c.seats.map(() => -1);
    myHash = null; hashes = new Map(); desync = false; lastSimG = 0; blame = c.seats.map(() => 0); lastPoll = 0;
    cb.onStart && cb.onStart(c, seat);
  }
  tp.onmsg = (m, from) => {
    if (closed || !m || typeof m !== 'object' || from === me) return;
    if (m.k === 'h') {
      if (!okId(m.id) || (from != null && from !== m.id)) return;
      if (m.v !== NET_VER) { cb.onMismatch && cb.onMismatch(); return; }
      let p = peers.get(m.id), isNew = !p;
      if (!p) { p = { id: m.id, els: [1, 5, 3], last: 0, rtt: -1, busy: false }; peers.set(m.id, p); }
      const before = p.els.join() + p.busy + (p.name || '');
      if (okEls(m.els)) p.els = m.els.slice();
      if (okName(m.nm)) p.name = m.nm;
      p.last = clock(); p.busy = !!m.st; echo[m.id] = [m.t | 0, clock()];
      if (m.e && Array.isArray(m.e[me])) { const r = clock() - m.e[me][0] - m.e[me][1]; if (r >= 0 && r < 5000) p.rtt = p.rtt < 0 ? r : p.rtt * 0.7 + r * 0.3; }
      if (state === 'lobby' && m.st) begin(m.st);
      if (isNew) hello();
      if (isNew || before !== p.els.join() + p.busy + (p.name || '')) changed();
    } else if (m.k === 'st') { if (state === 'lobby' && from === (m.c && m.c.seats && m.c.seats[0])) begin(m.c); }
    else if (m.k === 'i') {
      if (state !== 'play' || m.m !== cfg.mid || !okInt(m.s, 0, cfg.seats.length - 1) || m.s === seat) return;
      // rl: 止まっている席の入力を、ほかの人が代わりに送り直したもの(最後の入力が一部の人にしか届いていないときの穴埋め)。自分もその席を待っている間だけ受け取る
      const relay = !!m.rl;
      if (relay ? !(cfg.seats.includes(from) && blame[m.s] > 300) : (from != null && cfg.seats[m.s] !== from)) return;
      if (!okInt(m.g, 0, 1e7) || !Array.isArray(m.a) || m.a.length > WINDOW * 2) return;
      const map = inputs[m.s];
      for (let i = 0; i < m.a.length; i++) { const g = m.g + i; if (!map.has(g) && okInput(m.a[i]) && (drops[m.s] === undefined || g < drops[m.s])) { map.set(g, m.a[i]); if (g > maxG[m.s]) maxG[m.s] = g; } }
      if (relay) return;
      heard[m.s] = clock();
      // 交代の知らせ: いちばん若い席(= 進行役)からのものだけ受け取る
      // (進行役が抜けたときは、次に若い席が引き継ぐ。その場合、自分もその席を2秒以上待たされていること)
      let low = 0; while (low < cfg.seats.length && (drops[low] !== undefined || (m.d && typeof m.d === 'object' && m.d[low] !== undefined && blame[low] > DROP_MS * 0.4 && low !== seat))) low++;
      if (m.d && typeof m.d === 'object' && m.s === low) for (const k in m.d) { const sN = +k, g = m.d[k]; if (okInt(sN, 0, cfg.seats.length - 1) && okInt(g, lastSimG, 1e7) && drops[sN] === undefined) setDrop(sN, g); }
      if (Array.isArray(m.q) && okInt(m.q[0], 0, 1e7) && Number.isInteger(m.q[1])) checkHash(m.q[0], m.q[1]);
    } else if (m.k === 'bye') { if (okId(m.id) && peers.delete(m.id)) changed(); }
  };
  const hostSeat = () => { for (let i = 0; i < cfg.seats.length; i++) if (drops[i] === undefined) return i; return 0; };
  function setDrop(s, g) {
    drops[s] = g; for (const k of [...inputs[s].keys()]) if (k >= g) inputs[s].delete(k);
    cb.onDrop && cb.onDrop(s, g, s === seat);
  }
  function checkHash(g, h) {
    const mine = hashes.get(g);
    if (mine === undefined) { hashes.set('p' + g, h); return; }
    if (mine !== h && !desync) { desync = true; cb.onDesync && cb.onDesync(g); }
  }
  const api = {
    get id() { return me; }, get state() { return state; }, get cfg() { return cfg; }, get seat() { return seat; }, get desync() { return desync; },
    get dropped() { return state === 'play' && drops[seat] !== undefined; },
    ids, seatIds, isHost: () => hostId() === me,
    peerEls: (id) => (id === me ? els : (peers.get(id) || {}).els || [1, 5, 3]),
    busy: () => [...peers.values()].some((p) => p.busy),
    setEls(e) { if (okEls(e)) { els = e.slice(); hello(); } },
    peerName: (id) => (id === me ? name : (peers.get(id) || {}).name || ''),
    setName(n) { const c = cleanName(n); if (c !== name) { name = c; hello(); } },
    // 進行役(いちばん先に入った人)が試合を始める。入力の先送りは、測った往復の時間から決める
    start(diff) {
      if (state !== 'lobby' || !api.isHost()) return false;
      const seats = seatIds(); let rtt = 0; for (const id of seats) { const p = peers.get(id); if (p && p.rtt > rtt) rtt = p.rtt; }
      const delay = cl(Math.ceil((rtt / 2 + 40) / (1000 / 60 * GROUP)), 3, 12);
      const c = { mid: (Math.random() * 2e9) | 0, seed: (Math.random() * 0x7fffffff) | 0, diff, seats, els: seats.map(api.peerEls), names: seats.map(api.peerName), delay };
      tp.send({ k: 'st', c }); begin(c); hello();
      return true;
    },
    // 自分の入力を、コマ g のぶんとして置き、直近のぶんをまとめて送る
    pushLocal(g, packed) {
      if (state !== 'play' || drops[seat] !== undefined) return;
      inputs[seat].set(g, packed); if (g > maxG[seat]) maxG[seat] = g;
      const g0 = Math.max(cfg.delay, g - WINDOW + 1), a = []; for (let i = g0; i <= g; i++) a.push(inputs[seat].get(i) || NEUTRAL);
      const m = { k: 'i', m: cfg.mid, s: seat, g: g0, a };
      if (myHash) m.q = myHash;
      if (seat === hostSeat() && Object.keys(drops).length) m.d = drops;
      tp.send(m);
    },
    // コマ g を進められるか(全員ぶんの入力がそろっているか)
    ready(g) {
      if (g < cfg.delay) return true;
      for (let s = 0; s < cfg.seats.length; s++) if (!(drops[s] !== undefined && g >= drops[s]) && !inputs[s].has(g)) return false;
      return true;
    },
    waitingFor(g) { const w = []; for (let s = 0; s < cfg.seats.length; s++) if (g >= cfg.delay && !(drops[s] !== undefined && g >= drops[s]) && !inputs[s].has(g)) w.push(s); return w; },
    // コマ g の全員の入力。CPU に交代した席は入れない(ロジックが動かす)
    inputsFor(g) {
      const o = {};
      for (let s = 0; s < cfg.seats.length; s++) { if (drops[s] !== undefined && g >= drops[s]) continue; o[s] = unpackInput(g < cfg.delay ? NEUTRAL : inputs[s].get(g)); }
      return o;
    },
    isBot: (s, g) => drops[s] !== undefined && g >= drops[s],
    // 余裕: いちばん遅れている相手の入力が、コマ g より何コマ先まで届いているか(相手がいなければ十分大きい値)
    slack(g) { let m = 99; for (let s = 0; s < cfg.seats.length; s++) if (s !== seat && drops[s] === undefined) m = Math.min(m, maxG[s] - g); return m; },
    // 相手待ちの間は、自分の直近の入力を送り直す(取りこぼしで互いに待ち続けないように)
    resend(simG) {
      if (state !== 'play') return;
      if (drops[seat] === undefined && maxG[seat] >= 0) api.pushLocal(maxG[seat], inputs[seat].get(maxG[seat]));
      for (const w of api.waitingFor(simG)) { // 待っている席の、手元にある最後の入力を代わりに回す
        if (w === seat || maxG[w] < cfg.delay) continue;
        const g0 = Math.max(cfg.delay, maxG[w] - WINDOW + 1), a = []; for (let i = g0; i <= maxG[w]; i++) a.push(inputs[w].get(i) || NEUTRAL);
        tp.send({ k: 'i', m: cfg.mid, s: w, g: g0, a, rl: 1 });
      }
    },
    forget(g) { for (const map of inputs) for (const k of map.keys()) if (k < g - 8) map.delete(k); },
    report(g, h) {
      myHash = [g, h]; hashes.set(g, h);
      const p = hashes.get('p' + g); if (p !== undefined && p !== h && !desync) { desync = true; cb.onDesync && cb.onDesync(g); }
      for (const k of hashes.keys()) if ((typeof k === 'number' ? k : +k.slice(1)) < g - 600) hashes.delete(k);
    },
    // 毎フレーム呼ぶ: あいさつの送信、いなくなった人の片づけ、止まった相手のCPUへの交代
    poll(simG, stalled) {
      if (closed) return;
      const t = clock(); lastSimG = simG;
      if (t - helloAt > HELLO_MS) hello();
      if (state === 'lobby') { let ch = false; for (const [id, p] of peers) if (t - p.last > PEER_TIMEOUT) { peers.delete(id); delete echo[id]; ch = true; } if (ch) changed(); return; }
      // 待たされた時間を席ごとに数える(待っていない間は少しずつ戻る)。合計5秒ぶん待たせた席は、CPUに交代させる
      // (接続が切れた人だけでなく、画面を隠して極端に遅くなった人も、ここで交代になる)
      const dtp = lastPoll ? Math.min(500, t - lastPoll) : 0; lastPoll = t;
      const w = stalled ? api.waitingFor(simG) : [];
      for (let s = 0; s < cfg.seats.length; s++) blame[s] = w.includes(s) ? blame[s] + dtp : Math.max(0, blame[s] - dtp * 0.25);
      if (drops[seat] !== undefined) return;
      for (let s = 0; s < seat; s++) if (drops[s] === undefined && blame[s] < DROP_MS) return; // 自分より若い席が元気なら、その人(進行役)に任せる
      for (let s = 0; s < cfg.seats.length; s++) if (s !== seat && drops[s] === undefined && blame[s] >= DROP_MS) setDrop(s, Math.max(simG, maxG[s] + 1));
    },
    endMatch() { if (state === 'play') { state = 'lobby'; hello(); changed(); } },
    leave() { if (closed) return; try { tp.send({ k: 'bye', id: me }); } catch (e) { /* 無視 */ } closed = true; try { tp.close(); } catch (e) { /* 無視 */ } },
  };
  hello();
  return api;
}

// ---- 通信の口 ----
export const newPeerId = () => Date.now().toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 8);
// 同じPC・同じブラウザの別タブどうし(動作確認用)。sim = { lag, jitter, loss } で、遅れ・ゆらぎ・取りこぼしを真似る
export function localTransport(code, sim) {
  const id = newPeerId(), bc = new BroadcastChannel('mixpell-net-' + code);
  const tp = { id, onmsg: null, kind: 'local',
    send(m) { if (sim && Math.random() < (sim.loss || 0)) return; const go = () => { try { bc.postMessage({ f: id, m }); } catch (e) { /* 閉じたあと */ } }; if (sim && (sim.lag || sim.jitter)) setTimeout(go, (sim.lag || 0) + Math.random() * (sim.jitter || 0)); else go(); },
    close() { bc.close(); } };
  bc.onmessage = (e) => { const d = e.data; if (d && d.f !== id && tp.onmsg) tp.onmsg(d.m, d.f); };
  return tp;
}

// ---- 進行: 自分の入力を先送りで置き、全員ぶんそろったコマから進める ----
// sample(): いまの自分の入力(packInput 済み)。apply(inputs, g): 1コマ(1/60秒)進める。hash(): 状態の指紋
export function createRunner(ses, DT) {
  let simT = 0, acc = 0, stalled = false, pushed = -1, resendAt = 0, waited = 0, rate = 1, stalls = 0;
  return {
    get simT() { return simT; }, get stalled() { return stalled; }, get waited() { return waited; }, get rate() { return rate; }, get stalls() { return stalls; }, get alpha() { return stalled ? 1 : cl(acc / DT, 0, 1); },
    advance(dt, sample, apply, hash, maxSteps = 12) {
      if (ses.state !== 'play') return 0;
      const cfg = ses.cfg; let n = 0;
      if (stalled) { // 相手待ち: そろうまで進めず、自分の直近の入力を送り直す(取りこぼしで互いに待ち続けないように)
        const g = (simT / GROUP) | 0;
        if (!ses.ready(g)) { waited += dt; resendAt -= dt; if (resendAt <= 0) { resendAt = 0.1; ses.resend(g); } ses.poll(g, true); return 0; }
        stalled = false; waited = 0; acc = 0;
      }
      // 相手の入力がぎりぎりにしか届いていないときは、自分の時計を数%だけ遅くして余裕を作る(止まってカクつくより、なめらかに合わせる)。
      // 余裕が大きすぎる(自分が遅れている)ときは、数%速くして追いつく
      const sl = ses.slack((simT / GROUP) | 0), want = sl < 0.5 ? 0.92 : sl < 1.2 ? 0.97 : sl > cfg.delay + 1.5 ? 1.05 : 1;
      rate += (want - rate) * Math.min(1, dt * 6);
      acc = Math.min(acc + dt * rate, 0.3);
      while (acc >= DT && n < maxSteps) {
        const g = (simT / GROUP) | 0;
        if (simT % GROUP === 0) {
          if (pushed < g + cfg.delay) { pushed = g + cfg.delay; ses.pushLocal(pushed, sample()); }
          if (!ses.ready(g)) { stalled = true; stalls++; resendAt = 0.1; break; }
        }
        apply(ses.inputsFor(g), g); simT++; acc -= DT; n++;
        if (simT % (GROUP * 30) === 0) { ses.report(simT / GROUP, hash()); ses.forget(simT / GROUP); }
      }
      ses.poll((simT / GROUP) | 0, stalled);
      return n;
    },
  };
}

// 離れた相手と直接つなぐ(P2P・WebRTC)。相手探しは Trystero(公開の Nostr リレー)に任せる。サーバーは持たない。
// Trystero は版ごとに呼び出し方が変わってきたので、どの形でも動くように受ける(配列を返す形 / 代入する形 / メソッドの形)。
export const P2P_URL = 'https://cdn.jsdelivr.net/npm/trystero@0.27.0/+esm'; // 版は固定する(0.27 は 0.26 以前とつながらない)
const errText = (e) => String((e && (e.error || e.message)) || e || '').slice(0, 120);
export function p2pTransport(code, onStatus = () => {}, url = P2P_URL) {
  const id = newPeerId(), who = new Map(); // 相手の接続ID → その人が名乗ったID(最初に名乗ったものに固定する)
  let room = null, send = null, closed = false; const queue = [];
  const tp = { id, onmsg: null, kind: 'p2p', peers: 0, diag: '',
    send(m) {
      if (closed) return;
      if (!send) { if (m.k !== 'i' && queue.length < 8) queue.push(m); return; }
      try { const r = send({ f: id, m }); if (r && r.catch) r.catch(() => {}); } catch (e) { /* 送れなかったぶんは、次の送り直しに任せる */ }
    },
    close() { closed = true; try { if (room) room.leave(); } catch (e) { /* 無視 */ } } };
  const recv = (d, ctx) => {
    if (closed || !d || typeof d !== 'object' || !tp.onmsg) return;
    const pid = typeof ctx === 'string' ? ctx : ctx && typeof ctx === 'object' ? String(ctx.peerId || ctx.id || '') : '';
    const f = d.f; if (typeof f !== 'string' || !f || f.length > 40 || f === id) return;
    if (pid) { const known = who.get(pid); if (known === undefined) who.set(pid, f); else if (known !== f) return; }
    tp.onmsg(d.m, f);
  };
  (async () => {
    try {
      onStatus({ stage: 'load' });
      const T = await import(url);
      if (closed) return;
      const join = T.joinRoom || (T.default && T.default.joinRoom);
      if (typeof join !== 'function') throw new Error('joinRoom が見つからない: ' + Object.keys(T).join(','));
      const onErr = (e) => { if (!closed) { tp.lastErr = errText(e); onStatus({ stage: 'warn', msg: errText(e) }); } };
      room = join({ appId: 'mixpell-game-v1' }, 'r-' + code); // 0.27 は引数2つ(3つ渡すと例外)。エラーは room.onError で受ける
      // 確認用の情報(#netdebug で部屋の画面に出す): リレーにつながっている数、最後のエラー、この版の呼び出し口
      const names = Object.keys(room).concat(Object.getOwnPropertyNames(Object.getPrototypeOf(room) || {})).filter((k) => /^on|^make|^get/.test(k)).join(',');
      const relays = () => { try { const r = T.getRelaySockets && T.getRelaySockets(); if (!r) return '?'; const v = Object.values(r); return v.filter((w) => w && w.readyState === 1).length + '/' + v.length; } catch (e) { return 'x'; } };
      const upd = () => { tp.diag = `relays ${relays()} who ${who.size} err[${tp.lastErr || ''}] ${names}`; };
      // 相手探しの中継(リレー)にひとつもつながらないまま8秒たったら、ここでは使えないと判断する(通信を制限している場所など)
      let sec = 0;
      upd(); const iv = setInterval(() => {
        if (closed) { clearInterval(iv); return; }
        upd(); onStatus({ stage: 'tick' });
        if (++sec === 8 && who.size === 0 && /^0\//.test(relays())) { clearInterval(iv); onStatus({ stage: 'err', msg: '相手探しの中継につながらない' }); }
      }, 1000);
      const listen = (name, fn) => { try { const cur = room[name]; if (typeof cur === 'function') cur.call(room, fn); else room[name] = fn; } catch (e) { /* その版にない */ } };
      const count = () => {
        let n = who.size;
        try { const p = room.getPeers && room.getPeers(); if (p) n = p instanceof Map ? p.size : Array.isArray(p) ? p.length : Object.keys(p).length; } catch (e) { /* 無視 */ }
        tp.peers = n; if (!closed) onStatus({ stage: 'ok', peers: n });
      };
      listen('onPeerJoin', () => count());
      listen('onPeerLeave', (p) => { const pid = typeof p === 'string' ? p : String((p && (p.peerId || p.id)) || ''), f = who.get(pid); who.delete(pid); count(); if (f && tp.onmsg && !closed) tp.onmsg({ k: 'bye', id: f }, f); });
      listen('onError', onErr);
      const act = room.makeAction('mx');
      if (Array.isArray(act)) { act[1](recv); send = act[0]; }
      else { if (typeof act.onMessage === 'function') act.onMessage(recv); else act.onMessage = recv; send = act.send.bind(act); }
      for (const m of queue.splice(0)) tp.send(m);
      count();
    } catch (e) { if (!closed) onStatus({ stage: 'err', msg: errText(e) }); }
  })();
  return tp;
}
