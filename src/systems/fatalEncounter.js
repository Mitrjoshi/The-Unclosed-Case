import * as THREE from "three";
import { HUNT } from "../data/horrorConfig.js";

const WIDTH = 480;
const HEIGHT = 300;

class LiquidOverlay {
  constructor() {
    this.canvas = document.createElement("canvas");
    this.canvas.className = "fatal-liquid";
    this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.context = this.canvas.getContext("2d");
    const channels = Array.from({ length: 21 }, () => 0.39 + Math.random() ** 1.5 * 1.9);
    const spacing = WIDTH / channels.reduce((sum, weight) => sum + weight, 0);
    let left = 0;
    this.streams = channels.map((weight) => {
      const span = spacing * weight;
      const x = left + span * (0.42 + Math.random() * 0.16);
      left += span;
      return {
        x, width: span * (0.48 + Math.random() * 0.44),
        speed: 0.57 + Math.random() * 1.05,
        length: 14 + Math.random() ** 1.6 * 210,
        delay: Math.random() * 0.42,
        bend: (Math.random() - 0.5) * 22,
      };
    });
    if (this.context) {
      this.red = this.context.createLinearGradient(0, 0, 0, HEIGHT);
      this.red.addColorStop(0, "#230509");
      this.red.addColorStop(0.48, "#4d0b14");
      this.red.addColorStop(1, "#270409");
    }
    document.body.appendChild(this.canvas);
  }

  draw(age) {
    const ctx = this.context;
    if (!ctx) return;
    const fraction = Math.min(age / 2.8, 1);
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = 1;
    ctx.fillStyle = `rgba(10, 2, 4, ${0.87 * THREE.MathUtils.smoothstep(age, 1.37, 3)})`;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const flow = (0.024 + fraction ** 1.46 * 0.83) * HEIGHT;
    this.drawLayer(age, flow + 7, 1.04, 0.56);
    this.drawLayer(age, flow, 0.89, 0.91);
  }

  drawLayer(age, flow, stretch, opacity) {
    const ctx = this.context;
    ctx.globalAlpha = opacity;
    ctx.fillStyle = this.red;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, flow);
    let previousX = 0;
    let previousY = flow;
    for (const { x, width, speed, length, delay, bend } of this.streams) {
      const root = flow + bend * 1.05;
      const travel = Math.max(0, age - delay) * speed;
      const depth = length * stretch * (1 - Math.exp(-travel * 0.84)) ** 1.45;
      const end = x + bend * depth / 145;
      const inlet = x - width * 0.51;
      const middle = (previousX + inlet) * 0.5;
      ctx.bezierCurveTo(middle, previousY, middle, root, inlet, root);
      ctx.bezierCurveTo(x - width * 0.25, root + depth * 0.12,
        end - width * 0.23, root + depth, end, root + depth);
      previousX = x + width * 0.46;
      previousY = root + bend * 0.20;
      ctx.bezierCurveTo(end + width * 0.29, root + depth,
        x + width * 0.20, root + depth * 0.22, previousX, previousY);
    }
    ctx.lineTo(WIDTH, flow);
    ctx.lineTo(WIDTH, 0);
    ctx.closePath();
    ctx.fill();
  }

  remove() {
    this.canvas.remove();
  }
}

export class FatalEncounter {
  constructor(player, state, power, audio, ghost, restart) {
    this.player = player;
    this.state = state;
    this.power = power;
    this.audio = audio;
    this.ghost = ghost;
    this.restart = restart;
    this.view = new THREE.PerspectiveCamera();
    this.offset = new THREE.Vector3();
    this.angles = new THREE.Euler();
    this.rotation = new THREE.Quaternion();
    this.closeup = new THREE.Scene();
    this.rig = new THREE.Group();
    this.closeup.add(this.rig);

    const fill = new THREE.HemisphereLight(0x8a939c, 0x261617, 0.9);
    const edge = new THREE.DirectionalLight(0xdfc7bd, 2.05);
    edge.position.set(-0.65, 0.95, 0.62);
    this.rig.add(fill, edge, edge.target);
  }

