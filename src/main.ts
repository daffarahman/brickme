import './style.css'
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
  categories,
  colors,
  footprint,
  parts,
  partOf,
  rotate,
  readProject,
  type Paint,
  type Brick,
  type Project,
  type Category,
} from './model.ts'
import { cottage } from './cottage.ts'
import { Studio } from './scene.ts'
import { pick, snap } from './picking.ts'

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
let grid = new Grid(project.bricks)
let paint: Paint = 'Red'
let category: Category = 'Bricks'
let selected: Brick | undefined
let pending: Brick | undefined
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
studio.onView = () => {
  $('cube').style.transform = 'rotateX(' + -studio.tilt + 'rad) rotateY(' + -studio.yaw + 'rad)'
  $('percent').textContent = Math.round(studio.zoom * 100) + '%'
}
studio.view()

function renderModel() {
  $('name').textContent = project.name
  $('count').textContent = project.bricks.length + ' brick' + (project.bricks.length === 1 ? '' : 's')
  $('undo').disabled = !undo.length
  $('redo').disabled = !redo.length
  grid = new Grid(project.bricks)
  studio.sync(project.bricks, grid)
}
function refreshTool() {
  for (const mode of ['select', 'paint', 'sample', 'pan', 'delete', 'duplicate', 'rotate']) {
    pressed($(mode), mode === tool && !pending)
  }
  canvas.style.cursor = pending
    ? 'crosshair'
    : tool === 'pan'
      ? 'grab'
      : tool === 'select'
        ? 'default'
        : 'crosshair'
  $('placing').hidden = !pending
  if (pending) $('placing').querySelector('span')!.textContent = partOf(pending).label + ' · Tap to place'
  catalog.querySelectorAll('button').forEach((b) => pressed(b, b.dataset.key === pending?.key))
  studio.mark(selected)
}
function choose(key: string) {
  selected = undefined
  pending = { id: nextId, key, x: 0, z: 0, y: 0, color: paint, turn: 0 }
  tool = 'select'
  document.body.classList.remove('drawer')
  refreshTool()
}
function showParts() {
  const query = search.value
    .trim()
    .toLowerCase()
    .replace(/[×*]/g, 'x')
    .replace(/\s+/g, '')
    .replace(/(brick|plate|tile)s/, '$1')
  const shown = parts.filter((p) => {
    if (!query) return p.category === category
    const family = p.category.toLowerCase().replace(/s$/, '')
    const label = p.label.toLowerCase().replace(' × ', 'x').replace(/\s+/g, '')
    return (family + label).includes(query) || (family + p.w + 'x' + p.d).includes(query)
  })
  catalog.replaceChildren()
  catalog.scrollTop = 0
  const outputs = shown.map((p) => {
    const item = document.createElement('button')
    item.className = 'part'
    item.dataset.key = p.key
    item.title = p.category.replace(/s$/, '') + ' ' + p.label
    pressed(item, p.key === pending?.key)
    const thumb = document.createElement('canvas')
    thumb.setAttribute('aria-hidden', 'true')
    const label = query && p.category !== 'Special' ? item.title : p.label
    item.append(thumb, label)
    catalog.append(item)
    return thumb
  })
  if (shown.length === 0) catalog.innerHTML = '<p class="empty">No matching parts</p>'
  studio.thumbnails(shown, paint, outputs)
  document.querySelectorAll('.tabs button').forEach((b) => pressed(b, !query && b.textContent === category))
}
function showPalette() {
  $('mobile-color').style.setProperty('--swatch', colors[paint])
  $('color-name').textContent = paint
  document
    .querySelectorAll('.palette button')
    .forEach((b) => pressed(b, b.getAttribute('aria-label') === paint))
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
for (const color of Object.keys(colors) as Paint[]) {
  const dot = document.createElement('button')
  dot.title = color
  dot.setAttribute('aria-label', color)
  dot.style.setProperty('--swatch', colors[color])
  if (['White', 'Cloud', 'Lime', 'Yellow', 'Tan'].includes(color)) dot.style.setProperty('--check', '#334156')
  dot.innerHTML = '<i data-lucide="check"></i>'
  dot.onclick = () => {
    paint = color
    if (pending) pending.color = paint
    showPalette()
    showParts()
    if (selected && tool === 'select') recolor(selected)
    document.body.classList.remove('drawer')
  }
  document.querySelector('.palette')!.append(dot)
}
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
search.oninput = showParts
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
function commit(after: Project, focus?: Brick, record = true) {
  if (record) {
    undo.push(project)
    if (undo.length > 80) undo.shift()
    redo.length = 0
  }
  project = after
  selected = focus
  pending = undefined
  nextId = project.bricks.reduce((n, b) => Math.max(n, b.id + 1), 1)
  renderModel()
  refreshTool()
  save()
}
function update(b: Brick) {
  commit({ ...project, bricks: project.bricks.map((v) => (v.id === b.id ? b : v)) }, b)
}
function recolor(b: Brick) {
  if (b.color !== paint) update({ ...b, color: paint })
}
function remove(b: Brick) {
  commit({ ...project, bricks: project.bricks.filter((v) => v.id !== b.id) })
}
function historyStep(back: boolean) {
  cancelGesture()
  const dest = (back ? undo : redo).pop()
  if (!dest) return
  ;(back ? redo : undo).push(project)
  tool = 'select'
  commit(dest, undefined, false)
}
function clear() {
  cancelGesture()
  tool = 'select'
  pending = selected = undefined
  refreshTool()
}
function rotateOne(b: Brick) {
  const turned = rotate(b)
  const error = new Grid(project.bricks, b.id).check(turned, true)
  if (error) notice(error)
  else update(turned)
}
function duplicate(b: Brick) {
  selected = undefined
  pending = { ...b, id: nextId }
  tool = 'select'
  refreshTool()
}
function activate(mode: string) {
  if (mode === 'rotate' && pending) {
    pending = rotate(pending)
    if (lastPos) preview(lastPos)
    return
  }
  if (selected) {
    if (mode === 'delete') {
      remove(selected)
      return
    }
    if (mode === 'rotate') {
      rotateOne(selected)
      return
    }
    if (mode === 'duplicate') {
      duplicate(selected)
      return
    }
  }
  clear()
  tool = mode
  refreshTool()
}
for (const id of ['select', 'rotate', 'pan', 'paint', 'sample', 'duplicate', 'delete']) {
  $(id).onclick = () => activate(tool === id && id !== 'select' ? 'select' : id)
}
$('placing').onclick = clear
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
$('browse').onclick = $('mobile-color').onclick = () => document.body.classList.toggle('drawer')
mobile.addEventListener('change', () => document.body.classList.remove('drawer', 'collapsed'))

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
let moving: Brick | undefined
const point = (e: PointerEvent) => ({ x: e.clientX, z: e.clientY })
const hitAt = (p: Point) => pick(studio.ray(p.x, p.z), grid)
function overBoard(p: Point) {
  return document.elementFromPoint(p.x, p.z) === canvas
}
function preview(p: Point) {
  lastPos = p
  const template = moving ?? pending
  if (!template || !overBoard(p)) {
    studio.mark(selected)
    return
  }
  const hit = hitAt(p)
  if (!hit) {
    studio.mark()
    return
  }
  const b = snap(template, hit, grid)
  const error = grid.check(b)
  studio.mark(b, true, !error)
  return { b, error }
}
function cancelGesture() {
  gesture = undefined
  lastPos = undefined
  if (moving) {
    selected = project.bricks.find((b) => b.id === moving?.id)
    moving = undefined
    renderModel()
  }
  refreshTool()
}
function drop(p: Point, repeat: boolean) {
  const spot = preview(p)
  if (!spot || spot.error) {
    if (spot?.error) notice(spot.error)
    if (moving) cancelGesture()
    else studio.mark()
    return
  }
  if (moving) {
    moving = undefined
    update(spot.b)
  } else {
    commit({ ...project, bricks: [...project.bricks, spot.b] }, spot.b)
    if (repeat) duplicate(spot.b)
  }
}
function act(b?: Brick) {
  if (!b) {
    selected = undefined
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
      recolor(b)
      return
    case 'delete':
      remove(b)
      return
    case 'duplicate':
      duplicate(b)
      return
    case 'rotate':
      rotateOne(b)
      return
  }
  selected = b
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
    (e.shiftKey && !pending) || e.button === 1 || tool === 'pan'
      ? 'pan'
      : e.button === 2
        ? 'camera'
        : pending
          ? 'place'
          : tool !== 'select'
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
  const p = point(e)
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, p)
  if (pinch && fingers.size > 1) {
    const now = pair()
    if (pinch.distance > 0) studio.magnify(now.distance / pinch.distance)
    studio.pan(now.center.x - pinch.center.x, now.center.z - pinch.center.z)
    pinch = now
    return
  }
  if (!gesture) {
    if (pending && e.pointerType !== 'touch') preview(p)
    else if (e.target === canvas && tool === 'select')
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
    moving = g.brick
    selected = undefined
    grid = new Grid(project.bricks, moving.id)
    studio.sync(project.bricks, grid, moving.id)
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
    if (overBoard(p)) drop(p, e.shiftKey)
    else if (g.mode === 'move') cancelGesture()
    else clear()
  } else if (!g.moved && g.mode !== 'pan' && e.button === 0) act(g.brick)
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
    studio.magnify(Math.exp(-Math.max(-180, Math.min(180, e.deltaY)) * 0.0014))
    if (pending || moving) preview({ x: e.clientX, z: e.clientY })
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
function promptBuild(title: string, action: string, next?: Project) {
  clear()
  replacement = next
  $('guide').hidden = true
  $('edit').hidden = false
  $('dialog-title').textContent = title
  $('confirm').textContent = action
  $('replace-note').hidden = !next
  input.value = (next ?? project).name
  dialog.showModal()
  input.select()
}
$('new').onclick = () => promptBuild('New build', 'Create build', { name: 'Untitled build', bricks: [] })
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
  commit({ ...(replacement ?? project), name: input.value.trim() })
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
  if (k === 'r' && moving) {
    moving = rotate(moving)
    if (lastPos) preview(lastPos)
    return
  }
  if (gesture && gesture.mode !== 'library') return
  if (k === '/') {
    e.preventDefault()
    document.body.classList.remove('collapsed')
    if (mobile.matches) document.body.classList.add('drawer')
    search.focus()
    return
  }
  if (k === '?') $('help').click()
  if (k === 'f') studio.reset()
  if (k === 'backspace' || k === 'delete') {
    e.preventDefault()
    if (selected) remove(selected)
    else clear()
  }
  if (k === '+' || k === '=') $('in').click()
  if (k === '-') $('out').click()
  const shortcuts: Record<string, string> = {
    v: 'select',
    r: 'rotate',
    b: 'paint',
    h: 'pan',
    d: 'duplicate',
    i: 'sample',
  }
  if (shortcuts[k]) activate(shortcuts[k])
})
