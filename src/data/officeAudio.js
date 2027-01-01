import { OFFICE } from "./officeLayout.js";

const door = OFFICE.doorway;
const outside = [door.x, 1.1, door.z + 0.64];
const corridor = { position: outside, refDistance: 1.25, rolloff: 1.25, lowPass: 640 };
const ambiance = { loop: true, group: "ambience" };
const cue = (file, volume, options = {}) => ({ file, volume, group: "horror", ...options });

export const OFFICE_AUDIO = {
  ambience: { file: "room-tone.mp3", volume: 0.62, ...ambiance },
  rain: { file: "rain.mp3", volume: 0.60, position: [-5.9, 1.65, -1.8], refDistance: 2.7, ...ambiance },
  clock: { file: "clock-ticking.mp3", volume: 0.24, position: [0, 2.44, -2.9], refDistance: 1.5, ...ambiance },
  hum: { file: "electrical-hum.mp3", volume: 0.19, position: [0.3, 1.45, 2.88], refDistance: 2, ...ambiance },
  fluorescent: { file: "fluorescent-buzz.mp3", volume: 0.24, position: [0, 2.85, 0], refDistance: 2.5, ...ambiance },
  switch: { file: "switch-click.mp3", volume: 0.14, position: [-0.7, 1.31, 2.9] },
  flashlight: { file: "flashlight-click.mp3", volume: 0.11 },
  footsteps: { file: "footsteps.mp3", volume: 0.33, loop: true },
  door: { file: "door-creak.mp3", volume: 0.30, position: [door.x, 1.1, door.z], refDistance: 2, group: "doorTransition" },
  doorSlam: { file: "door-banging.mp3", volume: 0.48, position: [door.x, 1.1, door.z], refDistance: 2.1, group: "doorTransition" },
  lockTurn: { file: "door-creak.mp3", volume: 0.12, position: [door.x, 1.1, door.z] },
  tapeMechanism: { file: "tape-recorder.mp3", volume: 0.36, position: [2.2, 0.65, 1.15], refDistance: 1.6, group: "tape" },
  tapeStatic: { file: "radio-static.mp3", volume: 0.09, position: [2.2, 0.65, 1.15], refDistance: 1.6, group: "tape" },
  buzz: cue("electricity-buzzing.mp3", 0.23, { position: [0, 2.85, 0], refDistance: 2.8 }),
  cup: cue("cup-impact.mp3", 0.38, { position: [-2.8, 0.06, -1.2], refDistance: 2.6 }),
  corridorSteps: cue("corridor-footsteps.mp3", 0.43, { ...corridor, position: [door.x, 0.2, 9.2], refDistance: 2.2 }),
  outsideBreath: cue("heavy-breathing.mp3", 0.54, corridor),
  handle: cue("door-handle-rattle.mp3", 0.49, corridor),
  bang: cue("door-banging.mp3", 0.57, corridor),
  knock: cue("door-knock.mp3", 0.49, corridor),
  chair: cue("chair-drag.mp3", 0.24, { position: [-3.7, 0.2, -0.9], refDistance: 2.2 }),
  drawer: cue("drawer-rattle.mp3", 0.25, { position: [5.2, 0.8, -1.8], refDistance: 2.2 }),
  scratch: cue("wall-scratching.mp3", 0.28, { position: [5.82, 1.35, -0.42], refDistance: 1.9 }),
  phone: cue("telephone-ring.mp3", 0.22, { position: [-2.7, 1, -2.3], refDistance: 2.3 }),
  powerDown: cue("power-down.mp3", 0.35, { position: [0.3, 1.45, 2.88], refDistance: 2.6 }),
  powerUp: cue("power-up.mp3", 0.30, { position: [0.3, 1.45, 2.88], refDistance: 2.6 }),
  flashlightFault: cue("flashlight-malfunction.mp3", 0.17),
  ghostWalk: cue("ghost-walking.mp3", 0.27, { position: [0, 0.25, 0], refDistance: 1.7 }),
  ghostRun: cue("ghost-running.mp3", 0.25, { position: [0, 0.25, 0], refDistance: 1.7 }),
  ghostDrag: cue("ghost-dragging.mp3", 0.20, { position: [0, 0.25, 0], refDistance: 1.7 }),
  whisper: cue("ghost-whisper.mp3", 0.15, { position: [0, 1.35, 0], refDistance: 1.4 }),
  insideBreath: cue("ghost-breathing.mp3", 0.22, { position: [0, 1.35, 0], refDistance: 1.4 }),
  insideKnock: cue("door-knock.mp3", 0.24, { position: [4.85, 1.18, -2.78], refDistance: 1.8 }),
  huntHeavyBreath: cue("heavy-breathing.mp3", 0.24, { position: [0, 1.35, 0], refDistance: 1.45, group: "hunt" }),
  // Source true peaks: -4.3 and -0.4 dBTP. Keep the near-field stereo
  // attack at about -13 dBTP after the listener gain, before device volume.
  lowGrowl: cue("low-growl.mp3", 0.64, { position: [0, 1.55, 0], refDistance: 1.25, rolloff: 1.15, group: "hunt" }),
  loudGrowl: { file: "loud-growl.mp3?v=2", volume: 0.29, group: "fatal" },
};

export const ELECTRICAL_LOOPS = ["hum", "fluorescent"];
export const OFFICE_AMBIENCE = ["ambience", "hum", "clock", "rain", "fluorescent"];
export const CORRIDOR_SOUNDS = ["corridorSteps", "outsideBreath", "handle", "bang", "knock"];
