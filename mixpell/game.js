// game.js — 入力・カメラ・手応え・HUD・画面遷移。
import * as THREE from 'three';
import { cleanName } from './net.js';
import { losBlocked, C, SPELLS, PROP, NUM_EL, createMatch, step, neutralInput, autopilotInput, grabTarget, groundAt, skillsOf, staffNear, ultOf, DEFAULT_ELS, POW, ATK_KEYS, MOVE_KEYS, SPC_KEYS, SPELL_KEYS } from './logic.js';
import { createView, ELCOL, SPELL_COL, MAGE_COL, IMP_COL } from './view.js';
import { createAudio } from './audio.js';
import { createSession, createRunner, localTransport, p2pTransport, P2P_URL, packInput, hashState, GROUP } from './net.js';

window.__booted = true; // three.js まで読み込めた合図
const $ = (id) => document.getElementById(id);
const hash = location.hash.replace('#', '');
const AUTO = /^auto(pilot|fast)/.test(hash), DEBUG = AUTO || hash.startsWith('debug');
if (hash.startsWith('autofast')) window.__speed = 6; // 確認用: 自動操縦を早回し
let ME = 0; // 自分の席(ひとりで遊ぶときは 0。マルチプレイでは部屋に入った順)
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const ICON = {
  FF: '<circle cx="13" cy="13" r="6.5"/><path d="M3 5l4 3M2.5 11h4M5 18l3-2.5"/>',
  II: '<path d="M12 21L4 7M12 21V3M12 21l8-14"/><path d="M4 7l.3 4M4 7l3.4 2M10 5.5L12 3l2 2.5M20 7l-3.4 2M20 7l-.3 4"/>',
  aF: '<circle cx="14.5" cy="12.5" r="5"/><path d="M3.5 8l4 2M2.5 13h4.5M4 18.5l3.5-2"/>',
  aI: '<path d="M4 20L15 9l4-5-1 6-9 9z"/><path d="M4 20l5-1"/>',
  aL: '<path d="M13.5 3L7 13h4l-1.5 8L17 10h-4.5z"/>',
  aE: '<path d="M10.5 8l6-1 4 5-2 6-7 1-3.5-5z"/><path d="M2 9.5h4M2 13.5h3M3 17.5h4"/>',
  aW: '<path d="M9 3c9 2 11 14 0 18 4.5-6 4.5-12 0-18z"/><path d="M3 8h3M2 12h4M3 16h3"/>',
  mF: '<path d="M11 21c-5-1-6-6-3-9 0 2 1 3 2 3-1-4 1-7 4-9 0 4 5 5 4 10-.5 3-3 5-7 5z"/><path d="M3 5l4 1M4 10h3"/>',
  mI: '<path d="M3 19c7 0 11-2 14-7"/><path d="M17 12l4.5-.5-1 4.5"/><path d="M7 3v8M3.5 5l7 4M10.5 5l-7 4"/>',
  mL: '<path d="M3 12h7l-2 5 9-9h-6l2-5z"/><path d="M19 15h3M18 19h4"/>',
  mE: '<path d="M4 17C6 5 16 5 19 16"/><path d="M19 16l-4.5-.5M19 16l1.5-4"/><path d="M2 21h20M15 21l2-2M21 21l-2-2"/>',
  mW: '<path d="M3 8h10a3 3 0 10-3-3M3 12.5h15a3 3 0 11-3 3M3 17h7"/>',
  LL: '<path d="M14 2L6 13h5l-2 9 9-12h-6z"/>',
  FI: '<path d="M4 12h3M9 7c3 2 3 8 0 10M13 4c5 4 5 12 0 16M18 2c6 6 6 14 0 20"/>',
  FL: '<circle cx="9" cy="14" r="5"/><path d="M13 9l7-7M15 12l6-4M10 8l4-6"/><path d="M3 22h13"/>',
  IL: '<path d="M2 21V10l2.5-3L7 10v11zM9.5 21V6L12 3l2.5 3v15zM17 21V10l2.5-3L22 10v11z"/>',
  EE: '<path d="M4 18l2-8 6-5 7 3 2 8-4 4H8z"/><path d="M6 10l5 3 8-5M11 13l-3 7"/>',
  FE: '<circle cx="11" cy="14" r="7"/><path d="M15 8l3-4M19 2v2M22 5h-2M21 2.5l-1.5 1.5"/>',
  IE: '<path d="M8 3h8v6H8zM5 9h14v8H5zM8 17v4M16 17v4M5 11l-3 4M19 11l3 4"/><path d="M10.5 6h.1M13.5 6h.1"/>',
  LE: '<path d="M5 3v8a7 7 0 0014 0V3h-5v8a2 2 0 01-4 0V3z"/><path d="M5 6.5h5M14 6.5h5"/>',
  sF: '<path d="M12 3c3 3.5 5 6 5 9.5a5 5 0 01-10 0c0-1.5.6-2.6 1.5-3.5.3 1.6 1 2.3 1.8 2.5C10 9 10.5 6 12 3z"/><path d="M5 21h14"/>',
  sI: '<circle cx="12" cy="12" r="9"/><path d="M12 6v12M7 9l10 6M17 9L7 15"/>',
  sL: '<path d="M14 2L8 11h4l-2 7 7-10h-4z"/><path d="M2 21h7M13 21h9M2 16h3"/>',
  sE: '<path d="M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6z"/><path d="M12 7v10M8.5 10.5h7"/>',
  sW: '<path d="M12 4a8 8 0 108 8"/><path d="M12 8a4 4 0 104 4"/><path d="M20 12l2-3M20 12l-3-1.5"/>',
  sG: '<path d="M7 3v9M4 9l3 3 3-3M17 3v9M14 9l3 3 3-3"/><path d="M3 17h18M6 21h12"/>',
  sD: '<path d="M2 12c3-5 6.5-7 10-7s7 2 10 7c-3 5-6.5 7-10 7s-7-2-10-7z"/><circle cx="12" cy="12" r="2.5"/><path d="M4 20L20 4"/>',
  sP: '<path d="M5 20c0-8 4-13 14-14 0 9-4 14-12 14"/><path d="M5 20l8-8"/><path d="M4 3v4M2 5h4"/>',
  UL: '<path d="M12 2l2.6 6.6 6.9.4-5.3 4.3 1.8 7.2-6-4-6 4 1.800-7.200L2.500 9l6.900-.4z"/>',
  TH: '<circle cx="7" cy="16" r="4.5"/><path d="M12 12l9-8M21 4h-5M21 4v5"/>',
  // 重力
  aG: '<circle cx="13" cy="12" r="4" fill="currentColor"/><path d="M13 3a9 9 0 019 9M13 21a9 9 0 01-9-9"/><path d="M1.5 12h3"/>',
  mG: '<path d="M3 16C5 6 14 6 17 13.5"/><circle cx="17" cy="17" r="2" fill="currentColor"/><path d="M23 17h-2.5M17 23v-2.5M21.5 21.5l-1.8-1.8M12.5 21.5l1.8-1.8"/>',
  GG: '<circle cx="12" cy="12" r="3.6" fill="currentColor"/><path d="M12 3a9 9 0 019 9M21 12a9 9 0 01-9 9M12 21a9 9 0 01-9-9M3 12a9 9 0 019-9" stroke-dasharray="7 6"/>',
  FG: '<circle cx="7" cy="16.5" r="2.6"/><circle cx="14.5" cy="18.5" r="2"/><circle cx="16.5" cy="10.5" r="2.6"/><path d="M9 14.5l4-6M16 16.5l2-3M18.5 8.5l3-5"/>',
  IG: '<path d="M8 3h8v8H8z"/><path d="M12 13.5v5.5M9 16.5l3 3 3-3"/><path d="M4 22h16"/>',
  LG: '<path d="M15 3l-5 8h4l-2 7 7-10h-4z"/><path d="M8.5 20H3M5.5 17.5L3 20l2.5 2.5"/>',
  EG: '<path d="M4 9l3-2 3 2-1 3H5z"/><path d="M13 5l3-1 2 2-2 3-3-1z"/><path d="M10 15l4-1 2 3-3 3-3-2z"/><path d="M19 12.5h3M18 17.5l3 1.5M4 16l1.5 3"/>',
  WG: '<path d="M21 5L9 12l12 7"/><path d="M3 12h8M6 9l-3 3 3 3"/>',
  // 闇
  aD: '<path d="M17 5a7 7 0 100 14 6 6 0 010-14z"/><path d="M3 9h4M2 13h4M4 17h3"/>',
  mD: '<path d="M3 18h18"/><path d="M6.5 18a5.5 5.5 0 0111 0" stroke-dasharray="3 3"/><path d="M12 3v8M9 8l3 3 3-3"/>',
  DD: '<ellipse cx="12" cy="16.5" rx="9" ry="4"/><path d="M8 15.5c0-5 2-8 4-11.5 2 3.500 4 6.500 4 11.500"/>',
  GD: '<path d="M5 3.500h14M12 5.500v7.500M8 9.500l4 4 4-4"/><ellipse cx="12" cy="19" rx="8" ry="2.6"/>',
  FD: '<path d="M11 21c-5-1-6-6-3-9 0 2 1 3 2 3-1-4 1-7 4-9 0 4 5 5 4 10-.5 3-3 5-7 5z" fill="currentColor"/>',
  ID: '<path d="M9 3h6l3 5-2 13H8L6 8z"/><path d="M12 8v7M9.500 11h5"/>',
  LD: '<path d="M11 3L5 13h4l-1 8 7-11h-5z"/><circle cx="19" cy="6" r="2.600"/><path d="M19 8.600v3.400"/>',
  ED: '<path d="M4 5h16M4 20h16M7 5v15M12 5v15M17 5v15"/>',
  WD: '<path d="M3 7h12M6 11h15M3 15h9M15 15h6M8 19h9"/>',
  // 草
  aP: '<path d="M5 19C5 9 11 4 20 4c0 9-5 15-15 15z"/><path d="M5 19L15 9"/>',
  mP: '<path d="M3 20c4-1 4-7 8-8s5 2 9-7"/><path d="M11 12c-2-2-1-4 1-5M17 9c2 0 3 1 3 3"/>',
  PP: '<path d="M5 21V8M5 12l-3-2M5 15l3-2M12 21V4M12 9l-3-2M12 13l3-2M12 17l-3-2M19 21V9M19 13l3-2M19 16l-3-2"/>',
  GP: '<path d="M12 3v6M12 9c-5 2-7 5-8 12M12 9c5 2 7 5 8 12M12 9c-1 5-1 8 0 12"/><path d="M7 14l-2-1M17 14l2-1"/>',
  DP: '<path d="M12 21c-4 0-6-3-6-6 0-4 3-6 6-6s6 2 6 6c0 3-2 6-6 6z"/><path d="M12 9V5M12 5c0-2 2-3 4-3-1 2-2 3-4 3z"/>',
  FP: '<path d="M3 21h18"/><path d="M7 21c-2-3 0-5 1-7 1 2 2 2 2 4M14 21c-3-4 0-7 1-10 1 3 4 5 2 10"/>',
  IP: '<path d="M9 3v12M4 6l10 6M14 6L4 12"/><path d="M13 21c0-5 3-7 8-7 0 5-3 7-8 7z"/>',
  LP: '<path d="M12 22V12M12 16l-4-3M12 14.500l4-3"/><path d="M13 2L9 8h3l-1 4 5-7h-3z"/>',
  EP: '<path d="M12 22v-8"/><path d="M12 14c-5 0-7-3-7-6s3-5 7-5 7 2 7 5-2 6-7 6z"/><path d="M12 6v5M9.500 8.500h5"/>',
  WP: '<circle cx="6" cy="8" r="1.600"/><circle cx="12" cy="6" r="1.600"/><circle cx="17" cy="10" r="1.600"/><circle cx="9" cy="14" r="1.600"/><circle cx="15" cy="16" r="1.600"/><path d="M3 20h6M13 21h8"/>',
  WW: '<path d="M4 4h16M6 8h12M8 12h9M10 16h6M12 20h3"/>',
  FW: '<path d="M3 20c2-6 2-10 0-16M9 20c3-6 3-10 0-16M15 20c3-6 3-10 0-16"/><path d="M19 8l3 4-3 4"/>',
  IW: '<path d="M12 2v20M3.5 7l17 10M20.5 7l-17 10"/><path d="M9.5 3.5L12 6l2.5-2.5M9.5 20.5L12 18l2.5 2.5"/>',
  LW: '<path d="M7 12.5a4 4 0 010-8 5 5 0 019.5 1 3.5 3.5 0 01.5 7z"/><path d="M12.5 12.5l-3 5h4l-2 4.5"/>',
  EW: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="9" stroke-dasharray="3 3.5"/><circle cx="12" cy="3" r="1.6"/><circle cx="20" cy="15" r="1.6"/><circle cx="5" cy="17" r="1.6"/>',
};
Object.assign(ICON, { // 第21版: 獣・刃
  aB: '<path d="M5 20v-6a7 7 0 0114 0v6l-3-2-2 2-2-2-2 2-2-2z"/><path d="M6 9L4 3l4 3M18 9l2-6-4 3"/><circle cx="9.500" cy="13" r="1"/><circle cx="14.500" cy="13" r="1"/>',
  sB: '<path d="M4 21v-8a8 8 0 0116 0v8"/><path d="M5 9L2 2l6 4M19 9l3-7-6 4"/><path d="M8 21v-3l2 1 2-1 2 1 2-1v3"/><path d="M8 13l3 1M16 13l-3 1"/>',
  mB: '<path d="M3 18c2-7 7-10 13-9"/><path d="M13 5l4 4-5 2"/><path d="M17 14l2 5M13 15l1 5M9 16v4"/>',
  aS: '<path d="M4 20C6 10 12 5 21 4"/><path d="M4 20c8-1 14-6 17-16"/><path d="M3 8l3 1M8 4l1 3"/>',
  sS: '<path d="M5 21L19 4"/><path d="M19 4l-5 1 4 4z"/><path d="M4 16l5 5M3 21l3-3"/><path d="M9 4v4M7 6h4"/>',
  mS: '<path d="M2 17h20"/><path d="M6 13l12-6"/><path d="M18 7l-5 0 3 4z"/><path d="M4 21h6M14 21h6"/>',
  zC: '<path d="M3 8l6-3 3 3-2 3 3 1-4 3-6-1z"/><path d="M13 10c4-1 6 0 8 2-3 0-4 1-5 3 3 0 4 2 4 5-3-2-6-2-8-5"/>',
  zR: '<path d="M4 9l7-4v14l-7-4z"/><path d="M15 9c1.500 2 1.500 4 0 6M18 6c3 4 3 8 0 12"/>',
  SS: '<path d="M4 20L20 4M4 4l16 16"/><path d="M20 4l-5 1 4 4zM4 4l1 5 4-4z"/>',
});
ICON.BB = ICON.sB; ICON.BS = ICON.aB;
const icon = (k) => `<svg class="ic" viewBox="0 0 24 24">${ICON[k] || ICON[k[1] === 'B' ? 'aB' : 'aS']}</svg>`;

