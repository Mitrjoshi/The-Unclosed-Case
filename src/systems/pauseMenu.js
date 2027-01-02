export class PauseMenu {
  constructor({ player, audio, state, saveProgress, restart, onChange }) {
    this.player = player;
    this.audio = audio;
    this.state = state;
    this.saveProgress = saveProgress;
    this.restartInvestigation = restart;
    this.onChange = onChange;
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
    (state.ui ?? document.body).appendChild(this.overlay);
    this.status = this.overlay.querySelector(".pause-status");
    this.resumeButton = this.overlay.querySelector('[data-action="resume"]');
    this.saveButton = this.overlay.querySelector('[data-action="save"]');
    this.resumeButton.onclick = () => this.resume();
    this.saveButton.onclick = () => this.save();
    this.overlay.querySelector('[data-action="restart"]').onclick = () => this.restart();

    player.controls.addEventListener("unlock", () => {
      // An inspection can be interrupted while its unlock event is still queued.
      if (!state.overlay && !state.ending) this.pause();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.pause();
    }, { signal: state.signal });
    window.addEventListener("blur", () => this.pause(), { signal: state.signal });
    window.addEventListener("pagehide", () => this.pause(), { signal: state.signal });

    window.addEventListener("keydown", (event) => {
      if (!state.canPause || event.repeat) return;
      if (event.code !== "Escape" && event.code !== "KeyP") return;
      if (event.code === "KeyP" && (event.target?.matches?.("input, textarea") || event.target?.isContentEditable)) return;

      event.preventDefault();
      event.stopImmediatePropagation();
      if (!state.paused) this.pause();
      else if (performance.now() - this.pausedAt > 180) this.resume();
    }, { capture: true, signal: state.signal });
  }

  pause() {
    const { state, player } = this;
    if (!state.canPause || state.paused) return;

    state.paused = true;
    this.pausedAt = performance.now();
    this.lastFocus = document.activeElement;
    if (state.overlay) state.overlay.inert = true;
    player.clearMovement();
    player.controls.enabled = false;
    document.body.classList.add("game-paused");
    if (document.pointerLockElement) player.controls.unlock();

    this.status.textContent = "";
    this.saveButton.disabled = state.ending === "fatalEncounter";
    this.overlay.classList.add("visible");
    this.resumeButton.focus({ preventScroll: true });

    this.audio.stop("footsteps");
    this.audio.suspend();
    if (!state.ending) this.saveProgress();
    this.onChange();
  }

  resume() {
    const { state } = this;
    if (!state.paused || !state.canPause || document.hidden || !document.hasFocus()) return;

    state.paused = false;
    this.player.controls.enabled = !state.ending;
    this.overlay.classList.remove("visible");
    document.body.classList.remove("game-paused");
    clearTimeout(this.statusTimer);
    this.onChange();
    this.audio.resumeContext();

    if (state.overlay) {
      state.overlay.inert = false;
      if (state.overlay.contains(this.lastFocus)) this.lastFocus.focus({ preventScroll: true });
      else state.overlay.querySelector("input, button")?.focus({ preventScroll: true });
    } else if (!state.ending) {
      state.pointerLock.tryCapture();
    }
  }

  save() {
    const saved = this.saveProgress();
    this.status.textContent = saved ? "Investigation saved." : "Save unavailable.";
    clearTimeout(this.statusTimer);
    this.statusTimer = setTimeout(() => { this.status.textContent = ""; }, 2500);
  }

  restart() {
    if (!window.confirm("Restart the investigation from the beginning? All saved progress will be lost.")) return;
    this.player.clearMovement();
    this.restartInvestigation();
  }

  dispose() {
    clearTimeout(this.statusTimer);
    this.overlay.remove();
    document.body.classList.remove("game-paused");
  }
}
