// 背景の空間のシェーダー（試作・素の WebGL2）。座標は CSS px・左上原点で考える。

const HEAD = `#version 300 es
precision highp float;
`;

const HASH = `
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 h22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
`;

// 画面を覆う三角形 1 枚
export const VERT_FULL = `${HEAD}
const vec2 P[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUv;
void main() {
  vec2 p = P[gl_VertexID];
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

// 人物（低解像度で描き、あとでぼかす）。R = 照らされた明るさ、G = 形、B = 文字を出す場所
export const FRAG_FIGURE = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform vec4 uBox;     // 人物座標の左下と大きさ（y は上向き）
uniform float uHead;   // 首の傾き（ラジアン）
uniform float uBreath; // 呼吸 -1..1
uniform float uTime;
uniform float uMonster; // 1 = 細い化け物（C 案）
uniform vec2 uRes;      // この描画の画素数
${HASH}

float sdEllipse(vec2 p, vec2 r) { float k0 = length(p / r); float k1 = length(p / (r * r)); return k0 * (k0 - 1.0) / max(k1, 1e-4); }
float sdTrapezoid(vec2 p, float r1, float r2, float he) {
  vec2 k1 = vec2(r2, he); vec2 k2 = vec2(r2 - r1, 2.0 * he);
  p.x = abs(p.x);
  vec2 ca = vec2(p.x - min(p.x, (p.y < 0.0) ? r1 : r2), abs(p.y) - he);
  vec2 cb = p - k1 + k2 * clamp(dot(k1 - p, k2) / dot(k2, k2), 0.0, 1.0);
  float s = (cb.x < 0.0 && ca.y < 0.0) ? -1.0 : 1.0;
  return s * sqrt(min(dot(ca, ca), dot(cb, cb)));
}
float smin(float a, float b, float k) { float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0); return mix(b, a, h) - k * h * (1.0 - h); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec2 seg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return vec2(length(pa - ba * h), h); }
float limb(vec2 p, vec2 a, vec2 b, float r0, float r1) { vec2 s = seg(p, a, b); return s.x - mix(r0, r1, s.y); }

// 揺らぎ：ゆっくり流れる歪みと、ときどき横にずれる走査線
vec2 waver(vec2 p) {
  float t = uTime;
  vec2 w = vec2(sin(p.y * 7.0 + t * 1.1) + 0.6 * sin(p.y * 17.0 - t * 1.9), 0.5 * sin(p.x * 6.0 - t * 0.8));
  p += w * 0.011 * (0.7 + 0.3 * sin(t * 0.5));
  float burst = step(0.9, h12(vec2(floor(t * 1.7), 3.1)));
  float row = floor(p.y * 30.0);
  p.x += burst * step(0.72, h12(vec2(row, floor(t * 9.0)))) * (h12(vec2(row * 3.1, floor(t * 9.0))) - 0.5) * 0.07;
  return p;
}

// 指 1 本（付け根 → 関節 → 先）。先がときどき打鍵で沈む
float finger(vec2 p, vec2 w, vec2 k, vec2 tip, float i) {
  tip.y -= 0.012 * max(0.0, sin(uTime * 7.3 + i * 2.1)) * step(0.35, sin(uTime * 0.9 + i));
  return min(limb(p, w, k, 0.011, 0.008), limb(p, k, tip, 0.008, 0.003));
}

// 細い化け物：痩せた胴、尖って垂れるフード、長い腕と蜘蛛のような指、背中から伸びる節のある脚、
// 裾は糸になってほどける。x = 体全体、y = 顔
vec2 monster(vec2 p) {
  p = waver(p);
  p.y -= uBreath * 0.006;
  float t = uTime;
  vec2 tp = rot(0.20) * (p - vec2(0.06, 0.04));
  tp.y /= 1.0 + uBreath * 0.008;
  float torso = sdTrapezoid(tp, 0.040, 0.080, 0.27) - 0.035;
  float hump = sdEllipse(rot(0.6) * (p - vec2(0.10, 0.30)), vec2(0.075, 0.10));
  float neck = limb(p, vec2(0.02, 0.32), vec2(-0.05, 0.52), 0.024, 0.017);
  float body = smin(smin(torso, hump, 0.05), neck, 0.03);
  vec2 pivot = vec2(-0.05, 0.52);
  vec2 hp = rot(uHead * 1.8) * (p - pivot) + pivot;
  float hood = sdEllipse(rot(-0.25) * (hp - vec2(-0.06, 0.64)), vec2(0.085, 0.16));
  float tip = limb(hp, vec2(-0.01, 0.75), vec2(0.15 + 0.012 * sin(t * 0.7), 0.88), 0.05, 0.006);
  float drape = limb(hp, vec2(-0.02, 0.57), vec2(0.05, 0.44), 0.045, 0.03);
  float face = sdEllipse(rot(-0.2) * (hp - vec2(-0.10, 0.62)), vec2(0.036, 0.088));
  float head = min(smin(smin(hood, tip, 0.03), drape, 0.04), face);
  body = smin(body, head, 0.03);
  // 手前の腕（肩から前へ出て、肘が浮く）
  vec2 sL = vec2(-0.05, 0.30), eL = vec2(-0.22, 0.06), wL = vec2(-0.40, -0.12);
  float arms = min(limb(p, sL, eL, 0.024, 0.017), limb(p, eL, wL, 0.017, 0.012));
  arms = min(arms, finger(p, wL, vec2(-0.49, -0.09), vec2(-0.58, -0.15), 0.0));
  arms = min(arms, finger(p, wL, vec2(-0.50, -0.13), vec2(-0.58, -0.22), 1.0));
  arms = min(arms, finger(p, wL, vec2(-0.48, -0.17), vec2(-0.54, -0.27), 2.0));
  arms = min(arms, finger(p, wL, vec2(-0.44, -0.19), vec2(-0.45, -0.28), 3.0));
  // 奥の腕（肘が後ろへ尖る）
  vec2 sR = vec2(0.14, 0.30), eR = vec2(0.30, 0.06), wR = vec2(0.04, -0.14);
  arms = min(arms, min(limb(p, sR, eR, 0.022, 0.015), limb(p, eR, wR, 0.015, 0.011)));
  arms = min(arms, finger(p, wR, vec2(-0.05, -0.12), vec2(-0.12, -0.19), 4.0));
  arms = min(arms, finger(p, wR, vec2(-0.04, -0.17), vec2(-0.09, -0.25), 5.0));
  arms = min(arms, finger(p, wR, vec2(-0.01, -0.20), vec2(-0.03, -0.28), 6.0));
  // 背中から伸びる節のある脚（人ではない印）。ゆっくり探るように動く
  vec2 j1 = vec2(0.30, 0.66) + 0.015 * vec2(sin(t * 0.8), cos(t * 0.6));
  vec2 j2 = vec2(0.20, 0.74) + 0.012 * vec2(sin(t * 0.7 + 2.0), cos(t * 0.9 + 1.0));
  float legs = min(limb(p, vec2(0.14, 0.36), j1, 0.018, 0.010), limb(p, j1, vec2(0.42, 0.44) + 0.02 * vec2(sin(t * 0.5), 0.0), 0.010, 0.003));
  legs = min(legs, min(limb(p, vec2(0.12, 0.40), j2, 0.014, 0.008), limb(p, j2, vec2(0.33, 0.80), 0.008, 0.002)));
  body = smin(body, min(arms, legs), 0.02);
  // 裾は糸になってほどける
  float strands = 1e3;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float x0 = -0.02 + fi * 0.034 + 0.010 * sin(t * 0.6 + fi * 2.3);
    float dx = abs(p.x - x0 - 0.022 * sin(p.y * 11.0 + t * 1.4 + fi * 1.3));
    float r = 0.002 + 0.011 * clamp((p.y + 0.50 - 0.05 * fract(fi * 0.37)) / 0.30, 0.0, 1.0);
    strands = min(strands, max(dx - r, max(p.y + 0.18, -0.52 + 0.08 * fract(fi * 0.61) - p.y)));
  }
  body = smin(body, strands, 0.025);
  return vec2(body, face);
}

vec2 human(vec2 p) {
  p.y -= uBreath * 0.004;
  vec2 tp = p - vec2(0.03, 0.08);
  tp.y /= 1.0 + uBreath * 0.006;
  float torso = sdTrapezoid(tp, 0.50, 0.29, 0.32) - 0.09;
  vec2 pivot = vec2(0.03, 0.46);
  vec2 hp = rot(uHead) * (p - pivot) + pivot;
  float hood = sdEllipse(rot(-0.14) * (hp - vec2(0.03, 0.63)), vec2(0.155, 0.195));
  float drape = sdEllipse(rot(0.35) * (hp - vec2(0.09, 0.50)), vec2(0.12, 0.17));
  float face = sdEllipse(rot(-0.1) * (hp - vec2(-0.05, 0.585)), vec2(0.086, 0.116));
  float head = min(smin(hood, drape, 0.05), face);
  return vec2(smin(torso, head, 0.07), face);
}


void monsterMain(vec2 p) {
  vec2 f = monster(p);
  float fade = smoothstep(-0.52, -0.30, p.y);
  float mask = smoothstep(0.008, -0.008, f.x) * fade;
  // 法線は隣の画素との差から（形を 1 回だけ計算して軽くする）
  float h0 = smoothstep(0.0, -0.05, f.x);
  vec2 px = uBox.zw / uRes;
  vec3 n = normalize(vec3(-dFdx(h0) / px.x * 0.05, -dFdy(h0) / px.y * 0.05, 1.0));
  vec3 L = normalize(vec3(-0.70, -0.12, 0.70));
  float dif = max(dot(n, L), 0.0);
  float rim = pow(1.0 - n.z, 1.4) * step(n.x, 0.0);
  float faceM = smoothstep(0.015, -0.03, f.y);
  float lum = mask * (0.04 + 0.16 * dif + 0.40 * rim);
  lum += faceM * (0.30 + 0.30 * dif);
  // 目：3 つ、ゆっくり瞬く
  float blink = step(0.06, fract(uTime * 0.21 + 0.3));
  float eyes = smoothstep(0.012, 0.0, length(p - vec2(-0.124, 0.668)))
             + smoothstep(0.009, 0.0, length(p - vec2(-0.092, 0.676)))
             + 0.8 * smoothstep(0.007, 0.0, length(p - vec2(-0.110, 0.632)));
  lum += eyes * blink * 0.9;
  // 手元の画面の光
  vec2 hand = vec2(-0.48, -0.18);
  float handLit = smoothstep(0.24, 0.0, length((p - hand) * vec2(0.8, 1.2)));
  lum += mask * handLit * 0.55;
  float strandLit = mask * smoothstep(-0.18, -0.30, p.y) * 0.22;
  lum += strandLit;
  float spot = smoothstep(0.24, 0.02, length((p - vec2(-0.10, 0.63)) * vec2(1.0, 0.8)))
             + 0.95 * smoothstep(0.24, 0.02, length((p - hand) * vec2(0.8, 1.1)))
             + 0.55 * smoothstep(0.26, 0.02, length((p - vec2(-0.05, 0.10)) * vec2(1.0, 1.2)))
             + strandLit * 2.4;
  o = vec4(clamp(lum, 0.0, 1.0), mask, clamp(spot, 0.0, 1.0) * fade, 1.0);
}

void main() {
  vec2 p = uBox.xy + vUv * uBox.zw;
  if (uMonster > 0.5) { monsterMain(p); return; }
  vec2 f = human(p);
  float fade = smoothstep(-0.44, -0.14, p.y);
  float mask = smoothstep(0.012, -0.012, f.x) * fade;
  float e = 0.012;
  float h0 = smoothstep(0.0, -0.11, f.x);
  float hx = smoothstep(0.0, -0.11, human(p + vec2(e, 0.0)).x);
  float hy = smoothstep(0.0, -0.11, human(p + vec2(0.0, e)).x);
  vec3 n = normalize(vec3((h0 - hx) / e * 0.09, (h0 - hy) / e * 0.09, 1.0));
  vec3 L = normalize(vec3(-0.62, 0.30, 0.72));
  float dif = max(dot(n, L), 0.0);
  float rim = pow(1.0 - n.z, 1.5) * step(n.x, 0.0);
  float faceM = smoothstep(0.02, -0.05, f.y);
  float lum = mask * (0.05 + 0.22 * dif + 0.35 * rim);
  lum += faceM * (0.42 + 0.42 * dif) * fade;
  float chest = smoothstep(0.30, 0.0, length((p - vec2(-0.16, 0.06)) * vec2(1.0, 1.3)));
  lum += mask * chest * 0.42;
  float spot = smoothstep(0.27, 0.02, length((p - vec2(-0.05, 0.58)) * vec2(0.9, 1.0)))
             + 0.85 * smoothstep(0.31, 0.02, length((p - vec2(-0.14, 0.07)) * vec2(1.0, 1.25)));
  o = vec4(clamp(lum, 0.0, 1.0), mask, clamp(spot, 0.0, 1.0) * fade, 1.0);
}
`;

