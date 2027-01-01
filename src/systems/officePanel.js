export class OfficePanel {
  constructor(state, title, className) {
    this.state = state;
    this.overlay = document.createElement("div");
    this.overlay.className = `terminal-overlay office-overlay ${className}`;
    this.overlay.innerHTML = `
      <div class="terminal-container" role="dialog" aria-label="${title}">
        <div class="terminal-toolbar">
          <span>${title}</span>
          <button type="button" class="terminal-close" aria-label="Close">&times;</button>
        </div>
        <div class="terminal-content"></div>
      </div>`;
    this.closeButton = this.overlay.querySelector(".terminal-close");
    this.content = this.overlay.querySelector(".terminal-content");
    this.closeButton.onclick = () => this.close();
    document.body.appendChild(this.overlay);
  }

  get active() {
    return this.state.overlay === this.overlay;
  }

  open(onInterrupt) {
    if (!this.state.open(this.overlay, onInterrupt)) return false;
    this.closeButton.focus({ preventScroll: true });
    return true;
  }

  close() {
    return this.state.close(this.overlay);
  }
}
