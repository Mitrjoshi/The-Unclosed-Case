export class PointerLockManager {
  constructor(player, state) {
    this.controls = player.controls;
    this.state = state;
    this.nextRequest = 0;
    state.pointerLock = this;

    this.controls.addEventListener("lock", () => {
      // A request may resolve after a modal or pause has already opened.
      if (!state.active) {
        this.controls.unlock();
        return;
      }
      this.focusCanvas();
    });

    this.controls.domElement.addEventListener("click", () => this.tryCapture(), { signal: state.signal });
    window.addEventListener("focus", () => this.focusCanvas(), { signal: state.signal });
  }

  focusCanvas() {
    const canvas = this.controls.domElement;
    if (this.state.active && document.activeElement !== canvas) {
      canvas.focus({ preventScroll: true });
    }
  }

  tryCapture() {
    if (!this.state.active) return;
    this.focusCanvas();
    if (document.pointerLockElement || performance.now() < this.nextRequest) return;

    // Call only from user gestures. Browsers may briefly reject re-locking
    // after Escape; a later gesture can retry without affecting WASD.
    this.nextRequest = performance.now() + 200;
    try {
      this.controls.domElement.requestPointerLock()?.catch(() => {});
    } catch {
      // Capturing the mouse is optional for keyboard movement.
    }
  }
}
