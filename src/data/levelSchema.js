import { OFFICE } from "./officeLayout.js";

export const LEVEL_VERSION = 1;
export const EMPTY_LEVEL = { version: LEVEL_VERSION, rooms: {}, objects: {} };
export const BASE_ROOMS = {
  office: { name: "Office", width: OFFICE.width, depth: OFFICE.depth, height: OFFICE.height, thickness: 0.15 },
  corridor: { name: "Corridor", width: 2, depth: 8, height: 3, thickness: 0.15 },
  maintenance: { name: "Maintenance", width: 12, depth: 12, height: 3.2, thickness: 0.15, exitWidth: 0 },
};
export const PRIMITIVES = ["box", "sphere", "cylinder", "plane"];
export const LIGHTS = ["point", "spot", "ambient", "directional"];
export const MATERIALS = ["concrete", "floor", "ceiling"];
export const CATEGORIES = ["Architecture", "Furniture", "Clues", "Props", "Lighting", "Gameplay", "Groups"];
export const REPLACEMENT_DEFAULTS = {
  fit: "bounds", rig: "compatible", keepCollision: true, keepAnchors: true, keepLinks: true,
};
export const LOCKED_VISUALS = new Set(["office.window", "office.door"]);

export function canReplaceModel(id, kind) {
  return ["model", "primitive", "surface"].includes(kind) && id !== "office.window-collision";
}

// IDs belong to authored objects, independent of labels, traversal order and asset names.
const officeObjects = {
  desk: ["Desk", "Furniture", "linked", "Mug disturbance surface"],
  chair: ["Office chair", "Furniture", "linked", "Chair disturbance"],
  lamp: ["Desk lamp", "Lighting", null, "Desk spotlight and bounce light"],
  computer: ["CRT terminal", "Clues", "linked", "Terminal login and archive"],
  files: ["Case files", "Clues", "linked", "Review case file"],
  papers: ["Transfer paperwork", "Clues", "linked", "Examine transfer paperwork"],
  notebook: ["Notebook", "Clues", "linked", "Read notebook"],
  telephone: ["Telephone", "Props", null, "Telephone ring"],
  bookshelf: ["Bookshelf", "Furniture"],
  "cabinet-rattle": ["Steel cabinet", "Furniture", "linked", "Drawer rattle"],
  "cabinet-cassette": ["Cassette cabinet", "Clues", "linked", "Inspect drawer; take cassette"],
  boxes: ["Archive boxes", "Props"],
  board: ["Evidence board", "Clues", "linked", "Open evidence board"],
  clock: ["Wall clock", "Props", null, "Clock ambience"],
  sofa: ["Visitor sofa", "Furniture"],
  "coffee-table": ["Coffee table", "Furniture"],
  mug: ["Desk mug", "Props", "linked", "Cup fall"],
  bin: ["Dustbin", "Props"],
  "coat-rack": ["Coat rack", "Furniture"],
  door: ["Office exit", "Gameplay", "fixed", "Chapter gate, hinge, clearance and audio"],
  window: ["Window", "Architecture", "fixed", "Window opening and rain audio"],
  "light-switch": ["Light switch", "Gameplay", "linked", "Office ceiling circuit"],
  "socket-left": ["Left socket", "Props"],
  "socket-right": ["Right socket", "Props"],
  "fuse-box": ["Fuse box", "Props", null, "Power audio and apparition clearance"],
  vent: ["Ventilation grille", "Props", null, "Apparition clearance"],
  extinguisher: ["Fire extinguisher", "Props", null, "Apparition clearance"],
  safe: ["Combination safe", "Clues", "linked", "Key, evidence and animated door"],
  mirror: ["Cracked mirror and note", "Clues", "linked", "Read safe instructions"],
  camera: ["Security camera", "Props", null, "Apparition clearance"],
  recorder: ["Cassette recorder", "Clues", "linked", "Insert cassette and review recording"],
  "desk-beam": ["Desk spotlight", "Lighting", "attached", "Desk circuit"],
  "desk-bounce": ["Desk bounce", "Lighting", "attached", "Desk circuit"],
  ambient: ["Office fill", "Lighting"],
  "fixture-center": ["Center suspension", "Lighting", null, "Swing, point light and insect volume"],
  "fixture-left": ["Left suspension", "Lighting", null, "Swing, point light and insect volume"],
  "fixture-right": ["Right suspension", "Lighting", null, "Swing, point light and insect volume"],
  "light-center": ["Center point light", "Lighting", "attached", "Suspended fixture"],
  "light-left": ["Left point light", "Lighting", "attached", "Suspended fixture"],
  "light-right": ["Right point light", "Lighting", "attached", "Suspended fixture"],
  spawn: ["Player spawn", "Gameplay", "spawn", "Starting position and look direction"],
};