// 1 方向のぼかし（13 タップを線形補間で 7 回に）
export const FRAG_BLUR = `${HEAD}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uDir;
void main() {
  vec4 s = texture(uTex, vUv) * 0.1964825501511404;
  s += (texture(uTex, vUv + uDir * 1.411764705882353) + texture(uTex, vUv - uDir * 1.411764705882353)) * 0.2969069646728344;
  s += (texture(uTex, vUv + uDir * 3.2941176470588234) + texture(uTex, vUv - uDir * 3.2941176470588234)) * 0.09447039785044732;
  s += (texture(uTex, vUv + uDir * 5.176470588235294) + texture(uTex, vUv - uDir * 5.176470588235294)) * 0.010381362401148057;
  o = s;
}
`;

// 合成：紺の地 → 人物の影と照らし → 分光 → 文字 → 点描 → 方眼 → 粒
export const FRAG_MAIN = `${HEAD}
out vec4 o;
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform sampler2D uFig;
uniform sampler2D uBlur;
uniform sampler2D uAtlas;
uniform vec4 uBox;
uniform vec3 uFigXf;    // 人物座標の原点（CSS px）と 1 単位の px
uniform vec2 uPar;      // 奥行きのずれ（CSS px）
uniform vec2 uCell;     // 文字のマス（CSS px）
uniform float uWave;    // 波の位置 0..1（休み中は負）
uniform float uStrength;
uniform float uDim;
uniform float uChroma;
uniform float uTint;
uniform float uGrain;
uniform float uFrost;
uniform float uGlyph;
uniform float uLattice;
uniform float uSil;
uniform float uDecode;  // 正解の復号 0..1（無いときは負）
uniform float uQuietCut;
uniform int uQuietN;
uniform vec4 uQuiet[8];
uniform float uGridA;
uniform float uGhost;   // 二重にぶれる像（C 案）
uniform float uShimmer; // 点描の揺れ（C 案）
${HASH}

float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), f.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + 1.0), f.x), f.y);
}

vec2 toFig(vec2 css) { vec2 q = (css - (uFigXf.xy + uPar)) / uFigXf.z; return vec2(q.x, -q.y); }
vec2 figUv(vec2 fp) { return (fp - uBox.xy) / uBox.zw; }
float inside(vec2 u) { return step(0.0, u.x) * step(u.x, 1.0) * step(0.0, u.y) * step(u.y, 1.0); }

vec3 ground(vec2 uv) {
  vec3 deep = vec3(0.010, 0.020, 0.062);
  vec3 navy = vec3(0.050, 0.098, 0.225);
  vec3 c = mix(deep, navy, smoothstep(1.05, 0.0, length((uv - vec2(0.64, 0.40)) * vec2(1.0, 1.25))));
  c += vec3(0.035, 0.070, 0.110) * smoothstep(0.75, 0.0, length((uv - vec2(0.12, 0.98)) * vec2(1.0, 1.6)));
  c *= 1.0 - 0.38 * smoothstep(0.5, 1.15, length((uv - 0.5) * vec2(1.25, 1.0)) * 1.4);
  return c;
}

float quiet(vec2 p) {
  float q = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uQuietN) break;
    vec4 r = uQuiet[i];
    vec2 d = max(r.xy - p, p - (r.xy + r.zw));
    q = max(q, smoothstep(30.0, -6.0, max(d.x, d.y)));
  }
  return q;
}

float waveBand(vec2 uv) {
  if (uWave < 0.0) return 0.0;
  float s = uv.x * 0.62 + uv.y * 0.38 + 0.035 * sin(uv.y * 6.0 + uTime * 0.4);
  float front = mix(-0.25, 1.25, uWave);
  return exp(-pow((s - front) / 0.10, 2.0));
}

vec3 spectral(float x) {
  vec3 amber = vec3(1.0, 0.60, 0.28), lime = vec3(0.74, 0.96, 0.44), cyan = vec3(0.32, 0.84, 1.0);
  return x < 0.5 ? mix(amber, lime, x * 2.0) : mix(lime, cyan, x * 2.0 - 1.0);
}

void main() {
  vec2 css = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y) / uDpr;
  vec2 view = uRes / uDpr;
  vec2 uv = css / view;
  vec3 col = ground(uv);
  float q = quiet(css);
  float live = uStrength * (1.0 - uQuietCut * q);

  // すりガラス：背景を拾う位置を細かく不揃いにずらす
  vec2 jit = (h22(floor(css * 0.7)) - 0.5) * uFrost * 7.0;
  vec2 fp = toFig(css + jit);
  vec2 fu = figUv(fp);
  vec4 fb = texture(uBlur, fu) * inside(fu);
  if (uGhost > 0.0) {
    // ゆっくりずれる 2 つ目の像を重ねて、輪郭を曖昧にする
    vec2 go = vec2(0.020 * sin(uTime * 0.53) + 0.008 * sin(uTime * 1.7), 0.010 * cos(uTime * 0.71));
    vec2 gu = figUv(fp + go);
    fb = mix(fb, texture(uBlur, gu) * inside(gu), 0.5 * uGhost);
  }
  // 人物の後ろの逆光（影を読ませるための明るい霧）
  float back = smoothstep(1.05, 0.0, length((fp - vec2(0.06, 0.42)) * vec2(0.80, 1.0)));
  col += vec3(0.045, 0.095, 0.20) * back * (0.55 + 0.45 * uSil) * (1.0 - 0.3 * q);
  col = mix(col, col * 0.22 + vec3(0.003, 0.006, 0.018), fb.g * uSil);
  float edge = clamp(fb.g * (1.0 - fb.g) * 4.0, 0.0, 1.0);
  col += vec3(0.16, 0.26, 0.48) * edge * edge * 0.22 * uSil;
  col += fb.r * vec3(0.30, 0.40, 0.62) * 0.55 * mix(0.6, 1.0, uSil);
  float gx = clamp((fp.x + 0.36) / 0.60, 0.0, 1.0);
  vec3 spec = spectral(gx);
  float glow = fb.b * (0.25 + fb.r * 1.2) * uChroma;
  col += spec * glow * 0.62 * (1.0 - 0.35 * q);

  // 文字のマス
  vec2 cid = floor(css / uCell);
  vec2 cc = (cid + 0.5) * uCell;
  vec2 lp = (css - cid * uCell) / uCell;
  vec2 cfp = toFig(cc);
  vec2 cfu = figUv(cfp);
  float cin = inside(cfu);
  vec4 fs = texture(uFig, cfu) * cin;
  vec4 fbc = texture(uBlur, cfu) * cin;
  float wv = waveBand(cc / view);
  float dec = 0.0;
  if (uDecode >= 0.0) {
    float front = 0.98 - uDecode * 1.55;
    float band = exp(-pow((cfp.y - front) / 0.05, 2.0));
    float passed = smoothstep(front - 0.02, front + 0.08, cfp.y) * (1.0 - smoothstep(0.55, 1.0, uDecode));
    dec = clamp(fbc.g * 1.4, 0.0, 1.0) * max(band * 1.2, passed * 0.85);
  }
  float lumc = max(fs.r, fbc.r * 0.8);
  float reveal = fs.b * smoothstep(0.04, 0.34, lumc) * uGlyph * (0.62 + 0.9 * wv);
  reveal = clamp(reveal + dec, 0.0, 1.0) * live;
  float tick = floor(uTime * 7.0 + h12(cid) * 17.0);
  float hf = h12(cid + tick * 0.137);
  float keep = step(0.22 * (1.0 - reveal), h12(cid * 1.7 + floor(uTime * 3.0 + h12(cid.yx) * 5.0)));
  float gi = clamp(floor(lumc * 7.0 + (hf - 0.5) * 1.6 + dec * 2.0), 0.0, 5.0);
  if (hf > 0.88) gi = 6.0 + step(0.94, hf);
  vec2 auv = vec2((gi + lp.x) / 8.0, lp.y);
  vec2 gdx = vec2(1.0 / (uCell.x * uDpr) / 8.0, 0.0);
  vec2 gdy = vec2(0.0, 1.0 / (uCell.y * uDpr));
  float ga = textureGrad(uAtlas, auv, gdx, gdy).r;
  // 縁ほど間引いて、四角い塊に見えないようにする
  float thr = h12(cid + 3.7);
  float gate = smoothstep(thr * 0.8, thr * 0.8 + 0.22, reveal);
  float gA = ga * gate * (0.5 + 0.5 * reveal) * keep;
  vec3 gcol = mix(vec3(0.90, 0.95, 1.0), spec, uTint * clamp(glow * 2.2 + dec * 0.3, 0.0, 1.0));
  col = mix(col, gcol * (0.78 + 0.5 * lumc), clamp(gA, 0.0, 1.0));

  // 点描（人物そのものを点の大きさで描く）
  if (uLattice > 0.0) {
    // 地の点（方眼のマス 1 つに 1 点）。人物の中では消える
    vec2 d = (lp - 0.5) * uCell;
    float bodyC = max(fbc.g, fs.g * 0.85);
    float dotA = smoothstep(1.05, 0.05, length(d));
    float a = (0.07 + 0.30 * wv * live) * uLattice * (1.0 - clamp(gA * 1.6, 0.0, 1.0));
    float inFig = 0.0;
    // 人物の点（マスの半分の細かさ。細い手足も点の列で読めるように）
    vec2 lc = uCell * 0.5;
    vec2 lid = floor(css / lc);
    vec2 llp = (css - lid * lc) / lc;
    vec2 lfu = figUv(toFig((lid + 0.5) * lc));
    float lin = inside(lfu);
    vec4 lfs = texture(uFig, lfu) * lin;
    vec4 lfb = texture(uBlur, lfu) * lin;
    float body = max(lfb.g * 0.45, lfs.g);
    inFig = clamp(body * 2.0, 0.0, 1.0);
    float lum2 = max(lfs.r, lfb.r * 0.8);
    float hh = h12(lid + 11.0);
    vec2 sway = vec2(sin(uTime * 1.3 + hh * 6.283), cos(uTime * 1.1 + hh * 4.1)) * 0.16 * uShimmer;
    vec2 d2 = (llp - 0.5 - sway) * lc;
    float r2 = mix(0.45, 1.75, clamp(lum2 * 1.3 + 0.25 + wv * 0.4 * live, 0.0, 1.0));
    float dot2 = smoothstep(r2 + 0.55, r2 - 0.35, length(d2));
    float flick = 1.0 - uShimmer * 0.55 * (0.5 + 0.5 * sin(uTime * 2.3 + hh * 6.283));
    // ところどころ溶けては戻る（形を曖昧にする）
    float melt = mix(1.0, 0.25 + 0.75 * smoothstep(0.30, 0.72, vnoise(lid * 0.09 + vec2(uTime * 0.13, -uTime * 0.21))), uShimmer);
    float a2 = body * (0.12 + 0.75 * lum2 + 0.25 * wv * live) * flick * melt * uLattice * (1.0 - clamp(gA * 1.6, 0.0, 1.0));
    a *= (1.0 - inFig) * (1.0 - 0.6 * q);
    a2 *= 1.0 - 0.6 * q;
    vec3 dc = mix(vec3(0.80, 0.88, 1.0), spec, glow * 0.8);
    col += dc * (dotA * a + dot2 * a2) * (0.55 + 0.45 * uStrength);
  }

  if (uGhost > 0.0) {
    // 透けた輪郭：はっきりした形の縁だけを細く光らせる（すりガラスのずれで揺れる）
    vec4 fsp = texture(uFig, fu) * inside(fu);
    float ce = clamp(fsp.g * (1.0 - fsp.g) * 4.0, 0.0, 1.0);
    vec2 go2 = vec2(0.020 * sin(uTime * 0.53) + 0.008 * sin(uTime * 1.7), 0.010 * cos(uTime * 0.71));
    vec2 gu2 = figUv(fp + go2);
    vec4 gsp = texture(uFig, gu2) * inside(gu2);
    float ce2 = clamp(gsp.g * (1.0 - gsp.g) * 4.0, 0.0, 1.0);
    float rimA = (ce * (0.07 + 0.38 * fsp.r) + ce2 * (0.04 + 0.20 * gsp.r)) * uGhost * (1.0 - 0.7 * q) * (0.6 + 0.4 * uStrength);
    col += vec3(0.62, 0.76, 1.0) * rimA;
    // 中身はごく薄く透ける
    col += vec3(0.05, 0.08, 0.16) * fsp.g * uGhost * 0.5 * (1.0 - 0.5 * q);
  }

  // 方眼（40px、波が通ると少し明るい）
  vec2 gf = fract((css + 1.0) / 40.0);
  vec2 gd = min(gf, 1.0 - gf) * 40.0;
  float line = smoothstep(1.0, 0.0, min(gd.x, gd.y));
  col += vec3(0.72, 0.82, 1.0) * line * (uGridA + 0.09 * wv * live) * (1.0 - 0.5 * q);

  // 粒：細かい点、にじんだ点、手前のぼけ、全体のざらつき
  float lightAmt = clamp(0.35 + fb.r * 1.2 + glow * 1.6 + wv * 0.4 * live, 0.0, 1.7);
  vec2 sp = css + vec2(uTime * 2.0, -uTime * 1.2) + uPar * 0.3;
  vec2 sc = floor(sp / 2.5);
  vec2 so = h22(sc) - 0.5;
  float sd = length(fract(sp / 2.5) - 0.5 - so * 0.4) * 2.5;
  float speck = step(1.0 - 0.034 * uGrain, h12(sc)) * smoothstep(0.9, 0.15, sd) * (0.25 + 0.75 * h12(sc + 7.1));
  vec2 sp2 = css + vec2(uTime * 4.0, -uTime * 2.5) + uPar * 0.8;
  vec2 sc2 = floor(sp2 / 7.0);
  vec2 c2 = (h22(sc2) * 0.6 + 0.2) * 7.0;
  float r2 = 1.1 + 1.9 * h12(sc2 + 1.9);
  float soft = step(1.0 - 0.06 * uGrain, h12(sc2 + 3.3)) * smoothstep(r2, 0.0, length(mod(sp2, 7.0) - c2));
  vec2 sp3 = css + vec2(uTime * 6.0, -uTime * 3.0) + uPar * 1.6;
  vec2 sc3 = floor(sp3 / 64.0);
  vec2 c3 = (h22(sc3 + 2.0) * 0.7 + 0.15) * 64.0;
  float r3 = 4.0 + 10.0 * h12(sc3 + 4.2);
  float bok = step(0.82, h12(sc3 + 9.1)) * smoothstep(r3, r3 * 0.2, length(mod(sp3, 64.0) - c3));
  col += vec3(0.80, 0.88, 1.0) * (speck * 0.30 + soft * 0.075 + bok * 0.05) * lightAmt * uGrain;
  col += (h12(css * 1.37 + fract(uTime * 0.731) * 91.0) - 0.5) * 0.02 * uGrain;

  col *= 1.0 - 0.26 * q;
  col *= 1.0 - uDim;
  o = vec4(col, 1.0);
}
`;

