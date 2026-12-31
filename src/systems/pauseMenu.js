export class PauseMenu {
  constructor(player, audio, saveManager, state) {
    this.player = player;
    this.audio = audio;
    this.saveManager = saveManager;
    this.state = state;
    this.pausedAt = 0;
    this.lastFocus = null;
    this.statusTimer = null;

    this.overlay = document.createElement("div");
    this.overlay.className = "pause-overlay";
    this.overlay.innerHTML = `
      <div class="pause-panel">
        <div class="pause-subtitle">CONFIDENTIAL / FIELD ASSIGNMENT</div>
        <h1>PAUSED</h1>
        <div class="pause-divider"></div>
        <button data-action="resume"><span>▶</span> Resume investigation</button>
        <button data-action="save"><span>↓</span> Save game</button>
        <button data-action="restart"><span>↻</span> Restart investigation</button>
        <div class="pause-divider"></div>
        <div class="pause-hint">ESC / P — RESUME</div>
        <div class="pause-status" role="status"></div>
      </div>
    `;
    document.body.appendChild(this.overlay);
    this.status = this.overlay.querySelector(".pause-status");
    this.resumeButton = this.overlay.querySelector('[data-action="resume"]');
    this.resumeButton.onclick = () => this.resume();
    this.overlay.querySelector('[data-action="save"]').onclick = () => this.save();
    this.overlay.querySelector('[data-action="restart"]').onclick = () => this.restart();

    player.controls.addEventListener("unlock", () => {
      if (!state.overlay) this.pause();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.pause();
    });

    window.addEventListener("keydown", (event) => {
      if (!state.ready || state.intro || state.ending || event.repeat) return;
      if (event.code !== "Escape" && event.code !== "KeyP") return;
      if (event.code === "KeyP" && (event.target.matches?.("input, textarea") || event.target.isContentEditable)) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (!state.paused) this.pause();
      else if (performance.now() - this.pausedAt > 180) this.resume();
    }, true);
  }

  pause() {
    const { state, player } = this;
    if (!state.ready || state.intro || state.paused || state.ending) return;

    state.paused = true;
    this.pausedAt = performance.now();
    this.lastFocus = document.activeElement;
    if (state.overlay) state.overlay.inert = true;
    player.clearMovement();
    document.body.classList.add("game-paused");
    if (document.pointerLockElement) player.controls.unlock();

    this.status.textContent = "";
    this.overlay.classList.add("visible");
    this.resumeButton.focus({ preventScroll: true });

    this.audio.stop("footsteps");
    this.audio.suspend();
    this.saveManager.savePlayer(player.camera);
  }

  resume() {
    const { state } = this;
    if (!state.paused || state.ending || document.hidden) return;

    state.paused = false;
    this.overlay.classList.remove("visible");
    document.body.classList.remove("game-paused");
    clearTimeout(this.statusTimer);
    this.audio.resumeContext();

    if (state.overlay) {
      state.overlay.inert = false;
      if (state.overlay.contains(this.lastFocus)) this.lastFocus.focus({ preventScroll: true });
      else state.overlay.querySelector("input, button")?.focus({ preventScroll: true });
    } else {
      state.pointerLock.tryCapture();
    }
  }

  save() {
    const saved = this.saveManager.savePlayer(this.player.camera);
    this.status.textContent = saved ? "Investigation saved." : "Save unavailable.";
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => { this.status.textContent = ""; }, 2500);
  }

  restart() {
    if (!window.confirm("Restart the investigation from the beginning? All saved progress will be lost.")) return;
    this.player.clearMovement();
    this.saveManager.reset();
  }
}
