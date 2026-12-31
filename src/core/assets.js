import * as THREE from "three";
import { assets } from "./assetManager.js";

export async function loadModel(
  world,
  {
    url,
    x = 0,
    y = 0,
    z = 0,
    rotation = 0,
    rotationX = 0,
    rotationZ = 0,
    scale = 1,
    solid = true,
    targetHeight = null,
    targetWidth = null,
    targetDepth = null,
  },
) {
  const gltf = await assets.loadModel(url);

  const model = gltf.scene;

  model.scale.setScalar(scale);
  model.rotateX(rotationX);
  model.rotateZ(rotationZ);
  model.updateMatrixWorld(true);

  // Calculate original dimensions
  const originalBounds = new THREE.Box3().setFromObject(model);
  const size = originalBounds.getSize(new THREE.Vector3());

  // Automatic scale normalization
  if (targetHeight !== null && size.y > 0) {
    model.scale.multiplyScalar(targetHeight / size.y);
  } else if (targetWidth !== null && size.x > 0) {
    model.scale.multiplyScalar(targetWidth / size.x);
  } else if (targetDepth !== null && size.z > 0) {
    model.scale.multiplyScalar(targetDepth / size.z);
  }

  // Enable shadows
  model.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  // Recalculate bounds after scaling
  model.updateMatrixWorld(true);

  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());

  // Normalize origin to bottom center
  model.position.x -= center.x;
  model.position.y -= bounds.min.y;
  model.position.z -= center.z;

  // Placement group
  const group = new THREE.Group();
  group.animations = gltf.animations;

  group.add(model);
  group.position.set(x, y, z);
  group.rotation.y = rotation;

  world.scene.add(group);
  group.updateMatrixWorld(true);

  // Automatic collision bounds
  if (solid) {
    world.addCollider(group);
  }

  return group;
}
