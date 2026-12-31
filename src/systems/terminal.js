import { ARCHIVE_FILES } from "../data/documents.js";
import { recordContent } from "./evidencePanel.js";

export class TerminalSystem {
  constructor(state, objectives) {
    this.state = state;
    this.objectives = objectives;
    this.password = "04723";
    this.overlay = document.createElement("div");
    this.overlay.className = "terminal-overlay";
    document.body.appendChild(this.overlay);
  }

  open() {
    if (!this.state.open(this.overlay)) return;
    this.objectives.record("terminalDiscovered");
    if (this.objectives.has("terminalAuthenticated")) this.renderDesktop();
    else this.renderLogin();
  }

  render(content) {
    this.overlay.innerHTML = `
      <div class="terminal-container" role="dialog" aria-label="DOI terminal">
        <div class="terminal-toolbar">
          <span>DOI TERMINAL / FIELD OFFICE 2B</span>
          <button class="terminal-close" type="button" aria-label="Close terminal">&times;</button>
        </div>
        <div class="terminal-content">${content}</div>
      </div>`;
    this.overlay.querySelector(".terminal-close").onclick = () => this.state.close(this.overlay);
  }

  renderLogin() {
    this.render(`
      <div class="terminal-heading">ACCESS RESTRICTED</div>
      <form class="terminal-login">
        <label for="terminal-password">PASSWORD:</label>
        <input id="terminal-password" type="password" autocomplete="off"
          spellcheck="false" inputmode="numeric" maxlength="20">
      </form>
      <div class="terminal-status" role="status"></div>
      <div class="terminal-muted">Hint: Refer to the investigator’s personal records.</div>
      <div class="terminal-hint">ENTER — SUBMIT</div>`);

    const input = this.overlay.querySelector("#terminal-password");
    const status = this.overlay.querySelector(".terminal-status");
    this.overlay.querySelector("form").onsubmit = (event) => {
      event.preventDefault();
      if (this.state.paused) return;
      if (input.value.trim() !== this.password) {
        status.textContent = "ACCESS DENIED — INVALID CREDENTIALS";
        status.classList.add("error");
        input.value = "";
        input.focus();
        return;
      }
      this.objectives.record("terminalAuthenticated");
      this.renderDesktop();
    };
    input.focus({ preventScroll: true });
  }

  renderDesktop(returnTo) {
    this.render(`
      <div class="terminal-heading">ACCESS GRANTED</div>
      <div class="terminal-muted">LOCAL ARCHIVE / WORKING DIRECTORY</div>
      <div class="terminal-files">
        ${ARCHIVE_FILES.map(({ id, title }) => `<button data-file="${id}">&gt; ${title}</button>`).join("")}
        <button disabled>&gt; INVESTIGATION_LOG.TXT [CORRUPTED]</button>
      </div>`);
    for (const file of ARCHIVE_FILES) {
      this.overlay.querySelector(`[data-file="${file.id}"]`).onclick = () => this.readFile(file);
    }
    this.overlay.querySelector(returnTo ? `[data-file="${returnTo}"]` : "[data-file]").focus({ preventScroll: true });
  }

  readFile(file) {
    this.objectives.record(file.fact, file.id);
    this.render(`
      <div class="terminal-heading">${file.title}</div>
      ${recordContent(file)}
      ${file.id === "unfinishedReport" ? '<div class="terminal-warning">[END OF FILE — UNEXPECTED TERMINATION]</div>' : ""}
      <div class="terminal-divider"></div>
      <button type="button" class="terminal-back">&lt; RETURN TO ARCHIVE</button>`);
    const back = this.overlay.querySelector(".terminal-back");
    back.onclick = () => this.renderDesktop(file.id);
    back.focus({ preventScroll: true });
  }
}
