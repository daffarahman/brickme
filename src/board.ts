import { type BoardRect, MIN_SIZE, MAX_SIZE } from './model.ts'

export const edges = {
  n: 'North',
  ne: 'Northeast',
  e: 'East',
  se: 'Southeast',
  s: 'South',
  sw: 'Southwest',
  w: 'West',
  nw: 'Northwest',
}
export type Edge = keyof typeof edges
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.round(value)))

// In landscape on a phone, keep the controls either side of the work area.
export function resizeViewport(width: number, height: number) {
  const landscape = height < 470 && width >= 580
  const insetX = landscape ? 138 : 38
  const insetZ = landscape ? 28 : height < 470 ? 74 : 104
  return {
    landscape,
    insetX,
    insetZ,
    availableWidth: Math.max(48, width - 2 * insetX),
    availableHeight: Math.max(48, height - 2 * insetZ),
  }
}

// All distances are expressed in studs in the ORIGINAL board's coordinate
// system. Shrinking and expanding repeatedly never changes a brick in preview.
export function dragEdge(
  start: BoardRect,
  edge: Edge,
  dx: number,
  dz: number,
  occupied?: BoardRect,
): BoardRect {
  let { x, z } = start
  let right = x + start.w,
    bottom = z + start.d
  if (edge.includes('w'))
    x = clamp(x + dx, right - MAX_SIZE, Math.min(right - MIN_SIZE, occupied?.x ?? Infinity))
  if (edge.includes('n'))
    z = clamp(z + dz, bottom - MAX_SIZE, Math.min(bottom - MIN_SIZE, occupied?.z ?? Infinity))
  if (edge.includes('e'))
    right = clamp(
      right + dx,
      Math.max(x + MIN_SIZE, occupied ? occupied.x + occupied.w : -Infinity),
      x + MAX_SIZE,
    )
  if (edge.includes('s'))
    bottom = clamp(
      bottom + dz,
      Math.max(z + MIN_SIZE, occupied ? occupied.z + occupied.d : -Infinity),
      z + MAX_SIZE,
    )
  return { x, z, w: right - x, d: bottom - z }
}

export function squarePreset(rect: BoardRect, size: number, occupied?: BoardRect): BoardRect | undefined {
  if (occupied && (occupied.w > size || occupied.d > size)) return
  const centered = (start: number, length: number, low: number, high: number) =>
    clamp(start + (length - size) / 2, high - size, low)
  const x = centered(rect.x, rect.w, occupied?.x ?? Infinity, occupied ? occupied.x + occupied.w : -Infinity)
  const z = centered(rect.z, rect.d, occupied?.z ?? Infinity, occupied ? occupied.z + occupied.d : -Infinity)
  return { x, z, w: size, d: size }
}
