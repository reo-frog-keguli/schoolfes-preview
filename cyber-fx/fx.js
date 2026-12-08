// サイバー演出の試作部品（依存なし・本番コードではない）。
// すべて「できごとに 1 回」動いて止まる。常に動くのは背景のグリッドウェーブだけ（例外はホログラムの生きた模様。見本ページで提案）。
// 動きを減らす設定（OS の prefers-reduced-motion、または html[data-motion=reduced]）では、最終状態をすぐ出す。
// 色・長さはトークン（../system/tokens.css の CSS 変数）から読む。
// 参考にした考え方（コードの転載ではない）:
//   Anime.js v4 scrambleText / GSAP ScrambleText（文字の入れ替え）、React Bits DecryptedText・LetterGlitch、
//   Magic UI Terminal・Animated Beam・Flickering Grid、Aceternity Evervault Card（暗号文字の面）、
//   Codrops CSS Glitch Effect（clip-path の帯）、simeydotme pokemon-cards-css（ホロの層と光の位置）、bitjson qr-code（モジュールごとの登場）
import { reduced, scramble } from '../cyber-direction/shared/lab.js';
export { reduced, scramble };

// ---- 共通 ------------------------------------------------------------------
const root = document.documentElement;
const cssv = (n) => getComputedStyle(root).getPropertyValue(n).trim();
export const color = (n) => cssv(`--color-${n}`);
export const dur = (n) => parseFloat(cssv(`--dur-${n}`)) || 0;
export const ease = (n) => cssv(`--ease-${n}`) || 'ease';
export const rgb = (n) => {
  const h = color(n).replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
};
export const rgba = (n, a) => `rgba(${rgb(n).join(',')},${a})`;
const HEX = '0123456789ABCDEF';
const pick = (s) => s[(Math.random() * s.length) | 0];
const isWide = (ch) => /[⺀-鿿豈-﫿＀-￯　-〿]/.test(ch);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOut = (u) => 1 - Math.pow(1 - u, 3);
const easeIO = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
/** 同じ要素に続けて呼ばれたら、前の演出を止める合図 */
const claim = (el, key = '_fx') => (el[key] = (el[key] || 0) + 1);
const raf = () => new Promise((r) => requestAnimationFrame(r));
/** 縦横の解像度を合わせたキャンバスを host に敷く */
function stageCanvas(host, z = 0) {
  const cv = document.createElement('canvas');
  cv.setAttribute('aria-hidden', 'true');
  Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: String(z) });
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
  host.append(cv);
  const ctx = cv.getContext('2d');
  const fit = () => {
    const r = host.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    cv.width = Math.max(1, Math.round(r.width * dpr));
    cv.height = Math.max(1, Math.round(r.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: r.width, h: r.height };
  };
  return { cv, ctx, fit };
}

