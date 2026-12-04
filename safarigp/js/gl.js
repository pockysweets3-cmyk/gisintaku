'use strict';
/* 描画の土台: ベクトル・行列・形づくり・WebGL。外部ライブラリなし。 */

const V3 = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  mad: (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};

const M4 = {
  ident: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) { // a*b (bを先に適用)
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  },
  mulN(...ms) { let o = ms[0]; for (let i = 1; i < ms.length; i++) o = M4.mul(o, ms[i]); return o; },
  trans: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1],
  scale: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
  rotX(a) { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; },
  rotY(a) { const c = Math.cos(a), s = Math.sin(a); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; },
  rotZ(a) { const c = Math.cos(a), s = Math.sin(a); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; },
  basis: (X, Y, Z, P) => [X[0], X[1], X[2], 0, Y[0], Y[1], Y[2], 0, Z[0], Z[1], Z[2], 0, P[0], P[1], P[2], 1],
  point: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]],
  dir: (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]],
  persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), d = 1 / (n - f);
    return [t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) * d, -1, 0, 0, 2 * f * n * d, 0];
  },
  lookAt(eye, at, up) {
    const z = V3.norm(V3.sub(eye, at)), x = V3.norm(V3.cross(up, z)), y = V3.cross(z, x);
    return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V3.dot(x, eye), -V3.dot(y, eye), -V3.dot(z, eye), 1];
  },
};

const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };

/* 種つき乱数 */
function RNG(seed) {
  let a = seed >>> 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.int = (lo, hi) => Math.floor(f.range(lo, hi + 1));
  f.pick = (arr) => arr[Math.floor(f() * arr.length)];
  return f;
}

