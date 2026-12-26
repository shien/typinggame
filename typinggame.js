import { WordMatcher } from './romaji.js';
import { getPackQuestions, shuffleQuestions } from './questions.js';
import { sound } from './audio.js';

const STORAGE_BEST_KEY = 'typinggame_best_v1';

const MODE = {
  TITLE: 'title',
  PLAYING: 'playing',
  PAUSED: 'paused',
  FINISH: 'finish',
};

const skyPane = document.getElementById('skyPane');
const skyCanvas = document.getElementById('skyCanvas');
const skyCtx = skyCanvas.getContext('2d');
const typingPane = document.getElementById('typingPane');
const canvas = document.getElementById('typinggame');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
const mobileInput = document.getElementById('mobileInput');

function loadSprite(src) {
  const img = new Image();
  img.src = src;
  return img;
}

const SPRITES = {
  birdUp: loadSprite('images/bird-up.png'),
  birdMid: loadSprite('images/bird-mid.png'),
  birdDown: loadSprite('images/bird-down.png'),
  cloud: loadSprite('images/cloud.png'),
  moon: loadSprite('images/moon.png'),
  planet: loadSprite('images/planet.png'),
};

const startOverlay = document.getElementById('startOverlay');
const pauseOverlay = document.getElementById('pauseOverlay');
const resultOverlay = document.getElementById('resultOverlay');
const gameControls = document.getElementById('gameControls');
const btnPause = document.getElementById('btnPause');
const btnExit = document.getElementById('btnExit');
const btnResume = document.getElementById('btnResume');
const btnPauseExit = document.getElementById('btnPauseExit');
const bestScoreEl = document.getElementById('bestScoreValue');
const btnMute = document.getElementById('btnMute');
const btnStart = document.getElementById('btnStart');
const btnRetry = document.getElementById('btnRetry');
const btnBackToTitle = document.getElementById('btnBackToTitle');
const packButtons = Array.from(document.querySelectorAll('#packSelector .chip-btn'));
const enModeGroup = document.getElementById('enModeGroup');
const enModeButtons = Array.from(document.querySelectorAll('#enModeSelector .chip-btn'));
const timeButtons = Array.from(document.querySelectorAll('#timeSelector .chip-btn'));

const resultRankEl = document.getElementById('resultRank');
const resultScoreTitleEl = document.getElementById('resultScoreTitle');
const newBestPillEl = document.getElementById('newBestPill');
const statWordsEl = document.getElementById('statWords');
const statMaxComboEl = document.getElementById('statMaxCombo');
const statKpmEl = document.getElementById('statKpm');
const statAccuracyEl = document.getElementById('statAccuracy');
const statBonusTimeEl = document.getElementById('statBonusTime');
const statMissedCharsEl = document.getElementById('statMissedChars');
const statAltitudeEl = document.getElementById('statAltitude');

let state = {
  mode: MODE.TITLE,
  packId: 'japanese',
  enWordMode: 'normal',
  timeLimit: 60,
  timeLeft: 60,
  bonusTimeAdded: 0,
  lastFrameTime: 0,
  score: 0,
  combo: 0,
  maxCombo: 0,
  correctKeys: 0,
  missKeys: 0,
  missCharCounts: {},
  wordsCleared: 0,
  wordHadMiss: false,
  wordMissCount: 0,
  queue: [],
  queueIndex: 0,
  matcher: null,
  shakeTime: 0,
  comboPulse: 0,
  birdAltitude: 0,
  birdFlap: 0,
  birdHop: 0,
  flapPhase: 0,
  achievedBodies: new Set(),
  skyBanners: [],
  comboBanners: [],
  popups: [],
  skyWidth: 800,
  skyHeight: 260,
  width: 800,
  height: 300,
};

const STARS = Array.from({ length: 55 }, (_, i) => ({
  rx: ((i * 137.5) % 100) / 100,
  ry: ((i * 73.1) % 100) / 100,
  size: 1 + (i % 3) * 0.75,
  phase: i * 0.9,
}));

const CLOUDS = Array.from({ length: 6 }, (_, i) => ({
  rx: (i * 0.21) % 1.2,
  ry: 0.15 + (i % 3) * 0.16,
  scale: 0.75 + (i % 3) * 0.25,
  speed: 0.008 + (i % 2) * 0.005,
}));

function isTestMode() {
  return (
    (state.packId === 'en-words' || state.packId === 'en-sentences') &&
    state.enWordMode === 'test'
  );
}

function getBestScoreKey() {
  return isTestMode() ? `${state.packId}:test` : state.packId;
}

function loadBestScores() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_BEST_KEY) || '{}');
  } catch {
    return {};
  }
}

function getBestScore(packId) {
  const scores = loadBestScores();
  return Number(scores[packId] || 0);
}

function saveBestScore(packId, score) {
  const scores = loadBestScores();
  const prev = Number(scores[packId] || 0);
  if (score > prev) {
    scores[packId] = score;
    localStorage.setItem(STORAGE_BEST_KEY, JSON.stringify(scores));
    return true;
  }
  return false;
}

function updateBestHeader() {
  bestScoreEl.textContent = getBestScore(getBestScoreKey()).toLocaleString();
}

function updateMuteIcon() {
  btnMute.textContent = sound.muted ? '🔇' : '🔊';
}

function resizeCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const skyRect = skyPane.getBoundingClientRect();
  state.skyWidth = Math.max(320, skyRect.width);
  state.skyHeight = Math.max(150, skyRect.height);
  skyCanvas.width = Math.floor(state.skyWidth * dpr);
  skyCanvas.height = Math.floor(state.skyHeight * dpr);
  skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const typingRect = typingPane.getBoundingClientRect();
  state.width = Math.max(320, typingRect.width);
  state.height = Math.max(180, typingRect.height);
  canvas.width = Math.floor(state.width * dpr);
  canvas.height = Math.floor(state.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function buildQuestionQueue() {
  let list = getPackQuestions(state.packId);
  if (isTestMode()) {
    list = list.filter((q) => Boolean(q.reading));
  }
  return shuffleQuestions(list);
}

function nextWord() {
  if (state.queueIndex >= state.queue.length) {
    state.queue = buildQuestionQueue();
    state.queueIndex = 0;
  }
  const q = state.queue[state.queueIndex++];
  state.matcher = new WordMatcher(q);
  state.wordHadMiss = false;
  state.wordMissCount = 0;
}

function syncControlsVisibility() {
  const inRun = state.mode === MODE.PLAYING || state.mode === MODE.PAUSED;
  gameControls.classList.toggle('hidden', !inRun);
}

function startGame() {
  state.mode = MODE.PLAYING;
  state.timeLeft = state.timeLimit;
  state.bonusTimeAdded = 0;
  state.lastFrameTime = performance.now();
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.correctKeys = 0;
  state.missKeys = 0;
  state.missCharCounts = {};
  state.wordsCleared = 0;
  state.wordMissCount = 0;
  state.shakeTime = 0;
  state.comboPulse = 0;
  state.birdAltitude = 0;
  state.birdFlap = 0;
  state.birdHop = 0;
  state.achievedBodies = new Set();
  state.skyBanners = [];
  state.comboBanners = [];
  state.popups = [];
  state.queue = buildQuestionQueue();
  state.queueIndex = 0;
  nextWord();

  startOverlay.classList.add('hidden');
  pauseOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
  syncControlsVisibility();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  sound.ensureContext();
}

function pauseGame() {
  if (state.mode !== MODE.PLAYING) return;
  state.mode = MODE.PAUSED;
  pauseOverlay.classList.remove('hidden');
  syncControlsVisibility();
}

function resumeGame() {
  if (state.mode !== MODE.PAUSED) return;
  state.mode = MODE.PLAYING;
  state.lastFrameTime = performance.now();
  pauseOverlay.classList.add('hidden');
  syncControlsVisibility();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function showTitle() {
  state.mode = MODE.TITLE;
  pauseOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
  startOverlay.classList.remove('hidden');
  syncControlsVisibility();
  updateBestHeader();
}

function computeRank(kpm, accuracy) {
  const weighted = kpm * (accuracy / 100);
  if (weighted >= 480) return 'S';
  if (weighted >= 320) return 'A';
  if (weighted >= 190) return 'B';
  if (weighted >= 95) return 'C';
  return 'D';
}

function getSpaceThreshold() {
  return Math.max(8000, state.timeLimit * 180);
}

function formatAltitude(alt) {
  if (alt <= 0.0001) return '1 m · 🌱 地上';
  if (alt < 0.14) {
    const meters = Math.max(1, Math.round(1 + (alt / 0.14) * 99999));
    return meters < 1000 ? `${meters} m · ☁️ 空` : `${Math.round(meters / 1000)} km · ☁️ 空`;
  }
  if (alt < 0.25) {
    const km = Math.round(100 + ((alt - 0.14) / 0.11) * 384300);
    return `${km.toLocaleString()} km · 🌙 月エリア`;
  }
  if (alt < 0.36) return '4,140万 km · ♀ 金星エリア';
  if (alt < 0.47) return '7,830万 km · ♂ 火星エリア';
  if (alt < 0.58) return '9,170万 km · ☿ 水星エリア';
  if (alt < 0.70) return '6.3億 km · ♃ 木星エリア';
  if (alt < 0.81) return '12.8億 km · ♄ 土星エリア';
  if (alt < 0.91) return '27.2億 km · ⛢ 天王星エリア';
  return '43.5億 km · ♆ 海王星エリア';
}

function finishGame() {
  if (state.mode === MODE.FINISH) return;
  state.mode = MODE.FINISH;
  pauseOverlay.classList.add('hidden');
  syncControlsVisibility();

  const elapsed = Math.max(1, state.timeLimit + state.bonusTimeAdded - state.timeLeft);
  const totalKeys = state.correctKeys + state.missKeys;
  const accuracy = totalKeys > 0 ? Math.round((state.correctKeys / totalKeys) * 100) : 100;
  const kpm = Math.round((state.correctKeys / elapsed) * 60);
  const rank = computeRank(kpm, accuracy);
  const isNewBest = state.score > 0 && saveBestScore(getBestScoreKey(), state.score);

  updateBestHeader();
  sound.playFinish(isNewBest);

  resultRankEl.textContent = rank;
  resultScoreTitleEl.textContent = `⭐ ${state.score.toLocaleString()} pts`;
  newBestPillEl.classList.toggle('hidden', !isNewBest);
  statWordsEl.textContent = String(state.wordsCleared);
  statMaxComboEl.textContent = String(state.maxCombo);
  statKpmEl.textContent = String(kpm);
  statAccuracyEl.textContent = `${accuracy}%`;
  statBonusTimeEl.textContent = `+${state.bonusTimeAdded}s`;

  const finalAlt = Math.max(state.birdAltitude, Math.min(1, state.score / getSpaceThreshold()));
  statAltitudeEl.textContent = formatAltitude(finalAlt);

  const topMissed = Object.entries(state.missCharCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([ch, cnt]) => `${ch === ' ' ? 'SPACE' : ch} (${cnt}回)`)
    .join(' / ');
  statMissedCharsEl.textContent = topMissed || '✨ ミスなし！';

  resultOverlay.classList.remove('hidden');
}

function addPopup(text, color) {
  state.popups.push({
    text,
    color,
    x: state.width / 2,
    y: state.height * 0.22,
    life: 0.75,
    maxLife: 0.75,
  });
}

function addSkyBanner(text, color = '#fde047') {
  state.skyBanners.push({
    text,
    color,
    life: 1.6,
    maxLife: 1.6,
  });
}

function addComboBanner(text, combo) {
  const color =
    combo >= 50
      ? '#fb7185'
      : combo >= 30
        ? '#fde047'
        : combo >= 20
          ? '#34d399'
          : '#22d3ee';
  state.comboBanners.push({
    text,
    color,
    life: 0.85,
    maxLife: 0.85,
  });
}

function handleTypedChar(ch) {
  if (state.mode !== MODE.PLAYING || !state.matcher) return;

  const result = state.matcher.inputChar(ch);
  if (result.hit) {
    state.correctKeys += 1;
    state.combo += 1;
    if (state.combo > state.maxCombo) {
      state.maxCombo = state.combo;
    }
    const multiplier = 1 + Math.floor(state.combo / 10) * 0.25;
    state.score += Math.round(10 * multiplier);
    state.comboPulse = 1;
    state.birdFlap = 1;
    state.birdHop = 1;
    state.flapPhase = (state.flapPhase + 1) % 4;
    sound.playHit(state.combo);

    if (state.combo >= 10 && state.combo % 10 === 0) {
      addComboBanner(`${state.combo} combo !`, state.combo);
    }

    if (state.combo > 0 && state.combo % 50 === 0) {
      state.timeLeft += 1;
      state.bonusTimeAdded += 1;
      addPopup('⏱️ +1s', '#fde047');
    }

    if (ch === ' ') {
      state.wordMissCount = 0;
    }

    if (result.wordComplete) {
      state.wordsCleared += 1;
      const bonus = state.wordHadMiss ? 50 : 100;
      state.score += bonus;
      addPopup(
        state.wordHadMiss ? `✅ +${bonus}` : `✨ +${bonus}`,
        state.wordHadMiss ? '#38bdf8' : '#34d399'
      );
      sound.playClear(!state.wordHadMiss);
      nextWord();
    }
  } else {
    const expectedChar = state.matcher.getDisplayParts().current;
    if (expectedChar) {
      state.missCharCounts[expectedChar] = (state.missCharCounts[expectedChar] || 0) + 1;
    }
    state.missKeys += 1;
    state.combo = 0;
    state.wordHadMiss = true;
    state.wordMissCount += 1;
    state.shakeTime = 0.22;
    sound.playMiss();
  }
}

function isTypableKey(key) {
  return key.length === 1 && /^[a-zA-Z0-9 \-!?.,/_':]$/.test(key);
}

window.addEventListener('keydown', (e) => {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;

  if (state.mode === MODE.TITLE) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startGame();
    }
    return;
  }

  if (state.mode === MODE.PAUSED) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      resumeGame();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      showTitle();
    }
    return;
  }

  if (state.mode === MODE.FINISH) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      startGame();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      showTitle();
    }
    return;
  }

  // Playing mode
  if (e.key === 'Escape') {
    e.preventDefault();
    pauseGame();
    return;
  }

  if (isTypableKey(e.key)) {
    // When hidden mobileInput is focused, let its 'input' event handle printable chars once
    if (e.target === mobileInput) {
      return;
    }
    if (e.key === ' ' || e.key === '/') {
      e.preventDefault();
    }
    handleTypedChar(e.key);
  }
});