// ---- T2 文字コードから復元（U+ デコード）---------------------------------------
// 1 文字ずつ、その文字の文字コード（例 問 → 554F）が 16 進で回り、正しいコードで止まってから字に変わる。
// 見出し（1 行）向け。字の幅は最初から完成形のまま（組み変わらない）。
export async function codepoint(el, o = {}) {
  const text = (el.dataset.text ??= el.textContent);
  const tk = claim(el);
  if (reduced()) return void (el.textContent = text);
  const run = o.run ?? 320, gap = o.gap ?? 48, hold = o.hold ?? 140, swap = o.swap ?? 55;
  el.setAttribute('aria-label', text);
  el.textContent = '';
  const cells = [];
  for (const ch of text) {
    if (ch === ' ' || ch === '　') { el.append(ch); continue; }
    const s = document.createElement('span');
    s.className = 'fx-cp';
    s.setAttribute('aria-hidden', 'true');
    const g = document.createElement('span');
    g.className = 'fx-cp-g';
    g.textContent = ch;
    const c = document.createElement('span');
    c.className = 'fx-cp-c';
    const code = ch.codePointAt(0).toString(16).toUpperCase().padStart(isWide(ch) ? 4 : 2, '0');
    const parts = code.length > 2 ? [code.slice(0, 2), code.slice(2)] : [code];
    const bs = parts.map(() => { const b = document.createElement('b'); c.append(b); return b; });
    s.append(g, c);
    el.append(s);
    cells.push({ s, bs, parts });
  }
  const t0 = performance.now();
  let last = 0;
  return new Promise((resolve) => {
    const frame = (now) => {
      if (el._fx !== tk) return resolve();
      const t = now - t0, doSwap = now - last > swap;
      if (doSwap) last = now;
      let done = 0;
      cells.forEach((c, i) => {
        const st = i * gap;
        if (t < st) return;
        if (t < st + run) {
          c.s.classList.add('is-run');
          if (doSwap) c.bs.forEach((b, k) => (b.textContent = c.parts[k].replace(/./g, () => pick(HEX))));
        } else if (t < st + run + hold) {
          if (!c.s.classList.contains('is-lock')) { c.s.classList.add('is-lock'); c.bs.forEach((b, k) => (b.textContent = c.parts[k])); }
        } else {
          c.s.classList.add('is-on');
          done++;
        }
      });
      if (done === cells.length) {
        setTimeout(() => { if (el._fx === tk) { el.textContent = text; el.removeAttribute('aria-label'); } resolve(); }, 480);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

// ---- T3 2 進数から数字へ（得点の表示）------------------------------------------
// 8 ビットが明滅 → 左から正しいビットで確定 → ビットが縮んで消え、10 進の数字が現れる。
export async function binaryNum(el, o = {}) {
  const text = (el.dataset.text ??= el.textContent);
  const value = o.value ?? (parseInt(text.replace(/[^\d]/g, ''), 10) || 0);
  const tk = claim(el);
  el.querySelector('.fx-bin')?.remove();
  if (reduced()) return;
  const bits = Math.max(8, value.toString(2).length);
  const target = value.toString(2).padStart(bits, '0');
  const box = document.createElement('span');
  box.className = 'fx-bin';
  box.setAttribute('aria-hidden', 'true');
  const pre = document.createElement('i');
  pre.textContent = '0b';
  box.append(pre);
  const cells = [...target].map(() => { const b = document.createElement('b'); b.textContent = pick('01'); box.append(b); return b; });
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  el.classList.add('fx-bin-host', 'is-hidden');
  el.append(box);
  const t0 = performance.now();
  const flick = o.flicker ?? 260, gap = o.gap ?? 38;
  while (el._fx === tk) {
    const t = performance.now() - t0;
    let locked = 0;
    cells.forEach((b, i) => {
      if (t > flick + i * gap) { b.textContent = target[i]; b.classList.toggle('is-1', target[i] === '1'); locked++; }
      else b.textContent = pick('01');
    });
    if (locked === cells.length) break;
    await sleep(45);
  }
  if (el._fx !== tk) return;
  await sleep(o.hold ?? 260);
  box.classList.add('is-out');
  el.classList.remove('is-hidden');
  const num = el.querySelector('[data-fx-num]') || el;
  if (num !== el) scramble(num, undefined, { ascii: '0123456789', run: 220, gap: 40, maxSpan: 420 });
  await sleep(320);
  if (el._fx === tk) { box.remove(); el.classList.remove('fx-bin-host'); }
}

// ---- T4 墨消し解除（機密解除）-------------------------------------------------
// 行ごとに斜線の帯で伏せた状態から、帯が左から右へ剥がれて本文が現れる。剥がれ際に信号色の細い線。
export async function redact(el, o = {}) {
  const tk = claim(el);
  el.querySelector(':scope > .fx-redact')?.remove();
  if (reduced()) return;
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const box = el.getBoundingClientRect();
  const range = document.createRange();
  range.selectNodeContents(el);
  const lines = [];
  for (const r of range.getClientRects()) {
    if (r.width < 2) continue;
    const l = lines.find((x) => Math.abs(x.top - r.top) < r.height / 2);
    if (l) { l.left = Math.min(l.left, r.left); l.right = Math.max(l.right, r.right); l.bottom = Math.max(l.bottom, r.bottom); }
    else lines.push({ top: r.top, bottom: r.bottom, left: r.left, right: r.right });
  }
  const layer = document.createElement('div');
  layer.className = 'fx-redact';
  layer.setAttribute('aria-hidden', 'true');
  const bars = lines.map((l, i) => {
    const b = document.createElement('i');
    b.className = 'fx-redact-bar';
    const x = l.left - box.left - 2, y = l.top - box.top + 1, bw = l.right - l.left + 4, bh = l.bottom - l.top - 2;
    Object.assign(b.style, { left: `${x}px`, top: `${y}px`, width: `${bw}px`, height: `${bh}px` });
    if (i === 0 && o.label !== false) { const s = document.createElement('span'); s.textContent = o.label ?? 'CLASSIFIED · LV.2'; b.append(s); }
    // 剥がれ際の線は帯の外に置く（帯の切り抜きに巻き込まれないように）
    const edge = document.createElement('u');
    edge.className = 'fx-redact-edge';
    Object.assign(edge.style, { left: `${x}px`, top: `${y - 3}px`, height: `${bh + 6}px` });
    layer.append(b, edge);
    return { b, edge, w: bw };
  });
  el.append(layer);
  await sleep(o.hold ?? 520);
  if (el._fx !== tk) return;
  const each = o.each ?? 420, gap = o.gap ?? 110;
  const anims = bars.flatMap(({ b, edge, w }, i) => [
    b.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: 'inset(0 0 0 100%)' }], { duration: each, delay: i * gap, easing: ease('draw'), fill: 'forwards' }),
    edge.animate([{ transform: 'translateX(0)', opacity: 1 }, { transform: `translateX(${w}px)`, opacity: 1, offset: 0.9 }, { transform: `translateX(${w}px)`, opacity: 0 }], { duration: each, delay: i * gap, easing: ease('draw'), fill: 'forwards' }),
  ]);
  await Promise.all(anims.map((a) => a.finished.catch(() => {})));
  if (el._fx === tk) layer.remove();
}

// ---- T5 ターミナル（打ち込みと出力）--------------------------------------------
// lines: [{ cmd: 'open q-07' } | { out: '...', tag: 'OK' | 'WARN' | 'ERR' | null }]
export async function terminal(el, lines, o = {}) {
  const tk = claim(el);
  if (o.clear !== false) el.textContent = '';
  const prompt = o.prompt ?? 'sf@node-07:~$';
  const cps = o.cps ?? 42, gap = o.gap ?? 70, max = o.max ?? 99;
  const fast = reduced();
  const trim = () => { while (el.children.length > max) el.firstElementChild.remove(); };
  for (const ln of lines) {
    if (el._fx !== tk) return;
    const row = document.createElement('div');
    row.className = 'fx-tl';
    if (ln.cmd != null) {
      row.innerHTML = `<span class="fx-tl-p"></span> <span class="fx-tl-c"></span><i class="fx-caret"></i>`;
      row.querySelector('.fx-tl-p').textContent = prompt;
      el.append(row); trim();
      const c = row.querySelector('.fx-tl-c');
      if (fast) c.textContent = ln.cmd;
      else for (const ch of ln.cmd) { if (el._fx !== tk) return; c.textContent += ch; await sleep(1000 / cps); }
      if (!fast) await sleep(o.enter ?? 180);
      row.querySelector('.fx-caret').remove();
    } else {
      const mid = (t) => { const s = 4 - t.length; return ' '.repeat(Math.floor(s / 2)) + t + ' '.repeat(Math.ceil(s / 2)); };
      const tag = ln.tag ? `<b class="fx-tl-t is-${ln.tag.toLowerCase()}">[ ${mid(ln.tag)} ]</b> ` : '';
      row.innerHTML = `${tag}<span></span>`;
      row.lastElementChild.textContent = ln.out;
      if (ln.bar) { const bar = document.createElement('span'); bar.className = 'fx-tl-bar'; row.append(' ', bar); }
      el.append(row); trim();
      if (ln.bar && !fast) {
        const n = 12;
        for (let i = 0; i <= n; i++) { if (el._fx !== tk) return; row.querySelector('.fx-tl-bar').textContent = `[${'■'.repeat(i)}${'·'.repeat(n - i)}] ${String(Math.round((i / n) * 100)).padStart(3, ' ')}%`; await sleep((ln.bar || 600) / n); }
      } else if (ln.bar) row.querySelector('.fx-tl-bar').textContent = `[${'■'.repeat(12)}] 100%`;
      if (!fast) await sleep(ln.wait ?? gap);
    }
  }
  if (o.caret !== false && el._fx === tk) {
    const row = document.createElement('div');
    row.className = 'fx-tl';
    row.innerHTML = `<span class="fx-tl-p"></span> <i class="fx-caret is-blink"></i>`;
    row.querySelector('.fx-tl-p').textContent = prompt;
    el.append(row); trim();
  }
}

// ---- T6 グリッチ（不正解・エラーに 1 回）----------------------------------------
// 文字だけの要素に使う。帯状に切って左右にずらし、赤と冷たい白の色ずれを 0.3 秒だけ見せる。
export async function glitch(el, o = {}) {
  const tk = claim(el, '_gl');
  if (reduced()) return;
  const d = o.dur ?? 340;
  el.dataset.gl = el.textContent;
  el.classList.add('fx-glitch');
  const t0 = performance.now();
  while (performance.now() - t0 < d && el._gl === tk) {
    const k = (performance.now() - t0) / d;
    const amp = (1 - k) * (o.amp ?? 7);
    const band = () => { const top = Math.random() * 85; const h = 6 + Math.random() * 26; return `inset(${top.toFixed(1)}% 0 ${Math.max(0, 100 - top - h).toFixed(1)}% 0)`; };
    el.style.setProperty('--gl-a', band());
    el.style.setProperty('--gl-b', band());
    el.style.setProperty('--gl-ax', `${((Math.random() - 0.5) * 2 * amp).toFixed(1)}px`);
    el.style.setProperty('--gl-bx', `${((Math.random() - 0.5) * 2 * amp).toFixed(1)}px`);
    el.style.setProperty('--gl-x', `${((Math.random() - 0.5) * amp * 0.5).toFixed(1)}px`);
    await sleep(42 + Math.random() * 30);
  }
  if (el._gl === tk) { el.classList.remove('fx-glitch'); ['--gl-a', '--gl-b', '--gl-ax', '--gl-bx', '--gl-x'].forEach((p) => el.style.removeProperty(p)); }
}

// ---- T7 ダイヤル（錠前・反転式の表示）--------------------------------------------
// コードの 1 文字ずつが縦に回って、左から順に止まる。等幅のコード書体で使う。
export async function tumbler(el, o = {}) {
  const text = (el.dataset.text ??= el.textContent);
  const tk = claim(el);
  if (reduced()) return void (el.textContent = text);
  el.setAttribute('aria-label', text);
  el.textContent = '';
  const set = o.chars ?? 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
  // 1 行の高さ（行の高さ＝縦に並べた字の送り）を測る
  const probe = document.createElement('span');
  probe.textContent = 'M';
  Object.assign(probe.style, { visibility: 'hidden', display: 'inline-block' });
  el.append(probe);
  const h = probe.getBoundingClientRect().height;
  probe.remove();
  const anims = [];
  let k = 0;
  for (const ch of text) {
    if (!/[A-Z0-9]/i.test(ch)) { const s = document.createElement('span'); s.className = 'fx-tb-x'; s.style.height = `${h}px`; s.textContent = ch; s.setAttribute('aria-hidden', 'true'); el.append(s); continue; }
    const cell = document.createElement('span');
    cell.className = 'fx-tb';
    cell.style.height = `${h}px`;
    cell.setAttribute('aria-hidden', 'true');
    const strip = document.createElement('span');
    strip.className = 'fx-tb-s';
    const n = (o.spins ?? 7) + k * 2;
    for (let i = 0; i < n; i++) { const c = document.createElement('span'); c.textContent = pick(set); strip.append(c); }
    const fin = document.createElement('span');
    fin.textContent = ch;
    strip.append(fin);
    cell.append(strip);
    el.append(cell);
    anims.push(strip.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-n * h}px)` }], { duration: (o.base ?? 520) + k * (o.gap ?? 70), easing: o.easing ?? 'cubic-bezier(.2,.9,.25,1.06)', fill: 'forwards' }));
    k++;
  }
  await Promise.all(anims.map((a) => a.finished.catch(() => {})));
  await sleep(120);
  if (el._fx === tk) { el.textContent = text; el.removeAttribute('aria-label'); }
}

// ---- F1 配線を流れる信号（ビットの列）--------------------------------------------
// SVG の経路（path 要素または d）に沿って、信号色の小さな四角が列になって流れる。
export async function flowAlong(svg, path, o = {}) {
  if (reduced()) return o.onArrive?.();
  const NS = 'http://www.w3.org/2000/svg';
  let p = path;
  if (typeof path === 'string') { p = document.createElementNS(NS, 'path'); p.setAttribute('d', path); p.setAttribute('fill', 'none'); p.style.visibility = 'hidden'; svg.append(p); }
  const L = p.getTotalLength();
  const count = o.count ?? 5, spacing = o.spacing ?? 7, d = o.dur ?? 900, size = o.size ?? 3;
  const bits = Array.from({ length: count }, (_, i) => {
    const r = document.createElementNS(NS, 'rect');
    r.setAttribute('width', size); r.setAttribute('height', size);
    r.setAttribute('class', 'fx-bit');
    r.style.opacity = String(1 - i * (0.7 / count));
    svg.append(r);
    return r;
  });
  const t0 = performance.now() + (o.delay ?? 0);
  await new Promise((resolve) => {
    const frame = (now) => {
      const u = clamp01((now - t0) / d);
      const e = easeIO(u);
      bits.forEach((r, i) => {
        const at = Math.max(0, Math.min(L, e * (L + count * spacing) - i * spacing));
        const pt = p.getPointAtLength(at);
        r.setAttribute('x', (pt.x - size / 2).toFixed(2));
        r.setAttribute('y', (pt.y - size / 2).toFixed(2));
        r.style.visibility = now < t0 || at <= 0 ? 'hidden' : 'visible';
      });
      if (u < 1) requestAnimationFrame(frame); else resolve();
    };
    requestAnimationFrame(frame);
  });
  bits.forEach((r) => r.remove());
  if (typeof path === 'string') p.remove();
  o.onArrive?.();
}

// ---- F2 データの雨（できごとに 1 回の短い放出）------------------------------------
// 16px の方眼に乗った列に、16 進と罫線の字が降る。先頭は白、尾は環境光、ごく一部の列だけ先頭が信号色。
export function rain(host, o = {}) {
  if (reduced()) return Promise.resolve();
  const { cv, ctx, fit } = stageCanvas(host, o.z ?? 2);
  let { w, h } = fit();
  const pitch = o.pitch ?? 16, total = o.dur ?? 1800, fade = o.fade ?? 520;
  const glyphs = o.chars ?? '0123456789ABCDEF0123456789ABCDEF┼│─╳◇';
  const font = `${o.size ?? 12}px ${cssv('--font-code') || 'monospace'}`;
  const [hr, hg, hb] = rgb('ink'), [ar, ag, ab] = rgb('ambient'), [sr, sg, sb] = rgb('signal');
  const cols = Math.ceil(w / pitch);
  const C = Array.from({ length: cols }, () => ({
    on: Math.random() < (o.density ?? 0.8),
    delay: Math.random() * total * 0.35,
    speed: (0.28 + Math.random() * 0.42) * (o.speed ?? 1), // px/ms
    len: 5 + ((Math.random() * 14) | 0),
    hot: Math.random() < (o.hot ?? 0.07),
    g: Array.from({ length: 24 }, () => pick(glyphs)),
  }));
  const t0 = performance.now();
  return new Promise((resolve) => {
    const frame = (now) => {
      const t = now - t0;
      if (t > total) { cv.remove(); return resolve(); }
      const fadeK = t > total - fade ? 1 - (t - (total - fade)) / fade : 1;
      ctx.clearRect(0, 0, w, h);
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      C.forEach((c, i) => {
        if (!c.on || t < c.delay) return;
        const y = Math.floor(((t - c.delay) * c.speed) / pitch) * pitch;
        if (Math.random() < 0.08) c.g[(Math.random() * c.g.length) | 0] = pick(glyphs);
        for (let j = 0; j < c.len; j++) {
          const gy = y - j * pitch;
          if (gy < -pitch || gy > h + pitch) continue;
          const a = Math.pow(1 - j / c.len, 1.7) * fadeK;
          if (j === 0) ctx.fillStyle = c.hot ? `rgba(${sr},${sg},${sb},${a})` : `rgba(${hr},${hg},${hb},${a})`;
          else ctx.fillStyle = `rgba(${ar},${ag},${ab},${a * 0.62})`;
          ctx.fillText(c.g[j % c.g.length], i * pitch + pitch / 2, gy + pitch / 2);
        }
      });
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

// ---- F3 16 進ダンプ（照会中に流れる行）------------------------------------------
// 1 行ずつ追加し、最後に「一致した行」を信号色で止める。中身は意味のない乱数（正解や秘密から作らない）。
export async function hexDump(el, o = {}) {
  const tk = claim(el);
  el.textContent = '';
  const rows = o.rows ?? 12, every = o.every ?? 70, max = o.max ?? 9;
  const addr0 = o.addr ?? 0x4a0;
  const printable = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789-.';
  const mk = (i, match) => {
    const bytes = Array.from({ length: 8 }, () => ((Math.random() * 256) | 0));
    const asc = match ? (o.matchText ?? '........').padEnd(8, '.').slice(0, 8) : bytes.map((b) => (b > 160 ? pick(printable) : '.')).join('');
    const hex = match ? [...asc].map((ch) => ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')) : bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0'));
    const row = document.createElement('div');
    row.className = 'fx-hex' + (match ? ' is-match' : '');
    row.innerHTML = `<span class="a"></span><span class="h"></span><span class="s"></span>`;
    row.children[0].textContent = '0x' + (addr0 + i * 8).toString(16).toUpperCase().padStart(4, '0');
    row.children[1].textContent = hex.join(' ');
    row.children[2].textContent = `|${asc}|`;
    return row;
  };
  const n = reduced() ? 0 : rows;
  for (let i = 0; i < n; i++) {
    if (el._fx !== tk) return;
    el.append(mk(i, false));
    while (el.children.length > max) el.firstElementChild.remove();
    await sleep(every);
  }
  if (el._fx !== tk) return;
  el.append(mk(n, true));
  while (el.children.length > max) el.firstElementChild.remove();
}

// ---- F4 粒子が集まって形になる（交換 QR）----------------------------------------
// 点が周りから集まって明るい「反転した QR」になり、走査線が通った所から紙のように白地・濃い点へ現像される。
// 読み取りやすさのため、最終形は白地に濃い点（色は ink と bg）。
export function fakeQR(n = 25, seed = 7) {
  let s = seed >>> 0;
  const rnd = () => ((s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x9e3779b9) >>> 0) / 4294967296);
  const m = Array.from({ length: n }, () => Array(n).fill(false));
  const finder = (x, y) => { for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) m[y + j][x + i] = i === 0 || j === 0 || i === 6 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4); };
  const reserved = (x, y) => (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8) || x === 6 || y === 6;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!reserved(x, y)) m[y][x] = rnd() < 0.48;
  finder(0, 0); finder(n - 7, 0); finder(0, n - 7);
  for (let i = 8; i < n - 8; i++) { m[6][i] = i % 2 === 0; m[i][6] = i % 2 === 0; }
  // 位置合わせの小さな四角
  const ax = n - 9; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) m[ax + j][ax + i] = Math.max(Math.abs(i), Math.abs(j)) !== 1;
  return m;
}
export function assembleQR(host, mods, o = {}) {
  const { cv, ctx, fit } = stageCanvas(host, o.z ?? 1);
  let { w, h } = fit();
  const n = mods.length, quiet = o.quiet ?? 3;
  const size = Math.min(w, h);
  const cell = Math.floor(size / (n + quiet * 2));
  const ox = Math.round((w - cell * (n + quiet * 2)) / 2), oy = Math.round((h - cell * (n + quiet * 2)) / 2);
  const ink = color('ink'), bg = color('bg');
  const [ar, ag, ab] = rgb('ambient'), [sr, sg, sb] = rgb('signal');
  const dots = [];
  mods.forEach((row, y) => row.forEach((on, x) => {
    if (!on) return;
    const tx = ox + (x + quiet) * cell, ty = oy + (y + quiet) * cell;
    const ang = Math.random() * Math.PI * 2, R = size * (0.45 + Math.random() * 0.5);
    dots.push({ tx, ty, sx: w / 2 + Math.cos(ang) * R, sy: h / 2 + Math.sin(ang) * R, delay: Math.random() * (o.spread ?? 380), hot: Math.random() < 0.06 });
  }));
  const fly = o.fly ?? 640, dev = o.develop ?? 460;
  const total = (o.spread ?? 380) + fly + 120 + dev;
  const drawFinal = (k = 1) => {
    // 現像：上から k の割合まで、白地と濃い点
    const plateH = cell * (n + quiet * 2);
    const cut = oy + plateH * k;
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, plateH, cut - oy); ctx.clip();
    ctx.fillStyle = ink; ctx.fillRect(ox, oy, plateH, plateH);
    ctx.fillStyle = bg;
    mods.forEach((row, y) => row.forEach((on, x) => on && ctx.fillRect(ox + (x + quiet) * cell, oy + (y + quiet) * cell, cell, cell)));
    ctx.restore();
    if (k < 1) { ctx.fillStyle = `rgba(${sr},${sg},${sb},0.9)`; ctx.fillRect(ox - 6, cut - 1, plateH + 12, 2); }
  };
  if (reduced()) { drawFinal(1); return Promise.resolve({ cv, redraw: () => { ({ w, h } = fit()); drawFinal(1); } }); }
  const t0 = performance.now();
  return new Promise((resolve) => {
    const frame = (now) => {
      const t = now - t0;
      ctx.clearRect(0, 0, w, h);
      const tDev = t - ((o.spread ?? 380) + fly + 120);
      // 集まる点（現像が通過した所は描かない）
      const devK = clamp01(tDev / dev);
      const cutY = oy + cell * (n + quiet * 2) * devK;
      dots.forEach((d) => {
        const u = clamp01((t - d.delay) / fly);
        if (u <= 0) return;
        const e = easeOut(u);
        const x = d.sx + (d.tx - d.sx) * e, y = d.sy + (d.ty - d.sy) * e;
        if (devK > 0 && d.ty < cutY) return;
        const s = 1.5 + (cell - 1.5) * e;
        ctx.fillStyle = d.hot && u < 1 ? `rgba(${sr},${sg},${sb},${0.4 + 0.6 * e})` : `rgba(${ar},${ag},${ab},${0.35 + 0.65 * e})`;
        ctx.fillRect(x, y, s, s);
      });
      if (devK > 0) drawFinal(devK);
      if (t < total) requestAnimationFrame(frame);
      else { ctx.clearRect(0, 0, w, h); drawFinal(1); resolve({ cv, redraw: () => { ({ w, h } = fit()); drawFinal(1); } }); }
    };
    requestAnimationFrame(frame);
  });
}

// ---- H1 ホログラムのカード（光の位置を傾き・ポインタで動かす）----------------------
// CSS 側（.fx-holo）が層を持つ。ここでは --hx / --hy（0〜1）と、生きている証明の時計を更新する。
export function holo(card, o = {}) {
  const set = (x, y) => { card.style.setProperty('--hx', x.toFixed(3)); card.style.setProperty('--hy', y.toFixed(3)); };
  set(0.3, 0.3);
  const onMove = (e) => { const r = card.getBoundingClientRect(); set(clamp01((e.clientX - r.left) / r.width), clamp01((e.clientY - r.top) / r.height)); };
  const onTilt = (e) => { if (e.gamma == null) return; set(clamp01(0.5 + e.gamma / 60), clamp01(0.5 + (e.beta - 40) / 60)); };
  card.addEventListener('pointermove', onMove);
  addEventListener('deviceorientation', onTilt);
  // ポインタも傾きも無い時（パソコンで眺めているだけ）は、ゆっくり自動で漂わせる
  let drift = 0, stopDrift = false;
  const loop = (now) => {
    if (stopDrift) return;
    if (!reduced() && !card.matches(':hover')) set(0.5 + 0.35 * Math.sin(now / 2300), 0.5 + 0.3 * Math.cos(now / 3100));
    drift = requestAnimationFrame(loop);
  };
  if (o.drift !== false) drift = requestAnimationFrame(loop);
  // 時計（秒が進む＝画面写真ではない証明。動きを減らす設定でも数字は進める）
  const clock = card.querySelector('[data-fx-clock]');
  const tick = () => { if (clock) clock.textContent = new Date().toLocaleTimeString('ja-JP', { hour12: false }); };
  tick();
  const iv = setInterval(tick, 1000);
  return { stop() { stopDrift = true; cancelAnimationFrame(drift); clearInterval(iv); card.removeEventListener('pointermove', onMove); removeEventListener('deviceorientation', onTilt); } };
}

// ---- H2 投影で現れる（パネル・ダイアログの登場）------------------------------------
// 1 本の光の線が横に伸び、縦に開いて板になる。開いた直後に一度だけ明滅。
export function project(el, o = {}) {
  if (reduced()) return Promise.resolve();
  const d = o.dur ?? 560;
  el.classList.add('fx-proj');
  const a = el.animate(
    [
      { transform: 'scale(0, 0.006)', opacity: 1, offset: 0 },
      { transform: 'scale(1, 0.006)', opacity: 1, offset: 0.32 },
      { transform: 'scale(1, 1)', opacity: 0.82, offset: 0.74 },
      { transform: 'scale(1, 1)', opacity: 0.55, offset: 0.82 },
      { transform: 'scale(1, 1)', opacity: 1, offset: 1 },
    ],
    { duration: d, easing: 'cubic-bezier(.2,.8,.2,1)', delay: o.delay ?? 0, fill: 'backwards' },
  );
  return a.finished.catch(() => {}).then(() => el.classList.remove('fx-proj'));
}

// ---- D1 レーダー（探索の走査。2 周して止まる）------------------------------------
// blips: [{ a: 角度(度), r: 0〜1, state: 'done' | 'cur' | 'todo', label }]
export function radar(host, blips, o = {}) {
  const { cv, ctx, fit } = stageCanvas(host, 0);
  let { w, h } = fit();
  const turns = o.turns ?? 2, per = o.period ?? 2400, glow = o.glow ?? 1400;
  const c = { line: rgba('lineStrong', 0.55), faint: rgba('lineStrong', 0.25), ink3: color('ink3'), sig: color('signal'), amb: rgb('ambient'), ink: color('ink') };
  const last = blips.map(() => -1e9);
  const t0 = performance.now();
  const still = reduced();
  const draw = (now) => {
    const t = now - t0;
    const R = Math.min(w, h) / 2 - 18, cx = w / 2, cy = h / 2;
    const run = !still && t < turns * per;
    const ang = run ? ((t / per) % 1) * Math.PI * 2 - Math.PI / 2 : -Math.PI / 2;
    const fadeSweep = still ? 0 : run ? 1 : Math.max(0, 1 - (t - turns * per) / 600);
    ctx.clearRect(0, 0, w, h);
    ctx.lineWidth = 1;
    for (let i = 1; i <= 4; i++) { ctx.strokeStyle = i === 4 ? c.line : c.faint; ctx.beginPath(); ctx.arc(cx, cy, (R * i) / 4, 0, Math.PI * 2); ctx.stroke(); }
    ctx.strokeStyle = c.faint;
    ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy); ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke();
    ctx.strokeStyle = c.line;
    for (let k = 0; k < 72; k++) { const a = (k / 72) * Math.PI * 2, l = k % 6 === 0 ? 7 : 3; ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); ctx.lineTo(cx + Math.cos(a) * (R + l), cy + Math.sin(a) * (R + l)); ctx.stroke(); }
    if (fadeSweep > 0 && ctx.createConicGradient) {
      const g = ctx.createConicGradient(ang - Math.PI / 3, cx, cy);
      const [r, gg, b] = c.amb;
      g.addColorStop(0, `rgba(${r},${gg},${b},0)`);
      g.addColorStop(0.1666, `rgba(${r},${gg},${b},${0.22 * fadeSweep})`);
      g.addColorStop(0.1667, `rgba(${r},${gg},${b},0)`);
      g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(${r},${gg},${b},${0.85 * fadeSweep})`;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * R, cy + Math.sin(ang) * R); ctx.stroke();
    }
    ctx.font = `10px ${cssv('--font-code') || 'monospace'}`;
    ctx.textBaseline = 'middle';
    blips.forEach((bp, i) => {
      const a = (bp.a * Math.PI) / 180 - Math.PI / 2;
      const x = cx + Math.cos(a) * R * bp.r, y = cy + Math.sin(a) * R * bp.r;
      if (run) { const diff = (((ang - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); if (diff < 0.08) last[i] = t; }
      const k = still || !run ? 1 : Math.max(0, 1 - (t - last[i]) / glow);
      const seen = still || !run || last[i] > -1e8;
      if (bp.state === 'done') {
        ctx.fillStyle = c.sig; ctx.shadowColor = c.sig; ctx.shadowBlur = seen ? 6 + 8 * k : 0;
        ctx.globalAlpha = seen ? 0.55 + 0.45 * Math.max(k, run ? 0 : 1) : 0.25;
        ctx.fillRect(x - 3, y - 3, 6, 6);
      } else if (bp.state === 'cur') {
        ctx.globalAlpha = 1; ctx.shadowBlur = 0; ctx.strokeStyle = c.ink; ctx.lineWidth = 1.5;
        ctx.strokeRect(x - 5, y - 5, 10, 10);
      } else {
        ctx.globalAlpha = seen ? 0.35 + 0.65 * k : 0.2; ctx.shadowBlur = 0; ctx.strokeStyle = c.ink3; ctx.lineWidth = 1;
        ctx.strokeRect(x - 3, y - 3, 6, 6);
      }
      ctx.shadowBlur = 0; ctx.globalAlpha = seen ? 1 : 0.4;
      ctx.fillStyle = bp.state === 'done' ? c.sig : bp.state === 'cur' ? c.ink : c.ink3;
      ctx.fillText(bp.label ?? '', x + 9, y);
      ctx.globalAlpha = 1;
    });
    if (!still && t < turns * per + 700) requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return { canvas: cv, destroy: () => cv.remove() };
}

// ---- D2 区切りメーター（在庫など）-------------------------------------------------
export async function segMeter(el, value, max, o = {}) {
  const n = o.segments ?? 24;
  if (!el.querySelector('.fx-seg')) { el.innerHTML = '<span class="fx-seg"></span>'; const s = el.firstChild; for (let i = 0; i < n; i++) s.append(document.createElement('i')); }
  const segs = [...el.querySelectorAll('.fx-seg i')];
  const k = Math.round((value / max) * n);
  const state = value === 0 ? 'is-empty' : value / max <= (o.low ?? 0.25) ? 'is-low' : 'is-ok';
  el.classList.remove('is-empty', 'is-low', 'is-ok');
  el.classList.add(state);
  segs.forEach((s) => s.classList.remove('on'));
  const fast = reduced();
  for (let i = 0; i < k; i++) { segs[i].classList.add('on'); if (!fast) await sleep(o.gap ?? 16); }
  if (state !== 'is-ok' && !fast && k > 0) { const lastSeg = segs[k - 1]; lastSeg.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }], { duration: 420, iterations: 2 }); }
}

