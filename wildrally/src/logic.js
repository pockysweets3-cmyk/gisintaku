// Wild Rally — pure game logic (no DOM, no Three.js).
// Units: meters / seconds. Player side is z > 0, CPU side is z < 0.

export const COURT = {
  HL: 11.885,        // half length (baseline z)
  HW: 4.115,         // singles half width
  DHW: 5.485,        // doubles half width (in play after the serve in doubles)
  SL: 6.40,          // service line distance from net
  NET_C: 0.914,      // net height at center
  NET_P: 1.07,       // net height at posts
  POST_X: 5.03,
};

export const G = 11.5;          // arcade gravity
export const BALL_R = 0.07;
export const DT = 1 / 120;

// Shot types. magnus: extra downward accel (negative = lift). curve: lateral accel magnitude.
export const SHOTS = {
  top:   { speed: 21.5, magnus: 7.0, curve: 0,   e: 0.80, h: 0.96, net: 0.55, err: 0.55, color: 0xff6a3d },
  flat:  { speed: 27.0, magnus: 1.0, curve: 0,   e: 0.66, h: 0.88, net: 0.28, err: 0.75, color: 0xffe14a },
  slice: { speed: 18.0, magnus: -2.6, curve: 3.2, e: 0.42, h: 0.74, net: 0.35, err: 0.50, color: 0x4fb4ff },
  lob:   { speed: 10.5, magnus: 0.5, curve: 0,   e: 0.72, h: 0.86, net: 2.2,  err: 0.60, flight: 1.75, color: 0xc78bff },
  drop:  { speed: 9.5,  magnus: -1.0, curve: 0,  e: 0.32, h: 0.45, net: 0.35, err: 0.45, flight: 0.95, color: 0x46e0c2 },
};

// Fever rackets. kind 'shot' = effect on first bounce (can be countered by a volley); 'boost' = immediate.
export const RACKETS = {
  flame:   { name: 'ほのお',   kind: 'shot',  color: 0xff5a1f },
  ice:     { name: 'こおり',   kind: 'shot',  color: 0x8fe9ff },
  thunder: { name: 'いなずま', kind: 'shot',  color: 0xffe24a },
  twister: { name: 'たつまき', kind: 'shot',  color: 0x7dffb0 },
  mud:     { name: 'どろ',     kind: 'shot',  color: 0x9a6a3a },
  shrink:  { name: 'ちぢみ',   kind: 'boost', color: 0xff7ad9 },
};

// Court surfaces: multipliers on bounce (vertical e, horizontal h)
export const SURFACES = {
  hard:  { name: 'ハード', e: 1.0,  h: 1.0,  color: 0x2f6fbf, out: 0x3c8a5a },
  grass: { name: 'しば',   e: 0.82, h: 1.06, color: 0x4f9e3a, out: 0x3f8a32 },
  clay:  { name: 'クレー', e: 1.12, h: 0.88, color: 0xc8643a, out: 0xb8562f },
};

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const netHeight = (x) => {
  const t = clamp(Math.abs(x) / COURT.POST_X, 0, 1);
  return COURT.NET_C + (COURT.NET_P - COURT.NET_C) * t;
};

// Deterministic PRNG (mulberry32)
export function rng(seed = 1) {
  let a = seed >>> 0;
  const f = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.gauss = () => { let u = 0; for (let i = 0; i < 4; i++) u += f(); return (u - 2) / 0.577; };
  return f;
}

export function newBall() {
  return {
    p: { x: 0, y: 1, z: 0 }, v: { x: 0, y: 0, z: 0 },
    acc: { x: 0, y: -G, z: 0 },
    type: 'flat', e: 0.7, h: 0.86,
    hitter: -1, team: -1, bounces: 0, serve: false, alive: false, held: false,
    wild: null, netted: false, decoys: null,
  };
}

/**
 * Solve launch velocity so the ball (under constant accel) lands at target.
 * from: {x,y,z}; target: {x,z}; opts: {type, speedMul, curveDir (+1/-1), magnusMul}
 * Returns {v, acc, T}.
 */
