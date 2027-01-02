import * as THREE from "three";
import { Player } from "./core/player.js";
import { OFFICE_AUDIO } from "./data/officeAudio.js";
import { DoorPhase, isInsideOffice } from "./data/officeLayout.js";
import { buildLevel } from "./rooms/level.js";
import { AudioManager } from "./systems/audio.js";
import { CassetteSystem } from "./systems/cassette.js";
import { ChapterTransition } from "./systems/chapter.js";
import { EvidencePanel } from "./systems/evidencePanel.js";
import { Flashlight } from "./systems/flashlight.js";
import { Footsteps } from "./systems/footsteps.js";
import { GameplayState } from "./systems/gameplayState.js";
import { HeadBob } from "./systems/headBob.js";
import { HorrorDirector } from "./systems/horrorDirector.js";
import { InspectionSystem } from "./systems/inspection.js";
import { InteractionSystem } from "./systems/interaction.js";
import { IntroSequence } from "./systems/introSequence.js";
import { ObjectiveManager } from "./systems/objectiveManager.js";
import { PauseMenu } from "./systems/pauseMenu.js";
import { PointerLockManager } from "./systems/pointerLockManager.js";
import { SafeSystem } from "./systems/safe.js";
import { StorageDrawer } from "./systems/storageDrawer.js";
import { TerminalSystem } from "./systems/terminal.js";

