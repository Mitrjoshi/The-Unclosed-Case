import * as THREE from "three";
import { HORROR, OFFICE_AUDIO_PATHS } from "../data/horrorConfig.js";
import { OFFICE } from "../data/officeLayout.js";
import { ELECTRICAL_LOOPS, OFFICE_AMBIENCE, OFFICE_AUDIO } from "../data/officeAudio.js";

const randomBetween = (min, max) => min + Math.random() * (max - min);

function sequence(steps, cleanup) {
  let index = 0;
  let elapsed = 0;
  let length = steps[0].start?.() ?? steps[0].duration;
  return {
    get phase() { return steps[index]?.name ?? "finished"; },
    update(delta) {
      while (index < steps.length) {
        const remaining = Math.max(0, length - elapsed);
        const advance = Math.min(delta, remaining);
        elapsed += advance;
        steps[index].update?.(length > 0 ? elapsed / length : 1, elapsed);
        if (delta < remaining) return false;
        delta -= advance;
        index += 1;
        if (index === steps.length) return true;
        elapsed = 0;
        length = steps[index].start?.() ?? steps[index].duration;
      }
      return true;
    },
    cleanup,
  };
}

export class HorrorEvents {
  constructor(world, player, audio, flashlight, office, ghost, props) {
    this.world = world;
    this.player = player;
    this.audio = audio;
    this.flashlight = flashlight;
    this.office = office;
    this.power = office.power;
    this.ghost = ghost;
    this.props = props;
    this.doorway = office.doorway ?? OFFICE.doorway;
    this.paths = OFFICE_AUDIO_PATHS.map((points) => points.map((point) => new THREE.Vector3(...this.mapPoint(point))));
    this.nearby = this.paths.flatMap((path) => [
      path[0].clone().setY(1.38),
      path[0].clone().lerp(path.at(-1), 0.5).setY(1.38),
      path.at(-1).clone().setY(1.38),
    ]);
    this.forward = new THREE.Vector3();
    this.point = new THREE.Vector3();
    this.segment = new THREE.Line3();
  }

  mapPoint(point) {
    return this.office.mapPoint?.(...point) ?? point;
  }

  eligible(id) {
    if (id === "corridorPresence" || id === "doorBanging") {
      return this.office.props.door?.closed;
    }
    return true;
  }

  start(id, options) {
    switch (id) {
      case "fluorescent":
        return this.flicker();
      case "cupFall": {
        const fall = this.props.startCup(options.late || options.forced, options.persistProp);
        return fall && this.series([
          { id: "cupFall", begin: () => fall },
          ...(Math.random() < 0.5 && options.time() < 54 ? [{ id: "chairDrag", gap: 1.2 }] : []),
        ], options);
      }
      case "corridorPresence":
        return this.corridor(false);
      case "doorBanging":
        return this.corridor(true);
      case "blackout":
        return this.blackout(options.mark);
      case "officeDisturbance":
        return this.disturbances(options);
      case "insidePresence":
        return this.series([
          { id: "ghostWalking", retry: 3 },
          { id: "ghostDragging", gap: randomBetween(2.1, 3.3), retry: 2.5 },
          { id: Math.random() < 0.4 ? "whisper" : "insideBreath", gap: randomBetween(2.7, 4.5) },
        ], options);
      case "lateEscalation":
        return this.escalation(options);
      case "finalSilence":
        return this.finalSilence(options);
      case "chairDrag":
        return this.props.startChair(options.persistProp);
      case "drawerRattle":
        return this.props.startDrawer();
      case "wallScratch":
        this.audio.move("scratch", ...this.mapPoint(OFFICE_AUDIO.scratch.position));
        return this.singleCue("scratch", 3.2, 1.2);
      case "telephone":
        return this.singleCue("phone", 2.1);
      case "insideKnock":
        this.audio.move("insideKnock", ...this.mapPoint(OFFICE_AUDIO.insideKnock.position));
        return this.singleCue("insideKnock");
      case "handleRattle":
        return this.office.props.door?.closed ? this.singleCue("handle") : null;
      case "ghostWalking":
        return this.movingCue("ghostWalk", 1.0, false, 7.2);
      case "ghostRunning":
        return this.movingCue("ghostRun", 3.15, true);
      case "ghostDragging":
        return this.movingCue("ghostDrag", 0.64, true, 5.3);
      case "whisper":
        return this.unseenCue("whisper", 2.5, 4.3);
      case "insideBreath":
        return this.unseenCue("insideBreath", 3.8, 6.5);
      case "flashlightMalfunction":
        return this.flashlightFault();
      case "peripheral":
        return options.hasCompleted("apparitionSeen") ? this.peripheral() : null;
      default:
        return null;
    }
  }

