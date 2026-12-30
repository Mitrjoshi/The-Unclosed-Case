import * as THREE from "three";

export class HeadBob {
  constructor(camera, player) {
    this.camera = camera;
    this.player = player;

    this.baseHeight = camera.position.y;
    this.previousPosition = camera.position.clone();

    this.time = 0;
    this.offset = 0;

    // Walking settings
    this.frequency = 10;
    this.amplitude = 0.035;
    this.smoothness = 10;
  }

  reset() {
    this.camera.position.y = this.baseHeight;
  }

  update(delta) {
    const distance = Math.hypot(
      this.camera.position.x - this.previousPosition.x,
      this.camera.position.z - this.previousPosition.z,
    );

    const moving = this.player.controls.isLocked && distance > 0.0005;

    let targetOffset = 0;

    if (moving) {
      this.time += delta * this.frequency;

      targetOffset = Math.sin(this.time) * this.amplitude;
    }

    this.offset = THREE.MathUtils.lerp(
      this.offset,
      targetOffset,
      1 - Math.exp(-this.smoothness * delta),
    );

    this.camera.position.y = this.baseHeight + this.offset;

    this.previousPosition.copy(this.camera.position);
  }
}
