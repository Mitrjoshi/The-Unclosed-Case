export const DOCUMENTS = {
  caseFile: {
    id: "caseFile",
    department: "DEPARTMENT OF INVESTIGATIONS",
    classification: "RESTRICTED",
    title: "Field Assignment",
    subtitle: "Independent investigation",
    metadata: [
      ["Prior case reference", "REDACTED"],
      ["Missing investigator", "M. Vale (M.V.)"],
      ["Assignment", "Field Office 2B"],
      ["Status", "Missing for 23 days"],
    ],
    paragraphs: [
      "Vale missed a scheduled departmental briefing. No final report was submitted.",
      "Review the local records and recover the original material. Identify the prior case by the officer and posting in the transfer register.",
    ],
    reference: "FIELD ASSIGNMENT / COPY FOR REVIEW",
  },
  personalNotebook: {
    id: "personalNotebook",
    handwritten: true,
    department: "PERSONAL RECORD",
    classification: "PRIVATE",
    title: "Personal Notes",
    subtitle: "Recovered from the investigator’s desk",
    metadata: [],
    paragraphs: [
      "The archive still uses the old reference format. Case number first. Then the day the original material actually left the building. Ignore the corrected entry.",
      "Keep the leading zero. No separators.",
    ],
    reference: "PERSONAL NOTEBOOK",
  },
  safeInstruction: {
    id: "safeInstruction",
    handwritten: true,
    department: "PERSONAL RECORD",
    classification: "PRIVATE",
    title: "Tucked Behind the Mirror",
    subtitle: "Written on the back of an index slip",
    metadata: [],
    paragraphs: ["Four references. Last digit of each. Earliest first."],
    reference: "UNFILED",
  },
  safeNote: {
    id: "safeNote",
    title: "Original Building Survey",
    subtitle: "Investigator’s marked copy",
    paragraphs: [
      "The inside measurement is shorter than the building’s outer wall. I measured it twice. The difference is too large to be wall thickness.",
      "There is space the departmental plan does not account for. Keep this copy with the originals.",
    ],
  },
};

export const TRANSFER_RECORDS = [
  {
    id: "transferRegister",
    fact: "originalReferenceDiscovered",
    title: "Transfer Register — Assignment Cross-Check",
    subtitle: "Open field files / October",
    metadata: [
      ["031", "M.V. · East Annex 1C · Packet B-14"],
      ["047", "M.V. · Field Office 2B · Packet C-19"],
      ["071", "L.V. · Field Office 2B · Packet D-02"],
    ],
    paragraphs: ["Match both the officer and their assigned posting before associating a packet with an investigation."],
  },
  {
    id: "signedReceipt",
    fact: "originalTransferInspected",
    title: "Hand-Signed Release Receipt",
    subtitle: "Dispatch copy / C-19",
    metadata: [
      ["Transfer date", "23 OCTOBER · 06:40"],
      ["Contents", "Six original folios and sealed survey"],
      ["Signatures", "M. Vale / C. Rowan"],
    ],
    paragraphs: ["Released into hand custody. Carbon impression matches the dispatch signature."],
  },
  {
    id: "amendedTransfer",
    fact: "amendedTransferInspected",
    title: "Amended Departmental Transfer Record",
    subtitle: "Registry copy / C-19 · VERIFIED",
    metadata: [
      ["Transfer date", "26 OCTOBER"],
      ["Correction", "Date aligned with departmental receipt entry"],
    ],
    paragraphs: ["Use the registry date on departmental copies. The dispatch signatures were not reissued."],
  },
];

export const ARCHIVE_FILES = [
  {
    id: "personnelLog",
    fact: "personnelLogRead",
    title: "PERSONNEL_LOG.TXT",
    subtitle: "Personnel / posting record",
    paragraphs: ["Mara Vale (M.V.). Assigned to Field Office 2B. Did not report for the scheduled briefing. No reassignment was filed."],
  },
  {
    id: "transferHistory",
    fact: "transferHistoryRead",
    title: "TRANSFER_HISTORY.TXT",
    subtitle: "Revision history / C-19",
    paragraphs: ["The posted movement date differs from the hand-signed dispatch copy. The registry change has an administrative approval but no corresponding custody signature."],
  },
  {
    id: "unfinishedReport",
    fact: "reportRetrieved",
    title: "UNFINISHED_REPORT.TXT",
    subtitle: "Draft / not submitted",
    paragraphs: [
      "The archive entries do not match the physical records. Three sheets were replaced without a corresponding authorization.",
      "I retained the originals separately. The working cassette isn’t in the recorder. Check the evidence index.",
      "If this report remains unfinished, the next investigator should—",
    ],
  },
  {
    id: "evidenceIndex",
    fact: "evidenceIndexRead",
    title: "EVIDENCE_INDEX.TXT",
    subtitle: "Physical holdings / working copy",
    metadata: [
      ["E-02", "Registry pull · board, upper row"],
      ["E-08", "Original packet · retained off the shelf"],
      ["AV-01", "Working cassette · steel filing cabinet at the safe end, drawer 2"],
      ["E-11", "Independent check · pinned on the board"],
    ],
    paragraphs: ["The recorder remains on the low table. AV-01 was taken out and filed with the spare labels."],
  },
  {
    id: "roomSurvey",
    fact: "roomSurveyRead",
    title: "ROOM_SURVEY.TXT",
    subtitle: "Preliminary remeasurement",
    paragraphs: ["The outer span and interior room measurements cannot both agree with the revised plan. Recheck against the signed survey before issuing a correction."],
  },
];

function boardRecord(reference, title, date, details) {
  return {
    id: `board-${reference}`,
    fact: "boardRecordInspected",
    title: `${reference} — ${title}`,
    subtitle: date,
    paragraphs: [details],
  };
}

// Pin order, deliberately different from chronology in both board and journal.
export const BOARD_ENTRIES = [
  boardRecord("E-08", "Original records recovered", "23 OCTOBER", "The signed release and survey packet are back in hand. The archive had kept only the replacements."),
  boardRecord("E-02", "Registry pull", "10 OCTOBER", "Initial request entered. Copies scheduled for routine review."),
  boardRecord("E-11", "Final independent verification", "27 OCTOBER", "A second reviewer matched the physical folios and measured against the signed survey. Discrepancy upheld."),
  boardRecord("E-15", "Briefing appointment", "29 OCTOBER", "Departmental calendar booking. Attendance unconfirmed."),
  boardRecord("E-03", "First confirmed discrepancy", "14 OCTOBER", "Index numbers match, but the physical measurements on the substituted sheets do not."),
  boardRecord("E-13", "Contact sheet request", "18 OCTOBER", "Duplicate site photographs requested for the working folder."),
  boardRecord("E-06", "Unauthorized transfer", "19 OCTOBER", "Unlogged movement between archive shelves and field custody. No authorization could be located."),
];

export const CASSETTE_LINES = [
  [0, "If you’re listening to this, the report didn’t make it out. The originals are still in the office."],
  [4, "Check the board for the four steps in tracing those records: from the first confirmed discrepancy through the independent check. Leave the routine paperwork out."],
  [9, "Four entries. Put them in the order they actually happened. The evidence references are more important than the dates. Use the final digit of each."],
  [16, "If the measurements are right, then the floor plan isn’t."],
];