  startHuntCue(id, intensity) {
    const volumeScale = 0.76 + intensity * 0.24;
    const reach = 5.3 - intensity * 1.6;
    const nearby = { volumeScale, near: 3.65 - intensity * 1.85 };
    switch (id) {
      case "ghostWalking":
        return this.movingCue("ghostWalk", 1.03, false, 4.6, intensity, volumeScale);
      case "ghostRunning":
        return this.movingCue("ghostRun", 3.15, true, 2.3, intensity, volumeScale);
      case "ghostDragging":
        return this.movingCue("ghostDrag", 0.70, true, 3.8, intensity, volumeScale);
      case "insideBreath":
        return this.unseenCue("insideBreath", randomBetween(1.3, 3.0), reach, {
          ...nearby, fadeOut: Math.random() < 0.42 ? 0.04 : 0.36,
        });
      case "heavyBreath":
        return this.unseenCue("huntHeavyBreath", 2.5, reach, { ...nearby, offset: 0.6, fadeOut: 0.30 });
      case "whisper":
        return this.unseenCue("whisper", randomBetween(1.35, 2.25), reach, nearby);
      case "wallScratch": {
        const walls = [[5.81, 1.35, -0.42], [-5.8, 1.43, 1.34], [1.0, 1.38, -2.78], [-3.25, 1.31, 2.79]];
        const point = walls[Math.floor(Math.random() * walls.length)];
        this.audio.move("scratch", ...this.mapPoint(point));
        return this.singleCue("scratch", 2.4, 1.2, { volumeScale });
      }
      case "insideKnock":
        if (!this.office.props.door?.closed) return null;
        this.audio.move("insideKnock", this.doorway.x, 1.12, this.doorway.z - 0.16);
        return this.singleCue("insideKnock", 0.94, 0, { volumeScale });
      case "drawerRattle":
        return this.singleCue("drawer", 1.36, 0, { volumeScale });
      case "chairDrag": {
        const position = this.office.props.chair?.position;
        if (position) this.audio.move("chair", position.x, 0.23, position.z);
        return this.singleCue("chair", 1.65, 0, { volumeScale });
      }
      case "flashlightMalfunction":
        return this.flashlightFault(0.96);
      default:
        return null;
    }
  }

  series(steps, options) {
    let index = 0;
    let run = null;
    let gap = steps[0].gap ?? 0;
    let retry = steps[0].retry ?? 0;
    const advance = () => {
      index += 1;
      run = null;
      gap = steps[index]?.gap ?? 0;
      retry = steps[index]?.retry ?? 0;
      return index >= steps.length;
    };
    return {
      get phase() { return run ? (run.phase ?? steps[index].id) : "silence"; },
      update: (delta) => {
        if (run) {
          const cancelled = run.stillEligible && !run.stillEligible();
          if (!cancelled && !run.update(delta)) return false;
          run.cleanup?.(!cancelled);
          this.audio.stopGroup("horror");
          return advance();
        }
        gap -= delta;
        if (gap > 0) return false;
        const step = steps[index];
        run = step.begin ? step.begin() : this.start(step.id, options);
        if (run) return false;
        if (retry <= 0) return advance();
        gap = HORROR.selectionInterval;
        retry -= gap;
        return false;
      },
      cleanup: () => run?.cleanup?.(false),
    };
  }

