// グリッドの線に沿って光を流す（試作・依存なし・Canvas 2D）。
// 背景の CSS グリッド（cell px ごと、offset px ずらし、太さ 1px）の線にぴったり重ねて描く。
//
// モード
//   streak : 光の筋。左上から右下へ、緩急をつけて線の上を走る（横線は右へ、縦線は下へ）
//   wave   : グリッドウェーブ。斜めの帯が通る所だけ、線が面で明るくなる
//   scan   : スキャンライン。横一線の光が上から下へ通り、縦線に当たった所が光る
//   off    : 常時の動きなし（ripple だけ使う）
// ripple(x, y) : リップル。指定した点（最寄りの交点）から、線に沿って菱形の波紋が広がる
//
// 動きを減らす設定（OS の prefers-reduced-motion、または html[data-motion=reduced]）では何も描かない。
// 休みの間は描画ループ自体を止める（電池のため）。

const EASE = {
  // ゆっくり出て、途中で速く、最後にまたゆっくり（既定）。止まって見える時間が出ないよう一定の速さを少し混ぜる
  io: (u) => 0.3 * u + 0.7 * (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2),
  // 急に出て、長く減速する
  surge: (u) => 0.2 * u + 0.8 * (1 - Math.pow(1 - u, 4)),
  // ゆるい正弦
  sine: (u) => -(Math.cos(Math.PI * u) - 1) / 2,
  // 一定
  linear: (u) => u,
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const reducedNow = () =>
  document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;

// 線ごと・周回ごとに決まる疑似乱数（0〜1）。同じ線は同じ周回の間ずっと同じ値
function rnd(a, b, c) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const DEFAULTS = {
  host: null, // null なら画面全体（position: fixed）。要素を渡すとその中に敷く
  cell: 40,
  offset: -1,
  mode: 'streak',
  rgb: [196, 214, 255], // 冷たい白（環境の光）。橙は「信号」用に取っておく
  intensity: 1,
  ease: 'io',
  dur: 3400, // 1 回の通過にかける時間
  rest: 1100, // 次の通過までの休み
  varyWave: false, // wave の曲がり方・幅・明るさを通過ごとに変える
  density: 0.55, // 光る線の割合（streak）
  wobble: 56, // 波面の揺れ（px）。隣の線となめらかにつながる
  spread: 0.08, // 線ごとの出遅れの幅（1 回の時間に対する割合）
  veil: 0.12, // 前線の後ろを淡く照らす帯の明るさ（0 で無し）
  quiet: null, // 光を弱める要素（問題文など）のセレクタ
  quietCut: 0.78, // そこでどれだけ消すか（0〜1）
  z: null,
};

export function gridLight(options = {}) {
  const o = { ...DEFAULTS, ...options };
  const host = o.host;
  const cv = document.createElement('canvas');
  cv.className = 'amb gl-canvas';
  cv.setAttribute('aria-hidden', 'true');
  Object.assign(
    cv.style,
    host
      ? { position: 'absolute', inset: '0', width: '100%', height: '100%', zIndex: o.z ?? '0' }
      : { position: 'fixed', inset: '0', width: '100vw', height: '100vh', zIndex: o.z ?? '-1' },
    { pointerEvents: 'none', display: 'block' },
  );
  (host || document.body).prepend(cv);
  const ctx = cv.getContext('2d');

  let W = 0,
    H = 0;
  const resize = () => {
    const r = host ? host.getBoundingClientRect() : { width: innerWidth, height: innerHeight };
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    cv.width = Math.max(1, Math.round(W * dpr));
    cv.height = Math.max(1, Math.round(H * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  };
  let dirty = true;
  resize();
  const ro = new ResizeObserver(resize);
  ro.observe(host || document.documentElement);
  addEventListener('resize', resize);

  const col = (a) => `rgba(${o.rgb[0]},${o.rgb[1]},${o.rgb[2]},${a})`;
  const colOf = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;

  // 画面上に見えているグリッド線（横 / 縦）を、線の番号つきで返す
  const lines = () => {
    const sx = host ? 0 : scrollX;
    const sy = host ? 0 : scrollY;
    const base = o.offset + 0.5;
    const out = { h: [], v: [] };
    for (let k = Math.ceil((sy - base) / o.cell); ; k++) {
      const y = k * o.cell + base - sy;
      if (y > H) break;
      out.h.push([k, y]);
    }
    for (let k = Math.ceil((sx - base) / o.cell); ; k++) {
      const x = k * o.cell + base - sx;
      if (x > W) break;
      out.v.push([k, x]);
    }
    return out;
  };

  // 尾から頭へ明るくなる筋。頭には小さな光点
  const streak = (x1, y1, x2, y2, a, rgb = o.rgb, dot = true) => {
    if (a <= 0.004) return;
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, colOf(rgb, 0));
    g.addColorStop(0.7, colOf(rgb, a * 0.45));
    g.addColorStop(1, colOf(rgb, a));
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (dot) {
      ctx.fillStyle = colOf(rgb, a * 0.28);
      ctx.beginPath();
      ctx.arc(x2, y2, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = colOf(rgb, Math.min(1, a * 1.1));
      ctx.beginPath();
      ctx.arc(x2, y2, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  // 中心が一番明るい帯（wave 用）
  const band = (x1, y1, x2, y2, a) => {
    if (a <= 0.004) return;
    const g = ctx.createLinearGradient(x1, y1, x2, y2);
    g.addColorStop(0, col(0));
    g.addColorStop(0.5, col(a));
    g.addColorStop(1, col(0));
    ctx.strokeStyle = g;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.stroke();
  };

  // ---- 常時の動き ----------------------------------------------------------
  const t0 = performance.now();
  const cycleAt = (now) => {
    const P = o.dur + o.rest;
    const t = now - t0;
    return { n: Math.floor(t / P), u: (t % P) / o.dur, restLeft: P - (t % P) };
  };

  const drawStreak = (now) => {
    const { n, u } = cycleAt(now);
    if (u >= 1) return false;
    const ease = EASE[o.ease] || EASE.io;
    const S = W + H;
    const Lmax = 190;
    const M = 60; // 波面は画面の隅のすぐ外から入って、すぐ外へ抜ける
    const { h, v } = lines();
    let any = false;
    const sp = o.spread;
    // 波面の形：前線に沿ってなめらかに揺れる（周回ごとに形が変わる）
    const waveAt = (p) => o.wobble * Math.sin(p / 150 + n * 1.7) + o.wobble * 0.35 * Math.sin(p / 61 + n * 2.9);
    const one = (k, pos, salt, horizontal) => {
      const delay = rnd(k, salt + 1, n) * sp; // 線ごとの小さな出遅れ
      const uu = clamp01((u - delay) / (1 - sp));
      if (uu <= 0 || uu >= 1) return;
      // 端で急に消えないよう、出始めと終わりを弱める
      const fade = Math.min(1, uu / 0.08, (1 - uu) / 0.12);
      // 頭の位置を「x + y = D」の斜めの波面で決める
      const D0 = ease(uu) * (S + 2 * M) - M;
      // 波の形は「前線に沿った位置（x − y）」で決める。前線が進んでも形が崩れない
      const q = horizontal ? D0 - 2 * pos : 2 * pos - D0;
      const D = D0 + waveAt(q) + (rnd(k, salt + 4, n) - 0.5) * 24;
      const head = D - pos;
      const len = horizontal ? W : H;
      // 波の本体：前線のすぐ後ろを、全部の線でうっすら照らす
      if (o.veil > 0) {
        const c = head - 70,
          B = 110;
        if (c + B >= 0 && c - B <= len) {
          const a = o.veil * o.intensity * fade;
          if (horizontal) band(c - B, pos, c + B, pos, a);
          else band(pos, c - B, pos, c + B, a);
        }
      }
      if (rnd(k, salt, n) > o.density) return;
      const L = 60 + rnd(k, salt + 2, n) * 140;
      const b = (0.45 + 0.55 * rnd(k, salt + 3, n)) * o.intensity;
      if (head < -4 || head - L > len) return;
      any = true;
      if (horizontal) streak(head - L, pos, head, pos, b * fade);
      else streak(pos, head - L, pos, head, b * fade);
    };
    for (const [k, y] of h) one(k, y, 11, true);
    for (const [k, x] of v) one(k, x, 23, false);
    return any || u < 1;
  };

  let waveSeed;
  const drawWave = (now) => {
    const { n, u } = cycleAt(now);
    if (u >= 1) return false;
    const ease = EASE[o.ease] || EASE.io;
    if (o.varyWave) waveSeed ??= Math.floor(Math.random() * 2 ** 32);
    // 同じ通過中は同じ値を使い、進行に合わせて波面をなめらかに揺らす。
    const amplitude = o.varyWave ? 22 + 18 * rnd(n, 31, waveSeed) : 0;
    const scale = o.varyWave ? 105 + 65 * rnd(n, 37, waveSeed) : 1;
    const phase = o.varyWave ? Math.PI * 2 * rnd(n, 41, waveSeed) : 0;
    const B = o.varyWave ? 104 + 32 * rnd(n, 47, waveSeed) : 120;
    const strength = o.varyWave ? 0.85 + 0.3 * rnd(n, 53, waveSeed) : 1;
    const margin = B + amplitude * 1.25;
    const D = ease(u) * (W + H + 2 * margin) - margin;
    const a = 0.5 * o.intensity * strength * Math.min(1, u / 0.06, (1 - u) / 0.1);
    const bend = (across) => {
      const p = across / scale;
      return amplitude * (Math.sin(p + phase - 2 * u) + 0.25 * Math.sin(1.9 * p + 1.6 * phase + u));
    };
    const center = (pos, direction) => {
      const straight = D - pos;
      if (!o.varyWave) return straight;
      const across = (straight - pos) * direction;
      // 曲げた位置で再評価し、縦線と横線の光を同じ波面に近づける。
      return straight + bend(across + direction * bend(across));
    };
    const { h, v } = lines();
    for (const [, y] of h) {
      const c = center(y, 1);
      if (c + B >= 0 && c - B <= W) band(c - B, y, c + B, y, a);
    }
    for (const [, x] of v) {
      const c = center(x, -1);
      if (c + B >= 0 && c - B <= H) band(x, c - B, x, c + B, a);
    }
    return true;
  };

  const drawScan = (now) => {
    const { u } = cycleAt(now);
    if (u >= 1) return false;
    const ease = EASE[o.ease === 'io' ? 'sine' : o.ease] || EASE.sine;
    const y = ease(u) * (H + 90) - 30;
    const k = o.intensity * Math.min(1, u / 0.05, (1 - u) / 0.08);
    // 通った後に残る淡い光
    const g = ctx.createLinearGradient(0, y - 80, 0, y);
    g.addColorStop(0, col(0));
    g.addColorStop(1, col(0.075 * k));
    ctx.fillStyle = g;
    ctx.fillRect(0, y - 80, W, 80);
    // 光の線そのもの
    ctx.fillStyle = col(0.32 * k);
    ctx.fillRect(0, y - 0.5, W, 1);
    // 縦線に当たった所
    const { v } = lines();
    for (const [, x] of v) band(x, y - 22, x, y + 6, 0.8 * k);
    return true;
  };

  // ---- リップル ------------------------------------------------------------
  const ripples = [];
  const drawRipples = (now) => {
    const { h, v } = lines();
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      const u = (now - r.t) / r.dur;
      if (u >= 1) {
        ripples.splice(i, 1);
        continue;
      }
      const rad = EASE.surge(u) * r.R;
      const a = Math.pow(1 - u, 1.4) * r.k;
      const L = 34;
      for (const [, y] of h) {
        const rem = rad - Math.abs(y - r.y);
        if (rem < 0) continue;
        const back = Math.max(0, rem - L);
        streak(r.x + back, y, r.x + rem, y, a, r.rgb);
        streak(r.x - back, y, r.x - rem, y, a, r.rgb);
      }
      for (const [, x] of v) {
        const rem = rad - Math.abs(x - r.x);
        if (rem < 0) continue;
        const back = Math.max(0, rem - L);
        streak(x, r.y + back, x, r.y + rem, a, r.rgb);
        streak(x, r.y - back, x, r.y - rem, a, r.rgb);
      }
    }
    return ripples.length > 0;
  };

  // ---- 光を弱める場所（問題文など） --------------------------------------------
  const quietCut = () => {
    if (!o.quiet) return;
    const els = document.querySelectorAll(o.quiet);
    if (!els.length) return;
    const hr = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = `rgba(0,0,0,${o.quietCut})`;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      ctx.fillRect(r.left - hr.left - 6, r.top - hr.top - 4, r.width + 12, r.height + 8);
    }
  };

  // ---- ループ ---------------------------------------------------------------
  const MODES = { streak: drawStreak, wave: drawWave, scan: drawScan };
  let raf = 0,
    sleep = 0,
    stopped = false;
  const wake = () => {
    if (stopped || raf) return;
    clearTimeout(sleep);
    sleep = 0;
    raf = requestAnimationFrame(frame);
  };
  function frame(now) {
    raf = 0;
    if (stopped) return;
    if (reducedNow()) {
      if (dirty) ctx.clearRect(0, 0, W, H), (dirty = false);
      ripples.length = 0;
      sleep = setTimeout(wake, 600);
      return;
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    const draw = MODES[o.mode];
    const busyMode = draw ? draw(now) : false;
    const busyRip = drawRipples(now);
    if (busyMode || busyRip) quietCut();
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    dirty = busyMode || busyRip;
    if (busyMode || busyRip) {
      raf = requestAnimationFrame(frame);
    } else {
      // 次の通過まで描画を止める
      const wait = draw ? cycleAt(now).restLeft : 1e9;
      if (draw) sleep = setTimeout(wake, Math.max(16, wait - 8));
    }
  }
  wake();

  return {
    canvas: cv,
    set(next) {
      Object.assign(o, next);
      wake();
    },
    ripple(x, y, opt = {}) {
      if (reducedNow()) return;
      const hr = host ? host.getBoundingClientRect() : { left: 0, top: 0 };
      const base = o.offset + 0.5;
      const sx = host ? 0 : scrollX;
      const sy = host ? 0 : scrollY;
      // 最寄りの交点に合わせる（菱形がきれいに出る）
      const lx = x - hr.left + sx,
        ly = y - hr.top + sy;
      const gx = Math.round((lx - base) / o.cell) * o.cell + base - sx;
      const gy = Math.round((ly - base) / o.cell) * o.cell + base - sy;
      ripples.push({
        x: gx,
        y: gy,
        t: performance.now(),
        dur: opt.dur ?? 1500,
        R: opt.R ?? Math.max(W, H) * 0.9,
        k: (opt.intensity ?? 1) * o.intensity,
        rgb: opt.rgb ?? o.rgb,
      });
      wake();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(sleep);
      ro.disconnect();
      removeEventListener('resize', resize);
      cv.remove();
    },
  };
}

export const SIGNAL = [255, 138, 61];
