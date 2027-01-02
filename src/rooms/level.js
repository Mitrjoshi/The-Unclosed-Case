import * as THREE from "three";
import { assets } from "../core/assetManager.js";
import { disposeModelInstance, loadModel } from "../core/assets.js";
import { builtinObject, describeRooms, EMPTY_LEVEL, LOCKED_VISUALS, REPLACEMENT_DEFAULTS, validateLevel } from "../data/levelSchema.js";
import { OFFICE_AUDIO } from "../data/officeAudio.js";
import { OFFICE } from "../data/officeLayout.js";
import { buildCorridor } from "./corridor.js";
import { buildMaintenance } from "./maintenance.js";
import { buildOffice } from "./office.js";
import { alignPanel, captureModelBounds, fitReplacement, modelRig, mountDoorReplacement, replacementRigIssue } from "./modelReplacement.js";

const radians = (object) => object.rotation.toArray().slice(0, 3);
export const readTransform = (object) => ({
  position: object.position.toArray(), rotation: radians(object), scale: object.scale.toArray(),
});
export const visibleInScene = (object) => {
  for (let ancestor = object; ancestor; ancestor = ancestor.parent) {
    if (!ancestor.visible) return false;
  }
  return true;
};

export async function readLevel() {
  const response = await fetch(`${import.meta.env.BASE_URL}layouts/level.json`, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Layout unavailable (${response.status}).`);
  return validateLevel(await response.json());
}

function materialDefaults(material) {
  return {
    color: material.color && `#${material.color.getHexString()}`,
    roughness: material.roughness,
    metalness: material.metalness,
    emissive: material.emissive && `#${material.emissive.getHexString()}`,
    emissiveIntensity: material.emissiveIntensity,
    normalStrength: material.normalScale?.x,
    repeat: material.map?.repeat.toArray() ?? [1, 1],
    offset: material.map?.offset.toArray() ?? [0, 0],
    rotation: material.map?.rotation ?? 0,
  };
}

const textureFields = ["map", "normalMap", "roughnessMap"];
const presetFolders = { concrete: "wall", floor: "floor", ceiling: "ceiling" };
const presetMaps = { map: "color.jpg", normalMap: "normal.jpg", roughnessMap: "roughness.jpg" };

function texturePath(values, key) {
  if (Object.hasOwn(values, key)) return values[key];
  if (values.preset) return `assets/textures/${presetFolders[values.preset]}/${presetMaps[key]}`;
}

async function overrideMaterial(world, base, values) {
  const textures = await Promise.all(textureFields.filter((key) => key in base).map(async (key) => {
    const path = texturePath(values, key);
    return [key, path ? await assets.loadTexture(path) : path];
  }));
  const material = world.own(base.clone());
  material.onBeforeCompile = base.onBeforeCompile;
  material.customProgramCacheKey = base.customProgramCacheKey;
  const owned = [material];
  for (const key of ["color", "emissive"]) {
    if (values[key] !== undefined) material[key]?.set(values[key]);
  }
  for (const key of ["roughness", "metalness", "emissiveIntensity"]) {
    if (key in material && values[key] !== undefined) material[key] = values[key];
  }
  if (values.normalStrength !== undefined) material.normalScale?.setScalar(values.normalStrength);
  for (const [key, loaded] of textures) {
    const transform = !!(values.repeat || values.offset || values.rotation !== undefined);
    const map = loaded === undefined && transform ? base[key]?.clone() : loaded;
    if (map === undefined) continue;
    if (map) {
      world.own(map);
      owned.push(map);
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      if (key === "map") map.colorSpace = THREE.SRGBColorSpace;
      if (values.repeat) map.repeat.fromArray(values.repeat);
      if (values.offset) map.offset.fromArray(values.offset);
      if (values.rotation !== undefined) map.rotation = values.rotation;
      map.needsUpdate = true;
    }
    material[key] = map;
  }
  material.needsUpdate = true;
  return { material, owned };
}

