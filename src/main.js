import * as THREE from "three";

import { World } from "./core/world.js";
import { Player } from "./core/player.js";
import { assets } from "./core/assetManager.js";

import { buildOffice } from "./rooms/office.js";
import { buildCorridor } from "./rooms/corridor.js";
import { buildMaintenance } from "./rooms/maintenance.js";

import { InteractionSystem } from "./systems/interaction.js";
import { Flashlight } from "./systems/flashlight.js";
import { AudioManager } from "./systems/audio.js";
import { Footsteps } from "./systems/footsteps.js";
import { HeadBob } from "./systems/headBob.js";
import { HorrorDirector } from "./systems/horrorDirector.js";
import { SaveManager } from "./systems/saveManager.js";
import { IntroSequence } from "./systems/introSequence.js";
import { PauseMenu } from "./systems/pauseMenu.js";
import { LoadingScreen } from "./systems/loadingScreen.js";
import { InspectionSystem } from "./systems/inspection.js";
import { PointerLockManager } from "./systems/pointerLockManager.js";
import { ObjectiveManager } from "./systems/objectiveManager.js";
import { TerminalSystem } from "./systems/terminal.js";

import "./style.css";

// ==========================================
// SERVICE WORKER
// ==========================================

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);

    await navigator.serviceWorker.ready;

    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        navigator.serviceWorker.addEventListener("controllerchange", resolve, {
          once: true,
        });

        if (navigator.serviceWorker.controller) {
          resolve();
        }
      });
    }
  } catch (error) {
    console.warn("Persistent asset caching unavailable:", error);
  }
}

// ==========================================
// WORLD
// ==========================================

const loadingScreen = new LoadingScreen(assets);

const world = new World();

// ==========================================
// CAMERA
// ==========================================

const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.05,
  100,
);

world.scene.add(camera);

// ==========================================
// RENDERER
// ==========================================

const renderer = new THREE.WebGLRenderer({
  antialias: true,
});

renderer.setSize(window.innerWidth, window.innerHeight);

renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));

renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1;

// Allow the game canvas to receive keyboard focus.
renderer.domElement.tabIndex = -1;

document.body.appendChild(renderer.domElement);

// ==========================================
// AUDIO MANAGER
// ==========================================

const audio = new AudioManager(camera, world);

// ==========================================
// ENVIRONMENTAL AUDIO
// ==========================================

const ambientSounds = [
  {
    name: "ambience",
    file: "room-tone.mp3",
    volume: 0.25,
  },
  {
    name: "hum",
    file: "electrical-hum.mp3",
    volume: 0.12,
    position: [0, 2.8, 0],
    refDistance: 3,
  },
  {
    name: "clock",
    file: "clock-ticking.mp3",
    volume: 0.35,
    position: [0, 2.44, -2.9],
    refDistance: 1.5,
  },
  {
    name: "rain",
    file: "rain.mp3",
    volume: 0.3,
    position: [-6, 1.7, -1.8],
    refDistance: 2.5,
  },
  {
    name: "fluorescent",
    file: "fluorescent-buzz.mp3",
    volume: 0.08,
    position: [0, 2.85, 0],
    refDistance: 2,
  },
];

for (const { name, file, ...options } of ambientSounds) {
  audio
    .load(name, `assets/audio/${file}`, {
      ...options,
      loop: true,
      autoplay: false,
    })
    .catch(console.error);
}

// ==========================================
// INTERACTION AUDIO
// ==========================================

// Light switch
audio
  .load("switch", "assets/audio/switch-click.mp3", {
    volume: 0.15,
    loop: false,
    autoplay: false,
    position: [-0.7, 1.31, 2.9],
    refDistance: 1,
  })
  .catch(console.error);

// Flashlight
audio
  .load("flashlight", "assets/audio/flashlight-click.mp3", {
    volume: 0.1,
    loop: false,
    autoplay: false,
  })
  .catch(console.error);

// Footsteps
audio
  .load("footsteps", "assets/audio/footsteps.mp3", {
    volume: 0.4,
    loop: true,
    autoplay: false,
  })
  .then(() => {
    console.log("Footsteps audio loaded");
  })
  .catch((error) => {
    console.error("Footsteps audio failed:", error);
  });

// Door
audio
  .load("door", "assets/audio/door-creak.mp3", {
    volume: 0.2,
    loop: false,
    autoplay: false,
    position: [-1.5, 1.1, 3],
    refDistance: 1.5,
  })
  .catch(console.error);

