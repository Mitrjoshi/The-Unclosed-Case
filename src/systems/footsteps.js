import * as THREE from "three";

export class Footsteps {
  constructor(camera, audio) {
    this.camera = camera;
    this.audio = audio;

    this.previousPosition = camera.position.clone();
    this.currentPosition = new THREE.Vector3();

    this.moving = false;
  }

  update(delta) {
    this.currentPosition.copy(this.camera.position);

    const distance = Math.hypot(
      this.currentPosition.x - this.previousPosition.x,
      this.currentPosition.z - this.previousPosition.z,
    );

    const speed = distance / Math.max(delta, 0.001);

    this.moving = speed > 0.1;

    if (this.moving) {
      this.audio.play("footsteps");
    } else {
      this.audio.stop("footsteps");
    }

    this.previousPosition.copy(this.currentPosition);
  }

  stop() {
    this.audio.stop("footsteps");
    this.previousPosition.copy(this.camera.position);
  }
}
