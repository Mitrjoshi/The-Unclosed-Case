export class LoadingScreen {
  constructor(assets) {
    this.assets = assets;

    this.active = true;
    this.failed = false;

    this.overlay = document.createElement("div");
    this.overlay.className = "loading-overlay";

    this.overlay.innerHTML = `
      <div class="loading-panel">

        <h1>THE UNCLOSED CASE</h1>

        <div class="loading-header">
          <span>LOADING ASSETS</span>
          <span class="loading-percent">0%</span>
        </div>

        <div class="loading-track">
          <div class="loading-progress"></div>
        </div>

        <div class="loading-status">
          Preparing investigation...
        </div>

      </div>
    `;

    document.body.appendChild(this.overlay);

    this.progress = this.overlay.querySelector(".loading-progress");

    this.percent = this.overlay.querySelector(".loading-percent");

    this.status = this.overlay.querySelector(".loading-status");

    this.bindEvents();
  }

  bindEvents() {
    const manager = this.assets.manager;

    manager.onStart = () => {
      this.status.textContent = "Loading environment...";
    };

    manager.onProgress = (url, loaded, total) => {
      const progress = Math.min(99, Math.floor((loaded / total) * 100));

      this.setProgress(progress);

      const path = url.toLowerCase();

      if (path.includes("/models/")) {
        this.status.textContent = "Loading environment...";
      } else if (path.includes("/textures/")) {
        this.status.textContent = "Loading materials...";
      } else if (path.includes("/audio/")) {
        this.status.textContent = "Loading audio...";
      } else {
        this.status.textContent = "Preparing assets...";
      }
    };

    manager.onError = (url) => {
      this.failed = true;

      this.status.textContent = "An asset failed to load.";

      console.error("Asset loading failed:", url);
    };
  }

  setProgress(value) {
    this.progress.style.width = `${value}%`;
    this.percent.textContent = `${value}%`;
  }

  setStatus(message) {
    this.status.textContent = message;
  }

  async finish() {
    this.setProgress(100);

    this.setStatus(
      this.failed ? "Loaded with asset errors." : "Investigation ready.",
    );

    await new Promise((resolve) => {
      setTimeout(resolve, 500);
    });

    this.overlay.classList.add("loading-fade-out");

    await new Promise((resolve) => {
      setTimeout(resolve, 800);
    });

    this.active = false;
    this.overlay.remove();
  }
}
