import type { Vec3 } from '../shared/passage.ts'
import type { Look, Sky } from '../shared/player.ts'
import finishCode from './finish.wgsl?raw'
import { cross, lookAt, multiply, orthographic, perspective, sub, unit } from './math.ts'
import worldCode from './shaders.wgsl?raw'
import type { ChunkMesh } from './world.worker.ts'
import { TRAIL } from './body.ts'

export type Scene = {
  eye: Vec3; target: Vec3; seconds: number; sky: Sky; looks: Look[]
  god: Vec3; godBrightness: number; focus: Vec3; reach: number; making: number
  /** Where the god has just been, newest first. */
  trail: Vec3[]
  /** How far clay that just changed has slid from its old surface to its new one, 0 to 1. */
  slide: number
}
type Chunk = { vertices: GPUBuffer; indices: GPUBuffer; count: number; update: number }
type Targets = {
  textures: GPUTexture[]; many: GPUTextureView; depth: GPUTextureView; a: GPUTextureView; b: GPUTextureView; picture: GPUTextureView
  bright: GPUBindGroup; across: GPUBindGroup; down: GPUBindGroup; finish: GPUBindGroup
}
type Pipes = Record<'shadow' | 'clay' | 'sky' | 'sea' | 'mote' | 'stream' | 'trail' | 'god' | 'bright' | 'across' | 'down' | 'finish', GPURenderPipeline>

const FOV = 0.82, SHADOW = 2048, SAMPLES = 4, MOTES = 260, STREAM = 140, MAX_LOOKS = 32
/** Bytes per vertex, matching STRIDE in the worker. */
const VERTEX_BYTES = 36
const HDR: GPUTextureFormat = 'rgba16float'
const LOOKS_AT = 72
const TRAIL_AT = LOOKS_AT + MAX_LOOKS * 8
const UNIFORM_FLOATS = TRAIL_AT + TRAIL * 4

const linear = (hex: string): Vec3 => [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2) as Vec3
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

export class Renderer {
  readonly card: string
  /** Where the last drawn frame put a world position, 0 to 1 across and down. Null when it's behind the eye. */
  project: (p: Vec3) => [number, number] | null = () => null
  private readonly device: GPUDevice
  private readonly canvas: HTMLCanvasElement
  private readonly context: GPUCanvasContext
  private readonly uniforms: GPUBuffer
  private readonly shadowView: GPUTextureView
  private readonly sampler: GPUSampler
  private readonly worldGroup: GPUBindGroup
  private readonly shadowGroup: GPUBindGroup
  private readonly pipes: Pipes
  private readonly data = new Float32Array(UNIFORM_FLOATS)
  private readonly chunks = new Map<number, Chunk>()
  private update = 0
  private size = [0, 0]
  private targets: Targets | null = null

  static async create(canvas: HTMLCanvasElement): Promise<Renderer | null> {
    const adapter = await navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' })
    if (!adapter) return null
    const { vendor, architecture, description } = adapter.info
    return new Renderer(canvas, await adapter.requestDevice(), [vendor, architecture, description].filter(Boolean).join(' '))
  }

  private constructor(canvas: HTMLCanvasElement, device: GPUDevice, card: string) {
    this.canvas = canvas; this.device = device; this.card = card
    const format = navigator.gpu.getPreferredCanvasFormat()
    this.context = canvas.getContext('webgpu')!
    this.context.configure({ device, format, alphaMode: 'opaque' })
    device.addEventListener('uncapturederror', e => console.error(e.error.message))

    const world = device.createShaderModule({ code: worldCode }), finish = device.createShaderModule({ code: finishCode })
    this.uniforms = device.createBuffer({ size: UNIFORM_FLOATS * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
    this.shadowView = device.createTexture({
      size: [SHADOW, SHADOW], format: 'depth32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    }).createView()
    this.sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })

    const both = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT
    const worldLayout = device.createBindGroupLayout({ entries: [
      { binding: 0, visibility: both, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth' } },
      { binding: 2, visibility: GPUShaderStage.FRAGMENT, sampler: { type: 'comparison' } },
    ] })
    const shadowLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: both, buffer: {} }] })
    this.worldGroup = device.createBindGroup({ layout: worldLayout, entries: [
      { binding: 0, resource: { buffer: this.uniforms } },
      { binding: 1, resource: this.shadowView },
      { binding: 2, resource: device.createSampler({ compare: 'less', magFilter: 'linear', minFilter: 'linear' }) },
    ] })
    this.shadowGroup = device.createBindGroup({ layout: shadowLayout, entries: [{ binding: 0, resource: { buffer: this.uniforms } }] })

