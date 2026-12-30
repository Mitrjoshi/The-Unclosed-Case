import * as THREE from "three";

export class Flashlight {
  constructor(camera, world, audio) {
    this.audio = audio;
    this.malfunctioning = false;

    this.camera = camera;
    this.enabled = false;

    this.direction = new THREE.Vector3();
    this.position = new THREE.Vector3();

    this.light = new THREE.SpotLight(0xfff1dc, 100, 12, Math.PI / 7, 0.7, 1);

    this.light.castShadow = false;
    this.originalIntensity = this.light.intensity;
    this.light.intensity = 0;

    this.flickerTimer = 0;
    this.nextFlicker = 0;

    world.scene.add(this.light);
    world.scene.add(this.light.target);

    window.addEventListener("keydown", (event) => {
      if (document.body.classList.contains("game-inspecting")) {
        return;
      }

      if (
        document.body.classList.contains("game-paused") ||
        document.querySelector(".intro-overlay")
      ) {
        return;
      }

      if (event.code === "KeyF" && !event.repeat) {
        this.toggle();
      }
    });
  }

  toggle() {
    this.enabled = !this.enabled;

    if (!this.enabled) {
      this.light.intensity = 0;
    } else if (!this.malfunctioning) {
      this.light.intensity = this.originalIntensity;
    }

    this.audio.play("flashlight", true);
  }

  update(delta = 0.016) {
    if (!this.enabled) {
      this.light.intensity = 0;
      return;
    }

    this.camera.getWorldPosition(this.position);

    this.camera.getWorldDirection(this.direction);

    this.light.position
      .copy(this.position)
      .addScaledVector(this.direction, 0.2);

    this.light.target.position
      .copy(this.position)
      .addScaledVector(this.direction, 10);

    if (!this.malfunctioning) return;

    this.flickerTimer += delta;

    if (this.flickerTimer < this.nextFlicker) {
      return;
    }

    this.flickerTimer = 0;

    this.nextFlicker = 0.08 + Math.random() * 0.45;

    const random = Math.random();

    let brightness = 0;

    if (random < 0.5) {
      brightness = 0;
    } else if (random < 0.85) {
      brightness = 0.1 + Math.random() * 0.25;
    } else {
      brightness = 0.6 + Math.random() * 0.4;
    }

    this.light.intensity = this.originalIntensity * brightness;
  }

  startMalfunction() {
    this.malfunctioning = true;

    this.flickerTimer = 0;
    this.nextFlicker = 0;
  }

  stopMalfunction() {
    this.malfunctioning = false;

    this.flickerTimer = 0;

    this.light.intensity = this.enabled ? this.originalIntensity : 0;
  }
}
