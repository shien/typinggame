import { WordMatcher } from './romaji.js';
import { getPackQuestions, shuffleQuestions } from './questions.js';
import { sound } from './audio.js';

const STORAGE_BEST_KEY = 'typinggame_best_v1';

const MODE = {
  TITLE: 'title',
  PLAYING: 'playing',
  FINISH: 'finish',
};

const canvas = document.getElementById('typinggame');
const ctx = canvas.getContext('2d');
const stage = document.getElementById('stage');
const mobileInput = document.getElementById('mobileInput');

const startOverlay = document.getElementById('startOverlay');
const resultOverlay = document.getElementById('resultOverlay');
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

let state = {
  mode: MODE.TITLE,
  packId: 'japanese',
  enWordMode: 'normal',
  timeLimit: 60,
  timeLeft: 60,
  lastFrameTime: 0,
  score: 0,
  combo: 0,
  maxCombo: 0,
  correctKeys: 0,
  missKeys: 0,
  wordsCleared: 0,
  wordHadMiss: false,
  wordMissCount: 0,
  queue: [],
  queueIndex: 0,
  matcher: null,
  shakeTime: 0,
  comboPulse: 0,
  popups: [],
  width: 800,
  height: 500,
};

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
  const rect = stage.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.width = Math.max(320, rect.width);
  state.height = Math.max(240, rect.height);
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

function startGame() {
  state.mode = MODE.PLAYING;
  state.timeLeft = state.timeLimit;
  state.lastFrameTime = performance.now();
  state.score = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.correctKeys = 0;
  state.missKeys = 0;
  state.wordsCleared = 0;
  state.wordMissCount = 0;
  state.shakeTime = 0;
  state.comboPulse = 0;
  state.popups = [];
  state.queue = buildQuestionQueue();
  state.queueIndex = 0;
  nextWord();

  startOverlay.classList.add('hidden');
  resultOverlay.classList.add('hidden');
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
  sound.ensureContext();
}

function showTitle() {
  state.mode = MODE.TITLE;
  resultOverlay.classList.add('hidden');
  startOverlay.classList.remove('hidden');
  updateBestHeader();
}

function computeRank(kpm, accuracy) {
  const weighted = kpm * (accuracy / 100);
  if (weighted >= 240) return 'S';
  if (weighted >= 170) return 'A';
  if (weighted >= 110) return 'B';
  if (weighted >= 60) return 'C';
  return 'D';
}

function finishGame() {
  if (state.mode === MODE.FINISH) return;
  state.mode = MODE.FINISH;

  const elapsed = Math.max(1, state.timeLimit - state.timeLeft);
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

  resultOverlay.classList.remove('hidden');
}

function addPopup(text, color) {
  state.popups.push({
    text,
    color,
    x: state.width / 2,
    y: state.height * 0.36,
    life: 0.75,
    maxLife: 0.75,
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
    sound.playHit(state.combo);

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
    showTitle();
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

window.addEventListener('resize', resizeCanvas);

// --- Canvas Rendering ---

function drawBackground(w, h) {
  const grad = ctx.createRadialGradient(w * 0.5, h * 0.35, 30, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  grad.addColorStop(0, '#131d36');
  grad.addColorStop(1, '#090e1a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle grid
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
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

function drawHud(w) {
  const pad = Math.min(28, w * 0.04);
  const barW = w - pad * 2;
  const ratio = Math.max(0, Math.min(1, state.timeLeft / state.timeLimit));

  // Timer progress bar
  ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
  drawRoundedRect(pad, 16, barW, 10, 5);
  ctx.fill();

  const barColor = ratio > 0.35 ? '#22d3ee' : ratio > 0.15 ? '#fbbf24' : '#fb7185';
  if (ratio > 0) {
    ctx.fillStyle = barColor;
    drawRoundedRect(pad, 16, Math.max(10, barW * ratio), 10, 5);
    ctx.fill();
  }

  // Stats row (icon-first visual HUD)
  const statsY = 52;
  const totalKeys = state.correctKeys + state.missKeys;
  const acc = totalKeys > 0 ? Math.round((state.correctKeys / totalKeys) * 100) : 100;

  ctx.textBaseline = 'middle';

  // Left: Timer & Words Cleared
  ctx.textAlign = 'left';
  ctx.fillStyle = barColor;
  ctx.font = '800 21px Inter, system-ui, sans-serif';
  ctx.fillText(`⏱️ ${state.timeLeft.toFixed(1)}s`, pad, statsY);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '700 17px Inter, system-ui, sans-serif';
  ctx.fillText(`✅ ${state.wordsCleared}`, pad + 112, statsY);

  // Right: Score, Combo, Accuracy
  ctx.textAlign = 'right';
  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 21px Inter, system-ui, sans-serif';
  ctx.fillText(`⭐ ${state.score.toLocaleString()}`, w - pad, statsY);

  const comboScale = 1 + state.comboPulse * 0.18;
  ctx.save();
  ctx.translate(w - pad - 115, statsY);
  ctx.scale(comboScale, comboScale);
  ctx.fillStyle = state.combo >= 10 ? '#fbbf24' : '#34d399';
  ctx.font = '800 18px Inter, system-ui, sans-serif';
  ctx.fillText(`🔥 ${state.combo}`, 0, 0);
  ctx.restore();

  if (w > 520) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 15px Inter, system-ui, sans-serif';
    ctx.fillText(`🎯 ${acc}%`, w - pad - 195, statsY);
  }
}

function drawWordCard(w, h, now) {
  if (!state.matcher) return;

  const shakeX = state.shakeTime > 0 ? Math.sin(now * 0.09) * 8 * (state.shakeTime / 0.22) : 0;
  const cardW = Math.min(720, w - 32);
  const cardH = Math.min(260, Math.max(190, h * 0.44));
  const cardX = (w - cardW) / 2 + shakeX;
  const cardY = (h - cardH) / 2 + 12;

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
    ctx.fillStyle = '#22d3ee';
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
  for (let i = state.popups.length - 1; i >= 0; i--) {
    const p = state.popups[i];
    p.y -= dt * 42;
    p.life -= dt;
    if (p.life <= 0) {
      state.popups.splice(i, 1);
    }
  }

  drawBackground(state.width, state.height);
  if (state.mode === MODE.PLAYING || state.mode === MODE.FINISH) {
    drawHud(state.width);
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