/* 形づくり: 三角形を積む。1頂点 = 位置3 + 法線3 + 色3 + 材質1。smooth=true で球と円柱をなめらかな法線にする */
class Geo {
  constructor() { this.d = []; this.mat = 0; this.smooth = false; }
  tri(a, b, c, col, inside) {
    let n = V3.cross(V3.sub(b, a), V3.sub(c, a));
    if (inside && V3.dot(n, V3.sub(a, inside)) < 0) { const t = b; b = c; c = t; n = V3.scale(n, -1); }
    n = V3.norm(n);
    const d = this.d, m = this.mat;
    for (const p of [a, b, c]) d.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], m);
  }
  triN(a, b, c, na, nb, nc, col) {
    const d = this.d, m = this.mat;
    d.push(a[0], a[1], a[2], na[0], na[1], na[2], col[0], col[1], col[2], m, b[0], b[1], b[2], nb[0], nb[1], nb[2], col[0], col[1], col[2], m, c[0], c[1], c[2], nc[0], nc[1], nc[2], col[0], col[1], col[2], m);
  }
  quad(a, b, c, d, col, inside) { this.tri(a, b, c, col, inside); this.tri(a, c, d, col, inside); }
  quadN(a, b, c, d, na, nb, nc, nd, col) { this.triN(a, b, c, na, nb, nc, col); this.triN(a, c, d, na, nc, nd, col); }
  box(w, h, d, col, m) {
    const x = w / 2, y = h / 2, z = d / 2;
    const P = [[-x, -y, -z], [x, -y, -z], [x, y, -z], [-x, y, -z], [-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]].map((p) => (m ? M4.point(m, p) : p));
    const c = m ? M4.point(m, [0, 0, 0]) : [0, 0, 0];
    for (const f of [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]]) this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], col, c);
    return this;
  }
  /* 緯度経度の球。colは色か、(局所座標)=>色 の関数 */
  sphere(r, col, m, seg = 8, rings = 6) {
    const c = m ? M4.point(m, [0, 0, 0]) : [0, 0, 0], sm = this.smooth;
    const fn = typeof col === 'function' ? col : null;
    const pt = (i, j) => {
      const th = (i / seg) * Math.PI * 2, ph = (j / rings) * Math.PI;
      return [r * Math.sin(ph) * Math.cos(th), r * Math.cos(ph), r * Math.sin(ph) * Math.sin(th)];
    };
    const nrm = (i, j, w) => { // 変形後の接線2本の外積で法線を出す
      const th = (i / seg) * Math.PI * 2, ph = (j / rings) * Math.PI, sp = Math.sin(ph);
      let n;
      if (sp < 1e-4) n = m ? M4.dir(m, [0, Math.cos(ph), 0]) : [0, Math.cos(ph), 0];
      else { let a = [-Math.sin(th), 0, Math.cos(th)], b = [Math.cos(ph) * Math.cos(th), -sp, Math.cos(ph) * Math.sin(th)]; if (m) { a = M4.dir(m, a); b = M4.dir(m, b); } n = V3.cross(a, b); }
      n = V3.norm(n); return V3.dot(n, V3.sub(w, c)) < 0 ? V3.scale(n, -1) : n;
    };
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
      const L = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
      const k = fn ? fn([(L[0][0] + L[2][0]) / 2 / r, (L[0][1] + L[2][1]) / 2 / r, (L[0][2] + L[2][2]) / 2 / r]) : col;
      const W = m ? L.map((p) => M4.point(m, p)) : L;
      if (sm) {
        const N = [nrm(i, j, W[0]), nrm(i + 1, j, W[1]), nrm(i + 1, j + 1, W[2]), nrm(i, j + 1, W[3])];
        if (j > 0) this.triN(W[0], W[1], W[2], N[0], N[1], N[2], k);
        if (j < rings - 1) this.triN(W[0], W[2], W[3], N[0], N[2], N[3], k);
      } else {
        if (j > 0) this.tri(W[0], W[1], W[2], k, c);
        if (j < rings - 1) this.tri(W[0], W[2], W[3], k, c);
      }
    }
    return this;
  }
  /* y=0..h の円柱・円すい台 */
  cyl(r0, r1, h, col, m, seg = 8) {
    const c = m ? M4.point(m, [0, h / 2, 0]) : [0, h / 2, 0], sm = this.smooth;
    const P = (r, y, i) => { const a = (i / seg) * Math.PI * 2; const p = [r * Math.cos(a), y, r * Math.sin(a)]; return m ? M4.point(m, p) : p; };
    const Nn = (i) => { const a = (i / seg) * Math.PI * 2, n = [Math.cos(a), (r0 - r1) / h, Math.sin(a)]; return V3.norm(m ? M4.dir(m, n) : n); };
    const b0 = m ? M4.point(m, [0, 0, 0]) : [0, 0, 0], b1 = m ? M4.point(m, [0, h, 0]) : [0, h, 0];
    for (let i = 0; i < seg; i++) {
      if (sm) this.quadN(P(r0, 0, i), P(r0, 0, i + 1), P(r1, h, i + 1), P(r1, h, i), Nn(i), Nn(i + 1), Nn(i + 1), Nn(i), col);
      else this.quad(P(r0, 0, i), P(r0, 0, i + 1), P(r1, h, i + 1), P(r1, h, i), col, c);
      if (r0 > 0) this.tri(b0, P(r0, 0, i), P(r0, 0, i + 1), col, c);
      if (r1 > 0) this.tri(b1, P(r1, h, i), P(r1, h, i + 1), col, c);
    }
    return this;
  }
  count() { return this.d.length / 10; }
}

