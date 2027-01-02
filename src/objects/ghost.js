import * as THREE from "three";
import { loadModel } from "../core/assets.js";
import { APPARITION_ANCHORS, HORROR } from "../data/horrorConfig.js";
import { OFFICE } from "../data/officeLayout.js";
import { GhostVisuals } from "./ghostVisuals.js";

const AIM_OFFSETS = [0, -0.105, 0.105, -0.21, 0.21];
const FLOOR = 0.004; // A small gap avoids coplanar contact with the floor at y = 0.
const INITIAL_TARGETS = [0.35, 0.51, 0.61, 0.86];
const HUNT_TARGETS = [0.57, 0.70, 0.84, 0.91];
// The bridge of the nose on the Horror Humanoid Creature GLB, measured in
// its imported coordinates before loadModel normalizes the size and origin.
const FACE = [0.018, 0.695, 0.340];
const FATAL_HEIGHT = 1.85;

export class Ghost {
  constructor(world, camera, flashlight, fixtures = [], office = OFFICE) {
    this.world = world;
    this.camera = camera;
    this.flashlight = flashlight;
    this.fixtures = fixtures;
    this.office = office;
    this.height = office.height * HORROR.apparition.roomHeightFraction;
    this.anchors = APPARITION_ANCHORS.map(({ x, z, ...anchor }) => ({
      ...anchor, position: new THREE.Vector3(x * office.width / OFFICE.width, FLOOR, z * office.depth / OFFICE.depth),
      targets: INITIAL_TARGETS,
    }));
    this.frustum = new THREE.Frustum();
    this.projection = new THREE.Matrix4();
    this.bounds = new THREE.Box3();
    this.modelBounds = new THREE.Box3();
    this.placementMatrix = new THREE.Matrix4();
    this.target = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.soundPosition = new THREE.Vector3();
    this.face = new THREE.Vector3();
    this.faceOffset = new THREE.Vector3();
    this.candidate = { position: new THREE.Vector3(), yaw: 0, targets: HUNT_TARGETS };
    this.hide();
  }

  async load() {
    this.model = await loadModel(this.world, {
      // Request the supplied revision without purging other cached assets.
      url: "assets/models/ghost/ghost.glb?v=humanoid",
      targetHeight: this.height,
      solid: false,
    });
    this.modelBounds.setFromObject(this.model);
    const imported = this.model.children[0];
    this.scaledSize = this.modelBounds.getSize(new THREE.Vector3());
    this.originalSize = this.scaledSize.clone().divideScalar(imported.scale.x);
    this.face.fromArray(FACE);
    this.model.worldToLocal(imported.localToWorld(this.face));
    this.visuals = new GhostVisuals(this.model, this.modelBounds, this.face);
  }

  hide() {
    this.visuals?.hide();
    if (this.fatal) {
      this.world.scene.add(this.model);
      this.model.rotation.set(0, 0, 0);
      this.model.scale.setScalar(1);
    }
    this.fatal = false;
    this.anchor = null;
    this.sampleIn = 0;
    this.armedFor = 0;
    this.visibleFor = 0;
  }

  get beamOn() {
    const { flashlight } = this;
    return flashlight.enabled && !flashlight.malfunctioning && flashlight.light.intensity > 0;
  }

