// 超撃フットボール 3D — match simulation, input, HUD and OpenGame hooks.
// Ported from the 2D-canvas prototype; the world is now drawn by world3d.js.
import { createWorld } from './world3d.js';
import { createTouch } from './touch.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createFeel } from './feel.js';
import { createHints } from './hints.js';
import { createNet, cleanCode } from './net.js';
import { createGovernor } from './perf.js';

// ---------- tuning block ----------
export const config = {
  matchSeconds: 300,      // real seconds for 90 match minutes
  magnetR: 2.4,           // a free ball this close (m) curls into a player's feet
  magnetPull: 7,          // how hard it curls (per second)
  cameraDistance: 52,     // broadcast camera distance from the ball (m)
  cameraHeight: 27,       // broadcast camera height (m)
  cameraFov: 27,          // degrees
  shakeScale: 1.4,        // camera shake multiplier
  techCostScale: 1,       // multiplies every technique cost
  clashMashPush: 7,       // meter push per mash during a clash
  crowdVolume: 0.05,
  flashes: true,           // full-screen flashes on big moments (accessibility toggle)
  passGaugeSec: 0.9,       // s to fill the pass power gauge (hold pass / lofted / through)
  firstTimeWindow: 0.35,   // s: pass/shoot pressed before the ball arrives fires on touch (input buffer)
  passPower: 1.3,          // multiplies pass ball speed (and how far a free-space pass goes)
  shotPower: 1.3,          // multiplies shot ball speed (keeper save odds are scaled back so saves stay as common)
  simHz: 60,               // fixed simulation step
};

const gl = document.getElementById('game');
const hud = document.getElementById('hud');
const ctx = hud.getContext('2d');
const startBtn = document.getElementById('start');
const touch = createTouch(document.getElementById('touch'));
let pendingShot = null;
let side = 0;                       // which team's control slots are loaded into ctrl/act/charge/... right now
const HS = [{}, {}];                 // saved control slots per team (online: team 1 is the guest)
const inputs = [null, null];
let W = 0, H = 0, DPR = 1;

// ---------- constants ----------
const FL = 100, FW = 64, MID = FW / 2, GH = 3.6, GZ = 2.44;
const MATCH = config.matchSeconds;
const TECH = {
  meteor: { name: '流星ドライブ', kind: 'shot', style: 'straight', pow: 1.0, cost: 55, col: '#7fd3ff' },
  cannon: { name: '紅蓮キャノン', kind: 'shot', style: 'straight', pow: 1.25, cost: 70, col: '#ff6a3d' },
  boomer: { name: '螺旋ブーメラン', kind: 'shot', style: 'curve', pow: 0.95, cost: 50, col: '#c39bff' },
  thunder: { name: '落雷ダイブ', kind: 'shot', style: 'drop', pow: 1.1, cost: 60, col: '#ffe14d' },
  gale: { name: '疾風カーブ', kind: 'shot', style: 'curve', pow: 1.05, cost: 55, col: '#6dffa1' },
  frost: { name: '氷牙スナイプ', kind: 'shot', style: 'straight', pow: 1.0, cost: 50, col: '#a8f4ff' },
  ghost: { name: '残像ステップ', kind: 'drib', style: 'phantom', cost: 40, col: '#c9a6ff', dur: 2.4 },
  shadow: { name: '影縫いターン', kind: 'drib', style: 'phantom', cost: 30, col: '#8f7bff', dur: 1.5 },
  bolt: { name: '迅雷ダッシュ', kind: 'drib', style: 'dash', cost: 35, col: '#ffe14d' },
  sky: { name: '天翔ジャンプ', kind: 'drib', style: 'jump', cost: 40, col: '#9cc4ff' },
  gust: { name: '烈風プレス', kind: 'block', style: 'wave', cost: 40, col: '#9ff3c8', r: 5.5 },
  quake: { name: '重力フィールド', kind: 'block', style: 'wave', cost: 50, col: '#b48cff', r: 7.5 },
  scrum: { name: '鉄壁スクラム', kind: 'block', style: 'wall', cost: 40, col: '#ffd23d' },
  viper: { name: '地這いスライド', kind: 'block', style: 'lunge', cost: 35, col: '#ff9d5c' },
  rainbow: { name: '虹色スルー', kind: 'pass', style: 'ground', cost: 30, col: '#ff8ad8' },
  hawk: { name: '鷹の目フィード', kind: 'pass', style: 'air', cost: 35, col: '#ffd27f' },
  dome: { name: '天蓋キャッチ', kind: 'keep', pow: 1.0, cost: 40, col: '#7fd3ff' },
  cliff: { name: '断崖セーブ', kind: 'keep', pow: 1.12, cost: 50, col: '#ffb03d' },
  whirl: { name: '渦潮ブロック', kind: 'keep', pow: 0.9, cost: 35, col: '#5ce1e6' },
  obsid: { name: '黒曜ウォール', kind: 'keep', pow: 1.25, cost: 65, col: '#b0b0c8' },
};
for (const k in TECH) TECH[k].cost = Math.round(TECH[k].cost * config.techCostScale);
const ROLE_KINDS = { FW: ['shot', 'shot', 'drib'], MF: ['shot', 'drib', 'pass'], DF: ['block', 'block', 'pass'], GK: ['keep', 'keep', 'keep'] };
function assignTechs() {
  for (let t = 0; t < 2; t++) {
    const used = {};
    for (const p of players.filter(q => q.team === t)) {
      p.techs = [];
      for (const k of ROLE_KINDS[p.role]) {
        const pool = Object.keys(TECH).filter(id => TECH[id].kind === k && !p.techs.includes(id));
        pool.sort((a, b) => (used[a] || 0) - (used[b] || 0) + rnd(-0.5, 0.5));
        const id = pool[0]; p.techs.push(id); used[id] = (used[id] || 0) + 1;
      }
    }
  }
}
const untouchable = o => o.phantom > 0 || o.jumpT > 0 || (o.role === 'GK' && ball && ball.owner === o);   // nobody tackles a keeper holding the ball
const TEAM = [
  { col: '#3d8bff', lite: '#9cc4ff', dark: '#173f8a', gk: '#ffd23d', dir: 1 },
  { col: '#ff4a4a', lite: '#ffaaaa', dark: '#8a1717', gk: '#3dffb0', dir: -1 }];
// 7-a-side 2-2-2
const FORM = [['GK', 3, 32], ['DF', 20, 20], ['DF', 20, 44], ['MF', 33, 12], ['MF', 33, 52], ['FW', 44, 25], ['FW', 44, 39]];
const POS = ['GK', 'CB', 'CB', 'LMF', 'RMF', 'CF', 'CF'];
const TEAMNAME = [{ short: 'AOB', name: '青葉FC' }, { short: 'AKN', name: '茜ユナイテッド' }];
const PNAMES = [['ミナセ', 'アサギ', 'ヒムロ', 'カザマ', 'イチノセ', 'ソラ', 'レン'], ['ベルガー', 'ヴァンス', 'クラウゼ', 'フォルナ', 'ルッソ', 'バルガス', 'ノヴァク']];
const NUMS = [1, 4, 5, 7, 8, 9, 10];
// Spellcast3D head models (assets/models/<name>.glb), same order as PNAMES
const HEAD_MODELS = [['A1_Minase', 'A4_Asagi', 'A5_Himuro', 'A7_Kazama', 'A8_Ichinose', 'A9_Sora', 'A10_Ren'], ['B1_Berger', 'B4_Vance', 'B5_Krause', 'B7_Forna', 'B8_Russo', 'B9_Vargas', 'B10_Novak']];
// One look per player: build, skin, hair, accessories, boots. Same order as PNAMES.
const LOOKS = [[
  { height: 1.08, build: 1.05, skin: '#e8b896', hair: 'swept', hairCol: '#1b1410', acc: ['headband'], accCol: '#ffffff', boots: '#111111', eyes: 'droop' },           // ミナセ GK
  { height: 1.14, build: 1.24, shoulders: 1.15, skin: '#b5794e', hair: 'buzz', hairCol: '#1a120c', acc: ['captain'], boots: '#f4f6fa', brow: 1.6, eyes: 'sharp' },         // アサギ CB captain
  { height: 1.05, build: 1.02, skin: '#f3d3bb', hair: 'long', hairCol: '#cfd8e8', acc: ['headband', 'longsleeve'], accCol: '#7fd3ff', boots: '#5ab9fc', eyeCol: '#2b7fc0', browTilt: 0.05, eyes: 'sleepy' }, // ヒムロ CB ice
  { height: 0.9, build: 0.88, skin: '#f2cba8', hair: 'spiky', hairCol: '#2b6be0', acc: ['wrist'], accCol: '#ffffff', boots: '#ffd23d', head: 1.06, browTilt: -0.15, eyeCol: '#1d3f8a', eyes: 'round' },     // カザマ LMF
  { height: 0.97, build: 0.94, skin: '#dca37b', hair: 'ponytail', hairCol: '#d2691e', acc: ['goggles'], accCol: '#6dffa1', boots: '#3dffb0', eyes: 'dot' },            // イチノセ RMF
  { height: 1.0, build: 0.98, skin: '#f0c49e', hair: 'swept', hairCol: '#e8c84f', acc: ['bandana'], accCol: '#f4f6fa', boots: '#ff8ad8', eyes: 'dot' },                // ソラ CF
  { height: 0.98, build: 1.0, skin: '#e9b48f', hair: 'spiky', hairCol: '#c0262d', acc: ['headband', 'wrist'], accCol: '#ffb03d', boots: '#ff6a3d', head: 1.05, browTilt: 0.4, eyeCol: '#8a1a10', eyes: 'round' }, // レン CF ace
], [
  { height: 1.16, build: 1.26, shoulders: 1.15, skin: '#f3d0b5', hair: 'bald', hairCol: '#8a5a32', acc: ['beard'], accCol: '#f4f6fa', boots: '#111111', eyes: 'dot' },   // ベルガー GK
  { height: 1.1, build: 1.14, skin: '#6e4228', hair: 'afro', hairCol: '#120d09', acc: ['captain'], boots: '#ffd23d', eyes: 'sharp' },                                   // ヴァンス captain
  { height: 1.07, build: 1.06, skin: '#f3d0b5', hair: 'mohawk', hairCol: '#e8c84f', acc: ['wrist'], accCol: '#111111', boots: '#111111', brow: 1.5, eyes: 'sharp' },    // クラウゼ
  { height: 0.9, build: 0.88, skin: '#d29870', hair: 'long', hairCol: '#7a3aa8', acc: ['headband'], accCol: '#ffd23d', boots: '#f4f6fa', eyes: 'droop' },             // フォルナ
  { height: 1.0, build: 1.03, skin: '#e3ad85', hair: 'curly', hairCol: '#3b2a1a', acc: ['beard'], boots: '#3dffb0', eyes: 'sleepy' },                                   // ルッソ
  { height: 1.03, build: 1.08, skin: '#a86c45', hair: 'buzz', hairCol: '#2e8a4a', acc: ['longsleeve', 'wrist'], accCol: '#ffffff', boots: '#ff5a3d', eyes: 'dot' }, // バルガス
  { height: 1.01, build: 0.96, skin: '#f6dcc8', hair: 'bun', hairCol: '#f2f2f2', acc: ['goggles'], accCol: '#c39bff', boots: '#c39bff', head: 1.04, browTilt: 0.3, eyes: 'sharp' },  // ノヴァク ace
]];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, rnd = (a, b) => a + Math.random() * (b - a);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// ---------- world ----------
const world = createWorld(gl, { FL, FW, MID, GH, GZ, TEAM });
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  hud.width = W * DPR; hud.height = H * DPR; ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  world.resize(W, H);
}
addEventListener('resize', resize); resize();

// ---------- audio / input / feel / hints ----------
const sfxRaw = createAudio(config);
const net = createNet();
const netHosting = () => net.role === 'host' && net.connected;
const netGuest = () => net.role === 'guest' && net.connected;
const mySide = () => (netGuest() ? 1 : 0);
const isHuman = t => (t === 0 ? !autoplay : netHosting());
let netEvs = [], netRec = 0;   // events (sounds, hits, effects) the guest replays
const netEv = e => { if (netHosting()) netEvs.push(e); };
const sfx = {}; for (const k in sfxRaw) sfx[k] = typeof sfxRaw[k] !== 'function' || k === 'unlock' ? sfxRaw[k] : (...a) => { if (!netRec) netEv(['s', k, a]); netRec++; try { return sfxRaw[k](...a); } finally { netRec--; } };
const audio = () => sfx.unlock();
const input = createInput(gl, touch);
const feel = createFeel(config);
{ const fire = feel.fire; feel.fire = (tier, opts) => { netEv(['f', tier, opts || {}]); return fire(tier, opts); }; }
const hints = createHints(document.getElementById('hints'));
let curI = null;
addEventListener('keydown', audio); addEventListener('pointerdown', audio);
function readInput() {
  curI = input.read({ owner: !!(ctrl && ball && ball.owner === ctrl), groundAt: (x, y) => { const g = world.groundAt(x, y); return g ? { x: clamp(g.x, -3, FL + 3), y: clamp(g.y, -3, FW + 3) } : null; } });
  if (curI.shotType) pendingShot = curI.shotType;
  return curI;
}
const mouseAimOn = () => input.mouseAim();

// ---------- state ----------
let players = [], ball, ctrl = null, score = [0, 0], gauge = [0, 0], timeLeft = MATCH, state = 'title', stT = 0;
let halfDone = false;
let autoplay = false, stats = { special: 0, clash: 0, clashWin: [0, 0], shots: [0, 0], saves: 0, spGoals: 0, foul: 0, offside: 0, pk: 0, passA: [0, 0], passC: [0, 0], miss: 0 };
let walls = [];
let special = null, clash = null, banner = null, particles = [], waves = [], charge = 0, charging = false, switchT = 0, lastScorer = -1, goalFlash = false;
const cam = { x: 50, ty: 30, zoom: 1 };
function saveSide() { Object.assign(HS[side], { ctrl, act, charge, charging, firstTime, pendingShot, switchT, denyT, denySlot }); }
function loadSide(s) { side = s; const h = HS[s]; ctrl = h.ctrl || null; act = h.act || null; charge = h.charge || 0; charging = !!h.charging; firstTime = h.firstTime || null; pendingShot = h.pendingShot || null; switchT = h.switchT || 0; denyT = h.denyT || 0; denySlot = h.denySlot || 0; }
function withSide(s, fn) { if (s === side) return fn(); const prev = side; saveSide(); loadSide(s); try { return fn(); } finally { saveSide(); loadSide(prev); } }
const ctrlOf = t => (t === side ? ctrl : HS[t].ctrl || null);
function setCtrl(t, p) { if (t === side) ctrl = p; else HS[t].ctrl = p; }
function resetActs() { for (const t of [0, 1]) { if (t === side) { act = null; charge = 0; charging = false; firstTime = null; } else Object.assign(HS[t], { act: null, charge: 0, charging: false, firstTime: null }); } }

const BASE = {
  GK: { lowPass: 62, lofted: 66, finish: 40, kick: 72, drib: 50, def: 50 },
  DF: { lowPass: 72, lofted: 70, finish: 50, kick: 74, drib: 62, def: 82 },
  MF: { lowPass: 84, lofted: 80, finish: 66, kick: 76, drib: 78, def: 64 },
  FW: { lowPass: 72, lofted: 64, finish: 84, kick: 84, drib: 82, def: 45 }};
function mkStats(role) { const b = BASE[role], o = {}; for (const k in b) o[k] = clamp(Math.round(b[k] + rnd(-6, 6)), 40, 95); o.weak = Math.random() < 0.25 ? 3 : Math.random() < 0.6 ? 2 : 1; o.foot = Math.random() < 0.8 ? 'R' : 'L'; return o; }
function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
// eFootball-like accuracy: stats, pressure, body angle, weak foot, first-time, distance and run speed push the kick off target
function kickError(p, dx, dy, d, stat, kind) {
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  let sd = (100 - stat) / 100 * 0.17;
  let pd = 99; for (const o of players) { if (o.team !== p.team) pd = Math.min(pd, dist(o, p)); }
  const press = pd < 3 ? (3 - pd) / 3 : 0; sd += press * 0.11;
  const ang = Math.acos(clamp(p.fx * dx + p.fy * dy, -1, 1)); sd += Math.max(0, ang - 0.55) * 0.07;
  const side = p.fx * dy - p.fy * dx;
  const weak = (p.st.foot === 'R' && side > 0.5) || (p.st.foot === 'L' && side < -0.5);
  if (weak) sd += (3 - p.st.weak) * 0.05 + 0.015;
  if (p.hold < 0.3) sd += 0.035;
  const run = Math.hypot(p.vx, p.vy); if (run > 7) sd += 0.03;
  sd += d * (kind === 'lofted' ? 0.0018 : 0.0012);
  if (kind === 'lofted') sd *= 1.25;
  return { ang: gauss() * sd, pow: 1 + gauss() * sd * 0.55, sd, weak, press };
}
function mkPlayer(team, [role, bx, by], i) {
  return {
    uid: team * 10 + i, st: mkStats(role), look: { ...LOOKS[team][i], model: HEAD_MODELS[team][i] }, name: PNAMES[team][i], num: NUMS[i], pos: POS[i], sta: 100, cards: 0, team, role, bx, by, i, x: 0, y: 0, vx: 0, vy: 0, fx: TEAM[team].dir, fy: 0, kickCool: 0, tackCool: 0, stun: 0, phantom: 0, lunge: 0, dive: 0, diveDir: 0,
    run: null, runT: 0, think: Math.random() * 0.3, hold: 0, anim: Math.random() * 6, speed: role === 'GK' ? 6.4 : 6.5 + Math.random() * 0.5, ghosts: [], ghostT: 0,
  };
}
function newMatch() {
  players = []; for (let t = 0; t < 2; t++) FORM.forEach((f, i) => players.push(mkPlayer(t, f, i)));
  netInit = true; assignTechs(); score = [0, 0]; gauge = [20, 20]; timeLeft = MATCH; walls = []; halfDone = false; particles = []; waves = [];
  ball = { x: 50, y: MID, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTeam: 0, flight: null, shot: null, noPick: 0, trail: [] };
  kickoff(0);
}
function kickoff(team) {
  for (const p of players) {
    const bx = Math.min(p.bx, p.team === team ? 46 : 40);
    p.x = p.team === 0 ? bx : FL - bx; p.y = p.team === 0 ? p.by : FW - p.by; p.vx = p.vy = 0; p.fx = TEAM[p.team].dir; p.fy = 0;
    p.stun = p.phantom = p.lunge = p.dive = p.dashT = p.jumpT = p.lngT = p.slide = p.lyT = 0; p.celeb = null; p.cheer = p.slump = 0; p._trapT = p._finT = 0; p.run = null; p.runT = 0; p.ghosts = [];
  }
  const k = players.find(p => p.team === team && p.i === 5) || players.find(p => p.team === team && p.role !== 'GK'); k.x = 50 - TEAM[team].dir * 0.8; k.y = MID;
  Object.assign(ball, { x: 50, y: MID, z: 0, vx: 0, vy: 0, vz: 0, owner: null, flight: null, shot: null, noPick: 0, trail: [], setp: null });
  giveBall(k);
  for (const t of [0, 1]) setCtrl(t, team === t ? k : nearestCtrl(t)); state = 'kickoff'; stT = 1.1; resetActs();
}
const gkOf = t => players.find(p => p.team === t && p.role === 'GK');
function giveBall(p) { ball.owner = p; ball.flight = null; ball.shot = null; ball.lastTeam = p.team; ball.z = 0; ball.vz = 0; p.hold = 0; p.think = 0.35; }
function possTeam() { if (ball.owner) return ball.owner.team; if (ball.flight) return ball.flight.team; return -1; }
function nearestCtrl(team = side) { let b = null, bd = 1e9; for (const p of players) { if (p.team !== team || p.role === 'GK') continue; const d = dist(p, predictBall(0.2)); if (d < bd) { bd = d; b = p; } } return b; }
function predictBall(t) { if (ball.owner) return { x: ball.owner.x + ball.owner.vx * t, y: ball.owner.y + ball.owner.vy * t }; return { x: ball.x + ball.vx * t, y: ball.y + ball.vy * t }; }
function addGauge(t, v) { gauge[t] = clamp(gauge[t] + v, 0, 100); }

