import './style.css'
import './resize.css'
import { boardEditor } from './resize.ts'
import { palette } from './palette.ts'
import {
  createIcons,
  ChevronDown,
  FilePlus,
  Pencil,
  FolderOpen,
  House,
  CloudCheck,
  Undo2,
  Redo2,
  CircleQuestionMark,
  Download,
  FileBox,
  Image,
  PanelLeftClose,
  Search,
  Pipette,
  PanelLeftOpen,
  SquareDashedMousePointer,
  Repeat2,
  Scaling,
  MousePointer2,
  Hand,
  RotateCw,
  PaintBucket,
  Copy,
  Trash2,
  Box,
  Grid3x3,
  Minus,
  Plus,
  Scan,
  X,
  Blocks,
  Check,
} from 'lucide'
import {
  Grid,
  SIZE,
  boardSizes,
  resizeBoard,
  type BoardSize,
  categories,
  colors,
  library,
  partOf,
  readProject,
  type Paint,
  type Part,
  type Brick,
  type Project,
  type Category,
} from './model.ts'
import { cottage } from './cottage.ts'
import { Studio } from './scene.ts'
import { turnGroup, placeGroup, checkGroup } from './selection.ts'
import { pick } from './picking.ts'

const $ = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T
const canvas = $<HTMLCanvasElement>('scene')
canvas.addEventListener('rendererror', () => {
  $('unsupported').hidden = false
  $('unsupported').textContent =
    'The 3D view could not start on this GPU. Try another browser. You can still export your build file.'
})
const search = $<HTMLInputElement>('search')
const catalog = document.querySelector<HTMLElement>('.catalog')!
const dialog = $<HTMLDialogElement>('dialog')
const mobile = matchMedia('(max-width:760px),(max-height:520px)')
const savedKey = 'brickme.project.1'
function load() {
  try {
    const raw = localStorage.getItem(savedKey)
    if (raw) return readProject(raw)
  } catch {
    $('saved').hidden = true
  }
  return cottage()
}
let project: Project = load()
let grid: Grid
let paint: Paint = 'Red'
let category: Category = 'Bricks'
let selected: Brick[] = []
let pending: Brick[] = []
let repeat = false
let tool = 'select'
let nextId = project.bricks.length + 1
const undo: Project[] = [],
  redo: Project[] = []
const pressed = (e: Element, on: boolean) => e.setAttribute('aria-pressed', String(on))
let timer = 0
function notice(text: string) {
  $('notice').textContent = text
  $('notice').classList.add('show')
  clearTimeout(timer)
  timer = window.setTimeout(() => $('notice').classList.remove('show'), 1800)
}
function start() {
  try {
    return new Studio(canvas)
  } catch (err) {
    $('unsupported').hidden = false
    throw err
  }
}
const studio = start()
const resizer = boardEditor(studio, (build) => commit(build))
studio.onView = () => {
  resizer.layout()
  $('cube').style.transform = 'rotateX(' + -studio.tilt + 'rad) rotateY(' + -studio.yaw + 'rad)'
  $('percent').textContent = Math.round(studio.zoom * 100) + '%'
}
studio.view()

