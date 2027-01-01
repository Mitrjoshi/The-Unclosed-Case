import { OFFICE_AMBIENCE } from "../data/officeAudio.js";

export class IntroSequence {
  constructor(saveManager, audio, state, onFinish) {
    this.state = state;
    this.audio = audio;
    this.saveManager = saveManager;
    this.onFinish = onFinish;

    this.started = false;

    this.overlay = document.createElement("div");
    this.overlay.className = "intro-overlay";

    this.overlay.innerHTML = `
  <div class="intro-start">
    <div class="intro-subtitle">
      CONFIDENTIAL / FIELD ASSIGNMENT
    </div>

    <h1>THE UNCLOSED CASE</h1>

    <button class="intro-start-button">
      ${
        this.saveManager.get("introCompleted")
          ? "CONTINUE INVESTIGATION"
          : "BEGIN INVESTIGATION"
      }
    </button>
  </div>

  <div class="intro-roll">
    <div class="intro-subtitle">
      FIELD OFFICE / ASSIGNMENT BRIEF
    </div>

    <h1>THE UNCLOSED CASE</h1>

    <p>
      Twenty-three days ago, a field investigator
      failed to report for his scheduled briefing.
    </p>

    <p>
      Repeated attempts to contact him
      were unsuccessful.
    </p>

    <p>
      His personal belongings, investigation records
      and equipment were found inside his assigned
      field office.
    </p>

    <p>
      The investigation was subsequently suspended,
      and the premises were sealed.
    </p>

    <p>
      You have been assigned to review the unfinished
      case and recover any material relevant
      to his disappearance.
    </p>

    <p>
      Your access to the premises has been
      authorised for tonight.
    </p>

    <p>
      Review the records.<br>
      Recover the evidence.<br>
      Establish what happened.
    </p>

    <p class="intro-warning">
      Further instructions will be provided
      upon arrival.
    </p>

    <div class="intro-chapter">
      <div>CHAPTER I</div>

      <h2>THE ABANDONED OFFICE</h2>

      <div style="margin-top: 8px; font-size: 11px;">
        23:47 HOURS
      </div>
    </div>
  </div>
`;

    document.body.appendChild(this.overlay);

    this.startScreen = this.overlay.querySelector(".intro-start");

    this.roll = this.overlay.querySelector(".intro-roll");

    this.startButton = this.overlay.querySelector(".intro-start-button");

    this.startButton.addEventListener("click", () => {
      this.start();
    });
  }

  start() {
    if (this.started) return;

    this.audio.resumeContext();
    this.started = true;

    this.startScreen.style.display = "none";

    // Returning players skip the introduction
    if (this.saveManager.get("introCompleted")) {
      this.reveal();
      return;
    }

    this.roll.classList.add("playing");

    this.roll.addEventListener(
      "animationend",
      () => {
        this.roll.style.display = "none";

        setTimeout(() => {
          this.reveal();
        }, 2000);
      },
      { once: true },
    );
  }

  reveal() {
    if (!this.saveManager.get("horror").finalBlackout) {
      for (const name of OFFICE_AMBIENCE) this.audio.play(name);
    }
    this.overlay.classList.add("intro-fade-out");

    setTimeout(() => {
      this.state.intro = false;

      this.saveManager.set("introCompleted", true);

      this.overlay.remove();
      this.onFinish();
      this.state.pointerLock.focusCanvas();
    }, 4000);
  }
}
