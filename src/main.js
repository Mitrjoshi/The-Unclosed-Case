import * as THREE from "three";
import { World } from "./core/world.js";
import { Player } from "./core/player.js";
import { assets } from "./core/assetManager.js";
import { buildOffice } from "./rooms/office.js";
import { buildCorridor } from "./rooms/corridor.js";
import { buildMaintenance } from "./rooms/maintenance.js";
import { OFFICE_AUDIO } from "./data/officeAudio.js";
import { DOOR_TIMING, DoorPhase, OFFICE, isInsideOffice } from "./data/officeLayout.js";
import { HORROR } from "./data/horrorConfig.js";
import { GameplayState } from "./systems/gameplayState.js";
import { InteractionSystem } from "./systems/interaction.js";
import { Flashlight } from "./systems/flashlight.js";
import { AudioManager } from "./systems/audio.js";
import { Footsteps } from "./systems/footsteps.js";
import { HeadBob } from "./systems/headBob.js";
import { HorrorDirector } from "./systems/horrorDirector.js";
import { SaveManager, playerSnapshot } from "./systems/saveManager.js";
import { IntroSequence } from "./systems/introSequence.js";
import { PauseMenu } from "./systems/pauseMenu.js";
import { LoadingScreen } from "./systems/loadingScreen.js";
import { InspectionSystem } from "./systems/inspection.js";
import { PointerLockManager } from "./systems/pointerLockManager.js";
import { ObjectiveManager } from "./systems/objectiveManager.js";
import { TerminalSystem } from "./systems/terminal.js";
import { CassetteSystem } from "./systems/cassette.js";
import { SafeSystem } from "./systems/safe.js";
import { ChapterTransition } from "./systems/chapter.js";
import { EvidencePanel } from "./systems/evidencePanel.js";
import { StorageDrawer } from "./systems/storageDrawer.js";
import "./style.css";

const loadingScreen = new LoadingScreen(assets);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const worker = navigator.serviceWorker;
  let timeout;
  let onController;
  const controlled = worker.controller ? Promise.resolve() : new Promise((resolve) => {
    onController = resolve;
    worker.addEventListener("controllerchange", onController, { once: true });
  });
  try {
    await Promise.race([
      worker.register(`${import.meta.env.BASE_URL}sw.js`).then(() => controlled),
      new Promise((resolve) => { timeout = setTimeout(resolve, 1800); }),
    ]);
  } catch (error) {
    console.warn("Persistent asset caching unavailable:", error);
  } finally {
    clearTimeout(timeout);
    if (onController) worker.removeEventListener("controllerchange", onController);
  }
}
const world = new World();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 100);
world.scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;
renderer.domElement.tabIndex = -1;
document.body.appendChild(renderer.domElement);

const player = new Player(camera, renderer, world);
const spawn = playerSnapshot(camera);
const state = new GameplayState(player);
const pointerLock = new PointerLockManager(player, state);
const audio = new AudioManager(camera, world, state);
const saveManager = new SaveManager();
saveManager.restorePlayer(camera);
// Legacy dev saves could leave the player outside with a locked door.
if (!isInsideOffice(camera.position) && [DoorPhase.LOCKED_NO_KEY, DoorPhase.KEY_ACCEPTED_BUT_STUCK, DoorPhase.RELEASE_PENDING]
  .includes(saveManager.get("doorProgress").phase)) {
  camera.position.fromArray(spawn.position);
  camera.quaternion.fromArray(spawn.quaternion);
}

const interaction = new InteractionSystem(camera, state);
const objectives = new ObjectiveManager(saveManager);
const inspection = new InspectionSystem(state, objectives);
const terminal = new TerminalSystem(state, objectives);
const records = new EvidencePanel(state, objectives, saveManager);
const storage = new StorageDrawer(state, objectives, world);
const safe = new SafeSystem(state, objectives, world, () => chapter.collectKey());
const cassette = new CassetteSystem(state, objectives, saveManager, audio);
const flashlight = new Flashlight(camera, world, audio);
const footsteps = new Footsteps(camera, audio);
const headBob = new HeadBob(camera, player.height);
const flickeringLights = [];

const office = buildOffice(world, {
  interaction, audio, inspection, records, storage, terminal, cassette, safe,
  interactDoor: () => chapter.interact(),
});
buildCorridor(world, office, flickeringLights);
buildMaintenance(world, office);
const horror = new HorrorDirector(world, player, audio, flashlight, office, state, saveManager, interaction);
const chapter = new ChapterTransition({
  state, objectives, player, office, horror, audio, saveManager,
  notify: (message) => interaction.notify(message),
});