  disturbances(options) {
    const cues = ["drawerRattle", "wallScratch", "chairDrag", "telephone"];
    // The same concerns recur, but the coast between them and their order vary.
    for (let i = cues.length - 1; i > 0; i -= 1) {
      const other = Math.floor(Math.random() * (i + 1));
      [cues[i], cues[other]] = [cues[other], cues[i]];
    }
    return this.series(cues.map((id, index) => ({
      id, gap: index ? randomBetween(1.7, 3.2) : 0, retry: id === "chairDrag" ? 2 : 0,
    })), options);
  }

  escalation(options) {
    const flickerAt = options.forced ? options.time() + 20 : HORROR.finale.lastFlicker + randomBetween(0, 1.5);
    return this.series([
      { id: "ghostRunning", retry: 3 },
      { id: "flashlightMalfunction", gap: randomBetween(1.8, 2.5), retry: 4.5 },
      ...(Math.random() < 0.48 ? [{ id: "peripheral", gap: 1.3 }] : []),
      { id: "silence", begin: () => ({ update: () => options.time() >= flickerAt }) },
      {
        id: "unstablePower",
        begin: () => sequence([
          ...this.flickerSteps(6, 0, true),
          {
            name: "brownout",
            start: () => {
              this.power.disturbCeiling();
              this.power.setSupply(0.22);
              return 1.4;
            },
          },
          {
            name: "failingFluorescent",
            start: () => { this.power.setSupply(0.62); return 0.9; },
          },
        ], () => { this.power.setSupply(1); this.power.setFluorescent(1); }),
      },
    ], options);
  }

  finalSilence(options) {
    const alreadyDark = options.isDark();
    const cutAt = options.time() + (alreadyDark ? 0 : randomBetween(...HORROR.finale.prelude));
    let until = 0;
    let dark = alreadyDark;
    for (const name of OFFICE_AMBIENCE) this.audio.setVolume(name, 0, 1.15);
    return {
      get phase() { return dark ? "finalBlackout" : "finalSilence"; },
      update: () => {
        const time = options.time();
        if (!dark && time >= cutAt) {
          options.cutPower();
          dark = true;
          until = time + HORROR.finale.traceTime;
        }
        return dark && time >= Math.max(until, options.forced ? 0 : HORROR.departureTime);
      },
    };
  }

  singleCue(name, limit, offset = 0, { volumeScale = 1, fadeOut = limit ? 0.26 : 0.08 } = {}) {
    return sequence([{
      name,
      start: () => this.audio.play(name, true, { offset, duration: limit, fadeIn: 0.06, fadeOut, volumeScale }),
    }]);
  }

  flickerSteps(count, initial = 0, wholeCircuit = false) {
    const steps = [{ name: "steady", duration: initial }];
    for (let index = 0; index < count; index += 1) {
      const delay = randomBetween(0.19, 0.69);
      const duration = randomBetween(0.11, 0.28);
      const dim = randomBetween(0.24, 0.67);
      steps.push(
        {
          name: "fluorescentDip",
          start: () => {
            this.power.disturbCeiling();
            if (wholeCircuit || !this.power.ceilingOn) this.power.setSupply(dim);
            this.power.setFluorescent(dim);
            this.audio.play("buzz", true, { offset: index % 2 ? 1.49 : 0.02, duration, fadeOut: 0.04 });
            return duration;
          },
        },
        {
          name: "steady",
          start: () => {
            this.power.setFluorescent(1);
            this.power.setSupply(1);
            return delay;
          },
        },
      );
    }
    return steps;
  }

  flicker() {
    return sequence(this.flickerSteps(4), () => {
      this.power.setFluorescent(1);
      this.power.setSupply(1);
    });
  }

