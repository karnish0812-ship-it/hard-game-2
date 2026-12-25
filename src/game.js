import { CONFIG } from "./config.js";

const { STATES, WIDTH, HEIGHT, MAX_DT, THEME, TACHOMETER, NOISE, SENTRY, PREDATOR_EYES } = CONFIG;

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const hudTop = document.getElementById("hudTop");
const hudLevel = document.getElementById("hudLevel");
const hudTime = document.getElementById("hudTime");
const hudSurge = document.getElementById("hudSurge");
const hudNoise = document.getElementById("hudNoise");
const noiseFill = document.getElementById("noiseFill");
const btnMute = document.getElementById("btnMute");
const muteIcon = document.getElementById("muteIcon");

const overlay = document.getElementById("overlay");
const overlayEyebrow = document.getElementById("overlayEyebrow");
const overlayTitle = document.getElementById("overlayTitle");
const overlaySubtitle = document.getElementById("overlaySubtitle");
const btnPlay = document.getElementById("btnPlay");
const btnLevels = document.getElementById("btnLevels");
const btnHowTo = document.getElementById("btnHowTo");
const btnRestart = document.getElementById("btnRestart");
const levelSelect = document.getElementById("levelSelect");
const howToPlay = document.getElementById("howToPlay");

const STORAGE_KEY = "g0952_chameleon_progress_v1";

function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveProgress(levelId, timeSec, noisePct, noiseCap) {
  const progress = loadProgress();
  const remaining = Math.max(0, noiseCap - noisePct);
  const ratio = noiseCap > 0 ? remaining / noiseCap : 1;
  const stars = ratio >= 0.65 ? 3 : ratio >= 0.35 ? 2 : 1;
  const prev = progress[levelId] || { stars: 0, bestTime: null };
  progress[levelId] = {
    stars: Math.max(prev.stars, stars),
    bestTime: prev.bestTime == null ? timeSec : Math.min(prev.bestTime, timeSec),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage errors
  }
  return stars;
}

function renderLevelSelect() {
  if (!levelSelect) return;
  const progress = loadProgress();
  levelSelect.innerHTML = "";
  CONFIG.LEVELS.forEach((lvl, idx) => {
    const rec = progress[lvl.id];
    const stars = rec ? rec.stars : 0;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `lvl-btn${idx === gameState.levelIndex ? " active" : ""}`;
    btn.setAttribute("aria-label", `Level ${lvl.id}: ${lvl.name}`);
    const starText = "★".repeat(stars) + "☆".repeat(3 - stars);
    const bestText = rec && rec.bestTime != null ? `${rec.bestTime.toFixed(0)}s` : "--";
    btn.innerHTML = `<span class="lvl-num">${lvl.id}</span><span class="lvl-stars">${starText}</span><span class="lvl-best">${bestText}</span>`;
    btn.addEventListener("click", () => {
      gameState.levelIndex = idx;
      resetRun(true);
    });
    levelSelect.appendChild(btn);
  });
}

// Exposed globally so later phases can safely add levels and interrupts
const gameState = {
  phase: STATES.MENU,
  paused: false,
  levelIndex: 0,
  level: 1,
  rpm: TACHOMETER.startRpm,
  displayRpm: TACHOMETER.startRpm,
  flywheelAngle: 0,
  flywheels: [],
  tetherPulse: 0,
  particles: [],
  popups: [],
  elapsed: 0,
  noise: 0,
  noiseIdle: 0,
  lowNoiseTimer: 0,
  noiseBlockTimer: 0,
  noiseBlockCooldown: 0,
  eyeLockLane: -1,
  eyeLockTimer: 0,
  eyeLockCooldown: 0,
  gustCooldown: 0,
  gustWarnTimer: 0,
  gustFlash: 0,
  finalSurge: false,
  heartbeatTimer: 0,
  loseReason: "",
  alertFlash: 0,
  shakeTime: 0,
  waitGlowPulse: 0,
  hintTimer: 0,
  bannerTimer: 0,
  muted: false,
  sentry: {
    x: WIDTH / 2,
    dir: 1,
    retreating: false,
  },
  pulse: 0,
  coolPulse: 0,
  coolFlash: 0,
  interruptActive: false,
  interruptData: null,
  hooks: {
    onStateChange: null,
    onUpdate: null,
    onRender: null,
  },
};

window.gameState = gameState;

// Ambient bioluminescent spores
const spores = Array.from({ length: 34 }, (_, i) => ({
  x: (i * 97.3) % WIDTH,
  y: (i * 61.7) % HEIGHT,
  r: 1.4 + (i % 4) * 0.85,
  vx: (i % 2 === 0 ? 1 : -1) * (6 + (i % 5) * 2.5),
  vy: -(8 + (i % 6) * 2.2),
  phase: i * 0.7,
  color: THEME.spores[i % THEME.spores.length],
}));

// Glowing vine definitions for foreground depth
const vines = [
  { baseX: 72, ctrl1: 140, ctrl2: 40, endX: 118, endY: 500, width: 4, phase: 0.2, glow: THEME.vineGlow },
  { baseX: 170, ctrl1: 122, ctrl2: 214, endX: 156, endY: 330, width: 3, phase: 1.4, glow: THEME.vineLime },
  { baseX: WIDTH - 78, ctrl1: WIDTH - 148, ctrl2: WIDTH - 38, endX: WIDTH - 122, endY: 515, width: 4, phase: 2.1, glow: THEME.vineGlow },
  { baseX: WIDTH - 182, ctrl1: WIDTH - 130, ctrl2: WIDTH - 228, endX: WIDTH - 162, endY: 325, width: 3, phase: 3.3, glow: THEME.vineLime },
  { baseX: 300, ctrl1: 260, ctrl2: 348, endX: 288, endY: 205, width: 2.2, phase: 4.1, glow: THEME.vineGlow },
  { baseX: WIDTH - 300, ctrl1: WIDTH - 256, ctrl2: WIDTH - 344, endX: WIDTH - 286, endY: 215, width: 2.2, phase: 5.0, glow: THEME.vineGlow },
];

// 3 camouflaged predator eyes hidden along the vines
// State machine per eye: "IDLE" -> "TELEGRAPH" (1.5s amber ring) -> "SCAN" -> "IDLE"
const predatorEyes = [
  { x: 152, y: 248, state: "IDLE", timer: 2.6 },
  { x: WIDTH - 156, y: 262, state: "IDLE", timer: 4.4 },
  { x: WIDTH - 288, y: 176, state: "IDLE", timer: 6.2 },
];

function resetPredatorEyes() {
  predatorEyes[0].state = "IDLE";
  predatorEyes[0].timer = 2.6;
  predatorEyes[1].state = "IDLE";
  predatorEyes[1].timer = 4.4;
  predatorEyes[2].state = "IDLE";
  predatorEyes[2].timer = 6.2;
}

function isAnyEyeScanning() {
  return predatorEyes.some((e) => e.state === "SCAN");
}

// Background trunk silhouettes for layered jungle depth
const trunks = [
  { x: 110, w: 58, shade: "rgba(3, 19, 14, 0.55)" },
  { x: 255, w: 42, shade: "rgba(4, 24, 18, 0.48)" },
  { x: 420, w: 30, shade: "rgba(5, 29, 21, 0.36)" },
  { x: 860, w: 34, shade: "rgba(5, 29, 21, 0.36)" },
  { x: 1015, w: 46, shade: "rgba(4, 24, 18, 0.48)" },
  { x: 1170, w: 62, shade: "rgba(3, 19, 14, 0.55)" },
];

const FLYWHEEL_COLORS = [
  { key: "1", color: "#34f5c5", border: "rgba(52, 245, 197, 0.56)" },
  { key: "2", color: "#a3ff6b", border: "rgba(163, 255, 107, 0.56)" },
  { key: "3", color: "#38bdf8", border: "rgba(56, 189, 248, 0.56)" },
  { key: "4", color: "#fbbf24", border: "rgba(251, 191, 36, 0.56)" },
  { key: "5", color: "#e879f9", border: "rgba(232, 121, 249, 0.56)" },
];

function createFlywheels(count) {
  return Array.from({ length: count }, (_, i) => {
    const palette = FLYWHEEL_COLORS[i % FLYWHEEL_COLORS.length];
    return {
      id: i,
      keyLabel: palette.key,
      rpm: TACHOMETER.startRpm - i * 4,
      displayRpm: TACHOMETER.startRpm - i * 4,
      angle: i * 0.5,
      coolPulse: 0,
      coolFlash: 0,
      color: palette.color,
      border: palette.border,
    };
  });
}