const audio = createAudio();
const canvas = $('c');
const view = createView(THREE, canvas, C, SPELLS, PROP, groundAt);
const opt = { shake: 1, lessFlash: false, diff: 'normal', fx: true, full: false, name: '', els: DEFAULT_ELS.slice() };
const FORCE_ELS = (() => { const m = location.hash.match(/els=?([1-9a])([1-9a])([1-9a])?/), n = (c) => (c === 'a' ? 10 : +c); return m ? [n(m[1]), n(m[2]), n(m[3] || m[1])] : null; })(); // 確認用: #els=685 でこの回だけ属性を指定(攻撃・移動・特殊)
// 操作の印: 左クリック・右クリック・Space
const BADGE = { a: '<i class="ms l"></i>', s: '<i class="ms r"></i>', m: '<kbd>Shift</kbd>', u: '<kbd>Q</kbd>' };
try { const s = JSON.parse(localStorage.getItem('mixpell') || '{}'); Object.assign(opt, s); } catch (e) { /* 保存なしで動く */ }
delete opt.loadout;
if (!Array.isArray(opt.els) || opt.els.length !== 3 || opt.els.some((v) => !(v >= 1 && v <= NUM_EL))) opt.els = DEFAULT_ELS.slice();
const saveOpt = () => { try { localStorage.setItem('mixpell', JSON.stringify(opt)); } catch (e) { /* 無視 */ } };

// ---- 状態 ----
let scene = 'loading';            // loading | title | play | result
let paused = false;
let state = null, demo = null, prev = [0, 1, 2, 3].map(() => ({ x: 0, z: 0 }));
let acc = 0, lastNow = performance.now(), hitStopUntil = 0, timeScale = 1, slow = 1; // slow: 大きな着弾のあと、時間がゆっくり戻る(1 で通常)
let frames = 0, fps = 0, fpsT = 0;
const cam = { dist: 7.6, cx: 0, cy: 6, cz: 0, yaw: 0, pitch: -0.16, px: 0, py: 2.5, pz: 0, gy: 0, trauma: 0, t: 0, kick: 0, locked: false, orbit: 0 };
const keys = new Set();
const inp = { fire: false, fireLatch: false, spec: false, specLatch: false, dodge: false, jump: false, pick: false, mdx: 0, mdy: 0, mx: 0.5, my: 0.5 };
const pad = { lx: 0, ly: 0, rx: 0, ry: 0, fire: false, spec: false, prev: [], nav: 0, navT: 0 };
// スマホ(第19版): 画面の左半分をさわるとその場に移動スティック、右側は技のボタンと、なぞって視点。#touch で PC でも試せる
const TOUCH = hash.includes('touch') || (typeof matchMedia === 'function' && matchMedia('(pointer:coarse)').matches && (navigator.maxTouchPoints || 0) > 0);
const tch = { lx: 0, ly: 0, ff: false, ids: new Map() }; // ids: 指の番号 → { role, x, y, ox, oy, el }
if (TOUCH) { document.body.classList.add('touch'); Object.assign(BADGE, { a: '<b class="tb">攻撃</b>', m: '<b class="tb">移動</b>', s: '<b class="tb">特殊</b>', u: '<b class="tb">必殺</b>' }); } // キーの絵の代わりに、枠の名前

// ---- 入力 ----
addEventListener('keydown', (e) => {
  if (e.repeat && scene === 'play') return;
  keys.add(e.code);
  if (e.code === 'F3') { showDbg = !showDbg; if (!showDbg && !DEBUG) $('dbg').hidden = true; e.preventDefault(); return; } // F3: 速さ(fps)と通信の様子を出す
  if (scene === 'book') { if (e.code === 'Escape') closeBook(); return; }
  if (scene === 'lobby') { if (e.code === 'Escape') toTitle(); if (e.code === 'Enter' && document.activeElement === $('lbCode')) joinRoom(); return; }
  if (scene === 'play') {
    if (e.code === 'Space') { inp.jump = true; e.preventDefault(); }                              // Space = ジャンプ
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') { inp.dodge = true; e.preventDefault(); } // Shift = 移動スキル
    if (e.code === 'KeyE') inp.specLatch = true; // 右クリックの代わり
    if (e.code === 'KeyQ') inp.ult = true;       // Q = 必殺技
    if (e.code === 'KeyF') inp.pick = true;                           // F = 落ちている杖と持ち替える
    if (e.code === 'Escape' || e.code === 'KeyP') setPaused(!paused);
    if (e.code === 'KeyM') { audio.setMusic(!audio.musicOn); $('oMus').checked = audio.musicOn; }
  } else if (scene === 'title') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') navDiff(-1);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') navDiff(1);
    if (e.code === 'Enter' || e.code === 'Space') startMatch();
  } else if (scene === 'result') {
    if (e.code === 'Enter' || e.code === 'Space') { if (net) openLobby(); else startMatch(); }
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); inp.fire = false; inp.spec = false; });
canvas.addEventListener('mousedown', (e) => {
  if (scene !== 'play' || paused || TOUCH) return;
  if (e.button === 0) { inp.fire = true; inp.fireLatch = true; } // 一瞬のクリックも取りこぼさない
  if (e.button === 2) { inp.spec = true; inp.specLatch = true; }
  if (!cam.locked) lockPointer();
});
addEventListener('mouseup', (e) => { if (e.button === 0) inp.fire = false; if (e.button === 2) inp.spec = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousemove', (e) => {
  inp.mx = e.clientX / innerWidth; inp.my = e.clientY / innerHeight;
  if (cam.locked) { inp.mdx += e.movementX || 0; inp.mdy += e.movementY || 0; }
});
function lockPointer() {
  if (TOUCH) return;
  try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* 固定できなくても遊べる */ }
}
document.addEventListener('pointerlockchange', () => {
  cam.locked = document.pointerLockElement === canvas;
  if (!cam.locked && scene === 'play' && !paused && everLocked && !AUTO) setPaused(true);
  if (cam.locked) everLocked = true;
});
let everLocked = false, assistT = 0, names = []; const obSeen = {};

// ---- タッチ操作 ----
if (TOUCH) {
  const STICK_R = 52, LOOK = 2.6; // スティックの半径(px)、なぞった1pxを マウス何px ぶんに数えるか
  const press = (el, on) => { if (el) el.classList.toggle('down', on); };
  const btnDown = (kind) => {
    if (kind === 'a') { tch.rapid = true; inp.fireLatch = true; }   // 攻撃ボタン: 押している間、連射(溜めない)。押したままなぞれば、狙いながら撃ち続けられる
    else if (kind === 'chg') { tch.charge = true; }                 // 溜めボタン: 押している間、溜める。離すと放つ
    else if (kind === 's') { inp.spec = true; inp.specLatch = true; }
    else if (kind === 'm') inp.dodge = true;
    else if (kind === 'u') inp.ult = true;
    else if (kind === 'jump') inp.jump = true;
    else if (kind === 'pick') inp.pick = true;
    else if (kind === 'ff') tch.ff = true;
    else if (kind === 'pause') setPaused(!paused && !menu);
  };
  const btnUp = (kind) => { if (kind === 'a') tch.rapid = false; else if (kind === 'chg') tch.charge = false; else if (kind === 's') inp.spec = false; else if (kind === 'ff') tch.ff = false; };
  const kindOf = (t) => { const el = t && t.closest && (t.closest('.sl') || t.closest('[data-tb]')); return el ? [el.dataset.tb || el.id.slice(3), el] : null; };
  const inPlay = () => scene === 'play' && !paused && !menu;
  addEventListener('touchstart', (e) => {
    audio.init();
    if (scene !== 'play') return; // メニューは、ふつうのタップ(click)にまかせる
    if (e.target.closest && e.target.closest('#pause')) return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      const k = kindOf(t.target);
      if (k) { if (k[0] === 'pause' || inPlay() || k[0] === 'ff') { btnDown(k[0]); press(k[1], true); tch.ids.set(t.identifier, { role: 'btn', kind: k[0], el: k[1], x: t.clientX, y: t.clientY }); } continue; }
      if (!inPlay()) continue;
      let hasStick = false; for (const v of tch.ids.values()) if (v.role === 'stick') hasStick = true;
      if (t.clientX < innerWidth * 0.45 && !hasStick) {
        tch.ids.set(t.identifier, { role: 'stick', ox: t.clientX, oy: t.clientY });
        const st = $('stick'); st.hidden = false; st.style.left = t.clientX + 'px'; st.style.top = t.clientY + 'px'; st.firstElementChild.style.transform = '';
      } else tch.ids.set(t.identifier, { role: 'look', x: t.clientX, y: t.clientY });
    }
  }, { passive: false });
  addEventListener('touchmove', (e) => {
    if (scene !== 'play' || (e.target.closest && e.target.closest('#pause'))) return;
    e.preventDefault();
    for (const t of e.changedTouches) {
      const v = tch.ids.get(t.identifier); if (!v) continue;
      if (v.role === 'stick') {
        let dx = t.clientX - v.ox, dy = t.clientY - v.oy; const d = Math.hypot(dx, dy);
        if (d > STICK_R) { v.ox += dx * (1 - STICK_R / d) * 0.5; v.oy += dy * (1 - STICK_R / d) * 0.5; dx *= STICK_R / d; dy *= STICK_R / d; const st = $('stick'); st.style.left = v.ox + 'px'; st.style.top = v.oy + 'px'; } // 指が遠くへ行ったら、土台がついてくる
        const m = Math.min(1, d / STICK_R), dz = m < 0.16 ? 0 : (m - 0.16) / 0.84, k = d > 0 ? dz / d : 0;
        tch.lx = (t.clientX - v.ox) * k; tch.ly = (t.clientY - v.oy) * k; const n = Math.hypot(tch.lx, tch.ly); if (n > 1) { tch.lx /= n; tch.ly /= n; }
        $('stick').firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
      } else { // 視点: 何もない所でも、攻撃ボタンを押したままでも、なぞれば回る(撃ちながら狙える)
        if (inPlay()) { inp.mdx += (t.clientX - v.x) * LOOK; inp.mdy += (t.clientY - v.y) * LOOK; }
        v.x = t.clientX; v.y = t.clientY;
      }
    }
  }, { passive: false });
  const end = (e) => {
    for (const t of e.changedTouches) {
      const v = tch.ids.get(t.identifier); if (!v) continue;
      tch.ids.delete(t.identifier);
      if (v.role === 'stick') { tch.lx = tch.ly = 0; $('stick').hidden = true; }
      else if (v.role === 'btn') { btnUp(v.kind); press(v.el, false); }
    }
  };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  addEventListener('contextmenu', (e) => e.preventDefault());
}
// ---- 全画面とホーム画面への追加(第20版) ----
// PC・Android: 右上のボタンで全画面を切り替える(選んだ状態は覚えておき、次からは「はじめる」で全画面に入る)。
// スマホ: ホーム画面に追加すると、アドレスバーのない全画面のアプリとして開く(iPhone の Safari はページから全画面にできないので、これが全画面の手段)
const STANDALONE = (typeof matchMedia === 'function' && (matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches)) || navigator.standalone === true;
const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
const canFs = !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
function enterFs() {
  try {
    const d = document.documentElement; if (fsEl() || !canFs) return;
    const p = d.requestFullscreen ? d.requestFullscreen() : d.webkitRequestFullscreen();
    const lock = () => { try { const q = TOUCH && screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); if (q && q.catch) q.catch(() => {}); } catch (e2) { /* 無視 */ } };
    if (p && p.then) p.then(lock, () => {}); else lock();
  } catch (e) { /* できない所では何もしない */ }
}
function exitFs() { try { if (fsEl()) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* 無視 */ } }
window.__goFull = () => { if (opt.full || (TOUCH && !STANDALONE)) enterFs(); };
{
  const onFs = () => document.body.classList.toggle('full', !!fsEl());
  document.addEventListener('fullscreenchange', onFs); document.addEventListener('webkitfullscreenchange', onFs);
  document.querySelectorAll('.fsb').forEach((b) => { b.hidden = !canFs || STANDALONE; b.addEventListener('click', () => { opt.full = !fsEl(); saveOpt(); if (opt.full) enterFs(); else exitFs(); b.blur(); }); });
  // ホーム画面に追加: スマホのブラウザで開いているときだけ、タイトルにボタンを出す
  let deferred = null; const ib = $('install');
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  if (TOUCH && !STANDALONE) ib.hidden = false;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
  addEventListener('appinstalled', () => { ib.hidden = true; deferred = null; });
  ib.addEventListener('click', () => {
    if (deferred) { const d = deferred; deferred = null; d.prompt(); return; } // Android の Chrome など: そのまま追加の確認が出る
    $('a2hsSteps').innerHTML = isIOS
      ? '<li>Safari の「共有」ボタンを押す</li><li>「ホーム画面に追加」を選ぶ</li><li>ホーム画面の「ミクスペル」から開く</li>'
      : '<li>ブラウザのメニュー(︙)を開く</li><li>「ホーム画面に追加」または「アプリをインストール」を選ぶ</li><li>ホーム画面の「ミクスペル」から開く</li>';
    $('a2hs').hidden = false;
  });
  $('a2hsOk').addEventListener('click', () => { $('a2hs').hidden = true; });
}
function touchReset() { tch.lx = tch.ly = 0; tch.ff = false; tch.rapid = tch.charge = false; tch.ids.clear(); if (TOUCH) { $('stick').hidden = true; document.querySelectorAll('.down').forEach((el) => el.classList.remove('down')); } }