const roomSurfaces = {
  floor: "Floor", ceiling: "Ceiling", "wall-left": "Left wall", "wall-right": "Right wall",
};
const entranceSurfaces = {
  "wall-entry-left": "Entrance · left", "wall-entry-right": "Entrance · right", "wall-entry-top": "Entrance · lintel",
};
const rearSurfaces = { "wall-back": "Back wall / lintel", "wall-exit-left": "Rear opening · left", "wall-exit-right": "Rear opening · right" };
const officeModels = {
  desk: "desk", chair: "chair", lamp: "lamp", computer: "computer", files: "files", papers: "papers", notebook: "notebook",
  telephone: "telephone", bookshelf: "bookshelf", "cabinet-rattle": "cabinet", "cabinet-cassette": "cabinet", boxes: "boxes",
  board: "evidence-board", clock: "clock", sofa: "sofa", "coffee-table": "coffee-table", mug: "mug", bin: "dust-bin",
  "coat-rack": "coat-rack", door: "door", window: "window", "light-switch": "light-switch", "socket-left": "socket",
  "socket-right": "socket", "fuse-box": "fuse-box", vent: "vent", extinguisher: "fire-extinguisher", safe: "safe",
  mirror: "mirror", camera: "cctv", recorder: "tape-recorder", "fixture-left": "ceiling-light",
  "fixture-center": "ceiling-light", "fixture-right": "ceiling-light",
};
const architecture = (surfaces) => Object.fromEntries(Object.entries(surfaces)
  .map(([id, name]) => [id, [name, "Architecture", "fixed"]]));
const builtin = {
  office: {
    ...architecture({
      floor: "Floor", ceiling: "Ceiling", "wall-back": "Back wall", "wall-right": "Right wall",
      ...entranceSurfaces, "wall-window-back": "Window wall · back", "wall-window-front": "Window wall · front",
      "wall-window-below": "Window sill", "wall-window-above": "Window lintel",
      "window-collision": "Window barrier", exterior: "Dark exterior",
      "trim-back": "Back skirting", "trim-left": "Left skirting", "trim-right": "Right skirting",
      "trim-entry-left": "Entrance skirting · left", "trim-entry-right": "Entrance skirting · right",
    }),
    ...officeObjects,
  },
  corridor: {
    ...architecture(roomSurfaces),
    "fixture-near": ["Near fluorescent fixture", "Lighting", null, "Corridor circuit"],
    "fixture-far": ["Far fluorescent fixture", "Lighting", null, "Corridor circuit"],
    "light-near": ["Near point light", "Lighting", "attached", "Corridor circuit"],
    "light-far": ["Far point light", "Lighting", "attached", "Corridor flicker"],
  },
  maintenance: {
    ...architecture({ ...roomSurfaces, ...entranceSurfaces, ...rearSurfaces }),
    light: ["Maintenance point light", "Lighting", null, "Corridor circuit"],
  },
};
const extraSurfaces = architecture({ ...roomSurfaces, ...rearSurfaces, ...entranceSurfaces });

export function builtinObject(id, rooms = {}) {
  const [room, part, extra] = id.split(".");
  if (extra !== undefined) return null;
  const available = Object.hasOwn(builtin, room) ? builtin[room]
    : room.startsWith("room-") && Object.hasOwn(rooms, room) ? extraSurfaces : {};
  const entry = Object.hasOwn(available, part) && available[part];
  if (!entry) return null;
  const [name, category, protection, link] = entry;
  const slug = room === "office" && Object.hasOwn(officeModels, part) ? officeModels[part]
    : room === "corridor" && part.startsWith("fixture-") ? "ceiling-light" : null;
  const kind = slug ? "model" : part === "spawn" ? "marker"
    : part.startsWith("light") || part.startsWith("desk-") || part === "ambient" ? "light" : "surface";
  return { name, room, category, protection, link, kind, asset: slug ? `assets/models/${slug}/${slug}.glb` : undefined };
}

