import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { deriveObjective } from "../src/systems/objectiveManager.js";
import { migrateSave } from "../src/systems/saveManager.js";
import { HorrorDirector } from "../src/systems/horrorDirector.js";
import { OfficePower } from "../src/systems/officePower.js";
import { ENCOUNTERS, HORROR } from "../src/data/horrorConfig.js";
import { DoorPhase } from "../src/data/officeLayout.js";
import { OFFICE_AMBIENCE } from "../src/data/officeAudio.js";
import { ARCHIVE_FILES, BOARD_ENTRIES, DOCUMENTS, TRANSFER_RECORDS } from "../src/data/documents.js";
import { journalSections } from "../src/systems/evidencePanel.js";
import { World } from "../src/core/world.js";
import { Ghost } from "../src/objects/ghost.js";

test("documents and the terminal can be discovered out of order", () => {
  const facts = { notebookInspected: true, terminalDiscovered: true };
  assert.equal(deriveObjective(facts).id, "reviewCaseFile");
  facts.caseFileInspected = true;
  facts.amendedTransferInspected = true;
  assert.equal(deriveObjective(facts).id, "establishReference");
  facts.originalReferenceDiscovered = true;
  assert.equal(deriveObjective(facts).id, "compareTransfers");
  facts.originalTransferInspected = true;
  assert.match(deriveObjective(facts).description, /Recover access/);

  assert.match(deriveObjective({
    terminalDiscovered: true, caseFileInspected: true, originalReferenceDiscovered: true,
    originalTransferInspected: true, amendedTransferInspected: true,
  }).description, /notebook/);
});

test("authentication and the safe skip clues the player no longer needs", () => {
  assert.equal(deriveObjective({ terminalAuthenticated: true }).id, "retrieveReport");
  assert.equal(deriveObjective({ terminalAuthenticated: true, reportRetrieved: true }).id, "reviewArchive");
  assert.equal(deriveObjective({ cassetteClueRead: true, boardInspected: true }).id, "unlockSafe");
  assert.equal(deriveObjective({ safeUnlocked: true }).id, "recoverEvidence");
  assert.equal(deriveObjective({ evidenceIndexRead: true }).id, "locateCassette");
  assert.equal(deriveObjective({ cassetteCollected: true }).id, "insertCassette");
  assert.equal(deriveObjective({ cassetteInserted: true }).id, "reviewCassette");
  assert.equal(deriveObjective({
    safeUnlocked: true, originalEvidenceCollected: true, officeKeyCollected: true,
  }).id, "attemptDoor");
  assert.equal(deriveObjective({ officeKeyCollected: true, doorAttempted: true }).id, "findWayOut");
  assert.equal(deriveObjective({ officeKeyCollected: true }, DoorPhase.AUTO_OPENING).id, "accessCorridor");
  assert.equal(deriveObjective({ corridorEntered: true }).id, "exitCommitted");
  assert.equal(deriveObjective({ corridorEntered: true, doorSealed: true }).id, "actOneComplete");
});

test("the revised records provide the clues separately and the board uses reference digits", () => {
  assert.doesNotMatch(JSON.stringify(DOCUMENTS.caseFile), /047/);
  assert.doesNotMatch(JSON.stringify(DOCUMENTS.personalNotebook), /047|23 OCTOBER|26 OCTOBER/);
  const [register, receipt, amendment] = TRANSFER_RECORDS;
  const matches = register.metadata.filter(([, posting]) => posting.includes("M.V.") && posting.includes("Field Office 2B"));
  assert.deepEqual(matches.map(([reference]) => reference), ["047"]);
  assert.match(receipt.metadata[0][1], /^23 OCTOBER/);
  assert.match(amendment.metadata[0][1], /^26 OCTOBER/);
  assert.doesNotMatch(JSON.stringify(receipt), /047/);

  const records = BOARD_ENTRIES.filter(({ id }) => ["board-E-03", "board-E-06", "board-E-08", "board-E-11"].includes(id));
  const ordered = [...records].sort((a, b) => Number.parseInt(a.subtitle) - Number.parseInt(b.subtitle));
  assert.notDeepEqual(records, ordered);
  assert.equal(ordered.map(({ id }) => id.at(-1)).join(""), "3681");
});

