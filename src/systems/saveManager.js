import { ENCOUNTERS, HORROR, HUNT, HUNT_CUES } from "../data/horrorConfig.js";
import { DoorPhase, createDoorProgress } from "../data/officeLayout.js";

const SAVE_KEY = "unclosed-case-save-v1";

export function createHorrorSave() {
  return {
    activeTime: 0, schedule: {}, stages: {}, inProgress: null, finalBlackout: false, mandatoryComplete: false,
    blackoutAt: null, flashlightHintHandled: false, hunt: null,
  };
}

function restoreHunt(saved) {
  if (!saved || typeof saved !== "object") return null;
  const time = (value, fallback = 0) => Number.isFinite(value) && value >= 0 ? value : fallback;
  const deadline = time(saved.deadline, HUNT.survivalAfterBlackout[1]);
  const schedule = saved.schedule?.apparitions;
  const opportunities = Array.isArray(saved.opportunities) ? saved.opportunities.slice(0, HUNT.levels.length) : [];
  return {
    elapsed: Math.min(time(saved.elapsed), deadline),
    deadline,
    opportunities: opportunities.map((result) => result === "seen" ? "seen" : "missed"),
    schedule: {
      apparitions: Array.isArray(schedule) && schedule.length === HUNT.levels.length &&
        schedule.every((at, index) => time(at, -1) > (schedule[index - 1] ?? 0)) ? [...schedule] : [],
      cues: Object.fromEntries(HUNT_CUES
        .filter(({ id }) => time(saved.schedule?.cues?.[id], -1) >= 0)
        .map(({ id }) => [id, saved.schedule.cues[id]])),
    },
    quietUntil: time(saved.quietUntil),
    recoveryGranted: saved.recoveryGranted === true,
    dead: saved.dead === true,
  };
}

function compressedTime(oldTime) {
  // Map the old stage boundaries onto their narrative equivalents, rather
  // than treating (for example) two old minutes as two new minutes.
  const anchors = [[0, 0], [45, 20], [90, 40], [150, 60], [240, 90],
    [360, 120], [420, 150], [540, 195], [720, 240], [900, 278]];
  for (let i = 1; i < anchors.length; i += 1) {
    const [end, mappedEnd] = anchors[i];
    if (oldTime > end) continue;
    const [start, mappedStart] = anchors[i - 1];
    return mappedStart + (mappedEnd - mappedStart) * (oldTime - start) / (end - start);
  }
  return 278;
}

function migrateTimeline(data, previous) {
  const oldTime = data.horror.activeTime;
  const oldEncounter = data.horror.inProgress;
  data.horror = createHorrorSave();
  data.horror.activeTime = compressedTime(oldTime);
  const interrupted = ENCOUNTERS.find(({ id, deadline }) => id === oldEncounter &&
    data.horror.activeTime < deadline && !data.completedEncounters.includes(id));
  if (interrupted) data.horror.activeTime = Math.min(data.horror.activeTime, interrupted.window[0]);

  for (const { id, deadline } of ENCOUNTERS) {
    if (data.completedEncounters.includes(id) || (id === "insidePresence" && data.completedEncounters.includes("ghostWalking")) ||
        (id === "cupFall" && data.propTransforms.cup)) {
      data.horror.stages[id] = "legacy";
    } else if (data.horror.activeTime >= deadline || (oldTime >= 900 && !interrupted && id !== "finalSilence")) {
      data.horror.stages[id] = "elapsed";
    }
  }

  if (data.facts.cassetteClueRead || previous.cassettePosition > 0) {
    // A player who had already used the recorder keeps the tape. The old
    // two-date clue doesn't disclose the new evidence-reference puzzle.
    data.facts.cassetteCollected = true;
    data.facts.cassetteInserted = true;
    delete data.facts.cassetteClueRead;
    data.cassettePosition = 0;
  }
  if (data.facts.reportRetrieved && !data.collectedEvidence.includes("unfinishedReport")) {
    data.collectedEvidence.push("unfinishedReport");
  }
}

function markCompletedAct(data) {
  data.actOneCompleted = true;
  data.chapter = Math.max(2, data.chapter);
  data.facts.corridorEntered = true;
  data.facts.doorSealed = true;
  data.doorProgress = createDoorProgress(DoorPhase.SEALED);
  for (const { id } of ENCOUNTERS) data.horror.stages[id] ??= "legacy";
  data.horror.activeTime = Math.max(HORROR.departureTime, data.horror.activeTime);
  data.horror.finalBlackout = true;
  data.horror.mandatoryComplete = true;
  data.horror.inProgress = null;
  data.horror.flashlightHintHandled = true;
}