// ---------- movement ----------
function moveDir(p, dx, dy, mult, dt) {
  const l = Math.hypot(dx, dy); let tvx = 0, tvy = 0;
  const spd = p.speed * mult * (0.8 + 0.2 * (p.sta == null ? 100 : p.sta) / 100);
  if (l > 0.01) { tvx = dx / l * spd; tvy = dy / l * spd; p.fx = dx / l; p.fy = dy / l; }
  const a = Math.min(1, dt * (l > 0.01 ? 7 : 9)); p.vx += (tvx - p.vx) * a; p.vy += (tvy - p.vy) * a;
}
function moveTo(p, t, mult, dt) {
  const dx = t.x - p.x, dy = t.y - p.y, l = Math.hypot(dx, dy);
  if (l < 0.35) { moveDir(p, 0, 0, 0, dt); faceBall(p); return; }
  moveDir(p, dx, dy, l < 2.5 ? Math.max(0.25, mult * l / 2.5) : mult, dt);
}
function faceBall(p) { const dx = ball.x - p.x, dy = ball.y - p.y, l = Math.hypot(dx, dy) || 1; p.fx = lerp(p.fx, dx / l, 0.2); p.fy = lerp(p.fy, dy / l, 0.2); const n = Math.hypot(p.fx, p.fy) || 1; p.fx /= n; p.fy /= n; }
function meetPoint(p) {
  if (ball.z > 0.3 || ball.vz > 1) { const g = 9.8, t = (ball.vz + Math.sqrt(ball.vz * ball.vz + 2 * g * Math.max(0, ball.z))) / g; return { x: clamp(ball.x + ball.vx * t, 1, FL - 1), y: clamp(ball.y + ball.vy * t, 1, FW - 1) }; }
  return { x: ball.x + ball.vx * 0.25, y: ball.y + ball.vy * 0.25 };
}
function formPos(p) {
  const d = TEAM[p.team].dir;
  const bx = p.team === 0 ? p.bx : FL - p.bx, by = p.team === 0 ? p.by : FW - p.by;
  const att = possTeam() === p.team;
  const shift = (ball.x - 50) * 0.6 + (att ? d * (p.role === 'FW' ? 12 : p.role === 'MF' ? 9 : 6) : -d * 3);
  let x = bx + shift; const y = by + (ball.y - MID) * 0.22;
  if (p.role === 'DF' && !att) { x = p.team === 0 ? Math.min(x, ball.x - 3) : Math.max(x, ball.x + 3); }
  if (att && (p.role === 'FW' || p.role === 'MF')) { const line = offLine(p.team); x = p.team === 0 ? Math.min(x, line - 0.6) : Math.max(x, line + 0.6); }
  return { x: clamp(x, 4, FL - 4), y: clamp(y, 5, FW - 5) };
}
function offLine(team) {
  const d = TEAM[team].dir, xs = players.filter(q => q.team !== team).map(q => q.x).sort((a, b) => d > 0 ? b - a : a - b);
  const second = xs[1] != null ? xs[1] : (d > 0 ? FL : 0);
  return d > 0 ? Math.max(second, 50, ball.x) : Math.min(second, 50, ball.x);
}
function isOffside(t) { const d = TEAM[t.team].dir; return (t.x - offLine(t.team)) * d > 0.3; }

