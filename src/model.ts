export const SIZE = 24
export const boardSizes = [SIZE, 48, 96] as const
export const MIN_SIZE = 8
export type BoardSize = number
export const MAX_SIZE = boardSizes[boardSizes.length - 1]
export const PLATE = 0.4
export const categories = ['Bricks', 'Plates', 'Tiles', 'Slopes', 'Round', 'Modified'] as const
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
export const groundColor = (paint?: Paint) => (paint ? colors[paint] : '#90cf54')
export type Shape =
  | 'box'
  | 'round'
  | 'slope'
  | 'window'
  | 'door'
  | 'flower'
  | 'fence'
  | 'corner'
  | 'frame'
  | 'grille'
  | 'channel'
  | 'grate'
  | 'inverse'
  | 'curve'
  | 'vent'
  | 'beam'
  | 'cone'
  | 'dome'
  | 'ring'
  | 'facet'
export interface Part {
  key: string
  label: string
  category: Category | 'Legacy'
  w: number
  d: number
  h: number
  shape: Shape
  studs: boolean
  layout?: string[]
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
function family(category: Part['category']) {
  return (
    key: string,
    label: string,
    w: number,
    d: number,
    h: number,
    shape: Shape,
    top: boolean | string[] = true,
  ) => {
    parts.push({
      key,
      label,
      w,
      d,
      h,
      category,
      shape,
      studs: top !== false,
      layout: Array.isArray(top) ? top : undefined,
    })
  }
}
const round = family('Round')
round('round', 'Round 1 × 1', 1, 1, 3, 'round')
round('round2', 'Round 2 × 2', 2, 2, 3, 'round')
round('disk', 'Plate 1 × 1', 1, 1, 1, 'round')
round('disk2', 'Plate 2 × 2', 2, 2, 1, 'round')
round('coin', 'Tile 1 × 1', 1, 1, 1, 'round', false)
round('coin2', 'Tile 2 × 2', 2, 2, 1, 'round', false)
round('cone', 'Cone 1 × 1', 1, 1, 3, 'cone')
round('cone3', 'Cone 3 × 3', 3, 3, 6, 'cone', ['---', '-#-', '---'])
round('cap', 'Dome 1 × 1', 1, 1, 2, 'dome', false)
round('cap2', 'Dome 2 × 2', 2, 2, 3, 'dome', false)
round('ring', 'Ring 3 × 3', 3, 3, 1, 'ring', ['-#-', '#.#', '-#-'])
round('ring4', 'Ring 4 × 4', 4, 4, 3, 'ring', ['-##-', '#..#', '#..#', '-##-'])
const slope = family('Slopes')
slope('slope', 'Slope 1 × 2', 1, 2, 3, 'slope', false)
slope('slope2', 'Slope 2 × 2', 2, 2, 3, 'slope', false)
slope('slope4', 'Slope 2 × 4', 4, 2, 3, 'slope', ['####', '----'])
slope('cheese', 'Low slope 1 × 1', 1, 1, 2, 'slope', false)
slope('cheese2', 'Low slope 1 × 2', 2, 1, 2, 'slope', false)
slope('curve', 'Curve 1 × 2', 1, 2, 2, 'curve', false)
slope('bow', 'Curve 2 × 3', 2, 3, 2, 'curve', ['##', '--', '--'])
slope('arc', 'Curve 1 × 4', 4, 1, 4, 'curve', false)
slope('arc2', 'Curve 2 × 4', 2, 4, 3, 'curve', ['##', '--', '--', '--'])
slope('invert', 'Inverted 2 × 2', 2, 2, 3, 'inverse')
slope('invert3', 'Inverted 2 × 3', 2, 3, 3, 'inverse')
const modified = family('Modified')
modified('elbow', 'Corner brick', 2, 2, 3, 'corner', ['##', '#.'])
modified('elbowPlate', 'Corner plate', 2, 2, 1, 'corner', ['##', '#.'])
modified('frame', 'Open 4 × 4', 4, 4, 1, 'frame', ['####', '#..#', '#..#', '####'])
modified('facet', 'Facet 2 × 2', 2, 2, 3, 'facet', ['##', '#-'])
modified('grate', 'Grille tile', 2, 1, 1, 'grate', false)
modified('ends', 'Two studs', 4, 1, 1, 'box', ['#--#'])
modified('edge4', 'Edge 4 × 4', 4, 4, 1, 'box', ['####', '----', '----', '----'])
modified('edge6', 'Edge 4 × 6', 6, 4, 1, 'box', Array(4).fill('#----#'))
modified('edge12', 'Edge 6 × 12', 12, 6, 1, 'box', Array(6).fill('#----------#'))
modified('beam1', 'Beam 1 × 1', 1, 1, 3, 'beam')
modified('beam8', 'Beam 1 × 8', 8, 1, 3, 'beam')
modified('beam10', 'Beam 1 × 10', 10, 1, 3, 'beam')
for (const [w, d] of [
  [10, 1],
  [12, 1],
  [10, 2],
  [10, 4],
  [16, 6],
])
  family('Plates')('P' + w + 'x' + d, d + ' × ' + w, w, d, 1, 'box')
family('Bricks')('B12x1', '1 × 12', 12, 1, 3, 'box')
// Preserve older project files and the cottage without placing props in the library.
const special = family('Legacy')
special('vent', 'Grille slope', 1, 2, 2, 'vent', false)
special('grille', 'Grille brick', 2, 1, 3, 'grille')
special('channel', 'Channel brick', 2, 1, 3, 'channel')
special('channel5', 'Tall channel', 2, 1, 15, 'channel')
special('window', 'Window', 3, 1, 9, 'window')
special('smallWindow', 'Small window', 2, 1, 6, 'window')
special('attic', 'Attic window', 3, 1, 6, 'window')
special('door', 'Door', 3, 1, 15, 'door')
special('flower', 'Flower', 1, 1, 2, 'flower', false)
special('fence', 'Fence', 4, 1, 6, 'fence')
export const catalog = new Map(parts.map((p) => [p.key, p]))
export const library = parts.filter((p) => p.category !== 'Legacy')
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
  size?: BoardSize
  depth?: number
  ground?: Paint
}

