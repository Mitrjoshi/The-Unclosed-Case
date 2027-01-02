import * as THREE from "three";

export class InteractionSystem {
  constructor(camera, state) {
    this.camera = camera;
    this.state = state;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 2;

    this.center = new THREE.Vector2(0, 0);
    this.objects = new Map();
    this.targets = [];
    this.hitboxes = new Map();
    this.hits = [];
    this.active = null;

    // Interaction prompt
    this.prompt = document.createElement("div");
    this.prompt.className = "interaction-prompt";

    this.notification = document.createElement("div");

    this.notification.className = "interaction-notification";

    state.ui.appendChild(this.notification);

    this.notificationTimer = null;

    Object.assign(this.prompt.style, {
      position: "fixed",
      bottom: "35%",
      left: "50%",
      transform: "translateX(-50%)",
      color: "#e5e0d5",
      fontFamily: "monospace",
      fontSize: "13px",
      letterSpacing: "2px",
      textShadow: "0 2px 8px #000",
      pointerEvents: "none",
      display: "none",
      zIndex: "100",
    });

    state.ui.appendChild(this.prompt);

  }

  register(object, label, onInteract) {
    this.objects.set(object, { label, onInteract });
    this.targets.push(object);
  }

  registerHitbox(bounds, label, onInteract, owner) {
    // A fixed target still works for a container whose open door and empty
    // interior leave gaps in the visible meshes. It isn't added to the scene.
    const target = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    this.hitboxes.set(target, { bounds, owner });
    this.updateHitbox(target, bounds);
    this.register(target, label, onInteract);
  }

  updateHitbox(target, bounds) {
    bounds.getSize(target.scale);
    bounds.getCenter(target.position);
    target.updateMatrixWorld(true);
  }

  visible(target) {
    for (let object = this.hitboxes.get(target)?.owner ?? target; object; object = object.parent) {
      if (!object.visible) return false;
    }
    return true;
  }

  interact() {
    this.update();
    this.active?.onInteract();
  }

  update() {
    this.active = null;
    this.prompt.style.display = "none";

    if (!this.state.active) return;

    for (const [target, { bounds }] of this.hitboxes) this.updateHitbox(target, bounds);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.center, this.camera);

    this.hits.length = 0;
    const hits = this.raycaster.intersectObjects(this.targets, true, this.hits);

    for (const hit of hits) {
      if (!this.visible(hit.object)) continue;
      for (let target = hit.object; target; target = target.parent) {
        const match = this.objects.get(target);
        if (!match || !this.visible(target)) continue;
        this.active = match;
        this.prompt.textContent = `[ E ] ${match.label}`;
        this.prompt.style.display = "block";
        return;
      }
    }
  }

  notify(message, duration = 3000) {
    clearTimeout(this.notificationTimer);

    this.notification.textContent = message;
    this.notification.hidden = false;

    this.notification.classList.add("visible");

    this.notificationTimer = setTimeout(() => {
      this.notification.classList.remove("visible");
    }, duration);
  }

  dismissNotification(message) {
    if (this.notification.textContent !== message) return;
    clearTimeout(this.notificationTimer);
    this.notification.classList.remove("visible");
    this.notification.hidden = true;
  }

  dispose() {
    clearTimeout(this.notificationTimer);
    for (const target of this.hitboxes.keys()) {
      target.geometry.dispose();
      target.material.dispose();
    }
  }
}
