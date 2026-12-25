import { CONFIG } from "./config.js";

const { STATES, WIDTH, HEIGHT, MAX_DT, THEME, TACHOMETER } = CONFIG;

const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const hudTop = document.getElementById("hudTop");
const hudLevel = document.getElementById("hudLevel");
const hudRpm = document.getElementById("hudRpm");
const hudTime = document.getElementById("hudTime");

const overlay = document.getElementById("overlay");
const overlayEyebrow = document.getElementById("overlayEyebrow");
const overlayTitle = document.getElementById("overlayTitle");
const overlaySubtitle = document.getElementById("overlaySubtitle");
const btnPlay = document.getElementById("btnPlay");
const btnRestart = document.getElementById("btnRestart");

// Exposed globally so later phases can safely inspect/add levels and interrupts
const gameState = {
  phase: STATES.MENU,
  levelIndex: 0,
  level: 1,
  rpm: 0,
  elapsed: 0,
  holdTime: 0,
  pulse: 0,
  interruptActive: false,
  interruptData: null,
  input: {
    boost: false,
  },
  // Hook points for future phases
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

// Glowing vine definitions for foreground & background depth
const vines = [
  { baseX: 72, ctrl1: 140, ctrl2: 40, endX: 118, endY: 520, width: 4, phase: 0.2, glow: THEME.vineGlow },
  { baseX: 164, ctrl1: 120, ctrl2: 210, endX: 150, endY: 360, width: 3, phase: 1.4, glow: THEME.vineLime },
  { baseX: WIDTH - 78, ctrl1: WIDTH - 148, ctrl2: WIDTH - 38, endX: WIDTH - 122, endY: 540, width: 4, phase: 2.1, glow: THEME.vineGlow },
  { baseX: WIDTH - 178, ctrl1: WIDTH - 126, ctrl2: WIDTH - 224, endX: WIDTH - 156, endY: 350, width: 3, phase: 3.3, glow: THEME.vineLime },
  { baseX: 310, ctrl1: 265, ctrl2: 355, endX: 298, endY: 225, width: 2.4, phase: 4.1, glow: THEME.vineGlow },
  { baseX: WIDTH - 310, ctrl1: WIDTH - 260, ctrl2: WIDTH - 350, endX: WIDTH - 294, endY: 240, width: 2.4, phase: 5.0, glow: THEME.vineGlow },
];

function setState(nextPhase) {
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
    overlaySubtitle.textContent = "HOLD SPACE · R RESTART";
    btnPlay.hidden = false;
    btnPlay.textContent = "PLAY";
    btnRestart.hidden = true;
  } else if (nextPhase === STATES.WIN) {
    overlayEyebrow.textContent = `LEVEL ${gameState.level}`;
    overlayTitle.textContent = "SYNC COMPLETE";
    overlaySubtitle.textContent = `TIME ${gameState.elapsed.toFixed(1)}s`;
    btnPlay.hidden = false;
    btnPlay.textContent = "PLAY AGAIN";
    btnRestart.hidden = true;
  } else if (nextPhase === STATES.LOSE) {
    overlayEyebrow.textContent = `LEVEL ${gameState.level}`;
    overlayTitle.textContent = "OVERHEAT";
    overlaySubtitle.textContent = `PEAK ${Math.round(gameState.rpm)} RPM`;
    btnPlay.hidden = true;
    btnRestart.hidden = false;
  }

  if (typeof gameState.hooks.onStateChange === "function") {
    gameState.hooks.onStateChange(nextPhase, gameState);
  }
}

function resetRun(toPlay = true) {
  const currentLevel = CONFIG.LEVELS[gameState.levelIndex] || CONFIG.LEVELS[0];
  gameState.level = currentLevel.id;
  gameState.rpm = 0;
  gameState.elapsed = 0;
  gameState.holdTime = 0;
  gameState.interruptActive = false;
  gameState.interruptData = null;
  gameState.input.boost = false;
  updateHud();
  setState(toPlay ? STATES.PLAY : STATES.MENU);
}

