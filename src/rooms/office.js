import * as THREE from "three";
import { loadModel } from "../core/assets.js";
import { Door } from "../objects/door.js";
import { assets } from "../core/assetManager.js";
import { DOCUMENTS } from "../data/documents.js";
import { OFFICE } from "../data/officeLayout.js";
import { OfficePower } from "../systems/officePower.js";

const deskSurfaceY = 0.9;

export function buildOffice(
  world,
  {
    interaction,
    audio,
    inspection,
    records,
    storage,
    terminal,
    cassette,
    safe,
    interactDoor,
  },
) {
  const props = {};
  const apparitionObstacles = [];
  const power = new OfficePower(world, audio);
  const { width, depth, height, doorway } = OFFICE;
  const { x: doorX, z: doorZ, width: doorWidth, height: doorHeight } = doorway;
  const thickness = 0.15;
  // These obstacles are relevant to a ceiling-height figure without
  // changing the collision geometry used by the player.
  const reserveApparitionSpace = (model) => {
    apparitionObstacles.push(new THREE.Box3().setFromObject(model));
  };

  // ==========================================
  // MATERIALS
  // ==========================================

  function createMaterial(
    folder,
    repeatX,
    repeatY,
    color = "#ffffff",
    normalStrength = 1,
  ) {
    const material = new THREE.MeshStandardMaterial({
      color,
      normalScale: new THREE.Vector2(normalStrength, normalStrength),
      roughness: 1,
      metalness: 0,
    });
    for (const [property, filename] of [
      ["map", "color.jpg"],
      ["normalMap", "normal.jpg"],
      ["roughnessMap", "roughness.jpg"],
    ]) {
      assets
        .loadTexture(`assets/textures/${folder}/${filename}`)
        .then((texture) => {
          if (property === "map") texture.colorSpace = THREE.SRGBColorSpace;
          texture.wrapS = THREE.RepeatWrapping;
          texture.wrapT = THREE.RepeatWrapping;
          texture.repeat.set(repeatX, repeatY);
          texture.anisotropy = 8;
          material[property] = texture;
          material.needsUpdate = true;
        })
        .catch(console.error);
    }
    return material;
  }

  const floorMaterial = createMaterial("floor", 6, 3, "#ffffff", 1);

  const longWallMaterial = createMaterial("wall", 1, 1, "#a5a89a", 1.2);

  const shortWallMaterial = createMaterial("wall", 1, 1, "#a5a89a", 1.2);
  const ceilingMaterial = createMaterial("ceiling", 6, 3, "#99958a", 1);

  // ==========================================
  // FLOOR
  // ==========================================

  const floor = world.box(
    width,
    thickness,
    depth,
    0,
    -thickness / 2,
    0,
    "#ffffff",
  );

  floor.material.dispose();
  floor.material = floorMaterial;

  // ==========================================
  // CEILING
  // ==========================================

  const ceiling = world.box(
    width,
    thickness,
    depth,
    0,
    height + thickness / 2,
    0,
    "#ffffff",
  );

  ceiling.material.dispose();
  ceiling.material = ceilingMaterial;

  // ==========================================
  // WALL BUILDER
  // ==========================================

  function createWall(
    length,
    x,
    z,
    rotation,
    material,
    wallHeight = height,
    bottomY = 0,
  ) {
    const overlap = 0.025;

    const wall = world.box(
      length,
      wallHeight + overlap,
      thickness,
      x,
      bottomY + wallHeight / 2,
      z,
      "#ffffff",
      false,
    );

    wall.rotation.y = rotation;

    // Consistent texture mapping across wall sections
    const uv = wall.geometry.attributes.uv;
    const positions = wall.geometry.attributes.position;

    const textureWidth = 2;
    const textureHeight = 2;

    const horizontalCenter = x * Math.cos(rotation) - z * Math.sin(rotation);

    for (let i = 0; i < uv.count; i++) {
      const localX = positions.getX(i);
      const localY = positions.getY(i);

      const u = (horizontalCenter + localX) / textureWidth;

      const v = (bottomY + wallHeight / 2 + localY) / textureHeight;

      uv.setXY(i, u, v);
    }

    uv.needsUpdate = true;

    wall.material.dispose();
    wall.material = material;

    world.addCollider(wall);

    return wall;
  }

  // ==========================================
  // BACK WALL
  // ==========================================

  // Restore the complete wall behind the desk
  createWall(width, 0, -depth / 2, 0, longWallMaterial);

  // ==========================================
  // FRONT WALL WITH ENTRANCE
  // ==========================================

  const leftEdge = doorX - doorWidth / 2;
  const rightEdge = doorX + doorWidth / 2;

  const leftWidth = leftEdge + width / 2;
  const rightWidth = width / 2 - rightEdge;

  // Left side of entrance
  createWall(
    leftWidth,
    -width / 2 + leftWidth / 2,
    doorZ,
    Math.PI,
    longWallMaterial,
  );

  // Right side of entrance
  createWall(
    rightWidth,
    rightEdge + rightWidth / 2,
    doorZ,
    Math.PI,
    longWallMaterial,
  );

  // Wall above entrance
  createWall(
    doorWidth,
    doorX,
    doorZ,
    Math.PI,
    longWallMaterial,
    height - doorHeight,
    doorHeight,
  );

  // ==========================================
  // LEFT WALL WITH WINDOW
  // ==========================================

  const windowWidth = 1.6;
  const windowHeight = 2.4;

  const windowX = -width / 2;
  const windowZ = -1.8;

  const windowBottom = 0.5;
  const windowTop = windowBottom + windowHeight;

  const windowStart = windowZ - windowWidth / 2;
  const windowEnd = windowZ + windowWidth / 2;

  const backSectionLength = windowStart + depth / 2;
  const frontSectionLength = depth / 2 - windowEnd;

  // Wall between window and back corner
  createWall(
    backSectionLength,
    windowX,
    -depth / 2 + backSectionLength / 2,
    Math.PI / 2,
    shortWallMaterial,
  );

  // Wall between window and front corner
  createWall(
    frontSectionLength,
    windowX,
    windowEnd + frontSectionLength / 2,
    Math.PI / 2,
    shortWallMaterial,
  );

  // Wall below window
  createWall(
    windowWidth,
    windowX,
    windowZ,
    Math.PI / 2,
    shortWallMaterial,
    windowBottom,
    0,
  );

  // Wall above window
  createWall(
    windowWidth,
    windowX,
    windowZ,
    Math.PI / 2,
    shortWallMaterial,
    height - windowTop,
    windowTop,
  );

  // Invisible window collision barrier
  const windowCollider = new THREE.Mesh(
    new THREE.BoxGeometry(thickness, windowHeight, windowWidth),
    new THREE.MeshBasicMaterial({
      visible: false,
    }),
  );

  windowCollider.position.set(
    windowX,
    windowBottom + windowHeight / 2,
    windowZ,
  );

  world.scene.add(windowCollider);
  world.addCollider(windowCollider);

  // ==========================================
  // RIGHT WALL
  // ==========================================

  createWall(depth, width / 2, 0, -Math.PI / 2, shortWallMaterial);

  // ==========================================
  // WALL SKIRTING
  // ==========================================

  const skirtingHeight = 0.12;
  const skirtingDepth = 0.035;

  function addSkirting(w, d, x, z) {
    const skirting = world.box(
      w,
      skirtingHeight,
      d,
      x,
      skirtingHeight / 2,
      z,
      "#ffffff",
      false,
    );

    skirting.material.dispose();
    skirting.material = floorMaterial.clone();

    // Maintain consistent texture proportions
    const uv = skirting.geometry.attributes.uv;
    const positions = skirting.geometry.attributes.position;

    const alongX = w > d;

    for (let i = 0; i < uv.count; i++) {
      const horizontal = alongX ? positions.getX(i) : positions.getZ(i);

      const vertical = positions.getY(i);

      uv.setXY(i, horizontal / 12, vertical / 6);
    }

    uv.needsUpdate = true;

    skirting.castShadow = true;
    skirting.receiveShadow = true;

    return skirting;
  }

  // Back wall
  addSkirting(width, skirtingDepth, 0, -2.91);

  // Left wall
  addSkirting(skirtingDepth, depth, -5.91, 0);

  // Right wall
  addSkirting(skirtingDepth, depth, 5.91, 0);

  // Front wall - left of entrance
  addSkirting(leftWidth, skirtingDepth, -width / 2 + leftWidth / 2, 2.91);

  // Front wall - right of entrance
  addSkirting(rightWidth, skirtingDepth, rightEdge + rightWidth / 2, 2.91);

  // ==========================================
  // WORKSTATION
  // ==========================================

  // Office desk
  loadModel(world, {
    url: "assets/models/desk/desk.glb",
    x: -3.5,
    y: 0,
    z: -2,
    rotation: Math.PI * 1.5,
    scale: 1,
    solid: true,
  })
    .then((model) => {
      props.desk = model;
    })
    .catch(console.error);

  // Office chair
  loadModel(world, {
    url: "assets/models/chair/chair.glb",
    x: -3.7,
    y: -0.2,
    z: -0.9,
    rotation: -Math.PI * 1.1,
    targetHeight: 1.1,
    solid: true,
  })
    .then((model) => {
      props.chair = model;
    })
    .catch(console.error);

  // Desk lamp
  loadModel(world, {
    url: "assets/models/lamp/lamp.glb",
    x: -4.1,
    y: deskSurfaceY,
    z: -2.2,
    rotation: Math.PI / 4,
    targetHeight: 0.45,
    solid: false,
  })
    .then((model) => power.addFixture(model, "desk"))
    .catch(console.error);

  // CRT computer
  loadModel(world, {
    url: "assets/models/computer/computer.glb",
    x: -3.4,
    y: deskSurfaceY,
    z: -2.25,
    rotation: Math.PI * 1.5,
    targetHeight: 0.42,
    solid: false,
  })
    .then((model) => {
      interaction.register(model, "Access terminal", () => {
        terminal.open();
      });
    })
    .catch(console.error);

  // Case files
  loadModel(world, {
    url: "assets/models/files/files.glb",
    x: -3.95,
    y: deskSurfaceY,
    z: -1.75,
    rotation: Math.PI / 8,
    targetWidth: 0.43,
    solid: false,
  })
    .then((model) => {
      interaction.register(model, "Review case file", () =>
        inspection.open(DOCUMENTS.caseFile, "caseFileInspected"),
      );
    })
    .catch(console.error);

  // Scattered documents
  loadModel(world, {
    url: "assets/models/papers/papers.glb",
    x: -3.45,
    y: deskSurfaceY,
    z: -1.65,
    rotation: -Math.PI / 12,
    targetWidth: 0.6,
    solid: false,
  })
    .then((model) => {
      interaction.register(model, "Examine transfer paperwork", () =>
        records.openTransfer(),
      );
    })
    .catch(console.error);

  // Investigation notebook
  loadModel(world, {
    url: "assets/models/notebook/notebook.glb",
    x: -3.05,
    y: deskSurfaceY,
    z: -1.65,
    rotation: Math.PI / 6,
    targetWidth: 0.21,
    solid: false,
  })
    .then((model) => {
      interaction.register(model, "Read notebook", () =>
        inspection.open(DOCUMENTS.personalNotebook, "notebookInspected"),
      );
    })
    .catch(console.error);

  // Telephone
  loadModel(world, {
    url: "assets/models/telephone/telephone.glb",
    x: -2.7,
    y: deskSurfaceY,
    z: -2.3,
    rotation: -Math.PI / 1.5,
    targetHeight: 0.16,
    solid: false,
  })
    .then((model) => power.addFixture(model, "equipment"))
    .catch(console.error);

  // ==========================================
  // ARCHIVE SECTION
  // ==========================================

  // Bookshelf
  loadModel(world, {
    url: "assets/models/bookshelf/bookshelf.glb",
    x: -5.6,
    y: 0,
    z: 0.5,
    rotation: Math.PI * 1.5,
    targetHeight: 2.2,
    solid: true,
  }).catch(console.error);

  // Filing cabinets
  for (const z of [-1.8, -1.15]) {
    loadModel(world, {
      url: "assets/models/cabinet/cabinet.glb",
      x: 5.5,
      y: 0,
      z,
      rotation: -Math.PI / 2.5,
      targetHeight: 1.45,
      solid: true,
    })
      .then((model) => {
        if (z === -1.8) props.cabinet = model;
        else {
          storage.registerModel(model);
          interaction.registerHitbox(
            world.colliderByObject.get(model),
            "Inspect filing cabinet",
            () => storage.open(),
          );
        }
      })
      .catch(console.error);
  }

  // Archive boxes
  loadModel(world, {
    url: "assets/models/boxes/boxes.glb",
    x: 4.3,
    y: 0,
    z: 2,
    targetHeight: 1.5,
    solid: true,
  }).catch(console.error);

  // ==========================================
  // WALL DECORATIONS
  // ==========================================

  // Investigation evidence board
  loadModel(world, {
    url: "assets/models/evidence-board/evidence-board.glb",
    x: 2.5,
    y: 1.1,
    z: -2.9,
    rotation: 0,
    rotationZ: Math.PI,
    targetWidth: 2.4,
    solid: false,
  })
    .then((model) => {
      interaction.register(model, "Examine evidence board", () =>
        records.openBoard(),
      );
    })
    .catch(console.error);

  // Wall clock
  loadModel(world, {
    url: "assets/models/clock/clock.glb",
    x: 0,
    y: 2.25,
    z: -2.9,
    rotation: 0,
    targetHeight: 0.38,
    solid: false,
  }).catch(console.error);

  // ==========================================
  // VISITOR WAITING AREA
  // ==========================================

  // Visitor sofa
  loadModel(world, {
    url: "assets/models/sofa/sofa.glb",
    x: 2.5,
    y: 0,
    z: 2.35,
    rotation: Math.PI,
    targetWidth: 2.1,
    solid: true,
  }).catch(console.error);

  // Coffee table
  loadModel(world, {
    url: "assets/models/coffee-table/coffee-table.glb",
    x: 2.5,
    y: 0,
    z: 1.15,
    rotation: Math.PI * 1.5,
    targetWidth: 1.1,
    targetHeight: 0.6,
    solid: true,
  }).catch(console.error);

  // Desk mug, near a clear edge and away from the three documents.
  loadModel(world, {
    url: "assets/models/mug/mug.glb",
    x: -2.78,
    y: deskSurfaceY,
    z: -1.65,
    rotation: Math.PI / 3,
    targetHeight: 0.1,
    solid: false,
  })
    .then((model) => {
      props.cup = model;
    })
    .catch(console.error);

  // ==========================================
  // ENVIRONMENTAL CLUTTER
  // ==========================================

  // Dustbin
  loadModel(world, {
    url: "assets/models/dust-bin/dust-bin.glb",
    x: -2.35,
    y: 0,
    z: -2.3,
    rotation: Math.PI / 6,
    targetHeight: 0.4,
    solid: true,
  }).catch(console.error);

  // Coat rack
  loadModel(world, {
    url: "assets/models/coat-rack/coat-rack.glb",
    x: -5.35,
    y: 0,
    z: 2.25,
    rotation: Math.PI / 4,
    targetHeight: 1.8,
    solid: true,
  }).catch(console.error);

  // ==========================================
  // INTERACTIVE ENTRANCE DOOR
  // ==========================================

  loadModel(world, {
    url: "assets/models/door/door.glb",
    x: doorX,
    y: 0,
    z: doorZ,
    rotation: Math.PI,
    targetHeight: doorHeight,
    solid: false,
  })
    .then((model) => {
      props.door = new Door(world, model);
      interaction.register(model, "Try office door", interactDoor);
    })

    .catch((error) => {
      console.error("Door setup failed:", error);
    });

  // ==========================================
  // WINDOW
  // ==========================================

  loadModel(world, {
    url: "assets/models/window/window.glb",
    x: windowX,
    y: windowBottom,
    z: windowZ,

    // Align with left wall
    rotation: Math.PI / 2,

    // Convert horizontal model to vertical
    rotationX: Math.PI / 2,

    targetWidth: windowWidth,
    solid: false,
  })
    .then((windowModel) => {
      const bounds = new THREE.Box3().setFromObject(windowModel);

      const size = bounds.getSize(new THREE.Vector3());

      console.log("Window dimensions:", size.toArray());
    })
    .catch(console.error);

  // Light switch near entrance
  loadModel(world, {
    url: "assets/models/light-switch/light-switch.glb",
    x: -0.7,
    y: 1.25,
    z: 2.9,
    rotation: Math.PI,
    targetHeight: 0.12,
    solid: false,
  })
    .then((model) => {
      interaction.register(model, "Light switch", () => {
        if (world.scene.userData.officePowerFailure) {
          interaction.notify("The switch isn't responding.");
          return;
        }

        power.toggleCeiling();
      });
    })
    .catch(console.error);

  // Electrical sockets
  for (const x of [-3.5, 3.5]) {
    loadModel(world, {
      url: "assets/models/socket/socket.glb",
      x,
      y: 0.3,
      z: -2.9,
      rotation: 0,
      targetHeight: 0.15,
      solid: false,
    }).catch(console.error);
  }

  // Electrical fuse box near entrance
  loadModel(world, {
    url: "assets/models/fuse-box/fuse-box.glb",
    x: 0.3,
    y: 1.45,
    z: 2.9,
    rotation: Math.PI * 1.175,
    targetHeight: 0.45,
    solid: false,
  }).then(reserveApparitionSpace).catch(console.error);

  // Wall ventilation grille
  loadModel(world, {
    url: "assets/models/vent/vent.glb",
    x: 5.9,
    y: 2.4,
    z: 0,
    rotation: -Math.PI / 1.85,
    targetWidth: 0.4,
    solid: false,
  }).then(reserveApparitionSpace).catch(console.error);

  // Fire extinguisher near entrance
  loadModel(world, {
    url: "assets/models/fire-extinguisher/fire-extinguisher.glb",
    x: -2.5,
    y: 0.65,
    z: 2.8,
    rotation: Math.PI,
    targetHeight: 0.55,
    solid: false,
  }).then(reserveApparitionSpace).catch(console.error);

  // Combination safe
  loadModel(world, {
    url: "assets/models/safe/safe.glb",
    x: 5.4,
    y: 0,
    z: 0.5,
    rotation: -Math.PI / 2,
    targetHeight: 0.85,
    solid: true,
  })
    .then((model) => {
      safe.registerModel(model);
      interaction.registerHitbox(
        world.colliderByObject.get(model),
        "Inspect safe",
        () => safe.open(),
      );
    })
    .catch(console.error);

  // Cracked wall mirror near clock
  loadModel(world, {
    url: "assets/models/mirror/mirror.glb",
    x: -1.2,
    y: 1.15,
    z: -2.9,
    rotation: 0,
    targetHeight: 0.95,
    solid: false,
  })
    .then((model) => {
      power.addFixture(model, "equipment");
      const readNote = () =>
        inspection.open(DOCUMENTS.safeInstruction, "safeInstructionRead");
      const slip = world.box(
        0.145,
        0.102,
        0.008,
        -0.86,
        1.29,
        -2.81,
        "#aaa08a",
      );
      slip.rotation.z = -0.13;
      slip.updateMatrixWorld(true);
      interaction.register(slip, "Read tucked note", readNote);
      interaction.register(model, "Examine mirror", readNote);
    })
    .catch(console.error);

  // Surveillance camera
  // Ceiling-mounted surveillance camera
  loadModel(world, {
    url: "assets/models/cctv/cctv.glb",
    x: 5.3,
    y: 2.8,
    z: -2.5,
    rotation: 0.5,
    targetHeight: 0.35,
    solid: false,
  }).then(reserveApparitionSpace).catch(console.error);

  // Investigation tape recorder
  loadModel(world, {
    url: "assets/models/tape-recorder/tape-recorder.glb",
    x: 2.2,
    y: 0.6,
    z: 1.15,
    rotation: Math.PI / 6,
    targetWidth: 0.28,
    solid: false,
  })
    .then((model) => {
      power.addFixture(model, "equipment");
      interaction.register(model, "Examine cassette recorder", () =>
        cassette.open(),
      );
    })
    .catch(console.error);

  // Temporary dark exterior
  const exterior = world.box(
    0.05,
    windowHeight + 0.2,
    windowWidth + 0.2,
    windowX - 0.35,
    windowBottom + windowHeight / 2,
    windowZ,
    "#080d14",
    false,
  );

  exterior.material.dispose();

  exterior.material = new THREE.MeshBasicMaterial({
    color: 0x080d14,
  });

  exterior.castShadow = false;
  exterior.receiveShadow = false;

  // ==========================================
  // DESK LIGHTING
  // ==========================================

  const deskLight = new THREE.SpotLight(
    0xffd2a0,
    6,
    3.5,
    Math.PI / 3.2,
    0.85,
    2,
  );
  power.addLight(deskLight, "desk");

  deskLight.position.set(-4.1, deskSurfaceY + 0.36, -2.2);

  deskLight.target.position.set(-3.5, deskSurfaceY, -1.95);

  deskLight.castShadow = true;
  deskLight.shadow.mapSize.set(2048, 2048);
  deskLight.shadow.camera.near = 0.05;
  deskLight.shadow.camera.far = 3.5;
  deskLight.shadow.bias = -0.0001;
  deskLight.shadow.normalBias = 0.015;
  deskLight.shadow.radius = 4;

  world.scene.add(deskLight);
  world.scene.add(deskLight.target);

  // Simulated bounced lighting
  const bounceLight = new THREE.PointLight(0xffc49a, 0.15, 1.5, 2);
  power.addLight(bounceLight, "desk");

  bounceLight.position.set(-3.6, deskSurfaceY + 0.08, -2);

  world.scene.add(bounceLight);

  // ==========================================
  // DEVELOPMENT LIGHTING
  // ==========================================

  const debugBrightness = 0.15;

  // Ambient lighting
  const ambient = new THREE.AmbientLight(0xffffff, 0.8 * debugBrightness);

  power.addLight(ambient, "fill");
  world.scene.add(ambient);

  // Keep the original point lights and their resting positions, but let
  // each one follow its own suspended fixture.
  const tubeHeight = height - 0.35;
  for (const x of [0, -4, 4]) {
    const main = x === 0;
    const source = new THREE.PointLight(
      main ? 0xfff5e8 : 0xffffff,
      (main ? 65 : 25) * debugBrightness,
      main ? 20 : 10,
      2,
    );
    source.position.set(x, tubeHeight - (main ? 0.10 : 0.15), 0);
    source.castShadow = false;
    power.addLight(source, "ceiling");
    world.scene.add(source);
    loadModel(world, {
      url: "assets/models/ceiling-light/ceiling-light.glb",
      x,
      y: tubeHeight,
      z: 0,
      targetWidth: 1.2,
      solid: false,
    }).then((model) => {
      apparitionObstacles.push(power.addHangingFixture(model, source));
    }).catch(console.error);
  }

  return {
    wallMaterial: longWallMaterial,
    floorMaterial,
    ceilingMaterial,
    props,
    power,
    apparitionObstacles,
  };
}