export function migrateSave(saved) {
  const defaults = {
    version: 4,
    introCompleted: false,
    chapter: 1,
    actOneCompleted: false,
    player: null,
    objective: "reviewCaseFile",
    terminalAuthenticated: false,
    completedEncounters: [],
    collectedEvidence: [],
    completedObjectives: [],
    facts: {},
    cassettePosition: 0,
    cassetteLines: 0,
    doorProgress: createDoorProgress(),
    propTransforms: {},
    horror: createHorrorSave(),
    savedAt: null,
  };
  if (![1, 2, 3, 4].includes(saved?.version)) return defaults;

  const data = {
    ...defaults,
    ...saved,
    version: 4,
    collectedEvidence: Array.isArray(saved.collectedEvidence) ? [...saved.collectedEvidence] : [],
    completedObjectives: Array.isArray(saved.completedObjectives) ? [...saved.completedObjectives] : [],
    completedEncounters: Array.isArray(saved.completedEncounters) ? [...saved.completedEncounters] : [],
    facts: { ...saved.facts },
    propTransforms: { ...saved.propTransforms },
    horror: {
      ...defaults.horror, ...saved.horror,
      schedule: { ...saved.horror?.schedule }, stages: { ...saved.horror?.stages },
      hunt: saved.version === 4 ? restoreHunt(saved.horror?.hunt) : null,
    },
    doorProgress: { ...defaults.doorProgress, ...saved.doorProgress },
  };
  if (!Number.isFinite(data.horror.activeTime) || data.horror.activeTime < 0) data.horror.activeTime = 0;
  if (saved.version === 1) {
    const evidence = data.collectedEvidence;
    const completed = data.completedObjectives;
    data.facts = {
      ...data.facts,
      caseFileInspected: evidence.includes("caseFile") || completed.includes("reviewCaseFile"),
      notebookInspected: evidence.includes("personalNotebook"),
      terminalDiscovered: data.terminalAuthenticated || completed.includes("accessTerminal") ||
        ["findCredentials", "retrieveReport"].includes(data.objective),
      terminalAuthenticated: data.terminalAuthenticated,
      reportRetrieved: evidence.includes("unfinishedReport") || completed.includes("retrieveReport"),
    };
  }
  if (data.collectedEvidence.includes("officeKey")) data.facts.officeKeyCollected = true;
  if (data.collectedEvidence.includes("originalEvidence")) data.facts.originalEvidenceCollected = true;
  if (data.terminalAuthenticated) data.facts.terminalAuthenticated = true;
  if (data.facts.officeKeyCollected || data.facts.originalEvidenceCollected || data.facts.safeNoteCollected) {
    data.facts.safeUnlocked = true;
  }
  if (saved.version < 3) {
    migrateTimeline(data, saved);
    if (data.facts.officeKeyCollected) {
      data.doorProgress = createDoorProgress(DoorPhase.KEY_ACCEPTED_BUT_STUCK);
      if (data.facts.officeDoorUnlocked) data.facts.doorAttempted = true;
    }
    delete data.facts.officeDoorUnlocked;
    delete data.officeDoorOpen;
  }
  if (data.doorProgress.phase === DoorPhase.LOCKED_NO_KEY && data.facts.officeKeyCollected) {
    data.doorProgress.phase = DoorPhase.KEY_ACCEPTED_BUT_STUCK;
  }
  if (data.actOneCompleted || data.doorProgress.phase === DoorPhase.SEALED ||
      (saved.version < 3 && (data.facts.corridorEntered || data.chapter >= 2))) markCompletedAct(data);
  if (data.facts.corridorEntered ||
      [DoorPhase.EXIT_COMMITTED, DoorPhase.SLAMMING_SHUT, DoorPhase.SEALED].includes(data.doorProgress.phase)) {
    data.facts.corridorEntered = true;
    if (data.horror.hunt) data.horror.hunt.dead = false;
  } else if (data.horror.hunt?.dead) {
    data.horror.finalBlackout = true;
    data.horror.mandatoryComplete = true;
    data.horror.flashlightHintHandled = true;
  } else if (!data.horror.finalBlackout || !data.horror.mandatoryComplete) {
    data.horror.hunt = null;
  }
  return data;
}

export function playerSnapshot(camera) {
  return { position: camera.position.toArray(), quaternion: camera.quaternion.toArray() };
}

export class SaveManager {
  constructor({ memory = false, initial, onReset } = {}) {
    this.resetting = false;
    this.memory = memory;
    this.onReset = onReset;
    if (memory) {
      this.data = migrateSave(initial);
      return;
    }
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    } catch (error) {
      console.error("Failed to load save:", error);
    }
    this.data = migrateSave(saved);
  }

  save() {
    if (this.resetting) return false;

    try {
      this.data.savedAt = Date.now();
      if (!this.memory) localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
      return true;
    } catch (error) {
      console.error("Failed to save game:", error);
      return false;
    }
  }

  update(changes) {
    if (this.resetting) return false;
    Object.assign(this.data, changes);
    return this.save();
  }

  set(key, value) {
    return this.update({ [key]: value });
  }

  get(key) {
    return this.data[key];
  }

  savePlayer(camera) {
    return this.set("player", playerSnapshot(camera));
  }

  restorePlayer(camera) {
    const saved = this.data.player;
    if (!Array.isArray(saved?.position) || saved.position.length !== 3 || !saved.position.every(Number.isFinite) ||
        !Array.isArray(saved.quaternion) || saved.quaternion.length !== 4 || !saved.quaternion.every(Number.isFinite)) return;

    camera.position.fromArray(saved.position);
    camera.quaternion.fromArray(saved.quaternion).normalize();
  }

  reset() {
    if (this.resetting) return;
    this.resetting = true;
    if (this.memory) {
      this.onReset?.();
      return;
    }
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch (error) {
      this.resetting = false;
      console.error("Failed to reset investigation:", error);
      return;
    }
    window.location.reload();
  }
}
