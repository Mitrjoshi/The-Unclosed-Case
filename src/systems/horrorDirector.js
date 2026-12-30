const ENCOUNTER_ID = "officeBlackout";

export class HorrorDirector {
  constructor(world, camera, player, audio, doors, flashlight, saveManager) {
    this.world = world;
    this.camera = camera;
    this.player = player;
    this.flashlight = flashlight;
    this.saveManager = saveManager;
    this.audio = audio;

    this.phase = saveManager.hasCompletedEncounter(ENCOUNTER_ID)
      ? "completed"
      : "waiting";

    this.timer = 0;

    this.lightStates = new Map();

    this.flickerTimer = 0;
    this.nextFlicker = 0;
  }

  setPhase(phase) {
    this.phase = phase;
    this.timer = 0;

    this.flickerTimer = 0;
    this.nextFlicker = 0;
  }

  isInsideOffice() {
    const { x, z } = this.camera.position;

    return Math.abs(x) < 5.8 && Math.abs(z) < 2.8;
  }

  captureEnvironment() {
    this.lightStates.clear();

    this.world.scene.traverse((object) => {
      if (object.isLight && object.userData.officeLight) {
        this.lightStates.set(object, object.intensity);
      }
    });
  }

  setLightBrightness(multiplier) {
    for (const [light, intensity] of this.lightStates) {
      light.intensity = intensity * multiplier;
    }
  }

  flickerLights(delta) {
    this.flickerTimer += delta;

    if (this.flickerTimer < this.nextFlicker) return;

    this.flickerTimer = 0;

    this.nextFlicker = 0.15 + Math.random() * 0.45;

    const brightnessLevels = [0.05, 0.2, 0.45, 0.8, 1];

    const brightness =
      brightnessLevels[Math.floor(Math.random() * brightnessLevels.length)];

    this.setLightBrightness(brightness);

    // Restart the electrical buzzing with each flicker.
    this.audio.play("electricityBuzz", true);
  }

  restoreEnvironment() {
    this.audio.stop("electricityBuzz");
    this.setLightBrightness(1);

    this.flashlight.stopMalfunction();

    this.world.scene.userData.officePowerFailure = false;
  }

  completeEncounter() {
    this.restoreEnvironment();

    this.saveManager.completeEncounter(ENCOUNTER_ID);

    this.setPhase("completed");
  }

  update(delta) {
    if (!this.player.controls.isLocked) return;

    if (this.phase === "completed") return;

    if (this.phase === "waiting" && !this.isInsideOffice()) {
      return;
    }

    this.timer += delta;

    switch (this.phase) {
      case "waiting": {
        if (this.timer >= 60) {
          this.captureEnvironment();

          this.world.scene.userData.officePowerFailure = true;

          this.flashlight.startMalfunction();

          this.setPhase("flickering");
        }

        break;
      }

      case "flickering": {
        this.flickerLights(delta);

        if (this.timer >= 2) {
          this.setLightBrightness(0);

          this.setPhase("blackout");
        }

        break;
      }

      case "blackout": {
        if (this.timer >= 1) {
          this.setPhase("recovery");
        }

        this.audio.stop("electricityBuzz");
        break;
      }

      case "recovery": {
        this.flickerLights(delta);

        if (this.timer >= 2) {
          this.completeEncounter();
        }

        break;
      }
    }
  }
}