/* ---------- WebGL ---------- */
/* 材質番号: 0 キャラ・小物 / 1 土の道 / 2 草・葉 / 3 岩・土 / 4 雲 / 5 ぬれた肌 / 6 うろこ / 7 つや(虹の道・氷) / 8 溶岩の岩 / 9 塗装 / 10 雲海 */
const GLSL_COMMON = `
float hash(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vnoise(p)*0.5+vnoise(p*2.03+7.1)*0.3+vnoise(p*4.1+13.7)*0.2; }
vec3 skyCol(vec3 d, vec3 L){ float y=d.y;
  vec3 c=mix(vec3(0.50,0.68,0.95), vec3(0.06,0.19,0.62), pow(clamp(y,0.0,1.0),0.5));
  c=mix(c, vec3(0.60,0.72,0.90), smoothstep(0.03,-0.2,y));
  float s=max(dot(d,L),0.0); c+=vec3(1.0,0.70,0.40)*(pow(s,6.0)*0.16+pow(s,48.0)*0.45); return c; }
vec3 tone(vec3 c, float e){ c*=e; c=(c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return pow(clamp(c,0.0,1.0), vec3(0.4545)); }
`;
const GFX = {
  gl: null, canvas: null, stats: { draws: 0, tris: 0 }, SH: 2048, depthPass: false,
  init(canvas) {
    // 先に小さな試しの画面でGPUの名前を調べる。GPUを使っていない(ソフトウェア描画)ならふちのなめらか処理を切る
    const nameOf = (g) => { try { const di = g.getExtension('WEBGL_debug_renderer_info'); return di ? String(g.getParameter(di.UNMASKED_RENDERER_WEBGL)) : ''; } catch (e) { return ''; } };
    let probe = null; try { probe = document.createElement('canvas').getContext('webgl', { powerPreference: 'high-performance' }); } catch (e) {}
    this.gpu = probe ? nameOf(probe) : ''; this.soft = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(this.gpu); this.detail = 1;
    if (probe) { const lc = probe.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); }
    const gl = canvas.getContext('webgl', { antialias: !this.soft, alpha: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    this.gl = gl; this.canvas = canvas; this.gpu = nameOf(gl) || this.gpu;
    const hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT); this.highp = hp && hp.precision > 0;
    const PREC = this.highp ? 'precision highp float;' : 'precision mediump float;';
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const prog = (vs, fs, attrs, unis) => {
      const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
      attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}; unis.forEach((n) => (u[n] = gl.getUniformLocation(p, n))); return { p, u };
    };
    this.pm = prog(`
      attribute vec3 aP, aN, aC; attribute float aM; uniform mat4 uVP, uM, uSM;
      varying vec3 vC, vN, vW, vS; varying float vMat;
      void main(){ vec4 w=uM*vec4(aP,1.0); vN=mat3(uM)*aN; vC=aC; vMat=aM; vW=w.xyz;
        vec4 s=uSM*vec4(w.xyz+normalize(vN)*0.14,1.0); vS=s.xyz*0.5+0.5; gl_Position=uVP*w; }`, PREC + GLSL_COMMON + `
      uniform vec3 uL, uCam, uAdd, uTint; uniform float uFogD, uUnlit, uAlpha, uShOn, uExp, uDetail, uShT; uniform sampler2D uSh;
      varying vec3 vC, vN, vW, vS; varying float vMat;
      float unpack(vec4 c){ return dot(c, vec4(1.0/16777216.0, 1.0/65536.0, 1.0/256.0, 1.0)); }
      float shTap(vec2 o){ return step(vS.z-0.0007, unpack(texture2D(uSh, vS.xy+o*uShT))); }
      float shadow(){ if(uShOn<0.5||vS.x<0.005||vS.x>0.995||vS.y<0.005||vS.y>0.995||vS.z>1.0) return 1.0;
        float s=shTap(vec2(0.0))*2.0+shTap(vec2(-1.1,0.0))+shTap(vec2(1.1,0.0))+shTap(vec2(0.0,-1.1))+shTap(vec2(0.0,1.1))
          +(shTap(vec2(-1.0,-1.0))+shTap(vec2(1.0,-1.0))+shTap(vec2(-1.0,1.0))+shTap(vec2(1.0,1.0)))*0.75+(shTap(vec2(-2.1,0.4))+shTap(vec2(2.1,-0.4))+shTap(vec2(0.4,2.1))+shTap(vec2(-0.4,-2.1)))*0.5;
        return s/11.0; }
      void main(){
        vec3 V=normalize(uCam-vW), n=normalize(vN); if(dot(n,V)<0.0) n=-n;
        vec3 base=pow(vC*uTint, vec3(2.2)), alb=base, emis=vec3(0.0); float m=vMat, spec=0.0, gloss=0.3, wrap=0.0, dt=uDetail;
        if(m<0.5){ }
        else if(m<1.5){ float g=fbm(vW*1.3), f=vnoise(vW*8.0); alb*=mix(1.0, 0.72+0.42*g+0.16*f, dt); spec=0.04; }
        else if(m<2.5){ float g=fbm(vW*0.4); alb*=mix(vec3(1.0), mix(vec3(0.62,0.80,0.52), vec3(1.16,1.08,0.80), g)*(0.82+0.36*vnoise(vW*5.0)), dt); }
        else if(m<3.5){ float w=fbm(vW*0.13)*5.0, st=vnoise(vec3(vW.y*0.9+w, 3.0, 7.0)), g=fbm(vW*0.55); alb*=mix(1.0, 0.52+0.5*st+0.3*g, dt); }
        else if(m<4.5){ wrap=1.0; alb=mix(alb, vec3(0.95), 0.5)*mix(1.0, 0.9+0.2*fbm(vW*0.06), dt); }
        else if(m<5.5){ float g=fbm(vW*0.22), sp=smoothstep(0.86,0.9,vnoise(vW*3.2)); alb*=mix(1.0, 0.68+0.5*g, dt); alb=mix(alb, vec3(0.5,0.55,0.55), sp*0.4*dt); spec=0.28; gloss=0.72; }
        else if(m<6.5){ vec3 q=vW*1.15; float c=abs(sin(q.x+sin(q.z*1.3)*0.6)*sin(q.z+sin(q.x*1.1)*0.6))+0.35*abs(sin(q.y*2.0)); alb*=mix(1.0, 0.62+0.5*c, dt); spec=0.3; gloss=0.78; }
        else if(m<7.5){ alb*=mix(1.0, 0.9+0.14*vnoise(vW*2.5), dt); spec=0.55; gloss=0.92; }
        else if(m<8.5){ float g=fbm(vW*0.7), k=vnoise(vW*0.3+11.0), cr=smoothstep(0.455,0.495,k)*(1.0-smoothstep(0.505,0.545,k)); alb*=mix(1.0, 0.5+0.65*g, dt); emis=vec3(1.0,0.32,0.04)*cr*2.2*dt; spec=0.1; gloss=0.5; }
        else if(m<9.5){ alb*=mix(1.0, 0.84+0.26*vnoise(vW*4.5), dt); spec=0.12; gloss=0.5; }
        else { float g=dt>0.5 ? fbm(vec3(vW.xz*0.0045, 0.5))*0.75+fbm(vec3(vW.xz*0.02, 3.5))*0.25 : 0.55; alb=mix(vec3(0.36,0.50,0.74), vec3(0.95), smoothstep(0.34,0.72,g)); wrap=1.0; }
        float ndl=dot(n,uL), shd=shadow();
        float dif=mix(max(ndl,0.0)*shd, (ndl*0.4+0.6)*mix(1.0,shd,0.35), wrap);
        vec3 sun=vec3(1.0,0.92,0.78)*3.1;
        vec3 amb=mix(vec3(0.36,0.38,0.44), vec3(0.30,0.46,0.84), n.y*0.5+0.5)*0.8;
        vec3 col=alb*(sun*dif+amb);
        if(spec>0.0){ vec3 H=normalize(uL+V); float nh=max(dot(n,H),0.0);
          col+=sun*pow(nh, mix(10.0,260.0,gloss))*spec*(1.0+gloss*6.0)*shd*step(0.0,ndl);
          col+=skyCol(reflect(-V,n), uL)*pow(1.0-max(dot(n,V),0.0),5.0)*spec*1.6; }
        col+=emis+uAdd;
        col=mix(col, base*1.7, uUnlit);
        vec3 dv=vW-uCam; float dist=length(dv);
        col=mix(col, skyCol(dv/max(dist,0.001), uL), (1.0-exp(-dist*uFogD))*0.97);
        gl_FragColor=vec4(tone(col,uExp), uAlpha);
      }`, ['aP', 'aN', 'aC', 'aM'], ['uVP', 'uM', 'uSM', 'uTint', 'uCam', 'uL', 'uAdd', 'uFogD', 'uUnlit', 'uAlpha', 'uShOn', 'uExp', 'uDetail', 'uShT', 'uSh']);
    this.pd = prog(`attribute vec3 aP; uniform mat4 uSM, uM; void main(){ gl_Position=uSM*(uM*vec4(aP,1.0)); }`, PREC + `
      void main(){ vec4 r=fract(gl_FragCoord.z*vec4(16777216.0,65536.0,256.0,1.0)); r-=r.xxyz*vec4(0.0,1.0/256.0,1.0/256.0,1.0/256.0); gl_FragColor=r; }`, ['aP'], ['uSM', 'uM']);
    this.pk = prog(`attribute vec3 aP; uniform mat4 uVP, uM; varying vec3 vD; void main(){ vD=aP; gl_Position=uVP*(uM*vec4(aP,1.0)); }`, PREC + GLSL_COMMON + `
      uniform vec3 uL; uniform float uExp, uDetail; varying vec3 vD;
      void main(){ vec3 d=normalize(vD), c=skyCol(d,uL); float s=dot(d,uL);
        c+=vec3(1.0,0.93,0.80)*smoothstep(0.99945,0.99975,s)*30.0;
        if(uDetail>0.5){ float ci=fbm(vec3(d.xz/(abs(d.y)+0.22)*1.3, 2.0)); c=mix(c, vec3(1.0,0.98,0.95)*1.15, smoothstep(0.56,0.86,ci)*0.26*smoothstep(0.05,0.35,d.y)); }
        gl_FragColor=vec4(tone(c,uExp),1.0); }`, ['aP'], ['uVP', 'uM', 'uL', 'uExp', 'uDetail']);
    this.ps = prog(`
      attribute vec3 aP; attribute vec2 aU; attribute vec4 aK; uniform mat4 uVP; varying vec2 vUV; varying vec4 vK;
      void main(){ vUV=aU; vK=aK; gl_Position=uVP*vec4(aP,1.0); }`, `
      precision mediump float; uniform sampler2D uT; varying vec2 vUV; varying vec4 vK;
      void main(){ gl_FragColor=texture2D(uT,vUV)*vK; }`, ['aP', 'aU', 'aK'], ['uVP', 'uT']);
    this.spBuf = gl.createBuffer(); this.spData = new Float32Array(9 * 6 * 1024); this.spList = [];
    this.quadBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]), gl.STATIC_DRAW);
    // 影の地図(太陽から見た深さ)
    const S = this.SH; this.shTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.shTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, S, S);
    this.shFbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.shTex, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    this.shOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.sm = M4.ident(); this.shOn = false;
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    return true;
  },
  mesh(geo) {
    const gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.d), gl.STATIC_DRAW);
    return { b, n: geo.count() };
  },
  dynMesh() { const gl = this.gl; return { b: gl.createBuffer(), n: 0 }; },
  setDyn(mesh, geo) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(geo.d), gl.DYNAMIC_DRAW); mesh.n = geo.count(); },
  free(mesh) { if (mesh && mesh.b) this.gl.deleteBuffer(mesh.b); },
  tex(src) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  },
  /* 影の地図を描きはじめる。center のまわり半径 R を太陽の向きから写す */
  shadowBegin(center, light, R) {
    const gl = this.gl; if (!this.shOk) { this.shOn = false; return false; }
    const up = Math.abs(light[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let view = M4.lookAt(V3.mad(center, light, 420), center, up);
    const tx = (2 * R) / this.SH, cl = M4.point(view, center); // 影のちらつきを防ぐため、中心を1マス単位にそろえる
    const sx = Math.round(cl[0] / tx) * tx - cl[0], sy = Math.round(cl[1] / tx) * tx - cl[1];
    view = M4.mul(M4.trans(sx, sy, 0), view);
    const n = 1, f = 900, ortho = [1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1];
    this.sm = M4.mul(ortho, view); this.shOn = true; this.depthPass = true; this.mode = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shFbo); gl.viewport(0, 0, this.SH, this.SH);
    gl.clearColor(1, 1, 1, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.BLEND); gl.depthMask(true);
    gl.useProgram(this.pd.p); gl.uniformMatrix4fv(this.pd.u.uSM, false, this.sm);
    gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
    return true;
  },
  shadowEnd() { this.depthPass = false; this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null); },
  begin(view, proj, cam, env) {
    const gl = this.gl;
    this.vp = M4.mul(proj, view); this.cam = cam; this.env = env;
    this.camRight = [view[0], view[4], view[8]]; this.camUp = [view[1], view[5], view[9]]; this.camFwd = [-view[2], -view[6], -view[10]];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    const c = env.clear || [0.6, 0.72, 0.86]; gl.clearColor(c[0], c[1], c[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.stats.draws = 0; this.stats.tris = 0; this.mode = null; this.depthPass = false;
  },
  useMesh() {
    if (this.mode === 'm') return; this.flushSprites(); this.mode = 'm';
    const gl = this.gl, u = this.pm.u, e = this.env; gl.useProgram(this.pm.p);
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniform3fv(u.uCam, this.cam); gl.uniform3fv(u.uL, e.light);
    gl.uniformMatrix4fv(u.uSM, false, this.sm); gl.uniform1f(u.uShOn, this.shOn && !e.noShadow ? 1 : 0); gl.uniform1f(u.uExp, e.exp || 0.62); gl.uniform1f(u.uDetail, this.highp && this.detail ? 1 : 0); gl.uniform1f(u.uShT, 1 / this.SH);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.shTex); gl.uniform1i(u.uSh, 1); gl.activeTexture(gl.TEXTURE0);
    gl.disable(gl.BLEND); gl.depthMask(true);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.enableVertexAttribArray(3);
  },
  /* o: {tint, add, unlit, alpha, nofog, noCast} */
  draw(mesh, m, o) {
    if (!mesh || !mesh.n) return;
    const gl = this.gl; o = o || GFX._o;
    if (this.depthPass) {
      if (o.noCast || o.alpha < 1 || o.unlit >= 1) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
      gl.uniformMatrix4fv(this.pd.u.uM, false, m); gl.drawArrays(gl.TRIANGLES, 0, mesh.n); return;
    }
    this.useMesh();
    const u = this.pm.u;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 40, 24); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 40, 36);
    gl.uniformMatrix4fv(u.uM, false, m);
    gl.uniform3fv(u.uTint, o.tint || GFX._one); gl.uniform3fv(u.uAdd, o.add || GFX._zero);
    gl.uniform1f(u.uUnlit, o.unlit || 0); gl.uniform1f(u.uFogD, o.nofog ? 0 : this.env.fogD);
    const a = o.alpha === undefined ? 1 : o.alpha; gl.uniform1f(u.uAlpha, a);
    if (a < 1) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); }
    gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
    if (a < 1) { gl.disable(gl.BLEND); gl.depthMask(true); }
    this.stats.draws++; this.stats.tris += mesh.n / 3;
  },
  drawSky(mesh, m) {
    this.flushSprites(); const gl = this.gl, u = this.pk.u; this.mode = 'k'; gl.useProgram(this.pk.p);
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniformMatrix4fv(u.uM, false, m); gl.uniform3fv(u.uL, this.env.light); gl.uniform1f(u.uExp, this.env.exp || 0.62); gl.uniform1f(u.uDetail, this.detail ? 1 : 0);
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.depthMask(false);
    gl.enableVertexAttribArray(0); gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2); gl.disableVertexAttribArray(3);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.b); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.drawArrays(gl.TRIANGLES, 0, mesh.n);
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true); this.stats.draws++;
  },
  /* add: 0=通常の透過, 1=加算。ためておいて、まとめて描く */
  sprite(tex, pos, right, up, w, h, uv, col, add, rot) {
    if (this.depthPass) return;
    this.spList.push(tex, pos, right, up, w, h, uv || GFX._uv, col || GFX._w, add ? 1 : 0, rot || 0);
  },
  flushSprites() {
    const L = this.spList; if (!L.length) return;
    const gl = this.gl, n = L.length / 10; this.spList = [];
    if (this.spData.length < n * 54) this.spData = new Float32Array(n * 54 * 2);
    const D = this.spData, Q = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    /* 通常の透過は描いた順、加算は後ろにまとめる(加算は順番で見た目が変わらない) */
    const ord = []; for (let i = 0; i < n; i++) if (!L[i * 10 + 8]) ord.push(i); for (let i = 0; i < n; i++) if (L[i * 10 + 8]) ord.push(i);
    let k = 0;
    for (const i of ord) {
      const o = i * 10, P = L[o + 1], R = L[o + 2], U = L[o + 3], w = L[o + 4], h = L[o + 5], uv = L[o + 6], c = L[o + 7], rot = L[o + 9], cs = Math.cos(rot), sn = Math.sin(rot);
      for (const q of Q) {
        const x = (q[0] * cs - q[1] * sn) * w, y = (q[0] * sn + q[1] * cs) * h;
        D[k++] = P[0] + R[0] * x + U[0] * y; D[k++] = P[1] + R[1] * x + U[1] * y; D[k++] = P[2] + R[2] * x + U[2] * y;
        D[k++] = uv[0] + (q[0] + 0.5) * uv[2]; D[k++] = uv[1] + (0.5 - q[1]) * uv[3];
        D[k++] = c[0]; D[k++] = c[1]; D[k++] = c[2]; D[k++] = c[3];
      }
    }
    const u = this.ps.u; gl.useProgram(this.ps.p); this.mode = 's';
    gl.uniformMatrix4fv(u.uVP, false, this.vp); gl.uniform1i(u.uT, 0); gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spBuf); gl.bufferData(gl.ARRAY_BUFFER, D.subarray(0, k), gl.STREAM_DRAW);
    gl.enableVertexAttribArray(0); gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2); gl.disableVertexAttribArray(3);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 36, 12); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 36, 20);
    gl.enable(gl.BLEND); gl.depthMask(false);
    let j = 0;
    while (j < ord.length) {
      const o = ord[j] * 10, tex = L[o], add = L[o + 8]; let e = j + 1;
      while (e < ord.length && L[ord[e] * 10] === tex && L[ord[e] * 10 + 8] === add) e++;
      gl.bindTexture(gl.TEXTURE_2D, tex); gl.blendFunc(gl.SRC_ALPHA, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, j * 6, (e - j) * 6); this.stats.draws++; j = e;
    }
    gl.disable(gl.BLEND); gl.depthMask(true); this.mode = null;
  },
  end() { this.flushSprites(); const gl = this.gl; gl.depthMask(true); gl.disable(gl.BLEND); },
  _one: [1, 1, 1], _zero: [0, 0, 0], _o: {}, _uv: [0, 0, 1, 1], _w: [1, 1, 1, 1],
};
