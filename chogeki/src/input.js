// Action-based input (awesome-gamedev-agent-skills / input-systems):
// gameplay reads named actions; bindings per device are data; the last-used device drives on-screen prompts.
// Action ids: A=pass/press  B=lofted pass  Y=through pass  X=shoot/tackle  RT=dash  LB=switch  T1..T3=techniques
export const BINDINGS = {
  // Keyboard holds only what the mouse cannot do (left hand): pass / shoot / switch live on the mouse.
  keyboard: {
    B: ['KeyQ'], Y: ['KeyE'], RT: ['ShiftLeft', 'ShiftRight'],
    T1: ['Digit1', 'Numpad1'], T2: ['Digit2', 'Numpad2'], T3: ['Digit3', 'Numpad3'],
  },
  mouse: { A: 0, X: 2, LB: 1 },
  // Standard gamepad mapping. Techniques: hold LT and press X / A / B (eFootball-style modifier).
  pad: { A: 0, B: 1, X: 2, Y: 3, LB: 4, RT: 7 },
  padTech: { mod: 6, T1: 2, T2: 0, T3: 1 },
};
export const ACTIONS = ['A', 'B', 'Y', 'X', 'RT', 'LB', 'T1', 'T2', 'T3'];

const radial = (x, y, dead) => {
  const m = Math.hypot(x, y); if (m <= dead) return [0, 0];
  const s = Math.min(1, (m - dead) / (1 - dead)); return [x / m * s, y / m * s];
};

export function createInput(gl, touch) {
  const keys = {}, pressed = {};
  const mouse = { x: 0, y: 0, b: [false, false, false], tap: [false, false, false], moved: -99, wheel: 0 };
  let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm';
  let prevH = {}, padStartPrev = false;
  const listeners = new Set();
  const setDevice = d => { if (d !== device) { device = d; listeners.forEach(f => f(d)); } };

  addEventListener('keydown', e => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;   // typing a room code
    if (!keys[e.code]) pressed[e.code] = true; keys[e.code] = true; setDevice('kbm');
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  gl.addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch') { setDevice('touch'); touch.st.once.any = true; return; }
    gl.focus(); setDevice('kbm');
    if (e.button < 3) { mouse.b[e.button] = true; mouse.tap[e.button] = true; }
    mouse.moved = performance.now(); e.preventDefault();
  });
  addEventListener('pointerup', e => { if (e.button < 3) mouse.b[e.button] = false; });
  gl.addEventListener('pointermove', e => {
    if (e.pointerType === 'touch') return;
    mouse.x = e.clientX; mouse.y = e.clientY; mouse.moved = performance.now();
    if (e.buttons === 0) mouse.b = [false, false, false];
  });
  gl.addEventListener('contextmenu', e => e.preventDefault());
  gl.addEventListener('wheel', e => { mouse.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  addEventListener('touchstart', () => setDevice('touch'), { passive: true });
  const clearHeld = () => { mouse.b = [false, false, false]; for (const k in keys) keys[k] = false; };
  addEventListener('blur', clearHeld);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearHeld(); });

  function read({ owner, groundAt }) {
    const I = { mx: 0, my: 0, rx: 0, ry: 0, h: {}, p: {}, start: false, mash: false, touchActions: [], shotType: null, aim: null };
    const KB = BINDINGS.keyboard;
    for (const k in KB) I.h[k] = KB[k].some(c => keys[c] || pressed[c]);
    for (const k in BINDINGS.mouse) { const b = BINDINGS.mouse[k]; if (mouse.b[b] || mouse.tap[b]) I.h[k] = true; }
    mouse.tap = [false, false, false];
    if (mouse.wheel) { I.h.LB = true; mouse.wheel = 0; }
    if (keys.KeyA || keys.ArrowLeft) I.mx -= 1; if (keys.KeyD || keys.ArrowRight) I.mx += 1;
    if (keys.KeyW || keys.ArrowUp) I.my -= 1; if (keys.KeyS || keys.ArrowDown) I.my += 1;

    let padStart = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp) continue;
      const b = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
      const [ax, ay] = radial(gp.axes[0] || 0, gp.axes[1] || 0, 0.2);
      if (ax || ay) { I.mx += ax; I.my += ay; setDevice('pad'); }
      const [rx, ry] = radial(gp.axes[2] || 0, gp.axes[3] || 0, 0.3); I.rx += rx; I.ry += ry;
      if (gp.buttons.some(x => x.pressed)) setDevice('pad');
      const mod = b(BINDINGS.padTech.mod);
      for (const k in BINDINGS.pad) if (b(BINDINGS.pad[k]) && !(mod && ['A', 'B', 'X'].includes(k))) I.h[k] = true;
      if (mod) for (const k of ['T1', 'T2', 'T3']) if (b(BINDINGS.padTech[k])) I.h[k] = true;
      if (b(14)) I.mx -= 1; if (b(15)) I.mx += 1; if (b(12)) I.my -= 1; if (b(13)) I.my += 1;
      if (b(9)) padStart = true;
      I.padMod = mod;
    }

    const T = touch.consume();
    if (touch.st.enabled) {
      I.mx += T.mx; I.my += T.my;
      if (T.h.pass || T.once.pass) I.h.A = true;
      if (T.h.shoot || T.once.shoot) I.h.X = true;
      if (T.h.dash || T.once.dash) I.h.RT = true;
      if (owner && (T.h.thru || T.once.thru)) I.h.Y = true;
      if (!owner && T.once.thru) I.h.LB = true;
      if (T.once.t1) I.h.T1 = true; if (T.once.t2) I.h.T2 = true; if (T.once.t3) I.h.T3 = true;
      I.touchActions = T.actions;
      I.shotType = T.shotType;
      if (T.once.any) I.touchTap = true;
    }
    const l = Math.hypot(I.mx, I.my); if (l > 1) { I.mx /= l; I.my /= l; }
    for (const k of ACTIONS) I.p[k] = !!I.h[k] && !prevH[k];
    prevH = { ...I.h };
    I.start = !!(pressed.Enter || pressed.Space || I.p.A || (padStart && !padStartPrev)); padStartPrev = padStart;
    I.mash = !!(I.p.A || I.p.X || I.p.B || I.p.Y || I.p.T1 || I.p.T2 || I.p.T3 || I.touchTap || pressed.Space);
    for (const k in pressed) delete pressed[k];
    if (device === 'kbm' && performance.now() - mouse.moved < 6000) {
      const g = groundAt(mouse.x, mouse.y); if (g) I.aim = g;
    }
    I.device = device;
    return I;
  }
  return { read, get device() { return device; }, onDevice: f => listeners.add(f), mouseAim: () => device === 'kbm' && performance.now() - mouse.moved < 6000 };
}
