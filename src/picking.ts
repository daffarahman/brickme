import { Box3, Vector3, type Ray } from 'three'
import { PLATE, type Brick, type Grid, footprint } from './model.ts'

export type Hit = { brick?: Brick; x: number; z: number; y: number; side: 'x' | 'z' | 'y'; under?: boolean }

export function pick(ray: Ray, grid: Grid): Hit | undefined {
  // The guide plane never hides pieces on its far side.
  const hit = grid.columns.size && trace(ray, grid)
  if (hit) return hit
  if (Math.abs(ray.direction.y) < 1e-6) return
  const t = (grid.level * PLATE - ray.origin.y) / ray.direction.y
  if (t < 0) return
  const { x, z } = ray.at(t, new Vector3())
  return { x, z, y: grid.level, side: 'y' }
}

// Traverse cells in ray order. Picking is independent of both triangle count
// and the number of same-shape instances in the build.
function trace(ray: Ray, grid: Grid): Hit | undefined {
  const pos = new Vector3(),
    box = new Box3(
      new Vector3(grid.left, grid.bottom * PLATE, grid.front),
      new Vector3(grid.right, grid.height * PLATE, grid.back),
    )
  if (box.containsPoint(ray.origin)) pos.copy(ray.origin)
  else if (!ray.intersectBox(box, pos)) return
  const dir = ray.direction.clone()
  dir.y /= PLATE
  pos.y /= PLATE
  let side: Hit['side'] = 'y'
  if (pos.y > grid.bottom && pos.y < grid.height)
    side = Math.abs(pos.x - grid.left) < 1e-7 || Math.abs(pos.x - grid.right) < 1e-7 ? 'x' : 'z'
  pos.addScaledVector(dir, 1e-6)
  const cell = pos.clone().floor(),
    step = new Vector3(Math.sign(dir.x), Math.sign(dir.y), Math.sign(dir.z))
  const delta = new Vector3(1 / Math.abs(dir.x), 1 / Math.abs(dir.y), 1 / Math.abs(dir.z))
  const until = (p: number, v: number) =>
    Math.abs(v) < 1e-10 ? Infinity : ((v > 0 ? Math.floor(p) + 1 : Math.floor(p)) - p) / v
  const dist = new Vector3(until(pos.x, dir.x), until(pos.y, dir.y), until(pos.z, dir.z))
  let t = 0
  while (
    cell.x >= grid.left &&
    cell.z >= grid.front &&
    cell.x < grid.right &&
    cell.z < grid.back &&
    cell.y >= grid.bottom &&
    cell.y < grid.height
  ) {
    const brick = grid.get(cell.x, cell.z, cell.y)
    if (brick) {
      const point = pos.addScaledVector(dir, t)
      return { brick, x: point.x, z: point.z, y: point.y, side, under: dir.y > 0 }
    }
    side = dist.x < dist.z ? 'x' : 'z'
    if (dist.y <= dist[side]) side = 'y'
    t = dist[side]
    dist[side] += delta[side]
    cell[side] += step[side]
  }
}

export function snap(b: Brick, hit: Hit, grid: Grid): Brick {
  const { w, d } = footprint(b)
  const a = hit.brick
  let y = grid.level
  let x = Math.round(hit.x - w / 2),
    z = Math.round(hit.z - d / 2)
  if (a) {
    const size = footprint(a)
    y = hit.under ? a.y - footprint(b).h : a.y + size.h
    if (!hit.under && hit.side !== 'y' && y - hit.y > Math.min(1.35, size.h * 0.58)) {
      // Hitting a wall low down means placing beside it.
      if (hit.side === 'x') x = hit.x < a.x + 0.5 ? a.x - w : a.x + size.w
      if (hit.side === 'z') z = hit.z < a.z + 0.5 ? a.z - d : a.z + size.d
      y = grid.level
      for (let i = x; i < x + w; i++)
        for (let j = z; j < z + d; j++) {
          for (let k = Math.floor(hit.y); k >= y; k--) {
            if (grid.get(i, j, k)) {
              y = k + 1
              break
            }
          }
        }
      return { ...b, x, z, y }
    }
    x = Math.max(a.x - w + 1, Math.min(a.x + size.w - 1, x))
    z = Math.max(a.z - d + 1, Math.min(a.z + size.d - 1, z))
  }
  return { ...b, x, z, y }
}