// ---- D3 オシロスコープ（出力が HIGH になる波形）------------------------------------
export function scope(host, o = {}) {
  const { cv, ctx, fit } = stageCanvas(host, 0);
  let { w, h } = fit();
  const d = o.dur ?? 1100;
  const lo = () => h * 0.72, hi = () => h * 0.3;
  const draw = (front, t) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = rgba('lineStrong', 0.35); ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) { const x = Math.round((w * i) / 10) + 0.5; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let j = 1; j < 4; j++) { const y = Math.round((h * j) / 4) + 0.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    // LOW 部分（ノイズ）
    ctx.strokeStyle = rgba('ambient', 0.75); ctx.lineWidth = 1.5; ctx.beginPath();
    for (let x = 0; x <= Math.min(w, front); x += 2) { const n = t == null ? 0 : (Math.sin(x * 0.9 + t * 0.02) + Math.sin(x * 0.37 - t * 0.013)) * 1.4; x === 0 ? ctx.moveTo(x, lo() + n) : ctx.lineTo(x, lo() + n); }
    ctx.stroke();
    // HIGH 部分（信号色、立ち上がりの縦線つき）
    if (front < w) {
      ctx.strokeStyle = color('signal'); ctx.shadowColor = color('signal'); ctx.shadowBlur = 8; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(front, lo()); ctx.lineTo(front, hi()); ctx.lineTo(w, hi()); ctx.stroke(); ctx.shadowBlur = 0;
    }
  };
  const idle = () => draw(w, null);
  idle();
  return {
    trigger() {
      if (reduced()) return draw(0, null);
      const t0 = performance.now();
      const f = (now) => { const u = clamp01((now - t0) / d); draw(w * (1 - easeIO(u)), now); if (u < 1) requestAnimationFrame(f); };
      requestAnimationFrame(f);
    },
    reset: idle,
  };
}

