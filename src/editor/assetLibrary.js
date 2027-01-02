import * as THREE from "three";
import { assets } from "../core/assetManager.js";
import { LIGHTS, MATERIALS, PRIMITIVES } from "../data/levelSchema.js";
import { createPrimitive } from "../rooms/level.js";
import { element } from "./shell.js";

const filters = [
  ["all", "All"], ["model", "Models"], ["prop", "Props"], ["primitive", "Primitives"],
  ["texture", "Textures"], ["material", "Materials"], ["light", "Lights"],
];
const titles = { model: "Model", prop: "Reusable prop", primitive: "Primitive", texture: "Texture", material: "Material", light: "Light" };
const label = (value) => value.replace(/[-_]/g, " ").replace(/^\w/, (char) => char.toUpperCase());
const nameOf = (path) => label(path.split("/").at(-2) === "imported"
  ? path.split("/").at(-1).replace(/-[0-9a-f]{8}(?:-[0-9a-f]+){4}\.\w+$/i, "")
  : path.split("/").at(-1).replace(/\.\w+$/, ""));

class Thumbnails {
  constructor(renderer) {
    this.renderer = renderer;
    this.target = new THREE.WebGLRenderTarget(144, 84, { colorSpace: THREE.SRGBColorSpace });
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#25303a");
    this.camera = new THREE.PerspectiveCamera(36, 144 / 84, 0.02, 150);
    this.scene.add(new THREE.HemisphereLight("#e7f0ff", "#819086", 2.4));
    const key = new THREE.DirectionalLight("#ffe5bf", 2.8);
    key.position.set(4, 6, 3);
    this.scene.add(key);
    this.canvas = document.createElement("canvas");
    this.canvas.width = 144;
    this.canvas.height = 84;
    this.context = this.canvas.getContext("2d");
    this.pixels = new Uint8Array(144 * 84 * 4);
    this.cache = new Map();
    this.queue = Promise.resolve();
    this.disposed = false;
  }

  get(asset) {
    const key = `${asset.kind === "prop" ? "model" : asset.kind}:${asset.path}`;
    if (!this.cache.has(key)) {
      const result = this.queue.then(() => this.make(asset));
      this.queue = result.catch(() => null);
      this.cache.set(key, result);
    }
    return this.cache.get(key);
  }

  async make(asset) {
    if (this.disposed) return null;
    const { renderer, scene, camera, target, context } = this;
    let model;
    let primitive = false;
    if (asset.kind === "primitive") {
      model = createPrimitive(asset.path);
      primitive = true;
    } else if (asset.kind === "model" || asset.kind === "prop") {
      const { scene: clone } = await assets.loadModel(asset.path);
      model = clone;
    } else return null;
    try {
      if (this.disposed) return null;
      const bounds = new THREE.Box3().setFromObject(model);
      if (bounds.isEmpty()) return null;
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const distance = Math.max(size.x, size.y, size.z) * 1.75;
      camera.near = Math.max(0.0001, distance / 800);
      camera.far = distance * 8 + 1;
      camera.updateProjectionMatrix();
      camera.position.copy(center).addScaledVector(new THREE.Vector3(0.65, 0.48, 1).normalize(), distance);
      camera.lookAt(center);
      scene.add(model);
      const previous = renderer.getRenderTarget();
      const shadowUpdate = renderer.shadowMap.needsUpdate;
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, 144, 84, this.pixels);
      } finally {
        renderer.setRenderTarget(previous);
        renderer.shadowMap.needsUpdate = shadowUpdate;
      }
      const image = context.createImageData(144, 84);
      for (let y = 0; y < 84; y++) {
        const start = (83 - y) * 144 * 4;
        image.data.set(this.pixels.subarray(start, start + 144 * 4), y * 144 * 4);
      }
      context.putImageData(image, 0, 0);
      return this.canvas.toDataURL();
    } finally {
      model.removeFromParent();
      if (primitive) {
        model.geometry.dispose();
        model.material.dispose();
      } else model.traverse((child) => { if (child.isSkinnedMesh) child.skeleton.dispose(); });
    }
  }

  dispose() {
    this.disposed = true;
    this.target.dispose();
    this.cache.clear();
  }
}