  corridor(aggressive) {
    const { door } = this.office.props;
    if (!door) return null;
    const { corridor } = HORROR;
    const { x, z } = this.doorway;
    const end = z + corridor.end - OFFICE.doorway.z;
    const start = z + Math.min(corridor.start - OFFICE.doorway.z, (this.office.corridorDepth ?? 8) - 0.3);
    const pace = aggressive ? corridor.slowStepSpeed : corridor.stepSpeed;
    const travel = (start - end) / pace;

    const steps = [
      {
        name: "approach",
        start: () => {
          this.audio.move("corridorSteps", x, 0.21, start);
          return this.audio.play("corridorSteps", true, {
            offset: aggressive ? 16.5 : 1.2,
            duration: travel,
            fadeIn: 0.4,
            fadeOut: 0.28,
          }) || travel;
        },
        update: (progress) => this.audio.move("corridorSteps", x, 0.21, THREE.MathUtils.lerp(start, end, progress)),
      },
      { name: "silenceAtDoor", duration: aggressive ? 1.05 : 1.2 },
      {
        name: "outsideBreathing",
        start: () => this.audio.play("outsideBreath", true, {
          offset: aggressive ? 8 : 0.3,
          duration: aggressive ? corridor.heavyBreath : corridor.breath,
          fadeIn: 0.32,
          fadeOut: 0.57,
        }),
      },
      { name: "waiting", duration: aggressive ? 0.68 : 1.3 },
    ];
    if (aggressive) {
      steps.push(
        {
          name: "handle",
          start: () => this.audio.play("handle", true),
          update: (fraction, age) => door.setShake(Math.sin(age * 29) * 0.008 * (1 - fraction)),
        },
        { name: "beforeImpact", duration: 0.58 },
        {
          name: "impact",
          start: () => this.audio.play("bang", true),
          update: (fraction, age) => door.setShake(Math.sin(age * 23) * Math.abs(Math.cos(age * 8)) * 0.020 * (1 - fraction)),
        },
      );
    } else if (Math.random() < 0.45) {
      steps.push({ name: "singleKnock", start: () => this.audio.play("knock", true) });
    }
    steps.push({
      name: "departureSilence",
      start: () => {
        door.setShake(0);
        return aggressive ? 3.5 : 3.2;
      },
    });
    const run = sequence(steps, () => door.setShake(0));
    run.stillEligible = () => door.closed;
    return run;
  }

  blackout(mark) {
    const { blackout } = HORROR;
    this.power.setFailure(true);
    const warning = sequence([
      ...this.flickerSteps(4, 0.38),
      {
        name: "voltageDrop",
        start: () => {
          this.power.disturbCeiling();
          this.power.setSupply(0.37);
          return 0.82;
        },
      },
      {
        name: "falseRecovery",
        start: () => {
          this.power.setSupply(1);
          return 1.25;
        },
      },
      ...this.flickerSteps(2),
    ]);
    let phase = "warning";
    let elapsed = 0;
    let resolveAt = blackout.darkMinimum + blackout.search;
    let seen = false;
    let electrical = [];
    let restoration = 0;

    const restoreElectrical = () => {
      for (const name of electrical) this.audio.play(name);
      electrical = [];
    };
    return {
      get phase() { return phase === "warning" ? warning.phase : phase; },
      update: (delta) => {
        if (phase === "warning") {
          if (!warning.update(delta)) return false;
          phase = "dark";
          this.power.setSupply(0);
          electrical = ELECTRICAL_LOOPS.filter((name) => this.audio.isPlaying(name));
          for (const name of electrical) this.audio.stop(name);
          this.audio.play("powerDown", true);
          this.ghost.hide();
          return false;
        }
        elapsed += delta;
        if (phase === "dark") {
          if (!seen && elapsed >= blackout.darkMinimum && (elapsed < resolveAt || this.ghost.model?.visible) &&
              this.ghost.update(delta, this.power.supply <= 0.05, this.player)) {
            mark("apparitionSeen");
            seen = true;
            resolveAt = Math.max(blackout.earliestRecovery, elapsed);
          }
          if (elapsed >= resolveAt + blackout.hold || elapsed >= blackout.maximum) {
            this.ghost.hide();
            phase = "restoring";
            elapsed = 0;
            restoration = this.audio.play("powerUp", true) || 1.6;
            this.power.setSupply(0.24);
          }
          return false;
        }
        const supply = THREE.MathUtils.smoothstep(elapsed, 0, 0.9);
        this.power.setSupply(0.24 + 0.76 * supply);
        if (elapsed > 0.6) restoreElectrical();
        return elapsed >= restoration;
      },
      cleanup: () => {
        this.ghost.hide();
        this.power.setSupply(1);
        this.power.setFluorescent(1);
        this.power.setFailure(false);
        this.flashlight.stopMalfunction();
        restoreElectrical();
      },
    };
  }

