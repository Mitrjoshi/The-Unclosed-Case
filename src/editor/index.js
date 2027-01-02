import * as THREE from "three";
import { assets } from "../core/assetManager.js";
import { disposeModelInstance, loadModel } from "../core/assets.js";
import { createRenderer } from "../core/renderer.js";
import { World } from "../core/world.js";
import { BASE_ROOMS, builtinObject, validateLevel } from "../data/levelSchema.js";
import { buildLevel, createPrimitive, readTransform, visibleInScene } from "../rooms/level.js";
import { Flashlight } from "../systems/flashlight.js";
import { AssetLibrary } from "./assetLibrary.js";
import { importAsset, LevelDocument, objectID, objectPatch, projectAssets, roomID } from "./document.js";
import { Hierarchy } from "./hierarchy.js";
import { Inspector } from "./inspector.js";
import { ModelReplacement } from "./modelReplacement.js";
import { renderStats, SceneOverlays } from "./overlays.js";
import { Sessions } from "./session.js";
import { createShell, isTyping } from "./shell.js";
import { EditorViewport } from "./viewport.js";
import "../style.css";
import "./editor.css";

const jsonEqual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const transformKeys = { translate: "position", rotate: "rotation", scale: "scale" };
const worldTransform = (matrix) => {
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  matrix.decompose(position, quaternion, scale);
  if (Math.max(scale.x, scale.y, scale.z) - Math.min(scale.x, scale.y, scale.z) < 1e-8) scale.setScalar(scale.x);
  return { position: position.toArray(), rotation: new THREE.Euler().setFromQuaternion(quaternion).toArray().slice(0, 3),
    scale: scale.toArray() };
};

class Editor {
  constructor(shell) {
    this.shell = shell;
    this.get = shell.get;
    this.doc = new LevelDocument();
    this.assets = [];
    this.selection = new Set();
    this.room = "office";
    this.lighting = "normal";
    this.lastFrame = performance.now();
    this.frameTime = 16.7;
    this.frameStatsAt = 0;
    this.placementTicket = 0;
    this.controller = new AbortController();
    const { signal } = this.controller;
    this.renderer = createRenderer();
    this.renderer.info.autoReset = false;
    this.hierarchy = new Hierarchy(this.get("tree"));
    this.inspector = new Inspector(this.get("inspector"), this);
    this.view = new EditorViewport(this.renderer, this.get("viewport"), {
      resize: (width, height) => {
        const game = this.sessions?.game;
        if (!game) return;
        game.camera.aspect = width / height;
        game.camera.updateProjectionMatrix();
        game.world.shadowsDirty = true;
        if (this.sessions.mode === "play" && game.state.ready) game.render();
      },
      click: (event) => this.pick(event),
      hover: (event) => this.updatePlacement(event),
      orbitPivot: () => {
        const bounds = this.selectionBounds();
        return bounds.isEmpty() ? null : bounds.getCenter(new THREE.Vector3());
      },
      projectionChanged: (projection) => {
        this.get("view").value = projection;
        this.get("view-label").textContent = projection.toUpperCase();
        this.refreshView();
      },
      uniformScale: () => this.selected()[0]?.kind === "group",
      dragStart: () => this.cancelPlacement(),
      drag: () => {
        this.inspector.updatePose(this.selected()[0]);
        this.scene.overlays.updatePose();
      },
      dragEnd: (next, previous) => this.commitDrag(next, previous),
    }, signal);
    this.library = new AssetLibrary(shell, this.renderer, (asset) => this.activateAsset(asset), signal);
    this.sessions = new Sessions(this);
    this.modelReplacement = new ModelReplacement(this);
    this.bind(signal);
  }

  async start() {
    await this.run(async () => {
      const [disk, library] = await Promise.all([this.doc.read(), projectAssets()]);
      this.assets = library;
      await this.build(disk.data);
      this.doc.setDisk(disk);
      this.view.setInteractive(true);
      this.setMode("translate");
      this.refresh();
      this.message("Ready · office power on");
      this.renderer.setAnimationLoop(this.frame);
    });
  }

  async prepareScene(layout, strictReplacements = false) {
    const world = new World();
    let next;
    try {
      next = buildLevel(world, layout, {}, { strictReplacements });
      next.world = world;
      await next.ready;
    } catch (error) {
      world.dispose();
      throw error;
    }
    next.fill = new THREE.HemisphereLight("#f3f5ff", "#998a79", 1.55);
    next.fill.visible = false;
    world.scene.add(next.fill);
    next.beam = new Flashlight(this.view.perspective, world, { play() {} });
    return next;
  }

