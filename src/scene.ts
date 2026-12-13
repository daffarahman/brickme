import * as T from 'three'
import { basePart, geometry, visiblePart } from './geometry.ts'
import { Grid, PLATE, SIZE, colors, footprint, partOf, type Brick, type Part, type Paint } from './model.ts'

const rad = Math.PI / 180
const defaultYaw = 32 * rad,
  defaultTilt = 29 * rad
const mid = SIZE / 2
const texSize = SIZE + 2,
  texHeight = 128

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
}

// Bake contact shading into a small occupancy texture when a build changes.
// This works without a full-screen postprocessing pass or a second camera.
function plastic(occupancy?: T.Data3DTexture) {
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
      'varying vec3 brickWorld;\nuniform highp sampler3D cells;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 nWorld = inverseTransformDirection(normal,viewMatrix);
      vec3 cell = brickWorld.xzy * vec3(1.,1.,2.5) + vec3(1.,1.,1.);
      vec3 scale = vec3(${texSize}.,${texSize}.,${texHeight}.);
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

function groundShadow() {
  const m = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 v; void main(){
      v=position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`,
    fragmentShader: `varying vec2 v; void main(){
      vec2 edge=abs(v)-vec2(${mid}.);
      float dist=length(max(edge,0.));
      float alpha=.19*exp(-1.05*dist*dist)+.13*exp(-.18*dist*dist);
      gl_FragColor=vec4(.12,.19,.24,alpha);
    }`,
  })
  const g = new T.Mesh(new T.PlaneGeometry(SIZE + 14, SIZE + 14), m)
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
  private data = new Uint8Array(texSize * texSize * texHeight)
  private volume = new T.Data3DTexture(this.data, texSize, texSize, texHeight)
  private batches = new Map<string, T.InstancedMesh>()
  private material = plastic(this.volume)
  private ghost = new T.Mesh(
    new T.BufferGeometry(),
    new T.MeshPhongMaterial({ transparent: true, opacity: 0.73, depthWrite: false, shininess: 38 }),
  )
  private outline = new T.LineSegments(
    new T.EdgesGeometry(new T.BoxGeometry()),
    new T.LineBasicMaterial({ color: 0x176eff, depthTest: false, transparent: true, opacity: 0.92 }),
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
    lights(this.scene, true)
    const base = new T.InstancedMesh(geometry(basePart), this.material, 1)
    base.setMatrixAt(0, new T.Matrix4().makeTranslation(mid, -PLATE, mid))
    base.setColorAt(0, new T.Color('#90cf54'))
    base.receiveShadow = true
    base.castShadow = true
    this.outline.renderOrder = 3
    this.ghost.visible = this.outline.visible = false
    this.scene.add(base, groundShadow(), this.ghost, this.outline)
    this.resize()
    new ResizeObserver(() => this.resize()).observe(canvas)
    canvas.addEventListener('webglcontextrestored', () => {
      this.renderer.shadowMap.needsUpdate = true
      this.invalidate()
    })
  }
  private resize() {
    const c = this.renderer.domElement
    this.width = Math.max(1, c.clientWidth)
    this.height = Math.max(1, c.clientHeight)
    const mobile = matchMedia('(pointer: coarse)').matches
    const dpr = Math.min(
      mobile ? 1.5 : 2,
      Math.max(1.25, devicePixelRatio),
      Math.sqrt(3600000 / (this.width * this.height)),
    )
    this.renderer.setPixelRatio(dpr)
    this.renderer.setSize(this.width, this.height, false)
    this.view()
  }
  view() {
    const { yaw, tilt, width, height, camera, target } = this
    this.px = Math.min(width / (width < 600 ? 36 : 40), height / 33.7) * this.zoom
    camera.left = -width / (2 * this.px)
    camera.right = -camera.left
    camera.top = height / (2 * this.px)
    camera.bottom = -camera.top
    camera.position.setFromSphericalCoords(120, Math.PI / 2 - tilt, yaw).add(target)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.onView?.()
    this.invalidate()
  }
  reset() {
    this.yaw = defaultYaw
    this.tilt = defaultTilt
    this.zoom = 1
    this.target.set(mid, this.modelHeight > 0 ? this.modelHeight : 1, mid)
    this.view()
  }
  pan(dx: number, dy: number) {
    this.target.add(new T.Vector3(-dx / this.px, dy / this.px, 0).applyQuaternion(this.camera.quaternion))
    this.view()
  }
  magnify(factor: number) {
    this.zoom = T.MathUtils.clamp(this.zoom * factor, 0.35, 5)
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
  sync(bricks: Brick[], grid: Grid, skip?: number) {
    this.modelHeight = Math.min(grid.height * PLATE * 0.35, 12)
    const groups = new Map<Part, Brick[]>()
    for (const b of bricks)
      if (b.id !== skip) {
        const part = visiblePart(b, grid)
        if (!groups.has(part)) groups.set(part, [])
        groups.get(part)!.push(b)
      }
    for (const batch of this.batches.values()) batch.visible = false
    const m = new T.Matrix4(),
      tint = new T.Color()
    for (const [part, list] of groups) {
      const key = part.key
      let batch = this.batches.get(key)
      if (!batch || batch.instanceMatrix.count < list.length) {
        if (batch) {
          this.scene.remove(batch)
          batch.dispose()
        }
        const count = T.MathUtils.ceilPowerOfTwo(Math.max(8, list.length))
        batch = new T.InstancedMesh(geometry(part), this.material, count)
        batch.receiveShadow = batch.castShadow = true
        this.scene.add(batch)
        this.batches.set(key, batch)
      }
      batch.visible = true
      batch.count = list.length
      for (let i = 0; i < list.length; i++) {
        batch.setMatrixAt(i, matrix(list[i], m))
        batch.setColorAt(i, tint.set(colors[list[i].color]))
      }
      batch.instanceMatrix.needsUpdate = true
      batch.instanceColor!.needsUpdate = true
      batch.computeBoundingSphere()
    }
    this.data.fill(0)
    for (let z = 0; z < SIZE; z++)
      for (let x = 0; x < SIZE; x++) {
        const idx = x + 1 + (z + 1) * texSize
        this.data[idx] = 255
        for (const y of grid.columns[z * SIZE + x].keys()) {
          if (y < texHeight - 2) this.data[idx + (y + 1) * texSize * texSize] = 255
        }
      }
    this.volume.needsUpdate = true
    this.renderer.shadowMap.needsUpdate = true
    this.invalidate()
  }
  mark(b?: Brick, ghost = false, valid = true) {
    const state = b ? [b.key, b.x, b.y, b.z, b.turn, b.color, ghost, valid].join('/') : ''
    if (this.marked === state) return
    this.marked = state
    this.ghost.visible = !!b && ghost
    this.outline.visible = !!b
    if (b) {
      const { w, d, h } = footprint(b)
      this.outline.scale.set(w + 0.03, h * PLATE + 0.04, d + 0.03)
      this.outline.position.set(b.x + w / 2, (b.y + h / 2) * PLATE, b.z + d / 2)
      this.outline.material.color.set(valid ? '#0974ff' : '#e0002e')
      if (ghost) {
        this.ghost.geometry = geometry(partOf(b))
        this.ghost.material.color.set(valid ? colors[b.color] : '#fd2b4f')
        this.ghost.matrixAutoUpdate = false
        matrix(b, this.ghost.matrix)
        this.ghost.matrixWorldNeedsUpdate = true
      }
    }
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
    const size = 224,
      tileH = 148,
      cols = 6,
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