export function createGameplay({
  world, camera, renderer, layout, saveManager, ui = document.body, intro = false, interactive = true,
  horrorEnabled = true, collision = true, invulnerable = false, unlimited = false,
}) {
  const controller = new AbortController();
  const { signal } = controller;
  world.scene.add(camera);
  const player = new Player(camera, renderer, world);
  player.collisionEnabled = collision;
  const state = new GameplayState(player, { ui, signal });
  state.intro = intro && !saveManager.get("horror").hunt?.dead;
  state.invulnerable = invulnerable;
  const pointerLock = interactive ? new PointerLockManager(player, state) : null;
  player.controls.enabled = interactive;
  const audio = new AudioManager(camera, world, state);
  const interaction = new InteractionSystem(camera, state);
  const objectives = new ObjectiveManager(saveManager, ui);
  const inspection = new InspectionSystem(state, objectives);
  const terminal = new TerminalSystem(state, objectives);
  const records = new EvidencePanel(state, objectives, saveManager);
  const storage = new StorageDrawer(state, objectives, world);
  const safe = new SafeSystem(state, objectives, world, () => chapter.collectKey());
  const cassette = new CassetteSystem(state, objectives, saveManager, audio);
  const flashlight = new Flashlight(camera, world, audio);
  flashlight.unlimited = unlimited;
  const footsteps = new Footsteps(camera, audio);
  const headBob = new HeadBob(camera, player.height);

  const scene = buildLevel(world, layout, {
    interaction, audio, inspection, records, storage, terminal, cassette, safe,
    interactDoor: () => chapter.interact(),
  });
  const { level, office, flickeringLights, spawn } = scene;
  const horror = new HorrorDirector(world, player, audio, flashlight, office, state, saveManager, interaction);
  const chapter = new ChapterTransition({
    state, objectives, player, office, horror, audio, saveManager, notify: (message) => interaction.notify(message),
  });
  const inLockedStage = () => [
    DoorPhase.LOCKED_NO_KEY, DoorPhase.KEY_ACCEPTED_BUT_STUCK, DoorPhase.RELEASE_PENDING,
  ].includes(chapter.progress.phase);

  const modalKeysHeld = new Set();
  let previousTime = performance.now();
  let focusPending = true;
  let saveTimer = 0;
  const previousPosition = new THREE.Vector3();
  const saveProgress = () => !horror.preview && !state.ending && saveManager.savePlayer(camera);
  const pauseMenu = interactive ? new PauseMenu({
    player, audio, state, saveProgress, restart: () => saveManager.reset(),
    onChange: () => {
      modalKeysHeld.clear();
      previousTime = performance.now();
    },
  }) : null;
  if (state.intro) new IntroSequence(saveManager, audio, state, () => {
    if (document.hidden || !document.hasFocus()) pauseMenu.pause();
  });

  if (interactive) {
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
    }, { signal });
    window.addEventListener("keyup", (event) => {
      delete player.keys[event.code];
      modalKeysHeld.delete(event.code);
    }, { signal });
  }

  function restoreSpawn() {
    camera.position.copy(spawn.position);
    camera.quaternion.copy(spawn.quaternion);
    if (player.collides(camera.position) || !isInsideOffice(camera.position, office.dimensions)) {
      // A changed layout can obstruct an old authored spawn. Find a legal
      // position in the office before exposing movement or saving gameplay.
      for (let radius = 0; radius < Math.max(office.dimensions.width, office.dimensions.depth); radius += 0.35) {
        for (let angle = 0; angle < 8; angle++) {
          camera.position.set(radius * Math.cos(angle * Math.PI / 4), player.height, radius * Math.sin(angle * Math.PI / 4));
          if (isInsideOffice(camera.position, office.dimensions) && !player.collides(camera.position)) return;
        }
      }
      camera.position.copy(spawn.position);
    }
  }

  async function prepare(prepareGraphics) {
    const results = await Promise.allSettled([
      scene.ready,
      audio.preload(OFFICE_AUDIO),
      horror.ghost.load().catch((error) => console.error("Apparition model unavailable:", error)),
    ]);
    if (results[0].status === "rejected") throw results[0].reason;
    if (signal.aborted) return;
    for (const [name, position] of Object.entries(level.audioPositions())) audio.move(name, ...position);
    safe.registerModel(level.safeModel);
    storage.registerModel(level.cassetteCabinet);
    for (const flicker of flickeringLights) flicker.originalIntensity = flicker.light.intensity;
    restoreSpawn();
    saveManager.restorePlayer(camera);
    if ((inLockedStage() && !isInsideOffice(camera.position, office.dimensions)) ||
        (inLockedStage() && player.collides(camera.position))) restoreSpawn();
    horror.prepare();
    chapter.prepare();
    await prepareGraphics?.();
    if (signal.aborted) return;
    previousTime = performance.now();
    state.ready = true;
    if (!intro && interactive) horror.restoreAmbience();
    horror.fatal.button?.focus({ preventScroll: true });
  }

  function render(view = camera) {
    if (world.shadowsDirty) {
      renderer.shadowMap.needsUpdate = true;
      world.shadowsDirty = false;
    }
    horror.fatal.render(renderer, world.scene, state.ending ? camera : view);
  }

  function autosave(delta) {
    if (horror.preview) return;
    saveTimer += delta;
    if (saveTimer < 3) return;
    saveTimer = 0;
    saveProgress();
  }

  function frame(time) {
    const frameSeconds = Math.max((time - previousTime) / 1000, 0);
    const delta = Math.min(frameSeconds, 0.15);
    previousTime = time;
    if (!state.ready) return;
    if (state.paused || document.hidden) {
      focusPending = true;
      return;
    }
    if (state.ending) {
      focusPending = true;
      if (horror.fatal.update(frameSeconds)) render();
      return;
    }
    if (!state.active) {
      focusPending = true;
      footsteps.stop();
      interaction.update();
      const apparitionWasVisible = horror.ghost.model?.visible;
      if (horrorEnabled && horror.hunting) flashlight.update(delta);
      if (horrorEnabled) horror.update(delta);
      if (state.ending) {
        render();
        return;
      }
      cassette.update(delta);
      const drawerMoved = storage.update(delta);
      const effectsMoved = horrorEnabled && horror.hunting && office.power.updateEffects(delta);
      if (drawerMoved || effectsMoved || apparitionWasVisible) render();
      chapter.update(delta);
      if (horrorEnabled && horror.hunting) autosave(delta);
      return;
    }
    if (focusPending) {
      pointerLock?.focusCanvas();
      focusPending = false;
    }

    previousPosition.copy(camera.position);
    headBob.reset();
    safe.update(delta);
    storage.update(delta);
    if (horrorEnabled && !office.power.finalBlackout) {
      for (const flicker of flickeringLights) flicker.update(delta);
    }
    const steps = Math.max(1, Math.ceil(delta / 0.04));
    for (let step = 0; step < steps; step += 1) player.update(delta / steps);
    footsteps.update(delta);
    headBob.update(delta);
    flashlight.update(delta);
    // Crossing takes priority over a fatal deadline on the same frame.
    chapter.update(delta, previousPosition);
    if (horrorEnabled) horror.update(delta);
    if (state.ending) {
      render();
      return;
    }
    office.power.updateEffects(delta);
    interaction.update();
    objectives.update(delta);
    render();
    autosave(delta);
  }

  function dispose() {
    state.ready = false;
    controller.abort();
    if (document.pointerLockElement === renderer.domElement) player.controls.unlock();
    player.controls.dispose();
    horror.exit();
    horror.fatal.resetPreview();
    horror.ghost.dispose();
    state.dismissInspection();
    pauseMenu?.dispose();
    interaction.dispose();
    audio.dispose();
    world.dispose();
  }

  return {
    ...scene, world, camera, player, state, saveManager, horror, chapter, objectives, safe, flashlight, audio,
    prepare, frame, render, dispose,
  };
}
