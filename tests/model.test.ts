import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  Grid,
  type Brick,
  parts,
  footprint,
  rotate,
  readProject,
  PLATE,
  customPart,
  partOf,
} from '../src/model.ts'
import { geometry, visiblePart } from '../src/geometry.ts'
import { pick, snap } from '../src/picking.ts'
import { Vector3, Ray } from 'three'

function make(key: string, x = 0, z = 0, y = 0, id = 1): Brick {
  return { id, key, x, z, y, turn: 0, color: 'Blue' }
}
test('custom sizes rotate, stack and reload with the correct stud surfaces', () => {
  const build = {
    name: 'Custom',
    bricks: [make('B9x5x7', -5, -2, -7), make('P9x5x2', -5, -2, 0, 2), make('T9x5x4', -5, -2, 2, 3)],
  }
  const restored = readProject(JSON.stringify(build))
  assert.deepEqual(restored, build)
  const [base, plate, tile] = restored.bricks
  assert.deepEqual(footprint(rotate(base)), { w: 5, d: 9, h: 7 })
  assert.equal(partOf(plate).category, 'Plates')
  assert.equal(partOf(tile).studs, false)
  const grid = new Grid([base])
  assert.equal(grid.check(plate), null)
  grid.insert(plate)
  assert.equal(grid.check(tile), null)
  grid.insert(tile)
  assert.equal(grid.check(make('B1x1', 0, 0, 6)), 'Needs a stud to connect')
  assert.equal(grid.check(make('B1x1', 0, 0, 5)), 'Space occupied')
  assert.equal(visiblePart(plate, grid).studs, false)
  assert.equal(visiblePart(plate, grid).h, 2)
  for (const b of restored.bricks) assert.ok(Number.isFinite(geometry(partOf(b)).boundingSphere?.radius))
})
test('custom dimensions are positive whole numbers and bounded in the editor and imports', () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, 65]) {
    assert.throws(() => customPart('Tiles', 4, value, 1))
  }
  for (const key of ['X2x2x2', 'B1x0x2', 'T01x2x2', 'P4x2x2.5', 'T4x2x65', 'B1000x1x1', 'B2x4x3-foo']) {
    assert.throws(() =>
      readProject(
        JSON.stringify({ name: 'Invalid', bricks: [], shelf: [{ name: 'Part', bricks: [make(key)] }] }),
      ),
    )
  }
  const large = customPart('Bricks', 64, 64, 64)
  const grid = new Grid([make(large.key)])
  assert.equal(grid.get(63, 63, 63)?.key, large.key)
  assert.equal(grid.get(0, 0, 64), undefined)
})
test('large plates are regular pieces that can support a stack', () => {
  const project = {
    name: 'Stack',
    bricks: [
      make('P24x24'),
      make('P16x16', 4, 4, 1, 2),
      make('P8x8', 8, 8, 2, 3),
      make('B4x2', 10, 11, 3, 4),
    ],
  }
  const grid = new Grid([])
  assert.deepEqual(readProject(JSON.stringify(project)), project)
  for (const b of project.bricks.sort((a, b) => a.y - b.y)) {
    assert.equal(grid.check(b), null, JSON.stringify(b))
    grid.insert(b)
  }
})
test('each library part reuses one finite indexed geometry without material groups', () => {
  for (const p of parts) {
    const g = geometry(p)
    assert.ok(g.index && g.index.count > 0, p.key)
    assert.equal(g.groups.length, 0)
    assert.equal(geometry(p), g)
    assert.ok(Number.isFinite(g.boundingSphere?.radius))
  }
})
test('a full brick and three plates support the same bridge', () => {
  const grid = new Grid([make('B1x1'), ...Array.from({ length: 3 }, (_, i) => make('P1x1', 3, 0, i, i + 2))])
  assert.equal(grid.check(make('B4x1', 0, 0, 3)), null)
  assert.equal(grid.check(make('P4x1', 0, 0, 2)), 'Space occupied')
  assert.equal(grid.check(make('P4x1', 0, 0, 4)), 'Needs a stud to connect')
  assert.equal(grid.check(make('P4x1', 123)), null)
})
test('one stud supports a cantilever, smooth tiles and slopes have no connection above', () => {
  const grid = new Grid([make('B1x1'), make('T2x2', 4), make('slope', 9)])
  assert.equal(grid.check(make('P4x1', 0, 0, 3)), null)
  assert.equal(grid.check(make('P1x1', 4, 0, 1)), 'Needs a stud to connect')
  assert.equal(grid.check(make('P1x1', 9, 0, 3)), 'Needs a stud to connect')
})
test('stud culling is reversible and does not change the physical part', () => {
  const lower = make('P2x2')
  const upper = make('B2x2', 0, 0, 1, 2)
  const full = new Grid([lower, upper])
  const partial = new Grid([lower, { ...upper, x: 1 }])
  assert.equal(visiblePart(lower, full).key, 'T2x2')
  assert.equal(visiblePart(lower, partial).key, 'P2x2')
  assert.equal(visiblePart(lower, new Grid([lower, upper], 2)).key, 'P2x2')
  assert.equal(lower.key, 'P2x2')
})
test('rotation, pickup and import validation', () => {
  const brick = make('B4x1', 9, 8)
  const grid = new Grid([brick], brick.id)
  assert.deepEqual(footprint(rotate(brick)), { w: 1, d: 4, h: 3 })
  assert.deepEqual(rotate(rotate(rotate(rotate(brick)))), brick)
  assert.equal(grid.check(rotate(brick)), null)
  for (const bad of [
    { key: 'unknown' },
    { turn: -1 },
    { color: 'absent' },
    { x: 1e20 },
    { x: 2.5 },
    { y: 1e24 },
    {},
  ]) {
    assert.throws(() => readProject(JSON.stringify({ name: 'Build', bricks: [brick, { ...brick, ...bad }] })))
  }
})
test('ray traversal finds the upper surface and snaps to whole studs', () => {
  const b = make('B2x2', 11, 11)
  const grid = new Grid([b])
  const contact = pick(new Ray(new Vector3(12, 100, 12), new Vector3(0, -1, 0)), grid)!
  assert.equal(contact.brick, b)
  assert.deepEqual(snap(make('P2x2'), contact, grid), make('P2x2', 11, 11, 3))
  const side = pick(new Ray(new Vector3(12, 1.6, 15), new Vector3(0, -0.6, -1).normalize()), grid)!
  assert.equal(side.brick, b)
  assert.equal(side.side, 'z')
  assert.equal(snap(make('B2x2'), side, grid).z, 13)
  const ground = pick(new Ray(new Vector3(1.5, PLATE, 1.5), new Vector3(0, -1, 0)), grid)!
  assert.equal(ground.brick, undefined)
  assert.equal(snap(make('P2x2'), ground, grid).y, 0)
})
