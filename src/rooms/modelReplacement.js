import * as THREE from "three";
import { disposeModelInstance } from "../core/assets.js";
import { DOOR_MESHES } from "../objects/door.js";
import { SAFE_HINGE, safeDoorClip } from "../systems/safe.js";
import { DRAWER_MESHES, MOVING_DRAWER_PARTS } from "../systems/storageDrawer.js";

const axes = ["x", "y", "z"];
const identity = new THREE.Matrix4();

export function modelRig(id) {
  if (id === "office.door") return "door";
  if (id === "office.safe") return "safe";
  if (id === "office.cabinet-cassette" || id === "office.cabinet-rattle") return "drawer";
  return null;
}

// Keep each original mesh's bounding volume in the object's local coordinates.
// Reprojecting the component boxes avoids growing a rotated AABB on every edit.
export function captureModelBounds(object, space = object, filter = () => true) {
  space.updateWorldMatrix(true, true);
  const inverse = space.matrixWorld.clone().invert();
  const pieces = [];
  object.traverse((child) => {
    if (!child.isMesh || !filter(child)) return;
    const owner = "boundingBox" in child ? child : child.geometry;
    if (owner.boundingBox === null) owner.computeBoundingBox();
    if (owner.boundingBox?.isEmpty() === false) {
      pieces.push({ box: owner.boundingBox.clone(), matrix: inverse.clone().multiply(child.matrixWorld) });
    }
  });
  const matrix = new THREE.Matrix4();
  const box = new THREE.Box3();
  return (world = identity, bounds = new THREE.Box3()) => {
    bounds.makeEmpty();
    for (const piece of pieces) bounds.union(box.copy(piece.box).applyMatrix4(matrix.multiplyMatrices(world, piece.matrix)));
    return bounds;
  };
}

function validMesh(node) {
  return node && !captureModelBounds(node)().isEmpty();
}

export function replacementRigIssue(id, model) {
  const part = (name) => model.getObjectByName(name);
  switch (modelRig(id)) {
    case "door": {
      const { frame, panel } = Object.fromEntries(Object.entries(DOOR_MESHES).map(([role, name]) => [role, part(name)]));
      if (!validMesh(frame) || !validMesh(panel) || frame.getObjectById(panel.id) || panel.getObjectById(frame.id)) {
        return `The door needs separate panel (${DOOR_MESHES.panel}) and frame (${DOOR_MESHES.frame}) mesh branches.`;
      }
      let skinned = false;
      for (const branch of [panel, frame]) branch.traverse((child) => { skinned ||= !!child.isSkinnedMesh; });
      if (skinned) return "The door needs unskinned panel and frame meshes for the existing hinge.";
      break;
    }
    case "safe": {
      const hinge = part(SAFE_HINGE);
      const clip = safeDoorClip(model);
      let driven = false;
      model.traverse((child) => {
        if (child.isSkinnedMesh && child.skeleton.bones.includes(hinge)) driven = true;
      });
      if (!hinge || !clip?.tracks.some((track) => track.name === `${SAFE_HINGE}.quaternion` && track.times.length > 1) ||
          (!driven && !validMesh(hinge))) {
        return `The safe needs a visible door driven by ${SAFE_HINGE} and an animated hinge rotation track.`;
      }
      break;
    }
    case "drawer": {
      const required = id === "office.cabinet-cassette" ? Object.values(DRAWER_MESHES) : MOVING_DRAWER_PARTS.slice(0, 2);
      const missing = required.filter((name) => !validMesh(part(name)));
      if (missing.length) return `The filing drawer needs these mesh branches: ${missing.join(", ")}.`;
      const front = part(DRAWER_MESHES.front);
      const drawer = part(DRAWER_MESHES.drawer);
      if (front.getObjectById(drawer.id) || drawer.getObjectById(front.id)) {
        return "The drawer and its front must be separate branches so they move together once.";
      }
      if (id === "office.cabinet-cassette") {
        const center = (name) => new THREE.Box3().setFromObject(part(name)).getCenter(new THREE.Vector3());
        const offset = center(DRAWER_MESHES.front).sub(center(DRAWER_MESHES.body));
        if (Math.hypot(offset.x, offset.z) < 1e-7) return "The drawer front must be offset from the body to define its slide direction.";
      }
      break;
    }
  }
  return null;
}

function dimensions(box) {
  const size = box.getSize(new THREE.Vector3());
  if (box.isEmpty() || !size.toArray().every(Number.isFinite) || size.lengthSq() < 1e-16) {
    throw new Error("The replacement needs a mesh with measurable bounds.");
  }
  return size;
}

// Imported windows and other panels can be exported on any principal plane.
export function alignPanel(model, reference) {
  const size = dimensions(captureModelBounds(model)());
  const thinAxis = (value) => [...axes].sort((a, b) => value[a] - value[b]);
  const [thin, next] = thinAxis(size);
  if (size[thin] > size[next] * 0.6) return;
  const [axis] = thinAxis(dimensions(reference));
  if (thin === axis) return;
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  from[thin] = to[axis] = 1;
  model.children[0].quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(from, to));
}

export function fitReplacement(model, reference, fit) {
  const bounds = captureModelBounds(model)();
  const size = dimensions(bounds);
  const target = dimensions(reference);
  if (fit === "bounds") {
    const uniform = Math.max(...target.toArray()) / Math.max(...size.toArray());
    for (const axis of axes) model.scale[axis] = size[axis] > 1e-8 ? target[axis] / size[axis] || uniform : uniform;
  }
  const anchor = (box) => box.getCenter(new THREE.Vector3()).setY(box.min.y);
  model.position.copy(anchor(reference)).sub(anchor(bounds).multiply(model.scale));
  return model;
}

export function mountDoorReplacement(world, root, door, replacement) {
  const { model, settings } = replacement;
  const attach = (art, original, mount) => {
    const reference = captureModelBounds(original, mount)();
    fitReplacement(art, reference, "bounds");
    mount.add(art);
    original.visible = false;
    return art;
  };
  if (settings.rig === "visual") {
    return [attach(model, door.panel, door.hinge)];
  }
  const panel = new THREE.Group();
  const frame = new THREE.Group();
  panel.attach(model.getObjectByName(DOOR_MESHES.panel));
  frame.attach(model.getObjectByName(DOOR_MESHES.frame));
  const visuals = [attach(panel, door.panel, door.hinge), attach(frame, door.frame, root)];
  disposeModelInstance(world, model);
  return visuals;
}