// Overall pace: every shot flies at this fraction of its listed speed (2026-12-01: slowed to 0.8).
export let PACE = 0.8;
// touch play gets a slower ball (reacting with a thumb on a small screen takes longer)
export function setPace(v) { PACE = v; }
export function solveShot(from, target, opts) {
  const s = SHOTS[opts.type];
  const speed = s.speed * (opts.speedMul || 1) * PACE;
  const magnus = s.magnus * (opts.magnusMul || 1);
  const curve = s.curve * (opts.curveMul || 1) * (opts.curveDir || 0);
  const gEff = G + magnus;
  const dx = target.x - from.x, dz = target.z - from.z;
  const d = Math.hypot(dx, dz) || 0.01;
  let T = s.flight ? s.flight * (opts.flightMul || 1) / PACE : Math.max(0.32, d / speed);
  const margin = s.net * (opts.netMul || 1);
  const crosses = Math.sign(from.z) !== Math.sign(target.z) && from.z !== 0;
  let vy = 0;
  for (let i = 0; i < 40; i++) {
    vy = (0.5 * gEff * T * T - (from.y - BALL_R)) / T;
    if (!crosses) break;
    const vz = dz / T;
    const tn = -from.z / vz;
    const vx0 = (dx - 0.5 * curve * T * T) / T;
    const xn = from.x + vx0 * tn + 0.5 * curve * tn * tn;
    const yn = from.y + vy * tn - 0.5 * gEff * tn * tn;
    if (yn >= netHeight(xn) + BALL_R + margin) break;
    T *= 1.05;
  }
  const vx = (dx - 0.5 * curve * T * T) / T;
  const vz = dz / T;
  return { v: { x: vx, y: vy, z: vz }, acc: { x: curve, y: -gEff, z: 0 }, T };
}

// Advance ball by dt. Returns array of events: {kind:'bounce'|'net', ...}
export function stepBall(b, dt) {
  const ev = [];
  if (!b.alive || b.held) return ev;
  const prevZ = b.p.z;
  const a = b.acc;
  b.p.x += b.v.x * dt + 0.5 * a.x * dt * dt;
  b.p.y += b.v.y * dt + 0.5 * a.y * dt * dt;
  b.p.z += b.v.z * dt + 0.5 * a.z * dt * dt;
  b.v.x += a.x * dt; b.v.y += a.y * dt; b.v.z += a.z * dt;

  // net crossing
  if (!b.netted && Math.sign(prevZ) !== Math.sign(b.p.z) && prevZ !== 0 && Math.abs(b.p.x) < COURT.POST_X + 0.3) {
    if (b.p.y < netHeight(b.p.x) + BALL_R * 0.5) {
      b.netted = true;
      b.p.z = prevZ > 0 ? 0.09 : -0.09;
      b.v.z *= -0.12; b.v.x *= 0.3; b.v.y = Math.min(b.v.y, 0.5);
      b.acc = { x: 0, y: -G, z: 0 };
      ev.push({ kind: 'net', x: b.p.x, y: b.p.y });
    }
  }
  if (b.p.y <= BALL_R && b.v.y < 0) {
    b.p.y = BALL_R;
    const speedIn = -b.v.y;
    b.v.y = speedIn * b.e;
    b.v.x *= b.h; b.v.z *= b.h;
    // spin decays after bounce
    b.acc = { x: b.acc.x * 0.4, y: -(G + (-b.acc.y - G) * 0.35), z: 0 };
    b.e = Math.max(0.3, b.e * 0.85);
    if (b.v.y < 0.6) { b.v.y = 0; b.acc.y = 0; b.p.y = BALL_R; b.v.x *= 0.98; b.v.z *= 0.98; }
    ev.push({ kind: 'bounce', x: b.p.x, z: b.p.z, speed: speedIn });
  }
  return ev;
}

export function inCourtSide(x, z, side, tol = BALL_R, hw = COURT.HW) {
  // side: +1 => player half (z>0), -1 => cpu half. hw: COURT.DHW in doubles (the alleys are in)
  const zz = z * side;
  return Math.abs(x) <= hw + tol && zz >= -tol && zz <= COURT.HL + tol;
}

