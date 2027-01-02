import { ENCOUNTERS, HORROR, HUNT } from "../data/horrorConfig.js";
import { CORRIDOR_SOUNDS, ELECTRICAL_LOOPS, OFFICE_AMBIENCE } from "../data/officeAudio.js";
import { DoorPhase, isInsideOffice } from "../data/officeLayout.js";
import { Ghost } from "../objects/ghost.js";
import { createHorrorSave, playerSnapshot } from "./saveManager.js";
import { HorrorEvents } from "./horrorEvents.js";
import { PropDisturbances } from "./propDisturbances.js";
import { OfficeHunt } from "./officeHunt.js";
import { FatalEncounter } from "./fatalEncounter.js";

const randomTime = ([earliest, latest]) => earliest + Math.random() * (latest - earliest);
export const EXTRA_TESTS = new Set([
  "chairDrag", "drawerRattle", "wallScratch", "telephone", "handleRattle", "ghostWalking",
  "ghostRunning", "ghostDragging", "flashlightMalfunction", "insideKnock", "whisper", "insideBreath", "peripheral",
]);

export class HorrorDirector {
  constructor(world, player, audio, flashlight, office, state, saveManager, interaction) {
    this.player = player;
    this.audio = audio;
    this.flashlight = flashlight;
    this.office = office;
    this.state = state;
    this.saveManager = saveManager;
    this.interaction = interaction;
    this.timeline = saveManager.get("horror");
    this.completed = new Set(saveManager.get("completedEncounters"));
    this.ghost = new Ghost(world, player.camera, flashlight, office.apparitionObstacles, office.dimensions);
    this.props = new PropDisturbances(world, player, audio, office.props, office.legacyPropOrigins);
    this.events = new HorrorEvents(world, player, audio, flashlight, office, this.ghost, this.props);
    this.hunt = new OfficeHunt(player, this.ghost, this.events, audio, () => this.commit());
    this.fatal = new FatalEncounter(player, state, office.power, audio, this.ghost, () => saveManager.reset());
    this.active = null;
    this.queued = null;
    this.selectionIn = 0;
    this.suspended = false;
    this.preview = false;
    this.exited = saveManager.get("actOneCompleted") || !!saveManager.get("facts").corridorEntered;
  }

  get canDepart() {
    return !this.preview && this.timeline.activeTime >= HORROR.departureTime &&
      this.timeline.finalBlackout && this.timeline.mandatoryComplete;
  }

  get hunting() {
    return !this.exited && this.timeline.finalBlackout && this.timeline.mandatoryComplete;
  }

  prepare() {
    this.props.prepare(this.saveManager.get("propTransforms"));
    this.syncPower();
    if (this.exited) return;
    this.sampleSchedule();
    this.recoverInterrupted();
    this.hunt.attach(this.timeline.hunt, true);
    if (this.timeline.hunt?.dead) this.fatal.showGameOver();
    if (this.props.fallen && !this.timeline.stages.cupFall) {
      this.timeline.stages.cupFall = "resolved";
      this.completed.add("cupFall");
    }
    this.saveManager.data.completedEncounters = [...this.completed];
  }

  sampleSchedule() {
    for (const event of ENCOUNTERS) this.timeline.schedule[event.id] ??= randomTime(event.window);
  }

  recoverInterrupted() {
    const { inProgress, activeTime } = this.timeline;
    if (inProgress && inProgress !== "finalSilence" && !this.timeline.stages[inProgress]) {
      // Transient poses and audio restart safely, in the remainder of the
      // same slot. An already-persisted final power cut is never repeated.
      this.timeline.schedule[inProgress] = activeTime + HORROR.interruptedRecovery;
    }
    this.timeline.inProgress = null;
  }

  commit(extra) {
    if (!this.preview) {
      this.saveManager.update({ horror: this.timeline, completedEncounters: [...this.completed], ...extra });
    }
  }

  syncPower() {
    this.office.power.setFinalBlackout(this.timeline.finalBlackout);
    if (this.timeline.finalBlackout) {
      this.audio.stopGroup("ambience");
      this.flashlight.stopMalfunction();
      this.ghost.hide();
    }
  }

  restoreAmbience() {
    if (this.timeline.finalBlackout) return;
    for (const name of OFFICE_AMBIENCE) {
      this.audio.setAudible(name, this.office.power.ceilingOn || !ELECTRICAL_LOOPS.includes(name));
      if (this.state.ready && !this.state.intro) this.audio.play(name);
    }
  }

