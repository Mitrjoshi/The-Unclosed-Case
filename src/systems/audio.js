import * as THREE from "three";
import { assets } from "../core/assetManager.js";

export class AudioManager {
  constructor(camera, world) {
    this.world = world;
    this.listener = new THREE.AudioListener();

    camera.add(this.listener);

    this.sounds = new Map();

    // Unlock browser audio after user interaction
    window.addEventListener("pointerdown", () => {
      if (document.body.classList.contains("game-paused")) {
        return;
      }

      if (this.listener.context.state === "suspended") {
        this.listener.context.resume().catch(console.error);
      }
    });
  }

  async load(name, url, options = {}) {
    const {
      volume = 0.5,
      loop = false,
      position = null,
      refDistance = 1,
      autoplay = false,
    } = options;

    const sound = position
      ? new THREE.PositionalAudio(this.listener)
      : new THREE.Audio(this.listener);

    const buffer = await assets.loadAudio(url);

    sound.setBuffer(buffer);
    sound.setLoop(loop);
    sound.setVolume(volume);

    if (position) {
      sound.position.set(...position);
      sound.setRefDistance(refDistance);
      sound.setRolloffFactor(1.5);

      this.world.scene.add(sound);
    }

    this.sounds.set(name, sound);

    if (autoplay) {
      sound.play();
    }

    return sound;
  }

  play(name, restart = false) {
    const sound = this.sounds.get(name);

    if (!sound) return;

    if (sound.isPlaying) {
      if (!restart) return;

      sound.stop();
    }

    sound.play();
  }

  stop(name) {
    const sound = this.sounds.get(name);

    if (sound?.isPlaying) {
      sound.stop();
    }
  }

  setVolume(name, volume) {
    this.sounds.get(name)?.setVolume(volume);
  }
}
