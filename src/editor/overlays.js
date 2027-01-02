import * as THREE from "three";
import { APPARITION_ANCHORS, OFFICE_AUDIO_PATHS } from "../data/horrorConfig.js";
import { OFFICE } from "../data/officeLayout.js";
import { visibleInScene } from "../rooms/level.js";

const colors = { bounds: 0x7fffe1, interactions: 0xe9ad60, spawn: 0x7fffa7, door: 0xf4c667,
  audio: 0x78bbff, lights: 0xffe7a1, ghost: 0xc993fa, rooms: 0x9aadca };

function line(points, color) {
  const shape = new THREE.BufferGeometry().setFromPoints(points);
  return new THREE.Line(shape, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.82 }));
}

function marker(position, color, radius = 0.11) {
  const helper = new THREE.Mesh(new THREE.OctahedronGeometry(radius), new THREE.MeshBasicMaterial({ color, depthTest: false }));
  helper.position.copy(position);
  return helper;
}

function boundsHelper(bounds, color) {
  const helper = new THREE.Box3Helper(bounds, color);
  helper.material.depthTest = false;
  helper.material.transparent = true;
  helper.material.opacity = 0.78;
  return helper;
}

function arrowFor(direction, position, length, color) {
  const arrow = new THREE.ArrowHelper(direction, position, length, color);
  arrow.line.geometry = arrow.line.geometry.clone();
  arrow.cone.geometry = arrow.cone.geometry.clone();
  return arrow;
}

function disposeGroup(group) {
  const resources = new Set();
  group.traverse((object) => {
    if (object.geometry) resources.add(object.geometry);
    if (object.material) resources.add(object.material);
  });
  for (const resource of resources) resource.dispose();
  group.removeFromParent();
}

export class SceneOverlays {
  constructor(scene) {
    this.root = new THREE.Group();
    this.root.name = "Editor overlays";
    scene.add(this.root);
    this.enabled = { grid: true };
    this.groups = new Map();
    this.pickable = new Map();
  }

  update(scene, selected, settings) {
    this.scene = scene;
    this.selected = selected;
    const previous = this.enabled;
    this.enabled = settings;
    for (const key of ["grid", "axes", "door", "ghost", "rooms"]) {
      if (!!settings[key] !== !!previous[key] || (settings[key] && !this.groups.has(key))) this.rebuild(key);
    }
    for (const key of ["bounds", "interactions", "spawn", "audio", "lights"]) this.rebuild(key);
    scene.level.world.toggleDebug(settings.collision === true);
  }

  updatePose() {
    this.updateBounds?.();
    this.updateLights?.();
    this.updateAnchors?.();
    this.updateSpawn?.();
    this.updateAudio?.();
  }

  pick(ray) {
    const position = new THREE.Vector3();
    let selection;
    let distance = Infinity;
    for (const targets of this.pickable.values()) {
      for (const { id, object, radius } of targets) {
        if (!visibleInScene(object)) continue;
        object.getWorldPosition(position);
        const ahead = position.clone().sub(ray.origin).dot(ray.direction);
        if (ahead < 0 || ahead >= distance || ray.distanceSqToPoint(position) > radius ** 2) continue;
        selection = id;
        distance = ahead;
      }
    }
    return selection;
  }

