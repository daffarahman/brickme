import * as T from 'three'
import type { Brick } from './model.ts'

export type ScreenBox = { left: number; top: number; width: number; height: number }

// Render just the requested rectangle once on release. Depth testing leaves
// the frontmost instance at each pixel, including studs, holes and bevels.
// ID zero belongs to the background. Only real bricks join this camera layer.
const pickLayer = 1
export class BoxSelection {
  private offsets = new Map<T.Object3D, number>()
  private bricks: Brick[] = []
  private material = new T.ShaderMaterial({
    uniforms: { firstIndex: { value: 0 } },
    blending: T.NoBlending,
    vertexShader: `
      uniform int firstIndex;
      flat out vec3 encoded;
      void main() {
        int id = firstIndex + gl_InstanceID;
        encoded = vec3(id & 255, (id >> 8) & 255, (id >> 16) & 255) / 255.;
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      flat in vec3 encoded;
      void main() { gl_FragColor = vec4(encoded, 1.); }`,
  })

  constructor() {
    this.material.onBeforeRender = (_renderer, _scene, _camera, _geometry, mesh) => {
      this.material.uniforms.firstIndex.value = this.offsets.get(mesh)
      this.material.uniformsNeedUpdate = true
    }
  }
  clear() {
    this.bricks.length = 0
    this.offsets.clear()
  }
  add(batch: T.InstancedMesh, bricks: Brick[]) {
    batch.layers.enable(pickLayer)
    this.offsets.set(batch, this.bricks.length + 1)
    for (const b of bricks) this.bricks.push(b)
  }
  pick(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.OrthographicCamera, box: ScreenBox) {
    const hits = new Set<Brick>()
    if (!this.bricks.length) return hits
    const canvas = renderer.domElement
    const sx = canvas.width / canvas.clientWidth,
      sy = canvas.height / canvas.clientHeight
    const x = Math.floor(box.left * sx),
      y = Math.floor(box.top * sy)
    const width = Math.ceil((box.left + box.width) * sx) - x
    const height = Math.ceil((box.top + box.height) * sy) - y
    if (width <= 0 || height <= 0) return hits

    const view = camera.clone()
    view.layers.set(pickLayer)
    view.setViewOffset(canvas.width, canvas.height, x, y, width, height)
    const target = new T.WebGLRenderTarget(width, height)
    const pixels = new Uint8Array(width * height * 4)
    const previous = renderer.getRenderTarget()
    const material = scene.overrideMaterial
    const shadows = renderer.shadowMap.needsUpdate
    try {
      renderer.shadowMap.needsUpdate = false
      scene.overrideMaterial = this.material
      renderer.setRenderTarget(target)
      renderer.render(scene, view)
      renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels)
    } finally {
      renderer.setRenderTarget(previous)
      scene.overrideMaterial = material
      renderer.shadowMap.needsUpdate = shadows
      target.dispose()
    }
    for (let i = 0; i < pixels.length; i += 4) {
      const index = pixels[i] | (pixels[i + 1] << 8) | (pixels[i + 2] << 16)
      if (index) hits.add(this.bricks[index - 1])
    }
    return hits
  }
}