// ---------- kicks ----------
function kick(p, tx, ty, sp, vz, silent) {
  const dx = tx - ball.x, dy = ty - ball.y, l = Math.hypot(dx, dy) || 1;
  ball.owner = null; ball.vx = dx / l * sp; ball.vy = dy / l * sp; ball.vz = vz; ball.z = Math.max(ball.z, 0.05);
  ball.lastTeam = p.team; ball.noPick = 0.1; ball.flight = null; ball.shot = null; p.kickCool = 0.35; p._kickId = (p._kickId || 0) + 1;
  p._kickKind = vz > 2.5 ? 'loft' : sp >= 22 * config.passPower ? 'shot' : 'pass'; lastKicker = p; if (!silent) sfx.kick(clamp(sp / 32, 0, 1));
}
function laneOpen(p, t) {
  let m = 99; const ax = t.x - p.x, ay = t.y - p.y, L2 = ax * ax + ay * ay || 1;
  for (const o of players) {
    if (o.team === p.team) continue;
    const u = clamp(((o.x - p.x) * ax + (o.y - p.y) * ay) / L2, 0, 1); const d = Math.hypot(p.x + ax * u - o.x, p.y + ay * u - o.y); m = Math.min(m, d);
  }
  return m;
}
const passLevel = 3;
function chooseReceiver(p, dx, dy, wantD) {
  let l = Math.hypot(dx, dy); if (l < 0.1) { dx = p.fx; dy = p.fy; l = 1; } dx /= l; dy /= l;
  let best = null, bs = -1e9;
  for (const t of players) {
    if (t.team !== p.team || t === p) continue;
    const ox = t.x - p.x, oy = t.y - p.y, d = Math.hypot(ox, oy) || 1, c = (ox * dx + oy * dy) / d;
    if (c < 0.55) continue;
    let s = c * 4 + Math.min(laneOpen(p, t), 4) * 0.25 - (wantD != null ? Math.abs(d - wantD) * 0.07 : d * 0.03);
    if (t.role === 'GK') s -= 1.5;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}
const want = c => (6 + c * 44) * config.passPower;
let lastPass = null;
function execPass(p, t, kind, c, dx, dy, opts) {
  const lv = opts.lv || passLevel, d = TEAM[p.team].dir;
  const lofted = kind === 'lofted' || kind === 'loftThrough', thr = kind === 'through' || kind === 'loftThrough';
  let tx, ty;
  if (opts.pt && (thr || !t)) { tx = opts.pt.x; ty = opts.pt.y; }
  else if (t) {
    if (thr) {
      let rx = dx, ry = dy, rl = Math.hypot(rx, ry); if (rl < 0.1) { rx = d; ry = 0; rl = 1; } rx = rx / rl * 0.6 + d * 0.4; ry = ry / rl * 0.6; rl = Math.hypot(rx, ry) || 1; rx /= rl; ry /= rl;
      const lead = 3 + c * 15; tx = t.x + rx * lead; ty = t.y + ry * lead;
    } else { const tt = dist(p, t) / 15; tx = t.x + t.vx * tt * 0.7; ty = t.y + t.vy * tt * 0.7; }
  } else { let ux = dx, uy = dy, l = Math.hypot(ux, uy); if (l < 0.1) { ux = p.fx; uy = p.fy; l = 1; } ux /= l; uy /= l; tx = p.x + ux * want(c); ty = p.y + uy * want(c); }
  tx = clamp(tx, 1, FL - 1); ty = clamp(ty, 1, FW - 1);
  const ex = tx - ball.x, ey = ty - ball.y, dd = Math.hypot(ex, ey) || 1;
  const err = kickError(p, ex, ey, dd, lofted ? p.st.lofted : p.st.lowPass, lofted ? 'lofted' : 'ground');
  const ca = Math.cos(err.ang), sa = Math.sin(err.ang), rx2 = ex * ca - ey * sa, ry2 = ex * sa + ey * ca;
  if (!lofted) {
    const assisted = dd * 0.62 + 5.5, manual = 8 + c * 22;
    let sp = opts.factor ? assisted * opts.factor : lv <= 1 ? assisted : lv === 2 ? lerp(assisted, manual, 0.35) : manual;
    sp = clamp(sp * err.pow * config.passPower, 6, 32 * config.passPower);
    kick(p, ball.x + rx2, ball.y + ry2, sp, 0.25);
  } else {
    const KP = config.passPower, L = (opts.factor ? dd * opts.factor : lv >= 4 ? (8 + c * 47) * KP : dd) * err.pow, vh = (12 + Math.min(L, 55 * KP) * 0.17) * Math.sqrt(KP), tt = L / vh;
    kick(p, ball.x + rx2, ball.y + ry2, vh, 4.9 * tt);
  }
  ball.flight = { team: p.team, target: t, through: thr, kind, offs: players.filter(q => q.team === p.team && q !== p && isOffside(q)) }; stats.passA[p.team]++;
  if (ball.setp === 'throw') ball.flight.offs = [];
  ball.setp = null;
  lastPass = { sd: err.sd, weak: err.weak, press: err.press, t: 1.2, team: p.team };
  if (t && thr) { t.run = { x: tx, y: ty }; t.runT = 2.6 + (opts.pt ? 0.6 : 0); }
  if (t && t.role !== 'GK') setCtrl(p.team, t);
  if (opts.oneTwo) { p.run = { x: clamp(p.x + d * 13, 2, FL - 2), y: p.y + (MID - p.y) * 0.2 }; p.runT = 2.8; }
}
function knock(p, dx, dy, sp) { if (ball.setp) return; const l = Math.hypot(dx, dy) || 1; ball.owner = null; ball.vx = dx / l * sp; ball.vy = dy / l * sp; ball.vz = 0.4; ball.z = 0.05; ball.lastTeam = p.team; ball.noPick = 0.05; ball.flight = null; p.kickCool = 0.2; p.fx = dx / l; p.fy = dy / l; sfx.kick(0.15); }
function bestPass(p, forwardOnly) {
  const d = TEAM[p.team].dir; let best = null, bs = -1e9;
  for (const t of players) {
    if (t.team !== p.team || t === p || t.role === 'GK' || isOffside(t)) continue;
    const fwd = (t.x - p.x) * d, dd = dist(p, t), open = laneOpen(p, t);
    if (dd > 45 || dd < 4) continue; if (forwardOnly && fwd < 4) continue;
    const loft = open < 1.6; if (loft && dd < 18) continue;
    const near = Math.min(...players.filter(o => o.team !== p.team).map(o => dist(o, t)));
    const s = fwd * 0.2 + Math.min(near, 8) * 0.4 + Math.min(open, 5) * 0.3 - dd * 0.03 - (loft ? 1.2 : 0);
    if (s > bs) { bs = s; best = t; }
  }
  if (!best) return null;
  const ahead = players.filter(o => o.team !== p.team && (o.x - best.x) * d > 0 && Math.abs(o.y - best.y) < 12).length;
  return { t: best, through: best.role !== 'DF' && ahead <= 2 && (best.x - p.x) * d > 0 && Math.random() < 0.65 };
}
function pass(p, t, through) {
  const dd = dist(p, t);
  const kind = through ? (laneOpen(p, t) < 1.2 ? 'loftThrough' : 'through') : (dd > 30 || laneOpen(p, t) < 1.0 ? 'lofted' : 'ground');
  const c = through ? clamp(0.35 + rnd(-0.1, 0.2), 0, 1) : clamp((dd * 0.62 + 5.5 - 8) / 22 + rnd(-0.07, 0.07), 0.02, 1);
  execPass(p, t, kind, c, t.x - p.x, t.y - p.y, { lv: 2 });
}
// GameFX Pack colour family for a technique hue
function fxHue(col) {
  const c = parseInt((col || '#ffffff').slice(1), 16), r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255;
  if (b > r + 20 && r > g - 40 && r > 120) return 'purple';
  if (b >= r && b > 150) return 'blue';
  return 'orange';
}
const fxCharge = col => ({ blue: 'charge_blue', purple: 'charge_purple', orange: 'charge_orange' })[fxHue(col)];
const fxBall = col => fxHue(col) === 'orange' ? 'fireball' : 'fireball_blue';
const fxWave = col => fxHue(col) === 'orange' ? 'shockwave_orange' : 'shockwave_blue';
function shoot(p, power, aim, type) {
  type = type || 'normal';
  const gx = p.team === 0 ? FL + 0.6 : -0.6;
  let ty = MID + aim * (GH - 0.9);
  const dd = Math.hypot(gx - ball.x, ty - ball.y);
  const err = kickError(p, gx - ball.x, ty - ball.y, dd, p.st.finish, 'ground');
  const sd = err.sd * (type === 'finesse' ? 0.6 : 1) * (0.75 + power * 0.5);
  ty += gauss() * sd * dd * 0.9;
  let sp = (15 + power * (9 + p.st.kick * 0.09)) * (type === 'finesse' ? 0.82 : 1) * config.shotPower, hz;
  if (type === 'chip') { sp = (11 + power * 7) * Math.sqrt(config.shotPower); hz = 1.7 + power * 0.6; }
  else hz = 0.2 + power * 1.5 + rnd(-0.2, 0.8) * power * power * 1.2 + (power > 0.85 ? (power - 0.85) * rnd(4, 14) : 0);
  const t = dd / sp; kick(p, gx, ty, sp, (hz + 4.9 * t * t) / t, true);
  ball.shot = { team: p.team, power, special: false, by: p, checked: false, clashed: false, type }; ball.setp = null;
  addGauge(p.team, 3); sfx.shot(power); stats.shots[p.team]++;
  feel.fire(power > 0.7 ? 'medium' : 'small', { stop: power > 0.7 ? 0.04 : 0 }); world.hitmark(ball.x, ball.y, 0.3, '#ffffff', 0.8 + power);
  if (power > 0.6) { world.fx('hit_orange', ball.x, ball.y, 0.4, 1.6 + power * 1.6); sparks(ball.x, ball.y, 0.4, Math.round(18 * power), '#ffd27a', 8, 0.35, 0.18); }
}

// ---------- techniques ----------
function techUsable(p, id) {
  const t = TECH[id]; if (!t || gauge[p.team] < t.cost) return false;
  const own = ball.owner === p, dGoal = Math.hypot((p.team === 0 ? FL : 0) - p.x, MID - p.y);
  if (t.kind === 'shot') return own && dGoal < 35 && !ball.setp;
  if (t.kind === 'drib') return own && !ball.setp;
  if (t.kind === 'pass') return own;
  if (t.kind === 'block') return !own && !(ball.owner && ball.owner.team === p.team);
  return false;
}
function techFits(p, id) {
  const t = TECH[id], own = ball.owner === p, dGoal = Math.hypot((p.team === 0 ? FL : 0) - p.x, MID - p.y);
  if (t.kind === 'shot') return own && dGoal < 35; if (t.kind === 'drib' || t.kind === 'pass') return own; if (t.kind === 'block') return !own; return false;
}
function pickTech(p, kind) { const c = (p.techs || []).filter(id => TECH[id].kind === kind && gauge[p.team] >= TECH[id].cost); if (!c.length) return null; return kind === 'keep' || kind === 'shot' ? c.sort((a, b) => (TECH[b].pow || 0) - (TECH[a].pow || 0))[0] : c[Math.floor(Math.random() * c.length)]; }
function startSpecial(id, p, extra) {
  const tech = TECH[id], kind = tech.kind;
  gauge[p.team] -= tech.cost; special = { kind, id, tech, p, t: 0, k: ++specialSeq, dur: isHuman(p.team) ? 1.35 : 1.15, name: tech.name, extra: extra || {}, portrait: world.portrait ? world.portrait(p) : null };
  state = 'special'; sfx.charge(); feel.fire('small', { trauma: 0.25 });
  const sp = special; // effects live exactly as long as this technique's cut-in
  world.fx(fxCharge(tech.col), p.x, p.y, 1.1, 4.2, { follow: () => (special === sp ? { x: p.x, y: p.y, z: 1.1 } : null), dz: 0.1 });
  world.fx('magic_circle_gold', p.x, p.y, 0.03, 5, { follow: () => (special === sp ? { x: p.x, y: p.y, z: 0.03 } : null) }); stats.special++; stats[kind] = (stats[kind] || 0) + 1;
}
function finishSpecial() {
  const { kind, p, extra } = special; state = 'play'; p._finT = 0.55; p._finStyle = kind;
  const tech = TECH[special.id]; special = null;
  if (kind === 'shot') {
    if (ball.owner !== p) return;
    const gx = p.team === 0 ? FL + 0.6 : -0.6, ty = MID + clamp(extra.aim || 0, -1, 1) * (GH - 0.9) + rnd(-0.3, 0.3);
    const sp = (31 + tech.pow * 4) * (1 + (config.shotPower - 1) * 0.6), dd = Math.hypot(gx - ball.x, ty - ball.y);
    let tx = gx, tyy = ty, w = 0;
    if (tech.style === 'curve') { w = (ty < MID ? 1 : -1) * (p.team === 0 ? 1 : -1) * 1.3; const T = dd / sp, a = -w * T / 2, dx = gx - ball.x, dy = ty - ball.y; tx = ball.x + dx * Math.cos(a) - dy * Math.sin(a); tyy = ball.y + dx * Math.sin(a) + dy * Math.cos(a); }
    kick(p, tx, tyy, sp, 0, true); ball.z = 1.3; ball.vz = 0;
    ball.shot = { team: p.team, power: 1.4 * tech.pow, special: true, tech, by: p, checked: false, clashed: false, curve: w, drop: tech.style === 'drop' ? { trav: 0, total: dd } : null };
    sfx.launch(); feel.fire('large', { col: tech.col }); world.hitmark(ball.x, ball.y, 1.3, tech.col, 3.2);
    sparks(ball.x, ball.y, 1.3, 110, tech.col, 14, 0.55, 0.3); sparks(ball.x, ball.y, 0.2, 40, tech.col, 7, 0.9, 0.22, 1);
    world.flash && world.flash(ball.x, ball.y, 1.4, tech.col, 90, 0.45); p._kickKind = 'special'; p._finT = 0.75; p._finStyle = tech.style;
    world.fx(fxWave(tech.col), ball.x, ball.y, 1.3, 5);
    const shotRef = ball.shot;
    world.fx(fxBall(tech.col), ball.x, ball.y, ball.z, 3.4, {
      follow: () => (ball.shot === shotRef && !ball.owner ? { x: ball.x - ball.vx * 0.03, y: ball.y - ball.vy * 0.03, z: ball.z + 0.2 } : null),
      rot: () => world.screenAngle(ball.x, ball.y, ball.z, ball.vx, ball.vy, ball.vz),
    });
  } else if (kind === 'drib') {
    if (tech.style === 'phantom') { p.phantom = tech.dur || 2.4; world.fx('smoke', p.x, p.y, 0.9, 3); }
    else if (tech.style === 'dash') { p.dashT = 1.1; world.fx('dust_landing', p.x, p.y, 0, 3, { anchor: 'ground' }); world.fx(fxWave(tech.col), p.x, p.y, 0.6, 3); }
    else if (tech.style === 'jump') { p.jumpT = 0.8; p.jumpDir = [p.fx, p.fy]; world.fx('dust_landing', p.x, p.y, 0, 3.2, { anchor: 'ground' }); }
  } else if (kind === 'block') {
    feel.fire('medium', { stop: 0.05 }); sfx.launch();
    world.fx(fxWave(tech.col), p.x, p.y, 0.8, (tech.r || 4) * 1.6);
    if (tech.style === 'wave') { waves.push({ x: p.x, y: p.y, r: 0, max: tech.r, t: 0, team: p.team, col: tech.col }); blockHit(p, tech.r); }
    else if (tech.style === 'wall') { const bx = ball.x - p.x, by = ball.y - p.y, l = Math.hypot(bx, by) || 1; walls.push({ x: p.x + bx / l * 1.6, y: p.y + by / l * 1.6, nx: bx / l, ny: by / l, w: 7, t: 2.8, team: p.team, col: tech.col }); }
    else if (tech.style === 'lunge') { p.lngT = 0.5; }
  } else if (kind === 'pass') {
    if (ball.owner !== p) return;
    let t = extra.pt ? receiverAt(p, extra.pt, 14) : null; if (!t) { const m = bestPass(p, true) || bestPass(p, false); t = m && m.t; }
    if (!t) return;
    const air = tech.style === 'air', lead = air ? 0 : 0.35, tx = t.x + t.vx * lead, ty = t.y + t.vy * lead, dd = Math.hypot(tx - ball.x, ty - ball.y);
    const sp = (air ? 20 : 26) * config.passPower; kick(p, tx, ty, sp, air ? 4.9 * (dd / sp) : 0.2);
    ball.flight = { team: p.team, target: t, through: false, kind: air ? 'lofted' : 'ground', offs: [], sup: tech }; ball.setp = null;
    if (t.role !== 'GK') setCtrl(p.team, t); sfx.shot(0.7); world.hitmark(ball.x, ball.y, 0.4, tech.col, 1.6);
  }
}
function blockHit(p, r) {
  r = r || 5.5; const o = ball.owner;
  if (o && o.team !== p.team && dist(o, p) < r && !(o.jumpT > 0)) {
    o.stun = 1.3; o.phantom = 0; const dx = p.x - o.x, dy = p.y - o.y, l = Math.hypot(dx, dy) || 1;
    ball.owner = null; ball.vx = dx / l * 5; ball.vy = dy / l * 5; ball.vz = 3; ball.lastTeam = p.team; ball.noPick = 0.15; addGauge(p.team, 8);
  } else if (!o && Math.hypot(ball.x - p.x, ball.y - p.y) < r) { ball.vx *= -0.3; ball.vy *= -0.3; ball.vz = 3; ball.shot = null; ball.flight = null; ball.lastTeam = p.team; }
}
function startClash(g, kid) {
  const att = ball.shot.team, kt = TECH[kid]; ball.shot.clashed = true; gauge[g.team] -= kt.cost;
  const adv = clamp(14 + (ball.shot.power / 1.4 - kt.pow) * 70, -30, 45);
  clash = { att, g, t: 0, dur: 2.2, v: att === 0 ? adv : -adv, name: kt.name, shotName: ball.shot.tech ? ball.shot.tech.name : '', kcol: kt.col, scol: ball.shot.tech && ball.shot.tech.col, tick: 0 };
  state = 'clash'; sfx.charge(); feel.fire('medium', { stop: 0 }); stats.clash++;
  const cl = clash;
  world.fx('barrier_cyan', g.x, g.y, 1.2, 3.6, { follow: () => (clash === cl ? { x: g.x, y: g.y, z: 1.2 } : null) });
  world.fx(fxCharge(kt.col), g.x, g.y, 1.2, 4.5, { follow: () => (clash === cl ? { x: g.x, y: g.y, z: 1.2 } : null) });
}
function endClash() {
  const userWin = clash.v > 0, winTeam = userWin ? 0 : 1, g = clash.g; stats.clashWin[winTeam]++;
  if (winTeam === clash.att) { ball.shot.unstoppable = true; sfx.launch(); feel.fire('large', { col: clash.scol || '#ffffff' }); world.hitmark(ball.x, ball.y, ball.z + 0.3, clash.scol, 3); world.fx('explosion', g.x, g.y, 1.2, 5); }
  else { giveBall(g); g.dive = 0.5; g.diveDir = 0; ball.vx = ball.vy = 0; sfx.save(); feel.fire('large', { col: clash.kcol }); world.hitmark(g.x, g.y, 1.2, clash.kcol, 3); world.fx('hit_blue', g.x, g.y, 1.2, 4.5); world.fx('shockwave_blue', g.x, g.y, 1.2, 5); showBanner('セーブ', TEAM[g.team].col, 1.0); }
  clash = null; state = 'play';
}

function tryTackle(p) {
  p.tackCool = isHuman(p.team) ? 0.5 : 1.5; const o = ball.owner;
  if (!o || o.team === p.team) return;
  if (dist(p, o) > 1.8) return;
  if (o.role === 'GK') return;
  if (untouchable(o)) { p.stun = 0.7; return; }
  sfx.tackle();
  const ch = (isHuman(p.team) ? 0.5 : 0.26) + (p.st.def - o.st.drib) / 180 - (o.finesse ? 0.15 : 0);
  if (Math.random() < ch) steal(p, o); else if (Math.random() < 0.1) { foul(p, o, false); } else p.stun = 0.45;
}
function steal(p, o) {
  ball.owner = null; ball.vx = p.fx * 4 + o.vx * 0.3; ball.vy = p.fy * 4 + o.vy * 0.3; ball.vz = 1; ball.z = 0.05; ball.lastTeam = p.team; ball.noPick = 0.08; ball.flight = null;
  o.stun = 0.6; o.kickCool = 0.5; addGauge(p.team, 10); sfx.steal(); feel.fire('medium', { stop: 0.045 }); world.hitmark((p.x + o.x) / 2, (p.y + o.y) / 2, 0.5, '#ffffff', 1.1); world.fx('hit_orange', (p.x + o.x) / 2, (p.y + o.y) / 2, 0.6, 1.8); world.fx('dust_landing', o.x, o.y, 0, 2.2, { anchor: 'ground' });
}
// ---------- AI ----------
const chasers = [[], []];
function computeChasers() {
  const bp = predictBall(0.3);
  for (let t = 0; t < 2; t++) chasers[t] = players.filter(p => p.team === t && p.role !== 'GK' && !(isHuman(t) && p === ctrlOf(t)) && p.stun <= 0).sort((a, b) => dist(a, bp) - dist(b, bp)).slice(0, 2);
}
function aiPlayer(p, dt) {
  if (p.role === 'GK') { gkAI(p, dt); return; }
  if (ball.owner === p) { aiOwner(p, dt); return; }
  const pt = possTeam();
  if (ball.flight && ball.flight.target === p) { moveTo(p, meetPoint(p), 1.1, dt); return; }
  if (p.runT > 0 && p.run) { moveTo(p, p.run, 1.2, dt); return; }
  if (pt === p.team) { moveTo(p, formPos(p), 0.9, dt); return; }
  const [c0, c1] = chasers[p.team]; const bp = predictBall(0.3);
  const own = p.team === 0 ? 0 : FL;
  const cover = { x: lerp(bp.x, own, 0.28), y: lerp(bp.y, MID, 0.35) };
  if (isHuman(p.team)) {
    const cc = ctrlOf(p.team), ctrlD = cc ? dist(cc, bp) : 99;
    if (p === c0 && pt === -1 && dist(p, bp) < ctrlD - 3) moveTo(p, bp, 1.2, dt);
    else if (p === c0) moveTo(p, cover, 1.05, dt);
    else moveTo(p, formPos(p), 0.95, dt);
  } else {
    if (p === c0) moveTo(p, bp, 1.2, dt);
    else if (p === c1) moveTo(p, pt === -1 ? bp : cover, 1.1, dt);
    else moveTo(p, formPos(p), 0.95, dt);
  }
  const o = ball.owner;
  if (o && o.team !== p.team && p.tackCool <= 0 && dist(p, o) < 1.6) {
    const bid = pickTech(p, 'block'); if (!isHuman(p.team) && bid && Math.random() < 0.05) startSpecial(bid, p);
    else tryTackle(p);
  }
}
function aiOwner(p, dt) {
  const gx = p.team === 0 ? FL : 0, dGoal = Math.hypot(gx - p.x, MID - p.y);
  if (ball.setp) {
    moveDir(p, 0, 0, 0, dt); p.think -= dt; if (p.think > 0) return;
    if (ball.setp === 'pk') { shoot(p, rnd(0.55, 0.85), rnd(-1, 1) * 0.9); return; }
    if (ball.setp === 'fk' && dGoal < 28 && Math.random() < 0.6) { shoot(p, rnd(0.6, 0.9), rnd(-1, 1)); return; }
    const m = bestPass(p, false); if (m) { pass(p, m.t, false); return; }
    const t = players.filter(q => q.team === p.team && q !== p && q.role !== 'GK').sort((a, c) => dist(a, p) - dist(c, p))[0]; if (t) pass(p, t, false); return;
  }
  let press = null, pd = 99; for (const o of players) { if (o.team === p.team) continue; const d = dist(o, p); if (d < pd) { pd = d; press = o; } }
  p.think -= dt;
  if (p.think <= 0) {
    p.think = rnd(0.22, 0.42);
    const g = gauge[p.team];
    const sid = pickTech(p, 'shot'); if (dGoal < 29 && sid && Math.random() < 0.5) { startSpecial(sid, p, { aim: rnd(-1, 1) }); return; }
    const pid = pickTech(p, 'pass'); if (pid && dGoal > 35 && g > 70 && Math.random() < 0.04) { startSpecial(pid, p, {}); return; }
    if (dGoal < 24 && Math.random() < 0.45) { shoot(p, rnd(0.5, 0.95), rnd(-1, 1)); return; }
    if (dGoal < 32 && pd > 2.5 && Math.random() < 0.3) { shoot(p, rnd(0.65, 0.95), rnd(-1, 1)); return; }
    if (pd < 2.8) {
      const did = pickTech(p, 'drib'); if (did && dGoal > 30 && Math.random() < 0.03) { startSpecial(did, p); return; }
      if (Math.random() < 0.65) { const m = bestPass(p, false); if (m) { pass(p, m.t, m.through); return; } }
    } else if (Math.random() < 0.4) { const m = bestPass(p, true); if (m) { pass(p, m.t, m.through); return; } }
  }
  let vx = gx - p.x, vy = (MID + (p.y - MID) * 0.35) - p.y; const l = Math.hypot(vx, vy) || 1; vx /= l; vy /= l;
  if (press && pd < 6 && p.phantom <= 0) { const ax = p.x - press.x, ay = p.y - press.y, al = Math.hypot(ax, ay) || 1, k = (6 - pd) / 6 * 1.3; vx += ax / al * k; vy += ay / al * k; }
  if (p.y < 4) vy += 0.8; if (p.y > FW - 4) vy -= 0.8;
  moveDir(p, vx, vy, (p.phantom > 0 ? 1.55 : 0.86) * (p.dashT > 0 ? 2 : 1), dt);
}
function gkAI(p, dt) {
  const own = p.team === 0 ? 0 : FL, d = TEAM[p.team].dir;
  if (ball.owner === p) {
    moveDir(p, 0, 0, 0, dt);
    if (p.hold > 0.9) { const m = bestPass(p, false) || { t: players.filter(q => q.team === p.team && q.role === 'DF')[Math.random() < 0.5 ? 0 : 1] || players.find(q => q.team === p.team && q !== p), through: false }; if (m.t) pass(p, m.t, false); }
    return;
  }
  const lineX = own + d * 1.2;
  if (ball.shot && ball.shot.team !== p.team) {
    const t = (lineX - ball.x) / (ball.vx || 1e-3); const ty = t > 0 ? ball.y + ball.vy * t : ball.y;
    moveTo(p, { x: lineX, y: clamp(ty, MID - GH - 1.5, MID + GH + 1.5) }, 1.15, dt); return;
  }
  const bd = Math.abs(ball.x - own);
  if (!ball.owner && !ball.flight && bd < 11 && Math.abs(ball.y - MID) < 12) { moveTo(p, ball, 1.15, dt); return; }
  moveTo(p, { x: lineX, y: clamp(MID + (ball.y - MID) * 0.2, MID - GH + 0.6, MID + GH - 0.6) }, 0.9, dt);
}

// ---------- user control ----------
let act = null, gameT = 0, firstTime = null, dbgFocus = null;
function userControl(p, I, dt) {
  const owner = ball.owner === p;
  const slot = I.p.T1 ? 1 : I.p.T2 ? 2 : I.p.T3 ? 3 : 0;
  if (slot && p.techs) {
    const id = p.techs[slot - 1];
    if (id && techUsable(p, id)) { act = null; charging = false; charge = 0; startSpecial(id, p, { aim: aimShot(p, I), pt: I.aim }); } else { denyGauge(); denySlot = slot; }
    return;
  }
  if (owner) {
    // input buffer: a pass/shot pressed while the ball was on its way fires on the first touch
    if (firstTime && !act) {
      const f = firstTime; firstTime = null;
      if (f.a === 'X' && I.h.X) { act = { b: 'X', t: Math.min(0.9, f.held) }; }
      else if (f.a === 'X') { shoot(p, clamp(0.35 + f.held, 0.35, 0.95), aimShot(p, I), pendingShot || 'normal'); pendingShot = null; return; }
      else if (I.h[f.a]) { act = { b: f.a, t: Math.min(config.passGaugeSec, f.held), loft: f.loft }; }
      else { chargedPass(p, I, f.a, clamp(f.held / config.passGaugeSec, 0, 1), f.loft); return; }
    }
    let mult = I.h.RT ? 1.12 : 0.86; if (p.phantom > 0) mult *= 1.55; if (p.dashT > 0) mult *= 2.0; if (act) mult *= 0.85;
    if (ball.setp) { moveDir(p, 0, 0, 0, dt); if (I.aim) { const dx = I.aim.x - p.x, dy = I.aim.y - p.y, l = Math.hypot(dx, dy) || 1; p.fx = dx / l; p.fy = dy / l; } else if (Math.hypot(I.mx, I.my) > 0.2) { const l = Math.hypot(I.mx, I.my); p.fx = I.mx / l; p.fy = I.my / l; } }
    else moveDir(p, I.mx, I.my, mult, dt);
    // hold to fill the power gauge, release to kick (eFootball): A ground pass, B lofted, Y through, X shot
    if (!act) for (const b of ['A', 'B', 'Y', 'X']) if (I.p[b]) { act = { b, t: 0 }; break; }
    if (act && I.touchActions.length) act.loft = I.touchActions[0].loft; // touch flick picks the lofted variant
    if (act) {
      act.t += dt;
      const full = act.b === 'X' ? 0.95 : config.passGaugeSec;
      charge = Math.min(1, act.t / full); charging = true;
      if (!I.h[act.b]) {
        const a = act; act = null; charging = false;
        if (a.b === 'X') { shoot(p, Math.max(0.15, charge), aimShot(p, I), pendingShot || 'normal'); pendingShot = null; }
        else chargedPass(p, I, a.b, charge, a.loft);
        charge = 0;
      }
    }
    return;
  }
  act = null; charging = false; charge = 0;
  const incoming = ball.flight && ball.flight.team === p.team && ball.flight.target === p;
  if (incoming) {
    for (const a of ['X', 'A', 'B', 'Y']) if (I.p[a]) firstTime = { a, held: 0 };
    if (firstTime && I.h[firstTime.a]) firstTime.held += dt;
    if (firstTime && I.touchActions.length) firstTime.loft = I.touchActions[0].loft;
  } else if (firstTime && !(ball.flight && ball.flight.target === p)) firstTime = null;
  const o = ball.owner && ball.owner.team !== p.team ? ball.owner : null, own = p.team === 0 ? 0 : FL;
  const mult = I.h.RT ? 1.25 : 1.0;
  if (I.h.A && (o || !ball.owner)) {
    // press: close down, tackle automatically when in reach
    const tg = o ? { x: o.x + o.vx * 0.25 + (own - o.x) * 0.03, y: o.y + o.vy * 0.25 + (MID - o.y) * 0.03 } : predictBall(0.25);
    moveTo(p, tg, mult, dt); if (o) { const dx = o.x - p.x, dy = o.y - p.y, l = Math.hypot(dx, dy) || 1; p.fx = dx / l; p.fy = dy / l; if (l < 1.5 && p.tackCool <= 0) { tryTackle(p); p.tackCool = 0.9; } }
  } else {
    let mx = I.mx, my = I.my;
    if (Math.hypot(mx, my) < 0.1 && ball.flight && ball.flight.target === p) { const mp = meetPoint(p); mx = mp.x - p.x; my = mp.y - p.y; if (Math.hypot(mx, my) < 0.5) { mx = my = 0; } }
    else if (Math.hypot(mx, my) < 0.1 && p.runT > 0 && p.run) { mx = p.run.x - p.x; my = p.run.y - p.y; }
    moveDir(p, mx, my, mult, dt); if (Math.hypot(mx, my) < 0.1) faceBall(p);
  }
  if (I.p.X && p.tackCool <= 0 && !incoming) { p.lunge = 0.2; if (o) { const dx = o.x - p.x, dy = o.y - p.y, l = Math.hypot(dx, dy) || 1; if (l < 4) { p.fx = dx / l; p.fy = dy / l; } } p.vx = p.fx * 11; p.vy = p.fy * 11; p.pendingTackle = 0.12; p.tackCool = 0.5; }
}
// Power-gauge pass. Without mouse aim the gauge also picks HOW FAR the receiver is (eFootball);
// the kick is ideal when the gauge matches the receiver's distance, soft below it, overhit above it.
function passPlan(p, I, b, c, loft) {
  let t = null, pt = null, space = false;
  if (I.aim) {
    pt = I.aim; t = receiverAt(p, pt, b === 'Y' ? 20 : 7);
    if (!t) { t = receiverAt(p, pt, 20); space = true; }
  } else t = chooseReceiver(p, I.mx, I.my, want(c));
  const thr = b === 'Y' || space, lofted = b === 'B' || !!loft;
  const kind = thr ? (lofted ? 'loftThrough' : 'through') : (lofted ? 'lofted' : 'ground');
  const tgt = thr && pt ? pt : t;
  const d = tgt ? Math.hypot(tgt.x - p.x, tgt.y - p.y) + (thr && !pt ? 9 : 0) : want(c);
  return { t, pt: thr ? pt : null, kind, ideal: clamp((d - 6) / 44, 0, 1) };
}
function chargedPass(p, I, b, c, loft) {
  const pl = passPlan(p, I, b, c, loft);
  const factor = clamp(1 + (c - pl.ideal) * 0.9, 0.6, 1.5);
  let dx = I.aim ? I.aim.x - p.x : I.mx, dy = I.aim ? I.aim.y - p.y : I.my;
  if (Math.hypot(dx, dy) < 0.2) { dx = p.fx; dy = p.fy; }
  if (pl.kind === 'through' || pl.kind === 'loftThrough') { const d = TEAM[p.team].dir; dx = dx * 0.6 + d * 0.4; }
  execPass(p, pl.t, pl.kind, c, dx, dy, { lv: 2, pt: pl.pt, factor });
}
// One pass button: aim near a teammate → to them; aim at space → into space for the nearest runner. Weight/loft automatic.
function simplePass(p, I) {
  let t, pt = null, thr = false;
  if (I.aim) { pt = I.aim; t = receiverAt(p, pt, 7); if (!t) { t = receiverAt(p, pt, 20); thr = true; } }
  else t = chooseReceiver(p, I.mx, I.my, null);
  const dd = t ? Math.hypot((thr ? pt.x : t.x) - p.x, (thr ? pt.y : t.y) - p.y) : 20;
  const blocked = t && laneOpen(p, thr ? { x: pt.x, y: pt.y } : t) < 1.2;
  const lofted = blocked || dd > 30;
  const kind = thr ? (lofted ? 'loftThrough' : 'through') : (lofted ? 'lofted' : 'ground');
  execPass(p, t, kind, 0.5, (pt ? pt.x : p.x + I.mx) - p.x, (pt ? pt.y : p.y + I.my) - p.y, { lv: 1, pt: thr ? pt : null });
}
// eFootball-style directed kick (lofted / through): receiver from the mouse aim, else the stick direction
function directedPass(p, I, kind) {
  const d = TEAM[p.team].dir;
  const thr = kind === 'through' || kind === 'loftThrough';
  if (I.aim) {
    const pt = I.aim, t = receiverAt(p, pt, thr ? 20 : 9);
    execPass(p, t, kind, 0.5, pt.x - p.x, pt.y - p.y, { lv: 1, pt: thr || !t ? pt : null });
    return;
  }
  let dx = I.mx, dy = I.my; if (Math.hypot(dx, dy) < 0.2) { dx = p.fx; dy = p.fy; }
  const t = chooseReceiver(p, dx, dy, null);
  const c = thr ? 0.45 : clamp(((t ? dist(p, t) : 25) - 8) / 40, 0.1, 1);
  execPass(p, t, kind, c, thr ? dx * 0.6 + d * 0.4 : dx, dy, { lv: 2 });
}
function aimShot(p, I) {
  if (!I.aim) return I.my;
  const gx = p.team === 0 ? FL : 0, dx = I.aim.x - p.x, dy = I.aim.y - p.y;
  if (Math.abs(dx) < 0.5 || Math.sign(dx) !== Math.sign(gx - p.x)) return clamp((I.aim.y - MID) / (GH - 0.9), -1.3, 1.3);
  const gy = p.y + dy * (gx - p.x) / dx; return clamp((gy - MID) / (GH - 0.9), -1.3, 1.3);
}
function receiverAt(p, pt, r) { let best = null, bd = r; for (const t of players) { if (t.team !== p.team || t === p) continue; const d = Math.hypot(t.x - pt.x, t.y - pt.y); if (d < bd) { bd = d; best = t; } } return best; }
let denyT = 0, denySlot = 0; function denyGauge() { denyT = 0.35; if (side === 0) sfxRaw.deny(); else netEv(['s', 'deny', []]); }
function autoSwitch(I, dt) {
  switchT -= dt;
  const mine = ball.owner && ball.owner === ctrl;
  if (ctrl && ctrl.role === 'GK' && !mine) { const n = nearestCtrl(); if (n) { ctrl = n; switchT = 0.4; } }   // keeper released the ball: back to a field player
  if (!mine && (I.p.LB || I.wheel)) { const bp = predictBall(0.3); const c = players.filter(p => p.team === side && p.role !== 'GK' && p !== ctrl).sort((a, b) => dist(a, bp) - dist(b, bp))[0]; if (c) { ctrl = c; switchT = 0.6; } return; }
  if (!mine && Math.hypot(I.rx, I.ry) > 0.7 && switchT <= 0) {
    const l = Math.hypot(I.rx, I.ry); let best = null, bs = -1e9;
    for (const p of players) { if (p.team !== side || p.role === 'GK' || p === ctrl) continue; const ox = p.x - ctrl.x, oy = p.y - ctrl.y, d = Math.hypot(ox, oy) || 1, c = (ox * I.rx + oy * I.ry) / (d * l); if (c > 0.5 && c * 3 - d * 0.05 > bs) { bs = c * 3 - d * 0.05; best = p; } }
    if (best) { ctrl = best; switchT = 0.4; } return;
  }
  if (ball.owner && ball.owner.team === side) { ctrl = ball.owner; return; }   // includes your keeper after a catch
  if (possTeam() === side) return;
  if (switchT > 0) return;
  const n = nearestCtrl(); const bp = predictBall(0.3);
  if (n && n !== ctrl && (!ctrl || dist(ctrl, bp) - dist(n, bp) > 4)) { ctrl = n; switchT = 0.5; }
}

// ---------- update ----------
function showBanner(text, col, t) { banner = { text, col, t, max: t }; }
function update(dt) {
  const I = readInput(), I1 = netHosting() ? takeGuestInput() : null;
  inputs[0] = I; inputs[1] = I1;
  if (I1 && I1.shotType) HS[1].pendingShot = I1.shotType;
  goalFlash = false;
  if (state === 'title' || state === 'end') { if ((I.start && !lobbyOpen()) || (I1 && I1.start)) startMatch(); return; }
  if (state === 'special') { special.t += dt; chargeFx(special, dt); camUpdate(dt); if (special.t >= special.dur) finishSpecial(); updateFx(dt); return; }
  if (state === 'clash') {
    clash.t += dt; if (autoplay && Math.random() < dt * 8) I.mash = true; if (I.mash) { clash.v += config.clashMashPush; sfx.clash(); feel.fire('small', { trauma: 0.1 }); }
    if (I1) {   // online: both sides mash; the keeper's side slowly gains
      if (I1.mash) { clash.v -= config.clashMashPush; sfx.clash(); feel.fire('small', { trauma: 0.1 }); }
      clash.v += (clash.att === 0 ? -22 : 22) * dt * (0.6 + Math.random() * 0.8);
    } else { const rate = clash.att === 1 ? 50 : 40; clash.v -= rate * dt * (0.6 + Math.random() * 0.8); }
    clash.v = clamp(clash.v, -100, 100); camUpdate(dt); if (clash.t >= clash.dur || Math.abs(clash.v) >= 100) endClash();
    updateFx(dt); return;
  }
  if (state === 'halftime') { stT -= dt; updateFx(dt); if (stT <= 0) kickoff(1); return; }
  if (state === 'kickoff' || state === 'restart') { stT -= dt; if (stT <= 0) state = 'play'; updateFx(dt); camUpdate(dt); return; }
  if (state === 'goal') {
    stT -= dt; stepBall(dt);
    const sc = players.find(q => q.celeb);
    for (const p of players) {
      let tx = null, ty = null, v = 0;
      if (p.celeb && (p.celeb.type === 'jump' || p.celeb.type === 'point')) { p.fx = 0; p.fy = 1; }   // stand and face the celebration camera
      if (p.celeb && p.celeb.type !== 'jump' && p.celeb.type !== 'point') { tx = p.x + TEAM[p.team].dir * 2; ty = FW - 3; v = p.celeb.type === 'slide' && p.celeb.t > 0.9 ? 0 : 7.5; }
      else if (p.cheer && sc && p.celeb == null) { tx = sc.x; ty = sc.y; v = dist(p, sc) > 1.8 ? 7 : 0; }
      if (tx != null && v > 0) { const dx = tx - p.x, dy = ty - p.y, l = Math.hypot(dx, dy) || 1; p.vx = lerp(p.vx, dx / l * v, dt * 4); p.vy = lerp(p.vy, dy / l * v, dt * 4); p.fx = dx / l; p.fy = dy / l; }
      else { p.vx *= p.celeb && p.celeb.type === 'slide' ? 0.97 : 0.92; p.vy *= p.celeb && p.celeb.type === 'slide' ? 0.97 : 0.92; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.anim += Math.hypot(p.vx, p.vy) * dt * 1.6;
    }
    updateFx(dt); camUpdate(dt);
    if (stT <= 0) { if (timeLeft <= 0) endMatch(); else kickoff(1 - lastScorer); } return;
  }

  gameT += dt; if (lastPass) { lastPass.t -= dt; if (lastPass.t <= 0) lastPass = null; }
  timeLeft -= dt; if (timeLeft <= 0) { timeLeft = 0; endMatch(); return; }
  if (!halfDone && timeLeft <= MATCH / 2) { halfDone = true; sfx.whistle(3); showBanner('HALF TIME', '#ffffff', 2.0); for (const q of players) q.sta = Math.min(100, q.sta + 35); state = 'halftime'; stT = 2.4; return; }
  if (ball.owner) addGauge(ball.owner.team, dt * 0.8);
  computeChasers();
  for (const t of [0, 1]) if (isHuman(t)) withSide(t, () => { autoSwitch(inputs[t], dt); if (ball.owner !== ctrl && ctrl) ctrl.finesse = false; });
  for (const p of players) {
    p.kickCool -= dt; p.tackCool -= dt; p.runT -= dt; p.phantom -= dt; p.dive -= dt;
    if (p.lunge > 0) p.lunge -= dt;
    if (p.pendingTackle > 0) { p.pendingTackle -= dt; if (p.pendingTackle <= 0) { p.pendingTackle = 0; const o = ball.owner; if (o && o.team !== p.team && dist(p, o) < 1.9) { p.tackCool = 0; tryTackle(p); } } }
    { const v = Math.hypot(p.vx, p.vy); p.sta = clamp(p.sta + (v > 7.2 ? -5.5 : v > 4 ? 0.4 : 1.6) * dt, 0, 100); }
    p.lyT = (p.lyT || 0) - dt;
    if (p.dashT > 0) { p.dashT -= dt; for (const o of players) { if (o.team !== p.team && o.stun <= 0 && dist(o, p) < 1.3) { o.stun = 0.8; const dx = o.x - p.x, dy = o.y - p.y, l = Math.hypot(dx, dy) || 1; o.vx = dx / l * 6; o.vy = dy / l * 6; } } }
    if (p.jumpT > 0) { p.jumpT -= dt; p.vx = p.jumpDir[0] * 11; p.vy = p.jumpDir[1] * 11; }
    else if (p.lngT > 0) {
      p.lngT -= dt; const o = ball.owner;
      if (o && o.team !== p.team) { const dx = o.x - p.x, dy = o.y - p.y, l = Math.hypot(dx, dy) || 1; p.vx = dx / l * 16; p.vy = dy / l * 16; p.fx = dx / l; p.fy = dy / l; if (l < 1.3 && !untouchable(o)) { steal(p, o); o.stun = 1.0; p.lngT = 0; } } else p.lngT = 0;
    }
    else if (p.stun > 0) { p.stun -= dt; p.vx *= 0.9; p.vy *= 0.9; }
    else if (p.lunge > 0) { /* lunging */ }
    else if (isHuman(p.team) && p === ctrlOf(p.team) && state === 'play') withSide(p.team, () => userControl(p, inputs[p.team], dt));
    else aiPlayer(p, dt);
    if (state !== 'play' && state !== 'special') break;
  }
  // dizzy stars over players knocked down for a while (GameFX stun_loop)
  for (const p of players) {
    if (p.stun > 0.6 && (!p._stunFx || p._stunFx.dead)) p._stunFx = world.fx('stun_loop', p.x, p.y, 2.2, 1.7, { follow: () => (p.stun > 0 && players.includes(p) ? { x: p.x, y: p.y, z: 2.15 } : null) });
  }
  if (state === 'special' || state === 'clash') return;
  for (const p of players) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.x = clamp(p.x, -2, FL + 2); p.y = clamp(p.y, -2, FW + 2);
    p.anim += Math.hypot(p.vx, p.vy) * dt * 1.6;
    if (p.phantom > 0) { p.ghostT -= dt; if (p.ghostT <= 0) { p.ghostT = 0.05; p.ghosts.push({ x: p.x, y: p.y, a: p.anim, l: 0.35 }); } }
    for (const g of p.ghosts) g.l -= dt; p.ghosts = p.ghosts.filter(g => g.l > 0);
  }
  for (let i = 0; i < players.length; i++) for (let j = i + 1; j < players.length; j++) {
    const a = players[i], b = players[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d < 0.75 && d > 0.001) { const o = (0.75 - d) / 2, ux = dx / d, uy = dy / d; a.x -= ux * o; a.y -= uy * o; b.x += ux * o; b.y += uy * o; }
  }
  stepBall(dt); updateFx(dt); camUpdate(dt);
}

function stepBall(dt) {
  const b = ball; b.noPick -= dt;
  if (b.owner) {
    const p = b.owner; p.hold += dt;
    if (p.role === 'GK') {  // a keeper with the ball in hand stays inside the penalty area
      const own = p.team === 0 ? 0 : FL, d = TEAM[p.team].dir, nx = clamp(p.x, Math.min(own + d * 0.3, own + d * 16.4), Math.max(own + d * 0.3, own + d * 16.4)), ny = clamp(p.y, MID - 20, MID + 20);
      if (nx !== p.x) { p.x = nx; p.vx = 0; } if (ny !== p.y) { p.y = ny; p.vy = 0; }
    } b.x = p.x + p.fx * 0.7; b.y = p.y + p.fy * 0.7; b.z = Math.abs(Math.sin(p.anim * 1.2)) * 0.12 + (p.jumpT > 0 ? Math.sin(Math.PI * (1 - p.jumpT / 0.8)) * 1.6 : 0); b.vx = p.vx; b.vy = p.vy; b.vz = 0;
    checkBounds(); return;
  }
  const px = b.x, py = b.y;
  b.x += b.vx * dt; b.y += b.vy * dt;
  const supP = b.flight && b.flight.sup;
  if (b.shot && b.shot.special) {
    const sh = b.shot, col = (sh.tech && sh.tech.col) || TEAM[sh.team].col;
    if (sh.curve) { const a = sh.curve * dt, c = Math.cos(a), s2 = Math.sin(a), vx = b.vx; b.vx = vx * c - b.vy * s2; b.vy = vx * s2 + b.vy * c; }
    if (sh.drop) { sh.drop.trav += Math.hypot(b.vx, b.vy) * dt; const k = clamp(sh.drop.trav / sh.drop.total, 0, 1); b.z = lerp(1.2, 0.5, k) + 3.4 * Math.sin(Math.PI * k); }
    else b.z = lerp(b.z, 1.1, dt * 2);
    b.trail.push({ x: b.x, y: b.y, z: b.z, l: 0.45, col });
    for (let k = 0; k < (sh.special ? 7 : 3); k++) particles.push({ x: b.x, y: b.y, z: b.z, vx: rnd(-2, 2) - b.vx * 0.05, vy: rnd(-2, 2), vz: rnd(-1, 2), l: rnd(0.3, 0.6), max: 0.6, col: k === 0 ? '#ffffff' : col, s: rnd(0.15, sh.special ? 0.38 : 0.35) });
    if (sh.special) {  // two sparks spiral around the flight line
      sh.spin = (sh.spin || 0) + dt * 26; const v = Math.hypot(b.vx, b.vy) || 1, nx = -b.vy / v, ny = b.vx / v;
      for (const o of [0, Math.PI]) { const c = Math.cos(sh.spin + o) * 0.45, s3 = Math.sin(sh.spin + o) * 0.45; particles.push({ x: b.x + nx * c, y: b.y + ny * c, z: b.z + s3, vx: -b.vx * 0.08, vy: -b.vy * 0.08, vz: 0, l: 0.5, max: 0.5, col: '#ffffff', s: 0.2 }); }
    }
  } else if (supP && b.z < 0.6 && Math.hypot(b.vx, b.vy) > 6) {
    b.trail.push({ x: b.x, y: b.y, z: Math.max(b.z, 0.15), l: 0.4, col: supP.col }); if (b.z <= 0.02) { const f = Math.exp(-0.3 * dt); b.vx *= f; b.vy *= f; } if (b.z > 0 || b.vz > 0) { b.vz -= 9.8 * dt; b.z = Math.max(0, b.z + b.vz * dt); if (b.z === 0) b.vz = 0; }
  } else {
    if (supP) b.trail.push({ x: b.x, y: b.y, z: b.z, l: 0.4, col: supP.col });
    if (b.z > 0 || b.vz > 0) { b.vz -= 9.8 * dt; b.z += b.vz * dt; if (b.z <= 0) { b.z = 0; if (Math.abs(b.vz) > 1.5) { b.vz = -b.vz * 0.4; b.vx *= 0.6; b.vy *= 0.6; } else b.vz = 0; } }
    if (b.z <= 0.02) { const f = Math.exp(-0.62 * dt); b.vx *= f; b.vy *= f; }
  }
  if (frameHit(b, px, py)) return;
  for (const t of b.trail) t.l -= dt; b.trail = b.trail.filter(t => t.l > 0);
  const sp = Math.hypot(b.vx, b.vy);
  if (b.shot && sp < 7 && !b.shot.special) b.shot = null;
  if (b.flight && sp < 2.5) b.flight = null;

  // special shot vs keeper
  if (b.shot) {
    const g = gkOf(1 - b.shot.team);
    if (g && b.shot.special && !b.shot.clashed && !b.shot.unstoppable && Math.abs(b.x - g.x) < 11) {
      b.shot.clashed = true;
      const kid = pickTech(g, 'keep'); if (kid) { startClash(g, kid); return; }
    }
    if (g && !b.shot.checked && !b.shot.unstoppable && ((px - g.x) * (b.x - g.x) <= 0)) {
      b.shot.checked = true;
      const dy = Math.abs(b.y - g.y), reach = 2.1;
      if (dy < reach && b.z < 2.7) {
        let sv = clamp(0.97 - (sp / config.shotPower - 17) * 0.033 - (dy / reach) * 0.42, 0.1, 0.93); if (b.shot.special) sv = 0.07;
        g.dive = 0.45; g.diveDir = Math.sign(b.y - g.y);
        if (Math.random() < sv) {
          sfx.save(); stats.saves++; feel.fire('medium', { stop: 0.06 }); world.hitmark(b.x, b.y, b.z + 0.3, '#ffffff', 1.4); world.fx('hit_blue', b.x, b.y, b.z + 0.3, 2.8);
          if (sp < 25) giveBall(g);
          else { b.vx *= -0.3; b.vy = rnd(-7, 7); b.vz = rnd(2, 5); b.lastTeam = g.team; b.shot = null; }
          return;
        }
      } else if (dy < reach + 1.2 && b.z < 2.7) { g.dive = 0.45; g.diveDir = Math.sign(b.y - g.y); }
    }
  }
  // magnet: a free ball that is slow and low enough curls into the nearest player's feet (stronger for the one you control)
  if (b.noPick <= 0 && b.z < 1.2 && !b.shot && !supP && sp < 16 * config.passPower && !b.setp) {
    let mp = null, mk = 0;
    for (const p of players) {
      if (p.kickCool > 0 || p.stun > 0 || p.dive > 0) continue;
      const R = isHuman(p.team) && p === ctrlOf(p.team) ? config.magnetR * 1.25 : config.magnetR, d = Math.hypot(p.x - b.x, p.y - b.y);
      if (d < R && 1 - d / R > mk) { mk = 1 - d / R; mp = p; }
    }
    if (mp) {
      const tx = mp.x + mp.fx * 0.7 - b.x, ty = mp.y + mp.fy * 0.7 - b.y, tl = Math.hypot(tx, ty) || 1, v = Math.max(sp, 5);
      const k = Math.min(1, Math.sqrt(mk) * config.magnetPull * dt);
      b.vx = lerp(b.vx, tx / tl * v + mp.vx * 0.5, k); b.vy = lerp(b.vy, ty / tl * v + mp.vy * 0.5, k);
    }
  }
  // pick up
  if (b.noPick <= 0 && b.z < 1.8) {
    let best = null, bd = 1.05;
    for (const p of players) {
      if (p.kickCool > 0 || p.stun > 0) continue;
      if (b.shot && p.role !== 'GK' && sp > 11 && !(b.shot.special === false && p.team !== b.shot.team && Math.random() < 0.02)) continue;
      if (b.shot && p.role === 'GK') continue;
      if (supP && p.team !== b.flight.team) continue;
      const d = Math.hypot(p.x - b.x, p.y - b.y); if (d < bd) { bd = d; best = p; }
    }
    if (best) {
      if (best.role !== 'GK' && sp > 14 * config.passPower && !supP) {
        let pd = 99; for (const o of players) if (o.team !== best.team) pd = Math.min(pd, dist(o, best));
        const miss = clamp((sp - 14 * config.passPower) * 0.035 / config.passPower * (1.5 - best.st.drib / 100) + (pd < 2 ? 0.12 : 0) + (b.z > 0.5 ? 0.1 : 0), 0, 0.6);
        if (Math.random() < miss) { stats.miss++; b.vx = b.vx * 0.3 + rnd(-3, 3); b.vy = b.vy * 0.3 + rnd(-3, 3); b.vz = rnd(0.5, 2.5); b.noPick = 0.25; best.kickCool = 0.3; b.flight = null; b.lastTeam = best.team; return; }
      }
      if (b.flight && b.flight.team === best.team && b.flight.offs && b.flight.offs.includes(best)) { offsideCall(best); return; }
      if (b.flight && b.flight.team === best.team) stats.passC[best.team]++;
      if (b.flight) { if (b.flight.team === best.team) addGauge(best.team, b.flight.through ? 9 : 5); else addGauge(best.team, 6); }
      const inZ = b.z, inSp = sp, cross = b.flight && b.flight.kind === 'lofted' && b.flight.team === best.team;
      if (best.role !== 'GK' && cross && inZ > 1.15 && Math.hypot((best.team === 0 ? FL : 0) - best.x, MID - best.y) < 20) {   // header shot
        best._trap = 'head'; best._trapT = 0.4; best.jumpT = 0; const gx = best.team === 0 ? FL + 0.6 : -0.6, ty = MID + rnd(-GH + 1, GH - 1);
        ball.z = inZ; kick(best, gx, ty, 25, -1.2); ball.shot = { team: best.team, power: 1.0, special: false, by: best, checked: false, clashed: false };
        sparks(b.x, b.y, inZ, 16, '#ffffff', 7, 0.35, 0.16); world.hitmark(b.x, b.y, inZ, '#ffffff', 1.2); stats.shots[best.team]++; return;
      }
      best._trap = best.role === 'GK' ? null : inZ > 1.25 ? 'head' : inZ > 0.75 ? 'chest' : inZ > 0.32 ? 'thigh' : inSp > 7 ? 'foot' : null;
      best._trapT = best._trap ? (best._trap === 'foot' ? 0.22 : 0.34) : 0;
      giveBall(best); if (best.role !== 'GK' || isHuman(best.team)) setCtrl(best.team, best);
      { const bi = inputs[best.team]; if (isHuman(best.team) && best === ctrlOf(best.team) && bi && bi.h.RT) { knock(best, bi.mx || best.fx, bi.my || best.fy, 6.5); best.kickCool = 0.15; } }
      return;
    }
  }
  for (const w of walls) {
    if (w.team === b.lastTeam || b.z > 2.6) continue;
    const d = (b.x - w.x) * w.nx + (b.y - w.y) * w.ny, lat = Math.abs(-(b.x - w.x) * w.ny + (b.y - w.y) * w.nx), vn = b.vx * w.nx + b.vy * w.ny;
    if (Math.abs(d) < 0.7 && lat < w.w / 2 && vn < 0) {
      b.vx -= 1.6 * vn * w.nx; b.vy -= 1.6 * vn * w.ny; b.vx *= 0.45; b.vy *= 0.45; b.vz = 3; b.shot = null; b.flight = null; b.lastTeam = w.team; feel.fire('medium'); sfx.tackle(); world.hitmark(b.x, b.y, 1, w.col, 2);
      for (let k = 0; k < 20; k++) particles.push({ x: b.x, y: b.y, z: 1, vx: rnd(-5, 5), vy: rnd(-5, 5), vz: rnd(1, 6), l: 0.6, max: 0.6, col: w.col, s: 0.2, g: 1 });
    }
  }
  for (const w of waves) { if (w.t < 0.4 && Math.hypot(b.x - w.x, b.y - w.y) < w.r + 0.5 && b.lastTeam !== w.team) { b.vx *= -0.25; b.vy *= -0.25; b.vz = 4; b.shot = null; b.flight = null; b.lastTeam = w.team; } }
  checkBounds();
}
// posts and crossbar with swept sub-steps so a 35 m/s shot cannot tunnel (physics-tuning: CCD)
const POST_R = 0.07 + 0.11;
function frameHit(b, px, py) {
  if (state === 'goal') return false;
  const near = Math.min(Math.abs(b.x), Math.abs(b.x - FL), Math.abs(px), Math.abs(px - FL));
  if (near > 2) return false;
  const n = Math.max(1, Math.ceil(Math.hypot(b.x - px, b.y - py) / 0.05));
  for (let i = 1; i <= n; i++) {
    const x = px + (b.x - px) * i / n, y = py + (b.y - py) * i / n;
    for (const gx of [0, FL]) {
      if (Math.abs(x - gx) > 0.6) continue;
      for (const gy of [MID - GH, MID + GH]) {
        const dx = x - gx, dy = y - gy, d = Math.hypot(dx, dy);
        if (d < POST_R && b.z < GZ) return bounce(b, x, y, dx / (d || 1), dy / (d || 1), 'xy');
      }
      if (y > MID - GH && y < MID + GH) {
        const dx = x - gx, dz = b.z - GZ, d = Math.hypot(dx, dz);
        if (d < POST_R) return bounce(b, x, y, dx / (d || 1), dz / (d || 1), 'xz');
      }
    }
  }
  return false;
}
function bounce(b, x, y, nx, ny, plane) {
  b.x = x; b.y = y;
  if (plane === 'xy') {
    const vn = b.vx * nx + b.vy * ny; if (vn >= 0) return false;
    b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; b.x += nx * 0.02; b.y += ny * 0.02;
  } else {
    const vn = b.vx * nx + b.vz * ny; if (vn >= 0) return false;
    b.vx -= 1.6 * vn * nx; b.vz -= 1.6 * vn * ny; b.x += nx * 0.02; b.z += ny * 0.02;
  }
  b.vx *= 0.8; b.vy *= 0.8;
  b.shot = null;
  b.flight = null; stats.post = (stats.post || 0) + 1;
  sfx.post(); feel.fire('medium', { stop: 0.07 }); world.hitmark(b.x, b.y, Math.max(0.3, b.z), '#ffffff', 1.8); world.fx('hit_blue', b.x, b.y, Math.max(0.3, b.z), 2.4);
  return true;
}
function checkBounds() {
  const b = ball;
  if (state === 'goal') { if (b.x > FL + 2) { b.x = FL + 2; b.vx = 0; } if (b.x < -2) { b.x = -2; b.vx = 0; } b.y = clamp(b.y, MID - GH + 0.3, MID + GH - 0.3); b.z = Math.min(b.z, GZ - 0.3); return; }
  if (b.x > FL || b.x < 0) {
    const right = b.x > FL;
    if (Math.abs(b.y - MID) < GH && b.z < GZ) { lastShotSpecial = !!(b.shot && b.shot.special); goal(right ? 0 : 1); return; }
    const defTeam = right ? 1 : 0;
    if (b.lastTeam !== defTeam) { const g = gkOf(defTeam); if (g) { g.x = right ? FL - 5 : 5; g.y = MID + (b.y < MID ? -6 : 6); restart(g, g.x, g.y, 'gk'); } }
    else {
      const att = 1 - defTeam, cy = b.y < MID ? 1 : FW - 1, cx = right ? FL - 1 : 1;
      const t = players.filter(p => p.team === att && p.role !== 'GK').sort((a, c) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(c.x - cx, c.y - cy))[0];
      t.x = cx; t.y = cy; restart(t, cx, cy, 'corner');
    }
    return;
  }
  if (b.y < 0 || b.y > FW) {
    const team = 1 - b.lastTeam, ty = b.y < 0 ? 0.6 : FW - 0.6, tx = clamp(b.x, 2, FL - 2);
    const t = players.filter(p => p.team === team && p.role !== 'GK').sort((a, c) => Math.hypot(a.x - tx, a.y - ty) - Math.hypot(c.x - tx, c.y - ty))[0];
    t.x = tx; t.y = ty; restart(t, tx, ty, 'throw');
  }
}
function restart(p, x, y, kind) {
  const far = kind === 'fk' || kind === 'corner' || kind === 'pk' ? 9.15 : 6;
  for (const q of players) { if (q !== p && q.team !== p.team && q.role !== 'GK' && dist(q, p) < far) { const dx = q.x - p.x, dy = q.y - p.y, l = Math.hypot(dx, dy) || 1; q.x = clamp(p.x + dx / l * far, 1, FL - 1); q.y = clamp(p.y + dy / l * far, 1, FW - 1); } q.vx = q.vy = 0; }
  ball.x = x; ball.y = y; ball.vx = ball.vy = ball.vz = 0; giveBall(p); p.fx = (MID - p.y) / Math.max(1, Math.abs(MID - p.y)) * 0.3 + TEAM[p.team].dir; const n = Math.hypot(p.fx, p.fy) || 1; p.fx /= n; p.fy /= n; p.hold = 0;
  if (p.role !== 'GK') setCtrl(p.team, p);
  ball.setp = kind || 'throw'; p.think = kind === 'pk' ? 1.4 : 0.9;
  state = 'restart'; stT = kind === 'fk' || kind === 'pk' ? 1.2 : 0.6; resetActs();
}
function setPiece(team, x, y, kind) {
  const pool = players.filter(q => q.team === team && (kind === 'gk' ? q.role === 'GK' : q.role !== 'GK'));
  const t = pool.sort((a, c) => Math.hypot(a.x - x, a.y - y) - Math.hypot(c.x - x, c.y - y))[0];
  t.x = x; t.y = y; restart(t, x, y, kind);
}
function offsideCall(p) { stats.offside++; sfx.whistle(); showBanner('OFFSIDE', '#ffd23d', 1.3); setPiece(1 - p.team, clamp(p.x, 2, FL - 2), clamp(p.y, 2, FW - 2), 'fk'); }
function inBox(team, x, y) { return team === 0 ? (x < 15 && Math.abs(y - MID) < 17) : (x > FL - 15 && Math.abs(y - MID) < 17); }
function foul(by, victim, card) {
  stats.foul++;
  sfx.whistle(); victim.stun = 0.8;
  if (card) { by.cards++; if (by.cards >= 2) { showBanner('RED CARD', '#ff3b3b', 1.6); sendOff(by); } else showBanner('YELLOW CARD', '#ffd23d', 1.4); }
  else showBanner('FOUL', '#ffffff', 1.0);
  addGauge(victim.team, 8);
  if (inBox(by.team, victim.x, victim.y)) {
    const px = victim.team === 0 ? FL - 11 : 11;
    for (const q of players) { if (q === victim || q.role === 'GK') continue; if (inBox(by.team, q.x, q.y)) { q.x = victim.team === 0 ? FL - 18 : 18; } }
    const g = gkOf(by.team); if (g) { g.x = by.team === 0 ? 0.8 : FL - 0.8; g.y = MID; }
    stats.pk++; victim.x = px; victim.y = MID; setTimeout(() => showBanner('PENALTY', '#ffffff', 1.2), 1100); restart(victim, px, MID, 'pk');
  } else restart(victim, clamp(victim.x, 2, FL - 2), clamp(victim.y, 2, FW - 2), 'fk');
}
function sendOff(p) { players = players.filter(q => q !== p); for (const t of [0, 1]) if (ctrlOf(t) === p) setCtrl(t, nearestCtrl(t)); }
let lastShotSpecial = false, lastKicker = null;
const CELEBS = ['arms', 'slide', 'jump', 'plane', 'point'];   // goal celebrations, one per player
function goal(team) {
  score[team]++; lastScorer = team; if (lastShotSpecial) stats.spGoals++; addGauge(1 - team, 20);
  const scorer = (ball.shot && ball.shot.by && ball.shot.by.team === team) ? ball.shot.by : (lastKicker && lastKicker.team === team ? lastKicker : null);
  ball.vx *= 0.25; ball.vy *= 0.25; ball.shot = null; ball.flight = null; goalFlash = true;
  world.flash && world.flash(team === 0 ? FL : 0, MID, 1.5, TEAM[team].col, 140, 0.8);
  sparks(team === 0 ? FL - 0.5 : 0.5, MID, 1.2, 90, TEAM[team].col, 16, 0.9, 0.32, 1);
  for (const q of players) { q.celeb = null; q.cheer = 0; q.slump = 0; }
  if (scorer && players.includes(scorer)) {
    scorer.celeb = { type: CELEBS[scorer.look && scorer.look.celeb != null ? scorer.look.celeb : scorer.i % CELEBS.length], t: 0 };
    for (const q of players) if (q !== scorer && q.role !== 'GK') { if (q.team === team) q.cheer = 1; else q.slump = 1; }
  }
  state = 'goal'; stT = 2.8; sfx.goal(); feel.fire('large', { col: TEAM[team].col, stop: 0.15 }); world.netBulge(team === 0 ? 1 : 0);
  { const gx = team === 0 ? FL - 1 : 1; world.fx('confetti', gx, MID - 2.5, 0, 9, { anchor: 'ground' }); world.fx('confetti', gx, MID + 2.5, 0, 9, { anchor: 'ground' }); world.fx(team === 0 ? 'shockwave_blue' : 'shockwave_orange', gx, MID, 1.2, 8); } world.hitmark(team === 0 ? FL : 0, MID + clamp(ball.y - MID, -GH, GH), 1, TEAM[team].col, 3.5); showBanner('GOAL', TEAM[team].col, 2.4);
  for (let k = 0; k < 120; k++) particles.push({ x: team === 0 ? FL : 0, y: MID + rnd(-GH, GH), z: rnd(0, 2.5), vx: rnd(-8, 8), vy: rnd(-8, 8), vz: rnd(2, 10), l: rnd(0.8, 1.8), max: 1.8, col: k % 3 ? TEAM[team].col : '#ffffff', s: rnd(0.15, 0.3), g: 1 });
}
// ---- light and particle bursts (派手な光と粒子) ----
function sparks(x, y, z, n, col, spd = 9, life = 0.5, size = 0.22, grav = 0) {
  for (let k = 0; k < n; k++) {
    const a = Math.random() * 6.283, e = rnd(-0.6, 1.2), v = spd * rnd(0.45, 1);
    particles.push({ x, y, z, vx: Math.cos(a) * Math.cos(e) * v, vy: Math.sin(a) * Math.cos(e) * v, vz: Math.sin(e) * v, l: rnd(life * 0.5, life), max: life, col: k % 4 ? col : '#ffffff', s: rnd(size * 0.5, size), g: grav });
  }
}
function chargeFx(sp, dt) {  // energy streams into the player, embers rise from the circle
  const p = sp.p, col = sp.tech.col, k = sp.t / sp.dur;
  for (let n = k < 0.55 ? Math.floor(dt * 110 + Math.random()) : 0; n > 0; n--) {   // gathering stops when the leap starts
    const a = Math.random() * 6.283, e = rnd(-0.5, 1.1), r = rnd(2.2, 3.6), T = rnd(0.28, 0.4);
    const x = p.x + Math.cos(a) * Math.cos(e) * r, y = p.y + Math.sin(a) * Math.cos(e) * r, z = 1.0 + Math.sin(e) * r * 0.7;
    particles.push({ x, y, z, vx: (p.x - x) / T, vy: (p.y - y) / T, vz: (1.0 - z) / T, l: T, max: T, col: Math.random() < 0.15 ? '#ffffff' : col, s: rnd(0.06, 0.13) });
  }
  for (let n = Math.floor(dt * (30 + 60 * k) + Math.random()); n > 0; n--) {
    const a = Math.random() * 6.283, r = rnd(1.2, 2.6);
    particles.push({ x: p.x + Math.cos(a) * r, y: p.y + Math.sin(a) * r, z: 0.05, vx: -Math.cos(a) * 0.6, vy: -Math.sin(a) * 0.6, vz: rnd(2.5, 6), l: rnd(0.5, 0.9), max: 0.9, col, s: rnd(0.08, 0.16) });
  }
  if (k > 0.82 && !sp._pre) { sp._pre = true; world.flash && world.flash(p.x, p.y, 1.2, col, 30, 0.25); }   // the light swells just before release
}
function updateFx(dt) {
  fxCore(dt);
  for (const w of waves) { w.t += dt; w.r = Math.min(w.max, w.r + dt * 22); } waves = waves.filter(w => w.t < 0.7);
  for (const w of walls) w.t -= dt; walls = walls.filter(w => w.t > 0);
  if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
  denyT = Math.max(0, denyT - dt);
}
function fxCore(dt) {   // particles and pose timers (the online guest runs this part locally)
  for (const p of players) { if (p._trapT > 0) p._trapT -= dt; if (p._finT > 0) p._finT -= dt; if (p.celeb) p.celeb.t += dt; }
  for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; if (q.g) q.vz -= 9.8 * dt; q.l -= dt; }
  particles = particles.filter(q => q.l > 0 && q.z > -0.5);
  if (particles.length > 1400) particles.splice(0, particles.length - 1400);
}
// broadcast follow (camera-systems + Sakurai 061): deadzone around the focus, eased look-ahead toward
// the attacking direction and ball travel, height never followed, exponential smoothing.
const camFocus = { x: 50, y: MID, lead: 0 };
function camUpdate(dt) {
  const dzx = 5, dzy = 4;
  const ox = ball.x - camFocus.x, oy = ball.y - camFocus.y;
  if (Math.abs(ox) > dzx) camFocus.x += ox - Math.sign(ox) * dzx;
  if (Math.abs(oy) > dzy) camFocus.y += oy - Math.sign(oy) * dzy;
  const pt = possTeam();
  const leadGoal = pt >= 0 ? TEAM[pt].dir * 7 : 0;
  camFocus.lead = lerp(camFocus.lead, clamp(leadGoal + ball.vx * 0.3, -12, 12), 1 - Math.exp(-1.5 * dt));
  const k = 1 - Math.exp(-4 * dt);
  cam.x = lerp(cam.x, clamp(camFocus.x + camFocus.lead, 18, 82), k);
  cam.ty = lerp(cam.ty, lerp(MID, camFocus.y, 0.55), k);
  cam.zoom = lerp(cam.zoom, 1, k);
}
function startMatch() { newMatch(); startBtn.hidden = true; gl.focus(); }
function endMatch() { state = 'end'; sfx.whistle(3); startBtn.hidden = false; startBtn.querySelector('b').textContent = 'もう一度'; }

