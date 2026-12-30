import * as THREE from "three";

export class Door {
  constructor(world, model, audio) {
    this.world = world;
    this.model = model;
    this.audio = audio;

    this.isOpen = false;

    this.angle = 0;
    this.targetAngle = 0;
    this.openAngle = Math.PI / 2;
    this.speed = 3;
    this.locked = false;

    // Identify individual model components
    this.panel = model.getObjectByName("01_01_0");
    this.frame = model.getObjectByName("02_02_0");

    if (!this.panel || !this.frame) {
      throw new Error("Door panel or frame not found");
    }

    model.updateWorldMatrix(true, true);

    // Calculate bounds of only the door panel
    const bounds = new THREE.Box3().setFromObject(this.panel);

    // Create hinge
    this.hinge = new THREE.Group();

    this.hinge.position.set(
      bounds.min.x,
      bounds.min.y,
      (bounds.min.z + bounds.max.z) / 2,
    );

    // Keep hinge inside the original model hierarchy
    model.add(this.hinge);

    // Convert world position into model-local position
    model.worldToLocal(this.hinge.position);

    this.hinge.updateWorldMatrix(true, true);

    // Attach only the movable panel
    this.hinge.attach(this.panel);

    this.model.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });

    // Dynamic collider for the panel
    this.collider = world.addCollider(this.panel);
  }

  toggle() {
    if (this.locked) return;
    this.isOpen = !this.isOpen;

    this.targetAngle = this.isOpen ? this.openAngle : 0;

    this.audio.play("door", true);
  }

  update(delta) {
    if (Math.abs(this.angle - this.targetAngle) < 0.001) {
      return;
    }

    this.angle = THREE.MathUtils.damp(
      this.angle,
      this.targetAngle,
      this.speed,
      delta,
    );

    if (Math.abs(this.angle - this.targetAngle) < 0.001) {
      this.angle = this.targetAngle;
    }

    this.hinge.rotation.y = this.angle;

    this.hinge.updateWorldMatrix(true, true);

    // Update only the door panel collision
    this.collider.setFromObject(this.panel);
  }

  lock() {
    this.locked = true;
  }

  unlock() {
    this.locked = false;
  }
}
