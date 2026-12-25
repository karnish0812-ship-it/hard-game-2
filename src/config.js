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
    riseRate: 42,
    fallRate: 30,
    sweetSpotMin: 58,
    sweetSpotMax: 80,
    winHoldSeconds: 3.0,
    overheatLimit: 98,
  },

  LEVELS: [
    { id: 1, name: "CANOPY", sweetSpotMin: 58, sweetSpotMax: 80, winHoldSeconds: 3.0 },
  ],
};
