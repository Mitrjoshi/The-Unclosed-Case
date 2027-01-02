export class GameplayState {
  constructor(player, { ui = document.body, signal } = {}) {
    this.player = player;
    this.ui = ui;
    this.signal = signal;
    this.ready = false;
    this.intro = true;
    this.paused = false;
    this.overlay = null;
    this.onInterrupt = null;
    this.ending = null;
  }

  get running() {
    return this.ready && !this.intro && !this.paused && !this.ending && !document.hidden;
  }

  get active() {
    return this.running && !this.overlay;
  }

  get canPause() {
    return this.ready && !this.intro && this.ending !== "gameOver";
  }

  end(phase) {
    this.ending = phase;
    this.intro = false;
    this.player.clearMovement();
    this.player.controls.enabled = false;
    document.body.classList.add("game-ending");
    const onInterrupt = this.onInterrupt;
    this.dismissInspection();
    onInterrupt?.();
    if (phase === "gameOver" && document.pointerLockElement) this.player.controls.unlock();
  }

  clearEnding() {
    if (!this.ending) return;
    this.ending = null;
    this.player.controls.enabled = !this.paused;
    document.body.classList.remove("game-ending");
  }

  open(overlay, onInterrupt) {
    if (!this.active) return false;

    this.overlay = overlay;
    this.onInterrupt = onInterrupt;
    overlay.inert = false;
    document.body.classList.add("game-inspecting");
    overlay.classList.add("visible");
    this.player.clearMovement();
    if (document.pointerLockElement) this.player.controls.unlock();
    return true;
  }

  close(overlay) {
    if (this.overlay !== overlay || !this.running) return false;

    this.dismissInspection();
    this.pointerLock.tryCapture();
    return true;
  }

  dismissInspection() {
    if (!this.overlay) return;
    this.overlay.inert = true;
    this.overlay.classList.remove("visible");
    document.body.classList.remove("game-inspecting");
    this.overlay = this.onInterrupt = null;
  }
}