function renderModel(reuseGeometry = false) {
  $('name').textContent = project.name
  $('count').textContent = project.bricks.length + ' brick' + (project.bricks.length === 1 ? '' : 's')
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  studio.setGround(project.ground)
  if (reuseGeometry) return
  grid = new Grid(project.bricks, undefined, project.size, project.depth)
  $('board-size').textContent = grid.size + ' × ' + grid.depth
  studio.sync(project.bricks, grid)
}
function refreshTool() {
  const inHand = pending.length > 0
  for (const mode of ['select', 'multi', 'paint', 'sample', 'pan', 'delete', 'duplicate', 'rotate']) {
    pressed($(mode), mode === tool && !inHand)
  }
  canvas.style.cursor = inHand
    ? 'crosshair'
    : tool === 'pan'
      ? 'grab'
      : tool === 'select'
        ? 'default'
        : 'crosshair'
  $('placing').hidden = !inHand && tool !== 'multi' && selected.length < 2
  $('repeat').hidden = !inHand
  pressed($('repeat'), repeat)
  $('selection-info').textContent = inHand
    ? (pending.length === 1 ? partOf(pending[0]).label : pending.length + ' bricks') +
      ' · ' +
      (repeat ? 'Repeat on' : 'Tap to place')
    : selected.length
      ? selected.length + ' selected'
      : 'Tap bricks to select'
  catalog
    .querySelectorAll('button')
    .forEach((b) => pressed(b, pending.length === 1 && b.dataset.key === pending[0].key))
  studio.mark(selected)
}
function choose(key: string) {
  selected = []
  pending = [{ id: nextId, key, x: 0, z: 0, y: 0, color: paint, turn: 0 }]
  tool = 'select'
  document.body.classList.remove('drawer')
  refreshTool()
}
// Only draw visible library pages. Cache recently viewed thumbnails so
// revisiting a tab doesn't allocate another WebGL drawing buffer.
const thumbs = new Map<string, HTMLCanvasElement>()
let stale = false
function showParts(preserveScroll = false) {
  if (mobile.matches && !document.body.classList.contains('drawer')) {
    stale = true
    return
  }
  stale = false
  const top = preserveScroll ? catalog.scrollTop : 0
  const query = search.value
    .trim()
    .toLowerCase()
    .replace(/[×*]/g, 'x')
    .replace(/\s+/g, '')
    .replace(/(brick|plate|tile)s/, '$1')
  const shown = library.filter((p) => {
    if (!query) return p.category === category
    const family = p.category.toLowerCase().replace(/s$/, '')
    const label = p.label.toLowerCase().replace(' × ', 'x').replace(/\s+/g, '')
    return [label, p.w + 'x' + p.d, p.d + 'x' + p.w, p.shape].some((term) => (family + term).includes(query))
  })
  catalog.replaceChildren()
  const missing: Part[] = [],
    outputs: HTMLCanvasElement[] = []
  for (const p of shown) {
    const item = document.createElement('button')
    item.className = 'part'
    item.dataset.key = p.key
    item.title = p.category.replace(/s$/, '') + ' ' + p.label
    pressed(item, pending.length === 1 && p.key === pending[0].key)
    const key = paint + '/' + p.key
    let thumb = thumbs.get(key)
    if (!thumb) {
      thumb = document.createElement('canvas')
      thumb.setAttribute('aria-hidden', 'true')
      outputs.push(thumb)
      missing.push(p)
    }
    thumbs.delete(key)
    thumbs.set(key, thumb)
    const label = query && ['Bricks', 'Plates', 'Tiles'].includes(p.category) ? item.title : p.label
    item.append(thumb, label)
    catalog.append(item)
  }
  if (shown.length === 0) catalog.innerHTML = '<p class="empty">No matching parts</p>'
  studio.thumbnails(missing, paint, outputs)
  while (thumbs.size > 48) thumbs.delete(thumbs.keys().next().value!)
  catalog.scrollTop = top
  document.querySelectorAll('.tabs button').forEach((b) => pressed(b, !query && b.textContent === category))
}
function showPalette() {
  $('mobile-color').style.setProperty('--swatch', colors[paint])
  $('color-name').textContent = paint
  selectBrickColor(paint)
}
for (const cat of categories) {
  const tab = document.createElement('button')
  tab.textContent = cat
  tab.onclick = () => {
    category = cat
    search.value = ''
    showParts()
  }
  document.querySelector('.tabs')!.append(tab)
}
const selectBrickColor = palette($('brick-palette'), (color) => {
  paint = color
  for (const b of pending) b.color = paint
  showPalette()
  document.body.classList.remove('drawer')
  showParts(true)
  if (selected.length && (tool === 'select' || tool === 'multi')) recolor(selected)
})
createIcons({
  icons: {
    ChevronDown,
    FilePlus2: FilePlus,
    Pencil,
    FolderOpen,
    House,
    CloudCheck,
    Undo2,
    Redo2,
    CircleHelp: CircleQuestionMark,
    Download,
    FileBox,
    Image,
    PanelLeftClose,
    Search,
    Pipette,
    PanelLeftOpen,
    SquareDashedMousePointer,
    Repeat2,
    Scaling,
    MousePointer2,
    Hand,
    RotateCw,
    PaintBucket,
    Copy,
    Trash2,
    Box,
    Grid3x3,
    Minus,
    Plus,
    Scan,
    X,
    Blocks,
    Check,
  },
})
search.oninput = () => showParts()
renderModel()
studio.reset()
showPalette()
showParts()
refreshTool()

