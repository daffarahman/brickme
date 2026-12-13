import { test, expect, type Page } from '@playwright/test'
import type { Project } from '../src/model.ts'

function saved(page: Page): Promise<Project> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('brickme.project.1')!))
}
async function fresh(page: Page) {
  await page.goto('/')
  await expect(page.locator('#count')).toHaveText('284 bricks', { timeout: 25000 })
  await page.locator('#project').click()
  await page.locator('#new').click()
  await page.locator('#confirm').click()
  await expect(page.locator('#count')).toHaveText('0 bricks')
}
test('build, move, invalid drop, paint, save, reopen, delete and undo', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await fresh(page)
  const board = page.locator('#scene')
  const part = page.locator('[data-key=B2x2]')
  const pos = await board.boundingBox()
  const x = pos!.x + pos!.width / 2,
    y = pos!.y + pos!.height / 2 + (pos!.height / 33.7) * 0.875
  await part.dragTo(board, { targetPosition: { x: x - pos!.x, y: y - pos!.y } })
  await expect(page.locator('#count')).toHaveText('1 brick')
  expect((await saved(page)).bricks[0]).toMatchObject({ key: 'B2x2', x: 11, z: 11, y: 0 })
  await page.locator('.tabs button', { hasText: 'Plates' }).click()
  await page.locator('[data-key=P2x2]').click()
  await page.mouse.click(x, y - 24)
  const built = await saved(page)
  expect(built.bricks[1]).toMatchObject({ key: 'P2x2', x: 11, z: 11, y: 3 })
  await page.mouse.move(x, y - 31)
  await page.mouse.down()
  await page.mouse.move(x + 35, y)
  await page.mouse.move(pos!.x + 12, pos!.y + 20)
  await page.mouse.up()
  expect(await saved(page)).toEqual(built)
  await page.mouse.move(x, y - 31)
  await page.mouse.down()
  await page.mouse.move(x + 128, y, { steps: 3 })
  await page.mouse.up()
  const moved = await saved(page)
  expect(moved.bricks[1].y).toBe(0)
  await page.getByRole('button', { name: 'Blue', exact: true }).click()
  expect((await saved(page)).bricks[1].color).toBe('Blue')
  await page.keyboard.press('Delete')
  await expect(page.locator('#count')).toHaveText('1 brick')
  await page.locator('#undo').click()
  await page.reload()
  await expect(page.locator('#count')).toHaveText('2 bricks')
  await page.locator('#export').click()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#json').click()])
  expect(dl.suggestedFilename()).toMatch(/\.json$/)
  await page.locator('#file').setInputFiles(await dl.path())
  await page.locator('#confirm').click()
  expect((await saved(page)).bricks[1].color).toBe('Blue')
  expect(errors).toEqual([])
})

test('touch library, tap to build, rotate, duplicate and undo', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await fresh(page)
  await page.locator('#browse').tap()
  await page.locator('[data-key=B2x1]').tap()
  await expect(page.locator('aside')).toBeHidden()
  await page.locator('#rotate').tap()
  await page.touchscreen.tap(195, 480)
  expect((await saved(page)).bricks[0]).toMatchObject({ key: 'B2x1', turn: 1 })
  await page.locator('#duplicate').tap()
  await page.touchscreen.tap(260, 480)
  await expect(page.locator('#count')).toHaveText('2 bricks')
  await page.locator('#undo').tap()
  await expect(page.locator('#count')).toHaveText('1 brick')
  await page.close()
})

test('repeat placement, search, tile rejection and image export', async ({ page }) => {
  await fresh(page)
  const board = await page.locator('#scene').boundingBox()
  const x = board!.x + board!.width / 2
  const y = board!.y + board!.height / 2 + (board!.height / 33.7) * 0.875
  await page.locator('#search').fill('tile 2x2')
  await page.locator('[data-key=T2x2]').click()
  await page.mouse.click(x, y)
  await page.locator('#search').fill('brick 1x1')
  await page.locator('[data-key=B1x1]').click()
  await page.mouse.click(x, y - 7)
  await expect(page.locator('#notice')).toHaveText('Needs a stud to connect')
  await page.keyboard.down('Shift')
  await page.mouse.click(x + 125, y)
  await page.keyboard.up('Shift')
  await page.mouse.click(x + 175, y)
  await expect(page.locator('#count')).toHaveText('3 bricks')
  await page.locator('#export').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#png').click()])
  expect(file.suggestedFilename()).toMatch(/\.png$/)
  expect(await file.failure()).toBeNull()
})

