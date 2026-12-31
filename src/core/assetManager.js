import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";

class AssetManager {
  constructor() {
    THREE.Cache.enabled = true;

    this.manager = new THREE.LoadingManager();

    this.gltfLoader = new GLTFLoader(this.manager);
    this.textureLoader = new THREE.TextureLoader(this.manager);
    this.audioLoader = new THREE.AudioLoader(this.manager);

    this.models = new Map();
    this.textures = new Map();
    this.audio = new Map();

    this.pending = new Map();
  }

  resolveURL(url) {
    return `${import.meta.env.BASE_URL}${url}`;
  }

  loadCached(cache, type, url, loader) {
    const resolvedURL = this.resolveURL(url);
    const key = `${type}:${resolvedURL}`;

    // Already loaded
    if (cache.has(resolvedURL)) {
      return Promise.resolve(cache.get(resolvedURL));
    }

    // Already loading
    if (this.pending.has(key)) {
      return this.pending.get(key);
    }

    const promise = loader
      .loadAsync(resolvedURL)
      .then((asset) => {
        cache.set(resolvedURL, asset);
        return asset;
      })
      .finally(() => {
        this.pending.delete(key);
      });

    this.pending.set(key, promise);

    return promise;
  }

  async loadModel(url) {
    const gltf = await this.loadCached(
      this.models,
      "model",
      url,
      this.gltfLoader,
    );

    // Independent model instance
    return {
      ...gltf,
      scene: clone(gltf.scene),
    };
  }

  async loadTexture(url) {
    const texture = await this.loadCached(
      this.textures,
      "texture",
      url,
      this.textureLoader,
    );

    return texture.clone();
  }

  async loadAudio(url) {
    return this.loadCached(this.audio, "audio", url, this.audioLoader);
  }

  async waitUntilReady() {
    while (this.pending.size > 0) {
      await Promise.allSettled([...this.pending.values()]);
    }
  }

  getStats() {
    return {
      models: this.models.size,
      textures: this.textures.size,
      audio: this.audio.size,
      pending: this.pending.size,
    };
  }
}

export const assets = new AssetManager();