function pollPad(dt) {
  const gps = navigator.getGamepads ? navigator.getGamepads() : [];
  let g = null; for (const x of gps) if (x && x.connected) { g = x; break; }
  if (!g) { pad.lx = pad.ly = pad.rx = pad.ry = 0; pad.fire = false; pad.spec = false; return; }
  const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
  pad.lx = dz(g.axes[0] || 0); pad.ly = dz(g.axes[1] || 0); pad.rx = dz(g.axes[2] || 0); pad.ry = dz(g.axes[3] || 0);
  const b = (i) => !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.4));
  const hit = (i) => b(i) && !pad.prev[i];
  pad.fire = b(7); pad.spec = b(6);
  if (scene === 'play') {
    if (hit(0)) inp.jump = true;   // A / ×: ジャンプ
    if (hit(1) || hit(4)) inp.dodge = true; // B / ○ / LB: 移動スキル
    if (hit(2) || hit(5)) inp.specLatch = true;
    if (hit(3)) inp.pick = true; // Y / △: 杖を持ち替える
    if (hit(11) || (b(4) && b(5) && (hit(4) || hit(5)))) inp.ult = true; // 右スティック押し込み / LB+RB: 必殺技
    if (hit(9)) setPaused(!paused);
  } else if (scene === 'title' || scene === 'result') {
    if (hit(0) || hit(9)) startMatch();
    // 押しっぱなしは 0.42 秒後から 0.12 秒ごとに繰り返す
    const dir = (b(15) || pad.lx > 0.5 ? 1 : 0) - (b(14) || pad.lx < -0.5 ? 1 : 0);
    if (dir !== pad.nav) { pad.nav = dir; pad.navT = 0.42; if (dir && scene === 'title') navDiff(dir); }
    else if (dir) { pad.navT -= dt; if (pad.navT <= 0) { pad.navT = 0.12; if (scene === 'title') navDiff(dir); } }
  }
  for (let i = 0; i < g.buttons.length; i++) pad.prev[i] = b(i);
}

// ---- 画面 ----
const DIFFS = [['easy', 'よわい'], ['normal', 'ふつう'], ['hard', 'つよい']];
function buildStatic() {
  // 属性を3つ選ぶ表: 行 = 攻撃・移動・特殊、列 = 8つの属性。1行に1つずつ選ぶ
  const cell = (k, row, el) => `<button class="rc" data-row="${row}" data-el="${el}" title="${SPELLS[k].name}"><span class="si" style="background:${hex(SPELL_COL[k])}">${icon(k)}</span><b>${SPELLS[k].name}</b></button>`;
  let grid = '';
  ['a', 'm', 's'].forEach((slot, row) => {
    grid += `<div class="rh">${BADGE[slot]}</div>`;
    for (let el = 1; el <= NUM_EL; el++) { const sk = skillsOf(el, el, el); grid += cell(row === 0 ? sk.atk : row === 1 ? sk.mov : sk.spc, row, el); }
  });
  $('recipes').innerHTML = grid;
  $('recipes').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => pickEls(+b.dataset.row, +b.dataset.el)));
  drawPick();
  $('diff').innerHTML = DIFFS.map(([k, n]) => `<button class="btn tab" data-d="${k}">${n}</button>`).join('');
  $('diff').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { opt.diff = b.dataset.d; audio.init(); audio.play('ui_move'); drawDiff(); saveOpt(); }));
  $('bars').innerHTML = [0, 1, 2, 3].map((i) => `<div class="ob" id="ob${i}" style="--c:${hex(MAGE_COL[i])}"><i></i></div>`).join('');
  buildBook(); buildLobby();
  $('start').addEventListener('click', startMatch);
  $('again').addEventListener('click', () => (net ? openLobby() : startMatch()));
  $('back').addEventListener('click', toTitle);
  $('quit').addEventListener('click', toTitle);
  $('resume').addEventListener('click', () => setPaused(false));
  $('oVol').value = Math.round(audio.volume * 100);
  $('oShake').value = Math.round(opt.shake * 100); $('oFlash').checked = opt.lessFlash; $('oFx').checked = opt.fx;
  $('oFx').addEventListener('change', (e) => { opt.fx = e.target.checked; view.setFx(opt.fx); saveOpt(); });
  $('oVol').addEventListener('input', (e) => audio.setVolume(e.target.value / 100));
  $('oMus').addEventListener('change', (e) => audio.setMusic(e.target.checked));
  $('oShake').addEventListener('input', (e) => { opt.shake = e.target.value / 100; saveOpt(); });
  $('oFlash').addEventListener('change', (e) => { opt.lessFlash = e.target.checked; view.setLessFlash(opt.lessFlash); saveOpt(); });
  drawDiff();
}
function pickEls(row, el) {
  audio.init();
  if (opt.els[row] === el) return;
  opt.els[row] = el; audio.play('ui_ok'); saveOpt(); drawPick();
}
// 必殺技の札: 3つの組み合わせ技の印を並べる
const ultTile = (els) => { const u = ultOf(els); return `<span class="ui">${u.keys.map((k) => `<span class="si" style="--sc:${hex(SPELL_COL[k])}">${icon(k)}</span>`).join('')}</span>${u.name}`; };
function drawPick() {
  const sk = skillsOf(opt.els[0], opt.els[1], opt.els[2]);
  $('recipes').querySelectorAll('button').forEach((c) => c.classList.toggle('sel', opt.els[+c.dataset.row] === +c.dataset.el));
  // 操作と3つのスキル、必殺技。一時停止の画面にも同じものを出す
  $('pick').innerHTML = $('pick2').innerHTML = [['a', sk.atk], ['m', sk.mov], ['s', sk.spc]].map(([slot, k]) => `<div class="pk tab" style="--sc:${hex(SPELL_COL[k])}">${BADGE[slot]}<span class="si">${icon(k)}</span>${SPELLS[k].name}</div>`).join('')
    + `<div class="pk ult tab">${BADGE.u}${ultTile(opt.els)}</div>`;
}
function drawDiff() { $('diff').querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.d === opt.diff)); }
function navDiff(d) {
  const i = clamp(DIFFS.findIndex((x) => x[0] === opt.diff) + d, 0, 2);
  if (DIFFS[i][0] !== opt.diff) { opt.diff = DIFFS[i][0]; audio.play('ui_move'); drawDiff(); saveOpt(); }
}
function show(id, on) { $(id).hidden = !on; }
function toTitle() {
  if (net) { net.leave(); net = null; runner = null; } ME = 0; menu = false; show('lobby', false); $('netwait').hidden = true;
  scene = 'title'; paused = false; state = null; timeScale = 1;
  show('title', true); show('hud', false); show('pause', false); show('result', false); show('book', false);
  if (document.exitPointerLock && cam.locked) document.exitPointerLock();
  newDemo(); audio.music('title');
}
// ===== マルチプレイ(第17版): 合言葉で同じ部屋に入り、全員の画面で同じ試合を進める。くわしくは net.js =====
let net = null, runner = null, menu = false, netMsg = '';
const NETSIM = (() => { const m = hash.match(/netlag-?(\d+)/); return m ? { lag: +m[1], jitter: +m[1] * 0.6, loss: 0.03 } : null; })(); // 確認用: #netlag-80 で、遅れと取りこぼしを真似る
// つなぎ方: ふつうは P2P(離れた相手と直接つなぐ)。部品を読み込めない場所では、同じPCの別タブどうし(local)に切り替える
const P2P_FAKE = (() => { const m = hash.match(/p2pfake-(\w+)/); return m ? '/tests/fake-trystero.js?style=' + m[1] : null; })(); // 検査用の代役
const FORCE_LOCAL = !!NETSIM || /(^|-)local(-|$)/.test(hash);
let netKind = '', netStage = '', netPeers = 0, netWarn = '';
function buildLobby() {
  $('mpBtn').addEventListener('click', openLobby);
  $('lbGo').addEventListener('click', joinRoom);
  $('lbName').value = cleanName(opt.name); $('lbName').addEventListener('input', () => { opt.name = cleanName($('lbName').value); saveOpt(); if (net) net.setName(opt.name); drawLobby(); }); // マルチプレイで出る名前(10文字まで)
  $('lbBack').addEventListener('click', toTitle);
  $('lbStart').addEventListener('click', () => { if (net && net.isHost()) { audio.play('ui_ok'); net.start(opt.diff); } });
  setInterval(() => { if (net && net.state === 'lobby') net.poll(0, false); }, 300); // 画面が隠れていても、部屋にいることを伝え続ける
  // 試合中に画面が隠れると、ブラウザは描画の合図をほぼ止める。そのままだと全員が待たされるので、隠れても止まらない Worker の合図で試合だけ進める
  try {
    const beat = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' })));
    // (描画の合図が遅い端末でも、試合と通信だけは1秒に60回の調子を保つ。相手を待たせないため。その場合、絵は描かない)
    beat.onmessage = () => { const n = performance.now(); if (net && scene === 'play' && n - lastFrameAt > 24) runFrame(n, 0.1, 40, true, true); };
  } catch (e) { /* Worker が使えない所では、画面が出ている間だけ進む */ }
}
function openLobby() {
  audio.init(); audio.play('ui_ok');
  scene = 'lobby'; paused = false; menu = false; state = null; timeScale = 1; ME = 0;
  show('title', false); show('result', false); show('hud', false); show('pause', false); show('lobby', true); $('netwait').hidden = true;
  if (!demo || demo.phase === 'matchEnd') newDemo(); else { view.onEvent({ t: 'round' }, demo); snapPrev(demo); }
  audio.music('title');
  if (net) { net.setEls(opt.els); net.setName(opt.name); }
  else { const m = hash.match(/room-([a-z0-9]{1,16})/i); if (m) { $('lbCode').value = m[1]; joinRoom(); } } // 確認用: #room-1234 で、その部屋に直接入る
  drawLobby();
}
function joinRoom() {
  if (window.__goFull) window.__goFull();
  let code = $('lbCode').value.trim().toLowerCase().slice(0, 16);
  if (!code) code = String(100000 + Math.floor(Math.random() * 900000)); // 空なら、6けたの合言葉を作る
  $('lbCode').value = code; $('lbCode').blur();
  audio.play('ui_ok'); connect(code, FORCE_LOCAL ? 'local' : 'p2p');
}
function connect(code, kind) {
  if (net) net.leave();
  netMsg = ''; netKind = kind; netStage = kind === 'p2p' ? 'load' : 'ok'; netPeers = 0; netWarn = '';
  const tp = kind === 'p2p' ? p2pTransport(code, (st) => {
    if (!net || net.tp !== tp) return;
    if (st.stage === 'err') { netWarn = st.msg || ''; connect(code, 'local'); netWarn = st.msg || ''; netStage = 'fallback'; drawLobby(); return; } // 部品を読み込めない: 同じPCの別タブどうしに切り替える
    if (st.stage === 'tick') { if (hash.includes('netdebug')) drawLobby(); return; }
    if (st.stage === 'warn') netWarn = st.msg || ''; else { netStage = st.stage; if (st.peers !== undefined) netPeers = st.peers; }
    drawLobby();
  }, P2P_FAKE || P2P_URL) : localTransport(code, NETSIM);
  net = createSession(tp, {
    onLobby: drawLobby, onStart: startNetMatch,
    onDrop: (seat, g, isMe) => { if (isMe) banner('接続が切れました'); else feedNote(seat); },
    onDesync: () => { netMsg = '試合の内容がずれました。部屋に戻ってやり直してください'; },
    onMismatch: () => { netMsg = '相手と版が違います。両方のページを読み込み直してください'; drawLobby(); },
  });
  net.tp = tp; net.setEls(opt.els); net.setName(opt.name); drawLobby();
}
function feedNote(seat) { const d = document.createElement('div'); d.className = 'fd tab'; d.innerHTML = `<i class="hat" style="background:${hex(MAGE_COL[seat])}"></i>CPUに交代`; $('feed').prepend(d); setTimeout(() => d.remove(), 4000); }
function drawLobby() {
  if (scene !== 'lobby') return;
  const on = !!net, ids = on ? net.seatIds() : [], host = on && net.isHost();
  $('lbSeats').innerHTML = on ? [0, 1, 2, 3].map((i) => {
    const id = ids[i]; if (!id) return `<div class="seat tab cpu" style="--c:${hex(MAGE_COL[i])}"><i class="hat"></i>CPU</div>`;
    const sk = skillsOf(...net.peerEls(id));
    return `<div class="seat tab${id === net.id ? ' me' : ''}" style="--c:${hex(MAGE_COL[i])}"><i class="hat"></i>${net.peerName(id) ? `<b class="nm">${net.peerName(id)}</b>` : ''}${[sk.atk, sk.mov, sk.spc].map((k) => `<span class="si" style="background:${hex(SPELL_COL[k])}">${icon(k)}</span>`).join('')}${ultOf(net.peerEls(id)).name}${i === 0 ? '<span class="ho">進行役</span>' : ''}</div>`;
  }).join('') : '';
  const busy = on && net.busy(), full = on && !ids.includes(net.id);
  $('lbStart').hidden = !on; $('lbStart').disabled = !host || busy; $('lbStart').textContent = host ? 'はじめる' : '進行役を待っています';
  const alone = on && ids.length < 2;
  let note = netMsg || (full ? 'この部屋は満員です(4人まで)' : busy ? '試合中です。終わるまでお待ちください'
    : !on ? '' : netStage === 'load' ? 'つなぐ準備をしています…'
    : netKind === 'local' && alone ? (netStage === 'fallback' ? 'ここでは離れた相手とつなげません。同じPCの別タブどうしならつながります' : '同じ合言葉を入れた人が、ここに並びます(同じPCの別タブどうし)')
    : alone ? '同じ合言葉を入れた人が、ここに並びます。見つかるまで十数秒かかることがあります' : '');
  if (hash.includes('netdebug') && on) note = `[${netKind}/${netStage}/peers ${netPeers}] ${net.tp.diag || netWarn}`;
  $('lbNote').hidden = !note; $('lbNote').textContent = note;
}
function startNetMatch(c, seat) {
  ME = seat; menu = false; netMsg = ''; touchReset(); names = (c.names || []).map(cleanName);
  state = createMatch({ seed: c.seed, difficulty: c.diff, humans: c.seats.map((_, i) => i), els: Object.fromEntries(c.els.map((e, i) => [i, e])) });
  runner = createRunner(net, C.DT);
  buildMatchHud(state);
  scene = 'play'; paused = false; acc = 0; timeScale = 1; hitStopUntil = 0; slow = 1;
  show('lobby', false); show('title', false); show('result', false); show('pause', false); show('hud', true); show('spec', false);
  $('feed').innerHTML = ''; $('nums').innerHTML = '';
  view.onEvent({ t: 'round' }, state); snapPrev(state); faceCenter();
  banner('ROUND 1', true); audio.play('round'); audio.music('battle');
  lockPointer();
}
// マルチプレイの1フレーム: 自分の入力を先送りで送り、全員ぶんそろったコマから進める
function netFrame(dt) {
  const s = state, me = s.ents[ME];
  slow += (1 - slow) * (1 - Math.exp(-3.2 * dt)); timeScale = 1;
  runner.advance(dt,
    () => packInput(net.dropped || menu || !me.alive ? neutralInput() : playerInput(s, C.DT * GROUP)),
    (inputs, g) => {
      for (const e of s.ents) { if (e.human && net.isBot(e.id, g)) e.human = false; prev[e.id].x = e.x; prev[e.id].z = e.z; }
      const evs = step(s, inputs); for (let i = 0; i < evs.length; i++) onEvent(evs[i]);
    },
    () => hashState(s));
  alphaNow = runner.alpha;
  const w = runner.waited > 0.5, el = $('netwait');
  if (w || netMsg) { el.hidden = false; el.textContent = netMsg || '相手の通信を待っています…'; } else el.hidden = true;
}

