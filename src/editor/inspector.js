import * as THREE from "three";
import { BASE_ROOMS, CATEGORIES, MATERIALS, canReplaceModel } from "../data/levelSchema.js";
import { readTransform } from "../rooms/level.js";
import { element } from "./shell.js";

const { radToDeg, degToRad } = THREE.MathUtils;
const fields = ["position", "rotation", "scale"];
const pretty = (value) => Number(value.toFixed(6)).toString();
const dimensionsText = (size) => size.toArray().map((value) => value.toFixed(3)).join(" × ") + " m";

function field(parent, label, input) {
  const row = element("label", null, { class: "ed-field" });
  row.append(element("span", label), input);
  parent.append(row);
  return input;
}

function number(value, onChange, { step = "any", min, max, name } = {}) {
  const input = element("input", null, { type: "number", step });
  if (name) input.setAttribute("aria-label", name);
  if (min !== undefined) input.min = min;
  if (max !== undefined) input.max = max;
  input.value = pretty(value);
  input.onchange = () => {
    if (!Number.isFinite(input.valueAsNumber) || !input.checkValidity()) {
      input.value = pretty(value);
      return;
    }
    onChange(input.valueAsNumber);
  };
  input.onkeydown = (event) => { if (event.key === "Enter") input.blur(); };
  return input;
}

function vector(parent, label, value, onChange, limits = {}) {
  const row = element("div", null, { class: "ed-field" });
  const axes = element("div", null, { class: "ed-vector", role: "group", "aria-label": label });
  const inputs = value.map((amount, index) => {
    const axisName = (value.length === 2 ? ["U", "V"] : ["X", "Y", "Z"])[index];
    const axis = element("label", axisName);
    const input = number(amount, (next) => {
      const result = [...value];
      result[index] = next;
      onChange(result, next);
    }, { ...limits, name: `${label} ${axisName}` });
    axis.append(input);
    axes.append(axis);
    return input;
  });
  row.append(element("span", label), axes);
  parent.append(row);
  return inputs;
}

function checkbox(parent, label, value, change, disabled = false) {
  const input = element("input", null, { type: "checkbox" });
  input.checked = value;
  input.disabled = disabled;
  input.onchange = () => change(input.checked);
  field(parent, label, input);
}

function select(parent, label, values, current, change, disabled = false) {
  const input = element("select");
  for (const [value, name] of values) input.append(element("option", name, { value }));
  input.value = current;
  input.disabled = disabled;
  input.onchange = () => change(input.value);
  field(parent, label, input);
  return input;
}

function color(parent, label, value, change) {
  const input = element("input", null, { type: "color" });
  input.value = value;
  input.onchange = () => change(input.value);
  field(parent, label, input);
}

function note(parent, text) {
  parent.append(element("p", text, { class: "ed-note" }));
}

export class Inspector {
  constructor(root, editor) {
    this.root = root;
    this.editor = editor;
    this.openSections = new Map();
    this.slots = new Map();
  }

  section(name, open = true) {
    const section = element("details", null, { class: "ed-inspect-section" });
    section.open = this.openSections.get(name) ?? open;
    section.append(element("summary", name));
    section.ontoggle = () => this.openSections.set(name, section.open);
    this.root.append(section);
    return section;
  }

  title(name, description, rename) {
    const head = element("div", null, { class: "ed-inspection-title" });
    if (rename) {
      const input = element("input", null, { type: "text", maxlength: "100", "aria-label": "Name" });
      input.value = name;
      input.onchange = () => {
        if (input.value.trim()) rename(input.value.trim());
        else input.value = name;
      };
      input.onkeydown = (event) => { if (event.key === "Enter") input.blur(); };
      head.append(input);
    } else head.append(element("strong", name));
    head.append(element("p", description));
    this.root.append(head);
  }

  applyMaterial(values, entry = this.editor.selected()[0]) {
    if (!entry?.slots.length) {
      this.editor.message("Select a mesh to apply this material or texture.");
      return;
    }
    const slot = this.slots.get(entry.id) ?? "all";
    const current = this.editor.doc.layout.objects[entry.id]?.materials ?? {};
    return this.editor.patchObject(entry.id, { materials: { ...current, [slot]: { ...current[slot], ...values } } }, "Edit material");
  }