function save() {
  try {
    localStorage.setItem(savedKey, JSON.stringify(project))
    $('saved').hidden = false
  } catch {
    $('saved').hidden = true
    notice('Storage full or unavailable. Export to keep this build.')
  }
}
function commit(after: Project, focus: Brick[] = [], record = true) {
  if (record) {
    undo.push(project)
    if (undo.length > 80) undo.shift()
    redo.length = 0
  }
  // A ground recolor or rename leaves the grid, brick batches and shadow map intact.
  const reuseGeometry =
    project.bricks === after.bricks && project.size === after.size && project.depth === after.depth
  project = after
  selected = focus
  pending = []
  nextId = project.bricks.reduce((n, b) => Math.max(n, b.id + 1), 1)
  renderModel(reuseGeometry)
  refreshTool()
  save()
}
function update(list: Brick[]) {
  const byId = new Map(list.map((b) => [b.id, b]))
  commit({ ...project, bricks: project.bricks.map((b) => byId.get(b.id) ?? b) }, list)
}
function recolor(list: Brick[]) {
  if (list.some((b) => b.color !== paint)) update(list.map((b) => ({ ...b, color: paint })))
}
function remove(list: Brick[]) {
  const ids = new Set(list.map((b) => b.id))
  commit({ ...project, bricks: project.bricks.filter((b) => !ids.has(b.id)) })
}
function historyStep(back: boolean) {
  cancelGesture()
  const dest = (back ? undo : redo).pop()
  if (!dest) return
  ;(back ? redo : undo).push(project)
  tool = 'select'
  commit(dest, [], false)
}
function clear() {
  cancelGesture()
  tool = 'select'
  pending = []
  selected = []
  repeat = false
  refreshTool()
}
function rotateSelection(list: Brick[]) {
  const turned = turnGroup(list)
  const remaining = new Grid(project.bricks, new Set(list.map((b) => b.id)), project.size, project.depth)
  const error = checkGroup(turned, remaining)
  if (error) notice(error)
  else update(turned)
}
function duplicate(list: Brick[]) {
  selected = []
  pending = list.map((b, i) => ({ ...b, id: nextId + i }))
  tool = 'select'
  refreshTool()
}
function activate(mode: string) {
  if (mode === 'rotate' && pending.length) {
    pending = turnGroup(pending)
    if (lastPos) preview(lastPos)
    return
  }
  if (selected.length) {
    if (mode === 'delete') {
      remove(selected)
      return
    }
    if (mode === 'rotate') {
      rotateSelection(selected)
      return
    }
    if (mode === 'duplicate') {
      duplicate(selected)
      return
    }
  }
  if (mode === 'multi' && !pending.length) {
    tool = 'multi'
    refreshTool()
    return
  }
  clear()
  tool = mode
  refreshTool()
}
for (const id of ['select', 'multi', 'rotate', 'pan', 'paint', 'sample', 'duplicate', 'delete']) {
  $(id).onclick = () => activate(tool === id && id !== 'select' ? 'select' : id)
}
$('cancel-tool').onclick = clear
$('repeat').onclick = () => {
  repeat = !repeat
  refreshTool()
}
$('undo').onclick = () => historyStep(true)
$('redo').onclick = () => historyStep(false)
$('reset').onclick = () => studio.reset()
$('percent').onclick = () => {
  studio.zoom = 1
  studio.view()
}
$('in').onclick = () => studio.magnify(1.2)
$('out').onclick = () => studio.magnify(1 / 1.2)
$('cube')
  .querySelectorAll('button')
  .forEach((btn) => {
    btn.onclick = () => {
      const yaw = btn.dataset.yaw
      studio.yaw = yaw === 'top' ? 0 : (Number(yaw) * Math.PI) / 180
      studio.tilt = yaw === 'top' ? Math.PI / 2 - 0.00001 : 0.14
      studio.view()
    }
  })
$('expand').onclick = () => document.body.classList.remove('collapsed')
$('collapse').onclick = () => {
  document.body.classList.remove('drawer')
  if (!mobile.matches) document.body.classList.add('collapsed')
}
$('browse').onclick = $('mobile-color').onclick = () => {
  if (document.body.classList.toggle('drawer') && stale) showParts()
}
mobile.addEventListener('change', () => {
  document.body.classList.remove('drawer', 'collapsed')
  if (!mobile.matches && stale) showParts()
})