  start(skip) {
    this.audio.stop("footsteps");
    this.audio.stop("flashlight");
    this.audio.stop("lockTurn");
    this.audio.stopGroup("ambience");
    this.audio.stopGroup("doorTransition");
    this.audio.stopGroup("tape");
    if (skip) {
      this.showGameOver();
      return;
    }

    this.state.end("fatalEncounter");
    this.age = 0;
    this.rig.position.copy(this.player.camera.position);
    this.rig.quaternion.copy(this.player.camera.quaternion);
    this.shakeScale = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0.28 : 1;
    this.power.setFatalOverride(true);
    this.ghost.showFatal(this.rig);
    this.liquid = new LiquidOverlay();
    this.liquid.draw(0);
    const { audioOffset, audioTail, duration } = HUNT.fatal;
    const clip = Math.min(this.audio.duration("loudGrowl") - audioOffset, duration - audioTail);
    this.audio.play("loudGrowl", true, { offset: audioOffset, duration: clip, fadeIn: 0.024, fadeOut: 0.45 });
  }

  setHidden(hidden) {
    if (this.state.ending !== "fatalEncounter") return;
    // Keep the original buffer source running when the tab returns, so the
    // attack cannot retrigger its audio while resuming the presentation.
    if (hidden) this.audio.suspend();
    else this.audio.resumeContext();
  }

  update(delta) {
    if (this.state.ending !== "fatalEncounter" || document.hidden) return false;
    this.age = Math.min(HUNT.fatal.duration, this.age + delta);
    if (this.age >= HUNT.fatal.duration) this.showGameOver();
    else {
      this.ghost.updateFatal(delta, this.age);
      this.liquid.draw(this.age);
    }
    return true;
  }

  render(renderer, scene, camera) {
    if (this.state.ending !== "fatalEncounter") {
      renderer.render(scene, camera);
      return;
    }
    const age = this.age;
    const strength = Math.max(0, 1 - age / HUNT.fatal.shake) ** 2 * this.shakeScale;
    const shakeX = Math.sin(age * 51 + 0.6) * 0.62 + Math.sin(age * 91) * 0.38;
    const shakeY = Math.cos(age * 39) * 0.61 + Math.sin(age * 74) * 0.39;
    this.view.copy(camera, false);
    this.offset.set(shakeX * 0.040, shakeY * 0.033, 0).applyQuaternion(this.rig.quaternion);
    this.view.position.copy(this.rig.position).addScaledVector(this.offset, strength);
    this.angles.set(shakeY * 0.042 * strength, shakeX * 0.052 * strength, Math.sin(age * 59) * 0.046 * strength);
    this.rotation.setFromEuler(this.angles);
    this.view.quaternion.copy(this.rig.quaternion).multiply(this.rotation);
    renderer.render(scene, this.view);

    // Draw the same ghost a second scene pass, without the office depth
    // buffer. The player's real camera and pointer controls never shake.
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.clearDepth();
    renderer.render(this.closeup, this.view);
    renderer.autoClear = autoClear;
  }

  cleanPresentation() {
    this.audio.stopGroup("fatal");
    if (this.state.ending === "fatalEncounter") this.ghost.hide();
    this.power.setFatalOverride(false);
    this.liquid?.remove();
    this.liquid = null;
  }

  showGameOver() {
    if (this.state.ending === "gameOver") return;
    this.cleanPresentation();
    this.state.end("gameOver");
    this.screen = document.createElement("div");
    this.screen.className = "game-over";
    this.screen.setAttribute("role", "dialog");
    this.screen.setAttribute("aria-modal", "true");
    this.screen.setAttribute("aria-labelledby", "game-over-heading");
    this.screen.innerHTML = `
      <div class="game-over-panel">
        <p class="game-over-case">CASE 047</p>
        <h1 id="game-over-heading">INVESTIGATION TERMINATED</h1>
        <p>No further contact was established.</p>
        <button type="button">Restart Investigation</button>
      </div>`;
    this.button = this.screen.querySelector("button");
    this.button.onclick = this.restart;
    document.body.appendChild(this.screen);
    this.button.focus({ preventScroll: true });
  }

  resetPreview() {
    if (!this.state.ending) return;
    this.cleanPresentation();
    this.screen?.remove();
    this.screen = this.button = null;
    this.age = undefined;
    this.state.clearEnding();
  }
}
