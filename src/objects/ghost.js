import * as THREE from "three";
import { loadModel } from "../core/assets.js";

export class Ghost {
  constructor(world) {
    this.world = world;
    this.model = null;
    this.visible = false;

    this.position = new THREE.Vector3();

    this.elapsed = 0;
    this.baseRotation = 0;
    this.groundOffset = 0;
  }

  async load() {
    this.model = await loadModel(this.world, {
      url: "assets/models/ghost/ghost.glb",
      targetHeight: 2.6,
      solid: false,
    });

    // Calculate the actual bottom of the ghost model
    this.model.updateMatrixWorld(true);

    const bounds = new THREE.Box3().setFromObject(this.model);

    // Offset required to align feet with the floor
    this.groundOffset = this.model.position.y - bounds.min.y;

    console.log("Ghost ground offset:", this.groundOffset);

    this.model.visible = false;

    this.model.traverse((object) => {
      if (object.isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });
  }

  spawn(position, camera) {
    if (!this.model) return false;

    this.position.copy(position);

    this.position.y += this.groundOffset + 0.015;

    this.model.position.copy(this.position);

    this.model.lookAt(camera.position.x, this.position.y, camera.position.z);

    this.baseRotation = this.model.rotation.y;
    this.elapsed = 0;

    this.model.visible = true;
    this.visible = true;

    return true;
  }

  update(delta) {
    if (!this.visible || !this.model) return;

    this.elapsed += delta;

    // Extremely subtle body movement
    this.model.position.y =
      this.position.y + Math.sin(this.elapsed * 1.4) * 0.008;

    this.model.rotation.z = Math.sin(this.elapsed * 0.7) * 0.012;

    this.model.rotation.y =
      this.baseRotation + Math.sin(this.elapsed * 0.5) * 0.015;
  }

  disappear() {
    if (!this.model) return;

    this.model.visible = false;
    this.visible = false;
  }
}
