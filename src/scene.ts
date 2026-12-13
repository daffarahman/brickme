import * as T from 'three'
import { enclosed, geometry, stud, visiblePart } from './geometry.ts'
import { guideFrame } from './workplane.ts'
import { BoxSelection, type ScreenBox } from './boxSelection.ts'
import { Grid, PLATE, stride, colors, footprint, partOf, type Brick, type Part, type Paint } from './model.ts'

const rad = Math.PI / 180
const defaultYaw = 32 * rad,
  defaultTilt = 29 * rad
const texWidth = 98
const texHeight = 128

function lights(scene: T.Scene, shadows = false) {
  scene.add(new T.HemisphereLight(0xf5f8ff, 0xffebdc, 1.52))
  const sun = new T.DirectionalLight(0xfff6e8, 2.5)
  sun.position.set(-27, 36, 21)
  const fill = new T.DirectionalLight(0xddecff, 0.97)
  fill.position.set(6, 8, -12)
  scene.add(sun, fill)
  if (shadows) {
    scene.add(sun.target)
    sun.castShadow = true
    const shadow = sun.shadow
    Object.assign(shadow.camera, { left: -21, right: 21, bottom: -21, top: 21, near: 0.1, far: 90 })
    shadow.camera.updateProjectionMatrix()
    const side = matchMedia('(pointer: coarse)').matches ? 1024 : 2048
    shadow.mapSize.set(side, side)
    shadow.bias = -0.00025
    shadow.normalBias = 0.026
    shadow.radius = 4
    shadow.intensity = 0.88
  }
  return sun
}

// Bake contact shading into a small occupancy texture when a build changes.
// This works without a full-screen postprocessing pass or a second camera.
function plastic(occupancy?: T.Data3DTexture, origin?: T.Vector3) {
  const material = new T.MeshPhongMaterial({ vertexColors: true, specular: 0x323232, shininess: 45 })
  material.customProgramCacheKey = () => (occupancy ? 'brick' : 'preview')
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <color_vertex>',
      `
      #include <color_vertex>
      if(color.r < 0.) vColor.rgb = -color.rgb;
    `,
    )
    if (!occupancy) return
    shader.uniforms.cells = { value: occupancy }
    shader.uniforms.cellOrigin = { value: origin }
    shader.vertexShader =
      'varying vec3 brickWorld;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      brickWorld = (modelMatrix * instanceMatrix * vec4(transformed,1.)).xyz;
    `,
      )
    shader.fragmentShader =
      'varying vec3 brickWorld;\nuniform highp sampler3D cells;\nuniform vec3 cellOrigin;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 nWorld = inverseTransformDirection(normal,viewMatrix);
      vec3 cell = brickWorld.xzy * vec3(1.,1.,2.5) - cellOrigin + vec3(1.,1.,1.);
      vec3 scale = vec3(textureSize(cells,0));
      float contact = texture(cells,(cell+nWorld.xzy*.56)/scale).r;
      float occlusion = textureLod(cells,(cell+nWorld.xzy*1.25)/scale,1.35).r;
      float edge = 1.-abs(normal.z);
      outgoingLight = (outgoingLight + vec3(.043)*pow(edge,3.)) * (1.-contact*.57) * (1.-occlusion*.33);
      #include <opaque_fragment>
    `,
      )
  }
  return material
}

// One flat quad, regardless of the number of studs. The marks line up with
// the same integer cells used for picking. Draw behind the bricks on both sides.
function workplane() {
  const guide = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
      vertexShader: `varying vec2 studs, edge;
      void main(){
        vec4 world = modelMatrix * vec4(position,1.);
        studs = world.xz;
        edge = position.xy;
        gl_Position = projectionMatrix * viewMatrix * world;
        gl_Position.z = gl_Position.w * .9999;
      }`,
      fragmentShader: `varying vec2 studs, edge;
      void main(){
        vec2 pixel = max(fwidth(studs), vec2(.0001));
        vec2 cell = fract(studs) - .5;
        vec2 lines = (.5 - abs(cell)) / pixel;
        float outline = 1. - smoothstep(.08, 1., min(lines.x, lines.y));
        float radius = length(cell);
        float aa = max(.005, fwidth(radius) * .55);
        float dotMark = 1. - smoothstep(.155-aa, .155+aa, radius);
        float detail = 1.-smoothstep(.14,.4,max(pixel.x,pixel.y));
        vec2 outside = (.5 - abs(edge)) / max(fwidth(edge),vec2(.000001));
        float border = 1.-smoothstep(.45,1.5,min(outside.x,outside.y));
        float ink = max(.48 * border, detail * (.28 * outline + .46 * dotMark));
        gl_FragColor = vec4(mix(vec3(1.),vec3(.41,.52,.65),ink),.86);
      }`,
    }),
  )
  guide.rotation.x = -Math.PI / 2
  guide.renderOrder = -2
  const shade = new T.Mesh(guide.geometry, new T.ShadowMaterial({ opacity: 0.12, depthWrite: false }))
  shade.receiveShadow = true
  shade.renderOrder = -1
  guide.add(shade)
  return guide
}

