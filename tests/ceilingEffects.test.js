import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { OFFICE } from "../src/data/officeLayout.js";
import { OfficePower } from "../src/systems/officePower.js";

function fixture() {
  const world = { scene: new THREE.Scene(), shadowsDirty: false };
  const power = new OfficePower(world, {});
  const material = new THREE.MeshStandardMaterial({ emissive: 0xffeddf, emissiveIntensity: 2 });
  const meshes = [];
  const lights = [];
  for (const x of [0, -4, 4]) {
    const model = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.68, 0.24), material);
    model.position.set(x, 3.19, 0);
    const source = new THREE.PointLight(0xfff5e8, 7, 10, 2);
    source.position.set(x, 2.75, 0);
    world.scene.add(model, source);
    power.addLight(source, "ceiling");
    power.addHangingFixture(model, source);
    meshes.push(model);
    lights.push(source);
  }
  return { world, power, material, meshes, lights };
}

test("three damped fixtures keep their ceiling connections and move the original lights within a bounded tilt", () => {
  const { world, power, meshes, lights, material } = fixture();
  const { hangingLights } = power;
  const position = new THREE.Vector3();
  const first = hangingLights[0];
  const mesh = meshes[0];
  const attachment = first.pivot.getWorldPosition(new THREE.Vector3());
  const fixedPoint = attachment.clone().add(new THREE.Vector3(0.37, 0, 0));
  const shader = { uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>" };
  mesh.material.onBeforeCompile(shader);
  const { lampToMount, mountToLamp, undoLampSwing } = shader.uniforms;
  const localPoint = mesh.worldToLocal(fixedPoint.clone()).applyMatrix4(lampToMount.value);
  assert.notEqual(mesh.material, material);
  assert.equal(material.emissiveIntensity, 2);
  const originalPositions = lights.map((source) => source.getWorldPosition(new THREE.Vector3()));
  const amplitudes = [0, 0, 0];
  const poses = new Set();
  const stepped = [];
  power.disturbCeiling();
  for (let frame = 0; frame < 160; frame += 1) {
    if (frame > 0 && frame % 7 === 0) power.disturbCeiling();
    power.updateEffects(0.025);
    hangingLights.forEach(({ tilt }, index) => {
      amplitudes[index] = Math.max(amplitudes[index], THREE.MathUtils.radToDeg(tilt.length()));
    });
    stepped.push(first.tilt.length());
  }
  for (const suspension of hangingLights) poses.add(suspension.tilt.toArray().join(","));
  assert.equal(poses.size, 3);
  assert.ok(stepped.some((angle) => angle > 0.005));
  assert.ok(amplitudes.every((peak) => peak > 0.2 && peak <= 2.4 + 1e-7), amplitudes);
  assert.ok(lights.every((source, i) => source.getWorldPosition(position).distanceTo(originalPositions[i]) > 1e-4));
  assert.deepEqual(first.pivot.getWorldPosition(position), attachment);
  const correctedPoint = localPoint.clone().applyMatrix3(undoLampSwing.value).applyMatrix4(mountToLamp.value);
  assert.ok(mesh.localToWorld(correctedPoint).distanceTo(fixedPoint) < 1e-8);
  assert.ok(lights.every((light) => light.intensity === 7 && !light.castShadow));
  assert.equal(world.shadowsDirty, false);

  for (let frame = 0; frame < 400; frame += 1) power.updateEffects(0.025);
  assert.ok(hangingLights.every(({ tilt }) => tilt.lengthSq() === 0));
  assert.ok(lights.every((source, i) => source.getWorldPosition(position).distanceTo(originalPositions[i]) < 1e-8));
});

test("flies share one point buffer, stay below the ceiling, disperse and recover with power", () => {
  const { power, lights } = fixture();
  const { insects } = power;
  const buffer = insects.positions.array;
  const point = new THREE.Vector3();
  assert.equal(insects.points.visible, false);
  for (let frame = 0; frame < 120; frame += 1) power.updateEffects(0.025);
  assert.equal(insects.insects.length, 9);
  assert.equal(insects.points.geometry.drawRange.count, 9);
  assert.ok(insects.points.visible && insects.alphas.array.every((alpha) => alpha === 1));
  const prior = buffer.slice();
  power.updateEffects(0.075);
  for (const [index, { center }] of insects.insects.entries()) {
    point.fromBufferAttribute(insects.positions, index);
    assert.ok(point.y < OFFICE.height && point.distanceTo(center) < 0.5);
    assert.notDeepEqual(point.toArray(), [...prior.slice(index * 3, index * 3 + 3)]);
  }

  power.disturbCeiling();
  power.setSupply(0);
  power.updateEffects(0.4);
  assert.ok(insects.points.visible && insects.alphas.array.every((alpha) => alpha > 0 && alpha < 1));
  assert.ok(lights.every(({ intensity }) => intensity === 0));
  assert.ok(power.hangingLights.some(({ tilt }) => tilt.lengthSq() > 0));
  for (let frame = 0; frame < 130; frame += 1) power.updateEffects(0.025);
  assert.equal(insects.points.visible, false);
  const version = insects.positions.version;
  power.updateEffects(0.1);
  assert.equal(insects.positions.version, version);

  power.setSupply(1);
  power.updateEffects(0.2);
  assert.ok(insects.points.visible && insects.alphas.array.every((alpha) => alpha > 0 && alpha < 1));
  power.setFinalBlackout(true);
  assert.equal(power.disturbCeiling(), false);
  power.setFatalOverride(true);
  power.updateEffects(1);
  assert.equal(insects.points.visible, false);
  assert.ok(lights.every(({ intensity }) => intensity === 7));
  assert.equal(insects.positions.array, buffer);
});
