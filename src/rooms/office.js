import * as THREE from "three";
import { Door } from "../objects/door.js";
import { assets } from "../core/assetManager.js";
import { DOCUMENTS } from "../data/documents.js";
import { OFFICE } from "../data/officeLayout.js";
import { builtinObject } from "../data/levelSchema.js";
import { OfficePower } from "../systems/officePower.js";
import { poseClosedSafe } from "../systems/safe.js";
import { scaleBoxUV } from "./surfaces.js";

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
  level,
) {
  const props = {};
  const legacyPropOrigins = {};
  const apparitionObstacles = [];
  const dimensions = level.rooms.office;
  const power = new OfficePower(world, audio, dimensions.height);
  const { width, depth, height, thickness, doorway } = dimensions;
  const { x: doorX, z: doorZ, width: doorWidth, height: doorHeight } = doorway;
  const remap = (value, oldSize, size, edge) => {
    if (size === oldSize) return value;
    if (Math.abs(value) >= edge) return value + Math.sign(value) * (size - oldSize) / 2;
    return value * size / oldSize;
  };
  const mapPoint = (x, y, z) => [remap(x, OFFICE.width, width, 5), y, remap(z, OFFICE.depth, depth, 2.6)];
  const register = (object, label, callback) => level.registerInteraction(interaction, object, label, callback);
  const registerHitbox = (object, label, callback) => level.registerInteraction(interaction, object, label, callback, true);
  const model = (id, options, loaded, wrap) => {
    const { exact, x = 0, y = 0, z = 0, ...placement } = options;
    if (id === "mug" || id === "chair") {
      const angle = placement.rotation ?? 0;
      legacyPropOrigins[id === "mug" ? "cup" : "chair"] = {
        position: [x, y + (id === "mug" ? placement.targetHeight / 2 : 0), z],
        quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), angle).toArray(),
      };
    }
    const [px, py, pz] = exact ? [x, y, z] : mapPoint(x, y, z);
    const key = `office.${id}`;
    return level.model(key, { url: builtinObject(key).asset, ...placement, x: px, y: py, z: pz }, loaded, wrap);
  };
  const surface = (id, ...args) => level.add(`office.${id}`, world.box(...args), { kind: "surface" });
  // These obstacles are relevant to a ceiling-height figure without
  // changing the collision geometry used by the player.
  const reserveApparitionSpace = (model) => {
    const bounds = new THREE.Box3();
    apparitionObstacles.push(bounds);
    level.watchBounds(model, bounds);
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
    const material = world.own(new THREE.MeshStandardMaterial({
      color,
      normalScale: new THREE.Vector2(normalStrength, normalStrength),
      roughness: 1,
      metalness: 0,
    }));
    for (const [property, filename] of [
      ["map", "color.jpg"],
      ["normalMap", "normal.jpg"],
      ["roughnessMap", "roughness.jpg"],
    ]) {
      level.track(assets
        .loadTexture(`assets/textures/${folder}/${filename}`)
        .then((texture) => {
          world.own(texture);
          if (property === "map") texture.colorSpace = THREE.SRGBColorSpace;
          texture.wrapS = THREE.RepeatWrapping;
          texture.wrapT = THREE.RepeatWrapping;
          texture.repeat.set(repeatX, repeatY);
          texture.anisotropy = 8;
          material[property] = texture;
          material.needsUpdate = true;
        })
        .catch(console.error));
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

  const floor = surface("floor",
    width,
    thickness,
    depth,
    0,
    -thickness / 2,
    0,
    "#ffffff",
  );

  world.release(floor.material);
  floor.material = floorMaterial;
  scaleBoxUV(floor.geometry, [width, thickness, depth], [OFFICE.width, 0.15, OFFICE.depth]);

  // ==========================================
  // CEILING
  // ==========================================

  const ceiling = surface("ceiling",
    width,
    thickness,
    depth,
    0,
    height + thickness / 2,
    0,
    "#ffffff",
  );

  world.release(ceiling.material);
  ceiling.material = ceilingMaterial;
  scaleBoxUV(ceiling.geometry, [width, thickness, depth], [OFFICE.width, 0.15, OFFICE.depth]);

  // ==========================================
  // WALL BUILDER
  // ==========================================

  function createWall(
    id,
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

    world.release(wall.material);
    wall.material = material;

    world.addCollider(wall);
    level.add(`office.${id}`, wall, { kind: "surface" });

    return wall;
  }

  // ==========================================
  // BACK WALL
  // ==========================================

  // Restore the complete wall behind the desk
  createWall("wall-back", width, 0, -depth / 2, 0, longWallMaterial);

  // ==========================================
  // FRONT WALL WITH ENTRANCE
  // ==========================================

  const leftEdge = doorX - doorWidth / 2;
  const rightEdge = doorX + doorWidth / 2;

  const leftWidth = leftEdge + width / 2;
  const rightWidth = width / 2 - rightEdge;

  // Left side of entrance
  createWall(
    "wall-entry-left",
    leftWidth,
    -width / 2 + leftWidth / 2,
    doorZ,
    Math.PI,
    longWallMaterial,
  );

  // Right side of entrance
  createWall(
    "wall-entry-right",
    rightWidth,
    rightEdge + rightWidth / 2,
    doorZ,
    Math.PI,
    longWallMaterial,
  );

  // Wall above entrance
  createWall(
    "wall-entry-top",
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

  const { width: windowWidth, height: windowHeight, z: windowZ, bottom: windowBottom } = dimensions.window;
  const windowX = -width / 2;
  const windowTop = windowBottom + windowHeight;

  const windowStart = windowZ - windowWidth / 2;
  const windowEnd = windowZ + windowWidth / 2;

  const backSectionLength = windowStart + depth / 2;
  const frontSectionLength = depth / 2 - windowEnd;

  // Wall between window and back corner
  createWall(
    "wall-window-back",
    backSectionLength,
    windowX,
    -depth / 2 + backSectionLength / 2,
    Math.PI / 2,
    shortWallMaterial,
  );

  // Wall between window and front corner
  createWall(
    "wall-window-front",
    frontSectionLength,
    windowX,
    windowEnd + frontSectionLength / 2,
    Math.PI / 2,
    shortWallMaterial,
  );

  // Wall below window
  createWall(
    "wall-window-below",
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
    "wall-window-above",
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
    world.own(new THREE.BoxGeometry(thickness, windowHeight, windowWidth)),
    world.own(new THREE.MeshBasicMaterial({
      visible: false,
    })),
  );

  windowCollider.position.set(
    windowX,
    windowBottom + windowHeight / 2,
    windowZ,
  );

  world.scene.add(windowCollider);
  world.addCollider(windowCollider);
  level.add("office.window-collision", windowCollider, { kind: "surface" });

  // ==========================================
  // RIGHT WALL
  // ==========================================

  createWall("wall-right", depth, width / 2, 0, -Math.PI / 2, shortWallMaterial);

  // ==========================================
  // WALL SKIRTING
  // ==========================================

  const skirtingHeight = 0.12;
  const skirtingDepth = 0.035;

  function addSkirting(id, w, d, x, z) {
    const skirting = surface(id,
      w,
      skirtingHeight,
      d,
      x,
      skirtingHeight / 2,
      z,
      "#ffffff",
      false,
    );

    world.release(skirting.material);
    skirting.material = world.own(floorMaterial.clone());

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
  const trimInset = thickness / 2 + 0.015;
  addSkirting("trim-back", width, skirtingDepth, 0, -depth / 2 + trimInset);

  // Left wall
  addSkirting("trim-left", skirtingDepth, depth, -width / 2 + trimInset, 0);

  // Right wall
  addSkirting("trim-right", skirtingDepth, depth, width / 2 - trimInset, 0);

  // Front wall - left of entrance
  addSkirting("trim-entry-left", leftWidth, skirtingDepth, -width / 2 + leftWidth / 2, doorZ - trimInset);

  // Front wall - right of entrance
  addSkirting("trim-entry-right", rightWidth, skirtingDepth, rightEdge + rightWidth / 2, doorZ - trimInset);

  // ==========================================
  // WORKSTATION
  // ==========================================

  // Office desk
  model("desk", {
    x: -3.5,
    y: 0,
    z: -2,
    rotation: Math.PI * 1.5,
    scale: 1,
    solid: true,
  }, (root) => { props.desk = root; });

  // Office chair
  model("chair", {
    x: -3.7,
    y: -0.2,
    z: -0.9,
    rotation: -Math.PI * 1.1,
    targetHeight: 1.1,
    solid: true,
  }, (root) => { props.chair = root; });

  // Desk lamp
  const deskLamp = model("lamp", {
    x: -4.1,
    y: deskSurfaceY,
    z: -2.2,
    rotation: Math.PI / 4,
    targetHeight: 0.45,
    solid: false,
  }, (root) => power.addFixture(root, "desk"));

  // CRT computer
  model("computer", {
    x: -3.4,
    y: deskSurfaceY,
    z: -2.25,
    rotation: Math.PI * 1.5,
    targetHeight: 0.42,
    solid: false,
  }, (root) => register(root, "Access terminal", () => terminal.open()));

  // Case files
  model("files", {
    x: -3.95,
    y: deskSurfaceY,
    z: -1.75,
    rotation: Math.PI / 8,
    targetWidth: 0.43,
    solid: false,
  }, (root) => register(root, "Review case file", () => inspection.open(DOCUMENTS.caseFile, "caseFileInspected")));

  // Scattered documents
  model("papers", {
    x: -3.45,
    y: deskSurfaceY,
    z: -1.65,
    rotation: -Math.PI / 12,
    targetWidth: 0.6,
    solid: false,
  }, (root) => register(root, "Examine transfer paperwork", () => records.openTransfer()));

  // Investigation notebook
  model("notebook", {
    x: -3.05,
    y: deskSurfaceY,
    z: -1.65,
    rotation: Math.PI / 6,
    targetWidth: 0.21,
    solid: false,
  }, (root) => register(root, "Read notebook", () => inspection.open(DOCUMENTS.personalNotebook, "notebookInspected")));

  // Telephone
  model("telephone", {
    x: -2.7,
    y: deskSurfaceY,
    z: -2.3,
    rotation: -Math.PI / 1.5,
    targetHeight: 0.16,
    solid: false,
  }, (root) => power.addFixture(root, "equipment"));

  // ==========================================
  // ARCHIVE SECTION
  // ==========================================

  // Bookshelf
  model("bookshelf", {
    x: -5.6,
    y: 0,
    z: 0.5,
    rotation: Math.PI * 1.5,
    targetHeight: 2.2,
    solid: true,
  });

  // Filing cabinets
  for (const z of [-1.8, -1.15]) {
    model(z === -1.8 ? "cabinet-rattle" : "cabinet-cassette", {
      x: 5.5,
      y: 0,
      z,
      rotation: -Math.PI / 2.5,
      targetHeight: 1.45,
      solid: true,
    }, (root) => {
      if (z === -1.8) props.cabinet = root;
      else {
        registerHitbox(root, "Inspect filing cabinet", () => storage.open());
        level.cassetteCabinet = root;
      }
    });
  }

  // Archive boxes
  model("boxes", {
    x: 4.3,
    y: 0,
    z: 2,
    targetHeight: 1.5,
    solid: true,
  });

  // ==========================================
  // WALL DECORATIONS
  // ==========================================

  // Investigation evidence board
  model("board", {
    x: 2.5,
    y: 1.1,
    z: -2.9,
    rotation: 0,
    rotationZ: Math.PI,
    targetWidth: 2.4,
    solid: false,
  }, (root) => register(root, "Examine evidence board", () => records.openBoard()));

  // Wall clock
  model("clock", {
    x: 0,
    y: 2.25,
    z: -2.9,
    rotation: 0,
    targetHeight: 0.38,
    solid: false,
  });

  // ==========================================
  // VISITOR WAITING AREA
  // ==========================================

  // Visitor sofa
  model("sofa", {
    x: 2.5,
    y: 0,
    z: 2.35,
    rotation: Math.PI,
    targetWidth: 2.1,
    solid: true,
  });

  // Coffee table
  model("coffee-table", {
    x: 2.5,
    y: 0,
    z: 1.15,
    rotation: Math.PI * 1.5,
    targetWidth: 1.1,
    targetHeight: 0.6,
    solid: true,
  });

  // Desk mug, near a clear edge and away from the three documents.
  model("mug", {
    x: -2.78,
    y: deskSurfaceY,
    z: -1.65,
    rotation: Math.PI / 3,
    targetHeight: 0.1,
    solid: false,
  }, (root) => { props.cup = root; });

  // ==========================================
  // ENVIRONMENTAL CLUTTER
  // ==========================================

  // Dustbin
  model("bin", {
    x: -2.35,
    y: 0,
    z: -2.3,
    rotation: Math.PI / 6,
    targetHeight: 0.4,
    solid: true,
  });

  // Coat rack
  model("coat-rack", {
    x: -5.35,
    y: 0,
    z: 2.25,
    rotation: Math.PI / 4,
    targetHeight: 1.8,
    solid: true,
  });

  // ==========================================
  // INTERACTIVE ENTRANCE DOOR
  // ==========================================

  model("door", {
    x: doorX,
    y: 0,
    z: doorZ,
    rotation: Math.PI,
    targetHeight: doorHeight,
    proportions: [
      doorWidth / OFFICE.doorway.width * (OFFICE.doorway.height / doorHeight),
      1,
      OFFICE.doorway.height / doorHeight,
    ],
    solid: false,
    exact: true,
  }, (root) => {
    props.door = new Door(world, root);
    register(root, "Try office door", interactDoor);
    return props.door;
  });

  // ==========================================
  // WINDOW
  // ==========================================

  model("window", {
    x: windowX,
    y: windowBottom,
    z: windowZ,

    // Align with left wall
    rotation: Math.PI / 2,

    // Convert horizontal model to vertical
    rotationX: Math.PI / 2,

    targetWidth: windowWidth,
    proportions: [
      1,
      windowHeight / OFFICE.window.height * (OFFICE.window.width / windowWidth),
      OFFICE.window.width / windowWidth,
    ],
    solid: false,
    exact: true,
  });

  // Light switch near entrance
  model("light-switch", {
    x: -0.7,
    y: 1.25,
    z: 2.9,
    rotation: Math.PI,
    targetHeight: 0.12,
    solid: false,
  }, (root) => register(root, "Light switch", () => {
    if (world.scene.userData.officePowerFailure) interaction.notify("The switch isn't responding.");
    else power.toggleCeiling();
  }));

  // Electrical sockets
  for (const x of [-3.5, 3.5]) {
    model(x < 0 ? "socket-left" : "socket-right", {
      x,
      y: 0.3,
      z: -2.9,
      rotation: 0,
      targetHeight: 0.15,
      solid: false,
    });
  }

  // Electrical fuse box near entrance
  model("fuse-box", {
    x: 0.3,
    y: 1.45,
    z: 2.9,
    rotation: Math.PI * 1.175,
    targetHeight: 0.45,
    solid: false,
  }, reserveApparitionSpace);

  // Wall ventilation grille
  model("vent", {
    x: 5.9,
    y: 2.4,
    z: 0,
    rotation: -Math.PI / 1.85,
    targetWidth: 0.4,
    solid: false,
  }, reserveApparitionSpace);

  // Fire extinguisher near entrance
  model("extinguisher", {
    x: -2.5,
    y: 0.65,
    z: 2.8,
    rotation: Math.PI,
    targetHeight: 0.55,
    solid: false,
  }, reserveApparitionSpace);

  // Combination safe
  model("safe", {
    x: 5.4,
    y: 0,
    z: 0.5,
    rotation: -Math.PI / 2,
    targetHeight: 0.85,
    solid: true,
  }, (root) => {
    // Keep the reference pose identical in authoring and during gameplay.
    poseClosedSafe(root);
    registerHitbox(root, "Inspect safe", () => safe.open());
    level.safeModel = root;
  });

  // Cracked wall mirror near clock
  model("mirror", {
    x: -1.2,
    y: 1.15,
    z: -2.9,
    rotation: 0,
    targetHeight: 0.95,
    solid: false,
  }, (root) => {
      power.addFixture(root, "equipment");
      const readNote = () =>
        inspection.open(DOCUMENTS.safeInstruction, "safeInstructionRead");
      const slip = world.box(
        0.145,
        0.102,
        0.008,
        ...mapPoint(-0.86, 1.29, -2.81),
        "#aaa08a",
      );
      slip.rotation.z = -0.13;
      root.attach(slip);
      register(slip, "Read tucked note", readNote);
      register(root, "Examine mirror", readNote);
  });

  // Surveillance camera
  // Ceiling-mounted surveillance camera
  model("camera", {
    x: 5.3,
    y: 2.8,
    z: -2.5,
    rotation: 0.5,
    targetHeight: 0.35,
    solid: false,
  }, reserveApparitionSpace);

  // Investigation tape recorder
  model("recorder", {
    x: 2.2,
    y: 0.6,
    z: 1.15,
    rotation: Math.PI / 6,
    targetWidth: 0.28,
    solid: false,
  }, (root) => {
    power.addFixture(root, "equipment");
    register(root, "Examine cassette recorder", () => cassette.open());
  });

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

  world.release(exterior.material);

  exterior.material = world.own(new THREE.MeshBasicMaterial({
    color: 0x080d14,
  }));

  exterior.castShadow = false;
  exterior.receiveShadow = false;
  level.add("office.exterior", exterior, { kind: "surface" });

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

  deskLight.position.set(...mapPoint(-4.1, deskSurfaceY + 0.36, -2.2));

  deskLight.target.position.set(...mapPoint(-3.5, deskSurfaceY, -1.95));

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

  bounceLight.position.set(...mapPoint(-3.6, deskSurfaceY + 0.08, -2));

  world.scene.add(bounceLight);
  level.track(deskLamp.then((root) => {
    root.attach(deskLight);
    root.attach(bounceLight);
    level.add("office.desk-beam", deskLight, { kind: "light" });
    level.add("office.desk-bounce", bounceLight, { kind: "light" });
  }));

  // ==========================================
  // DEVELOPMENT LIGHTING
  // ==========================================

  const debugBrightness = 0.15;

  // Ambient lighting
  const ambient = new THREE.AmbientLight(0xffffff, 0.8 * debugBrightness);

  power.addLight(ambient, "fill");
  world.scene.add(ambient);
  level.add("office.ambient", ambient, { kind: "light" });

  // Keep the original point lights and their resting positions, but let
  // each one follow its own suspended fixture.
  const tubeHeight = height - 0.35;
  for (const [suffix, x] of [["center", 0], ["left", -width / 3], ["right", width / 3]]) {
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
    model(`fixture-${suffix}`, {
      x,
      y: tubeHeight,
      z: 0,
      targetWidth: 1.2,
      solid: false,
      exact: true,
    }, null, (loaded) => {
      const root = new THREE.Group();
      root.position.copy(loaded.position);
      world.scene.add(root);
      root.attach(loaded);
      const suspension = power.addHangingFixture(loaded, source, (bounds) => level.horrorBounds(loaded, bounds));
      apparitionObstacles.push(suspension.bounds);
      level.watchVisibility(root, (visible) => suspension.sync(visible));
      level.add(`office.light-${suffix}`, source, { kind: "light" });
      return root;
    });
  }

  return {
    wallMaterial: longWallMaterial,
    floorMaterial,
    ceilingMaterial,
    props,
    power,
    dimensions,
    doorway,
    mapPoint,
    legacyPropOrigins,
    apparitionObstacles,
  };
}
