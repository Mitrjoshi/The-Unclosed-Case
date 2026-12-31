import * as THREE from "three";

const SMOKE_COUNT = 24;
const EMBER_COUNT = 60;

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

function particlePool(geometry, count, smoke) {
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
  return { centers, sizes, alphas, variations, particles, smoke };
}

function seed(particle, smoke, scatter) {
  particle.life = 1.15 + Math.random() * (smoke ? 1.45 : 2.0);
  particle.age = scatter ? Math.random() * particle.life : 0;
  particle.angle = Math.random() * Math.PI * 2;
  particle.radius = 0.21 + Math.random() * 0.37;
  particle.height = 0.13 + Math.random() * 1.68;
  particle.rise = 0.12 + Math.random() * 0.24;
  particle.spin = (Math.random() - 0.5) * 1.9;
  particle.size = smoke ? 0.49 + Math.random() * 0.59 : 0.005 + Math.random() * 0.013;
  particle.shade = Math.random() ** 3;
  particle.alpha = smoke ? 0.24 + Math.random() * 0.32 : 0.12 + Math.random() * 0.33;
}

function animatePool(pool, delta, intensity) {
  const { centers, sizes, alphas, variations, particles, smoke } = pool;
  for (let i = 0; i < particles.length; i += 1) {
    const particle = particles[i];
    particle.age += delta;
    if (particle.age >= particle.life) seed(particle, smoke, false);
    const { age, life, radius, spin, angle } = particle;
    const drift = angle + spin * age * 0.44;
    const spread = radius * (0.90 + 0.24 * age);
    centers.setXYZ(i,
      Math.cos(drift) * spread + Math.sin(age * 3.2 + angle) * 0.074,
      particle.height + particle.rise * age,
      Math.sin(drift) * spread * 0.73 + Math.cos(age * 1.8 + angle) * 0.061,
    );
    sizes.setX(i, particle.size * (smoke ? 0.80 + age * 0.29 : 1));
    const fade = Math.min(1, age * 6.5, (life - age) * 2.4);
    alphas.setX(i, Math.min(0.84, fade * particle.alpha * intensity));
    variations.setX(i, smoke ? angle + spin * age : particle.shade);
  }
  centers.needsUpdate = sizes.needsUpdate = alphas.needsUpdate = variations.needsUpdate = true;
}

export class GhostVisuals {
  constructor(root) {
    this.root = root;
    // The supplied Black Demon GLB has 17 static meshes and no clips or
    // skeleton. Offset one outer pose group so the imported seams stay aligned.
    this.body = new THREE.Group();
    const imported = root.children[0];
    this.body.add(imported);
    root.add(this.body);
    const materials = new Map();
    this.body.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const matte = (material) => {
        if (!materials.has(material)) {
          // The gameplay flashlight is much brighter than the close-up rig.
          // A low-specular local material keeps even a point-blank beam from
          // turning the demon's dark textures into a white polished surface.
          const local = new THREE.MeshPhysicalMaterial({
            map: material.map,
            normalMap: material.normalMap,
            normalScale: material.normalScale.clone().multiplyScalar(0.5),
            aoMap: material.aoMap,
            aoMapIntensity: material.aoMapIntensity,
            side: material.side,
            vertexColors: material.vertexColors,
            roughness: 0.96,
            specularIntensity: 0.16,
          });
          materials.set(material, { local, tint: material.color.clone() });
        }
        return materials.get(material).local;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(matte) : matte(mesh.material);
      mesh.castShadow = mesh.receiveShadow = false;
    });
    this.materials = [...materials.values()];

