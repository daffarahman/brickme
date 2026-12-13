import { Box3, Vector3, type Ray } from 'three'
import { PLATE, type Brick, type Grid, footprint } from './model.ts'

export type Hit = { brick?: Brick; x: number; z: number; y: number; side: 'x' | 'z' | 'y' }

// Traverse cells in ray order. Picking is independent of both triangle count
// and the number of same-shape instances on the board.
export function pick(ray: Ray, grid: Grid): Hit | undefined {
  const pos = new Vector3(),
    box = new Box3(new Vector3(), new Vector3(grid.size, Math.max(1, grid.height) * PLATE, grid.depth))
  if (ray.direction.y >= 0) return
  if (box.containsPoint(ray.origin)) pos.copy(ray.origin)
  else if (!ray.intersectBox(box, pos)) return
  const dir = ray.direction.clone()
  dir.y /= PLATE
  pos.y /= PLATE
  pos.addScaledVector(dir, 1e-6)
  if (pos.y < 0) return
  const cell = pos.clone().floor(),
    step = new Vector3(Math.sign(dir.x), -1, Math.sign(dir.z))
  const delta = new Vector3(1 / Math.abs(dir.x), 1 / -dir.y, 1 / Math.abs(dir.z))
  const until = (p: number, v: number) =>
    Math.abs(v) < 1e-10 ? Infinity : ((v > 0 ? Math.floor(p) + 1 : Math.floor(p)) - p) / v
  const dist = new Vector3(until(pos.x, dir.x), until(pos.y, dir.y), until(pos.z, dir.z))
  let side: Hit['side'] = 'y',
    t = 0
  while (cell.x >= 0 && cell.z >= 0 && cell.x < grid.size && cell.z < grid.depth) {
    const brick = grid.get(cell.x, cell.z, cell.y)
    if (brick || cell.y < 0) {
      const point = pos.addScaledVector(dir, t)
      return { brick, x: point.x, z: point.z, y: point.y, side }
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
  let y = 0
  let x = Math.round(hit.x - w / 2),
    z = Math.round(hit.z - d / 2)
  if (a) {
    const size = footprint(a)
    y = a.y + size.h
    if (hit.side !== 'y' && y - hit.y > Math.min(1.35, size.h * 0.58)) {
      // Hitting a wall low down means placing beside it.
      if (hit.side === 'x') x = hit.x < a.x + 0.5 ? a.x - w : a.x + size.w
      if (hit.side === 'z') z = hit.z < a.z + 0.5 ? a.z - d : a.z + size.d
      y = 0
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
  x = Math.max(0, Math.min(grid.size - w, x))
  z = Math.max(0, Math.min(grid.depth - d, z))
  return { ...b, x, z, y }
}
