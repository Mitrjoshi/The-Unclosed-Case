export class GameplayState {
  constructor(player) {
    this.player = player;
    this.ready = false;
    this.intro = true;
    this.paused = false;
    this.overlay = null;
    this.ending = null;
  }

  get active() {
    return this.ready && !this.intro && !this.paused && !this.overlay && !this.ending && !document.hidden;
  }

  end(phase) {
    this.ending = phase;
    this.intro = false;
    this.player.clearMovement();
    this.player.controls.enabled = false;
    document.body.classList.add("game-ending");
    if (phase === "gameOver" && document.pointerLockElement) this.player.controls.unlock();
  }

  clearEnding() {
    if (!this.ending) return;
    this.ending = null;
    this.player.controls.enabled = true;
    document.body.classList.remove("game-ending");
  }

  open(overlay) {
    if (!this.active) return false;

    this.overlay = overlay;
    document.body.classList.add("game-inspecting");
    overlay.classList.add("visible");
    this.player.clearMovement();
    if (document.pointerLockElement) this.player.controls.unlock();
    return true;
  }

  close(overlay) {
    if (this.overlay !== overlay || this.paused) return false;

    overlay.classList.remove("visible");
    document.body.classList.remove("game-inspecting");
    this.overlay = null;
    this.pointerLock.tryCapture();
    return true;
  }
}