export function createPrimitive(shape) {
  let geometry;
  switch (shape) {
    case "sphere": geometry = new THREE.SphereGeometry(0.5, 24, 16); break;
    case "cylinder": geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 24); break;
    case "plane": geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); break;
    default: geometry = new THREE.BoxGeometry(1, 1, 1);
  }
  if (shape !== "plane") geometry.translate(0, 0.5, 0);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: "#9ba6a7", roughness: 0.75 }));
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

function createLight(type) {
  switch (type) {
    case "ambient": return new THREE.AmbientLight(0xffffff, 0.25);
    case "directional": return new THREE.DirectionalLight(0xffffff, 1.5);
    case "spot": return new THREE.SpotLight(0xffe4bc, 30, 8, Math.PI / 5, 0.5, 2);
    default: return new THREE.PointLight(0xffe4bc, 18, 6, 2);
  }
}

function lightDefaults(light) {
  const { shadow } = light;
  return {
    color: `#${light.color.getHexString()}`, intensity: light.intensity, distance: light.distance,
    decay: light.decay, angle: light.angle, penumbra: light.penumbra, target: light.target?.position.toArray(),
    shadowSize: shadow?.mapSize.x, shadowBias: shadow?.bias, normalBias: shadow?.normalBias,
    shadowRadius: shadow?.radius, shadowNear: shadow?.camera.near, shadowFar: shadow?.camera.far,
  };
}

const audioOwners = {
  rain: "window", clock: "clock", hum: "fuse-box", fluorescent: "fixture-center", switch: "light-switch",
  door: "door", doorSlam: "door", lockTurn: "door", outsideBreath: "door", handle: "door", bang: "door", knock: "door",
  tapeMechanism: "recorder", tapeStatic: "recorder", buzz: "fixture-center", chair: "chair", drawer: "cabinet-rattle",
  phone: "telephone", powerDown: "fuse-box", powerUp: "fuse-box",
};

class Level {
  constructor(world, layout, strictReplacements) {
    this.world = world;
    this.layout = layout;
    this.strictReplacements = strictReplacements;
    this.entries = new Map();
    this.byObject = new WeakMap();
    this.replacements = new WeakMap();
    this.replacementErrors = new Map();
    this.rooms = describeRooms(layout.rooms);
    this.tasks = [];
    this.syncCallbacks = [];
  }

  track(promise) {
    this.tasks.push(promise);
    // Start handling the rejection now; ready still exposes it to the caller.
    promise.catch(() => {});
    return promise;
  }

  add(id, object, details = {}) {
    object.updateWorldMatrix(true, true);
    const base = builtinObject(id, this.rooms);
    const entry = {
      ...base, ...details, id, object, originalParent: object.parent,
      defaults: { ...readTransform(object), visible: object.visible, collision: this.world.colliderByObject.has(object),
        castShadow: object.castShadow, receiveShadow: object.receiveShadow },
      lastMatrix: object.matrixWorld.clone(),
    };
    if (object.isLight) {
      if (object.target) object.attach(object.target);
      if (object.shadow) this.world.own(object.shadow);
      entry.defaultLight = lightDefaults(object);
    }
    this.entries.set(id, entry);
    this.byObject.set(object, entry);
    object.name = details.name ?? base?.name ?? id;
    return object;
  }

  model(id, options, afterLoad, wrap) {
    return this.track(loadModel(this.world, options).then(async (model) => {
      const replacement = await this.installReplacement(id, model, this.layout.objects[id]?.replacement);
      const root = wrap ? wrap(model) : model;
      if (replacement) this.replacements.set(root, replacement);
      this.add(id, root, { kind: "model", asset: options.url, modelOptions: options, replacement });
      const component = afterLoad?.(root);
      if (id === "office.door" && replacement) replacement.visuals = mountDoorReplacement(this.world, root, component, replacement);
      return root;
    }));
  }

