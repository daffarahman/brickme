import { cell, footprint, rotate, type Brick, type Grid, type Project, type Assembly } from './model.ts'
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

export function members(bricks: Brick[], brick: Brick) {
  return brick.group === undefined ? [brick] : bricks.filter((b) => b.group === brick.group)
}

// Walk real stud connections in both directions, including pieces hidden
// inside a stack. A saved group always enters the selection as a whole.
export function connected(bricks: Brick[], grid: Grid, start: Brick) {
  const groups = new Map<number, Brick[]>()
  for (const b of bricks)
    if (b.group !== undefined) {
      if (!groups.has(b.group)) groups.set(b.group, [])
      groups.get(b.group)!.push(b)
    }
  const found = new Set([start])
  for (const b of found) {
    if (b.group !== undefined) {
      for (const other of groups.get(b.group) ?? []) found.add(other)
      groups.delete(b.group)
    }
    const { w, d, h } = footprint(b)
    for (let x = b.x; x < b.x + w; x++)
      for (let z = b.z; z < b.z + d; z++) {
        const face = cell(b, x, z)
        if (face === '.') continue
        const below = grid.get(x, z, b.y - 1),
          above = grid.get(x, z, b.y + h)
        if (below && cell(below, x, z) === '#') found.add(below)
        if (above && face === '#') found.add(above)
      }
  }
  return [...found]
}

export function isGroup(list: Brick[]) {
  return list.length > 1 && list[0].group !== undefined && list.every((b) => b.group === list[0].group)
}

// Group numbers are local to the workspace. Copies and recalled sections
// must never select or move the original bricks with them.
function groupIds(bricks: Brick[]) {
  const taken = new Set(bricks.map((b) => b.group))
  let id = 1
  return () => {
    while (taken.has(id)) id++
    return id++
  }
}
export function regroup(bricks: Brick[], list: Brick[], join: boolean): Brick[] {
  const id = groupIds(bricks)()
  return list.map(({ group, ...b }) => (join && list.length > 1 ? { ...b, group: id } : b))
}
export function copyBricks(bricks: Brick[], list: Brick[], nextId: number) {
  const allocate = groupIds(bricks)
  const groups = new Map<number, number>()
  return list.map((b, i) => {
    const copy = { ...b, id: nextId + i }
    if (b.group !== undefined) {
      if (!groups.has(b.group)) groups.set(b.group, allocate())
      copy.group = groups.get(b.group)!
    }
    return copy
  })
}
export function setAside(project: Project, list: Brick[], name: string): Project {
  const ids = new Set(list.map((b) => b.id))
  const shelf = [...(project.shelf ?? []), { name, bricks: regroup([], list, true) }]
  return { ...project, bricks: project.bricks.filter((b) => !ids.has(b.id)), shelf }
}
export function placeCopy(project: Project, bricks: Brick[], source?: Assembly): Project {
  const result = { ...project, bricks: [...project.bricks, ...bricks] }
  if (source) {
    result.shelf = project.shelf!.filter((item) => item !== source)
    if (!result.shelf.length) delete result.shelf
  }
  return result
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
export function placeGroup(group: Brick[], hit: Hit, grid: Grid, grab?: { x: number; z: number }) {
  if (group.length === 1) return [snap(group[0], hit, grid)]
  const { x, y, z, w, d } = bounds(group)
  const dx = Math.round(hit.x - (grab?.x ?? w / 2)) - x
  const dz = Math.round(hit.z - (grab?.z ?? d / 2)) - z
  let dy = grid.level - y
  if (hit.brick) {
    // Only the face over the target determines the snap height. A wheel or
    // chimney outside that footprint can extend past the connection.
    const a = hit.brick,
      size = footprint(a)
    let face = hit.under ? -Infinity : Infinity
    for (const b of group) {
      const { w, d, h } = footprint(b)
      for (let i = Math.max(a.x, b.x + dx); i < Math.min(a.x + size.w, b.x + dx + w); i++)
        for (let j = Math.max(a.z, b.z + dz); j < Math.min(a.z + size.d, b.z + dz + d); j++) {
          if (cell(b, i - dx, j - dz) === '.' || cell(a, i, j) === '.') continue
          face = hit.under ? Math.max(face, b.y + h) : Math.min(face, b.y)
        }
    }
    if (!Number.isFinite(face))
      face = hit.under ? group.reduce((top, b) => Math.max(top, b.y + footprint(b).h), -Infinity) : y
    dy = (hit.under ? a.y : a.y + size.h) - face
  }
  return group.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy, z: b.z + dz }))
}
export function checkGroup(group: Brick[], grid: Grid, loose = bounds(group).y === grid.level) {
  // A rigid transform preserves the internal relationships of a selection.
  // Only the external support and collisions with the rest of the world change.
  let attached = loose
  for (const b of group) {
    const reason = grid.check(b, false)
    if (!reason) attached = true
    else if (reason !== 'Needs a stud to connect') return reason
  }
  return attached ? null : 'Needs a stud to connect'
}
