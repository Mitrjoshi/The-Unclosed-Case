import * as THREE from "three";

export class InteractionSystem {
  constructor(camera, controls) {
    this.camera = camera;
    this.controls = controls;

    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 2;

    this.center = new THREE.Vector2(0, 0);
    this.objects = [];
    this.active = null;

    // Interaction prompt
    this.prompt = document.createElement("div");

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

    window.addEventListener("keydown", (event) => {
      if (
        event.code === "KeyE" &&
        !event.repeat &&
        this.controls.isLocked &&
        this.active
      ) {
        this.active.onInteract();
      }
    });
  }

  register(object, label, onInteract) {
    this.objects.push({
      object,
      label,
      onInteract,
    });
  }

  update() {
    this.active = null;
    this.prompt.style.display = "none";

    if (document.body.classList.contains("game-inspecting")) {
      return;
    }

    if (!this.controls.isLocked) return;

    this.raycaster.setFromCamera(this.center, this.camera);

    const hits = this.raycaster.intersectObjects(
      this.objects.map((item) => item.object),
      true,
    );

    if (!hits.length) return;

    let target = hits[0].object;

    while (target) {
      const match = this.objects.find((item) => item.object === target);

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

    this.notification.classList.add("visible");

    this.notificationTimer = setTimeout(() => {
      this.notification.classList.remove("visible");
    }, duration);
  }
}