  async installReplacement(id, root, patch) {
    if (!patch) return null;
    const settings = { ...REPLACEMENT_DEFAULTS, ...patch };
    let model;
    let originalBounds;
    let rigWarning;
    try {
      model = await loadModel(this.world, { url: settings.asset, solid: false });
      // Lighting stays with the game's fixtures and power circuits.
      model.traverse((object) => { if (object.isLight) object.visible = false; });
      originalBounds = captureModelBounds(root);
      const reference = originalBounds();
      if (LOCKED_VISUALS.has(id) || root.isMesh && !this.byObject.get(root)?.placed) alignPanel(model, reference);
      rigWarning = replacementRigIssue(id, model);
      if (rigWarning && settings.rig === "compatible") throw new Error(rigWarning);
      if (id !== "office.door") fitReplacement(model, reference, settings.fit);
    } catch (error) {
      if (model) disposeModelInstance(this.world, model);
      const message = `${id}: ${error.message}`;
      if (this.strictReplacements) throw new Error(message, { cause: error });
      this.replacementErrors.set(id, message);
      console.warn(message);
      return null;
    }

    const replacement = { settings, root, model, originalBounds, visuals: [model], rigWarning };
    this.replacements.set(root, replacement);
    if (id === "office.door") return replacement;

    if (root.isMesh) {
      // Keep the procedural mesh as the collision surface.
      if (this.byObject.get(root)?.placed) this.world.release(root.material);
      root.material = this.world.own(new THREE.MeshBasicMaterial({ visible: false }));
      replacement.hiddenSurface = root;
    } else if (modelRig(id) && settings.rig === "visual") {
      root.children[0].visible = false;
    } else {
      disposeModelInstance(this.world, root.children[0]);
      root.animations = model.animations;
    }
    root.add(model);
    this.world.setColliderSource(root, settings.keepCollision ? originalBounds : captureModelBounds(model, root));
    return replacement;
  }

  registerInteraction(interaction, object, label, callback, fixed = false) {
    if (!interaction) return;
    const replacement = this.replacements.get(object);
    if (replacement?.settings.keepAnchors || (replacement && fixed)) {
      const bounds = new THREE.Box3();
      const update = () => {
        if (replacement.settings.keepAnchors) {
          replacement.originalBounds(replacement.root.matrixWorld, bounds);
        } else this.visualBounds(replacement, bounds);
      };
      update();
      interaction.registerHitbox(bounds, label, callback, object);
      this.syncCallbacks.push(update);
    } else if (fixed) interaction.registerHitbox(this.world.colliderByObject.get(object), label, callback, object);
    else interaction.register(object, label, callback);
  }

  visualBounds(replacement, bounds) {
    bounds.makeEmpty();
    for (const visual of replacement.visuals) bounds.expandByObject(visual);
    return bounds;
  }

  horrorBounds(object, bounds) {
    const replacement = this.replacements.get(object);
    if (!replacement) return bounds.setFromObject(object);
    if (!replacement.settings.keepLinks) return this.visualBounds(replacement, bounds);
    replacement.root.updateWorldMatrix(true, false);
    return replacement.originalBounds(replacement.root.matrixWorld, bounds);
  }

  rootOf(object) {
    for (let ancestor = object; ancestor; ancestor = ancestor.parent) {
      const entry = this.byObject.get(ancestor);
      if (entry) return entry;
    }
    return null;
  }

  watchVisibility(object, update) {
    this.syncCallbacks.push(() => update(visibleInScene(object)));
  }

  watchBounds(object, bounds) {
    this.watchVisibility(object, (visible) => {
      if (visible) this.horrorBounds(object, bounds);
      else bounds.makeEmpty();
    });
  }

  captureMeshes(entry) {
    const slots = new Map();
    entry.meshes = [];
    entry.slots = [];
    entry.object.traverse((object) => {
      if (!object.isMesh || this.rootOf(object) !== entry) return;
      if (entry.replacement) {
        if (object === entry.replacement.hiddenSurface) return;
        for (let part = object; part !== entry.object; part = part.parent) if (!part.visible) return;
      }
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      const indices = materials.map((material) => {
        if (!slots.has(material)) {
          slots.set(material, slots.size);
          entry.slots.push({ material, name: material.name || `Material ${slots.size}`, values: materialDefaults(material) });
        }
        return slots.get(material);
      });
      entry.meshes.push({ object, original: object.material, indices, cast: object.castShadow, receive: object.receiveShadow });
    });
  }