// 床の点（奥へ傾いた方眼の交点）。波の山で点が浮き、ところどころ文字に化ける
const FLOOR_COMMON = `
uniform vec2 uView;
uniform float uDpr;
uniform vec4 uFloor;   // 横の半幅, 手前 z, 奥 z, カメラの高さ
uniform vec2 uCam;     // カメラのずれ（x, y）
uniform float uPitch;
uniform float uFocal;
uniform vec2 uPP;      // 主点（CSS px）
uniform float uTime;
uniform float uWave;
uniform float uAmp;
uniform float uStrength;
uniform int uQuietN;
uniform vec4 uQuiet[8];
uniform float uQuietCut;
uniform vec4 uRipple;  // x, z, 経過秒, 有効

vec3 floorPoint(vec2 g, out float band) {
  float x = (g.x * 2.0 - 1.0) * uFloor.x;
  float z = mix(uFloor.y, uFloor.z, g.y);
  float s = g.x * 0.55 + (1.0 - g.y) * 0.45 + 0.04 * sin(g.y * 9.0 + uTime * 0.3);
  band = uWave < 0.0 ? 0.0 : exp(-pow((s - mix(-0.12, 1.12, uWave)) / 0.12, 2.0));
  float y = uAmp * band + 0.025 * sin(x * 0.9 + uTime * 0.6) * sin(z * 0.7 - uTime * 0.4);
  if (uRipple.w > 0.0) {
    float dist = length(vec2(x, z) - uRipple.xy);
    float ring = exp(-pow((dist - uRipple.z * 7.0) / 0.6, 2.0)) * (1.0 - smoothstep(0.6, 1.8, uRipple.z));
    y += ring * 0.22;
    band = max(band, ring * 0.9);
  }
  return vec3(x, y, z);
}

vec3 project(vec3 w) {
  vec3 rel = w - vec3(uCam.x, uFloor.w + uCam.y, 0.0);
  float cp = cos(uPitch), sp = sin(uPitch);
  float cy = rel.y * cp + rel.z * sp;
  float cz = -rel.y * sp + rel.z * cp;
  return vec3(uPP.x + uFocal * rel.x / cz, uPP.y - uFocal * cy / cz, cz);
}

float quietAt(vec2 p) {
  float q = 0.0;
  for (int i = 0; i < 8; i++) {
    if (i >= uQuietN) break;
    vec4 r = uQuiet[i];
    vec2 d = max(r.xy - p, p - (r.xy + r.zw));
    q = max(q, smoothstep(30.0, -6.0, max(d.x, d.y)));
  }
  return q;
}

vec4 toClip(vec2 css) { vec2 n = css / uView * 2.0 - 1.0; return vec4(n.x, -n.y, 0.0, 1.0); }
`;

