import { DOOR_TIMING, DoorPhase, OFFICE, crossedOfficeDoorway } from "../data/officeLayout.js";
import { playerSnapshot } from "./saveManager.js";

const { LOCKED_NO_KEY, KEY_ACCEPTED_BUT_STUCK, RELEASE_PENDING, AUTO_OPENING, OPEN,
  EXIT_COMMITTED, SLAMMING_SHUT, SEALED } = DoorPhase;

const openingFraction = (seconds) => {
  const u = Math.min(seconds / DOOR_TIMING.opening, 1);
  return u * u * (3 - 2 * u);
};

export class ChapterTransition {
  constructor({ state, objectives, player, office, horror, audio, saveManager, notify }) {
    this.state = state;
    this.objectives = objectives;
    this.player = player;
    this.office = office;
    this.doorway = office.doorway ?? OFFICE.doorway;
    this.horror = horror;
    this.audio = audio;
    this.notify = notify;
    this.progress = saveManager.get("doorProgress");
    this.audioPaused = false;
    this.lastNotice = null;
    this.captionTime = 0;
    this.caption = document.createElement("div");
    this.caption.className = "chapter-caption";
    this.caption.setAttribute("role", "status");
    (state.ui ?? document.body).appendChild(this.caption);
  }

  get door() {
    return this.office.props.door;
  }

  prepare() {
    if (!this.door) return;
    const { phase, opening, elapsed } = this.progress;
    if (phase === SEALED) {
      this.door.setFraction(0);
      // A completed legacy save could be on the office side of what used
      // to be a reversible door. Keep it complete and spawn clear of the seal.
      if (!this.door.clearToClose(this.player.getBounds())) {
        this.player.camera.position.set(this.doorway.x, this.player.height, this.doorway.z + 1.05);
      }
    } else if (phase === SLAMMING_SHUT) {
      this.door.setFraction(1 - (Math.min(elapsed / DOOR_TIMING.slam, 1) ** 2));
    } else if (phase === OPEN) {
      this.door.setFraction(1);
    } else if (phase === AUTO_OPENING || phase === EXIT_COMMITTED) {
      this.door.setFraction(openingFraction(opening));
    }
  }

  transition(phase, motion = {}, fact = null, extra = {}) {
    Object.assign(this.progress, { phase, elapsed: 0 }, motion);
    this.objectives.record(fact, null, { ...extra, doorProgress: this.progress });
  }

  collectKey() {
    if (this.state.ending || this.objectives.has("officeKeyCollected")) return false;
    if (this.progress.phase === LOCKED_NO_KEY) this.progress.phase = KEY_ACCEPTED_BUT_STUCK;
    return this.objectives.record("officeKeyCollected", "officeKey", { doorProgress: this.progress });
  }

  doorNotice(message) {
    const now = performance.now();
    if (this.lastNotice?.message === message && now - this.lastNotice.at < 2600) return;
    this.lastNotice = { message, at: now };
    this.notify(message);
  }

  interact() {
    if (!this.state.active) return;
    const { phase } = this.progress;
    if (phase === SEALED) {
      this.doorNotice("It won't open.");
    } else if (phase === LOCKED_NO_KEY || phase === KEY_ACCEPTED_BUT_STUCK) {
      if (!this.objectives.has("officeKeyCollected")) {
        this.doorNotice("It's locked. There must be a key somewhere.");
      } else if (this.objectives.record("doorAttempted")) {
        this.audio.play("lockTurn", true, { offset: 0.18, duration: 0.31, fadeOut: 0.06 });
        this.doorNotice("The lock turned... Why is the door still stuck?");
      } else {
        this.doorNotice("It should open. I have the key.");
      }
    }
  }

  canRelease() {
    return this.objectives.has("officeKeyCollected") && this.horror.canDepart && this.office.power.finalBlackout;
  }

  update(delta, previousPosition) {
    const paused = !this.state.active;
    if (this.audioPaused !== paused) {
      this.audioPaused = paused;
      this.audio.setGroupPaused("doorTransition", paused);
    }
    if (paused || !this.door) return;
    if (this.captionTime > 0) {
      this.captionTime -= delta;
      if (this.captionTime <= 0) this.caption.classList.remove("visible");
    }

    const { phase } = this.progress;
    if (phase === LOCKED_NO_KEY || phase === KEY_ACCEPTED_BUT_STUCK) {
      if (this.canRelease()) {
        const [min, max] = DOOR_TIMING.release;
        this.transition(RELEASE_PENDING, { releaseDelay: min + Math.random() * (max - min) });
      }
    } else if (phase === RELEASE_PENDING) {
      this.progress.elapsed += delta;
      if (this.progress.elapsed >= this.progress.releaseDelay) {
        this.transition(AUTO_OPENING, { opening: 0 }, "officeDoorUnlocked");
        this.audio.play("door", true);
      }
    } else if (phase === AUTO_OPENING || phase === OPEN) {
      if (phase === AUTO_OPENING && this.advanceOpening(delta)) this.transition(OPEN);
      if (previousPosition && crossedOfficeDoorway(previousPosition, this.player.camera.position, this.doorway)) {
        this.transition(EXIT_COMMITTED, {}, "corridorEntered", { player: playerSnapshot(this.player.camera) });
        this.horror.exit();
      }
    } else if (phase === EXIT_COMMITTED) {
      this.progress.elapsed += delta;
      const open = this.advanceOpening(delta);
      if (open && this.progress.elapsed >= DOOR_TIMING.afterCrossing &&
          this.door.clearToClose(this.player.getBounds(), 0.38)) {
        this.transition(SLAMMING_SHUT);
      }
    } else if (phase === SLAMMING_SHUT) {
      this.advanceSlam(delta);
    }
  }

  advanceOpening(delta) {
    this.progress.opening = Math.min(this.progress.opening + delta, DOOR_TIMING.opening);
    this.door.setFraction(openingFraction(this.progress.opening));
    return this.progress.opening === DOOR_TIMING.opening;
  }

  advanceSlam(delta) {
    if (!this.door.clearToClose(this.player.getBounds())) {
      this.door.setFraction(1);
      this.transition(EXIT_COMMITTED, { elapsed: DOOR_TIMING.afterCrossing, opening: DOOR_TIMING.opening });
      return;
    }
    this.progress.elapsed += delta;
    const u = Math.min(this.progress.elapsed / DOOR_TIMING.slam, 1);
    this.door.setFraction(1 - u * u);
    if (u < 1) return;
    this.audio.play("doorSlam", true, { offset: 0.14, duration: 0.38, fadeOut: 0.08 });
    this.transition(SEALED, { opening: 0 }, "doorSealed", {
      chapter: 2,
      actOneCompleted: true,
      player: playerSnapshot(this.player.camera),
    });
    this.caption.textContent = "END OF ACT I";
    this.caption.classList.add("visible");
    this.captionTime = 3.2;
  }

  snapshot() {
    return {
      ...this.progress,
      clearance: !!this.door?.clearToClose(this.player.getBounds(), 0.38),
      fraction: this.door?.fraction,
      panelYaw: this.door?.hinge.rotation.y,
      exitCommitted: [EXIT_COMMITTED, SLAMMING_SHUT, SEALED].includes(this.progress.phase),
      sealed: this.progress.phase === SEALED,
      corridorDark: this.office.power.finalBlackout,
    };
  }
}
