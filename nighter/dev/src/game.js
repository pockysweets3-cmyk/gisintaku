'use strict';
// ===== game: 試合の進行・入力・演出のつなぎ込み =====
(function () {
  const { clamp, lerp, rr, rnd } = BB.u; const C = BB.C, R = BB.R, A = BB.A, UI = BB.UI;
  const G = BB.G = { save: null, m: null, clock: { t: 0, waits: [], run: 0 }, freeze: 0, speed: 1, paused: false, update: null, phase: 'menu', cursor: { x: 0, y: 0.8 }, strong: false, bunt: false, input: { swing: false }, keys: {}, marks: [], pit: null };
  const CANCEL = { cancel: true };
  function wait(s) { const id = G.clock.run; return new Promise((res, rej) => G.clock.waits.push({ at: G.clock.t + s, res, rej, id })); }
  function until(fn) { const id = G.clock.run; return new Promise((res, rej) => G.clock.waits.push({ fn, res, rej, id })); }
  function tickClock(dt) {
    const c = G.clock; c.t += dt; const ws = c.waits.slice();
    for (const w of ws) {
      let fire = false, v;
      if (w.id !== c.run) { c.waits.splice(c.waits.indexOf(w), 1); w.rej(CANCEL); continue; }
      if (w.fn) { v = w.fn(); fire = v !== undefined && v !== false && v !== null; } else fire = c.t >= w.at;
      if (fire) { c.waits.splice(c.waits.indexOf(w), 1); w.res(v); }
    }
  }
  const hs = p => p.hand === 'L' ? -1 : 1;
  const aimClamp = () => { G.cursor.x = clamp(G.cursor.x, C.AIM.x0, C.AIM.x1); G.cursor.y = clamp(G.cursor.y, C.AIM.y0, C.AIM.y1); };

  // ---------- 起動 ----------
  G.boot = function () {
    G.save = BB.store.load() || BB.newSave(); if (!G.save.tutorial) G.save.tutorial = { bat: false, pitch: false };
    A.on = G.save.sound !== false; UI.init(); R.init(document.getElementById('gl'), document.getElementById('ov'));
    // タイトル背景用に仮のチーム色
    const me = BB.userTeam(G.save), cpu = BB.makeCpuTeam(Math.min(G.save.progress, 7)); R.setTeams(me, cpu); R.chars.bat.show(false);
    if ((window.matchMedia && matchMedia('(pointer: coarse)').matches) || (navigator.maxTouchPoints > 0 && window.innerWidth < 900)) document.body.classList.add('touch');
    BB.Net.cb.onClose = () => { if (G.net) { UI.toast('通信が切れた'); G.quitMatch(); } else if (UI.tab === 'net') UI.showHub(); };
    BB.Net.cb.onError = (msg) => { UI.toast(msg); if (UI.tab === 'net' && G.phase === 'menu') UI.showHub(); };
    BB.Net.cb.onChange = () => { if (UI.tab === 'net' && G.phase === 'menu') UI.showHub(); };
    BB.Net.cb.onReady = () => { if (G.phase === 'menu') { UI.el.screen.innerHTML = ''; UI.el.screen.className = 'hide'; G.startNet(); } };
    bindInput(); UI.showTitle(); window.addEventListener('resize', R.resize);
    let last = performance.now(), lastRaf = last;
    // 通信対戦中は、実時間どおりに進める(遅い端末でも相手とずれない)。画面が隠れて描画が止まっても、タイマーで試合だけ進める
    function step(now, bg) {
      const dt = Math.min(G.net ? (bg ? 1.2 : 0.25) : 0.05, Math.max(0, (now - last) / 1000)); last = now;
      if (G.paused) { if (!bg) R.frame(Math.min(dt, 0.05), 0); return; }
      let gdt = dt * G.speed * (G.turbo || 1) * (G.slow || 1); if (G.freeze > 0) { G.freeze -= dt; gdt = 0; }
      let rem = gdt; while (rem > 1e-6) { const d = Math.min(rem, 1 / 60); stepKeys(d); tickClock(d); if (G.update) G.update(d); rem -= d; }
      R.frame(Math.min(dt, 0.05), gdt); // 隠れていても選手の動きの時間は進める(動きの終わりを待つ処理があるため)
    }
    function loop(now) { requestAnimationFrame(loop); lastRaf = now; step(now, false); }
    const bgTick = () => { const now = performance.now(); if (G.net && now - lastRaf > 250) step(now, true); };
    try { const w = new Worker(URL.createObjectURL(new Blob(['setInterval(function(){postMessage(0)},40)'], { type: 'text/javascript' }))); w.onmessage = bgTick; } catch (e) { setInterval(bgTick, 40); }
    requestAnimationFrame(loop); window.__ready = true;
  };
  G.fullscreen = function () {
    const d = document, el = d.documentElement, cur = d.fullscreenElement || d.webkitFullscreenElement;
    try { if (cur) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; } const rq = el.requestFullscreen || el.webkitRequestFullscreen; if (!rq) { UI.toast('ブラウザの「ホーム画面に追加」から開くと全画面になる'); return; } const p = rq.call(el, { navigationUI: 'hide' }); if (p && p.catch) p.catch(() => UI.toast('ここでは全画面にできない')); } catch (e) { UI.toast('ここでは全画面にできない'); }
  };
  G.pause = function (v) { G.paused = G.net ? false : v; };
  G.quitMatch = function () { if (G.net) { G.net = null; BB.Net.close(); } G.clock.run++; G.update = null; G.paused = false; G.speed = 1; G.slow = 1; G.live = null; G.phase = 'menu'; R.zoneState = null; R.landMark = null; R.setBall(null); R.mitt.visible = false; UI.setMode('none'); UI.read(''); UI.showHub('game'); };

  // ---------- 入力 ----------
  function bindInput() {
    const app = document.getElementById('app'); let tid = null, lx = 0, ly = 0, moved = 0;
    const isUi = e => !!(e.target.closest && e.target.closest('button,input,.pcard,#screen:not(.hide),#modal:not(.hide)'));
    app.addEventListener('pointerdown', e => {
      A.unlock(); if (e.pointerType !== 'mouse') document.body.classList.add('touch');
      const dn = e.target.closest && e.target.closest('[data-down]'); if (dn) { e.preventDefault(); G.action(dn.dataset.down); return; }
      if (isUi(e)) return;
      if (e.pointerType === 'mouse') { if (e.button === 0) G.action('tap'); else if (e.button === 2) G.toggleStrong(); return; }
      tid = e.pointerId; lx = e.clientX; ly = e.clientY; moved = 0;
      if (G.phase === 'gauge' || G.phase === 'play') G.action('tap');
    });
    app.addEventListener('pointermove', e => {
      if (!cursorLive()) return;
      if (e.pointerType === 'mouse') { if (isUi(e)) return; const p = R.screenToZone(e.clientX, e.clientY); G.cursor.x = p.x; G.cursor.y = p.y; aimClamp(); return; }
      if (e.pointerId !== tid) return; const k = 1.25 / R.pxPerM(); const dx = e.clientX - lx, dy = e.clientY - ly; lx = e.clientX; ly = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
      G.cursor.x += dx * k * (R.camMode === 'mound' ? -1 : 1); G.cursor.y -= dy * k; aimClamp();
    });
    const up = e => { if (e.pointerId === tid) tid = null; }; app.addEventListener('pointerup', up); app.addEventListener('pointercancel', up);
    app.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => {
      if (e.target && e.target.tagName === 'INPUT') return; A.unlock();
      const k = e.key; G.keys[k] = true;
      if (G.phase === 'menu') return;
      const wasd = { w: 'ArrowUp', a: 'ArrowLeft', s: 'ArrowDown', d: 'ArrowRight' }[k.toLowerCase()];
      if (G.phase === 'play' && G.live && wasd) { if (!e.repeat) { if (G.ctl === 'field') G.action({ ArrowDown: 't0', ArrowRight: 't1', ArrowUp: 't2', ArrowLeft: 't3' }[wasd]); else if (G.ctl === 'run') G.action(wasd === 'ArrowUp' || wasd === 'ArrowRight' ? 'go' : 'stop'); } return; }
      if (G.phase === 'play' && G.live && k.startsWith('Arrow')) { e.preventDefault(); if (e.repeat) return; if (G.ctl === 'field') G.action({ ArrowDown: 't0', ArrowRight: 't1', ArrowUp: 't2', ArrowLeft: 't3' }[k]); else if (G.ctl === 'run') G.action(k === 'ArrowUp' || k === 'ArrowRight' ? 'go' : 'stop'); return; }
      if (k === ' ' || k === 'z' || k === 'Z' || (k === 'Enter' && !(e.target.closest && e.target.closest('button')))) { e.preventDefault(); if (!e.repeat) G.action('key'); }
      else if (k === 'Shift' || k === 'x' || k === 'X') { if (!e.repeat) G.toggleStrong(); }
      else if (k === 'b' || k === 'B' || k === 'c' || k === 'C') { if (!e.repeat) G.toggleBunt(); }
      else if (k === 'Escape' || k === 'p' || k === 'P') { if (G.paused) { UI.closeModal(); G.pause(false); } else { G.pause(true); UI.settings(true); } }
      else if (k >= '1' && k <= '9' && G.phase === 'pitch-select') { const keys = ['ST'].concat(Object.keys(G.m.pitcher.pitches)); if (keys[+k - 1]) G.selectPitch(keys[+k - 1]); }
      if (k === 'F9') { G.bot = !G.bot; UI.toast(G.bot ? '自動プレイ(確認用)' : '自動プレイ解除'); } else if (k === 'F8') G.turbo = G.turbo > 1 ? 1 : 4;
      if (k.startsWith('Arrow')) e.preventDefault();
    });
    window.addEventListener('keyup', e => { G.keys[e.key] = false; });
    window.addEventListener('blur', () => { G.keys = {}; });
  }
  const cursorLive = () => (R.camMode === 'plate' || R.camMode === 'mound') && (G.phase === 'bat' || G.phase === 'pitch-select');
  function stepKeys(dt) {
    if (!cursorLive()) return; const k = G.keys, v = 0.95 * dt; let mx = 0, my = 0;
    if (k.ArrowLeft || k.a || k.A) mx--; if (k.ArrowRight || k.d || k.D) mx++; if (k.ArrowUp || k.w || k.W) my++; if (k.ArrowDown || k.s || k.S) my--;
    if (mx || my) { G.cursor.x += mx * v * (R.camMode === 'mound' ? -1 : 1); G.cursor.y += my * v; aimClamp(); }
  }
  G.toggleStrong = function () { if (G.phase !== 'bat') return; G.strong = !G.strong; if (G.strong) G.bunt = false; A.ui(); UI.setMode('bat'); };
  // バントの構え。球が来る前ならもう一度押して引ける
  G.toggleBunt = function () { if (G.phase !== 'bat' || G.buntLock) return; G.bunt = !G.bunt; if (G.bunt) G.strong = false; A.ui(); UI.setMode('bat'); if (G.net) BB.Net.send({ k: 'bn', on: G.bunt }); };
  G.toggleFF = function () { if (G.live && (G.live.o.userField || G.live.o.userRun)) return; G.speed = G.speed > 1 ? 1 : 2.6; UI.setMode(G.phase === 'play' ? 'play' : 'none'); };
  G.selectPitch = function (k) { if (G.phase !== 'pitch-select' || !G.pit) return; G.pit.type = k; A.ui(); UI.chips(G.m.pitcher, k); };
  // src: 'tap'(画面) 'key' 'swing' 'throw'(ボタン)
  G.action = function (src) {
    if (G.paused) return;
    if ((src[0] === 't' && src.length === 2) || src === 'go' || src === 'stop') { if (G.playInput(src)) (src[0] === 't' ? A.ui : A.ui2)(); return; }
    if (G.phase === 'bat') { if (src === 'tap' && document.body.classList.contains('touch')) return; G.input.swing = true; }
    else if (G.phase === 'pitch-select') { if (src === 'tap' && document.body.classList.contains('touch')) return; if (G.pit) G.pit.go = true; }
    else if (G.phase === 'gauge') { if (G.pit) G.pit.tap = true; }
    else if (G.phase === 'play') { if (src !== 'throw' && src !== 'swing') G.toggleFF(); }
  };

  // ---------- 試合 ----------
  // 通信対戦を始める。部屋を作った側が後攻
  G.startNet = function () {
    const N = BB.Net, user = BB.userTeam(G.save), host = N.role === 'host'; G.bot = false; G.turbo = 1;
    const k = host ? BB.kits(N.peerTeam, user) : BB.kits(user, N.peerTeam); begin(new BB.Match(k[0], k[1], { innings: N.innings }), -1, { host });
  };
  G.startMatch = function (oppIdx) { const s = G.save, k = BB.kits(BB.makeCpuTeam(oppIdx), BB.userTeam(s)); begin(new BB.Match(k[0], k[1], { innings: s.innings }), oppIdx, null); };
  function begin(match, oppIdx, net) {
    G.m = match; G.net = net; G.oppIdx = oppIdx; G.pn = 0; G.clock.run++; G.speed = 1; G.slow = 1; G.live = null; G.freeze = 0; G.strong = false; G.bunt = false; G.marks = [];
    UI.showHud(); R.drawBoard(G.m); G.phase = 'idle';
    runMatch().catch(e => { if (e !== CANCEL) { console.error(e); } });
  }
  async function runMatch() {
    const m = G.m; let lh = -1, li = 0;
    R.setTeams(m.fld, m.bat); R.setCam('title'); UI.hud(m); UI.setMode('none');
    await wait(0.3); UI.banner('プレイボール', 'hot', 1.3); A.cheer(0.5); await wait(1.2);
    while (!m.over) {
      if (m.half !== lh || m.inning !== li) { await halfIntro(lh >= 0); lh = m.half; li = m.inning; }
      await atBat();
    }
    await gameEnd();
  }
  async function halfIntro(change) {
    const m = G.m; G.speed = 1;
    if (change) { UI.setMode('none'); R.zoneState = null; R.setBall(null); UI.banner('チェンジ', 'cool', 1.0); await wait(1.0); }
    R.setTeams(m.fld, m.bat); R.setRunners(m.bases); R.drawBoard(m); UI.hud(m);
    R.setCam('title'); UI.banner(m.inning + '回' + (m.half ? '裏' : '表'), '', 1.2, m.bat.isUser ? 'こうげき' : 'しゅび'); await wait(1.25);
  }
  // 打つときは捕手側、投げるときは投手側から見る
  function viewCam() { const v = G.m.bat.isUser ? 'plate' : 'mound', sd = G.m.batter.bats === 'L' ? -1 : 1, ch = R.camMode !== v || (v === 'mound' && R.moundSide !== sd); R.moundSide = sd; R.setCam(v, ch); }
  async function atBat() {
    const m = G.m, half = m.half, idx = m.batIdx[half];
    G.marks = []; G.cursor.x = 0; G.cursor.y = 0.8; G.first = true;
    R.setBatter(m.batter); R.setRunners(m.bases); R.resetField(); viewCam(); UI.hud(m);
    while (!m.over && m.half === half && m.batIdx[half] === idx) await onePitch();
    const sv = G.save; if (m.bat && half === 1 && !sv.tutorial.bat) { sv.tutorial.bat = true; BB.store.save(); } if (half === 0 && !sv.tutorial.pitch && m.outs >= 2) { sv.tutorial.pitch = true; BB.store.save(); }
  }

  function breakOf(pit, type) { const P = C.PITCHES[type]; if (type === 'ST') return { x: 0, y: 0.08 }; const amt = (0.45 + 0.11 * (pit.pitches[type] || 1)) * (BB.bestOf(pit) === type ? 1.18 : 1); return { x: P.bx * hs(pit) * amt, y: P.by * amt }; }

  async function onePitch() {
    const m = G.m, userBats = m.bat.isUser, pit = m.pitcher, bat = m.batter;
    const ctx = { balls: m.balls, strikes: m.strikes, prevKmh: m.prevKmh, str: m.bat.isUser ? 50 : (m.bat.str || 50) };
    G.speed = 1; R.resetField(); R.setRunners(m.bases); R.chars.bat.show(true); R.chars.bat.setRole('bat'); R.chars.bat.setAlpha(1);
    const bc = R.chars.bat; bc.x = bc.batL ? 1.0 : -1.0; bc.z = 0.42; bc.face = bc.batL ? -Math.PI / 2 : Math.PI / 2; bc.speed = 0; bc.setMode('stance');
    viewCam(); R.setBall(null); UI.hud(m); UI.read('');
    const zs = R.zoneState = { show: true, cursor: null, marker: null, aim: null, gauge: null, marks: G.marks };
    const P = R.chars.P; P.uMan = null; P.setMode('idle'); P.face = 0;
    let sel, netPitch = null;
    if (userBats) {
      G.phase = 'bat'; UI.setMode('bat');
      G.update = () => { const r = BB.cursorRadius(bat, G.strong, m.batMods().meetMul); zs.cursor = { x: G.cursor.x, y: G.cursor.y, rx: r.rx, ry: r.ry, strong: G.strong, bunt: G.bunt }; G.input.swing = false; buntPose(R.chars.bat, G.bunt, G.cursor.y); };
      if (G.net) { await until(() => BB.Net.take('w')); P.dur = 1.0; P.setMode('pitch'); P.t = 0; let pm; do { pm = BB.Net.cleanPitch((await until(() => BB.Net.take('p'))).pitch); } while (!pm); netPitch = pm;  await until(() => P.t >= 0.7); }
      else {
        sel = BB.cpuPitch(pit, ctx);
        await wait(G.first ? 1.3 : 0.8);
        R.mitt.visible = true; R.mitt.position.set(sel.aim.x, sel.aim.y, -0.36);
        P.dur = 1.0; P.setMode('pitch'); P.t = 0; await wait(0.70);
      }
    } else {
      sel = await userPitch(pit, zs);
    }
    G.first = false;
    const mods = m.pitMods(); if (sel) mods.over = sel.over;
    const pitch = netPitch || BB.makePitch(pit, sel.type, sel.aim, sel.power, mods); m.countPitch(pitch);
    if (G.net && !userBats) BB.Net.send({ k: 'p', pitch });
    const out = await flight(pitch, userBats, ctx, zs);
    R.mitt.visible = false; zs.marker = null;
    let ev = [];
    const read = '<b class="num">' + pitch.kmh + '</b>km/h　' + pitch.name;
    if (out.kind === 'take' || out.kind === 'miss') {
      const strike = out.kind === 'miss' || pitch.inZone; A.mitt(clamp((pitch.kmh - 110) / 50, 0, 1)); R.fxAt('hit_blue', pitch.cross.x, pitch.cross.y, -0.6, 0.5);
      G.marks.push({ x: pitch.cross.x, y: pitch.cross.y, color: strike ? '#ff4d3d' : '#3ddc84', a: 0.55 });
      UI.read(read); UI.setMode('none'); zs.cursor = null; zs.aim = null; zs.gauge = null; G.phase = 'idle'; G.update = null;
      await wait(0.25);
      if (strike) { ev = m.strike(out.kind === 'miss' ? 'swing' : 'look'); A.call('strike'); if (!ev.length) UI.banner(out.kind === 'miss' ? '空振り' : 'ストライク', 'bad', 0.8); }
      else { ev = m.ball(); A.call('ball'); if (!ev.length) UI.banner('ボール', 'cool', 0.8); }
      UI.hud(m); await wait(0.75);
    } else {
      const con = out.con; UI.read(read);
      G.marks.push({ x: pitch.cross.x, y: pitch.cross.y, color: '#ffb627', a: 0.55 });
      const bp = BB.pitchPos(pitch, 1);
      A.bat(con.q); G.freeze = con.bunt ? 0 : 0.04 + con.q * (con.just ? 0.12 : 0.06); R.shake = con.bunt ? 0 : 0.03 + con.q * (con.just ? 0.22 : 0.08);
      R.fxAt('hit_orange', bp.x, bp.y, bp.z, con.bunt ? 0.3 : 0.55 + con.q * 0.6); if (con.just) { R.fxAt('shockwave_orange', bp.x, bp.y, bp.z, 1.5); R.flash = 0.25; }
      if (con.bunt) { if (userBats) UI.judge('バント', '#f4f1e6'); } else if (userBats) UI.judge(con.just ? 'ジャストミート' : con.dt < -0.035 ? '早い' : con.dt > 0.035 ? '遅い' : 'ミート', con.just ? '#ffb627' : '#f4f1e6');
      UI.setMode('none'); zs.cursor = null; zs.aim = null; zs.gauge = null;
      const two = m.strikes === 2, res = await playAnim(con, pitch, out.seed);
      if (res.foul && con.bunt && two) { ev = m.strike('swing'); UI.banner('スリーバント失敗', 'bad', 0.9); } else ev = m.play(res); UI.hud(m);
      if (res.voided) { UI.banner('3アウト\n得点なし', 'bad', 1.1); await wait(1.0); }
    }
    if (G.net) await syncMatch(m);
    await showEvents(ev);
  }
  // 通信対戦: 一球ごとに進行役の試合の状態(回・アウト・カウント・得点・走者)を送り、相手はずれていたら合わせる
  function matchState(m) { return { i: m.inning, h: m.half, o: m.outs, b: m.balls, s: m.strikes, sc: m.score.slice(), bi: m.batIdx.slice(), ov: !!m.over, dr: !!m.draw, bs: m.bases.map(p => p ? m.bat.lineup.findIndex(l => l.p === p) : -1) }; }
  async function syncMatch(m) {
    const n = ++G.pn; if (G.net.host) { BB.Net.send({ k: 'm', n, s: matchState(m) }); return; }
    // 同じ球の番号のものだけ使う(遅れて届いた古い状態で巻き戻さない)
    let mm = null; const t0 = performance.now(); await until(() => { let x; while ((x = BB.Net.take('m'))) if (x.n >= n) { mm = x; return true; } return performance.now() - t0 > 6000 || undefined; }); const s = mm && mm.n === n && mm.s; if (!s) return;
    const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b, mine = matchState(m);
    if (JSON.stringify(mine) === JSON.stringify(s)) return;
    if (!int(s.i, 1, 99) || !int(s.h, 0, 1) || !int(s.o, 0, 2) || !int(s.b, 0, 3) || !int(s.s, 0, 2) || !Array.isArray(s.sc) || !int(s.sc[0], 0, 999) || !int(s.sc[1], 0, 999) || !Array.isArray(s.bs) || !Array.isArray(s.bi)) return;
    console.warn('試合の状態を進行役に合わせた', JSON.stringify(mine), JSON.stringify(s));
    m.inning = s.i; m.half = s.h; m.outs = s.o; m.balls = s.b; m.strikes = s.s; m.score = [s.sc[0], s.sc[1]]; if (int(s.bi[0], 0, 9999) && int(s.bi[1], 0, 9999)) m.batIdx = [s.bi[0], s.bi[1]]; m.over = !!s.ov; m.draw = !!s.dr;
    for (let h = 0; h < 2; h++) while (m.line[h].length < m.inning - (h > m.half ? 1 : 0)) m.line[h].push(0);
    m.bases = [0, 1, 2].map(k => int(s.bs[k], 0, 8) ? m.bat.lineup[s.bs[k]].p : null); UI.hud(m); R.drawBoard(m); R.setRunners(m.bases);
  }

  // 自分で投げる: 球種とコースを決め、輪が重なる瞬間にもう一度押す
  async function userPitch(pit, zs) {
    const m = G.m; const keys = ['ST'].concat(Object.keys(pit.pitches));
    const st = G.pit = { type: G.lastType && keys.indexOf(G.lastType) >= 0 ? G.lastType : 'ST', go: false, tap: false, tg: 0, stage: 'select', sel: null };
    G.phase = 'pitch-select'; UI.setMode('pitch'); UI.chips(pit, st.type);
    const P = R.chars.P; const PEAK = 0.85;
    G.update = (dt) => {
      const b = breakOf(pit, st.type);
      if (G.bot && st.stage === 'select') { st.bt = (st.bt || 0) + dt; if (!st.bsel) { st.bsel = BB.cpuPitch(pit, { balls: m.balls, strikes: m.strikes }); st.type = st.bsel.type; G.cursor.x = st.bsel.aim.x; G.cursor.y = st.bsel.aim.y; UI.chips(pit, st.type); } if (st.bt > 0.4) st.go = true; }
      if (G.bot && st.stage === 'gauge' && st.tg / PEAK >= 0.96) st.tap = true;
      if (st.stage === 'select') {
        zs.aim = { x: G.cursor.x, y: G.cursor.y }; zs.breakTo = st.type === 'ST' ? null : { x: G.cursor.x - b.x, y: G.cursor.y - b.y }; zs.gauge = null;
        if (st.go) { st.stage = 'gauge'; st.tg = 0; st.tap = false; st.aim = { x: G.cursor.x, y: G.cursor.y }; G.phase = 'gauge'; UI.setMode('gauge'); P.setMode('pitch'); P.uMan = 0; if (G.net) BB.Net.send({ k: 'w' }); R.mitt.visible = true; R.mitt.position.set(st.aim.x, st.aim.y, -0.36); }
      } else if (st.stage === 'gauge') {
        st.tg += dt; const u = st.tg / PEAK; zs.gauge = u; zs.aim = st.aim; zs.breakTo = null; P.uMan = 0.6 * Math.min(1, u);
        if (st.tap || u > 1.3) { const over = u > 1.075; st.sel = { type: st.type, aim: st.aim, power: over ? 1 : clamp(u, 0, 1), over }; st.stage = 'release'; st.nice = !over && u >= 0.93; G.phase = 'idle'; UI.setMode('none'); if (over) { A.bad(); UI.judge('力み', '#ff4d3d'); } else if (st.nice) { A.ui2(); UI.judge('ナイスボール', '#3ddc84'); } }
      } else if (st.stage === 'release') { P.uMan = Math.min(1.6, P.uMan + dt * 2.2); if (P.uMan >= 0.7 && !st.done) st.done = true; }
      st.go = false; st.tap = false;
    };
    await until(() => st.done);
    G.lastType = st.type; zs.gauge = null; zs.aim = null; zs.breakTo = null;
    const sel = st.sel; G.pit = null;
    // 投げ終わりの腕を進める
    const prev = G.update; G.afterRelease = (dt) => { if (P.uMan != null && P.mode === 'pitch') P.uMan = Math.min(1.6, P.uMan + dt * 2.2); };
    return sel;
  }

  // 投球が届くまで。打者の反応を含む
  async function flight(pitch, userBats, ctx, zs) {
    const m = G.m, bat = m.batter; const st = { t: 0, swung: false, resolved: false, done: null };
    const remoteBat = G.net && !userBats;
    let cpuSw = null; if (userBats ? G.bot : !G.net) { const s = BB.cpuSwing(bat, pitch, ctx); if (s.swing) cpuSw = s; }
    const bc = R.chars.bat; G.input.swing = false; G.buntLock = false;
    // CPU のバント: 構えて、球の来るあたりにバットを出す
    let cpuBunt = null; if (!userBats && !G.net && BB.cpuBunts(bat, Object.assign({ outs: m.outs, bases: m.bases }, ctx))) { cpuSw = null; cpuBunt = { x: pitch.cross.x + BB.u.gauss() * 0.06, y: pitch.cross.y + 0.02 + BB.u.gauss() * 0.05 }; }
    const doBunt = (x, y) => { st.swung = true; st.resolved = true; G.buntLock = true; const con = BB.buntResult(bat, pitch, { x, y }, m.batMods()); if (con.kind === 'miss') { st.buntMiss = true; return; } st.done = { kind: 'contact', con }; };
    const doSwing = (x, y, strong) => { st.swung = true; st.swT = st.t; st.con = BB.swingResult(bat, pitch, { t: st.t, x, y, strong }, m.batMods()); bc.batY = clamp(y - 0.52 * bc.root.scale.y, 0.02, 0.72); bc.setMode('swing'); bc.t = 0; if (G.net) BB.Net.send({ k: 'sw', y }); };
    A.whoosh();
    G.update = (dt) => {
      st.t += dt; const s = st.t / pitch.T; if (G.afterRelease) G.afterRelease(dt);
      if (remoteBat) { // 相手の打者: スイングと結果は相手の画面で決まり、届いたものを見せる
        const bn = BB.Net.take('bn'); if (bn) G.rb = !!bn.on; if (!st.swung) buntPose(bc, !!G.rb, pitch.cross.y);
        const sw = BB.Net.take('sw'); if (sw) { bc.batY = clamp((typeof sw.y === 'number' && isFinite(sw.y) ? sw.y : 0.8) - 0.52 * bc.root.scale.y, 0.02, 0.72); bc.setMode('swing'); bc.t = 0; st.swung = true; }
        if (s >= 0.98 && !st.done) { const r = BB.Net.take('r'); if (r) { const con = r.kind === 'contact' ? BB.Net.cleanCon(r.con) : null; st.done = con ? { kind: 'contact', con, seed: (r.seed | 0) || 1 } : { kind: r.kind === 'miss' ? 'miss' : 'take' }; } }
        R.setBall(BB.pitchPos(pitch, Math.min(s, 1.06)), true); if (R.mitt.visible) { const k = clamp(s * 1.3, 0, 1), mp = R.mitt.position; mp.x = lerp(pitch.aim.x, pitch.cross.x, k); mp.y = lerp(pitch.aim.y, pitch.cross.y - 0.03, k); }
        return;
      }
      if (userBats) { const r = BB.cursorRadius(bat, G.strong, m.batMods().meetMul); zs.cursor = { x: G.cursor.x, y: G.cursor.y, rx: r.rx, ry: r.ry, strong: G.strong, bunt: G.bunt }; if (!st.swung) buntPose(bc, G.bunt, G.cursor.y); if (s < 1) zs.marker = { x: pitch.cross.x - pitch.b.x * (1 - s) * (1 - s), y: pitch.cross.y - pitch.b.y * (1 - s) * (1 - s), k: s }; else zs.marker = null; }
      if (cpuSw && !st.swung && st.t >= cpuSw.t) doSwing(cpuSw.x, cpuSw.y, cpuSw.strong);
      if (cpuBunt && !st.swung) { buntPose(bc, true, cpuBunt.y); if (s >= 0.985) doBunt(cpuBunt.x, cpuBunt.y); }
      if (userBats && G.bunt && !G.bot && !st.swung) { if (s >= 0.985) doBunt(G.cursor.x, G.cursor.y); }
      else if (userBats && G.input.swing && !st.swung) doSwing(G.cursor.x, G.cursor.y, G.strong);
      if (st.done) return;
      G.input.swing = false;
      if (st.swung && !st.resolved && !st.buntMiss && st.t >= st.swT + C.SWING_LEAD) { st.resolved = true; if (st.con.kind !== 'miss') { st.done = { kind: 'contact', con: st.con }; return; } A.whoosh(); if (userBats) UI.judge(st.con.dt < -0.09 ? '早い' : st.con.dt > 0.09 ? '遅い' : 'はずれ', '#8b93ab'); }
      R.setBall(BB.pitchPos(pitch, Math.min(s, 1.06)), true);
      if (R.mitt.visible) { const k = clamp(s * 1.3, 0, 1), mp = R.mitt.position; mp.x = lerp(pitch.aim.x, pitch.cross.x, k); mp.y = lerp(pitch.aim.y, pitch.cross.y - 0.03, k); }
      if (s >= 1.06 && !st.done && (!st.swung || st.resolved)) st.done = { kind: st.swung ? 'miss' : 'take' };
    };
    const r = await until(() => st.done); G.afterRelease = null; G.buntLock = false;
    if (G.net && userBats) { if (r.kind === 'contact') r.seed = 1 + Math.floor(Math.random() * 2e9); BB.Net.send({ k: 'r', kind: r.kind, con: r.con, seed: r.seed }); } R.chars.P.uMan = null; if (R.chars.P.mode === 'pitch') R.chars.P.setMode('ready');
    G.phase = 'idle'; return r;
  }

  // 打球が飛んでから結果が出るまで。守備では送球先、攻撃では走るか止まるかを受け付ける
  async function playAnim(con, pitch, seed) {
    const m = G.m, userBats = m.bat.isUser, net = G.net, guest = net && !net.host;
    const L = G.live = net ? BB.u.withSeed(seed || 1, () => new BB.Live(con, m.playCtx(), { userField: true, userRun: true })) : new BB.Live(con, m.playCtx(), { userField: !userBats && !G.bot, userRun: userBats && !G.bot });
    if (net) { BB.Net.q.s = []; BB.Net.q.i = []; BB.Net.q.e = []; } let sendAcc = 0; if (guest && !L.type) L.passive = true;
    const fl = L.fl, bc = R.chars.bat; G.phase = 'play'; G.update = null;
    if (L.type === 'foul') {
      G.update = (dt) => { L.step(dt); R.setBall(BB.ballAt(fl, L.t), true); };
      await wait(0.7); R.setBall(null); UI.banner('ファウル', '', 0.7); await wait(0.6); G.phase = 'idle'; G.update = null; G.live = null; return L.result();
    }
    UI.runSel(null); const ctl = G.ctl = L.type === 'hr' ? null : net ? (userBats ? 'run' : 'field') : L.o.userField ? 'field' : L.o.userRun ? 'run' : null;
    R.zoneState.show = false; R.camK = 2.2; R.setCam('play'); R.focus = { x: 0, y: 1, z: 6 }; bc.setRole('run'); UI.setMode('play', ctl);
    for (const k in R.chars) R.chars[k].thr = null;
    L.runners.forEach(r => { r.c = r.isBatter ? bc : R.chars['r' + r.from]; if (r.c) { r.c.show(true); r.c.setAlpha(1); } r.lp = r.pos; });
    const it = L.it, tF = it ? it.t : 1e9, F = it ? R.chars[it.f.slot] : null, f0 = F ? { x: F.x, z: F.z } : null;
    const jumpC = !!(it && L.caught && !L.dive && f0 && Math.hypot(it.x - f0.x, it.z - f0.z) > 9);
    const miss = L.miss, MC = miss ? R.chars[miss.slot] : null, m0 = MC ? { x: MC.x, z: MC.z } : null;
    const cov = []; if (it) for (let b = 0; b < 4; b++) { const c = R.chars[BB.coverSlot(b, it.f.slot, it.x)]; if (c && c !== F && c !== MC && !cov.some(v => v.c === c)) cov.push({ c, b, from: { x: c.x, z: c.z }, base: C.BASES[b], cat: -9 }); }
    const fence = BB.fenceDist(fl.phi); let hrT = -1; if (L.type === 'hr') for (const s of fl.S) if (s.d >= fence) { hrT = s.t; break; }
    const fired = {}, once = (k, fn) => { if (!fired[k]) { fired[k] = 1; fn(); } }, land = BB.ballAt(fl, fl.tLand); let evi = 0;
    const baseXY = (dist, from) => { const seg = Math.floor(dist / C.BASE), fr = dist / C.BASE - seg; const a = C.BASES[(from + seg) % 4], b = C.BASES[(from + seg + 1) % 4]; return { x: lerp(a.x, b.x, fr), z: lerp(a.z, b.z, fr), nx: b.x, nz: b.z }; };
    const moveTo = (c, from, to, k) => { const nx = lerp(from.x, to.x, k), nz = lerp(from.z, to.z, k); if (Math.hypot(nx - c.x, nz - c.z) > 0.01) R.faceTo(c, to.x, to.z); c.x = nx; c.z = nz; };
    const onEv = (e) => {
      const bp = e.base != null && e.base >= 0 ? C.BASES[e.base] : null;
      if (e.k === 'catch') { A.catchBall(); R.fxAt('hit_blue', it.x, 1.6, it.z, 3); R.float('アウト', it.x, 0.5, it.z, '#ff4d3d'); A.call('out'); if (L.dive) { A.cheer(0.6); R.cheer = 1.5; } }
      else if (e.k === 'field') A.catchBall();
      else if (e.k === 'throw') { const c = R.chars[e.slot]; if (c) { c.setMode('throw'); c.t = 0; c.speed = 0; R.faceTo(c, bp.x, bp.z); c.thr = L.t; } A.whoosh(); }
      else if (e.k === 'recv') { A.catchBall(); const v = cov.find(v => v.b === e.base); if (v) { v.c.setMode('catch'); v.c.t = 0; v.cat = L.t; } }
      else if (e.k === 'out') { R.float('アウト', bp.x, 0, bp.z, '#ff4d3d'); A.call('out'); R.fxAt('dust_landing', bp.x, 0.4, bp.z, 2.6, { ground: 1 }); }
      else if (e.k === 'safe') { R.float('セーフ', bp.x, 0, bp.z, '#3ddc84'); A.call('safe'); }
      else if (e.k === 'score' && L.type !== 'hr') { R.float('ホームイン', 0, 0, 0, '#ffb627'); A.cheer(0.5); R.cheer = 1.5; }
    };
    G.update = (dt) => {
      if (net && !L.type) {
        if (guest) { let sm, last = null; while ((sm = BB.Net.take('s'))) last = sm; if (last) L.apply(last.s); }
        else { let im; while ((im = BB.Net.take('i'))) { const a = im.a; if (userBats && /^t[0-3]$/.test(a)) L.chooseThrow(+a[1]); else if (!userBats && (a === 'go' || a === 'stop')) L.setRun(a === 'go'); } }
      }
      L.step(dt);
      if (net && net.host && !L.type) { sendAcc += dt / (G.slow || 1); if (sendAcc > 0.09) { sendAcc = 0; BB.Net.send({ k: 's', s: L.snap() }); } }
      const t = L.t; let bp;
      if (L.type === 'hr' || !L.fielded) bp = BB.ballAt(fl, t);
      else if (L.throw) { const th = L.throw, b = C.BASES[th.base], u = clamp((t - th.t0) / Math.max(0.05, th.t1 - th.t0), 0, 1), d = Math.hypot(b.x - th.fx, b.z - th.fz); bp = { x: lerp(th.fx, b.x, u), z: lerp(th.fz, b.z, u), y: 1.3 + 4 * u * (1 - u) * d * 0.045 }; }
      else { const h = L.holder || it; bp = { x: h.x, y: 1.1, z: h.z }; }
      R.setBall(bp, !L.fielded || !!L.throw); R.focus = bp; R.camK = t < 0.5 ? 2.2 : 3.4;
      R.landMark = (it && fl.tLand > 1.4 && t < Math.min(fl.tLand, tF)) ? { x: L.caught ? it.x : land.x, z: L.caught ? it.z : land.z, k: t / Math.min(fl.tLand, tF) } : null;
      if (L.type !== 'hr' && !L.caught && fl.tLand < tF && t >= fl.tLand) once('land', () => { R.fxAt('dust_landing', land.x, 0.4, land.z, 3.2, { ground: 1 }); A.bounce(); });
      if (hrT >= 0 && t >= hrT) once('hr', () => { const res = L.runners.length; UI.banner('ホームラン', 'hot', 2.4, res > 1 ? res + 'ラン' : 'ソロ'); A.fanfare(); A.cheer(1); R.flash = 0.6; R.cheer = 3; R.fxScreen('confetti', R.w * 0.3, R.h * 0.55, Math.max(R.w, R.h) * 0.7); R.fxScreen('confetti', R.w * 0.7, R.h * 0.55, Math.max(R.w, R.h) * 0.7, { t: -0.15 }); R.fireworks(6); R.chars.P.setMode('slump'); });
      if (L.type === 'hr' && t >= fl.tLand) once('hrland', () => { R.fxAt('shockwave_orange', land.x, 3, land.z, 14); });
      // 守る選手
      if (MC && t < miss.t + 1.0) { const k = clamp((t - 0.25) / Math.max(0.2, miss.t - 0.25), 0, 1); moveTo(MC, m0, miss, k); MC.speed = 6; if (t > miss.t - 0.32) { MC.setMode('dive'); once('missfx', () => { R.fxAt('dust_landing', miss.x, 0.4, miss.z, 3, { ground: 1 }); }); } else MC.setMode('run'); }
      if (F && !(MC === F && t < miss.t + 1.0)) {
        const start = MC === F ? miss : f0, ts = MC === F ? miss.t + 1.0 : 0.25, k = clamp((t - ts) / Math.max(0.2, tF - ts), 0, 1);
        if (t <= tF) { moveTo(F, start, it, k); F.speed = 6; F.setMode(L.dive && t > tF - 0.32 ? 'dive' : L.caught && t > tF - (jumpC ? 0.25 : 0.3) ? (jumpC ? 'jump' : 'catch') : !L.caught && !L.dive && t > tF - 0.18 ? 'scoop' : 'run'); }
        else if (!(F.thr != null && t - F.thr < 0.5) && (F.mode !== 'dive' || t > tF + 0.8) && !(t < tF + 0.3 && (F.mode === 'scoop' || F.mode === 'jump' || F.mode === 'catch')) && !(F.mode === 'pump' && F.t < 0.9)) { F.speed = 0; if (L.caught && (L.dive || jumpC) && !fired.fpump) { fired.fpump = 1; F.setMode('pump'); } else F.setMode('ready'); }
      }
      cov.forEach(v => { const k = clamp((t - 0.3) / Math.max(0.5, Math.min(tF, 2.2)), 0, 1); if (k < 1) { moveTo(v.c, v.from, v.base, k); v.c.speed = 5; v.c.setMode('run'); } else if (!(v.c.thr != null && t - v.c.thr < 0.5) && t - v.cat > 0.3) { v.c.speed = 0; v.c.setMode('ready'); } });
      for (; evi < L.ev.length; evi++) onEv(L.ev[evi]);
      // 走者
      L.runners.forEach(r => {
        const c = r.c; if (!c) return; if (r.state === 'home') { if (t - r.arrT > 0.15) c.show(false); return; }
        if (r.isBatter && r.pos <= 0) return;
        const p = baseXY(Math.min(r.pos, 4 * C.BASE - 0.01), r.from), mv = r.pos > r.lp + 1e-5; r.lp = r.pos; c.x = p.x; c.z = p.z;
        const tb = (r.from + r.adv) % 4, sliding = r.sl != null && t - r.sl < 1.0;
        if (r.sl == null && r.state === 'run' && mv && !r.jog && r.adv * C.BASE - r.pos < 2.6 && ((L.throw && L.throw.base === tb) || (L.tag && L.tag.r === r))) { r.sl = t; R.faceTo(c, p.nx, p.nz); c.setMode('slide'); c.t = 0; R.fxAt('dust_landing', p.nx, 0.4, p.nz, 2.4, { ground: 1 }); A.bounce(); }
        if (r.state === 'out') { if (!r.silent) c.setAlpha(0.35); c.setMode(sliding ? 'slide' : 'slump'); c.speed = 0; }
        else if (sliding || r.sl === t) { c.speed = 0; c.setMode('slide'); }
        else if (mv) { R.faceTo(c, p.nx, p.nz); c.speed = r.jog ? 4 : 6.5; c.setMode(r.jog ? 'hrjog' : 'run'); } else { c.speed = 0; c.setMode('ready'); }
      });
      if (ctl === 'field' || (net && ctl)) G.slow = L.need && L.runners.some(r => L.moving(r)) ? 0.3 : 1; if (ctl === 'field') UI.diaState(L); else if (ctl === 'run') UI.runMap(L, bp, baseXY);
    };
    let res;
    if (guest && !L.type) { const em = await until(() => BB.Net.take('e')); res = unpackRes(L, em.res); }
    else { await until(() => L.done); res = L.result(); if (net && net.host && !L.type) { BB.Net.send({ k: 's', s: L.snap() }); BB.Net.send({ k: 'e', res: packRes(L, res) }); } }
    G.slow = 1; G.speed = 1; G.ctl = null; UI.setMode('none'); R.landMark = null;
    if (res.type !== 'hr') { const good = res.type === 'hit'; UI.banner(res.desc.length > 9 ? res.desc.replace(' ', '\n') : res.desc, good ? 'hot' : res.type === 'error' ? 'cool' : '', 1.15); if (good) { A.cheer(0.3 + res.hit * 0.2); R.cheer = 1.2; } await wait(1.05); } else await wait(0.8);
    R.setBall(null); G.phase = 'idle'; G.update = null; G.live = null; return res;
  }

  // 打球の結果を、走者の番号(両方の画面で同じ並び)に直して送る・受け取る
  function packRes(L, res) { const ix = p => L.runners.findIndex(r => r.pl === p); return { voided: !!res.voided, sacBunt: !!res.sacBunt, type: res.type, desc: res.desc, outs: res.outs, runs: res.runs, hit: res.hit, error: !!res.error, sacFly: !!res.sacFly, batterOut: !!res.batterOut, bases: res.bases.map(p => p ? ix(p) : -1), scorers: res.scorers.map(ix) }; }
  function unpackRes(L, d) {
    d = d || {}; const n = L.runners.length, ok = i => Number.isInteger(i) && i >= 0 && i < n, int = (v, a, b) => Number.isInteger(v) ? clamp(v, a, b) : a;
    const types = ['flyout', 'groundout', 'dp', 'fc', 'error', 'hit'];
    return { voided: !!d.voided, sacBunt: !!d.sacBunt, fl: L.fl, foul: L.foul, type: types.includes(d.type) ? d.type : 'groundout', desc: typeof d.desc === 'string' ? d.desc.slice(0, 40) : '', outs: int(d.outs, 0, 3), runs: int(d.runs, 0, 4), hit: int(d.hit, 0, 4), error: !!d.error, sacFly: !!d.sacFly, batterOut: !!d.batterOut,
      bases: [0, 1, 2].map(i => Array.isArray(d.bases) && ok(d.bases[i]) ? L.runners[d.bases[i]].pl : null), scorers: (Array.isArray(d.scorers) ? d.scorers : []).filter(ok).map(i => L.runners[i].pl) };
  }
  // 送球・走塁の操作。通信対戦で部屋に入った側は、進行役へ送る(自分の画面にもすぐ反映する)
  function playInput(a) {
    const L = G.live; if (!L || G.phase !== 'play') return false; let ok = false; const thr = G.ctl === 'field' && a[0] === 't', run = G.ctl === 'run' && (a === 'go' || a === 'stop');
    if (G.net && !G.net.host) { if (thr || run) { BB.Net.send({ k: 'i', a }); ok = true; } } // 部屋に入った側は進行役へ送るだけ。結果は届いた状態で見る
    else if (thr) { L.chooseThrow(+a[1]); ok = true; } else if (run) ok = L.setRun(a === 'go');
    if (G.ctl === 'run' && (a === 'go' || a === 'stop')) UI.runSel(a);
    return ok;
  }
  G.playInput = playInput;
  function buntPose(c, on, y) { if (on) { c.batY = clamp(y - 0.52 * c.root.scale.y, 0.06, 0.7); if (c.mode !== 'bunt') c.setMode('bunt'); } else if (c.mode === 'bunt') c.setMode('stance'); }
  async function showEvents(ev) {
    const m = G.m;
    for (const e of ev) {
      if (e.t === 'strikeout') { UI.banner(e.kind === 'look' ? '見逃し三振' : '空振り三振', 'bad', 1.1); A.call('k'); R.fxScreen('hit_blue', R.w / 2, R.h * 0.42, 260); R.chars.P.uMan = null; R.chars.P.setMode('pump'); R.chars.bat.setMode('slump'); await wait(1.0); }
      else if (e.t === 'walk') { UI.banner('フォアボール', 'cool', 1.0); await wait(0.9); }
      else if (e.t === 'runs') { R.drawBoard(m); UI.hud(m); }
    }
    R.drawBoard(m);
  }

  async function gameEnd() {
    const m = G.m, sv = G.save, net = G.net; G.update = null; G.phase = 'idle'; UI.setMode('none'); R.zoneState = null; R.setBall(null); R.setCam('title');
    const mine = m.teams[1].isUser ? 1 : 0, us = m.score[mine], them = m.score[1 - mine], win = us > them, draw = m.draw || us === them;
    UI.banner(m.sayonara ? 'サヨナラ' : 'ゲームセット', win ? 'hot' : '', 1.6); if (win) { A.win(); A.cheer(1); R.cheer = 3; R.fireworks(8); for (const k in R.chars) if (R.chars[k].visible) R.chars[k].setMode(R.fldTeam.isUser || R.batTeam.isUser ? 'cheer' : 'idle'); R.fxScreen('confetti', R.w / 2, R.h * 0.6, Math.max(R.w, R.h) * 0.8); } else if (!draw) A.lose();
    await wait(1.9);
    let hits = 0, hr = 0, rbi = 0, ks = 0; const ids = new Set(sv.roster.map(p => p.id)); for (const id in m.st) { if (!ids.has(id)) continue; const s = m.st[id]; hits += s.h; hr += s.hr; rbi += s.rbi; ks += s.pk; }
    if (net) { const mine = net.host ? 1 : 0, w = m.score[mine] > m.score[1 - mine], d = m.score[0] === m.score[1], v = d ? 60 : w ? 100 : 40; sv.coins += v; if (w) { A.win(); } BB.store.save(); G.net = null; BB.Net.close(); G.phase = 'menu'; UI.showResult({ m, win: w, draw: d, rewards: [{ label: '対戦', v }], total: v, grow: [], opened: false }); return; }
    const base = 120 + 40 * G.oppIdx, first = win && G.oppIdx >= sv.progress; const rw = [];
    rw.push({ label: draw ? '引き分け' : win ? (first ? '初勝利(2倍)' : '勝利') : '参加賞', v: draw ? 70 : win ? (first ? base * 2 : base) : 40 });
    if (hits) rw.push({ label: 'ヒット ' + hits + '本', v: hits * 6 }); if (hr) rw.push({ label: 'ホームラン ' + hr + '本', v: hr * 25 }); if (m.score[1]) rw.push({ label: '得点 ' + m.score[1], v: m.score[1] * 10 }); if (ks) rw.push({ label: '奪三振 ' + ks, v: ks * 8 }); if (win && them === 0) rw.push({ label: '完封', v: 40 });
    const total = rw.reduce((a, b) => a + b.v, 0); sv.coins += total; let unlocked = null;
    if (win) { sv.wins++; if (first) { sv.progress = Math.min(BB.LEAGUE.length, G.oppIdx + 1); if (sv.progress < BB.LEAGUE.length) unlocked = BB.LEAGUE[sv.progress].name; } } else if (!draw) sv.losses++;
    const grow = BB.growth(sv, m), opened = BB.afterMatch(sv);
    sv.tutorial.bat = true; sv.tutorial.pitch = true; BB.store.save(); G.phase = 'menu';
    UI.showResult({ m, win, draw, rewards: rw, total, unlocked, grow, opened });
  }
  G._test = { wait, until };
})();