// Mobile / touch fallback via hidden input (touch only so desktop clicks don't double-fire)
canvas.addEventListener('pointerdown', (e) => {
  if (state.mode === MODE.PLAYING && e.pointerType === 'touch') {
    mobileInput.focus();
  }
});

mobileInput.addEventListener('input', () => {
  const val = mobileInput.value;
  mobileInput.value = '';
  for (const ch of val) {
    if (isTypableKey(ch)) {
      handleTypedChar(ch);
    }
  }
});

packButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    packButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.packId = btn.dataset.pack;
    const hasTestMode =
      state.packId === 'en-words' || state.packId === 'en-sentences';
    enModeGroup.classList.toggle('hidden', !hasTestMode);
    updateBestHeader();
  });
});

enModeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    enModeButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.enWordMode = btn.dataset.mode;
    updateBestHeader();
  });
});

timeButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    timeButtons.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    state.timeLimit = Number(btn.dataset.time) || 60;
  });
});

btnMute.addEventListener('click', () => {
  sound.toggleMute();
  updateMuteIcon();
});

btnStart.addEventListener('click', startGame);
btnRetry.addEventListener('click', startGame);
btnBackToTitle.addEventListener('click', showTitle);
btnPause.addEventListener('click', pauseGame);
btnExit.addEventListener('click', showTitle);
btnResume.addEventListener('click', resumeGame);
btnPauseExit.addEventListener('click', showTitle);

window.addEventListener('resize', resizeCanvas);

// --- Canvas Rendering ---

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function lerpRgb(c1, c2, t) {
  const r = Math.round(lerp(c1[0], c2[0], t));
  const g = Math.round(lerp(c1[1], c2[1], t));
  const b = Math.round(lerp(c1[2], c2[2], t));
  return `rgb(${r}, ${g}, ${b})`;
}

const SOLAR_BODIES = [
  { id: 'moon', label: '🌙 月', alt: 0.20, rx: 0.76, size: 78 },
  { id: 'venus', label: '♀ 金星', alt: 0.31, rx: 0.72, size: 74 },
  { id: 'mars', label: '♂ 火星', alt: 0.42, rx: 0.80, size: 70 },
  { id: 'mercury', label: '☿ 水星', alt: 0.53, rx: 0.70, size: 60 },
  { id: 'jupiter', label: '♃ 木星', alt: 0.64, rx: 0.78, size: 102 },
  { id: 'saturn', label: '♄ 土星', alt: 0.75, rx: 0.74, size: 96 },
  { id: 'uranus', label: '⛢ 天王星', alt: 0.86, rx: 0.80, size: 88 },
  { id: 'neptune', label: '♆ 海王星', alt: 0.96, rx: 0.73, size: 82 },
];