function getGaugeLayout(count) {
  if (count === 1) {
    return [{ cx: WIDTH / 2, cy: 345, r: 178 }];
  }
  if (count === 2) {
    return [
      { cx: WIDTH / 2 - 220, cy: 345, r: 148 },
      { cx: WIDTH / 2 + 220, cy: 345, r: 148 },
    ];
  }
  if (count === 3) {
    // 3 flywheels across split upper/lower vine lanes, clearing HUD (y<=58) & walkway (y>=535)
    return [
      { cx: 320, cy: 252, r: 104 },
      { cx: 640, cy: 392, r: 104 },
      { cx: 960, cy: 252, r: 104 },
    ];
  }
  if (count === 4) {
    // 4-node symmetric canopy network around the central stone walkway
    return [
      { cx: 310, cy: 214, r: 88 },
      { cx: 470, cy: 398, r: 88 },
      { cx: 810, cy: 398, r: 88 },
      { cx: 970, cy: 214, r: 88 },
    ];
  }
  // 5-node symmetric canopy storm network clearing HUD (y<=58) & walkway (y>=535)
  return [
    { cx: 230, cy: 216, r: 78 },
    { cx: 430, cy: 398, r: 78 },
    { cx: 640, cy: 216, r: 78 },
    { cx: 850, cy: 398, r: 78 },
    { cx: 1050, cy: 216, r: 78 },
  ];
}

function getCurrentLevel() {
  return CONFIG.LEVELS[gameState.levelIndex] || CONFIG.LEVELS[0];
}

function setState(nextPhase) {
  if (gameState.phase === nextPhase && nextPhase !== STATES.MENU) return;
  gameState.phase = nextPhase;

  if (nextPhase === STATES.PLAY) {
    hudTop.classList.add("visible");
    hudTop.setAttribute("aria-hidden", "false");
    overlay.classList.add("hidden");
  } else {
    hudTop.classList.remove("visible");
    hudTop.setAttribute("aria-hidden", "true");
    overlay.classList.remove("hidden");
  }

  if (nextPhase === STATES.MENU) {
    overlayEyebrow.textContent = CONFIG.GAME_ID;
    overlayTitle.textContent = CONFIG.TITLE;
    overlaySubtitle.textContent = "1 / SPACE / CLICK: COOL · R RESTART";
    if (levelSelect) levelSelect.hidden = true;
    if (howToPlay) howToPlay.hidden = true;
    renderLevelSelect();
    btnPlay.hidden = false;
    btnPlay.textContent = "PLAY";
    if (btnLevels) btnLevels.hidden = false;
    if (btnHowTo) btnHowTo.hidden = false;
    btnRestart.hidden = true;
  } else if (nextPhase === STATES.WIN) {
    const lvl = getCurrentLevel();
    const stars = saveProgress(lvl.id, gameState.elapsed, gameState.noise, lvl.noiseCap || NOISE.max);
    const starText = "★".repeat(stars) + "☆".repeat(3 - stars);
    overlayEyebrow.textContent = `LEVEL ${gameState.level} · ${starText}`;
    overlayTitle.textContent = "SYNC COMPLETE";
    overlaySubtitle.textContent = `TIME ${gameState.elapsed.toFixed(1)}s · NOISE ${Math.round(gameState.noise)}%`;
    if (levelSelect) levelSelect.hidden = false;
    if (howToPlay) howToPlay.hidden = true;
    renderLevelSelect();
    btnPlay.hidden = false;
    const hasNext = gameState.levelIndex < CONFIG.LEVELS.length - 1;
    btnPlay.textContent = hasNext ? "NEXT LEVEL" : "PLAY AGAIN";
    if (btnLevels) btnLevels.hidden = false;
    if (btnHowTo) btnHowTo.hidden = true;
    btnRestart.hidden = true;
  } else if (nextPhase === STATES.LOSE) {
    if (levelSelect) levelSelect.hidden = true;
    if (howToPlay) howToPlay.hidden = true;
    if (btnLevels) btnLevels.hidden = true;
    if (btnHowTo) btnHowTo.hidden = true;
    overlayEyebrow.textContent = `LEVEL ${gameState.level}`;
    const reason = gameState.loseReason || "REDLINE";
    overlayTitle.textContent = reason;
    overlaySubtitle.textContent =
      reason === "SENTINEL WOKE"
        ? `NOISE ${Math.round(gameState.noise)}% · TIME ${gameState.elapsed.toFixed(1)}s`
        : reason === "EYE SPOTTED"
          ? `PREDATOR LOCK · TIME ${gameState.elapsed.toFixed(1)}s`
          : `REDLINE 100 · TIME ${gameState.elapsed.toFixed(1)}s`;
    btnPlay.hidden = true;
    btnRestart.hidden = false;
    btnRestart.textContent = "RETRY LEVEL";
  }

  if (typeof gameState.hooks.onStateChange === "function") {
    gameState.hooks.onStateChange(nextPhase, gameState);
  }
}

function resetRun(toPlay = true) {
  const lvl = getCurrentLevel();
  gameState.paused = false;
  gameState.level = lvl.id;
  gameState.flywheels = createFlywheels(lvl.flywheels || 1);
  gameState.rpm = gameState.flywheels[0].rpm;
  gameState.displayRpm = gameState.flywheels[0].displayRpm;
  gameState.tetherPulse = 0;
  gameState.particles = [];
  gameState.popups = [];
  gameState.elapsed = 0;
  gameState.noise = 0;
  gameState.noiseIdle = 0;
  gameState.lowNoiseTimer = 0;
  gameState.noiseBlockTimer = 0;
  gameState.noiseBlockCooldown = lvl.noiseBlockInterval || 0;
  gameState.eyeLockLane = -1;
  gameState.eyeLockTimer = 0;
  gameState.eyeLockCooldown = lvl.eyeLockEnabled ? lvl.eyeLockSafeWindow || 2.8 : 0;
  gameState.gustCooldown = lvl.vineGustEnabled ? lvl.vineGustInterval || 15.0 : 0;
  gameState.gustWarnTimer = 0;
  gameState.gustFlash = 0;
  gameState.finalSurge = false;
  gameState.heartbeatTimer = 0;
  gameState.loseReason = "";
  gameState.alertFlash = 0;
  gameState.shakeTime = 0;
  gameState.waitGlowPulse = 0;
  gameState.hintTimer = lvl.hintDuration || 3.0;
  gameState.bannerTimer = lvl.bannerText ? lvl.bannerDuration || 2.0 : 0;
  gameState.sentry.x = WIDTH / 2;
  gameState.sentry.dir = 1;
  gameState.sentry.retreating = false;
  gameState.coolPulse = 0;
  gameState.coolFlash = 0;
  gameState.interruptActive = false;
  gameState.interruptData = null;
  resetPredatorEyes();
  updateHud();
  setState(toPlay ? STATES.PLAY : STATES.MENU);
}

let audioCtx = null;
function unlockAudio() {
  if (!audioCtx) {
    try {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, duration = 0.09, type = "sine", gainVal = 0.05) {
  if (gameState.muted) return;
  try {
    const ac = unlockAudio();
    if (!ac) return;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(gainVal, ac.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + duration);
  } catch {
    // Ignore audio errors in restricted contexts
  }
}

function spawnCoolBurst(x, y, color, count = 14) {
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.35;
    const speed = 75 + Math.random() * 115;
    gameState.particles.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      r: 2.5 + Math.random() * 2.5,
      life: 0.42 + Math.random() * 0.22,
      maxLife: 0.64,
      color,
    });
  }
}

function spawnPopup(x, y, text, color) {
  gameState.popups.push({
    x,
    y,
    text,
    color,
    life: 0.9,
    maxLife: 0.9,
  });
}

