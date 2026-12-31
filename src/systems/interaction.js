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
    this.hits = [];
    this.active = null;

    // Interaction prompt
    this.prompt = document.createElement("div");
    this.prompt.className = "interaction-prompt";

    this.notification = document.createElement("div");

    this.notification.className = "interaction-notification";

    document.body.appendChild(this.notification);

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

    document.body.appendChild(this.prompt);

  }

  register(object, label, onInteract) {
    this.objects.set(object, { label, onInteract });
    this.targets.push(object);
  }

  registerHitbox(bounds, label, onInteract) {
    // A fixed target still works for a container whose open door and empty
    // interior leave gaps in the visible meshes. It isn't added to the scene.
    const size = bounds.getSize(new THREE.Vector3());
    const target = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial());
    bounds.getCenter(target.position);
    target.updateMatrixWorld(true);
    this.register(target, label, onInteract);
  }

  interact() {
    this.update();
    this.active?.onInteract();
  }

  update() {
    this.active = null;
    this.prompt.style.display = "none";

    if (!this.state.active) return;

    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.center, this.camera);

    this.hits.length = 0;
    const hits = this.raycaster.intersectObjects(this.targets, true, this.hits);

    if (!hits.length) return;

    let target = hits[0].object;

    while (target) {
      const match = this.objects.get(target);

      if (match) {
        this.active = match;
        break;
      }

      target = target.parent;
    }

    if (this.active) {
      this.prompt.textContent = `[ E ] ${this.active.label}`;

      this.prompt.style.display = "block";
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
}
