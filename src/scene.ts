import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineLoop,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  PerspectiveCamera,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import { BODIES, BODY_BY_ID, type BodyInfo } from './catalog'
import {
  PLANETS,
  Ephemeris,
  cometOrbit,
  cometScene,
  julianDate,
  moonOrbit,
  planetOrbit,
  poleScene,
} from './ephemeris'
import { auToSceneDistance, sceneRadius, systemSpan } from './scale'

const ZERO = new Vector3()
const Y_AXIS = new Vector3(0, 1, 0)

interface LoadedTexture {
  texture: Texture
  fallback: boolean
}

interface Runtime {
  info: BodyInfo
  pivot: Group
  spin: Group
  poleQuat: Quaternion
  mesh: Mesh
  clouds?: Mesh
  tag: HTMLButtonElement
  label: CSS2DObject
  orbit: Line | null
  orbitLocal: boolean
  tail: Points | null
  tailPositions: Float32Array | null
  tailSeeds: Float32Array | null
  tailMaterial: PointsMaterial | null
  radius: number
}

function asset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}

function canvasTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

function paintBody(id: string, tint: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvasTexture(canvas)
  ctx.fillStyle = tint
  ctx.fillRect(0, 0, 512, 256)
  const banded = id === 'jupiter' || id === 'saturn' || id === 'uranus' || id === 'neptune' || id === 'sun'
  if (banded) {
    for (let y = 0; y < 256; y += 1) {
      const wave = 0.5 + 0.5 * Math.sin(y * 0.17)
      ctx.fillStyle = `rgba(255,255,255,${0.03 + wave * 0.1})`
      ctx.fillRect(0, y, 512, 1)
    }
  }
  for (let i = 0; i < 1200; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.16})`
    ctx.fillRect(Math.random() * 512, Math.random() * 256, 2, 2)
  }
  if (id === 'europa') {
    ctx.strokeStyle = 'rgba(170, 78, 62, 0.75)'
    ctx.lineWidth = 2
    for (let i = 0; i < 16; i += 1) {
      ctx.beginPath()
      ctx.moveTo(Math.random() * 512, Math.random() * 256)
      ctx.lineTo(Math.random() * 512, Math.random() * 256)
      ctx.stroke()
    }
  }
  return canvasTexture(canvas)
}

function paintGalaxy(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvasTexture(canvas)
  ctx.fillStyle = '#070910'
  ctx.fillRect(0, 0, 1024, 512)
  const gradient = ctx.createLinearGradient(0, 160, 0, 350)
  gradient.addColorStop(0, 'rgba(190, 198, 230, 0)')
  gradient.addColorStop(0.5, 'rgba(214, 208, 232, 0.62)')
  gradient.addColorStop(1, 'rgba(190, 198, 230, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 1024, 512)
  for (let i = 0; i < 2200; i += 1) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.75})`
    ctx.fillRect(Math.random() * 1024, Math.random() * 512, 1.3, 1.3)
  }
  return canvasTexture(canvas)
}

function paintRing(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvasTexture(canvas)
  ctx.clearRect(0, 0, 1024, 64)
  const bands: Array<[number, number, number]> = [
    [0.08, 0.2, 0.35],
    [0.24, 0.58, 0.9],
    [0.62, 0.72, 0.38],
    [0.76, 0.98, 0.72],
  ]
  for (const [from, to, alpha] of bands) {
    ctx.fillStyle = `rgba(226, 206, 170, ${alpha})`
    ctx.fillRect(from * 1024, 0, (to - from) * 1024, 64)
  }
  const texture = canvasTexture(canvas)
  texture.wrapT = RepeatWrapping
  return texture
}

function colorizeRing(image: CanvasImageSource, width: number, height: number): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return paintRing()
  ctx.drawImage(image, 0, 0, width, height)
  const pixels = ctx.getImageData(0, 0, width, height)
  const data = pixels.data
  for (let i = 0; i < data.length; i += 4) {
    const luma = (data[i] + data[i + 1] + data[i + 2]) / (3 * 255)
    const mask = Math.max(data[i + 3] / 255, luma)
    data[i] = Math.min(255, 36 + 190 * mask)
    data[i + 1] = Math.min(255, 24 + 158 * mask)
    data[i + 2] = Math.min(255, 14 + 108 * mask)
    data[i + 3] = Math.min(255, mask * 255)
  }
  ctx.putImageData(pixels, 0, 0)
  const texture = canvasTexture(canvas)
  texture.wrapT = RepeatWrapping
  return texture
}

