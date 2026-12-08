import * as fx from '../cyber-fx/fx.js';
import { gridLight } from '../cyber-direction/shared/gridlight.js?v=2';
import { applyMobileLayout } from './mobile-layout/preview.js?v=2';
import { pointsMeter } from './points-meter.js?v=2';
import { answerScan } from './answer-scan.js';

const root = document.documentElement;
const byId = (id) => document.getElementById(id);
const screens = ['home', 'question', 'qr', 'staff'];
const initialParams = new URLSearchParams(location.search);
const publicPreview = root.hasAttribute('data-public-preview') || initialParams.get('preview') === 'public';
const specPalette = initialParams.get('theme') === 'spec';
const mobileLayout = initialParams.get('mobile-layout');
root.toggleAttribute('data-public-preview', publicPreview);
root.dataset.palette = specPalette ? 'spec' : 'neon';
const screenLinks = [...document.querySelectorAll('a[data-screen]')];
const screenNav = document.querySelector('.flow-nav');
const paletteLink = byId('palette-link');
const motionToggle = byId('motion-toggle');
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const stillRequested = (params) => params.has('still') || params.get('motion') === 'reduced';
let motionPaused = stillRequested(initialParams);
let currentScreen = null;
let wave;

const demoTeam = { name: '青藍回路班', code: 'K7Q3-9XA2', balance: 120, questions: 8, cleared: [0, 1, 4] };
let questionSolved = false;
let mapSignalPending = false;
let exchangeCompleted = false;
const currentBalance = () => demoTeam.balance + (questionSolved ? 10 : 0) - (exchangeCompleted ? 10 : 0);

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, fx.reduced() ? 0 : ms));

function updateMotion() {
  const paused = motionPaused || motionPreference.matches;
  motionToggle.checked = paused;
  motionToggle.disabled = motionPreference.matches;
  if (paused) {
    root.dataset.motion = 'reduced';
    rewardMeter.setCleared(questionSolved);
    formScan.stop();
  } else {
    delete root.dataset.motion;
    if (answerForm.hasAttribute('data-analyzing')) formScan.start();
  }
  wave?.stop();
  const settings = getComputedStyle(root);
  const intensity = Number(settings.getPropertyValue('--flow-grid-intensity')) || 0.9;
  const cell = Number.parseFloat(settings.getPropertyValue('--space-10')) || 40;
  wave = paused ? undefined : gridLight({
    host: byId('ambient'), mode: 'wave', cell, dur: fx.dur('ambient'), rest: 1200,
    ease: 'sine', rgb: fx.rgb('ambient'), intensity, varyWave: !specPalette,
  });
}

motionToggle.addEventListener('change', () => {
  motionPaused = motionToggle.checked;
  updateMotion();
});
motionPreference.addEventListener('change', updateMotion);

function addSvg(parent, name, attributes, className) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (className) node.setAttribute('class', className);
  parent.append(node);
  return node;
}

function drawHome() {
  const svg = byId('home-map');
  byId('home-team-name').textContent = demoTeam.name;
  const solved = questionSolved ? [...demoTeam.cleared, 6] : demoTeam.cleared;
  byId('home-progress').textContent = String(solved.length);
  const balance = byId('home-balance');
  if (balance) balance.textContent = String(currentBalance());
  const width = 343;
  const x = (i) => 16 + (i * 300) / 7;
  const y = (i) => i % 2 === 0 ? 16 : 60;
  const bus = 38;
  const current = 6;
  svg.setAttribute('viewBox', `0 0 ${width} 76`);
  svg.setAttribute('aria-label', `回路マップ。${demoTeam.questions}問中${solved.length}問クリア`);
  svg.replaceChildren();
  addSvg(svg, 'path', { d: `M16 ${bus} H316` }, 'bus');
  for (let i = 0; i < demoTeam.questions; i++) {
    const state = solved.includes(i) ? ' on' : i === current ? ' cur' : '';
    addSvg(svg, 'path', { d: `M${x(i)} ${bus} V${y(i)}` }, `stub${state}`);
    addSvg(svg, 'circle', { cx: x(i), cy: y(i), r: 6 }, `node${state}`);
    addSvg(svg, 'text', { x: x(i) + 9, y: y(i) + 4 }, state.trim()).textContent = `Q0${i + 1}`;
  }
  if (mapSignalPending) {
    mapSignalPending = false;
    fx.flowAlong(svg, `M${x(current)} ${y(current)} V${bus} H${x(7)} V${y(7)}`, { dur: 900 });
  }
}