// Pointer capture keeps a drag alive when it crosses the library boundary.
type Point = { x: number; z: number }
type Gesture = {
  start: Point
  prev: Point
  id: number
  mode: 'library' | 'place' | 'camera' | 'pan' | 'brick' | 'move' | 'action'
  moved: boolean
  brick?: Brick
  key?: string
}
let gesture: Gesture | undefined
let lastPos: Point | undefined
let moving: Brick[] = []
const point = (e: PointerEvent) => ({ x: e.clientX, z: e.clientY })
const hitAt = (p: Point) => pick(studio.ray(p.x, p.z), grid)
function overBoard(p: Point) {
  return document.elementFromPoint(p.x, p.z) === canvas
}
function preview(p: Point) {
  lastPos = p
  const template = moving.length ? moving : pending
  if (!template.length || !overBoard(p)) {
    studio.mark(selected)
    return
  }
  const hit = hitAt(p)
  if (!hit) {
    studio.mark()
    return
  }
  const b = placeGroup(template, hit, grid)
  const error = checkGroup(b, grid)
  studio.mark(b, true, !error)
  return { b, error }
}
function cancelGesture() {
  gesture = undefined
  lastPos = undefined
  if (moving.length) {
    const ids = new Set(moving.map((b) => b.id))
    selected = project.bricks.filter((b) => ids.has(b.id))
    moving = []
    renderModel()
  }
  refreshTool()
}
function drop(p: Point, repeat: boolean) {
  const spot = preview(p)
  if (!spot || spot.error) {
    if (spot?.error) notice(spot.error)
    if (moving.length) cancelGesture()
    else studio.mark()
    return
  }
  if (moving.length) {
    moving = []
    update(spot.b)
  } else {
    commit({ ...project, bricks: [...project.bricks, ...spot.b] }, spot.b)
    if (repeat) duplicate(spot.b)
  }
}
function act(b?: Brick, additive = false) {
  if (!b) {
    selected = []
    refreshTool()
    return
  }
  if (tool === 'multi' || additive) {
    tool = 'multi'
    selected = selected.some((v) => v.id === b.id) ? selected.filter((v) => v.id !== b.id) : [...selected, b]
    refreshTool()
    return
  }
  switch (tool) {
    case 'sample':
      paint = b.color
      clear()
      showPalette()
      showParts()
      return
    case 'paint':
      recolor([b])
      return
    case 'delete':
      remove([b])
      return
    case 'duplicate':
      duplicate([b])
      return
    case 'rotate':
      rotateSelection([b])
      return
  }
  selected = [b]
  refreshTool()
}
catalog.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || gesture) return
  const node = (e.target as Element).closest('button')
  if (!node) return
  const start = point(e)
  node.setPointerCapture(e.pointerId)
  gesture = { start, prev: start, id: e.pointerId, mode: 'library', moved: false, key: node.dataset.key }
  // Defer a touch selection so a vertical scroll can cancel it.
  if (e.pointerType !== 'touch') choose(gesture.key!)
})
catalog.addEventListener('click', (e) => {
  const node = (e.target as Element).closest('button')
  if (node && e.detail === 0) choose(node.dataset.key!)
})
const fingers = new Map<number, Point>()
let pinch: { distance: number; center: Point } | undefined
function pair() {
  const [a, b] = [...fingers.values()]
  return { distance: Math.hypot(a.x - b.x, a.z - b.z), center: { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } }
}
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.onpointerdown = (e) => {
  if (resizer.active) return
  if (document.body.classList.contains('drawer')) {
    document.body.classList.remove('drawer')
    return
  }
  canvas.focus({ preventScroll: true })
  const start = point(e)
  canvas.setPointerCapture(e.pointerId)
  if (e.pointerType === 'touch') {
    fingers.set(e.pointerId, start)
    if (fingers.size > 1) {
      cancelGesture()
      pinch = pair()
      return
    }
  }
  const brick = hitAt(start)?.brick
  const mode =
    (e.shiftKey && !pending.length) || e.button === 1 || tool === 'pan'
      ? 'pan'
      : e.button === 2
        ? 'camera'
        : pending.length
          ? 'place'
          : tool !== 'select' && tool !== 'multi'
            ? 'action'
            : brick
              ? 'brick'
              : 'camera'
  gesture = { id: e.pointerId, start, prev: start, mode, brick, moved: false }
  if (mode === 'place') preview(start)
}
function orbit(dx: number, dy: number) {
  studio.yaw -= dx * 0.008
  studio.tilt = Math.max(0.065, Math.min(Math.PI / 2 - 0.00001, studio.tilt + dy * 0.008))
  studio.view()
}
window.addEventListener('pointermove', (e) => {
  if (resizer.active) return
  const p = point(e)
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, p)
  if (pinch && fingers.size > 1) {
    const now = pair()
    if (pinch.distance > 0) studio.magnify(now.distance / pinch.distance, pinch.center)
    studio.pan(now.center.x - pinch.center.x, now.center.z - pinch.center.z)
    pinch = now
    return
  }
  if (!gesture) {
    if (pending.length && e.pointerType !== 'touch') preview(p)
    else if (e.target === canvas && (tool === 'select' || tool === 'multi'))
      canvas.style.cursor = hitAt(p)?.brick ? 'grab' : 'default'
    return
  }
  if (gesture.id !== e.pointerId) return
  const g = gesture
  if (!g.moved && Math.hypot(p.x - g.start.x, p.z - g.start.z) < 5) return
  if (!g.moved && g.mode === 'library' && e.pointerType === 'touch') {
    if (Math.abs(p.x - g.start.x) < Math.abs(p.z - g.start.z)) return
    choose(g.key!)
  }
  g.moved = true
  if (g.mode === 'brick' && g.brick) {
    g.mode = 'move'
    moving = selected.some((b) => b.id === g.brick!.id) ? selected : [g.brick]
    selected = []
    const ids = new Set(moving.map((b) => b.id))
    grid = new Grid(project.bricks, ids, project.size, project.depth)
    studio.sync(project.bricks, grid, ids)
  }
  const dx = p.x - g.prev.x,
    dy = p.z - g.prev.z
  if (g.mode === 'pan') studio.pan(dx, dy)
  else if (g.mode === 'camera' || g.mode === 'action') orbit(dx, dy)
  else preview(p)
  g.prev = p
})
function release(e: PointerEvent) {
  fingers.delete(e.pointerId)
  if (fingers.size < 2) pinch = undefined
}
window.addEventListener('pointerup', (e) => {
  release(e)
  if (!gesture || gesture.id !== e.pointerId) return
  const g = gesture,
    p = point(e)
  gesture = undefined
  if (g.mode === 'library' && !g.moved) {
    if (e.pointerType === 'touch') choose(g.key!)
    return
  }
  if (g.mode === 'place' || g.mode === 'move' || g.mode === 'library') {
    if (overBoard(p)) drop(p, e.shiftKey || repeat)
    else if (g.mode === 'move') cancelGesture()
    else clear()
  } else if (!g.moved && e.button === 0 && (g.mode !== 'pan' || e.shiftKey)) act(g.brick, e.shiftKey)
})
window.addEventListener('pointercancel', (e) => {
  release(e)
  if (gesture?.id === e.pointerId) cancelGesture()
})
window.addEventListener('blur', () => {
  fingers.clear()
  pinch = undefined
  cancelGesture()
})
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    if (resizer.active) return
    studio.magnify(Math.exp(-Math.max(-180, Math.min(180, e.deltaY)) * 0.0014), {
      x: e.clientX,
      z: e.clientY,
    })
    if (pending.length || moving.length) preview({ x: e.clientX, z: e.clientY })
  },
  { passive: false },
)

