import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Ray } from 'three'
import {
  Grid,
  type Brick,
  library,
  catalog,
  resizeBoard,
  boardRect,
  cropBoard,
  recolorGround,
  readProject,
  rotate,
  type Project,
} from '../src/model.ts'
import { pick } from '../src/picking.ts'
import { cottage } from '../src/cottage.ts'
import { bounds, turnGroup, placeGroup, checkGroup } from '../src/selection.ts'
import { dragEdge, squarePreset } from '../src/board.ts'
import { enclosed, visiblePart, useDistantStuds } from '../src/geometry.ts'

const brick = (key: string, x = 0, z = 0, y = 0, id = 1): Brick => ({
  id,
  key,
  x,
  z,
  y,
  color: 'Blue',
  turn: 0,
})
test('general purpose catalog keeps old projects readable without listing props', () => {
  assert.equal(library.length, new Set(library.map((p) => p.key)).size)
  for (const p of library) assert.equal(catalog.get(p.key), p)
  assert.ok(library.every((p) => !['window', 'ladder', 'door', 'fence', 'flower'].includes(p.shape)))
  for (const key of ['vent', 'grille', 'channel', 'channel5']) {
    assert.ok(!library.some((p) => p.key === key))
    const old = { name: 'Older build', bricks: [brick(key)] }
    assert.deepEqual(readProject(JSON.stringify(old)), old)
  }
  assert.ok(library.some((p) => p.key === 'grate'))
  assert.ok(library.some((p) => p.shape === 'curve') && library.some((p) => p.shape === 'ring'))
  assert.deepEqual(readProject(JSON.stringify(cottage())), cottage())
})
test('resize centers builds, persists dimensions, and refuses to cut off an edge piece', () => {
  const before = cottage()
  const large = resizeBoard(before, 96)!
  assert.equal(large.bricks[0].x, before.bricks[0].x + 36)
  assert.deepEqual(readProject(JSON.stringify(large)), large)
  assert.deepEqual(resizeBoard(resizeBoard(large, 48)!, 24), before)
  const edge: Project = { ...large, bricks: [brick('B4x1', 92, 95)] }
  assert.equal(resizeBoard(edge, 48), undefined)
  assert.throws(() => readProject(JSON.stringify({ ...edge, size: 2048 })))
  assert.throws(() => readProject(JSON.stringify({ ...edge, size: 48 })))
  const grid = new Grid(edge.bricks, undefined, edge.size)
  assert.equal(grid.columns.size, 4)
  const contact = pick(new Ray(new Vector3(95.5, 30, 95.5), new Vector3(0, -1, 0)), grid)
  assert.equal(contact!.brick, edge.bricks[0])
})
test('edges snap to studs and clamp to the model without shifting the opposite side', () => {
  const start = { x: 0, z: 0, w: 24, d: 24 }
  const occupied = bounds([brick('B2x1', 4, 6), brick('B4x1', 16, 18)])
  assert.deepEqual(dragEdge(start, 'w', -3.6, 5, occupied), { x: -4, z: 0, w: 28, d: 24 })
  assert.deepEqual(dragEdge(start, 'nw', 18, 19, occupied), { x: 4, z: 6, w: 20, d: 18 })
  assert.deepEqual(dragEdge(start, 'se', -40, -32, occupied), { x: 0, z: 0, w: 20, d: 19 })
  assert.deepEqual(dragEdge(start, 'sw', -300, 300), { x: -72, z: 0, w: 96, d: 96 })
  const expanded = dragEdge(start, 'nw', -30, -30)
  assert.deepEqual(dragEdge(expanded, 'se', -100, -100), { x: -30, z: -30, w: 8, d: 8 })
  assert.equal(squarePreset(start, 12, occupied), undefined)
  assert.deepEqual(squarePreset(start, 16, occupied), { x: 4, z: 4, w: 16, d: 16 })
})
test('rectangular resizing keeps the far corner playable, including after saving', () => {
  const before = { name: 'Rectangle', bricks: [brick('B2x1', 22, 23)] }
  const rect = dragEdge(boardRect(before), 'nw', 5, -11)
  const project = cropBoard(before, rect)!
  assert.equal(project.size, 19)
  assert.equal(project.depth, 35)
  assert.deepEqual(readProject(JSON.stringify(project)), project)
  assert.deepEqual(project.bricks[0], brick('B2x1', 17, 34))
  const grid = new Grid(project.bricks, undefined, project.size, project.depth)
  const hit = pick(new Ray(new Vector3(18.5, 30, 34.5), new Vector3(0, -1, 0)), grid)
  assert.equal(hit!.brick, project.bricks[0])
  assert.equal(grid.check(brick('B2x1', 17, 34, 3)), null)
  assert.equal(grid.check(brick('B1x1', 19, 34)), 'Outside the baseplate')
  assert.equal(grid.check(brick('B1x1', 18, 35)), 'Outside the baseplate')
  assert.equal(cropBoard(before, { ...rect, d: 34 }), undefined)
  assert.deepEqual(before.bricks[0], brick('B2x1', 22, 23))
  for (const depth of [7, 12.5, 97])
    assert.throws(() => readProject(JSON.stringify({ ...before, bricks: [], depth })))
})
test('ground paint is independent of brick colors and persists across resizing and project files', () => {
  const before = cottage()
  const painted = recolorGround(before, 'Sky')
  assert.equal(painted.bricks, before.bricks)
  assert.equal(recolorGround(painted, 'Sky'), painted)
  const large = resizeBoard(painted, 96)!
  assert.equal(readProject(JSON.stringify(large)).ground, 'Sky')
  assert.deepEqual(recolorGround(painted), before)
  assert.equal(readProject(JSON.stringify(before)).ground, undefined)
  for (const ground of ['unknown', 'constructor', null, []])
    assert.throws(() => readProject(JSON.stringify({ ...before, ground })))
})
test('open frames, rings and quarter turns of corner pieces keep holes open', () => {
  let corner = brick('elbow', 6, 6)
  for (const [x, z] of [
    [7, 7],
    [7, 6],
    [6, 6],
    [6, 7],
  ]) {
    const grid = new Grid([corner])
    assert.equal(grid.get(x, z, 0), undefined)
    assert.equal(grid.check(brick('B1x1', x, z)), null)
    assert.equal(grid.check(brick('B1x1', x, z, 3)), 'Needs a stud to connect')
    assert.equal(
      pick(new Ray(new Vector3(x + 0.5, 10, z + 0.5), new Vector3(0, -1, 0)), grid)!.brick,
      undefined,
    )
    corner = rotate(corner)
  }
  for (const key of ['ring4', 'frame']) {
    const grid = new Grid([brick(key)])
    assert.equal(grid.check(brick('B2x2', 1, 1)), null)
    assert.equal(grid.check(brick('B2x2', 0, 1)), 'Space occupied')
  }
})
test('only actual studs attach and affect culling on modified plates', () => {
  const p = brick('ends')
  const grid = new Grid([p])
  assert.equal(grid.check(brick('P1x1', 1, 0, 1)), 'Needs a stud to connect')
  assert.equal(grid.check(brick('P1x1', 0, 0, 1)), null)
  grid.insert(brick('B1x1', 0, 0, 1))
  assert.equal(visiblePart(p, grid).studs, true)
  grid.insert(brick('B1x1', 3, 0, 1))
  assert.equal(visiblePart(p, grid).studs, false)
})
test('group transforms preserve offsets, support and collision checks', () => {
  const group = [brick('B2x1', 2, 3, 0), brick('P1x1', 3, 3, 3, 2), brick('B1x1', 4, 4, 0, 3)]
  let turns = group
  for (let i = 0; i < 4; i++) turns = turnGroup(turns)
  assert.deepEqual(turns, group)
  const grid = new Grid([])
  const placed = placeGroup(group, { x: 11.5, z: 13, y: 0, side: 'y' }, grid)
  assert.equal(checkGroup(placed, grid), null)
  assert.deepEqual(
    placed.map((b) => [b.x, b.z, b.y]),
    [
      [10, 12, 0],
      [11, 12, 3],
      [12, 13, 0],
    ],
  )
  grid.insert(brick('B1x1', 12, 13))
  assert.equal(checkGroup(placed, grid), 'Space occupied')
})
test('a fully enclosed brick is drawn again when a side or the roof comes off', () => {
  const blocks = [
    brick('B1x1', 4, 4),
    brick('B1x1', 4, 5, 0, 2),
    brick('B1x1', 4, 3, 0, 3),
    brick('B1x1', 3, 4, 0, 4),
    brick('B1x1', 5, 4, 0, 5),
    brick('P1x1', 4, 4, 3, 6),
  ]
  assert.equal(enclosed(blocks[0], new Grid(blocks)), true)
  assert.equal(enclosed(blocks[0], new Grid(blocks, 3)), false)
  assert.equal(enclosed(blocks[0], new Grid(blocks, 6)), false)
  assert.equal(useDistantStuds(4, true), true)
  assert.equal(useDistantStuds(18, true), false)
})