export const VERT_FLOOR = `${HEAD}
layout(location = 0) in vec2 aGrid;
layout(location = 1) in float aSeed;
${FLOOR_COMMON}
uniform float uAlpha;
uniform float uDot;
out float vA;
out float vGlyph;
out float vGi;
float hs(float n) { return fract(sin(n * 91.345) * 47453.5453); }
void main() {
  float band;
  vec3 w = floorPoint(aGrid, band);
  vec3 s = project(w);
  if (s.z < 0.2) { gl_Position = vec4(2.0, 2.0, 0.0, 1.0); gl_PointSize = 0.0; vA = 0.0; return; }
  float depth = 1.0 - smoothstep(uFloor.y, uFloor.z, s.z);
  float q = quietAt(s.xy);
  float size = clamp(0.02 * uFocal / s.z, 1.3, 5.0) * uDot * (1.0 + band * 0.8);
  float glyph = step(0.62, band) * step(0.72, aSeed) * step(s.z, 11.0);
  vGlyph = glyph;
  vGi = floor(mod(aSeed * 37.0 + floor(uTime * 6.0 + aSeed * 13.0), 6.0));
  if (glyph > 0.5) size = max(size, clamp(0.11 * uFocal / s.z, 7.0, 12.0));
  vA = pow(depth, 0.6) * (0.38 + 0.62 * band) * uAlpha * uStrength * (1.0 - uQuietCut * 0.85 * q);
  gl_Position = toClip(s.xy);
  gl_PointSize = size * uDpr;
}
`;

