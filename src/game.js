import * as THREE from "three";
import { assets } from "./core/assetManager.js";
import { createRenderer } from "./core/renderer.js";
import { World } from "./core/world.js";
import { EMPTY_LEVEL } from "./data/levelSchema.js";
import { createGameplay } from "./gameplay.js";
import { readLevel } from "./rooms/level.js";
import { LoadingScreen } from "./systems/loadingScreen.js";
import { SaveManager } from "./systems/saveManager.js";
import "./style.css";

const loadingScreen = new LoadingScreen(assets);
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  const worker = navigator.serviceWorker;
  let timeout;
  let onController;
  const controlled = worker.controller
    ? Promise.resolve()
    : new Promise((resolve) => {
        onController = resolve;
        worker.addEventListener("controllerchange", onController, { once: true });
      });
  try {
    await Promise.race([
      worker.register(`${import.meta.env.BASE_URL}sw.js`).then(() => controlled),
      new Promise((resolve) => { timeout = setTimeout(resolve, 1800); }),
    ]);
  } catch (error) {
    console.warn("Persistent asset caching unavailable:", error);
  } finally {
    clearTimeout(timeout);
    if (onController) worker.removeEventListener("controllerchange", onController);
  }
}

let layout;
try {
  layout = await readLevel();
} catch (error) {
  console.warn("Using the built-in level:", error);
  layout = EMPTY_LEVEL;
}

const world = new World();
const camera = new THREE.PerspectiveCamera(75, innerWidth / innerHeight, 0.05, 100);
const renderer = createRenderer();
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
const game = createGameplay({ world, camera, renderer, layout, saveManager: new SaveManager(), intro: true });

window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  if (game.state.ready) game.render();
});
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) game.dispose();
});
renderer.setAnimationLoop(game.frame);
game.prepare(async () => {
  loadingScreen.setStatus("Preparing graphics...");
  await renderer.compileAsync(world.scene, camera);
  if (!game.state.ending) await game.horror.ghost.visuals?.compileFatal(renderer, camera, game.horror.fatal.closeup);
  game.render();
  await loadingScreen.finish();
}).catch((error) => {
  console.error("Game initialization failed:", error);
  loadingScreen.setStatus("Initialization failed. Reload to retry.");
});

if (import.meta.env.DEV) {
  const { gameCommands } = await import("./devGameCommands.js");
  Object.assign(window, gameCommands(game));
}
