import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { HUNT } from "../src/data/horrorConfig.js";
import { DoorPhase } from "../src/data/officeLayout.js";
import { World } from "../src/core/world.js";
import { Ghost } from "../src/objects/ghost.js";
import { OfficeHunt } from "../src/systems/officeHunt.js";
import { OfficePower } from "../src/systems/officePower.js";
import { migrateSave } from "../src/systems/saveManager.js";

function huntFixture({ placed = false, distance = 1.6, blackoutLead = 15 } = {}) {
  const hits = [];
  const player = { camera: { position: new THREE.Vector3(0, 1.7, 0) } };
  const point = new THREE.Vector3(0, 0.03, -distance);
  const ghost = {
    anchor: { position: point },
    findHuntingPosition: () => placed,
    showHunting: () => hits.push("revealed"),
    growlPosition: () => point,
    updateHunting: () => true,
    hide: () => hits.push("hidden"),
  };
  const audio = {
    stop: (name) => hits.push(`stop ${name}`),
    play: (name) => { hits.push(name); return 0.85; },
    move: (name, x, y, z) => hits.push([name, x, y, z]),
    isPlaying: () => false,
    stopGroup: () => {},
  };
  const events = { startHuntCue: () => null };
  const hunt = new OfficeHunt(player, ghost, events, audio, () => hits.push("commit"));
  return { hunt, hits, progress: hunt.start(blackoutLead) };
}

test("the survival deadline accounts for final silence and leaves room for all four opportunities", () => {
  for (let run = 0; run < 30; run += 1) {
    const { hunt, progress } = huntFixture();
    assert.ok(progress.deadline >= 65 && progress.deadline <= 75);
    let last = 0;
    for (const at of progress.schedule.apparitions) {
      assert.ok(at - last >= HUNT.interval[0] - 1e-10 && at - last <= HUNT.interval[1] + 1e-10);
      last = at;
    }
    assert.ok(last + HUNT.opportunity < progress.deadline);
    for (const at of progress.schedule.apparitions) assert.equal(hunt.update(at + HUNT.opportunity + 0.01 - progress.elapsed), false);
    assert.deepEqual(progress.opportunities, ["missed", "missed", "missed", "missed"]);
    assert.equal(hunt.update(progress.deadline - progress.elapsed + 0.01), true);
  }
});

test("a visible nearby apparition resolves on reveal, places one growl, and cleans up on exit", () => {
  const { hunt, hits, progress } = huntFixture({ placed: true });
  hunt.testAppearance(3);
  hunt.update(0.016);
  assert.deepEqual(progress.opportunities, ["missed", "missed", "missed", "seen"]);
  assert.ok(hits.indexOf("revealed") < hits.indexOf("lowGrowl"));
  assert.deepEqual(hits.find(Array.isArray), ["lowGrowl", 0, 0.03, -1.6]);
  hunt.update(0.016);
  assert.equal(hits.filter((hit) => hit === "lowGrowl").length, 1);
  hunt.stop();
  assert.ok(hits.includes("stop lowGrowl") && hits.includes("hidden"));

  const distant = huntFixture({ placed: true, distance: 5.5 });
  distant.hunt.testAppearance(0);
  distant.hunt.update(0.016);
  assert.equal(distant.progress.opportunities[0], "seen");
  assert.ok(!distant.hits.includes("lowGrowl") && !hits.includes("loudGrowl"));
});

test("an inspection spends apparition opportunities without suppressing invisible audio", () => {
  const { hunt, hits, progress } = huntFixture({ placed: true });
  hunt.events.startHuntCue = (id) => ({
    update: () => false,
    cleanup: () => hits.push(`stop ${id}`),
  });
  const first = progress.schedule.apparitions[0];
  for (const cue of Object.keys(progress.schedule.cues)) progress.schedule.cues[cue] = Infinity;
  progress.schedule.cues.ghostWalking = first;
  hunt.update(first, false);
  assert.equal(hunt.armed, true);
  assert.equal(hunt.cue.id, "ghostWalking");
  assert.ok(!hits.includes("revealed"));
  hunt.update(HUNT.opportunity + 0.01, false);
  assert.deepEqual(progress.opportunities, ["missed"]);
  assert.equal(hunt.cue.id, "ghostWalking");

  const second = progress.schedule.apparitions[1];
  hunt.update(second - progress.elapsed + 0.01, true);
  assert.deepEqual(progress.opportunities, ["missed", "seen"]);
  assert.ok(hits.includes("revealed"));
});

