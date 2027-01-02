import * as THREE from "three";

export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#161616");
    this.shadowsDirty = true;

    this.colliders = [];
    this.colliderByObject = new WeakMap();
    this.colliderSources = new WeakMap();
    this.helperByObject = new WeakMap();
    this.helpers = [];
    this.debug = false;
    this.ray = new THREE.Ray();
    this.hit = new THREE.Vector3();
    this.resources = new Set();
  }

  own(resource) {
    this.resources.add(resource);
    return resource;
  }

  release(resource) {
    if (this.resources.delete(resource)) resource.dispose();
  }

  box(width, height, depth, x, y, z, color, solid = false) {
    const geometry = this.own(new THREE.BoxGeometry(width, height, depth));

    const material = this.own(new THREE.MeshStandardMaterial({
      color,
      roughness: 0.9,
    }));

    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    this.scene.add(mesh);

    if (solid) {
      this.addCollider(mesh);
    }

    return mesh;
  }

  addCollider(mesh) {
    const existing = this.colliderByObject.get(mesh);
    if (existing) {
      this.setCollision(mesh, true);
      return existing;
    }
    mesh.updateWorldMatrix(true, true);

    const bounds = this.measureCollider(mesh, new THREE.Box3());

    this.colliders.push(bounds);
    this.colliderByObject.set(mesh, bounds);

    const helper = new THREE.Box3Helper(bounds, 0xff0000);

    helper.visible = this.debug;
    helper.material.depthTest = false;
    helper.renderOrder = 999;

    this.scene.add(helper);
    this.helpers.push(helper);
    this.helperByObject.set(mesh, helper);
    this.own(helper);

    return bounds;
  }

  setColliderSource(object, source) {
    this.colliderSources.set(object, source);
    this.updateCollider(object);
  }

  measureCollider(object, bounds) {
    const source = this.colliderSources.get(object);
    if (!source) return bounds.setFromObject(object);
    object.updateWorldMatrix(true, false);
    return source(object.matrixWorld, bounds);
  }

  updateCollider(object) {
    const bounds = this.colliderByObject.get(object);
    if (bounds) this.measureCollider(object, bounds);
  }

  setCollision(object, enabled) {
    const bounds = this.colliderByObject.get(object);
    if (!bounds) {
      if (enabled) this.addCollider(object);
      return;
    }
    const index = this.colliders.indexOf(bounds);
    if (enabled && index === -1) this.colliders.push(bounds);
    if (!enabled && index !== -1) this.colliders.splice(index, 1);
    const helper = this.helperByObject.get(object);
    helper.userData.disabled = !enabled;
    helper.visible = this.debug && enabled;
  }

  removeCollider(object) {
    const helper = this.helperByObject.get(object);
    if (!helper) return;
    this.setCollision(object, false);
    helper.removeFromParent();
    this.release(helper);
    this.helpers.splice(this.helpers.indexOf(helper), 1);
    this.colliderByObject.delete(object);
    this.helperByObject.delete(object);
  }

  isObstructed(from, to, clearance = 0.03) {
    this.ray.origin.copy(from);
    this.ray.direction.subVectors(to, from);
    const maxDistance = this.ray.direction.length() - clearance;
    this.ray.direction.normalize();

    for (const bounds of this.colliders) {
      if (bounds.containsPoint(from)) continue;
      if (this.ray.intersectBox(bounds, this.hit) && from.distanceTo(this.hit) < maxDistance) return true;
    }
    return false;
  }

  toggleDebug(enabled = !this.debug) {
    this.debug = enabled;
    this.helpers.forEach((helper) => {
      helper.visible = this.debug && !helper.userData.disabled;
    });
  }

  dispose() {
    for (const resource of this.resources) resource.dispose();
    this.resources.clear();
    this.scene.clear();
    this.colliders.length = 0;
    this.helpers.length = 0;
  }
}
