export class OfficePower {
  constructor(world, audio) {
    this.world = world;
    this.audio = audio;
    this.ceilingOn = true;
    this.failed = false;
    this.finalBlackout = false;
    this.fatalOverride = false;
    this.supply = 1;
    this.fluorescent = 1;
    this.lights = [];
    this.emitters = [];
    this.originalBackground = world.scene.background?.clone();
  }

  addLight(light, circuit) {
    if (circuit !== "corridor") light.userData.officeLight = true;
    this.lights.push({ light, circuit, original: light.intensity, visible: light.visible });
    if (this.finalBlackout) {
      light.intensity = 0;
      light.visible = false;
    }
  }

  addFixture(model, circuit) {
    // Cached model instances share materials. Alter only the office copies,
    // even when the corridor uses the same fluorescent fixture GLB.
    model.traverse((object) => {
      if (!object.isMesh) return;
      const install = (material) => {
        if (!material.emissive || (!material.emissiveMap && material.emissive.getHex() === 0)) return material;
        const local = material.clone();
        this.emitters.push({ material: local, circuit, original: local.emissiveIntensity });
        if (this.finalBlackout) local.emissiveIntensity = 0;
        return local;
      };
      object.material = Array.isArray(object.material) ? object.material.map(install) : install(object.material);
    });
  }

  factor(circuit) {
    if (this.fatalOverride && circuit !== "corridor") return 1;
    if (this.finalBlackout) return 0;
    if (circuit === "corridor") return 1;
    if (circuit === "ceiling") return this.ceilingOn ? this.supply * this.fluorescent : 0;
    if (circuit === "fill") return Math.max(0.035, this.supply);
    return this.supply;
  }

  apply(includeCorridor = false) {
    for (const { light, circuit, original } of this.lights) {
      if (includeCorridor || circuit !== "corridor") light.intensity = original * this.factor(circuit);
    }
    for (const { material, circuit, original } of this.emitters) {
      if (includeCorridor || circuit !== "corridor") material.emissiveIntensity = original * this.factor(circuit);
    }
  }

  setFluorescent(level) {
    this.fluorescent = level;
    this.apply();
  }

  setSupply(level) {
    this.supply = level;
    this.apply();
  }

  setFailure(failed) {
    this.failed = failed || this.finalBlackout;
    this.world.scene.userData.officePowerFailure = this.failed;
  }

  setFinalBlackout(dark) {
    if (this.finalBlackout === dark) return;
    this.finalBlackout = dark;
    this.supply = dark ? 0 : 1;
    this.fluorescent = 1;
    this.setFailure(dark);
    if (this.originalBackground) {
      if (dark) this.world.scene.background.setHex(0x000000);
      else this.world.scene.background.copy(this.originalBackground);
    }
    for (const { light, circuit, visible } of this.lights) {
      light.visible = visible && (!dark || (this.fatalOverride && circuit !== "corridor"));
    }
    this.apply(true);
    this.world.shadowsDirty = true;
  }

  setFatalOverride(active) {
    if (this.fatalOverride === active) return;
    this.fatalOverride = active;
    for (const { light, circuit, visible } of this.lights) {
      if (circuit !== "corridor") light.visible = visible && (active || !this.finalBlackout);
    }
    this.apply();
    this.world.shadowsDirty = true;
  }

  toggleCeiling() {
    this.ceilingOn = !this.ceilingOn;
    this.apply();
    this.audio.play("switch", true);
    this.audio.setAudible("hum", this.ceilingOn);
    this.audio.setAudible("fluorescent", this.ceilingOn);
  }
}
