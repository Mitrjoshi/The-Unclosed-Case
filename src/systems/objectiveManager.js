const OBJECTIVES = {
  reviewCaseFile: "Review the case file.",

  accessTerminal: "Access the office terminal.",

  findCredentials: "Locate the terminal password.",

  retrieveReport: "Retrieve the unfinished report.",
};

export class ObjectiveManager {
  constructor(saveManager) {
    this.saveManager = saveManager;

    this.timer = 0;
    this.revealed = false;

    this.current = saveManager.get("objective") || "reviewCaseFile";

    const evidence = saveManager.get("collectedEvidence") || [];

    // Recover progress if the case file was
    // collected before the objective was saved.
    if (this.current === "reviewCaseFile" && evidence.includes("caseFile")) {
      this.current = "accessTerminal";

      saveManager.set("objective", this.current);
    }

    this.container = document.createElement("div");

    this.container.className = "objective-hud";

    this.container.innerHTML = `
      <div class="objective-heading">
        CURRENT OBJECTIVE
      </div>

      <div class="objective-text"></div>
    `;

    document.body.appendChild(this.container);

    this.text = this.container.querySelector(".objective-text");

    this.text.textContent =
      OBJECTIVES[this.current] || OBJECTIVES.reviewCaseFile;
  }

  setObjective(id, description = null) {
    this.current = id;

    this.text.textContent = description || OBJECTIVES[id] || id;

    this.saveManager.set("objective", id);

    this.revealed = true;

    this.show();
  }

  isCurrent(id) {
    return this.current === id;
  }

  complete(id, nextObjective) {
    const completed = this.saveManager.get("completedObjectives") || [];

    if (!completed.includes(id)) {
      this.saveManager.set("completedObjectives", [...completed, id]);
    }

    if (nextObjective && this.current === id) {
      this.setObjective(nextObjective);
    }
  }

  show() {
    this.container.classList.add("visible");
  }

  hide() {
    this.container.classList.remove("visible");
  }

  update(delta) {
    if (this.revealed) return;

    this.timer += delta;

    if (this.timer >= 5) {
      this.revealed = true;

      this.show();
    }
  }
}
