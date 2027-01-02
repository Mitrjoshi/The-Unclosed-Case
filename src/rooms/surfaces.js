export function scaleBoxUV(geometry, dimensions, reference) {
  const ratio = dimensions.map((value, axis) => value / reference[axis]);
  const { uv, normal } = geometry.attributes;
  for (let index = 0; index < uv.count; index++) {
    if (normal.getX(index)) uv.setXY(index, uv.getX(index) * ratio[2], uv.getY(index) * ratio[1]);
    else if (normal.getY(index)) uv.setXY(index, uv.getX(index) * ratio[0], uv.getY(index) * ratio[2]);
    else uv.setXY(index, uv.getX(index) * ratio[0], uv.getY(index) * ratio[1]);
  }
}

export function roomSurface(level, id, size, position, material, reference = size) {
  const { world } = level;
  const mesh = world.box(...size, ...position, "#fff", true);
  scaleBoxUV(mesh.geometry, size, reference);
  world.release(mesh.material);
  mesh.material = material;
  return level.add(id, mesh, { kind: "surface" });
}