// Receiver's service box. serverSide: +1 (player serves) / -1. deuce: true if even point count.
export function inServiceBox(x, z, serverSide, deuce, tol = BALL_R) {
  const recv = -serverSide;
  const zz = z * recv;
  if (zz < -tol || zz > COURT.SL + tol) return false;
  // receiver's right-hand side. Player (recv +1) right is +x; CPU (recv -1) right is -x.
  const rightSign = recv > 0 ? 1 : -1;
  const xs = x * rightSign;
  if (Math.abs(x) > COURT.HW + tol) return false;
  return deuce ? xs >= -tol : xs <= tol;
}

// Judge a bounce event. Returns null (play continues) or {winner, reason}.
// b.team: the hitting team, 0 (side +1) or 1 (side -1). winner is a team. ctx.doubles widens the court after the serve.
export function judgeBounce(b, x, z, ctx) {
  const team = b.team >= 0 ? b.team : b.hitter;
  const hitterSide = team === 0 ? 1 : -1;
  const landSide = z >= 0 ? 1 : -1;
  if (b.bounces === 0) {
    if (b.serve) {
      if (inServiceBox(x, z, hitterSide, ctx.deuce)) { b.bounces = 1; return null; }
      return { fault: true, reason: 'fault' };
    }
    if (landSide !== hitterSide && inCourtSide(x, z, -hitterSide, BALL_R, ctx.doubles ? COURT.DHW : COURT.HW)) { b.bounces = 1; return null; }
    return { winner: 1 - team, reason: 'out' };
  }
  b.bounces++;
  return { winner: team, reason: b.serve ? 'ace' : 'winner' };
}

// Simulate a copy of ball forward; returns samples [{t,x,y,z,bounces}] until second bounce or maxT.
export function predict(b, maxT = 3.5, dt = 1 / 60) {
  const c = JSON.parse(JSON.stringify(b));
  c.alive = true; c.held = false;
  const out = [];
  let bounces = 0;
  for (let t = 0; t < maxT; t += dt) {
    const ev = stepBall(c, dt);
    for (const e of ev) if (e.kind === 'bounce') bounces++;
    if (ev.some((e) => e.kind === 'net')) { out.push({ t, x: c.p.x, y: c.p.y, z: c.p.z, bounces, net: true }); break; }
    out.push({ t, x: c.p.x, y: c.p.y, z: c.p.z, bounces });
    if (bounces >= 2) break;
  }
  return out;
}

// ---------- Scoring ----------
export function newScore(gamesToWin = 3) {
  return { pts: [0, 0], games: [0, 0], server: 0, gamesToWin, faults: 0, done: false, winner: -1, pointsPlayed: 0 };
}
export function isDeuceCourt(s) { return (s.pts[0] + s.pts[1]) % 2 === 0; }

// Award a point. Returns an event {type:'point'|'game'|'match', label}
export function awardPoint(s, w) {
  s.pointsPlayed++;
  s.faults = 0;
  s.pts[w]++;
  const [a, b] = s.pts;
  const l = 1 - w;
  if (s.pts[w] >= 4 && s.pts[w] - s.pts[l] >= 2) {
    s.games[w]++;
    s.pts = [0, 0];
    s.server = 1 - s.server;
    if (s.games[w] >= s.gamesToWin) { s.done = true; s.winner = w; return { type: 'match', winner: w }; }
    return { type: 'game', winner: w };
  }
  return { type: 'point', winner: w, label: pointLabel(s) };
}

const NAMES = ['0', '15', '30', '40'];
export function pointLabel(s) {
  const [a, b] = s.pts;
  if (a >= 3 && b >= 3) {
    if (a === b) return 'デュース';
    return a > b ? 'アドバンテージ ' + 'YOU' : 'アドバンテージ ' + 'CPU';
  }
  return `${NAMES[Math.min(a, 3)]} - ${NAMES[Math.min(b, 3)]}`;
}
