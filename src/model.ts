export const SIZE = 24
export const PLATE = 0.4
export const categories = ['Bricks', 'Plates', 'Tiles', 'Special'] as const
export type Category = (typeof categories)[number]

export const colors = {
  Red: '#ef3231',
  Orange: '#ff8417',
  Yellow: '#ffcc17',
  Lime: '#90d337',
  Green: '#24ab59',
  Teal: '#11b6ac',
  Sky: '#4fc7fc',
  Blue: '#1667e8',
  Navy: '#213d86',
  Violet: '#9550d6',
  Pink: '#ff7fbd',
  Rose: '#e7397a',
  Brown: '#945330',
  Tan: '#edc68e',
  White: '#fafcfe',
  Cloud: '#ced6de',
  Gray: '#929dac',
  Slate: '#4d5663',
  Black: '#252a32',
  Pine: '#168349',
  Leaf: '#53b835',
}
export type Paint = keyof typeof colors
export type Shape = 'box' | 'round' | 'slope' | 'window' | 'door' | 'flower' | 'fence'
export interface Part {
  key: string
  label: string
  category: Category
  w: number
  d: number
  h: number
  shape: Shape
  studs: boolean
}
export const parts: Part[] = []
const sizes = [
  [1, 1],
  [2, 1],
  [3, 1],
  [4, 1],
  [2, 2],
  [3, 2],
  [4, 2],
  [4, 4],
  [6, 1],
  [6, 2],
  [8, 1],
  [8, 2],
  [3, 3],
  [4, 3],
  [6, 4],
  [6, 6],
  [8, 4],
]
for (const category of categories.slice(0, 3)) {
  for (const [w, d] of sizes) {
    const h = category === 'Bricks' ? 3 : 1
    parts.push({
      key: category[0] + w + 'x' + d,
      label: d + ' × ' + w,
      category,
      w,
      d,
      h,
      shape: 'box',
      studs: category !== 'Tiles',
    })
  }
}
function special(key: string, label: string, w: number, d: number, h: number, shape: Shape, studs = true) {
  parts.push({ key, label, category: 'Special', w, d, h, shape, studs })
}
special('round', 'Round 1 × 1', 1, 1, 3, 'round')
special('disk', 'Round plate', 1, 1, 1, 'round')
special('round2', 'Round 2 × 2', 2, 2, 3, 'round')
special('slope', 'Slope 1 × 2', 1, 2, 3, 'slope', false)
special('slope2', 'Slope 2 × 2', 2, 2, 3, 'slope', false)
special('window', 'Window', 3, 1, 9, 'window')
special('smallWindow', 'Small window', 2, 1, 6, 'window')
special('attic', 'Attic window', 3, 1, 6, 'window')
special('door', 'Door', 3, 1, 15, 'door')
special('flower', 'Flower', 1, 1, 2, 'flower', false)
special('fence', 'Fence', 4, 1, 6, 'fence')
export const catalog = new Map(parts.map((p) => [p.key, p]))
export const partOf = (b: Pick<Brick, 'key'>) => catalog.get(b.key)!
export interface Brick {
  id: number
  key: string
  x: number
  z: number
  y: number // plate levels, always integers
  turn: number
  color: Paint
}
export interface Project {
  name: string
  bricks: Brick[]
}
export function footprint(b: Pick<Brick, 'turn' | 'key'>) {
  const { w, d, h } = partOf(b)
  return b.turn % 2 ? { w: d, d: w, h } : { w, d, h }
}

export function rotate(b: Brick) {
  const { w, d } = footprint(b)
  const delta = Math.trunc((w - d) / 2)
  return { ...b, turn: (b.turn + 1) % 4, x: b.x + delta, z: b.z - delta }
}

// Each column is a sparse array of plate levels. Picking and snapping use
// these same cells, independently of the display meshes and curved edges.
export class Grid {
  columns: Map<number, Brick>[] = Array.from({ length: SIZE * SIZE }, () => new Map())
  height = 0
  constructor(bricks: Brick[], skip?: number) {
    for (const b of bricks) if (b.id !== skip) this.insert(b)
  }
  get(x: number, z: number, y: number) {
    if (x < 0 || z < 0 || x >= SIZE || z >= SIZE || y < 0) return undefined
    return this.columns[z * SIZE + x].get(y)
  }
  insert(b: Brick) {
    const { w, d, h } = footprint(b)
    for (let z = b.z; z < b.z + d; z++)
      for (let x = b.x; x < b.x + w; x++) {
        const col = this.columns[z * SIZE + x]
        for (let y = b.y; y < b.y + h; y++) col.set(y, b)
      }
    this.height = Math.max(this.height, b.y + h)
  }
  check(b: Brick, allowFloating = false) {
    const { w, d, h } = footprint(b)
    if (b.x < 0 || b.z < 0 || b.y < 0 || b.x + w > SIZE || b.z + d > SIZE) return 'Outside the baseplate'
    let attached = b.y === 0
    for (let z = b.z; z < b.z + d; z++)
      for (let x = b.x; x < b.x + w; x++) {
        const below = this.get(x, z, b.y - 1)
        if (below && partOf(below).studs) attached = true
        if (partOf(b).studs && this.get(x, z, b.y + h)) attached = true
        for (let y = b.y; y < b.y + h; y++) if (this.get(x, z, y)) return 'Space occupied'
      }
    return attached || allowFloating ? null : 'Needs a stud to connect'
  }
}

export function readProject(raw: string): Project {
  const data = JSON.parse(raw)
  if (typeof data?.name !== 'string' || !Array.isArray(data.bricks)) throw Error('Invalid build')
  const grid = new Grid([])
  const bricks: Brick[] = []
  for (const item of data.bricks) {
    const { x, z, y, turn, key, color } = item
    if (
      ![x, z, y, turn].every(Number.isSafeInteger) ||
      turn < 0 ||
      turn > 3 ||
      y > 100000 ||
      !catalog.has(key) ||
      typeof color !== 'string' ||
      !Object.hasOwn(colors, color)
    )
      throw Error('Invalid part')
    const brick = { id: bricks.length + 1, x, z, y, turn, key, color: color as Paint }
    if (grid.check(brick, true)) throw Error('Invalid position')
    grid.insert(brick)
    bricks.push(brick)
  }
  return { name: data.name.trim().slice(0, 50) || 'Untitled build', bricks }
}