function drawVectorPlanet(id, x, y, r) {
  skyCtx.save();
  skyCtx.translate(x, y);

  if (id === 'venus') {
    const g = skyCtx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(1, '#d97706');
    skyCtx.fillStyle = g;
    skyCtx.beginPath();
    skyCtx.arc(0, 0, r, 0, Math.PI * 2);
    skyCtx.fill();
    skyCtx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    skyCtx.beginPath();
    skyCtx.ellipse(0, -r * 0.25, r * 0.72, r * 0.14, 0.1, 0, Math.PI * 2);
    skyCtx.ellipse(0, r * 0.22, r * 0.65, r * 0.12, -0.08, 0, Math.PI * 2);
    skyCtx.fill();
  } else if (id === 'mars') {
    const g = skyCtx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    g.addColorStop(0, '#fb923c');
    g.addColorStop(1, '#9a3412');
    skyCtx.fillStyle = g;
    skyCtx.beginPath();
    skyCtx.arc(0, 0, r, 0, Math.PI * 2);
    skyCtx.fill();
    skyCtx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    skyCtx.beginPath();
    skyCtx.ellipse(0, -r * 0.78, r * 0.34, r * 0.14, 0, 0, Math.PI * 2);
    skyCtx.fill();
    skyCtx.fillStyle = 'rgba(124, 45, 18, 0.45)';
    skyCtx.beginPath();
    skyCtx.arc(-r * 0.25, r * 0.15, r * 0.18, 0, Math.PI * 2);
    skyCtx.arc(r * 0.3, -r * 0.1, r * 0.12, 0, Math.PI * 2);
    skyCtx.fill();
  } else if (id === 'mercury') {
    const g = skyCtx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    g.addColorStop(0, '#cbd5e1');
    g.addColorStop(1, '#475569');
    skyCtx.fillStyle = g;
    skyCtx.beginPath();
    skyCtx.arc(0, 0, r, 0, Math.PI * 2);
    skyCtx.fill();
    skyCtx.fillStyle = 'rgba(30, 41, 59, 0.35)';
    skyCtx.beginPath();
    skyCtx.arc(-r * 0.3, -r * 0.1, r * 0.18, 0, Math.PI * 2);
    skyCtx.arc(r * 0.25, r * 0.25, r * 0.22, 0, Math.PI * 2);
    skyCtx.arc(r * 0.18, -r * 0.4, r * 0.11, 0, Math.PI * 2);
    skyCtx.fill();
  } else if (id === 'jupiter') {
    skyCtx.beginPath();
    skyCtx.arc(0, 0, r, 0, Math.PI * 2);
    skyCtx.clip();
    const g = skyCtx.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, '#fde68a');
    g.addColorStop(0.28, '#d97706');
    g.addColorStop(0.5, '#fef3c7');
    g.addColorStop(0.74, '#b45309');
    g.addColorStop(1, '#f59e0b');
    skyCtx.fillStyle = g;
    skyCtx.fillRect(-r, -r, r * 2, r * 2);
    // Great Red Spot
    skyCtx.fillStyle = '#dc2626';
    skyCtx.beginPath();
    skyCtx.ellipse(r * 0.26, r * 0.22, r * 0.24, r * 0.13, -0.1, 0, Math.PI * 2);
    skyCtx.fill();
  } else if (id === 'saturn') {
    const g = skyCtx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r * 0.72);
    g.addColorStop(0, '#fef08a');
    g.addColorStop(1, '#b45309');
    skyCtx.fillStyle = g;
    skyCtx.beginPath();
    skyCtx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    skyCtx.fill();
    skyCtx.strokeStyle = 'rgba(253, 224, 71, 0.8)';
    skyCtx.lineWidth = Math.max(3, r * 0.12);
    skyCtx.beginPath();
    skyCtx.ellipse(0, 0, r * 1.15, r * 0.28, -0.25, 0, Math.PI * 2);
    skyCtx.stroke();
  } else if (id === 'neptune') {
    const g = skyCtx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    g.addColorStop(0, '#60a5fa');
    g.addColorStop(1, '#1e3a8a');
    skyCtx.fillStyle = g;
    skyCtx.beginPath();
    skyCtx.arc(0, 0, r, 0, Math.PI * 2);
    skyCtx.fill();
    skyCtx.fillStyle = 'rgba(191, 219, 254, 0.35)';
    skyCtx.beginPath();
    skyCtx.ellipse(-r * 0.15, -r * 0.2, r * 0.55, r * 0.1, 0.08, 0, Math.PI * 2);
    skyCtx.fill();
  }
  skyCtx.restore();
}

function drawSatellite(x, y) {
  skyCtx.save();
  skyCtx.translate(x, y);
  skyCtx.rotate(-0.22);
  // Solar panels
  skyCtx.fillStyle = '#2563eb';
  skyCtx.strokeStyle = '#93c5fd';
  skyCtx.lineWidth = 1.5;
  skyCtx.fillRect(-34, -8, 22, 16);
  skyCtx.strokeRect(-34, -8, 22, 16);
  skyCtx.fillRect(12, -8, 22, 16);
  skyCtx.strokeRect(12, -8, 22, 16);
  // Gold body
  skyCtx.fillStyle = '#facc15';
  skyCtx.fillRect(-10, -10, 20, 20);
  // Dish
  skyCtx.strokeStyle = '#e2e8f0';
  skyCtx.beginPath();
  skyCtx.arc(0, 14, 7, Math.PI * 1.1, Math.PI * 1.9);
  skyCtx.stroke();
  skyCtx.restore();
}

function drawSpaceship(x, y) {
  skyCtx.save();
  skyCtx.translate(x, y);
  skyCtx.rotate(0.55);
  // Flame
  skyCtx.fillStyle = '#fb923c';
  skyCtx.beginPath();
  skyCtx.moveTo(-6, 16);
  skyCtx.lineTo(0, 30);
  skyCtx.lineTo(6, 16);
  skyCtx.closePath();
  skyCtx.fill();
  // Fins
  skyCtx.fillStyle = '#0284c7';
  skyCtx.beginPath();
  skyCtx.moveTo(-9, 6);
  skyCtx.lineTo(-17, 17);
  skyCtx.lineTo(-7, 15);
  skyCtx.moveTo(9, 6);
  skyCtx.lineTo(17, 17);
  skyCtx.lineTo(7, 15);
  skyCtx.fill();
  // Body
  skyCtx.fillStyle = '#f8fafc';
  skyCtx.beginPath();
  skyCtx.ellipse(0, 0, 10, 19, 0, 0, Math.PI * 2);
  skyCtx.fill();
  // Window
  skyCtx.fillStyle = '#22d3ee';
  skyCtx.beginPath();
  skyCtx.arc(0, -4, 4.5, 0, Math.PI * 2);
  skyCtx.fill();
  skyCtx.restore();
}

