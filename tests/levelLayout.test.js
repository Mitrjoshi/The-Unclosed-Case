import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { World } from "../src/core/world.js";
import { describeRooms, EMPTY_LEVEL, validateLevel } from "../src/data/levelSchema.js";
import { crossedOfficeDoorway } from "../src/data/officeLayout.js";
import { DOOR_MESHES, Door } from "../src/objects/door.js";
import { buildMaintenance } from "../src/rooms/maintenance.js";
import { captureModelBounds, fitReplacement, mountDoorReplacement, replacementRigIssue } from "../src/rooms/modelReplacement.js";
import { PropDisturbances } from "../src/systems/propDisturbances.js";
import { SaveManager } from "../src/systems/saveManager.js";

test("layout validation protects the exit and rejects broken model bindings and group cycles", () => {
  const layout = structuredClone(EMPTY_LEVEL);
  layout.rooms.office = { depth: 7.4 };
  layout.objects["office.safe"] = { position: [4.2, 0, 1], name: "Office safe" };
  assert.equal(validateLevel(layout), layout);
  layout.objects["office.door"] = { removed: true };
  assert.throws(() => validateLevel(layout), /cannot be removed/);
  delete layout.objects["office.door"];
  layout.objects["placed-test"] = { kind: "model", room: "office", asset: "assets/models/mug/mug.glb", template: "office.safe" };
  assert.throws(() => validateLevel(layout), /invalid asset or reusable prop/);
  delete layout.objects["placed-test"];
  layout.objects["placed-a"] = { kind: "group", room: "office", parent: "placed-b" };
  layout.objects["placed-b"] = { kind: "group", room: "office", parent: "placed-a" };
  assert.throws(() => validateLevel(layout), /cycle/);
});

test("room changes move the real crossing plane and produce a traversable rear opening", () => {
  const rooms = describeRooms({
    office: { depth: 8 }, corridor: { depth: 10 }, maintenance: { exitWidth: 1.1, thickness: 0.32 },
  });
  const from = { x: rooms.office.doorway.x, z: 3.9 };
  const to = { x: from.x, z: 4.1 };
  assert.equal(crossedOfficeDoorway(from, to, rooms.office.doorway), true);
  assert.equal(rooms.maintenance.z, 14);
  const world = new World();
  const surface = world.own(new THREE.MeshStandardMaterial());
  const level = { world, rooms, add: (_, object) => object };
  buildMaintenance(world, {
    wallMaterial: surface, floorMaterial: surface, ceilingMaterial: surface, power: { addLight() {} },
  }, level, "maintenance");
  const end = rooms.maintenance.z + rooms.maintenance.depth;
  assert.equal(world.isObstructed(new THREE.Vector3(from.x, 1.2, end - 1), new THREE.Vector3(from.x, 1.2, end + 1)), false);
  assert.equal(world.isObstructed(new THREE.Vector3(from.x + 0.75, 1.2, end - 1), new THREE.Vector3(from.x + 0.75, 1.2, end + 1)), true);
  world.dispose();
  assert.equal(world.colliders.length, 0);
  assert.equal(world.resources.size, 0);
});

test("temporary saves never access browser storage, including a playtest restart", (context) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    get: () => { assert.fail("A temporary investigation accessed player storage"); },
  });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else delete globalThis.localStorage;
  });
  let restarts = 0;
  const save = new SaveManager({ memory: true, initial: { version: 4, introCompleted: true }, onReset: () => restarts++ });
  assert.equal(save.get("introCompleted"), true);
  assert.equal(save.set("facts", { officeKeyCollected: true }), true);
  save.reset();
  assert.equal(restarts, 1);
  assert.equal(save.set("chapter", 2), false);
});