const menus = [
  ['project', 'files'],
  ['export', 'downloads'],
]
function closeMenus() {
  for (const [button, menu] of menus) {
    $(button).setAttribute('aria-expanded', 'false')
    $(menu).hidden = true
  }
}
for (const [button, menu] of menus)
  $(button).onclick = () => {
    const open = $(menu).hidden
    closeMenus()
    $(button).setAttribute('aria-expanded', String(open))
    $(menu).hidden = !open
  }
document.addEventListener('pointerdown', (e) => {
  if (!(e.target as Element).closest('.menu-wrap')) closeMenus()
})
document.addEventListener('click', (e) => {
  if ((e.target as Element).closest('.menu')) closeMenus()
})
const input = $<HTMLInputElement>('title-input')
let replacement: Project | undefined

let dimension: BoardSize = SIZE
function showSize(size: BoardSize) {
  dimension = size
  $('size-note').textContent = size * size + ' studs'
  $('sizes')
    .querySelectorAll('button')
    .forEach((button) => pressed(button, Number(button.dataset.size) === size))
}
for (const size of boardSizes) {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.size = String(size)
  button.textContent = size + ' × ' + size
  button.onclick = () => showSize(size)
  $('sizes').querySelector('div')!.append(button)
}
function promptBuild(title: string, action: string, next?: Project, mode?: 'new') {
  clear()
  replacement = next
  $('sizes').hidden = $('size-note').hidden = !mode
  showSize(mode === 'new' ? SIZE : grid.size)
  $('guide').hidden = true
  $('edit').hidden = false
  $('dialog-title').textContent = title
  $('confirm').textContent = action
  $('replace-note').hidden = !next
  input.value = (next ?? project).name
  dialog.showModal()
  input.select()
}
$('new').onclick = () =>
  promptBuild('New build', 'Create build', { name: 'Untitled build', bricks: [] }, 'new')
