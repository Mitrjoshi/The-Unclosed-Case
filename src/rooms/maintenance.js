import * as THREE from "three";
import { BASE_ROOMS } from "../data/levelSchema.js";
import { roomSurface } from "./surfaces.js";

// The same room builder is used for maintenance and new room shells.
export function buildMaintenance(world, materials, level, id) {
  const { width, depth, height, thickness, x, z, entryWidth = 1.1, exitWidth = 0 } = level.rooms[id];
  const base = BASE_ROOMS.maintenance;
  const center = z + depth / 2;
  const end = z + depth;
  const doorHeight = 2.2;
  const { wallMaterial, floorMaterial, ceilingMaterial, power } = materials;
  const slab = [width, thickness, depth];
  const slabUV = [base.width, base.thickness, base.depth];
  const side = [thickness, height, depth];
  const sideUV = [base.thickness, base.height, base.depth];
  const surface = (part, size, position, material = wallMaterial, uv) => {
    roomSurface(level, `${id}.${part}`, size, position, material, uv);
  };
  surface("floor", slab, [x, -thickness / 2, center], floorMaterial, slabUV);
  surface("ceiling", slab, [x, height + thickness / 2, center], ceilingMaterial, slabUV);
  surface("wall-left", side, [x - (width + thickness) / 2, height / 2, center], wallMaterial, sideUV);
  surface("wall-right", side, [x + (width + thickness) / 2, height / 2, center], wallMaterial, sideUV);
  if (exitWidth > 0) {
    const rearWidth = width + thickness * 2;
    const sideWidth = (rearWidth - exitWidth) / 2;
    const offset = (exitWidth + sideWidth) / 2;
    surface("wall-exit-left", [sideWidth, height, thickness], [x - offset, height / 2, end]);
    surface("wall-exit-right", [sideWidth, height, thickness], [x + offset, height / 2, end]);
    surface("wall-back", [exitWidth, height - doorHeight, thickness], [x, (doorHeight + height) / 2, end]);
  } else {
    surface("wall-back", [width + thickness * 2, height, thickness], [x, height / 2, end], wallMaterial,
      [base.width + base.thickness * 2, base.height, base.thickness]);
  }

  const sideWidth = (width - entryWidth) / 2;
  const sideOffset = (entryWidth + sideWidth) / 2;
  const entryUV = [(base.width - 1.1) / 2, base.height, base.thickness];
  const upstream = Object.values(level.rooms).find((room) => room.exitWidth && room.x === x && Math.abs(room.z + room.depth - z) < 1e-5);
  // Connected floors meet directly, with the second wall seated inside its room.
  const front = upstream ? z + (upstream.thickness + thickness) / 2 + 0.001 : z;
  surface("wall-entry-left", [sideWidth, height, thickness], [x - sideOffset, height / 2, front], wallMaterial, entryUV);
  surface("wall-entry-right", [sideWidth, height, thickness], [x + sideOffset, height / 2, front], wallMaterial, entryUV);
  if (entryWidth > 0) {
    surface("wall-entry-top", [entryWidth, height - doorHeight, thickness], [x, (doorHeight + height) / 2, front],
      wallMaterial, [1.1, base.height - doorHeight, base.thickness]);
  }

  if (id !== "maintenance") return;
  const light = new THREE.PointLight(0xffffff, 25, 7, 2);
  light.position.set(x, height - 0.25, center);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  light.shadow.camera.near = 0.1;
  light.shadow.camera.far = 7;
  light.shadow.bias = -0.0001;
  light.shadow.normalBias = 0.001;
  world.scene.add(light);
  power.addLight(light, "corridor");
  level.add("maintenance.light", light, { kind: "light" });
}
