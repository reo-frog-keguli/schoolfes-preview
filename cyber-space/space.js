// 背景の空間（試作・素の WebGL2・依存なし）
//
// 1 枚の canvas に、紺の地・ぼけた人物（ハッカーの気配）・光の当たる所だけの文字・すりガラスの粒・
// 奥へ傾いた床の点（ドットマトリックスウェーブ）を描く。交換 QR の量子集合と、正解の全身復号もここで描く。
//
// 方針（cdesignls.design.md「背景の空間」）
// - 常に動くのはこの空間 1 つ。読む所（quiet）の下では文字と波を止めて暗くする
// - 多色は人物を照らすぼけた光だけ。点・線・文字は白
// - 動きを減らす設定では静止画 1 枚。タブが裏のときは描かない
import * as S from './shaders.js';

const FIG_BOX = [-0.70, -0.52, 1.40, 1.52];
const FIG_RES = [240, 260];
const GLYPHS = ['·', '+', '=', '*', 't', '2', '0', '1'];
const WAVE_DUR = 4.2;
const WAVE_REST = 1.2;
const DECODE_DUR = 1.5;

// 案ごとの構図と強さ。y・x は画面に対する割合、scale は人物 1 単位の高さ（画面の高さに対する割合）
export const VARIANTS = {
  a: {
    name: '観測室',
    note: '動画に最も近い。大きくぼけた人物が右奥にいて、顔と胸だけ文字が浮く。床は足元に薄く',
    fig: { x: 0.75, y: 0.34, scale: 0.95 }, figM: { x: 0.72, y: 0.60, scale: 0.46 },
    floor: { horizon: 0.80, horizonM: 0.84, pitch: 0.10, camY: 1.0, xHalf: 11, zn: 1.4, zf: 24, nx: 120, nz: 44, alpha: 0.55, amp: 0.24, dot: 1 },
    glyph: 0.95, lattice: 0, sil: 0.82, chroma: 1, blur: 2.3, grain: 1, frost: 1, grid: 0.045,
  },
  b: {
    name: 'データの床',
    note: '空間が主役。地平線を高くして床の点が波打ち、人物は霧の向こうに小さく立つ',
    fig: { x: 0.80, y: 0.22, scale: 0.58 }, figM: { x: 0.72, y: 0.16, scale: 0.34 },
    floor: { horizon: 0.40, horizonM: 0.36, pitch: 0.30, camY: 1.4, xHalf: 14, zn: 1.2, zf: 28, nx: 140, nz: 80, alpha: 0.95, amp: 0.42, dot: 1.15 },
    glyph: 0.8, lattice: 0, sil: 0.7, chroma: 0.85, blur: 1.8, grain: 0.85, frost: 0.8, grid: 0.03,
  },
  c: {
    name: '点描の人物',
    note: 'グリッドウェーブの延長。痩せた化け物の影を方眼の点で描き、二重にぶれて揺れる。顔と指先だけ文字に変わる',
    fig: { x: 0.84, y: 0.30, scale: 0.62 }, figM: { x: 0.70, y: 0.52, scale: 0.42 },
    floor: { horizon: 0.86, horizonM: 0.88, pitch: 0.08, camY: 1.0, xHalf: 11, zn: 1.4, zf: 24, nx: 100, nz: 34, alpha: 0.35, amp: 0.2, dot: 0.9 },
    glyph: 0.9, lattice: 1, sil: 0.24, chroma: 0.75, blur: 1.5, grain: 0.75, frost: 0.9, grid: 0.03,
    monster: 1, ghost: 0.7, shimmer: 1,
  },
};

const SCREENS = {
  home: { strength: 1, quietCut: 0.45, dim: 0 },
  question: { strength: 0.62, quietCut: 0.92, dim: 0.06 },
  qr: { strength: 0.9, quietCut: 0.7, dim: 0 },
};

export const reducedMotion = () =>
  document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

const easeOut3 = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut3 = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x) => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;