// ===== スキル一覧(第16版): それぞれのスキルの効果を、説明・数値・実際に撃つ様子で見る =====
const ELN = { F: '火', I: '氷', L: '雷', E: '土', W: '風', G: '重力', D: '闇', P: '草', B: '獣', S: '刃' };
const DESC = {
  aF: '当たると爆発する火の玉。まわりの相手も巻きこむ。', aI: '速い氷の槍。当たった相手の足を鈍らせる。', aL: '一瞬で届く雷。当たった相手を少ししびれさせる。', aE: '重い岩。相手を大きく吹き飛ばし、建物や物を壊しやすい。',
  aW: '幅のある風の刃。威力は低いが、相手を押しのける。跳べばよけられる。', aG: '当たった相手を手前へ引き寄せ、少し足を鈍らせる。', aD: '与えたダメージの一部を、自分の体力として吸う。', aP: '速い葉の刃。当たった相手に毒が回る。',
  mF: '出発点で爆発を起こして跳ぶ。近くの相手を吹き飛ばす。', mI: 'すべって動き、出発点に氷の柱を残す。柱は壁になる。', mL: '一瞬で移動し、通り道の相手をしびれさせる。', mE: '跳んで、着地で衝撃波を起こす。建物も壊せる。',
  mW: '遠く・速く動けて、すぐまた使える。', mG: '跳んで、着地でまわりの相手を引き寄せ、一瞬止める。', mD: '影に潜って動く。動いている間はずっと無敵。', mP: '蔓で跳ぶ。使うたびに体力が少し戻る。',
  sF: '炎をまとう。その間は自分の技の威力が1.3倍になり、当てた相手が燃える。', sI: '冷気を広げる。その間、近くにいる相手は足が鈍り続ける。', sL: '雷をまとう。その間、足が1.35倍速くなり、技の構えと戻りが短くなる。',
  sE: '岩をまとう。その間、受けるダメージが半分になり、のけぞらず、構えも崩されない。', sW: '風をまとう。その間、飛んでくる弾を吹き散らし、ジャンプが高くなる。', sG: 'まわりの相手を重くする。足が鈍り、移動スキルが使えなくなり、宙にいれば落ちる。ダメージはない。',
  sD: '姿を消す。離れた相手からは見えなくなる。攻撃すると解ける。', sP: '体力がじわじわ戻る。火・毒・種も消える。',
  FF: '大きな火の玉。当たると広く爆発する。', FI: '目の前を扇形に吹き飛ばす。飛んでくる弾もはね返す。', FL: '狙った場所に、少し遅れて大きな流星が落ちる。', FE: '目の前に爆弾岩を置く。少したつか、攻撃が当たると大爆発する。',
  FW: '幅のある炎の波。当たった相手は燃え続ける。', FG: '狙った場所のまわりに、隕石が続けて落ちる。', FD: '黒い炎。爆発して燃やし、与えたダメージの半分を吸う。', FP: '狙った場所を燃える野原にする。中にいる相手は焼かれ、木箱なども焼ける。',
  II: '氷の槍を扇形にまとめて放つ。当たると足が鈍る。', IL: '目の前に氷の柱を並べて、壁にする。', IE: '氷のゴーレムを呼ぶ。近くの相手を殴り飛ばす。', IW: '狙った場所に吹雪を起こす。中の相手は凍えて足が鈍る。',
  IG: '氷の塊を落とす。当たると足が鈍り、落ちた所に氷の柱が残る。', ID: '当たった相手を凍らせて、しばらく動けなくする。', IP: 'まわりの相手の足を止め、そのあとも鈍らせる。',
  LL: '雷が、当たった相手から近くの相手へ飛び移る。', LE: '物を引き寄せてつかみ、もう一度撃つと投げつける。', LW: '狙った場所に雷雲を置く。中の相手に雷が落ち続ける。', LG: '雷で相手をしびれさせ、手前へ強く引き寄せる。',
  LD: '相手の魔力を焼き、与えたダメージの半分を吸う雷。', LP: '雷の樹を立てる。近づいた相手に雷を撃ち続ける。',
  EE: '大岩を転がす。通り道の相手と物をなぎ倒す。', EW: 'まわりの岩や物を集めて身のまわりで回し、最後に撃ち出す。', EG: 'まわりの瓦礫や物を浮かせて、狙った向きへまとめて撃ち出す。', ED: '狙った場所を影の棘で囲み、相手を閉じこめる。', EP: '大樹を立てる。近くにいると体力が戻る。',
  WW: '前へ進む竜巻。巻きこんだ相手を振り回し、最後に吹き飛ばす。', WG: '目の前の相手を、手前へ強く吸い寄せる。', WD: '狙った場所を闇の霧でおおう。中の相手は狙いが乱れ、足が鈍る。', WP: '扇形に花粉をまく。当たった相手は毒が回り、足が鈍る。',
  GG: '人も物も吸いこみ続け、最後にはじける。', GD: '狙った場所を押しつぶし、相手をしばらく動けなくする。', GP: '地を走る根。当たった相手の足を止める。',
  DD: '狙った場所を奈落にする。中の相手は足が鈍り、体力を吸われる。', DP: '種を植えつける。しばらくの間、相手の体力を吸い続ける。', PP: '茨の茂みをつくる。入った相手は足を取られ、中では鈍って傷つく。',
};
Object.assign(DESC, { // 第21版: 属性ごとの違いをはっきりさせた攻撃と、獣・刃
  aF: '当たると大きく爆発する火の玉。まわりの相手も巻きこみ、燃やす。', aI: '速い氷の槍。当たった相手の足を長く鈍らせる。',
  aL: '一瞬で届く雷。当たった相手から近くの相手へ次々に伝い、魔物もまとめて焼く。', aE: '遅くて重い岩。相手を大きく吹き飛ばして一瞬止め、建物をよく壊す。',
  aG: '当たった相手を手前へ強く引き寄せ、足を鈍らせる。', aD: '壁や障害物をすり抜けて飛ぶ影の弾。与えたダメージの一部を吸う。', aP: '相手を追いかけて曲がる葉。当たると毒。',
  aB: '小さな魔物を出す。相手を追いかけてかみつく。赤・青・黄の3体まで。7秒たつか倒されると消え、消えた1体ごとに待ち時間。長押しで2体。', aS: '目の前を横に切り裂く。届く相手・物すべてに当たる。射程は短い。',
  mB: '飛びかかり、着地でまわりにかみつく。', mS: '一瞬で駆け抜け、通り道の相手を斬る。',
  sB: '大きな魔物を1体出す。体力が多く、近づいた相手を重い一撃で殴る。14秒たつか倒されると消え、待ち時間は消えてから。', sS: '刃を構える。その間は自分の技の威力が1.2倍になり、当てた相手に裂傷(じわじわ減る)。',
  zC: '竜化の間の攻撃。炎の息を前へ吐く。遠くまで届き、当てた相手が燃える。', zR: '竜化の間の特殊。咆哮でまわりの相手を吹き飛ばし、しびれさせる。',
  aI: '速い氷の槍。当たった相手の足を長く鈍らせる。鈍っている相手にもう一度当てると、一瞬凍りつく。',
  BB: '大きな魔物を呼び出す。', SS: '空間ごと切り裂く。細い線が30m先まで走り、一瞬おいて、線の上の相手・壁・物をまとめて断つ。壁の向こうにも届く。', BS: '裂傷を負わせる使い魔を3体出す。',
});
for (const c of 'FILEWGDP') { DESC[c + 'B'] = `${ELN[c]}の力を帯びた使い魔を3体出す。かみつくと${ELN[c]}の効果が乗る。`; DESC[c + 'S'] = `${ELN[c]}をまとった大きな斬撃を飛ばす。人も物も貫いて進む。`; }
function statsOf(k) {
  const combo = k[0] === k[0].toUpperCase(), d = combo ? POW[k] : SPELLS[k], o = [], zone = d.kind === 'zone' || d.kind === 'tornado', n1 = (v) => +(+v).toFixed(1);
  if (d.dmg) o.push(['威力', zone ? n1(d.dmg) + '×連続' : n1(d.dmg) + (d.aoeDmg ? '+' + n1(d.aoeDmg) : '') + (d.n && (d.kind === 'fan' || d.kind === 'meteor') ? '×' + d.n : '')]);
  if (d.endDmg) o.push(['最後に', n1(d.endDmg)]);
  if (!combo && d.cost) o.push(['魔力', d.cost]);
  if (k[0] === 'a') o.push(['長押し', '威力' + n1(POW[k].dmg)]);
  if (d.cd) o.push(['待ち', d.cd + '秒']);
  if (d.dist && (d.kind === 'dash' || d.kind === 'blink')) o.push(['距離', d.dist + 'm']);
  if (d.iframe) o.push(['無敵', d.iframe + '秒']);
  const reach = d.kind === 'summon' ? 0 : d.range || (d.speed && d.life ? d.speed * d.life : 0); if (reach) o.push(['射程', Math.round(reach) + 'm']);
  const rad = d.aoe || d.quake || ((zone || d.kind === 'meteor' || d.kind === 'nova' || d.kind === 'buff' || d.kind === 'curse') ? d.r : 0); if (rad) o.push(['範囲', n1(rad) + 'm']);
  if (d.dur) o.push(['持続', n1(d.dur) + '秒']);
  for (const [f, l] of [['slow', '鈍足'], ['stun', 'しびれ'], ['root', '足止め'], ['burn', '燃焼'], ['pois', '毒'], ['leech', '吸収'], ['lock', '移動封じ']]) if (d[f]) o.push([l, n1(d[f]) + '秒']);
  if (d.heal && d.kind !== 'summon') o.push(['回復', d.kind === 'buff' ? '毎秒' + d.heal : n1(d.heal)]);
  if (d.kb <= -4) o.push(['引き寄せ', '']); else if (d.kb >= 10) o.push(['吹き飛ばし', '']);
  if (d.manaBurn) o.push(['魔力を焼く', n1(d.manaBurn)]);
  if (d.kind === 'wall' || d.kind === 'cage') o.push(['数', d.n]);
  if (d.kind === 'summon') { const pr = PROP[d.prop]; if (!d.dmg && pr.dmg) o.push(['威力', n1(pr.dmg)]); if (d.heal) o.push(['回復', n1(d.heal) + '×連続']); if (d.range) o.push(['範囲', n1(d.range) + 'm']); if (pr.life) o.push(['持続', n1(pr.life) + '秒']); }
  return o;
}
let book = null, bookKey = 'aF', bookT = 0, bookN = 0, bookVO = '';
const BK = { ax: -2, az: -11.8, bx: 6 }; // 撃つ人と的の立ち位置(大広間の南がわ。うしろは回廊のアーチ)
function buildBook() {
  const bk = (k) => `<button class="bk" data-k="${k}" style="--sc:${hex(SPELL_COL[k])}" title="${SPELLS[k].name}">${icon(k)}</button>`;
  $('bkList').innerHTML = [['a', '攻撃', ATK_KEYS], ['m', '移動', MOVE_KEYS], ['s', '特殊', SPC_KEYS]].map(([b, l, ks]) => `<div class="bh">${BADGE[b]}${l}</div><div class="bg">${ks.map(bk).join('')}</div>`).join('')
    + `<div class="bh">${BADGE.u}必殺技</div><button class="pk ult bku" data-k="ULT"></button><div class="bg">${SPELL_KEYS.map(bk).join('')}</div>`;
  $('bkList').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { if (bookKey === b.dataset.k) return; bookKey = b.dataset.k; audio.play('ui_move'); drawBook(); newBook(); }));
  $('bookBtn').addEventListener('click', openBook);
  $('bkBack').addEventListener('click', closeBook);
}
function drawBook() {
  const k = bookKey; let h;
  $('bkList').querySelector('.bku').innerHTML = ultTile(opt.els);
  $('bkList').querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.k === k));
  if (k === 'ULT') {
    const u = ultOf(opt.els);
    h = `<h3><span class="si" style="--sc:var(--bolt)">${icon('UL')}</span>${u.name}</h3><p>選んだ属性の組み合わせで決まる(どの枠に入れても、2属性ならどちらが多くても同じ)。ゲージが満ちたら <kbd>Q</kbd>。${u.beast ? `ドラゴンに変身する(${C.BEAST_T}秒)。体が大きく、足が速く、打たれ強くなる。攻撃は炎の息、特殊は咆哮、移動は獣跳びに変わる。` : '組み合わせ技が3つ、強化されて続けて出る。'}</p>`
      + `<div class="bcs">${u.keys.map((q) => `<span class="bc"><span class="si" style="background:${hex(SPELL_COL[q])}">${icon(q)}</span>${SPELLS[q].name}</span>`).join('')}</div>`;
  } else {
    const combo = k[0] === k[0].toUpperCase();
    h = `<h3><span class="si" style="--sc:${hex(SPELL_COL[k])}">${icon(k)}</span>${SPELLS[k].name}${combo ? `<small>${ELN[k[0]]}+${ELN[k[1]]}</small>` : ''}</h3><p>${DESC[k]}</p>`
      + `<div class="bcs">${statsOf(k).map(([l, v]) => `<span class="bc">${l}${v !== '' ? `<b>${v}</b>` : ''}</span>`).join('')}</div>`;
  }
  $('bkCard').innerHTML = h;
}
function openBook() {
  audio.init(); audio.play('ui_ok');
  scene = 'book'; paused = false; acc = 0; timeScale = 1; slow = 1;
  show('title', false); show('book', true);
  drawBook(); newBook();
}
function closeBook() { view.camera.clearViewOffset(); view.camera.updateProjectionMatrix(); bookVO = ''; book = null; audio.play('ui_move'); toTitle(); }
// 見本の舞台: 自分(撃つ人)と的の2人だけ。CPUは動かさず、決まった手順をくり返す
function newBook() {
  const el = (c) => 'FILEWGDP'.indexOf(c) + 1, k = bookKey;
  const els = k === 'ULT' ? opt.els.slice() : k[0] === 'a' ? [el(k[1]), 5, 4] : k[0] === 'm' ? [1, el(k[1]), 4] : k[0] === 's' ? [4, 5, el(k[1])] : [1, 5, 4];
  const s = createMatch({ seed: 7, difficulty: 'easy', humans: [0, 1, 2, 3], els: { 0: els, 1: [4, 5, 4], 2: [1, 1, 1], 3: [1, 1, 1] } });
  for (let i = 0; i < 600 && s.phase !== 'fight'; i++) step(s, {});
  s.items.length = 0;
  if (k !== 'ULT' && k[0] === k[0].toUpperCase()) s.ents[ME].atk = k; // 組み合わせ技は、攻撃の枠に入れて撃たせる
  book = state = s; bookT = 0; bookN = 0;
  resetBookStage(s);
  view.onEvent({ t: 'round' }, s); snapPrev(s);
}
function resetBookStage(s) {
  const put = (e, x, z, a) => { e.x = x; e.z = z; e.y = groundAt(s, x, z); e.vy = 0; e.aim = e.face = a; };
  s.projs.length = 0; s.meteors.length = 0; s.zones.length = 0;
  for (let i = s.props.length - 1; i >= 0; i--) if (s.props[i].owner >= 0) s.props.splice(i, 1); // 呼び出した物は片づける
  const me = s.ents[ME], d = s.ents[1];
  put(me, BK.ax, BK.az, 0); put(d, bookKey[0] === 's' ? BK.ax + 4.5 : BK.bx, BK.az, Math.PI); put(s.ents[2], 30, 40, 0); put(s.ents[3], -30, 40, 0);
  for (const e of [me, d]) {
    e.hp = C.HP; e.mana = C.MANA; e.state = 'idle'; e.spell = null; e.pow = false; e.chT = 0; e.held = -1; e.spcCd = 0; e.dodgeCd = 0; e.lockT = 0; e.kx = 0; e.kz = 0;
    e.burnT = e.slowT = e.stunT = e.rootT = e.poisT = e.leechT = e.blindT = e.orbitT = 0; e.bt.fill(0);
  }
  for (const p of s.props) { p.heldBy = -1; if (p.orbit >= 0) p.orbit = -1; }
  if (bookKey === 'sP') me.hp = 60; // 光合成は、減った体力が戻る所を見せる
  snapPrev(s);
}
function bookTick(s) {
  const me = s.ents[ME], d = s.ents[1], k = bookKey, sp = SPELLS[k];
  const kind = k === 'ULT' ? 'ult' : k[0] === 'a' ? 'atk' : k[0] === 'm' ? 'mov' : k[0] === 's' ? 'spc' : 'combo';
  bookT += C.DT;
  if (bookT >= { atk: 3.2, mov: 2.6, spc: 7, ult: 7.5, combo: 6.5 }[kind]) { bookT = 0; bookN++; resetBookStage(s); }
  s.fightT = 0; me.mana = C.MANA; d.mana = C.MANA; me.hp = Math.max(me.hp, 40); d.hp = Math.max(d.hp, 40); // 範囲は縮まず、魔力は減らず、倒れない
  const t = bookT, at = (x) => t >= x && t < x + C.DT, a = neutralInput(), b = neutralInput();
  a.hasAim = b.hasAim = true; a.aim = 0; b.aim = Math.PI; a.aimDist = b.aimDist = Math.max(3, Math.hypot(d.x - me.x, d.z - me.z));
  const holdTo = (w) => t >= 0.5 && t < 0.5 + w + C.CHARGE_T + 0.25;
  if (kind === 'atk') { if (at(0.5)) a.cast = true; if (bookN % 2 === 1 && holdTo(sp.windup)) a.hold = true; } // 1回おきに、長押しの形
  else if (kind === 'mov') { if (t >= 0.45 && t < 0.62) a.mx = 1; if (at(0.5)) { me.dodgeCd = 0; a.dodge = true; } }
  else if (kind === 'spc') { // 効き目が見えるように、属性ごとに的と自分の動きを変える
    if (at(0.5)) a.special = true;
    const c = k[1], shots = (o, ...ts) => { for (const x of ts) if (at(x)) o.cast = true; };
    if (c === 'F') shots(a, 1.6, 3.0, 4.4);                                                    // 焔纏い: 撃った相手が燃える
    else if (c === 'I') { if (t > 1.3 && t < 5.5) b.mx = 1; }                                  // 凍気: 的が離れようとするが、足が鈍い
    else if (c === 'L') { if (t > 1.2 && t < 5.4) a.mz = Math.sin((t - 1.2) * 2.6) > 0 ? 1 : -1; shots(a, 1.5, 2.4, 3.3, 4.2); } // 雷走り: 速く動き、速く撃つ
    else if (c === 'E') shots(b, 1.4, 2.5, 3.6);                                               // 岩鎧: 的の岩弾を受けても半分
    else if (c === 'W') { shots(b, 1.4, 2.3, 3.2); if (at(3.9)) a.jump = true; }               // 風の護り: 的の弾を吹き散らす
    else if (c === 'G') { if (t > 1.3 && t < 4.5) b.mx = 1; if (at(1.6) || at(2.6)) b.dodge = true; } // 重力の枷: 的は動きが鈍く、移動スキルが出ない
    else if (c === 'D') { if (t > 1.3 && t < 3.6) a.mz = 1; else if (t >= 3.6 && t < 5.2) a.mz = -1; } // 闇隠れ: 消えたまま歩く
  }
  else if (kind === 'ult') { if (at(0.5)) { me.ult = C.ULT_MAX; a.ult = true; } }
  else if (sp.kind === 'grab') { if (at(0.5) || at(1.9)) a.cast = true; }
  else { if (at(0.5)) a.cast = true; if (holdTo(sp.windup)) a.hold = true; } // 必殺技の中で出る、強化した形で見せる
  for (const e of s.ents) { prev[e.id].x = e.x; prev[e.id].z = e.z; }
  return step(s, { [ME]: a, 1: b });
}
function bookCamera(camera) {
  const W = innerWidth, H = innerHeight, vo = W + 'x' + H;
  // 一覧に隠れない所へ絵をずらし、撃つ人と的の両方が見える幅になるまでカメラを引く
  const wide = W >= 760, left = wide ? $('bkList').getBoundingClientRect().right : 0, f = (W - left) / W;
  if (vo !== bookVO) { bookVO = vo; if (wide) camera.setViewOffset(W, H, -left / 2, H * 0.05, W, H); else camera.setViewOffset(W, H, 0, -H * 0.2, W, H); }
  const D = clamp(11.5 / (1.2 * (W / H) * f), 9.5, 14.5);
  camera.position.set(2.5, 2.2 + D * 0.33, BK.az + D * 0.94); camera.lookAt(2, 1.1, BK.az);
  cam.cx = camera.position.x; cam.cy = camera.position.y; cam.cz = camera.position.z; cam.yaw = -Math.PI / 2;
}
function newDemo() { demo = createMatch({ seed: (Math.random() * 1e9) | 0, difficulty: 'normal', humans: [] }); view.onEvent({ t: 'round' }, demo); snapPrev(demo); }
function startMatch() {
  names = [];
  touchReset(); if (window.__goFull) window.__goFull();
  if (net) { net.leave(); net = null; runner = null; } ME = 0; menu = false;
  audio.init();
  audio.play('ui_ok');
  state = createMatch({ seed: (Date.now() & 0x7fffffff), difficulty: opt.diff, humans: [ME], els: { [ME]: FORCE_ELS || opt.els } });
  buildMatchHud(state);
  scene = 'play'; paused = false; acc = 0; timeScale = 1; hitStopUntil = 0; slow = 1;
  show('title', false); show('result', false); show('pause', false); show('hud', true); show('spec', false);
  $('feed').innerHTML = ''; $('nums').innerHTML = '';
  view.onEvent({ t: 'round' }, state); snapPrev(state); faceCenter();
  banner('ROUND 1', true); audio.play('round'); audio.music('battle');
  if (!AUTO) lockPointer();
}
// 試合ごとのHUD: 自分の3つのスキルと、全員のスキル
function buildMatchHud(s) {
  const me = s.ents[ME]; for (let i = 0; i < 4; i++) $('ob' + i).hidden = true;
  $('slots').innerHTML = `<div class="sl" id="sl_u"><span class="si">${icon('UL')}</span><i class="cdv"></i>${BADGE.u}</div>` + [['a', me.atk], ['m', me.mov], ['s', me.spc]].map(([slot, k]) => `<div class="sl" id="sl_${slot}" style="--sc:${hex(SPELL_COL[k])}"><span class="si">${icon(k)}</span><i class="cdv"></i>${BADGE[slot]}</div>`).join('');
  $('top').innerHTML = s.ents.map((e) => `<div class="chip tab${e.id === ME ? ' me' : ''}" id="chip${e.id}" style="--c:${hex(MAGE_COL[e.id])}"><i class="hat"></i><div class="col"><div class="mini"><i></i></div><div class="lo">${[e.atk, e.mov, e.spc].map((k) => `<span style="background:${hex(SPELL_COL[k])}">${icon(k)}</span>`).join('')}</div>${names[e.id] ? `<b class="nm">${names[e.id]}</b>` : ''}</div><i class="pip"></i><i class="pip"></i></div>`).join('');
  for (const e of s.ents) { const ob = $('ob' + e.id); if (names[e.id]) ob.dataset.n = names[e.id]; else delete ob.dataset.n; }
  lastHold = false;
}
function setPaused(p) {
  if (scene !== 'play') return;
  if (net) { // マルチプレイ: 試合は止めず、メニューだけ開く(開いている間は操作しない)
    menu = p; show('pause', p); if (p) touchReset();
    if (p) { if (document.exitPointerLock && cam.locked) document.exitPointerLock(); inp.fire = false; inp.spec = false; } else lockPointer();
    return;
  }
  paused = p; show('pause', p); if (p) touchReset();
  if (p) { if (document.exitPointerLock && cam.locked) document.exitPointerLock(); inp.fire = false; inp.spec = false; }
  else { lockPointer(); lastNow = performance.now(); }
}
function faceCenter() {
  const e = state.ents[ME]; cam.yaw = Math.atan2(-e.z, -e.x); cam.pitch = -0.16;
  cam.px = e.x; cam.pz = e.z;
}
function snapPrev(s) { for (const e of s.ents) { prev[e.id].x = e.x; prev[e.id].z = e.z; } }

