// Wild Rally — 技と球種の説明 (opened from the menu and the pause card).
// Two tabs: shots (what each input does) and characters (each athlete's ぶっとび必殺技, full-charge ball, trait, numbers).
import { CHARACTERS } from './characters.js';
import { WILD } from './wild.js';
import { MOVES } from './hissatsu.js';

const $ = (id) => document.getElementById(id);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const ms = (sym, col) => `<svg class="ms" style="color:${col}"><use href="#${sym}"/></svg>`;
const kbd = (k) => `<kbd>${k}</kbd>`;
const plus = '<b>+</b>';
const touch = () => matchMedia('(pointer:coarse)').matches;

// shots: [colour, name, PC input, touch input, what it does]
const SHOT_ROWS = [
  ['var(--top)', 'トップ', ms('i-ml', 'var(--top)'), 'トップ', '回転で沈んで、よくはねる。いちばん安定する基本の球'],
  ['var(--flat)', 'フラット', ms('i-mr', 'var(--flat)'), 'フラット', 'いちばん速い、まっすぐな球。少しぶれやすい'],
  ['var(--slice)', 'スライス', kbd('Shift'), 'スライス', '遅く低くすべる。はねたあと伸びない'],
  ['var(--lob)', 'ロブ', ms('i-mw', 'var(--lob)'), 'ロブ', '高い山なりで、前に出た相手の頭を越える'],
  ['#46e0c2', 'ドロップ', kbd('Shift') + plus + ms('i-mw', '#46e0c2'), 'スライス→トップ', 'ネット際にぽとりと落とす。後ろにいる相手に効く'],
  ['var(--slice)', 'カーブ', kbd('Shift') + plus + ms('i-mlr', 'var(--slice)'), 'ずらして狙う', 'スライスを左か右へ大きく曲げる'],
  ['var(--top)', 'パワー', ms('i-ml', 'var(--top)') + '<b>×2</b>', '同じボタン×2', '速く強い球になるが、狙いが少しずれる'],
  ['var(--ball)', 'チャージ', '<span class="gch"><i></i></span>', '早めに押す', '球が来る前に早く押すほど強くなる。満タンでキャラの特殊球'],
  ['#ffd23f', 'スター', '★' + plus + ms('i-mr', '#ffd23f'), '★+フラット', '自分のコートの★の上で高い球を打つと、スマッシュになる'],
  ['var(--chalk)', 'ダイブ', '', '', '届かない球には自動で飛びつく。返す球は弱い'],
  ['var(--gold)', '必殺技', kbd('Space'), '必殺', 'ゲージ1本で、キャラごとのぶっとんだ技'],
];

// what each ぶっとび必殺技 does (one or two short sentences)
const WILD_TEXT = {
  mike: '分身が2体出て、近くに来た球を勝手に打ち返す。7秒',
  pyon: '球が空まで上がり、狙った所へ隕石のように落ちる。落ちる所に印が出る',
  goro: '相手全員を転ばせて、しばらく動けなくする',
  penta: '相手のコートを凍らせる。相手は止まれずにすべる。8秒',
  kon: '偽の球を4つ一緒に飛ばす。偽物は地面に落ちると消える',
  kame: '相手の動きを遅くする。6秒',
  kero: '遠くの球を舌で捕まえ、ショットのボタンで弾丸のように吐き返す',
  pao: '大きくなって、届く範囲と球の強さが上がる。飛びつきはしない。9秒',
  hacchi: '球を3つ同時に打つ。相手が1つでも拾えなければ得点',
  pokke: '近くの球を袋にしまい、運んでからショットのボタンで飛び出して打つ',
};
// full-charge ball, by the flight it uses
const SP_TEXT = {
  late: 'ネットを越えてから急に曲がり、偽の球が2つ見える',
  hop: 'はねると高く上がり、相手の体の方へ曲がる',
  heavy: '重い球。打ち返した相手が後ろへよろける',
  skid: 'はねると低く速くすべる',
  wobble: '左右にゆれながら飛び、途中で消える',
  stop: 'はねるとネットの方へ戻る',
};
const WHEN = { instant: 'すぐ発動', shot: '次に打つ球', catch: '近づいた球をつかむ' };