  pathIsClear(path) {
    const eye = this.player.camera.position;
    if (path.some((point) => this.world.colliders.some((box) => box.containsPoint(point)))) return false;
    for (let index = 1; index < path.length; index += 1) {
      const start = path[index - 1];
      const end = path[index];
      if (this.world.isObstructed(start, end)) return false;
      this.segment.set(start, end).closestPointToPoint(eye, true, this.point);
      if (Math.hypot(this.point.x - eye.x, this.point.z - eye.z) < 0.85) return false;
    }
    return true;
  }

  movingCue(name, speed, unseen = false, limit = Infinity, proximity = 0, volumeScale = 1) {
    const paths = this.paths.filter((path) => this.pathIsClear(path));
    if (!paths.length) return null;

    const eye = this.player.camera.position;
    this.player.camera.getWorldDirection(this.forward);
    let best = null;
    let bestScore = Infinity;
    for (const path of paths) {
      for (const reverse of [false, true]) {
        const first = reverse ? path.at(-1) : path[0];
        const direction = this.point.subVectors(first, eye);
        const distance = direction.length();
        const dot = direction.normalize().dot(this.forward);
        if (unseen && dot > 0.35) continue;
        const score = dot + proximity * distance * 0.21 + Math.random() * 0.55;
        if (score >= bestScore) continue;
        best = reverse ? [...path].reverse() : path;
        bestScore = score;
      }
    }
    if (!best) return null;

    const curve = new THREE.CurvePath();
    for (let index = 1; index < best.length; index += 1) {
      curve.add(new THREE.LineCurve3(best[index - 1], best[index]));
    }
    const length = curve.getLength();
    const start = best[0];
    this.audio.move(name, start.x, start.y, start.z);
    const duration = this.audio.play(name, true, {
      duration: Math.min(length / speed, limit), fadeIn: 0.22, fadeOut: 0.44, volumeScale,
    });
    if (!duration) return null;
    return sequence([{
      name,
      duration,
      update: (_, age) => {
        curve.getPoint(Math.min(age * speed / length, 1), this.point);
        this.audio.move(name, this.point.x, this.point.y, this.point.z);
      },
    }]);
  }

  unseenCue(name, limit, reach, { near, offset = 0, ...playback } = {}) {
    const points = near === undefined ? this.paths.flatMap((path) => [path[0], path.at(-1)]) : this.nearby;
    const camera = this.player.camera;
    camera.getWorldDirection(this.forward);
    let nearest = Infinity;
    let candidate = null;
    for (const point of points) {
      const distance = this.point.subVectors(point, camera.position).length();
      if (distance <= 1.55 || distance >= reach || this.point.normalize().dot(this.forward) >= 0.12 ||
          this.world.colliders.some((box) => box.containsPoint(point))) continue;
      const score = (near === undefined ? 0 : Math.abs(distance - near)) + Math.random();
      if (score >= nearest) continue;
      nearest = score;
      candidate = point;
    }
    if (!candidate) return null;
    this.audio.move(name, candidate.x, 1.38, candidate.z);
    return this.singleCue(name, limit, offset, playback);
  }

  flashlightFault(duration = 1.48) {
    if (!this.flashlight.startMalfunction()) return null;
    const run = sequence([{
      name: "flashlightFault",
      start: () => this.audio.play("flashlightFault", true, { offset: 2.23, duration, fadeOut: 0.18 }) || duration,
    }], () => this.flashlight.stopMalfunction());
    run.stillEligible = () => this.flashlight.enabled;
    return run;
  }

  peripheral() {
    if (!this.flashlight.enabled) return null;
    this.power.setSupply(0.045);
    this.ghost.hide();
    let age = 0;
    return {
      phase: "peripheral",
      update: (delta) => {
        age += delta;
        return this.ghost.update(delta, this.power.supply <= 0.05, this.player) || age >= 5.5;
      },
      cleanup: () => {
        this.ghost.hide();
        this.power.setSupply(1);
      },
    };
  }
}
