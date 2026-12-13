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