export function describeRooms(overrides = {}) {
  const rooms = Object.fromEntries(Object.entries(BASE_ROOMS)
    .map(([id, defaults]) => [id, { ...defaults, ...overrides[id] }]));
  const { width, depth, height, thickness } = rooms.office;
  const doorway = { ...OFFICE.doorway, ...overrides.office?.doorway, z: depth / 2 };
  const window = { ...OFFICE.window, ...overrides.office?.window };
  window.z = -depth / 2 + Math.max(window.backOffset, window.width / 2 + 0.15);
  rooms.office = { ...rooms.office, width, depth, height, thickness, x: 0, z: -depth / 2, doorway, window };
  rooms.corridor.x = doorway.x;
  rooms.corridor.z = doorway.z;
  rooms.maintenance.x = doorway.x;
  rooms.maintenance.z = doorway.z + rooms.corridor.depth;
  for (const [id, room] of Object.entries(overrides)) {
    if (!Object.hasOwn(rooms, id)) rooms[id] = { entryWidth: 1.1, exitWidth: 0, ...room };
  }
  return rooms;
}

export const MODEL_PATH = /^assets\/models\/(?:[\w -]+\/)*[\w .-]+\.(?:glb|gltf)$/i;
export const TEXTURE_PATH = /^assets\/textures\/(?:[\w -]+\/)*[\w .-]+\.(?:jpg|jpeg|png|webp)$/i;
const customRoomID = /^room-[a-z0-9-]{1,60}$/;
const placedID = /^placed-[a-z0-9-]{1,60}$/;
const color = (value) => typeof value === "string" && /^#[\da-f]{6}$/i.test(value);
const flag = (value) => typeof value === "boolean";
const text = (value) => typeof value === "string" && value.trim().length > 0 && value.length <= 100;
const range = (min, max) => (value) => Number.isFinite(value) && value >= min && value <= max;
const vector = (length, min, max) => (value) =>
  Array.isArray(value) && value.length === length && [...value].every(range(min, max));
const position = vector(3, -500, 500);
const rotation = vector(3, -Math.PI * 4, Math.PI * 4);
const scale = vector(3, 0.01, 100);
const record = (value) => value !== null && typeof value === "object" && !Array.isArray(value) &&
  [Object.prototype, null].includes(Object.getPrototypeOf(value));

const roomFields = { name: text, width: range(1.2, 80), depth: range(2, 80), height: range(2.4, 20), thickness: range(0.03, 1) };
const lightFields = {
  color, intensity: range(0, 10000), distance: range(0, 200), decay: range(0, 4),
  angle: range(0.015, Math.PI / 2), penumbra: range(0, 1), target: position,
  shadowSize: (value) => [128, 256, 512, 1024, 2048].includes(value),
  shadowBias: range(-0.1, 0.1), normalBias: range(0, 1), shadowRadius: range(0, 16),
  shadowNear: range(0.01, 100), shadowFar: range(0.02, 200),
};
const materialFields = {
  color, roughness: range(0, 1), metalness: range(0, 1), emissive: color, emissiveIntensity: range(0, 100),
  normalStrength: range(0, 8), repeat: vector(2, 0.01, 100), offset: vector(2, -100, 100),
  rotation: range(-Math.PI * 4, Math.PI * 4), preset: (value) => MATERIALS.includes(value),
  map: (value) => value === null || (typeof value === "string" && TEXTURE_PATH.test(value)),
  normalMap: (value) => value === null || (typeof value === "string" && TEXTURE_PATH.test(value)),
  roughnessMap: (value) => value === null || (typeof value === "string" && TEXTURE_PATH.test(value)),
};
const objectFields = {
  name: text, room: (value) => typeof value === "string", category: (value) => CATEGORIES.includes(value),
  parent: (value) => value === null || (typeof value === "string" && placedID.test(value)),
  position, rotation, scale, visible: flag, collision: flag, castShadow: flag, receiveShadow: flag, removed: flag,
  kind: (value) => ["model", "primitive", "light", "group"].includes(value),
  asset: (value) => typeof value === "string" && (MODEL_PATH.test(value) || PRIMITIVES.includes(value) || LIGHTS.includes(value)),
  template: (value) => typeof value === "string",
  light: (value) => record(value),
  materials: (value) => record(value),
  replacement: record,
};
const replacementFields = {
  asset: (value) => typeof value === "string" && MODEL_PATH.test(value),
  fit: (value) => value === "bounds" || value === "scale",
  rig: (value) => value === "compatible" || value === "visual",
  keepCollision: flag, keepAnchors: flag, keepLinks: flag,
};

