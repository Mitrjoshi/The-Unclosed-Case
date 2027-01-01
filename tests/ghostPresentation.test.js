import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { World } from "../src/core/world.js";
import { OFFICE } from "../src/data/officeLayout.js";
import { Ghost } from "../src/objects/ghost.js";
import { GhostVisuals } from "../src/objects/ghostVisuals.js";

function fixture() {
  const world = new World();
  const camera = new THREE.PerspectiveCamera(75, 1.6, 0.05, 100);
  const fixtures = [];
  const ghost = new Ghost(world, camera, {}, fixtures);
  ghost.model = new THREE.Group();
  const imported = new THREE.Group();
  const original = new THREE.MeshPhysicalMaterial({ color: 0x886655, map: new THREE.Texture() });
  const slots = Array(6).fill(original);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.16, 0.55), original);
  foot.position.set(0, 0.08, 0.22);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(1.49, ghost.height - 0.14, 1.29), slots);
  upper.position.y = (ghost.height + 0.14) / 2;
  imported.add(upper, foot);
  ghost.model.add(imported);
  world.scene.add(ghost.model);
  ghost.modelBounds.setFromObject(ghost.model);
  ghost.face.set(0.035, ghost.height * 0.85, 0.53);
  ghost.visuals = new GhostVisuals(ghost.model, ghost.modelBounds, ghost.face);
  return { ghost, world, imported, upper, foot, original, slots, fixtures };
}

test("every ordinary reveal uses one unlit black material; only fatal mode uses the originals", () => {
  const { ghost, upper, foot, original, slots } = fixture();
  const { visuals } = ghost;
  const black = foot.material;
  const silhouetteSlots = upper.material;
  assert.ok(black.isMeshBasicMaterial);
  assert.equal(black.color.getHex(), 0);
  assert.equal(black.map, null);
  assert.equal(black.toneMapped, false);
  assert.equal(black.fog, false);
  for (let level = 0; level <= 4; level += 1) {
    for (const isolate of [undefined, "smoke", "embers"]) {
      visuals.show({ level, isolate });
      assert.equal(foot.material, black);
      assert.equal(upper.material, silhouetteSlots);
      assert.ok(silhouetteSlots.every((material) => material === black));
    }
  }
  const rig = new THREE.Group();
  ghost.showFatal(rig);
  assert.equal(foot.material, original);
  assert.equal(upper.material, slots);
  assert.equal(original.color.getHex(), 0x886655);
  assert.ok(original.map);
  assert.equal(visuals.smoke.material.uniforms.clearFace.value, true);
  ghost.hide();
  assert.equal(foot.material, black);
  assert.equal(ghost.model.visible, false);
  let disposed = 0;
  original.addEventListener("dispose", () => { disposed += 1; });
  ghost.dispose();
  assert.equal(disposed, 0);
});

test("the tall ghost stays grounded throughout its motion, and the reserved volume rejects fixtures", () => {
  const { ghost, imported, world, fixtures } = fixture();
  assert.equal(ghost.height, OFFICE.height * 0.94);
  const cameraBounds = new THREE.Box3(new THREE.Vector3(-5, 0, -0.25), new THREE.Vector3(-4.5, 1.8, 0.25));
  const player = { getBounds: () => cameraBounds };
  const anchor = { position: new THREE.Vector3(0, 0.004, 0), yaw: Math.PI / 4 };
  const advance = 0.12;
  assert.equal(ghost.clearPlacement(anchor, player, advance), true);
  const envelope = ghost.placementBounds(anchor, advance).clone().expandByScalar(1e-5);
  ghost.model.position.copy(anchor.position);
  ghost.model.rotation.y = anchor.yaw;
  ghost.visuals.show({ level: 4, duration: 0.9, advance });
  for (let frame = 0; frame < 180; frame += 1) {
    ghost.visuals.update(1 / 60);
    ghost.model.updateMatrixWorld(true);
    const actual = new THREE.Box3().setFromObject(imported, true);
    assert.ok(Math.abs(actual.min.y - anchor.position.y) < 1e-5, actual.min.y);
    assert.ok(actual.max.y < OFFICE.height && envelope.containsBox(actual));
  }
  fixtures.push(new THREE.Box3(new THREE.Vector3(-0.2, 2.82, -0.1), new THREE.Vector3(0.2, 3.05, 0.1)));
  assert.equal(ghost.clearPlacement(anchor, player, advance), false);
  assert.equal(world.colliders.length, 0);
  fixtures.pop();
  world.box(0.5, 0.8, 0.5, 0.83, 0.4, 0, 0xffffff, true);
  assert.equal(ghost.clearPlacement(anchor, player, advance), false);
  anchor.position.x = OFFICE.width / 2 - 0.35;
  assert.equal(ghost.clearPlacement(anchor, player, advance), false);
  ghost.dispose();
});

test("the existing particle buffers cover the tall body and the fatal lunge stays framed at the face", () => {
  const { ghost } = fixture();
  const { visuals } = ghost;
  const smoke = visuals.smokePool.centers;
  const embers = visuals.emberPool.centers;
  visuals.show({ level: 4 });
  const heights = (attribute) => Array.from({ length: attribute.count }, (_, index) => attribute.getY(index));
  assert.equal(smoke.count, 24);
  assert.equal(embers.count, 60);
  assert.ok(Math.min(...heights(smoke)) < ghost.height * 0.3 && Math.max(...heights(smoke)) > ghost.height * 0.72);
  assert.ok(Math.min(...heights(embers)) < ghost.height * 0.06 && Math.max(...heights(embers)) > ghost.height * 0.92);
  const rig = new THREE.Group();
  rig.position.set(2, 1.7, -1);
  rig.rotation.set(0.35, -0.8, 0.05);
  const faceInRig = () => rig.worldToLocal(visuals.body.localToWorld(ghost.face.clone()));
  ghost.showFatal(rig);
  const start = faceInRig();
  ghost.updateFatal(0.3, 0.3);
  const lunged = faceInRig();
  assert.ok(Math.abs(start.x) < 1e-6 && start.y > 0 && start.y < 0.08);
  assert.ok(Math.abs(lunged.x) < 0.02 && Math.abs(lunged.y - start.y) < 1e-6);
  assert.ok(lunged.z - start.z > 0.17);
  assert.equal(visuals.smokePool.centers, smoke);
  assert.equal(visuals.emberPool.centers, embers);
  ghost.dispose();
});