  cutPower() {
    if (this.timeline.finalBlackout) return;
    this.timeline.finalBlackout = true;
    this.timeline.blackoutAt = this.timeline.activeTime;
    this.syncPower();
    this.audio.play("powerDown", true);
    this.showFlashlightHint();
    this.commit();
  }

  showFlashlightHint() {
    if (!this.timeline.finalBlackout || this.timeline.flashlightHintHandled || !this.state.active) return false;
    this.timeline.flashlightHintHandled = true;
    if (!this.flashlight.enabled) this.interaction?.notify(HUNT.flashlightHint, HUNT.hintDuration);
    return true;
  }

  dismissFlashlightHint() {
    this.interaction?.dismissNotification(HUNT.flashlightHint);
  }

  setSuspended(suspended) {
    if (this.suspended === suspended) return;
    this.suspended = suspended;
    this.audio.setGroupPaused("horror", suspended);
    this.audio.setGroupPaused("hunt", suspended);
  }

  update(delta) {
    if (!this.state.ready || this.exited || this.state.ending) return;
    const { door } = this.office.props;
    if (door) {
      for (const name of CORRIDOR_SOUNDS) this.audio.setLowPass(name, 640 + door.fraction * 11360);
    }

    const eligible = this.hunting ? this.state.running : this.state.active;
    this.setSuspended(!eligible || !isInsideOffice(this.player.camera.position, this.office.dimensions));
    if (this.suspended) return;
    this.timeline.activeTime += delta;
    if (this.showFlashlightHint()) this.commit();

    if (this.active) {
      const { event, run, forced } = this.active;
      if (!forced && this.timeline.activeTime >= (event.deadline ?? Infinity)) this.finish("elapsed");
      else if (run.stillEligible && !run.stillEligible()) this.finish("elapsed");
      else if (run.update(delta)) this.finish("resolved");
      return;
    }

    if (this.queued) {
      const event = this.queued;
      this.queued = null;
      this.lastTest = { id: event.id, started: this.start(event, true) };
      return;
    }

    if (this.timeline.mandatoryComplete) {
      if (!this.timeline.finalBlackout) return;
      if (!this.timeline.hunt) {
        this.startHunt();
        this.commit();
      } else if (this.hunt.update(delta, this.state.active)) {
        this.beginFatal();
      }
      return;
    }
    this.selectionIn -= delta;
    if (this.selectionIn > 0) return;
    this.selectionIn = HORROR.selectionInterval;
    const time = this.timeline.activeTime;
    for (const event of ENCOUNTERS) {
      if (this.timeline.stages[event.id]) continue;
      if (time >= (event.deadline ?? Infinity)) {
        this.timeline.stages[event.id] = "elapsed";
        this.commit();
        continue;
      }
      if (time >= this.timeline.schedule[event.id] && this.events.eligible(event.id)) this.start(event, false);
      return;
    }
    if (time >= HORROR.departureTime && this.timeline.finalBlackout) {
      this.timeline.mandatoryComplete = true;
      this.startHunt();
      this.commit();
    }
  }

  startHunt() {
    const { activeTime, blackoutAt } = this.timeline;
    const lead = Number.isFinite(blackoutAt) ? Math.max(0, activeTime - blackoutAt) : 0;
    this.timeline.hunt = this.hunt.start(lead);
  }

  beginFatal() {
    const progress = this.timeline.hunt;
    if (!this.state.running || this.exited || progress.dead || this.state.invulnerable) return;
    this.hunt.stop();
    this.audio.stopGroup("horror");
    this.ghost.hide();
    this.flashlight.stopMalfunction();
    this.dismissFlashlightHint();
    progress.dead = true;
    this.commit({ player: playerSnapshot(this.player.camera) });
    this.fatal.start(this.skipFatal);
    this.skipFatal = false;
  }

  start(event, forced) {
    const run = this.events.start(event.id, {
      forced,
      late: this.timeline.activeTime >= event.forceAt,
      time: () => this.timeline.activeTime,
      isDark: () => this.timeline.finalBlackout,
      cutPower: () => this.cutPower(),
      hasCompleted: (id) => this.completed.has(id),
      mark: (id) => {
        this.completed.add(id);
        this.commit();
      },
      persistProp: (name, transform) => {
        if (!this.preview) this.saveManager.set("propTransforms", { ...this.saveManager.get("propTransforms"), [name]: transform });
      },
    });
    if (!run) return false;
    this.active = { event, run, forced, startedAt: this.timeline.activeTime };
    if (event.window) this.timeline.inProgress = event.id;
    this.commit();
    return true;
  }