function triggerCool(targetIndex = 0) {
  if (gameState.phase !== STATES.PLAY || gameState.paused) return;
  if (gameState.noiseBlockTimer > 0) {
    // Cooling is paused during a Noise Block pulse
    playTone(190, 0.08, "square", 0.03);
    return;
  }
  const lvl = getCurrentLevel();
  const noiseCap = lvl.noiseCap || NOISE.max;
  const count = gameState.flywheels.length || 1;
  const idx = Math.max(0, Math.min(count - 1, targetIndex));
  const fw = gameState.flywheels[idx];
  const isLaneLocked = lvl.eyeLockEnabled && gameState.eyeLockLane === idx && gameState.eyeLockTimer > 0;
  const duringScan = isAnyEyeScanning();
  let extraNoise = 0;

  const layouts = getGaugeLayout(count);
  const lay = layouts[idx] || { cx: WIDTH / 2, cy: 345, r: 148 };

  const isInBeam =
    !lvl.sentryCalm &&
    !gameState.sentry.retreating &&
    Math.abs(lay.cx - (gameState.sentry.x + gameState.sentry.dir * 95)) < 110;

  if (isLaneLocked) {
    // Eye Blink Interrupt: clicking locked lane triggers +22 RPM spike and +12 Noise
    const pen = lvl.eyeLockRpmPenalty || 22;
    fw.rpm = Math.min(TACHOMETER.maxRpm, fw.rpm + pen);
    extraNoise = lvl.eyeLockNoisePenalty || 12;
    gameState.alertFlash = 0.85;
    gameState.shakeTime = PREDATOR_EYES.shakeDuration;
    spawnPopup(lay.cx, lay.cy - lay.r * 0.42, `+${pen}`, THEME.accentRose);
    playTone(195, 0.18, "sawtooth", 0.065);
  } else if (duringScan) {
    if (lvl.guidedEyeSafe) {
      // Level 1 guided starter: no harsh penalty, friendly "Wait on Glow" pulse
      gameState.waitGlowPulse = 1;
      fw.coolPulse = 0.65;
      playTone(460, 0.12, "sine", 0.045);
      updateHud();
      return;
    }
    // Active scan penalty: +20 RPM spike + brief red screen-shake
    fw.rpm = Math.min(TACHOMETER.maxRpm, fw.rpm + PREDATOR_EYES.scanRpmPenalty);
    gameState.alertFlash = 0.85;
    gameState.shakeTime = PREDATOR_EYES.shakeDuration;
    spawnPopup(lay.cx, lay.cy - lay.r * 0.42, `+${PREDATOR_EYES.scanRpmPenalty}`, THEME.accentRose);
    playTone(210, 0.16, "sawtooth", 0.06);
  } else {
    fw.rpm = Math.max(0, fw.rpm - TACHOMETER.coolStep);
    fw.coolPulse = 1;
    fw.coolFlash = 1;
    gameState.coolPulse = 1;
    gameState.coolFlash = 1;
    spawnCoolBurst(lay.cx, lay.cy, fw.color, 14);
    spawnPopup(lay.cx, lay.cy - lay.r * 0.42, `-${TACHOMETER.coolStep}`, fw.color);
    playTone(idx === 0 ? 340 : idx === 1 ? 410 : 480, 0.08, "triangle", 0.05);

    if (isInBeam) {
      extraNoise += 15;
      spawnPopup(lay.cx, lay.cy - lay.r * 0.72, "+15 NOISE", THEME.accentAmber);
    }

    // Coupled flywheel nudge: cooling one nudges adjacent (or partner) by +nudge RPM
    const nudge = lvl.coupleNudge || 0;
    if (count > 1 && nudge > 0) {
      gameState.tetherPulse = 1;
      for (let i = 0; i < count; i++) {
        if (i === idx) continue;
        if (lvl.adjacentOnly && Math.abs(i - idx) !== 1) continue;
        gameState.flywheels[i].rpm = Math.min(
          TACHOMETER.maxRpm,
          gameState.flywheels[i].rpm + nudge,
        );
        const targetLay = layouts[i];
        if (targetLay) {
          spawnPopup(targetLay.cx, targetLay.cy - targetLay.r * 0.42, `+${nudge}`, THEME.accentAmber);
        }
      }
    }
  }

  gameState.rpm = Math.max(...gameState.flywheels.map((f) => f.rpm));

  // Pigment shift raises Noise +10 (plus any Eye Lock penalty) and resets the 1.2s idle drain timer
  gameState.noise = Math.min(noiseCap, gameState.noise + NOISE.shiftSpike + extraNoise);
  gameState.noiseIdle = 0;
  if (gameState.noise >= noiseCap) {
    gameState.alertFlash = 1;
    gameState.loseReason = isLaneLocked ? "EYE SPOTTED" : "SENTINEL WOKE";
    playTone(150, 0.28, "sawtooth", 0.07);
    setState(STATES.LOSE);
  } else if (gameState.rpm >= TACHOMETER.overheatLimit) {
    gameState.loseReason = isLaneLocked || duringScan ? "EYE SPOTTED" : "REDLINE";
    playTone(180, 0.24, "sawtooth", 0.06);
    setState(STATES.LOSE);
  }
  updateHud();
}

function updateHud() {
  hudLevel.textContent = String(gameState.level);
  hudTime.textContent = `${gameState.elapsed.toFixed(1)}s`;
  if (hudSurge) hudSurge.hidden = !gameState.finalSurge;
  const roundedNoise = Math.round(gameState.noise);
  hudNoise.textContent = `${roundedNoise}%`;
  if (noiseFill) noiseFill.style.width = `${roundedNoise}%`;
}