export class AssetLibrary {
  constructor(shell, renderer, activate, signal) {
    this.list = shell.get("assets");
    this.search = shell.get("asset-search");
    this.activate = activate;
    this.filter = "all";
    this.thumbnails = new Thumbnails(renderer);
    this.thumbs = new WeakMap();
    this.observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const image = entry.target;
        this.observer.unobserve(image);
        this.thumbnails.get(this.thumbs.get(image)).then((url) => {
          if (url) image.src = url;
        }).catch(() => {});
      }
    }, { root: this.list, rootMargin: "0px 110px" });
    this.filters = filters.map(([id, title]) => {
      const button = element("button", title);
      button.onclick = () => {
        this.filter = id;
        this.render();
      };
      shell.get("asset-filters").append(button);
      return { id, button };
    });
    this.search.addEventListener("input", () => this.render(), { signal });
  }

  setAssets(project, level) {
    const props = [...level.entries.values()].filter((entry) => entry.modelOptions && !entry.placed).map((entry) => ({
      kind: "prop", path: entry.asset, name: entry.name, template: entry.id,
    }));
    this.assets = [
      ...project.map((asset) => ({ ...asset, name: nameOf(asset.path) })),
      ...props.sort((a, b) => a.name.localeCompare(b.name)),
      ...PRIMITIVES.map((path) => ({ kind: "primitive", path, name: label(path) })),
      ...MATERIALS.map((path) => ({ kind: "material", path, name: label(path) })),
      ...LIGHTS.map((path) => ({ kind: "light", path, name: `${label(path)} light` })),
    ];
    this.render();
  }

  pickModel(enabled) {
    this.modelPicker = enabled;
    if (enabled) this.filter = "model";
    this.render();
  }

  render() {
    this.observer.disconnect();
    for (const { id, button } of this.filters) {
      button.disabled = !!this.modelPicker && !["all", "model", "prop"].includes(id);
      button.setAttribute("aria-pressed", id === this.filter);
    }
    const term = this.search.value.trim().toLowerCase();
    const matches = (this.assets ?? []).filter((asset) => (!this.modelPicker || ["model", "prop"].includes(asset.kind)) &&
      (this.filter === "all" || asset.kind === this.filter) &&
      `${asset.name} ${asset.path}`.toLowerCase().includes(term));
    this.list.replaceChildren();
    for (const asset of matches) {
      const { kind, path, name } = asset;
      const card = element("button", null, { title: `${titles[kind]} · ${path}`, "aria-label": `${name} · ${titles[kind]}` });
      const thumb = element("span", kind === "light" ? "✦" : "◇", { class: "ed-thumb" });
      const image = element("img", null, { alt: "", loading: "lazy" });
      if (kind === "texture" || kind === "material") {
        const maps = { concrete: "wall", floor: "floor", ceiling: "ceiling" };
        image.src = assets.resolveURL(kind === "texture" ? path : `assets/textures/${maps[path]}/color.jpg`);
        thumb.append(image);
      } else if (kind !== "light") {
        thumb.append(image);
        this.thumbs.set(image, asset);
        this.observer.observe(image);
      }
      const text = element("span", null, { class: "ed-asset-title" });
      text.append(element("strong", name), element("small", titles[kind]));
      card.append(thumb, text);
      card.onclick = () => this.activate(asset);
      this.list.append(card);
    }
    if (!matches.length) this.list.append(element("p", "No matching assets.", { class: "ed-empty" }));
  }

  dispose() {
    this.observer.disconnect();
    this.thumbnails.dispose();
  }
}