  async build(layout, strictReplacements) {
    const next = await this.prepareScene(layout, strictReplacements);
    this.cancelPlacement();
    next.overlays = new SceneOverlays(next.world.scene);
    const old = this.scene;
    this.scene = next;
    this.view.use(next.level);
    if (old) {
      old.overlays.dispose();
      old.world.dispose();
      this.renderer.renderLists.dispose();
    }
    this.library.setAssets(this.assets, next.level);
    this.setLighting(this.lighting);
  }

  get editable() {
    return !!this.scene && !this.sessions.game && !this.busy && !this.modelReplacement.active;
  }

  selected() {
    return [...this.selection].map((id) => this.scene?.level.entries.get(id)).filter((entry) => entry && !entry.removed);
  }

  message(text) {
    this.get("message").textContent = text;
  }

  async run(work) {
    if (this.busy) return false;
    this.busy = true;
    this.get("error").hidden = true;
    this.updateStatus();
    try {
      await work();
      return true;
    } catch (error) {
      this.get("error").textContent = error.message;
      this.get("error").hidden = false;
      this.message(error.message);
      return false;
    } finally {
      this.busy = false;
      this.updateStatus();
    }
  }

  updateStatus() {
    const { doc } = this;
    this.get("dirty").classList.toggle("ed-unsaved", !!doc.dirty);
    this.get("save-state").textContent = this.busy ? "Working…" : !doc.layout ? "Unavailable" : doc.dirty ? "Unsaved changes" : "Saved";
    this.get("save").disabled = this.get("save-all").disabled = !this.editable || !doc.dirty;
    this.get("undo").disabled = !this.editable || !doc.history.length;
    this.get("redo").disabled = !this.editable || !doc.redoStack.length;
  }

  async apply(layout) {
    const known = new Set(this.assets.map(({ path }) => path));
    validateLevel(layout, known);
    const before = this.doc.layout;
    this.view.select([], false);
    const changedVisuals = [...new Set([...Object.keys(layout.objects), ...Object.keys(before.objects)])].some((id) =>
      !jsonEqual(layout.objects[id]?.replacement, before.objects[id]?.replacement));
    if (changedVisuals || !jsonEqual(layout.rooms, before.rooms)) {
      try {
        await this.build(layout, changedVisuals);
      } catch (error) {
        this.refreshView();
        throw error;
      }
      return;
    }
    try {
      await this.scene.level.apply(layout);
    } catch (error) {
      await this.scene.level.apply(before);
      this.refreshView();
      throw error;
    }
    this.setLighting(this.lighting);
  }

  commit(label, mutate, nextSelection = [...this.selection], nextRoom = this.room) {
    if (!this.editable) return false;
    return this.run(async () => {
      const draft = structuredClone(this.doc.layout);
      mutate(draft);
      if (jsonEqual(draft, this.doc.layout)) return;
      await this.apply(draft);
      this.doc.push(draft, nextSelection, label, [...this.selection]);
      this.selection = new Set(nextSelection);
      this.room = nextRoom;
      this.refresh();
      this.message(label);
    }).then((ok) => {
      if (!ok && this.scene) this.refresh();
      return ok;
    });
  }

  history(redo = false) {
    if (!this.editable) return;
    this.cancelPlacement();
    const from = redo ? this.doc.redoStack : this.doc.history;
    const to = redo ? this.doc.history : this.doc.redoStack;
    const change = from.at(-1);
    if (!change) return;
    return this.run(async () => {
      const layout = redo ? change.after : change.before;
      await this.apply(layout);
      from.pop();
      to.push(change);
      this.doc.layout = layout;
      this.selection = new Set(redo ? change.selection : change.previousSelection);
      this.refresh();
      this.message(`${redo ? "Redo" : "Undo"} · ${change.label}`);
    });
  }

  save(all) {
    if (!this.editable || !this.doc.dirty) return;
    return this.run(async () => {
      const saved = await this.doc.save(all ? undefined : this.room);
      this.message(saved ? all ? "Saved all rooms to layouts/level.json" : `Saved ${this.scene.level.rooms[this.room].name}`
        : "No changes in this room. Use Save All for the remaining edits.");
    });
  }

  revert() {
    if (!this.editable || (this.doc.dirty && !window.confirm("Discard unsaved changes and reload the layout from disk?"))) return;
    return this.run(async () => {
      const disk = await this.doc.read();
      this.assets = await projectAssets();
      await this.apply(disk.data);
      this.doc.setDisk(disk);
      this.refresh();
      this.message("Reloaded layouts/level.json from disk.");
    });
  }