test("the journal contains only opened records and the portion of the transcript already read", () => {
  const groups = journalSections(["caseFile", "amendedTransfer", "board-E-06", "roomSurvey"], 2);
  const entries = groups.flatMap(({ records }) => records);
  assert.deepEqual(entries.map(({ id }) => id), ["caseFile", "amendedTransfer", "roomSurvey", "cassetteTranscript", "board-E-06"]);
  assert.equal(entries.find(({ id }) => id === "cassetteTranscript").paragraphs.length, 2);
  assert.equal(ARCHIVE_FILES.length, 5);
});

test("version-one saves migrate evidence and authentication without assuming the report was read", () => {
  const save = migrateSave({
    version: 1,
    introCompleted: true,
    player: { position: [1, 1.7, 0], quaternion: [0, 0, 0, 1] },
    collectedEvidence: ["personalNotebook"],
    completedObjectives: ["reviewCaseFile"],
    objective: "retrieveReport",
    terminalAuthenticated: true,
    completedEncounters: ["notebookKnock"],
  });
  assert.equal(save.version, 4);
  assert.equal(save.introCompleted, true);
  assert.deepEqual(save.player.position, [1, 1.7, 0]);
  assert.equal(save.facts.notebookInspected, true);
  assert.equal(save.facts.caseFileInspected, true);
  assert.equal(save.facts.terminalAuthenticated, true);
  assert.equal(save.facts.reportRetrieved, false);
  assert.equal(save.horror.activeTime, 0);
  assert.deepEqual(save.completedEncounters, ["notebookKnock"]);
});

test("previous incomplete saves retain unlocked safes and keys and resume on the compressed timeline", () => {
  const save = migrateSave({
    version: 2,
    facts: { safeUnlocked: true, officeKeyCollected: true, officeDoorUnlocked: true, cassetteClueRead: true },
    horror: { activeTime: 500, inProgress: "blackout", schedule: { blackout: 480 } },
    completedEncounters: ["cupFall", "doorBanging"],
    officeDoorOpen: true,
  });
  assert.equal(save.facts.safeUnlocked, true);
  assert.equal(save.facts.officeKeyCollected, true);
  assert.equal(save.facts.cassetteInserted, true);
  assert.equal(save.facts.cassetteClueRead, undefined);
  assert.equal(save.facts.doorAttempted, true);
  assert.equal(save.doorProgress.phase, DoorPhase.KEY_ACCEPTED_BUT_STUCK);
  assert.equal(save.horror.activeTime, 150);
  assert.equal(save.horror.stages.doorBanging, "legacy");
  assert.equal(save.horror.stages.blackout, undefined);
  assert.deepEqual(save.horror.schedule, {});
});

test("legacy completion becomes a sealed and dark corridor without replaying the act", () => {
  const save = migrateSave({ version: 2, chapter: 2, actOneCompleted: true, facts: { corridorEntered: true } });
  assert.equal(save.doorProgress.phase, DoorPhase.SEALED);
  assert.equal(save.horror.activeTime, 300);
  assert.ok(save.horror.finalBlackout && save.horror.mandatoryComplete);
  assert.equal(Object.keys(save.horror.stages).length, ENCOUNTERS.length);
});

test("a late repeatable legacy effect does not rewind the new investigation to its first slot", () => {
  const save = migrateSave({ version: 2, horror: { activeTime: 1033, inProgress: "officeDisturbance" } });
  assert.equal(save.horror.activeTime, 278);
  assert.equal(save.horror.stages.officeDisturbance, "elapsed");
});

function horrorFixture(saved = migrateSave(null)) {
  const saveManager = {
    data: saved,
    get: (key) => saved[key],
    update: (changes) => Object.assign(saved, changes),
  };
  const world = new World();
  const player = {
    camera: new THREE.PerspectiveCamera(),
    getBounds: () => new THREE.Box3(new THREE.Vector3(-0.23, 0, 1.25), new THREE.Vector3(0.23, 1.8, 1.75)),
  };
  player.camera.position.set(0, 1.7, 1.5);
  const state = { active: true, running: true, ready: true };
  const playing = new Set(OFFICE_AMBIENCE);
  const audio = {
    play: (name, restart, options) => { playing.add(name); return options?.duration ?? 1; },
    stop: (name) => playing.delete(name),
    isPlaying: (name) => playing.has(name),
    stopGroup: (group) => {
      for (const name of playing) if (OFFICE_AMBIENCE.includes(name) === (group === "ambience")) playing.delete(name);
    },
    setGroupPaused: () => {},
    setLowPass: () => {},
    setVolume: () => {},
    setAudible: () => {},
    move: () => {},
  };
  const power = new OfficePower(world, audio);
  const flashlight = { enabled: false, startMalfunction: () => false, stopMalfunction() {} };
  const props = { door: { closed: true, fraction: 0, setShake() {} } };
  const director = new HorrorDirector(world, player, audio, flashlight, { props, power }, state, saveManager);
  director.prepare();
  return { director, state, player, power, audio, saved };
}

