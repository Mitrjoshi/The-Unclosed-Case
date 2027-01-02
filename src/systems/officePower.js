import { OFFICE } from "../data/officeLayout.js";
import { AmbientInsects } from "./ambientInsects.js";
import { HangingLightMotion } from "./hangingLightMotion.js";

export class OfficePower {
  constructor(world, audio, height = OFFICE.height) {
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
    this.hangingLights = [];
    this.height = height;
    this.insects = new AmbientInsects(world.scene, height);
    world.own?.(this.insects.points.geometry);
    world.own?.(this.insects.points.material);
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

  removeLight(light) {
    this.lights = this.lights.filter((entry) => entry.light !== light);
  }

  configureLight(light, intensity, visible, circuit) {
    const entry = this.lights.find((item) => item.light === light);
    if (!entry) return;
    entry.original = intensity;
    entry.visible = visible;
    if (circuit) entry.circuit = circuit;
    light.visible = visible && (!this.finalBlackout || (this.fatalOverride && entry.circuit !== "corridor"));
    light.intensity = intensity * this.factor(entry.circuit);
  }

  addEmitter(material, circuit, original = material.emissiveIntensity) {
    const emitter = { material, circuit, original };
    this.emitters.push(emitter);
    material.emissiveIntensity = original * this.factor(circuit);
    return emitter;
  }

  removeEmitter(emitter) {
    const index = this.emitters.indexOf(emitter);
    if (index !== -1) this.emitters.splice(index, 1);
  }

  addFixture(model, circuit, prepareMaterial) {
    // Cached model instances share materials. Alter only the office copies,
    // even when the corridor uses the same fluorescent fixture GLB.
    model.traverse((object) => {
      if (!object.isMesh) return;
      const install = (material) => {
        const emits = material.emissive && (material.emissiveMap || material.emissive.getHex() !== 0);
        if (!emits && !prepareMaterial) return material;
        const local = material.clone();
        this.world.own?.(local);
        if (emits) this.addEmitter(local, circuit);
        prepareMaterial?.(local, object);
        return local;
      };
      object.material = Array.isArray(object.material) ? object.material.map(install) : install(object.material);
    });
  }

  addHangingFixture(model, source, measure) {
    const suspension = new HangingLightMotion(model, source, this.height, measure);
    this.addFixture(model, "ceiling", (material, mesh) => suspension.pinSuspension(material, mesh));
    this.hangingLights.push(suspension);
    this.insects.addFixture(suspension.center, suspension);
    return suspension;
  }

  disturbCeiling() {
    if (this.finalBlackout || this.fatalOverride) return false;
    for (const suspension of this.hangingLights) suspension.disturb();
    this.insects.disturb();
    return this.hangingLights.length > 0;
  }

  updateEffects(delta) {
    let moving = false;
    for (const suspension of this.hangingLights) {
      if (!suspension.update(delta)) continue;
      moving = true;
      if (suspension.castsShadow()) this.world.shadowsDirty = true;
    }
    // Brief flickers startle the flies. Only a true power loss disperses them.
    const lit = this.ceilingOn && this.supply > 0.08 && !this.finalBlackout && !this.fatalOverride;
    return this.insects.update(delta, lit) || moving;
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
    if (active) this.insects.hide();
    for (const { light, circuit, visible } of this.lights) {
      if (circuit !== "corridor") light.visible = visible && (active || !this.finalBlackout);
    }
    this.apply();
    this.world.shadowsDirty = true;
  }

  toggleCeiling() {
    this.ceilingOn = !this.ceilingOn;
    this.apply();
    this.audio?.play("switch", true);
    this.audio?.setAudible("hum", this.ceilingOn);
    this.audio?.setAudible("fluorescent", this.ceilingOn);
  }
}