  export() {
    if (!this.doc.layout) return;
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(this.doc.layout, null, 2)}\n`], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "level.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.message("Exported current layout, including unsaved edits.");
  }

  async import(file) {
    if (!file || !this.editable) return;
    if (file.size > 1024 * 1024) {
      this.message("Layout exceeds 1 MiB.");
      return;
    }
    if (!window.confirm("Replace the current draft with this layout? You can undo the import.")) return;
    let layout;
    const valid = await this.run(async () => { layout = JSON.parse(await file.text()); });
    if (!valid) return;
    return this.commit("Import layout", (draft) => {
      validateLevel(layout);
      Object.assign(draft, layout);
    }, [], "office");
  }

  refresh() {
    const { level, overlays } = this.scene;
    this.selection = new Set(this.selected().map(({ id }) => id));
    this.room = this.selected()[0]?.room ?? this.room;
    if (!Object.hasOwn(level.rooms, this.room)) this.room = "office";
    this.hierarchy.render(level, this);
    this.inspector.render();
    this.refreshView();
    const overlaysOn = Object.fromEntries([...this.shell.root.querySelectorAll("[data-overlay]")]
      .map((input) => [input.dataset.overlay, input.checked]));
    overlays.update(this.scene, this.selected(), overlaysOn);
    this.updateStatus();
  }

  refreshView() {
    const picked = this.sessions.game || this.placement || this.modelReplacement.active ? [] : this.selected();
    const [entry] = picked;
    const canTransform = !!entry && entry.protection !== "fixed" && visibleInScene(entry.object) &&
      this.view.camera.layers.test(entry.object.layers) && !(entry.protection === "spawn" && this.view.transform.mode === "scale");
    this.view.select(picked, canTransform);
  }

  select(id, extra = false) {
    if (!this.editable) return;
    const entry = this.scene.level.entries.get(id);
    if (!entry) return;
    this.cancelPlacement();
    if (!extra) this.selection.clear();
    if (extra && this.selection.has(id)) this.selection.delete(id);
    else this.selection.add(id);
    this.room = entry.room;
    this.hierarchy.collapsed.delete(entry.room);
    this.refresh();
  }

  selectRoom(id) {
    if (!this.editable) return;
    this.cancelPlacement();
    this.selection.clear();
    this.room = id;
    this.refresh();
  }

  selectionBounds() {
    const bounds = new THREE.Box3();
    for (const { object } of this.selected()) {
      const item = new THREE.Box3().setFromObject(object);
      if (item.isEmpty()) item.setFromCenterAndSize(object.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(0.5, 0.5, 0.5));
      bounds.union(item);
    }
    return bounds;
  }

  focus() {
    if (!this.scene || this.sessions.mode === "play") return;
    const bounds = this.selectionBounds();
    if (bounds.isEmpty()) {
      const { x, z, width, depth, height } = this.scene.level.rooms[this.room];
      bounds.set(new THREE.Vector3(x - width / 2, 0, z), new THREE.Vector3(x + width / 2, height, z + depth));
    }
    this.view.frame(bounds);
  }

  pick(event) {
    if (!this.editable) return;
    if (this.placement) {
      this.updatePlacement(event);
      if (this.placement?.root.visible) this.place();
      return;
    }
    const hit = this.view.intersect(event);
    const id = this.scene.overlays.pick(this.view.raycaster.ray) ?? (hit && this.scene.level.rootOf(hit.object)?.id);
    if (id) this.select(id, event.shiftKey || event.metaKey || event.ctrlKey);
    else if (!event.shiftKey) this.selectRoom(this.room);
  }

  setMode(mode) {
    this.view.transform.setMode(mode);
    for (const button of this.shell.root.querySelectorAll("[data-mode]")) {
      button.setAttribute("aria-pressed", button.dataset.mode === mode);
    }
    this.refreshView();
  }

  commitDrag(next, previous) {
    const entry = this.selected()[0];
    const field = transformKeys[this.view.transform.mode];
    if (!entry || !next[field].some((value, index) => Math.abs(value - previous[field][index]) > 1e-8)) return;
    void this.patchObject(entry.id, { [field]: next[field] }, `${this.view.transform.mode} · ${entry.name}`).then?.((ok) => {
      if (!ok) {
        entry.object.position.fromArray(previous.position);
        entry.object.rotation.set(...previous.rotation, "XYZ");
        entry.object.scale.fromArray(previous.scale);
        this.scene.level.sync();
        this.refresh();
      }
    });
  }

  patchObject(id, values, label) {
    return this.commit(label, (draft) => objectPatch(draft, id, values));
  }

  patchRoom(id, values) {
    return this.commit(`Edit ${this.scene.level.rooms[id].name}`, (draft) => {
      Object.assign(draft.rooms[id] ??= {}, values);
    });
  }

  addRoom() {
    if (!this.editable) return;
    const id = roomID();
    const rooms = Object.entries(this.scene.level.rooms);
    const [lastID, last] = rooms.reduce((best, entry) => entry[1].z + entry[1].depth >= best[1].z + best[1].depth ? entry : best);
    const entryWidth = last.exitWidth || 1.1;
    const placed = { name: `Room ${rooms.length - 2}`, width: Math.max(6, entryWidth + 0.3), depth: 6, height: 3.2, thickness: 0.15,
      x: last.x, z: last.z + last.depth, entryWidth };
    return this.commit("Add room", (draft) => {
      draft.rooms[id] = placed;
      if (!last.exitWidth) (draft.rooms[lastID] ??= {}).exitWidth = entryWidth;
    }, [], id);
  }

  removeRoom(id) {
    if (!this.editable || Object.hasOwn(BASE_ROOMS, id) || !window.confirm("Delete this room and all of its placed objects?")) return;
    const entries = [...this.scene.level.entries.values()].filter((entry) => entry.room === id);
    const { x, z, entryWidth } = this.scene.level.rooms[id];
    const upstream = Object.entries(this.scene.level.rooms).find(([, room]) =>
      room.exitWidth && room.exitWidth === entryWidth && room.x === x && Math.abs(room.z + room.depth - z) < 1e-5);
    return this.commit("Delete room", (draft) => {
      delete draft.rooms[id];
      if (upstream) draft.rooms[upstream[0]].exitWidth = 0;
      for (const entry of entries) {
        if (!entry.placed && builtinObject(entry.id)?.room) {
          objectPatch(draft, entry.id, { room: undefined, parent: undefined, ...worldTransform(entry.object.matrixWorld) });
        } else delete draft.objects[entry.id];
      }
    }, [], "office");
  }

  children(id) {
    return Object.entries(this.doc.layout.objects).filter(([, patch]) => patch.parent === id).map(([child]) => child);
  }

  descendants(id) {
    return this.children(id).flatMap((child) => [child, ...this.descendants(child)]);
  }

  topSelected() {
    const roots = this.selected();
    const descendants = new Set(roots.flatMap(({ id }) => this.descendants(id)));
    return roots.filter(({ id }) => !descendants.has(id));
  }

  moveRoom(id, room) {
    return this.commit("Change room assignment", (draft) => {
      for (const child of [id, ...this.descendants(id)]) objectPatch(draft, child, { room });
    });
  }

  group() {
    if (!this.editable) return;
    const picked = this.topSelected();
    const room = picked[0]?.room ?? this.room;
    if (picked.some((entry) => entry.room !== room || entry.protection || this.scene.level.rootOf(entry.originalParent))) {
      this.message("Select movable objects from the same room to group them.");
      return;
    }
    const spec = this.scene.level.rooms[room];
    const center = new THREE.Vector3(spec.x, 0, spec.z + spec.depth / 2);
    if (picked.length) {
      center.set(0, 0, 0);
      for (const { object } of picked) center.add(object.getWorldPosition(new THREE.Vector3()));
      center.divideScalar(picked.length);
    }
    const inverse = new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z);
    const id = objectID();
    return this.commit("Group objects", (draft) => {
      draft.objects[id] = { kind: "group", room, category: "Groups", name: "Group", position: center.toArray() };
      for (const entry of picked) {
        objectPatch(draft, entry.id, { parent: id, ...worldTransform(inverse.clone().multiply(entry.object.matrixWorld)) });
      }
    }, [id], room);
  }

  ungroup(id) {
    const entry = this.scene.level.entries.get(id);
    if (!entry || entry.kind !== "group") return;
    const direct = this.children(id);
    const parent = this.doc.layout.objects[id]?.parent;
    const inverse = entry.object.parent.matrixWorld.clone().invert();
    return this.commit("Ungroup objects", (draft) => {
      for (const child of direct) {
        const object = this.scene.level.entries.get(child).object;
        objectPatch(draft, child, { parent, ...worldTransform(inverse.clone().multiply(object.matrixWorld)) });
      }
      delete draft.objects[id];
    }, direct);
  }

  duplicate() {
    if (!this.editable) return;
    const current = this.doc.layout.objects;
    const roots = this.topSelected().filter((entry) => ["model", "primitive", "light", "group"].includes(entry.kind) &&
      entry.protection !== "fixed");
    if (!roots.length) {
      this.message("Select a prop, light, primitive or group to duplicate.");
      return;
    }
    const selected = [];
    const copies = {};
    const add = (entry, parent, nested) => {
      const { object, kind, room, category } = entry;
      const id = objectID();
      const data = current[entry.id] ?? {};
      const pose = !parent && entry.originalParent !== this.scene.world.scene ? worldTransform(object.matrixWorld) : readTransform(object);
      if (!nested) pose.position[0] += 0.35;
      let asset = entry.asset;
      if (kind === "light" && !asset) asset = object.isSpotLight ? "spot" : object.isDirectionalLight ? "directional"
        : object.isPointLight ? "point" : "ambient";
      copies[id] = {
        kind, room, category, name: nested ? entry.name : `${entry.name.slice(0, 94)} copy`, ...pose,
        visible: entry.visible,
      };
      if (asset) copies[id].asset = asset;
      if (parent) copies[id].parent = parent;
      if (kind === "model" && (!entry.placed || entry.template)) copies[id].template = entry.template ?? entry.id;
      if (entry.meshes.length) copies[id].collision = entry.collision;
      for (const key of ["materials", "castShadow", "receiveShadow", "replacement"]) {
        if (data[key] !== undefined) copies[id][key] = data[key];
      }
      if (kind === "light") {
        copies[id].light = Object.fromEntries(Object.entries({ ...entry.defaultLight, ...data.light })
          .filter(([, value]) => value !== undefined));
        copies[id].castShadow = object.castShadow;
      }
      for (const child of this.children(entry.id)) add(this.scene.level.entries.get(child), id, true);
      return id;
    };
    for (const root of roots) selected.push(add(root, current[root.id]?.parent, false));
    return this.commit("Duplicate objects", (draft) => Object.assign(draft.objects, copies), selected);
  }

  remove() {
    if (!this.editable) return;
    const level = this.scene.level;
    const ids = this.topSelected().filter((entry) => !entry.protection)
      .flatMap(({ id }) => [id, ...this.descendants(id)]);
    if (!ids.length) {
      this.message("Select a removable object. Gameplay anchors and core architecture are protected.");
      return;
    }
    if (!window.confirm(`Delete ${ids.length === 1 ? level.entries.get(ids[0]).name : `${ids.length} objects`}? You can undo this.`)) return;
    return this.commit("Delete objects", (draft) => {
      for (const id of ids) {
        if (level.entries.get(id).placed) delete draft.objects[id];
        else objectPatch(draft, id, { removed: true, parent: undefined });
      }
    }, []);
  }

  async activateAsset(asset) {
    if (this.modelReplacement.active) return this.modelReplacement.choose(asset);
    if (!this.editable) return;
    if (asset.kind === "texture" || asset.kind === "material") {
      const entry = this.selected()[0];
      if (!entry?.slots.length) {
        this.message("Select an object with a material first.");
        return;
      }
      this.inspector.openSections.set("Materials", true);
      if (asset.kind === "material") return this.inspector.applyMaterial({ preset: asset.path }, entry);
      const slot = /normal/i.test(asset.name) ? "normalMap" : /roughness/i.test(asset.name) ? "roughnessMap" : "map";
      return this.inspector.applyMaterial({ [slot]: asset.path }, entry);
    }
    this.cancelPlacement();
    const ticket = this.placementTicket;
    const scene = this.scene;
    this.message(`Loading ${asset.name}…`);
    try {
      const shape = asset.kind === "light" ? "sphere" : asset.path;
      let root;
      if (asset.kind === "model" || asset.kind === "prop") {
        const template = scene.level.entries.get(asset.template)?.modelOptions;
        root = await loadModel(scene.world, {
          ...(template ?? { targetSize: 1 }), url: asset.path, x: 0, y: 0, z: 0, solid: false,
        });
      } else {
        root = createPrimitive(shape);
        root.material.dispose();
        if (asset.kind === "light") root.scale.setScalar(0.22);
        scene.world.scene.add(root);
      }
      const material = scene.world.own(new THREE.MeshBasicMaterial({
        color: "#78dfc3", opacity: 0.42, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      }));
      root.traverse((object) => {
        if (!object.isMesh) return;
        object.material = material;
        object.castShadow = false;
      });
      const placement = { root, asset, material, world: scene.world, groundOffset: asset.kind === "light" ? 0.05 : 0 };
      if (ticket !== this.placementTicket || !this.editable || scene !== this.scene) {
        this.disposePlacement(placement);
        return;
      }
      root.visible = false;
      this.placement = placement;
      this.refreshView();
      this.get("camera-hint").hidden = true;
      this.get("view-hint").hidden = false;
      this.get("view-hint").textContent = `Place ${asset.name} · click to confirm · Esc to cancel`;
      this.message(`Place ${asset.name}`);
    } catch (error) {
      if (ticket === this.placementTicket) this.message(`Asset could not be loaded: ${error.message}`);
    }
  }

  updatePlacement(event) {
    if (!this.placement || !this.editable) return;
    const { root, asset, groundOffset } = this.placement;
    if (!event) { root.visible = false; return; }
    const hit = this.view.intersect(event);
    const ground = this.get("ground-place").checked;
    const point = ground ? this.view.groundPoint() : hit?.point.clone() ?? this.view.groundPoint();
    root.visible = !!point;
    if (!point) return;
    const normal = ground || !hit?.face ? new THREE.Vector3(0, 1, 0)
      : hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld)).normalize();
    const step = this.get("snap").checked ? Number(this.get("move-snap").value) : 0;
    if (step > 0) {
      // Snap along the surface without moving the anchor through it.
      for (const axis of ["x", "y", "z"]) if (Math.abs(normal[axis]) < 0.35) point[axis] = Math.round(point[axis] / step) * step;
    }
    const template = this.scene.level.entries.get(asset.template)?.modelOptions;
    root.rotation.set(0, template?.rotation ?? 0, 0);
    if (this.get("normal-place").checked) {
      root.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal));
    }
    root.position.copy(point).addScaledVector(normal, groundOffset + 0.003);
    this.placement.room = Object.entries(this.scene.level.rooms).find(([, room]) =>
      Math.abs(point.x - room.x) <= room.width / 2 + room.thickness && point.z >= room.z &&
      point.z <= room.z + room.depth)?.[0] ?? this.room;
  }

  place() {
    const { root, asset, room } = this.placement;
    const id = objectID();
    const kind = asset.kind === "prop" ? "model" : asset.kind;
    const pose = readTransform(root);
    if (kind === "light") pose.scale = [1, 1, 1];
    const placed = {
      ...pose, kind, room, name: asset.name, category: kind === "light" ? "Lighting" : "Props", asset: asset.path,
    };
    if (asset.template) placed.template = asset.template;
    if (kind === "model" || kind === "primitive") placed.collision = asset.path !== "plane";
    this.cancelPlacement();
    this.hierarchy.collapsed.delete(room);
    return this.commit(`Place ${asset.name}`, (draft) => { draft.objects[id] = placed; }, [id], room);
  }

  disposePlacement({ root, asset, material, world }) {
    root.removeFromParent();
    world.release(material);
    if (asset.kind === "primitive" || asset.kind === "light") root.geometry.dispose();
    else disposeModelInstance(world, root);
  }

  cancelPlacement() {
    this.placementTicket += 1;
    if (!this.placement) return;
    this.disposePlacement(this.placement);
    this.placement = null;
    this.get("view-hint").hidden = true;
    this.get("camera-hint").hidden = false;
    this.refreshView();
  }

  setLighting(mode) {
    if (!this.scene) return;
    this.lighting = mode;
    this.applyLighting(this.scene, mode);
    if (this.modelReplacement.preview) this.applyLighting(this.modelReplacement.preview, mode);
    this.temporaryUntil = mode === "temporary" ? performance.now() + 5500 : 0;
  }

  applyLighting(scene, mode) {
    const { office: { power }, fill, beam, world } = scene;
    power.setFinalBlackout(mode === "permanent" || mode === "flashlight");
    power.setSupply(mode === "temporary" || power.finalBlackout ? 0 : 1);
    power.setFluorescent(1);
    fill.visible = mode === "full";
    beam.enabled = mode === "flashlight";
    beam.stopMalfunction();
    if (mode === "flicker") power.disturbCeiling();
    world.shadowsDirty = true;
  }

  frame = (time) => {
    const elapsed = Math.max(1, time - this.lastFrame);
    const delta = Math.min(elapsed / 1000, 0.08);
    this.lastFrame = time;
    this.frameTime = THREE.MathUtils.lerp(this.frameTime, elapsed, 0.08);
    const { scene, renderer } = this;
    const display = this.modelReplacement.preview ?? scene;
    renderer.info.reset();
    this.view.update(delta);
    if (this.sessions.game) this.sessions.frame(time, delta);
    else {
      const { office: { power }, world, beam } = display;
      if (this.lighting === "flicker") {
        const phase = Math.sin(time * 0.019) * Math.cos(time * 0.006);
        power.setFluorescent(phase > 0.38 ? 0.22 : 0.98);
      }
      if (this.temporaryUntil && time >= this.temporaryUntil) {
        this.get("lighting").value = "normal";
        this.setLighting("normal");
      }
      if (beam.enabled) beam.update(delta);
      power.updateEffects(delta);
      if (world.shadowsDirty) {
        renderer.shadowMap.needsUpdate = true;
        world.shadowsDirty = false;
      }
      this.view.render(this.modelReplacement.preview?.world.scene);
    }
    if (time >= this.frameStatsAt) {
      this.frameStatsAt = time + 450;
      const stats = assets.getStats();
      this.get("stats").textContent = `${renderStats(renderer, (this.sessions.game?.world ?? display.world).scene, this.frameTime)} · cache ${stats.models}M/${stats.textures}T/${stats.audio}A${stats.pending ? ` +${stats.pending} loading` : ""}`;
      const coord = this.view.camera.position.toArray().map((value) => value.toFixed(1)).join(", ");
      this.get("camera-readout").textContent = `${coord} · ${this.view.speed.toFixed(1)} m/s`;
      this.sessions.updateReport();
    }
  };

  bind(signal) {
    const action = (id, handler) => this.get(id).addEventListener("click", handler, { signal });
    action("undo", () => this.history());
    action("redo", () => this.history(true));
    action("save", () => this.save(false));
    action("save-all", () => this.save(true));
    action("revert", () => this.revert());
    action("export", () => this.export());
    action("import", () => { if (this.editable) this.get("layout-file").click(); });
    this.get("layout-file").onchange = ({ target }) => {
      void this.import(target.files[0]);
      target.value = "";
    };
    action("import-asset", () => {
      if (this.editable || this.modelReplacement.active) {
        if (this.modelReplacement.active) this.get("asset-file").accept = ".glb,.gltf";
        this.get("asset-file").click();
      }
    });
    this.get("asset-file").onchange = ({ target }) => {
      const file = target.files[0];
      target.value = "";
      const replace = this.modelReplacement.active;
      if (!file || (!this.editable && !replace)) return;
      if (replace && !/\.(glb|gltf)$/i.test(file.name)) {
        this.message("Choose a GLB or GLTF model for the replacement.");
        return;
      }
      if (!window.confirm(`Copy ${file.name} into the project's asset library?`)) return;
      void this.run(async () => {
        const imported = await importAsset(file);
        this.assets = await projectAssets();
        this.library.setAssets(this.assets, this.scene.level);
        this.library.filter = imported.kind;
        this.get("asset-search").value = imported.path.split("/").at(-1);
        this.library.render();
        if (replace && this.modelReplacement.active) {
          await this.modelReplacement.choose(this.library.assets.find((asset) => asset.path === imported.path));
          return;
        }
        this.refresh();
        this.message(`Imported ${imported.path}`);
      });
    };
    action("focus", () => this.focus());
    action("group", () => this.group());
    action("duplicate", () => this.duplicate());
    action("delete", () => this.remove());
    action("add-room", () => this.addRoom());
    for (const [id, panel] of [["play", this.sessions.playPanel], ["horror", this.sessions.horrorPanel]]) {
      action(id, () => {
        if (!this.scene || this.sessions.mode === "play") return;
        this.modelReplacement.close();
        this.sessions.show(panel);
      });
    }
    action("orbit", () => {
      this.view.orbit = !this.view.orbit;
      this.get("orbit").setAttribute("aria-pressed", this.view.orbit);
    });
    action("cutaway", () => {
      this.view.setCutaway(!this.view.cutaway);
      if (this.modelReplacement.preview) this.view.setCutaway(this.view.cutaway, this.modelReplacement.preview.level);
      this.get("cutaway").setAttribute("aria-pressed", this.view.cutaway);
      this.refreshView();
    });
    const updateSnap = () => {
      const snap = this.get("snap").checked;
      const value = (id) => snap && Number(this.get(id).value) > 0 ? Number(this.get(id).value) : null;
      this.view.transform.setTranslationSnap(value("move-snap"));
      const rotation = value("rotate-snap");
      this.view.transform.setRotationSnap(rotation === null ? null : THREE.MathUtils.degToRad(rotation));
      this.view.transform.setScaleSnap(value("scale-snap"));
    };
    for (const id of ["snap", "move-snap", "rotate-snap", "scale-snap"]) this.get(id).onchange = updateSnap;
    this.get("space").onchange = ({ target }) => this.view.transform.setSpace(target.value);
    this.get("view").onchange = ({ target }) => {
      this.view.projectionView(target.value);
      this.get("view-label").textContent = target.value.toUpperCase();
      this.refreshView();
    };
    this.get("lighting").onchange = ({ target }) => {
      if (this.sessions.game) target.value = this.lighting;
      else this.setLighting(target.value);
    };
    this.get("search").oninput = () => { if (this.scene) this.hierarchy.render(this.scene.level, this); };
    for (const button of this.shell.root.querySelectorAll("[data-mode]")) button.onclick = () => this.setMode(button.dataset.mode);
    for (const input of this.shell.root.querySelectorAll("[data-overlay]")) input.onchange = () => { if (this.scene) this.refresh(); };
    for (const id of ["hierarchy", "inspector"]) {
      action(`hide-${id}`, () => {
        this.get(`${id}-panel`).hidden = true;
        this.get(`show-${id}`).hidden = false;
      });
      action(`show-${id}`, () => {
        this.get(`${id}-panel`).hidden = false;
        this.get(`show-${id}`).hidden = true;
      });
    }
    action("hide-assets", () => {
      const closed = this.shell.root.classList.toggle("ed-assets-collapsed");
      this.get("assets").hidden = closed;
      this.get("hide-assets").textContent = closed ? "⌃" : "⌄";
      this.get("hide-assets").setAttribute("aria-label", closed ? "Expand asset library" : "Collapse asset library");
    });
    for (const splitter of this.shell.root.querySelectorAll("[data-resize]")) {
      splitter.onpointerdown = (event) => {
        event.preventDefault();
        splitter.setPointerCapture(event.pointerId);
      };
      splitter.onpointermove = (event) => {
        if (!splitter.hasPointerCapture(event.pointerId)) return;
        const side = splitter.dataset.resize;
        const rect = this.shell.root.getBoundingClientRect();
        const amount = side === "left" ? event.clientX - rect.left : side === "right" ? rect.right - event.clientX : rect.bottom - event.clientY - 29;
        const size = THREE.MathUtils.clamp(amount, side === "assets" ? 85 : 160, side === "assets" ? rect.height * 0.45 : rect.width * 0.35);
        this.shell.root.style.setProperty(side === "assets" ? "--asset-height" : `--${side}-width`, `${size}px`);
      };
    }
    document.addEventListener("pointerdown", (event) => {
      for (const menu of this.shell.root.querySelectorAll(".ed-menu[open]")) if (!menu.contains(event.target)) menu.open = false;
    }, { signal });
    window.addEventListener("keydown", (event) => this.shortcut(event), { capture: true, signal });
    window.addEventListener("beforeunload", (event) => {
      if (this.doc.dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    }, { signal });
    window.addEventListener("pagehide", (event) => { if (!event.persisted) this.dispose(); }, { signal });
  }

  shortcut(event) {
    const { code } = event;
    if (this.sessions.mode === "play") {
      if (code === "Escape" && event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.run(() => this.sessions.stop());
      }
      return;
    }
    if (!this.scene || isTyping(event.target) || event.repeat) return;
    if (code === "Escape") {
      event.preventDefault();
      if (this.view.navigating) this.view.cancelPointer();
      else if (this.modelReplacement.active) this.modelReplacement.close();
      else if (this.sessions.game) this.run(() => this.sessions.stop());
      else if (this.view.transform.dragging) this.view.cancelPointer();
      else if (this.placement) this.cancelPlacement();
      else {
        this.sessions.playPanel.hidden = this.sessions.horrorPanel.hidden = true;
        for (const menu of this.shell.root.querySelectorAll(".ed-menu[open]")) menu.open = false;
        this.selectRoom(this.room);
      }
      return;
    }
    if (this.view.navigating) return;
    if (event.metaKey || event.ctrlKey) {
      const actions = { KeyS: () => this.save(true), KeyD: () => this.duplicate(), KeyZ: () => this.history(event.shiftKey) };
      if (!actions[code]) return;
      event.preventDefault();
      actions[code]();
      return;
    }
    if (event.altKey) return;
    const modes = { KeyG: "translate", KeyR: "rotate", KeyS: "scale" };
    if (modes[code]) this.setMode(modes[code]);
    else if (code === "KeyF") this.focus();
    else if (code === "Delete" || code === "Backspace") this.remove();
    else return;
    event.preventDefault();
  }

  dispose() {
    this.renderer.setAnimationLoop(null);
    this.sessions.stop();
    this.modelReplacement.close(false);
    this.controller.abort();
    this.cancelPlacement();
    this.library.dispose();
    this.view.dispose();
    this.scene?.overlays.dispose();
    this.scene?.world.dispose();
    this.renderer.dispose();
  }
}

