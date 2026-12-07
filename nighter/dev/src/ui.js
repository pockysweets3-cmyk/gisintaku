'use strict';
// ===== ui: メニュー画面と試合中の表示(DOM) =====
(function () {
  const C = BB.C; const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const UI = BB.UI = { tab: 'game', sel: null, swap: null, opp: 0 };
  const KEY = 'hoshizora-nighter-v1';
  BB.store = {
    load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 1 && s.roster && s.roster.length) return BB.migrate(s); } catch (e) { } return null; },
    save() { try { localStorage.setItem(KEY, JSON.stringify(BB.G.save)); } catch (e) { } },
    clear() { try { localStorage.removeItem(KEY); } catch (e) { } }
  };
  const S = () => BB.G.save, A = () => BB.A;
  const byId = id => S().roster.find(p => p.id === id);
  const pitchScore = p => { let s = 0, n = 0; for (const k in p.pitches) { s += p.pitches[k]; n++; } return Math.min(99, s * 8 + n * 6); };
  const meters = p => { const v = p.type === 'P' ? [BB.veloScore(p.velo), p.control, p.stamina, pitchScore(p)] : [p.meet, p.power, p.speed, p.field, p.arm]; return '<span class="meters">' + v.map(x => '<u style="--v:' + x + '%"></u>').join('') + '</span>'; };
  const handJa = p => (p.hand === 'L' ? '左投' : '右投') + (p.bats === 'L' ? '左打' : '右打');
  const dirFor = (k, p) => { let d = C.PITCHES[k].dir; if (p.hand === 'L') d = { '→': '←', '←': '→', '↘': '↙', '↙': '↘' }[d] || d; return d; };
  UI.dirFor = dirFor;

  UI.init = function () {
    UI.el = { screen: $('#screen'), hud: $('#hud'), banner: $('#banner'), modal: $('#modal'), toast: $('#toast'), read: $('#read'), judge: $('#judge'), chips: $('#chips') };
    document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled) return; BB.A.unlock(); UI.act(b.dataset.act, b.dataset, b, e); });
  };
  UI.toast = function (msg) { const t = UI.el.toast; t.textContent = msg; t.classList.add('on'); clearTimeout(UI._tt); UI._tt = setTimeout(() => t.classList.remove('on'), 1800); };
  UI.banner = function (text, cls, dur, sub) { const b = UI.el.banner; b.className = ''; void b.offsetWidth; b.innerHTML = esc(text) + (sub ? '<small>' + esc(sub) + '</small>' : ''); b.style.setProperty('--d', (dur || 1.1) + 's'); b.className = 'on ' + (cls || ''); };
  UI.read = function (html) { const r = UI.el.read; if (!html) { r.classList.remove('on'); return; } r.innerHTML = html; r.classList.add('on'); };
  UI.judge = function (text, color) { const j = UI.el.judge; j.className = ''; void j.offsetWidth; j.textContent = text; j.style.color = color || ''; j.className = 'on'; };

  // ---------- 画面 ----------
  UI.showTitle = function () {
    UI.el.hud.classList.add('hide'); const s = UI.el.screen; s.className = ''; BB.R.setCam('title');
    s.innerHTML = '<div class="title"><div class="logo"><span>3D対戦やきゅう</span>ほしぞら<br>ナイター</div><button class="btn pri big" data-act="hub" id="first">はじめる</button></div>';
    $('#first').focus();
  };
  UI.showHub = function (tab) {
    if (tab) UI.tab = tab; UI.el.hud.classList.add('hide'); const s = UI.el.screen, sv = S(); BB.R.setCam('title');
    s.className = UI.tab === 'game' ? '' : 'solid';
    UI.opp = Math.min(UI.opp == null ? sv.progress : UI.opp, Math.min(sv.progress, BB.LEAGUE.length - 1));
    if (UI.tab === 'net' && !BB.Net.available()) UI.tab = 'game';
    const body = UI.tab === 'game' ? gameTab() : UI.tab === 'team' ? teamTab() : UI.tab === 'net' ? netTab() : scoutTab();
    s.innerHTML = '<div class="top"><div class="name">' + esc(sv.teamName) + '</div><span class="rec">' + sv.wins + '勝' + sv.losses + '敗</span><span class="coin">' + sv.coins + '</span><button class="btn" data-act="fs" aria-label="全画面" style="min-height:40px;padding:0 12px"><svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg></button><button class="btn" data-act="settings" aria-label="設定" style="min-height:40px;padding:0 12px">設定</button></div><div class="main">' + body + '</div>'
      + '<div class="tabs">' + [['game', '試合'], ['team', 'チーム'], ['scout', '交渉']].concat(BB.Net.available() ? [['net', '対戦']] : []).map(t => '<button class="tab' + (UI.tab === t[0] ? ' on' : '') + (t[0] === 'scout' && sv.market ? ' open' : '') + '" data-act="tab" data-k="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
    const f = $('#first'); if (f) f.focus();
  };
  function teamOvr(t) { const a = t.lineup.map(it => BB.overall(it.p)); return Math.round((a.reduce((x, y) => x + y, 0) / a.length * 9 + BB.overall(t.pitcher) * 3) / 12); }
  function gameTab() {
    const sv = S(), me = BB.userTeam(sv), opp = BB.makeCpuTeam(UI.opp), d = BB.LEAGUE[UI.opp];
    const ok = me.lineup.length === 9 && me.lineup.every(l => l.p) && me.pitcher;
    const base = 120 + 40 * UI.opp, first = UI.opp >= sv.progress;
    return '<div class="card"><div class="ladder">' + BB.LEAGUE.map((l, i) => '<button data-act="opp" data-k="' + i + '" class="' + (i < sv.progress ? 'won ' : '') + (i === UI.opp ? 'sel ' : '') + (i > sv.progress ? 'lock' : '') + '" aria-label="' + esc(l.name) + '">' + (i + 1) + '</button>').join('') + '</div>'
      + '<div class="vs"><div class="t">' + esc(me.name) + '<small>総合 <b>' + (ok ? teamOvr(me) : '-') + '</b></small></div><div class="x">VS</div><div class="t">' + esc(d.name) + '<small>総合 <b>' + teamOvr(opp) + '</b></small></div></div>'
      + '<div class="go"><button class="btn pri big" data-act="play" id="first"' + (ok ? '' : ' disabled') + '>プレイボール</button></div>'
      + '<div class="reward">勝利 <span class="coin">' + (first ? base * 2 : base) + '</span>' + (first ? '　初勝利は2倍' : '') + '　' + sv.innings + 'イニング制</div></div>';
  }
  // 通信対戦: 部屋を作るか、番号で入る
  function netTab() {
    const N = BB.Net, sv = S(), ok = sv.lineup.length === 9;
    if (N.state === 'wait' && N.role === 'host') return '<div class="card wait"><p>部屋の番号</p><div class="num big room">' + N.code + '</div><div class="go"><button class="btn" data-act="ncancel">やめる</button></div></div>';
    if (N.state === 'wait') return '<div class="card wait"><div class="num big room">' + esc(N.code) + '</div><p>つないでいる</p><div class="go"><button class="btn" data-act="ncancel">やめる</button></div></div>';
    return '<div class="card netc"><div class="num big" style="font-family:var(--disp);font-weight:900">' + esc(sv.teamName) + '</div><button class="btn pri big" data-act="nhost" id="first"' + (ok ? '' : ' disabled') + '>部屋を作る</button><div class="joinrow"><input id="ncode" inputmode="numeric" maxlength="4" placeholder="番号" autocomplete="off"><button class="btn" data-act="njoin"' + (ok ? '' : ' disabled') + '>入る</button></div></div>';
  }
  function rowHtml(p, ord, slot, off) {
    return '<button class="row' + (UI.sel === p.id ? ' sel' : '') + (UI.swap === p.id ? ' swap' : '') + '" data-act="pick" data-id="' + p.id + '"><span class="ord">' + ord + '</span><span class="slot' + (off ? ' off' : '') + '">' + slot + '</span><span class="nm">' + esc(p.name) + '<small>' + p.arch + '</small></span>' + meters(p) + '<span class="ov">' + BB.overall(p) + '</span></button>';
  }
  function teamTab() {
    const sv = S(); const inL = {}; sv.lineup.forEach((l, i) => inL[l.id] = i);
    let h = '<div class="team"><div class="list"><h3>打順' + (UI.swap ? '　入れ替える相手を選ぶ' : '') + '</h3>';
    sv.lineup.forEach((l, i) => { const p = byId(l.id); if (p) h += rowHtml(p, i + 1, C.SLOT_JA[l.slot], l.slot !== 'DH' && p.pos !== C.SLOT_CAT[l.slot]); });
    h += '<h3>投手</h3>'; sv.roster.filter(p => p.type === 'P').forEach(p => h += rowHtml(p, p.id === sv.pitcherId ? '先' : '', '投'));
    h += '<h3>控え</h3>'; sv.roster.filter(p => p.type === 'F' && !(p.id in inL)).forEach(p => h += rowHtml(p, '', C.CAT_JA[p.pos][0]));
    h += '</div><div class="det">' + detail() + '</div></div>'; return h;
  }
  function statRow(p, key, label, val, max) {
    const cost = BB.trainCost(p, key), can = p.pot > 0 && p[key] < max && S().coins >= cost;
    return '<div class="stat"><span>' + label + '</span><span class="bar" style="--v:' + val + '%"></span><span class="v">' + p[key] + '</span><button class="up" data-act="train" data-k="' + key + '"' + (can ? '' : ' disabled') + '><b>+1</b>◎' + cost + '</button></div>';
  }
  function detail() {
    const sv = S(), p = byId(UI.sel); if (!p) return '<p style="color:var(--dim);font-weight:500">選手を選ぶ</p>';
    const li = sv.lineup.findIndex(l => l.id === p.id); const tr = p.trait ? C.TRAITS[p.trait] : null;
    let h = '<h2>' + esc(p.name) + '<small>' + C.CAT_JA[p.pos] + '・' + handJa(p) + '・' + p.arch + '</small><span class="ovr">' + BB.overall(p) + '</span></h2>';
    h += '<div class="trait">' + (tr ? tr.name + '　' + tr.desc : '') + '</div><div class="pot">伸びしろ ' + p.pot + '</div>';
    if (p.type === 'P') {
      h += statRow(p, 'velo', '球速', BB.veloScore(p.velo), 165).replace('<span class="v">' + p.velo + '</span>', '<span class="v">' + p.velo + '</span>') + statRow(p, 'control', '制球', p.control, 99) + statRow(p, 'stamina', 'スタミナ', p.stamina, 99);
      const own = Object.keys(p.pitches), best = BB.bestOf(p);
      if (best === 'ST') h += '<div class="stat"><span><b class="best">★</b>ストレート</span><span></span><span class="v"></span><span></span></div>';
      own.forEach(k => { const lv = p.pitches[k], cost = BB.pitchCost(p, k), can = lv < 5 && p.pot > 0 && sv.coins >= cost; h += '<div class="stat"><span>' + (k === best ? '<b class="best">★</b>' : '') + C.PITCHES[k].name + '</span><span class="bar" style="--v:' + lv * 20 + '%"></span><span class="v">' + lv + '</span><button class="up" data-act="pitchup" data-k="' + k + '"' + (can ? '' : ' disabled') + '><b>+1</b>◎' + cost + '</button></div>'; });
      const rest = BB.pitchPool(p).filter(k => !p.pitches[k]);
      if (rest.length && own.length < BB.MAX_BREAK) { const cost = BB.pitchCost(p, rest[0]), can = p.pot > 1 && sv.coins >= cost; h += '<div class="acts">' + rest.map(k => '<button class="up" data-act="pitchup" data-k="' + k + '"' + (can ? '' : ' disabled') + '><b>' + C.PITCHES[k].name + '</b>◎' + cost + '</button>').join('') + '</div>'; }
    } else {
      h += statRow(p, 'meet', 'ミート', p.meet, 99) + statRow(p, 'power', 'パワー', p.power, 99) + statRow(p, 'speed', '走力', p.speed, 99) + statRow(p, 'field', '守備', p.field, 99) + statRow(p, 'arm', '肩', p.arm, 99);
    }
    h += '<div class="acts">';
    if (p.type === 'F') { h += '<button class="btn" data-act="swap">' + (UI.swap === p.id ? 'やめる' : '入れ替える') + '</button>'; if (li >= 0) h += '<button class="btn" data-act="move" data-k="-1"' + (li === 0 ? ' disabled' : '') + ' aria-label="打順を上げる">▲</button><button class="btn" data-act="move" data-k="1"' + (li === 8 ? ' disabled' : '') + ' aria-label="打順を下げる">▼</button>'; }
    else if (p.id !== sv.pitcherId) h += '<button class="btn" data-act="starter">先発にする</button>';
    const used = li >= 0 || p.id === sv.pitcherId;
    h += '<button class="btn danger" data-act="release"' + (used ? ' disabled' : '') + '>放出 ◎+' + BB.releaseValue(p) + '</button></div>';
    return h;
  }
  function candHtml(p, foot, sub) {
    const tr = p.trait ? C.TRAITS[p.trait] : null; const mini = (l, v, shown) => '<div class="mini"><span>' + l + '</span><span class="bar" style="--v:' + v + '%"></span><span class="v">' + (shown == null ? v : shown) + '</span></div>';
    const b = p.type === 'P' ? mini('球速', BB.veloScore(p.velo), p.velo) + mini('制球', p.control) + mini('スタミナ', p.stamina) + '<div class="pt">' + (BB.bestOf(p) === 'ST' ? '<span>ストレート<b class="best">★</b></span>' : '') + Object.keys(p.pitches).map(k => '<span>' + C.PITCHES[k].name + (k === BB.bestOf(p) ? '<b class="best">★</b>' : '') + ' ' + p.pitches[k] + '</span>').join('') + '</div>'
      : mini('ミート', p.meet) + mini('パワー', p.power) + mini('走力', p.speed) + mini('守備', p.field) + mini('肩', p.arm);
    return '<div class="cand"><div class="hd"><b>' + esc(p.name) + '</b><span>' + BB.overall(p) + '</span></div><div class="ty">' + (sub ? esc(sub) + '　' : '') + C.CAT_JA[p.pos] + '・' + handJa(p) + '・' + p.arch + '　伸びしろ ' + p.pot + '</div><div class="tr">' + (tr ? tr.name : '') + '</div>' + b + '<div class="foot">' + foot + '</div></div>';
  }
  const tries = n => '<span class="lamps">' + [0, 1].map(i => '<i class="lamp s' + (i < n ? ' on' : '') + '"></i>').join('') + '</span>';
  function scoutTab() {
    const sv = S(), mk = sv.market;
    if (!mk) return '<div class="card wait"><p>次の交渉期間まで</p><div class="num big">あと ' + Math.max(1, sv.nextMarket - sv.played) + ' 試合</div></div>';
    const full = sv.roster.length >= 26;
    let h = '<h3 class="sec">スカウト</h3><div class="cands">' + (mk.scouts.length ? mk.scouts.map((s, i) => candHtml(s.p, tries(s.tries) + BB.NEGO.map((n, j) => { const pr = Math.round(s.ask * n.k / 10) * 10; return '<button class="up" data-act="nego" data-i="' + i + '" data-k="' + j + '"' + (sv.coins < pr || full ? ' disabled' : '') + '><b>◎' + pr + '</b>' + Math.round(n.p * 100) + '%</button>'; }).join(''))).join('') : '<p class="none">候補なし</p>') + '</div>';
    h += '<h3 class="sec">トレード</h3><div class="cands">' + (mk.trades.length ? mk.trades.map((s, i) => candHtml(s.p, tries(s.tries) + '<button class="up" data-act="trade" data-i="' + i + '"><b>申し込む</b></button>', s.team)).join('') : '<p class="none">候補なし</p>') + '</div>';
    return h + (full ? '<p class="reward">選手がいっぱい。チームで放出する</p>' : '');
  }
  UI.tradeDlg = function () {
    const sv = S(), tr = UI.tr, t = sv.market.trades[tr.i], m = UI.el.modal; m.classList.remove('hide');
    const give = byId(tr.give), ch = give ? BB.tradeChance(give, tr.coins, t.p) : 0;
    const list = sv.roster.slice().sort((a, b) => BB.overall(b) - BB.overall(a)).map(p => '<button class="row' + (tr.give === p.id ? ' sel' : '') + '" data-act="tgive" data-id="' + p.id + '"><span class="ord"></span><span class="slot">' + C.CAT_JA[p.pos][0] + '</span><span class="nm">' + esc(p.name) + '</span>' + meters(p) + '<span class="ov">' + BB.overall(p) + '</span></button>').join('');
    m.innerHTML = '<div class="dlg wide"><h2>' + esc(t.p.name) + ' <small>' + esc(t.team) + '　総合 ' + BB.overall(t.p) + '</small></h2><div class="list short"><h3>出す選手</h3>' + list + '</div>'
      + '<div class="optrow"><span>上乗せ</span><div class="step"><button class="btn" data-act="tcoin" data-k="-50" aria-label="減らす">−</button><span class="coin">' + tr.coins + '</span><button class="btn" data-act="tcoin" data-k="50" aria-label="増やす">＋</button></div></div>'
      + '<div class="optrow"><span>手ごたえ</span><span class="bar" style="--v:' + Math.round(ch * 100) + '%"></span></div>'
      + '<div class="go"><button class="btn" data-act="close">やめる</button><button class="btn pri" data-act="toffer"' + (give ? '' : ' disabled') + '>申し込む</button></div></div>';
  };
  function doTrade() {
    const sv = S(), tr = UI.tr, t = sv.market.trades[tr.i], give = byId(tr.give), get = t.p; if (!give) return;
    const nP = sv.roster.filter(p => p.type === 'P').length, nF = sv.roster.length - nP;
    if ((give.type === 'P' && get.type !== 'P' && nP <= 1) || (give.type === 'F' && get.type === 'P' && nF <= 9)) { BB.A.bad(); UI.toast('人数が足りなくなる'); return; }
    if (Math.random() < BB.tradeChance(give, tr.coins, get)) {
      sv.coins -= tr.coins; sv.roster = sv.roster.filter(p => p !== give); sv.roster.push(get); sv.market.trades.splice(tr.i, 1);
      const li = sv.lineup.findIndex(l => l.id === give.id); if (li >= 0) { if (get.type === 'F') sv.lineup[li].id = get.id; else BB.autoLineup(sv); }
      if (sv.pitcherId === give.id) sv.pitcherId = get.type === 'P' ? get.id : sv.roster.filter(p => p.type === 'P').sort((a, b) => BB.overall(b) - BB.overall(a))[0].id;
      BB.A.fanfare(); UI.closeModal(); UI.sel = get.id; UI.toast('トレード成立　' + get.name + ' が加入'); BB.store.save(); UI.showHub('team');
    } else {
      t.tries--; BB.A.bad();
      if (t.tries <= 0) { sv.market.trades.splice(tr.i, 1); UI.closeModal(); UI.toast('交渉決裂'); BB.store.save(); UI.showHub(); } else { UI.toast('断られた'); BB.store.save(); UI.tradeDlg(); }
    }
  }
  // チームを作る画面。背景の選手の色がその場で変わる
  UI.cr = { color: 0, style: 'bal' };
  UI.showCreate = function () {
    UI.el.hud.classList.add('hide'); const s = UI.el.screen, old = $('#cname'), name = old ? old.value : ''; s.className = ''; BB.R.setCam('title');
    s.innerHTML = '<div class="main"><div class="card create"><input id="cname" maxlength="12" placeholder="チーム名" value="' + esc(name) + '">'
      + '<div class="sw">' + BB.TEAM_COLORS.map((c, i) => '<button data-act="ccolor" data-k="' + i + '" class="' + (UI.cr.color === i ? 'on' : '') + '" style="background:linear-gradient(180deg,' + c.cap + ' 0 42%,' + c.uni + ' 42% 100%)" aria-label="ユニフォーム ' + (i + 1) + '"></button>').join('') + '</div>'
      + '<div class="seg">' + BB.TEAM_STYLES.map(t => '<button data-act="cstyle" data-k="' + t.key + '" class="' + (UI.cr.style === t.key ? 'on' : '') + '">' + t.name + '</button>').join('') + '</div>'
      + '<div class="go"><button class="btn pri big" data-act="found">結成する</button></div></div></div>';
    const me = BB.userTeam(Object.assign({}, S(), { colors: BB.TEAM_COLORS[UI.cr.color] })); BB.R.setTeams(me, BB.makeCpuTeam(0)); BB.R.chars.bat.show(false);
  };
  UI.showResult = function (d) {
    UI.el.hud.classList.add('hide'); const s = UI.el.screen, m = d.m; s.className = 'solid';
    const n = Math.max(m.innings, m.inning); let tb = '<table class="lsc"><tr><th></th>'; for (let i = 0; i < n; i++) tb += '<th>' + (i + 1) + '</th>'; tb += '<th>計</th></tr>';
    for (let t = 0; t < 2; t++) { tb += '<tr><td>' + esc(m.teams[t].name) + '</td>'; for (let i = 0; i < n; i++) { const v = m.line[t][i]; tb += '<td>' + (v == null ? (t === 1 && i === n - 1 && !m.draw ? 'x' : '') : v) + '</td>'; } tb += '<td>' + m.score[t] + '</td></tr>'; }
    tb += '</table>';
    s.innerHTML = '<div class="main"><div class="res"><h1 class="' + (d.win ? '' : 'lose') + '">' + (d.draw ? '引き分け' : d.win ? (m.sayonara ? 'サヨナラ勝ち' : '勝利') : '敗戦') + '</h1>' + tb
      + '<ul class="rew">' + d.rewards.map(r => '<li>' + r.label + '</li><b>◎' + r.v + '</b>').join('') + '<li class="tot">合計</li><b class="tot" id="tot">◎0</b></ul>'
      + (d.grow && d.grow.length ? '<p class="grow">' + d.grow.map(g => esc(g.name) + ' ' + g.label + '+1').join('　') + '</p>' : '')
      + (d.unlocked ? '<p class="reward" style="color:var(--amber)">次の相手 ' + esc(d.unlocked) + ' が登場</p>' : '') + (d.opened ? '<p class="reward" style="color:var(--amber)">交渉期間が始まった</p>' : '')
      + '<div class="go" style="margin-top:14px"><button class="btn pri" data-act="hubgame" id="first">つぎへ</button>' + (S().market ? '<button class="btn" data-act="hubscout">交渉へ</button>' : '') + '</div></div></div>';
    $('#first').focus();
    let v = 0; const tot = $('#tot'); const step = Math.max(1, Math.round(d.total / 40)); const iv = setInterval(() => { v = Math.min(d.total, v + step); tot.textContent = '◎' + v; if (v % (step * 4) === 0) BB.A.tick(v / d.total); if (v >= d.total) { clearInterval(iv); BB.A.coin(); } }, 25);
  };

  // ---------- 操作 ----------
  function fxOn(el, id, size) { const r = el.getBoundingClientRect(); BB.R.fxScreen(id, r.left + r.width / 2, r.top + r.height / 2, size || 150); }
  UI.act = function (act, d, el) {
    const sv = S(), a = BB.A, G = BB.G;
    switch (act) {
      case 'hub': a.ui2(); if (!sv.created) UI.showCreate(); else UI.showHub('game'); break;
      case 'ccolor': a.ui(); UI.cr.color = +d.k; UI.showCreate(); break;
      case 'cstyle': a.ui(); UI.cr.style = d.k; UI.showCreate(); break;
      case 'found': { const nm = ($('#cname').value || '').trim().slice(0, 12) || 'あかつきナイン'; G.save = BB.newSave({ name: nm, color: UI.cr.color, style: UI.cr.style }); G.save.sound = sv.sound; BB.store.save(); a.fanfare(); UI.sel = null; UI.opp = 0; BB.R.setTeams(BB.userTeam(G.save), BB.makeCpuTeam(0)); BB.R.chars.bat.show(false); UI.showHub('team'); UI.toast(nm + ' 結成'); break; }
      case 'trade': a.ui(); UI.tr = { i: +d.i, give: null, coins: 0 }; UI.tradeDlg(); break;
      case 'tgive': a.ui(); UI.tr.give = d.id; UI.tradeDlg(); break;
      case 'tcoin': UI.tr.coins = Math.max(0, Math.min(sv.coins, UI.tr.coins + (+d.k))); a.ui(); UI.tradeDlg(); break;
      case 'toffer': doTrade(); break;
      case 'nego': {
        const mk = sv.market, c = mk.scouts[+d.i], n = BB.NEGO[+d.k], pr = Math.round(c.ask * n.k / 10) * 10; if (sv.coins < pr) { a.bad(); break; }
        if (Math.random() < n.p) { sv.coins -= pr; sv.roster.push(c.p); mk.scouts.splice(+d.i, 1); a.fanfare(); fxOn(el, 'sparkle_gold', 320); UI.sel = c.p.id; UI.toast(c.p.name + ' が入団'); BB.store.save(); setTimeout(() => UI.showHub('team'), 450); }
        else { c.tries--; a.bad(); if (c.tries <= 0) { mk.scouts.splice(+d.i, 1); UI.toast('交渉決裂'); } else UI.toast('断られた'); BB.store.save(); UI.showHub(); }
        break;
      }
      case 'hubgame': a.ui(); UI.opp = Math.min(sv.progress, BB.LEAGUE.length - 1); UI.showHub('game'); break;
      case 'hubscout': a.ui(); UI.showHub('scout'); break;
      case 'tab': a.ui(); UI.swap = null; if (UI.tab === 'net' && d.k !== 'net' && BB.Net.state === 'wait') BB.Net.close(); UI.showHub(d.k); break;
      case 'opp': a.ui(); UI.opp = +d.k; UI.showHub(); break;
      case 'play': a.ui2(); UI.el.screen.innerHTML = ''; UI.el.screen.className = 'hide'; G.startMatch(UI.opp); break;
      case 'pick': {
        if (UI.swap && UI.swap !== d.id) { doSwap(UI.swap, d.id); UI.swap = null; } else a.ui();
        UI.sel = d.id; UI.showHub(); break;
      }
      case 'swap': a.ui(); UI.swap = UI.swap === UI.sel ? null : UI.sel; UI.showHub(); break;
      case 'move': { const i = sv.lineup.findIndex(l => l.id === UI.sel), j = i + (+d.k); if (i >= 0 && j >= 0 && j < 9) { const t = sv.lineup[i]; sv.lineup[i] = sv.lineup[j]; sv.lineup[j] = t; a.ui(); BB.store.save(); UI.showHub(); } break; }
      case 'starter': sv.pitcherId = UI.sel; a.ui2(); BB.store.save(); UI.showHub(); break;
      case 'train': {
        const p = byId(UI.sel), k = d.k, cost = BB.trainCost(p, k); if (!p || sv.coins < cost || p.pot <= 0) { a.bad(); break; }
        sv.coins -= cost; p[k]++; p.pot--; a.up(); fxOn(el, 'buff_up', 170); BB.store.save(); UI.showHub(); break;
      }
      case 'pitchup': {
        const p = byId(UI.sel), k = d.k, cost = BB.pitchCost(p, k), isNew = !p.pitches[k]; if (!p || sv.coins < cost || p.pot < (isNew ? 2 : 1)) { a.bad(); break; }
        sv.coins -= cost; p.pitches[k] = (p.pitches[k] || 0) + 1; p.pot -= isNew ? 2 : 1; a.up(); fxOn(el, 'buff_up', 170); BB.store.save(); UI.showHub(); break;
      }
      case 'release': UI.confirm(byId(UI.sel).name + ' を放出する', '戻せない。◎' + BB.releaseValue(byId(UI.sel)) + ' を受け取る', '放出する', () => { const p = byId(UI.sel); sv.coins += BB.releaseValue(p); sv.roster = sv.roster.filter(x => x !== p); UI.sel = null; a.coin(); BB.store.save(); UI.showHub(); }); break;
      case 'settings': UI.settings(false); break;
      case 'fs': a.ui(); G.fullscreen(); break;
      case 'nhost': a.ui2(); BB.Net.host().then(() => { if (UI.tab === 'net') UI.showHub(); }); UI.showHub(); break;
      case 'njoin': { const c = ($('#ncode').value || '').replace(/\D/g, ''); if (c.length !== 4) { a.bad(); UI.toast('4けたの番号を入れる'); break; } a.ui2(); BB.Net.join(c); UI.showHub(); break; }
      case 'ncancel': a.ui(); BB.Net.close(); UI.showHub(); break;
      case 'pause': G.pause(true); UI.settings(true); break;
      case 'close': UI.closeModal(); if (G.paused) G.pause(false); break;
      case 'inn': sv.innings = +d.k; a.ui(); BB.store.save(); UI.settings(false); if (UI.el.screen.className !== 'hide') UI.showHub(); break;
      case 'sound': sv.sound = d.k === '1'; a.setOn(sv.sound); a.ui(); BB.store.save(); UI.settings(G.paused); break;
      case 'quit': UI.closeModal(); G.quitMatch(); break;
      case 'reset': UI.confirm('育成リセット', 'チームも戦績も消えて、チーム名決めからやり直す。戻せない', 'リセット', () => { BB.store.clear(); const snd = sv.sound; G.save = BB.newSave(); G.save.sound = snd; UI.sel = null; UI.opp = 0; UI.showCreate(); }); break;
      case 'ok': { const f = UI._ok; UI.closeModal(); if (f) f(); break; }
      case 'rename': { const v = ($('#tname').value || '').trim().slice(0, 12); if (v) { sv.teamName = v; BB.store.save(); } UI.closeModal(); UI.showHub(); break; }
      // 試合中
      case 'pinfo': if (!G.m || G.phase === 'menu') break; a.ui(); G.pause(true); UI.playerInfo(d.k === 'bat' ? G.m.batter : G.m.pitcher); break;
      case 'strong': G.toggleStrong(); break;
      case 'bunt': G.toggleBunt(); break;
      case 'swing': G.action('swing'); break;
      case 'throw': G.action('throw'); break;
      case 'ff': G.toggleFF(); break;
      case 'ptype': G.selectPitch(d.k); break;
    }
  };
  function doSwap(aId, bId) {
    const sv = S(), pa = byId(aId), pb = byId(bId); if (!pa || !pb || pa.type !== 'F' || pb.type !== 'F') { BB.A.bad(); UI.toast('野手どうしで入れ替える'); return; }
    const ia = sv.lineup.findIndex(l => l.id === aId), ib = sv.lineup.findIndex(l => l.id === bId);
    if (ia >= 0 && ib >= 0) { sv.lineup[ia].id = bId; sv.lineup[ib].id = aId; } else if (ia >= 0) sv.lineup[ia].id = bId; else if (ib >= 0) sv.lineup[ib].id = aId; else { BB.A.bad(); return; }
    BB.A.ui2(); BB.store.save();
  }
  UI.closeModal = function () { UI.el.modal.classList.add('hide'); UI.el.modal.innerHTML = ''; };
  UI.confirm = function (title, text, okLabel, fn) { UI._ok = fn; const m = UI.el.modal; m.classList.remove('hide'); m.innerHTML = '<div class="dlg"><h2>' + esc(title) + '</h2><p>' + esc(text) + '</p><div class="go"><button class="btn" data-act="close" id="mfirst">やめる</button><button class="btn danger" data-act="ok">' + esc(okLabel) + '</button></div></div>'; $('#mfirst').focus(); };
  UI.settings = function (inMatch) {
    const sv = S(), m = UI.el.modal; m.classList.remove('hide');
    const seg = (act, opts, cur) => '<div class="seg">' + opts.map(o => '<button data-act="' + act + '" data-k="' + o[0] + '" class="' + (String(cur) === String(o[0]) ? 'on' : '') + '">' + o[1] + '</button>').join('') + '</div>';
    m.innerHTML = '<div class="dlg"><h2>' + (inMatch ? '一時停止' : '設定') + '</h2>'
      + '<div class="optrow"><span>音</span>' + seg('sound', [[1, 'あり'], [0, 'なし']], sv.sound ? 1 : 0) + '</div>'
      + (inMatch ? '' : '<div class="optrow"><span>イニング</span>' + seg('inn', [[3, '3'], [6, '6'], [9, '9']], sv.innings) + '</div><div class="optrow"><span>チーム名</span><div style="display:flex;gap:6px"><input id="tname" maxlength="12" value="' + esc(sv.teamName) + '" style="flex:1;min-width:0;min-height:44px;background:var(--night);border:2px solid var(--line);border-radius:4px;color:var(--ink);font:inherit;padding:0 10px"><button class="btn" data-act="rename" style="min-height:44px;padding:0 12px">変更</button></div></div>')
      + '<div class="klist"><kbd>マウス / ドラッグ</kbd><span>カーソルを動かす</span><kbd>クリック / Space</kbd><span>振る・投げる</span><kbd>Shift</kbd><span>強振の切り替え</span><kbd>1〜6</kbd><span>球種</span><kbd>A W D S</kbd><span>守備: 三塁・二塁・一塁・本塁へ送球(矢印キーも可)</span><kbd>W / S</kbd><span>走塁: 走る・止まる</span><kbd>B</kbd><span>バントの構え(もう一度で戻す)</span><kbd>Esc</kbd><span>一時停止</span></div>'
      + '<div class="go"><button class="btn pri" data-act="close" id="mfirst">' + (inMatch ? '再開' : '閉じる') + '</button>' + '<button class="btn" data-act="fs">全画面</button><small style="align-self:center;color:var(--dim);font-family:var(--led)">' + BB.VER + '</small>' + (inMatch ? '<button class="btn danger" data-act="quit">試合をやめる</button>' : '<button class="btn danger" data-act="reset">育成リセット</button>') + '</div></div>';
    $('#mfirst').focus();
  };

  // 試合中に名前の札を押したとき: その選手の能力を見せる(その間は試合を止める)
  UI.playerInfo = function (p) {
    const m = UI.el.modal, tr = p.trait ? C.TRAITS[p.trait] : null, st = BB.G.m ? BB.G.m.st[p.id] : null; m.classList.remove('hide');
    const row = (l, v, shown) => '<div class="stat ro"><span>' + l + '</span><span class="bar" style="--v:' + v + '%"></span><span class="v">' + (shown == null ? v : shown) + '</span></div>';
    let b, today = '';
    if (p.type === 'P') {
      b = row('球速', BB.veloScore(p.velo), p.velo) + row('制球', p.control) + row('スタミナ', p.stamina) + (BB.bestOf(p) === 'ST' ? row('ストレート ★', 60, '') : '') + Object.keys(p.pitches).map(k => row(C.PITCHES[k].name + (k === BB.bestOf(p) ? ' ★' : ''), p.pitches[k] * 20, p.pitches[k])).join('');
      if (st) today = st.pk + '奪三振　被安打' + st.ph + '　失点' + st.pr;
    } else {
      b = row('ミート', p.meet) + row('パワー', p.power) + row('走力', p.speed) + row('守備', p.field) + row('肩', p.arm);
      if (st) today = st.ab + '打数' + st.h + '安打' + (st.hr ? '　本塁打' + st.hr : '') + (st.rbi ? '　打点' + st.rbi : '');
    }
    m.innerHTML = '<div class="dlg info"><h2>' + esc(p.name) + '<small>' + C.CAT_JA[p.pos] + '・' + handJa(p) + '・' + p.arch + '</small><span class="ovr">' + BB.overall(p) + '</span></h2>'
      + (tr ? '<div class="trait">' + tr.name + '　' + tr.desc + '</div>' : '') + b + (today ? '<div class="today">' + today + '</div>' : '')
      + '<div class="go"><button class="btn pri" data-act="close" id="mfirst">閉じる</button></div></div>';
    $('#mfirst').focus();
  };

  // ---------- 試合中 ----------
  UI.showHud = function () { UI.el.screen.className = 'hide'; UI.el.screen.innerHTML = ''; UI.el.hud.classList.remove('hide'); };
  const lamps = (id, n) => { document.querySelectorAll('#' + id + ' .lamp').forEach((l, i) => l.classList.toggle('on', i < n)); };
  UI.hud = function (m) {
    const a = $('#sbA'), h = $('#sbH'); a.querySelector('.tn').textContent = m.teams[0].short; h.querySelector('.tn').textContent = m.teams[1].short;
    a.querySelector('b').textContent = m.score[0]; h.querySelector('b').textContent = m.score[1]; a.classList.toggle('on', m.half === 0); h.classList.toggle('on', m.half === 1);
    $('#sbInn').textContent = m.inning + '回' + (m.half ? '裏' : '表'); lamps('lmB', m.balls); lamps('lmS', m.strikes); lamps('lmO', m.outs);
    const dia = $('#sbDia'); dia.querySelector('.b1').classList.toggle('on', !!m.bases[0]); dia.querySelector('.b2').classList.toggle('on', !!m.bases[1]); dia.querySelector('.b3').classList.toggle('on', !!m.bases[2]);
    const b = m.batter, it = m.batterItem, st = m.S(b), p = m.pitcher, left = m.staminaLeft();
    const tb = b.trait ? C.TRAITS[b.trait].name : '', tp = p.trait ? C.TRAITS[p.trait].name : '';
    $('#cardB').innerHTML = '<div class="who"><small>' + m.order + '番 ' + C.SLOT_JA[it.slot] + '</small>' + esc(b.name) + '</div><div class="sub">' + meters(b) + '<span>' + st.ab + '打数' + st.h + '安打</span><span class="tr">' + tb + '</span></div>';
    $('#cardP').innerHTML = '<div class="who"><small>投</small>' + esc(p.name) + '</div><div class="sub"><span class="tr">' + tp + '</span><span>' + m.pitchCount[1 - m.half] + '球</span><span class="sta' + (left < 0.3 ? ' low' : '') + '" style="--v:' + Math.round(left * 100) + '%"></span></div>';
  };
  // 走塁: 選んだほうのボタンを光らせる
  UI.runSel = function (a) { document.querySelectorAll('#runCtl .rc').forEach(b => b.classList.toggle('on', !!a && b.dataset.down === a)); };
  // 攻撃側の小さな地図: 球・走者・野手がいまどこにいるか
  UI.runMap = function (L, bp, baseXY) {
    const cv = $('#rmap'), g = cv.getContext('2d'), W = cv.width, H = cv.height, s = Math.min(W / 190, H / 134), X = x => W / 2 + x * s, Y = z => H - 20 - z * s, DEG = Math.PI / 180;
    g.clearRect(0, 0, W, H);
    g.beginPath(); g.moveTo(X(0), Y(0)); for (let a = -45; a <= 45; a += 5) { const r = BB.wallDist(a * DEG); g.lineTo(X(Math.sin(a * DEG) * r), Y(Math.cos(a * DEG) * r)); } g.closePath(); g.fillStyle = 'rgba(16,58,38,.92)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(244,241,230,.55)'; g.stroke();
    g.beginPath(); C.BASES.forEach((b, i) => i ? g.lineTo(X(b.x), Y(b.z)) : g.moveTo(X(b.x), Y(b.z))); g.closePath(); g.fillStyle = 'rgba(150,98,52,.9)'; g.fill();
    g.fillStyle = '#f4f1e6'; C.BASES.forEach(b => g.fillRect(X(b.x) - 6, Y(b.z) - 6, 12, 12));
    g.fillStyle = 'rgba(160,190,255,.8)'; for (const k in C.FPOS) { const c = BB.R.chars[k]; if (c && c.visible) { g.beginPath(); g.arc(X(c.x), Y(c.z), 6, 0, 7); g.fill(); } }
    for (const r of L.runners) { if (r.state === 'out' || r.state === 'home' || (r.isBatter && r.pos <= 0)) continue; const p = baseXY(Math.min(r.pos, 4 * C.BASE - 0.01), r.from), x = X(p.x), y = Y(p.z);
      if (L.moving(r)) { const b = C.BASES[(r.from + r.adv) % 4]; g.strokeStyle = '#ffb627'; g.lineWidth = 4; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(x, y); g.lineTo(X(b.x), Y(b.z)); g.stroke(); g.setLineDash([]); }
      g.beginPath(); g.arc(x, y, 13, 0, 7); g.fillStyle = '#ffb627'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#0a1022'; g.stroke(); }
    if (bp) { const x = X(bp.x), y = Y(bp.z), hgt = Math.max(0, bp.y || 0); if (hgt > 1.5) { g.beginPath(); g.arc(x, y, 11 + Math.min(26, hgt * 0.8), 0, 7); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 3; g.stroke(); }
      g.beginPath(); g.arc(x, y, 9, 0, 7); g.fillStyle = '#fff'; g.shadowColor = '#fff'; g.shadowBlur = 18; g.fill(); g.shadowBlur = 0; g.lineWidth = 3.5; g.strokeStyle = '#ff4d3d'; g.stroke(); }
  };
  UI.chips = function (pitcher, sel) {
    const keys = ['ST'].concat(Object.keys(pitcher.pitches)), best = BB.bestOf(pitcher);
    UI.el.chips.innerHTML = keys.map((k, i) => { const lv = k === 'ST' ? 0 : pitcher.pitches[k]; return '<button class="chip' + (k === sel ? ' sel' : '') + '" data-act="ptype" data-k="' + k + '"><kbd>' + (i + 1) + '</kbd>' + C.PITCHES[k].name + (k === best ? '<b class="best">★</b>' : '') + '<span class="dir">' + dirFor(k, pitcher) + '</span>' + (lv ? '<span class="lv">' + [1, 2, 3, 4, 5].map(n => '<i class="' + (n <= lv ? 'on' : '') + '"></i>').join('') + '</span>' : '') + '</button>'; }).join('');
  };
  // 送球先のボタン: 走者が向かっている塁を光らせ、投げられる間は枠を強調する
  UI.diaState = function (L) { let k = L.need ? 'n' : ''; const hot = [0, 0, 0, 0]; for (const r of L.runners) if (L.moving(r)) hot[(r.from + r.adv) % 4] = 1; k += hot.join(''); if (k === UI._dia) return; UI._dia = k; $('#dia').classList.toggle('need', !!L.need); document.querySelectorAll('#dia .db').forEach(b => b.classList.toggle('hot', !!hot[+b.dataset.down[1]])); };
  UI.setMode = function (mode, ctl) { // 'bat' | 'pitch' | 'gauge' | 'play' | 'none'。ctl: 'field' | 'run'
    const sv = S(), sh = (id, v) => $(id).classList.toggle('hide', !v);
    sh('#btnSwing', mode === 'bat'); sh('#btnStrong', mode === 'bat'); sh('#btnBunt', mode === 'bat'); sh('#chips', mode === 'pitch'); sh('#btnThrow', mode === 'pitch' || mode === 'gauge'); sh('#btnFF', mode === 'play' && !ctl); sh('#dia', mode === 'play' && ctl === 'field'); sh('#runCtl', mode === 'play' && ctl === 'run'); UI._dia = '';
    sh('#keysBat', mode === 'bat' && !sv.tutorial.bat); sh('#keysPit', (mode === 'pitch' || mode === 'gauge') && !sv.tutorial.pitch);
    $('#btnThrow').textContent = mode === 'gauge' ? 'いま' : '投げる';
    const bu = $('#btnBunt'); bu.classList.toggle('on', !!BB.G.bunt); bu.innerHTML = document.body.classList.contains('touch') ? 'バント' : '<kbd style="font-family:var(--led);font-weight:400;font-size:12px;border:1px solid currentColor;border-radius:3px;padding:0 5px">B</kbd>バント';
    const st = $('#btnStrong'); st.classList.toggle('on', !!BB.G.strong); if (!document.body.classList.contains('touch')) st.innerHTML = '<kbd style="font-family:var(--led);font-weight:400;font-size:12px;border:1px solid currentColor;border-radius:3px;padding:0 5px">Shift</kbd>強振'; else st.textContent = '強振';
    $('#btnFF').classList.toggle('on', BB.G.speed > 1);
  };
})();