function matrix(b: Brick, target = new T.Matrix4()) {
  const { w, d } = footprint(b)
  return target.makeRotationY(b.turn * Math.PI * 0.5).setPosition(b.x + w / 2, b.y * PLATE, b.z + d / 2)
}
export class Studio {
  renderer: T.WebGLRenderer
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)
  target = new T.Vector3()
  yaw = defaultYaw
  tilt = defaultTilt
  zoom = 1
  px = 1
  width = 1
  height = 1
  private frame = 0
  private marked = ''
  private center = new T.Vector3()
  private fitSize = 20
  private guide = workplane()
  private grid = new Grid([])
  private data = new Uint8Array(texWidth ** 2 * texHeight)
  private volume = new T.Data3DTexture(this.data, texWidth, texWidth, texHeight)
  private batches = new Map<string, T.InstancedMesh>()
  private origin = new T.Vector3()
  private material = plastic(this.volume, this.origin)
  private sun: T.DirectionalLight
  private coarse = matchMedia('(pointer: coarse)').matches
  private ghosts = new Map<string, T.InstancedMesh>()
  private ghostMaterial = new T.MeshPhongMaterial({
    transparent: true,
    opacity: 0.71,
    depthWrite: false,
    shininess: 38,
  })
  private edges = new T.EdgesGeometry(new T.BoxGeometry()).getAttribute('position')
  private outline = new T.LineSegments(
    new T.BufferGeometry(),
    new T.LineBasicMaterial({ color: 0x176eff, depthTest: false, transparent: true, opacity: 0.94 }),
  )
  private raycaster = new T.Raycaster()
  private boxSelection = new BoxSelection()
  onView?: () => void
  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    })
    this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      console.error(gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(fragment))
      canvas.dispatchEvent(new Event('rendererror'))
    }
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = T.PCFShadowMap
    this.renderer.shadowMap.autoUpdate = false
    Object.assign(this.volume, {
      format: T.RedFormat,
      magFilter: T.LinearFilter,
      minFilter: T.LinearMipmapLinearFilter,
      generateMipmaps: true,
    })
    this.sun = lights(this.scene, true)
    this.outline.renderOrder = 3
    this.outline.visible = false
    this.scene.add(this.guide, this.outline)
    this.resize()
    new ResizeObserver(() => this.resize()).observe(canvas)
    canvas.addEventListener('webglcontextrestored', () => {
      this.renderer.shadowMap.needsUpdate = true
      this.invalidate()
    })
  }
  toggleGrid() {
    this.guide.visible = !this.guide.visible
    this.invalidate()
    return this.guide.visible
  }
  private layoutGrid(preview?: Brick[]) {
    const { x, y, z, w, d } = guideFrame(this.grid, preview)
    this.guide.scale.set(w, d, 1)
    this.guide.position.set(x + w / 2, y * PLATE - 0.014, z + d / 2)
  }
  private light(center: T.Vector3, size: number) {
    const ratio = Math.max(1, size / 24)
    this.sun.target.position.copy(center)
    this.sun.position.set(-27 * ratio, 36 * ratio, 21 * ratio).add(center)
    const span = 21 * ratio
    Object.assign(this.sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      far: 90 * ratio,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
  }
  private resize() {
    const c = this.renderer.domElement
    this.width = Math.max(1, c.clientWidth)
    this.height = Math.max(1, c.clientHeight)
    const dpr = Math.min(
      this.coarse ? 1.5 : 2,
      Math.max(this.coarse ? 1 : 1.25, devicePixelRatio),
      Math.sqrt((this.coarse ? 1450000 : 3600000) / (this.width * this.height)),
    )
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(this.width, this.height, false)
    this.view()
  }
  view() {
    const { width, height, camera } = this
    const { yaw, tilt, target } = this
    this.px = Math.min(width / (width < 600 ? 32 : 36), height / 30) * this.zoom
    camera.left = -width / (2 * this.px)
    camera.right = -camera.left
    camera.top = height / (2 * this.px)
    camera.bottom = -camera.top
    const distance = Math.max(120, this.fitSize * 2, this.center.distanceTo(target) + this.fitSize + 120)
    camera.far = Math.max(1000, distance * 2)
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - tilt, yaw).add(target)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.onView?.()
    this.invalidate()
  }
  reset() {
    this.yaw = defaultYaw
    this.tilt = defaultTilt
    this.zoom = Math.min(1, 20 / this.fitSize)
    this.target.copy(this.center)
    this.view()
  }
  pan(dx: number, dy: number) {
    this.target.add(new T.Vector3(-dx / this.px, dy / this.px, 0).applyQuaternion(this.camera.quaternion))
    this.view()
  }
  magnify(factor: number, anchor?: { x: number; z: number }) {
    const before = this.zoom
    this.zoom = T.MathUtils.clamp(this.zoom * factor, Math.min(0.2, 20 / this.fitSize), 5)
    if (anchor) {
      const rect = this.renderer.domElement.getBoundingClientRect()
      const amount = (1 - before / this.zoom) / this.px
      this.target.add(
        new T.Vector3(
          (anchor.x - rect.left - this.width / 2) * amount,
          (this.height / 2 - anchor.z + rect.top) * amount,
          0,
        ).applyQuaternion(this.camera.quaternion),
      )
    }
    this.view()
  }
  ray(x: number, y: number) {
    const rect = this.renderer.domElement.getBoundingClientRect()
    this.raycaster.setFromCamera(
      new T.Vector2(((x - rect.left) / rect.width) * 2 - 1, 1 - ((y - rect.top) / rect.height) * 2),
      this.camera,
    )
    return this.raycaster.ray
  }
  visibleIn(box: ScreenBox) {
    return this.boxSelection.pick(this.renderer, this.scene, this.camera, box)
  }
  sync(bricks: Brick[], grid: Grid, skip?: Set<number>) {
    // Keep the old guide during a drag. The ghost can expand the guide
    // without pulling its opposite edge toward the cursor.
    if (!skip) this.grid = grid
    this.layoutGrid()
    if (grid.columns.size) {
      this.center.set(
        (grid.left + grid.right) / 2,
        ((grid.bottom + grid.height) * PLATE) / 2,
        (grid.front + grid.back) / 2,
      )
      this.fitSize = Math.max(
        grid.right - grid.left,
        grid.back - grid.front,
        (grid.height - grid.bottom) * PLATE * 1.4,
      )
      this.origin.set(grid.left, grid.front, grid.bottom)
    } else {
      this.center.set(0, 0, 0)
      this.fitSize = 20
      this.origin.set(0, 0, 0)
    }
    this.light(this.center, this.fitSize)
    const groups = new Map<Part, Brick[]>()
    for (const b of bricks)
      if (!skip?.has(b.id)) {
        if (enclosed(b, grid)) continue
        const part = visiblePart(b, grid)
        if (!groups.has(part)) groups.set(part, [])
        groups.get(part)!.push(b)
      }
    this.boxSelection.clear()
    this.fillBatches(groups, this.batches, this.material)
    this.data.fill(0)
    const { width, height } = this.volume.image
    for (const [column, levels] of grid.columns) {
      const row = Math.round(column / stride)
      const x = column - row * stride - this.origin.x,
        z = row - this.origin.y
      if (x >= width - 2 || z >= height - 2) continue
      const idx = x + 1 + (z + 1) * width
      for (const y of levels.keys()) {
        const level = y - this.origin.z
        if (level < texHeight - 2) this.data[idx + (level + 1) * width * height] = 255
      }
    }
    this.volume.needsUpdate = true
    this.renderer.shadowMap.needsUpdate = true
    this.invalidate()
  }
  private fillBatches(
    groups: Map<Part, Brick[]>,
    batches: Map<string, T.InstancedMesh>,
    material: T.Material,
    valid = true,
  ) {
    for (const batch of batches.values()) batch.visible = false
    const m = new T.Matrix4(),
      tint = new T.Color()
    for (const [part, list] of groups) {
      let batch = batches.get(part.key)
      if (!batch || batch.instanceMatrix.count < list.length) {
        if (batch) {
          this.scene.remove(batch)
          batch.dispose()
        }
        batch = new T.InstancedMesh(
          geometry(part),
          material,
          T.MathUtils.ceilPowerOfTwo(Math.max(8, list.length)),
        )
        batch.castShadow = batch.receiveShadow = material === this.material
        batches.set(part.key, batch)
        this.scene.add(batch)
      }
      batch.visible = true
      if (batches === this.batches) this.boxSelection.add(batch, list)
      batch.count = list.length
      list.forEach((b, i) => {
        batch.setMatrixAt(i, matrix(b, m))
        batch.setColorAt(i, tint.set(valid ? colors[b.color] : '#fd2b4f'))
      })
      batch.instanceMatrix.needsUpdate = true
      batch.instanceColor!.needsUpdate = true
      batch.computeBoundingSphere()
    }
  }
  mark(bricks: Brick[] = [], ghost = false, valid = true) {
    const state = bricks.length
      ? bricks.map((b) => [b.key, b.x, b.y, b.z, b.turn, b.color].join('/')).join('|') + ghost + valid
      : ''
    if (this.marked === state) return
    this.marked = state
    this.layoutGrid(ghost ? bricks : undefined)
    const groups = new Map<Part, Brick[]>()
    this.outline.visible = bricks.length > 0
    if (bricks.length) {
      const count = bricks.length * this.edges.count
      let position = this.outline.geometry.getAttribute('position')
      if (!position || position.count < count) {
        this.outline.geometry.dispose()
        this.outline.geometry = new T.BufferGeometry()
        position = new T.Float32BufferAttribute(new Float32Array(T.MathUtils.ceilPowerOfTwo(count) * 3), 3)
        this.outline.geometry.setAttribute('position', position)
      }
      let index = 0
      for (const b of bricks) {
        const { w, d, h } = footprint(b)
        for (let j = 0; j < this.edges.count; j++) {
          position.setXYZ(
            index++,
            b.x + w / 2 + this.edges.getX(j) * (w + 0.035),
            (b.y + h / 2) * PLATE + this.edges.getY(j) * (h * PLATE + 0.04),
            b.z + d / 2 + this.edges.getZ(j) * (d + 0.035),
          )
        }
        if (ghost) {
          const part = partOf(b)
          if (!groups.has(part)) groups.set(part, [])
          groups.get(part)!.push(b)
        }
      }
      this.outline.frustumCulled = false
      this.outline.geometry.setDrawRange(0, count)
      position.needsUpdate = true
      this.outline.material.color.set(valid ? '#0974ff' : '#e0002e')
    }
    this.fillBatches(groups, this.ghosts, this.ghostMaterial, valid)
    this.invalidate()
  }
  invalidate() {
    if (!this.frame)
      this.frame = requestAnimationFrame(() => {
        this.frame = 0
        this.renderer.render(this.scene, this.camera)
      })
  }
  snapshot() {
    const visible = this.guide.visible
    this.guide.visible = false
    this.renderer.render(this.scene, this.camera)
    this.guide.visible = visible
    this.invalidate()
    return this.renderer.domElement.toDataURL('image/png')
  }
  // Size edits can produce many intermediate dimensions. Draw one box and
  // instance a shared stud without adding temporary designs to the part cache.
  customPreview(part: Part, paint: Paint, output: HTMLCanvasElement) {
    const { w, d } = part,
      h = part.h * PLATE
    const preview = new T.Scene()
    lights(preview)
    const material = new T.MeshPhongMaterial({ color: colors[paint], specular: 0x323232, shininess: 45 })
    const body = new T.Mesh(new T.BoxGeometry(w - 0.025, h - 0.018, d - 0.025), material)
    preview.add(body)
    const studs = new T.InstancedMesh(stud, material, part.studs ? w * d : 0)
    if (part.studs) {
      const m = new T.Matrix4()
      for (let i = 0; i < w * d; i++)
        studs.setMatrixAt(
          i,
          m.makeTranslation((i % w) + 0.5 - w / 2, h / 2 - 0.01, Math.floor(i / w) + 0.5 - d / 2),
        )
      preview.add(studs)
    }
    const half = Math.max((w * 0.85 + d * 0.53) / 2, (h + 0.2) * 0.88 + (w * 0.53 + d * 0.85) * 0.49) * 0.62
    const cam = new T.OrthographicCamera(-2 * half, 2 * half, half, -half, 0.1, 240)
    cam.position.setFromSphericalCoords(120, Math.PI / 2 - defaultTilt, defaultYaw)
    cam.lookAt(0, 0, 0)
    this.drawTiles(preview, cam, [output], 704, 352, 1)
    studs.dispose()
    body.geometry.dispose()
    material.dispose()
  }
  // A single render of all visible library thumbnails using the editor context.
  thumbnails(parts: Part[], paint: Paint, outputs: HTMLCanvasElement[]) {
    this.previews(
      parts.map((p) => [{ key: p.key, color: paint, x: 0, y: 0, z: 0, turn: 0, id: 1 }]),
      outputs,
    )
  }
  previews(items: Brick[][], outputs: HTMLCanvasElement[]) {
    if (!items.length) return
    if (items.length > 36) {
      for (let i = 0; i < items.length; i += 36)
        this.previews(items.slice(i, i + 36), outputs.slice(i, i + 36))
      return
    }
    const size = this.coarse ? 168 : 224,
      tileH = this.coarse ? 111 : 148,
      cols = Math.min(6, items.length),
      rows = Math.ceil(items.length / cols)
    const scene = new T.Scene()
    const mat = plastic()
    lights(scene)
    const cam = new T.OrthographicCamera(
      -cols / 2,
      cols / 2,
      (rows * tileH) / size / 2,
      (-rows * tileH) / size / 2,
      0.01,
      100,
    )
    cam.position.setFromSphericalCoords(12, Math.PI / 2 - 28 * rad, 34 * rad)
    cam.lookAt(0, 0, 0)
    const meshes: T.InstancedMesh[] = []
    items.forEach((bricks, i) => {
      const grid = new Grid(bricks)
      const w = grid.right - grid.left,
        d = grid.back - grid.front,
        h = grid.height - grid.bottom
      const breadth = 0.83 * w + 0.56 * d
      const height =
        (h * PLATE + (bricks.length > 1 || partOf(bricks[0]).studs ? 0.18 : 0)) * 0.88 +
        (0.56 * w + 0.83 * d) * 0.47
      const s = Math.min(0.32, 0.84 / breadth, 0.55 / height)
      const point = new T.Vector3(
        (i % cols) + 0.5 - cols / 2,
        ((rows / 2 - 0.5 - Math.floor(i / cols)) * tileH) / size,
        0,
      ).applyQuaternion(cam.quaternion)
      const transform = new T.Matrix4()
        .makeScale(s, s, s)
        .setPosition(point)
        .multiply(
          new T.Matrix4().makeTranslation(
            -grid.left - w / 2,
            -(grid.bottom + h / 2) * PLATE - 0.06,
            -grid.front - d / 2,
          ),
        )
      const batches = new Map<Part, Brick[]>()
      for (const b of bricks) {
        if (enclosed(b, grid)) continue
        const part = visiblePart(b, grid)
        if (!batches.has(part)) batches.set(part, [])
        batches.get(part)!.push(b)
      }
      for (const [part, list] of batches) {
        const mesh = new T.InstancedMesh(geometry(part), mat, list.length)
        list.forEach((b, j) => {
          mesh.setColorAt(j, new T.Color(colors[b.color]))
          mesh.setMatrixAt(j, matrix(b).premultiply(transform))
        })
        scene.add(mesh)
        meshes.push(mesh)
      }
    })
    this.drawTiles(scene, cam, outputs, size, tileH, cols)
    meshes.forEach((m) => m.dispose())
    mat.dispose()
  }
  private drawTiles(
    scene: T.Scene,
    cam: T.OrthographicCamera,
    outputs: HTMLCanvasElement[],
    size: number,
    tileH: number,
    cols: number,
  ) {
    const render = this.renderer
    const rows = Math.ceil(outputs.length / cols)
    const ratio = render.getPixelRatio()
    render.setPixelRatio(1)
    render.setSize(cols * size, rows * tileH, false)
    render.render(scene, cam)
    outputs.forEach((c, i) => {
      c.width = size
      c.height = tileH
      c.getContext('2d')!.drawImage(
        render.domElement,
        (i % cols) * size,
        Math.floor(i / cols) * tileH,
        size,
        tileH,
        0,
        0,
        size,
        tileH,
      )
    })
    render.setPixelRatio(ratio)
    render.setSize(this.width, this.height, false)
    this.invalidate()
  }
}