// 結果はすぐ確かめない（KHR_parallel_shader_compile があれば、組み立ては裏で進み、画面は固まらない）
function compile(gl, vs, fs) {
  const make = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const p = gl.createProgram();
  const shaders = [make(gl.VERTEX_SHADER, vs), make(gl.FRAGMENT_SHADER, fs)];
  for (const s of shaders) gl.attachShader(p, s);
  gl.linkProgram(p);
  p.check = () => {
    if (gl.getProgramParameter(p, gl.LINK_STATUS)) return;
    const log = shaders.map((s) => gl.getShaderInfoLog(s)).join(' / ') || gl.getProgramInfoLog(p);
    throw new Error(log || 'link');
  };
  const cache = new Map();
  p.u = (name) => {
    if (!cache.has(name)) cache.set(name, gl.getUniformLocation(p, name));
    return cache.get(name);
  };
  return p;
}

function target(gl, w, h) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return { tex, fb, w, h };
}

async function glyphAtlas(gl) {
  const cw = 48;
  const ch = 64;
  const c = document.createElement('canvas');
  c.width = cw * GLYPHS.length;
  c.height = ch;
  try {
    await Promise.race([
      document.fonts.load('500 46px "M PLUS 1 Code"', GLYPHS.join('')),
      new Promise((r) => setTimeout(r, 1500)),
    ]);
  } catch { /* 書体が無くても等幅の代替で描く */ }
  const x = c.getContext('2d');
  x.fillStyle = '#000';
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '500 46px "M PLUS 1 Code", ui-monospace, monospace';
  GLYPHS.forEach((g, i) => x.fillText(g, i * cw + cw / 2, ch / 2 + 2));
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

// CSS の rotateX(a) rotateY(b)（y は下向き、z は手前）を GLSL の mat3（列優先）に
function panelRotation(rxDeg, ryDeg) {
  const a = (rxDeg * Math.PI) / 180;
  const b = (ryDeg * Math.PI) / 180;
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  // Rx · Ry（行優先）
  const m = [
    [cb, 0, sb],
    [sa * sb, ca, -sa * cb],
    [-ca * sb, sa, ca * cb],
  ];
  return new Float32Array([m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]]);
}

