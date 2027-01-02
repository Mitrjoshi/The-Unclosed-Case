import * as THREE from "three";
import { PointerLockControls } from "three/addons/controls/PointerLockControls.js";

export class Player {
  constructor(camera, renderer, world) {
    this.camera = camera;
    this.world = world;

    this.speed = 3;

    this.velocity = new THREE.Vector3();

    this.acceleration = 12;
    this.deceleration = 18;

    this.radius = 0.25;
    this.height = 1.7;
    this.collisionEnabled = true;

    this.keys = {};

    camera.position.set(0, this.height, 1.5);

    this.controls = new PointerLockControls(camera, renderer.domElement);
    this.bounds = new THREE.Box3();
    this.forward = new THREE.Vector3();
    this.right = new THREE.Vector3();
    this.movement = new THREE.Vector3();
    this.nextPosition = new THREE.Vector3();
  }

  clearMovement() {
    this.keys = {};
    this.velocity.set(0, 0, 0);
  }

  getBounds(position = this.camera.position) {
    this.bounds.min.set(position.x - this.radius, position.y - this.height + 0.05, position.z - this.radius);
    this.bounds.max.set(position.x + this.radius, position.y + 0.1, position.z + this.radius);
    return this.bounds;
  }

  collides(position) {
    const bounds = this.getBounds(position);
    return this.world.colliders.some((collider) => collider.intersectsBox(bounds));
  }

  update(delta) {
    const { forward, right, movement, nextPosition } = this;

    this.camera.getWorldDirection(forward);

    forward.y = 0;
    forward.normalize();

    right.crossVectors(forward, this.camera.up).normalize();
    movement.set(0, 0, 0);

    if (this.keys.KeyW) movement.add(forward);
    if (this.keys.KeyS) movement.sub(forward);
    if (this.keys.KeyD) movement.add(right);
    if (this.keys.KeyA) movement.sub(right);

    const moving = movement.lengthSq() > 0;

    if (moving) {
      movement.normalize().multiplyScalar(this.speed);
    }

    // Smooth acceleration and deceleration
    const rate = moving ? this.acceleration : this.deceleration;

    this.velocity.lerp(movement, 1 - Math.exp(-rate * delta));

    // Prevent tiny residual movements
    if (!moving && this.velocity.lengthSq() < 0.0025) {
      this.velocity.set(0, 0, 0);
    }

    // X-axis collision
    nextPosition.copy(this.camera.position);
    nextPosition.x += this.velocity.x * delta;

    if (!this.collisionEnabled || !this.collides(nextPosition)) {
      this.camera.position.x = nextPosition.x;
    } else {
      this.velocity.x = 0;
    }

    // Z-axis collision
    nextPosition.copy(this.camera.position);
    nextPosition.z += this.velocity.z * delta;

    if (!this.collisionEnabled || !this.collides(nextPosition)) {
      this.camera.position.z = nextPosition.z;
    } else {
      this.velocity.z = 0;
    }
  }
}
