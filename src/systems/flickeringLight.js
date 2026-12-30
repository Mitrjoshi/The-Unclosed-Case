import * as THREE from "three";

export class FlickeringLight {
  constructor(light) {
    this.light = light;
    this.originalIntensity = light.intensity;

    this.timer = 0;
    this.elapsed = 0;

    this.nextFlicker = 3 + Math.random() * 7;

    this.flickering = false;
    this.remainingFlickers = 0;

    this.currentBrightness = 1;
    this.targetBrightness = 1;

    this.smoothness = 35;
  }

  update(delta) {
    this.timer += delta;
    this.elapsed += delta;

    if (this.timer >= this.nextFlicker) {
      this.timer = 0;

      if (!this.flickering) {
        this.flickering = true;

        this.remainingFlickers = 3 + Math.floor(Math.random() * 7);
      }

      const random = Math.random();

      if (random < 0.12) {
        // Rare complete blackout
        this.targetBrightness = 0;
      } else if (random < 0.45) {
        // Sudden voltage drop
        this.targetBrightness = 0.15 + Math.random() * 0.25;
      } else {
        // Irregular brightness fluctuation
        this.targetBrightness = 0.55 + Math.random() * 0.45;
      }

      this.remainingFlickers--;

      if (this.remainingFlickers <= 0) {
        this.flickering = false;
        this.targetBrightness = 1;

        // Stable period
        this.nextFlicker = 4 + Math.random() * 12;
      } else {
        // Short electrical stutters
        this.nextFlicker = 0.04 + Math.random() * 0.22;
      }
    }

    // Smooth brightness transitions
    this.currentBrightness = THREE.MathUtils.damp(
      this.currentBrightness,
      this.targetBrightness,
      this.smoothness,
      delta,
    );

    // Subtle electrical instability
    const fluctuation =
      Math.sin(this.elapsed * 23) * 0.012 + Math.sin(this.elapsed * 37) * 0.008;

    this.light.intensity =
      this.originalIntensity *
      Math.max(0, this.currentBrightness * (1 + fluctuation));
  }
}