export function createSpace(canvas, options = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true, powerPreference: 'default' });
  if (!gl) return null;

  const prog = {
    fig: compile(gl, S.VERT_FULL, S.FRAG_FIGURE),
    blur: compile(gl, S.VERT_FULL, S.FRAG_BLUR),
    main: compile(gl, S.VERT_FULL, S.FRAG_MAIN),
    floor: compile(gl, S.VERT_FLOOR, S.FRAG_POINTS),
    qr: compile(gl, S.VERT_QR, S.FRAG_QR),
  };
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  let ready = false;
  function checkReady() {
    const list = Object.values(prog);
    if (parallel && !list.every((p) => gl.getProgramParameter(p, parallel.COMPLETION_STATUS_KHR))) return false;
    for (const p of list) p.check();
    ready = true;
    return true;
  }
  const rt = { fig: target(gl, ...FIG_RES), tmp: target(gl, ...FIG_RES), blur: target(gl, ...FIG_RES) };
  const emptyVao = gl.createVertexArray();
  // 文字の画像ができるまでは空の画像で描き始める（書体の読み込みを待って画面が黒いままにならないように）
  let atlas = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlas);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));

  const st = {
    variant: options.variant in VARIANTS ? options.variant : 'a',
    knobs: { chroma: 1, grain: 1, blur: 1, tint: 0.3, fpsCap: 60, maxDpr: 1.5, ...(options.knobs || {}) },
    screen: 'home',
    strength: 1, strengthTo: 1, quietCut: 0.45, quietCutTo: 0.45, dim: 0, dimTo: 0,
    quiet: new Float32Array(32), quietN: 0,
    par: [0, 0], parTo: [0, 0],
    time: 2.4, frozen: false,
    decodeAt: -1, rippleAt: -1,
    qr: null,
    W: 1, H: 1, dpr: 1, figXf: [0, 0, 1], floorU: null,
    fps: 0, frameMs: [],
  };

  let floorVao = null;
  let floorCount = 0;
  function buildFloor() {
    const f = VARIANTS[st.variant].floor;
    const data = new Float32Array(f.nx * f.nz * 3);
    let k = 0;
    for (let j = 0; j < f.nz; j++) {
      for (let i = 0; i < f.nx; i++) {
        data[k++] = i / (f.nx - 1);
        data[k++] = j / (f.nz - 1);
        data[k++] = Math.random();
      }
    }
    if (floorVao) gl.deleteVertexArray(floorVao);
    floorVao = gl.createVertexArray();
    gl.bindVertexArray(floorVao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8);
    gl.bindVertexArray(null);
    floorCount = f.nx * f.nz;
  }

  function layout() {
    const v = VARIANTS[st.variant];
    const W = innerWidth;
    const H = innerHeight;
    const mobile = W < 700;
    st.W = W;
    st.H = H;
    st.dpr = Math.min(devicePixelRatio || 1, st.knobs.maxDpr);
    canvas.width = Math.round(W * st.dpr);
    canvas.height = Math.round(H * st.dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    const f = mobile ? v.figM : v.fig;
    const unit = f.scale * H;
    st.figXf = [f.x * W, f.y * H + 0.62 * unit, unit];
    const fl = v.floor;
    const focal = 1.1 * H;
    const horizon = (mobile ? fl.horizonM : fl.horizon) * H;
    st.floorU = {
      floor: [fl.xHalf * Math.max(1, W / H), fl.zn, fl.zf, fl.camY],
      pitch: fl.pitch, focal, pp: [W / 2, horizon + focal * Math.tan(fl.pitch)],
      amp: fl.amp, alpha: fl.alpha, dot: fl.dot,
    };
    st.cell = mobile ? [10, 40 / 3] : [12, 16];
    kick();
  }

  // 床の uniform（床の点と QR の粒で共用）
  function floorUniforms(p, waveV) {
    const u = st.floorU;
    gl.uniform2f(p.u('uView'), st.W, st.H);
    gl.uniform1f(p.u('uDpr'), st.dpr);
    gl.uniform4f(p.u('uFloor'), ...u.floor);
    gl.uniform2f(p.u('uCam'), st.par[0] * 0.35, -st.par[1] * 0.12);
    gl.uniform1f(p.u('uPitch'), u.pitch);
    gl.uniform1f(p.u('uFocal'), u.focal);
    gl.uniform2f(p.u('uPP'), ...u.pp);
    gl.uniform1f(p.u('uTime'), st.time);
    gl.uniform1f(p.u('uWave'), waveV);
    gl.uniform1f(p.u('uAmp'), u.amp);
    gl.uniform1f(p.u('uStrength'), st.strength);
    gl.uniform1i(p.u('uQuietN'), st.quietN);
    gl.uniform4fv(p.u('uQuiet[0]'), st.quiet);
    gl.uniform1f(p.u('uQuietCut'), st.quietCut);
    const age = st.rippleAt >= 0 ? st.time - st.rippleAt : -1;
    if (age >= 0 && age < 2) gl.uniform4f(p.u('uRipple'), 0, u.floor[1] + (u.floor[2] - u.floor[1]) * 0.25, age, 1);
    else gl.uniform4f(p.u('uRipple'), 0, 0, 0, 0);
  }

  function wavePhase() {
    if (reducedMotion()) return 0.45;
    const t = st.time % (WAVE_DUR + WAVE_REST);
    if (t > WAVE_DUR) return -1;
    const p = t / WAVE_DUR;
    return -(Math.cos(Math.PI * p) - 1) / 2;
  }

  function draw(now) {
    const v = VARIANTS[st.variant];
    const k = st.knobs;
    const waveV = wavePhase();
    const t = st.time;
    // 1. 人物
    gl.disable(gl.BLEND);
    gl.bindVertexArray(emptyVao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, rt.fig.fb);
    gl.viewport(0, 0, ...FIG_RES);
    gl.useProgram(prog.fig);
    gl.uniform4f(prog.fig.u('uBox'), ...FIG_BOX);
    gl.uniform1f(prog.fig.u('uHead'), 0.022 * Math.sin(t * 0.37) + 0.012 * Math.sin(t * 0.13 + 1));
    gl.uniform1f(prog.fig.u('uBreath'), Math.sin((t * Math.PI * 2) / 7));
    gl.uniform1f(prog.fig.u('uTime'), t);
    gl.uniform1f(prog.fig.u('uMonster'), v.monster || 0);
    gl.uniform2f(prog.fig.u('uRes'), ...FIG_RES);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 2. ぼかし（縦横 2 回ずつ）
    gl.useProgram(prog.blur);
    const spread = (v.blur * k.blur * FIG_RES[0]) / 176;
    const passes = [
      [rt.fig, rt.tmp, [spread / FIG_RES[0], 0]],
      [rt.tmp, rt.blur, [0, spread / FIG_RES[1]]],
      [rt.blur, rt.tmp, [spread / FIG_RES[0], 0]],
      [rt.tmp, rt.blur, [0, spread / FIG_RES[1]]],
    ];
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(prog.blur.u('uTex'), 0);
    for (const [src, dst, dir] of passes) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform2f(prog.blur.u('uDir'), ...dir);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // 3. 合成
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    const m = prog.main;
    gl.useProgram(m);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, rt.fig.tex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, rt.blur.tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, atlas);
    gl.uniform1i(m.u('uFig'), 0);
    gl.uniform1i(m.u('uBlur'), 1);
    gl.uniform1i(m.u('uAtlas'), 2);
    gl.uniform2f(m.u('uRes'), canvas.width, canvas.height);
    gl.uniform1f(m.u('uDpr'), st.dpr);
    gl.uniform1f(m.u('uTime'), t);
    gl.uniform4f(m.u('uBox'), ...FIG_BOX);
    gl.uniform3f(m.u('uFigXf'), ...st.figXf);
    gl.uniform2f(m.u('uPar'), -st.par[0] * 16, -st.par[1] * 10);
    gl.uniform2f(m.u('uCell'), ...st.cell);
    gl.uniform1f(m.u('uWave'), waveV);
    gl.uniform1f(m.u('uStrength'), st.strength);
    gl.uniform1f(m.u('uDim'), st.dim);
    gl.uniform1f(m.u('uChroma'), v.chroma * k.chroma);
    gl.uniform1f(m.u('uTint'), k.tint);
    gl.uniform1f(m.u('uGrain'), v.grain * k.grain);
    gl.uniform1f(m.u('uFrost'), v.frost);
    gl.uniform1f(m.u('uGlyph'), v.glyph);
    gl.uniform1f(m.u('uLattice'), v.lattice);
    gl.uniform1f(m.u('uSil'), v.sil);
    const dec = st.decodeAt >= 0 ? (t - st.decodeAt) / DECODE_DUR : -1;
    gl.uniform1f(m.u('uDecode'), dec >= 0 && dec <= 1 ? dec : -1);
    gl.uniform1f(m.u('uQuietCut'), st.quietCut);
    gl.uniform1i(m.u('uQuietN'), st.quietN);
    gl.uniform4fv(m.u('uQuiet[0]'), st.quiet);
    gl.uniform1f(m.u('uGridA'), v.grid);
    gl.uniform1f(m.u('uGhost'), v.ghost || 0);
    gl.uniform1f(m.u('uShimmer'), v.shimmer || 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 4. 床の点
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const f = prog.floor;
    gl.useProgram(f);
    floorUniforms(f, waveV);
    gl.uniform1f(f.u('uAlpha'), st.floorU.alpha * (1 - st.dim));
    gl.uniform1f(f.u('uDot'), st.floorU.dot);
    gl.uniform1i(f.u('uAtlas'), 2);
    gl.bindVertexArray(floorVao);
    gl.drawArrays(gl.POINTS, 0, floorCount);
    // 5. 交換 QR の粒
    if (st.qr) drawQR(now, waveV);
    gl.bindVertexArray(null);
  }

  // ---- 交換 QR ----
  function drawQR(now, waveV) {
    const q = st.qr;
    if (q.start == null) q.start = now;
    const t = Math.min((now - q.start) / 1000, q.dur);
    let rx = 0, ry = 0, z = 0;
    if (q.mode === 'full') {
      if (t < 1.1) {
        const e = easeOut3(t / 1.1);
        z = lerp(-1100, -240, e); ry = lerp(36, 14, e); rx = lerp(20, 7, e);
      } else if (t < 1.4) {
        const e = (t - 1.1) / 0.3;
        z = lerp(-240, -220, e); ry = lerp(14, 12, e); rx = lerp(7, 6, e);
      } else {
        const e = easeInOut3(clamp01((t - 1.4) / 0.4));
        z = lerp(-220, 0, e); ry = lerp(12, 0, e); rx = lerp(6, 0, e);
      }
    }
    if (!q.done) q.onPose?.({ t, rx, ry, z, persp: q.persp });
    const p = prog.qr;
    gl.useProgram(p);
    floorUniforms(p, waveV);
    gl.uniform1f(p.u('uT'), t);
    gl.uniform1f(p.u('uMode'), q.mode === 'full' ? 0 : 1);
    gl.uniform2f(p.u('uPanelC'), q.cx, q.cy);
    gl.uniform1f(p.u('uPanelS'), q.size);
    gl.uniform1f(p.u('uMod'), q.size / q.n);
    gl.uniformMatrix3fv(p.u('uPR'), false, panelRotation(rx, ry));
    gl.uniform1f(p.u('uPZ'), z);
    gl.uniform1f(p.u('uPersp'), q.persp);
    gl.uniform1f(p.u('uScan0'), q.scan0);
    gl.uniform1f(p.u('uScanDur'), q.scanDur);
    gl.uniform1f(p.u('uFade'), q.fade);
    gl.bindVertexArray(q.vao);
    gl.drawArrays(gl.POINTS, 0, q.count);
    if (t >= q.dur && !q.done) {
      q.done = true;
      q.resolve();
    }
  }

  // matrix: boolean[][]（暗いマス）。rect: パネルの中身の矩形（変形なしの CSS px）。粒は明るいマスになる
  function assembleQR({ matrix, rect, pad = 4, mode = 'full', persp = 900, onPose }) {
    clearQR();
    const size = matrix.length;
    const n = size + pad * 2;
    const data = [];
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const mi = i - pad;
        const mj = j - pad;
        const dark = mi >= 0 && mj >= 0 && mi < size && mj < size && matrix[mj][mi];
        if (dark) continue;
        const start = mode === 'full' ? [0.04 + Math.random() * 0.92, Math.random() * 0.42] : [Math.random(), Math.random()];
        data.push(...start, (i + 0.5) / n, (j + 0.5) / n, Math.random(), Math.random());
      }
    }
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    for (let a = 0; a < 3; a++) {
      gl.enableVertexAttribArray(a);
      gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 24, a * 8);
    }
    gl.bindVertexArray(null);
    const full = mode === 'full';
    let resolve;
    const done = new Promise((r) => (resolve = r));
    st.qr = {
      vao, buf, count: data.length / 6, n, size: rect.width, cx: rect.left + rect.width / 2, cy: rect.top + rect.height / 2,
      mode, persp, onPose, start: null, dur: full ? 1.8 : 0.6,
      scan0: full ? 1.08 : 0.2, scanDur: full ? 0.3 : 0.3, fade: 1, done: false, resolve,
    };
    kick(true);
    return done;
  }

  function clearQR() {
    if (!st.qr) return;
    gl.deleteVertexArray(st.qr.vao);
    gl.deleteBuffer(st.qr.buf);
    st.qr = null;
  }

  // 仕上がった QR（HTML 側）が見えたあとに粒を消す
  function releaseQR(ms = 160) {
    const q = st.qr;
    if (!q) return;
    const t0 = performance.now();
    q.fadeOut = () => {
      q.fade = 1 - clamp01((performance.now() - t0) / ms);
      if (q.fade <= 0) clearQR();
    };
    kick(true);
  }

  // ---- 進行 ----
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let running = true;
  let forceFrames = 0;

  function busy() {
    return !!st.qr || (st.decodeAt >= 0 && st.time - st.decodeAt < DECODE_DUR) || Math.abs(st.dim - st.dimTo) > 0.002 || Math.abs(st.strength - st.strengthTo) > 0.002;
  }

  function tick(now) {
    raf = 0;
    if (!running || !atlas) return;
    if (!ready) {
      try {
        if (!checkReady()) {
          raf = requestAnimationFrame(tick);
          return;
        }
      } catch (error) {
        running = false;
        console.warn('背景の空間を描けないため、静止した地に切り替えます', error);
        options.onLost?.(error);
        return;
      }
    }
    const cap = reducedMotion() ? 60 : st.knobs.fpsCap;
    if (now - lastDraw < 1000 / cap - 2 && cap < 60) {
      raf = requestAnimationFrame(tick);
      return;
    }
    const dt = Math.min(0.05, last ? (now - last) / 1000 : 0.016);
    if (last) {
      st.frameMs.push(now - last);
      if (st.frameMs.length > 90) st.frameMs.shift();
    }
    last = now;
    lastDraw = now;
    const still = reducedMotion();
    if (!st.frozen && !still) st.time += dt;
    const a = still ? 1 : 1 - Math.pow(0.001, dt);
    st.strength = lerp(st.strength, st.strengthTo, a);
    st.dim = lerp(st.dim, st.dimTo, a);
    st.quietCut = lerp(st.quietCut, st.quietCutTo, a);
    const drift = still ? [0, 0] : [0.12 * Math.sin(st.time * 0.11), 0.08 * Math.sin(st.time * 0.07 + 1)];
    const pa = still ? 1 : 1 - Math.pow(0.04, dt);
    st.par[0] = lerp(st.par[0], st.parTo[0] + drift[0], pa);
    st.par[1] = lerp(st.par[1], st.parTo[1] + drift[1], pa);
    st.qr?.fadeOut?.();
    draw(now);
    options.onFrame?.(st);
    const keep = !document.hidden && (forceFrames-- > 0 || busy() || (!st.frozen && !still));
    if (keep) raf = requestAnimationFrame(tick);
    else last = 0;
  }

  function kick(force = false) {
    if (force) forceFrames = Math.max(forceFrames, 3);
    else forceFrames = Math.max(forceFrames, 1);
    if (!raf && running && atlas && !paused) raf = requestAnimationFrame(tick);
  }

  // canvas を隠している間（スタッフ画面など）は描かない
  let paused = false;
  function setPaused(value) {
    paused = !!value;
    if (paused) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    } else kick(true);
  }

  // ---- 外から使う操作 ----
  function setScreen(name) {
    const s = SCREENS[name] || SCREENS.home;
    st.screen = name;
    st.strengthTo = s.strength;
    st.quietCutTo = s.quietCut;
    st.dimTo = s.dim;
    st.frozen = false;
    if (name !== 'qr') clearQR();
    kick(true);
  }

  function setQuiet(rects) {
    st.quiet.fill(0);
    let n = 0;
    for (const r of rects) {
      if (n >= 8 || !r || r.width <= 0 || r.height <= 0) continue;
      st.quiet.set([r.left, r.top, r.width, r.height], n * 4);
      n++;
    }
    st.quietN = n;
    kick();
  }

  function setVariant(name) {
    if (!(name in VARIANTS)) return;
    st.variant = name;
    buildFloor();
    layout();
  }

  function setKnobs(next) {
    Object.assign(st.knobs, next);
    if ('maxDpr' in next) layout();
    kick(true);
  }

  function decode() {
    if (reducedMotion()) return;
    st.decodeAt = st.time;
    st.rippleAt = st.time;
    kick(true);
  }

  // QR を見せている間は背景を止めて暗くする
  function settle({ dim = 0.42 } = {}) {
    st.dimTo = dim;
    st.strengthTo = 0.5;
    st.frozen = true;
    kick(true);
  }

  function pointer(x, y) {
    st.parTo = [(x / st.W - 0.5) * 2, (y / st.H - 0.5) * 2];
    kick();
  }

  const onResize = () => layout();
  const onVisibility = () => {
    if (document.hidden) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    } else kick(true);
  };
  const onLost = (e) => {
    e.preventDefault();
    running = false;
    options.onLost?.();
  };
  addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibility);
  canvas.addEventListener('webglcontextlost', onLost);

  buildFloor();
  layout();
  glyphAtlas(gl).then((tex) => {
    gl.deleteTexture(atlas);
    atlas = tex;
    kick(true);
  });

  return {
    state: st,
    variants: VARIANTS,
    setScreen, setQuiet, setVariant, setKnobs, decode, assembleQR, releaseQR, clearQR, settle, pointer, setPaused,
    refresh: () => kick(true),
    fps() {
      const a = st.frameMs;
      if (!a.length) return { avg: 0, p99: 0 };
      const s = [...a].sort((x, y) => x - y);
      const mean = a.reduce((x, y) => x + y, 0) / a.length;
      return { avg: 1000 / mean, worst: s[s.length - 1], p99: s[Math.floor(s.length * 0.99)] };
    },
    destroy() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onLost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
