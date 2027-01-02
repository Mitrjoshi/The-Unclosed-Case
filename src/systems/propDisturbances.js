import * as THREE from "three";
import { HORROR } from "../data/horrorConfig.js";
import { MOVING_DRAWER_PARTS } from "./storageDrawer.js";

function transform(model) {
  return { position: model.position.toArray(), quaternion: model.quaternion.toArray() };
}

function validPose(pose) {
  return Array.isArray(pose?.position) && pose.position.length === 3 && pose.position.every(Number.isFinite) &&
    Array.isArray(pose.quaternion) && pose.quaternion.length === 4 && pose.quaternion.every(Number.isFinite);
}

function rebase(pose, reference, origin) {
  const from = new THREE.Quaternion().fromArray(reference.quaternion).invert();
  const to = new THREE.Quaternion().fromArray(origin.quaternion);
  const offset = new THREE.Vector3().fromArray(pose.position).sub(new THREE.Vector3().fromArray(reference.position));
  offset.applyQuaternion(from).applyQuaternion(to);
  return {
    position: offset.add(new THREE.Vector3().fromArray(origin.position)).toArray(),
    quaternion: to.multiply(from).multiply(new THREE.Quaternion().fromArray(pose.quaternion)).normalize().toArray(),
  };
}

export class PropDisturbances {
  constructor(world, player, audio, props, legacyOrigins = {}) {
    this.world = world;
    this.player = player;
    this.audio = audio;
    this.props = props;
    this.legacyOrigins = legacyOrigins;
    this.bounds = new THREE.Box3();
    this.offset = new THREE.Vector3();
    this.direction = new THREE.Vector3();
    this.origin = {};
    this.fallen = false;
  }

  prepare(saved) {
    const { cup, chair, cabinet } = this.props;
    if (cup) {
      // The loader seats props at their bottom. Spin the mug about its
      // centre, while keeping the resting placement and scale unchanged.
      const bounds = this.bounds.setFromObject(cup);
      const halfHeight = (bounds.max.y - bounds.min.y) / 2;
      cup.children[0].position.y -= halfHeight / cup.scale.y;
      cup.position.add(this.offset.set(0, halfHeight, 0).applyQuaternion(cup.quaternion));
      this.origin.cup = transform(cup);
    }
    if (chair) this.origin.chair = transform(chair);
    this.drawerParts = MOVING_DRAWER_PARTS
      .map((name) => cabinet?.getObjectByName(name)).filter(Boolean);
    this.restore(saved);
  }

  restore(saved) {
    for (const [name, origin] of Object.entries(this.origin)) {
      const pose = saved[name];
      const reference = validPose(pose?.origin) ? pose.origin : this.legacyOrigins[name];
      this.apply(name, validPose(pose) ? reference ? rebase(pose, reference, origin) : pose : origin);
    }
    this.fallen = validPose(saved.cup);
  }

  apply(name, snapshot) {
    const model = this.props[name];
    model.position.fromArray(snapshot.position);
    model.quaternion.fromArray(snapshot.quaternion);
    model.updateMatrixWorld(true);
    this.world.updateCollider(model);
    this.world.shadowsDirty = true;
  }

  lookingAt(position, dot = 0.86) {
    this.direction.subVectors(position, this.player.camera.position).normalize();
    this.player.camera.getWorldDirection(this.offset);
    return this.direction.dot(this.offset) > dot && !this.world.isObstructed(this.player.camera.position, position);
  }