test('a larger board is undoable and survives reopening', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await fresh(page)
  await page.locator('#board').click()
  await page.locator('[data-preset="96"]').click()
  await page.locator('#apply-board').click()
  await expect(page.locator('#board-size')).toHaveText('96 × 96')
  await page.locator('#undo').click()
  await expect(page.locator('#board-size')).toHaveText('24 × 24')
  await page.locator('#redo').click()
  await page.locator('.tabs button', { hasText: 'Modified' }).click()
  await expect(page.locator('[data-key=grille],[data-key=channel],[data-key=channel5]')).toHaveCount(0)
  await page.locator('#search').fill('channel')
  await expect(page.locator('.empty')).toHaveText('No matching parts')
  await page.locator('#search').fill('grille')
  await expect(page.locator('.part')).toHaveText(['Grille tile'])
  await page.locator('#search').clear()
  await page.locator('[data-key=frame]').click()
  await page.locator('#scene').click()
  const build = await saved(page)
  expect(build.size).toBe(96)
  expect(build.bricks[0].key).toBe('frame')
  await page.reload()
  await expect(page.locator('#board-size')).toHaveText('96 × 96')
  await expect(page.locator('#count')).toHaveText('1 brick')
  expect(errors).toEqual([])
})
async function handle(page: Page, edge: string) {
  const frame = (await page.locator('#board-outline').boundingBox())!
  const rect = (await page.locator('[data-edge=' + edge + ']').boundingBox())!
  const width = parseInt(await page.locator('#dimensions').innerText())
  return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, px: frame.width / width }
}
test('resize by dragging on a populated build, cancel, then apply a corner and undo', async ({ page }) => {
  await page.goto('/')
  await page.locator('#project').click()
  await page.locator('#resize').click()
  const east = await handle(page, 'e')
  await page.mouse.move(east.x, east.y)
  await page.mouse.down()
  await page.mouse.move(east.x - 12 * east.px, east.y)
  await expect(page.locator('#resize-hint')).toHaveText('Stopped at the edge of your build')
  await page.mouse.move(east.x + 3 * east.px, east.y)
  await expect(page.locator('#dimensions')).toHaveText('27 × 24')
  await page.mouse.up()
  await page.locator('#cancel-board').click()
  await expect(page.locator('#board-size')).toHaveText('24 × 24')
  await expect(page.locator('#undo')).toBeDisabled()
  await page.keyboard.press('g')
  const nw = await handle(page, 'nw')
  await page.mouse.move(nw.x, nw.y)
  await page.mouse.down()
  await page.mouse.move(nw.x - 2 * nw.px, nw.y - 3 * nw.px, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#dimensions')).toHaveText('26 × 27')
  await page.locator('#apply-board').click()
  const after = await saved(page)
  expect(after).toMatchObject({ size: 26, depth: 27 })
  await page.locator('#undo').click()
  const original = await saved(page)
  expect(original.bricks).toHaveLength(284)
  expect(after.bricks).toEqual(original.bricks.map((b) => ({ ...b, x: b.x + 2, z: b.z + 3 })))
  await page.locator('#redo').click()
  await page.reload()
  await expect(page.locator('#board-size')).toHaveText('26 × 27')
  await expect(page.locator('#count')).toHaveText('284 bricks')
  await page.keyboard.press('g')
  await page.locator('[data-edge=w]').press('ArrowLeft')
  await expect(page.locator('#dimensions')).toHaveText('27 × 27')
  await page.keyboard.press('Escape')
  await expect(page.locator('#board-size')).toHaveText('26 × 27')
})
test('phone can drag a corner, apply and build on a rectangular board', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await fresh(page)
  await page.locator('#board').tap()
  const { x, y, px } = await handle(page, 'se')
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: x + 3 * px, y: y + 5 * px, id: 1 }],
  })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await expect(page.locator('#dimensions')).toHaveText('27 × 29')
  await page.locator('#ground-color').tap()
  await page.locator('#ground-palette [aria-label=Sky]').tap()
  await page.locator('#apply-board').tap()
  await page.locator('#browse').tap()
  await page.locator('[data-key=B2x1]').tap()
  await page.touchscreen.tap(195, 480)
  expect(await saved(page)).toMatchObject({
    size: 27,
    depth: 29,
    ground: 'Sky',
    bricks: [{ key: 'B2x1', color: 'Red' }],
  })
  await page.reload()
  await page.locator('#board').tap()
  await expect(page.locator('#dimensions')).toHaveText('27 × 29')
  await expect(page.locator('#ground-palette [aria-label=Sky]')).toHaveAttribute('aria-pressed', 'true')
  await page.close()
})
test('ground color previews, cancels, applies, undoes, exports and resets separately from brick paint', async ({
  page,
}) => {
  await fresh(page)
  const original = await saved(page)
  const choose = async (paint: string) => {
    await page.locator('#ground-color').click()
    await page.locator('#ground-palette').getByRole('button', { name: paint, exact: true }).click()
  }
  await page.keyboard.press('g')
  await choose('Navy')
  await expect(page.locator('#ground-name')).toHaveText('Navy')
  expect(await saved(page)).toEqual(original)
  await page.locator('#cancel-board').click()
  await page.keyboard.press('g')
  await expect(page.locator('#ground-reset')).toHaveAttribute('aria-pressed', 'true')
  await choose('Tan')
  await page.locator('#apply-board').click()
  expect(await saved(page)).toEqual({ ...original, ground: 'Tan' })
  await page.locator('#undo').click()
  expect(await saved(page)).toEqual(original)
  await page.locator('#redo').click()
  await page.locator('#export').click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#json').click()])
  await page.locator('#board').click()
  await page.locator('#ground-color').click()
  await page.locator('#ground-reset').click()
  await page.locator('#apply-board').click()
  expect(await saved(page)).toEqual(original)
  await page.locator('#file').setInputFiles(await download.path())
  await page.locator('#confirm').click()
  expect(await saved(page)).toEqual({ ...original, ground: 'Tan' })
  await expect(page.locator('#color-name')).toHaveText('Red')
})
test('all eight handles remain reachable on narrow boards after rotating a phone', async ({
  browser,
  baseURL,
}) => {
  const page = await browser.newPage({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await fresh(page)
  await page.locator('#board').tap()
  await page.locator('[data-preset="96"]').tap()
  const west = await handle(page, 'w')
  await page.mouse.move(west.x, west.y)
  await page.mouse.down()
  await page.mouse.move(west.x + 93 * west.px, west.y)
  await page.mouse.up()
  await expect(page.locator('#dimensions')).toHaveText('8 × 96')
  await page.setViewportSize({ width: 844, height: 390 })
  await expect(page.locator('#board-editor')).toHaveClass(/landscape/)
  const handles = page.locator('.handle')
  await expect(handles).toHaveCount(8)
  for (const button of await handles.all()) {
    await expect(button).toBeInViewport({ ratio: 0.99 })
    expect(
      await button.evaluate((el) => {
        const r = el.getBoundingClientRect()
        return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === el
      }),
    ).toBe(true)
  }
  await page.locator('#apply-board').tap()
  expect(await saved(page)).toMatchObject({ size: 8, depth: 96 })
  await page.close()
})
test('repeat, multi-select, recolor, rotate, move, duplicate and delete in a single undo step', async ({
  page,
}) => {
  await fresh(page)
  const rect = (await page.locator('#scene').boundingBox())!
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2 + (rect.height / 33.7) * 0.875
  await page.locator('[data-key=B2x2]').click()
  await page.locator('#repeat').click()
  await page.mouse.click(x, y)
  await page.mouse.click(x + 104, y)
  await page.keyboard.press('Escape')
  await page.locator('#multi').click()
  await page.mouse.click(x, y - 21)
  await page.mouse.click(x + 104, y - 21)
  await expect(page.locator('#selection-info')).toHaveText('2 selected')
  await page.getByRole('button', { name: 'Blue', exact: true }).click()
  expect((await saved(page)).bricks.map((b) => b.color)).toEqual(['Blue', 'Blue'])
  await page.mouse.move(x, y - 21)
  await page.mouse.down()
  await page.mouse.move(x - 80, y + 12, { steps: 3 })
  await page.mouse.up()
  expect((await saved(page)).bricks[0].x).not.toBe(11)
  await page.locator('#rotate').click()
  expect((await saved(page)).bricks.map((b) => b.turn)).toEqual([1, 1])
  await page.locator('#duplicate').click()
  await page.mouse.click(x + 126, y)
  await expect(page.locator('#count')).toHaveText('4 bricks')
  await page.locator('#delete').click()
  await expect(page.locator('#count')).toHaveText('2 bricks')
  await page.locator('#undo').click()
  await expect(page.locator('#count')).toHaveText('4 bricks')
})
test('phone builds repeatedly from the shape groups on a 48-stud board', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await page.goto('/')
  await page.locator('#project').tap()
  await page.locator('#new').tap()
  await page.locator('[data-size="48"]').tap()
  await page.locator('#confirm').tap()
  await page.locator('#browse').tap()
  await page.locator('.tabs button', { hasText: 'Round' }).tap()
  await page.locator('[data-key=round2]').tap()
  await page.locator('#repeat').tap()
  await page.touchscreen.tap(164, 444)
  await page.touchscreen.tap(223, 444)
  await page.locator('#cancel-tool').tap()
  const build = await saved(page)
  expect(build.size).toBe(48)
  expect(build.bricks.map((b) => b.key)).toEqual(['round2', 'round2'])
  await page.close()
})
