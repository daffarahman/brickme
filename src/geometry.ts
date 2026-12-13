import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { PLATE, SIZE, footprint, partOf, catalog, cell, type Brick, type Part, type Grid } from './model.ts'

export const basePart: Part = {
  key: 'base',
  label: 'Baseplate',
  category: 'Plates',
  shape: 'box',
  w: SIZE,
  d: SIZE,
  h: 1,
  studs: true,
}
const cache = new Map<string, T.BufferGeometry>()

// Revolve a small beveled profile. Adjacent ring vertices share indices,
// and the bottom of a stud is open where it joins the brick.
function studGeometry(detail: number) {
  const pos: number[] = [],
    normals: number[] = [],
    indices: number[] = [],
    rgb: number[] = []
  const rings = [
    [0.305, -0.004, 1, 0, 0.61],
    [0.303, 0.158, 0.98, 0.16, 1],
    [0.292, 0.177, 0.7, 0.7, 1],
    [0.273, 0.188, 0, 1, 1],
  ]
  for (const [r, y, nx, ny, c] of rings) {
    const first = pos.length / 3
    for (let j = 0; j < detail; j++) {
      const a = (j * 2 * Math.PI) / detail,
        x = Math.cos(a),
        z = Math.sin(a)
      pos.push(r * x, y, r * z)
      normals.push(nx * x, ny, nx * z)
      rgb.push(c, c, c)
      if (first > 0) {
        const v = first + j,
          next = first + ((j + 1) % detail)
        indices.push(v - detail, v, next, v - detail, next, next - detail)
      }
    }
  }
  const top = pos.length / 3 - detail
  for (let i = 1; i < detail - 1; i++) indices.push(top, top + i + 1, top + i)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geo.setIndex(indices)
  return geo
}
const stud = studGeometry(16)
const baseStud = studGeometry(12)
export const PATCH_SIZE = 8
export function useDistantStuds(pxPerStud: number, coarse: boolean) {
  return pxPerStud < (coarse ? 13 : 10)
}
export function boardPart(size: number): Part {
  return { ...basePart, key: 'board' + size, studs: false, w: size, d: size }
}
export function studPatch() {
  const tiles = []
  for (let x = 0; x < PATCH_SIZE; x++)
    for (let z = 0; z < PATCH_SIZE; z++) tiles.push(baseStud.clone().translate(x + 0.5, -0.01, z + 0.5))
  return mergeGeometries(tiles, false)
}

// A solid brick can only disappear when every surface is behind another solid
// cell. Curves, openings, and inset shapes must never count as opaque neighbors.
export function enclosed(b: Brick, grid: Grid) {
  if (partOf(b).shape !== 'box') return false
  const { w, d, h } = footprint(b)
  const right = b.x + w,
    back = b.z + d,
    top = b.y + h
  if (top >= grid.height || !b.x || !b.z || right >= grid.size || back >= grid.depth) return false
  function solid(x: number, z: number, y: number) {
    const other = grid.get(x, z, y)
    return other && partOf(other).shape === 'box'
  }
  for (let x = b.x; x < right; x++)
    for (let z = b.z; z < back; z++) {
      if (!solid(x, z, top) || (b.y > 0 && !solid(x, z, b.y - 1))) return false
    }
  for (let y = b.y; y < top; y++) {
    for (let x = b.x; x < right; x++) if (!solid(x, b.z - 1, y) || !solid(x, back, y)) return false
    for (let z = b.z; z < back; z++) if (!solid(b.x - 1, z, y) || !solid(right, z, y)) return false
  }
  return true
}

// Fully covered plates use the existing tile batch. Other shapes share a
// studless variant. The model retains the original key for picking and saving.
const covered = new Map<string, Part>()
export function visiblePart(b: Brick, grid: Grid) {
  const design = partOf(b)
  if (!design.studs) return design
  const { w, h, d } = footprint(b)
  for (let i = b.x; i < b.x + w; i++)
    for (let j = b.z; j < b.z + d; j++) {
      if (cell(b, i, j) !== '#') continue
      const above = grid.get(i, j, b.y + h)
      if (!above || ['flower', 'fence'].includes(partOf(above).shape)) return design
    }
  const tile = design.category === 'Plates' && catalog.get('T' + design.key.slice(1))
  if (tile) return tile
  if (!covered.has(b.key)) covered.set(b.key, { ...design, studs: false, key: b.key + '-covered' })
  return covered.get(b.key)!
}
const boxCache = new Map<string, T.BufferGeometry>()
function rounded(w: number, h: number, d: number, r: number) {
  const key = [w, h, d, r].join('/')
  if (!boxCache.has(key)) {
    const g = new RoundedBoxGeometry(w, h, d, 1, r)
    g.deleteAttribute('uv')
    boxCache.set(key, mergeVertices(g))
  }
  return boxCache.get(key)!.clone()
}

