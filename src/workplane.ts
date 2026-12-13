import { footprint, type Brick, type Grid } from './model.ts'

// The rectangle is a drawing aid only. A preview may extend it, but the
// original cells stay in place until the edit commits.
export function guideFrame(grid: Grid, preview: Brick[] = []) {
  const margin = 3
  const span = (low: number, high: number) => {
    if (!Number.isFinite(low)) return [-10, 10]
    const size = Math.max(18, high - low + 2 * margin)
    const start = Math.floor((low + high - size) / 2)
    return [start, start + size]
  }
  let [left, right] = span(grid.left, grid.right)
  let [front, back] = span(grid.front, grid.back)
  for (const b of preview) {
    const { w, d } = footprint(b)
    left = Math.min(left, b.x - margin)
    right = Math.max(right, b.x + w + margin)
    front = Math.min(front, b.z - margin)
    back = Math.max(back, b.z + d + margin)
  }
  return { x: left, z: front, w: right - left, d: back - front, y: grid.level }
}
