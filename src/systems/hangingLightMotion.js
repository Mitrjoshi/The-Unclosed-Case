import * as THREE from "three";

const SWING = {
  peak: [0.75, 2.05], limit: 2.4, delay: 0.4,
  frequency: [0.4, 0.9], settle: [4, 8],
};
const range = ([min, max]) => THREE.MathUtils.lerp(min, max, Math.random());
const maxTilt = THREE.MathUtils.degToRad(SWING.limit);
const restThreshold = THREE.MathUtils.degToRad(0.025);

export class HangingLightMotion {
  constructor(model, source, ceilingHeight, measure = (bounds) => bounds.setFromObject(model)) {
    this.model = model;
    this.visible = true;
    this.source = source;
    this.measure = measure;
    this.bounds = measure(new THREE.Box3());
    const mount = this.bounds.getCenter(new THREE.Vector3());
    mount.y = ceilingHeight;
    // Keep the flight volume just under the tube cage, even as it tilts.
    const lampCenter = mount.clone().setY(this.bounds.min.y - 0.16);
    const size = this.bounds.getSize(new THREE.Vector3());
    // The ghost still has clearance when the housing moves past its rest pose.
    this.bounds.expandByScalar(maxTilt * Math.hypot(size.x / 2, size.y, size.z / 2));

    const parent = model.parent;
    this.pivot = new THREE.Group();
    this.pivot.name = "Ceiling suspension pivot";
    this.pivot.position.copy(parent.worldToLocal(mount));
    parent.add(this.pivot);
    this.pivot.attach(model);
    this.pivot.attach(source);
    this.centerOffset = this.pivot.worldToLocal(lampCenter);
    this.center = this.pivot.localToWorld(this.centerOffset.clone());

    this.frequency = range(SWING.frequency);
    this.omega = this.frequency * Math.PI * 2;
    this.damping = Math.log(100) / range(SWING.settle);
    this.tilt = new THREE.Vector2();
    this.velocity = new THREE.Vector2();
    this.scratch = new THREE.Vector2();
    this.inverseSwing = new THREE.Matrix3();
    this.rotationMatrix = new THREE.Matrix4();
    this.impulses = [];
    this.time = 0;
  }

  sync(visible) {
    this.visible = visible;
    if (!visible) {
      this.bounds.makeEmpty();
      return;
    }
    const size = this.measure(this.bounds).getSize(new THREE.Vector3());
    this.bounds.expandByScalar(maxTilt * Math.hypot(size.x / 2, size.y, size.z / 2));
    this.pivot.localToWorld(this.center.copy(this.centerOffset));
  }

  castsShadow() {
    if (!this.visible) return false;
    let casts = this.source.castShadow;
    this.model.traverseVisible((object) => { casts ||= object.castShadow; });
    return casts;
  }

  pinSuspension(material, mesh) {
    this.pivot.updateWorldMatrix(true, false);
    mesh.updateWorldMatrix(true, false);
    const toMount = this.pivot.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
    const toMesh = toMount.clone().invert();

    // The GLB bakes both chains and the housing into one mesh. Cancel the
    // pivot rotation at the embedded chain tops, blending into the moving
    // lengths below the ceiling. The original geometry remains shared.
    material.onBeforeCompile = (shader) => {
      shader.uniforms.lampToMount = { value: toMount };
      shader.uniforms.mountToLamp = { value: toMesh };
      shader.uniforms.undoLampSwing = { value: this.inverseSwing };
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", `#include <common>
          uniform mat4 lampToMount, mountToLamp;
          uniform mat3 undoLampSwing;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vec3 mountVertex = (lampToMount * vec4(transformed, 1.0)).xyz;
          float pin = smoothstep(-0.12, -0.018, mountVertex.y);
          if (pin > 0.0) {
            mountVertex = mix(mountVertex, undoLampSwing * mountVertex, pin);
            transformed = (mountToLamp * vec4(mountVertex, 1.0)).xyz;
          }`);
    };
    material.customProgramCacheKey = () => "pinned-ceiling-suspension";
  }

  disturb() {
    const direction = Math.random() * Math.PI * 2;
    const speed = THREE.MathUtils.degToRad(range(SWING.peak)) * this.omega;
    this.impulses.push({
      at: this.time + Math.random() * SWING.delay,
      x: Math.cos(direction) * speed,
      z: Math.sin(direction) * speed,
    });
    this.impulses.sort((a, b) => a.at - b.at);
  }

  addImpulse({ x, z }) {
    this.velocity.x += x;
    this.velocity.y += z;
    // Cap the remaining wave amplitude through velocity, so rapid flickers
    // cannot exceed the angle limit or cause a discontinuity in the pose.
    const remaining = Math.sqrt(Math.max(0, maxTilt ** 2 - this.tilt.lengthSq()));
    this.scratch.copy(this.velocity).addScaledVector(this.tilt, this.damping).divideScalar(this.omega);
    this.scratch.clampLength(0, remaining);
    this.velocity.copy(this.scratch).multiplyScalar(this.omega).addScaledVector(this.tilt, -this.damping);
  }

  advance(delta) {
    const { damping, omega, tilt, velocity } = this;
    const decay = Math.exp(-damping * delta);
    const cosine = Math.cos(omega * delta);
    const sine = Math.sin(omega * delta) / omega;
    this.scratch.copy(tilt).multiplyScalar(cosine + damping * sine).addScaledVector(velocity, sine);
    velocity.multiplyScalar(cosine - damping * sine).addScaledVector(tilt, -(omega ** 2 + damping ** 2) * sine);
    tilt.copy(this.scratch).multiplyScalar(decay);
    velocity.multiplyScalar(decay);
  }

  update(delta) {
    const priorX = this.tilt.x;
    const priorZ = this.tilt.y;
    if (!this.impulses.length && !this.tilt.lengthSq() && !this.velocity.lengthSq()) return false;
    const until = this.time + delta;
    while (this.impulses.length && this.impulses[0].at <= until) {
      const impulse = this.impulses.shift();
      this.advance(impulse.at - this.time);
      this.time = impulse.at;
      this.addImpulse(impulse);
    }
    this.advance(until - this.time);
    this.time = until;
    if (this.tilt.lengthSq() < restThreshold ** 2 && this.velocity.lengthSq() < (restThreshold * this.omega) ** 2) {
      this.tilt.set(0, 0);
      this.velocity.set(0, 0);
    }
    if (this.tilt.x === priorX && this.tilt.y === priorZ) return false;

    this.pivot.rotation.set(this.tilt.x, 0, this.tilt.y);
    this.inverseSwing.setFromMatrix4(this.rotationMatrix.makeRotationFromEuler(this.pivot.rotation).transpose());
    this.pivot.localToWorld(this.center.copy(this.centerOffset));
    return true;
  }
}
