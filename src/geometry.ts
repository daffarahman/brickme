import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { PLATE, SIZE, footprint, partOf, catalog, type Brick, type Part, type Grid } from './model.ts'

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

// Fully covered plates use the existing tile batch. Other shapes share a
// studless variant. The model retains the original key for picking and saving.
const covered = new Map<string, Part>()
export function visiblePart(b: Brick, grid: Grid) {
  const design = partOf(b)
  if (!design.studs) return design
  const { w, h, d } = footprint(b)
  for (let i = b.x; i < b.x + w; i++)
    for (let j = b.z; j < b.z + d; j++) {
      const above = grid.get(i, j, b.y + h)
      if (!above || ['flower', 'fence'].includes(partOf(above).shape)) return design
    }
  if (design.category === 'Plates') return catalog.get('T' + design.key.slice(1))!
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
  if (shape === 'slope') {
    const path = new T.Shape()
    path
      .moveTo(-0.94, 0)
      .lineTo(0.94, 0)
      .lineTo(0.94, 0.22)
      .lineTo(-0.38, h - 0.08)
      .lineTo(-0.94, h - 0.08)
      .closePath()
    let g: T.BufferGeometry = new T.ExtrudeGeometry(path, {
      depth: w - 0.1,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    })
    g = g.translate(0, 0.04, -(w - 0.1) / 2).rotateY(-Math.PI / 2)
    add(mergeVertices(g), 0, 0, 0)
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
