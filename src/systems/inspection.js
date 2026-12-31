export class InspectionSystem {
  constructor(state, objectives) {
    this.state = state;
    this.objectives = objectives;

    this.overlay = document.createElement("div");
    this.overlay.className = "inspection-overlay";

    document.body.appendChild(this.overlay);
  }

  open(documentData, fact) {
    if (!this.state.open(this.overlay)) return;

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

        <article class="inspection-paper ${
           documentData.handwritten ? "inspection-notebook" : ""
        }">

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

    const close = this.overlay.querySelector(".inspection-close");
    close.onclick = () => this.state.close(this.overlay);
    close.focus({ preventScroll: true });
    this.overlay.scrollTop = 0;
    this.objectives.record(fact, documentData.id);
  }
}
