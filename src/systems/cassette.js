import { OfficePanel } from "./officePanel.js";
import { CASSETTE_LINES } from "../data/documents.js";

const CLUE_LINES = 3;
const END = 20;

export class CassetteSystem extends OfficePanel {
  constructor(state, objectives, saveManager, audio) {
    super(state, "CASSETTE / INVESTIGATOR’S RECORDING", "cassette-overlay");
    this.objectives = objectives;
    this.saveManager = saveManager;
    this.audio = audio;
    this.position = Math.min(END, Math.max(0, saveManager.get("cassettePosition")));
    this.playing = false;
    this.fullTranscript = false;
  }

  open() {
    if (!super.open(() => { this.playing = false; })) return;
    this.objectives.record("cassetteDiscovered");
    if (this.objectives.has("cassetteInserted")) this.renderPlayback();
    else this.renderEmpty();
  }

  renderEmpty() {
    const hasTape = this.objectives.has("cassetteCollected");
    this.content.innerHTML = `
      <div class="terminal-heading">DECK EMPTY</div>
      ${hasTape
        ? '<button class="terminal-back" type="button" data-tape="insert">Insert cassette</button>'
        : "<p>The cassette compartment is empty.</p>"}`;
    const insert = this.content.querySelector('[data-tape="insert"]');
    if (!insert) return;
    insert.onclick = () => {
      if (!this.objectives.has("cassetteCollected") || this.state.paused) return;
      this.objectives.record("cassetteInserted");
      this.audio.play("tapeMechanism", true, { duration: 0.72, fadeOut: 0.16 });
      this.renderPlayback();
    };
    insert.focus({ preventScroll: true });
  }

  renderPlayback() {
    this.content.innerHTML = `
      <p class="terminal-muted">TEMPORARY TRANSCRIPT — VOICE RECORDING UNAVAILABLE</p>
      <div class="office-controls">
        <button type="button" data-tape="play">Play</button>
        <button type="button" data-tape="pause">Pause</button>
        <button type="button" data-tape="stop">Stop</button>
      </div>
      <div class="tape-progress">
        <progress max="${END}" aria-label="Playback progress"></progress>
        <span class="tape-time"></span>
      </div>
      <div class="tape-transcript" aria-live="polite"></div>
      <button type="button" class="terminal-back" data-tape="read">Read full transcript</button>`;
    this.progress = this.content.querySelector("progress");
    this.time = this.content.querySelector(".tape-time");
    this.transcript = this.content.querySelector(".tape-transcript");
    this.playButton = this.content.querySelector('[data-tape="play"]');
    this.pauseButton = this.content.querySelector('[data-tape="pause"]');
    this.readButton = this.content.querySelector('[data-tape="read"]');

    this.playButton.onclick = () => this.play();
    this.pauseButton.onclick = () => this.pause();
    this.content.querySelector('[data-tape="stop"]').onclick = () => this.stop();
    this.readButton.onclick = () => {
      this.fullTranscript = true;
      this.render();
      this.closeButton.focus({ preventScroll: true });
    };
    this.lastLine = -1;
    this.lastSecond = -1;
    this.render();
    this.playButton.focus({ preventScroll: true });
  }

  recordLines(count) {
    if (count <= this.saveManager.get("cassetteLines")) return;
    if (count >= CLUE_LINES && !this.objectives.has("cassetteClueRead")) {
      this.objectives.record("cassetteClueRead", "investigatorCassette", { cassetteLines: count });
    } else {
      this.saveManager.set("cassetteLines", count);
    }
  }

  play() {
    if (this.playing || !this.objectives.has("cassetteInserted")) return;
    if (this.position >= END) this.position = 0;
    this.playing = true;
    this.audio.play("tapeMechanism", true, { duration: 0.9, fadeOut: 0.2 });
    this.render();
    this.pauseButton.focus({ preventScroll: true });
  }

  pause() {
    this.playing = false;
    this.audio.stop("tapeMechanism");
    this.audio.stop("tapeStatic");
    this.saveManager.set("cassettePosition", this.position);
    this.render();
    this.playButton.focus({ preventScroll: true });
  }

  stop() {
    this.position = 0;
    this.pause();
  }

  close() {
    if (!super.close()) return false;
    this.playing = false;
    this.audio.stop("tapeMechanism");
    this.audio.stop("tapeStatic");
    this.saveManager.set("cassettePosition", this.position);
    return true;
  }

  update(delta) {
    if (!this.active || !this.playing || this.state.paused || document.hidden) return;
    this.position = Math.min(END, this.position + delta);
    this.saveManager.data.cassettePosition = this.position;
    if (this.position >= END) {
      this.pause();
      this.audio.play("tapeStatic", true, { duration: 0.75, fadeOut: 0.35 });
    }
    this.render();
  }

  render() {
    this.progress.value = this.position;
    const second = Math.floor(this.position);
    if (second !== this.lastSecond) {
      this.time.textContent = `0:${String(second).padStart(2, "0")} / 0:${END}`;
      this.lastSecond = second;
    }
    const lines = this.fullTranscript ? CASSETTE_LINES.length :
      (this.playing || this.position > 0 ? CASSETTE_LINES.filter(([at]) => at <= this.position).length : 0);
    if (lines !== this.lastLine) {
      this.transcript.innerHTML = CASSETTE_LINES.slice(0, lines).map(([, line]) => `<p>${line}</p>`).join("");
      this.lastLine = lines;
      this.recordLines(lines);
    }
    this.playButton.disabled = this.playing;
    this.pauseButton.disabled = !this.playing;
    this.readButton.hidden = this.fullTranscript;
  }
}
