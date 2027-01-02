import * as THREE from "three";
import { BASE_ROOMS, builtinObject } from "../data/levelSchema.js";
import { FlickeringLight } from "../systems/flickeringLight.js";
import { roomSurface } from "./surfaces.js";

export function buildCorridor(world, materials, flickeringLights, level) {
  const { width, depth, height, thickness, x, z } = level.rooms.corridor;
  const base = BASE_ROOMS.corridor;
  const center = z + depth / 2;
  const { wallMaterial, floorMaterial, ceilingMaterial, power } = materials;
  const slab = [width, thickness, depth];
  const slabUV = [base.width, base.thickness, base.depth];
  const side = [thickness, height, depth];
  const sideUV = [base.thickness, base.height, base.depth];
  roomSurface(level, "corridor.floor", slab, [x, -thickness / 2, center], floorMaterial, slabUV);
  roomSurface(level, "corridor.ceiling", slab, [x, height + thickness / 2, center], ceilingMaterial, slabUV);
  roomSurface(level, "corridor.wall-left", side, [x - (width + thickness) / 2, height / 2, center], wallMaterial, sideUV);
  roomSurface(level, "corridor.wall-right", side, [x + (width + thickness) / 2, height / 2, center], wallMaterial, sideUV);

  for (const [suffix, fraction] of [["near", 0.25], ["far", 0.75]]) {
    const distance = z + depth * fraction;
    const light = new THREE.PointLight(0xffffff, 20, 5, 2);
    light.position.set(x, height - 0.25, distance);
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.camera.near = 0.1;
    light.shadow.camera.far = 5;
    light.shadow.bias = -0.0001;
    light.shadow.normalBias = 0.001;
    light.shadow.radius = 1;
    world.scene.add(light);
    power.addLight(light, "corridor");

    if (suffix === "far") flickeringLights.push(new FlickeringLight(light));
    const fixtureId = `corridor.fixture-${suffix}`;
    level.model(fixtureId, {
      url: builtinObject(fixtureId).asset,
      x, y: height - 0.15, z: distance, rotation: Math.PI / 2, targetWidth: 1.2, solid: false,
    }, (fixture) => {
      fixture.attach(light);
      power.addFixture(fixture, "corridor");
      level.add(`corridor.light-${suffix}`, light, { kind: "light" });
    });
  }
}