  finish(outcome) {
    const { event } = this.active;
    this.clearActive(outcome === "resolved");
    this.timeline.inProgress = null;
    if (event.window) this.timeline.stages[event.id] = outcome;
    if (outcome === "resolved") this.completed.add(event.id);
    this.selectionIn = 0;
    this.commit();
  }

  clearActive(completed = false) {
    this.audio.stopGroup("horror");
    const wasFinale = this.active?.event.id === "finalSilence";
    this.active?.run.cleanup?.(completed);
    this.active = null;
    if (wasFinale && !this.timeline.finalBlackout) this.restoreAmbience();
  }

  exit() {
    this.exited = true;
    this.queued = null;
    this.clearActive();
    this.hunt.stop();
    this.ghost.hide();
    this.flashlight.stopMalfunction();
    this.dismissFlashlightHint();
    this.skipFatal = false;
  }

  canPreview() {
    return !this.exited && [DoorPhase.LOCKED_NO_KEY, DoorPhase.KEY_ACCEPTED_BUT_STUCK]
      .includes(this.saveManager.get("doorProgress").phase);
  }

  setPreview(preview) {
    if (this.preview === preview) return true;
    if (preview && !this.canPreview()) return false;
    this.clearActive();
    this.dismissFlashlightHint();
    if (this.preview) this.fatal.resetPreview();
    this.preview = preview;
    const timeline = this.saveManager.get("horror");
    this.timeline = preview ? structuredClone(timeline) : timeline;
    this.completed = new Set(this.saveManager.get("completedEncounters"));
    this.sampleSchedule();
    this.recoverInterrupted();
    this.props.restore(this.saveManager.get("propTransforms"));
    this.queued = null;
    this.skipFatal = false;
    this.hunt.attach(this.timeline.hunt);
    this.syncPower();
    this.restoreAmbience();
    return true;
  }

  setTime(seconds, { persist = false } = {}) {
    if (this.state.ending || !this.canPreview() || !Number.isFinite(seconds) || seconds < 0 || !this.setPreview(!persist)) return false;
    this.timeline.activeTime = seconds;
    this.commit();
    return true;
  }

  test(id, { persist = false } = {}) {
    const event = ENCOUNTERS.find((candidate) => candidate.id === id);
    if (this.state.ending || !this.canPreview() || (!event && !EXTRA_TESTS.has(id)) || !this.setPreview(!persist)) return false;
    this.clearActive();
    this.hunt.stop();
    this.timeline.inProgress = null;
    this.lastTest = null;
    this.queued = event ?? { id, intensity: 0 };
    return true;
  }

  resetEvents({ persist = false } = {}) {
    if (this.state.ending || !this.canPreview() || !this.setPreview(!persist)) return false;
    this.clearActive();
    this.dismissFlashlightHint();
    this.hunt.attach(null);
    this.queued = null;
    this.lastTest = null;
    this.timeline = createHorrorSave();
    this.completed.clear();
    this.props.restore({});
    this.sampleSchedule();
    this.syncPower();
    this.restoreAmbience();
    if (persist) this.saveManager.data.propTransforms = {};
    this.commit();
    return true;
  }

  prepareFinale({ persist = false } = {}) {
    // Explicit test fixture: earlier sequences are accounted for, then the
    // real finale, release, crossing and slam run through gameplay updates.
    if (this.state.ending || !persist || !this.canPreview() || !this.setPreview(false)) return false;
    this.clearActive();
    this.queued = null;
    if (this.timeline.finalBlackout && this.timeline.mandatoryComplete) return true;
    for (const event of ENCOUNTERS.slice(0, -1)) this.timeline.stages[event.id] ??= "testFixture";
    this.timeline.activeTime = Math.max(294, this.timeline.activeTime);
    this.timeline.schedule.finalSilence = 294;
    this.timeline.inProgress = null;
    this.selectionIn = 0;
    this.commit();
    return true;
  }