// ---------- HUD (2D overlay) ----------
const JP = '"Hiragino Sans","Noto Sans JP","Yu Gothic",system-ui,sans-serif';
function rr(x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
function drawGaugeBar(t, x, y, w, h, alignRight) {
  const tc = t === mySide() && ctrl && ctrl.techs ? ctrl.techs.map(id => TECH[id].cost) : [], v = gauge[t], T = TEAM[t], ready = t === mySide() ? (ctrl && ctrl.techs || []).some(id => techUsable(ctrl, id)) : v >= 50, pulse = 0.5 + 0.5 * Math.sin(performance.now() / 120);
  let ox = x; if (t === mySide() && denyT > 0) ox += Math.sin(denyT * 80) * 5;
  rr(ox, y, w, h, h / 2); ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  const fw = w * v / 100; ctx.save(); rr(ox, y, w, h, h / 2); ctx.clip();
  const g = ctx.createLinearGradient(ox, 0, ox + w, 0); g.addColorStop(0, T.dark); g.addColorStop(1, T.col);
  ctx.fillStyle = g; if (alignRight) ctx.fillRect(ox + w - fw, y, fw, h); else ctx.fillRect(ox, y, fw, h);
  if (ready) { ctx.fillStyle = `rgba(255,255,255,${0.15 + 0.25 * pulse})`; if (alignRight) ctx.fillRect(ox + w - fw, y, fw, h); else ctx.fillRect(ox, y, fw, h); }
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  for (const c of tc) { const cx = alignRight ? ox + w - w * c / 100 : ox + w * c / 100; ctx.fillRect(cx - 1, y - 3, 2, h + 6); }
  if (ready) { rr(ox - 2, y - 2, w + 4, h + 4, h / 2 + 2); ctx.strokeStyle = `rgba(255,255,255,${0.4 + 0.5 * pulse})`; ctx.lineWidth = 2; ctx.stroke(); }
}
function drawHUD() {
  const x0 = 20, y0 = 16, h = 34; const min = Math.min(90, Math.floor((1 - timeLeft / MATCH) * 90));
  rr(x0, y0, 262, h, 6); ctx.fillStyle = 'rgba(19,24,36,0.86)'; ctx.fill();
  ctx.fillStyle = TEAM[0].col; ctx.fillRect(x0, y0, 6, h); ctx.fillStyle = TEAM[1].col; ctx.fillRect(x0 + 182, y0, 6, h);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#fff'; ctx.font = '800 15px system-ui,sans-serif';
  ctx.fillText(TEAMNAME[0].short, x0 + 14, y0 + h / 2 + 1); ctx.textAlign = 'right'; ctx.fillText(TEAMNAME[1].short, x0 + 174, y0 + h / 2 + 1);
  ctx.textAlign = 'center'; ctx.font = '800 18px system-ui,sans-serif'; ctx.fillText(`${score[0]} - ${score[1]}`, x0 + 94, y0 + h / 2 + 1);
  ctx.font = '700 15px ui-monospace,monospace'; ctx.fillStyle = '#cfd8e3'; ctx.fillText(`${min}'`, x0 + 226, y0 + h / 2 + 1);
  const cine = state === 'special' || state === 'clash' || (state === 'goal' && players.some(q => q.celeb));   // the celebration close-up gets a clean frame
  if (!cine) { if (!(touch.st.enabled && W < 600)) drawRadar(); drawCtrlInfo(); if (!touch.st.enabled) drawTechs(); drawCtrlLabel(); }
  const gw = W < 600 ? W * 0.5 - 30 : Math.min(260, W * 0.22);
  if (!touch.st.enabled) { drawGaugeBar(0, 24, H - 38, gw, 14, false); drawGaugeBar(1, W - 24 - gw, H - 38, gw, 14, true); }
  else {
    const nar = W < 600, w0 = nar ? W / 2 - 30 : 262, w1 = nar ? W / 2 - 30 : 160;
    drawGaugeBar(0, 20, 62, w0, 12, false); drawGaugeBar(1, W - 20 - w1, nar ? 62 : 26, w1, 12, true);
  }
}
function drawCtrlLabel() {
  if (!ctrl) return;
  const h = world.project(ctrl.x, ctrl.y, 2.6); if (!h) return;
  if (charging) {
    const bw = Math.max(96, 2.6 * h.s), bh = Math.max(9, 0.18 * h.s);
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(h.x - bw / 2, h.y - bh - 6, bw, bh);
    const b = act ? act.b : 'X';
    ctx.fillStyle = b === 'X' ? (charge > 0.85 ? '#ff5a3d' : '#ffd23d') : b === 'A' ? '#5ab9fc' : b === 'B' ? '#c39bff' : '#6dffa1';
    ctx.fillRect(h.x - bw / 2, h.y - bh - 6, bw * charge, bh);
    if (act && act.b !== 'X' && curI) { // where the gauge should stop for the receiver it is pointing at
      const pl = passPlan(ctrl, curI, act.b, charge, act.loft);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(h.x - bw / 2 + bw * pl.ideal - 1.5, h.y - bh - 10, 3, bh + 8);
    }
  } else {
    ctx.font = `700 12px ${JP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(ctrl.name, h.x + 1, h.y - 5); ctx.fillStyle = '#fff'; ctx.fillText(ctrl.name, h.x, h.y - 6);
  }
}
function drawTechs() {
  if (!ctrl || !ctrl.techs) return; const x = 24, w = W < 600 ? W * 0.5 - 30 : Math.min(260, W * 0.22), rh = 24, y0 = H - 38 - 12 - rh * 3;
  ctrl.techs.forEach((id, i) => {
    const t = TECH[id], y = y0 + i * rh, ok = techUsable(ctrl, id), fits = techFits(ctrl, id), afford = gauge[ctrl.team] >= t.cost;
    let ox = x; if (denyT > 0 && denySlot === i + 1) ox += Math.sin(denyT * 80) * 4;
    ctx.globalAlpha = ok ? 1 : fits || afford ? 0.55 : 0.32;
    rr(ox, y, w, rh - 4, 5); ctx.fillStyle = ok ? 'rgba(19,24,36,0.9)' : 'rgba(12,18,28,0.6)'; ctx.fill();
    ctx.fillStyle = t.col; ctx.fillRect(ox, y, 4, rh - 4);
    rr(ox + 10, y + 2, 16, 16, 4); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '800 11px system-ui'; ctx.fillText(i + 1, ox + 18, y + 10.5);
    ctx.textAlign = 'left'; ctx.font = `700 13px ${JP}`; ctx.fillStyle = '#fff'; ctx.fillText(t.name, ox + 34, y + 10.5);
    ctx.textAlign = 'right'; ctx.font = '700 11px ui-monospace,monospace'; ctx.fillStyle = afford ? t.col : '#8a97a6'; ctx.fillText(t.cost, ox + w - 8, y + 10.5);
    if (ok) { rr(ox, y, w, rh - 4, 5); ctx.strokeStyle = t.col; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.globalAlpha = 1;
  });
}
function drawRadar() {
  const narrow = W < 600;
  const rw = narrow ? W * 0.36 : Math.min(190, W * 0.16), rh = rw * FW / FL, x = narrow ? W - rw - 24 : W / 2 - rw / 2, y = narrow ? H - 38 - rh - 16 : H - rh - 10;
  rr(x - 4, y - 4, rw + 8, rh + 8, 6); ctx.fillStyle = 'rgba(8,12,18,0.6)'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(x, y, rw, rh);
  ctx.beginPath(); ctx.moveTo(x + rw / 2, y); ctx.lineTo(x + rw / 2, y + rh); ctx.stroke();
  ctx.strokeRect(x, y + rh * (MID - 17) / FW, rw * 15 / FL, rh * 34 / FW); ctx.strokeRect(x + rw * (FL - 15) / FL, y + rh * (MID - 17) / FW, rw * 15 / FL, rh * 34 / FW);
  for (const p of players) { ctx.beginPath(); ctx.arc(x + p.x / FL * rw, y + p.y / FW * rh, p === ctrl ? 4 : 3, 0, 7); ctx.fillStyle = p.role === 'GK' ? TEAM[p.team].gk : TEAM[p.team].col; ctx.fill(); if (p === ctrl) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.stroke(); } }
  ctx.beginPath(); ctx.arc(x + clamp(ball.x, 0, FL) / FL * rw, y + clamp(ball.y, 0, FW) / FW * rh, 2.5, 0, 7); ctx.fillStyle = '#fff'; ctx.fill();
}
function drawCtrlInfo() {
  if (!ctrl || W < 600) return; const rw = Math.min(190, W * 0.16), rh = rw * FW / FL, w = rw, x = W / 2 - w / 2, y = H - rh - 10 - 36;
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `800 14px ${JP}`; ctx.fillStyle = '#fff';
  ctx.fillText(`${ctrl.num}  ${ctrl.name}`, x, y + 8); ctx.textAlign = 'right'; ctx.fillStyle = '#9fb2c6'; ctx.font = '700 12px system-ui'; ctx.fillText(ctrl.pos, x + w, y + 8);
  rr(x, y + 20, w, 6, 3); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fill();
  rr(x, y + 20, w * ctrl.sta / 100, 6, 3); ctx.fillStyle = ctrl.sta > 50 ? '#5de08a' : ctrl.sta > 25 ? '#ffd23d' : '#ff5a3d'; ctx.fill();
}
function drawSpecial() {
  const sp = special, k = sp.t / sp.dur, T = TEAM[sp.p.team];
  ctx.fillStyle = `rgba(0,0,0,${0.22 * Math.min(1, k * 5)})`; ctx.fillRect(0, 0, W, H);
  ctx.save(); ctx.translate(W / 2, H / 2); ctx.strokeStyle = 'rgba(255,255,255,0.16)'; ctx.lineWidth = 2;
  for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2 + ((i * 7) % 5) * 0.02; const r0 = Math.min(W, H) * 0.32 + ((i * 37 + sp.t * 900) % 120); ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); ctx.lineTo(Math.cos(a) * W, Math.sin(a) * W); ctx.stroke(); }
  ctx.restore();
  drawCutIn(sp, k);
  const slide = clamp((k - 0.12) * 4, 0, 1), out = k > 0.85 ? (k - 0.85) / 0.15 : 0;
  ctx.save(); ctx.translate(W / 2, H * 0.78); ctx.rotate(-0.08);
  const bw = W * 1.4, bh = Math.min(110, H * 0.15);
  const g = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0); g.addColorStop(0, T.dark); g.addColorStop(0.5, (sp.tech && sp.tech.col) || T.col); g.addColorStop(1, T.dark);
  ctx.globalAlpha = 1 - out; ctx.fillStyle = g; ctx.fillRect(-bw / 2 + (1 - slide) * bw, -bh / 2, bw, bh);
  ctx.fillStyle = '#fff'; ctx.fillRect(-bw / 2 + (1 - slide) * bw, -bh / 2 - 4, bw, 3); ctx.fillRect(-bw / 2 + (1 - slide) * bw, bh / 2 + 1, bw, 3);
  const fs = Math.min(76, W / 10); ctx.font = `900 italic ${fs}px ${JP}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tx = (1 - slide) * W * 0.6 + (k > 0.3 ? (k - 0.3) * -60 : 0);
  ctx.lineWidth = fs * 0.12; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.strokeText(sp.name, tx, 4); ctx.fillStyle = '#fff'; ctx.fillText(sp.name, tx, 4);
  ctx.restore(); ctx.globalAlpha = 1;
}
// anime cut-in: a white flash, then a slanted panel with the player's face slams in from the right,
// pushes in slowly while speed lines stream behind, and leaves to the left before the shot fires
function drawCutIn(sp, k) {
  const t = sp.t, T = TEAM[sp.p.team], col = (sp.tech && sp.tech.col) || T.col;
  if (t < 0.07) { ctx.fillStyle = `rgba(255,255,255,${0.85 * (1 - t / 0.07)})`; ctx.fillRect(0, 0, W, H); }
  const inK = clamp(t / 0.12, 0, 1), e = 1 - Math.pow(1 - inK, 3), outK = clamp((k - 0.4) / 0.12, 0, 1);   // out by mid-way: the wind-up and leap play in the open
  if (outK >= 1) return;
  const ph = Math.min(H * 0.34, 280), bw = W * 1.3, off = (1 - e) * W * 1.2 - outK * outK * W * 1.4;
  ctx.save(); ctx.translate(W / 2 + off, H * 0.36); ctx.rotate(-0.07);
  ctx.beginPath(); ctx.rect(-bw / 2, -ph / 2, bw, ph); ctx.save(); ctx.clip();
  ctx.fillStyle = T.dark; ctx.fillRect(-bw / 2, -ph / 2, bw, ph);
  for (let i = 0; i < 46; i++) {  // speed lines streaming right to left
    const y = ((i * 53) % ph) - ph / 2, len = 80 + (i * 71) % 220, x = bw / 2 - ((i * 197 + t * 2600) % (bw + len));
    ctx.fillStyle = i % 3 ? `rgba(255,255,255,0.16)` : col; ctx.globalAlpha = i % 3 ? 1 : 0.55; ctx.fillRect(x, y, len, 1 + (i % 4)); ctx.globalAlpha = 1;
  }
  const img = sp.portrait;
  if (img) { const z = 1 + t * 0.07, h = ph * 1.18 * z, w = h * img.width / img.height; ctx.drawImage(img, -w * 0.58, -h * 0.5, w, h); }
  ctx.restore();
  ctx.lineWidth = 7; ctx.strokeStyle = '#111'; ctx.beginPath(); ctx.moveTo(-bw / 2, -ph / 2); ctx.lineTo(bw / 2, -ph / 2); ctx.moveTo(-bw / 2, ph / 2); ctx.lineTo(bw / 2, ph / 2); ctx.stroke();
  ctx.lineWidth = 3; ctx.strokeStyle = '#fff'; ctx.stroke();
  const fs = Math.min(40, W / 22); ctx.font = `900 italic ${fs}px ${JP}`; ctx.textAlign = 'right'; ctx.textBaseline = 'alphabetic';
  const label = `${sp.p.num} ${sp.p.name}`, lx = Math.min(bw / 2, W / 2) - fs * 0.8, ly = ph / 2 - fs * 0.45;
  ctx.lineWidth = fs * 0.16; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.strokeText(label, lx, ly); ctx.fillStyle = '#fff'; ctx.fillText(label, lx, ly);
  ctx.restore();
}
function drawClash() {
  const c = clash; ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, 0, W, H);
  const bw = Math.min(620, W * 0.8), bh = 26, x = W / 2 - bw / 2, y = H * 0.74;
  const mid = x + bw / 2 + bw / 2 * (c.v / 100);
  rr(x, y, bw, bh, bh / 2); ctx.fillStyle = '#000'; ctx.fill();
  ctx.save(); rr(x, y, bw, bh, bh / 2); ctx.clip();
  ctx.fillStyle = TEAM[0].col; ctx.fillRect(x, y, mid - x, bh); ctx.fillStyle = TEAM[1].col; ctx.fillRect(mid, y, x + bw - mid, bh);
  ctx.restore();
  ctx.fillStyle = '#fff'; ctx.fillRect(mid - 3, y - 10, 6, bh + 20);
  const fs = Math.min(42, W / 17); ctx.font = `900 italic ${fs}px ${JP}`; ctx.textBaseline = 'middle';
  const userAtt = c.att === 0, left = userAtt ? c.shotName : c.name, right = userAtt ? c.name : c.shotName;
  const lc = userAtt ? c.scol : c.kcol, rc = userAtt ? c.kcol : c.scol;
  ctx.lineWidth = fs * 0.12; ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.textAlign = 'left'; ctx.strokeText(left, x, y - fs * 0.9); ctx.fillStyle = lc || TEAM[0].lite; ctx.fillText(left, x, y - fs * 0.9);
  ctx.textAlign = 'right'; ctx.strokeText(right, x + bw, y - fs * 0.9); ctx.fillStyle = rc || TEAM[1].lite; ctx.fillText(right, x + bw, y - fs * 0.9);
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 60), ks = 52 + pulse * 8;
  rr(W / 2 - ks / 2, y + bh + 24, ks, ks, 10); ctx.fillStyle = '#fff'; ctx.fill();
  const cy = y + bh + 24 + ks / 2;
  if (input.device === 'kbm') { // mouse with the left button lit: click to mash
    rr(W / 2 - ks * 0.24, cy - ks * 0.34, ks * 0.48, ks * 0.68, ks * 0.22); ctx.strokeStyle = '#111'; ctx.lineWidth = 3; ctx.stroke();
    ctx.save(); rr(W / 2 - ks * 0.24, cy - ks * 0.34, ks * 0.48, ks * 0.68, ks * 0.22); ctx.clip(); ctx.fillStyle = '#5ab9fc'; ctx.fillRect(W / 2 - ks * 0.24, cy - ks * 0.34, ks * 0.24, ks * 0.28); ctx.restore();
  } else { const mk = input.device === 'pad' ? 'A' : '●'; ctx.fillStyle = input.device === 'pad' ? '#2f8f3a' : '#111'; ctx.textAlign = 'center'; ctx.font = `900 ${ks * 0.55}px system-ui,sans-serif`; ctx.fillText(mk, W / 2, cy + 2); }
  rr(x, y + bh + 8, bw * (1 - c.t / c.dur), 4, 2); ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fill();
}
function drawBanner() {
  if (!banner) return;
  if (banner.text !== 'GOAL') {
    const a = Math.min(1, banner.t * 4, (banner.max - banner.t) * 8);
    ctx.save(); ctx.globalAlpha = a; ctx.font = `900 italic 26px ${JP}`; const w = ctx.measureText(banner.text).width + 56, x = W / 2 - w / 2, y = H * 0.16;
    rr(x, y, w, 46, 8); ctx.fillStyle = 'rgba(19,24,36,0.86)'; ctx.fill(); ctx.fillStyle = banner.col; ctx.fillRect(x, y + 40, w, 6);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(banner.text, W / 2, y + 21); ctx.restore(); return;
  }
  const k = 1 - banner.t / banner.max, a = Math.min(1, banner.t * 3), sc = 1 + Math.max(0, 0.25 - k) * 2;
  ctx.save(); ctx.translate(W / 2, H * 0.42); ctx.scale(sc, sc); ctx.globalAlpha = a;
  const fs = Math.min(150, W / 6); ctx.font = `900 italic ${fs}px system-ui,sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = fs * 0.1; ctx.strokeStyle = '#fff'; ctx.strokeText(banner.text, 0, 0); ctx.fillStyle = banner.col; ctx.fillText(banner.text, 0, 0);
  ctx.restore(); ctx.globalAlpha = 1;
}
function drawTitle() {
  ctx.fillStyle = 'rgba(10,13,20,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  const fs = Math.min(84, W / 9);
  ctx.font = `400 ${fs}px "Dela Gothic One", ${JP}`;
  ctx.save(); ctx.translate(W / 2, H * 0.15); ctx.transform(1, 0, -0.12, 1, 0, 0);
  ctx.lineWidth = fs * 0.14; ctx.lineJoin = 'round'; ctx.strokeStyle = '#0a0d14'; ctx.strokeText('超撃フットボール', 0, 0);
  const g = ctx.createLinearGradient(-fs * 4, 0, fs * 4, 0); g.addColorStop(0, '#5ab9fc'); g.addColorStop(0.55, '#e9edf3'); g.addColorStop(1, '#ff6a3d');
  ctx.fillStyle = g; ctx.fillText('超撃フットボール', 0, 0);
  ctx.restore();
}
function drawEnd() {
  ctx.fillStyle = 'rgba(6,9,14,0.7)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const fs = Math.min(120, W / 7); ctx.font = `900 ${fs}px system-ui,sans-serif`;
  ctx.fillStyle = TEAM[0].col; ctx.fillText(score[0], W / 2 - fs * 0.9, H * 0.42);
  ctx.save(); ctx.font = `800 22px ${JP}`; ctx.fillStyle = '#cfd8e3'; ctx.fillText(TEAMNAME[0].name, W / 2 - fs * 0.9, H * 0.42 + fs * 0.7); ctx.fillText(TEAMNAME[1].name, W / 2 + fs * 0.9, H * 0.42 + fs * 0.7); ctx.restore();
  ctx.fillStyle = '#667'; ctx.fillText('-', W / 2, H * 0.42);
  ctx.fillStyle = TEAM[1].col; ctx.fillText(score[1], W / 2 + fs * 0.9, H * 0.42);
}
function aimInfo() {
  const I = curI; if (!I || !I.aim || !ctrl || !(state === 'play' || state === 'restart')) return null;
  const pt = I.aim, owner = ball.owner === ctrl;
  const info = { pt, col: '#ffffff' };
  if (owner) {
    if (act && act.b === 'X') {
      info.col = '#ffd23d';
      const gx = ctrl.team === 0 ? FL : 0, gy = MID + aimShot(ctrl, I) * (GH - 0.9);
      info.line = [{ x: ctrl.x, y: ctrl.y }, { x: gx, y: gy }]; info.shot = { x: gx, y: gy };
    } else if (act) {
      const pl = passPlan(ctrl, I, act.b, charge, act.loft);
      info.col = act.b === 'A' ? '#5ab9fc' : act.b === 'B' ? '#c39bff' : '#6dffa1';
      if (pl.t) info.recv = pl.t;
      info.line = [{ x: ctrl.x, y: ctrl.y }, pl.pt || (pl.t ? { x: pl.t.x, y: pl.t.y } : pt)];
    } else {
      const t = receiverAt(ctrl, pt, 7) || receiverAt(ctrl, pt, 20);
      if (t) info.recv = t;
    }
  }
  return info;
}

function render(dt) {
  gl.style.cursor = (state === 'play' || state === 'restart' || state === 'kickoff') && mouseAimOn() ? 'none' : 'default';
  world.render({ focus: dbgFocus, state, players, ball, ctrl, cam, shakeOff: feel.shake(), special, clash, particles, waves, walls, aim: aimInfo(), goalFlash, config }, dt);
  if (touch.st.enabled) {
    touch.setView({
      attack: !!(ctrl && possTeam() === mySide()),
      techs: ctrl && ctrl.techs ? ctrl.techs.map(id => ({ name: TECH[id].name, col: TECH[id].col, ok: techUsable(ctrl, id), fits: techFits(ctrl, id) })) : [],
      visible: state !== 'title' && state !== 'end',
      cine: state === 'special' || state === 'clash' || state === 'goal',
    });
  }
  hints.set(input.device, hintCtx());
  ctx.clearRect(0, 0, W, H);
  if (state === 'title') { drawTitle(); return; }
  drawHUD(); drawBanner();
  if (state === 'special') drawSpecial();
  if (state === 'clash') drawClash();
  if (state === 'end') drawEnd();
  feel.drawFlash(ctx, W, H);
}
function hintCtx() {
  if (state === 'title') return 'title';
  if (state === 'clash') return 'clash';
  if (!(state === 'play' || state === 'restart' || state === 'kickoff') || !ctrl) return 'none';
  if (ball.owner === ctrl) return ball.setp ? 'setpiece' : 'attack';
  if (possTeam() === mySide()) return 'none';
  return 'defence';
}

// ---------- online (P2P) ----------
// The host runs the match for both teams; the guest (team 1) sends its controls 60 times a second
// and draws the snapshots the host sends 30 times a second, filling the gaps by moving things along their velocity.
let netInit = true, specialSeq = 0, netStepN = 0, netAck = 0, netPing = 0, netCaches = new Map();
const guestQ = []; let lastGI = null;
const byUid = new Map();
const TECH_ID = new Map(Object.entries(TECH).map(([k, v]) => [v, k]));
const r3 = v => Math.round(v * 1000) / 1000;
const SKIP = new Set(['portrait', '_stunFx', 'follow', 'rot']);
function enc(v, d = 0) {
  if (v == null) return null;
  const ty = typeof v;
  if (ty === 'number') return Number.isFinite(v) ? r3(v) : 0;
  if (ty === 'string' || ty === 'boolean') return v;
  if (ty !== 'object' || d > 6) return undefined;
  if (v.uid != null && v.st && v.look) return { $p: v.uid };
  if (TECH_ID.has(v)) return { $t: TECH_ID.get(v) };
  if (Array.isArray(v)) return v.map(x => { const e = enc(x, d + 1); return e === undefined ? null : e; });
  const o = {}; for (const k in v) { if (SKIP.has(k)) continue; const e = enc(v[k], d + 1); if (e !== undefined) o[k] = e; }
  return o;
}
function dec(v) {
  if (v == null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(dec);
  if (v.$p != null) return byUid.get(v.$p) || null;
  if (v.$t != null) return TECH[v.$t] || null;
  const o = {}; for (const k in v) o[k] = dec(v[k]); return o;
}
const PSTATIC = new Set(['uid', 'st', 'look', 'name', 'num', 'pos', 'techs', 'team', 'role', 'bx', 'by', 'i', 'speed', 'cards', 'run', 'think']);
function packInput(I) {
  const h = {}, p = {}; for (const k in I.h) if (I.h[k]) h[k] = 1; for (const k in I.p) if (I.p[k]) p[k] = 1;
  return { mx: r3(I.mx), my: r3(I.my), rx: r3(I.rx), ry: r3(I.ry), h, p, start: I.start || guestStartReq, mash: I.mash, aim: I.aim ? { x: r3(I.aim.x), y: r3(I.aim.y) } : null, ta: I.touchActions, st: I.shotType, wheel: I.wheel || 0 };
}
function unpackInput(m) {
  return { mx: m.mx, my: m.my, rx: m.rx, ry: m.ry, h: m.h || {}, p: m.p || {}, start: !!m.start, mash: !!m.mash, aim: m.aim, touchActions: m.ta || [], shotType: m.st || null, wheel: m.wheel || 0 };
}
const idleInput = () => ({ mx: 0, my: 0, rx: 0, ry: 0, h: {}, p: {}, start: false, mash: false, aim: null, touchActions: [], shotType: null, wheel: 0 });
function takeGuestInput() {
  if (!guestQ.length) { const I = lastGI ? { ...lastGI, p: {}, start: false, mash: false, touchActions: [], shotType: null, wheel: 0 } : idleInput(); return I; }
  let I = guestQ.shift();
  while (guestQ.length > 3) {   // catching up: keep the newest held state, never lose a press
    const n = guestQ.shift(); for (const k in I.p) n.p[k] = 1;
    n.start = n.start || I.start; n.mash = n.mash || I.mash; n.shotType = n.shotType || I.shotType; I = n;
  }
  lastGI = I; return I;
}

// host: record what the guest must see happen (effects that follow a player or the ball are tracked by id)
let fxSeq = 0; const netFollows = [];
{
  const fx = world.fx;
  world.fx = (id, x, y, z, size, opts = {}) => {
    const h = fx(id, x, y, z, size, opts);
    if (netHosting()) {
      const n = ++fxSeq, o = {}; for (const k in opts) if (typeof opts[k] !== 'function') o[k] = opts[k];
      netEvs.push(['x', n, id, r3(x), r3(y), r3(z), r3(size), o, !!opts.follow, !!opts.rot]);
      if (opts.follow || opts.rot) netFollows.push({ n, h, follow: opts.follow, rot: opts.rot });
    }
    return h;
  };
  for (const k of ['hitmark', 'flash', 'netBulge']) { const f = world[k]; if (f) world[k] = (...a) => { netEv(['w', k, a]); return f(...a); }; }
}
function hostSnapshot() {
  const t0 = performance.now(), out = { t: 's', ack: netAck, sent: Date.now() };
  if (netInit) { netInit = false; netCaches = new Map(); out.init = players.map(p => { const o = {}; for (const k in p) { if (SKIP.has(k)) continue; const e = enc(p[k]); if (e !== undefined) o[k] = e; } return o; }); }
  const pd = {};
  for (const p of players) {
    let c = netCaches.get(p.uid); if (!c) { c = {}; netCaches.set(p.uid, c); }
    let d = null;
    for (const k in p) {
      if (PSTATIC.has(k) || SKIP.has(k)) continue;
      const e = enc(p[k]); if (e === undefined) continue;
      const s = e !== null && typeof e === 'object' ? JSON.stringify(e) : e;
      if (c[k] !== s) { c[k] = s; (d || (d = {}))[k] = e; }
    }
    if (d) pd[p.uid] = d;
  }
  out.p = pd; out.pl = players.map(p => p.uid);
  const hs = withSide(1, () => ({ c: ctrl ? ctrl.uid : null, charge: r3(charge), charging, act: act ? { b: act.b, loft: !!act.loft, t: r3(act.t) } : null, denyT: r3(denyT), denySlot }));
  out.g = { state, stT: r3(stT), score, gauge: gauge.map(r3), timeLeft: r3(timeLeft), halfDone, lastScorer, goalFlash: netGoalFlash, banner: enc(banner), special: enc(special), clash: enc(clash), walls: enc(walls), waves: enc(waves), ball: enc(ball), hs };
  netGoalFlash = false;
  const np = [];
  for (const q of particles) if (!q._n) { q._n = 1; np.push([r3(q.x), r3(q.y), r3(q.z), r3(q.vx), r3(q.vy), r3(q.vz), r3(q.l), r3(q.max), q.col, r3(q.s), q.g || 0]); }
  out.np = np;
  const fo = {};
  for (let i = netFollows.length - 1; i >= 0; i--) {
    const f = netFollows[i], pos = !f.h || f.h.dead ? null : f.follow ? f.follow() : { x: f.h.x, y: f.h.y, z: f.h.z };
    if (!pos) { fo[f.n] = 0; netFollows.splice(i, 1); continue; }
    fo[f.n] = [r3(pos.x), r3(pos.y), pos.z == null ? null : r3(pos.z), f.rot ? r3(f.rot()) : 0];
  }
  out.fo = fo; out.ev = netEvs; netEvs = [];
  net.send(out); netPerf.build = lerp(netPerf.build, performance.now() - t0, 0.1);
}
let netGoalFlash = false; const netPerf = { build: 0, apply: 0, lag: 0 };

// guest: apply what the host sent
const gFol = new Map();
let ballOff = null;
function guestApply(m) {
  const t0 = performance.now(); if (m.sent) netPerf.lag = lerp(netPerf.lag, Date.now() - m.sent, 0.1);
  try { guestApply2(m); } finally { netPerf.apply = lerp(netPerf.apply, performance.now() - t0, 0.1); }
}
function guestApply2(m) {
  if (m.ack) netPing = lerp(netPing || 0, performance.now() - m.ack, netPing ? 0.2 : 1);
  if (m.init) {
    byUid.clear();
    const list = m.init.map(o => { const p = {}; byUid.set(o.uid, p); return [p, o]; });
    for (const [p, o] of list) Object.assign(p, dec(o));
    players = list.map(([p]) => p); special = null; clash = null; particles = [];
  }
  if (!byUid.size) return;
  for (const uid in m.p) { const p = byUid.get(+uid); if (p) Object.assign(p, dec(m.p[uid])); }
  if (m.pl) players = m.pl.map(u => byUid.get(u)).filter(Boolean);
  const g = m.g;
  state = g.state; stT = g.stT; score = g.score; gauge = g.gauge; timeLeft = g.timeLeft; halfDone = g.halfDone; lastScorer = g.lastScorer; goalFlash = g.goalFlash;
  banner = dec(g.banner); walls = dec(g.walls) || []; waves = dec(g.waves) || [];
  Object.assign(ball, dec(g.ball)); if (!g.ball.shot) ball.shot = null; if (!g.ball.flight) ball.flight = null; if (!g.ball.owner) ball.owner = null;
  ballOff = ball.owner ? { x: ball.x - ball.owner.x, y: ball.y - ball.owner.y } : null;
  if (!g.special) special = null;
  else if (!special || special.k !== g.special.k) { special = dec(g.special); special.tech = TECH[special.id]; special.portrait = world.portrait && special.p ? world.portrait(special.p) : null; }
  else Object.assign(special, dec(g.special));
  clash = dec(g.clash);
  const h = g.hs; ctrl = h.c != null ? byUid.get(h.c) || null : null; charge = h.charge; charging = h.charging; act = h.act; denyT = h.denyT; denySlot = h.denySlot;
  for (const a of m.np) particles.push({ x: a[0], y: a[1], z: a[2], vx: a[3], vy: a[4], vz: a[5], l: a[6], max: a[7], col: a[8], s: a[9], g: a[10] });
  for (const n in m.fo) gFol.set(+n, m.fo[n]);
  for (const e of m.ev) {
    try {
      if (e[0] === 's') { if (sfxRaw[e[1]]) sfxRaw[e[1]](...e[2]); }
      else if (e[0] === 'f') feel.fire(e[1], e[2]);
      else if (e[0] === 'w') { if (world[e[1]]) world[e[1]](...e[2]); }
      else if (e[0] === 'x') {
        const [, n, id, x, y, z, size, o, fol, rot] = e, opts = { ...o };
        if (fol) opts.follow = () => { const v = gFol.get(n); if (v === 0) { gFol.delete(n); return null; } return v ? { x: v[0], y: v[1], z: v[2] == null ? undefined : v[2] } : { x, y, z }; };
        if (rot) opts.rot = () => { const v = gFol.get(n); return v ? v[3] : 0; };
        world.fx(id, x, y, z, size, opts);
      }
    } catch (err) { /* one bad effect must not stop the match */ }
  }
}
// guest: keep things moving between snapshots
function guestPredict(dt) {
  const moving = state === 'play' || state === 'goal';
  if (moving) for (const p of players) { p.x += p.vx * dt; p.y += p.vy * dt; p.anim += Math.hypot(p.vx, p.vy) * dt * 1.6; }
  if (ball.owner && ballOff) { ball.x = ball.owner.x + ballOff.x; ball.y = ball.owner.y + ballOff.y; }
  else if (moving) { ball.x += ball.vx * dt; ball.y += ball.vy * dt; if (ball.z > 0 || ball.vz > 0) { ball.vz -= 9.8 * dt; ball.z = Math.max(0, ball.z + ball.vz * dt); } }
  if (special) special.t = Math.min(special.dur, special.t + dt);
  if (clash) clash.t = Math.min(clash.dur, clash.t + dt);
  if (banner) { banner.t -= dt; if (banner.t <= 0) banner = null; }
  if (state === 'play') timeLeft = Math.max(0, timeLeft - dt);
  denyT = Math.max(0, denyT - dt);
  fxCore(dt); camUpdate(dt);
}
let guestStartReq = false;

// lobby
const lobby = document.getElementById('lobby'), onlineBtn = document.getElementById('online'), pill = document.getElementById('netpill');
const lbMsg = lobby.querySelector('.lb-msg'), lbCode = lobby.querySelector('.lb-code'), lbInput = lobby.querySelector('.lb-join input');
const lobbyOpen = () => !lobby.hidden;
const MSG = { blocked: 'このページでは通信できません', failed: 'つながりませんでした', notfound: '部屋が見つかりません', full: 'この部屋は満員です', lost: '相手との接続が切れました' };
function lobbyView(v) { lobby.dataset.v = v; for (const el of lobby.querySelectorAll('[data-view]')) el.hidden = el.dataset.view !== v; }
function openLobby(v = 'pick') { lobby.hidden = false; lbMsg.textContent = ''; lobbyView(v); }
function closeLobby() { lobby.hidden = true; if (!net.connected) net.leave(); }
onlineBtn.addEventListener('click', () => { audio(); sfx.confirm(); openLobby('pick'); });
lobby.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) { if (e.target === lobby) closeLobby(); return; }
  const k = a.dataset.act; audio();
  if (k === 'close') closeLobby();
  else if (k === 'host') { lbMsg.textContent = ''; lbCode.textContent = '····'; lobbyView('host'); net.host(); }
  else if (k === 'join') { lbMsg.textContent = ''; lobbyView('join'); lbInput.value = ''; setTimeout(() => lbInput.focus(), 30); }
  else if (k === 'back') { net.leave(); lbMsg.textContent = ''; lobbyView('pick'); }
  else if (k === 'copy') {
    const url = `${location.origin}${location.pathname}?room=${net.code}`;
    const done = () => { a.classList.add('done'); setTimeout(() => a.classList.remove('done'), 1200); };
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(done, done); else done();
  }
});
lobby.querySelector('.lb-join').addEventListener('submit', e => {
  e.preventDefault(); const c = cleanCode(lbInput.value); if (c.length < 4) { lbInput.focus(); return; }
  lbMsg.textContent = ''; lobby.dataset.busy = '1'; net.join(c);
});
lbInput.addEventListener('input', () => { lbInput.value = cleanCode(lbInput.value); });
net.onStatus = s => {
  delete lobby.dataset.busy;
  if (net.role === 'host' && net.code) lbCode.textContent = net.code;
  if (s === 'open') {
    lobby.hidden = true; sfx.confirm(); guestQ.length = 0; lastGI = null; netAck = 0; netPing = 0;
    if (net.role === 'host') { netInit = true; netEvs = []; netFollows.length = 0; if (state !== 'title' && state !== 'end') showBanner('VS ONLINE', TEAM[1].col, 1.4); }
    else { byUid.clear(); gFol.clear(); state = 'title'; }
    return;
  }
  if (MSG[s]) {
    const wasGuest = net.role === 'guest';
    if (s === 'lost' && net.role === 'host' && state !== 'title' && state !== 'end') showBanner('相手が切断  CPUが交代', '#ff5a3d', 2.2);
    if (s === 'lost' || wasGuest) { net.leave(); }
    if (wasGuest && s === 'lost') backToTitle();
    if (s !== 'lost' || wasGuest) { openLobby(wasGuest ? 'join' : 'pick'); lbMsg.textContent = MSG[s]; }
  }
};
net.onMessage = m => {
  if (!m) return;
  if (net.role === 'host' && m.t === 'i') { guestQ.push(unpackInput(m.i)); if (guestQ.length > 30) guestQ.splice(0, guestQ.length - 30); netAck = m.ts; }
  else if (net.role === 'guest' && m.t === 's') guestApply(m);
};
// ---------- Esc menu: resume / back to the title ----------
const menu = document.getElementById('menu'), menuBtn = document.getElementById('menubtn');
let paused = false;   // only offline matches stop; online the match keeps running for the other player
const inMatch = () => state !== 'title' && state !== 'end';
function openMenu() {
  if (!inMatch() || !menu.hidden) return;
  menu.hidden = false; paused = !net.connected; sfxRaw.confirm();
  menu.querySelector('[data-m=resume]').focus();
}
function closeMenu() { menu.hidden = true; paused = false; acc = 0; gl.focus(); }
function goHome() {
  closeMenu();
  if (net.connected) net.leave();   // the other side sees the disconnect (host: CPU takes over / guest: back to title)
  backToTitle(); updatePill();
}
menu.addEventListener('click', e => {
  const b = e.target.closest('[data-m]'); if (!b) { if (e.target === menu) closeMenu(); return; }
  if (b.dataset.m === 'resume') closeMenu(); else goHome();
});
menuBtn.addEventListener('click', () => openMenu());
addEventListener('keydown', e => {
  if (e.code !== 'Escape' || e.repeat) return;
  if (!lobby.hidden) { closeLobby(); return; }
  if (menu.hidden) openMenu(); else closeMenu();
});
function backToTitle() { newMatch(); state = 'title'; ctrl = null; special = null; clash = null; banner = null; startBtn.hidden = false; startBtn.querySelector('b').textContent = 'キックオフ'; }
pill.addEventListener('click', e => {
  if (!e.target.closest('[data-act=leave]')) return;
  const wasGuest = net.role === 'guest'; net.leave();
  if (wasGuest || state === 'title' || state === 'end') backToTitle();   // the host keeps playing against the CPU
  updatePill();
});
function updatePill() {
  const on = net.connected;
  pill.hidden = !on; onlineBtn.hidden = on || !(state === 'title' || state === 'end');
  menuBtn.hidden = !inMatch();
  if (!menu.hidden && !inMatch()) closeMenu();
  if (!on) return;
  pill.style.setProperty('--c', TEAM[mySide()].col);
  const ms = net.role === 'guest' ? `${Math.round(netPing)}ms` : '';
  const t = pill.querySelector('span'); const txt = `${TEAMNAME[mySide()].name}${ms ? '  ' + ms : ''}`; if (t.textContent !== txt) t.textContent = txt;
}
{ const q = new URLSearchParams(location.search).get('room'); if (q) { openLobby('join'); lbInput.value = cleanCode(q); lobby.dataset.busy = '1'; net.join(q); } }

// ---------- loop ----------
world.wantHeads(HEAD_MODELS.flat());
newMatch(); state = 'title'; ctrl = null;
startBtn.addEventListener('click', () => { audio(); sfx.confirm(); if (netGuest()) guestStartReq = true; else startMatch(); });
let last = performance.now(), fps = 60;
// fixed-step simulation (physics-tuning): the match runs at simHz whatever the display rate;
// hit-stop pauses the steps in real time, rendering keeps going.
let acc = 0, dbgFreeze = false, netAcc = 0;
const gov = createGovernor(world);
const fpsTag = Object.assign(document.body.appendChild(document.createElement('div')), { id: 'fpstag' });
fpsTag.hidden = !new URLSearchParams(location.search).has('fps');
addEventListener('keydown', e => { if (e.code === 'KeyF' && !e.repeat && !(e.target && e.target.tagName === 'INPUT')) fpsTag.hidden = !fpsTag.hidden; });   // F: show the frame rate
// smooth motion on fast screens: the match steps 60 times a second, frames in between draw positions part-way between two steps
const prevPos = new Map(); let prevBall = null, prevCam = null;
function keepPrev() {
  for (const p of players) { let a = prevPos.get(p); if (!a) prevPos.set(p, a = [0, 0]); a[0] = p.x; a[1] = p.y; }
  prevBall = [ball.x, ball.y, ball.z]; prevCam = [cam.x, cam.ty, cam.zoom];
}
function renderBetween(real, alpha) {
  if (alpha <= 0.001 || !prevBall || state === 'title') { render(real); return; }
  const saved = [], mix = (a, b) => a + (b - a) * alpha;
  for (const p of players) {
    const a = prevPos.get(p); if (!a || Math.abs(p.x - a[0]) + Math.abs(p.y - a[1]) > 3) continue;   // a reset or warp: no blending
    saved.push(p, p.x, p.y); p.x = mix(a[0], p.x); p.y = mix(a[1], p.y);
  }
  const bx = ball.x, by = ball.y, bz = ball.z, cx = cam.x, cty = cam.ty, cz = cam.zoom;
  const bOk = Math.abs(bx - prevBall[0]) + Math.abs(by - prevBall[1]) < 4;
  if (bOk) { ball.x = mix(prevBall[0], bx); ball.y = mix(prevBall[1], by); ball.z = mix(prevBall[2], bz); }
  if (Math.abs(cx - prevCam[0]) < 6) { cam.x = mix(prevCam[0], cx); cam.ty = mix(prevCam[1], cty); cam.zoom = mix(prevCam[2], cz); }
  try { render(real); } finally {
    for (let k = 0; k < saved.length; k += 3) { saved[k].x = saved[k + 1]; saved[k].y = saved[k + 2]; }
    ball.x = bx; ball.y = by; ball.z = bz; cam.x = cx; cam.ty = cty; cam.zoom = cz;
  }
}
function frame(now) {
  const raw = Math.max(0, (now - last) / 1000); last = now;
  if (raw > 0) fps = lerp(fps, 1 / raw, 0.05);
  const step = 1 / config.simHz, real = Math.min(0.25, raw);
  feel.update(real);
  gov.tick(raw, document.hidden);
  if (!fpsTag.hidden) fpsTag.textContent = `${Math.round(fps)} fps  q${gov.step}`;
  updatePill();
  if (netGuest()) {   // online guest: send controls at the sim rate, draw what the host sends
    acc += real; let n = 0;
    while (acc >= step && n < 5) { const I = readInput(); net.send({ t: 'i', i: packInput(I), ts: performance.now() }); guestStartReq = false; acc -= step; n++; }
    if (n === 5) acc = 0;
    startBtn.hidden = !(state === 'title' || state === 'end');
    guestPredict(real); render(real); requestAnimationFrame(frame); return;
  }
  if (dbgFreeze) { render(real); requestAnimationFrame(frame); return; }   // tests: time only moves through __dbg.step
  let stepped = false;
  if (paused) { render(real); requestAnimationFrame(frame); return; }
  if (!feel.stopped()) { acc += real; let n = 0; while (acc >= step && n < 5) { keepPrev(); update(step); if (goalFlash) netGoalFlash = true; acc -= step; n++; } if (n === 5) acc = 0; stepped = true; }
  else if (state === 'title' || state === 'end') update(step);
  if (netHosting()) { netAcc += real; if (netAcc >= 1 / 30) { netAcc %= 1 / 30; hostSnapshot(); } }
  if (stepped) renderBetween(real, acc / step); else render(real);   // hit-stop: hold the exact frame
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- OpenGame hooks ----------
function phase() {
  if (state === 'title') return 'ready';
  if (state === 'end') return score[0] > score[1] ? 'win' : score[0] < score[1] ? 'loss' : 'playing';
  return 'playing';
}
window.__omGame = {
  getState() {
    const c = ctrl || players.find(p => p.team === 0 && p.role !== 'GK');
    return { selfId: 'p1', players: { p1: { connected: true, x: c ? c.x : 0, z: c ? c.y : 0 } }, phase: phase(), result: state === 'end' ? { score: [...score] } : null, matchState: state, score: [...score], gauge: [...gauge] };
  },
  getStats() { const s = world.stats(); return { fps: Math.round(fps), drawCalls: s.drawCalls, triangles: s.triangles, entities: players.length + 1 + particles.length, tick: Math.round(gameT * 60) }; },
  sendAction(a) {
    if (a === 'start' || (a && a.type === 'start')) startMatch();
    if (a && a.type === 'auto') autoplay = !!a.on;
  },
  runSelfTests() {
    const fin = v => Number.isFinite(v);
    const inField = o => fin(o.x) && fin(o.y) && o.x > -4 && o.x < FL + 4 && o.y > -4 && o.y < FW + 4;
    const s = world.stats();
    const r = {
      finitePlayers: { pass: players.every(inField), detail: `${players.length} players` },
      finiteBall: { pass: inField(ball) && fin(ball.z) && ball.z > -0.5 && ball.z < 30, detail: `ball ${ball.x.toFixed(1)},${ball.y.toFixed(1)},${ball.z.toFixed(2)}` },
      controlledPlayer: { pass: state === 'title' || state === 'end' || (!!ctrl && ctrl.team === 0 && players.includes(ctrl)), detail: ctrl ? ctrl.name : 'none' },
      cameraFinite: { pass: world.cameraOk(), detail: 'camera position finite' },
      drawCallBudget: { pass: s.drawCalls <= 160, detail: `${s.drawCalls} calls, ${s.triangles} tris` },
      overlayRemoved: { pass: state === 'title' || startBtn.hidden, detail: `start hidden=${startBtn.hidden}` },
      gaugeBounded: { pass: gauge.every(g => g >= 0 && g <= 100), detail: gauge.map(g => g.toFixed(0)).join('/') },
    };
    return r;
  },
};
window.__dbg = {
  world, gov, config,
  step(n) { for (let i = 0; i < n; i++) update(1 / 60); },
  freeze(v) { dbgFreeze = v; },
  auto(v) { autoplay = v; },
  stats: () => stats,
  giveBall: p => { ball.x = p.x; ball.y = p.y; giveBall(p); if (p.team === 0) ctrl = p; },
  setGauge(t, v) { gauge[t] = v; },
  start() { startMatch(); state = 'play'; },
  get state() { return state; },
  players: () => players, ball: () => ball, TECH, startSpecial: (id, p, ex) => startSpecial(id, p, ex),
  set timeLeft(v) { timeLeft = v; },
  focus(p) { dbgFocus = p || null; },
  fxInfo: () => ({ live: world.fxCount(), loaded: world.fxLoaded() }),
  world,
  get ctrl() { return ctrl; },
  netPerf, net, inputs, guestQ, ctrlOf: t => ctrlOf(t), get ping() { return netPing; }, get special() { return special; }, get clash() { return clash; }, score: () => score,
};
