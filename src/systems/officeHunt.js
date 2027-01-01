import { HUNT, HUNT_CUES } from "../data/horrorConfig.js";

const range = ([min, max]) => min + Math.random() * (max - min);

function appearanceSchedule(deadline) {
  const [min, max] = HUNT.interval;
  let at = 0;
  return HUNT.levels.map((_, index) => {
    const left = HUNT.levels.length - index - 1;
    const available = deadline - at - left * min - HUNT.opportunity - 3;
    at += range([min, Math.max(min, Math.min(max, available))]);
    return at;
  });
}

export class OfficeHunt {
  constructor(player, ghost, events, audio, commit) {
    this.player = player;
    this.ghost = ghost;
    this.events = events;
    this.audio = audio;
    this.commit = commit;
    this.progress = null;
  }

  start(blackoutLead) {
    const deadline = Math.max(HUNT.minimumHunt, range(HUNT.survivalAfterBlackout) - blackoutLead);
    this.attach({
      elapsed: 0, deadline, opportunities: [], schedule: { apparitions: appearanceSchedule(deadline), cues: {} },
      quietUntil: 0, recoveryGranted: false, dead: false,
    });
    return this.progress;
  }

  attach(progress, recover = false) {
    this.stop();
    this.lastAppearance = null;
    this.progress = progress;
    if (!progress || progress.dead) return;
    if (!progress.schedule.apparitions.length) progress.schedule.apparitions = appearanceSchedule(progress.deadline);
    for (const { id, first } of HUNT_CUES) progress.schedule.cues[id] ??= progress.elapsed + range(first);

    // Grant at most one top-up for a save loaded right against its deadline.
    // Commit it immediately; repeated reloads cannot extend the window again.
    if (recover && !progress.recoveryGranted && progress.deadline - progress.elapsed < HUNT.recovery) {
      progress.deadline = progress.elapsed + HUNT.recovery;
      progress.recoveryGranted = true;
      this.commit();
    }
  }

  stopCue() {
    if (!this.cue) return;
    this.cue.run.cleanup?.();
    this.cue = null;
    this.audio.stopGroup("horror");
    this.audio.stopGroup("hunt");
  }

  stopAppearance() {
    if (this.appearance) {
      this.audio.stop("lowGrowl");
      this.ghost.hide();
    }
    this.appearance = null;
  }

  stop() {
    this.stopAppearance();
    this.stopCue();
    this.armed = false;
    this.sampleAt = 0;
    this.test = null;
  }

  testAppearance(index, isolate) {
    this.stop();
    const { progress } = this;
    progress.opportunities = Array.from({ length: index }, (_, i) => progress.opportunities[i] ?? "missed");
    this.test = { until: progress.elapsed + HUNT.opportunity, isolate };
    this.commit();
  }

  resolve(outcome) {
    this.progress.opportunities.push(outcome);
    this.armed = false;
    this.sampleAt = 0;
    this.test = null;
    this.commit();
  }

  moveGrowl() {
    const point = this.ghost.growlPosition();
    this.audio.move("lowGrowl", point.x, point.y, point.z);
  }

  reveal(index, config) {
    const duration = range(config.visible);
    const level = index + 1;
    this.stopCue();
    this.ghost.showHunting({ level, duration, advance: config.advance, isolate: this.test?.isolate });
    const point = this.ghost.anchor.position;
    const eye = this.player.camera.position;
    const distance = Math.hypot(eye.x - point.x, eye.z - point.z);
    let growl = false;
    if (level > 1 && distance <= 4.05) {
      this.moveGrowl();
      growl = this.audio.play("lowGrowl", true, {
        offset: 0.68, duration, fadeIn: 0.045, fadeOut: 0.15,
        volumeScale: Math.min(1, Math.max(0.45, (4.45 - distance) / 2.3)),
      }) > 0;
    }
    this.appearance = { level, duration, advance: config.advance, distance, growl };
    this.lastAppearance = this.appearance;
    this.progress.quietUntil = this.progress.elapsed + duration + range([0.85, 1.75]);
    // Record the outcome on reveal, so a reload cannot replay an apparition
    // the player has already seen. The brief animation remains transient.
    this.resolve("seen");
  }

  tryAppearance(canReveal) {
    const { elapsed, opportunities, schedule } = this.progress;
    while (opportunities.length < HUNT.levels.length) {
      const index = opportunities.length;
      const at = schedule.apparitions[index];
      if (!this.test && elapsed < at) return false;
      if (elapsed >= (this.test?.until ?? at + HUNT.opportunity)) {
        this.resolve("missed");
        continue;
      }
      this.armed = true;
      // An obscured view still spends the opportunity's time, but should
      // neither record a sighting nor interrupt an invisible sound cue.
      if (!canReveal) return false;
      if (elapsed >= this.sampleAt) {
        this.sampleAt = elapsed + HUNT.sample;
        const config = HUNT.levels[index];
        if (this.ghost.findHuntingPosition(this.player, config)) this.reveal(index, config);
      }
      return true;
    }
    return false;
  }

  tryCue() {
    const { elapsed, deadline, schedule } = this.progress;
    const intensity = elapsed / deadline;
    const due = HUNT_CUES.filter(({ id }) => schedule.cues[id] <= elapsed).map((cue) => ({
      cue, score: cue.priority + (elapsed - schedule.cues[cue.id]) * 0.17 + Math.random() * 1.6,
    }));
    if (!due.length) return;
    due.sort((a, b) => b.score - a.score);
    for (const { cue } of due) {
      const { id, cooldown, chance } = cue;
      schedule.cues[id] = elapsed + range(cooldown);
      if (chance !== undefined && Math.random() >= chance) continue;
      const run = this.events.startHuntCue(id, intensity);
      if (run) {
        this.cue = { id, run };
        break;
      }
    }
    this.progress.quietUntil = elapsed + range([1.2, 2.6]);
    this.commit();
  }

  update(delta, canReveal = true) {
    const { progress } = this;
    progress.elapsed = Math.min(progress.deadline, progress.elapsed + delta);
    if (progress.elapsed >= progress.deadline) return true;

    if (this.appearance) {
      const { duration, advance, growl } = this.appearance;
      if (!canReveal || !this.ghost.updateHunting(delta, this.player, duration, advance)) this.stopAppearance();
      else if (growl) this.moveGrowl();
      return false;
    }
    if (this.cue) {
      const { run } = this.cue;
      if ((run.stillEligible && !run.stillEligible()) || run.update(delta)) {
        this.stopCue();
        this.progress.quietUntil = progress.elapsed + (Math.random() < 0.22 ? range([3.1, 4.7]) : range([0.85, 2.25]));
        this.commit();
      }
    }
    if (!this.tryAppearance(canReveal) && !this.cue && progress.elapsed >= progress.quietUntil && !this.audio.isPlaying("door")) {
      this.tryCue();
    }
    return false;
  }
}