// ---- HUD ----
let bannerT = 0;
function banner(text, hold) {
  const c = $('center'); c.textContent = text; c.className = ''; void c.offsetWidth; c.className = hold ? 'hold' : 'show';
  bannerT = hold ? 99 : 0.9;
}
function feed(by, id, key, ring) {
  const f = document.createElement('div'); f.className = 'fd tab';
  f.innerHTML = (by >= 0 ? `<i class="d" style="--c:${hex(MAGE_COL[by])}"></i>${key ? icon(key) : '▶'}` : '') + `<i class="d" style="--c:${hex(MAGE_COL[id])}"></i>${ring ? '↓' : '×'}`;
  $('feed').appendChild(f); setTimeout(() => f.remove(), 3300);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
}
const pj = { x: 0, y: 0, vis: false };
function numPop(x, z, n, big) {
  view.project(x, 2.6 + (state ? groundAt(state, x, z) : 0), z, pj); if (!pj.vis) return;
  const d = document.createElement('div'); d.className = 'num' + (big ? ' big' : ''); d.textContent = n;
  d.style.left = (pj.x * 100) + '%'; d.style.top = (pj.y * 100) + '%';
  $('nums').appendChild(d); setTimeout(() => d.remove(), 720);
}
let lastHold = false, vig = 0, manaNo = 0;
let pickKey = '';
function drawHud(s, dt) {
  { // 手の届く杖があれば、F と、その杖の3つの技を出す
    const me = s.ents[ME], st = me.alive && s.phase === 'fight' ? staffNear(s, me) : null, key = st ? st.id + ':' + st.els.join('') : '';
    if (key !== pickKey) { pickKey = key; const el = $('pickup'); if (st) { const sk = skillsOf(st.els[0], st.els[1], st.els[2]); el.innerHTML = (TOUCH ? '持ち替え ' : '<kbd>F</kbd>') + [sk.atk, sk.mov, sk.spc].map((k) => `<span class="si" style="--sc:${hex(SPELL_COL[k])}">${icon(k)}</span>`).join(''); } show('pickup', !!st); }
  }
  { const me = s.ents[ME], cr = $('cross'), c = me.state === 'charge' ? Math.min(1, me.chT / C.CHARGE_T) : 0; cr.style.setProperty('--ch', c.toFixed(3)); cr.classList.toggle('full', !!me.pow); cr.classList.toggle('chg', me.state === 'charge'); } // 照準のまわりに溜めの輪
  const me = s.ents[ME];
  $('hp').firstElementChild.style.width = clamp(me.hp / C.HP * 100, 0, 100) + '%';
  $('hp').classList.toggle('low', me.hp < C.HP * 0.3);
  $('mp').firstElementChild.style.width = (me.mana / C.MANA * 100) + '%';
  const holding = me.held >= 0, okA = holding || me.mana >= SPELLS[me.atk].cost, okS = holding || (me.mana >= SPELLS[me.spc].cost && me.spcCd <= 0);
  $('mp').lastElementChild.style.left = ((holding ? 0 : SPELLS[me.spc].cost) / C.MANA * 100) + '%'; // 特殊に要る魔力の目印
  if (holding !== lastHold) { lastHold = holding; $('sl_a').querySelector('.si').innerHTML = icon(holding ? 'TH' : me.atk); } // つかんでいる間は、攻撃 = 投げる
  { // 使い魔の3つの枠: 色つき = 出ている / 白 = 出せる / 暗い = 待ち時間
    let el = $('sl_a').querySelector('.imps'); const show = me.atk === 'aB' && !holding;
    if (show && !el) { el = document.createElement('i'); el.className = 'imps'; el.innerHTML = '<b></b><b></b><b></b>'; $('sl_a').appendChild(el); }
    if (el) { el.hidden = !show; if (show) for (let k = 0; k < 3; k++) { const d = el.children[k], st = me.impUp[k] ? hex(IMP_COL[k]) : me.impCd[k] > 0 ? 'rgba(43,33,53,.45)' : '#fff'; if (d.dataset.s !== st) { d.dataset.s = st; d.style.background = st; } } }
  }
  $('sl_a').classList.toggle('no', !okA); $('sl_s').classList.toggle('no', !okS);
  if (TOUCH) { const c = $('tChg'); if (c.dataset.k !== me.atk) { c.dataset.k = me.atk; c.innerHTML = icon(me.atk); c.style.setProperty('--sc', hex(SPELL_COL[me.atk])); } c.classList.toggle('no', !okA); c.classList.toggle('on', me.state === 'charge'); }
  $('sl_s').querySelector('.cdv').style.height = (holding ? 0 : me.spcCd / SPELLS[me.spc].cd * 100) + '%';
  { const u = me.ult / C.ULT_MAX, el = $('sl_u'); el.querySelector('.cdv').style.height = ((1 - u) * 100) + '%'; el.classList.toggle('full', u >= 1); el.classList.toggle('act', me.state === 'ult'); } // 必殺技のゲージ
  const cd = me.dodgeCd / SPELLS[me.mov].cd;
  $('sl_m').classList.toggle('no', cd > 0); $('sl_m').querySelector('.cdv').style.height = (cd * 100) + '%';
  $('sl_a').classList.toggle('act', me.state !== 'idle' && me.spell === me.atk); $('sl_s').classList.toggle('act', me.state !== 'idle' && me.spell === me.spc); $('sl_m').classList.toggle('act', me.state === 'dodge');
  $('cross').classList.toggle('no', !okA);
  for (const e of s.ents) {
    const ch = $('chip' + e.id); ch.classList.toggle('dead', !e.alive);
    ch.querySelector('.mini i').style.width = clamp(e.hp / C.HP * 100, 0, 100) + '%';
    const pips = ch.querySelectorAll('.pip'); pips.forEach((p, i) => p.classList.toggle('on', e.wins > i));
    if (e.id === ME) continue;
    const ob = $('ob' + e.id);
    if (!e.alive) { ob.hidden = true; continue; }
    view.project(e.x, 3.25 + e.y, e.z, pj);
    { const seen = pj.vis && (!me.alive || !losBlocked(s, cam.cx, cam.cz, e.x, e.z, cam.cy - 1.3, e.y + 0.6)); obSeen[e.id] = seen ? 0.2 : Math.max(0, (obSeen[e.id] || 0) - dt); } // 壁や建物の向こうにいる相手の体力バーは出さない(ちらつき止めに0.2秒だけ残す)
    ob.classList.toggle('mk', !!e.marked);
    ob.hidden = !pj.vis || !(obSeen[e.id] > 0 || e.marked); ob.style.left = (pj.x * 100) + '%'; ob.style.top = (pj.y * 100) + '%';
    ob.firstElementChild.style.width = clamp(e.hp / C.HP * 100, 0, 100) + '%';
  }
  vig = Math.max(0, vig - dt * 2.2); $('vig').style.opacity = vig * (opt.lessFlash ? 0.35 : 1);
  if (manaNo > 0) { manaNo -= dt; if (manaNo <= 0) $('mp').classList.remove('no'); }
  { const me0 = s.ents[ME], edge = s.safeR - Math.hypot(me0.x, me0.z); show('warn', s.phase === 'fight' && me0.alive && (me0.outT > 0 || (s.fightT > C.SHRINK_START && edge < 5))); } // 自分が範囲の外にいるか、縮む縁がすぐそば(5m)まで来た時だけ(第25版: 縮んでいる間ずっと出すのをやめた)
  show('cross', me.alive); show('spell', me.alive);
  { const sn = $('seen'); sn.hidden = !(me.alive && me.marked && s.phase === 'fight'); sn.classList.toggle('hurt', me.idleT > C.IDLE_HURT); } // 自分の居場所がばれている印(戦えば消える)。体力が減り始めたら赤く脈打つ
  if (bannerT > 0 && bannerT < 50) { bannerT -= dt; }
}