  renderRoom(level) {
    const { room: id } = this.editor;
    const room = level.rooms[id];
    const custom = !Object.hasOwn(BASE_ROOMS, id);
    const patch = (key, value) => this.editor.patchRoom(id, { [key]: value });
    this.title(room.name, `Room · ${id}`, (name) => patch("name", name));
    const section = this.section("Architecture");
    note(section, "Dimensions in metres. Entrances, wall UVs and collision are regenerated together.");
    const limits = {
      width: [id === "office" ? 5 : 1.2, 80], depth: [id === "office" ? 5.5 : 2, 80],
      height: [id === "office" ? 3 : 2.4, 20], thickness: [0.03, 1],
    };
    for (const [key, label] of [["width", "Width"], ["depth", "Depth"], ["height", "Height"], ["thickness", "Wall thickness"]]) {
      const [min, max] = limits[key];
      field(section, label, number(room[key], (value) => patch(key, value), { min, max }));
    }
    if (custom) {
      field(section, "Center X", number(room.x, (value) => patch("x", value), { min: -300, max: 300 }));
      field(section, "Entrance Z", number(room.z, (value) => patch("z", value), { min: -300, max: 300 }));
      field(section, "Opening width", number(room.entryWidth, (value) => patch("entryWidth", value), { min: 0, max: 12 }));
      const remove = element("button", "Delete room…");
      remove.onclick = () => this.editor.removeRoom(id);
      section.append(remove);
    } else if (id === "office") note(section, "The exit follows the front wall; the corridor and maintenance room stay connected.");
    else note(section, "This room follows the upstream doorway.");
    if (room.exitWidth !== undefined) {
      field(section, "Rear opening", number(room.exitWidth, (value) => patch("exitWidth", value), { min: 0, max: 12 }));
    }
    if (id === "office") {
      this.renderOpening("doorway");
      this.renderOpening("window");
    }
  }

  renderOpening(key) {
    const { editor } = this;
    const level = editor.scene.level;
    const office = level.rooms.office;
    const section = this.section(key === "doorway" ? "Door opening" : "Window opening", false);
    const patch = editor.doc.layout.rooms.office?.[key];
    const door = key === "doorway";
    for (const dimension of ["width", "height"]) {
      const isWidth = dimension === "width";
      const value = office[key][dimension];
      const label = `Opening ${dimension} (m)`;
      const limits = door ? isWidth ? { min: 0.8, max: Math.min(8, level.rooms.corridor.width - 0.02) }
        : { min: 1.9, max: Math.min(8, office.height - 0.08, level.rooms.corridor.height - 0.08) }
        : { min: 0.3, max: Math.min(16, isWidth ? office.depth - 0.25 : office.height - office.window.bottom - 0.05) };
      field(section, label, number(value, (next) => editor.patchRoom("office", { [key]: { ...patch, [dimension]: next } }), limits));
    }
    note(section, "Changes the built opening and collider independently of the visual model.");
  }

  render() {
    const editor = this.editor;
    if (!editor.scene) return;
    const scroll = this.root.scrollTop;
    this.root.replaceChildren();
    this.transformInputs = null;
    this.dimensionField = null;
    const entries = editor.selected();
    if (!entries.length) {
      this.renderRoom(editor.scene.level);
    } else if (entries.length > 1) {
      this.title(`${entries.length} objects selected`, "Shift-click to change the selection.");
      const section = this.section("Selection");
      const group = element("button", "Group selection");
      group.onclick = () => editor.group();
      const duplicate = element("button", "Duplicate");
      duplicate.onclick = () => editor.duplicate();
      const row = element("div", null, { class: "ed-inline" });
      row.append(group, duplicate);
      section.append(row);
      for (const entry of entries) note(section, entry.name);
    } else this.renderObject(entries[0]);
    this.root.scrollTop = scroll;
  }