let ctx = null, tab = 'shot', cur = 'mike', back = null;
export function initGuide(c) {
  ctx = c; // { charDot, current: () => id, bar }
  $('gdClose').onclick = closeGuide;
  for (const b of document.querySelectorAll('#guide [data-tab]')) b.onclick = () => { tab = b.dataset.tab; ctx.snd && ctx.snd.ui('hover'); render(); };
  $('guide').addEventListener('pointerdown', (e) => { if (e.target.id === 'guide') closeGuide(); });
}
export const guideOpen = () => !$('guide').classList.contains('hidden');
export function openGuide(from) {
  back = from || null; cur = ctx.current() || cur;
  $('guide').classList.remove('hidden');
  render();
  setTimeout(() => (document.querySelector('#guide [data-tab].on') || $('gdClose')).focus(), 30);
}
export function closeGuide() {
  $('guide').classList.add('hidden');
  if (back) setTimeout(() => back.focus(), 30);
}
// keys while open: Esc closes, ←→ switch the tab (or the character on the character tab), ↑↓ the character rows
export function guideKey(e) {
  if (e.code === 'Escape') { e.preventDefault(); closeGuide(); return; }
  const ids = Object.keys(CHARACTERS);
  if (tab === 'char' && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code) && !(document.activeElement && document.activeElement.dataset.tab)) {
    e.preventDefault();
    const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -5, ArrowDown: 5 }[e.code];
    cur = ids[(ids.indexOf(cur) + d + ids.length) % ids.length]; render(); document.querySelector(`#gdBody .gc[data-id="${cur}"]`).focus();
  } else if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') { e.preventDefault(); tab = tab === 'shot' ? 'char' : 'shot'; render(); document.querySelector('#guide [data-tab].on').focus(); }
}

function render() {
  for (const b of document.querySelectorAll('#guide [data-tab]')) { const on = b.dataset.tab === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); }
  $('gdBody').innerHTML = tab === 'shot' ? shots() : chars();
  if (tab === 'char') for (const b of document.querySelectorAll('#gdBody .gc')) b.onclick = () => { cur = b.dataset.id; ctx.snd && ctx.snd.ui('hover'); render(); document.querySelector(`#gdBody .gc[data-id="${cur}"]`).focus(); };
}
function shots() {
  const t = touch();
  return `<div class="gshots">${SHOT_ROWS.map(([col, name, pc, tc, txt]) => `
    <div class="gs"><span class="gin">${t ? (tc && tc !== name ? `<span class="tb">${tc}</span>` : '') : pc}</span><b style="color:${col}">${name}</b><span class="gt">${txt}</span></div>`).join('')}</div>`;
}
function chars() {
  const c = CHARACTERS[cur], w = WILD[cur], mv = MOVES[c.sp.id] || {}, base = mv.base || c.sp.id;
  const bar = (v, lo, hi) => `<i style="width:${Math.min(1, Math.max(0.08, (v - lo) / (hi - lo))) * 100}%"></i>`;
  return `<div class="gchars" role="listbox" aria-label="キャラ">${Object.keys(CHARACTERS).map((id) => `
      <button class="gc${id === cur ? ' on' : ''}" data-id="${id}" role="option" aria-selected="${id === cur}">${ctx.charDot(CHARACTERS[id], 30)}<span>${CHARACTERS[id].name}</span></button>`).join('')}</div>
    <div class="gdet">
      <div class="gh"><h3>${c.name}</h3><span>${c.animal}・${c.type}</span><span>${c.hand < 0 ? '左打ち' : '右打ち'}</span></div>
      <div class="gm" style="--mc:${hex(w.color)}">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6z"/></svg>
        <div><b>${w.name}</b><em>${WHEN[w.kind]}</em><p>${WILD_TEXT[cur]}</p></div>
      </div>
      <div class="gm" style="--mc:${hex(mv.color || 0xd9f23c)}">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="m12 2 3 7h7l-5.5 4.5 2 7.5-6.5-4.5L5.5 21l2-7.5L2 9h7z"/></svg>
        <div><b>${c.sp.name}</b><em>チャージ満タン</em><p>${SP_TEXT[base] || ''}</p></div>
      </div>
      <div class="gm" style="--mc:var(--chalk)">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><circle cx="12" cy="12" r="5"/></svg>
        <div><p class="tr">${c.traitName || ''}</p></div>
      </div>
      <div class="bars gbars"><span>速</span>${bar(c.speed, 4.6, 8.8)}<span>力</span>${bar(c.power, 0.75, 1.6)}<span>技</span>${bar(c.control, 0.8, 1.6)}<span>回</span>${bar(c.spin, 0.75, 1.85)}<span>届</span>${bar(c.reach, 0.85, 1.4)}</div>
    </div>`;
}