const modalKeysHeld = new Set();
let previousTime = performance.now();
const saveProgress = () => !horror.preview && !state.ending && saveManager.savePlayer(camera);
const pauseMenu = new PauseMenu({
  player, audio, state, saveProgress,
  restart: () => saveManager.reset(),
  onChange: () => {
    modalKeysHeld.clear();
    previousTime = performance.now();
  },
});
if (!saveManager.get("horror").hunt?.dead) {
  new IntroSequence(saveManager, audio, state, () => {
    if (document.hidden || !document.hasFocus()) pauseMenu.pause();
  });
}

window.addEventListener("keydown", (event) => {
  if (event.repeat && modalKeysHeld.has(event.code)) {
    event.preventDefault();
    return;
  }
  if (!state.active || event.altKey || event.ctrlKey || event.metaKey) return;
  if (["KeyW", "KeyA", "KeyS", "KeyD"].includes(event.code)) player.keys[event.code] = true;
  if (event.repeat) return;
  if (event.code === "KeyE" || event.code === "KeyJ") {
    event.preventDefault();
    modalKeysHeld.add(event.code);
    if (event.code === "KeyE") interaction.interact();
    else records.openJournal();
  }
  if (event.code === "KeyF") {
    flashlight.toggle();
    if (flashlight.enabled) horror.dismissFlashlightHint();
  }
  if (import.meta.env.DEV && event.code === "KeyB") world.toggleDebug();
  pointerLock.tryCapture();
});
window.addEventListener("keyup", (event) => {
  delete player.keys[event.code];
  modalKeysHeld.delete(event.code);
});
window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (state.ready) renderGame();
});

window.addEventListener("pagehide", (event) => {
  if (!event.persisted) horror.ghost.dispose();
});

async function prepareGame() {
  try {
    const loaded = await Promise.allSettled([audio.preload(OFFICE_AUDIO), horror.ghost.load(), assets.waitUntilReady()]);
    if (loaded[1].status === "rejected") console.error("Apparition model unavailable:", loaded[1].reason);
    horror.prepare();
    chapter.prepare();

    loadingScreen.setStatus("Preparing graphics...");
    world.scene.updateMatrixWorld(true);
    await renderer.compileAsync(world.scene, camera);
    if (!state.ending) await horror.ghost.visuals?.compileFatal(renderer, camera, horror.fatal.closeup);
    renderGame();
    await loadingScreen.finish();
    previousTime = performance.now();
    state.ready = true;
    horror.fatal.button?.focus({ preventScroll: true });
  } catch (error) {
    console.error("Game initialization failed:", error);
    loadingScreen.setStatus("Initialization failed. Reload to retry.");
  }
}

function renderGame() {
  if (world.shadowsDirty) {
    renderer.shadowMap.needsUpdate = true;
    world.shadowsDirty = false;
  }
  horror.fatal.render(renderer, world.scene, camera);
}

let saveTimer = 0;
function autosave(delta) {
  if (horror.preview) return;
  saveTimer += delta;
  if (saveTimer < 3) return;
  saveTimer = 0;
  saveProgress();
}

let focusPending = true;
const previousPosition = new THREE.Vector3();
renderer.setAnimationLoop((time) => {
  const frameSeconds = Math.max((time - previousTime) / 1000, 0);
  const delta = Math.min(frameSeconds, 0.15);
  previousTime = time;
  if (!state.ready) return;

  // An actual pause freezes simulation and leaves audio at its current offset.
  if (state.paused || document.hidden) {
    focusPending = true;
    return;
  }

  if (state.ending) {
    focusPending = true;
    if (horror.fatal.update(frameSeconds)) renderGame();
    return;
  }

  if (!state.active) {
    focusPending = true;
    footsteps.stop();
    interaction.update();
    const apparitionWasVisible = horror.ghost.model?.visible;
    if (horror.hunting) flashlight.update(delta);
    horror.update(delta);
    if (state.ending) {
      renderGame();
      return;
    }
    cassette.update(delta);
    const drawerMoved = storage.update(delta);
    const effectsMoved = horror.hunting && office.power.updateEffects(delta);
    if (drawerMoved || effectsMoved || apparitionWasVisible) renderGame();
    chapter.update(delta);
    if (horror.hunting) autosave(delta);
    return;
  }
  if (focusPending) {
    pointerLock.focusCanvas();
    focusPending = false;
  }

  previousPosition.copy(camera.position);
  headBob.reset();
  safe.update(delta);
  storage.update(delta);
  if (!office.power.finalBlackout) for (const light of flickeringLights) light.update(delta);

  // Keep movement collision steps short at low frame rates without slowing
  // the active gameplay clock or the rest of the scene simulation.
  const steps = Math.max(1, Math.ceil(delta / 0.04));
  for (let step = 0; step < steps; step += 1) player.update(delta / steps);
  footsteps.update(delta);
  headBob.update(delta);
  flashlight.update(delta);
  // Commit a geometric escape before evaluating the hunt's fatal deadline.
  chapter.update(delta, previousPosition);
  horror.update(delta);
  if (state.ending) {
    renderGame();
    return;
  }
  office.power.updateEffects(delta);
  interaction.update();
  objectives.update(delta);
  renderGame();
  autosave(delta);
});