  updateFrustum() {
    this.camera.updateMatrixWorld();
    this.projection.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projection);
  }

  visibility(anchor, cone, requireFrustum) {
    const { flashlight } = this;
    const minDot = Math.cos(flashlight.light.angle * cone);
    for (const height of anchor.targets) {
      this.target.copy(anchor.position);
      this.target.y += height * this.height;
      if (requireFrustum && !this.frustum.containsPoint(this.target)) continue;

      this.direction.subVectors(this.target, flashlight.light.position);
      if (this.direction.lengthSq() > flashlight.light.distance ** 2) continue;
      if (this.direction.normalize().dot(flashlight.direction) < minDot) continue;
      if (this.world.isObstructed(flashlight.light.position, this.target) ||
          this.world.isObstructed(this.camera.position, this.target)) continue;
      return true;
    }
    return false;
  }

  inRange(anchor) {
    const distance = this.camera.position.distanceTo(anchor.position);
    return distance >= anchor.min && distance <= anchor.max;
  }

  placementBounds(anchor, advance) {
    this.placementMatrix.makeRotationY(anchor.yaw).setPosition(anchor.position);
    this.bounds.copy(this.visuals?.clearance ?? this.modelBounds);
    this.bounds.max.z += advance;
    return this.bounds.applyMatrix4(this.placementMatrix);
  }

  clearPlacement(anchor, player, advance = 0) {
    const bounds = this.placementBounds(anchor, advance);
    const { width, depth, height } = this.office;
    // Reserve clearance along the walls for the baseboards and trim.
    return bounds.min.x > -width / 2 + 0.19 && bounds.max.x < width / 2 - 0.19 &&
      bounds.min.z > -depth / 2 + 0.19 && bounds.max.z < depth / 2 - 0.19 &&
      bounds.min.y >= 0 && bounds.max.y < height && !bounds.intersectsBox(player.getBounds()) &&
      !this.world.colliders.some((box) => box.intersectsBox(bounds)) &&
      !this.fixtures.some((box) => box.intersectsBox(bounds));
  }

  prepare(player) {
    const { apparition } = HORROR;
    let best = null;
    let bestScore = Infinity;
    for (const anchor of this.anchors) {
      if (!this.inRange(anchor) || !this.clearPlacement(anchor, player) ||
          this.visibility(anchor, apparition.strongCone, false) ||
          this.visibility(anchor, apparition.revealCone, true)) continue;

      this.target.copy(anchor.position);
      this.target.y += this.height * 0.51;
      if (this.world.isObstructed(this.camera.position, this.target)) continue;
      this.direction.subVectors(this.target, this.flashlight.light.position).normalize();
      const dot = this.direction.dot(this.flashlight.direction);
      const edge = Math.cos(this.flashlight.light.angle);
      const score = Math.abs(dot - edge) + Math.random() * 0.06;
      if (score < bestScore) {
        best = anchor;
        bestScore = score;
      }
    }
    if (!best) return;

    this.anchor = best;
    this.model.position.copy(best.position);
    this.model.rotation.y = best.yaw;
    this.armedFor = 0;
  }

  update(delta, dark, player) {
    if (!this.model) return false;
    if (this.model.visible) {
      this.visibleFor += delta;
      if (this.visibleFor >= HORROR.apparition.visible || !dark || !this.flashlight.enabled ||
          !this.clearPlacement(this.anchor, player)) {
        this.hide();
        return true;
      }
      this.visuals.update(delta);
      return false;
    }

    if (!dark || !this.beamOn) return false;
    this.armedFor += delta;
    this.sampleIn -= delta;
    if (this.sampleIn > 0) return false;
    this.sampleIn = HORROR.apparition.sample;
    this.updateFrustum();
    if (!this.anchor || !this.inRange(this.anchor) || this.armedFor >= HORROR.apparition.rearm ||
        !this.clearPlacement(this.anchor, player)) {
      this.anchor = null;
      this.prepare(player);
      return false;
    }

    if (this.visibility(this.anchor, HORROR.apparition.revealCone, true)) {
      this.visuals.show();
      this.visibleFor = 0;
    }
    return false;
  }

  huntingSightline() {
    if (!this.visibility(this.candidate, 0.72, true)) return false;
    // A beam grazing a visible crown isn't enough if the body is behind a desk.
    const { position } = this.candidate;
    for (const height of [0.56, 0.84]) {
      this.target.set(position.x, position.y + height * this.height, position.z);
      if (this.world.isObstructed(this.camera.position, this.target)) return false;
    }
    return true;
  }

  findHuntingPosition(player, level) {
    if (!this.model || !this.beamOn) return false;
    this.updateFrustum();
    const eye = this.camera.position;
    const beam = this.flashlight.light.position;
    const aim = this.flashlight.direction;
    const { position } = this.candidate;
    const [min, max] = level.range;
    const accept = () => {
      const distance = Math.hypot(position.x - eye.x, position.z - eye.z);
      if (distance < min - 0.015 || distance > max + 0.015) return false;
      this.candidate.yaw = Math.atan2(eye.x - position.x, eye.z - position.z);
      return this.clearPlacement(this.candidate, player, level.advance) && this.huntingSightline();
    };

    if (Math.hypot(aim.x, aim.z) < 0.35) return false;
    const bearing = Math.atan2(aim.x, aim.z);
    for (const distance of [level.distance, (level.distance + min) / 2, (level.distance + max) / 2, min, max]) {
      for (const offset of AIM_OFFSETS) {
        const x = Math.sin(bearing + offset);
        const z = Math.cos(bearing + offset);
        const travel = distance - (beam.x - eye.x) * x - (beam.z - eye.z) * z;
        position.set(beam.x + travel * x, FLOOR, beam.z + travel * z);
        if (accept()) return true;
      }
    }

    for (const anchor of this.anchors) {
      position.copy(anchor.position);
      if (accept()) return true;
    }
    return false;
  }

  showHunting(options) {
    this.anchor = this.candidate;
    this.model.position.copy(this.anchor.position);
    this.model.rotation.y = this.anchor.yaw;
    this.visibleFor = 0;
    this.visuals.show(options);
  }

  updateHunting(delta, player, duration, advance) {
    this.visibleFor += delta;
    if (this.visibleFor >= duration || !this.beamOn || !this.clearPlacement(this.candidate, player, advance)) return false;
    this.updateFrustum();
    if (!this.huntingSightline()) return false;
    this.visuals.update(delta);
    return true;
  }

  growlPosition() {
    this.soundPosition.copy(this.face);
    this.soundPosition.y -= this.height * 0.025;
    return this.visuals.body.localToWorld(this.soundPosition);
  }

  showFatal(rig) {
    if (!this.model) return;
    this.hide();
    rig.add(this.model);
    this.fatal = true;
    this.model.scale.setScalar(FATAL_HEIGHT / this.height);
    this.model.rotation.set(0, 0, 0);
    this.visuals.show({ level: 5, fatal: true });
    this.updateFatal(0, 0);
  }

  updateFatal(delta, age) {
    if (!this.fatal) return;
    const lunge = THREE.MathUtils.smoothstep(age, 0.025, 0.30);
    const retreat = THREE.MathUtils.smoothstep(age, 0.32, 1.25);
    this.visuals.update(delta);
    this.visuals.body.updateMatrix();
    this.faceOffset.copy(this.face).applyMatrix4(this.visuals.body.matrix).multiplyScalar(this.model.scale.x);
    this.model.position.set(0.015 * Math.sin(age * 3.8), 0.04, -0.69 + lunge * 0.18 - retreat * 0.055)
      .sub(this.faceOffset);
  }

  snapshot(armed = false) {
    const visuals = this.visuals;
    let state = armed || this.anchor ? "armed" : "hidden";
    if (this.model?.visible) state = this.fatal ? "fatal" : "visible";
    return {
      originalDimensions: this.originalSize?.toArray(),
      scaledDimensions: this.scaledSize?.toArray(),
      ceilingHeight: this.office.height,
      materialMode: visuals?.detailed ? "original" : "silhouette",
      smoke: visuals?.smokePool.particles.length ?? 0,
      embers: visuals?.emberPool.particles.length ?? 0,
      state,
    };
  }

  dispose() {
    this.hide();
    this.visuals?.dispose();
    this.model?.removeFromParent();
  }
}
