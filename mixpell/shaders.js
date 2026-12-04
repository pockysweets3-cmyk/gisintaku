// shaders.js — GLSL。three.js の ShaderMaterial に渡す。
// 決まり: uniform に初期値を書かない / smoothstep は小さい端を先に / 時間は高精度で受ける。
const noise = /* glsl */`
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i), b = hash21(i + vec2(1.0, 0.0)), c = hash21(i + vec2(0.0, 1.0)), d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * vnoise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return v; }
float line(float d, float w){ return 1.0 - smoothstep(0.0, w, d); }
`;

export const vsMesh = /* glsl */`
varying vec2 vUv; varying vec3 vWN; varying vec3 vWP; varying vec3 vLP;
void main(){
  vUv = uv; vLP = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWP = wp.xyz; vWN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

// 空: 夕方の色の帯 + 太陽のにじみ + 流れる雲
export const fsSky = noise + /* glsl */`
uniform float uTime; uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uLow; uniform vec3 uSun; uniform vec3 uSunDir;
varying vec3 vLP;
void main(){
  vec3 d = normalize(vLP); float h = d.y;
  vec3 col = mix(uHor, uMid, smoothstep(0.0, 0.35, h));
  col = mix(col, uTop, smoothstep(0.3, 0.9, h));
  col = mix(col, uLow, smoothstep(0.0, 0.6, -h));
  float s = max(dot(d, normalize(uSunDir)), 0.0);
  col += uSun * (pow(s, 220.0) * 2.5 + pow(s, 12.0) * 0.3);
  vec2 cp = d.xz / (abs(h) + 0.25) * 1.3 + vec2(uTime * 0.008, 0.0);
  float c = fbm(cp * 1.6);
  float band = smoothstep(-0.05, 0.12, h) * (1.0 - smoothstep(0.35, 0.75, h));
  col = mix(col, vec3(1.0, 0.9, 0.84), smoothstep(0.52, 0.78, c) * band * 0.7);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  gl_FragColor.a = 0.0; // 空のしるし(太陽の筋で使う)
}`;

// 炎: ふちは暗く、芯は白飛びさせて発光に回す
export const fsFire = noise + /* glsl */`
uniform float uTime; uniform vec3 uHot; uniform vec3 uMid; uniform vec3 uDark; uniform float uAlpha;
varying vec3 vWN; varying vec3 vWP; varying vec3 vLP;
void main(){
  vec3 n = normalize(vWN); vec3 v = normalize(cameraPosition - vWP);
  float fr = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  vec2 p = vLP.xy * 2.2 + vLP.z * 1.3;
  float nz = fbm(p + vec2(0.0, -uTime * 2.6));
  float nz2 = fbm(p * 2.1 + vec2(uTime * 1.7, uTime * 0.9));
  float heat = clamp(1.15 - fr * 1.1 + (nz - 0.5) * 0.9 + (nz2 - 0.5) * 0.4, 0.0, 1.0);
  vec3 col = mix(uDark, uMid, smoothstep(0.15, 0.55, heat));
  col = mix(col, uHot, smoothstep(0.55, 0.95, heat));
  col *= 1.0 + smoothstep(0.7, 1.0, heat) * 1.6;
  gl_FragColor = vec4(col, uAlpha);
  #include <colorspace_fragment>
}`;

// 氷: 面ごとの向きで結晶らしく。ふちの光と鋭い反射
export const fsIce = noise + /* glsl */`
uniform vec3 uBase; uniform vec3 uRim; uniform vec3 uDeep; uniform float uAlpha;
varying vec3 vWN; varying vec3 vWP; varying vec3 vLP;
void main(){
  vec3 n = normalize(cross(dFdx(vWP), dFdy(vWP)));
  vec3 v = normalize(cameraPosition - vWP);
  if (dot(n, v) < 0.0) n = -n;
  float fr = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 2.5);
  vec3 L = normalize(vec3(0.5, 0.82, 0.34));
  float dif = clamp(dot(n, L), 0.0, 1.0);
  vec3 col = mix(uDeep, uBase, 0.3 + dif * 0.7);
  col += uRim * fr * 1.3;
  col += vec3(1.0) * pow(clamp(dot(reflect(-L, n), v), 0.0, 1.0), 40.0) * 1.6;
  col += uRim * smoothstep(0.62, 0.8, fbm(vLP.xy * 3.0 + vLP.z * 2.0)) * 0.22;
  gl_FragColor = vec4(col, uAlpha);
  #include <colorspace_fragment>
}`;

// 魔法陣: 外の二重の輪と目盛り・文字の帯・切れた輪・内側の星形。uGrow で「書かれていく」、uFill は内側から満ちる量
export const fsCircle = noise + /* glsl */`
uniform vec3 uColor; uniform vec3 uColor2; uniform float uTime; uniform float uAlpha; uniform float uFill; uniform float uGrow; uniform float uSides; uniform float uSeed; uniform float uSpin; uniform float uHot;
varying vec2 vUv;
float seg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0); return length(pa - ba * h); }
// 文字: 3×4 の格子点を結ぶ線を、乱数で4本えらぶ
float glyph(vec2 q, float id){
  float d = 1.0; vec2 sc = vec2(0.085, 0.085);
  for (int i = 0; i < 4; i++) {
    float h = hash21(vec2(id * 1.37 + uSeed, float(i) * 7.3 + 1.0)), h2 = hash21(vec2(id * 2.11 + 3.1, float(i) * 5.1 + uSeed));
    vec2 a = vec2(floor(h * 2.999) * 0.5, floor(h2 * 3.999) / 3.0);
    vec2 b = vec2(floor(fract(h * 7.0) * 2.999) * 0.5, floor(fract(h2 * 9.0) * 3.999) / 3.0);
    d = min(d, seg(q, a * sc, b * sc));
  }
  return d;
}
float poly(vec2 p, float n, float R, float rot){
  float sec = 6.2832 / n, a = mod(atan(p.y, p.x) + rot, sec) - sec * 0.5, r = length(p);
  vec2 q = r * vec2(cos(a), sin(a));
  return max(abs(q.x - R * cos(sec * 0.5)), abs(q.y) - R * sin(sec * 0.5));
}
float star2(vec2 p, float n, float R, float rot){
  float sec = 6.2832 / n, a0 = mod(atan(p.y, p.x) + rot + sec * 0.5, sec) - sec * 0.5, r = length(p), d = 1.0;
  for (int i = -1; i <= 1; i++) { float a = a0 + float(i) * sec; vec2 q = r * vec2(cos(a), sin(a)); d = min(d, max(abs(q.x - R * cos(sec)), abs(q.y) - R * sin(sec))); }
  return d;
}
void main(){
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
  float w = 0.011, T = uTime * uSpin;
  // 外の二重の輪と、その間の目盛り
  float ring = line(abs(r - 0.965), w * 1.5) + line(abs(r - 0.895), w);
  float ta = (a + T * 0.25) / 6.2832 * 72.0, tk = abs(fract(ta) - 0.5) / 72.0 * 6.2832 * r;
  float longT = step(mod(floor(ta), 6.0), 0.5);
  float ticks = line(tk, w * 0.8) * step(0.912 - 0.008 * longT, r) * step(r, 0.948 + 0.01 * longT);
  // 文字の帯
  float ga = (a - T * 0.4) / 6.2832 * 22.0, gid = floor(ga);
  vec2 gq = vec2((fract(ga) - 0.5) * 6.2832 * r / 22.0 + 0.0425, r - 0.755);
  float runes = line(glyph(gq, gid), w * 0.9) * step(0.74, r) * step(r, 0.86);
  // 内の輪と、逆に回る切れた輪
  float ring2 = line(abs(r - 0.715), w) + line(abs(r - 0.665), w * 0.9) * step(0.34, fract((a + T * 0.7) / 6.2832 * 18.0));
  // 星形(属性ごとに角の数が違う)
  float t1 = T * 0.3 + uSeed, st;
  if (uSides < 4.5) st = min(poly(p, uSides, 0.6, t1), poly(p, uSides, 0.6, t1 + 3.14159 / uSides));
  else st = star2(p, uSides, 0.62, t1);
  float starL = line(st, w) * step(r, 0.64);
  float core = line(abs(r - 0.2), w) + line(abs(r - 0.1), w * 0.8) * step(0.5, fract((a - T * 1.3) / 6.2832 * 6.0));
  float m = ring + ticks * 0.85 + runes + ring2 * 0.9 + starL * 0.8 + core * 0.8;
  // 書かれていく: 外の輪 → 文字 → 星形 → 芯 の順。層ごとに、光る筆先が円周を一周して描く
  float layer = r > 0.88 ? 0.0 : (r > 0.69 ? 1.0 : (r > 0.26 ? 2.0 : 3.0));
  float lt = clamp(uGrow * 2.2 - layer * 0.4, 0.0, 1.0);
  float front = lt * 1.06 - fract((a + 3.14159) / 6.2832 + layer * 0.27 + uSeed);
  m *= smoothstep(0.0, 0.05, front);
  m *= 1.0 + 3.0 * exp(-abs(front) * 30.0) * step(lt, 0.995) * step(0.005, lt);
  float fill = (1.0 - smoothstep(uFill - 0.08, uFill, r)) * 0.2 * step(0.001, uFill);
  float glow = (exp(-abs(r - 0.93) * 12.0) * 0.4 + exp(-r * 3.0) * 0.06 * (1.0 - uHot)) * smoothstep(0.0, 0.3, uGrow);
  m = clamp(m, 0.0, 2.4);
  vec3 base = mix(uColor, vec3(1.0, 0.96, 0.9), uHot);
  vec3 col = mix(base, mix(uColor2, vec3(1.0), uHot), clamp(runes + ticks + core, 0.0, 1.0) * 0.8) * m + vec3(1.0) * m * m * 0.18 + base * (fill + glow);
  col *= 1.0 - smoothstep(0.985, 1.0, r);
  gl_FragColor = vec4(col * uAlpha * (1.7 + 0.8 * uHot), 1.0);
  #include <colorspace_fragment>
}`;

// 煙のかたまり(爆発・土けむり): でこぼこの球を、段のついた光で塗る。熱いうちは中から光り、消えぎわは虫食いに欠けていく
// instanceColor = (熱, 消え具合, 明るさ)
export const vsPuff = noise + /* glsl */`
uniform float uTime;
varying vec3 vWN; varying vec3 vWP; varying vec3 vLP; varying vec3 vPar;
void main(){
  vec3 par = vec3(0.0, 0.0, 0.5); mat4 im = mat4(1.0);
  #ifdef USE_INSTANCING_COLOR
  par = instanceColor;
  #endif
  #ifdef USE_INSTANCING
  im = instanceMatrix;
  #endif
  vec3 p = position;
  float l = vnoise(p.xy * 3.1 + p.z * 2.3 + uTime * 0.35) + 0.5 * vnoise(p.yz * 5.3 - uTime * 0.5);
  p *= 0.9 + 0.12 * l; // 丸みを残す(岩に見えないように)
  vLP = p; vPar = par;
  vec4 wp = modelMatrix * im * vec4(p, 1.0);
  vWP = wp.xyz; vWN = normalize(mat3(modelMatrix) * mat3(im) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
export const fsPuff = noise + /* glsl */`
uniform float uTime; uniform vec3 uHot; uniform vec3 uWarm; uniform vec3 uDark; uniform vec3 uLight; uniform vec3 uSunDir;
varying vec3 vWN; varying vec3 vWP; varying vec3 vLP; varying vec3 vPar;
void main(){
  float heat = vPar.r, gone = vPar.g, tone = vPar.b;
  float nz = fbm(vLP.xy * 4.2 + vLP.z * 3.3 + vec2(0.0, -uTime * 0.6));
  float cut = gone * 1.15 - 0.1;
  if (nz < cut) discard;
  float dc = distance(cameraPosition, vWP); // カメラのすぐ前では網目に抜いて、視界をふさがない
  if (dc < 5.0 && fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) > (dc - 1.3) / 3.7) discard;
  vec3 n = normalize(vWN); vec3 v = normalize(cameraPosition - vWP);
  float dif = dot(n, normalize(uSunDir)) * 0.5 + 0.5;
  float band = smoothstep(0.28, 0.36, dif) * 0.55 + smoothstep(0.6, 0.7, dif) * 0.45;
  vec3 smokeC = mix(uDark, uLight, tone);
  vec3 col = smokeC * (0.76 + 0.34 * band) + smokeC * (nz - 0.5) * 0.08;
  col += smokeC * pow(1.0 - clamp(dot(n, normalize(cameraPosition - vWP)), 0.0, 1.0), 2.0) * 0.25; // ふちを明るく、やわらかく見せる
  float fr = 1.0 - clamp(dot(n, v), 0.0, 1.0);
  float nzL = fbm(vLP.xy * 1.6 + vLP.z * 1.2 + vec2(0.0, -uTime * 0.4)); // 熱は大きな模様で: 割れ目から光がのぞく
  float h = clamp(heat * (1.35 + (nzL - 0.5) * 2.2 - fr * 0.5), 0.0, 1.0); // 冷えたら斑点も残さない
  vec3 fire = mix(uWarm * 0.55, uWarm, smoothstep(0.3, 0.34, h)); fire = mix(fire, mix(uWarm, uHot, 0.6) * 1.7, smoothstep(0.52, 0.56, h)); fire = mix(fire, uHot * 2.8, smoothstep(0.76, 0.8, h)); // 深い赤 → 橙 → 黄 → 白い芯 を段で
  col = mix(col, fire, smoothstep(0.1, 0.16, h));
  col += uWarm * (1.0 - smoothstep(0.0, 0.07, nz - cut)) * heat * 2.0;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

// 竜巻・吹雪: 筒の面を流れるすじ。角度を円に乗せて、継ぎ目を出さない
export const fsSwirl = noise + /* glsl */`
uniform float uTime; uniform float uAlpha; uniform float uSpin; uniform vec3 uColor;
varying vec2 vUv;
void main(){
  float ang = vUv.x * 6.2832 + vUv.y * 2.5 - uTime * uSpin;
  vec2 c = vec2(cos(ang), sin(ang)) * (1.4 + vUv.y * 1.2);
  float n = fbm(c + vec2(0.0, vUv.y * 3.0 - uTime * 0.8));
  float n2 = fbm(c * 2.3 + 4.0);
  float streak = smoothstep(0.35, 0.75, n * 0.7 + n2 * 0.5);
  float edge = smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y));
  gl_FragColor = vec4(uColor * (0.7 + 0.6 * n2), streak * edge * uAlpha);
  #include <colorspace_fragment>
}`;

// ---- 後処理 ----
export const vsPost = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const fsBright = /* glsl */`
uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv;
void main(){
  vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(2.2)); float l = max(c.r, max(c.g, c.b)); // 白飛びしすぎないよう上限をかける
  gl_FragColor = vec4(c * smoothstep(uThreshold, uThreshold + 0.5, l), 1.0);
}`;

export const fsBlur = /* glsl */`
uniform sampler2D tDiffuse; uniform vec2 uDir; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tDiffuse, vUv).rgb * 0.227027;
  c += (texture2D(tDiffuse, vUv + uDir * 1.3846).rgb + texture2D(tDiffuse, vUv - uDir * 1.3846).rgb) * 0.316216;
  c += (texture2D(tDiffuse, vUv + uDir * 3.2308).rgb + texture2D(tDiffuse, vUv - uDir * 3.2308).rgb) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}`;

// 太陽の筋: 空の見えている所から、太陽の向きへ光を引きのばす(空は alpha=0 で描いてある)
export const fsRays = /* glsl */`
uniform sampler2D tScene; uniform vec2 uSun; uniform float uAspect; varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 asp = vec2(uAspect, 1.0); vec2 d = uSun - vUv; float dist = length(d * asp);
  vec2 stp = d / 20.0 * min(1.0, 0.85 / max(dist, 1e-3));
  vec2 uv = vUv + stp * hash(gl_FragCoord.xy); float acc = 0.0, w = 1.0, tot = 0.0;
  for (int i = 0; i < 20; i++) {
    vec2 c = clamp(uv, vec2(0.002), vec2(0.998));
    float sky = 1.0 - clamp(texture2D(tScene, c).a, 0.0, 1.0);
    acc += sky * exp(-length((c - uSun) * asp) * 2.3) * w; tot += w; w *= 0.94; uv += stp;
  }
  gl_FragColor = vec4(vec3(acc / tot), 1.0);
}`;

// 合成: 衝撃波のゆがみと色ずれ → 暗転 → 発光と太陽の筋を足す → 色の調整 → 周辺を落とす → 白飛び → sRGB
export const fsComposite = /* glsl */`
uniform sampler2D tScene; uniform sampler2D tBloomA; uniform sampler2D tBloomB; uniform sampler2D tBloomC; uniform sampler2D tRays;
uniform float uAspect; uniform float uBloom; uniform float uVig; uniform float uHurt; uniform float uChroma; uniform float uWhite; uniform float uDark; uniform float uRay;
uniform vec3 uTint; uniform vec3 uSunCol; uniform vec3 uLift; uniform vec4 uShock[3]; uniform vec4 uHole;
// 強化技専用の演出(自分の技だけ)。uFx: 1火 2氷 3雷 4土 5風 6重力 7闇 8草 / uFxT: 進み 0〜1 / uFxAt: 中心(画面)と乱数の種 / uFxCol: 技の色
uniform float uFx; uniform float uFxT; uniform vec3 uFxAt; uniform vec3 uFxCol;
float ihash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float inoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ihash(i), ihash(i + vec2(1.0, 0.0)), f.x), mix(ihash(i + vec2(0.0, 1.0)), ihash(i + vec2(1.0, 1.0)), f.x), f.y); }
// 氷の破片: 点をばらまいた区画分け。xy = 区画の番号、z = 区画の境目までの近さ(0 が境目)
vec3 shard(vec2 p){
  vec2 g = floor(p), f = fract(p), id = g; float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)); vec2 c = o + vec2(ihash(g + o), ihash(g + o + 17.0)); float d = length(c - f);
    if (d < d1) { d2 = d1; d1 = d; id = g + o; } else if (d < d2) d2 = d;
  }
  return vec3(id, d2 - d1);
}
varying vec2 vUv;
vec3 toSRGB(vec3 c){ c = clamp(c, 0.0, 1.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main(){
  vec2 uv = vUv; vec2 asp = vec2(uAspect, 1.0); float bend = 0.0, rimH = 0.0;
  int fx = int(uFx + 0.5); float ft = clamp(uFxT, 0.0, 1.0), fk = sin(ft * 3.14159);
  vec2 fd = (vUv - uFxAt.xy) * asp; float fr = length(fd), fa = atan(fd.y, fd.x); vec3 sh = vec3(0.0);
  if (fx == 1) uv += vec2(sin(vUv.y * 46.0 - ft * 34.0 + sin(vUv.x * 13.0) * 2.0), sin(vUv.x * 31.0 + ft * 22.0) * 0.6) * 0.005 * fk; // 火: 陽炎でゆらぐ
  else if (fx == 2) { sh = shard(vUv * asp * 5.0 + uFxAt.z); uv += (vec2(ihash(sh.xy), ihash(sh.xy + 3.0)) - 0.5) * 0.07 * smoothstep(0.62, 1.0, ft); } // 氷: 終わりに破片ごとにずれて砕ける
  else if (fx == 4) { // 土: ぎざぎざの線で、画面が上下に食い違う
    float zz = (inoise(vec2(vUv.x * 9.0, uFxAt.z)) - 0.5) * 0.16 + (inoise(vec2(vUv.x * 40.0, uFxAt.z + 5.0)) - 0.5) * 0.03;
    sh.z = vUv.y - (uFxAt.y - 0.12) - (vUv.x - 0.5) * 0.18 - zz; uv += vec2(0.7, 1.0) * 0.055 * (1.0 - ft) * (1.0 - ft) * sign(sh.z);
  } else if (fx == 6) { // 重力: 中心へ吸い込まれ、はじき返される
    float gk = ft < 0.55 ? pow(ft / 0.55, 2.0) : -0.5 * (1.0 - (ft - 0.55) / 0.45);
    uv = uFxAt.xy + fd * (1.0 + 0.55 * gk * exp(-fr * 1.6)) / asp; bend += 0.03 * abs(gk);
  } else if (fx == 7) uv += fd / max(fr, 1e-3) * sin(fr * 30.0 - ft * 20.0) * 0.004 * fk / asp; // 闇: さざ波
  if (uHole.w > 0.0) { // ブラックホール: 後ろの景色を穴のまわりへ曲げ、ふちに細い光の輪
    vec2 hd = (uv - uHole.xy) * asp; float hr = length(hd), HR = uHole.z;
    float fall = 1.0 - smoothstep(HR * 1.5, HR * 5.5, hr);
    uv = uHole.xy + hd * (1.0 - HR * HR / (hr * hr + HR * HR * 0.22) * fall * uHole.w * 0.85) / asp;
    float q = (hr - HR * 1.08) / (HR * 0.13); rimH = exp(-q * q) * uHole.w;
  }
  for (int i = 0; i < 3; i++) {
    vec4 s = uShock[i]; vec2 d = (uv - s.xy) * asp; float r = length(d);
    float w = 1.0 - smoothstep(0.0, 0.07, abs(r - s.z));
    uv += normalize(d + vec2(1e-5)) * w * s.w / asp; bend += w * s.w;
  }
  vec2 dir = uv - 0.5; vec2 ca = dir * (uChroma * (0.3 + dot(dir, dir) * 2.8) + bend * 0.45);
  vec3 col = vec3(texture2D(tScene, uv + ca).r, texture2D(tScene, uv).g, texture2D(tScene, uv - ca).b);
  if (fx == 5) { vec3 acc = col; for (int i = 1; i <= 6; i++) acc += texture2D(tScene, uFxAt.xy + (uv - uFxAt.xy) * (1.0 - 0.03 * float(i) * fk)).rgb; col = acc / 7.0; } // 風: 奥へ流れるぼかし
  float l0 = max(col.r, max(col.g, col.b));
  vec3 dim = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 0.75) * uTint * 0.5;
  col = mix(col, mix(dim, col, smoothstep(0.8, 1.6, l0)), uDark);
  col += (texture2D(tBloomA, uv).rgb * 0.45 + texture2D(tBloomB, uv).rgb * 0.6 + texture2D(tBloomC, uv).rgb * 0.7) * uBloom;
  col += uSunCol * texture2D(tRays, uv).r * uRay;
  col += uLift * (0.35 + 0.65 * l0) + vec3(1.5, 1.2, 2.2) * rimH;
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * vec3(0.92, 0.98, 1.1), (1.0 - smoothstep(0.0, 0.35, l)) * 0.5);
  col = mix(col, col * vec3(1.07, 1.01, 0.93), smoothstep(0.4, 1.0, l) * 0.5);
  col = mix(vec3(l), col, 1.15);
  vec3 over = max(col - 0.82, 0.0); col = min(col, 0.82) + over / (1.0 + over * 1.8);
  float v = 1.0 - smoothstep(0.35, 0.95, length((vUv - 0.5) * vec2(1.0, 0.85)) * 1.25);
  col *= mix(1.0, v, uVig + uDark * 0.25);
  col = mix(col, col * vec3(1.3, 0.6, 0.6), uHurt * (1.0 - v));
  vec3 cc = clamp(col, 0.0, 1.0); col = mix(col, cc * cc * (3.0 - 2.0 * cc), 0.2); // 暗部を少し締める
  col = mix(col, vec3(1.0, 0.98, 0.93), uWhite);
  if (fx > 0) {
    float lum = dot(clamp(col, 0.0, 1.0), vec3(0.3, 0.59, 0.11));
    if (fx == 1) { // 火「焼きつき」: 景色が黒・赤・橙・白の4色に焼け、杖から炎の光条、画面の縁が燃える
      vec3 r = mix(vec3(0.08, 0.0, 0.0), vec3(0.75, 0.08, 0.02), smoothstep(0.12, 0.18, lum));
      r = mix(r, vec3(1.0, 0.5, 0.08), smoothstep(0.34, 0.4, lum)); r = mix(r, vec3(1.0, 0.92, 0.6), smoothstep(0.6, 0.66, lum));
      r += vec3(1.0, 0.55, 0.15) * smoothstep(0.55, 0.9, inoise(vec2(fa * 2.2 + ft * 1.5, uFxAt.z))) * smoothstep(0.03, 0.3, fr) * 0.5;
      float edge = smoothstep(0.35, 0.9, length(vUv - 0.5) * 1.5 + (inoise(vUv * 9.0 + vec2(0.0, -ft * 5.0)) - 0.5) * 0.5);
      r = mix(r, vec3(1.0, 0.35, 0.05) * 1.2, edge * 0.7);
      col = mix(col, r, min(1.0, fk * 1.6));
    } else if (fx == 2) { // 氷「凍結」: 青白く凍りつき、縁から霜が伸び、ひびが入って砕ける
      vec3 ice = mix(vec3(0.06, 0.18, 0.42), vec3(0.72, 0.9, 1.0), smoothstep(0.15, 0.95, lum));
      float edgeD = min(min(vUv.x, 1.0 - vUv.x) * uAspect, min(vUv.y, 1.0 - vUv.y));
      float fn = inoise(vUv * asp * 14.0 + uFxAt.z) * 0.5 + abs(sin(fa * 9.0 + inoise(vUv * 6.0) * 4.0)) * 0.5;
      float frost = 1.0 - smoothstep(0.0, 0.05, edgeD - smoothstep(0.0, 0.5, ft) * (0.04 + 0.2 * fn * fn));
      float crackL = (1.0 - smoothstep(0.0, 0.035, sh.z)) * smoothstep(0.3, 0.6, ft);
      vec3 c2 = mix(col, ice, 0.85 * smoothstep(0.0, 0.2, ft));
      c2 = mix(c2, vec3(0.9, 0.97, 1.0), frost * 0.8) + vec3(0.8, 0.95, 1.0) * crackL * 0.9;
      c2 += vec3(1.0) * (ihash(sh.xy) - 0.5) * 0.25 * smoothstep(0.62, 0.8, ft);
      col = mix(col, c2, 1.0 - smoothstep(0.9, 1.0, ft));
    } else if (fx == 3) { // 雷「墨のカットイン」: 景色を白と黒の2値にし、杖へ向かう集中線。1拍目は白地に黒、2拍目は反転して技の色
      float bw = smoothstep(0.3, 0.38, lum), cell = fa / 6.2832 * 96.0, cid = floor(cell);
      float on = step(0.68, ihash(vec2(cid, uFxAt.z))), st0 = 0.2 + 0.2 * ihash(vec2(cid, uFxAt.z + 7.0));
      float wd = (0.08 + 0.32 * ihash(vec2(cid, 3.0))) * smoothstep(st0, st0 + 0.45, fr);
      float ln = on * (1.0 - smoothstep(wd - 0.06, wd, abs(fract(cell) - 0.5))) * step(st0, fr);
      float b1 = max(min(bw, 1.0 - ln), 1.0 - smoothstep(0.028, 0.034, fr));
      col = ft < 0.5 ? vec3(b1) : (1.0 - b1) * mix(vec3(1.0), uFxCol, 0.25 + 0.5 * ln);
    } else if (fx == 4) { // 土「地割れ」: 砂色の濃淡になり、黒い裂け目が走って画面が食い違う。裂け目の奥が赤く光る
      vec3 e = mix(vec3(0.14, 0.08, 0.04), vec3(0.62, 0.4, 0.2), smoothstep(0.18, 0.24, lum)); e = mix(e, vec3(1.0, 0.84, 0.56), smoothstep(0.5, 0.56, lum)); // 砂色の3段
      float w = 0.034 * (1.0 - ft) * (0.6 + 0.8 * inoise(vec2(vUv.x * 14.0, 2.0))) + 0.004, crack = 1.0 - smoothstep(w, w + 0.005, abs(sh.z));
      float br = abs(fract(vUv.x * 5.0 + uFxAt.z) - 0.5) * 2.0, twig = (1.0 - smoothstep(0.0, 0.006, abs(abs(sh.z) - br * 0.16 * (1.0 - ft)))) * step(abs(sh.z), 0.14) * (1.0 - ft); // 枝分かれのひび
      vec3 c2 = mix(mix(col, e, 0.9), vec3(0.02, 0.01, 0.0), max(crack, twig * 0.8)) + vec3(1.0, 0.5, 0.12) * crack * (1.0 - smoothstep(0.0, w * 0.6, abs(sh.z))) * 1.4 + vec3(1.0, 0.6, 0.2) * exp(-abs(sh.z) * 18.0) * (1.0 - ft) * 0.5;
      col = mix(col, c2, 1.0 - smoothstep(0.75, 1.0, ft));
    } else if (fx == 5) { // 風「疾風」: 景色が奥へ流れ、細い風の線が外へ走り抜ける
      float cell = fa / 6.2832 * 140.0, cid = floor(cell), h = ihash(vec2(cid, uFxAt.z)), q = fr - fract(h * 7.0 + ft * (1.5 + h * 2.0)) * 0.9;
      float ln = step(0.72, h) * (1.0 - smoothstep(0.1, 0.3, abs(fract(cell) - 0.5))) * smoothstep(0.0, 0.1, q) * (1.0 - smoothstep(0.12, 0.3, q)) * smoothstep(0.12, 0.3, fr);
      col = mix(col, vec3(lum) * vec3(0.9, 1.05, 1.0), 0.35 * fk) + mix(vec3(1.0), uFxCol, 0.3) * ln * fk * 1.2;
    } else if (fx == 6) { // 重力「圧縮」: 景色が一点へ吸い込まれて紫に沈み、輪が縮んで、はじき返す
      float rr = ft < 0.55 ? 0.7 * (1.0 - ft / 0.55) : (ft - 0.55) * 2.2, q = (fr - rr) / 0.03;
      vec3 c2 = mix(col, vec3(lum) * vec3(0.55, 0.4, 1.0), 0.6 * fk) * (1.0 - 0.6 * fk * smoothstep(0.2, 0.9, fr)) + vec3(0.75, 0.6, 1.2) * exp(-q * q) * 0.8;
      col = mix(c2, vec3(0.0), 1.0 - smoothstep(0.0, 0.05 * fk + 0.001, fr));
    } else if (fx == 7) { // 闇「反転」: 色が裏返り、黒い絞りが杖のまわりまで閉じてから開く
      vec3 neg = (1.0 - clamp(col, 0.0, 1.0)) * vec3(0.8, 0.55, 1.0);
      float R = mix(1.3, 0.22, smoothstep(0.0, 0.45, ft)) + smoothstep(0.6, 1.0, ft) * 1.3;
      float iris = smoothstep(R, R + 0.02, fr + (inoise(vec2(fa * 3.0, ft * 6.0)) - 0.5) * 0.05);
      vec3 c2 = mix(col, neg, smoothstep(0.0, 0.12, ft) * (1.0 - smoothstep(0.7, 0.95, ft)));
      col = mix(c2, vec3(0.02, 0.0, 0.04), iris) + vec3(0.7, 0.3, 1.0) * exp(-abs(fr - R) * 40.0) * 0.8;
    } else if (fx == 8) { // 草「光芒」: 杖から緑と金の光がさし、花びらが外へ舞う
      float rays = (pow(inoise(vec2(fa * 3.0 + ft * 0.8, uFxAt.z)), 2.0) * 0.9 + pow(inoise(vec2(fa * 9.0 - ft * 1.2, uFxAt.z + 9.0)), 3.0) * 0.6) * exp(-fr * 1.4) * 1.1;
      vec2 pp = fd * 7.0 - normalize(fd + vec2(1e-4)) * ft * 3.0, pc = floor(pp); float ph = ihash(pc + uFxAt.z), ang = ph * 6.28 + ft * 6.0;
      vec2 pr = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * (fract(pp) - 0.5 + (vec2(ihash(pc + 1.0), ihash(pc + 2.0)) - 0.5) * 0.5);
      float petal = step(0.55, ph) * (1.0 - smoothstep(0.8, 1.0, length(pr * vec2(3.2, 7.0))));
      vec3 c2 = col + vec3(0.75, 1.0, 0.45) * rays * fk + mix(vec3(1.0, 0.75, 0.85), vec3(0.8, 1.0, 0.6), ihash(pc + 5.0)) * petal * fk * 0.9;
      col = mix(c2, c2 * vec3(0.9, 1.08, 0.85) + 0.06, fk * 0.6);
    }
  }
  gl_FragColor = vec4(toSRGB(col), 1.0);
}`;

export const ALL = { mesh: [['sky', fsSky], ['fire', fsFire], ['ice', fsIce], ['circle', fsCircle], ['swirl', fsSwirl]], inst: [['puff', vsPuff, fsPuff]], post: [['bright', fsBright], ['blur', fsBlur], ['rays', fsRays], ['composite', fsComposite]] };