export function recolorGround(project: Project, ground?: Paint): Project {
  if (project.ground === ground) return project
  const changed = { ...project, ground }
  if (ground === undefined) delete changed.ground
  return changed
}

export interface BoardRect {
  x: number
  z: number
  w: number
  d: number
}
export function boardRect(project: Project): BoardRect {
  const w = project.size ?? SIZE
  return { x: 0, z: 0, w, d: project.depth ?? w }
}
function validSize(n: number) {
  return Number.isInteger(n) && n >= MIN_SIZE && n <= MAX_SIZE
}
export function resizeBoard(project: Project, size: BoardSize): Project | undefined {
  const current = boardRect(project)
  return cropBoard(project, {
    x: Math.floor((current.w - size) / 2),
    z: Math.floor((current.d - size) / 2),
    w: size,
    d: size,
  })
}
export function cropBoard(project: Project, rect: BoardRect): Project | undefined {
  const { x, z, w: width, d: depth } = rect
  if (!validSize(width) || !validSize(depth) || !Number.isInteger(x) || !Number.isInteger(z)) return undefined
  const current = boardRect(project)
  if (x === 0 && z === 0 && width === current.w && depth === current.d) return project
  const bricks = project.bricks.map((b) => ({ ...b, x: b.x - x, z: b.z - z }))
  for (const b of bricks) {
    const { w, d } = footprint(b)
    if (b.x < 0 || b.z < 0 || b.x + w > width || b.z + d > depth) return undefined
  }
  return {
    name: project.name,
    bricks,
    ...(project.ground ? { ground: project.ground } : {}),
    ...(width === SIZE ? {} : { size: width }),
    ...(depth === width ? {} : { depth }),
  }
}

// In local space, # is a stud, - is smooth, and . is an open column.
export function cell(b: Brick, x: number, z: number) {
  const p = partOf(b)
  if (!p.layout) return p.studs ? '#' : '-'
  const i = x - b.x,
    j = z - b.z
  switch (b.turn) {
    case 1:
      return p.layout[i][p.w - 1 - j]
    case 2:
      return p.layout[p.d - 1 - j][p.w - 1 - i]
    case 3:
      return p.layout[p.d - 1 - i][j]
    default:
      return p.layout[j][i]
  }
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
  columns = new Map<number, Map<number, Brick>>()
  size: BoardSize
  depth: number
  height = 0
  constructor(bricks: Brick[], skip?: number | Set<number>, size: BoardSize = SIZE, depth = size) {
    this.size = size
    this.depth = depth
    for (const b of bricks) if (skip instanceof Set ? !skip.has(b.id) : b.id !== skip) this.insert(b)
  }
  get(x: number, z: number, y: number) {
    if (x < 0 || z < 0 || x >= this.size || z >= this.depth || y < 0) return undefined
    return this.columns.get(z * this.size + x)?.get(y)
  }
  insert(b: Brick) {
    const { w, d, h } = footprint(b)
    for (let z = b.z; z < b.z + d; z++)
      for (let x = b.x; x < b.x + w; x++) {
        if (cell(b, x, z) === '.') continue
        const key = z * this.size + x
        let col = this.columns.get(key)
        if (!col) this.columns.set(key, (col = new Map()))
        for (let y = b.y; y < b.y + h; y++) col.set(y, b)
      }
    this.height = Math.max(this.height, b.y + h)
  }
  check(b: Brick, allowFloating = false) {
    const { w, d, h } = footprint(b)
    if (b.x < 0 || b.z < 0 || b.y < 0 || b.x + w > this.size || b.z + d > this.depth)
      return 'Outside the baseplate'
    let attached = b.y === 0
    for (let z = b.z; z < b.z + d; z++)
      for (let x = b.x; x < b.x + w; x++) {
        const top = cell(b, x, z)
        if (top === '.') continue
        const below = this.get(x, z, b.y - 1)
        if (below && cell(below, x, z) === '#') attached = true
        if (top === '#' && this.get(x, z, b.y + h)) attached = true
        for (let y = b.y; y < b.y + h; y++) if (this.get(x, z, y)) return 'Space occupied'
      }
    return attached || allowFloating ? null : 'Needs a stud to connect'
  }
}

export function readProject(raw: string): Project {
  const data = JSON.parse(raw)
  if (typeof data?.name !== 'string' || !Array.isArray(data.bricks)) throw Error('Invalid build')
  if (
    (data.ground !== undefined && (typeof data.ground !== 'string' || !Object.hasOwn(colors, data.ground))) ||
    (data.size !== undefined && !validSize(data.size)) ||
    (data.depth !== undefined && !validSize(data.depth))
  )
    throw Error('Invalid baseplate')
  const grid = new Grid([], undefined, data.size, data.depth)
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
  return {
    name: data.name.trim().slice(0, 50) || 'Untitled build',
    bricks,
    ...(data.ground ? { ground: data.ground } : {}),
    ...(grid.size === SIZE ? {} : { size: grid.size }),
    ...(grid.depth === grid.size ? {} : { depth: grid.depth }),
  }
}