// Electrical malfunction
audio
  .load("electricityBuzz", "assets/audio/electricity-buzzing.mp3", {
    volume: 0.35,
    loop: false,
    autoplay: false,
    position: [0, 2.85, 0],
    refDistance: 3,
  })
  .catch(console.error);

// ==========================================
// PLAYER
// ==========================================

const player = new Player(camera, renderer, world);

// ==========================================
// POINTER LOCK MANAGER
// ==========================================

const pointerLock = new PointerLockManager(player);

// Restore canvas focus whenever mouse capture succeeds.
player.controls.addEventListener("lock", () => {
  renderer.domElement.focus({
    preventScroll: true,
  });
});

// Clear movement whenever mouse capture is released.
player.controls.addEventListener("unlock", () => {
  player.keys = {};

  player.velocity?.set(0, 0, 0);

  audio.stop("footsteps");
});

// ==========================================
// GAMEPLAY SYSTEMS
// ==========================================

const interaction = new InteractionSystem(camera, player.controls);

const flashlight = new Flashlight(camera, world, audio);

const footsteps = new Footsteps(camera, player, audio);

const headBob = new HeadBob(camera, player);

// ==========================================
// SAVE SYSTEM
// ==========================================

const saveManager = new SaveManager();

const objectives = new ObjectiveManager(saveManager);

saveManager.restorePlayer(camera);

// ==========================================
// INSPECTION SYSTEM
// ==========================================

const inspection = new InspectionSystem(player, saveManager, pointerLock);

// ==========================================
// INTRO SEQUENCE
// ==========================================

const intro = new IntroSequence(saveManager, audio, pointerLock);

// ==========================================
// PAUSE MENU
// ==========================================

const pauseMenu = new PauseMenu(player, audio, saveManager, intro, pointerLock);

const terminal = new TerminalSystem(
  player,
  saveManager,
  pointerLock,
  objectives,
);

// ==========================================
// AUTOMATIC POINTER LOCK MANAGEMENT
// ==========================================

pointerLock.setCaptureCondition(() => {
  return (
    !loadingScreen.active &&
    !intro.active &&
    !inspection.active &&
    !terminal.active &&
    !document.hidden &&
    (!pauseMenu.paused || pointerLock.pending)
  );
});

// ==========================================
// WORLD OBJECTS
// ==========================================

const doors = [];

const flickeringLights = [];

// ==========================================
// HORROR DIRECTOR
// ==========================================

const horrorDirector = new HorrorDirector(
  world,
  camera,
  player,
  audio,
  doors,
  flashlight,
  saveManager,
);

// ==========================================
// BUILD OFFICE
// ==========================================

const officeMaterials = buildOffice(
  world,
  interaction,
  audio,
  doors,
  inspection,
  objectives,
  terminal,
);

// ==========================================
// BUILD CORRIDOR
// ==========================================

buildCorridor(world, officeMaterials, flickeringLights);

// ==========================================
// BUILD MAINTENANCE ROOM
// ==========================================

buildMaintenance(world, officeMaterials);

console.log("Flickering lights:", flickeringLights.length);

// ==========================================
// GAMEPLAY STATE
// ==========================================

function isGameplayActive() {
  return (
    !loadingScreen.active &&
    !intro.active &&
    !pauseMenu.paused &&
    !inspection.active &&
    !terminal.active &&
    !document.hidden
  );
}

// ==========================================
// COLLISION DEBUG
// ==========================================

window.addEventListener("keydown", (event) => {
  if (!isGameplayActive()) return;

  if (event.code === "KeyB" && !event.repeat) {
    world.toggleDebug();
  }
});

// ==========================================
// WINDOW RESIZE
// ==========================================

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;

  camera.updateProjectionMatrix();

  renderer.setSize(window.innerWidth, window.innerHeight);

  // Update the background even when gameplay is paused.
  if (!loadingScreen.active) {
    renderer.render(world.scene, camera);
  }
});

// ==========================================
// PREPARE GAME
// ==========================================

async function prepareGame() {
  try {
    await assets.waitUntilReady();

    // Wait for textures and other resources
    // registered with THREE.LoadingManager.
    await new Promise((resolve) => {
      const manager = assets.manager;

      if (!manager.isLoading) {
        resolve();
      } else {
        manager.onLoad = resolve;
      }
    });

    loadingScreen.setStatus("Preparing graphics...");

    world.scene.updateMatrixWorld(true);

    // Precompile shaders to reduce initial stuttering.
    await renderer.compileAsync(world.scene, camera);

    renderer.render(world.scene, camera);

    console.log("Cached assets:", assets.getStats());

    await loadingScreen.finish();
  } catch (error) {
    console.error("Game initialization failed:", error);

    loadingScreen.setStatus("Initialization failed. Reload to retry.");
  }
}

