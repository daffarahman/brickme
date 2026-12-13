import { dragEdge, edges, squarePreset, resizeViewport, type Edge } from './board.ts'
import {
  boardRect,
  boardSizes,
  cropBoard,
  MIN_SIZE,
  MAX_SIZE,
  groundColor,
  recolorGround,
  type Paint,
  type Project,
  type BoardRect,
} from './model.ts'
import { palette } from './palette.ts'
import { bounds } from './selection.ts'
import type { Studio } from './scene.ts'

type Drag = { id: number; edge: Edge; start: BoardRect; left: number; top: number; px: number }
export function boardEditor(studio: Studio, save: (project: Project) => void) {
  const panel = document.getElementById('board-editor')!
  const outline = document.getElementById('board-outline')!
  const handles = document.getElementById('board-handles')!
  const dimensions = document.getElementById('dimensions')!
  const hint = document.getElementById('resize-hint')!
  const colorButton = document.getElementById('ground-color')!
  const picker = document.getElementById('ground-picker')!
  const resetColor = document.getElementById('ground-reset')!
  const selectGroundColor = palette(document.getElementById('ground-palette')!, previewColor)
  const apply = document.getElementById('apply-board')!
  const cancel = document.getElementById('cancel-board')!
  const presets = document.getElementById('resize-presets')!
  const inactive = document.querySelectorAll<HTMLElement>('header, aside, .mobile-parts, #scene')
  let original: Project | undefined
  let ground: Paint | undefined
  let rect: BoardRect
  let occupied: BoardRect | undefined
  let drag: Drag | undefined
  let trigger: HTMLElement | null

  // Handles use pointer capture. Prevent a native fling on release from consuming the next tap.
  handles.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })

  function togglePicker(open: boolean) {
    picker.hidden = !open
    colorButton.setAttribute('aria-expanded', String(open))
    if (open) picker.querySelector<HTMLElement>('[aria-pressed=true]')?.focus({ preventScroll: true })
  }
  function previewColor(paint?: Paint) {
    ground = paint
    colorButton.style.setProperty('--swatch', groundColor(paint))
    document.getElementById('ground-name')!.textContent = paint ?? 'Grass'
    selectGroundColor(paint)
    resetColor.setAttribute('aria-pressed', String(!paint))
    studio.setGround(paint)
    if (!picker.hidden) {
      togglePicker(false)
      colorButton.focus({ preventScroll: true })
    }
  }
  resetColor.style.setProperty('--swatch', groundColor())
  resetColor.onclick = () => previewColor()
  colorButton.onclick = () => togglePicker(!!picker.hidden)
  panel.addEventListener('pointerdown', (e) => {
    if (!picker.hidden && !(e.target as Element).closest('#ground-color,#ground-picker')) togglePicker(false)
  })
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !picker.hidden) {
      e.stopPropagation()
      togglePicker(false)
      colorButton.focus({ preventScroll: true })
    }
  })

  function layout() {
    if (!original) return
    const box = studio.boardOverlay(rect)
    panel.classList.toggle('landscape', resizeViewport(studio.width, studio.height).landscape)
    Object.assign(outline.style, {
      left: box.left + 'px',
      top: box.top + 'px',
      width: box.width + 'px',
      height: box.height + 'px',
    })
    handles.classList.toggle('narrow', box.width < 80)
    handles.classList.toggle('short', box.height < 80)
    dimensions.textContent = rect.w + ' × ' + rect.d
    for (const button of presets.querySelectorAll('button')) {
      const n = Number(button.dataset.preset)
      button.setAttribute('aria-pressed', String(rect.w === n && rect.d === n))
      button.disabled = !squarePreset(rect, n, occupied)
    }
  }
  function show(next: BoardRect, fit = false) {
    rect = next
    studio.previewBoard(rect, fit)
    if (!fit) layout()
  }
  function start(build: Project) {
    trigger = document.activeElement as HTMLElement
    if (trigger.id === 'resize') trigger = document.getElementById('project')
    original = build
    occupied = build.bricks.length ? bounds(build.bricks) : undefined
    document.body.classList.add('resizing')
    panel.hidden = false
    inactive.forEach((el) => (el.inert = true))
    hint.textContent = 'Drag any edge or corner'
    previewColor(build.ground)
    show(boardRect(build), true)
    apply.focus({ preventScroll: true })
  }
  function finish(accept: boolean) {
    if (!original) return
    const model = original
    const resized = accept ? cropBoard(model, rect) : undefined
    const result = resized && recolorGround(resized, ground)
    original = undefined
    drag = undefined
    document.body.classList.remove('resizing')
    panel.hidden = true
    togglePicker(false)
    inactive.forEach((el) => (el.inert = false))
    studio.previewBoard()
    if (!result) studio.setGround(model.ground)
    if (result && result !== model) save(result)
    trigger?.focus({ preventScroll: true })
  }
  function move(start: BoardRect, edge: Edge, dx: number, dz: number) {
    const next = dragEdge(start, edge, dx, dz, occupied)
    const free = dragEdge(start, edge, dx, dz)
    const constrained = next.w !== free.w || next.d !== free.d
    const w = start.w + (edge.includes('e') ? dx : edge.includes('w') ? -dx : 0)
    const d = start.d + (edge.includes('s') ? dz : edge.includes('n') ? -dz : 0)
    let message = 'Drag any edge or corner'
    if (constrained) message = 'Stopped at the edge of your build'
    else if (Math.min(w, d) < MIN_SIZE) message = 'Minimum side length is ' + MIN_SIZE + ' studs'
    else if (Math.max(w, d) > MAX_SIZE) message = 'Maximum side length is ' + MAX_SIZE + ' studs'
    if (hint.textContent !== message) hint.textContent = message
    if (next.x === rect.x && next.z === rect.z && next.w === rect.w && next.d === rect.d) return
    show(next)
  }
  function settle() {
    const box = studio.boardOverlay(rect)
    const { insetX, insetZ, availableWidth, availableHeight } = resizeViewport(studio.width, studio.height)
    const closeToEdge =
      box.left < insetX ||
      box.left + box.width > studio.width - insetX ||
      box.top < insetZ ||
      box.top + box.height > studio.height - insetZ
    if (closeToEdge || Math.max(box.width / availableWidth, box.height / availableHeight) < 0.45)
      show(rect, true)
  }
  for (const size of boardSizes) {
    const button = document.createElement('button')
    button.textContent = size + ' × ' + size
    button.dataset.preset = String(size)
    button.onclick = () => {
      const next = squarePreset(rect, size, occupied)
      if (next) {
        hint.textContent = 'Drag any edge or corner'
        show(next, true)
      }
    }
    presets.append(button)
  }
  for (const edge of Object.keys(edges) as Edge[]) {
    const button = document.createElement('button')
    button.className = 'handle'
    button.dataset.edge = edge
    button.setAttribute('aria-label', edges[edge] + (edge.length === 1 ? ' edge' : ' corner'))
    button.style.cursor = edge + '-resize'
    button.onpointerdown = (e) => {
      if (e.button !== 0 || drag) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      drag = { id: e.pointerId, start: rect, edge, left: e.clientX, top: e.clientY, px: studio.px }
    }
    button.onpointermove = (e) => {
      if (drag?.id !== e.pointerId) return
      move(drag.start, drag.edge, (e.clientX - drag.left) / drag.px, (e.clientY - drag.top) / drag.px)
    }
    button.onpointercancel = (e) => {
      if (drag?.id === e.pointerId) show(drag.start, true)
    }
    button.onlostpointercapture = (e) => {
      if (!original || drag?.id !== e.pointerId) return
      drag = undefined
      settle()
    }
    button.onkeydown = (e) => {
      const delta = (
        { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<
          string,
          number[]
        >
      )[e.key]
      if (!delta) return
      e.preventDefault()
      move(rect, edge, delta[0], delta[1])
      settle()
    }
    handles.append(button)
  }
  cancel.onclick = () => finish(false)
  apply.onclick = () => finish(true)
  return {
    start,
    layout,
    get active() {
      return !!original
    },
    finish,
  }
}
