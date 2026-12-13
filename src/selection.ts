import { footprint, rotate, type Brick, type Grid } from './model.ts'
import { snap, type Hit } from './picking.ts'

export function bounds(group: Brick[]) {
  let x = Infinity,
    z = Infinity,
    y = Infinity,
    endX = -Infinity,
    endZ = -Infinity
  for (const b of group) {
    const { w, d } = footprint(b)
    x = Math.min(x, b.x)
    z = Math.min(z, b.z)
    y = Math.min(y, b.y)
    endX = Math.max(endX, b.x + w)
    endZ = Math.max(endZ, b.z + d)
  }
  return { x, y, z, w: endX - x, d: endZ - z }
}

// Rotate around a shared pivot. Rounding the center offset toward zero
// keeps mixed even/odd footprints on studs and four turns lossless.
export function turnGroup(group: Brick[]) {
  const { x, z, w, d } = bounds(group),
    delta = Math.trunc((w - d) / 2)
  return group.map((b) => ({
    ...rotate(b),
    x: x + delta + b.z - z,
    z: z - delta + w - (b.x - x) - footprint(b).w,
  }))
}
export function placeGroup(group: Brick[], hit: Hit, grid: Grid) {
  if (group.length === 1) return [snap(group[0], hit, grid)]
  const { x, y, z, w, d } = bounds(group)
  const dx = Math.max(0, Math.min(grid.size - w, Math.round(hit.x - w / 2))) - x
  const dz = Math.max(0, Math.min(grid.depth - d, Math.round(hit.z - d / 2))) - z
  const dy = (hit.brick ? hit.brick.y + footprint(hit.brick).h : 0) - y
  return group.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy, z: b.z + dz }))
}
export function checkGroup(group: Brick[], grid: Grid) {
  // A rigid transform preserves the internal relationships of a selection.
  // Only the external support and collisions with the rest of the world change.
  let attached = false
  for (const b of group) {
    const reason = grid.check(b)
    if (!reason) attached = true
    else if (reason !== 'Needs a stud to connect') return reason
  }
  return attached ? null : 'Needs a stud to connect'
}