test("the horror clock advances only during active office gameplay and schedules are stable", () => {
  const { director, state, player } = horrorFixture();
  const schedule = director.snapshot().scheduled;
  assert.ok(schedule.fluorescent >= 20);
  director.update(5);
  assert.equal(director.snapshot().time, 5);
  assert.equal(director.snapshot().active, null);
  state.active = false;
  director.update(5);
  assert.equal(director.snapshot().time, 5);
  state.active = true;
  player.camera.position.z = 4;
  director.update(5);
  assert.equal(director.snapshot().time, 5);
  assert.deepEqual(director.snapshot().scheduled, schedule);
});

test("a preview blackout pauses, resolves without the flashlight, and does not change the save", () => {
  const { director, state, power, audio, saved } = horrorFixture();
  director.test("blackout");
  for (let frame = 0; frame < 180; frame += 1) director.update(0.1);
  assert.equal(power.supply, 0);
  assert.equal(audio.isPlaying("hum"), false);
  const now = director.snapshot().time;
  state.active = false;
  director.update(50);
  assert.equal(director.snapshot().time, now);
  assert.equal(power.supply, 0);
  state.active = true;
  for (let frame = 0; frame < 400; frame += 1) director.update(0.1);
  assert.equal(power.supply, 1);
  assert.equal(power.failed, false);
  assert.equal(audio.isPlaying("fluorescent"), true);
  assert.equal(director.snapshot().completed.includes("blackout"), true);
  assert.equal(director.snapshot().completed.includes("apparitionSeen"), false);
  assert.equal(saved.horror.activeTime, 0);
  assert.deepEqual(saved.completedEncounters, []);
});

test("an inspection holds the mandatory clock but cannot block the hunting deadline", () => {
  const { director, state, saved } = horrorFixture();
  state.active = false;
  director.update(5);
  assert.equal(director.timeline.activeTime, 0);
  assert.equal(director.testHunt({ persist: true }), true);
  const hunt = saved.horror.hunt;
  hunt.elapsed = hunt.deadline - 0.4;
  let deaths = 0;
  director.fatal.start = () => { deaths += 1; };

  state.running = false;
  director.update(5);
  assert.equal(hunt.elapsed, hunt.deadline - 0.4);
  assert.equal(deaths, 0);

  state.running = true;
  director.update(0.2);
  assert.ok(hunt.elapsed > hunt.deadline - 0.4 && !hunt.dead);
  director.update(0.25);
  assert.equal(hunt.elapsed, hunt.deadline);
  assert.equal(saved.horror.hunt.dead, true);
  assert.equal(deaths, 1);
});

test("interrupted encounters reload with normal power and a quiet retry window", () => {
  const saved = migrateSave(null);
  saved.horror.activeTime = 163;
  saved.horror.inProgress = "blackout";
  saved.completedEncounters = ["doorBanging"];
  const { director, power } = horrorFixture(saved);
  assert.equal(power.supply, 1);
  assert.equal(director.snapshot().active, null);
  assert.equal(saved.horror.inProgress, null);
  assert.equal(saved.horror.schedule.blackout, 163 + HORROR.interruptedRecovery);
});

