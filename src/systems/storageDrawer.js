import * as THREE from "three";
import { OfficePanel } from "./officePanel.js";

export class StorageDrawer extends OfficePanel {
  constructor(state, objectives, world) {
    super(state, "FILING CABINET / DRAWER 2", "storage-overlay");
    this.objectives = objectives;
    this.world = world;
    this.parts = [];
    this.slide = 0;
  }

  registerModel(cabinet) {
    const front = cabinet.getObjectByName("drawerfront2");
    const body = cabinet.getObjectByName("unit");
    const drawer = cabinet.getObjectByName("drawer2");
    if (!front || !body || !drawer) return;
    const frontCenter = new THREE.Box3().setFromObject(front).getCenter(new THREE.Vector3());
    const bodyCenter = new THREE.Box3().setFromObject(body).getCenter(new THREE.Vector3());
    const direction = frontCenter.sub(bodyCenter);
    direction.y = 0;
    direction.normalize().multiplyScalar(0.16);

    const parts = [front, drawer, cabinet.getObjectByName("labelframe2"), cabinet.getObjectByName("labelcover2")];
    this.parts = parts.filter(Boolean).map((part) => {
      const origin = part.position.clone();
      const end = part.getWorldPosition(new THREE.Vector3()).add(direction);
      return { part, origin, offset: part.parent.worldToLocal(end).sub(origin) };
    });
  }

  open() {
    if (!super.open()) return;
    this.objectives.record("cassetteDrawerInspected");
    this.renderContents();
  }

  renderContents() {
    const collected = this.objectives.has("cassetteCollected");
    this.content.innerHTML = collected
      ? "<p>Spare labels. An empty space in the tray.</p>"
      : `<div class="cassette-sleeve" aria-hidden="true"><span>AV-01</span></div>
        <div class="terminal-muted">Compact cassette / working copy</div>
        <button class="terminal-back" type="button">Take cassette</button>`;
    const take = this.content.querySelector("button");
    if (take) {
      take.onclick = () => {
        this.objectives.record("cassetteCollected", "physicalCassette");
        this.renderContents();
      };
    }
    (take ?? this.closeButton).focus({ preventScroll: true });
  }

  update(delta) {
    if (!this.parts.length || this.state.paused || document.hidden || (!this.active && !this.state.active)) return false;
    const target = this.active ? 1 : 0;
    if (this.slide === target) return false;
    this.slide = target ? Math.min(1, this.slide + delta * 3.5) : Math.max(0, this.slide - delta * 3.5);
    const fraction = THREE.MathUtils.smoothstep(this.slide, 0, 1);
    for (const { part, origin, offset } of this.parts) part.position.copy(origin).addScaledVector(offset, fraction);
    this.world.shadowsDirty = true;
    return true;
  }
}