// ---- 手応え: 出来事 → 音・揺れ・止め ----
function spat(x, z) {
  const dx = x - cam.cx, dz = z - cam.cz, d = Math.hypot(dx, dz) || 1;
  const rx = -Math.sin(cam.yaw), rz = Math.cos(cam.yaw);
  return { pan: clamp((dx * rx + dz * rz) / d, -1, 1) * 0.7, vol: clamp(1.1 - d / 48, 0.12, 1) };
}
function hitStop(sec) { const now = performance.now(); if (now < hitStopUntil) return; hitStopUntil = now + sec * 1000; }
function slowMo(k) { if (!AUTO) slow = Math.min(slow, k); }
function trauma(v) { cam.trauma = clamp(cam.trauma + v, 0, 1); }
const isU = (ev) => !!ev.pow && !!ev.spell && ev.spell[0] !== 'a'; // 必殺技から出たもの(長押しの攻撃は含めない)
function onEvent(ev) {
  const s = state;
  view.onEvent(ev, s);
  const me = s.ents[ME];
  switch (ev.t) {
    case 'windup': { const e = s.ents[ev.id]; audio.play('windup', { ...spat(e.x, e.z), dur: ev.dur, vol: ev.id === ME ? 0.6 : 0.3 }); break; }
    case 'cast': {
      audio.play('cast_' + ev.spell, spat(ev.x, ev.z));
      if (ev.id === ME) { trauma(0.08 + SPELLS[ev.spell].tier * 0.04); cam.kick = Math.max(cam.kick, 0.3 + SPELLS[ev.spell].tier * 0.2); }
      if (ev.ult) audio.play('powCast', { ...spat(ev.x, ev.z), vol: ev.id === ME ? 1 : 0.45 }); // 必殺技の一発ずつ: 重い音を重ねる(長押しの攻撃には演出をつけない)
      break;
    }
    case 'ult': { // 必殺技の始まり: 自分のものだけ、時間を止めて名前を出す
      audio.play('charged', { ...spat(ev.x, ev.z), vol: ev.id === ME ? 1 : 0.5 }); audio.play('thunder', { ...spat(ev.x, ev.z), vol: ev.id === ME ? 0.8 : 0.35 });
      if (ev.id === ME) { hitStop(opt.lessFlash ? 0.08 : 0.22); slowMo(0.2); trauma(0.5); cam.kick = Math.max(cam.kick, 1.2); banner(ev.name); }
      break;
    }
    case 'ultHit': { // 3発それぞれ: 属性ごとの専用演出に合わせて止める長さを変える
      if (ev.id === ME) { hitStop(opt.lessFlash ? 0.06 : [0.1, 0.1, 0.2, 0.12, 0.12, 0.04, 0.18, 0.14, 0.06][ev.el] || 0.1); slowMo(0.3); trauma(ev.el === 4 ? 0.85 : 0.55); cam.kick = Math.max(cam.kick, ev.el === 5 ? 1.8 : 1.3); }
      break;
    }
    case 'buff': audio.play('buff', { ...spat(ev.x, ev.z), vol: ev.id === ME ? 0.8 : 0.4 }); if (ev.id === ME) trauma(0.1); break;
    case 'curse': audio.play('curse', spat(ev.x, ev.z)); if (ev.id === ME || ev.hit.includes(ME)) trauma(0.35); break;
    case 'deflect': audio.play('reflect', { ...spat(ev.x, ev.z), vol: 0.6 }); break;
    case 'charge': { const e = s.ents[ev.id]; audio.play('charge', { ...spat(e.x, e.z), vol: ev.id === ME ? 0.7 : 0.3 }); break; }
    case 'charged': audio.play('charged', { ...spat(ev.x, ev.z), vol: ev.id === ME ? 0.9 : 0.45 }); if (ev.id === ME) trauma(0.12); break;
    case 'explode': { audio.play(ev.r >= 4.2 ? 'explodeBig' : 'explode', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp((ev.r >= 4.2 ? 0.7 : 0.45) - d / 40, 0, 0.7)); if (ev.by === ME && (isU(ev) || ev.r >= 4.2) && d < 24) { hitStop(0.07); slowMo(0.3); } break; } // 時間を止めるのは自分の技だけ
    case 'meteorHit': { audio.play('meteorHit', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp(0.9 - d / 32, 0.1, 0.9)); if (ev.by === ME && d < 30) { hitStop(ev.spell === 'FL' || isU(ev) ? 0.12 : 0.07); slowMo(ev.spell === 'FL' || ev.pow ? 0.18 : 0.35); } break; }
    case 'impact': audio.play('impact', spat(ev.x, ev.z)); break;
    case 'reflect': audio.play('reflect', spat(ev.x, ev.z)); if (ev.by === ME) { hitStop(0.06); trauma(0.3); numPop(ev.x, ev.z, 'はね返し', true); } break;
    case 'blink': if (ev.id === ME) { trauma(0.25); cam.kick = Math.max(cam.kick, 0.9); cam.px = ev.tx; cam.pz = ev.tz; } break;
    case 'zoneEnd': if (ev.type === 'tornado') audio.play('thud', { ...spat(ev.x, ev.z), vol: 0.6 }); break;
    case 'dot': if (ev.id === ME) vig = Math.max(vig, 0.3); break;
    case 'propBreak': if (!ev.quiet && ev.kind !== 'bomb' && ev.kind !== 'barrel') audio.play(ev.kind === 'pillar' || ev.kind === 'golem' ? 'pillarBreak' : ev.kind === 'crate' ? 'crate' : 'thud', { ...spat(ev.x, ev.z), vol: 0.7 }); break;
    case 'grab': audio.play('grab', spat(s.ents[ev.id].x, s.ents[ev.id].z)); break;
    case 'throw': audio.play('throw', spat(ev.x, ev.z)); if (ev.id === ME) { trauma(0.2); cam.kick = Math.max(cam.kick, 0.6); } break;
    case 'thud': { audio.play('thud', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp(0.3 - d / 50, 0, 0.3)); break; }
    case 'golemHit': audio.play('thud', { ...spat(ev.x, ev.z), vol: 0.7 }); break;
    case 'slam': audio.play('thud', spat(ev.x, ev.z)); if (ev.id === ME) trauma(0.5); break;
    case 'blockHit': audio.play('thud', { ...spat(ev.x, ev.z), vol: 0.45 }); break;
    case 'blockBreak': { audio.play('crumble', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp(0.5 - d / 45, 0.05, 0.5)); break; }
    case 'blockFall': audio.play('crumble', { ...spat(ev.x, ev.z), vol: 0.6 }); break;
    case 'rip': audio.play('thud', { ...spat(ev.x, ev.z), vol: 0.5 }); break;
    case 'dodge': audio.play('dodge_' + ev.key, spat(ev.x, ev.z)); if (ev.id === ME) cam.kick = Math.max(cam.kick, 0.5); break;
    case 'beam': audio.play('thunder', { ...spat(ev.pts[ev.pts.length - 1][0], ev.pts[ev.pts.length - 1][1]), vol: 0.6 }); break;
    case 'strike': audio.play('strike', { ...spat(ev.x, ev.z), vol: 0.7 }); if (ev.hit === ME) trauma(0.2); break;
    case 'jump': if (ev.id === ME) audio.play('dodge', { vol: 0.5 }); break;
    case 'zoneDmg': if (ev.id === ME) { audio.play('hurt', { vol: 0.5 }); vig = Math.max(vig, 0.6); trauma(0.12); } break;
    case 'land': if (ev.id === ME) { audio.play('thud', { vol: 0.5 }); trauma(clamp(ev.v / 60, 0.05, 0.3)); } break;
    case 'terrFall': { audio.play('crumble', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp(0.5 - d / 40, 0, 0.5)); break; }
    case 'holeEnd': { audio.play('explode', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp(0.5 - d / 36, 0, 0.5)); break; }
    case 'nova': audio.play('explode', { ...spat(ev.x, ev.z), vol: 0.5 }); if (ev.id === ME) trauma(0.2); break;
    case 'telek': audio.play('throw', spat(ev.x, ev.z)); if (ev.id === ME) { trauma(0.25); cam.kick = Math.max(cam.kick, 0.6); } break;
    case 'cage': audio.play('thud', spat(ev.x, ev.z)); break;
    case 'heal': if (ev.id === ME) audio.play('heal'); break;
    case 'rooted': audio.play('root', spat(ev.x, ev.z)); if (ev.id === ME) trauma(0.15); break;
    case 'quake': { audio.play('thud', spat(ev.x, ev.z)); const d = Math.hypot(ev.x - me.x, ev.z - me.z); trauma(clamp(0.4 - d / 30, 0, 0.4)); break; }
    case 'evade': if (ev.id === ME) audio.play('evade'); break;
    case 'nomana': if (ev.id === ME) { audio.play('nomana'); $('mp').classList.add('no'); manaNo = 0.25; } break;
    case 'hit': {
      const mine = ev.by === ME, onMe = ev.id === ME;
      audio.play('hit', { ...spat(ev.x, ev.z), tier: ev.tier });
      if (onMe) { audio.play('hurt'); vig = Math.min(1, 0.45 + ev.dmg / 50); trauma([0.25, 0.4, 0.6, 0.85][ev.tier]); }
      if (mine) { trauma([0.12, 0.18, 0.3, 0.45][ev.tier]); numPop(ev.x, ev.z, ev.dmg, ev.tier >= 2); }
      if (mine || onMe) hitStop(ev.lethal ? 0.15 : [0, 0.05, 0.1, 0.13][ev.tier]);
      break;
    }
    case 'ringout': audio.play('ringout', spat(ev.x, ev.z)); break;
    case 'death': {
      audio.play('death', spat(ev.x, ev.z)); feed(ev.by, ev.id, ev.spell, ev.how === 'ring');
      if (ev.by === ME) { banner(ev.how === 'ring' ? '落とした!' : 'たおした!'); trauma(0.4); slowMo(0.3); }
      if (ev.id === ME) { banner(ev.how === 'ring' ? '落ちた…' : 'やられた…'); if (!net) { show('spec', true); timeScale = 2; } inp.fire = false; inp.spec = false; }
      break;
    }
    case 'count': banner(String(ev.n), true); audio.play('count'); break;
    case 'go': banner('はじめ!'); audio.play('go'); if (AUTO && hash.includes('zone')) s.fightT = 62; break; // 確認用: #autopilot-zone で、範囲が縮んだ所から始める
    case 'swap': { const e = s.ents[ev.id]; audio.play('grab', spat(ev.x, ev.z)); buildMatchHud(s); if (ev.id === ME) { audio.play('charged', { vol: 0.6 }); trauma(0.1); } break; } // 杖を持ち替えた: 札を作り直す
    case 'item': audio.play('item_' + ev.type, { ...spat(ev.x, ev.z), vol: ev.id === ME ? 1 : 0.4 }); if (ev.id === ME) trauma(0.06); break;
    case 'itemUp': audio.play('itemUp', { ...spat(ev.x, ev.z), vol: 0.35 }); break;
    case 'staffDrop': audio.play('impact', { ...spat(ev.x, ev.z), vol: 0.5 }); break;
    case 'beast': buildMatchHud(s); lastHold = null; audio.play(ev.on ? 'thunder' : 'ui_move', spat(ev.x, ev.z)); if (ev.id === ME && ev.on) { trauma(0.6); cam.kick = Math.max(cam.kick, 1.2); } break; // 獣化の始まりと終わり: 技の札を作り直す
    case 'mark': if (ev.id === ME && ev.on) audio.play('ui_move'); break;
    case 'killGain': if (ev.id === ME) { audio.play('item_hp', spat(ev.x, ev.z)); $('hp').classList.add('gain'); setTimeout(() => $('hp').classList.remove('gain'), 500); } break;
    case 'round': buildMatchHud(s); show('spec', false); timeScale = 1; faceCenter(); snapPrev(s); banner('ROUND ' + ev.round, true); audio.play('round'); break;
    case 'roundEnd': {
      timeScale = 1; show('spec', false); slowMo(0.25);
      if (ev.winner === ME) { banner('ラウンド勝ち!'); audio.play('win'); }
      else if (ev.winner < 0) banner('引き分け');
      else { banner('ラウンド負け'); audio.play('lose'); }
      break;
    }
    case 'matchEnd': setTimeout(() => showResult(ev.winner), 600); break;
  }
}
function showResult(w) {
  if (scene !== 'play' || !state) return;
  scene = 'result'; show('hud', false); show('result', true); show('pause', false); menu = false; $('netwait').hidden = true;
  if (net) net.endMatch();
  if (document.exitPointerLock && cam.locked) document.exitPointerLock();
  $('resTitle').textContent = w === ME ? '勝ち!' : '負け…';
  $('resChips').innerHTML = state.ents.map((e) => `<div class="chip tab${e.id === w ? ' me' : ''}" style="--c:${hex(MAGE_COL[e.id])}"><i class="hat"></i>${'<i class="pip on"></i>'.repeat(e.wins)}${'<i class="pip"></i>'.repeat(Math.max(0, state.roundsToWin - e.wins))}</div>`).join('');
  audio.play(w === ME ? 'win' : 'lose'); audio.music('title');
}