  async addPlaced(id, data) {
    const { kind, asset, template } = data;
    let object;
    let modelOptions;
    if (kind === "model") {
      const original = this.entries.get(template)?.modelOptions;
      if (template && original?.url !== asset) throw new Error(`${id}: reusable prop must use its original asset.`);
      modelOptions = { ...(original ? { ...original } : { targetSize: 1 }), url: asset, x: 0, y: 0, z: 0, solid: false };
      object = await loadModel(this.world, modelOptions);
      // Reusable models keep their imported normalization; root orientation is authored.
      object.rotation.set(0, 0, 0);
    } else {
      object = kind === "primitive" ? createPrimitive(asset) : kind === "light" ? createLight(asset) : new THREE.Group();
      this.world.scene.add(object);
      object.target?.position.set(0, -1, 0);
      if (kind === "primitive") {
        this.world.own(object.geometry);
        this.world.own(object.material);
      }
      if (kind === "light") this.power.addLight(object, data.room === "office" ? "equipment" : "corridor");
    }
    this.add(id, object, { kind, asset, template, modelOptions, placed: true });
    if (data.replacement) this.entries.get(id).replacement = await this.installReplacement(id, object, data.replacement);
  }

  removePlaced(entry) {
    const { object, id } = entry;
    this.releaseMaterials(entry);
    this.world.removeCollider(object);
    this.world.release(object.geometry);
    this.world.release(object.material);
    this.world.release(object.shadow);
    if (entry.kind === "light") this.power.removeLight(object);
    disposeModelInstance(this.world, object);
    this.entries.delete(id);
    this.byObject.delete(object);
  }

  releaseMaterials(entry) {
    for (const change of entry.localMaterials ?? []) {
      this.releaseMaterial(change);
    }
    entry.localMaterials = [];
  }

  releaseMaterial(change) {
    if (!change) return;
    if (change.emitter) this.power.removeEmitter(change.emitter);
    for (const resource of change.owned) this.world.release(resource);
  }

  async applyMaterials(entry, overrides) {
    const signature = JSON.stringify(overrides ?? {});
    if (entry.materialSignature === signature) return;
    const results = await Promise.allSettled(entry.slots.map(async ({ material }, index) => {
      const values = { ...overrides?.all, ...overrides?.[index] };
      if (!Object.keys(values).length) return null;
      const result = await overrideMaterial(this.world, material, values);
      const original = this.power.emitters.find((emitter) => emitter.material === material);
      if (result.material.emissive && (original || result.material.emissiveMap || result.material.emissive.getHex())) {
        result.emitter = this.power.addEmitter(result.material, original?.circuit ?? (entry.room === "office" ? "equipment" : "corridor"),
          values.emissiveIntensity ?? original?.original ?? result.material.emissiveIntensity);
      }
      return result;
    }));
    const changes = results.map(({ value }) => value);
    const failure = results.find(({ status }) => status === "rejected");
    if (failure) {
      for (const change of changes) this.releaseMaterial(change);
      throw failure.reason;
    }
    this.releaseMaterials(entry);
    entry.localMaterials = changes.filter(Boolean);
    for (const { object, original, indices } of entry.meshes) {
      const materials = indices.map((index) => changes[index]?.material ?? entry.slots[index].material);
      object.material = Array.isArray(original) ? materials : materials[0];
    }
    entry.materialSignature = signature;
  }