  renderObject(entry) {
    const editor = this.editor;
    const scene = editor.scene;
    const patch = (values, label) => editor.patchObject(entry.id, values, label);
    const { id, object, protection } = entry;
    const activeSwap = editor.modelReplacement.entry?.id === id;
    this.title(entry.name, `${id} · ${entry.replacement?.settings.asset ?? entry.asset ?? entry.kind}`, activeSwap ? null : (name) => patch({ name }, "Rename"));
    if (canReplaceModel(id, entry.kind)) {
      const section = this.section("Model");
      if (activeSwap) {
        section.append(editor.modelReplacement.form);
        return;
      }
      const row = element("div", null, { class: "ed-inline" });
      const replace = element("button", "Replace Model");
      replace.onclick = () => editor.modelReplacement.open(entry);
      row.append(replace);
      if (editor.doc.layout.objects[id]?.replacement) {
        const reset = element("button", "Reset to Original");
        reset.onclick = () => editor.modelReplacement.reset(entry);
        row.append(reset);
      }
      section.append(row);
      if (scene.level.replacementErrors.has(id)) note(section, scene.level.replacementErrors.get(id));
    }
    if (id === "office.door" || id === "office.window") this.renderOpening(id === "office.door" ? "doorway" : "window");
    const transform = this.section("Transform · local");
    if (protection === "fixed") note(transform, "Generated by the room. Edit the room dimensions to move this object.");
    const original = readTransform(object);
    this.transformInputs = fields.map((key) => {
      const label = key === "rotation" ? "Rotation (°)" : key[0].toUpperCase() + key.slice(1);
      const values = key === "rotation" ? original[key].map(radToDeg) : original[key];
      const limits = key === "scale" ? { min: 0.01, max: 100 } : key === "rotation" ? { min: -720, max: 720 } : { min: -500, max: 500 };
      const inputs = vector(transform, label, values, (next, changed) => {
        if (key === "rotation") next = next.map(degToRad);
        if (key === "scale" && entry.kind === "group") next.fill(changed);
        patch({ [key]: next }, `Edit ${key}`);
      }, limits);
      for (const input of inputs) input.disabled = protection === "fixed" || (key === "scale" && protection === "spawn");
      return inputs;
    });
    this.dimensionField = element("p", null, { class: "ed-note" });
    transform.append(this.dimensionField);
    this.updatePose(entry);

    const objectSection = this.section("Object");
    select(objectSection, "Room", Object.entries(scene.level.rooms).map(([key, room]) => [key, room.name]), entry.room,
      (room) => editor.moveRoom(id, room), !!protection || !!editor.doc.layout.objects[id]?.parent || !!scene.level.rootOf(entry.originalParent));
    select(objectSection, "Category", CATEGORIES.map((value) => [value, value]), entry.category, (category) => patch({ category }, "Change category"));
    const locked = ["fixed", "linked", "spawn"].includes(protection);
    checkbox(objectSection, "Visible", entry.visible, (visible) => patch({ visible }, "Change visibility"), locked);
    if (entry.meshes.length) checkbox(objectSection, "Collision", entry.collision, (collision) => patch({ collision }, "Change collision"), locked);
    if (entry.meshes.length || object.shadow) {
      const authored = editor.doc.layout.objects[id];
      checkbox(objectSection, "Cast shadows", authored?.castShadow ?? (object.isLight ? object.castShadow : entry.meshes.some(({ cast }) => cast)),
        (castShadow) => patch({ castShadow }, "Change cast shadow"));
      if (!object.isLight) checkbox(objectSection, "Receive shadows", authored?.receiveShadow ?? entry.meshes.some(({ receive }) => receive),
        (receiveShadow) => patch({ receiveShadow }, "Change receive shadow"));
    }
    if (entry.link) note(objectSection, `Gameplay: ${entry.link}`);
    if (protection === "attached") note(objectSection, "This light moves with its fixture. Coordinates are relative to the fixture.");
    if (entry.kind === "group") {
      const ungroup = element("button", "Ungroup");
      ungroup.onclick = () => editor.ungroup(id);
      objectSection.append(ungroup);
    }
    if (entry.slots.length) this.renderMaterials(entry);
    if (object.isLight) this.renderLight(entry);
  }

  updatePose(entry) {
    if (!this.transformInputs || !entry) return;
    const current = readTransform(entry.object);
    for (const [axis, key] of fields.entries()) {
      const values = key === "rotation" ? current[key].map(radToDeg) : current[key];
      this.transformInputs[axis].forEach((input, index) => {
        if (document.activeElement !== input) input.value = pretty(values[index]);
      });
    }
    const bounds = new THREE.Box3().setFromObject(entry.object);
    const position = entry.object.getWorldPosition(new THREE.Vector3()).toArray().map((value) => value.toFixed(3)).join(", ");
    this.dimensionField.textContent = `${bounds.isEmpty() ? "" : `Bounds: ${dimensionsText(bounds.getSize(new THREE.Vector3()))} · `}World: ${position}`;
  }