  startCup(allowWatched, persist) {
    const { cup, desk } = this.props;
    if (!cup || !desk || this.fallen) return null;
    const distance = this.player.camera.position.distanceTo(cup.position);
    if (!allowWatched && (distance > 6.4 || this.lookingAt(cup.position))) return null;

    const deskBounds = this.world.colliderByObject.get(desk);
    if (!deskBounds) return null;
    const { slide, gravity, forwardSpeed, angularSpeed, bounce } = HORROR.cup;
    const start = cup.position.clone();
    const edge = deskBounds.max.z + 0.105;
    const landingZone = new THREE.Box3(
      new THREE.Vector3(start.x - 0.15, 0, edge - 0.11),
      new THREE.Vector3(start.x + 0.15, start.y, edge + 0.48),
    );
    if (landingZone.intersectsBox(this.player.getBounds())) return null;
    if (this.world.colliders.some((bounds) => bounds !== deskBounds && bounds.intersectsBox(landingZone))) return null;

    let elapsed = 0;
    let vertical = 0;
    let spin = angularSpeed;
    let impact = false;
    let settled = 0;
    return {
      update: (delta) => {
        this.world.shadowsDirty = true;
        elapsed += delta;
        if (elapsed <= slide) {
          cup.position.z = THREE.MathUtils.lerp(start.z, edge, (elapsed / slide) ** 1.45);
          return false;
        }

        vertical -= gravity * delta;
        cup.position.y += vertical * delta;
        cup.position.z = Math.max(cup.position.z, edge) + forwardSpeed * delta * (impact ? Math.exp(-settled * 9) * 0.42 : 1);
        cup.rotateX(spin * delta);
        cup.updateMatrixWorld(true);
        const bottom = this.bounds.setFromObject(cup).min.y;
        if (bottom <= 0.005) {
          cup.position.y += 0.005 - bottom;
          vertical = Math.abs(vertical) > 0.45 ? -vertical * bounce : 0;
          if (!impact) {
            impact = true;
            this.audio.move("cup", cup.position.x, 0.04, cup.position.z);
            this.audio.play("cup", true);
          }
        }
        if (!impact) return false;

        spin *= Math.exp(-delta * 7);
        settled += delta;
        if (settled < 0.72) return false;
        this.fallen = true;
        persist("cup", { ...transform(cup), origin: this.origin.cup });
        return true;
      },
      cleanup: () => {
        if (!this.fallen) this.apply("cup", this.origin.cup);
      },
    };
  }

  startChair(persist) {
    const chair = this.props.chair;
    if (!chair || this.lookingAt(chair.position, 0.72)) return null;
    const collider = this.world.colliderByObject.get(chair);
    if (!collider) return null;
    const start = chair.position.clone();
    const base = collider.clone();
    const limit = new THREE.Vector3().fromArray(this.origin.chair.position);
    const path = HORROR.chair.movement.map((point) => new THREE.Vector3(...point)).find((offset) => {
      if (this.offset.copy(start).add(offset).distanceTo(limit) > 0.48) offset.negate();
      const sweep = this.bounds.copy(base).translate(offset).union(base);
      return !sweep.intersectsBox(this.player.getBounds()) &&
        !this.world.colliders.some((other) => other !== collider && sweep.intersectsBox(other));
    });
    if (!path) return null;
    this.audio.move("chair", start.x, 0.24, start.z);
    const duration = this.audio.play("chair", true, { duration: HORROR.chair.duration, fadeOut: 0.3 }) || HORROR.chair.duration;
    let elapsed = 0;
    return {
      update: (delta) => {
        elapsed += delta;
        const fraction = THREE.MathUtils.smoothstep(elapsed, 0, duration);
        const shift = this.offset.copy(path).multiplyScalar(fraction);
        const next = this.bounds.copy(base).translate(shift);
        if (next.intersectsBox(this.player.getBounds())) return true;

        chair.position.copy(start).add(shift);
        collider.copy(next);
        this.world.shadowsDirty = true;
        this.audio.move("chair", chair.position.x, 0.24, chair.position.z);
        return elapsed >= duration;
      },
      cleanup: (completed) => {
        if (completed) persist("chair", { ...transform(chair), origin: this.origin.chair });
        else {
          chair.position.copy(start);
          collider.copy(base);
          this.world.shadowsDirty = true;
        }
      },
    };
  }

  startDrawer() {
    const model = this.props.cabinet;
    if (!model) return null;
    const parts = this.drawerParts.length ? this.drawerParts : [model];
    const offsets = parts.map((part) => {
      const origin = part.position.clone();
      const target = part.getWorldPosition(new THREE.Vector3());
      target.x -= this.drawerParts.length ? 0.021 : 0.004;
      const displacement = part.parent.worldToLocal(target).sub(origin);
      return { part, origin, displacement };
    });
    const duration = this.audio.play("drawer", true, { duration: 2.4, fadeOut: 0.33 }) || 2.4;
    let elapsed = 0;
    return {
      update: (delta) => {
        elapsed += delta;
        const pulse = (0.5 + 0.5 * Math.sin(elapsed * 31)) * (1 - Math.min(1, elapsed / duration));
        for (const { part, origin, displacement } of offsets) part.position.copy(origin).addScaledVector(displacement, pulse);
        this.world.shadowsDirty = true;
        return elapsed >= duration;
      },
      cleanup: () => {
        for (const { part, origin } of offsets) part.position.copy(origin);
        this.world.shadowsDirty = true;
      },
    };
  }
}