// ---- D4 達成の格子（チーム × 問題）------------------------------------------------
// 左上から右下へ斜めに埋まる（グリッドウェーブと同じ向き）。直近にクリアしたマスだけ信号色。
export async function heatGrid(el, data, o = {}) {
  const tk = claim(el);
  const fast = reduced();
  const cells = [...el.querySelectorAll('[data-c]')];
  cells.forEach((c) => c.classList.remove('on', 'hot'));
  const order = cells.map((c) => { const [r, k] = c.dataset.c.split(',').map(Number); return { c, r, k, v: data[r]?.[k] ?? 0 }; }).sort((a, b) => a.r + a.k - (b.r + b.k));
  const t0 = performance.now();
  for (const it of order) {
    if (el._fx !== tk) return;
    if (!fast) { const due = (it.r + it.k) * (o.gap ?? 26); const wait = t0 + due - performance.now(); if (wait > 0) await sleep(wait); }
    if (it.v >= 1) it.c.classList.add('on');
    if (it.v >= 2) it.c.classList.add('hot');
  }
}

// ---- K1 照準（ACCESS GRANTED / DENIED）----------------------------------------------
// 対象の四隅に括弧が外から寄って止まり、上に結果の札が復号で出る。
export async function lockOn(target, o = {}) {
  const host = o.host ?? target.offsetParent ?? document.body;
  host.querySelectorAll(':scope > .fx-lock').forEach((n) => n.remove());
  // 対象や親が拡大・投影の途中だと枠の位置がずれる。終わりのある動きが止まるのを待ってから測る。
  const moving = document.getAnimations().filter((a) => {
    const t = a.effect?.target;
    return t instanceof Element && t.contains(target) && a.playState === 'running' && Number.isFinite(a.effect.getComputedTiming().endTime);
  });
  await Promise.all(moving.map((a) => a.finished.catch(() => {})));
  const hb = host.getBoundingClientRect(), tb = target.getBoundingClientRect();
  const ok = o.ok !== false;
  const box = document.createElement('div');
  box.className = `fx-lock ${ok ? 'is-ok' : 'is-ng'}`;
  box.setAttribute('aria-hidden', 'true');
  const pad = o.pad ?? 6;
  Object.assign(box.style, { left: `${tb.left - hb.left - pad + host.scrollLeft}px`, top: `${tb.top - hb.top - pad + host.scrollTop}px`, width: `${tb.width + pad * 2}px`, height: `${tb.height + pad * 2}px` });
  box.innerHTML = '<i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i><b class="fx-lock-tag"></b>';
  host.append(box);
  const tag = box.querySelector('.fx-lock-tag');
  tag.textContent = o.label ?? (ok ? 'ACCESS GRANTED' : 'ACCESS DENIED');
  if (reduced()) return box;
  const out = 14;
  const corners = [...box.querySelectorAll('i')];
  const dir = { tl: [-1, -1], tr: [1, -1], bl: [-1, 1], br: [1, 1] };
  await Promise.all(corners.map((c) => { const [dx, dy] = dir[c.className]; return c.animate([{ transform: `translate(${dx * out}px, ${dy * out}px)`, opacity: 0 }, { transform: 'translate(0,0)', opacity: 1 }], { duration: o.dur ?? 260, easing: 'cubic-bezier(.2,.9,.25,1.1)', fill: 'backwards' }).finished.catch(() => {}); }));
  await scramble(tag, undefined, { run: 200, gap: 18, maxSpan: 420, settle: 200 });
  if (!ok) glitch(tag, { dur: 300 });
  return box;
}

