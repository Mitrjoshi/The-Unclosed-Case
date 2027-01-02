import * as THREE from "three";
import { World } from "../core/world.js";
import { ENCOUNTERS } from "../data/horrorConfig.js";
import { isInsideOffice } from "../data/officeLayout.js";
import { gameCommands } from "../devGameCommands.js";
import { createGameplay } from "../gameplay.js";
import { EXTRA_TESTS } from "../systems/horrorDirector.js";
import { SaveManager } from "../systems/saveManager.js";
import { element } from "./shell.js";

const tests = [
  ...ENCOUNTERS.map(({ id }) => id), ...EXTRA_TESTS,
  "Ceiling swing", "Hunting phase", "Apparition 1", "Apparition 2", "Apparition 3", "Apparition 4",
  "Ghost smoke", "Ghost embers", "Low growl", "Fatal encounter", "Game over",
];
const label = (id) => id.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (first) => first.toUpperCase());

function optionInput(name, checked) {
  const row = element("label", null, { class: "ed-inline" });
  const input = element("input", null, { type: "checkbox", "aria-label": name });
  input.checked = checked;
  row.append(input, element("span", name));
  return { row, input };
}

export class Sessions {
  constructor(editor) {
    this.editor = editor;
    this.playPanel = editor.get("play-panel");
    this.horrorPanel = editor.get("horror-panel");
    this.createPlayPanel();
    this.createHorrorPanel();
  }

  createPlayPanel() {
    const panel = this.playPanel;
    panel.append(element("h2", "First-person Playtest"), element("p", "Starts a temporary investigation with your current edits."));
    this.startPosition = element("select", null, { "aria-label": "Playtest start" });
    this.startPosition.append(element("option", "Start at player spawn", { value: "spawn" }),
      element("option", "Start at editor camera", { value: "camera" }));
    this.chapter = element("select", null, { "aria-label": "Chapter preview" });
    this.chapter.append(element("option", "Act I · fresh", { value: "fresh" }),
      element("option", "Act I · finale with key", { value: "finale" }),
      element("option", "Act II · after the seal", { value: "chapter2" }));
    const options = element("div", null, { class: "ed-inline" });
    options.append(this.startPosition, this.chapter);
    panel.append(options);
    this.settings = {};
    for (const [key, name, enabled] of [
      ["horrorEnabled", "Simulate horror", true], ["collision", "Enable collision", true],
      ["invulnerable", "Invulnerability", false], ["unlimited", "Unlimited flashlight (no faults)", false],
    ]) {
      const { row, input } = optionInput(name, enabled);
      this.settings[key] = input;
      panel.append(row);
    }
    const start = element("button", "Start Playtest", { class: "ed-primary" });
    start.onclick = () => this.editor.run(() => this.startPlay());
    panel.append(start);
  }

  createHorrorPanel() {
    const panel = this.horrorPanel;
    panel.append(element("h2", "Horror Preview"),
      element("p", "Uses the temporary scene. Aim from inside the office for apparition tests."));
    this.event = element("select", null, { "aria-label": "Horror test" });
    for (const id of tests) this.event.append(element("option", label(id), { value: id }));
    const test = element("button", "Run Test", { class: "ed-primary" });
    test.onclick = () => this.preview((game, commands) => this.test(game, commands, this.event.value));
    const controls = element("div", null, { class: "ed-inline" });
    controls.append(this.event, test);
    const timeline = element("div", null, { class: "ed-inline" });
    this.time = element("input", null, { type: "number", value: "30", min: "0", max: "3600", "aria-label": "Horror seconds" });
    this.time.style.width = "63px";
    const setTime = element("button", "Set time");
    setTime.onclick = () => this.preview((_, commands) => commands.setHorrorTime(this.time.valueAsNumber));
    const advance = element("button", "Advance +s");
    advance.onclick = () => this.preview((_, commands) => commands.advanceHorrorTime(this.time.valueAsNumber));
    const huntAdvance = element("button", "Advance hunt");
    huntAdvance.onclick = () => this.preview((_, commands) => commands.advanceHuntingTime(this.time.valueAsNumber));
    timeline.append(this.time, setTime, advance, huntAdvance);
    const tools = element("div", null, { class: "ed-inline" });
    const beam = element("button", "Toggle flashlight");
    beam.onclick = () => this.preview((game) => { game.flashlight.toggle(); return true; });
    const reset = element("button", "Reset Preview");
    reset.onclick = () => this.editor.run(() => this.stop());
    this.report = element("p", "Timeline idle. No horror is running in authoring.", { class: "ed-note" });
    this.schedule = element("details", null, { class: "ed-inspect-section" });
    this.events = element("div", null, { class: "ed-note" });
    this.schedule.append(element("summary", "Mandatory slots"), this.events);
    tools.append(beam, reset);
    panel.append(controls, timeline, tools, this.report, this.schedule);
  }

