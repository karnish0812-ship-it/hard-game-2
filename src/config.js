export const CONFIG = {
  GAME_ID: "G0952",
  TITLE: "CHAMELEON TACHOMETER",
  WIDTH: 1280,
  HEIGHT: 720,
  MAX_DT: 0.05,

  STATES: {
    MENU: "MENU",
    PLAY: "PLAY",
    WIN: "WIN",
    LOSE: "LOSE",
  },

  THEME: {
    bgTop: "#051913",
    bgMid: "#08291f",
    bgBottom: "#030f0b",
    vineDark: "#062118",
    vineGlow: "#34f5c5",
    vineLime: "#a3ff6b",
    accentAmber: "#fbbf24",
    accentRose: "#fb7185",
    spores: ["#34f5c5", "#a3ff6b", "#10b981"],
  },

  TACHOMETER: {
    maxRpm: 100,
    startRpm: 38,
    climbRate: 11.5,
    coolStep: 25,
    greenMax: 55,
    amberMax: 80,
    overheatLimit: 100,
    needleSmooth: 10,
    winHoldSeconds: 18.0,
    sweetSpotMin: 0,
    sweetSpotMax: 55,
  },

  NOISE: {
    max: 100,
    shiftSpike: 10,
    drainRate: 6,
    drainDelay: 1.2,
  },

  SENTRY: {
    patrolHalfWidth: 235,
    speedCalm: 52,
    speedAlert: 118,
  },

  PREDATOR_EYES: {
    idleMin: 2.8,
    idleMax: 4.5,
    telegraphDuration: 1.5,
    scanDuration: 1.8,
    scanRpmPenalty: 20,
    shakeDuration: 0.28,
    shakeIntensity: 9,
  },

  LEVELS: [
    {
      id: 1,
      name: "CANOPY",
      flywheels: 1,
      climbRate: 6.8,
      winHoldSeconds: 40.0,
      greenMax: 55,
      amberMax: 80,
      sentryCalm: true,
      guidedEyeSafe: true,
      hintDuration: 3.0,
      hintText: "Click / 1-4 Cool · Watch Glow · Keep Noise Low",
    },
  ],
};
