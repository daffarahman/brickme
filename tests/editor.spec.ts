import { test, expect, type Page } from '@playwright/test'
import type { Project } from '../src/model.ts'

function saved(page: Page): Promise<Project> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('brickme.project.1')!))
}
async function fresh(page: Page) {
  await page.goto('/')
  await expect(page.locator('#count')).toHaveText('0 bricks', { timeout: 25000 })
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
    y = pos!.y + pos!.height / 2
  await part.dragTo(board, { targetPosition: { x: x - pos!.x, y: y - pos!.y } })
  await expect(page.locator('#count')).toHaveText('1 brick')
  expect((await saved(page)).bricks[0]).toMatchObject({ key: 'B2x2', x: -1, z: -1, y: 0 })
  await page.locator('.tabs button', { hasText: 'Plates' }).click()
  await page.locator('[data-key=P2x2]').click()
  await page.mouse.click(x, y - 24)
  const built = await saved(page)
  expect(built.bricks[1]).toMatchObject({ key: 'P2x2', x: -1, z: -1, y: 3 })
  await page.mouse.move(x, y - 31)
  await page.mouse.down()
  await page.mouse.move(x + 35, y)
  await page.mouse.move(pos!.x - 12, pos!.y + 20)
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
  const y = board!.y + board!.height / 2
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

test('search and place on a hidden grid, then reopen', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await fresh(page)
  await page.locator('#grid').click()
  await expect(page.locator('#grid')).toHaveAttribute('aria-pressed', 'false')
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
  expect(build).not.toHaveProperty('size')
  expect(build.bricks[0].key).toBe('frame')
  await page.reload()
  await expect(page.locator('#count')).toHaveText('1 brick')
  expect(errors).toEqual([])
})
test('build underneath, group, store, reopen and combine three sections', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await fresh(page)
  const rect = (await page.locator('#scene').boundingBox())!
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  const brick = page.locator('[data-key=B2x2]')
  await brick.click()
  await page.mouse.click(x, y)
  await brick.click()
  await expect(page.locator('#above,#below')).toHaveCount(0)
  await page.mouse.move(x - 192, y + 70)
  await page.mouse.down()
  await page.mouse.move(x - 192, y - 57, { steps: 8 })
  await page.mouse.up()
  await page.mouse.click(x, y)
  expect((await saved(page)).bricks.map((b) => b.y)).toEqual([0, -3])
  await page.mouse.dblclick(x, y - 10)
  await expect(page.locator('#selection-info')).toHaveText('2 selected')
  await page.locator('#group').click()
  await page.keyboard.press('Escape')
  await page.mouse.click(x, y - 10)
  await expect(page.locator('#selection-info')).toHaveText('2 grouped')
  await page.locator('#set-aside').click()
  await page.locator('#title-input').fill('Engine')
  await page.locator('#confirm').click()
  await expect(page.locator('#count')).toHaveText('0 bricks')
  await page.getByRole('button', { name: 'Blue', exact: true }).click()
  await brick.click()
  await page.mouse.click(x, y)
  await page.locator('#shelf').click()
  await page.locator('#store-all').click()
  await page.locator('#title-input').fill('Cab')
  await page.locator('#confirm').click()
  await page.reload()
  await expect(page.locator('#shelf-count')).toHaveText('2')
  await page.locator('#search').fill('plate 8x4')
  await page.locator('[data-key=P8x4]').click()
  await page.mouse.click(x, y)
  const recall = async (name: string) => {
    await page.locator('#shelf').click()
    await page.locator('#shelf-list button', { hasText: name }).click()
  }
  await recall('Engine')
  await page.keyboard.press('Escape')
  expect((await saved(page)).shelf).toHaveLength(2)
  await recall('Engine')
  await page.mouse.click(x - 42, y - 18)
  await recall('Cab')
  await page.mouse.click(x + 42, y + 5)
  const train = await saved(page)
  expect(train.shelf).toBeUndefined()
  expect(train.bricks.map((b) => b.y)).toEqual([0, 4, 1, 1])
  await page.locator('#undo').click()
  expect((await saved(page)).shelf![0].name).toBe('Cab')
  await page.locator('#redo').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+g')
  await page.reload()
  await page.mouse.click(x, y)
  await expect(page.locator('#selection-info')).toHaveText('4 grouped')
  await page.locator('#ungroup').click()
  expect((await saved(page)).bricks.every((b) => b.group === undefined)).toBe(true)
  expect(errors).toEqual([])
})
test('parking and snapping a group below on a phone', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await fresh(page)
  const rect = (await page.locator('#scene').boundingBox())!
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  const addBrick = async (offset: number) => {
    await page.locator('#browse').tap()
    await page.locator('[data-key=B4x2]').tap()
    await page.touchscreen.tap(x, y + offset)
  }
  await addBrick(0)
  await addBrick(-12)
  await page.locator('#multi').tap()
  await page.locator('#select-all').tap()
  await page.locator('#group').tap()
  await page.locator('#set-aside').tap()
  await page.locator('#confirm').tap()
  await addBrick(0)
  await page.locator('#shelf').tap()
  await page.locator('#shelf-list button').tap()
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: 48, y: y + 70, id: 1 }],
  })
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: 48, y: y - 60, id: 1 }],
  })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await page.touchscreen.tap(x, y)
  expect((await saved(page)).bricks.map((b) => b.y)).toEqual([0, -6, -3])
  await page.close()
})
test('blank workspace, legacy files, shelf export and invalid placements', async ({ page }) => {
  await fresh(page)
  await expect(page.locator('#files button')).toHaveText(['New build', 'Rename build', 'Open build'])
  const model = {
    name: 'Stack',
    bricks: [
      { id: 1, key: 'B2x2', x: 12, z: 12, y: 0, turn: 0, color: 'Blue' },
      { id: 2, key: 'round2', x: 12, z: 12, y: 3, turn: 0, color: 'Lime' },
    ],
  }
  const old = { ...model, ground: 'Sky', size: 48 }
  await page.locator('#file').setInputFiles({
    name: 'Old.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(old)),
  })
  await page.locator('#confirm').click()
  expect(await saved(page)).toEqual(model)
  await page.locator('#shelf').click()
  await page.locator('#store-all').click()
  await page.locator('#confirm').click()
  await page.locator('#export').click()
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#json').click()])
  await page.locator('#file').setInputFiles(await file.path())
  await page.locator('#confirm').click()
  const stored = await saved(page)
  expect(stored.shelf![0].bricks).toHaveLength(2)
  await page.locator('#search').fill('tile 4x4')
  await page.locator('[data-key=T4x4]').click()
  await page.locator('#scene').click()
  await page.locator('#shelf').click()
  await page.locator('#shelf-list button').click()
  await page.locator('#scene').click()
  expect((await saved(page)).shelf).toEqual(stored.shelf)
})
test('repeat, multi-select, recolor, rotate, move, duplicate and delete in a single undo step', async ({
  page,
}) => {
  await fresh(page)
  const rect = (await page.locator('#scene').boundingBox())!
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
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
  expect((await saved(page)).bricks[0].x).not.toBe(-1)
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
test('phone builds repeatedly from shape groups outside the initial grid', async ({ browser, baseURL }) => {
  const page = await browser.newPage({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await page.goto('/')
  await page.locator('#project').tap()
  await page.locator('#new').tap()
  await page.locator('#confirm').tap()
  await page.locator('#browse').tap()
  await page.locator('.tabs button', { hasText: 'Round' }).tap()
  await page.locator('[data-key=round2]').tap()
  await page.locator('#repeat').tap()
  await page.touchscreen.tap(30, 550)
  await page.touchscreen.tap(360, 550)
  await page.locator('#cancel-tool').tap()
  const build = await saved(page)
  expect(Math.abs(build.bricks[0].x - build.bricks[1].x)).toBeGreaterThan(20)
  expect(build.bricks.map((b) => b.key)).toEqual(['round2', 'round2'])
  await page.close()
})
