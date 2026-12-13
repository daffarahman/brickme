import type { BoardRect } from './model.ts'
import { resizeViewport } from './board.ts'
import * as T from 'three'
import {
  boardPart,
  enclosed,
  geometry,
  visiblePart,
  PATCH_SIZE,
  studPatch,
  useDistantStuds,
} from './geometry.ts'
import {
  Grid,
  PLATE,
  SIZE,
  MAX_SIZE,
  colors,
  groundColor,
  footprint,
  partOf,
  type Brick,
  type Part,
  type Paint,
} from './model.ts'

const rad = Math.PI / 180
const defaultYaw = 32 * rad,
  defaultTilt = 29 * rad
const mid = SIZE / 2
const texHeight = 128

function lights(scene: T.Scene, shadows = false) {
  scene.add(new T.HemisphereLight(0xf5f8ff, 0xffebdc, 1.52))
  const sun = new T.DirectionalLight(0xfff6e8, 2.5)
  sun.position.set(-27, 36, 21)
  const fill = new T.DirectionalLight(0xddecff, 0.97)
  fill.position.set(6, 8, -12)
  scene.add(sun, fill)
  if (shadows) {
    sun.position.add(new T.Vector3(mid, 0, mid))
    sun.target.position.set(mid, 0, mid)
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
function plastic(occupancy?: T.Data3DTexture, distant?: { value: boolean }) {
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
    shader.uniforms.distant = distant!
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
      'varying vec3 brickWorld;\nuniform highp sampler3D cells;\nuniform bool distant;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 nWorld = inverseTransformDirection(normal,viewMatrix);
      vec3 cell = brickWorld.xzy * vec3(1.,1.,2.5) + vec3(1.,1.,1.);
      vec3 scale = vec3(textureSize(cells,0));
      if(!distant && (brickWorld.x>scale.x-2. || brickWorld.z>scale.y-2.))discard;
      float contact = texture(cells,(cell+nWorld.xzy*.56)/scale).r;
      float occlusion = textureLod(cells,(cell+nWorld.xzy*1.25)/scale,1.35).r;
      float edge = 1.-abs(normal.z);
      outgoingLight = (outgoingLight + vec3(.043)*pow(edge,3.)) * (1.-contact*.57) * (1.-occlusion*.33);
      // At overview scale studs are just a few pixels across. Antialias
      // the pattern directly on the board instead of drawing thousands of cylinders.
      if(distant && brickWorld.y<0. && nWorld.y>.98){
        vec2 p=fract(brickWorld.xz)-.5;
        float radius=length(p);
        float aa=clamp(length(fwidth(brickWorld.xz))*.39,.018,.25);
        float rim=smoothstep(.16-aa,.27+aa,radius)-smoothstep(.3-aa,.37+aa,radius);
        float shade=dot(p,vec2(-1.9,1.45))-.29;
        float fade=1.-smoothstep(.17,.34,aa);
        outgoingLight*=1.+fade*(rim*shade+.065*(1.-smoothstep(.17,.31,radius)));
      }
      #include <opaque_fragment>
    `,
      )
  }
  return material
}

function groundShadow() {
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { halfSize: { value: new T.Vector2(mid, mid) } },
    vertexShader: `varying vec2 v; void main(){
      v=position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 v; uniform vec2 halfSize; void main(){
      vec2 edge=abs(v)-vec2(halfSize);
      float dist=length(max(edge,0.));
      float alpha=.19*exp(-1.05*dist*dist)+.13*exp(-.18*dist*dist);
      gl_FragColor=vec4(.12,.19,.24,alpha);
    }`,
  })
  const g = new T.Mesh(new T.PlaneGeometry(MAX_SIZE + 14, MAX_SIZE + 14), m)
  g.rotation.x = -Math.PI / 2
  g.position.set(mid + 0.25, -0.43, mid + 0.13)
  return g
}

function matrix(b: Brick, target = new T.Matrix4()) {
  const { w, d } = footprint(b)
  return target.makeRotationY(b.turn * Math.PI * 0.5).setPosition(b.x + w / 2, b.y * PLATE, b.z + d / 2)
}
export class Studio {
  renderer: T.WebGLRenderer
  scene = new T.Scene()
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000)
  target = new T.Vector3(mid, 5.15, mid)
  yaw = defaultYaw
  tilt = defaultTilt
  zoom = 1
  px = 1
  width = 1
  height = 1
  private frame = 0
  private marked = ''
  private modelHeight = 0
  private size: number = SIZE
  private boardW = SIZE
  private boardD = SIZE
  private groundPaint: Paint | null | undefined = null
  private editFrame?: BoardRect
  private editRect?: BoardRect
  private data = new Uint8Array((SIZE + 2) ** 2 * texHeight)
  private volume = new T.Data3DTexture(this.data, SIZE + 2, SIZE + 2, texHeight)
  private batches = new Map<string, T.InstancedMesh>()
  private distant = { value: false }
  private material = plastic(this.volume, this.distant)
  private ground = groundShadow()
  private board = new T.InstancedMesh(geometry(boardPart(SIZE)), this.material, 1)
  private patches = new T.InstancedMesh(studPatch(), this.material, (MAX_SIZE / PATCH_SIZE) ** 2)
  private sun: T.DirectionalLight
  private frustum = new T.Frustum()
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
    this.board.receiveShadow = true
    this.patches.receiveShadow = true
    this.patches.frustumCulled = false
    this.setGround()
    this.setSize(SIZE)
    this.outline.renderOrder = 3
    this.outline.visible = false
    this.scene.add(this.board, this.patches, this.ground, this.outline)
    this.resize()
    new ResizeObserver(() => this.resize()).observe(canvas)
    canvas.addEventListener('webglcontextrestored', () => {
      this.renderer.shadowMap.needsUpdate = true
      this.invalidate()
    })
  }
  setGround(paint?: Paint) {
    if (this.groundPaint === paint) return
    this.groundPaint = paint
    const color = new T.Color(groundColor(paint))
    this.board.setColorAt(0, color)
    this.board.instanceColor!.needsUpdate = true
    for (let i = 0; i < this.patches.instanceMatrix.count; i++) this.patches.setColorAt(i, color)
    this.patches.instanceColor!.needsUpdate = true
    this.invalidate()
  }
  private placeBoard({ x, z, w, d }: BoardRect) {
    const cx = x + w / 2,
      cz = z + d / 2
    const matrix = new T.Matrix4().makeScale(w / SIZE, 1, d / SIZE).setPosition(cx, -PLATE, cz)
    this.board.setMatrixAt(0, matrix)
    this.board.instanceMatrix.needsUpdate = true
    this.board.computeBoundingSphere()
    this.ground.position.set(cx + 0.25, -0.43, cz + 0.13)
    this.ground.material.uniforms.halfSize.value.set(w / 2, d / 2)
  }
  previewBoard(rect?: BoardRect, fit = false) {
    this.editRect = rect
    if (!rect || fit) this.editFrame = rect
    this.placeBoard(rect ?? { x: 0, z: 0, w: this.boardW, d: this.boardD })
    if (!rect || fit) this.view()
    else this.invalidate()
  }
  boardOverlay(rect: BoardRect) {
    const f = this.editFrame!
    return {
      left: this.width / 2 + (rect.x - f.x - f.w / 2) * this.px,
      top: this.height / 2 + (rect.z - f.z - f.d / 2) * this.px,
      width: rect.w * this.px,
      height: rect.d * this.px,
    }
  }
  private setSize(w: number, d = w) {
    this.boardW = w
    this.boardD = d
    this.size = Math.max(w, d)
    this.placeBoard({ x: 0, z: 0, w, d })
    const ratio = Math.max(1, this.size / SIZE)
    this.sun.target.position.set(w / 2, 0, d / 2)
    this.sun.position.set(w / 2 - 27 * ratio, 36 * ratio, d / 2 + 21 * ratio)
    const span = 21 * ratio
    Object.assign(this.sun.shadow.camera, {
      left: -span,
      right: span,
      top: span,
      bottom: -span,
      far: 90 * ratio,
    })
    this.sun.shadow.camera.updateProjectionMatrix()
    if (this.volume.image.width !== w + 2 || this.volume.image.height !== d + 2) {
      this.volume.dispose()
      this.data = new Uint8Array((w + 2) * (d + 2) * texHeight)
      Object.assign(this.volume.image, { width: w + 2, height: d + 2, data: this.data })
    }
  }
  private updateStuds() {
    this.distant.value = !!this.editFrame || useDistantStuds(this.px, this.coarse)
    this.patches.visible = !this.distant.value
    if (this.distant.value) return
    this.frustum.setFromProjectionMatrix(
      new T.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse),
    )
    const box = new T.Box3(),
      matrix = new T.Matrix4()
    let count = 0
    for (let z = 0; z < this.boardD; z += PATCH_SIZE)
      for (let x = 0; x < this.boardW; x += PATCH_SIZE) {
        box.min.set(x, 0, z)
        box.max.set(x + PATCH_SIZE, 0.2, z + PATCH_SIZE)
        if (this.frustum.intersectsBox(box))
          this.patches.setMatrixAt(count++, matrix.makeTranslation(x, 0, z))
      }
    this.patches.count = count
    this.patches.instanceMatrix.needsUpdate = true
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
    // A viewport change (e.g. phone rotation) must keep all handles reachable.
    this.editFrame = this.editRect
    this.view()
  }
  view() {
    const { width, height, camera } = this
    let { yaw, tilt, target } = this
    const f = this.editFrame
    if (f) {
      // Keep a fixed overhead projection throughout each drag. Reframe on release.
      yaw = 0
      tilt = Math.PI / 2 - 0.000001
      target = new T.Vector3(f.x + f.w / 2, 0, f.z + f.d / 2)
      const area = resizeViewport(width, height)
      this.px = Math.min(
        (width * 0.704) / f.w,
        (area.availableWidth * 0.9) / f.w,
        (area.availableHeight * 0.88) / f.d,
        55,
      )
    } else
      this.px =
        (Math.min(width / (width < 600 ? 36 : 40), height / 33.7) * this.zoom * SIZE) /
        Math.max(16, this.size)
    camera.left = -width / (2 * this.px)
    camera.right = -camera.left
    camera.top = height / (2 * this.px)
    camera.bottom = -camera.top
    camera.position.setFromSphericalCoords(120, Math.PI / 2 - tilt, yaw).add(target)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.updateStuds()
    this.onView?.()
    this.invalidate()
  }
  reset() {
    this.yaw = defaultYaw
    this.tilt = defaultTilt
    this.zoom = 1
    this.target.set(this.boardW / 2, this.modelHeight > 0 ? this.modelHeight : 1, this.boardD / 2)
    this.view()
  }
  pan(dx: number, dy: number) {
    this.target.add(new T.Vector3(-dx / this.px, dy / this.px, 0).applyQuaternion(this.camera.quaternion))
    this.view()
  }
  magnify(factor: number, anchor?: { x: number; z: number }) {
    const before = this.zoom
    this.zoom = T.MathUtils.clamp(this.zoom * factor, 0.35, (5 * this.size) / SIZE)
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
  sync(bricks: Brick[], grid: Grid, skip?: Set<number>) {
    this.modelHeight = Math.min(grid.height * PLATE * 0.35, 12)
    if (this.boardW !== grid.size || this.boardD !== grid.depth) {
      this.setSize(grid.size, grid.depth)
      this.reset()
    }
    const groups = new Map<Part, Brick[]>()
    for (const b of bricks)
      if (!skip?.has(b.id)) {
        if (enclosed(b, grid)) continue
        const part = visiblePart(b, grid)
        if (!groups.has(part)) groups.set(part, [])
        groups.get(part)!.push(b)
      }
    this.fillBatches(groups, this.batches, this.material)
    this.data.fill(0)
    const texSize = grid.size + 2
    for (let z = 1; z <= grid.depth; z++) this.data.fill(255, z * texSize + 1, z * texSize + grid.size + 1)
    for (const [column, levels] of grid.columns) {
      const idx = (column % grid.size) + 1 + (Math.floor(column / grid.size) + 1) * texSize
      for (const y of levels.keys()) {
        if (y < texHeight - 2) this.data[idx + (y + 1) * texSize * (grid.depth + 2)] = 255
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
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }
  // A single render of all visible library thumbnails using the editor context.
  thumbnails(parts: Part[], paint: Paint, outputs: HTMLCanvasElement[]) {
    if (!parts.length) return
    const size = this.coarse ? 168 : 224,
      tileH = this.coarse ? 111 : 148,
      cols = Math.min(6, parts.length),
      rows = Math.ceil(parts.length / cols)
    const scene = new T.Scene(),
      render = this.renderer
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
    const meshes = parts.map((part, i) => {
      const mesh = new T.InstancedMesh(geometry(part), mat, 1)
      const { w, d, h } = part
      const breadth = 0.83 * w + 0.56 * d
      const height = (h * PLATE + (part.studs ? 0.18 : 0)) * 0.88 + (0.56 * w + 0.83 * d) * 0.47
      const s = Math.min(0.32, 0.84 / breadth, 0.55 / height)
      const point = new T.Vector3(
        (i % cols) + 0.5 - cols / 2,
        ((rows / 2 - 0.5 - Math.floor(i / cols)) * tileH) / size,
        0,
      ).applyQuaternion(cam.quaternion)
      point.y -= ((h * PLATE + 0.12) * s) / 2
      mesh.setColorAt(0, new T.Color(colors[paint]))
      mesh.setMatrixAt(0, new T.Matrix4().makeScale(s, s, s).setPosition(point))
      scene.add(mesh)
      return mesh
    })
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
    meshes.forEach((m) => m.dispose())
    mat.dispose()
    render.setPixelRatio(ratio)
    render.setSize(this.width, this.height, false)
    this.invalidate()
  }
}