  renderMaterials(entry) {
    const section = this.section("Materials", false);
    const stored = this.editor.doc.layout.objects[entry.id]?.materials ?? {};
    const slot = this.slots.get(entry.id) ?? "all";
    const base = entry.slots[Number(slot)]?.values ?? entry.slots[0].values;
    const settings = { ...base, ...stored.all, ...stored[slot] };
    const change = (key, value) => this.applyMaterial({ [key]: value }, entry);
    select(section, "Material slot", [["all", "All materials"], ...entry.slots.map(({ name }, index) => [index, name])],
      slot, (value) => { this.slots.set(entry.id, value); this.render(); });
    select(section, "Project preset", [["", "Choose preset…"], ...MATERIALS.map((name) => [name, name])],
      settings.preset ?? "", (value) => { if (value) change("preset", value); });
    for (const [key, label] of [["color", "Base color"], ["emissive", "Emissive"]]) {
      if (settings[key] !== undefined) color(section, label, settings[key], (value) => change(key, value));
    }
    for (const [key, label, max] of [
      ["roughness", "Roughness", 1], ["metalness", "Metalness", 1], ["emissiveIntensity", "Emissive strength", 100], ["normalStrength", "Normal strength", 8],
    ]) {
      if (settings[key] !== undefined) field(section, label, number(settings[key], (value) => change(key, value), { min: 0, max }));
    }
    const textures = this.editor.assets.filter(({ kind }) => kind === "texture")
      .map(({ path }) => [path, path.replace("assets/textures/", "")]);
    for (const [key, label] of [["map", "Color map"], ["normalMap", "Normal map"], ["roughnessMap", "Roughness map"]]) {
      const value = settings[key] === null ? "none" : settings[key] ?? "";
      select(section, label, [["", "Inherited / preset"], ["none", "None"], ...textures], value, (path) => {
        const next = { ...stored[slot] };
        if (path === "") delete next[key];
        else next[key] = path === "none" ? null : path;
        this.editor.patchObject(entry.id, { materials: { ...stored, [slot]: next } }, "Change texture");
      });
    }
    vector(section, "Texture repeat", settings.repeat, (value) => change("repeat", value), { min: 0.01, max: 100 });
    vector(section, "Texture offset", settings.offset, (value) => change("offset", value), { min: -100, max: 100 });
    field(section, "Texture rotation (°)", number(radToDeg(settings.rotation), (value) => change("rotation", degToRad(value)), { min: -720, max: 720 }));
    const reset = element("button", "Reset slot overrides");
    reset.onclick = () => {
      const next = { ...stored };
      delete next[slot];
      this.editor.patchObject(entry.id, { materials: Object.keys(next).length ? next : undefined }, "Reset material");
    };
    section.append(reset);
  }

  renderLight(entry) {
    const section = this.section("Light");
    const stored = this.editor.doc.layout.objects[entry.id]?.light;
    const values = { ...entry.defaultLight, ...stored };
    const change = (key, value) => this.editor.patchObject(entry.id, { light: { ...stored, [key]: value } }, "Edit light");
    color(section, "Color", values.color, (value) => change("color", value));
    for (const [key, label, max] of [["intensity", "Intensity", 10000], ["distance", "Range (m)", 200], ["decay", "Decay", 4], ["penumbra", "Penumbra", 1]]) {
      if (values[key] !== undefined) field(section, label, number(values[key], (value) => change(key, value), { min: 0, max }));
    }
    if (values.angle !== undefined) {
      field(section, "Cone angle (°)", number(radToDeg(values.angle), (value) => change("angle", degToRad(value)), { min: 1, max: 90 }));
    }
    if (values.target) vector(section, "Aim target", values.target, (value) => change("target", value), { min: -500, max: 500 });
    if (!entry.object.shadow) return;
    const shadow = this.section("Shadow", false);
    select(shadow, "Map resolution", [128, 256, 512, 1024, 2048].map((size) => [size, `${size} px`]),
      values.shadowSize, (value) => change("shadowSize", Number(value)));
    for (const [key, label, min, max] of [
      ["shadowBias", "Bias", -0.1, 0.1], ["normalBias", "Normal bias", 0, 1], ["shadowRadius", "Radius", 0, 16],
      ["shadowNear", "Near", 0.01, 100], ["shadowFar", "Far", 0.02, 200],
    ]) field(shadow, label, number(values[key], (value) => change(key, value), { min, max }));
  }
}