test("a save retains the hunt schedule and outcomes; near-deadline recovery only tops up once", () => {
  const { hunt, progress, hits } = huntFixture();
  hunt.update(23);
  progress.elapsed = progress.deadline - 0.5;
  const saved = migrateSave(JSON.parse(JSON.stringify({
    version: 4,
    horror: { activeTime: 300 + progress.elapsed, finalBlackout: true, mandatoryComplete: true, hunt: progress },
  })));
  const resumed = saved.horror.hunt;
  assert.deepEqual(resumed, progress);
  assert.notEqual(resumed.schedule.cues, progress.schedule.cues);
  hunt.attach(resumed, true);
  assert.equal(resumed.deadline, resumed.elapsed + HUNT.recovery);
  assert.equal(resumed.recoveryGranted, true);
  assert.equal(hits.at(-1), "commit");
  resumed.elapsed = resumed.deadline - 0.05;
  const deadline = resumed.deadline;
  hunt.attach(resumed, true);
  assert.equal(resumed.deadline, deadline);
  assert.equal(hunt.update(0.051), true);
});

test("version 3 dark saves keep their timeline and version 4 death cannot supersede a committed exit", () => {
  const horror = { finalBlackout: true, mandatoryComplete: true, activeTime: 339 };
  const old = migrateSave({ version: 3, horror, doorProgress: { phase: DoorPhase.OPEN } });
  assert.equal(old.horror.activeTime, 339);
  assert.equal(old.horror.hunt, null);
  assert.equal(old.doorProgress.phase, DoorPhase.OPEN);
  const { progress } = huntFixture();
  progress.dead = true;
  assert.equal(migrateSave({ version: 4, horror: { ...horror, hunt: progress } }).horror.hunt.dead, true);
  const escaped = migrateSave({
    version: 4, horror: { ...horror, hunt: progress }, doorProgress: { phase: DoorPhase.EXIT_COMMITTED },
  });
  assert.equal(escaped.horror.hunt.dead, false);
  assert.ok(escaped.facts.corridorEntered && !escaped.actOneCompleted);
});

test("hunting placements use the beam axis, reserve body clearance, and reject a nearby wall", () => {
  const world = new World();
  const camera = new THREE.PerspectiveCamera(75, 1.6, 0.05, 100);
  camera.position.set(-4.8, 1.7, 0);
  camera.lookAt(1, 1.7, 0);
  const player = {
    getBounds: () => new THREE.Box3(new THREE.Vector3(-5.05, 0.05, -0.25), new THREE.Vector3(-4.55, 1.8, 0.25)),
  };
  const flashlight = {
    enabled: true,
    direction: new THREE.Vector3(1, 0, -0.2).normalize(),
    light: { intensity: 100, angle: Math.PI / 7, distance: 12, position: new THREE.Vector3(-4.6, 1.69, -0.05) },
  };
  const ghost = new Ghost(world, camera, flashlight);
  ghost.model = new THREE.Group();
  ghost.modelBounds.set(new THREE.Vector3(-0.72, 0, -0.34), new THREE.Vector3(0.72, 2.02, 0.34));
  for (const level of HUNT.levels) {
    assert.ok(ghost.findHuntingPosition(player, level));
    assert.ok(Math.abs(ghost.candidate.position.x - camera.position.x - level.distance) < 0.17);
    assert.ok(ghost.candidate.position.z < -0.1 && ghost.candidate.position.y < 0.03);
  }
  world.box(0.14, 3.5, 5.8, -4.12, 1.75, 0, 0x181818, true);
  for (const level of HUNT.levels) assert.equal(ghost.findHuntingPosition(player, level), false);
  flashlight.enabled = false;
  assert.equal(ghost.findHuntingPosition(player, HUNT.levels[3]), false);
});

test("the fatal lighting override restores office circuits without changing the permanent blackout or corridor", () => {
  const world = new World();
  const power = new OfficePower(world);
  const office = new THREE.PointLight(0xffffff, 8);
  const corridor = new THREE.PointLight(0xffffff, 12);
  power.ceilingOn = false;
  power.addLight(office, "ceiling");
  power.addLight(corridor, "corridor");
  power.setFinalBlackout(true);
  power.setFatalOverride(true);
  assert.ok(office.visible && office.intensity === 8);
  assert.ok(!corridor.visible && corridor.intensity === 0);
  assert.ok(power.finalBlackout && !power.ceilingOn && power.supply === 0);
  power.setFatalOverride(false);
  assert.ok(!office.visible && office.intensity === 0);
});