    const vertices: GPUVertexBufferLayout = { arrayStride: VERTEX_BYTES, attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
      { shaderLocation: 2, offset: 24, format: 'float32x3' },
    ] }
    const layout = device.createPipelineLayout({ bindGroupLayouts: [worldLayout] })
    const keepAlpha: GPUBlendComponent = { srcFactor: 'zero', dstFactor: 'one' }
    const add: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: keepAlpha }
    const over: GPUBlendState = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: keepAlpha }
    const drawn = (vertex: string, fragment: string, o: { write: boolean; compare?: GPUCompareFunction; blend?: GPUBlendState; clay?: boolean }) =>
      device.createRenderPipeline({
        layout,
        vertex: { module: world, entryPoint: vertex, buffers: o.clay ? [vertices] : [] },
        fragment: { module: world, entryPoint: fragment, targets: [{ format: HDR, blend: o.blend }] },
        primitive: { cullMode: o.clay ? 'back' : 'none' },
        multisample: { count: SAMPLES },
        depthStencil: { format: 'depth24plus', depthWriteEnabled: o.write, depthCompare: o.compare ?? 'less' },
      })
    const flat = (fragment: string, target: GPUTextureFormat) => device.createRenderPipeline({
      layout: 'auto',
      vertex: { module: finish, entryPoint: 'screenVertex' },
      fragment: { module: finish, entryPoint: fragment, targets: [{ format: target }] },
    })
    this.pipes = {
      shadow: device.createRenderPipeline({
        layout: device.createPipelineLayout({ bindGroupLayouts: [shadowLayout] }),
        vertex: { module: world, entryPoint: 'shadowVertex', buffers: [vertices] },
        primitive: { cullMode: 'none' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2 },
      }),
      clay: drawn('clayVertex', 'clayFragment', { write: true, clay: true }),
      sky: drawn('screenVertex', 'skyFragment', { write: false, compare: 'less-equal' }),
      sea: drawn('seaVertex', 'seaFragment', { write: true, blend: over }),
      mote: drawn('moteVertex', 'moteFragment', { write: false, blend: add }),
      stream: drawn('streamVertex', 'moteFragment', { write: false, blend: add }),
      trail: drawn('trailVertex', 'moteFragment', { write: false, blend: add }),
      god: drawn('godVertex', 'godFragment', { write: false, blend: add }),
      bright: flat('brightFragment', HDR),
      across: flat('acrossFragment', HDR),
      down: flat('downFragment', HDR),
      finish: flat('finishFragment', format),
    }
  }

  /** Takes one update's worth of changed clay. Everything else counts as settled from here on. */
  setChunks(meshes: ChunkMesh[]): void {
    this.update++
    meshes.forEach(m => this.setChunk(m))
  }

  private setChunk({ chunk, vertices, indices }: ChunkMesh): void {
    const old = this.chunks.get(chunk)
    const drop = () => { old?.vertices.destroy(); old?.indices.destroy() }
    if (!indices.length) { drop(); this.chunks.delete(chunk); return }
    const fits = old && old.vertices.size >= vertices.byteLength && old.indices.size >= indices.byteLength
    const room = (bytes: number, usage: number) =>
      this.device.createBuffer({ size: Math.ceil((bytes * 1.3) / 4) * 4, usage: usage | GPUBufferUsage.COPY_DST })
    if (!fits) drop()
    const next: Chunk = fits ? old : { vertices: room(vertices.byteLength, GPUBufferUsage.VERTEX), indices: room(indices.byteLength, GPUBufferUsage.INDEX), count: 0, update: 0 }
    this.device.queue.writeBuffer(next.vertices, 0, vertices as Float32Array<ArrayBuffer>)
    this.device.queue.writeBuffer(next.indices, 0, indices as Uint32Array<ArrayBuffer>)
    next.count = indices.length
    next.update = this.update
    this.chunks.set(chunk, next)
  }

  private resize(width: number, height: number): Targets {
    if (this.targets && this.size[0] === width && this.size[1] === height) return this.targets
    this.size = [width, height]
    this.canvas.width = width; this.canvas.height = height
    this.targets?.textures.forEach(t => t.destroy())
    const textures: GPUTexture[] = []
    const make = (w: number, h: number, format: GPUTextureFormat, sampleCount = 1) => {
      const usage = GPUTextureUsage.RENDER_ATTACHMENT | (sampleCount === 1 ? GPUTextureUsage.TEXTURE_BINDING : 0)
      const t = this.device.createTexture({ size: [Math.max(1, w), Math.max(1, h)], format, sampleCount, usage })
      textures.push(t)
      return t.createView()
    }
    const picture = make(width, height, HDR), a = make(width >> 2, height >> 2, HDR), b = make(width >> 2, height >> 2, HDR)
    const read = (pipe: GPURenderPipeline, from: GPUTextureView, glow?: GPUTextureView) => {
      const entries: GPUBindGroupEntry[] = [{ binding: 0, resource: from }, { binding: 1, resource: this.sampler }]
      if (glow) entries.push({ binding: 2, resource: glow })
      return this.device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries })
    }
    return (this.targets = {
      textures, picture, a, b, many: make(width, height, HDR, SAMPLES), depth: make(width, height, 'depth24plus', SAMPLES),
      bright: read(this.pipes.bright, picture), across: read(this.pipes.across, a),
      down: read(this.pipes.down, b), finish: read(this.pipes.finish, picture, a),
    })
  }

  private fill(s: Scene, aspect: number): void {
    const d = this.data
    const forward = unit(sub(s.target, s.eye)), right = unit(cross(forward, [0, 1, 0])), up = cross(right, forward), tall = Math.tan(FOV / 2)
    const viewProj = multiply(perspective(FOV, aspect, 0.3, 2500), lookAt(s.eye, s.target))
    const toward = (height: number, direction: number): Vec3 => {
      const h = (height * Math.PI) / 180, a = (direction * Math.PI) / 180
      return [Math.sin(a) * Math.cos(h), Math.sin(h), Math.cos(a) * Math.cos(h)]
    }
    const { sunHeight, sunDirection } = s.sky
    const night = 1 - smooth(-10, 2, sunHeight), moon = sunHeight < -4
    const light = moon ? toward(48, sunDirection + 140) : toward(Math.max(sunHeight, 0.5), sunDirection)
    const strength = moon ? 0.14 * smooth(4, 9, -sunHeight) : smooth(-4, 5, sunHeight)
    const middle: Vec3 = [0, 6, 0], far: Vec3 = [light[0] * 110, 6 + light[1] * 110, light[2] * 110]
    d.set(viewProj, 0)
    d.set(multiply(orthographic(68, 10, 210), lookAt(far, middle)), 16)
    d.set([
      ...s.eye, s.seconds,
      ...right.map(v => v * tall * aspect), 0,
      ...up.map(v => v * tall), 0,
      ...forward, 0,
      ...light, strength,
      ...(moon ? [0.55, 0.7, 1] : linear(s.sky.sunColor)), s.sky.fog,
      ...linear(s.sky.skyColor), night,
      ...s.god, s.godBrightness,
      ...s.focus, s.reach,
      s.making, Math.max(0, s.focus[1] - s.reach), Math.sin((sunHeight * Math.PI) / 180), s.slide,
    ], 32)
    s.looks.slice(0, MAX_LOOKS).forEach((l, i) =>
      d.set([...linear(l.substance.color), l.substance.shine, l.substance.glow, l.heat, 0, 0], LOOKS_AT + i * 8))
    s.trail.slice(0, TRAIL).forEach((p, i) => d.set([...p, 0], TRAIL_AT + i * 4))
    this.device.queue.writeBuffer(this.uniforms, 0, d)
    this.project = ([x, y, z]) => {
      const at = (r: number) => viewProj[r] * x + viewProj[4 + r] * y + viewProj[8 + r] * z + viewProj[12 + r]
      return at(3) > 0 ? [(at(0) / at(3)) * 0.5 + 0.5, 0.5 - (at(1) / at(3)) * 0.5] : null
    }
  }

  draw(scene: Scene, width: number, height: number): void {
    const t = this.resize(width, height), p = this.pipes
    this.fill(scene, width / height)
    const encoder = this.device.createCommandEncoder()
    const clay = (pass: GPURenderPassEncoder) => {
      for (const c of this.chunks.values()) {
        pass.setVertexBuffer(0, c.vertices); pass.setIndexBuffer(c.indices, 'uint32'); pass.drawIndexed(c.count, 1, 0, 0, c.update === this.update ? 0 : 1)
      }
    }
    const shadow = encoder.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: this.shadowView, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    })
    shadow.setPipeline(p.shadow); shadow.setBindGroup(0, this.shadowGroup); clay(shadow); shadow.end()

    const main = encoder.beginRenderPass({
      colorAttachments: [{ view: t.many, resolveTarget: t.picture, loadOp: 'clear', storeOp: 'discard' }],
      depthStencilAttachment: { view: t.depth, depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    })
    main.setBindGroup(0, this.worldGroup)
    main.setPipeline(p.clay); clay(main)
    main.setPipeline(p.sky); main.draw(3)
    main.setPipeline(p.sea); main.draw(6)
    if (scene.making > 0.01) { main.setPipeline(p.mote); main.draw(6, MOTES); main.setPipeline(p.stream); main.draw(6, STREAM) }
    main.setPipeline(p.trail); main.draw(6, TRAIL)
    main.setPipeline(p.god); main.draw(6)
    main.end()

    const flat = (view: GPUTextureView, pipe: GPURenderPipeline, group: GPUBindGroup) => {
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] })
      pass.setPipeline(pipe); pass.setBindGroup(0, group); pass.draw(3); pass.end()
    }
    flat(t.a, p.bright, t.bright)
    flat(t.b, p.across, t.across)
    flat(t.a, p.down, t.down)
    flat(this.context.getCurrentTexture().createView(), p.finish, t.finish)
    this.device.queue.submit([encoder.finish()])
  }
}
