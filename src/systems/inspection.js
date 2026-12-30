export class InspectionSystem {
  constructor(player, saveManager, pointerLock) {
    this.player = player;
    this.saveManager = saveManager;
    this.pointerLock = pointerLock;

    this.active = false;
    this.document = null;
    this.onRead = null;

    this.overlay = document.createElement("div");
    this.overlay.className = "inspection-overlay";

    document.body.appendChild(this.overlay);
  }

  open(documentData, onRead = null) {
    if (this.active) return;

    this.active = true;
    this.document = documentData;
    this.onRead = onRead;

    document.body.classList.add("game-inspecting");

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    this.overlay.innerHTML = `
      <div class="inspection-container">

        <div class="inspection-toolbar">

          <span>DOCUMENT INSPECTION</span>

          <button
            class="inspection-close"
            type="button"
            aria-label="Close document"
            title="Close document"
          >
            &times;
          </button>

        </div>

        <article class="inspection-paper">

          <header class="document-header">

            <span>${documentData.department}</span>

            <span class="document-stamp">
              ${documentData.classification}
            </span>

          </header>

          <div class="document-title">

            <h1>${documentData.title}</h1>

            <p>${documentData.subtitle}</p>

          </div>

          <div class="document-metadata">

            ${documentData.metadata
              .map(
                ([label, value]) => `
                  <div>
                    <strong>${label}:</strong>
                    ${value}
                  </div>
                `,
              )
              .join("")}

          </div>

          <div class="document-body">

            ${documentData.paragraphs
              .map((paragraph) => `<p>${paragraph}</p>`)
              .join("")}

          </div>

          <footer class="document-footer">

            <span>${documentData.reference}</span>

            <span>01 / 01</span>

          </footer>

        </article>

      </div>
    `;

    this.overlay
      .querySelector(".inspection-close")
      .addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();

        this.close();
      });

    this.overlay.classList.add("visible");
    this.overlay.scrollTop = 0;

    if (this.player.controls.isLocked) {
      this.player.controls.unlock();
    }
  }

  collectEvidence() {
    if (!this.document) return;

    const evidence = this.saveManager.get("collectedEvidence") || [];

    const id = this.document.id;

    if (!evidence.includes(id)) {
      this.saveManager.set("collectedEvidence", [...evidence, id]);

      this.onRead?.();
    }
  }

  close() {
    if (!this.active) return;

    // Prevent closing documents behind the pause menu.
    if (document.body.classList.contains("game-paused")) {
      return;
    }

    this.collectEvidence();

    document.body.classList.add("game-resuming");

    this.active = false;

    this.document = null;
    this.onRead = null;

    this.player.keys = {};
    this.player.velocity?.set(0, 0, 0);

    this.overlay.classList.remove("visible");

    document.body.classList.remove("game-inspecting");

    // Restore canvas focus and mouse capture.
    this.pointerLock.capture();
  }
}