// ---- カメラ(肩越し)と狙い ----
function rayBox(ox, oz, dx, dz, b, pad) {
  const x0 = b.x - b.hw - pad, x1 = b.x + b.hw + pad, z0 = b.z - b.hd - pad, z1 = b.z + b.hd + pad;
  if (ox > x0 && ox < x1 && oz > z0 && oz < z1) return null; // 中にいるときは寄せない
  let tmin = 0, tmax = 1e9;
  if (Math.abs(dx) < 1e-9) { if (ox < x0 || ox > x1) return null; } else { let a = (x0 - ox) / dx, c = (x1 - ox) / dx; if (a > c) { const t = a; a = c; c = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, c); }
  if (Math.abs(dz) < 1e-9) { if (oz < z0 || oz > z1) return null; } else { let a = (z0 - oz) / dz, c = (z1 - oz) / dz; if (a > c) { const t = a; a = c; c = t; } tmin = Math.max(tmin, a); tmax = Math.min(tmax, c); }
  return tmin <= tmax ? tmin : null;
}
function playerInput(s, dt) {
  const e = s.ents[ME], o = neutralInput();
  if (AUTO) { if (hash.includes('ult') && e.ult < C.ULT_MAX) e.ult = Math.min(C.ULT_MAX, e.ult + 0.5); // 確認用: #autopilot-ult で、必殺技がすぐ溜まる
    const a = autopilotInput(s, ME); if (hash.includes('chg') && (e.state === 'windup' || e.state === 'charge') && !(e.pow && e.chT > C.CHARGE_T + 0.6)) a.hold = a.holdS = true;
    if (hash.includes('pick') && s.staffs.length) { // 確認用: #autopilot-pick で、近くに落ちた相手の杖へ歩いて持ち替える
      let b = null, bd = 1e9; for (const st of s.staffs) { if (st.from === ME) continue; const d = Math.hypot(st.x - e.x, st.z - e.z); if (d < bd) { bd = d; b = st; } }
      if (b && bd < C.PICK_R - 0.3) a.pick = true; else if (b && bd < 16) { a.mx = (b.x - e.x) / bd; a.mz = (b.z - e.z) / bd; }
    }
    return a; } // 確認用: #autopilot-els11-chg で、毎回溜めきってから放つ
  const fwd = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - pad.ly - tch.ly;
  const str = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + pad.lx + tch.lx;
  const fx = Math.cos(cam.yaw), fz = Math.sin(cam.yaw);
  o.mx = fx * fwd - fz * str; o.mz = fz * fwd + fx * str;
  // 画面中央の線をたどり、最初に当たる相手・地面・段の壁を狙う(高さも渡す)
  const cp = Math.cos(cam.pitch), dx = cp * fx, dy = Math.sin(cam.pitch), dz = cp * fz;
  // (第27版) カメラと自分の間にある壁や段は数えない: 自分の位置より先から、0.25m きざみでたどる。建物にも当たる。何にも当たらなければ、線の先(60m)をそのまま狙う
  const q0 = Math.max(0.5, ((e.x - cam.cx) * dx + (e.z - cam.cz) * dz) / (cp * cp || 1e-6) + 0.6);
  let t = 60, ay = cam.cy + dy * 60, pg = groundAt(s, cam.cx + dx * q0, cam.cz + dz * q0);
  for (let q = q0; q <= 60; q += 0.25) {
    const x = cam.cx + dx * q, y = cam.cy + dy * q, z = cam.cz + dz * q, g = groundAt(s, x, z);
    if (y <= g + 0.02) { t = q; ay = g - pg > 0.5 && y > pg + 0.3 ? y : g + 1.1; break; } // 段の壁ならその高さ、地面なら胸の高さ
    let hitB = false; for (const b of s.blocks) if (!b.dead && Math.abs(x - b.x) < b.hw && Math.abs(z - b.z) < b.hd && y < b.y0 + b.levels * C.LEVEL_H && y > b.y0 - 0.2) { hitB = true; break; }
    if (hitB) { t = q; ay = y; break; }
    pg = g;
  }
  for (const en of s.ents) { // 相手に重なっていれば、その相手を狙う
    if (!en.alive || en.id === ME) continue;
    const q = ((en.x - cam.cx) * dx + (en.z - cam.cz) * dz) / (cp * cp || 1e-6);
    if (q < q0 - 0.4 || q > t + 0.5) continue;
    const y = cam.cy + dy * q;
    if (Math.hypot(cam.cx + dx * q - en.x, cam.cz + dz * q - en.z) < (TOUCH ? 1.7 + q * 0.03 : 0.95) && y > en.y - (TOUCH ? 1.2 : 0.2) && y < en.y + (TOUCH ? 3.6 : 2.7)) { t = q; ay = clamp(y, en.y + 0.5, en.y + 2.0); }
  }
  let ax = cam.cx + dx * t - e.x, az = cam.cz + dz * t - e.z;
  if (ax * fx + az * fz < 1.5) { ax = fx * 4; az = fz * 4; ay = e.y + 1.2 + Math.tan(cam.pitch) * 4; } // すぐ足もとを狙ったとき: 前へ、視線の傾きのまま
  o.aim = Math.atan2(az, ax); o.aimDist = Math.hypot(ax, az); o.aimY = ay; o.hasAim = true;
  // 一瞬のクリックも取りこぼさない(Latch)。左 = 攻撃、右 = 特殊、Space = 移動スキル
  o.cast = inp.fire || inp.fireLatch || pad.fire || !!tch.rapid || !!tch.charge; o.special = inp.spec || inp.specLatch || pad.spec; o.dodge = inp.dodge; o.jump = inp.jump; o.pick = inp.pick; o.ult = !!inp.ult; inp.jump = inp.pick = inp.ult = false;
  o.hold = !!(inp.fire || pad.fire || tch.charge); o.holdS = !!(inp.spec || pad.spec); // 押し続けると溜め
  inp.fireLatch = inp.specLatch = inp.dodge = false;
  return o;
}
function updateCamera(s, dt, now) {
  const camera = view.camera;
  if (scene === 'book') { bookCamera(camera); return; }
  if (scene !== 'play') {
    cam.orbit += dt * 0.12;
    camera.position.set(Math.cos(cam.orbit) * 46, 24, Math.sin(cam.orbit) * 46); camera.lookAt(0, 2, 0);
    cam.cx = camera.position.x; cam.cy = 24; cam.cz = camera.position.z; cam.yaw = cam.orbit + Math.PI;
    return;
  }
  const me = s.ents[ME];
  let tx = prev[ME].x + (me.x - prev[ME].x) * alphaNow, tz = prev[ME].z + (me.z - prev[ME].z) * alphaNow, dist = 7.6, gy = me.alive ? me.y : 0;
  if (!paused) {
    if (me.alive && !AUTO) {
      if (TOUCH) { // スマホの狙い補助(第27版): 画面中央の近くに見えている相手がいると、(1) なぞる速さが落ちて止めやすい (2) 撃っている間は、視点がゆっくり相手へ寄る
        let best = null, bd = 0.42;
        for (const en of s.ents) {
          if (!en.alive || en.id === ME || en.bt[7] > 0) continue;
          const ex = en.x - cam.cx, ez = en.z - cam.cz, hd = Math.hypot(ex, ez); if (hd < 2 || hd > 45) continue;
          let dyw = Math.atan2(ez, ex) - cam.yaw; dyw = Math.atan2(Math.sin(dyw), Math.cos(dyw));
          const dp = Math.atan2(en.y + 1.2 - cam.cy, hd) - cam.pitch, ang = Math.hypot(dyw, dp * 0.7);
          if (ang < bd && !losBlocked(s, me.x, me.z, en.x, en.z, me.y, en.y)) { bd = ang; best = [dyw, dp]; }
        }
        assistT = tch.rapid || tch.charge || inp.fire || inp.spec ? 0.5 : Math.max(0, assistT - dt);
        if (best) {
          if (bd < 0.16) { inp.mdx *= 0.5; inp.mdy *= 0.5; }
          if (assistT > 0) { const k = Math.min(1, dt * (bd < 0.2 ? 7 : 3.5)); cam.yaw += best[0] * k; cam.pitch += best[1] * k; }
        }
      }
      cam.yaw += inp.mdx * 0.0024 + pad.rx * 2.8 * dt + ((keys.has('ArrowRight') ? 1 : 0) - (keys.has('ArrowLeft') ? 1 : 0)) * 2.2 * dt;
      cam.pitch -= inp.mdy * 0.0020 + pad.ry * 1.8 * dt;
      if (!cam.locked && !pad.rx && !TOUCH) { // 視点を固定できないとき: 画面の端で回す
        const ex = (inp.mx - 0.5) * 2; if (Math.abs(ex) > 0.55) cam.yaw += Math.sign(ex) * (Math.abs(ex) - 0.55) * 5.5 * dt;
        cam.pitch += ((-0.5 * (inp.my - 0.35)) - cam.pitch) * (1 - Math.exp(-6 * dt));
      }
    } else if (AUTO && me.alive) {
      let d = me.aim - cam.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cam.yaw += d * (1 - Math.exp(-4 * dt)); cam.pitch += (-0.2 - cam.pitch) * 0.05;
    } else {
      // 観戦: 生き残りの中心を回る
      let n = 0, sx = 0, sz = 0; for (const e of s.ents) if (e.alive) { sx += e.x; sz += e.z; n++; }
      tx = n ? sx / n : 0; tz = n ? sz / n : 0; dist = 27; gy = 0; cam.yaw += dt * 0.25; cam.pitch += (-0.8 - cam.pitch) * (1 - Math.exp(-3 * dt)); // 観戦はビルの上から
    }
  }
  inp.mdx = inp.mdy = 0;
  cam.pitch = clamp(cam.pitch, -1.15, 0.22);
  const fx = Math.cos(cam.yaw), fz = Math.sin(cam.yaw), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const k = 1 - Math.exp(-22 * dt), sh = me.alive ? 1.7 * clamp((cam.dist - 1.4) / 4, 0.15, 1) : 0;
  cam.px += (tx - fz * sh - cam.px) * k; cam.pz += (tz + fx * sh - cam.pz) * k;
  cam.gy += (gy - cam.gy) * (1 - Math.exp(-10 * dt)); cam.py = 2.5 + cam.gy; // 高台に上がれば、カメラもついて上がる
  // 建物にめり込まないよう、さえぎる壁の手前までカメラを寄せる
  let want = dist; const camY = cam.py - sp * dist;
  for (const b of s.blocks) {
    if (b.dead || b.y0 + b.levels * C.LEVEL_H < camY - 0.4) continue;
    const t = rayBox(cam.px, cam.pz, -fx, -fz, b, 0.5);
    if (t !== null && t / cp < want) want = Math.max(1.4, t / cp);
  }
  for (let q = 1; q < want; q += 0.5) { // 高台の中にもめり込まない
    if (cam.py - sp * q < groundAt(s, cam.px - fx * cp * q, cam.pz - fz * cp * q) + 0.35) { want = Math.max(1.4, q - 0.5); break; }
  }
  cam.dist += (want - cam.dist) * (1 - Math.exp(-(want < cam.dist ? 30 : 6) * dt)); dist = Math.min(dist, cam.dist);
  view.setHidden(me.alive && dist < 2.6 ? ME : -1);
  cam.cx = cam.px - fx * cp * dist; cam.cz = cam.pz - fz * cp * dist; cam.cy = Math.max(0.5 + groundAt(s, cam.cx, cam.cz), cam.py - sp * dist);
  camera.position.set(cam.cx, cam.cy, cam.cz);
  camera.lookAt(cam.cx + fx * cp * 10, cam.cy + sp * 10, cam.cz + fz * cp * 10);
  // 揺れ: 見た目だけ。実時間で減り、trauma の2乗で効く
  cam.t += dt * 30; cam.trauma = Math.max(0, cam.trauma - 1.3 * dt);
  const q = cam.trauma * cam.trauma * opt.shake;
  if (q > 0.0005) {
    camera.position.x += 0.45 * q * Math.sin(cam.t * 1.7); camera.position.y += 0.32 * q * Math.sin(cam.t * 2.3);
    camera.rotateZ(0.045 * q * Math.sin(cam.t * 1.1));
  }
  cam.kick = Math.max(0, cam.kick - dt * 3.5);
  const meC = s && s.ents[ME] && scene === 'play' ? s.ents[ME] : null, chg = meC && meC.state === 'charge' ? Math.min(1, meC.chT / C.CHARGE_T) : 0;
  cam.chg = (cam.chg || 0) + (chg - (cam.chg || 0)) * (1 - Math.exp(-8 * dt)); // 溜めている間は視野を少し絞る(寄る)
  const fov = 62 + cam.kick * 5 * opt.shake - cam.chg * 5;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
}