test("a saved disturbance retains its offset when the authored prop moves", () => {
  const world = new World();
  const chair = world.box(0.5, 1, 0.5, 1, 0.5, 0, "#fff", true);
  const origin = { position: [0, 0.5, 0], quaternion: [0, 0, 0, 1] };
  const effects = new PropDisturbances(world, {}, {}, { chair }, { chair: origin });
  effects.prepare({ chair: { position: [0, 0.5, 0.18], quaternion: [0, 0, 0, 1] } });
  assert.deepEqual(chair.position.toArray(), [1, 0.5, 0.18]);
  assert.ok(Math.abs(world.colliderByObject.get(chair).max.z - 0.43) < 1e-8);
  world.dispose();
});

test("existing layouts can add a whitelisted replacement without losing opening constraints", () => {
  const layout = structuredClone(EMPTY_LEVEL);
  const asset = "assets/models/imported/window.gltf";
  layout.objects["office.window"] = { replacement: { asset } };
  layout.rooms.office = { doorway: { width: 1.35, height: 2.25 }, window: { width: 1.85 } };
  assert.equal(validateLevel(layout, new Set([asset])), layout);
  const rooms = describeRooms(layout.rooms);
  assert.equal(rooms.office.window.width, 1.85);
  assert.equal(rooms.office.doorway.width, 1.35);
  assert.equal(rooms.corridor.z, rooms.office.doorway.z);
  assert.throws(() => validateLevel(layout, new Set()), /replacement model is missing/);
  layout.objects["office.window"].replacement.keepCollision = false;
  assert.throws(() => validateLevel(layout), /retain its collision/);
  delete layout.objects["office.window"].replacement.keepCollision;
  layout.rooms.office.doorway.width = 2.2;
  assert.throws(() => validateLevel(layout), /doorway must fit/);
});

test("fitting replacement artwork and transforming its original collider are independent", () => {
  const world = new World();
  const root = new THREE.Group();
  const original = world.box(1.5, 2, 0.6, 0.2, 1, 0, "#fff");
  world.scene.add(root);
  root.add(original);
  const collider = world.addCollider(root);
  const originalBounds = captureModelBounds(root);
  const art = world.box(0.8, 0.4, 1.2, 2, 3, -1, "#fff");
  fitReplacement(art, originalBounds(), "bounds");
  const result = new THREE.Box3().setFromObject(art);
  assert.ok(result.min.distanceTo(collider.min) < 1e-6 && result.max.distanceTo(collider.max) < 1e-6);
  original.removeFromParent();
  root.add(art);
  world.setColliderSource(root, originalBounds);
  const previous = collider.clone();
  art.scale.multiplyScalar(2);
  root.position.set(1, 0, -3);
  world.updateCollider(root);
  assert.deepEqual(collider, previous.translate(root.position));
  assert.notDeepEqual(new THREE.Box3().setFromObject(root), collider);
  world.dispose();
});

test("a panel-only replacement follows the actual door hinge without changing its clearance or collider", () => {
  const world = new World();
  const root = new THREE.Group();
  world.scene.add(root);
  const panel = world.box(1, 2, 0.1, 0, 1, 0, "#fff");
  const frame = world.box(1.2, 2.2, 0.15, 0, 1.1, 0, "#fff");
  panel.name = DOOR_MESHES.panel;
  frame.name = DOOR_MESHES.frame;
  root.add(panel, frame);
  const door = new Door(world, root);
  const originalCollider = door.collider.clone();
  const originalSweep = door.sweep.clone();
  const art = world.box(2, 3, 0.4, 0, 1.5, 0, "#fff");
  assert.match(replacementRigIssue("office.door", art), /separate panel/);
  mountDoorReplacement(world, root, door, { model: art, settings: { rig: "visual" } });
  assert.equal(art.parent, door.hinge);
  assert.equal(panel.visible, false);
  assert.equal(frame.visible, true);
  assert.deepEqual(door.collider, originalCollider);
  assert.deepEqual(door.sweep, originalSweep);
  const shut = art.getWorldPosition(new THREE.Vector3());
  door.setFraction(1);
  assert.ok(art.getWorldPosition(new THREE.Vector3()).distanceTo(shut) > 0.5);
  assert.notDeepEqual(door.collider, originalCollider);
  world.dispose();
});