function updateHud() {
  hudLevel.textContent = String(gameState.level);
  hudRpm.textContent = String(Math.round(gameState.rpm));
  hudTime.textContent = `${gameState.elapsed.toFixed(1)}s`;
}

function update(dt) {
  gameState.pulse += dt;

  // Ambient spores always drift for living jungle atmosphere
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

  if (gameState.phase !== STATES.PLAY) return;

  gameState.elapsed += dt;

  // Simple Phase 1 tachometer placeholder loop so PLAY/WIN/LOSE are testable immediately
  if (gameState.input.boost) {
    gameState.rpm += TACHOMETER.riseRate * dt;
  } else {
    gameState.rpm -= TACHOMETER.fallRate * dt;
  }
  gameState.rpm = Math.max(0, Math.min(TACHOMETER.maxRpm, gameState.rpm));

  const lvl = CONFIG.LEVELS[gameState.levelIndex] || CONFIG.LEVELS[0];
  if (gameState.rpm >= lvl.sweetSpotMin && gameState.rpm <= lvl.sweetSpotMax) {
    gameState.holdTime += dt;
    if (gameState.holdTime >= lvl.winHoldSeconds) {
      setState(STATES.WIN);
    }
  } else {
    gameState.holdTime = Math.max(0, gameState.holdTime - dt * 0.7);
  }

  if (gameState.rpm >= TACHOMETER.overheatLimit) {
    setState(STATES.LOSE);
  }

  if (typeof gameState.hooks.onUpdate === "function") {
    gameState.hooks.onUpdate(dt, gameState);
  }

  updateHud();
}