const shell = createShell();
try {
  const editor = new Editor(shell);
  await editor.start();
  window.levelEditor = {
    getLayout: () => structuredClone(editor.doc.layout),
    getSelection: () => [...editor.selection],
    getMode: () => editor.sessions.mode ?? "authoring",
    getCamera: () => ({
      position: editor.view.camera.position.toArray(), quaternion: editor.view.camera.quaternion.toArray(),
      target: editor.view.target.toArray(), speed: editor.view.speed, projection: editor.view.projection,
    }),
    getObject: (id) => {
      const level = editor.scene?.level;
      const entry = level?.entries.get(id);
      if (!entry) return null;
      const { object } = entry;
      const collider = level.world.colliderByObject.get(object);
      return {
        name: entry.name, room: entry.room, asset: entry.replacement?.settings.asset ?? entry.asset,
        originalAsset: entry.asset, link: entry.link,
        ...readTransform(object), worldPosition: object.getWorldPosition(new THREE.Vector3()).toArray(),
        visible: visibleInScene(object), collision: entry.collision,
        collider: collider && { min: collider.min.toArray(), max: collider.max.toArray() },
      };
    },
    get commands() { return editor.sessions.commands; },
  };
} catch (error) {
  shell.get("error").textContent = error.message;
  shell.get("error").hidden = false;
  console.error(error);
}
