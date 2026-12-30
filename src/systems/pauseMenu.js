export class PauseMenu {
  constructor(player, audio, saveManager, intro, pointerLock) {
    this.player = player;
    this.audio = audio;
    this.saveManager = saveManager;
    this.intro = intro;
    this.pointerLock = pointerLock;

    this.paused = false;
    this.statusTimer = null;

    this.pausedFromInspection = false;

    this.lastPauseTime = 0;

    this.overlay = document.createElement("div");
    this.overlay.className = "pause-overlay";

    this.overlay.innerHTML = `
      <div class="pause-panel">

        <div class="pause-subtitle">
          CONFIDENTIAL / CASE NO. 047
        </div>

        <h1>PAUSED</h1>

        <div class="pause-divider"></div>

        <button data-action="resume">
          <span>▶</span>
          Resume investigation
        </button>

        <button data-action="save">
          <span>↓</span>
          Save game
        </button>

        <button data-action="restart">
          <span>↻</span>
          Restart investigation
        </button>

        <div class="pause-divider"></div>

        <div class="pause-hint">
          ESC / P — RESUME
        </div>

        <div class="pause-status"></div>

      </div>
    `;

    document.body.appendChild(this.overlay);

    this.status = this.overlay.querySelector(".pause-status");

    // ==========================================
    // BUTTON EVENTS
    // ==========================================

    this.overlay
      .querySelector('[data-action="resume"]')
      .addEventListener("click", () => {
        this.resume();
      });

    this.overlay
      .querySelector('[data-action="save"]')
      .addEventListener("click", () => {
        this.save();
      });

    this.overlay
      .querySelector('[data-action="restart"]')
      .addEventListener("click", () => {
        this.restart();
      });

    // ==========================================
    // POINTER LOCK EVENTS
    // ==========================================

    this.player.controls.addEventListener("unlock", () => {
      if (this.intro.active) return;
      if (this.paused) return;
      if (this.isInspecting()) return;
      if (this.isTransitioning()) return;

      this.pause();
    });

    this.player.controls.addEventListener("lock", () => {
      if (this.paused && !this.pausedFromInspection) {
        this.finishResume();
      }
    });

    // ==========================================
    // KEYBOARD EVENTS
    // ==========================================

    this.escapeResumePending = false;

    window.addEventListener(
      "keydown",
      (event) => {
        if (event.repeat) return;
        if (this.intro.active) return;

        const isPauseKey = event.code === "Escape" || event.code === "KeyP";

        if (!isPauseKey) return;

        event.preventDefault();
        event.stopImmediatePropagation();

        if (this.isTransitioning()) return;

        if (this.paused) {
          if (event.code === "Escape") {
            if (performance.now() - this.lastPauseTime < 200) {
              return;
            }

            // Resume when Escape is released.
            this.escapeResumePending = true;
            return;
          }

          this.resume();
          return;
        }

        this.escapeResumePending = false;

        this.pause();
      },
      true,
    );

    window.addEventListener(
      "keyup",
      (event) => {
        if (event.code !== "Escape") return;
        if (!this.escapeResumePending) return;

        this.escapeResumePending = false;

        event.preventDefault();
        event.stopImmediatePropagation();

        if (!this.paused) return;
        if (this.isTransitioning()) return;

        this.resume();
      },
      true,
    );

    // ==========================================
    // TAB VISIBILITY
    // ==========================================

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) return;
      if (this.intro.active) return;
      if (this.paused) return;
      if (this.isTransitioning()) return;

      this.pause();
    });
  }

  // ==========================================
  // STATE HELPERS
  // ==========================================

  isInspecting() {
    return document.body.classList.contains("game-inspecting");
  }

  isTransitioning() {
    return (
      this.pointerLock.pending ||
      document.body.classList.contains("game-resuming")
    );
  }

  // ==========================================
  // TOGGLE
  // ==========================================

  toggle() {
    if (this.isTransitioning()) return;

    if (this.paused) {
      this.resume();
    } else {
      this.pause();
    }
  }

  // ==========================================
  // PAUSE
  // ==========================================

  pause() {
    if (this.paused) return;
    if (this.intro.active) return;
    if (this.isTransitioning()) return;

    // Remember what the player was doing.
    this.pausedFromInspection = this.isInspecting();

    this.paused = true;
    this.lastPauseTime = performance.now();

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    document.body.classList.add("game-paused");

    // Release pointer lock only if it is active.
    if (document.pointerLockElement) {
      this.player.controls.unlock();
    }

    this.overlay.classList.add("visible");

    clearTimeout(this.statusTimer);

    this.status.textContent = "";

    this.audio.stop("footsteps");

    this.audio.listener.context.suspend().catch(console.error);

    this.saveManager.savePlayer(this.player.camera);
  }

  // ==========================================
  // RESUME
  // ==========================================

  resume() {
    if (!this.paused) return;

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    // Return to the document without capturing the mouse.
    if (this.pausedFromInspection && this.isInspecting()) {
      this.finishResume();
      return;
    }

    // Close the pause menu immediately.
    this.finishResume();

    // Attempt to restore mouse capture.
    this.pointerLock.capture();
  }

  // ==========================================
  // FINISH RESUME
  // ==========================================

  finishResume() {
    this.paused = false;
    this.pausedFromInspection = false;

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    clearTimeout(this.statusTimer);

    this.status.textContent = "";

    this.overlay.classList.remove("visible");

    document.body.classList.remove("game-paused");

    this.audio.listener.context.resume().catch(console.error);
  }

  // ==========================================
  // SAVE GAME
  // ==========================================

  save() {
    this.saveManager.savePlayer(this.player.camera);

    clearTimeout(this.statusTimer);

    this.status.textContent = "Save requested.";

    this.statusTimer = setTimeout(() => {
      this.status.textContent = "";
    }, 2500);
  }

  // ==========================================
  // RESTART GAME
  // ==========================================

  restart() {
    const confirmed = window.confirm(
      "Restart the investigation? All saved progress will be lost.",
    );

    if (!confirmed) return;

    this.saveManager.reset();
  }
}
