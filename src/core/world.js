import * as THREE from "three";

export class World {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color("#161616");
    this.shadowsDirty = true;

    this.colliders = [];
    this.colliderByObject = new WeakMap();
    this.helpers = [];
    this.debug = false;
    this.ray = new THREE.Ray();
    this.hit = new THREE.Vector3();
  }

  box(width, height, depth, x, y, z, color, solid = false) {
    const geometry = new THREE.BoxGeometry(width, height, depth);

    const material = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.9,
    });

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
    mesh.updateWorldMatrix(true, true);

    const bounds = new THREE.Box3().setFromObject(mesh);

    this.colliders.push(bounds);
    this.colliderByObject.set(mesh, bounds);

    const helper = new THREE.Box3Helper(bounds, 0xff0000);

    helper.visible = this.debug;
    helper.material.depthTest = false;
    helper.renderOrder = 999;

    this.scene.add(helper);
    this.helpers.push(helper);

    return bounds;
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

  toggleDebug() {
    this.debug = !this.debug;

    this.helpers.forEach((helper) => {
      helper.visible = this.debug;
    });
  }
}