function update(dt) {
  if (gameState.paused) return;
  gameState.pulse += dt;

  // Ambient spores drift continuously
  for (const s of spores) {
    s.x += s.vx * dt + Math.sin(gameState.pulse + s.phase) * 5 * dt;
    s.y += s.vy * dt;
    if (s.y < -12) {
      s.y = HEIGHT + 12;
      s.x = (s.x + WIDTH + 83) % WIDTH;
    }
    if (s.x < -12) s.x = WIDTH + 12;
    if (s.x > WIDTH + 12) s.x = -12;
  }

  // Smooth decay for cooling pulse ring, key badge flash, alert flash & screen-shake
  gameState.coolPulse = Math.max(0, gameState.coolPulse - dt * 2.2);
  gameState.coolFlash = Math.max(0, gameState.coolFlash - dt * 3.8);
  gameState.tetherPulse = Math.max(0, gameState.tetherPulse - dt * 2.6);
  gameState.alertFlash = Math.max(0, gameState.alertFlash - dt * 1.9);
  gameState.gustFlash = Math.max(0, gameState.gustFlash - dt * 2.1);
  gameState.shakeTime = Math.max(0, gameState.shakeTime - dt);
  gameState.waitGlowPulse = Math.max(0, gameState.waitGlowPulse - dt * 1.4);
  for (const fw of gameState.flywheels) {
    fw.coolPulse = Math.max(0, fw.coolPulse - dt * 2.2);
    fw.coolFlash = Math.max(0, fw.coolFlash - dt * 3.8);
  }
  if (gameState.phase === STATES.PLAY) {
    gameState.hintTimer = Math.max(0, gameState.hintTimer - dt);
    gameState.bannerTimer = Math.max(0, gameState.bannerTimer - dt);
  }

  // Update particle bursts
  for (let i = gameState.particles.length - 1; i >= 0; i--) {
    const p = gameState.particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.94;
    p.vy *= 0.94;
    p.life -= dt;
    if (p.life <= 0) gameState.particles.splice(i, 1);
  }

  // Update floating -25/+20 popups
  for (let i = gameState.popups.length - 1; i >= 0; i--) {
    const pop = gameState.popups[i];
    pop.y -= 48 * dt;
    pop.life -= dt;
    if (pop.life <= 0) gameState.popups.splice(i, 1);
  }

  // Patrolling sentry on central walkway (stays calm during Level 1)
  const lvlForSentry = getCurrentLevel();
  const alertNoiseThreshold = lvlForSentry.sentryAlertNoise || 65;
  const isSentryAlert = !lvlForSentry.sentryCalm && gameState.noise >= alertNoiseThreshold;
  const sentrySpeed = isSentryAlert ? SENTRY.speedAlert : SENTRY.speedCalm;
  if (gameState.sentry.retreating) {
    // Step backward along the stone walkway away from center
    const retreatTargetX = WIDTH / 2 - SENTRY.patrolHalfWidth;
    gameState.sentry.dir = -1;
    gameState.sentry.x = Math.max(retreatTargetX, gameState.sentry.x - 44 * dt);
  } else {
    gameState.sentry.x += gameState.sentry.dir * sentrySpeed * dt;
    const minX = WIDTH / 2 - SENTRY.patrolHalfWidth;
    const maxX = WIDTH / 2 + SENTRY.patrolHalfWidth;
    if (gameState.sentry.x >= maxX) {
      gameState.sentry.x = maxX;
      gameState.sentry.dir = -1;
    } else if (gameState.sentry.x <= minX) {
      gameState.sentry.x = minX;
      gameState.sentry.dir = 1;
    }
  }

  if (gameState.phase === STATES.PLAY) {
    const lvl = getCurrentLevel();
    const noiseCap = lvl.noiseCap || NOISE.max;
    gameState.elapsed += dt;

    // Final Surge in the last 20 seconds of Levels 3–5
    const remainingTime = lvl.winHoldSeconds - gameState.elapsed;
    gameState.finalSurge = lvl.id >= 3 && remainingTime <= 20 && remainingTime > 0;
    const climbMult = gameState.finalSurge ? 1.25 : 1.0;

    for (const fw of gameState.flywheels) {
      fw.rpm = Math.min(TACHOMETER.maxRpm, fw.rpm + lvl.climbRate * climbMult * dt);
    }
    gameState.rpm = gameState.flywheels.length
      ? Math.max(...gameState.flywheels.map((f) => f.rpm))
      : gameState.rpm;

    // Tense heartbeat-style audio tick only when any flywheel is above 85 RPM
    if (gameState.rpm > 85) {
      gameState.heartbeatTimer -= dt;
      if (gameState.heartbeatTimer <= 0) {
        gameState.heartbeatTimer = 0.55;
        playTone(95, 0.08, "sine", 0.065);
      }
    } else {
      gameState.heartbeatTimer = 0;
    }

    // Noise drains -6/s after 1.2s idle
    gameState.noiseIdle += dt;
    if (gameState.noiseIdle >= NOISE.drainDelay) {
      gameState.noise = Math.max(0, gameState.noise - NOISE.drainRate * dt);
    }

    // Sentry retreat rule: when Noise < 35 for 1.5s, sentry retreats backward
    if (lvl.sentryRetreatNoise != null && gameState.noise < lvl.sentryRetreatNoise) {
      gameState.lowNoiseTimer += dt;
      if (gameState.lowNoiseTimer >= (lvl.sentryRetreatDelay || 1.5)) {
        gameState.sentry.retreating = true;
      }
    } else {
      gameState.lowNoiseTimer = 0;
      gameState.sentry.retreating = false;
    }

    // Noise Block pulse every 12s: pauses cooling for 1.5s if Noise > 55
    if (gameState.noiseBlockTimer > 0) {
      gameState.noiseBlockTimer = Math.max(0, gameState.noiseBlockTimer - dt);
    } else if (lvl.noiseBlockInterval) {
      gameState.noiseBlockCooldown -= dt;
      if (gameState.noiseBlockCooldown <= 0) {
        gameState.noiseBlockCooldown = lvl.noiseBlockInterval;
        if (gameState.noise > (lvl.noiseBlockThreshold || 55)) {
          gameState.noiseBlockTimer = lvl.noiseBlockDuration || 1.5;
          gameState.alertFlash = 0.45;
          playTone(230, 0.16, "sawtooth", 0.05);
        }
      }
    }

    // Vine Gust Interrupt (Level 4+): warns 1.2s before shifting all gauges +8 RPM
    if (lvl.vineGustEnabled && gameState.flywheels.length > 0) {
      if (gameState.gustWarnTimer > 0) {
        gameState.gustWarnTimer -= dt;
        if (gameState.gustWarnTimer <= 0) {
          gameState.gustWarnTimer = 0;
          gameState.gustCooldown = lvl.vineGustInterval || 15.0;
          gameState.gustFlash = 1;
          const gustRpm = lvl.vineGustRpm || 8;
          const layouts = getGaugeLayout(gameState.flywheels.length);
          for (let i = 0; i < gameState.flywheels.length; i++) {
            gameState.flywheels[i].rpm = Math.min(
              TACHOMETER.maxRpm,
              gameState.flywheels[i].rpm + gustRpm,
            );
            if (layouts[i]) {
              spawnPopup(layouts[i].cx, layouts[i].cy - layouts[i].r * 0.5, `+${gustRpm} GUST`, THEME.vineGlow);
            }
          }
          playTone(280, 0.22, "sine", 0.055);
        }
      } else {
        gameState.gustCooldown -= dt;
        if (gameState.gustCooldown <= 0) {
          gameState.gustWarnTimer = lvl.vineGustWarn || 1.2;
          playTone(420, 0.14, "sine", 0.035);
        }
      }
    }

    // Eye Blink Interrupt: alternates locking onto lanes with visible 2.8s safe windows
    if (lvl.eyeLockEnabled && gameState.flywheels.length > 0) {
      if (gameState.eyeLockTimer > 0) {
        gameState.eyeLockTimer = Math.max(0, gameState.eyeLockTimer - dt);
        if (gameState.eyeLockTimer <= 0) {
          gameState.eyeLockLane = -1;
          gameState.eyeLockCooldown = lvl.eyeLockSafeWindow || 2.8;
        }
      } else {
        gameState.eyeLockCooldown -= dt;
        if (gameState.eyeLockCooldown <= 0) {
          gameState.eyeLockLane = Math.floor(Math.random() * gameState.flywheels.length);
          gameState.eyeLockTimer = lvl.eyeLockDuration || 2.0;
          playTone(520, 0.1, "triangle", 0.045);
        }
      }
    }

    // Update 3 camouflaged predator eyes along the vines (slightly faster during Final Surge)
    const eyeDt = gameState.finalSurge ? dt * 1.25 : dt;
    for (const eye of predatorEyes) {
      eye.timer -= eyeDt;
      if (eye.timer <= 0) {
        if (eye.state === "IDLE") {
          eye.state = "TELEGRAPH";
          eye.timer = PREDATOR_EYES.telegraphDuration;
        } else if (eye.state === "TELEGRAPH") {
          eye.state = "SCAN";
          eye.timer = PREDATOR_EYES.scanDuration;
        } else {
          eye.state = "IDLE";
          eye.timer =
            PREDATOR_EYES.idleMin +
            Math.random() * (PREDATOR_EYES.idleMax - PREDATOR_EYES.idleMin);
        }
      }
    }
    gameState.interruptActive = isAnyEyeScanning();

    if (gameState.noise >= noiseCap) {
      gameState.alertFlash = 1;
      gameState.loseReason = "SENTINEL WOKE";
      playTone(150, 0.28, "sawtooth", 0.07);
      setState(STATES.LOSE);
    } else if (gameState.rpm >= TACHOMETER.overheatLimit) {
      gameState.loseReason = "REDLINE";
      playTone(180, 0.24, "sawtooth", 0.06);
      setState(STATES.LOSE);
    } else if (gameState.elapsed >= lvl.winHoldSeconds) {
      playTone(520, 0.18, "sine", 0.06);
      setState(STATES.WIN);
    }

    if (typeof gameState.hooks.onUpdate === "function") {
      gameState.hooks.onUpdate(dt, gameState);
    }

    updateHud();
  }

  // Smooth needle interpolation for instant safe vs redline readability
  const lerp = 1 - Math.exp(-TACHOMETER.needleSmooth * dt);
  for (const fw of gameState.flywheels) {
    fw.displayRpm += (fw.rpm - fw.displayRpm) * lerp;
    fw.angle += (0.5 + (fw.displayRpm / TACHOMETER.maxRpm) * 5.2) * dt;
  }
  gameState.displayRpm = gameState.flywheels.length
    ? gameState.flywheels[0].displayRpm
    : gameState.displayRpm;
  gameState.flywheelAngle = gameState.flywheels.length
    ? gameState.flywheels[0].angle
    : gameState.flywheelAngle;
}

