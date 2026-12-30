export class TerminalSystem {
  constructor(player, saveManager, pointerLock, objectives) {
    this.player = player;
    this.saveManager = saveManager;
    this.pointerLock = pointerLock;
    this.objectives = objectives;

    this.active = false;

    this.authenticated = saveManager.get("terminalAuthenticated") || false;

    this.password = "04723";

    this.overlay = document.createElement("div");
    this.overlay.className = "terminal-overlay";

    document.body.appendChild(this.overlay);
  }

  open() {
    if (this.active) return;

    this.active = true;

    // Reuse the document inspection gameplay state.
    document.body.classList.add("game-inspecting");

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    if (this.player.controls.isLocked) {
      this.player.controls.unlock();
    }

    this.overlay.classList.add("visible");

    if (this.authenticated) {
      this.renderDesktop();
    } else {
      this.renderLogin();

      this.objectives.complete("accessTerminal", "findCredentials");
    }
  }

  render(content) {
    this.overlay.innerHTML = `
    <div class="terminal-container">

      <div class="terminal-toolbar">
        <span>DOI TERMINAL / 047</span>

        <button
          class="terminal-close"
          type="button"
          aria-label="Close terminal"
        >
          &times;
        </button>
      </div>

      <div class="terminal-content">
        ${content}
      </div>

    </div>
  `;

    this.overlay
      .querySelector(".terminal-close")
      .addEventListener("click", (event) => {
        event.stopPropagation();

        this.close();
      });
  }

  renderLogin() {
    this.render(`
    <div class="terminal-heading">
      ACCESS RESTRICTED
    </div>

    <p>Enter password to continue.</p>

    <form class="terminal-login">

      <label for="terminal-password">
        PASSWORD:
      </label>

      <input
        id="terminal-password"
        type="password"
        autocomplete="off"
        spellcheck="false"
        maxlength="20"
      />

    </form>

    <div class="terminal-status"></div>

    <div class="terminal-muted">
      Hint: Refer to the investigator's personal notes.
    </div>

    <div class="terminal-hint">
      ENTER — SUBMIT
    </div>
  `);

    const form = this.overlay.querySelector(".terminal-login");

    const input = this.overlay.querySelector("#terminal-password");

    form.addEventListener("submit", (event) => {
      event.preventDefault();

      if (document.body.classList.contains("game-paused")) {
        return;
      }

      this.authenticate(input.value.trim());
    });

    input.focus({
      preventScroll: true,
    });
  }

  authenticate(password) {
    const status = this.overlay.querySelector(".terminal-status");

    const input = this.overlay.querySelector("#terminal-password");

    if (password !== this.password) {
      status.textContent = "ACCESS DENIED — INVALID CREDENTIALS";

      status.classList.add("error");

      input.value = "";
      input.focus();

      return;
    }

    this.authenticated = true;

    this.saveManager.set("terminalAuthenticated", true);

    this.objectives.complete("findCredentials", "retrieveReport");

    this.renderDesktop();
  }

  renderDesktop() {
    this.render(`
    <div class="terminal-heading">
      ACCESS GRANTED
    </div>

    <div class="terminal-muted">
      LOCAL ARCHIVE / CASE 047
    </div>

    <div class="terminal-files">

      <button data-file="report">
        > UNFINISHED_REPORT.TXT
      </button>

      <button disabled>
        > INVESTIGATION_LOG.TXT [CORRUPTED]
      </button>

      <button disabled>
        > EVIDENCE_INDEX.DAT [UNAVAILABLE]
      </button>

    </div>
  `);

    this.overlay
      .querySelector('[data-file="report"]')
      .addEventListener("click", () => {
        if (document.body.classList.contains("game-paused")) {
          return;
        }

        this.renderReport();
      });
  }

  renderReport() {
    this.render(`
      <div class="terminal-heading">
        UNFINISHED_REPORT.TXT
      </div>

      <div class="terminal-muted">
        CASE 047 / DRAFT / NOT SUBMITTED
      </div>

      <div class="terminal-divider"></div>

      <div class="terminal-report">

        <p>
          The discrepancies identified during the
          preliminary review are not consistent with
          routine administrative errors.
        </p>

        <p>
          Several original records have been replaced.
          The dates recorded in the departmental archive
          do not correspond with the physical evidence.
        </p>

        <p>
          I have retained the original material separately.
          It must not be returned to the archive until
          the discrepancies have been independently verified.
        </p>

        <p>
          Further details have been recorded on the
          cassette retained in this office.
        </p>

        <p>
          If this report remains unfinished, the next
          investigator should—
        </p>

      </div>

      <div class="terminal-warning">
        [END OF FILE — UNEXPECTED TERMINATION]
      </div>

      <div class="terminal-divider"></div>

      <button
        class="terminal-back"
        type="button"
      >
        &lt; RETURN TO ARCHIVE
      </button>
    `);

    this.overlay
      .querySelector(".terminal-back")
      .addEventListener("click", () => {
        this.renderDesktop();
      });
  }

  close() {
    if (!this.active) return;

    if (document.body.classList.contains("game-paused")) {
      return;
    }

    document.body.classList.add("game-resuming");

    this.active = false;

    this.overlay.classList.remove("visible");

    this.overlay.innerHTML = "";

    document.body.classList.remove("game-inspecting");

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    this.pointerLock.capture();
  }
}