  show(panel) {
    const show = panel.hidden;
    this.playPanel.hidden = this.horrorPanel.hidden = true;
    panel.hidden = !show;
  }

  async create(mode, options, initial) {
    const editor = this.editor;
    editor.cancelPlacement();
    const ui = element("div", null, { class: `ed-runtime-${mode}` });
    document.body.append(ui);
    const world = new World();
    const camera = new THREE.PerspectiveCamera(75, editor.view.perspective.aspect, 0.05, 150);
    const saveManager = new SaveManager({ memory: true, initial, onReset: () => editor.run(() => this.stop()) });
    const game = createGameplay({
      world, camera, renderer: editor.renderer, ui, saveManager, layout: editor.doc.layout,
      interactive: mode === "play", ...options,
    });
    try {
      await game.prepare();
      this.game = game;
      this.commands = gameCommands(game);
      this.mode = mode;
      this.ui = ui;
      camera.updateProjectionMatrix();
      this.stopButton = element("button", mode === "play" ? "■ Stop Playtest · ⇧ Esc" : "■ Reset Horror Preview", { class: "ed-stop" });
      this.stopButton.onclick = () => editor.run(() => this.stop());
      document.body.append(this.stopButton);
      editor.view.transform.detach();
      return game;
    } catch (error) {
      game.dispose();
      ui.remove();
      throw error;
    }
  }

  validateEye(game, source, chapter) {
    const position = source.position;
    const { x, z } = position;
    const radius = game.player.radius;
    const inside = Object.values(game.level.rooms).some((room) =>
      x >= room.x - room.width / 2 + radius && x <= room.x + room.width / 2 - radius &&
      z >= room.z + radius && z <= room.z + room.depth - radius && position.y + 0.1 < room.height);
    if (!inside || Math.abs(position.y - game.player.height) > 0.22 ||
        (chapter === "chapter2" && isInsideOffice(position, game.office.dimensions))) {
      throw new Error("Camera start requires a standing position inside a playable room at about 1.7 m.");
    }
    const eye = new THREE.Vector3(x, game.player.height, z);
    if (game.player.collides(eye)) throw new Error("Camera start intersects a collider. Move to a clear floor position.");
    return eye;
  }

  async startPlay() {
    if (this.game) this.stop();
    const options = Object.fromEntries(Object.entries(this.settings).map(([key, input]) => [key, input.checked]));
    const chapter = this.chapter.value;
    if (chapter === "finale" && !options.horrorEnabled) throw new Error("Enable horror to run the Act I finale.");
    const game = await this.create("play", options, {
      version: 4, introCompleted: true, actOneCompleted: chapter === "chapter2",
    });
    try {
      if (this.startPosition.value === "camera") {
        if (this.editor.view.projection !== "perspective") throw new Error("Switch to Perspective to start at the editor camera.");
        const source = this.editor.view.camera;
        game.camera.position.copy(this.validateEye(game, source, chapter));
        game.camera.quaternion.copy(source.quaternion);
      } else if (chapter === "chapter2") {
        const { x, z } = game.office.doorway;
        game.camera.position.set(x, game.player.height, z + 1.15);
        game.camera.lookAt(x, game.player.height, z + 3);
        this.validateEye(game, game.camera, chapter);
      } else {
        // The authored spawn gets the same clearance check as camera starts.
        this.validateEye(game, game.spawn, chapter);
      }
      if (chapter === "finale") this.commands.testAutomaticDoorRelease({ persist: true });
      this.playPanel.hidden = this.horrorPanel.hidden = true;
      this.editor.view.setInteractive(false);
      this.editor.get("viewport").classList.add("ed-play-active");
      document.body.classList.add("ed-playing");
      this.tip = element("div", "Click to capture mouse · WASD move · E interact · F flashlight · Shift+Esc stop", { class: "ed-play-tip" });
      document.body.append(this.tip);
      this.editor.view.resize();
      game.camera.updateMatrixWorld();
      this.editor.message("Playtest running in memory.");
      game.audio.resumeContext();
    } catch (error) {
      this.stop();
      throw error;
    }
  }

