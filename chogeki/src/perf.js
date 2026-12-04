// Keeps the frame rate high: watches how long frames take and steps quality down only when the
// game can't keep up with the screen, then tries one step back up after a calm spell.
// Steps go from best to cheapest; each is { tier (see world.setQuality), res (share of the normal resolution) }.
const STEPS = [
  { tier: 0, res: 1 }, { tier: 1, res: 1 }, { tier: 1, res: 0.85 }, { tier: 2, res: 0.85 },
  { tier: 2, res: 0.72 }, { tier: 3, res: 0.62 }, { tier: 3, res: 0.5 },
];
const KEY = 'chogeki-quality-v1';

export function createGovernor(world) {
  const q = new URLSearchParams(location.search).get('q');
  const fixed = q != null && q !== '' && STEPS[+q] ? +q : null;   // ?q=0..6 pins a step (testing)
  let saved = 0; try { saved = +(localStorage.getItem(KEY) || 0) || 0; } catch (e) { /* storage blocked */ }
  let i = fixed ?? Math.max(0, Math.min(STEPS.length - 1, saved - 1));   // start one step better than last time
  const apply = () => { const s = STEPS[i]; world.setQuality(s.tier, s.res); try { localStorage.setItem(KEY, String(i)); } catch (e) { /* storage blocked */ } };
  apply();

  let refresh = 60, t = 0, sinceChange = 0, slow = 0, calm = 0, lastUp = -1, warm = 2;
  const ban = new Map();   // step -> time until which we don't go back to it
  let buf = [];
  function tick(dt, hidden) {
    if (hidden || dt <= 0) { buf = []; return; }
    t += dt; sinceChange += dt;
    if (warm > 0) { warm -= dt; return; }
    if (dt > 0.25) return;            // a tab switch or a one-off hitch says nothing about steady speed
    buf.push(dt);
    if (buf.reduce((a, b) => a + b, 0) < 0.5) return;
    const med = buf.sort((a, b) => a - b)[buf.length >> 1]; buf = [];
    const fps = 1 / med;
    refresh = Math.min(240, Math.max(refresh * 0.995, fps));   // the screen's rate shows up as the best we ever reach
    const target = Math.min(refresh, 144) * 0.9;
    if (fixed != null) return;
    if (fps < target) { slow++; calm = 0; } else { slow = 0; if (fps >= Math.min(refresh, 144) * 0.95) calm++; else calm = 0; }
    if (slow >= 2 && i < STEPS.length - 1 && sinceChange > 0.9) {
      if (lastUp >= 0 && t - lastUp < 4) ban.set(i, t + 45);   // we just came up to this step and it was too much
      i++; apply(); sinceChange = 0; slow = 0; calm = 0; return;
    }
    if (calm >= 8 && i > 0 && !((ban.get(i - 1) || 0) > t)) { i--; apply(); sinceChange = 0; calm = 0; lastUp = t; }
  }
  return { tick, get step() { return i; }, get refresh() { return refresh; }, steps: STEPS.length };
}
