import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import * as THREE from "three";
import { World } from "../src/core/world.js";
import { DOOR_TIMING, DoorPhase, OFFICE, crossedOfficeDoorway } from "../src/data/officeLayout.js";
import { Door } from "../src/objects/door.js";
import { ChapterTransition } from "../src/systems/chapter.js";
import { ObjectiveManager } from "../src/systems/objectiveManager.js";
import { OfficePower } from "../src/systems/officePower.js";
import { migrateSave } from "../src/systems/saveManager.js";

before(() => {
  globalThis.document = {
    body: { appendChild() {} },
    createElement: () => ({
      classList: { add() {}, remove() {}, toggle() {} },
      setAttribute() {},
      querySelector: () => ({ textContent: "" }),
    }),
  };
});
after(() => { delete globalThis.document; });

const doorX = OFFICE.doorway.x;
const doorZ = OFFICE.doorway.z;

function fixture(saved = migrateSave(null)) {
  const saveManager = {
    data: saved,
    get: (key) => saved[key],
    update: (changes) => Object.assign(saved, changes),
  };
  const world = new World();
  const sounds = [];
  const messages = [];
  const audio = { play: (name) => sounds.push(name), setGroupPaused() {} };
  const model = new THREE.Group();
  model.position.set(doorX, 1, doorZ);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.99, 2, 0.16));
  panel.name = "01_01_0";
  const frame = new THREE.Group();
  frame.name = "02_02_0";
  model.add(panel, frame);
  world.scene.add(model);
  const door = new Door(world, model);
  const power = new OfficePower(world, audio);
  const office = { power, props: { door } };
  const player = {
    camera: new THREE.PerspectiveCamera(),
    height: 1.7,
    getBounds() {
      const { x, z } = this.camera.position;
      return new THREE.Box3(new THREE.Vector3(x - 0.25, 0, z - 0.25), new THREE.Vector3(x + 0.25, 1.8, z + 0.25));
    },
  };
  player.camera.position.fromArray(saved.player?.position ?? [doorX, 1.7, doorZ - 1]);
  const state = { active: true };
  const horror = {
    time: 0,
    done: false,
    exited: false,
    get canDepart() { return this.time >= 300 && this.done; },
    exit() { this.exited = true; },
  };
  const objectives = new ObjectiveManager(saveManager);
  const chapter = new ChapterTransition({
    state, objectives, player, office, horror, audio, saveManager,
    notify: (message) => messages.push(message),
  });
  chapter.prepare();
  return { chapter, saved, door, player, objectives, horror, power, state, sounds, messages };
}

function finishHorror({ horror, power }, time = 300) {
  horror.time = time;
  horror.done = true;
  power.setFinalBlackout(true);
}

function open(fixture) {
  fixture.chapter.collectKey();
  finishHorror(fixture);
  fixture.chapter.update(0);
  assert.equal(fixture.saved.doorProgress.phase, DoorPhase.RELEASE_PENDING);
  fixture.chapter.update(1.81);
  assert.equal(fixture.saved.doorProgress.phase, DoorPhase.AUTO_OPENING);
  fixture.chapter.update(1.3);
  assert.ok(fixture.door.fraction > 0 && fixture.door.fraction < 1);
  fixture.chapter.update(DOOR_TIMING.opening - 1.3 + 0.01);
  assert.equal(fixture.saved.doorProgress.phase, DoorPhase.OPEN);
}

function cross({ chapter, player }, z = doorZ + 0.12) {
  const before = player.camera.position.clone();
  player.camera.position.z = z;
  chapter.update(0.016, before);
}

test("an early key turns the lock but preserves a closed collider and the stuck state on reload", () => {
  const first = fixture();
  const { chapter, door, horror, objectives, messages } = first;
  chapter.interact();
  horror.time = 45;
  chapter.collectKey();
  chapter.interact();
  chapter.interact();
  assert.deepEqual(messages, [
    "It's locked. There must be a key somewhere.",
    "The lock turned... Why is the door still stuck?",
    "It should open. I have the key.",
  ]);
  assert.equal(objectives.current.description, "Find a way out.");
  chapter.update(20);
  assert.ok(door.closed && door.collider.containsPoint(new THREE.Vector3(doorX, 1, doorZ)));
  const loaded = fixture(migrateSave(JSON.parse(JSON.stringify(first.saved))));
  assert.equal(loaded.saved.doorProgress.phase, DoorPhase.KEY_ACCEPTED_BUT_STUCK);
  assert.ok(loaded.objectives.has("officeKeyCollected") && loaded.objectives.has("doorAttempted") && loaded.door.closed);
});