// ---- K2 照合中（総当たり風の表示）--------------------------------------------------
// 3 行の 16 進が回り、進み具合の帯が埋まる。サーバーの返事が来たら result() で止める。
// 表示する文字列は乱数だけ。答え・ハッシュ・トークンから作らない（画面から推測できる情報を出さない）。
export function crack(el, o = {}) {
  const tk = claim(el);
  el.classList.remove('is-ok', 'is-ng');
  el.innerHTML = '<div class="fx-ck-rows"><span></span><span></span><span></span></div><div class="fx-ck-bar"><i></i></div><div class="fx-ck-st"></div>';
  const rows = [...el.querySelectorAll('.fx-ck-rows span')];
  const bar = el.querySelector('.fx-ck-bar i');
  const st = el.querySelector('.fx-ck-st');
  st.textContent = o.label ?? 'VERIFYING · 照合中';
  const len = o.len ?? 16;
  let alive = true, p = 0;
  const t0 = performance.now();
  const fast = reduced();
  const loop = async () => {
    while (alive && el._fx === tk) {
      rows.forEach((r) => (r.textContent = Array.from({ length: len }, () => pick(HEX)).join('').replace(/(.{4})/g, '$1 ').trim()));
      p = Math.min(0.92, (performance.now() - t0) / (o.expect ?? 1200));
      bar.style.transform = `scaleX(${fast ? 0.5 : p})`;
      await sleep(fast ? 400 : 48);
    }
  };
  loop();
  return {
    async result(ok) {
      alive = false;
      bar.style.transform = 'scaleX(1)';
      el.classList.add(ok ? 'is-ok' : 'is-ng');
      st.textContent = ok ? 'MATCH · 一致' : 'NO MATCH · 不一致';
      if (!ok) await glitch(st, { dur: 300 });
    },
  };
}
