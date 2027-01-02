export const OFFICE = {
  width: 12,
  depth: 6,
  height: 3.2,
  doorway: { x: -1.5, z: 3, width: 1.1, height: 2.2 },
  window: { width: 1.6, height: 2.4, bottom: 0.5, backOffset: 1.2 },
};

export const DoorPhase = Object.freeze({
  LOCKED_NO_KEY: "LOCKED_NO_KEY",
  KEY_ACCEPTED_BUT_STUCK: "KEY_ACCEPTED_BUT_STUCK",
  RELEASE_PENDING: "RELEASE_PENDING",
  AUTO_OPENING: "AUTO_OPENING",
  OPEN: "OPEN",
  EXIT_COMMITTED: "EXIT_COMMITTED",
  SLAMMING_SHUT: "SLAMMING_SHUT",
  SEALED: "SEALED",
});

export const DOOR_TIMING = {
  release: [1.2, 1.8],
  opening: 2.65,
  afterCrossing: 2.5,
  slam: 0.28,
};

export function createDoorProgress(phase = DoorPhase.LOCKED_NO_KEY) {
  return { phase, elapsed: 0, releaseDelay: 0, opening: 0 };
}

export function isInsideOffice({ x, z }, office = OFFICE) {
  return Math.abs(x) <= office.width / 2 && Math.abs(z) <= office.depth / 2;
}

export function crossedOfficeDoorway(from, to, doorway = OFFICE.doorway) {
  if (from.z > doorway.z || to.z <= doorway.z) return false;
  const fraction = (doorway.z - from.z) / (to.z - from.z);
  const x = from.x + (to.x - from.x) * fraction;
  return Math.abs(x - doorway.x) < doorway.width / 2;
}
