import * as THREE from "three";
import { FlickeringLight } from "../systems/flickeringLight.js";
import { loadModel } from "../core/assets.js";
import { OFFICE } from "../data/officeLayout.js";

export function buildCorridor(world, materials, flickeringLights) {
  const width = 2;
  const length = 8;
  const height = 3;
  const thickness = 0.15;

  const { x, z: startZ } = OFFICE.doorway;
  const centerZ = startZ + length / 2;
  const endZ = startZ + length;

  const { wallMaterial, floorMaterial, ceilingMaterial } = materials;

  // ==========================================
  // TEXTURED GEOMETRY HELPER
  // ==========================================

  function createSurface(w, h, d, px, py, pz, material) {
    const mesh = world.box(w, h, d, px, py, pz, "#ffffff", true);

    mesh.material.dispose();
    mesh.material = material;

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    return mesh;
  }

  // ==========================================
  // FLOOR
  // ==========================================

  createSurface(
    width,
    thickness,
    length,
    x,
    -thickness / 2,
    centerZ,
    floorMaterial,
  );

  // ==========================================
  // CEILING
  // ==========================================

  createSurface(
    width,
    thickness,
    length,
    x,
    height + thickness / 2,
    centerZ,
    ceilingMaterial,
  );

  // ==========================================
  // LEFT WALL
  // ==========================================

  createSurface(
    thickness,
    height,
    length,
    x - width / 2 - thickness / 2,
    height / 2,
    centerZ,
    wallMaterial,
  );

  // ==========================================
  // RIGHT WALL
  // ==========================================

  createSurface(
    thickness,
    height,
    length,
    x + width / 2 + thickness / 2,
    height / 2,
    centerZ,
    wallMaterial,
  );

  // ==========================================
  // CORRIDOR LIGHTING
  // ==========================================

  const lightPositions = [5, 9];

  for (const z of lightPositions) {
    const light = new THREE.PointLight(0xffffff, 20, 5, 2);

    light.position.set(x, 2.75, z);

    // Prevent light passing through walls
    light.castShadow = true;

    // Optimized shadow resolution
    light.shadow.mapSize.set(1024, 1024);

    light.shadow.camera.near = 0.1;
    light.shadow.camera.far = 5;

    light.shadow.bias = -0.0001;
    light.shadow.normalBias = 0.001;

    light.shadow.radius = 1;

    world.scene.add(light);
    materials.power.addLight(light, "corridor");

    if (z === 9) {
      flickeringLights.push(new FlickeringLight(light));
    }

    loadModel(world, {
      url: "assets/models/ceiling-light/ceiling-light.glb",
      x: x,
      y: 2.85,
      z: z,
      rotation: Math.PI / 2,
      targetWidth: 1.2,
      solid: false,
    }).then((model) => materials.power.addFixture(model, "corridor")).catch(console.error);
  }
}