test("a key found just before the finale releases only after all conditions, and release pauses", () => {
  const setup = fixture();
  const { chapter, saved, horror, power, state, sounds } = setup;
  horror.time = 278;
  chapter.collectKey();
  chapter.update(0.05);
  assert.equal(saved.doorProgress.phase, DoorPhase.KEY_ACCEPTED_BUT_STUCK);
  finishHorror(setup, 296);
  chapter.update(0.05);
  assert.equal(saved.doorProgress.phase, DoorPhase.KEY_ACCEPTED_BUT_STUCK);
  horror.time = 300;
  power.setFinalBlackout(false);
  chapter.update(0.05);
  assert.equal(saved.doorProgress.phase, DoorPhase.KEY_ACCEPTED_BUT_STUCK);
  power.setFinalBlackout(true);
  chapter.update(0.05);
  assert.equal(saved.doorProgress.phase, DoorPhase.RELEASE_PENDING);
  state.active = false;
  chapter.update(5);
  assert.equal(saved.doorProgress.elapsed, 0);
  state.active = true;
  chapter.update(2);
  assert.deepEqual(sounds, ["door"]);
  assert.equal(saved.doorProgress.phase, DoorPhase.AUTO_OPENING);
});

test("after horror, the office stays dark and closed until a late key, then opens automatically", () => {
  const setup = fixture();
  finishHorror(setup, 325);
  setup.chapter.update(8);
  assert.ok(setup.power.finalBlackout && setup.door.closed);
  open(setup);
  assert.deepEqual(setup.sounds, ["door"]);
  assert.equal(setup.objectives.current.description, "Proceed into the corridor.");
  setup.chapter.interact();
  assert.equal(setup.door.fraction, 1);
});

test("only a crossing through the actual aperture commits the exit, and the slam waits for clearance", () => {
  const setup = fixture();
  const { chapter, saved, horror, door, player } = setup;
  open(setup);
  assert.equal(crossedOfficeDoorway({ x: doorX + 1, z: doorZ - 0.1 }, { x: doorX, z: doorZ + 0.1 }), true);
  assert.equal(crossedOfficeDoorway({ x: doorX + 2, z: doorZ - 0.1 }, { x: doorX + 1, z: doorZ + 0.1 }), false);
  chapter.update(3, player.camera.position.clone());
  assert.equal(saved.doorProgress.phase, DoorPhase.OPEN);
  cross(setup);
  assert.equal(saved.doorProgress.phase, DoorPhase.EXIT_COMMITTED);
  assert.ok(horror.exited && !saved.actOneCompleted);
  chapter.update(5);
  assert.equal(saved.doorProgress.phase, DoorPhase.EXIT_COMMITTED);
  assert.equal(door.fraction, 1);

  player.camera.position.z = doorZ + 1.3;
  chapter.update(0.016);
  assert.equal(saved.doorProgress.phase, DoorPhase.SLAMMING_SHUT);
  player.camera.position.z = doorZ + 0.15;
  chapter.update(DOOR_TIMING.slam);
  assert.equal(saved.doorProgress.phase, DoorPhase.EXIT_COMMITTED);
  assert.equal(door.fraction, 1);

  player.camera.position.z = doorZ + 1.5;
  chapter.update(0.016);
  chapter.update(DOOR_TIMING.slam);
  chapter.interact();
  assert.equal(saved.doorProgress.phase, DoorPhase.SEALED);
  assert.equal(saved.chapter, 2);
  assert.equal(saved.actOneCompleted, true);
  assert.equal(setup.sounds.at(-1), "doorSlam");
  assert.equal(setup.messages.at(-1), "It won't open.");
  assert.ok(door.collider.containsPoint(new THREE.Vector3(doorX, 1, doorZ)));
});

test("a sealed save reloads closed and no key interaction can reopen it", () => {
  const saved = migrateSave({
    version: 3, chapter: 2, actOneCompleted: true,
    facts: { officeKeyCollected: true, safeUnlocked: true, corridorEntered: true, doorSealed: true },
    doorProgress: { phase: DoorPhase.SEALED },
    player: { position: [doorX, 1.7, doorZ + 1.4], quaternion: [0, 0, 0, 1] },
  });
  const setup = fixture(saved);
  finishHorror(setup, 315);
  setup.chapter.interact();
  setup.chapter.update(20);
  assert.ok(saved.horror.finalBlackout && setup.door.closed);
  assert.equal(saved.doorProgress.phase, DoorPhase.SEALED);
  assert.equal(setup.player.camera.position.z, doorZ + 1.4);
  assert.equal(setup.messages.at(-1), "It won't open.");
});