function drawJungleDepth() {
  // Deep sky/canopy gradient
  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, THEME.bgTop);
  bg.addColorStop(0.55, THEME.bgMid);
  bg.addColorStop(1, THEME.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Distant emerald mist glow
  const glow = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.42, 40, WIDTH / 2, HEIGHT * 0.42, 540);
  glow.addColorStop(0, "rgba(52, 245, 197, 0.14)");
  glow.addColorStop(0.55, "rgba(16, 185, 129, 0.06)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Far layered foliage ridge
  ctx.fillStyle = "rgba(4, 24, 18, 0.58)";
  ctx.beginPath();
  ctx.moveTo(0, HEIGHT);
  ctx.lineTo(0, 470);
  ctx.quadraticCurveTo(210, 415, 410, 465);
  ctx.quadraticCurveTo(640, 390, 880, 460);
  ctx.quadraticCurveTo(1090, 410, WIDTH, 475);
  ctx.lineTo(WIDTH, HEIGHT);
  ctx.closePath();
  ctx.fill();

  // Midground tree trunks
  for (const t of trunks) {
    ctx.fillStyle = t.shade;
    ctx.fillRect(t.x - t.w / 2, 0, t.w, HEIGHT);
  }

  // Ancient carved stone ruin arches in the distant background
  ctx.save();
  ctx.strokeStyle = "rgba(180, 125, 72, 0.16)";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(WIDTH / 2, 495, 390, Math.PI, 0);
  ctx.stroke();
  ctx.lineWidth = 6;
  ctx.strokeStyle = "rgba(251, 191, 36, 0.1)";
  ctx.beginPath();
  ctx.arc(WIDTH / 2, 495, 365, Math.PI, 0);
  ctx.stroke();
  ctx.restore();

  // Warm hanging jungle lanterns bobbing gently on both sides
  const lanterns = [
    { x: 185, y: 195, phase: 0.4 },
    { x: 1095, y: 205, phase: 2.1 },
    { x: 355, y: 112, phase: 1.3 },
    { x: 925, y: 118, phase: 3.6 },
  ];
  ctx.save();
  for (const l of lanterns) {
    const sway = Math.sin(gameState.pulse * 1.1 + l.phase) * 6;
    const lx = l.x + sway;
    const ly = l.y;
    // Cord
    ctx.strokeStyle = "rgba(251, 191, 36, 0.25)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(l.x, 0);
    ctx.lineTo(lx, ly - 10);
    ctx.stroke();
    // Soft warm glow halo
    const halo = ctx.createRadialGradient(lx, ly, 4, lx, ly, 58);
    halo.addColorStop(0, "rgba(251, 191, 36, 0.28)");
    halo.addColorStop(0.5, "rgba(245, 158, 11, 0.08)");
    halo.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(lx, ly, 58, 0, Math.PI * 2);
    ctx.fill();
    // Lantern core
    ctx.fillStyle = "#fde68a";
    ctx.shadowColor = "#fbbf24";
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(lx, ly, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();

  // Soft misty band behind the stone walkway
  const mist = ctx.createLinearGradient(0, 430, 0, 560);
  mist.addColorStop(0, "rgba(52, 245, 197, 0)");
  mist.addColorStop(0.5, "rgba(52, 245, 197, 0.06)");
  mist.addColorStop(1, "rgba(3, 15, 11, 0)");
  ctx.fillStyle = mist;
  ctx.fillRect(0, 430, WIDTH, 130);

  // Upper canopy silhouette arch
  ctx.fillStyle = "rgba(2, 16, 11, 0.72)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(220, 128, 460, 0);
  ctx.quadraticCurveTo(640, 96, 820, 0);
  ctx.quadraticCurveTo(1060, 132, WIDTH, 0);
  ctx.closePath();
  ctx.fill();
}

function drawStoneWalkway() {
  const topY = 535;
  const botY = HEIGHT;
  const topHalf = 195;
  const botHalf = 470;
  const cx = WIDTH / 2;

  ctx.save();

  // Perspective stone path base
  const stoneGrad = ctx.createLinearGradient(0, topY, 0, botY);
  stoneGrad.addColorStop(0, "#102821");
  stoneGrad.addColorStop(0.45, "#0d201a");
  stoneGrad.addColorStop(1, "#071410");
  ctx.fillStyle = stoneGrad;
  ctx.beginPath();
  ctx.moveTo(cx - topHalf, topY);
  ctx.lineTo(cx + topHalf, topY);
  ctx.lineTo(cx + botHalf, botY);
  ctx.lineTo(cx - botHalf, botY);
  ctx.closePath();
  ctx.fill();

  // Glowing carved edge borders
  ctx.strokeStyle = "rgba(52, 245, 197, 0.28)";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(cx - topHalf, topY);
  ctx.lineTo(cx - botHalf, botY);
  ctx.moveTo(cx + topHalf, topY);
  ctx.lineTo(cx + botHalf, botY);
  ctx.stroke();

  // Flagstone horizontal seams in perspective
  ctx.strokeStyle = "rgba(163, 255, 107, 0.08)";
  ctx.lineWidth = 2;
  const rows = 4;
  for (let i = 1; i <= rows; i++) {
    const t = i / (rows + 0.5);
    const eased = t * t;
    const y = topY + eased * (botY - topY);
    const half = topHalf + eased * (botHalf - topHalf);
    ctx.beginPath();
    ctx.moveTo(cx - half, y);
    ctx.lineTo(cx + half, y);
    ctx.stroke();

    // Subtle vertical slab joints
    const jointOffset = (i % 2 === 0 ? 0.34 : -0.18) * half;
    const prevT = Math.max(0, (i - 1) / (rows + 0.5));
    const prevY = topY + prevT * prevT * (botY - topY);
    ctx.beginPath();
    ctx.moveTo(cx + jointOffset * 0.85, prevY);
    ctx.lineTo(cx + jointOffset, y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBioluminescentVines() {
  ctx.save();
  ctx.lineCap = "round";

  for (const v of vines) {
    const sway = Math.sin(gameState.pulse * 0.9 + v.phase) * 14;
    const endX = v.endX + sway;

    ctx.strokeStyle = THEME.vineDark;
    ctx.lineWidth = v.width + 5;
    ctx.beginPath();
    ctx.moveTo(v.baseX, -10);
    ctx.bezierCurveTo(v.ctrl1 + sway * 0.35, v.endY * 0.33, v.ctrl2 + sway * 0.7, v.endY * 0.66, endX, v.endY);
    ctx.stroke();

    ctx.strokeStyle = v.glow;
    ctx.globalAlpha = 0.52 + Math.sin(gameState.pulse * 2.1 + v.phase) * 0.2;
    ctx.lineWidth = v.width * 0.75;
    ctx.shadowColor = v.glow;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(v.baseX, -10);
    ctx.bezierCurveTo(v.ctrl1 + sway * 0.35, v.endY * 0.33, v.ctrl2 + sway * 0.7, v.endY * 0.66, endX, v.endY);
    ctx.stroke();

    ctx.fillStyle = v.glow;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(endX, v.endY, 5.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawSpores() {
  ctx.save();
  for (const s of spores) {
    const alpha = 0.25 + 0.45 * (0.5 + 0.5 * Math.sin(gameState.pulse * 2 + s.phase));
    ctx.fillStyle = s.color;
    ctx.globalAlpha = alpha;
    ctx.shadowColor = s.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawVineTether(layouts) {
  if (layouts.length < 2) return;
  const lvl = getCurrentLevel();
  const nudge = lvl.coupleNudge || 0;
  const pulse = gameState.tetherPulse;
  const sway = Math.sin(gameState.pulse * 1.6) * 8;

  ctx.save();
  for (let i = 0; i < layouts.length - 1; i++) {
    const a = layouts[i];
    const b = layouts[i + 1];
    const dx = b.cx - a.cx;
    const dy = b.cy - a.cy;
    const dist = Math.hypot(dx, dy) || 1;
    const ux = dx / dist;
    const uy = dy / dist;
    const startX = a.cx + ux * (a.r + 18);
    const startY = a.cy + uy * (a.r + 18);
    const endX = b.cx - ux * (b.r + 18);
    const endY = b.cy - uy * (b.r + 18);
    const midX = (startX + endX) / 2;
    const midY = (startY + endY) / 2;

    // Dark organic vine core
    ctx.strokeStyle = "#062118";
    ctx.lineWidth = 10;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(midX, midY + 20 + sway, endX, endY);
    ctx.stroke();

    // Glowing bioluminescent link vein
    ctx.strokeStyle = pulse > 0 ? THEME.vineLime : THEME.vineGlow;
    ctx.globalAlpha = 0.55 + pulse * 0.45;
    ctx.shadowColor = pulse > 0 ? THEME.vineLime : THEME.vineGlow;
    ctx.shadowBlur = 12 + pulse * 18;
    ctx.lineWidth = 3.5 + pulse * 2.5;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(midX, midY + 20 + sway, endX, endY);
    ctx.stroke();

    // Couple badge on tether
    if (nudge > 0) {
      ctx.globalAlpha = 0.92;
      ctx.shadowBlur = 0;
      ctx.fillStyle = "rgba(5, 24, 19, 0.88)";
      ctx.strokeStyle = pulse > 0 ? THEME.vineLime : "rgba(52, 245, 197, 0.4)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(midX - 28, midY - 1 + sway * 0.5, 56, 22, 999);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = pulse > 0 ? THEME.vineLime : "#ecfdf5";
      ctx.font = "700 10px 'Inter', 'Segoe UI', system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(`+${nudge} LINK`, midX, midY + 10 + sway * 0.5);
    }
  }
  ctx.restore();
}

function drawFlywheelGauge(fw, layout, lvl) {
  const cx = layout.cx;
  const cy = layout.cy;
  const radius = layout.r;
  const startAngle = Math.PI * 0.75;
  const endAngle = Math.PI * 2.25;
  const span = endAngle - startAngle;

  const greenEnd = startAngle + (lvl.greenMax / TACHOMETER.maxRpm) * span;
  const amberEnd = startAngle + (lvl.amberMax / TACHOMETER.maxRpm) * span;

  ctx.save();

  // Safe ring pulse when player triggers cooling (-25 RPM)
  if (fw.coolPulse > 0) {
    const p = 1 - fw.coolPulse;
    ctx.strokeStyle = fw.color;
    ctx.globalAlpha = fw.coolPulse * 0.7;
    ctx.lineWidth = 10 * fw.coolPulse + 2;
    ctx.shadowColor = fw.color;
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 30 + p * 48, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
  }

  // Eye Blink Interrupt shrinking 2.0s countdown arc around locked gauge
  const isLocked = lvl.eyeLockEnabled && gameState.eyeLockLane === fw.id && gameState.eyeLockTimer > 0;
  if (isLocked) {
    const lockRatio = Math.max(0, Math.min(1, gameState.eyeLockTimer / (lvl.eyeLockDuration || 2.0)));
    ctx.strokeStyle = THEME.accentRose;
    ctx.shadowColor = THEME.accentRose;
    ctx.shadowBlur = 20;
    ctx.lineWidth = 6;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lockRatio);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Soft outer rim / glass housing with matching color border
  ctx.fillStyle = "rgba(4, 22, 17, 0.62)";
  ctx.strokeStyle = fw.coolFlash > 0 ? fw.color : fw.border;
  ctx.lineWidth = fw.coolFlash > 0 ? 4 : 3;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Spinning flywheel spokes inside the gauge
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(fw.angle);
  ctx.strokeStyle = "rgba(52, 245, 197, 0.12)";
  ctx.lineWidth = 9;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 28, Math.sin(a) * 28);
    ctx.lineTo(Math.cos(a) * (radius - 28), Math.sin(a) * (radius - 28));
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(52, 245, 197, 0.18)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, radius - 34, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Base dark track
  ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
  ctx.lineWidth = 24;
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAngle, endAngle);
  ctx.stroke();

  // Green arc zone (0..55)
  ctx.strokeStyle = "#10b981";
  ctx.shadowColor = "#10b981";
  ctx.shadowBlur = 10;
  ctx.lineWidth = 20;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAngle, greenEnd);
  ctx.stroke();

  // Amber arc zone (55..80)
  ctx.strokeStyle = THEME.accentAmber;
  ctx.shadowColor = THEME.accentAmber;
  ctx.shadowBlur = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, greenEnd, amberEnd);
  ctx.stroke();

  // Red arc zone (80..100)
  ctx.strokeStyle = THEME.accentRose;
  ctx.shadowColor = THEME.accentRose;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, amberEnd, endAngle);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Tick marks every 10 RPM
  for (let val = 0; val <= 100; val += 10) {
    const a = startAngle + (val / 100) * span;
    const major = val % 20 === 0;
    const rIn = radius - (major ? 20 : 14);
    const rOut = radius + 11;
    ctx.strokeStyle = major ? "rgba(236, 253, 245, 0.72)" : "rgba(236, 253, 245, 0.3)";
    ctx.lineWidth = major ? 2.5 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
    ctx.lineTo(cx + Math.cos(a) * rOut, cy + Math.sin(a) * rOut);
    ctx.stroke();
  }

  // Smooth needle
  const ratio = Math.max(0, Math.min(1, fw.displayRpm / TACHOMETER.maxRpm));
  const needleAngle = startAngle + ratio * span;
  const activeColor =
    fw.displayRpm > lvl.amberMax
      ? THEME.accentRose
      : fw.displayRpm > lvl.greenMax
        ? THEME.accentAmber
        : fw.color;

  ctx.strokeStyle = "#ecfdf5";
  ctx.shadowColor = activeColor;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 4.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(needleAngle) * 18, cy - Math.sin(needleAngle) * 18);
  ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 14), cy + Math.sin(needleAngle) * (radius - 14));
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Center hub
  ctx.fillStyle = activeColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#041812";
  ctx.beginPath();
  ctx.arc(cx, cy, 5, 0, Math.PI * 2);
  ctx.fill();

  // Digital RPM readout
  ctx.fillStyle = "#ecfdf5";
  ctx.font = `800 ${radius > 160 ? 52 : radius > 120 ? 42 : 34}px 'Inter', 'Segoe UI', system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(Math.round(fw.displayRpm)), cx, cy + (radius > 160 ? 72 : radius > 120 ? 60 : 44));

  ctx.fillStyle = activeColor;
  ctx.font = "700 11px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("RPM", cx, cy + (radius > 160 ? 104 : radius > 120 ? 88 : 68));

  // Colorblind-friendly zone shape markers: dot (green), triangle (amber), diamond (red)
  const greenMid = startAngle + ((lvl.greenMax * 0.5) / TACHOMETER.maxRpm) * span;
  const amberMid = startAngle + (((lvl.greenMax + lvl.amberMax) * 0.5) / TACHOMETER.maxRpm) * span;
  const redMid = startAngle + (((lvl.amberMax + 100) * 0.5) / TACHOMETER.maxRpm) * span;
  const markerR = radius + 19;

  // Dot (safe green)
  ctx.fillStyle = "#10b981";
  ctx.beginPath();
  ctx.arc(cx + Math.cos(greenMid) * markerR, cy + Math.sin(greenMid) * markerR, 4, 0, Math.PI * 2);
  ctx.fill();

  // Triangle (caution amber)
  const tx = cx + Math.cos(amberMid) * markerR;
  const ty = cy + Math.sin(amberMid) * markerR;
  ctx.fillStyle = THEME.accentAmber;
  ctx.beginPath();
  ctx.moveTo(tx, ty - 5);
  ctx.lineTo(tx + 5, ty + 4);
  ctx.lineTo(tx - 5, ty + 4);
  ctx.closePath();
  ctx.fill();

  // Diamond (danger red)
  const dx = cx + Math.cos(redMid) * markerR;
  const dy = cy + Math.sin(redMid) * markerR;
  ctx.fillStyle = THEME.accentRose;
  ctx.beginPath();
  ctx.moveTo(dx, dy - 5);
  ctx.lineTo(dx + 5, dy);
  ctx.lineTo(dx, dy + 5);
  ctx.lineTo(dx - 5, dy);
  ctx.closePath();
  ctx.fill();

  // Subtle HOLD/WAIT badge on gauges under predator scan or lane lock
  const underScan = isLocked || isAnyEyeScanning();
  if (underScan) {
    const wy = cy + radius - 10;
    ctx.fillStyle = isLocked ? "rgba(44, 10, 18, 0.9)" : "rgba(34, 24, 6, 0.88)";
    ctx.strokeStyle = isLocked ? THEME.accentRose : THEME.accentAmber;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(cx - 42, wy - 11, 84, 22, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isLocked ? THEME.accentRose : THEME.accentAmber;
    ctx.font = "800 10px 'Inter', 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(isLocked ? "HOLD" : "WAIT", cx, wy + 0.5);
  }

  // Lane badge (1, 2, 3, 4, 5) directly on the gauge top for instant muscle memory
  const badgeY = cy - radius - 2;
  ctx.fillStyle = fw.coolFlash > 0 ? fw.color : "#041812";
  ctx.strokeStyle = fw.color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, badgeY, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = fw.coolFlash > 0 ? "#032018" : fw.color;
  ctx.font = "800 14px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.fillText(fw.keyLabel, cx, badgeY + 1);

  ctx.restore();
}

function drawCoolKeyBadge() {
  const cx = WIDTH / 2;
  const y = 626;
  const flash = gameState.coolFlash;
  const pillW = 248;
  const pillH = 52;

  ctx.save();

  // Frosted glass pill on the stone walkway
  ctx.fillStyle = flash > 0 ? `rgba(52, 245, 197, ${0.18 + flash * 0.24})` : "rgba(5, 24, 19, 0.72)";
  ctx.strokeStyle = flash > 0 ? THEME.vineGlow : "rgba(52, 245, 197, 0.34)";
  ctx.lineWidth = flash > 0 ? 2.5 : 1.5;
  ctx.shadowColor = flash > 0 ? THEME.vineGlow : "rgba(0, 0, 0, 0.4)";
  ctx.shadowBlur = flash > 0 ? 18 : 12;
  ctx.beginPath();
  ctx.roundRect(cx - pillW / 2, y - pillH / 2, pillW, pillH, 999);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Key badge "1"
  const keyX = cx - pillW / 2 + 28;
  ctx.fillStyle = flash > 0 ? THEME.vineLime : "rgba(52, 245, 197, 0.16)";
  ctx.strokeStyle = THEME.vineGlow;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(keyX - 15, y - 15, 30, 30, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = flash > 0 ? "#032018" : "#ecfdf5";
  ctx.font = "800 15px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("1", keyX, y + 1);

  // Label: SPACE / CLICK · -25 RPM
  ctx.fillStyle = "#ecfdf5";
  ctx.font = "700 13px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("SPACE / CLICK", keyX + 26, y - 6);
  ctx.fillStyle = THEME.vineGlow;
  ctx.font = "700 11px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("COOL  -25 RPM", keyX + 26, y + 11);

  ctx.restore();
}

function drawSentry() {
  const sx = gameState.sentry.x;
  const sy = 562;
  const dir = gameState.sentry.dir;
  const lvl = getCurrentLevel();
  const isAlert = (!lvl.sentryCalm && gameState.noise >= 65) || gameState.loseReason === "NOISE";
  const coneColor = isAlert ? "rgba(251, 113, 133, 0.24)" : "rgba(52, 245, 197, 0.14)";
  const eyeColor = isAlert ? THEME.accentRose : THEME.vineGlow;

  ctx.save();

  // Sweeping spotlight cone crossing the center lane with a clear telegraph edge
  const coneLen = 210;
  const coneHalfH = 72;
  const beamEdgeColor = isAlert ? "rgba(251, 113, 133, 0.55)" : "rgba(52, 245, 197, 0.36)";
  const coneGrad = ctx.createLinearGradient(sx, sy - 18, sx + dir * coneLen, sy - 18);
  coneGrad.addColorStop(0, coneColor);
  coneGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = coneGrad;
  ctx.beginPath();
  ctx.moveTo(sx + dir * 10, sy - 20);
  ctx.lineTo(sx + dir * coneLen, sy - 20 - coneHalfH);
  ctx.lineTo(sx + dir * coneLen, sy - 20 + coneHalfH);
  ctx.closePath();
  ctx.fill();

  // Crisp dashed telegraph edges on the spotlight cone
  ctx.save();
  ctx.strokeStyle = beamEdgeColor;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(sx + dir * 10, sy - 20);
  ctx.lineTo(sx + dir * coneLen, sy - 20 - coneHalfH);
  ctx.moveTo(sx + dir * 10, sy - 20);
  ctx.lineTo(sx + dir * coneLen, sy - 20 + coneHalfH);
  ctx.stroke();
  ctx.restore();

  // Ground shadow
  ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
  ctx.beginPath();
  ctx.ellipse(sx, sy + 10, 22, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Sentry body silhouette
  const bob = Math.sin(gameState.pulse * 6) * 2;
  ctx.fillStyle = "#08241c";
  ctx.strokeStyle = isAlert ? THEME.accentRose : "rgba(52, 245, 197, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(sx - 14, sy - 28 + bob, 28, 34, 9);
  ctx.fill();
  ctx.stroke();

  // Helmet / visor eye
  ctx.fillStyle = eyeColor;
  ctx.shadowColor = eyeColor;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.arc(sx + dir * 7, sy - 16 + bob, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  if (gameState.sentry.retreating) {
    ctx.fillStyle = "rgba(4, 22, 17, 0.85)";
    ctx.strokeStyle = THEME.vineGlow;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(sx - 68, sy - 58, 136, 22, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.vineGlow;
    ctx.font = "800 10px 'Inter', 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SENTRY RETREATING", sx, sy - 47);
  }

  ctx.restore();
}

function drawPredatorEyes() {
  ctx.save();
  for (const eye of predatorEyes) {
    const { x, y, state, timer } = eye;

    // Camouflaged vine pod backing
    ctx.fillStyle = "rgba(4, 22, 16, 0.72)";
    ctx.strokeStyle =
      state === "SCAN"
        ? "rgba(251, 113, 133, 0.75)"
        : state === "TELEGRAPH"
          ? "rgba(251, 191, 36, 0.75)"
          : "rgba(52, 245, 197, 0.35)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (state === "IDLE") {
      // Glowing eye-closed icon during idle so timing is readable
      ctx.strokeStyle = THEME.vineGlow;
      ctx.shadowColor = THEME.vineGlow;
      ctx.shadowBlur = 10;
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y - 2, 10, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
      ctx.shadowBlur = 0;
    } else if (state === "TELEGRAPH") {
      // Clean 1.5s amber warning ring counting down to active scan
      const progress = Math.max(0, Math.min(1, timer / PREDATOR_EYES.telegraphDuration));
      ctx.strokeStyle = THEME.accentAmber;
      ctx.shadowColor = THEME.accentAmber;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(x, y, 30, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
      ctx.stroke();

      // Half-open amber eye
      ctx.fillStyle = THEME.accentAmber;
      ctx.beginPath();
      ctx.ellipse(x, y, 11, 5.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#081912";
      ctx.beginPath();
      ctx.ellipse(x, y, 2.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else {
      // Active scan: bright crimson/rose eye + pulsing outer ring
      const pulseR = 30 + Math.sin(gameState.pulse * 14) * 4;
      ctx.strokeStyle = THEME.accentRose;
      ctx.shadowColor = THEME.accentRose;
      ctx.shadowBlur = 22;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(x, y, pulseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = THEME.accentRose;
      ctx.beginPath();
      ctx.ellipse(x, y, 12, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0a0406";
      ctx.beginPath();
      ctx.ellipse(x, y, 3, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  ctx.restore();
}

function drawVineGustStreaks() {
  if (gameState.phase !== STATES.PLAY) return;
  if (gameState.gustWarnTimer <= 0 && gameState.gustFlash <= 0) return;

  ctx.save();
  const isImpact = gameState.gustFlash > 0;
  const alpha = isImpact ? gameState.gustFlash * 0.55 : 0.35 + 0.25 * Math.sin(gameState.pulse * 18);
  ctx.strokeStyle = isImpact ? THEME.vineLime : THEME.vineGlow;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = isImpact ? 4 : 2.5;
  ctx.lineCap = "round";

  const scroll = (gameState.pulse * (isImpact ? 1500 : 880)) % (WIDTH + 260);
  for (let i = 0; i < 9; i++) {
    const y = 90 + i * 54;
    const len = 120 + (i % 3) * 70;
    const x = ((scroll + i * 190) % (WIDTH + len * 2)) - len;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + 6);
    ctx.stroke();
  }

  if (gameState.gustWarnTimer > 0) {
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = "rgba(4, 24, 19, 0.82)";
    ctx.strokeStyle = THEME.vineGlow;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(WIDTH / 2 - 118, 112 - 18, 236, 36, 999);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.vineGlow;
    ctx.font = "800 12px 'Inter', 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(`WIND GUST IN ${gameState.gustWarnTimer.toFixed(1)}s`, WIDTH / 2, 112);
  }
  ctx.restore();
}

function drawParticlesAndPopups() {
  ctx.save();
  for (const p of gameState.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.color;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * (0.6 + 0.4 * alpha), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.shadowBlur = 0;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "800 22px 'Inter', 'Segoe UI', system-ui, sans-serif";
  for (const pop of gameState.popups) {
    const alpha = Math.max(0, Math.min(1, pop.life / pop.maxLife));
    ctx.globalAlpha = alpha;
    ctx.fillStyle = pop.color;
    ctx.shadowColor = "rgba(0, 0, 0, 0.7)";
    ctx.shadowBlur = 6;
    ctx.fillText(pop.text, pop.x, pop.y);
  }
  ctx.restore();
}

function drawRedlineBorder() {
  const anyOver80 = gameState.flywheels.some((f) => f.rpm > 80);
  if (!anyOver80) return;
  const pulse = 0.45 + 0.45 * Math.sin(gameState.pulse * 12);
  ctx.save();
  ctx.strokeStyle = `rgba(251, 113, 133, ${pulse})`;
  ctx.lineWidth = 10;
  ctx.shadowColor = THEME.accentRose;
  ctx.shadowBlur = 24;
  ctx.strokeRect(5, 5, WIDTH - 10, HEIGHT - 10);
  ctx.restore();
}

function drawPauseOverlay() {
  if (!gameState.paused || gameState.phase !== STATES.PLAY) return;
  ctx.save();
  ctx.fillStyle = "rgba(2, 12, 9, 0.56)";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = "rgba(5, 24, 19, 0.88)";
  ctx.strokeStyle = THEME.vineGlow;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(WIDTH / 2 - 140, HEIGHT / 2 - 48, 280, 96, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ecfdf5";
  ctx.font = "800 30px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("PAUSED", WIDTH / 2, HEIGHT / 2 - 10);

  ctx.fillStyle = THEME.vineGlow;
  ctx.font = "700 12px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.fillText("P TO RESUME · R RESTART", WIDTH / 2, HEIGHT / 2 + 22);
  ctx.restore();
}

function drawAlertFlash() {
  if (gameState.alertFlash <= 0) return;
  ctx.save();
  ctx.fillStyle = `rgba(251, 113, 133, ${gameState.alertFlash * 0.36})`;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.restore();
}

function drawWaitOnGlow() {
  if (gameState.waitGlowPulse <= 0) return;
  const alpha = Math.min(1, gameState.waitGlowPulse * 1.4);
  const cx = WIDTH / 2;
  const y = 112;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(32, 24, 6, 0.82)";
  ctx.strokeStyle = THEME.accentAmber;
  ctx.lineWidth = 2;
  ctx.shadowColor = THEME.accentAmber;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(cx - 118, y - 20, 236, 40, 999);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = THEME.accentAmber;
  ctx.font = "800 13px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("WAIT ON GLOW", cx, y + 1);
  ctx.restore();
}

function drawNoiseBlockBanner() {
  if (gameState.noiseBlockTimer <= 0) return;
  const cx = WIDTH / 2;
  const y = 112;

  ctx.save();
  ctx.fillStyle = "rgba(44, 10, 18, 0.86)";
  ctx.strokeStyle = THEME.accentRose;
  ctx.lineWidth = 2;
  ctx.shadowColor = THEME.accentRose;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(cx - 142, y - 20, 284, 40, 999);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = THEME.accentRose;
  ctx.font = "800 12px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(
    `NOISE BLOCK · COOL PAUSED ${gameState.noiseBlockTimer.toFixed(1)}s`,
    cx,
    y + 1,
  );
  ctx.restore();
}

function drawLevelBanner() {
  if (gameState.phase !== STATES.PLAY || gameState.bannerTimer <= 0) return;
  const lvl = getCurrentLevel();
  if (!lvl.bannerText) return;
  const alpha = Math.min(1, gameState.bannerTimer * 1.4);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(18, 6, 12, 0.86)";
  ctx.strokeStyle = THEME.accentRose;
  ctx.lineWidth = 2;
  ctx.shadowColor = THEME.accentRose;
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.roundRect(WIDTH / 2 - 220, HEIGHT / 2 - 34, 440, 68, 999);
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;

  ctx.fillStyle = "#ecfdf5";
  ctx.font = "800 24px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(lvl.bannerText, WIDTH / 2, HEIGHT / 2 + 1);
  ctx.restore();
}

function drawBottomHintStrip() {
  if (gameState.phase !== STATES.PLAY || gameState.hintTimer <= 0) return;
  const lvl = getCurrentLevel();
  const text = lvl.hintText;
  if (!text) return;

  const alpha = Math.min(1, gameState.hintTimer * 1.5);
  const cx = WIDTH / 2;
  const y = HEIGHT - 34;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = "rgba(4, 22, 17, 0.78)";
  ctx.strokeStyle = "rgba(52, 245, 197, 0.34)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(cx - 255, y - 18, 510, 36, 999);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#ecfdf5";
  ctx.font = "700 13px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, y + 1);
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  ctx.save();
  if (gameState.shakeTime > 0) {
    const mag = (gameState.shakeTime / PREDATOR_EYES.shakeDuration) * PREDATOR_EYES.shakeIntensity;
    const ox = (Math.random() * 2 - 1) * mag;
    const oy = (Math.random() * 2 - 1) * mag;
    ctx.translate(ox, oy);
  }
  drawJungleDepth();
  drawStoneWalkway();
  drawSentry();
  drawBioluminescentVines();
  drawPredatorEyes();
  drawSpores();
  const lvl = getCurrentLevel();
  const layouts = getGaugeLayout(gameState.flywheels.length || 1);
  drawVineTether(layouts);
  for (let i = 0; i < gameState.flywheels.length; i++) {
    drawFlywheelGauge(gameState.flywheels[i], layouts[i], lvl);
  }
  drawCoolKeyBadge();
  drawWaitOnGlow();
  drawNoiseBlockBanner();
  drawVineGustStreaks();
  drawLevelBanner();
  drawBottomHintStrip();
  drawParticlesAndPopups();
  drawRedlineBorder();
  drawAlertFlash();
  drawPauseOverlay();
  ctx.restore();

  if (typeof gameState.hooks.onRender === "function") {
    gameState.hooks.onRender(ctx, gameState);
  }
}

// Clamped dt <= 0.05s loop with duplicate-loop & tab-switch protection
let lastTime = performance.now();
let loopStarted = false;

function loop(now) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(MAX_DT, Math.max(0, rawDt));

  update(dt);
  render();
  requestAnimationFrame(loop);
}

document.addEventListener("visibilitychange", () => {
  lastTime = performance.now();
  if (document.hidden) {
    gameState.shakeTime = 0;
  }
});

// Input handlers
btnPlay.addEventListener("click", () => {
  if (gameState.phase === STATES.WIN) {
    const hasNext = gameState.levelIndex < CONFIG.LEVELS.length - 1;
    gameState.levelIndex = hasNext ? gameState.levelIndex + 1 : 0;
  }
  resetRun(true);
});
btnRestart.addEventListener("click", () => resetRun(true));

if (btnLevels && levelSelect) {
  btnLevels.addEventListener("click", () => {
    const show = levelSelect.hidden;
    levelSelect.hidden = !show;
    if (show && howToPlay) howToPlay.hidden = true;
  });
}

if (btnHowTo && howToPlay) {
  btnHowTo.addEventListener("click", () => {
    const show = howToPlay.hidden;
    howToPlay.hidden = !show;
    if (show && levelSelect) levelSelect.hidden = true;
  });
}

if (btnMute) {
  btnMute.addEventListener("click", () => {
    gameState.muted = !gameState.muted;
    btnMute.setAttribute("aria-pressed", String(gameState.muted));
    if (muteIcon) muteIcon.textContent = gameState.muted ? "🔇" : "🔊";
  });
}

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyR") {
    e.preventDefault();
    resetRun(true);
    return;
  }
  if (e.code === "KeyP") {
    e.preventDefault();
    if (gameState.phase === STATES.PLAY) {
      gameState.paused = !gameState.paused;
    }
    return;
  }
  if (
    e.code === "Digit1" ||
    e.code === "Digit2" ||
    e.code === "Digit3" ||
    e.code === "Digit4" ||
    e.code === "Digit5"
  ) {
    e.preventDefault();
    if (e.repeat) return;
    if (gameState.phase === STATES.MENU) return resetRun(true);
    const idx = Number(e.code.slice(5)) - 1;
    triggerCool(idx < gameState.flywheels.length ? idx : 0);
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    if (e.repeat) return;
    if (gameState.phase === STATES.MENU) {
      resetRun(true);
      return;
    }
    triggerCool(0);
  }
});

canvas.addEventListener("pointerdown", (e) => {
  if (gameState.phase !== STATES.PLAY) return;
  const rect = canvas.getBoundingClientRect();
  const px = ((e.clientX - rect.left) / rect.width) * WIDTH;
  const py = ((e.clientY - rect.top) / rect.height) * HEIGHT;
  const layouts = getGaugeLayout(gameState.flywheels.length || 1);
  for (let i = 0; i < layouts.length; i++) {
    const l = layouts[i];
    const dist = Math.hypot(px - l.cx, py - l.cy);
    if (dist <= l.r + 32) {
      triggerCool(i);
      return;
    }
  }
  triggerCool(0);
});

setState(STATES.MENU);
if (!loopStarted) {
  loopStarted = true;
  requestAnimationFrame(loop);
}