    const smokeGeometry = new THREE.InstancedBufferGeometry();
    smokeGeometry.setIndex([0, 1, 2, 2, 1, 3]);
    smokeGeometry.setAttribute("position", new THREE.Float32BufferAttribute([
      -0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0,
    ], 3));
    smokeGeometry.instanceCount = SMOKE_COUNT;
    this.smokePool = particlePool(smokeGeometry, SMOKE_COUNT, true);
    this.texture = smokeTexture();
    this.smoke = new THREE.Mesh(smokeGeometry, new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { densityMap: { value: this.texture } },
      vertexShader: `
        attribute vec3 particleCenter;
        attribute float particleSize, particleAlpha, particleVariation;
        varying vec2 sampleUV;
        varying float alpha;
        void main() {
          float c = cos(particleVariation), s = sin(particleVariation);
          vec2 corner = mat2(c, s, -s, c) * position.xy;
          vec4 center = modelViewMatrix * vec4(particleCenter, 1.0);
          center.xy += corner * particleSize * length(modelMatrix[0].xyz);
          sampleUV = position.xy + 0.5;
          alpha = particleAlpha;
          gl_Position = projectionMatrix * center;
        }
      `,
      fragmentShader: `
        uniform sampler2D densityMap;
        varying vec2 sampleUV;
        varying float alpha;
        void main() {
          float density = texture2D(densityMap, sampleUV).a;
          gl_FragColor = vec4(0.0032, 0.0025, 0.0034, alpha * density);
          #include <colorspace_fragment>
        }
      `,
    }));
    this.smoke.frustumCulled = false;
    this.smoke.renderOrder = 1;

    const emberGeometry = new THREE.BufferGeometry();
    this.emberPool = particlePool(emberGeometry, EMBER_COUNT, false);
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
    const size = new THREE.Vector2();
    this.embers.onBeforeRender = (renderer, scene, camera) => {
      screenScale.value = renderer.getDrawingBufferSize(size).y * camera.projectionMatrix.elements[5] * 0.5;
    };
    this.embers.frustumCulled = false;
    this.embers.renderOrder = 2;
    root.add(this.smoke, this.embers);
    this.hide();
  }

  show({ level = 0, duration, advance = 0, fatal = false, isolate } = {}) {
    this.level = level;
    this.duration = duration;
    this.advance = advance;
    this.fatal = fatal;
    this.age = 0;
    this.phase = Math.random() * Math.PI * 2;
    const reflectance = fatal ? 0.58 : 0.058 + (4 - level) * 0.012;
    for (const { local, tint } of this.materials) local.color.copy(tint).multiplyScalar(reflectance);
    this.root.visible = true;
    this.smoke.visible = isolate !== "embers";
    this.embers.visible = isolate !== "smoke";
    for (const pool of [this.smokePool, this.emberPool]) {
      for (const particle of pool.particles) seed(particle, pool.smoke, true);
    }
    this.update(0);
  }

  update(delta) {
    if (!this.root.visible) return;
    this.age += delta;
    const { age, phase, level, fatal } = this;
    const drift = Math.sin(phase + age * 2.3) * 0.72 + Math.sin(phase * 1.47 + age * 0.91) * 0.28;
    const breath = Math.sin(phase + age * (fatal ? 5.0 : 3.4));
    const surge = fatal ? THREE.MathUtils.smoothstep(age, 0.03, 0.26) : 0;
    this.body.rotation.set(
      0.008 * breath + 0.006 * level + 0.070 * surge,
      0.032 * drift + 0.11 * surge * Math.exp(-age * 1.9),
      0.013 * Math.sin(phase * 2 + age * 1.7) - 0.046 * surge,
    );
    this.body.scale.set(1 + 0.006 * breath, 1 + 0.004 * breath, 1 + 0.010 * breath);
    this.body.position.z = this.advance ? this.advance * THREE.MathUtils.smoothstep(age, 0, this.duration) : 0;

    const arrival = fatal ? 1 : 0.72 + 0.28 * THREE.MathUtils.smoothstep(age, 0, 0.12);
    if (this.smoke.visible) animatePool(this.smokePool, delta, arrival * (fatal ? 2.0 : 0.79 + level * 0.17));
    if (this.embers.visible) animatePool(this.emberPool, delta, arrival * (fatal ? 1.85 : 0.65 + level * 0.16));
  }

  hide() {
    this.root.visible = this.smoke.visible = this.embers.visible = false;
    this.body.rotation.set(0, 0, 0);
    this.body.position.set(0, 0, 0);
    this.body.scale.setScalar(1);
  }

  dispose() {
    for (const mesh of [this.smoke, this.embers]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    for (const { local } of this.materials) local.dispose();
    this.texture.dispose();
  }
}