const answerForm = byId('answer-form');
const answerTitle = byId('question-title');
const answerCopy = byId('question-copy');
const answerInput = byId('answer-input');
const answerSubmit = byId('answer-submit');
const answerCircuit = byId('answer-circuit');
const answerResult = byId('answer-result');
const answerCheckBox = byId('answer-check-box');
const answerCheck = byId('answer-check');
const answerFeedback = byId('answer-feedback');
const rewardMeter = pointsMeter(byId('question-points'));
const formScan = answerScan(byId('answer-scan'), answerInput);
const answerAnalysisDuration = 1550;
const answerRevealDelay = 250;
let answerVersion = 0;
let checking;

function setAnalyzing(analyzing) {
  answerForm.toggleAttribute('data-analyzing', analyzing);
  answerSubmit.classList.toggle('is-busy', analyzing);
  if (analyzing && !fx.reduced()) formScan.start();
  else formScan.stop();
}

function showAnswer(show) {
  answerResult.hidden = !show;
  if (show) byId('answer-balance').textContent = String(currentBalance());
}

function resetAnswer({ clear = false, focus = false } = {}) {
  answerVersion++;
  rewardMeter.setCleared(questionSolved);
  if (checking) {
    void checking.result(true);
    checking = undefined;
  }
  answerCheckBox.hidden = true;
  answerCheck.replaceChildren();
  answerCircuit.parentElement.querySelectorAll(':scope > .fx-lock').forEach((node) => node.remove());
  answerCircuit.dataset.s = questionSolved ? 'on' : 'idle';
  answerSubmit.disabled = questionSolved;
  setAnalyzing(false);
  answerInput.readOnly = questionSolved;
  answerFeedback.textContent = questionSolved ? '正解です。10ポイントを獲得しました。' : '解答待ち';
  answerFeedback.classList.remove('is-err');
  if (clear) {
    answerForm.reset();
    answerInput.value = '';
  }
  if (currentScreen === 'question') showAnswer(questionSolved);
  if (focus) answerInput.focus();
}

byId('answer-reset').addEventListener('click', () => {
  questionSolved = false;
  mapSignalPending = false;
  resetAnswer({ clear: true, focus: true });
});

answerForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (answerSubmit.disabled || !answerInput.value.trim()) return;
  const attempt = ++answerVersion;
  const correct = answerInput.value.trim() === 'テスト';
  answerSubmit.disabled = true;
  setAnalyzing(true);
  answerInput.readOnly = true;
  answerFeedback.classList.remove('is-err');
  answerFeedback.textContent = '照合中…';
  answerCheckBox.hidden = false;
  checking = fx.crack(answerCheck, { expect: answerAnalysisDuration });
  await wait(answerAnalysisDuration);
  if (attempt !== answerVersion) return;
  await checking.result(correct);
  if (attempt !== answerVersion) return;
  checking = undefined;
  answerCheckBox.hidden = true;
  setAnalyzing(false);
  if (!correct) {
    answerFeedback.textContent = '不正解です。答えを確認してもう一度送信してください。';
    answerFeedback.classList.add('is-err');
    answerSubmit.disabled = false;
    answerInput.readOnly = false;
    answerInput.focus();
    answerInput.select();
    return;
  }

  questionSolved = true;
  mapSignalPending = true;
  answerFeedback.textContent = '正解です。10ポイントを獲得しました。';
  const lockReady = fx.lockOn(answerInput, { host: answerCircuit.parentElement, ok: true, label: 'MATCH' });
  answerCircuit.dataset.s = 'on';
  await wait(answerRevealDelay);
  if (attempt === answerVersion) {
    showAnswer(true);
    if (fx.reduced()) rewardMeter.setCleared(true);
    else rewardMeter.play();
    void fx.project(answerResult);
    void fx.binaryNum(byId('answer-gain'), { value: 10 });
  }
  const lock = await lockReady;
  if (attempt !== answerVersion) lock.remove();
});

