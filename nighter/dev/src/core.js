'use strict';
// ===== core: 定数・乱数・選手とチームの生成 =====
var BB = (typeof window !== 'undefined') ? (window.BB = window.BB || {}) : (globalThis.BB = globalThis.BB || {});
(function () {
  BB.rng = Math.random;
  const rnd = () => BB.rng();
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const lerp = (a, b, t) => a + (b - a) * t;
  const rr = (a, b) => a + (b - a) * rnd();
  const ri = (a, b) => Math.floor(rr(a, b + 1));
  const pick = a => a[Math.floor(rnd() * a.length)];
  const gauss = () => { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); };
  function mulberry32(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function withSeed(seed, fn) { const old = BB.rng; BB.rng = mulberry32(seed); try { return fn(); } finally { BB.rng = old; } }
  BB.u = { rnd, clamp, lerp, rr, ri, pick, gauss, mulberry32, withSeed };

  const BASE = 27.43, D = BASE / Math.SQRT2;
  const C = BB.C = {
    G: 9.8, BASE, D,
    BASES: [{ x: 0, z: 0 }, { x: D, z: D }, { x: 0, z: 2 * D }, { x: -D, z: D }],
    MOUND_Z: 18.44, REL_Z: 16.9, PLATE_Z: 0.4,
    ZONE: { x0: -0.30, x1: 0.30, y0: 0.45, y1: 1.15 },
    AIM: { x0: -0.66, x1: 0.66, y0: 0.10, y1: 1.50 },
    TIME_SCALE: 1.7, SWING_LEAD: 0.09, FENCE_H: 3.2, DRAG: 0.0036,
    FPOS: { P: { x: 0, z: 17.6 }, C: { x: 0, z: -1.3 }, '1B': { x: 15.5, z: 24.5 }, '2B': { x: 8.5, z: 35 }, SS: { x: -8.5, z: 35 }, '3B': { x: -15.5, z: 24.5 }, LF: { x: -36, z: 68 }, CF: { x: 0, z: 88 }, RF: { x: 36, z: 68 } },
    SLOTS: ['C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DH'],
    SLOT_JA: { C: '捕', '1B': '一', '2B': '二', '3B': '三', SS: '遊', LF: '左', CF: '中', RF: '右', DH: '指', P: '投' },
    POS_NAME: { P: 'ピッチャー', C: 'キャッチャー', '1B': 'ファースト', '2B': 'セカンド', SS: 'ショート', '3B': 'サード', LF: 'レフト', CF: 'センター', RF: 'ライト' },
    SLOT_CAT: { C: 'C', '1B': 'IF', '2B': 'IF', '3B': 'IF', SS: 'IF', LF: 'OF', CF: 'OF', RF: 'OF', DH: 'ANY' },
    CAT_JA: { C: '捕手', IF: '内野', OF: '外野', P: '投手' },
    PITCHES: {
      ST: { name: 'ストレート', sp: 1.00, bx: 0, by: 0.08, dir: '●' },
      SL: { name: 'スライダー', sp: 0.88, bx: 0.36, by: -0.06, dir: '→' },
      CT: { name: 'カットボール', sp: 0.94, bx: 0.16, by: -0.02, dir: '→' },
      CV: { name: 'カーブ', sp: 0.76, bx: 0.22, by: -0.46, dir: '↘' },
      FK: { name: 'フォーク', sp: 0.87, bx: 0.0, by: -0.54, dir: '↓' },
      CH: { name: 'チェンジアップ', sp: 0.80, bx: -0.08, by: -0.30, dir: '↓' },
      SN: { name: 'シンカー', sp: 0.86, bx: -0.26, by: -0.30, dir: '↙' },
      SH: { name: 'シュート', sp: 0.93, bx: -0.26, by: -0.04, dir: '←' }
    },
    TRAITS: {
      chance: { name: 'チャンス◎', desc: '得点圏でミートが広がる', who: 'F' },
      first: { name: '初球◎', desc: '初球のパワーが上がる', who: 'F' },
      nebari: { name: '粘り打ち', desc: '2ストライクでミートが広がる', who: 'F' },
      gyakkyo: { name: '逆境◎', desc: '負けているとパワーが上がる', who: 'F' },
      pinch: { name: 'ピンチ◎', desc: '得点圏で制球が良くなる', who: 'P' },
      kkk: { name: '奪三振', desc: '2ストライクで変化が大きくなる', who: 'P' },
      heavy: { name: '重い球', desc: '打球が飛びにくい', who: 'P' },
      late: { name: '尻上がり', desc: '試合後半に球速が上がる', who: 'P' }
    }
  };
  // グラウンドを囲む壁までの距離(ファウルゾーンのスタンドの手前まで)
  BB.wallDist = function (phi) { const a = Math.abs(phi), D = Math.PI / 180; return a <= Math.PI / 4 ? BB.fenceDist(phi) : 20 + 77 * Math.exp(-(a - Math.PI / 4) / (22 * D)); };
  BB.fenceDist = function (phi) { const a = Math.min(Math.abs(phi), Math.PI / 4); return 97 + 25 * Math.cos(2 * a); };

  const SURNAMES = ('青柳 赤松 浅野 東 安達 荒木 飯田 池内 石黒 泉 磯部 市川 稲葉 岩瀬 上原 内海 梅津 江口 榎本 遠藤 大久保 大塚 岡野 小川 奥村 尾崎 落合 角田 笠原 柏木 片桐 金子 神谷 川端 菊地 北村 木下 久保田 熊谷 栗原 黒木 桑原 小池 河野 小西 小松 近藤 斎藤 坂口 桜井 佐々木 佐野 塩見 篠原 柴田 島袋 清水 白石 新谷 須藤 関口 瀬戸 高木 滝沢 竹内 田所 谷口 玉置 千葉 辻本 土屋 堤 手塚 寺田 戸田 富樫 永井 中島 夏目 成瀬 西尾 新田 野崎 橋爪 長谷部 服部 花岡 早川 樋口 日野 平井 深町 福留 藤巻 古川 星野 細川 堀内 本庄 前川 牧野 松永 丸山 三浦 水谷 宮内 向井 村瀬 望月 森下 矢野 山岸 結城 横山 吉岡 米田 若林 和久井 渡部').split(' ');
  const SKINS = ['#f3c9a2', '#e8b98d', '#d9a273', '#f6d5b5'];
  let idc = 0;
  const newId = () => 'p' + Date.now().toString(36).slice(-5) + (idc++).toString(36) + Math.floor(rnd() * 1296).toString(36);
  const st = (m, sd, off) => clamp(Math.round(m + (off || 0) + gauss() * sd), 12, 99);

  const F_ARCH = [
    { key: 'avg', name: '巧打者', o: { meet: 13, power: -7, speed: 2, field: 0, arm: -2 } },
    { key: 'slug', name: '大砲', o: { meet: -9, power: 16, speed: -8, field: -4, arm: 3 } },
    { key: 'speed', name: '韋駄天', o: { meet: 2, power: -11, speed: 17, field: 4, arm: -4 } },
    { key: 'glove', name: '守備職人', o: { meet: -5, power: -7, speed: 3, field: 15, arm: 10 } },
    { key: 'bal', name: '万能型', o: { meet: 2, power: 2, speed: 2, field: 2, arm: 2 } }
  ];
  const P_ARCH = [
    { key: 'power', name: '速球派', v: 5, c: -9, s: 0, n: 0 },
    { key: 'craft', name: '技巧派', v: -4, c: 12, s: 0, n: 1 },
    { key: 'iron', name: '鉄腕', v: 0, c: -2, s: 16, n: 0 },
    { key: 'bal', name: '本格派', v: 1, c: 2, s: 2, n: 0 }
  ];
  function look() { return { skin: pick(SKINS), build: rr(0.92, 1.1), tall: rr(0.94, 1.08) }; }
  BB.genFielder = function (m, sd, pos) {
    sd = sd == null ? 7 : sd; const a = pick(F_ARCH);
    const p = { id: newId(), name: pick(SURNAMES), type: 'F', pos: pos || pick(['C', 'IF', 'IF', 'IF', 'OF', 'OF', 'OF']), hand: rnd() < 0.85 ? 'R' : 'L', bats: rnd() < 0.64 ? 'R' : 'L', arch: a.name, meet: st(m, sd, a.o.meet), power: st(m, sd, a.o.power), speed: st(m, sd, a.o.speed), field: st(m, sd, a.o.field), arm: st(m, sd, a.o.arm), velo: 0, control: 20, stamina: 20, pitches: {}, trait: null, pot: ri(14, 60), look: look() };
    if (p.pos === 'C') { p.arm = clamp(p.arm + 6, 12, 99); p.speed = clamp(p.speed - 6, 12, 99); }
    if (rnd() < 0.36) p.trait = pick(['chance', 'first', 'nebari', 'gyakkyo']);
    return p;
  };
  BB.genPitcher = function (m, sd) {
    sd = sd == null ? 7 : sd; const a = pick(P_ARCH);
    const p = { id: newId(), name: pick(SURNAMES), type: 'P', pos: 'P', hand: rnd() < 0.7 ? 'R' : 'L', bats: 'R', arch: a.name, meet: st(18, 5), power: st(18, 5), speed: st(35, 8), field: st(45, 8), arm: st(60, 6), velo: clamp(Math.round(127 + (m - 40) * 0.44 + a.v + gauss() * 2.5), 118, 163), control: st(m, sd, a.c), stamina: st(m, sd, a.s), pitches: {}, trait: null, pot: ri(14, 60), look: look() };
    p.bats = p.hand;
    let n = 1 + (m > 46 ? 1 : 0) + (m > 62 ? 1 : 0) + (m > 78 ? 1 : 0) + a.n; if (rnd() < 0.3) n++; n = clamp(n, 1, BB.MAX_BREAK);
    const keys = ['SL', 'CT', 'CV', 'FK', 'CH', 'SN', 'SH'];
    for (let i = 0; i < n && keys.length; i++) { const k = keys.splice(Math.floor(rnd() * keys.length), 1)[0]; p.pitches[k] = clamp(Math.round(1 + (m - 30) / 17 + gauss() * 0.8), 1, 5); }
    const top = Object.keys(p.pitches).sort((x, y) => p.pitches[y] - p.pitches[x])[0]; p.best = rnd() < 0.25 || !top ? 'ST' : top; if (p.best !== 'ST') p.pitches[p.best] = Math.max(2, p.pitches[p.best]);
    if (rnd() < 0.36) p.trait = pick(['pinch', 'kkk', 'heavy', 'late']);
    return p;
  };
  BB.overall = function (p) {
    if (p.type === 'P') { let ps = 0, n = 0; for (const k in p.pitches) { ps += p.pitches[k]; n++; } const pitchScore = Math.min(99, ps * 8 + n * 6); return Math.round(clamp(((p.velo - 118) / 44 * 99 * 1.15 + p.control * 1.1 + p.stamina * 0.45 + pitchScore * 0.9) / 3.6, 1, 99)); }
    return Math.round((p.meet * 1.25 + p.power * 1.15 + p.speed * 0.75 + p.field * 0.85 + p.arm * 0.5) / 4.5);
  };
  BB.rank = function (v) { return v >= 90 ? 'S' : v >= 80 ? 'A' : v >= 70 ? 'B' : v >= 60 ? 'C' : v >= 50 ? 'D' : v >= 40 ? 'E' : v >= 30 ? 'F' : 'G'; };
  BB.veloScore = v => clamp(Math.round((v - 118) / 44 * 99), 1, 99);

  // 打順を組む: 出塁型を上位、長打型を中軸に
  BB.orderLineup = function (items) {
    const a = items.slice();
    const take = fn => { if (!a.length) return null; let bi = 0; for (let i = 1; i < a.length; i++) if (fn(a[i].p) > fn(a[bi].p)) bi = i; return a.splice(bi, 1)[0]; };
    const four = take(p => p.power * 1.3 + p.meet * 0.5), three = take(p => p.meet + p.power);
    const one = take(p => p.meet + p.speed * 0.8 - p.power * 0.3), two = take(p => p.meet + p.speed * 0.4), five = take(p => p.power + p.meet * 0.4);
    a.sort((x, y) => (y.p.meet + y.p.power) - (x.p.meet + x.p.power));
    return [one, two, three, four, five].concat(a).filter(Boolean);
  };

  BB.LEAGUE = [
    { key: 'kawasemi', name: '河川敷カワセミーズ', short: 'カワセミ', str: 34, cap: '#2f7fd1', uni: '#e9f1f7', acc: '#ff9f1c' },
    { key: 'shutter', name: '商店街シャッターズ', short: 'シャッタ', str: 41, cap: '#c2452d', uni: '#f4ead7', acc: '#2b2b2b' },
    { key: 'lantern', name: '港町ランタンズ', short: 'ランタン', str: 48, cap: '#0f6e6a', uni: '#f3f0e6', acc: '#ffcb3d' },
    { key: 'spanner', name: '工場夜景スパナーズ', short: 'スパナ', str: 55, cap: '#3c4250', uni: '#d5dae3', acc: '#ff6a3d' },
    { key: 'yukemuri', name: '温泉郷ユケムリーズ', short: 'ユケムリ', str: 62, cap: '#7a3fa0', uni: '#f6f1fa', acc: '#f29fc5' },
    { key: 'milky', name: '高原ミルキーズ', short: 'ミルキー', str: 69, cap: '#2e8b4f', uni: '#fbfbf4', acc: '#111111' },
    { key: 'liner', name: '首都高ナイトライナーズ', short: 'ライナー', str: 77, cap: '#101522', uni: '#232c44', acc: '#37e0ff' },
    { key: 'crater', name: '月光クレーターズ', short: 'クレータ', str: 86, cap: '#d8b34a', uni: '#16161d', acc: '#f7f4ea' }
  ];
  BB.makeCpuTeam = function (idx) {
    const d = BB.LEAGUE[idx];
    return withSeed(7001 + idx * 131, () => {
      const cats = { C: 'C', '1B': 'IF', '2B': 'IF', '3B': 'IF', SS: 'IF', LF: 'OF', CF: 'OF', RF: 'OF', DH: null };
      let items = C.SLOTS.map(slot => ({ slot, p: BB.genFielder(d.str, 6, cats[slot] || pick(['IF', 'OF'])) }));
      items = BB.orderLineup(items);
      const pitcher = BB.genPitcher(d.str + 2, 5);
      if (!Object.keys(pitcher.pitches).length) pitcher.pitches.SL = 2;
      return { key: d.key, name: d.name, short: d.short, str: d.str, colors: { cap: d.cap, uni: d.uni, acc: d.acc }, lineup: items, pitcher, isUser: false, idx };
    });
  };

  // ---- ユーザーデータ ----
  BB.TEAM_COLORS = [
    { cap: '#e43d30', uni: '#f7f4ea', acc: '#1a2a5e' }, { cap: '#1f5fd0', uni: '#f4f6fb', acc: '#ffb627' }, { cap: '#12805a', uni: '#fbfaf2', acc: '#101010' },
    { cap: '#f08a1c', uni: '#1c1c22', acc: '#f7f4ea' }, { cap: '#7a3fb0', uni: '#f3eefa', acc: '#ffd23d' }, { cap: '#16181f', uni: '#d9dde6', acc: '#e43d30' }
  ];
  BB.USER_COLORS = BB.TEAM_COLORS[0];
  BB.TEAM_STYLES = [
    { key: 'bal', name: 'バランス', f: 0, p: 0, o: {} },
    { key: 'bat', name: '打ち勝つ', f: 4, p: -5, o: { power: 4 } },
    { key: 'pit', name: '守り勝つ', f: -4, p: 6, o: { field: 6 } },
    { key: 'run', name: '走り勝つ', f: 0, p: 0, o: { speed: 12, power: -7 } }
  ];
  BB.newSave = function (opt) {
    opt = opt || {}; const st = BB.TEAM_STYLES.find(x => x.key === opt.style) || BB.TEAM_STYLES[0];
    const roster = [];
    ['C', 'IF', 'IF', 'IF', 'IF', 'OF', 'OF', 'OF', 'IF', 'OF', 'C'].forEach(c => { const p = BB.genFielder(40 + st.f, 6, c); for (const k in st.o) p[k] = clamp(p[k] + st.o[k], 12, 99); roster.push(p); });
    const p1 = BB.genPitcher(42 + st.p, 5), p2 = BB.genPitcher(38 + st.p, 5);
    if (!Object.keys(p1.pitches).length) p1.pitches.SL = 2; if (!p1.pitches.FK && Object.keys(p1.pitches).length < 2) p1.pitches.FK = 1;
    if (!Object.keys(p2.pitches).length) p2.pitches.CV = 2;
    roster.push(p1, p2);
    const s = { v: 1, created: !!opt.name, teamName: opt.name || 'あかつきナイン', colors: BB.TEAM_COLORS[opt.color || 0], style: st.key, coins: 200, roster, lineup: [], pitcherId: p1.id, progress: 0, wins: 0, losses: 0, played: 0, nextMarket: 1, market: null, innings: 3, sound: true, tutorial: { bat: false, pitch: false } };
    BB.autoLineup(s);
    return s;
  };
  BB.migrate = function (s) {
    const fix = p => { if (!p || p.type !== 'P' || !p.pitches) return; const ks = Object.keys(p.pitches).sort((x, y) => p.pitches[y] - p.pitches[x]); ks.slice(BB.MAX_BREAK).forEach(k => { p.pot = (p.pot || 0) + 1 + p.pitches[k]; delete p.pitches[k]; }); if (p.best !== 'ST' && !p.pitches[p.best]) p.best = BB.bestOf(p); };
    (s.roster || []).forEach(fix); if (s.market) { (s.market.scouts || []).forEach(x => fix(x.p || x)); (s.market.trades || []).forEach(x => fix(x.p || x)); }
    if (!s.colors) s.colors = BB.TEAM_COLORS[0]; if (s.created == null) s.created = true; if (s.played == null) s.played = (s.wins || 0) + (s.losses || 0);
    if (s.nextMarket == null) s.nextMarket = s.played + 1; if (s.market === undefined) s.market = null; delete s.pending; if (!s.tutorial) s.tutorial = { bat: false, pitch: false }; return s;
  };
  // ---- 交渉期間(スカウトとトレード) ----
  BB.MARKET_EVERY = 2;
  BB.value = p => Math.round(Math.pow(BB.overall(p) / 10, 3) * 2 + p.pot * 1.2);
  BB.askPrice = p => Math.max(40, Math.round(BB.value(p) * 0.5 / 10) * 10);
  BB.NEGO = [{ k: 1, p: 1 }, { k: 0.8, p: 0.6 }, { k: 0.6, p: 0.25 }];
  BB.openMarket = function (s) {
    const fs = s.lineup.map(l => s.roster.find(p => p.id === l.id)).filter(Boolean); const avg = fs.length ? fs.reduce((a, p) => a + BB.overall(p), 0) / fs.length : 40;
    const m = clamp(Math.round(avg + 1 + s.progress * 1.5), 36, 86); const scouts = [], trades = [], used = {};
    for (let i = 0; i < 3; i++) { const p = i === 0 ? BB.genPitcher(m + ri(-3, 6), 6) : BB.genFielder(m + ri(-3, 7), 7); scouts.push({ p, ask: BB.askPrice(p), tries: 2 }); }
    for (let i = 0; i < 3; i++) { let ti = ri(0, BB.LEAGUE.length - 1), g = 0; while (used[ti] && g++ < 20) ti = ri(0, BB.LEAGUE.length - 1); used[ti] = 1; const p = i === 2 ? BB.genPitcher(m + ri(2, 10), 5) : BB.genFielder(m + ri(3, 12), 6); trades.push({ p, team: BB.LEAGUE[ti].name, tries: 2 }); }
    s.market = { scouts, trades, openedAt: s.played };
  };
  BB.tradeChance = function (give, coins, target) { const r = (BB.value(give) + coins) / BB.value(target); return r >= 1.1 ? 1 : r >= 0.95 ? 0.75 : r >= 0.8 ? 0.4 : r >= 0.65 ? 0.12 : 0; };
  // 試合が1つ終わるごとに呼ぶ。交渉期間が新しく始まったら true
  BB.afterMatch = function (s) { s.played++; if (s.market && s.market.openedAt < s.played) s.market = null; if (s.played >= s.nextMarket) { BB.openMarket(s); s.nextMarket = s.played + BB.MARKET_EVERY; return true; } return false; };
  // 試合での成長
  BB.growth = function (s, m) {
    const out = []; const up = (p, k, label) => { if (p[k] < (k === 'velo' ? 165 : 99)) { p[k]++; out.push({ name: p.name, label }); } };
    for (const p of s.roster) {
      const st = m.st[p.id]; if (!st) continue;
      if (p.type === 'F') { for (let i = 0; i < st.h; i++) if (rnd() < 0.25) up(p, 'meet', 'ミート'); if (st.hr && rnd() < 0.7) up(p, 'power', 'パワー'); if (st.ab >= 2 && rnd() < 0.15) { if (rnd() < 0.5) up(p, 'speed', '走力'); else up(p, 'field', '守備'); } }
      else { if (st.pk >= 2 && rnd() < 0.5) up(p, 'control', '制球'); if (st.pk >= 4 && rnd() < 0.5) up(p, 'velo', '球速'); if (rnd() < 0.3) up(p, 'stamina', 'スタミナ'); }
    }
    return out;
  };
  BB.autoLineup = function (s) {
    const fs = s.roster.filter(p => p.type === 'F'); const used = new Set(); const items = [];
    const cat = BB.C.SLOT_CAT;
    for (const slot of C.SLOTS) {
      const want = cat[slot];
      let cands = fs.filter(p => !used.has(p.id));
      if (!cands.length) break;
      cands.sort((a, b) => score(b, want) - score(a, want));
      used.add(cands[0].id); items.push({ slot, p: cands[0] });
    }
    function score(p, want) { const o = BB.overall(p); if (want === 'ANY') return p.meet + p.power - p.field * 0.5; return o + (p.pos === want ? 30 : 0) + p.field * 0.2; }
    const ord = BB.orderLineup(items);
    s.lineup = ord.map(it => ({ id: it.p.id, slot: it.slot }));
    const ps = s.roster.filter(p => p.type === 'P').sort((a, b) => BB.overall(b) - BB.overall(a));
    if (!s.roster.find(p => p.id === s.pitcherId) && ps[0]) s.pitcherId = ps[0].id;
  };
  // ユニホーム: 2チームが似た色なら、先攻(ビジター)が色つきの上着に着替える。両方の画面で同じ結果になる
  BB.kits = function (away, home) {
    const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), d = (a, b) => { const x = rgb(a), y = rgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
    const a = away.colors, h = home.colors; if (d(a.uni, h.uni) >= 150 && d(a.cap, h.cap) >= 110) return [away, home];
    const alt = [a.cap, '#243a73', '#7a1f2b', '#1f6b4a', '#d9a521', '#5b3a8c', '#59647d', '#f4f1e6', '#16181f', '#2aa7c9'];
    const uni = alt.find(c => d(c, h.uni) >= 150 && d(c, h.cap) >= 110) || alt.slice().sort((x, y) => Math.min(d(y, h.uni), d(y, h.cap)) - Math.min(d(x, h.uni), d(x, h.cap)))[0];
    const cap = d(a.cap, h.cap) >= 110 && d(a.cap, uni) >= 60 ? a.cap : ['#f4f1e6', '#16181f'].sort((x, y) => d(y, h.cap) + d(y, uni) - d(x, h.cap) - d(x, uni))[0];
    return [Object.assign({}, away, { colors: { cap, uni, acc: d(a.acc, uni) >= 110 ? a.acc : '#f4f1e6' } }), home];
  };
  BB.userTeam = function (s) {
    const byId = {}; s.roster.forEach(p => byId[p.id] = p);
    return { key: 'user', name: s.teamName, short: s.teamName.slice(0, 4), str: 0, colors: s.colors || BB.USER_COLORS, lineup: s.lineup.map(l => ({ slot: l.slot, p: byId[l.id] })), pitcher: byId[s.pitcherId], isUser: true };
  };
  BB.SCOUTS = [
    { key: 'lot', name: '近所の空き地', cost: 80, m: 42, sd: 7 },
    { key: 'pref', name: '県大会のスタンド', cost: 260, m: 55, sd: 7 },
    { key: 'nation', name: '全国行脚', cost: 700, m: 68, sd: 6 },
    { key: 'world', name: '海外遠征', cost: 1800, m: 81, sd: 5 }
  ];
  BB.scoutDraw = function (tier) { const out = []; const pi = ri(0, 2); for (let i = 0; i < 3; i++) out.push(i === pi || rnd() < 0.12 ? BB.genPitcher(tier.m, tier.sd) : BB.genFielder(tier.m, tier.sd)); return out; };
  BB.trainCost = function (p, key) {
    if (key === 'velo') { const v = p.velo; return Math.round(18 + Math.pow(Math.max(0, v - 120), 1.55) * 0.9); }
    const v = p[key]; return Math.round(5 + Math.pow(v / 10, 2) * 1.25);
  };
  // 球種: ストレートと変化球3つまで(合わせて4つ)。覚えられる変化球と得意な球は投手ごとに違う
  BB.MAX_BREAK = 3; BB.VER = 'v11';
  const hashId = p => { const s = String(p.fid || p.id || p.name || ''); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
  BB.bestOf = function (p) { if (p.best === 'ST' || (p.best && p.pitches[p.best])) return p.best; const ks = Object.keys(p.pitches).sort((x, y) => p.pitches[y] - p.pitches[x]); return !ks.length || hashId(p) % 4 === 0 ? 'ST' : ks[0]; };
  BB.pitchPool = function (p) { const own = Object.keys(p.pitches), rest = ['SL', 'CT', 'CV', 'FK', 'CH', 'SN', 'SH'].filter(k => !p.pitches[k]); let h = hashId(p) || 1; const out = own.slice(); while (out.length < 5 && rest.length) { h = (Math.imul(h, 1103515245) + 12345) >>> 0; out.push(rest.splice((h >>> 8) % rest.length, 1)[0]); } return out; };
  BB.pitchCost = function (p, k) { const lv = p.pitches[k] || 0; return lv === 0 ? 120 + Object.keys(p.pitches).length * 90 : 50 + lv * 55; };
  BB.releaseValue = p => Math.round(10 + Math.pow(BB.overall(p) / 10, 2) * 2);
})();
