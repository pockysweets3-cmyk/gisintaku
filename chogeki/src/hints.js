// On-screen control prompts. Contextual (attack / defence / clash / title) and drawn for the
// last-used device (keyboard+mouse, gamepad, touch). Glyph + one verb per row; nothing else.
const MOUSE = b => `<i class="g mouse m${b}"></i>`;
const KEY = k => `<i class="g key">${k}</i>`;
const PAD = b => `<i class="g pad p${b}">${b}</i>`;
const WIDE = t => `<i class="g pad wide">${t}</i>`;

const G = {
  kbm: {
    A: MOUSE('L'), B: KEY('Q'), Y: KEY('E'), X: MOUSE('R'), RT: KEY('Shift'), LB: MOUSE('M'),
    T: KEY('1') + KEY('2') + KEY('3'), move: KEY('W') + KEY('A') + KEY('S') + KEY('D'), aim: MOUSE(''), mash: MOUSE('L') + KEY('Space'), start: KEY('Space'),
  },
  pad: {
    A: PAD('A'), B: PAD('B'), Y: PAD('Y'), X: PAD('X'), RT: WIDE('RT'), LB: WIDE('LB'),
    T: WIDE('LT') + '+' + PAD('X') + PAD('A') + PAD('B'), move: WIDE('L'), mash: PAD('A') + PAD('X'), start: WIDE('START'),
  },
};
const ROWS = {
  attack: [['A', 'パス', 'hold'], ['B', '浮き球', 'hold'], ['Y', 'スルー', 'hold'], ['X', 'シュート', 'hold'], ['RT', 'ダッシュ'], ['T', '技']],
  setpiece: [['A', 'パス', 'hold'], ['B', '浮き球', 'hold'], ['X', 'シュート', 'hold']],
  defence: [['A', 'プレス', 'hold'], ['X', 'タックル'], ['LB', '切替'], ['RT', 'ダッシュ'], ['T', '技']],
  clash: [['mash', '連打']],
};

export function createHints(el) {
  let key = '';
  function set(device, ctx) {
    const k = device + '|' + ctx;
    if (k === key) return; key = k;
    el.dataset.ctx = ctx; el.dataset.device = device;
    if (device === 'touch' || !ROWS[ctx] && ctx !== 'title') { el.innerHTML = ''; return; }
    const g = G[device] || G.kbm;
    const row = ([a, verb, hold]) => `<div class="hr">${g[a] || ''}<span>${verb}${hold ? '<b class="hold"></b>' : ''}</span></div>`;
    if (ctx === 'title') {
      el.innerHTML = `<div class="hcol"><div class="hh atk"></div>${ROWS.attack.map(row).join('')}</div>`
        + `<div class="hcol"><div class="hh def"></div>${ROWS.defence.map(row).join('')}</div>`
        + `<div class="hcol move">${row(['move', '移動'])}${device === 'kbm' ? row(['aim', '狙う']) : ''}</div>`;
    } else el.innerHTML = ROWS[ctx].map(row).join('');
  }
  return { set };
}