function imageSize(image: CanvasImageSource): { width: number; height: number } | null {
  if (image instanceof HTMLImageElement && image.naturalWidth > 0) {
    return { width: image.naturalWidth, height: image.naturalHeight }
  }
  if (image instanceof HTMLCanvasElement && image.width > 0) {
    return { width: image.width, height: image.height }
  }
  return null
}

function softPoint(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvasTexture(canvas)
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,0.95)')
  gradient.addColorStop(0.28, 'rgba(255,255,255,0.45)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  return canvasTexture(canvas)
}

function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvasTexture(canvas)
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(255, 247, 232, 0.95)')
  gradient.addColorStop(0.15, 'rgba(255, 214, 150, 0.5)')
  gradient.addColorStop(0.4, 'rgba(255, 164, 80, 0.14)')
  gradient.addColorStop(1, 'rgba(255, 150, 50, 0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 256, 256)
  return canvasTexture(canvas)
}

function makeRing(inner: number, outer: number, segments = 160): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  for (let i = 0; i <= segments; i += 1) {
    const angle = (i / segments) * Math.PI * 2
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const u = i / segments
    positions.push(cos * inner, 0, sin * inner, cos * outer, 0, sin * outer)
    uvs.push(0, u, 1, u)
  }
  for (let i = 0; i < segments; i += 1) {
    const base = i * 2
    indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function loadTexture(url: string, fallback: () => Texture, ring = false): Promise<LoadedTexture> {
  return new Promise((resolve) => {
    new TextureLoader().load(
      url,
      (texture) => {
        if (ring) {
          const size = imageSize(texture.image as CanvasImageSource)
          if (!size) {
            texture.dispose()
            resolve({ texture: paintRing(), fallback: true })
            return
          }
          const colored = colorizeRing(texture.image as CanvasImageSource, Math.min(2048, size.width), Math.max(8, size.height))
          texture.dispose()
          resolve({ texture: colored, fallback: false })
          return
        }
        texture.colorSpace = SRGBColorSpace
        resolve({ texture, fallback: false })
      },
      undefined,
      () => resolve({ texture: fallback(), fallback: true }),
    )
  })
}

export class SolarSystem {
  readonly scene = new Scene()
  readonly camera: PerspectiveCamera
  readonly dom: HTMLCanvasElement
  onSelect: ((id: string) => void) | null = null
  onViewResize: (() => void) | null = null
  readonly renderer: WebGLRenderer
  readonly dolly = new Group()
  private readonly labels: CSS2DRenderer
  private readonly ephemeris = new Ephemeris()
  private readonly bodies = new Map<string, Runtime>()
  private readonly pickables: Mesh[] = []
  private readonly raycaster = new Raycaster()
  private readonly pointer = new Vector2()
  private readonly sphere = new SphereGeometry(1, 40, 24)
  private readonly overview = new Vector3()
  private readonly tmpA = new Vector3()
  private readonly tmpB = new Vector3()
  private readonly tmpC = new Vector3()
  private readonly projected = new Vector3()
  private readonly placedLabels: Array<{ x: number; y: number }> = []
  private readonly trailKnots = Array.from({ length: 36 }, () => new Vector3())
  private readonly trailDist = new Float64Array(36)
  private readonly sky = new Group()
  private orbitsOn = true
  private labelsOn = true
  private selected: string | null = null
  private elapsed = 0
  private coarse: boolean

  constructor(private readonly view: HTMLElement) {
    this.coarse = window.matchMedia('(pointer: coarse)').matches || window.innerWidth < 800
    this.camera = new PerspectiveCamera(46, 1, 0.05, 12000)
    this.renderer = new WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.coarse ? 1.5 : 1.75))
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x070910)
    this.renderer.xr.enabled = true
    this.renderer.xr.setReferenceSpaceType('local')
    this.dolly.add(this.camera)
    this.scene.add(this.dolly)
    this.dom = this.renderer.domElement
    this.labels = new CSS2DRenderer()
    this.labels.domElement.className = 'labels'
    this.view.append(this.dom, this.labels.domElement)
    this.scene.add(new AmbientLight(0xc5cce0, 0.2))
    this.scene.add(new HemisphereLight(0xd7e0f4, 0x1b140e, 0.14))
    this.scene.add(new PointLight(0xfff3e2, 3.4, 0, 0))
    this.scene.add(this.sky)
    const observer = new ResizeObserver(() => this.resize())
    observer.observe(this.view)
    this.resize()
  }

  async load(onProgress: (ratio: number, label: string) => void): Promise<void> {
    onProgress(0.04, 'Загрузка текстур')
    const textures = await this.loadTextures(onProgress)
    const anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy())
    for (const entry of textures.values()) entry.texture.anisotropy = anisotropy
    onProgress(0.78, 'Сборка системы')
    this.buildSky(textures.get('milkyway')?.texture ?? paintGalaxy())
    this.buildBodies(textures)
    onProgress(0.86, 'Расчёт орбит')
    await new Promise((resolve) => window.setTimeout(resolve, 20))
    this.rebuildOrbits(new Date())
    onProgress(1, 'Готово')
  }

  update(date: Date, dt: number): void {
    this.elapsed += dt
    this.ephemeris.update(date)
    this.sky.rotation.y += dt * 0.003
    const day = julianDate(date) - 2_451_545
    for (const runtime of this.bodies.values()) {
      const position = this.ephemeris.scenePos.get(runtime.info.id)
      if (position) runtime.pivot.position.copy(position)
      runtime.spin.quaternion.copy(runtime.poleQuat)
      if (runtime.info.rotationHours !== 0) {
        const turns = day / (runtime.info.rotationHours / 24)
        runtime.spin.rotateY(turns * Math.PI * 2)
      }
      if (runtime.clouds) runtime.clouds.rotation.y = day * 0.18
      this.updateTail(runtime, date)
    }
  }

  render(): void {
    this.updateVisibility()
    this.scene.updateMatrixWorld(true)
    if (!this.renderer.xr.isPresenting) this.labels.render(this.scene, this.camera)
    this.renderer.render(this.scene, this.camera)
  }

  resize(): void {
    if (this.renderer.xr.isPresenting) return
    const width = this.view.clientWidth
    const height = Math.max(1, this.view.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    this.labels.setSize(width, height)
    this.onViewResize?.()
  }

  rebuildOrbits(date: Date): void {
    try {
      for (const planet of PLANETS) {
        const info = BODY_BY_ID.get(planet.id)
        if (!info) continue
        this.attachOrbit(planet.id, planetOrbit(planet.body, info.periodDays, date, 160), true, false)
      }
      for (const info of BODIES) {
        if (info.kind !== 'moon') continue
        this.attachOrbit(info.id, moonOrbit(info, date, 96), true, true)
      }
      for (const id of ['halley', 'encke', 'halebopp']) {
        const orbit = cometOrbit(id, 240)
        this.attachOrbit(id, orbit.points, orbit.closed, false)
      }
    } catch (error) {
      console.warn('Не удалось пересчитать орбиты', error)
    }
  }

  setOrbits(on: boolean): void {
    this.orbitsOn = on
  }

  setLabels(on: boolean): void {
    this.labelsOn = on
  }

  setSelected(id: string | null): void {
    this.selected = id
    for (const runtime of this.bodies.values()) {
      runtime.tag.classList.toggle('is-on', runtime.info.id === id)
    }
  }

  pick(clientX: number, clientY: number): string | null {
    const rect = this.dom.getBoundingClientRect()
    this.pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1
    this.pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1
    this.raycaster.setFromCamera(this.pointer, this.camera)
    this.scene.updateMatrixWorld(true)
    const hits = this.raycaster.intersectObjects(this.pickables, false)
    const id = hits[0]?.object.userData.id
    return typeof id === 'string' ? id : null
  }

  pickRay(origin: Vector3, direction: Vector3): string | null {
    this.raycaster.set(origin, direction)
    const hits = this.raycaster.intersectObjects(this.pickables, false)
    const id = hits[0]?.object.userData.id
    return typeof id === 'string' ? id : null
  }

  positionOf(id: string): Vector3 {
    return this.ephemeris.scenePos.get(id) ?? ZERO
  }

  auSun(id: string): number {
    return this.ephemeris.auSun.get(id) ?? 0
  }

  auParent(id: string): number {
    return this.ephemeris.auParent.get(id) ?? 0
  }

  focusDistance(id: string): number {
    const info = BODY_BY_ID.get(id)
    if (!info) return this.fit(systemSpan())
    const radius = sceneRadius(info.kind, info.radiusKm)
    if (info.kind === 'comet') return Math.max(this.fit(16), 16)
    return this.distanceForDisk(radius, 0.8)
  }

  overviewPosition(): Vector3 {
    return this.overview.set(0.12, 0.38, 0.92).normalize().multiplyScalar(this.fit(auToSceneDistance(30.1) * 1.12))
  }

  private distanceForDisk(radius: number, fraction: number): number {
    const vertical = MathUtils.degToRad(this.camera.fov) * 0.5
    const horizontal = Math.atan(Math.tan(vertical) * Math.max(this.camera.aspect, 0.05))
    const limb = Math.atan(fraction * Math.tan(Math.min(vertical, horizontal)))
    return Math.max(radius / Math.sin(Math.max(limb, 0.01)), radius * 1.2)
  }

  private fit(radius: number): number {
    const vertical = MathUtils.degToRad(this.camera.fov) * 0.5
    const horizontal = Math.atan(Math.tan(vertical) * Math.max(this.camera.aspect, 0.35))
    return (radius / Math.tan(Math.min(vertical, horizontal))) * 1.14
  }

  private async loadTextures(onProgress: (ratio: number, label: string) => void): Promise<Map<string, LoadedTexture>> {
    const jobs: Array<{ key: string; url: string; fallback: () => Texture; ring?: boolean }> = []
    for (const body of BODIES) {
      if (!body.texture) continue
      jobs.push({
        key: body.id,
        url: asset(body.texture),
        fallback: () => paintBody(body.id, body.color),
      })
      if (body.clouds) {
        jobs.push({
          key: `${body.id}:clouds`,
          url: asset(body.clouds),
          fallback: () => paintBody(body.id, '#ffffff'),
        })
      }
    }
    jobs.push({ key: 'ring', url: asset('textures/saturn-ring.png'), fallback: () => paintRing(), ring: true })
    jobs.push({ key: 'milkyway', url: asset('textures/milkyway.jpg'), fallback: () => paintGalaxy() })
    const loaded = new Map<string, LoadedTexture>()
    let done = 0
    await Promise.all(
      jobs.map(async (job) => {
        const entry = await loadTexture(job.url, job.fallback, job.ring)
        loaded.set(job.key, entry)
        done += 1
        onProgress(0.08 + (done / jobs.length) * 0.66, 'Загрузка текстур')
      }),
    )
    return loaded
  }

  private buildSky(texture: Texture): void {
    const milky = new Mesh(
      new SphereGeometry(4300, 48, 32),
      new MeshBasicMaterial({ map: texture, side: BackSide, depthWrite: false, toneMapped: false }),
    )
    milky.raycast = () => {}
    milky.rotation.x = 0.62
    milky.rotation.z = 0.18
    const count = this.coarse ? 700 : 2200
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i += 1) {
      const radius = 3400 + Math.random() * 700
      const theta = Math.random() * Math.PI * 2
      const z = Math.random() * 2 - 1
      const ring = Math.sqrt(Math.max(0, 1 - z * z))
      positions[i * 3] = radius * ring * Math.cos(theta)
      positions[i * 3 + 1] = radius * z
      positions[i * 3 + 2] = radius * ring * Math.sin(theta)
      const warm = Math.random()
      const shade = 0.72 + Math.random() * 0.28
      colors[i * 3] = shade * (warm > 0.82 ? 1 : 0.86)
      colors[i * 3 + 1] = shade * 0.9
      colors[i * 3 + 2] = shade * (warm < 0.12 ? 1 : 0.82)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(positions, 3))
    geometry.setAttribute('color', new BufferAttribute(colors, 3))
    const stars = new Points(
      geometry,
      new PointsMaterial({
        size: this.coarse ? 1.15 : 1.45,
        sizeAttenuation: false,
        vertexColors: true,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    )
    stars.raycast = () => {}
    this.sky.add(milky, stars)
  }

  private buildBodies(textures: Map<string, LoadedTexture>): void {
    for (const info of BODIES) {
      const radius = sceneRadius(info.kind, info.radiusKm)
      const pivot = new Group()
      const spin = new Group()
      const pole = new Vector3()
      poleScene(info.poleRa, info.poleDec, pole)
      if (pole.lengthSq() < 1e-8) pole.set(0, 1, 0)
      const poleQuat = new Quaternion().setFromUnitVectors(Y_AXIS, pole.normalize())
      const map = textures.get(info.id)?.texture
      let mesh: Mesh
      if (info.kind === 'comet' || !map) {
        mesh = new Mesh(
          this.sphere,
          new MeshBasicMaterial({ color: new Color(info.color), toneMapped: false }),
        )
      } else if (info.kind === 'star') {
        mesh = new Mesh(this.sphere, new MeshBasicMaterial({ map, toneMapped: false }))
      } else {
        const gas = info.id === 'jupiter' || info.id === 'saturn' || info.id === 'uranus' || info.id === 'neptune'
        mesh = new Mesh(
          this.sphere,
          new MeshStandardMaterial({
            map,
            roughness: gas ? 0.58 : 0.88,
            metalness: 0.02,
            emissive: new Color('#ffffff'),
            emissiveMap: map,
            emissiveIntensity: gas ? 0.2 : 0.12,
          }),
        )
      }
      mesh.scale.setScalar(radius)
      mesh.userData.id = info.id
      spin.add(mesh)
      pivot.add(spin)

      let clouds: Mesh | undefined
      const cloudEntry = info.clouds ? textures.get(`${info.id}:clouds`) : undefined
      if (cloudEntry && !cloudEntry.fallback) {
        const alpha = cloudEntry.texture.clone()
        alpha.colorSpace = NoColorSpace
        clouds = new Mesh(
          this.sphere,
          new MeshStandardMaterial({
            map: cloudEntry.texture,
            alphaMap: alpha,
            transparent: true,
            depthWrite: false,
            opacity: 0.82,
            roughness: 1,
            metalness: 0,
          }),
        )
        clouds.scale.setScalar(radius * 1.02)
        clouds.raycast = () => {}
        spin.add(clouds)
      }

      if (info.ring) {
        const ringMap = textures.get('ring')?.texture ?? paintRing()
        const ring = new Mesh(
          makeRing(radius * 1.28, radius * 2.35),
          new MeshBasicMaterial({
            map: ringMap,
            transparent: true,
            side: DoubleSide,
            depthWrite: false,
            toneMapped: false,
          }),
        )
        ring.raycast = () => {}
        spin.add(ring)
      }

      if (info.kind === 'star') {
        const glow = new Sprite(
          new SpriteMaterial({
            map: glowTexture(),
            transparent: true,
            blending: AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
            opacity: 0.92,
          }),
        )
        glow.scale.set(16, 16, 1)
        glow.raycast = () => {}
        pivot.add(glow)
      }

      const tag = document.createElement('button')
      tag.type = 'button'
      tag.className = 'tag'
      tag.textContent = info.name
      tag.addEventListener('click', (event) => {
        event.stopPropagation()
        this.onSelect?.(info.id)
      })
      const label = new CSS2DObject(tag)
      label.center.set(0.5, 1)
      label.position.set(0, radius * 1.08, 0)
      pivot.add(label)

      let tail: Points | null = null
      let tailPositions: Float32Array | null = null
      let tailSeeds: Float32Array | null = null
      let tailMaterial: PointsMaterial | null = null
      if (info.kind === 'comet') {
        const count = 96
        tailPositions = new Float32Array(count * 3)
        tailSeeds = new Float32Array(count)
        for (let i = 0; i < count; i += 1) tailSeeds[i] = Math.random() * Math.PI * 2
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', new BufferAttribute(tailPositions, 3).setUsage(DynamicDrawUsage))
        tailMaterial = new PointsMaterial({
          color: new Color(info.color),
          map: softPoint(),
          size: 8,
          transparent: true,
          opacity: 0.7,
          depthWrite: false,
          blending: AdditiveBlending,
          toneMapped: false,
          sizeAttenuation: false,
        })
        tail = new Points(geometry, tailMaterial)
        tail.frustumCulled = false
        tail.raycast = () => {}
        pivot.add(tail)
      }

      const pickScale = info.kind === 'moon' || info.kind === 'comet' ? Math.max(radius * 2.8, 1.05) : radius
      const pick = info.kind === 'moon' || info.kind === 'comet'
        ? new Mesh(
            this.sphere,
            new MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, colorWrite: false }),
          )
        : mesh
      if (pick !== mesh) {
        pick.scale.setScalar(pickScale)
        pick.userData.id = info.id
        pivot.add(pick)
      }
      this.pickables.push(pick)
      this.scene.add(pivot)
      this.bodies.set(info.id, {
        info,
        pivot,
        spin,
        poleQuat,
        mesh,
        clouds,
        tag,
        label,
        orbit: null,
        orbitLocal: false,
        tail,
        tailPositions,
        tailSeeds,
        tailMaterial,
        radius,
      })
    }
  }

  private attachOrbit(id: string, points: Vector3[], closed: boolean, local: boolean): void {
    const runtime = this.bodies.get(id)
    if (!runtime || points.length < 2) return
    if (runtime.orbit) {
      runtime.orbit.geometry.dispose()
      const material = runtime.orbit.material
      if (!Array.isArray(material)) material.dispose()
      runtime.orbit.removeFromParent()
    }
    const geometry = new BufferGeometry().setFromPoints(points)
    const material = new LineBasicMaterial({
      color: runtime.info.kind === 'comet' ? runtime.info.color : 0xd7c7a4,
      transparent: true,
      opacity: runtime.info.kind === 'moon' ? 0.5 : 0.33,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    })
    const line = closed ? new LineLoop(geometry, material) : new Line(geometry, material)
    line.frustumCulled = false
    line.raycast = () => {}
    runtime.orbit = line
    runtime.orbitLocal = local
    this.scene.add(line)
  }

  private updateTail(runtime: Runtime, date: Date): void {
    if (!runtime.tail || !runtime.tailPositions || !runtime.tailSeeds || !runtime.tailMaterial) return
    const now = runtime.pivot.position
    const au = this.ephemeris.auSun.get(runtime.info.id) ?? 5
    const reach = Math.min(2.3, (2.15 / Math.max(au, 0.28)) ** 1.12)
    const length = 0.45 + reach * 5.6
    const knots = this.trailKnots
    const dist = this.trailDist
    knots[0].set(0, 0, 0)
    dist[0] = 0
    let traveled = 0
    let day = 0
    let dayStep = 0.04
    let knot = 0
    let retries = 0
    const world = this.tmpB.copy(now)
    while (traveled < length && knot < knots.length - 1 && day < 3000) {
      day += dayStep
      cometScene(runtime.info.id, new Date(date.getTime() - day * 86_400_000), this.tmpC)
      const hop = this.tmpC.distanceTo(world)
      if (hop < 0.045 && dayStep < 25 && retries < 6) {
        dayStep *= 1.65
        retries += 1
        continue
      }
      if (hop > Math.max(0.4, length * 0.2) && dayStep > 0.02 && retries < 8) {
        day -= dayStep
        dayStep *= 0.5
        retries += 1
        continue
      }
      retries = 0
      knot += 1
      traveled += hop
      dist[knot] = traveled
      knots[knot].copy(this.tmpC).sub(now)
      world.copy(this.tmpC)
    }
    const reachLength = Math.min(length, Math.max(traveled, 0.15))
    const count = runtime.tailSeeds.length
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1)
      const need = t * reachLength
      let segment = 0
      while (segment < knot - 1 && dist[segment + 1] < need) segment += 1
      const from = knots[segment]
      const to = knots[Math.min(knot, segment + 1)]
      const span = Math.max(1e-6, dist[Math.min(knot, segment + 1)] - dist[segment])
      const blend = knot === 0 ? 0 : Math.min(1, (need - dist[segment]) / span)
      this.tmpA.copy(to).sub(from)
      if (this.tmpA.lengthSq() < 1e-8) this.tmpA.set(0, 0, -1)
      this.tmpA.normalize()
      this.tmpC.crossVectors(this.tmpA, Y_AXIS)
      if (this.tmpC.lengthSq() < 1e-8) this.tmpC.set(1, 0, 0)
      this.tmpC.normalize()
      const binormal = this.tmpB.crossVectors(this.tmpA, this.tmpC).normalize()
      const spread = t * t * reachLength * 0.04
      const angle = runtime.tailSeeds[i] + this.elapsed * 0.12
      const ox = Math.cos(angle) * spread
      const oy = Math.sin(angle) * spread
      runtime.tailPositions[i * 3] = from.x + (to.x - from.x) * blend + this.tmpC.x * ox + binormal.x * oy
      runtime.tailPositions[i * 3 + 1] = from.y + (to.y - from.y) * blend + this.tmpC.y * ox + binormal.y * oy
      runtime.tailPositions[i * 3 + 2] = from.z + (to.z - from.z) * blend + this.tmpC.z * ox + binormal.z * oy
    }
    runtime.tail.geometry.getAttribute('position').needsUpdate = true
    runtime.tailMaterial.size = 4 + reach * 8
    runtime.tailMaterial.opacity = Math.min(0.9, 0.14 + reach * 0.3)
  }

  private labelRank(runtime: Runtime): number {
    if (runtime.info.id === this.selected) return 0
    if (runtime.info.kind === 'star') return 1
    if (runtime.info.kind === 'planet' || runtime.info.kind === 'dwarf') return 2
    if (runtime.info.kind === 'comet') return 3
    return 4
  }

  private updateVisibility(): void {
    const width = Math.max(1, this.view.clientWidth)
    const height = Math.max(1, this.view.clientHeight)
    this.scene.updateMatrixWorld(true)
    this.camera.updateMatrixWorld()
    this.placedLabels.length = 0
    const order = [...this.bodies.values()].sort((a, b) => this.labelRank(a) - this.labelRank(b))
    for (const runtime of order) {
      const selected = this.selected === runtime.info.id
      let showLabel = this.labelsOn
      if (runtime.info.kind === 'moon' && runtime.info.parentId) {
        const parent = this.bodies.get(runtime.info.parentId)
        const near = parent ? this.camera.position.distanceTo(parent.pivot.position) < Math.max(48, parent.radius * 24) : false
        showLabel = this.labelsOn && (near || selected)
      }
      if (showLabel) {
        this.projected.copy(runtime.label.position)
        runtime.pivot.localToWorld(this.projected)
        this.projected.project(this.camera)
        const x = (this.projected.x * 0.5 + 0.5) * width
        const y = (-this.projected.y * 0.5 + 0.5) * height
        const behind = this.projected.z < -1 || this.projected.z > 1
        const crowded = !selected && this.placedLabels.some((box) => Math.abs(box.x - x) < 76 && Math.abs(box.y - y) < 20)
        if (behind || crowded) showLabel = false
        else this.placedLabels.push({ x, y })
      }
      runtime.label.visible = showLabel
      runtime.tag.style.visibility = showLabel ? 'visible' : 'hidden'
      const distance = this.camera.position.distanceTo(runtime.pivot.position)
      runtime.tag.style.opacity = showLabel ? String(MathUtils.clamp(1.2 - distance / 1100, 0.45, 1)) : '0'
      if (!runtime.orbit) continue
      if (runtime.orbitLocal && runtime.info.parentId) {
        const parentPos = this.ephemeris.scenePos.get(runtime.info.parentId)
        if (parentPos) runtime.orbit.position.copy(parentPos)
        const parent = this.bodies.get(runtime.info.parentId)
        const near = parent ? this.camera.position.distanceTo(parent.pivot.position) < Math.max(70, parent.radius * 26) : false
        runtime.orbit.visible = this.orbitsOn && near
      } else {
        runtime.orbit.visible = this.orbitsOn
      }
    }
  }
}