function drawUfo(x, y, now) {
  skyCtx.save();
  skyCtx.translate(x, y + Math.sin(now * 0.005) * 4);
  // Dome
  skyCtx.fillStyle = 'rgba(103, 232, 249, 0.85)';
  skyCtx.beginPath();
  skyCtx.arc(0, -4, 13, Math.PI, 0);
  skyCtx.fill();
  // Saucer
  skyCtx.fillStyle = '#94a3b8';
  skyCtx.beginPath();
  skyCtx.ellipse(0, 0, 26, 8, 0, 0, Math.PI * 2);
  skyCtx.fill();
  // Lights
  const colors = ['#fde047', '#34d399', '#fb7185'];
  for (let i = -1; i <= 1; i++) {
    skyCtx.fillStyle = colors[i + 1];
    skyCtx.beginPath();
    skyCtx.arc(i * 12, 1, 2.5, 0, Math.PI * 2);
    skyCtx.fill();
  }
  skyCtx.restore();
}

function drawSkyBackground(w, h, now) {
  const alt = state.birdAltitude;
  // Sky stops: 0 = daytime sky, 0.20 = stratosphere, 0.35+ = deep space
  const skyTop =
    alt < 0.22
      ? lerpRgb([14, 116, 174], [30, 27, 75], alt / 0.22)
      : lerpRgb([30, 27, 75], [2, 6, 23], Math.min(1, (alt - 0.22) / 0.25));
  const skyBot =
    alt < 0.22
      ? lerpRgb([56, 189, 248], [67, 56, 202], alt / 0.22)
      : lerpRgb([67, 56, 202], [15, 23, 42], Math.min(1, (alt - 0.22) / 0.25));

  const grad = skyCtx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, skyTop);
  grad.addColorStop(1, skyBot);
  skyCtx.fillStyle = grad;
  skyCtx.fillRect(0, 0, w, h);

  // Twinkling stars (fade in above alt 0.12)
  const starAlphaBase = Math.max(0, Math.min(1, (alt - 0.12) / 0.2));
  if (starAlphaBase > 0.01) {
    for (const s of STARS) {
      const twinkle = 0.45 + 0.55 * Math.sin(now * 0.003 + s.phase);
      skyCtx.fillStyle = `rgba(248, 250, 252, ${starAlphaBase * twinkle})`;
      skyCtx.beginPath();
      skyCtx.arc(s.rx * w, s.ry * h, s.size, 0, Math.PI * 2);
      skyCtx.fill();
    }
  }

  // Cloud sprites (fade out above alt 0.22)
  const cloudAlpha = Math.max(0, 1 - alt / 0.22) * 0.88;
  if (cloudAlpha > 0.01 && SPRITES.cloud.complete && SPRITES.cloud.naturalWidth > 0) {
    skyCtx.save();
    skyCtx.globalAlpha = cloudAlpha;
    for (const c of CLOUDS) {
      const cw = 96 * c.scale;
      const cx = (((c.rx + now * 0.000018 * c.speed * 60) % 1.25) - 0.12) * w;
      const cy = c.ry * h + alt * h * 1.4;
      skyCtx.drawImage(SPRITES.cloud, cx - cw / 2, cy - cw / 2, cw, cw);
    }
    skyCtx.restore();
  }

  // Solar System progression: Moon -> Venus -> Mars -> Mercury -> Jupiter -> Saturn -> Uranus -> Neptune
  for (const body of SOLAR_BODIES) {
    const delta = alt - body.alt;
    if (Math.abs(delta) > 0.16) continue;
    const progress = (delta + 0.16) / 0.32; // 0 (top) -> 1 (bottom)
    const alpha = Math.sin(progress * Math.PI);
    const bx = w * body.rx;
    const by = lerp(-body.size * 0.6, h + body.size * 0.6, progress);

    skyCtx.save();
    skyCtx.globalAlpha = Math.max(0, Math.min(1, alpha * 1.1));
    if (body.id === 'moon' && SPRITES.moon.complete && SPRITES.moon.naturalWidth > 0) {
      skyCtx.drawImage(SPRITES.moon, bx - body.size / 2, by - body.size / 2, body.size, body.size);
    } else if (body.id === 'uranus' && SPRITES.planet.complete && SPRITES.planet.naturalWidth > 0) {
      skyCtx.drawImage(SPRITES.planet, bx - body.size / 2, by - body.size / 2, body.size, body.size);
    } else {
      drawVectorPlanet(body.id, bx, by, body.size * 0.45);
    }
    // Planet name label
    skyCtx.fillStyle = 'rgba(248, 250, 252, 0.9)';
    skyCtx.font = '700 12px "M PLUS Rounded 1c", system-ui, sans-serif';
    skyCtx.textAlign = 'center';
    skyCtx.fillText(body.label, bx, by + body.size * 0.56);
    skyCtx.restore();
  }

  // Artificial Satellite (alt 0.14 - 0.34)
  if (alt >= 0.14 && alt <= 0.34) {
    const sx = ((now * 0.04) % (w + 120)) - 60;
    const sy = h * 0.36;
    drawSatellite(sx, sy);
  }

  // Spaceship (alt 0.36 - 0.62)
  if (alt >= 0.36 && alt <= 0.62) {
    const rx = ((now * 0.055) % (w + 140)) - 70;
    const ry = h * 0.68 - (rx / w) * h * 0.35;
    drawSpaceship(rx, ry);
  }

  // UFO (alt 0.58 - 0.92)
  if (alt >= 0.58 && alt <= 0.92) {
    const ux = w - (((now * 0.045) % (w + 140)) - 70);
    const uy = h * 0.38;
    drawUfo(ux, uy, now);
  }
}

