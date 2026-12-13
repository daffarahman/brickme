import { type Brick, type Paint, type Project } from './model.ts'

// The example is built from the same library parts as a blank project.
export function cottage(): Project {
  const bricks: Brick[] = []
  function put(key: string, color: Paint, x: number, z: number, y: number, turn = 0) {
    bricks.push({ id: bricks.length + 1, key, x, z, y, color, turn })
  }
  function block(type: 'B' | 'P' | 'T', color: Paint, x: number, z: number, y: number, w: number, d = 1) {
    put(type + Math.max(w, d) + 'x' + Math.min(w, d), color, x, z, y, w < d ? 1 : 0)
  }
  function row(
    type: 'B' | 'P' | 'T',
    color: Paint,
    x: number,
    z: number,
    y: number,
    length: number,
    axisZ = false,
  ) {
    let i = 0
    while (i < length) {
      const size = Math.min(i === 0 && y % 2 === 1 ? 3 : 4, length - i)
      block(type, color, x + (axisZ ? 0 : i), z + (axisZ ? i : 0), y, axisZ ? 1 : size, axisZ ? size : 1)
      i += size
    }
  }
  // Walls, recessed glazing, and the front step.
  for (let y = 0; y < 18; y += 3) {
    const wall = y === 0 ? 'Tan' : 'Yellow'
    row('B', wall, 3, 5, y, 13)
    row('B', wall, 3, 6, y, 8, true)
    if (y === 0 || y === 3 || y === 15) row('B', wall, 15, 6, y, 8, true)
    else {
      row('B', wall, 15, 6, y, 3, true)
      row('B', wall, 15, 12, y, 2, true)
    }
    for (const x of [3, 11]) {
      if (y === 0 || y === 3 || y === 15) row('B', wall, x, 14, y, 5)
      else for (const dx of [0, 4]) put('B1x1', wall, x + dx, 14, y)
    }
  }
  for (const x of [4, 12]) {
    put('window', 'White', x, 14, 6)
    block('B', 'Tan', x, 15, 0, 3)
    block('P', 'Brown', x, 15, 3, 3)
    block('P', 'Green', x, 15, 4, 3)
    for (let dx = 0; dx < 3; dx++) put('flower', dx === 1 ? 'White' : 'Red', x + dx, 15, 5)
  }
  put('window', 'White', 15, 9, 6, 1)
  put('door', 'Blue', 8, 14, 3)
  block('B', 'Cloud', 8, 14, 0, 3)
  block('P', 'Gray', 8, 15, 0, 3, 2)
  block('P', 'Cloud', 8, 15, 1, 3)
  block('T', 'Cloud', 8, 15, 2, 3)
  block('T', 'Cloud', 8, 16, 1, 3)
  for (const z of [17, 19, 21, 23]) block('T', 'Cloud', 8, z, 0, 3)
  for (const z of [18, 20, 22]) {
    block('T', 'Cloud', 8, z, 0, 1)
    block('T', 'Gray', 9, z, 0, 2)
  }
  // White cornice and stepped red gable. A pair of plates makes each step.
  for (const z of [5, 14]) row('P', 'White', 3, z, 18, 13)
  for (const x of [3, 15]) row('P', 'White', x, 6, 18, 8, true)
  for (let level = 0; level < 7; level++) {
    const y = 19 + level * 2
    const left = 2 + level,
      right = 16 - level
    for (let dy = 0; dy < 2; dy++) {
      for (const z of [4, 8, 12]) {
        if (level === 6) block('P', 'Red', left, z, y + dy, 3, 4)
        else for (const x of [left, right - 1]) block('P', 'Red', x, z, y + dy, 2, 4)
      }
      if (level < 5) {
        row('P', 'Yellow', left + 2, 5, y + dy, right - left - 3)
        if (level === 0 || level === 4) row('P', 'Yellow', left + 2, 14, y + dy, right - left - 3)
        else {
          row('P', 'Yellow', left + 2, 14, y + dy, 3 - level)
          row('P', 'Yellow', 11, 14, y + dy, 3 - level)
        }
      }
    }
  }
  put('attic', 'White', 8, 14, 21)
  for (const z of [4, 10]) block('P', 'Red', 9, z, 33, 1, 6)
  for (const z of [4, 10]) block('P', 'Red', 9, z, 34, 1, 6)
  // A narrow chimney on the far roof slope.
  for (let y = 27; y < 36; y += 3) block('B', 'Brown', 13, 6, y, 1, 2)
  block('P', 'Slate', 13, 6, 36, 1, 2)
  // Garden tree, with an interlocking canopy.
  for (let y = 0; y < 12; y += 3) block('B', 'Brown', 19, 10, y, 2, 2)
  block('B', 'Brown', 18, 10, 12, 4, 2)
  for (const [w, d, x, z, y, color] of [
    [4, 6, 18, 8, 15, 'Green'],
    [6, 4, 17, 9, 18, 'Leaf'],
    [4, 1, 18, 8, 18, 'Green'],
    [4, 1, 18, 13, 18, 'Leaf'],
    [4, 4, 18, 9, 21, 'Leaf'],
    [1, 2, 17, 10, 21, 'Green'],
    [1, 2, 22, 10, 21, 'Leaf'],
    [2, 1, 19, 13, 21, 'Lime'],
    [2, 4, 19, 9, 24, 'Lime'],
    [1, 2, 18, 10, 24, 'Leaf'],
    [1, 2, 21, 10, 24, 'Leaf'],
    [2, 2, 19, 10, 27, 'Leaf'],
  ] as const)
    block('B', color, x, z, y, w, d)
  for (const [x, z] of [
    [2, 20],
    [16, 20],
    [20, 16],
    [2, 16],
  ])
    put('fence', 'White', x, z, 0, z === 16 ? 1 : 0)
  for (const [x, z] of [
    [4, 18],
    [5, 18],
    [14, 18],
    [15, 18],
    [18, 14],
    [19, 14],
    [6, 21],
    [17, 16],
    [2, 12],
  ]) {
    put('round', 'Leaf', x, z, 0)
    put('flower', (['Red', 'White', 'Pink', 'Yellow'] as const)[(x + z) % 4], x, z, 3)
  }
  return { name: 'Sunny Cottage', bricks }
}
