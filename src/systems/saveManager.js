export class SaveManager {
  constructor() {
    this.key = "unclosed-case-save-v1";

    this.data = {
      version: 1,
      introCompleted: false,
      chapter: 1,
      objective: "reviewCaseFile",

      player: null,

      completedEncounters: [],
      collectedEvidence: [],
      completedObjectives: [],

      savedAt: null,
      terminalAuthenticated: false,
    };

    this.load();
  }

  load() {
    try {
      const saved = localStorage.getItem(this.key);

      if (saved) {
        const parsed = JSON.parse(saved);

        if (parsed.version === 1) {
          this.data = {
            ...this.data,
            ...parsed,
          };
        }
      }
    } catch (error) {
      console.error("Failed to load save:", error);
    }

    return this.data;
  }

  save() {
    try {
      this.data.savedAt = Date.now();

      localStorage.setItem(this.key, JSON.stringify(this.data));
    } catch (error) {
      console.error("Failed to save game:", error);
    }
  }

  set(key, value) {
    this.data[key] = value;
    this.save();
  }

  get(key) {
    return this.data[key];
  }

  savePlayer(camera) {
    this.data.player = {
      position: camera.position.toArray(),
      quaternion: camera.quaternion.toArray(),
    };

    this.save();
  }

  restorePlayer(camera) {
    const player = this.data.player;

    if (!player) return;

    camera.position.fromArray(player.position);
    camera.quaternion.fromArray(player.quaternion);
  }

  completeEncounter(id) {
    if (!this.data.completedEncounters.includes(id)) {
      this.data.completedEncounters.push(id);
      this.save();
    }
  }

  hasCompletedEncounter(id) {
    return this.data.completedEncounters.includes(id);
  }

  reset() {
    localStorage.removeItem(this.key);
    window.location.reload();
  }
}