function drawJungleBackground() {
  const bg = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  bg.addColorStop(0, THEME.bgTop);
  bg.addColorStop(0.55, THEME.bgMid);
  bg.addColorStop(1, THEME.bgBottom);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Soft canopy light shafts
  const glow = ctx.createRadialGradient(WIDTH / 2, HEIGHT * 0.42, 40, WIDTH / 2, HEIGHT * 0.42, 520);
  glow.addColorStop(0, "rgba(52, 245, 197, 0.14)");
  glow.addColorStop(0.55, "rgba(16, 185, 129, 0.05)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // Subtle silhouette canopy arches
  ctx.fillStyle = "rgba(3, 18, 13, 0.65)";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(220, 120, 460, 0);
  ctx.quadraticCurveTo(640, 90, 820, 0);
  ctx.quadraticCurveTo(1060, 130, WIDTH, 0);
  ctx.closePath();
  ctx.fill();
}

function drawBioluminescentVines() {
  ctx.save();
  ctx.lineCap = "round";

  for (const v of vines) {
    const sway = Math.sin(gameState.pulse * 0.9 + v.phase) * 14;
    const endX = v.endX + sway;

    // Dark vine body
    ctx.strokeStyle = THEME.vineDark;
    ctx.lineWidth = v.width + 5;
    ctx.beginPath();
    ctx.moveTo(v.baseX, -10);
    ctx.bezierCurveTo(v.ctrl1 + sway * 0.35, v.endY * 0.33, v.ctrl2 + sway * 0.7, v.endY * 0.66, endX, v.endY);
    ctx.stroke();

    // Glowing core vein
    ctx.strokeStyle = v.glow;
    ctx.globalAlpha = 0.55 + Math.sin(gameState.pulse * 2.1 + v.phase) * 0.2;
    ctx.lineWidth = v.width * 0.75;
    ctx.shadowColor = v.glow;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(v.baseX, -10);
    ctx.bezierCurveTo(v.ctrl1 + sway * 0.35, v.endY * 0.33, v.ctrl2 + sway * 0.7, v.endY * 0.66, endX, v.endY);
    ctx.stroke();

    // Glowing leaf node at tip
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

function drawTachometer() {
  const cx = WIDTH / 2;
  const cy = HEIGHT * 0.56;
  const radius = 195;
  const startAngle = Math.PI * 0.8;
  const endAngle = Math.PI * 2.2;
  const span = endAngle - startAngle;
  const lvl = CONFIG.LEVELS[gameState.levelIndex] || CONFIG.LEVELS[0];

  ctx.save();

  // Glass backing disc
  ctx.fillStyle = "rgba(4, 22, 17, 0.52)";
  ctx.strokeStyle = "rgba(52, 245, 197, 0.2)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius + 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Base track
  ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
  ctx.lineWidth = 22;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy, radius, startAngle, endAngle);
  ctx.stroke();

  // Sweet spot arc
  const ssStart = startAngle + (lvl.sweetSpotMin / TACHOMETER.maxRpm) * span;
  const ssEnd = startAngle + (lvl.sweetSpotMax / TACHOMETER.maxRpm) * span;
  ctx.strokeStyle = "rgba(163, 255, 107, 0.55)";
  ctx.shadowColor = THEME.vineLime;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 22;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, ssStart, ssEnd);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Active RPM arc
  const ratio = gameState.rpm / TACHOMETER.maxRpm;
  const activeColor =
    gameState.rpm >= TACHOMETER.overheatLimit - 10
      ? THEME.accentRose
      : gameState.rpm >= lvl.sweetSpotMin && gameState.rpm <= lvl.sweetSpotMax
        ? THEME.vineLime
        : THEME.vineGlow;

  if (ratio > 0.005) {
    ctx.strokeStyle = activeColor;
    ctx.shadowColor = activeColor;
    ctx.shadowBlur = 18;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, startAngle, startAngle + ratio * span);
    ctx.stroke();
    ctx.shadowBlur = 0;
  }

  // Needle
  const needleAngle = startAngle + ratio * span;
  ctx.strokeStyle = "#ecfdf5";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleAngle) * (radius - 28), cy + Math.sin(needleAngle) * (radius - 28));
  ctx.stroke();

  // Hub
  ctx.fillStyle = activeColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.fill();

  // Center RPM readout
  ctx.fillStyle = "#ecfdf5";
  ctx.font = "800 54px 'Inter', 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(Math.round(gameState.rpm)), cx, cy + 72);

  // Sync hold bar when in sweet spot
  const holdRatio = Math.min(1, gameState.holdTime / lvl.winHoldSeconds);
  const barW = 160;
  const barH = 8;
  ctx.fillStyle = "rgba(255, 255, 255, 0.12)";
  ctx.beginPath();
  ctx.roundRect(cx - barW / 2, cy + 114, barW, barH, 999);
  ctx.fill();
  if (holdRatio > 0) {
    ctx.fillStyle = THEME.vineLime;
    ctx.shadowColor = THEME.vineLime;
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.roundRect(cx - barW / 2, cy + 114, barW * holdRatio, barH, 999);
    ctx.fill();
  }

  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, WIDTH, HEIGHT);
  drawJungleBackground();
  drawBioluminescentVines();
  drawSpores();
  drawTachometer();

  if (typeof gameState.hooks.onRender === "function") {
    gameState.hooks.onRender(ctx, gameState);
  }
}

// Clamped dt <= 0.05s loop
let lastTime = performance.now();
function loop(now) {
  const rawDt = (now - lastTime) / 1000;
  lastTime = now;
  const dt = Math.min(MAX_DT, Math.max(0, rawDt));

  update(dt);
  render();
  requestAnimationFrame(loop);
}

// Input handlers
btnPlay.addEventListener("click", () => resetRun(true));
btnRestart.addEventListener("click", () => resetRun(true));

window.addEventListener("keydown", (e) => {
  if (e.code === "KeyR") {
    e.preventDefault();
    resetRun(true);
    return;
  }
  if (e.code === "Space") {
    e.preventDefault();
    if (gameState.phase === STATES.MENU) {
      resetRun(true);
      return;
    }
    gameState.input.boost = true;
  }
});

window.addEventListener("keyup", (e) => {
  if (e.code === "Space") {
    gameState.input.boost = false;
  }
});

canvas.addEventListener("pointerdown", () => {
  if (gameState.phase === STATES.PLAY) {
    gameState.input.boost = true;
  }
});

window.addEventListener("pointerup", () => {
  gameState.input.boost = false;
});

setState(STATES.MENU);
requestAnimationFrame(loop);