// ---- ループ ----
let alphaNow = 1;
function tick(s, getInput) {
  for (const e of s.ents) { prev[e.id].x = e.x; prev[e.id].z = e.z; }
  const evs = step(s, getInput ? { [ME]: getInput() } : null);
  return evs;
}
let lastFrameAt = 0, lastDrawAt = 0, lastSyncAt = 0;
// 画質の自動調整(第18版): 遅い端末では、解像度 → 影 → 光の後処理 の順に軽くする。速さが戻れば、2回までは元に戻す
let qLevel = 0, qLow = 0, qHigh = 0, qUps = 0, fpsEma = 60, showDbg = false;
if (TOUCH) { $('tJump').hidden = false; $('tPause').hidden = false; $('tChg').hidden = false; }
if (TOUCH && !view.software) { qLevel = 2; qUps = 1; view.setQuality(2); } // スマホは軽い画質から(解像度60%・影なし)。速ければ1段だけ上がる
if (view.software) { qLevel = 3; qUps = 9; view.setQuality(3); $('gpuNote').hidden = false; } // CPUで描いているブラウザ: 最初からいちばん軽く(上げ直さない)
function autoQuality(rd) {
  if (rd <= 0 || rd > 0.4 || (state && state.phase === 'countdown')) return; // 始まってすぐの引っかかりは数えない
  fpsEma += (1 / rd - fpsEma) * Math.min(1, rd * 2);
  if (fpsEma < 42) { qLow += rd; qHigh = 0; } else if (fpsEma > 57) { qHigh += rd; qLow = 0; } else { qLow = Math.max(0, qLow - rd); qHigh = 0; }
  if (qLow > (TOUCH ? 1.2 : 2.5) && qLevel < 3) { qLevel++; view.setQuality(qLevel); qLow = 0; fpsEma = 60; }
  else if (qHigh > 25 && qLevel > 0 && qUps < 2) { qLevel--; qUps++; view.setQuality(qLevel); qHigh = 0; }
}
function frame(now) { requestAnimationFrame(frame); runFrame(now, 0.1, 40, false, false); }
// 確認用(自動操縦のときだけ): ウィンドウが隠れて描画の合図が来なくなっても、タイマーで試合を進める
if (AUTO) setInterval(() => { const n = performance.now(); if (lastFrameAt && n - lastFrameAt > 500) runFrame(n, 1.2, 600, true); }, 250);
function runFrame(now, maxDt, maxSteps, noStop, noDraw) {
  lastFrameAt = performance.now();
  const dt = clamp((now - lastNow) / 1000, 0, maxDt); lastNow = now;
  if (!noDraw) { frames++; const rd = clamp((now - lastDrawAt) / 1000, 0, 0.5); lastDrawAt = now; fpsT += rd; if (fpsT >= 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; } if (scene === 'play' && !paused && document.visibilityState !== 'hidden') autoQuality(rd); }
  pollPad(dt);
  let s = null;
  if (scene === 'play' || scene === 'result') {
    s = state;
    if (scene === 'play' && net) netFrame(dt);
    else if (scene === 'play' && !paused) {
      const me = s.ents[ME];
      if (!me.alive && s.phase === 'fight') timeScale = (keys.has('Space') || pad.fire || tch.ff) ? 8 : 2; // (マルチプレイでは早送りしない)
      slow += (1 - slow) * (1 - Math.exp(-3.2 * dt));
      if (now >= hitStopUntil || noStop) acc += dt * timeScale * slow * (window.__speed || 1);
      let n = 0;
      while (acc >= C.DT && n < maxSteps) {
        const evs = tick(s, () => playerInput(s, C.DT));
        for (let i = 0; i < evs.length; i++) onEvent(evs[i]);
        acc -= C.DT; n++;
        if (!noStop && performance.now() < hitStopUntil) break;
      }
      if (n >= maxSteps) acc = 0;
    }
    if (!(scene === 'play' && net)) alphaNow = clamp(acc / C.DT, 0, 1);
  } else if (scene === 'book') {
    s = book; acc += dt; let n = 0;
    while (acc >= C.DT && n < 6) { const evs = bookTick(s); for (let i = 0; i < evs.length; i++) onEvent(evs[i]); acc -= C.DT; n++; }
    if (n >= 6) acc = 0;
    alphaNow = clamp(acc / C.DT, 0, 1);
  } else if (scene === 'title' || scene === 'lobby') {
    if (net) net.poll(0, false);
    s = demo;
    acc += dt; let n = 0;
    while (acc >= C.DT && n < 6) { const evs = tick(s, null); for (const ev of evs) view.onEvent(ev, s); acc -= C.DT; n++; }
    if (n >= 6) acc = 0;
    alphaNow = clamp(acc / C.DT, 0, 1);
    if (s.phase === 'matchEnd') newDemo();
  }
  if (!s) return;
  updateCamera(s, dt, now);
  if (scene === 'play') {
    const me = s.ents[ME], spR = SPELLS[me.spc].r && me.spcCd <= 0 && me.mana >= SPELLS[me.spc].cost, key = spR ? me.spc : me.atk; // 目安: 特殊に範囲があって使える間はその輪、それ以外は攻撃の向き
    const holding = me.held >= 0;
    view.aimPreview(me.alive && s.phase !== 'matchEnd' ? me : null, me.state === 'idle' ? key : null, me.mana >= SPELLS[key].cost, { holding, grab: !holding && key === 'LE' ? grabTarget(s, me) : null });
    drawHud(s, dt);
  } else view.aimPreview(null);
  view.setMe(scene === 'play' || scene === 'book' ? ME : -1);
  if (noDraw) return; // 試合と通信だけ進めた(絵は次の描画の合図で描く)
  const vd = clamp((now - lastSyncAt) / 1000, 0, 0.1); // 絵の時間は、前に描いてからの実時間で進める(絵を描かないコマをはさんでも、粒子の速さが変わらないように)
  view.sync(s, alphaNow, paused ? 0 : vd * (scene === 'play' ? (performance.now() < hitStopUntil && !AUTO ? 0.05 : slow) : 1), prev); // 止めの間は粒子も止まる
  lastSyncAt = now;
  if (document.visibilityState !== 'hidden') view.render();

  if (DEBUG || showDbg) {
    const r = view.renderer.info.render;
    $('dbg').hidden = false;
    $('dbg').textContent = `fps ${fps.toFixed(0)}  画質 ${qLevel}${view.software ? ' (CPU描画)' : ''}  draw ${r.calls}  tri ${r.triangles}${net && runner ? `\n通信 先送り ${net.cfg ? net.cfg.delay : '-'}  待ち ${runner.stalls}回  調子 ${(runner.rate * 100).toFixed(0)}%` : ''}\n${scene} ${s.phase} R${s.round} t${s.fightT.toFixed(1)} safe ${s.safeR.toFixed(1)}\nhp ${s.ents.map((e) => Math.max(0, e.hp)).join(' ')}  wins ${s.ents.map((e) => e.wins).join(' ')}\nblocks ${s.blocks.length} props ${s.props.length} zones ${s.zones.length} broken ${s.stats.levelsBroken} throws ${s.stats.throws} fx ${view.fxActive ? 'on' : 'off'}`;
  }
}
function resize() { view.resize(innerWidth, innerHeight); }
addEventListener('resize', resize);

// ---- 起動: 部品を1つずつ温めてからタイトルへ ----
view.setFx(opt.fx); view.setLessFlash(opt.lessFlash);
view.hooks.shaderError = (log) => { const b = $('err'); b.hidden = false; b.textContent += 'シェーダーのエラー(後処理を切って続行): ' + log + '\n'; };
buildStatic(); resize();
view.warm();
window.__game = { get state() { return state || demo; }, view, cam, audio, get scene() { return scene; }, startMatch, toTitle, get net() { return net; }, get runner() { return runner; }, get me() { return ME; }, hashState, get fps() { return fps; }, standalone: STANDALONE, touch: TOUCH, get quality() { return qLevel; }, gpu: view.gpuName, software: view.software };
requestAnimationFrame((t) => {
  lastNow = t; show('loading', false); toTitle();
  if (/room-[a-z0-9]/i.test(hash)) openLobby();
  { const m = hash.match(/book[-=]?(ULT|[ams][FILEWGDP]|[FILEWGDP]{2})?/); if (m) { if (m[1] && (m[1] === 'ULT' || SPELLS[m[1]])) bookKey = m[1]; openBook(); } } // 確認用: #book-FL でスキル一覧を直接開く
  if (AUTO) { opt.diff = 'normal'; startMatch(); }
  requestAnimationFrame(frame);
});
