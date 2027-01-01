import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { FatalEncounter } from "../src/systems/fatalEncounter.js";
import { GameplayState } from "../src/systems/gameplayState.js";
import { PauseMenu } from "../src/systems/pauseMenu.js";

class Element {
  constructor() {
    const names = new Set();
    this.classList = {
      add: (name) => names.add(name),
      remove: (name) => names.delete(name),
      contains: (name) => names.has(name),
    };
    this.elements = new Map();
  }

  querySelector(selector) {
    if (!this.elements.has(selector)) this.elements.set(selector, new Element());
    return this.elements.get(selector);
  }

  appendChild() {}
  focus() { document.activeElement = this; }
  contains(element) { return Array.from(this.elements.values()).includes(element); }
}

function fixture() {
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), {
    body: new Element(), hidden: false, focused: true,
    createElement: () => new Element(),
    hasFocus() { return this.focused; },
  });
  const calls = [];
  const controls = Object.assign(new EventTarget(), {
    enabled: true,
    unlock() {
      document.pointerLockElement = null;
      calls.push("unlock");
      this.dispatchEvent(new Event("unlock"));
    },
  });
  const player = { controls, clearMovement: () => calls.push("clear") };
  const state = new GameplayState(player);
  const audio = {
    stop: (name) => calls.push(`stop ${name}`),
    suspend: () => calls.push("suspend"),
    resumeContext: () => calls.push("resume"),
  };
  state.pointerLock = { tryCapture: () => calls.push("capture") };
  const menu = new PauseMenu({
    player, audio, state,
    saveProgress: () => calls.push("save"),
    restart: () => calls.push("restart"),
    onChange: () => calls.push("change"),
  });
  return { state, player, audio, calls, menu };
}

afterEach(() => {
  delete globalThis.window;
  delete globalThis.document;
});

test("blur, visibility changes, and pagehide share one pause and one save; focus never resumes it", () => {
  const { state, player, calls, menu } = fixture();
  state.ready = true;
  state.intro = false;
  document.pointerLockElement = {};
  document.focused = false;
  window.dispatchEvent(new Event("blur"));
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  window.dispatchEvent(new Event("pagehide"));
  assert.equal(state.active, false);
  assert.equal(player.controls.enabled, false);
  assert.ok(menu.overlay.classList.contains("visible"));
  assert.deepEqual(calls, ["clear", "unlock", "stop footsteps", "suspend", "save", "change"]);
  menu.resume();
  document.hidden = false;
  document.dispatchEvent(new Event("visibilitychange"));
  document.focused = true;
  window.dispatchEvent(new Event("focus"));
  assert.equal(state.paused, true);
  menu.resume();
  assert.equal(state.active, true);
  assert.equal(player.controls.enabled, true);
  assert.deepEqual(calls.slice(-3), ["change", "resume", "capture"]);
});

test("auto-pause preserves the open inspection and restores its focused control", () => {
  const { state, calls, menu } = fixture();
  state.ready = true;
  state.intro = false;
  const panel = new Element();
  assert.equal(state.open(panel), true);
  const control = panel.querySelector("input");
  control.focus();
  document.hidden = true;
  document.dispatchEvent(new Event("visibilitychange"));
  assert.equal(panel.inert, true);
  assert.equal(state.close(panel), false);
  document.hidden = false;
  menu.resume();
  assert.equal(panel.inert, false);
  assert.equal(state.overlay, panel);
  assert.equal(document.activeElement, control);
  assert.ok(!calls.includes("capture"));
});

test("death interrupts an inspection without the normal close or late unlock pausing it", () => {
  const { state, player, calls, menu } = fixture();
  state.ready = true;
  state.intro = false;
  const panel = new Element();
  assert.equal(state.open(panel, () => calls.push("interrupt")), true);
  assert.ok(state.running && !state.active);

  state.end("fatalEncounter");
  player.controls.dispatchEvent(new Event("unlock"));
  assert.equal(state.overlay, null);
  assert.equal(panel.classList.contains("visible"), false);
  assert.equal(panel.inert, true);
  assert.equal(state.close(panel), false);
  assert.equal(player.controls.enabled, false);
  assert.equal(menu.overlay.classList.contains("visible"), false);
  assert.deepEqual(calls, ["clear", "clear", "interrupt"]);
});

test("the fatal timeline and liquid freeze on pause; game over and the intro cannot be paused", () => {
  const { state, player, audio, calls, menu } = fixture();
  window.dispatchEvent(new Event("blur"));
  state.ready = true;
  window.dispatchEvent(new Event("blur"));
  assert.equal(state.paused, false);
  state.end("fatalEncounter");
  const fatal = new FatalEncounter(player, state, {}, audio, { updateFatal: () => calls.push("ghost") }, () => {});
  fatal.age = 0.35;
  fatal.liquid = { draw: () => calls.push("liquid") };
  window.dispatchEvent(new Event("blur"));
  assert.equal(menu.saveButton.disabled, true);
  assert.ok(state.paused && !state.active);
  assert.equal(fatal.update(10), false);
  assert.equal(fatal.age, 0.35);
  assert.ok(!calls.includes("save"));
  menu.resume();
  assert.equal(state.active, false);
  assert.equal(player.controls.enabled, false);
  assert.equal(fatal.update(0.2), true);
  assert.equal(fatal.age, 0.55);
  assert.deepEqual(calls.slice(-3), ["resume", "ghost", "liquid"]);
  state.end("gameOver");
  window.dispatchEvent(new Event("blur"));
  assert.equal(state.paused, false);
  assert.equal(menu.overlay.classList.contains("visible"), false);
});
