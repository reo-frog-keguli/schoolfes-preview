// CdesignLS 試作の共通部品（外部依存なし・本番コードではない）。
// 画面の見た目と演出の違いは各案のフック（onBoot / onCorrect …）と CSS で出す。
// URL: ?state=correct|wrong（参加者） ?state=loaded|done|handed（スタッフ） ?still（動きなしで最終状態） ?clean（操作パネルを隠す）
const params = new URLSearchParams(location.search);
export const param = (k) => params.get(k);
const html = document.documentElement;
if (params.has('clean')) html.dataset.clean = '';
if (params.has('still') || params.get('motion') === 'reduced') html.dataset.motion = 'reduced';
// ?font=t1..t4 で書体の候補を当てる（書体の比較用）
const fontKey = params.get('font');
let fontCss = Promise.resolve();
if (fontKey && /^t\d$/.test(fontKey)) {
  html.dataset.font = fontKey;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('./fonts.css', import.meta.url).href;
  fontCss = new Promise((r) => {
    link.onload = r;
    link.onerror = r;
  });
  document.head.append(link);
}
/** 書体の読み込みを待つ（文字幅を測る演出の前に）。遅い回線でも 3 秒で諦める */
export const fontsReady = () =>
  Promise.race([
    fontCss.then(() => new Promise((r) => requestAnimationFrame(r))).then(() => document.fonts.ready),
    new Promise((r) => setTimeout(r, 3000)),
  ]);