  applyLight(entry, patch) {
    const light = entry.object;
    const values = { ...entry.defaultLight, ...patch };
    light.color.set(values.color);
    for (const key of ["distance", "decay", "angle", "penumbra"]) {
      if (key in light) light[key] = values[key];
    }
    light.target?.position.fromArray(values.target);
    const circuit = entry.placed ? entry.room === "office" ? "equipment" : "corridor" : undefined;
    this.power.configureLight(light, values.intensity, !entry.removed && entry.visible, circuit);
    if (!light.shadow) return;
    const { shadow } = light;
    if (shadow.mapSize.x !== values.shadowSize) {
      shadow.dispose();
      shadow.map = shadow.mapPass = null;
      shadow.mapSize.setScalar(values.shadowSize);
    }
    shadow.bias = values.shadowBias;
    shadow.normalBias = values.normalBias;
    shadow.radius = values.shadowRadius;
    const camera = shadow.camera;
    const far = Math.max(values.shadowFar, values.shadowNear + 0.01);
    if (patch?.shadowFar !== undefined && (light.isPointLight || light.isSpotLight) && !entry.shadowRange) {
      // Three's WebGL shadow pass assigns light.distance to the shadow camera.
      // Keep an explicit authored far plane independent of the lighting range.
      const range = entry.shadowRange = { rendererFar: camera.far };
      Object.defineProperty(camera, "far", {
        get: () => range.authored ?? range.rendererFar,
        set: (value) => { range.rendererFar = value; },
        configurable: true,
      });
    }
    if (entry.shadowRange) entry.shadowRange.authored = patch?.shadowFar === undefined ? undefined : far;
    camera.near = values.shadowNear;
    camera.far = far;
    shadow.camera.updateProjectionMatrix();
  }

  async apply(layout) {
    validateLevel(layout);
    // Load before changing the hierarchy so a failed fetch can be retried.
    const loaded = await Promise.allSettled(Object.entries(layout.objects).map(([id, patch]) => {
      const entry = this.entries.get(id);
      // A room can retain overrides for sections hidden by a closed opening.
      if (!entry && builtinObject(id, layout.rooms)) return;
      if (!entry || (entry.placed && (entry.kind !== patch.kind || entry.asset !== patch.asset || entry.template !== patch.template))) {
        if (entry) this.removePlaced(entry);
        return this.addPlaced(id, patch);
      }
    }));
    const failure = loaded.find(({ status }) => status === "rejected");
    if (failure) throw failure.reason;

    for (const entry of this.entries.values()) {
      if (!entry.placed || layout.objects[entry.id]) continue;
      // Survivors are reparented using their saved local transforms below.
      for (const child of [...entry.object.children]) {
        if (this.byObject.has(child)) this.world.scene.add(child);
      }
      this.removePlaced(entry);
    }

    for (const entry of this.entries.values()) {
      const base = builtinObject(entry.id, this.rooms);
      const patch = layout.objects[entry.id] ?? {};
      const { object, defaults } = entry;
      entry.name = object.name = patch.name ?? base?.name ?? (entry.asset || "Group");
      entry.room = patch.room ?? base?.room;
      entry.category = patch.category ?? base?.category ?? "Props";
      entry.removed = patch.removed === true;
      entry.visible = patch.visible ?? defaults.visible;
      entry.collision = patch.collision ?? defaults.collision;
      if (object.parent !== entry.originalParent) entry.originalParent.add(object);
      object.position.fromArray(patch.position ?? defaults.position);
      object.rotation.set(...(patch.rotation ?? defaults.rotation), "XYZ");
      object.scale.fromArray(patch.scale ?? defaults.scale);
      object.visible = !entry.removed && entry.visible;
      object.castShadow = patch.castShadow ?? defaults.castShadow;
      object.receiveShadow = patch.receiveShadow ?? defaults.receiveShadow;
    }
    for (const entry of this.entries.values()) {
      const parent = layout.objects[entry.id]?.parent;
      if (parent) this.entries.get(parent).object.add(entry.object);
    }
    this.world.scene.updateMatrixWorld(true);
    const overrides = await Promise.allSettled([...this.entries.values()].map(async (entry) => {
      const patch = layout.objects[entry.id] ?? {};
      if (!entry.meshes) this.captureMeshes(entry);
      for (const mesh of entry.meshes) {
        mesh.object.castShadow = patch.castShadow ?? mesh.cast;
        mesh.object.receiveShadow = patch.receiveShadow ?? mesh.receive;
      }
      if (entry.object.isLight) this.applyLight(entry, patch.light);
      const collidable = entry.meshes.length > 0 && entry.id !== "office.door";
      if (collidable) this.world.setCollision(entry.object, !entry.removed && entry.collision);
      await this.applyMaterials(entry, entry.removed ? undefined : patch.materials);
    }));
    this.sync();
    const invalid = overrides.find(({ status }) => status === "rejected");
    if (invalid) throw invalid.reason;
  }