prepareGame();

if (import.meta.env.DEV) {
  const test = (id, options) => horror.test(id, options);
  const testRelease = (options) => {
    if (!horror.prepareFinale(options)) return false;
    chapter.collectKey();
    return true;
  };
  Object.assign(window, {
    testHorrorEvent: test,
    advanceHorrorTime: (seconds, options) => horror.setTime(horror.timeline.activeTime + seconds, options),
    setHorrorTime: (seconds, options) => horror.setTime(seconds, options),
    getHorrorState: () => horror.snapshot(),
    resetHorrorEvents: (options) => horror.resetEvents(options),
    resumeHorrorSchedule: () => horror.setPreview(false),
    testBlackout: (options) => test("blackout", options),
    testApparition: (options) => test("blackout", options),
    testCupFall: (options) => test("cupFall", options),
    testCorridorPresence: (options) => test("corridorPresence", options),
    testDoorBanging: (options) => test("doorBanging", options),
    testGhostWalking: (options) => test("ghostWalking", options),
    testGhostRunning: (options) => test("ghostRunning", options),
    testFlashlightMalfunction: (options) => test("flashlightMalfunction", options),
    testFinalBlackout: (options) => test("finalSilence", options),
    testCeilingLightSwing: () => state.active && office.power.disturbCeiling(),
    getCeilingEffectsState: () => ({
      fixtures: office.power.hangingLights.map(({ pivot, tilt, source, frequency }) => ({
        attachment: pivot.position.toArray(),
        tiltDegrees: tilt.toArray().map(THREE.MathUtils.radToDeg),
        lightPosition: source.getWorldPosition(new THREE.Vector3()).toArray(),
        frequency,
      })),
      insects: office.power.insects.insects.filter(({ presence }) => presence > 0).length,
    }),
    testHuntingPhase: (options) => horror.testHunt(options),
    getHuntingState: () => horror.huntSnapshot(),
    getGhostState: () => horror.ghost.snapshot(horror.hunt.armed),
    testHuntingApparition: (level, options) => horror.testHuntAppearance(level, options),
    testGhostSmoke: (options) => horror.testHuntAppearance(4, { ...options, isolate: "smoke" }),
    testGhostParticles: (options) => horror.testHuntAppearance(4, { ...options, isolate: "embers" }),
    testLowGrowl: (options) => horror.testHuntAppearance(4, options),
    testFatalEncounter: (options) => horror.testFatal(false, options),
    testGameOver: (options) => horror.testFatal(true, options),
    advanceHuntingTime: (seconds, options) => horror.advanceHunt(seconds, options),
    resetHuntingPhase: (options) => horror.resetHunt(options),
    getOfficeExitState: () => chapter.snapshot(),
    testAutomaticDoorRelease: testRelease,
    testKeyBeforeHorror: ({ persist = false } = {}) => persist && horror.canPreview() &&
      horror.timeline.activeTime < HORROR.departureTime && horror.setPreview(false) && chapter.collectKey(),
    testHorrorBeforeKey: (options) => !objectives.has("officeKeyCollected") && horror.prepareFinale(options),
    testDoorwayCrossing: ({ persist = false } = {}) => {
      if (!persist || state.ending || chapter.progress.phase !== DoorPhase.OPEN) return false;
      const { x, z } = OFFICE.doorway;
      player.clearMovement();
      camera.position.set(x + 0.12, player.height, z - 0.75);
      camera.lookAt(x + 0.12, player.height, z + 1);
      return true;
    },
    testDoorSlam: ({ persist = false } = {}) => {
      if (!persist || chapter.progress.phase !== DoorPhase.EXIT_COMMITTED) return false;
      chapter.progress.elapsed = DOOR_TIMING.afterCrossing;
      return true;
    },
    testPermanentSeal: () => {
      if (chapter.progress.phase !== DoorPhase.SEALED) return false;
      chapter.interact();
      return chapter.snapshot();
    },
    getInvestigationState: () => structuredClone({
      ...saveManager.data,
      player: playerSnapshot(camera),
      door: chapter.snapshot(),
      cassette: {
        owned: objectives.has("cassetteCollected"),
        inserted: objectives.has("cassetteInserted"),
        clueDiscovered: objectives.has("cassetteClueRead"),
      },
      safeAnimation: safe.action && { time: safe.action.time, duration: safe.action.getClip().duration },
      gameplayActive: state.active,
    }),
    resetInvestigation: ({ persist = false } = {}) => persist && saveManager.reset(),
    unlockOfficeDoor: testRelease,
  });
}