function validateFields(value, fields, context) {
  if (!record(value)) throw new Error(`${context} must be an object.`);
  for (const [key, item] of Object.entries(value)) {
    if (!Object.hasOwn(fields, key) || !fields[key](item)) throw new Error(`${context}: invalid ${key}.`);
  }
}

export function validateLevel(data, assetPaths) {
  validateFields(data, { version: (value) => value === LEVEL_VERSION, rooms: record, objects: record }, "Layout");
  if (data.version !== LEVEL_VERSION || !data.rooms || !data.objects) throw new Error("Layout requires version, rooms and objects.");
  if (Object.keys(data.rooms).length > 40 || Object.keys(data.objects).length > 2000) throw new Error("Layout exceeds room or object limit.");
  for (const [id, room] of Object.entries(data.rooms)) {
    const standard = Object.hasOwn(BASE_ROOMS, id);
    if (!standard && !customRoomID.test(id)) throw new Error(`Unknown room: ${id}.`);
    const openings = { exitWidth: range(0, 12) };
    const fields = !standard ? { ...roomFields, ...openings, x: range(-300, 300), z: range(-300, 300), entryWidth: range(0, 12) }
      : id === "maintenance" ? { ...roomFields, ...openings }
      : id === "office" ? { ...roomFields, doorway: record, window: record } : roomFields;
    validateFields(room, fields, id);
    if (id === "office") {
      if (room.doorway) validateFields(room.doorway, { width: range(0.8, 8), height: range(1.9, 8) }, "Office doorway");
      if (room.window) validateFields(room.window, { width: range(0.3, 16), height: range(0.3, 16) }, "Office window");
    }
    if (!standard && !["name", "width", "depth", "height", "thickness", "x", "z"].every((key) => Object.hasOwn(room, key))) {
      throw new Error(`${id}: custom rooms need a name, dimensions, wall thickness and origin.`);
    }
  }
  const rooms = describeRooms(data.rooms);
  if (rooms.office.width < 5 || rooms.office.depth < 5.5 || rooms.office.height < 3 ||
      rooms.corridor.width < 1.2) {
    throw new Error("Office needs at least 5 × 5.5 × 3 m; corridor needs 1.2 m of doorway clearance.");
  }
  const { doorway, window, width, height, depth } = rooms.office;
  if (Math.abs(doorway.x) + doorway.width / 2 + 0.1 > width / 2 ||
      doorway.width + 0.02 > rooms.corridor.width || doorway.height > Math.min(height, rooms.corridor.height) - 0.08) {
    throw new Error("The office doorway must fit inside the office wall and the corridor.");
  }
  if (window.bottom + window.height > height - 0.05 || window.z + window.width / 2 > depth / 2 - 0.1) {
    throw new Error("The office window must fit inside the left wall.");
  }
  for (const [id, room] of Object.entries(rooms)) {
    if (room.width + 1e-8 < Math.max(room.entryWidth ?? 1.1, room.exitWidth ?? 0) + 0.1 ||
        room.thickness > Math.min(room.width, room.depth) / 3) {
      throw new Error(`${id}: entrance or wall thickness exceeds room clearance.`);
    }
  }

  for (const [id, entry] of Object.entries(data.objects)) {
    validateFields(entry, objectFields, id);
    const base = builtinObject(id, data.rooms);
    const room = entry.room ?? base?.room;
    if (!Object.hasOwn(rooms, room)) throw new Error(`${id}: unknown room.`);
    if (base) {
      if (entry.kind || entry.asset || entry.template) throw new Error(`${id}: built-in asset is fixed.`);
      const { protection } = base;
      if (protection && (entry.parent || (entry.room && entry.room !== base.room) || entry.removed)) {
        throw new Error(`${id}: linked object cannot be removed or reparented.`);
      }
      if (["fixed", "linked", "spawn"].includes(protection) && (entry.visible === false || entry.collision !== undefined)) {
        throw new Error(`${id}: visibility and collision are protected.`);
      }
      if (protection === "fixed" && (entry.position || entry.rotation || entry.scale)) {
        throw new Error(`${id}: edit its room to change this placement.`);
      }
      if (protection === "spawn" && entry.scale) throw new Error(`${id}: spawn cannot be scaled.`);
    } else {
      if (!placedID.test(id) || !entry.kind || entry.removed) throw new Error(`${id}: invalid placed object.`);
      const { kind, asset, template } = entry;
      if ((kind === "group" && asset) || (kind === "model" && !MODEL_PATH.test(asset ?? "")) ||
          (kind === "primitive" && !PRIMITIVES.includes(asset)) || (kind === "light" && !LIGHTS.includes(asset)) ||
          (template && (kind !== "model" || builtinObject(template, data.rooms)?.asset !== asset))) {
        throw new Error(`${id}: invalid asset or reusable prop.`);
      }
      if (kind === "group" && entry.scale && !entry.scale.every((value) => value === entry.scale[0])) {
        throw new Error(`${id}: group scale must be uniform.`);
      }
      if (kind === "model" && assetPaths && !assetPaths.has(asset)) throw new Error(`${id}: asset not found: ${asset}.`);
    }
    const kind = base?.kind ?? entry.kind;
    if (entry.replacement) {
      if (!canReplaceModel(id, kind)) throw new Error(`${id}: this object has no replaceable visual model.`);
      validateFields(entry.replacement, replacementFields, `${id} replacement`);
      const { asset, fit, keepCollision } = entry.replacement;
      if (!asset || (assetPaths && !assetPaths.has(asset))) throw new Error(`${id}: replacement model is missing: ${asset ?? "no asset"}.`);
      if ((LOCKED_VISUALS.has(id) || kind === "surface") && (fit === "scale" || keepCollision === false)) {
        throw new Error(`${id}: replacements must fit the structure and retain its collision.`);
      }
    }
    if (entry.light && kind !== "light") throw new Error(`${id}: light settings require a light.`);
    if (entry.materials && !["model", "surface", "primitive"].includes(kind)) throw new Error(`${id}: material settings require a mesh.`);
    if (entry.collision !== undefined && !["model", "surface", "primitive"].includes(kind)) throw new Error(`${id}: collision requires a mesh.`);
    if (entry.light) {
      validateFields(entry.light, lightFields, `${id} light`);
      const { shadowNear, shadowFar } = entry.light;
      if (shadowNear !== undefined && shadowFar !== undefined && shadowNear >= shadowFar) {
        throw new Error(`${id}: shadow far must exceed shadow near.`);
      }
    }
    for (const [slot, material] of Object.entries(entry.materials ?? {})) {
      if (!/^(all|\d{1,4})$/.test(slot)) throw new Error(`${id}: invalid material slot.`);
      validateFields(material, materialFields, `${id} material ${slot}`);
      for (const key of ["map", "normalMap", "roughnessMap"]) {
        if (material[key] && assetPaths && !assetPaths.has(material[key])) throw new Error(`${id}: texture not found: ${material[key]}.`);
      }
    }
  }
  for (const [id, entry] of Object.entries(data.objects)) {
    const room = entry.room ?? builtinObject(id, data.rooms)?.room;
    const seen = new Set([id]);
    let parent = entry.parent;
    while (parent) {
      const group = data.objects[parent];
      if (!group || group.kind !== "group" || group.room !== room || seen.has(parent)) {
        throw new Error(`${id}: group is missing, outside its room or creates a cycle.`);
      }
      seen.add(parent);
      parent = group.parent;
    }
  }
  return data;
}