  sync() {
    this.world.scene.updateMatrixWorld(true);
    for (const { object, lastMatrix } of this.entries.values()) {
      if (lastMatrix.equals(object.matrixWorld)) continue;
      lastMatrix.copy(object.matrixWorld);
      this.world.updateCollider(object);
    }
    for (const update of this.syncCallbacks) update();
    this.world.shadowsDirty = true;
  }

  prepareAudio(office) {
    this.audioAnchors = Object.fromEntries(Object.entries(OFFICE_AUDIO).filter(([, { position }]) => position)
      .map(([name, { position }]) => {
        const owner = audioOwners[name];
        const entry = this.entries.get(`office.${owner}`);
        const object = entry?.object;
        const point = new THREE.Vector3(...office.mapPoint(...position));
        if (name === "corridorSteps") {
          point.set(office.doorway.x, position[1], office.doorway.z + (position[2] - OFFICE.doorway.z) * this.rooms.corridor.depth / 8);
        }
        if (owner === "window") point.z = office.dimensions.window.z;
        if (owner === "fixture-center") point.y += office.dimensions.height - OFFICE.height;
        if (["door", "doorSlam", "lockTurn", "outsideBreath", "handle", "bang", "knock"].includes(name)) {
          point.set(office.doorway.x, position[1], office.doorway.z + position[2] - OFFICE.doorway.z);
        }
        const replacement = entry?.replacement;
        if (replacement && !replacement.settings.keepLinks) {
          const original = replacement.originalBounds(replacement.root.matrixWorld).getCenter(new THREE.Vector3());
          point.add(this.visualBounds(replacement, new THREE.Box3()).getCenter(new THREE.Vector3()).sub(original));
        }
        return [name, { object, point: object ? object.worldToLocal(point) : point }];
      }));
  }

  audioPositions() {
    return Object.fromEntries(Object.entries(this.audioAnchors).map(([name, { object, point }]) => {
      const worldPoint = point.clone();
      object?.localToWorld(worldPoint);
      return [name, worldPoint.toArray()];
    }));
  }
}

export function buildLevel(world, layout = EMPTY_LEVEL, services = {}, { strictReplacements = false } = {}) {
  const level = new Level(world, layout, strictReplacements);
  const spawn = new THREE.Group();
  spawn.position.set(0, 1.7, 1.5);
  world.scene.add(spawn);
  level.add("office.spawn", spawn, { kind: "marker" });
  const flickeringLights = [];
  const office = buildOffice(world, services, level);
  office.corridorDepth = level.rooms.corridor.depth;
  level.power = office.power;
  buildCorridor(world, office, flickeringLights, level);
  buildMaintenance(world, office, level, "maintenance");
  for (const id of Object.keys(level.rooms)) {
    if (id.startsWith("room-")) buildMaintenance(world, office, level, id);
  }
  const ready = (async () => {
    const results = await Promise.allSettled(level.tasks);
    const failed = results.find(({ status }) => status === "rejected");
    if (failed) throw failed.reason;
    const surfaces = [...level.entries.values()].filter((entry) => entry.kind === "surface" && layout.objects[entry.id]?.replacement);
    const installed = await Promise.allSettled(surfaces.map(async (entry) => {
      entry.replacement = await level.installReplacement(entry.id, entry.object, layout.objects[entry.id].replacement);
    }));
    const failedSurface = installed.find(({ status }) => status === "rejected");
    if (failedSurface) throw failedSurface.reason;
    world.scene.updateMatrixWorld(true);
    level.prepareAudio(office);
    await level.apply(layout);
  })();
  return { level, office, flickeringLights, spawn, ready };
}
