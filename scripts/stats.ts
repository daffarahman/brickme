import { cottage } from '../src/cottage.ts'
import { Grid, partOf, type Brick, type Part } from '../src/model.ts'
import { geometry, basePart, visiblePart } from '../src/geometry.ts'

function triangles(part: Part) {
  return geometry(part).index!.count / 3
}
function measure(bricks: Brick[]) {
  const grid = new Grid(bricks)
  const batches = new Set<string>()
  let hidden = 0
  let total = triangles(basePart) + 2 // one quad for the contact shadow
  for (const b of bricks) {
    const shape = visiblePart(b, grid)
    if (shape !== partOf(b)) hidden += shape.w * shape.d
    batches.add(shape.key)
    total += triangles(shape)
  }
  return {
    pieces: bricks.length,
    designs: new Set(bricks.map((b) => b.key)).size,
    skippedStuds: hidden,
    brickBatches: batches.size,
    mainPassTriangles: total,
  }
}

const stack: Brick[] = []
for (let y = 0; y < 24; y += 3) {
  for (let x = 0; x < 24; x++) {
    for (let z = 0; z < 24; z++) {
      stack.push({
        key: 'B1x1',
        id: stack.length + 1,
        x,
        z,
        y,
        turn: 0,
        color: (x + z) % 2 === 0 ? 'Red' : 'Blue',
      })
    }
  }
}
console.table({ 'Sunny Cottage': measure(cottage().bricks), '8 layers of 1x1 bricks': measure(stack) })
