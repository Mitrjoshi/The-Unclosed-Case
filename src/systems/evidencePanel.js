import { ARCHIVE_FILES, BOARD_ENTRIES, CASSETTE_LINES, DOCUMENTS, TRANSFER_RECORDS } from "../data/documents.js";
import { OfficePanel } from "./officePanel.js";

export function recordContent(record) {
  return `
    <div class="terminal-muted">${record.subtitle ?? ""}</div>
    ${record.metadata?.length ? `<dl class="record-metadata">
      ${record.metadata.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}
    </dl>` : ""}
    <div class="terminal-report">${record.paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join("")}</div>`;
}

export function journalSections(knownIds, cassetteLines) {
  const known = new Set(knownIds);
  const discovered = (records) => records.filter((record) => known.has(record.id));
  const transcript = CASSETTE_LINES.slice(0, cassetteLines).map(([, text]) => text);
  return [
    { title: "Case records", records: discovered([DOCUMENTS.caseFile, DOCUMENTS.safeNote]) },
    { title: "Personal notes", records: discovered([DOCUMENTS.personalNotebook, DOCUMENTS.safeInstruction]) },
    { title: "Transfer records", records: discovered(TRANSFER_RECORDS) },
    { title: "Terminal files", records: discovered(ARCHIVE_FILES) },
    { title: "Cassette transcript", records: transcript.length ? [{
      id: "cassetteTranscript", title: "Working cassette", subtitle: "Transcript heard or read so far", paragraphs: transcript,
    }] : [] },
    { title: "Evidence board entries", records: discovered(BOARD_ENTRIES) },
  ].filter(({ records }) => records.length > 0);
}

export class EvidencePanel extends OfficePanel {
  constructor(state, objectives, saveManager) {
    super(state, "FIELD RECORDS", "evidence-overlay");
    this.objectives = objectives;
    this.saveManager = saveManager;
    this.heading = this.overlay.querySelector(".terminal-toolbar span");
    this.dialog = this.overlay.querySelector('[role="dialog"]');
  }

  openTransfer() {
    if (this.openIndex("TRANSFER DOSSIER", [{ records: TRANSFER_RECORDS }], true)) {
      this.objectives.record("transferRecordsDiscovered");
    }
  }

  openBoard() {
    if (this.openIndex("EVIDENCE BOARD", [{ records: BOARD_ENTRIES }], true)) {
      this.objectives.record("boardInspected");
    }
  }

  openJournal() {
    const sections = journalSections(this.saveManager.get("collectedEvidence"), this.saveManager.get("cassetteLines"));
    this.openIndex("EVIDENCE JOURNAL", sections, false);
  }

  openIndex(title, sections, recordDiscoveries) {
    if (!super.open()) return false;
    this.heading.textContent = title;
    this.dialog.setAttribute("aria-label", title);
    this.sections = sections;
    this.recordDiscoveries = recordDiscoveries;
    this.showIndex();
    return true;
  }

  showIndex(returnTo) {
    this.content.innerHTML = this.sections.length ? this.sections.map(({ title, records }) => `
      <section class="records-section">
        ${title ? `<h2 class="terminal-muted">${title}</h2>` : ""}
        <div class="terminal-files">
          ${records.map(({ id, title }) => `<button type="button" data-record="${id}">${title}</button>`).join("")}
        </div>
      </section>`).join("") : "<p>No records collected.</p>";

    for (const { records } of this.sections) {
      for (const record of records) {
        this.content.querySelector(`[data-record="${record.id}"]`).onclick = () => this.read(record);
      }
    }
    (this.content.querySelector(returnTo ? `[data-record="${returnTo}"]` : "button") ?? this.closeButton).focus();
  }

  read(record) {
    if (this.recordDiscoveries) this.objectives.record(record.fact, record.id);
    this.content.innerHTML = `
      <div class="terminal-heading">${record.title}</div>
      ${recordContent(record)}
      <button type="button" class="terminal-back">&lt; Back to records</button>`;
    const back = this.content.querySelector(".terminal-back");
    back.onclick = () => this.showIndex(record.id);
    back.focus({ preventScroll: true });
  }
}