function drawSkyBird(w, h, now) {
  const groundY = h * 0.80;
  const spaceY = h * 0.34;
  const trackX = 24;

  // Altitude gauge on left edge
  skyCtx.save();
  skyCtx.strokeStyle = 'rgba(248, 250, 252, 0.28)';
  skyCtx.lineWidth = 3;
  skyCtx.lineCap = 'round';
  skyCtx.beginPath();
  skyCtx.moveTo(trackX, spaceY);
  skyCtx.lineTo(trackX, groundY);
  skyCtx.stroke();

  const markerY = groundY - (groundY - spaceY) * state.birdAltitude;
  skyCtx.strokeStyle = state.birdAltitude >= 0.95 ? '#fde047' : '#fb923c';
  skyCtx.beginPath();
  skyCtx.moveTo(trackX, groundY);
  skyCtx.lineTo(trackX, markerY);
  skyCtx.stroke();

  skyCtx.font = '14px system-ui, sans-serif';
  skyCtx.textAlign = 'center';
  skyCtx.textBaseline = 'middle';
  skyCtx.fillText('🌌', trackX, spaceY - 14);
  skyCtx.fillText('🌱', trackX, groundY + 14);

  // Bird position in upper pane
  const birdX = Math.max(85, w * 0.28 + state.birdAltitude * w * 0.22);
  const hopOffset = Math.sin(state.birdHop * Math.PI) * 14;
  const gentleBob = Math.sin(now * 0.004) * 4;
  const birdY = markerY - hopOffset + gentleBob;

  // Stardust trail near/in space
  if (state.birdAltitude >= 0.72) {
    skyCtx.fillStyle = state.birdAltitude >= 0.98 ? '#fde047' : '#67e8f9';
    for (let i = 1; i <= 4; i++) {
      skyCtx.globalAlpha = 0.78 - i * 0.16;
      skyCtx.beginPath();
      skyCtx.arc(birdX - 30 - i * 12, birdY + Math.sin(now * 0.01 + i) * 4, 3.5 - i * 0.5, 0, Math.PI * 2);
      skyCtx.fill();
    }
    skyCtx.globalAlpha = 1;
  }

  // Choose flapping sprite frame
  let sprite = SPRITES.birdMid;
  if (state.birdFlap > 0) {
    const cycle = [SPRITES.birdUp, SPRITES.birdMid, SPRITES.birdDown, SPRITES.birdMid];
    sprite = cycle[state.flapPhase % cycle.length];
  } else if (Math.sin(now * 0.006) > 0.65) {
    sprite = SPRITES.birdUp;
  }

  const birdSize = Math.min(104, Math.max(68, h * 0.34));
  if (sprite.complete && sprite.naturalWidth > 0) {
    skyCtx.translate(birdX, birdY);
    skyCtx.rotate(-state.birdHop * 0.12);
    skyCtx.drawImage(sprite, -birdSize / 2, -birdSize / 2, birdSize, birdSize);
  }
  skyCtx.restore();
}

function drawSkyHud(w) {
  const pad = Math.min(28, w * 0.04);
  const barW = w - pad * 2;
  const ratio = Math.max(0, Math.min(1, state.timeLeft / state.timeLimit));

  // Timer progress bar
  skyCtx.fillStyle = 'rgba(15, 23, 42, 0.55)';
  skyCtx.beginPath();
  skyCtx.roundRect(pad, 12, barW, 9, 5);
  skyCtx.fill();

  const barColor = ratio > 0.35 ? '#22d3ee' : ratio > 0.15 ? '#fbbf24' : '#fb7185';
  if (ratio > 0) {
    skyCtx.fillStyle = barColor;
    skyCtx.beginPath();
    skyCtx.roundRect(pad, 12, Math.max(10, barW * ratio), 9, 5);
    skyCtx.fill();
  }

  // Stats row (icon-first visual HUD)
  const statsY = 44;
  const totalKeys = state.correctKeys + state.missKeys;
  const acc = totalKeys > 0 ? Math.round((state.correctKeys / totalKeys) * 100) : 100;

  skyCtx.textBaseline = 'middle';

  // Left: Timer & Words Cleared
  skyCtx.textAlign = 'left';
  skyCtx.fillStyle = barColor;
  skyCtx.font = '800 20px Inter, system-ui, sans-serif';
  skyCtx.fillText(`⏱️ ${state.timeLeft.toFixed(1)}s`, pad, statsY);

  skyCtx.fillStyle = '#e2e8f0';
  skyCtx.font = '700 16px Inter, system-ui, sans-serif';
  skyCtx.fillText(`✅ ${state.wordsCleared}`, pad + 108, statsY);

  // Right: Score, Combo, Accuracy
  skyCtx.textAlign = 'right';
  skyCtx.fillStyle = '#f8fafc';
  skyCtx.font = '800 20px Inter, system-ui, sans-serif';
  skyCtx.fillText(`⭐ ${state.score.toLocaleString()}`, w - pad, statsY);

  const comboScale = 1 + state.comboPulse * 0.18;
  skyCtx.save();
  skyCtx.translate(w - pad - 110, statsY);
  skyCtx.scale(comboScale, comboScale);
  skyCtx.fillStyle = state.combo >= 10 ? '#fbbf24' : '#34d399';
  skyCtx.font = '800 17px Inter, system-ui, sans-serif';
  skyCtx.fillText(`🔥 ${state.combo}`, 0, 0);
  skyCtx.restore();

  if (w > 520) {
    skyCtx.fillStyle = '#cbd5e1';
    skyCtx.font = '700 14px Inter, system-ui, sans-serif';
    skyCtx.fillText(`🎯 ${acc}%`, w - pad - 188, statsY);
  }
}