prepareGame();

// ==========================================
// GAME LOOP
// ==========================================

let previousTime = performance.now();

let saveTimer = 0;

renderer.setAnimationLoop((time) => {
  const delta = Math.min(Math.max((time - previousTime) / 1000, 0), 0.05);

  // Always update frame time, including when paused.
  previousTime = time;

  // Maintain canvas focus whenever gameplay allows it.
  pointerLock.update();

  // ========================================
  // LOADING
  // ========================================

  if (loadingScreen.active) {
    return;
  }

  // ========================================
  // INTRODUCTION
  // ========================================

  if (intro.active) {
    renderer.render(world.scene, camera);

    return;
  }

  // ========================================
  // DOCUMENT INSPECTION
  // ========================================

  if (inspection.active || terminal.active) {
    // Freeze all gameplay simulation.
    player.keys = {};

    player.velocity?.set(0, 0, 0);

    audio.stop("footsteps");

    // Hide the interaction prompt.
    interaction.update();

    // Keep the office visible behind the document.
    renderer.render(world.scene, camera);

    return;
  }

  // ========================================
  // PAUSE MENU
  // ========================================

  if (pauseMenu.paused) {
    audio.stop("footsteps");

    interaction.update();

    return;
  }

  // ========================================
  // INACTIVE GAMEPLAY
  // ========================================

  // Never update gameplay without mouse capture.
  if (!isGameplayActive()) {
    player.keys = {};

    player.velocity?.set(0, 0, 0);

    audio.stop("footsteps");

    interaction.update();

    renderer.render(world.scene, camera);

    return;
  }

  // ========================================
  // HEAD BOB RESET
  // ========================================

  headBob.reset();

  // ========================================
  // DOOR ANIMATIONS
  // ========================================

  for (const door of doors) {
    door.update(delta);
  }

  // ========================================
  // ENVIRONMENTAL LIGHTS
  // ========================================

  for (const light of flickeringLights) {
    light.update(delta);
  }

  // ========================================
  // PLAYER MOVEMENT
  // ========================================

  player.update(delta);

  // ========================================
  // FOOTSTEPS
  // ========================================

  footsteps.update(delta);

  // ========================================
  // HEAD BOB
  // ========================================

  headBob.update(delta);

  // ========================================
  // INTERACTIONS
  // ========================================

  interaction.update();

  // ========================================
  // OBJECTIVES
  // ========================================

  objectives.update(delta);

  // ========================================
  // HORROR SEQUENCE
  // ========================================

  horrorDirector.update(delta);

  // ========================================
  // FLASHLIGHT
  // ========================================

  flashlight.update(delta);

  // ========================================
  // AUTOSAVE
  // ========================================

  saveTimer += delta;

  if (saveTimer >= 3) {
    saveTimer = 0;

    saveManager.savePlayer(camera);
  }

  // ========================================
  // RENDER
  // ========================================

  renderer.render(world.scene, camera);
});

// ==========================================
// SAVE ON PAGE EXIT
// ==========================================

window.addEventListener("pagehide", () => {
  if (!intro.active) {
    saveManager.savePlayer(camera);
  }
});

// ==========================================
// RESET GAME
// ==========================================

window.resetGame = () => {
  saveManager.reset();
};

// ==========================================
// DEVELOPER COMMANDS
// ==========================================

if (import.meta.env.DEV) {
  window.testHorror = () => {
    if (horrorDirector.phase !== "waiting") {
      console.warn("Encounter is active or already completed.");

      return;
    }

    horrorDirector.timer = 60;
  };

  window.unlockOfficeDoor = () => {
    doors[0]?.unlock();
  };

  window.lockOfficeDoor = () => {
    doors[0]?.lock();
  };

  window.resetHorror = () => {
    if (
      horrorDirector.phase !== "waiting" &&
      horrorDirector.phase !== "completed"
    ) {
      horrorDirector.restoreEnvironment();
    }

    const completed = saveManager.get("completedEncounters") || [];

    saveManager.set(
      "completedEncounters",
      completed.filter((id) => id !== "officeBlackout"),
    );

    horrorDirector.setPhase("waiting");
  };
}
