'use strict';
// ===== sim: 投球・打撃・打球・守備走塁の計算(描画なし) =====
(function () {
  const { rnd, clamp, lerp, gauss, rr } = BB.u; const C = BB.C;
  const hs = p => p.hand === 'L' ? -1 : 1;
  const DEG = Math.PI / 180;

  // ---- 投球 ----
  BB.makePitch = function (pitcher, type, aim, power, o) {
    o = o || {}; const P = C.PITCHES[type]; const h = hs(pitcher); const tired = o.tired || 0;
    const maxV = pitcher.velo * (1 - 0.07 * tired) + (o.veloBonus || 0);
    const pw = clamp(power, 0, 1);
    let kmh = maxV * P.sp * (0.80 + 0.20 * pw);
    const lv = type === 'ST' ? 3 : (pitcher.pitches[type] || 1), best = BB.bestOf(pitcher) === type;
    if (best && type === 'ST') kmh += 2.5;
    let amt = (0.45 + 0.11 * lv) * (o.breakMul || 1) * (best ? 1.18 : 1);
    let sigma = (0.20 - pitcher.control * 0.0015) * (1 + 0.6 * tired) * (o.ctrlMul || 1) * (best ? 0.85 : 1);
    if (pw > 0.93) sigma *= 0.8;
    let ax = aim.x, ay = aim.y, miss = false;
    if (o.over) { miss = true; ax = lerp(ax, 0, 0.65); ay = lerp(ay, 0.82, 0.65); amt *= 0.55; sigma *= 1.5; kmh *= 0.97; }
    const cross = { x: clamp(ax + gauss() * sigma, -0.95, 0.95), y: clamp(ay + gauss() * sigma * 0.9, -0.05, 1.9) };
    let bx = P.bx * h * amt, by = P.by * amt;
    if (type === 'ST') { bx = 0; by = 0.04 + clamp((kmh - 128) / 30, 0, 1) * 0.09 + (best ? 0.03 : 0); }
    const T = (C.REL_Z - C.PLATE_Z) / (kmh / 3.6) * C.TIME_SCALE;
    const Z = C.ZONE, m = 0.04;
    const inZone = cross.x >= Z.x0 - m && cross.x <= Z.x1 + m && cross.y >= Z.y0 - m && cross.y <= Z.y1 + m;
    return { type, name: P.name, kmh: Math.round(kmh), T, rel: { x: -0.48 * h, y: 1.72 }, cross, b: { x: bx, y: by }, hump: (1 - P.sp) * 1.1, inZone, miss, power: pw, breakMag: Math.hypot(bx, by), aim: { x: aim.x, y: aim.y } };
  };
  BB.pitchPos = function (p, s) {
    return { x: lerp(p.rel.x, p.cross.x - p.b.x, s) + p.b.x * s * s, y: lerp(p.rel.y, p.cross.y - p.b.y, s) + p.b.y * s * s + p.hump * 4 * s * (1 - s), z: lerp(C.REL_Z, C.PLATE_Z, s) };
  };
  BB.zoneOut = function (c) { const Z = C.ZONE; return Math.hypot(Math.max(Z.x0 - c.x, 0, c.x - Z.x1), Math.max(Z.y0 - c.y, 0, c.y - Z.y1)); };

  // ---- 打撃 ----
  BB.cursorRadius = function (batter, strong, mul) { const rx = (0.094 + batter.meet * 0.0009) * (strong ? 0.6 : 1) * (mul || 1); return { rx, ry: rx * 0.64 }; };
  // バント: 振らずにバットを出して当てる。タイミングは要らず、当てる位置で転がり方が決まる
  BB.buntResult = function (batter, pitch, at, o) {
    o = o || {}; const r = BB.cursorRadius(batter, false, o.meetMul), rx = r.rx * 1.3, ry = r.ry * 1.15;
    const dx = at.x - pitch.cross.x, dy = at.y - pitch.cross.y, n = Math.hypot(dx / rx, dy / ry);
    if (n > 1.15) return { kind: 'miss', dt: 0, n, bunt: true };
    const q = clamp(1 - n, 0, 1), under = -dy / ry; // under>0: バットが球の下に入った
    let la = under > 0.55 ? rr(32, 62) : -16 + under * 20 + gauss() * 4, phi = dx / rx * -30 + gauss() * (9 + 9 * (1 - q)) + (o.aim || 0);
    if (n > 0.8 && rnd() < 0.6) phi = (rnd() < 0.5 ? -1 : 1) * rr(50, 80);
    const ev = clamp(24 + (1 - q) * 20 + (pitch.kmh - 130) * 0.06 + gauss() * 2.5, 18, 56);
    return { kind: Math.abs(phi) > 45 ? 'foul' : 'inplay', ev, la: clamp(la, -38, 70), phi, just: false, dt: 0, n, q: 0.25, strong: false, bunt: true };
  };
  // CPU がバントを選ぶ場面: 無死で走者が一塁か二塁にいて、打力の低い打者
  BB.cpuBunts = function (batter, ctx) { const b = ctx.bases || []; if (ctx.outs !== 0 || ctx.strikes >= 2 || !(b[0] || b[1]) || b[2]) return false; const w = (batter.meet + batter.power) / 2; return rnd() < clamp((46 - w) / 40, 0, 0.5); };
  BB.swingResult = function (batter, pitch, sw, o) {
    o = o || {};
    const dt = (sw.t + C.SWING_LEAD) - pitch.T, adt = Math.abs(dt);
    const r = BB.cursorRadius(batter, sw.strong, o.meetMul);
    const dx = sw.x - pitch.cross.x, dy = sw.y - pitch.cross.y;
    const n = Math.hypot(dx / r.rx, dy / r.ry);
    if (adt > 0.17 || n > 1.35) return { kind: 'miss', dt, n };
    const side = batter.bats === 'L' ? -1 : 1;
    const tau = dt / 0.07;
    let phi = tau * 38 * side + gauss() * 7 + dx / r.rx * 6;
    const ql = n <= 1 ? 1 - 0.62 * Math.pow(n, 1.8) : 0.10;
    const qt = 1 - 0.35 * Math.pow(Math.min(1, Math.abs(tau) / 1.5), 2);
    const q = ql * qt;
    let la = 12 + (-dy / r.ry) * 23 + gauss() * 4;
    if (n > 1) { la = dy < 0 ? rr(48, 75) : rr(-35, -12); if (rnd() < 0.7) phi = (rnd() < 0.5 ? -1 : 1) * rr(50, 85); }
    else if (n > 0.55 && rnd() < (n - 0.55) * 1.25) { phi = (rnd() < 0.5 ? -1 : 1) * rr(48, 80); la = rr(20, 60); }
    la = clamp(la, -38, 78);
    const maxEV = (141 + batter.power * 0.40) * (sw.strong ? 1.08 : 1) * (o.powMul || 1);
    const ev = maxEV * (0.58 + 0.42 * q) + (pitch.kmh - 130) * 0.12;
    const just = ql > 0.84 && Math.abs(tau) < 0.5;
    return { kind: Math.abs(phi) > 45 ? 'foul' : 'inplay', ev, la, phi, just, dt, n, q, strong: !!sw.strong };
  };

  // ---- 打球の軌道 ----
  BB.flight = function (ev, laDeg, phiDeg) {
    const la = laDeg * DEG, phi = phiDeg * DEG, fair = Math.abs(phiDeg) <= 45;
    const v = ev / 3.6; let vh = v * Math.cos(la), vy = v * Math.sin(la);
    let d = 0.6, y = 0.9, t = 0; const dt = 1 / 60, k = C.DRAG; const S = [];
    let bounced = false, hr = false, tLand = -1, dLand = 0, maxH = y, rolling = false, wall = false;
    const fence = fair ? BB.fenceDist(phi) : 92;
    while (t < 14) {
      S.push({ t, d, y, b: bounced });
      if (!rolling) {
        const sp = Math.hypot(vh, vy);
        vh -= k * sp * vh * dt; vy -= (C.G + k * sp * vy) * dt; d += vh * dt; y += vy * dt;
        if (y <= 0.04) {
          y = 0.04; if (!bounced) { bounced = true; tLand = t; dLand = d; }
          if (hr) { S.push({ t: t + dt, d, y, b: true }); break; }
          if (Math.abs(vy) < 1.7) { rolling = true; vy = 0; } else { vy = -vy * 0.42; vh *= 0.74; }
        }
      } else { vh -= Math.sign(vh) * 4.6 * dt; if (Math.abs(vh) < 0.3) break; d += vh * dt; }
      if (!hr && d >= fence) { if (!bounced && y > C.FENCE_H && fair) hr = true; else { d = fence; vh = -Math.abs(vh) * 0.3; wall = true; } }
      if (d < 0.3 && vh < 0) { vh = 0; }
      if (y > maxH) maxH = y; t += dt;
    }
    if (tLand < 0) { tLand = t; dLand = d; }
    return { S, hr, tLand, dLand, phi, phiDeg, la: laDeg, ev, maxH, tEnd: S[S.length - 1].t, wall, fair, sx: Math.sin(phi), sz: Math.cos(phi) };
  };
  BB.ballAt = function (fl, t) {
    const S = fl.S; let i = Math.floor(t * 60); if (i < 0) i = 0; if (i >= S.length - 1) { const s = S[S.length - 1]; return { x: fl.sx * s.d, y: s.y, z: fl.sz * s.d }; }
    const a = S[i], b = S[i + 1], f = clamp(t * 60 - i, 0, 1); const d = lerp(a.d, b.d, f);
    return { x: fl.sx * d, y: lerp(a.y, b.y, f), z: fl.sz * d };
  };

  // ---- 守備と走塁 ----
  function throwTime(ax, az, base, arm) {
    const bp = C.BASES[base]; const dist = Math.hypot(ax - bp.x, az - bp.z);
    if (dist < 3.5) return dist / 5.5;
    const v = 26 + arm * 0.16; return dist / v * (dist > 60 ? 1.12 : 1) + (dist > 60 ? 0.3 : 0);
  }
  const isOF = s => s === 'LF' || s === 'CF' || s === 'RF';
  function coverSlot(base, fielderSlot, ballX) {
    let s = base === 0 ? 'C' : base === 1 ? '1B' : base === 3 ? '3B' : (ballX < 0 ? '2B' : 'SS');
    if (s === fielderSlot) s = base === 1 ? '2B' : base === 3 ? 'SS' : base === 2 ? (s === '2B' ? 'SS' : '2B') : 'P';
    return s;
  }
  function areaName(fl) { const a = fl.phiDeg; return a < -38 ? 'レフト線' : a < -27 ? 'レフト' : a < -12 ? '左中間' : a <= 12 ? 'センター' : a <= 27 ? '右中間' : a <= 38 ? 'ライト' : 'ライト線'; }

  // ---- 打球後のプレーを1コマずつ進める。守備の送球先と走者の進塁をあとから選べる ----
  class Live {
    constructor(con, ctx, o) {
      this.o = o || {}; this.ctx = ctx; this.con = con; const fl = this.fl = BB.flight(con.ev, con.la, con.phi);
      this.t = 0; this.done = false; this.dead = false; this.outs0 = ctx.outs; this.outs = 0; this.runs = 0; this.scorers = []; this.ev = []; this.outLog = [];
      this.foul = !fl.fair; this.type = ''; this.runners = []; this.throw = null; this.holder = null; this.tag = null; this.fumble = false; this.caught = false; this.fielded = false;
      this.need = false; this.queue = undefined; this.lastAct = 0; this.nextCpu = 0; this.endAt = 0; this.throws = 0; this.readyAt = 1e9; this.it = null; this.miss = null; this.dive = false;
      const occ = ctx.bases, outs0 = ctx.outs; const sp = pl => 6.2 + pl.speed * 0.028;
      if (fl.hr) {
        this.type = 'hr'; for (let b = 3; b >= 1; b--) if (occ[b - 1]) this.runners.push({ pl: occ[b - 1], from: b, pos: 0, adv: 4 - b, min: 4 - b, spd: 9, t0: 0.4, state: 'run', jog: true, forced: true, lead: 0 });
        this.batter = { pl: ctx.batter, from: 0, pos: 0, adv: 4, min: 4, spd: 9, t0: 0.5, state: 'run', jog: true, forced: true, lead: 0, isBatter: true }; this.runners.push(this.batter);
        this.endAt = fl.tLand + 2.2; return;
      }
      const F = [];
      for (const slot in C.FPOS) { const pl = ctx.defense[slot]; if (!pl) continue; F.push({ slot, x: C.FPOS[slot].x, z: C.FPOS[slot].z, spd: (isOF(slot) ? 6.1 : 5.6) + pl.speed * 0.03, react: (0.42 - pl.field * 0.003) + (slot === 'P' ? 0.3 : 0) + (slot === 'C' ? 0.25 : 0), field: pl.field, arm: pl.arm, busy: 0 }); }
      const findIntercept = (start, airOnly) => {
        for (let i = start; i < fl.S.length; i++) {
          const s = fl.S[i]; if (airOnly && s.b) return null; if (s.y > 2.7) continue;
          const bx = fl.sx * s.d, bz = fl.sz * s.d; let best = null;
          if (s.d > BB.wallDist(Math.atan2(bx, bz)) - 1.5) { if (airOnly) return null; continue; } // 壁の向こう(スタンド)には取りに行かない
          for (const f of F) {
            if (f.slot === 'C' && s.d > 9) continue;
            const avail = Math.max(0, s.t - Math.max(f.react, f.busy)); const slack = (avail < 0.8 ? avail * avail / 1.6 : avail - 0.4) * f.spd + 1.1 - Math.hypot(bx - f.x, bz - f.z);
            if (slack >= 0 && (!best || slack > best.slack)) best = { i, f, slack, x: bx, z: bz, t: s.t, y: s.y, inAir: !s.b };
          }
          if (best) return best;
        }
        return null;
      };
      const lastResort = () => {
        const s = fl.S[fl.S.length - 1], lim = BB.wallDist(Math.atan2(fl.sx, fl.sz)) - 1.5, dd = Math.min(s.d, lim), bx = fl.sx * dd, bz = fl.sz * dd; let best = null;
        for (const f of F) { const t = Math.max(s.t, Math.max(f.react, f.busy) + 0.4 + Math.max(0, Math.hypot(bx - f.x, bz - f.z) - 1.1) / f.spd); if (!best || t < best.t) best = { i: fl.S.length - 1, f, slack: 0, x: bx, z: bz, t, y: s.y, inAir: false }; }
        return best;
      };
      let it, dropped = false, dive = false;
      const asFoul = () => { this.type = 'foul'; this.endAt = 0.7; };
      if (this.foul) {
        const off = Math.abs(fl.phiDeg) - 45; it = off < 22 ? findIntercept(0, true) : null;
        if (it && it.slack < 0.8 && rnd() > 0.5) it = null;
        if (it && fl.S[it.i].d * Math.sin(off * DEG) > 15) it = null;
        if (!it) { asFoul(); return; }
      } else it = findIntercept(0, false) || lastResort();
      if (it.inAir) {
        dive = it.slack <= 1.2; const p = dive ? clamp(0.42 + it.f.field * 0.0045 + it.slack * 0.22, 0.2, 0.97) : 0.99;
        if (rnd() >= p) {
          if (this.foul) { asFoul(); return; }
          dropped = true; this.miss = { slot: it.f.slot, x: it.x, z: it.z, t: it.t };
          it.f.x = it.x; it.f.z = it.z; it.f.busy = it.t + 1.0; it = findIntercept(it.i + 1, false) || lastResort(); dive = false;
        }
      }
      this.it = it; this.dive = dive; this.dropped = dropped; this.caught = it.inAir && !dropped;
      const grounder = this.grounder = fl.tLand < 1.15; const tGo = this.tGo = dropped ? this.miss.t : fl.tLand;
      let tr = this.caught ? 0.95 - it.f.field * 0.0035 : 0.75 - it.f.field * 0.0035 + (isOF(it.f.slot) ? 0.2 : 0);
      if (!this.caught && !isOF(it.f.slot) && rnd() < 0.05 - it.f.field * 0.00045) { this.fumble = true; tr += 1.3; }
      if (dropped && this.miss.slot === it.f.slot) tr += 0.2;
      const tReady = this.tReady = it.t + tr + (con.bunt ? 0.45 : 0); // バントは前に出て拾うぶん、投げるまでが遅い
      // 走者
      const half = !grounder && outs0 < 2 && !this.caught;
      for (let b = 3; b >= 1; b--) {
        const pl = occ[b - 1]; if (!pl) continue; const spd = sp(pl);
        const forced = !this.caught && (b === 1 || (b === 2 && !!occ[0]) || (b === 3 && !!occ[0] && !!occ[1]));
        this.runners.push({ pl, from: b, pos: 2.5, lead: 2.5, adv: forced ? 1 : 0, min: forced ? 1 : 0, spd, t0: con.bunt ? 0.1 : 0.42, state: this.caught ? 'hold' : 'run', forced, cap: half ? 0.42 * C.BASE : null, te: half ? Math.max(0.42, tGo - (0.42 * C.BASE - 2.5) / spd) : (con.bunt ? 0.1 : 0.42) });
      }
      const B = this.batter = { pl: ctx.batter, from: 0, pos: 0, lead: 0, adv: 1, min: 1, spd: sp(ctx.batter), t0: (ctx.batter.bats === 'L' ? 0.2 : 0.28) + 0.3, state: 'run', forced: !this.caught, isBatter: true }; B.te = B.t0; this.runners.push(B);
      // 走者の既定の判断(自分の走者はあとから「走る」「止まる」で変えられる)
      const est = (r, k) => r.te + (k * C.BASE - (r.cap != null ? 0.42 * C.BASE : r.lead)) / r.spd + (k - 1) * 0.12;
      if (!this.caught) {
        let ahead = 99;
        for (const r of this.runners) {
          let adv = r.min;
          for (let k = adv + 1; r.from + k <= 4; k++) { const base = r.from + k; if (base < 4 && base >= ahead) break; const arrive = tReady + throwTime(it.x, it.z, base % 4, it.f.arm) + 0.15; if (est(r, k) + 0.5 + gauss() * 0.2 < arrive) adv = k; else break; }
          r.adv = adv; ahead = r.from + adv >= 4 ? 99 : r.from + adv;
        }
      } else if (outs0 + 1 < 3) {
        const tc = it.t; let free3 = !occ[2];
        const r3 = this.runners.find(r => r.from === 3), r2 = this.runners.find(r => r.from === 2);
        if (r3) { const e = tc + 0.25 + C.BASE / r3.spd, arrive = tReady + throwTime(it.x, it.z, 0, it.f.arm) + 0.15; if (e + 0.1 + gauss() * 0.25 < arrive) { r3.adv = 1; r3.state = 'run'; r3.t0 = tc + 0.25; free3 = true; } }
        if (r2 && free3) { const e = tc + 0.25 + C.BASE / r2.spd, arrive = tReady + throwTime(it.x, it.z, 3, it.f.arm) + 0.15; if (e + 0.45 < arrive) { r2.adv = 1; r2.state = 'run'; r2.t0 = tc + 0.25; } }
      }
    }
    moving(r) { return r.state === 'run' && r.adv > 0 && r.pos < r.adv * C.BASE - 1e-6; }
    eta(r) { return Math.max(this.t, r.t0) + Math.max(0, r.adv * C.BASE - r.pos) / r.spd; }
    addOut(r, force, base, fly) {
      r.state = 'out'; r.outT = this.t; this.outs++; this.outLog.push({ r, force, base, fly, t: this.t }); this.lastAct = this.t;
      if (!fly) this.ev.push({ k: 'out', base, r });
      if (this.outs0 + this.outs >= 3) { this.dead = true; this.endAt = this.t + 0.5; this.need = false; }
    }
    startThrow(base) {
      const h = this.holder; const tt = throwTime(h.x, h.z, base, h.arm);
      this.throw = { fx: h.x, fz: h.z, base, t0: this.t, t1: this.t + tt, slot: h.slot }; this.holder = null; this.need = false; this.queue = undefined; this.throws++; this.lastAct = this.t; this.ev.push({ k: 'throw', base, slot: h.slot });
    }
    canThrow() { return !this.dead && !this.done && this.holder && !this.throw && !this.tag && this.t >= this.readyAt; }
    // 守備側の操作: base 0=本塁 1〜3=各塁。null は投げない
    chooseThrow(base) {
      if (this.dead || this.done || !this.it) return;
      if (this.fielded && !this.runners.some(r => this.moving(r))) { this.need = false; return; } // 走っている走者がいなければ投げない
      if (base != null && this.holder && Math.hypot(this.holder.x - C.BASES[base].x, this.holder.z - C.BASES[base].z) < 1) return;
      if (this.canThrow()) { if (base == null) { this.need = false; this.readyAt = 1e9; } else this.startThrow(base); } else this.queue = base;
    }
    decide() {
      const t = this.t, h = this.holder;
      if (this.o.userField) { if (this.queue !== undefined) { const q = this.queue; this.queue = undefined; if (q == null) { this.need = false; this.readyAt = 1e9; } else this.startThrow(q); } else this.need = true; return; }
      if (t < this.nextCpu) return; this.nextCpu = t + 0.2;
      const cands = [], outsNow = this.outs0 + this.outs;
      for (const r of this.runners) {
        if (!this.moving(r)) continue; const k = Math.min(r.adv, Math.floor(r.pos / C.BASE + 1e-6) + 1), base = (r.from + k) % 4, force = r.forced && k === 1;
        const slack = Math.max(t, r.t0) + Math.max(0, k * C.BASE - r.pos) / r.spd - (t + throwTime(h.x, h.z, base, h.arm) + (force ? 0 : 0.15)); if (slack > 0) { cands.push({ r, base, slack }); continue; }
        if (k < r.adv) { const b2 = (r.from + r.adv) % 4, s2 = this.eta(r) - (t + throwTime(h.x, h.z, b2, h.arm) + 0.15); if (s2 > 0) cands.push({ r, base: b2, slack: s2 }); }
      }
      if (cands.length) { const c = outsNow === 2 ? cands.reduce((a, b) => b.slack > a.slack ? b : a) : cands[0]; this.startThrow(c.base); return; }
      if (!this.throws && isOF(this.it.f.slot) && !this.caught) { const B = this.batter; this.startThrow(Math.min(3, B.from + B.adv + 1) % 4 || 2); }
    }
    // 攻撃側の操作: go=true で全員もう1つ先へ、false で次の塁に止まる
    setRun(go) {
      if (this.dead || this.done || this.type) return false; let ch = false, ahead = 99; const t = this.t;
      for (const r of this.runners) {
        if (r.state === 'out' || r.state === 'home') continue;
        if (r.isBatter && this.caught) { continue; }
        if (go) { const nb = r.from + r.adv + 1; if (nb <= 4 && (nb === 4 || nb < ahead)) { r.adv++; if (r.state === 'hold') { r.state = 'run'; r.t0 = Math.max(r.t0, t + 0.2); } r.cap = null; ch = true; } }
        else { let a; if (r.pos < 0.45 * C.BASE && r.min === 0) { a = 0; if (r.adv > 0) r.pos = Math.min(r.pos, r.lead); } else a = Math.max(r.min, Math.ceil(r.pos / C.BASE - 1e-6)); if (a < r.adv) { r.adv = a; ch = true; } }
        ahead = r.from + r.adv >= 4 ? 99 : r.from + r.adv;
      }
      if (ch) this.lastAct = t; return ch;
    }
    step(dt) {
      if (this.done) return; const t = this.t += dt, it = this.it;
      if (this.type === 'foul') { if (t >= this.endAt) this.done = true; return; }
      for (const r of this.runners) {
        if (r.state !== 'run' || t < r.t0) continue;
        let lim = r.adv * C.BASE; if (r.cap != null && t < this.tGo) lim = Math.min(lim, r.cap);
        const p0 = r.pos; if (r.pos < lim) r.pos = Math.min(lim, r.pos + r.spd * dt);
        if (this.passive) continue; // 通信対戦で部屋に入った側: 位置だけ進め、判定は進行役から届いた状態に従う
        const hb = this.holder && !this.dead ? this.holder.base : null;
        if (hb != null && r.pos > p0) { const k = Math.floor(r.pos / C.BASE + 1e-6); if (k >= 1 && p0 < k * C.BASE - 1e-6 && (r.from + k) % 4 === hb && r.from + k <= 4) { r.pos = k * C.BASE; if (this.tag && this.tag.r === r) this.tag = null; this.addOut(r, r.forced && k === 1, hb); continue; } }
        if (r.adv > 0 && r.pos >= r.adv * C.BASE - 1e-6) {
          r.arrT = t; this.lastAct = t;
          if (r.from + r.adv >= 4) { r.state = 'home'; if (!this.dead) { this.runs++; this.scorers.push(r.pl); this.ev.push({ k: 'score', r }); } }
          else { r.state = 'hold'; this.ev.push({ k: 'arrive', r, base: r.from + r.adv }); }
        }
      }
      if (this.type === 'hr') { if (t >= this.endAt) this.done = true; return; }
      if (this.passive) return;
      if (!this.fielded && t >= it.t) {
        this.fielded = true; this.lastAct = t; this.holder = { slot: it.f.slot, x: it.x, z: it.z, arm: it.f.arm }; this.readyAt = this.tReady;
        if (this.caught) {
          this.ev.push({ k: 'catch' }); const B = this.batter; B.silent = true; this.addOut(B, false, -1, true);
          for (const r of this.runners) if (!r.isBatter && r.state !== 'out' && r.state !== 'home' && r.pos < C.BASE) { r.pos = 0; if (r.t0 <= it.t && r.adv > 0) { r.adv = 0; r.state = 'hold'; } }
        } else this.ev.push({ k: 'field' });
      }
      if (this.tag && t >= this.tag.at) { const g = this.tag; this.tag = null; this.lastAct = t; if (g.r.state === 'run') this.addOut(g.r, false, g.base); else this.ev.push({ k: 'safe', base: g.base }); }
      if (this.throw && t >= this.throw.t1) {
        const b = this.throw.base; this.throw = null; this.lastAct = t; const cs = coverSlot(b, it.f.slot, it.x);
        this.holder = { slot: cs, x: C.BASES[b].x, z: C.BASES[b].z, arm: (this.ctx.defense[cs] || { arm: 50 }).arm, base: b }; this.ev.push({ k: 'recv', base: b, slot: cs });
        let r = null; for (const q of this.runners) if (this.moving(q) && (q.from + q.adv) % 4 === b && (!r || q.adv * C.BASE - q.pos < r.adv * C.BASE - r.pos)) r = q;
        if (r && !this.dead) { if (r.forced && r.adv === 1) this.addOut(r, true, b); else this.tag = { r, at: t + 0.15, base: b }; }
        else if (this.runners.some(q => q.arrT != null && t - q.arrT < 1.2 && (q.from + q.adv) % 4 === b)) this.ev.push({ k: 'safe', base: b });
        this.readyAt = t + (this.o.userField ? 0.45 : 0.6 + Math.abs(gauss()) * 0.4);
      }
      if (this.dead) { if (t >= this.endAt) this.done = true; return; }
      if (this.holder && !this.throw && !this.tag && t >= this.readyAt) this.decide();
      if (this.fielded && !this.throw && !this.tag && t > this.tReady + 0.05) {
        const mv = this.runners.some(r => this.moving(r));
        if ((!mv && t - this.lastAct > (this.o.userRun ? 1.3 : 0.7)) || t > 40) this.done = true;
      }
    }
    // 通信対戦: 進行役(部屋を作った側)の状態を相手へ送り、相手はそれに合わせる
    snap() {
      const ri = r => this.runners.indexOf(r);
      return { t: this.t, o: this.outs, r: this.runs, d: this.dead, e: this.endAt, f: this.fielded, n: this.need, ra: this.readyAt > 1e8 ? -1 : this.readyAt, la: this.lastAct, th: this.throws, h: this.holder, tw: this.throw,
        tg: this.tag ? { i: ri(this.tag.r), at: this.tag.at, base: this.tag.base } : null, sc: this.scorers.map(p => this.runners.findIndex(r => r.pl === p)),
        ol: this.outLog.map(x => ({ i: ri(x.r), force: !!x.force, base: x.base, fly: !!x.fly, t: x.t })), R: this.runners.map(r => [r.pos, r.adv, r.state, r.t0, r.arrT == null ? -1 : r.arrT, r.cap == null ? -1 : r.cap]) };
    }
    apply(s) {
      const fin = v => typeof v === 'number' && isFinite(v), n = this.runners.length, okI = i => Number.isInteger(i) && i >= 0 && i < n, okB = b => Number.isInteger(b) && b >= -1 && b <= 3;
      if (!s || !fin(s.t) || !Array.isArray(s.R) || s.R.length !== n || this.type) return;
      const pos = o => o && fin(o.x) && fin(o.z);
      s.R.forEach((a, i) => { const r = this.runners[i]; if (!Array.isArray(a) || !fin(a[0]) || !Number.isInteger(a[1]) || !['run', 'hold', 'out', 'home'].includes(a[2])) return;
        if (r.state !== a[2]) { if (a[2] === 'hold' && r.state === 'run' && a[1] > 0) this.ev.push({ k: 'arrive', r, base: r.from + a[1] }); if (a[2] === 'out' && !(r.isBatter && this.caught)) { const lo = (s.ol || []).find(x => x.i === i); this.ev.push({ k: 'out', base: lo && okB(lo.base) && lo.base >= 0 ? lo.base : (r.from + Math.max(1, a[1])) % 4, r }); } else if (a[2] === 'home') this.ev.push({ k: 'score', r }); }
        r.pos = Math.max(0, Math.min(4 * C.BASE, a[0])); r.adv = Math.max(0, Math.min(4, a[1])); r.state = a[2]; if (fin(a[3])) r.t0 = a[3]; r.arrT = fin(a[4]) && a[4] >= 0 ? a[4] : (a[2] === 'home' ? s.t : null); r.cap = fin(a[5]) && a[5] >= 0 ? a[5] : null; if (a[2] === 'out' && r.isBatter && this.caught) r.silent = true; });
      if (!this.fielded && s.f) { this.ev.push({ k: this.caught ? 'catch' : 'field' }); }
      const hadThrow = this.throw;
      this.t = s.t; this.outs = s.o | 0; this.runs = s.r | 0; this.dead = !!s.d; this.endAt = fin(s.e) ? s.e : 0; this.fielded = !!s.f; this.need = !!s.n; this.readyAt = fin(s.ra) && s.ra >= 0 ? s.ra : 1e9; this.lastAct = fin(s.la) ? s.la : s.t; this.throws = s.th | 0;
      this.holder = s.h && pos(s.h) && C.FPOS[s.h.slot] ? { slot: s.h.slot, x: s.h.x, z: s.h.z, arm: fin(s.h.arm) ? s.h.arm : 50, base: okB(s.h.base) && s.h.base >= 0 ? s.h.base : undefined } : null;
      if (hadThrow && !(s.tw && s.tw.t0 === hadThrow.t0) && this.holder && this.holder.base === hadThrow.base) this.ev.push({ k: 'recv', base: hadThrow.base, slot: this.holder.slot });
      this.throw = s.tw && fin(s.tw.fx) && fin(s.tw.fz) && okB(s.tw.base) && s.tw.base >= 0 && fin(s.tw.t0) && fin(s.tw.t1) ? { fx: s.tw.fx, fz: s.tw.fz, base: s.tw.base, t0: s.tw.t0, t1: s.tw.t1, slot: C.FPOS[s.tw.slot] ? s.tw.slot : 'P' } : null;
      if (this.throw && (!hadThrow || hadThrow.t0 !== this.throw.t0)) this.ev.push({ k: 'throw', base: this.throw.base, slot: this.throw.slot });
      this.tag = s.tg && okI(s.tg.i) && fin(s.tg.at) && okB(s.tg.base) ? { r: this.runners[s.tg.i], at: s.tg.at, base: Math.max(0, s.tg.base) } : null;
      this.scorers = (s.sc || []).filter(okI).map(i => this.runners[i].pl);
      this.outLog = (s.ol || []).filter(x => x && okI(x.i) && okB(x.base)).map(x => ({ r: this.runners[x.i], force: !!x.force, base: x.base, fly: !!x.fly, t: fin(x.t) ? x.t : s.t }));
      this.done = false;
    }
    result() {
      const fl = this.fl, res = { fl, foul: this.foul, type: this.type, desc: '', outs: this.outs, runs: this.runs, scorers: this.scorers.slice(), hit: 0, error: false, bases: [null, null, null], batterOut: false };
      if (this.type === 'foul') { res.desc = 'ファウル'; res.bases = this.ctx.bases.slice(); return res; }
      // ホームランは、塁上の走者と打者の全員が得点(演出が終わるまでに本塁へ着いたかどうかは関係ない)
      if (this.type === 'hr') { res.hit = 4; res.runs = this.runners.length; res.scorers = this.runners.map(r => r.pl); res.desc = areaName(fl) + 'へのホームラン'; return res; }
      const third = this.dead ? this.outLog[this.outLog.length - 1] : null;
      if (third && (third.force || third.fly || (third.r.isBatter && third.base === 1))) { if (res.runs > 0) res.voided = true; res.runs = 0; res.scorers = []; }
      for (const r of this.runners) { if (r.state === 'out' || r.state === 'home') continue; const b = r.from + Math.floor((r.pos + 0.01) / C.BASE); if (b >= 1 && b <= 3) res.bases[b - 1] = r.pl; }
      const B = this.batter, it = this.it, pn = C.POS_NAME[it.f.slot], inf = !isOF(it.f.slot), nOut = this.outs;
      if (this.caught) {
        res.batterOut = true; res.type = 'flyout'; res.dive = this.dive;
        res.desc = pn + (this.foul ? 'ファウルフライ' : this.con.la < 11 ? 'ライナー' : 'フライ') + (this.dive ? '(好捕)' : '') + (nOut >= 2 ? ' 走者もアウト' : ''); if (res.runs > 0) res.sacFly = true;
      } else if (B.state === 'out') {
        const lo = this.outLog.find(o => o.r === B); res.batterOut = true;
        if (lo.base === 1 && lo.force) { res.type = nOut >= 2 ? 'dp' : 'groundout'; res.desc = pn + 'ゴロ' + (nOut >= 2 ? ' ダブルプレー' : ''); }
        else { res.type = 'hit'; res.hit = Math.max(1, Math.floor((B.pos + 0.01) / C.BASE)); res.desc = areaName(fl) + 'へのヒット ' + ['本塁', '', '二塁', '三塁'][lo.base] + 'でタッチアウト'; }
      } else if (this.outLog.some(o => o.force)) { res.type = 'fc'; res.desc = pn + 'ゴロ 走者アウト'; }
      else if (this.fumble) { res.type = 'error'; res.error = true; res.desc = pn + 'のエラー'; }
      else {
        const n = B.state === 'home' ? 4 : Math.floor((B.pos + 0.01) / C.BASE); res.type = 'hit'; res.hit = Math.max(1, Math.min(4, n));
        res.desc = n >= 4 ? 'ランニングホームラン' : inf ? '内野安打' : n <= 1 ? areaName(fl).replace('線', '') + '前ヒット' : areaName(fl) + (n === 2 ? 'へのツーベース' : 'へのスリーベース');
        if (nOut > 0) res.desc += ' 走者アウト';
      }
      if (this.con.bunt && res.type === 'groundout' && res.batterOut && res.outs === 1 && res.bases.some((p, i) => p && this.ctx.bases[i] !== p)) { res.sacBunt = true; res.desc = '送りバント成功'; }
      return res;
    }
  }
  BB.Live = Live; BB.coverSlot = coverSlot;
  BB.resolvePlay = function (con, ctx) { const L = new Live(con, ctx); let n = 0; while (!L.done && n++ < 3000) L.step(1 / 30); return L.result(); };

  // ---- CPU 打者 ----
  BB.cpuSwing = function (batter, pitch, ctx) {
    const skill = clamp(1.12 - (ctx.str || 50) * 0.003, 0.8, 1.1);
    const dOut = BB.zoneOut(pitch.cross);
    let swing;
    if (pitch.inZone) {
      let pTake = ctx.strikes === 0 ? 0.30 : ctx.strikes === 1 ? 0.16 : 0.03;
      const Z = C.ZONE, edge = Math.min(pitch.cross.x - Z.x0, Z.x1 - pitch.cross.x, pitch.cross.y - Z.y0, Z.y1 - pitch.cross.y);
      if (edge < 0.07) pTake += 0.14; if (ctx.balls === 3 && ctx.strikes < 2) pTake += 0.3;
      pTake += pitch.breakMag * 0.12;
      swing = rnd() > pTake;
    } else {
      let pChase = 0.34 * Math.exp(-dOut / 0.11) * (1 + pitch.breakMag * 1.3) * (1.05 - batter.meet * 0.005) * skill;
      if (ctx.strikes === 2) pChase *= 1.4; if (ctx.balls === 3) pChase *= 0.6;
      swing = rnd() < clamp(pChase, 0, 0.85);
    }
    if (!swing) return { swing: false };
    const exp = ctx.prevKmh || pitch.kmh; const dv = pitch.kmh - exp;
    let st = (0.060 - batter.meet * 0.00025) * skill * (1 + Math.max(0, pitch.kmh - 138) / 110);
    const bias = -dv / 25 * 0.034 * (1.15 - batter.meet * 0.004) * skill;
    const dt = bias + gauss() * st;
    const sl = (0.050 + pitch.breakMag * 0.16 + Math.max(0, pitch.kmh - 125) * 0.0007 - batter.meet * 0.0001) * skill * (1 + dOut * 3.5);
    const strong = ctx.strikes < 2 && rnd() < 0.12 + batter.power * 0.004;
    return { swing: true, t: pitch.T + dt - C.SWING_LEAD, x: pitch.cross.x + gauss() * sl, y: pitch.cross.y + gauss() * sl * 1.1 + pitch.b.y * -0.12, strong };
  };

  // ---- CPU 投手 ----
  BB.cpuPitch = function (pitcher, ctx) {
    const keys = Object.keys(pitcher.pitches); const w = [{ k: 'ST', w: 4.2 + (ctx.balls - ctx.strikes) * 0.9 }];
    keys.forEach(k => w.push({ k, w: 0.8 + pitcher.pitches[k] * 0.45 + (ctx.strikes === 2 ? 0.8 : 0) })); const bk = BB.bestOf(pitcher); w.forEach(e => { if (e.k === bk) e.w += 0.9; });
    let tot = w.reduce((a, b) => a + Math.max(0.2, b.w), 0), x = rnd() * tot, type = 'ST';
    for (const e of w) { x -= Math.max(0.2, e.w); if (x <= 0) { type = e.k; break; } }
    const Z = C.ZONE, P = C.PITCHES[type], h = hs(pitcher);
    let ax, ay;
    const ahead = ctx.strikes - ctx.balls; // >0 投手有利
    const edge = clamp(0.55 + ahead * 0.12 + pitcher.control * 0.003, 0.3, 0.98);
    ax = (rnd() < 0.5 ? -1 : 1) * rr(0.02, Z.x1 * edge); ay = lerp((Z.y0 + Z.y1) / 2, rnd() < 0.5 ? Z.y0 : Z.y1, rr(0.1, edge));
    if (type !== 'ST') { ax = clamp(ax + Math.sign(P.bx * h) * 0.1, -0.4, 0.4); if (P.by < -0.2) ay = lerp(Z.y0, Z.y0 + 0.25, rnd()); }
    if (ctx.strikes === 2 && ctx.balls < 3 && rnd() < 0.42) { // 誘い球
      if (type === 'ST') ay = Z.y1 + rr(0.03, 0.14); else { ax += Math.sign(P.bx * h || 0) * rr(0.08, 0.2); ay += P.by < -0.2 ? -rr(0.1, 0.24) : 0; }
    }
    if (ctx.balls < 3 && rnd() < 0.44 + ahead * 0.06) { if (rnd() < 0.55) ax = Math.sign(ax || 1) * (Z.x1 + rr(0.04, 0.16)); else ay = rnd() < 0.6 ? Z.y0 - rr(0.04, 0.16) : Z.y1 + rr(0.04, 0.14); }
    if (ctx.balls === 3) { ax *= 0.6; ay = lerp(ay, 0.8, 0.5); }
    const over = rnd() < 0.045 - pitcher.control * 0.0003;
    const power = clamp(0.9 + gauss() * 0.06 + (type !== 'ST' ? 0 : 0.03), 0.6, 1);
    return { type, aim: { x: clamp(ax, C.AIM.x0, C.AIM.x1), y: clamp(ay, C.AIM.y0, C.AIM.y1) }, power, over };
  };
})();