  testHunt({ persist = false } = {}) {
    if (!this.state.ready || this.state.intro || this.exited || this.saveManager.get("horror").hunt?.dead ||
        !isInsideOffice(this.player.camera.position, this.office.dimensions) || !this.setPreview(!persist)) return false;
    if (this.timeline.hunt?.dead) {
      this.fatal.resetPreview();
      this.timeline.hunt = null;
    }
    if (this.active) this.clearActive();
    this.queued = null;
    if (!this.timeline.mandatoryComplete || !this.timeline.finalBlackout) {
      for (const { id } of ENCOUNTERS) this.timeline.stages[id] ??= "testFixture";
      this.timeline.activeTime = Math.max(HORROR.departureTime, this.timeline.activeTime);
      this.timeline.inProgress = null;
      this.timeline.mandatoryComplete = true;
      this.cutPower();
    }
    if (!this.timeline.hunt) this.startHunt();
    this.commit();
    return true;
  }

  testHuntAppearance(level, options) {
    if (!Number.isInteger(level) || !HUNT.levels[level - 1] || !this.testHunt(options)) return false;
    this.hunt.testAppearance(level - 1, options?.isolate);
    return true;
  }

  advanceHunt(seconds, options) {
    if (!Number.isFinite(seconds) || seconds < 0 || !this.testHunt(options)) return false;
    const progress = this.timeline.hunt;
    this.hunt.stop();
    progress.elapsed = Math.min(progress.deadline, progress.elapsed + seconds);
    this.commit();
    return true;
  }

  testFatal(skip, options) {
    if (!this.advanceHunt(Number.MAX_SAFE_INTEGER, options)) return false;
    this.skipFatal = skip;
    return true;
  }

  resetHunt(options) {
    if (!this.testHunt(options)) return false;
    this.skipFatal = false;
    this.startHunt();
    this.commit();
    return true;
  }

  huntSnapshot() {
    const progress = this.timeline.hunt;
    const visible = Boolean(this.ghost.model?.visible);
    let phase = this.timeline.finalBlackout ? "finalBlackout" : "inactive";
    if (progress) phase = this.hunt.appearance ? "apparitionVisible" : this.hunt.armed ? "apparitionArmed" : "hunting";
    if (this.state.ending) phase = this.state.ending;
    if (this.exited) phase = "escaped";
    return {
      ...structuredClone(progress),
      phase,
      level: progress && progress.opportunities.length + 1,
      visible,
      visibleAge: visible ? this.ghost.visibleFor : null,
      appearance: this.hunt.appearance && { ...this.hunt.appearance },
      lastAppearance: this.hunt.lastAppearance && { ...this.hunt.lastAppearance },
      anchor: this.ghost.anchor?.position.toArray(),
      cue: this.hunt.cue?.id,
      sources: ["horror", "hunt", "fatal"].flatMap((group) => this.audio.activeSources?.(group) ?? []),
      smoke: Boolean(visible && this.ghost.visuals?.smoke.visible),
      embers: Boolean(visible && this.ghost.visuals?.embers.visible),
      preview: this.preview,
      suspended: this.suspended || this.state.paused,
      fatalAge: this.fatal.age,
      fatalLights: this.office.power.fatalOverride,
    };
  }

  snapshot() {
    return {
      time: this.timeline.activeTime,
      active: this.active && {
        id: this.active.event.id,
        intensity: this.active.event.intensity,
        phase: this.active.run.phase ?? "running",
        startedAt: this.active.startedAt,
      },
      scheduled: { ...this.timeline.schedule },
      completed: [...this.completed],
      resolvedMandatory: { ...this.timeline.stages },
      pendingMandatory: ENCOUNTERS.filter(({ id }) => !this.timeline.stages[id]).map(({ id }) => id),
      mandatoryComplete: this.timeline.mandatoryComplete,
      finalBlackout: this.timeline.finalBlackout,
      preview: this.preview,
      queued: this.queued?.id,
      lastTest: this.lastTest,
      powerFailed: this.office.power.failed,
      supply: this.office.power.supply,
      ceilingOn: this.office.power.ceilingOn,
      apparition: { anchor: this.ghost.anchor?.position.toArray(), visible: Boolean(this.ghost.model?.visible) },
      cup: this.office.props.cup?.position.toArray(),
      chair: this.office.props.chair?.position.toArray(),
      sources: this.audio.activeSources?.("horror"),
    };
  }
}