export function reduced() {
  return html.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
}
export const wait = (ms, reducedMs = 0) => new Promise((r) => setTimeout(r, reduced() ? reducedMs : ms));
export const setState = (s) => (document.body.dataset.state = s);
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const role = (r, root = document) => root.querySelector(`[data-role="${r}"]`);
/** CSS アニメーションを最初から再生し直す */
export function replay(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// ---- 文字の解読（Scramble to Text）--------------------------------------------
// 既定値はレシピ heading-text-reveal（解読方向）: 文字間 34ms、1文字 300ms、入れ替え 45ms。
const ASCII = '0123456789ABCDEF#%&*+=/<>$';
const WIDE = '░▒▓▚▞■□◆◇◈◎';
const isWide = (ch) => /[⺀-鿿豈-﫿＀-｠　-〿]/.test(ch);
const pick = (s) => s[(Math.random() * s.length) | 0];

/** テキストだけを持つ要素の、各行の先頭の文字番号（コードポイント単位）を返す */
function lineStarts(el) {
  const node = el.firstChild;
  const starts = new Set();
  if (!node || node.nodeType !== Node.TEXT_NODE) return starts;
  const r = document.createRange();
  const s = node.data;
  let lastTop = null;
  let cp = 0;
  for (let i = 0; i < s.length; ) {
    const len = s.codePointAt(i) > 0xffff ? 2 : 1;
    r.setStart(node, i);
    r.setEnd(node, i + len);
    const rect = r.getClientRects()[0];
    if (rect && rect.width > 0) {
      if (lastTop !== null && rect.top > lastTop + rect.height / 2) starts.add(cp);
      lastTop = rect.top;
    }
    i += len;
    cp++;
  }
  return starts;
}

export function scramble(el, text, o = {}) {
  if (!el) return Promise.resolve();
  text ??= el.dataset.text ?? el.textContent;
  el.dataset.text = text;
  const token = (el._sc = (el._sc || 0) + 1);
  if (reduced()) {
    el.textContent = text;
    return Promise.resolve();
  }
  const run = o.run ?? 300;
  const swap = o.swap ?? 45;
  const maxSpan = o.maxSpan ?? 900;
  const ascii = o.ascii ?? ASCII;
  const wide = o.wide ?? WIDE;
  el.setAttribute('aria-label', text);
  // 完成形の改行位置を先に測り、演出中も同じ位置で折り返す（文節改行が終わり際に組み変わるのを防ぐ）
  el.textContent = text;
  const breaks = lineStarts(el);
  el.textContent = '';
  if (breaks.size) el.style.whiteSpace = 'nowrap';
  const cells = [];
  let word = null;
  let cp = 0;
  for (const ch of text) {
    if (breaks.has(cp++)) {
      el.append(document.createElement('br'));
      word = null;
      if (ch === ' ') continue;
    }
    if (ch === ' ') {
      el.append(' ');
      word = null;
      continue;
    }
    const s = document.createElement('span');
    s.className = 'sc';
    s.textContent = ch;
    s.setAttribute('aria-hidden', 'true');
    const w = isWide(ch);
    if (w) {
      el.append(s);
      word = null;
    } else {
      if (!word) {
        word = document.createElement('span');
        word.className = 'sc-word';
        el.append(word);
      }
      word.append(s);
    }
    cells.push({ s, ch, w, on: false });
  }
  const widths = cells.map((c) => c.s.getBoundingClientRect().width);
  cells.forEach((c, i) => (c.s.style.width = `${widths[i]}px`));
  const n = cells.length;
  const gap = n > 1 ? Math.min(o.gap ?? 34, (maxSpan - run) / (n - 1)) : 0;
  const t0 = performance.now() + (o.delay ?? 0);
  return new Promise((resolve) => {
    let last = -Infinity;
    const frame = (now) => {
      if (el._sc !== token) return resolve();
      const t = now - t0;
      const doSwap = now - last >= swap;
      if (doSwap) last = now;
      let done = 0;
      cells.forEach((c, i) => {
        const start = i * gap;
        if (c.on) return done++;
        if (t >= start + run) {
          c.s.textContent = c.ch;
          c.s.classList.remove('sc-run');
          c.s.classList.add('sc-on');
          c.on = true;
          done++;
        } else if (t >= start) {
          if (doSwap) c.s.textContent = pick(c.w ? wide : ascii);
          c.s.classList.add('sc-run');
        } else {
          c.s.textContent = o.pre === 'glyph' ? (doSwap ? pick(c.w ? wide : ascii) : c.s.textContent) : c.w ? '　' : ' ';
        }
      });
      if (done === n) {
        setTimeout(() => {
          if (el._sc === token) {
            el.textContent = text;
            el.style.whiteSpace = '';
            el.removeAttribute('aria-label');
          }
          resolve();
        }, o.settle ?? 420);
        return;
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
}

// ---- 数字（Count Up）・タイプ・時計 ------------------------------------------------
export function countUp(el, from, to, dur = 650, pad = 0) {
  if (!el) return Promise.resolve();
  const fmt = (v) => String(Math.round(v)).padStart(pad, '0');
  const token = (el._cu = (el._cu || 0) + 1);
  if (reduced()) {
    el.textContent = fmt(to);
    return Promise.resolve();
  }
  const t0 = performance.now();
  return new Promise((res) => {
    const f = (now) => {
      if (el._cu !== token) return res();
      const p = Math.min(1, (now - t0) / dur);
      el.textContent = fmt(from + (to - from) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) requestAnimationFrame(f);
      else res();
    };
    requestAnimationFrame(f);
  });
}

/** 1文字ずつ打つ（Typewriter）。cps = 1秒あたりの文字数 */
export function typeText(el, text, cps = 60) {
  if (!el) return Promise.resolve();
  const token = (el._tt = (el._tt || 0) + 1);
  if (reduced()) {
    el.textContent = text;
    return Promise.resolve();
  }
  const chars = [...text];
  const t0 = performance.now();
  return new Promise((res) => {
    const f = (now) => {
      if (el._tt !== token) return res();
      const n = Math.min(chars.length, Math.floor(((now - t0) / 1000) * cps));
      el.textContent = chars.slice(0, n).join('');
      if (n < chars.length) requestAnimationFrame(f);
      else res();
    };
    requestAnimationFrame(f);
  });
}

export const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
export const mss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

export function countdown(el, seconds, { onEnd, fmt = mmss } = {}) {
  if (!el) return () => {};
  let left = seconds;
  el.textContent = fmt(left);
  const id = setInterval(() => {
    left = Math.max(0, left - 1);
    el.textContent = fmt(left);
    if (left === 0) {
      clearInterval(id);
      onEnd?.();
    }
  }, 1000);
  return () => clearInterval(id);
}

export function clock(el) {
  if (!el) return;
  const f = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const tick = () => (el.textContent = f.format(new Date()));
  tick();
  setInterval(tick, 1000);
}

// ---- 試作の操作パネル --------------------------------------------------------------
export function restart(set = {}) {
  const u = new URL(location.href);
  for (const [k, v] of Object.entries(set)) {
    if (v == null) u.searchParams.delete(k);
    else u.searchParams.set(k, v);
  }
  location.href = u.toString();
}

export function demoBar(actions, note) {
  const box = document.createElement('div');
  box.className = 'demo';
  const panel = document.createElement('div');
  panel.className = 'demo-panel';
  panel.hidden = true;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.className = 'demo-toggle';
  toggle.textContent = 'DEMO';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.onclick = () => {
    panel.hidden = !panel.hidden;
    toggle.setAttribute('aria-expanded', String(!panel.hidden));
  };
  for (const [label, fn] of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.onclick = fn;
    panel.append(b);
  }
  const rm = document.createElement('button');
  rm.type = 'button';
  rm.textContent = '動きを減らす';
  const sync = () => rm.setAttribute('aria-pressed', String(html.dataset.motion === 'reduced'));
  rm.onclick = () => {
    if (html.dataset.motion === 'reduced') delete html.dataset.motion;
    else html.dataset.motion = 'reduced';
    sync();
  };
  sync();
  panel.append(rm);
  if (note) {
    const s = document.createElement('small');
    s.textContent = note;
    panel.append(s);
  }
  box.append(panel, toggle);
  document.body.append(box);
}

// ---- 参加者: 問題画面の流れ ----------------------------------------------------------
// 状態: boot → ready → verifying → correct | wrong（→ ready）
export function playerFlow(h = {}) {
  const form = role('answer-form');
  const input = role('answer');
  const submit = role('submit');
  const msg = role('msg');
  const balanceEl = role('balance');
  const points = Number(document.body.dataset.points || 10);
  let balance = Number(balanceEl?.textContent || 120);
  let busy = false;
  countdown(role('timer'), 42 * 60 + 18);

  async function run(answer) {
    if (busy) return;
    if (answer != null) input.value = answer;
    const v = input.value.trim();
    if (!v) {
      if (msg) msg.textContent = '答えを入力してください。';
      h.onEmpty?.();
      input.focus();
      return;
    }
    busy = true;
    if (msg) msg.textContent = '';
    input.readOnly = true;
    submit.disabled = true;
    setState('verifying');
    await Promise.all([h.onVerify?.(), wait(900, 300)]);
    if (/^(ちがう|x|wrong)$/i.test(v)) {
      setState('wrong');
      if (msg) msg.textContent = '一致しません。表記を確かめて、もう一度送信してください。';
      await h.onWrong?.();
      await wait(1200, 200);
      setState('ready');
      input.readOnly = false;
      submit.disabled = false;
      busy = false;
      input.select();
      return;
    }
    setState('correct');
    const from = balance;
    balance += points;
    await h.onCorrect?.({ points, from, to: balance, balanceEl });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    run();
  });
  demoBar(
    [
      ['最初から', () => restart({ state: null })],
      ['正解を再生', () => restart({ state: 'correct' })],
      ['不正解を再生', () => restart({ state: 'wrong' })],
    ],
    '入力欄に「ちがう」と送ると不正解の演出',
  );
  (async () => {
    setState('boot');
    await fontsReady();
    await h.onBoot?.();
    setState('ready');
    const st = param('state');
    if (st === 'correct') await run('サンプル');
    else if (st === 'wrong') await run('ちがう');
  })();
  return { run };
}

// ---- スタッフ: 景品交換の流れ --------------------------------------------------------
// 状態: idle → looking → loaded → confirming → done → handed
export function staffFlow(h = {}) {
  const form = role('lookup-form');
  const code = role('code');
  const confirm = role('confirm');
  const handed = role('handed');
  const rows = $$('[data-prize]');
  const balance = Number(document.body.dataset.balance || 120);
  const qty = new Map(rows.map((r) => [r, 0]));
  let busy = false;
  let stopTtl = null;
  clock(role('clock'));

  const limit = (r) => Math.min(Number(r.dataset.max || 3), Number(r.dataset.stock || 0));
  function update() {
    const loaded = document.body.dataset.state === 'loaded';
    let total = 0;
    for (const r of rows) {
      const q = qty.get(r);
      total += q * Number(r.dataset.price);
      r.querySelector('[data-role="qty"]').textContent = q;
      r.querySelector('[data-step="-1"]').disabled = !loaded || q <= 0;
      r.querySelector('[data-step="1"]').disabled = !loaded || q >= limit(r);
      r.toggleAttribute('data-picked', q > 0);
    }
    const after = balance - total;
    role('total').textContent = total;
    role('after').textContent = after;
    document.body.toggleAttribute('data-short', after < 0);
    confirm.disabled = !loaded || total === 0 || after < 0;
    h.onUpdate?.({ total, after });
  }

  rows.forEach((r) =>
    r.addEventListener('click', (e) => {
      const b = e.target.closest('[data-step]');
      if (!b || b.disabled) return;
      const q = Math.max(0, Math.min(limit(r), qty.get(r) + Number(b.dataset.step)));
      if (q === qty.get(r)) return;
      qty.set(r, q);
      update();
      h.onQty?.(r, q);
    }),
  );
  code.addEventListener('input', () => {
    const p = code.selectionStart;
    code.value = code.value.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1');
    code.setSelectionRange(p, p);
  });

  async function lookup(v) {
    if (busy) return;
    if (v != null) code.value = v;
    if (!code.value.trim()) {
      code.focus();
      return;
    }
    busy = true;
    setState('looking');
    update();
    await Promise.all([h.onLookup?.(), wait(800, 250)]);
    setState('loaded');
    busy = false;
    stopTtl?.();
    stopTtl = countdown(role('ttl'), 58, { fmt: mss });
    update();
    await h.onLoaded?.({ balance });
  }

  async function doConfirm() {
    if (busy || confirm.disabled) return;
    busy = true;
    setState('confirming');
    update();
    await Promise.all([h.onConfirm?.(), wait(1000, 300)]);
    const lines = rows
      .filter((r) => qty.get(r) > 0)
      .map((r) => ({ name: r.dataset.name, qty: qty.get(r), price: Number(r.dataset.price) }));
    const total = lines.reduce((a, l) => a + l.qty * l.price, 0);
    const list = role('receipt-lines');
    if (list) {
      list.replaceChildren(
        ...lines.map((l) => {
          const li = document.createElement('li');
          li.innerHTML = `<span class="r-name"></span><span class="r-qty">×${l.qty}</span><span class="r-pt">${l.qty * l.price}<small> pt</small></span>`;
          li.querySelector('.r-name').textContent = l.name;
          return li;
        }),
      );
    }
    role('receipt-total').textContent = total;
    role('receipt-after').textContent = balance - total;
    stopTtl?.();
    setState('done');
    busy = false;
    await h.onDone?.({ lines, total, before: balance, after: balance - total });
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    lookup();
  });
  confirm.addEventListener('click', doConfirm);
  handed?.addEventListener('click', () => {
    if (document.body.dataset.state !== 'done') return;
    setState('handed');
    handed.disabled = true;
    h.onHanded?.();
  });

  demoBar(
    [
      ['最初から', () => restart({ state: null })],
      ['照会まで', () => restart({ state: 'loaded' })],
      ['確定まで', () => restart({ state: 'done' })],
    ],
    'コード欄に何か入れて「照会」→ 景品を選んで「確定」',
  );
  setState('idle');
  update();
  (async () => {
    await fontsReady();
    await h.onBoot?.();
    const st = param('state');
    if (st === 'loaded' || st === 'done' || st === 'handed') {
      await lookup('K7Q3-9XA2');
      qty.set(rows[0], 1);
      qty.set(rows[1], 1);
      update();
      if (st !== 'loaded') await doConfirm();
      if (st === 'handed') handed.click();
    }
  })();
}
