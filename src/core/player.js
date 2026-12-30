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

    this.keys = {};

    camera.position.set(0, this.height, 1.5);

    this.controls = new PointerLockControls(camera, renderer.domElement);

    renderer.domElement.addEventListener("click", () => {
      this.controls.lock();
    });

    window.addEventListener("keydown", (event) => {
      this.keys[event.code] = true;
    });

    window.addEventListener("keyup", (event) => {
      this.keys[event.code] = false;
    });

    window.addEventListener("blur", () => {
      this.keys = {};
    });
  }

  collides(position) {
    const box = new THREE.Box3(
      new THREE.Vector3(
        position.x - this.radius,
        position.y - this.height + 0.05,
        position.z - this.radius,
      ),
      new THREE.Vector3(
        position.x + this.radius,
        position.y + 0.1,
        position.z + this.radius,
      ),
    );

    return this.world.colliders.some((collider) => collider.intersectsBox(box));
  }

  update(delta) {
    if (
      document.body.classList.contains("game-paused") ||
      document.body.classList.contains("game-inspecting")
    ) {
      return;
    }

    const forward = new THREE.Vector3();

    this.camera.getWorldDirection(forward);

    forward.y = 0;
    forward.normalize();

    const right = new THREE.Vector3()
      .crossVectors(forward, this.camera.up)
      .normalize();

    const movement = new THREE.Vector3();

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

    const displacement = this.velocity.clone().multiplyScalar(delta);

    // X-axis collision
    const nextX = this.camera.position.clone();
    nextX.x += displacement.x;

    if (!this.collides(nextX)) {
      this.camera.position.x = nextX.x;
    } else {
      this.velocity.x = 0;
    }

    // Z-axis collision
    const nextZ = this.camera.position.clone();
    nextZ.z += displacement.z;

    if (!this.collides(nextZ)) {
      this.camera.position.z = nextZ.z;
    } else {
      this.velocity.z = 0;
    }
  }
}
