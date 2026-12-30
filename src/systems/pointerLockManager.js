export class PointerLockManager {
  constructor(player) {
    this.player = player;
    this.controls = player.controls;

    this.pending = false;
    this.requesting = false;
    this.requestTimer = null;

    this.canCapture = () => false;

    // Reset state when pointer lock succeeds.
    this.controls.addEventListener("lock", () => {
      this.finish();
    });

    // Allow another attempt if the browser rejects capture.
    document.addEventListener("pointerlockerror", () => {
      this.requesting = false;

      clearTimeout(this.requestTimer);
    });

    // Automatically capture on the next valid mouse interaction.
    window.addEventListener("click", () => {
      this.tryCapture();
    });

    // Automatically capture on the next valid keyboard interaction.
    window.addEventListener("keydown", (event) => {
      if (event.repeat) return;

      if (event.code === "Escape" || event.code === "KeyP") {
        return;
      }

      this.tryCapture();
    });

    // Restore canvas focus when returning to the browser.
    window.addEventListener("focus", () => {
      if (!this.canCapture()) return;

      this.focusCanvas();
    });
  }

  setCaptureCondition(callback) {
    this.canCapture = callback;
  }

  isLocked() {
    return document.pointerLockElement === this.controls.domElement;
  }

  focusCanvas() {
    const canvas = this.controls.domElement;

    if (!canvas) return;

    canvas.tabIndex = -1;

    if (document.activeElement !== canvas) {
      canvas.focus({
        preventScroll: true,
      });
    }
  }

  prepare() {
    this.pending = true;

    document.body.classList.add("game-resuming");
  }

  capture() {
    if (this.isLocked()) {
      this.finish();
      return;
    }

    if (this.requesting) return;

    this.prepare();
    this.focusCanvas();

    this.requesting = true;

    clearTimeout(this.requestTimer);

    try {
      this.controls.lock();
    } catch (error) {
      this.requesting = false;

      console.warn("Pointer lock unavailable:", error);
    }

    // Release the request guard if capture does not succeed.
    this.requestTimer = setTimeout(() => {
      this.requesting = false;
    }, 500);
  }

  tryCapture() {
    if (document.hidden) return;
    if (!this.canCapture()) return;

    if (this.isLocked()) {
      this.finish();
      return;
    }

    this.capture();
  }

  update() {
    if (document.hidden) return;
    if (!this.canCapture()) return;

    // Maintain keyboard focus without repeatedly
    // requesting browser pointer lock.
    this.focusCanvas();
  }

  waitForClick() {
    this.prepare();
    this.focusCanvas();
  }

  finish() {
    clearTimeout(this.requestTimer);

    this.pending = false;
    this.requesting = false;

    document.body.classList.remove("game-resuming");

    this.focusCanvas();
  }
}
