import * as THREE from "three";
import { assets } from "../core/assetManager.js";

export class AudioManager {
  constructor(camera, world, state) {
    this.world = world;
    this.listener = new THREE.AudioListener();
    this.context = this.listener.context;
    this.listener.setMasterVolume(0.76);
    camera.add(this.listener);
    this.sounds = new Map();

    window.addEventListener("pointerdown", () => {
      if (!state.paused && this.context.state === "suspended") this.resumeContext();
    }, { signal: state.signal });
  }

  async load(name, url, options = {}) {
    const { volume = 0.5, loop = false, position, refDistance = 1, rolloff = 1.5, lowPass, group } = options;
    const buffer = await assets.loadAudio(url);
    const sound = position ? new THREE.PositionalAudio(this.listener) : new THREE.Audio(this.listener);
    sound.setBuffer(buffer);
    sound.setLoop(loop);
    sound.setVolume(volume);

    if (position) {
      sound.position.set(...position);
      sound.setRefDistance(refDistance);
      sound.setRolloffFactor(rolloff);
      this.world.scene.add(sound);
    }
    let filter = null;
    if (lowPass) {
      filter = this.context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = lowPass;
      sound.setFilter(filter);
    }
    this.sounds.set(name, { sound, volume, level: volume, filter, cutoff: lowPass, group, options: null, paused: null });
  }

  preload(config) {
    return Promise.allSettled(Object.entries(config).map(([name, { file, ...options }]) =>
      this.load(name, `assets/audio/${file}`, options),
    ));
  }

  duration(name) {
    return this.sounds.get(name)?.sound.buffer.duration ?? 0;
  }

  isPlaying(name) {
    return Boolean(this.sounds.get(name)?.sound.isPlaying);
  }

  play(name, restart = false, { offset = 0, duration, fadeIn = 0, fadeOut = 0, volumeScale = 1 } = {}) {
    const entry = this.sounds.get(name);
    if (!entry) return 0;
    const { sound } = entry;
    if ((sound.isPlaying || entry.paused) && !restart) return 0;
    this.stop(name);

    const remaining = Math.min(duration ?? Infinity, sound.buffer.duration - offset);
    if (remaining <= 0) return 0;
    const now = this.context.currentTime;
    const gain = sound.gain.gain;
    const level = entry.level * volumeScale;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(fadeIn ? 0 : level, now);
    if (fadeIn) gain.linearRampToValueAtTime(level, now + Math.min(fadeIn, remaining / 2));
    if (fadeOut && !sound.loop) {
      gain.setValueAtTime(level, now + remaining - Math.min(fadeOut, remaining / 2));
      gain.linearRampToValueAtTime(0, now + remaining);
    }

    entry.options = { offset, duration: remaining, start: now, fadeOut, volumeScale };
    sound.offset = offset;
    sound.duration = sound.loop ? undefined : remaining;
    sound.play();
    const source = sound.source;
    source.onended = () => {
      if (sound.source !== source) return;
      sound.onEnded();
      this.releaseSource(sound);
    };
    if (sound instanceof THREE.PositionalAudio) sound.updateMatrixWorld(true);
    return remaining;
  }

  releaseSource(sound) {
    if (!sound.source) return;
    sound.source.onended = null;
    sound.disconnect();
    sound.source = null;
  }

  stop(name) {
    const entry = this.sounds.get(name);
    if (!entry) return;
    if (entry.sound.isPlaying) entry.sound.stop();
    this.releaseSource(entry.sound);
    entry.paused = null;
  }

  pause(name) {
    const entry = this.sounds.get(name);
    if (!entry?.sound.isPlaying) return;
    const { offset, duration, start, fadeOut, volumeScale } = entry.options;
    const elapsed = this.context.currentTime - start;
    entry.sound.stop();
    this.releaseSource(entry.sound);
    if (entry.sound.loop) {
      entry.paused = { offset: (offset + elapsed) % entry.sound.buffer.duration, fadeIn: 0.12, volumeScale };
    } else if (elapsed < duration) {
      entry.paused = { offset: offset + elapsed, duration: duration - elapsed, fadeIn: 0.08, fadeOut, volumeScale };
    }
  }

  resume(name) {
    const paused = this.sounds.get(name)?.paused;
    if (paused) this.play(name, true, paused);
  }

  setGroupPaused(group, paused) {
    for (const [name, entry] of this.sounds) {
      if (entry.group !== group) continue;
      if (paused) this.pause(name);
      else this.resume(name);
    }
  }

  stopGroup(group) {
    for (const [name, entry] of this.sounds) {
      if (entry.group === group) this.stop(name);
    }
  }

  suspend() {
    this.context.suspend().catch(console.warn);
  }

  resumeContext() {
    this.context.resume().catch(console.warn);
  }

  setVolume(name, level, seconds = 0.15) {
    const entry = this.sounds.get(name);
    if (!entry) return;
    entry.level = level;
    const now = this.context.currentTime;
    const gain = entry.sound.gain.gain;
    if (gain.cancelAndHoldAtTime) gain.cancelAndHoldAtTime(now);
    else gain.cancelScheduledValues(now);
    if (seconds > 0) gain.linearRampToValueAtTime(level, now + seconds);
    else gain.setValueAtTime(level, now);
  }

  setAudible(name, audible) {
    const entry = this.sounds.get(name);
    if (entry) this.setVolume(name, audible ? entry.volume : 0);
  }

  move(name, x, y, z) {
    this.sounds.get(name)?.sound.position.set(x, y, z);
  }

  setLowPass(name, cutoff) {
    const entry = this.sounds.get(name);
    if (!entry?.filter || Math.abs(cutoff - entry.cutoff) < 18) return;
    entry.cutoff = cutoff;
    entry.filter.frequency.setTargetAtTime(cutoff, this.context.currentTime, 0.12);
  }

  activeSources(group) {
    return [...this.sounds].filter(([, entry]) => entry.group === group && entry.sound.isPlaying)
      .map(([name, entry]) => ({
        name,
        position: entry.sound instanceof THREE.PositionalAudio ? entry.sound.position.toArray() : null,
        lowPass: entry.cutoff,
      }));
  }

  dispose() {
    for (const [name, { sound, filter }] of this.sounds) {
      this.stop(name);
      sound.panner?.disconnect();
      sound.gain.disconnect();
      filter?.disconnect();
      sound.removeFromParent();
    }
    this.sounds.clear();
    this.listener.removeFromParent();
    this.listener.getInput().disconnect();
  }
}
