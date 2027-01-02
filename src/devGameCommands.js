import * as THREE from "three";
import { DOOR_TIMING, DoorPhase } from "./data/officeLayout.js";
import { HORROR } from "./data/horrorConfig.js";
import { playerSnapshot } from "./systems/saveManager.js";

export function gameCommands(game) {
  const { horror, chapter, player, state, office, camera, saveManager, objectives, safe } = game;
  const test = (id, options) => horror.test(id, options);
  const testRelease = (options) => {
    if (!horror.prepareFinale(options)) return false;
    chapter.collectKey();
    return true;
  };
  return {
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
        attachment: pivot.getWorldPosition(new THREE.Vector3()).toArray(),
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
    testKeyBeforeHorror: ({ persist = false } = {}) =>
      persist && horror.canPreview() && horror.timeline.activeTime < HORROR.departureTime &&
      horror.setPreview(false) && chapter.collectKey(),
    testHorrorBeforeKey: (options) => !objectives.has("officeKeyCollected") && horror.prepareFinale(options),
    testDoorwayCrossing: ({ persist = false } = {}) => {
      if (!persist || state.ending || chapter.progress.phase !== DoorPhase.OPEN) return false;
      const { x, z } = office.doorway;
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
  };
}