function resizeMode() {
  closeMenus()
  clear()
  document.body.classList.remove('drawer')
  resizer.start(project)
}
$('resize').onclick = $('board').onclick = resizeMode
$('example').onclick = () => promptBuild('Load example', 'Load cottage', cottage())
$('rename').onclick = () => promptBuild('Rename build', 'Save name')
$('open').onclick = () => $('file').click()
const fileInput = $<HTMLInputElement>('file')
fileInput.onchange = async () => {
  const f = fileInput.files?.[0]
  if (!f) return
  try {
    const model = readProject(await f.text())
    promptBuild('Open build', 'Open build', model)
  } catch {
    notice('Could not read this build file')
  }
  fileInput.value = ''
}
$('help').onclick = () => {
  $('guide').hidden = false
  $('edit').hidden = true
  $('dialog-title').textContent = 'Build controls'
  dialog.showModal()
}
$('close').onclick = () => dialog.close()
$('edit').onsubmit = (e) => {
  e.preventDefault()
  if (!input.value.trim()) {
    input.focus()
    return
  }
  const source = !$('sizes').hidden ? resizeBoard(replacement!, dimension)! : (replacement ?? project)
  commit({ ...source, name: input.value.trim() })
  if (replacement) studio.reset()
  dialog.close()
}
function download(url: string, ext: string) {
  const link = document.createElement('a')
  link.href = url
  link.download = project.name + '.' + ext
  link.click()
}
$('json').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify(project)], { type: 'application/json' }))
  download(url, 'json')
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
$('png').onclick = () => {
  studio.mark()
  download(studio.snapshot(), 'png')
  studio.mark(selected)
}

window.addEventListener('keydown', (e) => {
  if (dialog.open) return
  if (resizer.active) {
    if (e.key === 'Escape') resizer.finish(false)
    if (e.key === 'Enter' && (e.target as HTMLElement).matches?.('.handle')) {
      e.preventDefault()
      resizer.finish(true)
    }
    return
  }
  if (e.key === 'Escape') {
    closeMenus()
    document.body.classList.remove('drawer')
    search.blur()
    clear()
    return
  }
  if (e.target instanceof HTMLInputElement) return
  const k = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (['z', 'y'].includes(k)) {
      e.preventDefault()
      historyStep(k === 'z' && !e.shiftKey)
    }
    return
  }
  if (k === 'r' && moving.length) {
    moving = turnGroup(moving)
    if (lastPos) preview(lastPos)
    return
  }
  if (gesture && gesture.mode !== 'library') return
  if (k === '/') {
    e.preventDefault()
    document.body.classList.remove('collapsed')
    if (mobile.matches) document.body.classList.add('drawer')
    if (stale) showParts()
    search.focus()
    return
  }
  if (k === '?') $('help').click()
  if (k === 'g' && !gesture) resizeMode()
  if (k === 'f') studio.reset()
  if (k === 'backspace' || k === 'delete') {
    e.preventDefault()
    if (selected.length) remove(selected)
    else clear()
  }
  if (k === '+' || k === '=') $('in').click()
  if (k === '-') $('out').click()
  const shortcuts: Record<string, string> = {
    v: 'select',
    m: 'multi',
    r: 'rotate',
    b: 'paint',
    h: 'pan',
    d: 'duplicate',
    i: 'sample',
  }
  if (shortcuts[k]) activate(shortcuts[k])
})
