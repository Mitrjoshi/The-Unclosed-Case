import * as THREE from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutlinePass } from "three/addons/postprocessing/OutlinePass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { readTransform, visibleInScene } from "../rooms/level.js";
import { isTyping } from "./shell.js";

const flightKeys = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyE", "ShiftLeft", "ShiftRight"]);
const up = new THREE.Vector3(0, 1, 0);
const orthoViews = {
  top: { direction: [0, 1, 0], up: [0, 0, -1] },
  front: { direction: [0, 0, 1], up: [0, 1, 0] },
  side: { direction: [1, 0, 0], up: [0, 1, 0] },
};

export class EditorViewport {
  constructor(renderer, container, callbacks, signal) {
    this.renderer = renderer;
    this.container = container;
    this.callbacks = callbacks;
    this.canvas = renderer.domElement;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute("aria-label", "3D level editor viewport");
    container.prepend(this.canvas);
    this.perspective = new THREE.PerspectiveCamera(66, 1, 0.04, 180);
    this.perspective.position.set(0.45, 1.67, 2.45);
    this.target = new THREE.Vector3(-1.25, 1.33, -1.8);
    this.perspective.lookAt(this.target);
    this.ortho = new THREE.OrthographicCamera(-6, 6, 6, -6, 0.02, 300);
    this.camera = this.perspective;
    this.projection = "perspective";
    this.orthoHeight = 9;
    this.speed = 3;
    this.keys = new Set();
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 180;
    this.cursor = new THREE.Vector2();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.offset = new THREE.Vector3();
    this.spherical = new THREE.Spherical();
    this.euler = new THREE.Euler(0, 0, 0, "YXZ");
    this.ground = new THREE.Plane(up, 0);
    this.transform = new TransformControls(this.camera, this.canvas);
    // The viewport routes gestures to either the camera or the gizmo. The
    // addon's DOM handlers would also capture middle and right mouse presses.
    this.transform.disconnect();
    this.transform.size = 0.8;
    this.transform.setMode("translate");
    this.gizmo = this.transform.getHelper();
    this.transform.addEventListener("mouseDown", () => {
      this.beforeDrag = readTransform(this.transform.object);
      callbacks.dragStart();
    });
    this.transform.addEventListener("objectChange", () => {
      const object = this.transform.object;
      if (this.transform.mode === "scale" && this.transform.dragging) {
        if (callbacks.uniformScale()) {
          const axis = this.transform.axis?.toLowerCase();
          object.scale.setScalar(object.scale[axis] ?? object.scale.x);
        }
        object.scale.clampScalar(0.01, 100);
      }
      this.level.sync();
      callbacks.drag();
    });
    this.transform.addEventListener("mouseUp", () => {
      if (!this.beforeDrag) return;
      const previous = this.beforeDrag;
      this.beforeDrag = null;
      callbacks.dragEnd(readTransform(this.transform.object), previous);
    });

    this.composer = new EffectComposer(renderer);
    this.renderPass = new RenderPass(new THREE.Scene(), this.camera);
    this.outline = new OutlinePass(new THREE.Vector2(1, 1), this.renderPass.scene, this.camera);
    this.outline.edgeStrength = 4.2;
    this.outline.edgeThickness = 1;
    this.outline.visibleEdgeColor.set("#86ffe0");
    this.outline.hiddenEdgeColor.set("#42776e");
    this.output = new OutputPass();
    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.outline);
    this.composer.addPass(this.output);

    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
    this.canvas.addEventListener("pointerdown", this.down, { signal });
    this.canvas.addEventListener("pointermove", this.move, { signal });
    this.canvas.addEventListener("pointerup", this.up, { signal });
    this.canvas.addEventListener("pointercancel", this.cancelPointer, { signal });
    this.canvas.addEventListener("lostpointercapture", () => {
      if (document.pointerLockElement !== this.canvas) this.cancelPointer();
    }, { signal });
    this.canvas.addEventListener("blur", this.cancelPointer, { signal });
    this.canvas.addEventListener("pointerleave", () => callbacks.hover(null), { signal });
    this.canvas.addEventListener("wheel", this.wheel, { passive: false, signal });
    window.addEventListener("keydown", (event) => {
      if (!this.flying || isTyping(event.target) || !flightKeys.has(event.code)) return;
      if (!event.metaKey && (!event.ctrlKey || this.pointer.secondaryClick)) this.keys.add(event.code);
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal });
    window.addEventListener("keyup", (event) => this.keys.delete(event.code), { signal });
    window.addEventListener("mouseup", (event) => {
      if (this.navigating && !(event.buttons & this.pointer.buttonMask)) this.cancelPointer();
    }, { signal });
    window.addEventListener("blur", this.cancelPointer, { signal });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.cancelPointer();
    }, { signal });
    document.addEventListener("pointerlockchange", this.lockChanged, { signal });
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(container);
    this.resize();
  }

  use(level) {
    this.level = level;
    level.world.scene.add(this.gizmo);
    this.renderPass.scene = this.outline.renderScene = level.world.scene;
    this.setCutaway(this.cutaway);
  }

  resize() {
    const width = Math.max(2, this.canvas.clientWidth || this.container.clientWidth);
    const height = Math.max(2, this.canvas.clientHeight || this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.composer.setSize(width, height);
    this.perspective.aspect = width / height;
    this.perspective.updateProjectionMatrix();
    this.updateOrthoSize();
    this.callbacks.resize(width, height);
  }

  updateOrthoSize() {
    const half = this.orthoHeight / 2;
    this.ortho.top = half;
    this.ortho.bottom = -half;
    this.ortho.left = -half * this.perspective.aspect;
    this.ortho.right = half * this.perspective.aspect;
    this.ortho.updateProjectionMatrix();
  }

  projectionView(projection) {
    this.cancelPointer();
    this.projection = projection;
    this.camera = projection === "perspective" ? this.perspective : this.ortho;
    this.transform.camera = this.camera;
    this.renderPass.camera = this.outline.renderCamera = this.camera;
    if (projection !== "perspective") this.aimOrtho();
    this.setCutaway(this.cutaway);
  }

  aimOrtho() {
    const view = orthoViews[this.projection];
    if (!view) return;
    this.ortho.up.fromArray(view.up);
    this.ortho.position.fromArray(view.direction).multiplyScalar(120).add(this.target);
    this.ortho.lookAt(this.target);
  }

  setCutaway(enabled, level = this.level) {
    this.cutaway = enabled;
    for (const entry of level?.entries.values() ?? []) {
      if (entry.id.endsWith(".ceiling")) entry.object.traverse((object) => object.layers.set(1));
      if (/\.wall-entry-/.test(entry.id) || entry.id === "office.door" || entry.id.startsWith("office.trim-entry-")) {
        entry.object.traverse((object) => object.layers.set(2));
      }
      if (entry.id.endsWith(".wall-right") || entry.id === "office.trim-right") entry.object.traverse((object) => object.layers.set(3));
    }
    this.camera.layers.enableAll();
    if (enabled || this.projection === "top") this.camera.layers.disable(1);
    if (this.projection === "front") this.camera.layers.disable(2);
    if (this.projection === "side") this.camera.layers.disable(3);
    if (level) level.world.shadowsDirty = true;
  }

  select(entries, transformable) {
    this.outline.selectedObjects = entries.filter(({ object, kind }) =>
      !["marker", "light", "group"].includes(kind) && visibleInScene(object) && this.camera.layers.test(object.layers))
      .map((entry) => entry.object);
    if (transformable && entries.length === 1 && this.enabled) this.transform.attach(entries[0].object);
    else this.transform.detach();
  }

  setInteractive(enabled) {
    this.cancelPointer();
    this.enabled = enabled;
    this.transform.enabled = enabled;
    if (!enabled) this.transform.detach();
  }

  get flying() {
    return this.pointer?.mode === "fly";
  }

  get navigating() {
    return ["fly", "pan", "orbit"].includes(this.pointer?.mode);
  }

  startPerspective() {
    if (this.projection === "perspective") return;
    const direction = this.ortho.getWorldDirection(this.forward);
    const distance = this.orthoHeight / (2 * Math.tan(THREE.MathUtils.degToRad(this.perspective.fov) / 2));
    this.perspective.position.copy(this.target).addScaledVector(direction, -distance);
    this.perspective.quaternion.copy(this.ortho.quaternion);
    this.projectionView("perspective");
    this.callbacks.projectionChanged("perspective");
  }

  lockChanged = () => {
    if (!this.flightLock) return;
    if (document.pointerLockElement === this.canvas) {
      this.flightLock.acquired = true;
      this.flightLock.cleanup();
      if (!this.flying) document.exitPointerLock();
    } else if (this.flightLock.acquired) {
      this.flightLock = null;
      this.cancelPointer();
    }
  };

  requestFlightLock(event) {
    if (!event.isTrusted || !this.canvas.requestPointerLock || this.flightLock) return;
    const lock = this.flightLock = { acquired: false };
    const failed = () => { if (this.flightLock === lock) this.flightLock = null; };
    document.addEventListener("pointerlockerror", failed, { once: true });
    lock.cleanup = () => document.removeEventListener("pointerlockerror", failed);
    try {
      this.canvas.requestPointerLock()?.catch(() => { lock.cleanup(); failed(); });
    } catch {
      lock.cleanup();
      failed();
    }
  }

  pointerCoords(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / rect.width * 2 - 1,
      y: -(event.clientY - rect.top) / rect.height * 2 + 1,
      button: event.button,
    };
  }

  down = (event) => {
    if (!this.enabled || document.pointerLockElement || !this.level || this.pointer) return;
    if (![0, 1, 2].includes(event.button)) return;
    const secondaryClick = event.button === 0 && event.ctrlKey && /Mac/i.test(navigator.platform);
    const fly = event.button === 2 || secondaryClick;
    const pan = event.button === 1 || (event.button === 0 && event.altKey && event.shiftKey);
    const orbit = event.button === 0 && (event.altKey || this.orbit);
    let mode = fly ? "fly" : pan ? "pan" : orbit ? "orbit" : "click";
    event.preventDefault();
    this.canvas.focus({ preventScroll: true });
    if (mode === "fly" || mode === "orbit") this.startPerspective();
    if (mode === "click") {
      const point = this.pointerCoords(event);
      this.transform.pointerHover(point);
      this.transform.pointerDown(point);
      if (this.transform.dragging) mode = "gizmo";
    }
    this.pointer = {
      id: event.pointerId, x: event.clientX, y: event.clientY, distance: 0, mode, secondaryClick,
      buttonMask: [1, 4, 2][event.button], selectOnClick: !event.altKey && !fly && !pan,
    };
    this.canvas.setPointerCapture(event.pointerId);
    if (this.navigating) {
      this.canvas.style.cursor = "grabbing";
      this.transform.enabled = false;
      this.transform.axis = null;
      this.callbacks.hover(null);
    }
    if (fly) {
      this.euler.setFromQuaternion(this.camera.quaternion, "YXZ");
      // Control-click also supports the macOS trackpad's secondary-click
      // gesture; pointer capture is enough when the browser declines a lock.
      if (!secondaryClick) this.requestFlightLock(event);
    } else if (mode === "orbit") {
      const pivot = this.callbacks.orbitPivot();
      if (pivot && pivot.distanceToSquared(this.camera.position) > 0.001) this.target.copy(pivot);
    }
  };

  move = (event) => {
    if (!this.enabled || !this.level) return;
    const pointer = this.pointer;
    if (!pointer || pointer.mode === "click") {
      this.transform.pointerHover(this.pointerCoords(event));
      this.callbacks.hover(event);
    }
    if (!pointer || pointer.id !== event.pointerId) return;
    if (!(event.buttons & pointer.buttonMask)) {
      if (this.navigating) this.cancelPointer();
      return;
    }
    if (pointer.mode === "gizmo") {
      this.transform.pointerMove(this.pointerCoords(event));
      return;
    }
    const locked = document.pointerLockElement === this.canvas;
    const dx = locked ? event.movementX : event.clientX - pointer.x;
    const dy = locked ? event.movementY : event.clientY - pointer.y;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    pointer.distance += Math.hypot(dx, dy);
    if (pointer.mode === "fly") {
      this.euler.y -= dx * 0.003;
      this.euler.x = THREE.MathUtils.clamp(this.euler.x - dy * 0.003, -1.55, 1.55);
      this.camera.quaternion.setFromEuler(this.euler);
      const pivotDistance = Math.max(1.5, this.target.distanceTo(this.camera.position));
      this.target.copy(this.camera.position).addScaledVector(this.camera.getWorldDirection(this.forward), pivotDistance);
    } else if (pointer.mode === "orbit") {
      this.spherical.setFromVector3(this.offset.subVectors(this.camera.position, this.target));
      this.spherical.theta -= dx * 0.006;
      this.spherical.phi -= dy * 0.006;
      this.spherical.makeSafe();
      this.camera.position.copy(this.target).add(this.offset.setFromSpherical(this.spherical));
      this.camera.lookAt(this.target);
    } else if (pointer.mode === "pan") {
      this.camera.updateMatrixWorld();
      const viewHeight = this.camera === this.ortho ? this.orthoHeight
        : 2 * Math.max(0.25, this.target.distanceTo(this.camera.position)) *
          Math.tan(THREE.MathUtils.degToRad(this.perspective.fov) / 2);
      const factor = viewHeight / this.canvas.clientHeight;
      this.right.setFromMatrixColumn(this.camera.matrixWorld, 0).multiplyScalar(-dx * factor);
      this.forward.setFromMatrixColumn(this.camera.matrixWorld, 1).multiplyScalar(dy * factor);
      this.target.add(this.right).add(this.forward);
      this.camera.position.add(this.right).add(this.forward);
    }
  };

  up = (event) => {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (pointer.mode === "gizmo") this.transform.pointerUp(this.pointerCoords(event));
    this.cancelPointer();
    if (event.button === 0 && pointer.selectOnClick && pointer.mode !== "gizmo" && pointer.distance < 5) this.callbacks.click(event);
  };

  cancelPointer = () => {
    const previous = this.pointer;
    this.pointer = null;
    this.keys.clear();
    if (this.transform.dragging) {
      if (this.transform.object) this.transform.reset();
      this.transform.pointerUp(null);
    }
    if (previous && this.canvas.hasPointerCapture(previous.id)) this.canvas.releasePointerCapture(previous.id);
    if (this.flightLock && document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.canvas.style.cursor = "";
    this.transform.enabled = this.enabled;
  };

  wheel = (event) => {
    if (!this.enabled) return;
    event.preventDefault();
    const scroll = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1);
    const factor = Math.exp(THREE.MathUtils.clamp(scroll, -200, 200) * 0.002);
    if (this.flying) {
      this.speed = THREE.MathUtils.clamp(this.speed / factor, 0.25, 35);
    } else if (this.projection !== "perspective") {
      this.orthoHeight = THREE.MathUtils.clamp(this.orthoHeight * factor, 0.4, 180);
      this.updateOrthoSize();
    } else {
      this.offset.subVectors(this.camera.position, this.target);
      this.offset.setLength(THREE.MathUtils.clamp(this.offset.length() * factor, 0.25, 120));
      this.camera.position.copy(this.target).add(this.offset);
    }
  };

  update(delta) {
    if (!this.flying || !this.keys.size || document.activeElement !== this.canvas || document.hidden) return;
    const { camera, keys, forward, right, offset } = this;
    const enhanced = keys.has("ShiftLeft") || keys.has("ShiftRight");
    camera.getWorldDirection(forward);
    right.crossVectors(forward, up).normalize();
    const axis = (positive, negative) => Number(keys.has(positive)) - Number(keys.has(negative));
    offset.copy(forward).multiplyScalar(axis("KeyW", "KeyS")).addScaledVector(right, axis("KeyD", "KeyA"));
    offset.y += axis("KeyE", "KeyQ");
    offset.normalize().multiplyScalar(this.speed * (enhanced ? 2.75 : 1) * delta);
    camera.position.add(offset);
    this.target.add(offset);
  }

  frame(bounds) {
    if (bounds.isEmpty()) return;
    const size = bounds.getSize(new THREE.Vector3());
    bounds.getCenter(this.target);
    if (this.projection !== "perspective") {
      this.orthoHeight = Math.max(size.y, size.z, size.x / Math.min(1, this.perspective.aspect), 0.6) * 1.35;
      this.aimOrtho();
      this.updateOrthoSize();
      return;
    }
    const distance = Math.max(0.7, size.length() * 0.95 / Math.min(1, this.perspective.aspect));
    this.camera.getWorldDirection(this.forward);
    this.camera.position.copy(this.target).addScaledVector(this.forward, -distance);
    this.camera.lookAt(this.target);
  }

  intersect(event) {
    const rect = this.canvas.getBoundingClientRect();
    this.cursor.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    this.camera.updateMatrixWorld();
    this.raycaster.layers.mask = this.camera.layers.mask;
    this.raycaster.setFromCamera(this.cursor, this.camera);
    const roots = [...this.level.entries.values()].filter((entry) => entry.meshes?.length && visibleInScene(entry.object))
      .map((entry) => entry.object);
    return this.raycaster.intersectObjects(roots, true).find((hit) => {
      const material = Array.isArray(hit.object.material) ? hit.object.material[hit.face?.materialIndex ?? 0] : hit.object.material;
      return material?.visible && visibleInScene(hit.object);
    });
  }

  groundPoint() {
    return this.raycaster.ray.intersectPlane(this.ground, new THREE.Vector3());
  }

  render(previewScene) {
    if (previewScene) this.renderer.render(previewScene, this.camera);
    else if (this.outline.selectedObjects.length) this.composer.render();
    else this.renderer.render(this.level.world.scene, this.camera);
  }

  dispose() {
    this.cancelPointer();
    this.flightLock?.cleanup();
    this.resizer.disconnect();
    this.transform.dispose();
    this.gizmo.removeFromParent();
    this.outline.dispose();
    this.output.dispose();
    this.composer.dispose();
  }
}