  preview(apply) {
    return this.editor.run(async () => {
      if (!this.game) {
        await this.create("preview", {}, { version: 4, introCompleted: true });
        this.report.textContent = "Preview running · temporary scene";
      }
      if (this.mode !== "preview") return;
      this.horrorPanel.hidden = false;
      this.aimPreview();
      this.game.audio.resumeContext();
      if (!apply(this.game, this.commands)) this.editor.message("This test is unavailable in the current preview state. Reset and try again.");
      else this.editor.message("Horror preview running in memory.");
    });
  }

  test(game, commands, id) {
    switch (id) {
      case "Ceiling swing": return commands.testCeilingLightSwing();
      case "Hunting phase": return commands.testHuntingPhase();
      case "Ghost smoke": return commands.testGhostSmoke();
      case "Ghost embers": return commands.testGhostParticles();
      case "Low growl": return commands.testLowGrowl();
      case "Fatal encounter": return commands.testFatalEncounter();
      case "Game over": return commands.testGameOver();
      default:
        if (id.startsWith("Apparition ")) return commands.testHuntingApparition(Number(id.at(-1)));
        return game.horror.test(id);
    }
  }

  aimPreview() {
    const { game, editor } = this;
    const source = editor.view.perspective;
    if (!isInsideOffice(source.position, game.office.dimensions)) return;
    const eye = new THREE.Vector3(source.position.x, game.player.height, source.position.z);
    if (game.player.collides(eye)) return;
    game.camera.position.copy(eye);
    game.camera.quaternion.copy(source.quaternion);
    game.camera.fov = source.fov;
    game.camera.updateProjectionMatrix();
  }

  frame(time, delta) {
    const game = this.game;
    if (this.mode === "play") {
      game.frame(time);
      return;
    }
    if (game.state.ending) game.horror.fatal.update(delta);
    else {
      this.aimPreview();
      game.flashlight.update(delta);
      game.horror.update(delta);
      if (game.horror.active || game.horror.hunting) {
        game.office.power.updateEffects(delta);
      }
    }
    game.render(this.editor.view.camera);
  }

  updateReport() {
    if (this.mode !== "preview" || this.horrorPanel.hidden) return;
    const { time, active, queued, finalBlackout, scheduled, resolvedMandatory } = this.game.horror.snapshot();
    const hunt = this.game.horror.timeline.hunt;
    this.report.textContent = `${time.toFixed(1)} s · ${active ? `${label(active.id)} / ${active.phase}` : queued ?? "idle"} · ${
      finalBlackout ? "power cut" : "power available"}${hunt ? ` · hunt ${hunt.elapsed.toFixed(1)} / ${hunt.deadline.toFixed(1)} s` : ""}`;
    this.events.textContent = ENCOUNTERS.map(({ id }) =>
      `${label(id)}: ${scheduled[id]?.toFixed(1) ?? "—"}s ${resolvedMandatory[id] ?? ""}`).join(" · ");
  }

  stop() {
    if (!this.game) return;
    this.game.dispose();
    this.game = this.commands = this.mode = null;
    this.ui.remove();
    this.stopButton.remove();
    this.tip?.remove();
    this.tip = null;
    document.body.classList.remove("ed-playing");
    this.editor.get("viewport").classList.remove("ed-play-active");
    this.editor.renderer.renderLists.dispose();
    this.editor.view.resize();
    this.editor.view.setInteractive(true);
    this.editor.scene.world.shadowsDirty = true;
    this.editor.refresh();
    this.report.textContent = "Timeline idle. No horror is running in authoring.";
    this.events.textContent = "";
    this.editor.message("Returned to the authored scene.");
  }
}