test("the real mandatory schedule fits 300 active seconds even with a missed cup and the flashlight off", () => {
  const { director, power, audio } = horrorFixture();
  // Use every latest start while exercising real choreography and hard slot deadlines.
  for (const { id, window } of ENCOUNTERS) director.timeline.schedule[id] = window[1];
  for (let frame = 0; frame < 6000; frame += 1) director.update(0.05);
  assert.ok(director.timeline.activeTime <= 300.001);
  assert.equal(director.timeline.stages.cupFall, "elapsed"); // The fixture has no cup model.
  assert.equal(director.timeline.stages.doorBanging, "resolved");
  assert.equal(director.timeline.stages.blackout, "resolved");
  assert.equal(director.completed.has("apparitionSeen"), false);
  assert.equal(power.finalBlackout, true);
  assert.equal(audio.isPlaying("hum"), false);
  for (let frame = 0; frame < 12; frame += 1) director.update(0.05);
  assert.equal(director.canDepart, true);
  assert.deepEqual(director.snapshot().pendingMandatory, []);
});

test("reloading the final blackout resumes silence without a second power transition", () => {
  const saved = migrateSave(null);
  saved.horror.activeTime = 290;
  saved.horror.inProgress = "finalSilence";
  saved.horror.finalBlackout = true;
  for (const { id } of ENCOUNTERS.slice(0, -1)) saved.horror.stages[id] = "resolved";
  const { director, power, audio } = horrorFixture(saved);
  assert.equal(power.supply, 0);
  assert.equal(power.world.scene.background.getHex(), 0);
  assert.equal(audio.isPlaying("clock"), false);
  for (let frame = 0; frame < 225; frame += 1) director.update(0.05);
  assert.equal(director.canDepart, true);
  assert.equal(audio.isPlaying("powerDown"), false);
});

test("restoring office power preserves the switch state and leaves shared fixture materials alone", () => {
  const world = { scene: new THREE.Scene() };
  const power = new OfficePower(world, { play() {}, setAudible() {} });
  const ceiling = new THREE.PointLight(0xffffff, 5);
  const lamp = new THREE.SpotLight(0xffffff, 6);
  const corridor = new THREE.PointLight(0xffffff, 17);
  const fill = new THREE.AmbientLight(0xffffff, 0.12);
  const shared = new THREE.MeshStandardMaterial({ emissive: 0xffffff, emissiveIntensity: 0.9 });
  const fixture = new THREE.Mesh(new THREE.BoxGeometry(), shared);
  power.addLight(ceiling, "ceiling");
  power.addLight(lamp, "desk");
  power.addFixture(fixture, "ceiling");
  power.addLight(corridor, "corridor");
  power.addLight(fill, "fill");

  power.toggleCeiling();
  power.setFailure(true);
  power.setSupply(0);
  assert.equal(lamp.intensity, 0);
  assert.equal(fixture.material.emissiveIntensity, 0);
  assert.equal(shared.emissiveIntensity, 0.9);
  assert.equal(corridor.intensity, 17);
  power.setSupply(1);
  power.setFailure(false);
  assert.equal(lamp.intensity, 6);
  assert.equal(ceiling.intensity, 0);
  assert.equal(fixture.material.emissiveIntensity, 0);
  assert.equal(world.scene.userData.officePowerFailure, false);

  power.setFinalBlackout(true);
  assert.equal(corridor.intensity, 0);
  assert.equal(corridor.visible, false);
  assert.equal(fill.intensity, 0);
  assert.equal(lamp.intensity, 0);
});

test("an apparition target must be in both the beam and the camera frustum with a clear line of sight", () => {
  const world = new World();
  const camera = new THREE.PerspectiveCamera(75, 1.5, 0.05, 100);
  camera.position.set(0, 1.7, 0);
  camera.updateMatrixWorld();
  const flashlight = {
    direction: new THREE.Vector3(0, 0, -1),
    light: { angle: Math.PI / 7, distance: 12, position: new THREE.Vector3(0, 1.7, -0.2) },
  };
  const ghost = new Ghost(world, camera, flashlight);
  ghost.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  ghost.frustum.setFromProjectionMatrix(ghost.projection);

  const anchor = { position: new THREE.Vector3(0, 0.02, -3), targets: [0.54, 0.77, 0.91] };
  assert.equal(ghost.visibility(anchor, HORROR.apparition.revealCone, true), true);
  flashlight.direction.set(1, 0, 0);
  assert.equal(ghost.visibility(anchor, HORROR.apparition.revealCone, true), false);
  flashlight.direction.set(0, 0, -1);
  world.box(2, 2.4, 0.18, 0, 1.2, -1.5, "#151515", true);
  assert.equal(ghost.visibility(anchor, HORROR.apparition.revealCone, true), false);
});