  rebuild(key) {
    const previous = this.groups.get(key);
    if (previous) {
      disposeGroup(previous);
      this.groups.delete(key);
    }
    const method = `update${key[0].toUpperCase()}${key.slice(1)}`;
    if (method in this) this[method] = null;
    this.pickable.delete(key);
    if (key === "interactions") this.updateAnchors = null;
    if (!this.enabled[key]) return;
    const group = new THREE.Group();
    this.groups.set(key, group);
    this.root.add(group);
    const { level, office, spawn } = this.scene;
    const color = colors[key];
    if (key === "grid") {
      const grid = new THREE.GridHelper(100, 100, 0x6f8d87, 0x4a635e);
      grid.position.y = 0.008;
      grid.material.transparent = true;
      grid.material.opacity = 0.28;
      grid.material.depthWrite = false;
      group.add(grid);
    } else if (key === "axes") {
      const axes = new THREE.AxesHelper(2);
      axes.position.y = 0.02;
      group.add(axes);
    } else if (key === "bounds") {
      const items = this.selected.map(({ object }) => {
        const bounds = new THREE.Box3().setFromObject(object);
        group.add(boundsHelper(bounds, color));
        return { object, bounds };
      });
      this.updateBounds = () => { for (const { object, bounds } of items) bounds.setFromObject(object); };
    } else if (key === "interactions") {
      const entries = [...level.entries.values()].filter((entry) => entry.category === "Clues" ||
        ["office.door", "office.light-switch"].includes(entry.id));
      const items = entries.map(({ object }) => {
        const bounds = new THREE.Box3();
        group.add(boundsHelper(bounds, color));
        return { object, bounds };
      });
      this.updateAnchors = () => {
        for (const { object, bounds } of items) {
          if (visibleInScene(object)) bounds.setFromObject(object).expandByScalar(0.035);
          else bounds.makeEmpty();
        }
      };
    } else if (key === "spawn") {
      const point = new THREE.Vector3();
      const heading = new THREE.Vector3(0, 0, -1);
      const arrow = arrowFor(heading, point, 0.75, color);
      const body = boundsHelper(new THREE.Box3(), color);
      const anchor = marker(point, color, 0.12);
      group.add(arrow, body, anchor);
      this.pickable.set(key, [{ id: "office.spawn", object: anchor, radius: 0.18 }]);
      this.updateSpawn = () => {
        spawn.getWorldPosition(point);
        arrow.position.copy(point);
        anchor.position.copy(point);
        arrow.setDirection(heading.set(0, 0, -1).applyQuaternion(spawn.quaternion));
        body.box.min.set(point.x - 0.25, point.y - 1.65, point.z - 0.25);
        body.box.max.set(point.x + 0.25, point.y + 0.1, point.z + 0.25);
      };
    } else if (key === "door" && office.props.door) {
      const door = office.props.door;
      const pivot = door.hinge.getWorldPosition(new THREE.Vector3());
      const arm = door.collider.getCenter(new THREE.Vector3()).sub(pivot);
      arm.y = 0;
      arm.setLength(door.collider.getSize(new THREE.Vector3()).x);
      const arc = Array.from({ length: 21 }, (_, i) => arm.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0),
        i * door.openAngle / 20).add(pivot).setY(0.037));
      group.add(line([pivot, ...arc, pivot], color), boundsHelper(door.sweep, color));
    } else if (key === "audio") {
      const markers = new Map(Object.entries(level.audioPositions()).map(([name, position]) => {
        const icon = marker(new THREE.Vector3(...position), color, 0.083);
        icon.name = name;
        group.add(icon);
        return [name, icon];
      }));
      for (const path of OFFICE_AUDIO_PATHS) group.add(line(path.map((point) => new THREE.Vector3(...office.mapPoint(...point))), color));
      this.updateAudio = () => {
        for (const [name, position] of Object.entries(level.audioPositions())) markers.get(name)?.position.fromArray(position);
      };
    } else if (key === "lights") {
      const helpers = [];
      const targets = [];
      this.pickable.set(key, targets);
      for (const { id, object: light } of level.entries.values()) {
        if (!light.isLight) continue;
        const helper = light.isPointLight ? new THREE.PointLightHelper(light, 0.16, color)
          : light.isSpotLight ? new THREE.SpotLightHelper(light, color)
          : light.isDirectionalLight ? new THREE.DirectionalLightHelper(light, 0.4, color)
          : marker(light.getWorldPosition(new THREE.Vector3()), color);
        group.add(helper);
        helpers.push({ helper, light });
        targets.push({ id, object: light, radius: 0.18 });
      }
      this.updateLights = () => {
        for (const { helper, light } of helpers) {
          helper.visible = visibleInScene(light);
          helper.update?.();
        }
      };
    } else if (key === "ghost") {
      for (const { x, z, yaw } of APPARITION_ANCHORS) {
        const position = new THREE.Vector3(x * office.dimensions.width / OFFICE.width, 0.05, z * office.dimensions.depth / OFFICE.depth);
        const facing = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
        group.add(marker(position, color), arrowFor(facing, position, 0.56, color));
        group.add(line([position, position.clone().setY(office.dimensions.height * 0.94)], color));
      }
      for (const box of office.apparitionObstacles) group.add(boundsHelper(box, 0xa169cb));
    } else if (key === "rooms") {
      for (const room of Object.values(level.rooms)) {
        const { x, z, width, depth, height } = room;
        const helper = boundsHelper(new THREE.Box3(
          new THREE.Vector3(x - width / 2, 0, z), new THREE.Vector3(x + width / 2, height, z + depth)), color);
        helper.name = room.name;
        group.add(helper);
      }
    }
    this.updatePose();
  }

  dispose() {
    disposeGroup(this.root);
    this.groups.clear();
  }
}

export function renderStats(renderer, scene, milliseconds) {
  let meshes = 0;
  let lights = 0;
  const images = new Map();
  scene.traverseVisible((object) => {
    if (object.isLight && object.intensity > 0) lights++;
    if (!object.isMesh) return;
    meshes++;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      for (const value of Object.values(material)) {
        if (!value?.isTexture || !value.image?.width) continue;
        const { width, height } = value.image;
        const bytes = value.isCompressedTexture ? value.mipmaps.reduce((total, mip) => total + mip.data.byteLength, 0)
          : width * height * 4 * (value.generateMipmaps ? 4 / 3 : 1);
        images.set(value.source, Math.max(images.get(value.source) ?? 0, bytes));
      }
    }
  });
  const mib = [...images.values()].reduce((sum, bytes) => sum + bytes, 0) / 1048576;
  const { render, memory } = renderer.info;
  return `${Math.round(1000 / milliseconds)} FPS · ${milliseconds.toFixed(1)} ms · ${render.calls} draws · ${render.triangles.toLocaleString()} tri · ${meshes} mesh · ${memory.geometries} geo · ${memory.textures} tex (~${mib.toFixed(0)} MiB) · ${lights} lights`;
}
