import * as THREE from "three";

const SMOKE_COUNT = 24;
const EMBER_COUNT = 60;
const SMOKE_BANDS = [0.05, 0.44, 0.73];
const BREATH_TILT = 0.008;
const LEAN_PER_LEVEL = 0.006;
const SWAY = 0.032;
const ROLL = 0.013;
const BREATH_SCALE = 0.004;

function motionBounds(bounds) {
  // Enclose the normal pose at maximum breath, roll, lean, and sway.
  // The same vertical allowance also bounds the lift used to ground the feet.
  const lean = BREATH_TILT + LEAN_PER_LEVEL * 4;
  const { x, y, z } = bounds.max;
  const verticalReach = (ROLL + lean * SWAY) * x + lean * z;
  const max = new THREE.Vector3(
    x + ROLL * y + SWAY * z,
    y + verticalReach * 2,
    z + (lean * ROLL + SWAY) * x + (lean + ROLL * SWAY) * y,
  ).multiplyScalar(1 + BREATH_SCALE);
  return {
    clearance: new THREE.Box3(new THREE.Vector3(-max.x, 0, -max.z), max),
    soleBand: verticalReach * 2 + 0.005,
  };
}

// Irregular soft-edged density, generated once. All billboards use the same
// texture; different rotations and overlapping puffs break up the pattern.
function smokeTexture() {
  const size = 64;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const u = (x + 0.5) / size * 2 - 1;
      const v = (y + 0.5) / size * 2 - 1;
      const wisps = Math.sin(u * 7 + Math.sin(v * 5) * 2.1) * 0.13 + Math.sin(v * 13 - u * 7) * 0.065;
      const density = 1 - THREE.MathUtils.smoothstep(Math.hypot(u, v) + wisps, 0.17, 0.95);
      pixels[(y * size + x) * 4 + 3] = Math.round(255 * density * density);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function particlePool(geometry, count, smoke, bodySize, face) {
  const attribute = smoke ? THREE.InstancedBufferAttribute : THREE.BufferAttribute;
  const centers = new attribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const sizes = new attribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  const alphas = new attribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  const variations = new attribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(smoke ? "particleCenter" : "position", centers);
  geometry.setAttribute("particleSize", sizes);
  geometry.setAttribute("particleAlpha", alphas);
  geometry.setAttribute("particleVariation", variations);
  const particles = Array.from({ length: count }, () => ({}));
  return { centers, sizes, alphas, variations, particles, smoke, bodySize, face };
}

function seed(pool, index, scatter) {
  const { particles, smoke, bodySize, face, fatal } = pool;
  const particle = particles[index];
  particle.life = 1.15 + Math.random() * (smoke ? 1.45 : 2.0);
  particle.age = scatter ? Math.random() * particle.life : 0;
  particle.angle = Math.random() * Math.PI * 2;
  particle.radius = 0.23 + Math.random() * 0.37;
  particle.rise = (0.046 + Math.random() * 0.057) * bodySize.y;
  const stratum = (index + Math.random()) / particles.length;
  let height = 0.04 + stratum * 0.90;
  if (fatal) height = face.y / bodySize.y - 0.27 + stratum * 0.36;
  else if (smoke) {
    // Clusters at the legs, shoulders, and crown, with drift between them.
    const base = SMOKE_BANDS[index % SMOKE_BANDS.length];
    height = base + Math.random() * 0.21;
  }
  particle.height = height * bodySize.y - particle.rise * particle.age;
  particle.spin = (Math.random() - 0.5) * 1.9;
  particle.size = smoke ? (0.18 + Math.random() * 0.19) * bodySize.y : 0.006 + Math.random() * 0.014;
  particle.shade = Math.random() ** 3;
  particle.alpha = smoke ? 0.24 + Math.random() * 0.32 : 0.12 + Math.random() * 0.33;
}

function animatePool(pool, delta, intensity) {
  const { centers, sizes, alphas, variations, particles, smoke, bodySize, fatal } = pool;
  for (let i = 0; i < particles.length; i += 1) {
    const particle = particles[i];
    particle.age += delta;
    if (particle.age >= particle.life) seed(pool, i, false);
    const { age, life, radius, spin, angle } = particle;
    const drift = angle + spin * age * 0.44;
    const spread = radius * (0.90 + 0.24 * age);
    const height = particle.height + particle.rise * age;
    centers.setXYZ(i, Math.cos(drift) * spread * bodySize.x + Math.sin(age * 3.2 + angle) * 0.074,
      height, Math.sin(drift) * spread * bodySize.z + Math.cos(age * 1.8 + angle) * 0.061);
    sizes.setX(i, particle.size * (smoke ? 0.80 + age * 0.29 : 1));
    const fade = Math.min(1, age * 6.5, (life - age) * 2.4);
    const ceilingFade = fatal ? 1 : 1 - THREE.MathUtils.smoothstep(height, bodySize.y * 0.96, bodySize.y * 1.04);
    alphas.setX(i, Math.min(0.84, fade * ceilingFade * particle.alpha * intensity));
    variations.setX(i, smoke ? angle + spin * age : particle.shade);
  }
  centers.needsUpdate = sizes.needsUpdate = alphas.needsUpdate = variations.needsUpdate = true;
}

export class GhostVisuals {
  constructor(root, bounds, face) {
    this.root = root;
    const size = bounds.getSize(new THREE.Vector3());
    const { clearance, soleBand } = motionBounds(bounds);
    this.clearance = clearance;
    // The supplied GLB has two static meshes and no rig. Pose one outer
    // group, keeping the model's geometry and imported parts intact.
    this.body = new THREE.Group();
    const imported = root.children[0];
    this.body.add(imported);
    root.add(this.body);
    this.silhouette = new THREE.MeshBasicMaterial({
      color: 0x000000, side: THREE.DoubleSide, toneMapped: false, fog: false,
    });
    this.meshes = [];
    const soles = [];
    const vertex = new THREE.Vector3();
    const toLocal = new THREE.Matrix4();
    root.updateWorldMatrix(true, true);
    const inverse = root.matrixWorld.clone().invert();
    this.body.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const original = mesh.material;
      const silhouette = Array.isArray(original) ? original.map(() => this.silhouette) : this.silhouette;
      this.meshes.push({ mesh, original, silhouette });
      mesh.castShadow = mesh.receiveShadow = false;
      // Only the vertices near the floor can become the contact point during
      // the small normal tilt. Keep their positions in a reusable buffer.
      toLocal.multiplyMatrices(inverse, mesh.matrixWorld);
      const positions = mesh.geometry.attributes.position;
      for (let index = 0; index < positions.count; index += 1) {
        vertex.fromBufferAttribute(positions, index).applyMatrix4(toLocal);
        if (vertex.y <= soleBand) soles.push(vertex.x, vertex.y, vertex.z);
      }
    });
    this.soles = new Float32Array(soles);

    const smokeGeometry = new THREE.InstancedBufferGeometry();
    smokeGeometry.setIndex([0, 1, 2, 2, 1, 3]);
    smokeGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0,
    ], 3));
    smokeGeometry.instanceCount = SMOKE_COUNT;
    this.smokePool = particlePool(smokeGeometry, SMOKE_COUNT, true, size, face);
    this.texture = smokeTexture();
    this.smoke = new THREE.Mesh(smokeGeometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        densityMap: { value: this.texture }, clearFace: { value: false },
        faceCenter: { value: face }, faceWindow: { value: new THREE.Vector2(0.058, 0.068).multiplyScalar(size.y) },
      },
      vertexShader: `
        attribute vec3 particleCenter;
        attribute float particleSize, particleAlpha, particleVariation;
        uniform bool clearFace;
        uniform vec3 faceCenter;
        uniform vec2 faceWindow;
        varying vec2 sampleUV;
        varying vec2 faceOffset;
        varying float alpha;
        void main() {
          float c = cos(particleVariation), s = sin(particleVariation);
          vec2 corner = mat2(c, s, -s, c) * position.xy;
          vec4 center = modelViewMatrix * vec4(particleCenter, 1.0);
          float scale = length(modelMatrix[0].xyz);
          center.xy += corner * particleSize * scale;
          faceOffset = vec2(0.0);
          if (clearFace) {
            vec4 face = modelViewMatrix * vec4(faceCenter, 1.0);
            float ratio = max(0.05, center.z / min(-0.05, face.z));
            faceOffset = (center.xy - face.xy * ratio) / (faceWindow * scale * ratio);
          }
          sampleUV = position.xy + 0.5;
          alpha = particleAlpha;
          gl_Position = projectionMatrix * center;
        }
      `,
      fragmentShader: `
        uniform sampler2D densityMap;
        uniform bool clearFace;
        varying vec2 sampleUV;
        varying vec2 faceOffset;
        varying float alpha;
        void main() {
          float density = texture2D(densityMap, sampleUV).a;
          if (clearFace) density *= mix(0.07, 1.0, smoothstep(0.70, 1.6, length(faceOffset)));
          gl_FragColor = vec4(0.0, 0.0, 0.0, alpha * density);
          #include <colorspace_fragment>
        }
      `,
    }));
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 1;

    const emberGeometry = new THREE.BufferGeometry();
    this.emberPool = particlePool(emberGeometry, EMBER_COUNT, false, size, face);
    const screenScale = { value: 500 };
    this.embers = new THREE.Points(emberGeometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { screenScale },
      vertexShader: `
        uniform float screenScale;
        attribute float particleSize, particleAlpha, particleVariation;
        varying float alpha, heat;
        void main() {
          vec4 center = modelViewMatrix * vec4(position, 1.0);
          float size = particleSize * length(modelMatrix[0].xyz);
          gl_PointSize = clamp(size * screenScale / max(0.1, -center.z), 1.05, 8.0);
          gl_Position = projectionMatrix * center;
          alpha = particleAlpha;
          heat = particleVariation;
        }
      `,
      fragmentShader: `
        varying float alpha, heat;
        void main() {
          float radius = length(gl_PointCoord - 0.5) * 2.0;
          float falloff = 1.0 - smoothstep(0.04, 1.0, radius);
          vec3 color = mix(vec3(0.095, 0.005, 0.011), vec3(0.46, 0.040, 0.069), heat);
          gl_FragColor = vec4(color, alpha * falloff * falloff);
          #include <colorspace_fragment>
        }
      `,
    }));
    const drawingBufferSize = new THREE.Vector2();
    this.embers.onBeforeRender = (renderer, scene, camera) => {
      screenScale.value = renderer.getDrawingBufferSize(drawingBufferSize).y * camera.projectionMatrix.elements[5] * 0.5;
    };
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 2;
    this.body.add(this.smoke, this.embers);
    this.hide();
  }

  setDetailed(detailed) {
    if (this.detailed === detailed) return;
    this.detailed = detailed;
    for (const { mesh, original, silhouette } of this.meshes) mesh.material = detailed ? original : silhouette;
  }

  compileFatal(renderer, camera, scene) {
    // Three queues compilation synchronously. The ghost stays hidden while
    // the shaders finish, and its mesh references are restored immediately.
    this.setDetailed(true);
    try {
      return renderer.compileAsync(this.root, camera, scene);
    } finally {
      this.setDetailed(false);
    }
  }

  show({ level = 0, duration, advance = 0, fatal = false, isolate } = {}) {
    this.level = level;
    this.duration = duration;
    this.advance = advance;
    this.fatal = fatal;
    this.age = 0;
    this.phase = Math.random() * Math.PI * 2;
    this.setDetailed(fatal);
    this.smoke.material.uniforms.clearFace.value = fatal;
    this.smoke.visible = isolate !== "embers";
    this.embers.visible = isolate !== "smoke";
    for (const pool of [this.smokePool, this.emberPool]) {
      pool.fatal = fatal;
      for (let index = 0; index < pool.particles.length; index += 1) seed(pool, index, true);
    }
    this.root.visible = true;
    this.update(0);
  }

  groundOffset() {
    this.body.updateMatrix();
    const matrix = this.body.matrix.elements;
    const soles = this.soles;
    let floor = Infinity;
    for (let index = 0; index < soles.length; index += 3) {
      const height = matrix[1] * soles[index] + matrix[5] * soles[index + 1] + matrix[9] * soles[index + 2];
      floor = Math.min(floor, height);
    }
    return Number.isFinite(floor) ? -floor : 0;
  }

  update(delta) {
    if (!this.root.visible) return;
    this.age += delta;
    const { age, phase, level, fatal } = this;
    const drift = Math.sin(phase + age * 2.3) * 0.72 + Math.sin(phase * 1.47 + age * 0.91) * 0.28;
    const breath = Math.sin(phase + age * (fatal ? 5.0 : 3.4));
    const surge = fatal ? THREE.MathUtils.smoothstep(age, 0.03, 0.26) : 0;
    this.body.rotation.set(
      BREATH_TILT * breath + LEAN_PER_LEVEL * level + 0.070 * surge,
      SWAY * drift + 0.11 * surge * Math.exp(-age * 1.9),
      ROLL * Math.sin(phase * 2 + age * 1.7) - 0.046 * surge,
    );
    this.body.scale.setScalar(1 + BREATH_SCALE * breath);
    this.body.position.y = fatal ? 0 : this.groundOffset();
    this.body.position.z = this.advance ? this.advance * THREE.MathUtils.smoothstep(age, 0, this.duration) : 0;

    const arrival = fatal ? 1 : 0.72 + 0.28 * THREE.MathUtils.smoothstep(age, 0, 0.12);
    if (this.smoke.visible) animatePool(this.smokePool, delta, arrival * (fatal ? 2.0 : 0.79 + level * 0.17));
    if (this.embers.visible) animatePool(this.emberPool, delta, arrival * (fatal ? 1.85 : 0.65 + level * 0.16));
  }

  hide() {
    this.root.visible = this.smoke.visible = this.embers.visible = false;
    this.setDetailed(false);
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.body.scale.setScalar(1);
  }

  dispose() {
    for (const mesh of [this.smoke, this.embers]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.silhouette.dispose();
    this.texture.dispose();
  }
}
