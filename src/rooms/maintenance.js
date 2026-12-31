import * as THREE from "three";

export function buildMaintenance(world, materials) {
  const width = 5;
  const length = 4;
  const height = 4;
  const thickness = 0.15;

  const x = -1.5;
  const startZ = 11;
  const centerZ = startZ + length / 2;
  const endZ = startZ + length;

  const doorWidth = 1.1;
  const doorHeight = 2.2;

  const { wallMaterial, floorMaterial, ceilingMaterial } = materials;

  function createSurface(w, h, d, px, py, pz, material) {
    const mesh = world.box(w, h, d, px, py, pz, "#ffffff", true);

    mesh.material.dispose();
    mesh.material = material;

    mesh.castShadow = true;
    mesh.receiveShadow = true;

    return mesh;
  }

  // Floor
  createSurface(
    width,
    thickness,
    length,
    x,
    -thickness / 2,
    centerZ,
    floorMaterial,
  );

  // Ceiling
  createSurface(
    width,
    thickness,
    length,
    x,
    height + thickness / 2,
    centerZ,
    ceilingMaterial,
  );

  // Left wall
  createSurface(
    thickness,
    height,
    length,
    x - width / 2 - thickness / 2,
    height / 2,
    centerZ,
    wallMaterial,
  );

  // Right wall
  createSurface(
    thickness,
    height,
    length,
    x + width / 2 + thickness / 2,
    height / 2,
    centerZ,
    wallMaterial,
  );

  // Back wall
  createSurface(
    width + thickness * 2,
    height,
    thickness,
    x,
    height / 2,
    endZ,
    wallMaterial,
  );

  // Entrance wall with doorway
  const sideWidth = (width - doorWidth) / 2;

  // Left entrance section
  createSurface(
    sideWidth,
    height,
    thickness,
    x - doorWidth / 2 - sideWidth / 2,
    height / 2,
    startZ,
    wallMaterial,
  );

  // Right entrance section
  createSurface(
    sideWidth,
    height,
    thickness,
    x + doorWidth / 2 + sideWidth / 2,
    height / 2,
    startZ,
    wallMaterial,
  );

  // Wall above doorway
  createSurface(
    doorWidth,
    height - doorHeight,
    thickness,
    x,
    doorHeight + (height - doorHeight) / 2,
    startZ,
    wallMaterial,
  );

  // Temporary maintenance room lighting
  const light = new THREE.PointLight(0xffffff, 25, 7, 2);

  light.position.set(x, height - 0.25, centerZ);

  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 0.1;
  light.shadow.camera.far = 7;
  light.shadow.bias = -0.0001;
  light.shadow.normalBias = 0.001;

  world.scene.add(light);
  materials.power.addLight(light, "corridor");
}