export const FRAG_POINTS = `${HEAD}
in float vA;
in float vGlyph;
in float vGi;
out vec4 o;
uniform sampler2D uAtlas;
void main() {
  vec2 pc = gl_PointCoord;
  float a;
  if (vGlyph > 0.5) {
    float gx = (pc.x - 0.5) / 0.75 + 0.5;
    a = (gx < 0.0 || gx > 1.0) ? 0.0 : texture(uAtlas, vec2((vGi + gx) / 8.0, pc.y)).r;
  } else {
    a = smoothstep(0.5, 0.12, length(pc - 0.5));
  }
  a *= vA;
  o = vec4(vec3(0.86, 0.92, 1.0) * a, a);
}
`;

// 交換 QR の量子集合。粒は QR の「明るいマス」になり、暗いマスは隙間として残る
export const VERT_QR = `${HEAD}
layout(location = 0) in vec2 aStart;   // 床の位置 0..1（再発行ではパネル内の位置）
layout(location = 1) in vec2 aTarget;  // パネル内のマスの中心 0..1（y は下向き）
layout(location = 2) in vec2 aSeed;
${FLOOR_COMMON}
uniform float uT;
uniform float uMode;      // 0 = 床から集合、1 = 再発行（パネルの中で組み直す）
uniform vec2 uPanelC;
uniform float uPanelS;
uniform float uMod;
uniform mat3 uPR;
uniform float uPZ;
uniform float uPersp;
uniform float uScan0;
uniform float uScanDur;
uniform float uFade;
out float vA;
out float vSq;
out vec3 vC;

vec3 panel(vec2 t) {
  vec3 p = uPR * vec3((t - 0.5) * uPanelS, 0.0);
  p.z += uPZ;
  float k = uPersp / (uPersp - p.z);
  return vec3(uPanelC + p.xy * k, k);
}
float easeOut(float x) { return 1.0 - pow(1.0 - x, 3.0); }
float easeInOut(float x) { return x < 0.5 ? 4.0 * x * x * x : 1.0 - pow(-2.0 * x + 2.0, 3.0) / 2.0; }

void main() {
  vec3 target = panel(aTarget);
  float collapseAt = uScan0 + aTarget.y * uScanDur + (aSeed.y - 0.5) * 0.04;
  float c = smoothstep(collapseAt - 0.06, collapseAt + 0.04, uT);
  float ang = aSeed.x * 6.2831 + uT * (2.0 + aSeed.y * 3.0);
  float amp = (uMode > 0.5 ? 22.0 : 46.0) * (0.4 + aSeed.y) * (1.0 - c);
  vec2 ghost = target.xy + vec2(cos(ang), sin(ang * 1.3)) * amp;
  vec2 pos;
  if (uMode > 0.5) {
    vec3 st = panel(aStart);
    float u = easeInOut(clamp(uT / max(collapseAt, 0.05), 0.0, 1.0));
    pos = mix(st.xy, ghost, u);
  } else {
    float band;
    vec3 sw = project(floorPoint(aStart, band) + vec3(0.0, 0.0, 0.0));
    vec2 start = sw.xy;
    float lift = easeOut(clamp(uT / 0.3, 0.0, 1.0));
    vec2 lifted = start - vec2(0.0, 26.0 + 40.0 * aSeed.y) * lift;
    float u = easeInOut(clamp((uT - 0.28 - aSeed.x * 0.14) / 0.78, 0.0, 1.0));
    vec2 dir = ghost - lifted;
    vec2 nrm = normalize(vec2(-dir.y, dir.x) + 1e-4);
    pos = mix(lifted, ghost, u) + nrm * sin(u * 3.14159) * (aSeed.y - 0.5) * 160.0;
  }
  pos = mix(pos, target.xy, c);
  float flicker = 0.45 + 0.55 * step(0.35, fract(sin(dot(aSeed, vec2(12.9898, 78.233)) + floor(uT * 18.0)) * 43758.5453));
  vA = mix(flicker, 1.0, c) * uFade;
  vSq = c;
  vC = mix(vec3(0.78, 0.93, 1.0), vec3(0.93, 0.95, 0.985), c);
  float modPx = uMod * target.z;
  gl_PointSize = mix(3.4 + 1.6 * aSeed.y, modPx + 0.9, c) * uDpr;
  gl_Position = toClip(pos);
}
`;

export const FRAG_QR = `${HEAD}
in float vA;
in float vSq;
in vec3 vC;
out vec4 o;
void main() {
  float rd = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
  float a = mix(rd, 1.0, step(0.5, vSq)) * vA;
  o = vec4(vC * a, a);
}
`;
