// Touch controls modeled on the eFootball mobile "virtual pad":
// floating stick on the left, pass / through / shoot / dash on the right,
// flicks on a button change the kick type (up/down = lofted, shoot up = chip, shoot down = controlled).
export function createTouch(root) {
  const st = {
    enabled: false,
    mx: 0, my: 0,
    held: { pass: false, thru: false, shoot: false, dash: false },
    once: { pass: false, thru: false, shoot: false, dash: false, t1: false, t2: false, t3: false, any: false },
    actions: [],          // {type:'pass'|'thru', loft:bool} queued on release while attacking
    shotType: null,       // 'chip' | 'finesse' | 'normal' set on shoot release
  };
  const FLICK = 28;
  const html = `
    <div id="stickZone"><div id="stickBase"><div id="stickKnob"></div></div></div>
    <div id="pad">
      <button class="tb tech" data-b="t1"><i></i><span></span></button>
      <button class="tb tech" data-b="t2"><i></i><span></span></button>
      <button class="tb tech" data-b="t3"><i></i><span></span></button>
      <button class="tb big" data-b="thru"><span>スルー</span></button>
      <button class="tb big" data-b="dash"><span>ダッシュ</span></button>
      <button class="tb big main" data-b="pass"><span>パス</span></button>
      <button class="tb big main shoot" data-b="shoot"><span>シュート</span></button>
    </div>
    <div id="rotate" aria-hidden="true"><svg viewBox="0 0 64 64" width="72" height="72"><rect x="22" y="8" width="20" height="36" rx="4" fill="none" stroke="#fff" stroke-width="3"/><path d="M14 46a22 22 0 0 0 30 8" fill="none" stroke="#9cc4ff" stroke-width="3"/><path d="M44 48l2 7-7 1" fill="none" stroke="#9cc4ff" stroke-width="3"/></svg></div>`;
  root.innerHTML = html;
  const zone = root.querySelector('#stickZone'), base = root.querySelector('#stickBase'), knob = root.querySelector('#stickKnob');
  const btns = {};
  root.querySelectorAll('.tb').forEach(b => { btns[b.dataset.b] = b; });

  function enable() {
    if (st.enabled) return;
    st.enabled = true; document.body.classList.add('touch');
  }
  if (matchMedia('(pointer: coarse)').matches) enable();
  addEventListener('touchstart', enable, { passive: true, once: true });

  // ---- stick ----
  let stickId = null, sx = 0, sy = 0;
  const R = 56;
  zone.addEventListener('pointerdown', e => {
    e.preventDefault(); st.once.any = true;
    if (stickId !== null) return;
    stickId = e.pointerId; zone.setPointerCapture(e.pointerId);
    sx = e.clientX; sy = e.clientY;
    base.style.left = `${sx}px`; base.style.top = `${sy}px`; base.classList.add('on');
    knob.style.transform = 'translate(-50%,-50%)';
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - sx, dy = e.clientY - sy; const l = Math.hypot(dx, dy);
    if (l > R) { // drag the base along so the stick never "runs out"
      sx += dx / l * (l - R); sy += dy / l * (l - R);
      base.style.left = `${sx}px`; base.style.top = `${sy}px`;
      dx = e.clientX - sx; dy = e.clientY - sy;
    }
    const m = Math.min(1, Math.hypot(dx, dy) / R), a = Math.atan2(dy, dx);
    const dz = m < 0.18 ? 0 : (m - 0.18) / 0.82;
    st.mx = Math.cos(a) * dz; st.my = Math.sin(a) * dz;
    knob.style.transform = `translate(calc(-50% + ${Math.cos(a) * m * R}px), calc(-50% + ${Math.sin(a) * m * R}px))`;
  });
  const endStick = e => {
    if (e.pointerId !== stickId) return;
    stickId = null; st.mx = st.my = 0; base.classList.remove('on');
  };
  zone.addEventListener('pointerup', endStick);
  zone.addEventListener('pointercancel', endStick);

  // ---- buttons ----
  const downAt = {};
  for (const k in btns) {
    const b = btns[k];
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); b.setPointerCapture(e.pointerId);
      downAt[k] = { x: e.clientX, y: e.clientY };
      st.once.any = true; st.once[k] = true;
      if (k in st.held) st.held[k] = true;
      b.classList.add('down');
    });
    const up = e => {
      if (!downAt[k]) return;
      const dx = e.clientX - downAt[k].x, dy = e.clientY - downAt[k].y; downAt[k] = null;
      if (k in st.held) st.held[k] = false;
      b.classList.remove('down');
      if (e.type === 'pointercancel') return;
      const vert = Math.abs(dy) > FLICK && Math.abs(dy) > Math.abs(dx);
      if (k === 'pass') st.actions.push({ type: 'pass', loft: vert });
      if (k === 'thru') st.actions.push({ type: 'thru', loft: vert });
      if (k === 'shoot') st.shotType = vert ? (dy < 0 ? 'chip' : 'finesse') : 'normal';
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }

  // per-frame label / tech chip update from the game
  let lastMode = '';
  function setView(v) {
    if (!st.enabled) return;
    const mode = v.attack ? 'atk' : 'def';
    if (mode !== lastMode) {
      lastMode = mode;
      btns.pass.querySelector('span').textContent = v.attack ? 'パス' : 'プレス';
      btns.thru.querySelector('span').textContent = v.attack ? 'スルー' : '切替';
      btns.shoot.querySelector('span').textContent = v.attack ? 'シュート' : 'タックル';
    }
    ['t1', 't2', 't3'].forEach((k, i) => {
      const t = v.techs[i], b = btns[k];
      if (!t) { b.hidden = true; return; }
      b.hidden = false;
      const s = b.querySelector('span'); if (s.textContent !== t.name) s.textContent = t.name;
      b.style.setProperty('--c', t.col);
      b.classList.toggle('ready', t.ok);
      b.classList.toggle('dim', !t.ok && !t.fits);
    });
    root.classList.toggle('hidden', !v.visible);
    root.classList.toggle('def', !v.attack);
    root.classList.toggle('cine', !!v.cine);
  }

  function consume() {
    const out = {
      mx: st.mx, my: st.my,
      h: { ...st.held }, once: { ...st.once },
      actions: st.actions.splice(0), shotType: st.shotType,
    };
    for (const k in st.once) st.once[k] = false;
    st.shotType = null;
    return out;
  }
  return { st, consume, setView };
}