const qrCard = byId('qr-card');
const qrPlate = byId('qr-plate');
const qrTime = byId('qr-time');
const qrReplay = byId('qr-replay');
let qrVersion = 0;
let qrTimer;
let qrHolo;

function stopQr() {
  qrVersion++;
  clearInterval(qrTimer);
  qrHolo?.stop();
  qrHolo = undefined;
  qrPlate.replaceChildren();
  qrReplay.disabled = false;
}

async function playQr() {
  stopQr();
  const playback = qrVersion;
  qrReplay.disabled = true;
  qrTime.textContent = '20';
  qrCard.dataset.expired = 'false';
  await fx.project(qrCard);
  if (qrVersion !== playback) return;
  void fx.tumbler(byId('qr-code'));
  const assembled = await fx.assembleQR(qrPlate, fx.fakeQR(25, 11));
  if (qrVersion !== playback) {
    assembled.cv.remove();
    return;
  }
  qrHolo = fx.holo(qrCard, { drift: false });
  const expires = Date.now() + 20000;
  qrReplay.disabled = false;
  qrTimer = setInterval(() => {
    const remaining = Math.max(0, Math.ceil((expires - Date.now()) / 1000));
    qrTime.textContent = String(remaining);
    if (remaining > 0) return;
    clearInterval(qrTimer);
    qrCard.dataset.expired = 'true';
    qrHolo?.stop();
    qrHolo = undefined;
    assembled.cv.remove();
  }, 250);
}

qrReplay.addEventListener('click', playQr);

const lookupForm = byId('lookup-form');
const lookupInput = byId('lookup-input');
const lookupSubmit = byId('lookup-submit');
const lookupDump = byId('lookup-dump');
const lookupFeedback = byId('lookup-feedback');
const exchangeTeam = byId('exchange-team');
const exchangeConfirm = byId('exchange-confirm');
const exchangeReceipt = byId('exchange-receipt');
const staffLog = byId('staff-log');
let exchangeVersion = 0;

function showStock() {
  const stock = exchangeCompleted ? 17 : 18;
  for (const [id, count] of [['staff-meter-one', stock], ['staff-meter-two', 5]]) {
    const meter = byId(id);
    meter.querySelector('b').textContent = String(count);
    void fx.segMeter(meter.querySelector('.m'), count, 24, { segments: 16 });
  }
}

function log(line, tag = 'OK', clear = false) {
  return fx.terminal(staffLog, [{ out: line, tag }], { clear, caret: false, max: 10 });
}

function resetExchange({ clear = false, focus = false } = {}) {
  exchangeVersion++;
  exchangeTeam.hidden = true;
  exchangeReceipt.hidden = true;
  exchangeConfirm.disabled = false;
  exchangeConfirm.classList.remove('is-busy');
  lookupSubmit.disabled = false;
  lookupSubmit.classList.remove('is-busy');
  lookupInput.readOnly = false;
  lookupDump.hidden = true;
  lookupDump.replaceChildren();
  lookupFeedback.textContent = '試作では K7Q3-9XA2 を使えます。';
  lookupFeedback.classList.remove('is-err');
  if (clear) {
    lookupForm.reset();
    lookupInput.value = '';
  }
  if (focus) lookupInput.focus();
}

byId('exchange-reset').addEventListener('click', () => {
  exchangeCompleted = false;
  resetExchange({ clear: true, focus: true });
  void log('交換画面を開きました。', 'OK', true);
});

lookupForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (lookupSubmit.disabled) return;
  resetExchange();
  const attempt = exchangeVersion;
  const code = lookupInput.value.trim().toUpperCase();
  const matches = code === demoTeam.code;
  lookupSubmit.disabled = true;
  lookupSubmit.classList.add('is-busy');
  lookupInput.readOnly = true;
  lookupFeedback.textContent = '照会中…';
  lookupDump.hidden = false;
  void log('交換コードを照会しています。', 'WAIT');
  await fx.hexDump(lookupDump, { rows: 12, every: 60, max: 8, matchText: matches ? demoTeam.code : 'NO MATCH' });
  if (exchangeVersion !== attempt) return;
  lookupSubmit.classList.remove('is-busy');
  if (!matches) {
    lookupDump.hidden = true;
    lookupFeedback.textContent = 'コードが一致しません。入力を確認してください。';
    lookupFeedback.classList.add('is-err');
    lookupSubmit.disabled = false;
    lookupInput.readOnly = false;
    lookupInput.focus();
    lookupInput.select();
    void log('一致する交換コードがありません。', 'ERR');
    return;
  }
  lookupFeedback.textContent = 'チーム 042 と一致しました。';
  exchangeTeam.hidden = false;
  byId('staff-balance').textContent = String(currentBalance());
  showStock();
  if (exchangeCompleted) {
    exchangeConfirm.disabled = true;
    exchangeReceipt.hidden = false;
    void log('この交換は確定済みです。');
    return;
  }
  void fx.project(exchangeTeam);
  void fx.redact(byId('staff-team-name'), { hold: 200, label: 'T-042' });
  void log('T-042 と一致しました。');
});

exchangeConfirm.addEventListener('click', async () => {
  if (exchangeConfirm.disabled || exchangeTeam.hidden || exchangeCompleted) return;
  const attempt = exchangeVersion;
  exchangeConfirm.disabled = true;
  exchangeConfirm.classList.add('is-busy');
  lookupFeedback.textContent = '交換を記録しています…';
  await wait(700);
  if (attempt !== exchangeVersion) return;
  exchangeCompleted = true;
  exchangeConfirm.classList.remove('is-busy');
  exchangeReceipt.hidden = false;
  lookupFeedback.textContent = '交換を確定しました。受付番号は R-0193 です。';
  byId('staff-balance').textContent = String(currentBalance());
  showStock();
  void fx.project(exchangeReceipt);
  const receiptNumber = byId('receipt-number');
  if (receiptNumber) void fx.tumbler(receiptNumber);
  void log('交換 R-0193 を記録しました。');
});

function showScreen(screen, focus = false) {
  if (screen === currentScreen) return;
  const previous = currentScreen;
  currentScreen = screen;
  if (previous === 'question') resetAnswer();
  if (previous === 'staff') resetExchange();
  if (previous === 'qr') stopQr();
  root.dataset.screen = screen;
  const alternate = new URL(location.href);
  alternate.searchParams.set('theme', specPalette ? 'neon' : 'spec');
  paletteLink.href = alternate.href;
  paletteLink.textContent = specPalette ? '白ネオン' : '藍のSPEC';
  for (const name of screens) byId(`screen-${name}`).hidden = name !== screen;
  for (const link of screenNav.querySelectorAll('a[data-screen]')) {
    if (link.dataset.screen === screen) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (focus) {
    const title = byId(`screen-${screen}`).querySelector('h1');
    title.tabIndex = -1;
    title.focus();
  }
  if (screen === 'home') drawHome();
  if (screen === 'qr') void playQr();
  if (screen === 'staff') {
    resetExchange();
    void log('交換画面を開きました。', 'OK', true);
  }
  if (screen === 'question') {
    resetAnswer();
    void fx.scramble(answerTitle, undefined, { maxSpan: fx.dur('decrypt') });
    void fx.scramble(answerCopy, undefined, { pre: 'glyph', maxSpan: fx.dur('decrypt'), gap: 12, delay: 120 });
  }
}

function screenFromUrl() {
  const selected = new URLSearchParams(location.search).get('screen');
  if (publicPreview && selected === 'staff') return 'home';
  return screens.includes(selected) ? selected : 'home';
}

for (const link of screenLinks) {
  const destination = new URL(location.href);
  destination.searchParams.set('screen', link.dataset.screen);
  link.href = destination.href;
  link.addEventListener('click', (event) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (link.dataset.screen === currentScreen) return;
    const next = new URL(location.href);
    next.searchParams.set('screen', link.dataset.screen);
    history.pushState(null, '', next);
    showScreen(link.dataset.screen, true);
  });
}

addEventListener('popstate', () => showScreen(screenFromUrl(), true));
updateMotion();
showScreen(screenFromUrl());

if (!specPalette) {
  const compared = ['balanced', 'compact', 'map-first'].includes(mobileLayout);
  applyMobileLayout(compared ? mobileLayout : 'adopted');
}
