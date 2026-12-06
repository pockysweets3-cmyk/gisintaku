'use strict';
// ===== match: 試合の状態(カウント・塁・得点・回) =====
(function () {
  const { clamp } = BB.u; const C = BB.C;
  class Match {
    constructor(away, home, opts) {
      this.teams = [away, home]; this.innings = (opts && opts.innings) || 3;
      this.inning = 1; this.half = 0; this.outs = 0; this.balls = 0; this.strikes = 0;
      this.bases = [null, null, null]; this.score = [0, 0]; this.line = [[0], []]; this.hits = [0, 0];
      this.batIdx = [0, 0]; this.pitchCount = [0, 0]; this.over = false; this.draw = false; this.sayonara = false;
      this.prevKmh = 0; this.st = {}; this.firstPitch = true;
    }
    get bat() { return this.teams[this.half]; }
    get fld() { return this.teams[1 - this.half]; }
    get batterItem() { const t = this.bat; return t.lineup[this.batIdx[this.half] % t.lineup.length]; }
    get batter() { return this.batterItem.p; }
    get pitcher() { return this.fld.pitcher; }
    get order() { return this.batIdx[this.half] % this.bat.lineup.length + 1; }
    S(p) { return this.st[p.id] || (this.st[p.id] = { ab: 0, h: 0, hr: 0, rbi: 0, bb: 0, k: 0, pk: 0, ph: 0, pr: 0 }); }
    tired() { const p = this.pitcher, n = this.pitchCount[1 - this.half]; const cap = 26 + p.stamina * 0.95; return clamp((n / cap - 0.65) / 0.5, 0, 1); }
    staminaLeft() { const p = this.pitcher, n = this.pitchCount[1 - this.half]; return clamp(1 - n / ((26 + p.stamina * 0.95) * 1.15), 0, 1); }
    risp() { return !!(this.bases[1] || this.bases[2]); }
    batMods() {
      const b = this.batter, p = this.pitcher, o = { meetMul: 1, powMul: 1 };
      if (b.trait === 'chance' && this.risp()) o.meetMul *= 1.16;
      if (b.trait === 'nebari' && this.strikes === 2) o.meetMul *= 1.16;
      if (b.trait === 'first' && this.balls === 0 && this.strikes === 0) o.powMul *= 1.1;
      if (b.trait === 'gyakkyo' && this.score[this.half] < this.score[1 - this.half]) o.powMul *= 1.1;
      if (p.trait === 'heavy') o.powMul *= 0.94;
      return o;
    }
    pitMods() {
      const p = this.pitcher, o = { tired: this.tired(), ctrlMul: 1, breakMul: 1, veloBonus: 0 };
      if (p.trait === 'pinch' && this.risp()) o.ctrlMul *= 0.78;
      if (p.trait === 'kkk' && this.strikes === 2) o.breakMul *= 1.15;
      if (p.trait === 'late' && this.inning > this.innings / 2) o.veloBonus += 3;
      return o;
    }
    defense() {
      const t = this.fld, d = {}; const cat = C.SLOT_CAT;
      for (const it of t.lineup) { if (it.slot === 'DH') continue; const ok = it.p.pos === cat[it.slot]; d[it.slot] = { id: it.p.id, name: it.p.name, field: it.p.field * (ok ? 1 : 0.78), arm: it.p.arm, speed: it.p.speed }; }
      const p = t.pitcher; d.P = { id: p.id, name: p.name, field: p.field, arm: p.arm, speed: p.speed };
      return d;
    }
    playCtx() { return { defense: this.defense(), bases: this.bases, batter: this.batter, outs: this.outs }; }
    countPitch(pitch) { this.pitchCount[1 - this.half]++; this._prev = this.prevKmh; this.prevKmh = pitch.kmh; }
    // --- 結果の反映。起きた出来事の配列を返す ---
    addRuns(n, ev) {
      if (!n) return; this.score[this.half] += n; const L = this.line[this.half]; L[this.inning - 1] = (L[this.inning - 1] || 0) + n;
      this.S(this.pitcher).pr += n; ev.push({ t: 'runs', n });
      if (this.half === 1 && this.inning >= this.innings && this.score[1] > this.score[0]) { this.over = true; this.sayonara = true; ev.push({ t: 'gameover' }); }
    }
    nextBatter(ev) { this.batIdx[this.half]++; this.balls = 0; this.strikes = 0; this.prevKmh = 0; ev.push({ t: 'next' }); }
    addOuts(n, ev) {
      this.outs += n; if (this.outs < 3) return false;
      ev.push({ t: 'change' }); this.endHalf(ev); return true;
    }
    endHalf(ev) {
      const L = this.line[this.half]; if (L[this.inning - 1] == null) L[this.inning - 1] = 0;
      this.outs = 0; this.balls = 0; this.strikes = 0; this.bases = [null, null, null]; this.prevKmh = 0;
      if (this.over) return;
      if (this.half === 0) {
        if (this.inning >= this.innings && this.score[1] > this.score[0]) { this.over = true; ev.push({ t: 'gameover' }); return; }
        this.half = 1;
      } else {
        if (this.inning >= this.innings && this.score[0] !== this.score[1]) { this.over = true; ev.push({ t: 'gameover' }); return; }
        if (this.inning >= this.innings + 2) { this.over = true; this.draw = true; ev.push({ t: 'gameover' }); return; }
        this.half = 0; this.inning++;
      }
    }
    strike(kind) { // 'look' | 'swing'
      const ev = []; this.strikes++;
      if (this.strikes >= 3) {
        this.S(this.batter).ab++; this.S(this.batter).k++; this.S(this.pitcher).pk++;
        ev.push({ t: 'strikeout', kind }); const b = this.half; this.batIdx[b]++; this.balls = 0; this.strikes = 0; this.prevKmh = 0;
        if (!this.addOuts(1, ev)) ev.push({ t: 'next' });
      }
      return ev;
    }
    ball() {
      const ev = []; this.balls++;
      if (this.balls >= 4) {
        this.S(this.batter).bb++; ev.push({ t: 'walk' });
        const b = this.batter; let runs = 0;
        if (this.bases[0]) { if (this.bases[1]) { if (this.bases[2]) { runs = 1; this.S(b).rbi++; } this.bases[2] = this.bases[1]; } this.bases[1] = this.bases[0]; }
        this.bases[0] = b; this.batIdx[this.half]++; this.balls = 0; this.strikes = 0; this.prevKmh = 0;
        this.addRuns(runs, ev); ev.push({ t: 'next' });
      }
      return ev;
    }
    foul() { if (this.strikes < 2) this.strikes++; return []; }
    play(res) {
      const ev = []; const b = this.batter, s = this.S(b), ps = this.S(this.pitcher);
      if (res.type === 'foul') return this.foul();
      if (!(res.sacFly || res.sacBunt)) s.ab++;
      if (res.type === 'hit' || res.type === 'hr') { if (res.hit > 0) { s.h++; ps.ph++; this.hits[this.half]++; } if (res.type === 'hr') s.hr++; }
      if (res.type !== 'error' && res.type !== 'dp') s.rbi += res.runs;
      const half = this.half;
      this.batIdx[half]++; this.balls = 0; this.strikes = 0; this.prevKmh = 0;
      const outsBefore = this.outs;
      if (outsBefore + res.outs >= 3) {
        // 3アウト目より前に入った得点だけ数える(sim が計算済み)
        this.addRuns(res.runs, ev); if (!this.over) this.addOuts(res.outs, ev);
      } else {
        this.bases = res.bases.slice(); this.addRuns(res.runs, ev); this.outs += res.outs;
        if (!this.over) ev.push({ t: 'next' });
      }
      return ev;
    }
    countText() { return this.balls + '-' + this.strikes; }
  }
  BB.Match = Match;

  // CPU 同士で1球進める(調整とテスト用)
  BB.autoPitch = function (m) {
    const pit = m.pitcher, bat = m.batter; const ctx = { balls: m.balls, strikes: m.strikes, prevKmh: m.prevKmh, str: m.bat.str || 50 };
    const ch = BB.cpuPitch(pit, ctx); const mods = m.pitMods(); mods.over = ch.over;
    const pitch = BB.makePitch(pit, ch.type, ch.aim, ch.power, mods);
    const sw = BB.cpuSwing(bat, pitch, ctx); m.countPitch(pitch);
    if (!sw.swing) return { pitch, ev: pitch.inZone ? m.strike('look') : m.ball(), kind: pitch.inZone ? 'look' : 'ball' };
    const con = BB.swingResult(bat, pitch, sw, m.batMods());
    if (con.kind === 'miss') return { pitch, ev: m.strike('swing'), kind: 'swing' };
    const res = BB.resolvePlay(con, m.playCtx());
    return { pitch, con, res, ev: m.play(res), kind: res.type };
  };
})();
