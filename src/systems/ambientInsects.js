import * as THREE from "three";

const PER_FIXTURE = 3;
const CAPACITY = 3 * PER_FIXTURE;
const range = (min, max) => THREE.MathUtils.lerp(min, max, Math.random());

export class AmbientInsects {
  constructor(scene, ceilingHeight) {
    this.ceilingHeight = ceilingHeight;
    this.insects = [];
    this.positions = new THREE.BufferAttribute(new Float32Array(CAPACITY * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.alphas = new THREE.BufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
    this.diameters = new THREE.BufferAttribute(new Float32Array(CAPACITY), 1);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", this.positions);
    geometry.setAttribute("flightAlpha", this.alphas);
    geometry.setAttribute("diameter", this.diameters);
    geometry.setDrawRange(0, 0);

    const screenScale = { value: 1 };
    this.points = new THREE.Points(geometry, new THREE.ShaderMaterial({
      uniforms: { screenScale },
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `
        attribute float flightAlpha, diameter;
        uniform float screenScale;
        varying float opacity;
        void main() {
          vec4 view = modelViewMatrix * vec4(position, 1.0);
          float size = diameter * screenScale / max(0.1, -view.z);
          gl_PointSize = clamp(size, 1.0, 4.0);
          opacity = flightAlpha * min(1.0, size);
          gl_Position = projectionMatrix * view;
        }
      `,
      fragmentShader: `
        varying float opacity;
        void main() {
          float edge = 1.0 - smoothstep(0.54, 1.0, length(gl_PointCoord * 2.0 - 1.0));
          gl_FragColor = vec4(0.0, 0.0, 0.0, opacity * edge);
        }
      `,
    }));
    this.points.name = "Ceiling flies";
    this.points.visible = false;
    this.points.frustumCulled = false;
    const bufferSize = new THREE.Vector2();
    this.points.onBeforeRender = (renderer, scene, camera) => {
      screenScale.value = renderer.getDrawingBufferSize(bufferSize).y * camera.projectionMatrix.elements[5] * 0.5;
    };
    scene.add(this.points);
  }

  addFixture(center, fixture = null) {
    for (let index = 0; index < PER_FIXTURE; index += 1) {
      this.diameters.setX(this.insects.length, range(0.002, 0.004));
      this.insects.push({
        center, fixture, radius: range(0.22, 0.37), angle: range(0, Math.PI * 2),
        phase: range(0, Math.PI * 2), bob: range(2.1, 5), speed: range(1.2, 3.5),
        direction: Math.random() < 0.5 ? -1 : 1, pace: 1, targetPace: 1,
        turnIn: range(0.3, 1.7), age: 0, scatter: 0, presence: 0,
        gather: range(1, 2.25), disperse: range(1.35, 2.9),
      });
    }
    this.points.geometry.setDrawRange(0, this.insects.length);
    this.diameters.needsUpdate = true;
  }

  disturb() {
    for (const insect of this.insects) {
      if (insect.presence > 0 && Math.random() < 0.45) {
        insect.direction *= -1;
        insect.scatter = range(0.45, 1);
      }
    }
  }

  hide() {
    for (const insect of this.insects) insect.presence = 0;
    this.points.visible = false;
  }

  update(delta, powered) {
    const wasVisible = this.points.visible;
    if (!powered && !wasVisible) return false;
    let visible = false;
    const turnRate = 1 - Math.exp(-delta * 7);
    for (let index = 0; index < this.insects.length; index += 1) {
      const insect = this.insects[index];
      insect.presence = powered && insect.fixture?.visible !== false
        ? Math.min(1, insect.presence + delta / insect.gather)
        : Math.max(0, insect.presence - delta / insect.disperse);
      this.alphas.setX(index, THREE.MathUtils.smoothstep(insect.presence, 0, 1));
      if (insect.presence === 0) continue;
      visible = true;

      insect.turnIn -= delta;
      if (insect.turnIn <= 0) {
        insect.turnIn = range(0.4, 1.8);
        const move = Math.random();
        insect.targetPace = move < 0.21 ? 0.12 : move > 0.82 ? 2.3 : range(0.65, 1.4);
        if (Math.random() < 0.25) insect.direction *= -1;
      }
      insect.pace += (insect.direction * insect.targetPace - insect.pace) * turnRate;
      insect.scatter = Math.max(0, insect.scatter - delta * 1.35);
      insect.age += delta;
      insect.angle += insect.speed * (insect.pace + insect.direction * insect.scatter) * delta;
      const wave = insect.age * insect.bob + insect.phase;
      const spread = (1 - insect.presence) * 0.22;
      const radius = insect.radius + Math.sin(wave * 0.65) * 0.052 + insect.scatter * 0.08 + spread;
      const { center, angle } = insect;
      this.positions.setXYZ(index,
        center.x + Math.cos(angle) * radius,
        Math.min(this.ceilingHeight - 0.025, center.y + Math.sin(wave) * 0.12 - spread * 0.7),
        center.z + Math.sin(angle + Math.sin(wave * 0.43) * 0.38) * radius * 0.86,
      );
    }
    this.points.visible = visible;
    if (visible) this.positions.needsUpdate = this.alphas.needsUpdate = true;
    return visible || wasVisible;
  }
}
