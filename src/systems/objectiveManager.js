import { DoorPhase } from "../data/officeLayout.js";

const COMPLETION_FACTS = {
  reviewCaseFile: "caseFileInspected",
  establishReference: "originalReferenceDiscovered",
  accessTerminal: "terminalDiscovered",
  findCredentials: "terminalAuthenticated",
  retrieveReport: "reportRetrieved",
  locateCassette: "cassetteCollected",
  insertCassette: "cassetteInserted",
  reviewCassette: "cassetteClueRead",
  investigateBoard: "boardRecordInspected",
  unlockSafe: "safeUnlocked",
  attemptDoor: "doorAttempted",
  accessCorridor: "corridorEntered",
  actOneComplete: "doorSealed",
};

export function deriveObjective(facts, phase = DoorPhase.LOCKED_NO_KEY) {
  const objective = (id, description) => ({ id, description });
  if (facts.doorSealed || phase === DoorPhase.SEALED) return objective("actOneComplete", "Act I complete.");
  if (facts.corridorEntered) return objective("exitCommitted", "");
  if (phase === DoorPhase.AUTO_OPENING || phase === DoorPhase.OPEN) {
    return objective("accessCorridor", "Proceed into the corridor.");
  }
  if (facts.officeKeyCollected) {
    return facts.doorAttempted
      ? objective("findWayOut", "Find a way out.")
      : objective("attemptDoor", "Try the office door.");
  }
  if (facts.safeUnlocked) {
    return objective("recoverEvidence", facts.originalEvidenceCollected
      ? "Collect the office key from the safe."
      : "Recover the original evidence and office key.");
  }
  if (facts.cassetteClueRead) {
    return facts.boardInspected
      ? objective("unlockSafe", "Reconstruct the evidence sequence to open the safe.")
      : objective("investigateBoard", "Examine the records pinned to the evidence board.");
  }
  if (facts.cassetteInserted) return objective("reviewCassette", "Play or read the cassette recording.");
  if (facts.cassetteCollected) return objective("insertCassette", "Bring the cassette to the recorder.");
  if (facts.evidenceIndexRead) return objective("locateCassette", "Follow the index’s storage reference for the cassette.");
  if (facts.terminalAuthenticated) {
    return facts.reportRetrieved
      ? objective("reviewArchive", "Check the evidence index for the missing cassette.")
      : objective("retrieveReport", "Review the unfinished report and evidence index.");
  }
  if (!facts.caseFileInspected) return objective("reviewCaseFile", "Review the field assignment on the desk.");
  if (!facts.originalReferenceDiscovered) return objective("establishReference", "Match the assignment to the transfer register.");
  if (!facts.originalTransferInspected || !facts.amendedTransferInspected) {
    return objective("compareTransfers", "Compare the signed receipt and the departmental amendment.");
  }
  if (!facts.notebookInspected) return objective("findCredentials", "Read the investigator’s notebook.");
  return facts.terminalDiscovered
    ? objective("findCredentials", "Recover access to the terminal.")
    : objective("accessTerminal", "Access the office terminal.");
}

export class ObjectiveManager {
  constructor(saveManager, ui = document.body) {
    this.saveManager = saveManager;
    this.facts = saveManager.get("facts");
    this.timer = 0;
    this.revealed = false;

    this.container = document.createElement("div");
    this.container.className = "objective-hud";
    this.container.innerHTML = `
      <div class="objective-heading">CURRENT OBJECTIVE</div>
      <div class="objective-text" aria-live="polite"></div>
      <div class="journal-hint">J — JOURNAL</div>`;
    ui.appendChild(this.container);
    this.text = this.container.querySelector(".objective-text");
    this.refresh();
  }

  has(fact) {
    return Boolean(this.facts[fact]);
  }

  record(fact, evidence = null, extra = {}) {
    const knownEvidence = this.saveManager.get("collectedEvidence");
    const newFact = fact && !this.has(fact);
    const newEvidence = evidence && !knownEvidence.includes(evidence);
    if (!newFact && !newEvidence && Object.keys(extra).length === 0) return false;
    if (newFact) this.facts[fact] = true;
    Object.assign(this.saveManager.data, extra);
    this.revealed = true;
    this.refresh();

    const completed = new Set(this.saveManager.get("completedObjectives"));
    for (const [objective, requirement] of Object.entries(COMPLETION_FACTS)) {
      if (this.has(requirement)) completed.add(objective);
    }
    if (this.has("originalEvidenceCollected") && this.has("officeKeyCollected")) completed.add("recoverEvidence");

    this.saveManager.update({
      facts: this.facts,
      objective: this.current.id,
      completedObjectives: [...completed],
      collectedEvidence: newEvidence ? [...knownEvidence, evidence] : knownEvidence,
      terminalAuthenticated: this.has("terminalAuthenticated"),
    });
    return true;
  }

  refresh() {
    this.current = deriveObjective(this.facts, this.saveManager.get("doorProgress").phase);
    this.saveManager.data.objective = this.current.id;
    this.text.textContent = this.current.description;
    this.container.classList.toggle("visible", this.revealed && !!this.current.description);
  }

  update(delta) {
    if (this.revealed || !this.current.description) return;
    this.timer += delta;
    if (this.timer >= 5) {
      this.revealed = true;
      this.refresh();
    }
  }
}