// One indexed BufferGeometry and one material group per distinct design.
// Negative vertex colors mark details with fixed pigment, e.g. window glass.
export function geometry(p: Part): T.BufferGeometry {
  const existing = cache.get(p.key)
  if (existing) return existing
  const { w, d, shape } = p,
    h = p.h * PLATE
  const pieces: T.BufferGeometry[] = []
  function add(g: T.BufferGeometry, x: number, y: number, z: number, paint?: string) {
    g.deleteAttribute('uv')
    const c = new T.Color(paint ?? '#ffffff')
    if (paint) c.multiplyScalar(-1)
    const v = new Float32Array(g.getAttribute('position').count * 3)
    for (let i = 0; i < v.length; i += 3) c.toArray(v, i)
    g.setAttribute('color', new T.BufferAttribute(v, 3))
    pieces.push(g.translate(x, y, z))
  }
  function box(w: number, h: number, d: number, x: number, y: number, z: number, color?: string, r = 0.045) {
    add(rounded(w, h, d, r), x, y, z, color)
  }
  function cylinder(r: number, ht: number, x: number, y: number, z: number, color?: string) {
    add(new T.CylinderGeometry(r, r, ht, 24), x, y, z, color)
  }
  if (shape === 'box')
    box(w - 0.025, h - 0.018, d - 0.025, 0, h / 2, 0, undefined, p.key === 'base' ? 0.075 : 0.043)
  if (shape === 'round') cylinder(w * 0.492, h - 0.02, 0, h / 2, 0)
  function extrusion(path: T.Shape, depth: number) {
    const g = new T.ExtrudeGeometry(path, {
      depth: depth - 0.055,
      bevelThickness: 0.027,
      bevelSize: 0.025,
      bevelSegments: 1,
      curveSegments: 10,
    })
    g.deleteAttribute('uv')
    return mergeVertices(g.translate(0, 0, -(depth - 0.055) / 2))
  }
  if (['slope', 'vent', 'curve', 'inverse'].includes(shape)) {
    const path = new T.Shape()
    const back = -d / 2 + 0.048,
      front = d / 2 - 0.048,
      top = h - 0.042
    path.moveTo(back, 0.041)
    if (shape === 'inverse')
      path
        .lineTo(back + 0.92, 0.041)
        .lineTo(front, h - 0.28)
        .lineTo(front, top)
    else {
      const end = p.layout ? back + 0.92 : back + 0.023
      path.lineTo(front, 0.041).lineTo(front, 0.206)
      if (shape === 'curve') path.quadraticCurveTo(front, top, end, top)
      else path.lineTo(end, top)
    }
    path.lineTo(back, top).closePath()
    add(extrusion(path, w - 0.034).rotateY(-Math.PI / 2), 0, 0, 0)
    if (shape === 'vent')
      for (let i = 0; i < 5; i++) {
        const z = -0.66 + i * 0.32
        box(0.82, 0.097, 0.137, 0, 0.514 - 0.29 * z, z)
      }
  }
  if (shape === 'corner') {
    box(1.972, h - 0.02, 0.98, 0, h / 2, -0.5)
    box(0.975, h - 0.02, 1.008, -0.5, h / 2, 0.482)
  }
  if (shape === 'frame' || shape === 'facet' || shape === 'beam' || shape === 'ring') {
    const path = new T.Shape()
    if (shape === 'ring') {
      path.absarc(0, 0, w / 2 - 0.052, 0, Math.PI * 2, false)
      const hole = new T.Path()
      hole.absarc(0, 0, w / 2 - 0.91, 0, Math.PI * 2, true)
      path.holes.push(hole)
    } else {
      const right = w / 2 - 0.05,
        top = (shape === 'beam' ? h : d) / 2 - 0.05
      path.moveTo(-right, -top)
      if (shape === 'facet') path.lineTo(-0.04, -top).lineTo(right, 0.04)
      else path.lineTo(right, -top)
      path.lineTo(right, top).lineTo(-right, top).closePath()
      if (shape === 'beam')
        for (let i = 0; i < Math.max(1, w - 1); i++) {
          const hole = new T.Path()
          hole.absarc(w === 1 ? 0 : i + 1 - w / 2, 0, 0.31, 0, 2 * Math.PI, true)
          path.holes.push(hole)
        }
      if (shape === 'frame') {
        const hole = new T.Path()
        hole.moveTo(-1.04, -1.04).lineTo(-1.04, 1.04).lineTo(1.04, 1.04).lineTo(1.04, -1.04).closePath()
        path.holes.push(hole)
      }
    }
    const g = shape === 'beam' ? extrusion(path, d - 0.03) : extrusion(path, h - 0.025).rotateX(-Math.PI / 2)
    add(g, 0, h / 2, 0)
  }
  if (shape === 'cone') {
    cylinder(w * 0.49, 0.28, 0, 0.155, 0)
    add(new T.CylinderGeometry(0.38, w * 0.49, h - 0.29, 24), 0, (h + 0.26) / 2, 0)
  }
  if (shape === 'dome') {
    const radius = w * 0.49
    cylinder(radius, h - radius + 0.016, 0, (h - radius) / 2 + 0.02, 0)
    add(new T.SphereGeometry(radius, 24, 10, 0, 2 * Math.PI, 0, Math.PI / 2), 0, h - radius - 0.01, 0)
  }
  if (shape === 'grille' || shape === 'channel') {
    box(1.973, h - 0.024, 0.75, 0, h / 2, -0.105)
    for (const s of [-1, 1]) box(1.97, 0.149, 0.969, 0, h / 2 + s * (h / 2 - 0.091), 0)
    if (shape === 'channel') {
      for (const s of [-1, 1]) box(0.536, h - 0.065, 0.293, s * 0.707, h / 2, 0.337)
    } else for (let i = 0; i < 4; i++) box(1.955, 0.123, 0.251, 0, 0.246 + i * 0.236, 0.362)
  }
  if (shape === 'grate') {
    box(1.966, 0.131, 0.966, 0, 0.077, 0, '#28303d')
    for (const s of [-1, 1]) box(0.184, 0.271, 0.964, s * 0.884, 0.25, 0)
    for (const z of [-0.39, -0.13, 0.13, 0.39]) box(1.665, 0.272, 0.15, 0, 0.25, z)
  }
  if (shape === 'window') {
    box(w - 0.33, h - 0.28, 0.32, 0, h / 2, 0, '#53b7ed')
    for (const sign of [-1, 1]) {
      box(0.21, h - 0.04, 0.97, (w / 2 - 0.12) * sign, h / 2, 0)
      box(w - 0.35, 0.21, 0.97, 0, h / 2 + (h / 2 - 0.12) * sign, 0)
    }
    box(0.135, h - 0.31, 0.58, 0, h / 2, 0)
    box(w - 0.32, 0.14, 0.57, 0, h / 2 + 0.1, 0)
    box(w - 0.05, 0.16, 0.98, 0, 0.1, 0)
  }
  if (shape === 'door') {
    box(w - 0.04, h - 0.03, 0.68, 0, h / 2, 0)
    for (const s of [-1, 1]) {
      box(0.19, h - 0.05, 0.97, s * (w / 2 - 0.12), h / 2, 0, '#fffdfa')
      box(1.02, 2.25, 0.14, s * 0.57, 1.52, 0.35)
    }
    box(2.04, 1.89, 0.09, 0, 4.32, 0.35, '#67c8f6')
    for (const i of [-1, 0, 1]) box(0.12, 2.05, 0.14, i * 1.06, 4.32, 0.39)
    for (const s of [-1, 1]) box(2.24, 0.14, 0.14, 0, 4.32 + s * 0.99, 0.39)
    box(w - 0.04, 0.2, 0.95, 0, h - 0.12, 0, '#fffdfa')
    add(new T.SphereGeometry(0.204, 16, 10), 0.98, 2.86, 0.47, '#ffc327')
  }
  if (shape === 'flower') {
    cylinder(0.19, 0.46, 0, 0.23, 0, '#238837')
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5
      cylinder(0.21, 0.23, Math.cos(a) * 0.29, 0.52, Math.sin(a) * 0.29)
    }
    cylinder(0.18, 0.22, 0, 0.67, 0, '#ffca18')
  }
  if (shape === 'fence') {
    for (let i = 0; i < 4; i++) box(0.53, h - 0.26, 0.62, i - 1.5, (h - 0.26) / 2, 0)
    for (const y of [0.46, h - 0.16]) box(w - 0.03, 0.29, 0.84, 0, y, 0)
  }
  if (p.studs) {
    for (let x = 0; x < w; x++)
      for (let z = 0; z < d; z++) {
        if (p.layout && p.layout[z][x] !== '#') continue
        pieces.push(
          (p.key === 'base' ? baseStud : stud).clone().translate(x + 0.5 - w / 2, h - 0.01, z + 0.5 - d / 2),
        )
      }
  }
  const result = mergeGeometries(pieces, false)
  result.computeBoundingBox()
  result.computeBoundingSphere()
  cache.set(p.key, result)
  return result
}