function drawTypingBackground(w, h) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.4, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  grad.addColorStop(0, '#131d36');
  grad.addColorStop(1, '#090e1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.05)';
  ctx.lineWidth = 1;
  const step = 44;
  ctx.beginPath();
  for (let x = 0; x < w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 0; y < h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

function drawRoundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawWordCard(w, h, now) {
  if (!state.matcher) return;

  const shakeX = state.shakeTime > 0 ? Math.sin(now * 0.09) * 8 * (state.shakeTime / 0.22) : 0;
  const cardW = Math.min(760, w - 32);
  const cardH = Math.min(205, Math.max(145, h - 24));
  const cardX = (w - cardW) / 2 + shakeX;
  const cardY = (h - cardH) / 2;

  // Card background
  ctx.save();
  ctx.fillStyle = state.shakeTime > 0 ? 'rgba(69, 10, 26, 0.72)' : 'rgba(15, 23, 42, 0.86)';
  ctx.strokeStyle = state.shakeTime > 0 ? 'rgba(251, 113, 133, 0.7)' : 'rgba(99, 102, 241, 0.4)';
  ctx.lineWidth = 2;
  drawRoundedRect(cardX, cardY, cardW, cardH, 22);
  ctx.fill();
  ctx.stroke();

  const centerX = cardX + cardW / 2;
  const maxTextW = cardW - 48;
  const testMode = isTestMode();
  const isSentenceTest = testMode && state.packId === 'en-sentences';
  const currentWordRevealed = state.wordMissCount >= 3;
  const rawParts = state.matcher.getDisplayParts();
  const typed = rawParts.typed;

  // Compute current word bounds for sentence Test Mode
  const unTyped = rawParts.current + rawParts.remaining;
  const spaceIdx = unTyped.indexOf(' ');
  const currentWordRest = spaceIdx === -1 ? unTyped : unTyped.slice(0, spaceIdx);
  const lastSpaceInTyped = typed.lastIndexOf(' ');
  const typedOfCurrentWord =
    lastSpaceInTyped === -1 ? typed : typed.slice(lastSpaceInTyped + 1);
  const fullCurrentWord = typedOfCurrentWord + currentWordRest;

  // Category / visual miss-indicator pill
  const missCount = Math.min(3, state.wordMissCount);
  const missDots = `${'🔴 '.repeat(missCount)}${'🔵 '.repeat(3 - missCount)}`.trim();
  const categoryText = testMode
    ? !currentWordRevealed
      ? missDots
      : isSentenceTest
        ? `${missDots}  💡 ${fullCurrentWord}`
        : `${missDots}  💡`
    : state.matcher.category;

  if (categoryText) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = testMode && state.wordMissCount > 0 ? '#fbbf24' : '#a5f3fc';
    ctx.font = '700 13px "M PLUS Rounded 1c", system-ui, sans-serif';
    ctx.fillText(categoryText, centerX, cardY + cardH * 0.14);
  }

  const showMeaningOnly =
    testMode && (isSentenceTest || !currentWordRevealed);

  if (showMeaningOnly) {
    // Test Mode: Japanese meaning is shown prominently (sentences stay in Japanese; words reveal after 3 misses)
    const meaningText = state.matcher.reading || state.matcher.display;
    let wordFontSize = Math.min(40, Math.max(18, cardW * 0.054));
    ctx.font = `800 ${wordFontSize}px "M PLUS Rounded 1c", Inter, system-ui, sans-serif`;
    while (wordFontSize > 15 && ctx.measureText(meaningText).width > maxTextW) {
      wordFontSize -= 1;
      ctx.font = `800 ${wordFontSize}px "M PLUS Rounded 1c", Inter, system-ui, sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(meaningText, centerX, cardY + cardH * 0.44);
  } else {
    // Normal mode or single-word Test Mode revealed after 3 misses
    if (state.matcher.reading && state.matcher.reading !== state.matcher.display) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#94a3b8';
      let readingSize = 17;
      ctx.font = `600 ${readingSize}px "M PLUS Rounded 1c", system-ui, sans-serif`;
      while (readingSize > 12 && ctx.measureText(state.matcher.reading).width > maxTextW) {
        readingSize -= 1;
        ctx.font = `600 ${readingSize}px "M PLUS Rounded 1c", system-ui, sans-serif`;
      }
      ctx.fillText(state.matcher.reading, centerX, cardY + cardH * 0.27);
    }

    const displayLabel = state.matcher.emoji
      ? `${state.matcher.emoji} ${state.matcher.display}`
      : state.matcher.display;
    let wordFontSize = Math.min(44, Math.max(22, cardW * 0.062));
    ctx.font = `800 ${wordFontSize}px "M PLUS Rounded 1c", Inter, system-ui, sans-serif`;
    while (wordFontSize > 16 && ctx.measureText(displayLabel).width > maxTextW) {
      wordFontSize -= 1;
      ctx.font = `800 ${wordFontSize}px "M PLUS Rounded 1c", Inter, system-ui, sans-serif`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(displayLabel, centerX, cardY + cardH * 0.48);
  }

  // Romaji / typing line breakdown (typed / current / remaining, auto-fit)
  const maskChars = (str) => str.replace(/\S/g, '•');
  let current = rawParts.current;
  let remaining = rawParts.remaining;

  if (testMode) {
    if (isSentenceTest) {
      const afterCurrentWord = spaceIdx === -1 ? '' : unTyped.slice(spaceIdx);
      if (currentWordRevealed && rawParts.current !== ' ') {
        current = rawParts.current;
        const restOfWord = spaceIdx === -1 ? rawParts.remaining : currentWordRest.slice(1);
        remaining = restOfWord + maskChars(afterCurrentWord);
      } else {
        current = rawParts.current === ' ' ? ' ' : rawParts.current ? '_' : '';
        remaining = maskChars(rawParts.remaining);
      }
    } else if (!currentWordRevealed) {
      current = rawParts.current ? '_' : '';
      remaining = maskChars(rawParts.remaining);
    }
  }
  const fullTyping = typed + current + remaining;
  let romajiFontSize = Math.min(30, Math.max(16, cardW * 0.042));
  ctx.font = `700 ${romajiFontSize}px "JetBrains Mono", "Cascadia Mono", Consolas, monospace`;
  while (romajiFontSize > 12 && ctx.measureText(fullTyping).width > maxTextW) {
    romajiFontSize -= 1;
    ctx.font = `700 ${romajiFontSize}px "JetBrains Mono", "Cascadia Mono", Consolas, monospace`;
  }

  const wTyped = ctx.measureText(typed).width;
  const wCurrent = ctx.measureText(current).width;
  const wRemaining = ctx.measureText(remaining).width;
  const totalW = wTyped + wCurrent + wRemaining;

  let cursorX = centerX - totalW / 2;
  const romajiY = cardY + cardH * 0.76;
  ctx.textAlign = 'left';

  if (typed) {
    ctx.fillStyle = '#34d399';
    ctx.fillText(typed, cursorX, romajiY);
    cursorX += wTyped;
  }

  if (current) {
    ctx.fillStyle = '#fb923c';
    ctx.fillText(current, cursorX, romajiY);
    // Active character underline
    ctx.fillRect(cursorX, romajiY + romajiFontSize * 0.62, Math.max(10, wCurrent), 3);
    cursorX += wCurrent;
  }

  if (remaining) {
    ctx.fillStyle = '#64748b';
    ctx.fillText(remaining, cursorX, romajiY);
  }

  ctx.restore();
}

function drawPopups() {
  for (const p of state.popups) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 20px Inter, system-ui, sans-serif';
    ctx.fillStyle = p.color;
    ctx.fillText(p.text, p.x, p.y);
    ctx.restore();
  }
}

function drawSkyBanners(w, h) {
  for (const b of state.skyBanners) {
    const progress = 1 - b.life / b.maxLife;
    const alpha = progress < 0.15 ? progress / 0.15 : progress > 0.75 ? (1 - progress) / 0.25 : 1;
    const scale = progress < 0.15 ? 0.75 + 0.3 * (progress / 0.15) : 1.05 - progress * 0.05;

    skyCtx.save();
    skyCtx.globalAlpha = Math.max(0, Math.min(1, alpha));
    skyCtx.translate(w / 2, h * 0.54);
    skyCtx.scale(scale, scale);
    skyCtx.textAlign = 'center';
    skyCtx.textBaseline = 'middle';
    const fontSize = Math.min(48, Math.max(26, w * 0.056));
    skyCtx.font = `900 ${fontSize}px "M PLUS Rounded 1c", Inter, system-ui, sans-serif`;
    skyCtx.lineJoin = 'round';
    skyCtx.miterLimit = 2;
    skyCtx.shadowColor = 'rgba(253, 224, 71, 0.85)';
    skyCtx.shadowBlur = 18;
    skyCtx.lineWidth = 9;
    skyCtx.strokeStyle = '#0f172a';
    skyCtx.strokeText(b.text, 0, 0);
    skyCtx.fillStyle = b.color;
    skyCtx.fillText(b.text, 0, 0);
    skyCtx.restore();
  }
}

function drawSkyComboBanners(w, h) {
  for (const b of state.comboBanners) {
    const progress = 1 - b.life / b.maxLife;
    const alpha = progress < 0.18 ? progress / 0.18 : 1 - (progress - 0.18) / 0.82;
    const scale = progress < 0.2 ? 0.55 + 0.6 * (progress / 0.2) : 1.15 - (progress - 0.2) * 0.12;
    const cx = w / 2;
    const cy = h - 46;

    // Expanding shockwave ring in upper sky pane
    skyCtx.save();
    skyCtx.globalAlpha = Math.max(0, (1 - progress) * 0.75);
    skyCtx.strokeStyle = b.color;
    skyCtx.lineWidth = 4;
    skyCtx.beginPath();
    skyCtx.arc(cx, cy, 28 + progress * 120, 0, Math.PI * 2);
    skyCtx.stroke();
    skyCtx.restore();

    // Upright (non-italic) bold outlined combo text in upper sky pane
    skyCtx.save();
    skyCtx.globalAlpha = Math.max(0, Math.min(1, alpha));
    skyCtx.translate(cx, cy);
    skyCtx.scale(scale, scale);
    skyCtx.textAlign = 'center';
    skyCtx.textBaseline = 'middle';
    const fontSize = Math.min(64, Math.max(34, w * 0.075));
    skyCtx.font = `900 ${fontSize}px "M PLUS Rounded 1c", Inter, system-ui, sans-serif`;
    skyCtx.lineJoin = 'round';
    skyCtx.miterLimit = 2;
    skyCtx.shadowColor = b.color;
    skyCtx.shadowBlur = 22;
    skyCtx.lineWidth = 10;
    skyCtx.strokeStyle = '#0f172a';
    skyCtx.strokeText(b.text, 0, 0);
    skyCtx.fillStyle = b.color;
    skyCtx.fillText(b.text, 0, 0);
    skyCtx.restore();
  }
}

function tick(now) {
  const dt = state.lastFrameTime ? Math.min(0.1, (now - state.lastFrameTime) / 1000) : 0;
  state.lastFrameTime = now;

  if (state.mode === MODE.PLAYING) {
    state.timeLeft -= dt;
    if (state.timeLeft <= 0) {
      state.timeLeft = 0;
      finishGame();
    }
  }

  if (state.shakeTime > 0) {
    state.shakeTime = Math.max(0, state.shakeTime - dt);
  }
  if (state.comboPulse > 0) {
    state.comboPulse = Math.max(0, state.comboPulse - dt * 5);
  }
  if (state.birdFlap > 0) {
    state.birdFlap = Math.max(0, state.birdFlap - dt * 4.2);
  }
  if (state.birdHop > 0) {
    state.birdHop = Math.max(0, state.birdHop - dt * 5);
  }
  const targetAlt = Math.min(1, state.score / getSpaceThreshold());
  state.birdAltitude += (targetAlt - state.birdAltitude) * Math.min(1, dt * 3.5);

  if (state.mode === MODE.PLAYING) {
    for (const body of SOLAR_BODIES) {
      if (state.birdAltitude >= body.alt && !state.achievedBodies.has(body.id)) {
        state.achievedBodies.add(body.id);
        addSkyBanner(`${body.label} achieved !`, '#fde047');
      }
    }
  }

  for (let i = state.skyBanners.length - 1; i >= 0; i--) {
    state.skyBanners[i].life -= dt;
    if (state.skyBanners[i].life <= 0) state.skyBanners.splice(i, 1);
  }
  for (let i = state.comboBanners.length - 1; i >= 0; i--) {
    state.comboBanners[i].life -= dt;
    if (state.comboBanners[i].life <= 0) state.comboBanners.splice(i, 1);
  }
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.y -= dt * 42;
    p.life -= dt;
    if (p.life <= 0) {
      state.popups.splice(i, 1);
    }
  }

  drawSkyBackground(state.skyWidth, state.skyHeight, now);
  drawTypingBackground(state.width, state.height);

  if (state.mode === MODE.PLAYING || state.mode === MODE.PAUSED || state.mode === MODE.FINISH) {
    drawSkyBird(state.skyWidth, state.skyHeight, now);
    drawSkyHud(state.skyWidth);
    drawSkyBanners(state.skyWidth, state.skyHeight);
    drawSkyComboBanners(state.skyWidth, state.skyHeight);
    drawWordCard(state.width, state.height, now);
    drawPopups();
  }

  requestAnimationFrame(tick);
}

// Initialize
updateMuteIcon();
updateBestHeader();
resizeCanvas();
requestAnimationFrame(tick);
