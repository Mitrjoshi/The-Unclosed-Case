import * as THREE from "three";
import { DOCUMENTS } from "../data/documents.js";
import { OfficePanel } from "./officePanel.js";

const CONTENTS = [
  ["originalEvidenceCollected", "originalEvidence", "Sealed envelope — original records"],
  ["safeNoteCollected", "safeNote", "Original building survey"],
  ["officeKeyCollected", "officeKey", "Office key"],
];

export const SAFE_HINGE = "Door_Hinge_01";
export function safeDoorClip(model) {
  if (!model.getObjectByName(SAFE_HINGE)) return null;
  return model.animations.find((clip) => clip.tracks.some((track) => track.name.startsWith(`${SAFE_HINGE}.`)));
}

function safeAction(model) {
  const clip = safeDoorClip(model);
  if (!clip) return {};
  const mixer = new THREE.AnimationMixer(model);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  return { mixer, action };
}

export function poseClosedSafe(model) {
  const { mixer, action } = safeAction(model);
  if (!action) return;
  action.play();
  mixer.update(0);
}

export class SafeSystem extends OfficePanel {
  constructor(state, objectives, world, collectKey) {
    super(state, "OFFICE SAFE / CONTENTS", "safe-overlay");
    this.objectives = objectives;
    this.world = world;
    this.collectKey = collectKey;
    this.mixer = null;
    this.action = null;
  }

  registerModel(model) {
    // The door is skinned, rather than an independent mesh. Its bind pose
    // is open; the supplied clip begins closed and ends fully open.
    const { mixer, action } = safeAction(model);
    if (!action) return;
    this.mixer = mixer;
    this.action = action;
    this.pose(this.objectives.has("safeUnlocked") ? action.getClip().duration : 0);
  }

  pose(time, animate = false) {
    this.action.reset();
    this.action.time = time;
    this.action.paused = !animate;
    this.action.play();
    this.mixer.update(0);
    this.world.shadowsDirty = true;
  }

  update(delta) {
    if (this.action?.isRunning()) {
      this.mixer.update(delta);
      this.world.shadowsDirty = true;
    }
  }

  open() {
    if (!super.open()) return;
    this.objectives.record("safeDiscovered");
    if (this.objectives.has("safeUnlocked")) this.renderContents();
    else this.renderCombination();
  }

  renderCombination() {
    this.content.innerHTML = `
      <div class="terminal-heading">LOCKED</div>
      <form class="office-combination">
        <label for="safe-combination">FOUR-DIGIT COMBINATION</label>
        <div class="office-controls">
          <input id="safe-combination" inputmode="numeric" autocomplete="off"
            pattern="[0-9]{4}" maxlength="4" required>
          <button type="submit">Confirm</button>
        </div>
      </form>
      <div class="terminal-status" role="status"></div>`;
    const code = this.content.querySelector("#safe-combination");
    code.oninput = () => { code.value = code.value.replace(/\D/g, ""); };
    this.content.querySelector("form").onsubmit = (event) => {
      event.preventDefault();
      if (this.state.paused) return;
      if (code.value !== "3681") {
        this.content.querySelector(".terminal-status").textContent = "Combination not accepted.";
        code.value = "";
        code.focus();
        return;
      }
      this.objectives.record("safeUnlocked");
      if (this.action) this.pose(0, true);
      this.renderContents();
    };
    code.focus({ preventScroll: true });
  }

  renderContents() {
    this.content.innerHTML = `
      <div class="terminal-heading">SAFE UNLOCKED</div>
      <div class="terminal-files">
        ${CONTENTS.map(([fact, , label]) => {
          const collected = this.objectives.has(fact);
          return `<button type="button" data-item="${fact}" ${collected && fact !== "safeNoteCollected" ? "disabled" : ""}>
            ${collected ? (fact === "safeNoteCollected" ? "Read" : "Collected") : "Take"} — ${label}
          </button>`;
        }).join("")}
      </div>
      <div class="safe-note" ${this.objectives.has("safeNoteCollected") ? "" : "hidden"}>
        ${DOCUMENTS.safeNote.paragraphs.map((line) => `<p>${line}</p>`).join("")}
      </div>`;
    for (const [fact, evidence] of CONTENTS) {
      this.content.querySelector(`[data-item="${fact}"]`).onclick = () => {
        if (fact === "officeKeyCollected") this.collectKey();
        else this.objectives.record(fact, evidence);
        this.renderContents();
      };
    }
    (this.content.querySelector("button:not(:disabled)") ?? this.closeButton).focus({ preventScroll: true });
  }
}
