import * as THREE from "three";

export const DOOR_MESHES = { panel: "01_01_0", frame: "02_02_0" };

export class Door {
  constructor(world, model) {
    this.world = world;
    this.fraction = 0;
    this.openAngle = Math.PI / 2;
    this.shake = 0;
    this.appliedAngle = 0;

    this.panel = model.getObjectByName(DOOR_MESHES.panel);
    this.frame = model.getObjectByName(DOOR_MESHES.frame);
    if (!this.panel || !this.frame) {
      throw new Error("Door panel or frame not found");
    }

    model.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(this.panel);
    this.hinge = new THREE.Group();
    this.hinge.position.set(bounds.min.x, bounds.min.y, (bounds.min.z + bounds.max.z) / 2);
    model.add(this.hinge);
    model.worldToLocal(this.hinge.position);
    this.hinge.updateWorldMatrix(true, true);
    this.hinge.attach(this.panel);

    this.collider = world.addCollider(this.panel);
    // Measure the actual panel and its swing, including hinge/panel depth.
    this.sweep = this.collider.clone();
    const sample = new THREE.Box3();
    for (let step = 1; step <= 12; step += 1) {
      this.hinge.rotation.y = this.openAngle * step / 12;
      this.hinge.updateWorldMatrix(true, true);
      this.sweep.union(sample.setFromObject(this.panel));
    }
    this.sweep.expandByScalar(0.04);
    this.hinge.rotation.y = 0;
    this.hinge.updateWorldMatrix(true, true);
  }

  get closed() {
    return this.fraction === 0;
  }

  setFraction(fraction) {
    this.fraction = THREE.MathUtils.clamp(fraction, 0, 1);
    this.applyPose();
  }

  setShake(angle) {
    this.shake = angle;
    this.applyPose();
  }

  applyPose() {
    const angle = this.fraction * this.openAngle + (this.closed ? this.shake : 0);
    if (angle === this.appliedAngle) return;
    this.appliedAngle = angle;
    this.hinge.rotation.y = angle;
    this.hinge.updateWorldMatrix(true, true);
    this.collider.setFromObject(this.panel);
    this.world.shadowsDirty = true;
  }

  clearToClose(playerBounds, corridorMargin = 0) {
    return playerBounds.min.z > this.sweep.max.z + corridorMargin && !this.sweep.intersectsBox(playerBounds);
  }
}
