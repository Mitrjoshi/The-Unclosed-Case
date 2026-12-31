export const ENCOUNTERS = [
  // Earlier unresolved sequences have priority. Each reserves a hard slot;
  // the window only randomizes when it starts, not when it has to finish.
  { id: "fluorescent", window: [20, 29], deadline: 40, intensity: 1 },
  { id: "cupFall", window: [40, 48], forceAt: 53, deadline: 60, intensity: 2 },
  { id: "corridorPresence", window: [60, 67], deadline: 90, intensity: 3 },
  { id: "officeDisturbance", window: [90, 96], deadline: 120, intensity: 3 },
  { id: "doorBanging", window: [120, 126], deadline: 150, intensity: 4 },
  { id: "blackout", window: [150, 154], deadline: 195, intensity: 5 },
  { id: "insidePresence", window: [195, 202], deadline: 240, intensity: 4 },
  { id: "lateEscalation", window: [240, 246], deadline: 280, intensity: 5 },
  { id: "finalSilence", window: [280, 282], intensity: 5 },
];

export const HORROR = {
  departureTime: 300,
  selectionInterval: 0.24,
  interruptedRecovery: 1.2,
  blackout: { darkMinimum: 5.5, search: 18, hold: 3, earliestRecovery: 17, maximum: 27 },
  finale: { prelude: [3.3, 5.1], lastFlicker: 267, traceTime: 2.5 },
  apparition: { height: 2.02, visible: 0.29, sample: 0.075, rearm: 8, strongCone: 0.58, revealCone: 0.86 },
  cup: { slide: 0.62, gravity: 9.81, forwardSpeed: 0.53, angularSpeed: 7, bounce: 0.18 },
  chair: { movement: [[0, 0, 0.18], [-0.12, 0, 0.14], [0.12, 0, 0.14]], duration: 1.65 },
  corridor: { start: 9.05, end: 3.6, stepSpeed: 1.03, slowStepSpeed: 0.85, breath: 4.2, heavyBreath: 5.4 },
};

export const HUNT = {
  survivalAfterBlackout: [80, 90],
  minimumHunt: 62,
  recovery: 2.5,
  interval: [10, 18],
  opportunity: 2.6,
  sample: 0.10,
  flashlightHint: "[ F ] — Switch on flashlight",
  hintDuration: 4500,
  levels: [
    { distance: 5.5, range: [4.8, 6.1], visible: [0.25, 0.40], advance: 0 },
    { distance: 4.0, range: [3.5, 4.5], visible: [0.40, 0.60], advance: 0 },
    { distance: 2.8, range: [2.35, 3.2], visible: [0.50, 0.80], advance: 0.06 },
    { distance: 1.6, range: [1.38, 1.95], visible: [0.70, 1.00], advance: 0.12 },
  ],
  fatal: { duration: 3, shake: 1.2, audioOffset: 0.34, audioTail: 0.20 },
};

// First due times and repeat cooldowns are in active hunt seconds. One cue
// may occupy the channel at a time, with additional silence between cues.
export const HUNT_CUES = [
  { id: "ghostWalking", first: [4.0, 7.0], cooldown: [8, 15], priority: 2 },
  { id: "insideBreath", first: [7, 12], cooldown: [12, 20], priority: 3 },
  { id: "whisper", first: [9, 16], cooldown: [15, 25], priority: 2 },
  { id: "ghostRunning", first: [19, 29], cooldown: [23, 35], priority: 1 },
  { id: "ghostDragging", first: [12, 20], cooldown: [13, 22], priority: 1 },
  { id: "wallScratch", first: [6, 12], cooldown: [10, 20], priority: 1 },
  { id: "heavyBreath", first: [24, 35], cooldown: [18, 28], priority: 2 },
  { id: "insideKnock", first: [13, 22], cooldown: [16, 27], priority: 0 },
  { id: "drawerRattle", first: [10, 20], cooldown: [16, 28], priority: 0 },
  { id: "chairDrag", first: [14, 23], cooldown: [18, 28], priority: 0 },
  { id: "flashlightMalfunction", first: [27, 46], cooldown: [70, 90], priority: 1, chance: 0.29 },
];

// Yaw is in world space. The imported ghost's forward side is +Z.
export const APPARITION_ANCHORS = [
  { position: [-1.55, 0.02, 2.46], yaw: Math.PI, min: 1.65, max: 6.8, targets: [0.52, 0.76, 0.91] },
  { position: [-4.85, 0.02, -1.4], yaw: Math.PI / 3, min: 1.75, max: 6.5, targets: [0.52, 0.78, 0.91] },
  { position: [4.52, 0.02, -1.42], yaw: -Math.PI / 3, min: 1.8, max: 7.1, targets: [0.48, 0.75, 0.91] },
  { position: [-4.7, 0.02, 2.13], yaw: Math.PI * 0.72, min: 1.8, max: 7, targets: [0.53, 0.77, 0.92] },
  { position: [3.62, 0.02, -2.36], yaw: -Math.PI / 4, min: 1.75, max: 6.9, targets: [0.52, 0.76, 0.90] },
  { position: [4.08, 0.02, 1.16], yaw: -Math.PI / 1.7, min: 1.7, max: 6.8, targets: [0.54, 0.77, 0.92] },
  { position: [-1.77, 0.02, -2.42], yaw: Math.PI / 8, min: 1.8, max: 6.8, targets: [0.51, 0.76, 0.9] },
];

export const OFFICE_AUDIO_PATHS = [
  [[-4.72, 0.28, 0.10], [2.45, 0.28, 0.10]],
  [[-1.62, 0.28, -2.47], [4.5, 0.28, -2.47]],
  [[-1.18, 0.28, 2.42], [-1.18, 0.28, -2.4]],
  [[4.42, 0.28, -0.40], [0.03, 0.28, -0.25], [-2.95, 0.28, 0.2]],
  [[-4.88, 0.28, 1.85], [-2.55, 0.28, 1.53], [0.82, 0.28, 1.53]],
];
