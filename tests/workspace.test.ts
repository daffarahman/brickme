import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3, Ray } from 'three'
import { Grid, type Brick, library, catalog, readProject, rotate, type Project } from '../src/model.ts'
import { pick, snap } from '../src/picking.ts'
import {
  turnGroup,
  placeGroup,
  checkGroup,
  members,
  connected,
  copyBricks,
  regroup,
  setAside,
  placeCopy,
} from '../src/selection.ts'
import { guideFrame } from '../src/workplane.ts'
import { enclosed, visiblePart } from '../src/geometry.ts'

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
  for (const key of ['vent', 'grille', 'channel', 'channel5', 'window', 'door', 'flower', 'fence']) {
    assert.ok(!library.some((p) => p.key === key))
    const old = { name: 'Older build', bricks: [brick(key)] }
    assert.deepEqual(readProject(JSON.stringify(old)), old)
  }
  assert.ok(library.some((p) => p.key === 'grate'))
  assert.ok(library.some((p) => p.shape === 'curve') && library.some((p) => p.shape === 'ring'))
})
test('the guide expands during preview and follows the remaining model on all three axes', () => {
  const empty = new Grid([])
  const origin = guideFrame(empty)
  const first = brick('P2x2', -1, -1)
  const side = brick('B4x1', 132, -75, -4, 2)
  const small = new Grid([first])
  const preview = guideFrame(small, [side])
  assert.ok(preview.w > origin.w && preview.d > origin.d)
  assert.equal(preview.y, 0)
  assert.equal(small.get(132, -75, -4), undefined)
  const placed = new Grid([first, side])
  assert.deepEqual(guideFrame(placed), { x: -4, z: -78, w: 143, d: 82, y: -4 })
  assert.equal(placed.get(132, -75, -4), side)
  assert.equal(new Grid([first, side], 2).level, -4)
  assert.deepEqual(guideFrame(new Grid([first])), guideFrame(small))
  assert.deepEqual(guideFrame(empty), origin)
})
test('the entire work plane accepts placement and signed coordinates survive reopening', () => {
  const grid = new Grid([])
  const brickHit = pick(new Ray(new Vector3(-200.5, 40, 312.5), new Vector3(0, -1, 0)), grid)!
  const first = snap(brick('B1x1'), brickHit, grid)
  assert.deepEqual(first, brick('B1x1', -201, 312))
  grid.insert(first)
  const below = pick(new Ray(new Vector3(-200.5, -50, 312.5), new Vector3(0, 1, 0)), grid)!
  assert.equal(below.brick, first)
  const under = snap(brick('P1x1', 0, 0, 0, 2), below, grid)
  assert.deepEqual(under, brick('P1x1', -201, 312, -1, 2))
  assert.equal(grid.check(under), null)
  assert.equal(grid.check({ ...under, key: 'T1x1' }), 'Needs a stud to connect')
  grid.insert(under)
  assert.equal(pick(new Ray(new Vector3(-200.5, -50, 312.5), new Vector3(0, 1, 0)), grid)?.brick, under)
  assert.equal(pick(new Ray(new Vector3(-200.5, 50, 312.5), new Vector3(0, -1, 0)), grid)?.brick, first)
  assert.equal(grid.get(-201, 312, 0), first)
  const build = { name: 'Engine', bricks: [first, under] }
  assert.deepEqual(readProject(JSON.stringify(build)), build)
  assert.throws(() => readProject(JSON.stringify({ ...build, bricks: [first, under, under] })))
})
test('old board metadata is ignored while the brick layout and colors stay intact', () => {
  const before = { name: 'Track', bricks: [brick('P16x6', 72, 12)] }
  const legacy = { ...before, size: 96, depth: 24, ground: 'Navy' }
  assert.deepEqual(readProject(JSON.stringify(legacy)), before)
})
test('connected selection crosses studs and whole groups but stops at smooth faces and side walls', () => {
  const pieces = [
    brick('P2x1'),
    brick('B1x1', 0, 0, 1, 2),
    brick('T1x1', 0, 0, 4, 3),
    brick('B1x1', 0, 0, 5, 4),
    brick('B1x1', 1, 0, 1, 5),
    brick('B1x1', 2, 0, 1, 6),
    brick('P2x1', 5, 0, 4, 7),
  ]
  pieces[4].group = pieces[6].group = 3
  const selected = connected(pieces, new Grid(pieces), pieces[2])
  assert.deepEqual(selected.map((b) => b.id).sort(), [1, 2, 3, 5, 7])
})
test('group copies, shelf moves and regrouping keep independent identities', () => {
  const pair = [brick('B2x2'), brick('P2x2', 0, 0, 3, 2)]
  const group = regroup(pair, pair, true)
  const copy = copyBricks(group, group, 3).map((b) => ({ ...b, x: 12 }))
  const all = [...group, ...copy]
  assert.deepEqual(members(all, copy[1]), copy)
  const project: Project = { name: 'Train', bricks: all }
  const stored = setAside(project, group, 'Engine')
  assert.deepEqual(stored.bricks, copy)
  const reopened = readProject(JSON.stringify(stored))
  const source = reopened.shelf![0]
  const back = copyBricks(reopened.bricks, source.bricks, 3)
  const result = placeCopy(reopened, back, source)
  assert.equal(result.shelf, undefined)
  assert.deepEqual(members(result.bricks, back[1]), back)
  assert.equal(new Set(result.bricks.map((b) => b.id)).size, 4)
  assert.equal(project.bricks.length, 4)
  const joined = regroup(result.bricks, result.bricks, true)
  assert.equal(members(joined, joined[2]).length, 4)
  assert.ok(regroup(joined, joined, false).every((b) => !b.group))
  for (const shelf of [
    1,
    [{}],
    [{ name: 'x', bricks: [] }],
    [{ name: 'x', bricks: [{ ...pair[0], group: -1 }] }],
  ]) {
    assert.throws(() => readProject(JSON.stringify({ ...project, shelf })))
  }
})
test('a whole group can connect from below or overhang on either side of a stud', () => {
  const target = brick('B1x1', 0, 0, 0, 5)
  const grid = new Grid([target])
  const hit = { x: 0.5, z: 0.5, y: 0, side: 'y' as const, brick: target }
  const group = [brick('B2x1'), brick('P1x1', 1, 0, 3, 2)]
  const below = placeGroup(group, { ...hit, under: true }, grid)
  assert.equal(checkGroup(below, grid), null)
  assert.deepEqual(
    below.map((b) => b.y),
    [-3, 0],
  )
  const above = placeGroup(group, hit, grid)
  assert.deepEqual(
    above.map((b) => b.y),
    [3, 6],
  )
  assert.equal(checkGroup(above, grid), null)
  grid.insert(brick('B1x1', 1, 0, 0, 6))
  assert.equal(checkGroup(below, grid), 'Space occupied')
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
    brick('P1x1', 4, 4, -1, 7),
  ]
  assert.equal(enclosed(blocks[0], new Grid(blocks)), true)
  assert.equal(enclosed(blocks[0], new Grid(blocks, 3)), false)
  assert.equal(enclosed(blocks[0], new Grid(blocks, 6)), false)
  assert.equal(enclosed(blocks[0], new Grid(blocks, 7)), false)
})
