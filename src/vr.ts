import {
  BufferGeometry,
  CanvasTexture,
  Group,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Raycaster,
  SRGBColorSpace,
  Vector3,
  type XRTargetRaySpace,
} from 'three'
import { BODIES, BODY_BY_ID, type BodyInfo } from './catalog'
import { BRIEFS } from './briefs'
import type { CameraRig } from './camera'
import { formatAu, formatKm, formatPeriod, formatRotation, kindLabel } from './format'
import { sceneRadius } from './scale'
import type { SolarSystem } from './scene'

const FORWARD = new Vector3(0, 0, -1)
const LOOK = new Vector3()
const RIGHT = new Vector3(1, 0, 0)
const UP = new Vector3(0, 1, 0)
const HEAD_POS = new Vector3()
const HEAD_QUAT = new Quaternion()

export class Headset {
  private readonly dolly: Group
  private readonly hud = new Group()
  private readonly card: Mesh
  private readonly cardTexture: CanvasTexture
  private readonly cardCanvas: HTMLCanvasElement
  private readonly raycaster = new Raycaster()
  private readonly controllers: XRTargetRaySpace[] = []
  private readonly savedPos = new Vector3()
  private readonly savedQuat = new Quaternion()
  private readonly savedTarget = new Vector3()
  private readonly hold = new Vector3()
  private goal: string | null = null
  private flying = false
  private holding = false
  private flightTime = 0
  private poseFrames = 0
  private stickArmed = true
  private wasTour = false
  private wasOverview = false
  private wasTrigger = false
  private savedFov = 46

  constructor(
    private readonly system: SolarSystem,
    private readonly rig: CameraRig,
    private readonly actions: {
      select: (id: string) => void
      tour: () => void
      overview: () => void
      caption: () => string | null
    },
  ) {
    this.dolly = system.dolly
    this.cardCanvas = document.createElement('canvas')
    this.cardCanvas.width = 1024
    this.cardCanvas.height = 2048
    this.cardTexture = new CanvasTexture(this.cardCanvas)
    this.cardTexture.colorSpace = SRGBColorSpace
    this.card = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ map: this.cardTexture, transparent: true, toneMapped: false }),
    )
    this.card.visible = false
    this.card.name = 'vr-card'
    this.system.scene.add(this.card)
    this.hud.visible = false
    this.dolly.add(this.hud)
    this.buildHud()
    this.buildControllers()
    this.system.renderer.xr.addEventListener('sessionstart', () => this.onStart())
    this.system.renderer.xr.addEventListener('sessionend', () => this.onEnd())
  }

  get presenting(): boolean {
    return this.system.renderer.xr.isPresenting
  }

  async enter(): Promise<void> {
    const xr = navigator.xr
    if (!xr) throw new Error('Этот браузер не умеет WebXR')
    if (!window.isSecureContext) throw new Error('Для шлема откройте страницу по https')
    const session = await xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] })
    this.system.renderer.xr.setReferenceSpaceType('local')
    await this.system.renderer.xr.setSession(session)
  }

  update(dt: number): void {
    if (!this.presenting) return
    this.poseFrames += 1
    this.readInput()
    if (!this.hasPose()) return
    if (this.rig.flying && this.rig.focus && this.rig.focus !== this.goal) this.begin(this.rig.focus)
    this.steer(dt)
    this.placeCard()
    this.placeHud()
    this.dolly.updateMatrixWorld(true)
  }

  private onStart(): void {
    this.savedPos.copy(this.system.camera.position)
    this.savedQuat.copy(this.system.camera.quaternion)
    this.savedTarget.copy(this.rig.controls.target)
    this.savedFov = this.system.camera.fov
    this.rig.controls.enabled = false
    this.poseFrames = 0
    this.hud.visible = true
    const focus = this.rig.focus
    this.begin(focus && focus !== 'overview' ? focus : 'overview')
  }

  private onEnd(): void {
    this.dolly.position.set(0, 0, 0)
    this.dolly.quaternion.identity()
    this.system.camera.fov = this.savedFov
    this.system.camera.zoom = 1
    this.system.camera.position.copy(this.savedPos)
    this.system.camera.quaternion.copy(this.savedQuat)
    this.rig.controls.target.copy(this.savedTarget)
    this.rig.controls.enabled = true
    this.flying = false
    this.holding = false
    this.goal = null
    this.card.visible = false
    this.hud.visible = false
    const focus = this.rig.focus
    if (focus) this.rig.flyTo(focus)
    else this.rig.controls.update()
    this.system.resize()
  }

  private begin(id: string): void {
    if (id === this.goal && this.flying) return
    this.goal = id
    this.flying = true
    this.holding = false
    this.flightTime = 0
    this.card.visible = false
  }

  private hasPose(): boolean {
    const eyes = this.system.renderer.xr.getCamera().cameras as readonly object[]
    return eyes.length > 0
  }

  private readHead(): void {
    const xrCam = this.system.renderer.xr.getCamera()
    const eyes = xrCam.cameras as readonly { position: Vector3; quaternion: Quaternion }[]
    const left = eyes[0]
    const right = eyes[1]
    if (left && right) {
      HEAD_POS.copy(left.position).add(right.position).multiplyScalar(0.5)
      HEAD_QUAT.copy(left.quaternion).slerp(right.quaternion, 0.5)
      return
    }
    HEAD_POS.copy(xrCam.position)
    HEAD_QUAT.copy(xrCam.quaternion)
  }

  private steer(dt: number): void {
    if (!this.goal) return
    this.readHead()
    const forward = LOOK.copy(FORWARD).applyQuaternion(HEAD_QUAT).normalize()
    const target = this.goal === 'overview' ? new Vector3() : this.system.positionOf(this.goal)
    const distance = this.goal === 'overview' ? this.system.overviewPosition().length() : this.system.focusDistance(this.goal)
    const head = this.dolly.position.clone().add(HEAD_POS)
    if (this.flying) {
      this.flightTime += dt
      const desired = target.clone().addScaledVector(forward, -distance)
      const blend = 1 - Math.exp(-3.4 * dt)
      const next = head.lerp(desired, blend)
      this.dolly.position.copy(next).sub(HEAD_POS)
      const offset = target.clone().sub(next)
      const dist = offset.length()
      if (dist > 1e-5) offset.multiplyScalar(1 / dist)
      const aligned = offset.dot(forward) > 0.996
      const ranged = Math.abs(dist - distance) <= Math.max(0.08, distance * 0.035)
      if (this.poseFrames >= 3 && ((aligned && ranged) || this.flightTime > 3.4)) {
        const snapped = target.clone().addScaledVector(forward, -distance)
        this.dolly.position.copy(snapped).sub(HEAD_POS)
        this.hold.copy(snapped).sub(target)
        this.flying = false
        this.holding = true
        this.rig.finishFlight()
        this.revealCard()
      }
      return
    }
    if (!this.holding) return
    const parked = target.clone().add(this.hold)
    this.dolly.position.copy(parked).sub(HEAD_POS)
  }

  private revealCard(): void {
    if (!this.goal || this.goal === 'overview') {
      this.card.visible = false
      return
    }
    const info = BODY_BY_ID.get(this.goal)
    if (!info) return
    this.paintCard(info)
    this.card.visible = true
  }

  private placeCard(): void {
    if (!this.card.visible || !this.goal || this.goal === 'overview' || this.flying) return
    const info = BODY_BY_ID.get(this.goal)
    if (!info) return
    this.readHead()
    const head = this.dolly.position.clone().add(HEAD_POS)
    const target = this.system.positionOf(this.goal)
    const forward = target.clone().sub(head)
    if (forward.lengthSq() < 1e-6) return
    forward.normalize()
    const right = RIGHT.copy(forward).cross(UP)
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0)
    right.normalize()
    const radius = sceneRadius(info.kind, info.radiusKm)
    const distance = head.distanceTo(target)
    const height = Math.max(radius * 2.15, Math.min(distance * 0.72, radius * 3.1))
    const width = height * (1024 / 2048)
    const gap = info.ring ? radius * 2.75 : radius * 1.42
    this.card.scale.set(width, height, 1)
    this.card.position.copy(target).addScaledVector(right, gap + width * 0.5)
    this.card.position.y += radius * 0.05
    this.card.lookAt(head)
  }

  private placeHud(): void {
    this.readHead()
    const forward = LOOK.copy(FORWARD).applyQuaternion(HEAD_QUAT)
    const down = UP.clone().applyQuaternion(HEAD_QUAT).multiplyScalar(-0.42)
    this.hud.position.copy(HEAD_POS).addScaledVector(forward, 1.25).add(down)
    this.hud.quaternion.copy(HEAD_QUAT)
    const caption = this.actions.caption()
    const plate = this.hud.getObjectByName('vr-caption') as Mesh | undefined
    if (!plate) return
    plate.visible = Boolean(caption)
    if (caption && plate.userData.text !== caption) {
      plate.userData.text = caption
      paintCaption(plate.material as MeshBasicMaterial, caption)
    }
  }

  private readInput(): void {
    const session = this.system.renderer.xr.getSession()
    if (!session) return
    let tour = false
    let overview = false
    let trigger = false
    let stickX = 0
    let stickY = 0
    for (const source of session.inputSources) {
      const pad = source.gamepad
      if (!pad) continue
      tour = tour || Boolean(pad.buttons[4]?.pressed)
      overview = overview || Boolean(pad.buttons[5]?.pressed)
      trigger = trigger || Boolean(pad.buttons[0]?.pressed)
      const pair = stickAxes(pad)
      if (Math.hypot(pair.x, pair.y) > Math.hypot(stickX, stickY)) {
        stickX = pair.x
        stickY = pair.y
      }
    }
    if (tour && !this.wasTour) this.actions.tour()
    if (overview && !this.wasOverview) this.actions.overview()
    this.wasTour = tour
    this.wasOverview = overview
    if (Math.abs(stickX) < 0.32 && Math.abs(stickY) < 0.32) this.stickArmed = true
    if (this.stickArmed && Math.abs(stickX) >= 0.58 && Math.abs(stickX) > Math.abs(stickY)) {
      this.stickArmed = false
      this.step(stickX > 0 ? 1 : -1)
    } else if (this.stickArmed && stickY <= -0.58 && Math.abs(stickY) > Math.abs(stickX)) {
      this.stickArmed = false
      const aimed = this.aimedBody()
      if (aimed) this.actions.select(aimed)
      else this.step(1)
    }
    if (trigger && !this.wasTrigger) {
      const action = this.aimedButton()
      if (action === 'tour') this.actions.tour()
      if (action === 'overview') this.actions.overview()
    }
    this.wasTrigger = trigger
  }

  private step(dir: number): void {
    const ids = BODIES.map((body) => body.id)
    const current = this.goal && this.goal !== 'overview' ? this.goal : null
    const index = current ? ids.indexOf(current) : -1
    const next = ids[(index + dir + ids.length) % ids.length]
    this.actions.select(next)
  }

  private aimedBody(): string | null {
    this.dolly.updateMatrixWorld(true)
    for (const controller of this.controllers) {
      this.raycaster.setFromXRController(controller)
      const id = this.system.pickRay(this.raycaster.ray.origin, this.raycaster.ray.direction)
      if (id) return id
    }
    this.readHead()
    const origin = this.dolly.position.clone().add(HEAD_POS)
    const direction = LOOK.copy(FORWARD).applyQuaternion(HEAD_QUAT)
    return this.system.pickRay(origin, direction)
  }

  private aimedButton(): string | null {
    this.dolly.updateMatrixWorld(true)
    for (const controller of this.controllers) {
      this.raycaster.setFromXRController(controller)
      const hits = this.raycaster.intersectObjects(this.hud.children, true)
      const action = hits[0]?.object.userData.action
      if (typeof action === 'string') return action
    }
    return null
  }

  private buildControllers(): void {
    const geometry = new BufferGeometry().setFromPoints([new Vector3(0, 0, 0), new Vector3(0, 0, -2.4)])
    const material = new LineBasicMaterial({ color: 0xe6c98a })
    for (let index = 0; index < 2; index += 1) {
      const controller = this.system.renderer.xr.getController(index)
      controller.add(new Line(geometry, material))
      this.dolly.add(controller)
      this.controllers.push(controller)
    }
  }

  private buildHud(): void {
    const caption = new Mesh(
      new PlaneGeometry(0.86, 0.2),
      new MeshBasicMaterial({ transparent: true, toneMapped: false, depthTest: false }),
    )
    caption.name = 'vr-caption'
    caption.renderOrder = 3
    caption.position.set(0, 0.2, 0)
    caption.visible = false
    this.hud.add(caption)
    this.hud.add(makeButton('Экскурсия', 'tour', -0.24, 0))
    this.hud.add(makeButton('Общий вид', 'overview', 0.24, 0))
  }

  private paintCard(info: BodyInfo): void {
    const ctx = this.cardCanvas.getContext('2d')
    if (!ctx) return
    const width = this.cardCanvas.width
    const height = this.cardCanvas.height
    ctx.clearRect(0, 0, width, height)
    ctx.fillStyle = 'rgba(8, 12, 20, 0.94)'
    roundRect(ctx, 16, 16, width - 32, height - 32, 36)
    ctx.fill()
    ctx.strokeStyle = 'rgba(230, 201, 138, 0.85)'
    ctx.lineWidth = 4
    ctx.stroke()
    let y = 64
    ctx.fillStyle = '#e6c98a'
    ctx.font = '600 28px Segoe UI, sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(kindLabel(info).toUpperCase(), 56, y)
    y += 42
    ctx.fillStyle = '#f4efe4'
    ctx.font = '600 64px Georgia, serif'
    ctx.fillText(info.name, 56, y)
    y += 84
    ctx.font = '32px Segoe UI, sans-serif'
    ctx.fillStyle = '#ebe7de'
    const stats = [
      `Радиус  ${formatKm(info.radiusKm)}`,
      `Диаметр  ${formatKm(info.radiusKm * 2)}`,
    ]
    if (info.kind !== 'star') stats.push(`Оборот  ${formatPeriod(info.periodDays)}`)
    if (info.rotationHours !== 0) stats.push(`Звёздные сутки  ${formatRotation(info.rotationHours)}`)
    if (info.kind !== 'star') stats.push(`От Солнца  ${formatAu(this.system.auSun(info.id))}`)
    for (const line of stats) {
      ctx.fillStyle = '#d5d0c6'
      ctx.fillText(line, 56, y)
      y += 44
    }
    y += 12
    const blocks = BRIEFS[info.id] ?? [{ title: 'Коротко', paragraphs: [info.fact] }]
    for (const block of blocks) {
      y = drawBlock(ctx, block.title, block.paragraphs, y, width - 112)
      if (y > height - 80) break
    }
    if (info.approximate && y < height - 120) y = drawBlock(ctx, 'Расчёт положения', [info.approximate], y, width - 112)
    if (y < height - 120) drawBlock(ctx, 'На экране', [screenLine(info)], y, width - 112)
    this.cardTexture.needsUpdate = true
  }
}

function stickAxes(pad: Gamepad): { x: number; y: number } {
  const axes = pad.axes
  if (axes.length >= 4 && Math.hypot(axes[2], axes[3]) >= Math.hypot(axes[0] ?? 0, axes[1] ?? 0)) {
    return { x: axes[2], y: axes[3] }
  }
  return { x: axes[0] ?? 0, y: axes[1] ?? 0 }
}

function makeButton(label: string, action: string, x: number, y: number): Mesh {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 192
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = 'rgba(8, 12, 20, 0.94)'
    roundRect(ctx, 8, 8, 496, 176, 40)
    ctx.fill()
    ctx.strokeStyle = '#e6c98a'
    ctx.lineWidth = 8
    ctx.stroke()
    ctx.fillStyle = '#f4efe4'
    ctx.font = '600 64px Segoe UI, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(label, 256, 96)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  const mesh = new Mesh(
    new PlaneGeometry(0.42, 0.16),
    new MeshBasicMaterial({ map: texture, transparent: true, toneMapped: false, depthTest: false }),
  )
  mesh.renderOrder = 3
  mesh.position.set(x, y, 0)
  mesh.userData.action = action
  mesh.name = `vr-${action}`
  return mesh
}

function paintCaption(material: MeshBasicMaterial, text: string): void {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.fillStyle = 'rgba(8, 12, 20, 0.88)'
  roundRect(ctx, 8, 8, 1008, 240, 32)
  ctx.fill()
  ctx.fillStyle = '#f4efe4'
  ctx.font = '42px Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const lines = wrap(ctx, text, 940).slice(0, 3)
  lines.forEach((line, index) => ctx.fillText(line, 512, 128 + (index - (lines.length - 1) / 2) * 52))
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  material.map = texture
  material.needsUpdate = true
}

function drawBlock(ctx: CanvasRenderingContext2D, title: string, paragraphs: string[], y: number, maxWidth: number): number {
  if (y > 1960) return y
  ctx.fillStyle = '#e6c98a'
  ctx.font = '600 30px Segoe UI, sans-serif'
  ctx.fillText(title.toUpperCase(), 56, y)
  y += 44
  ctx.fillStyle = '#ebe7de'
  ctx.font = '30px Segoe UI, sans-serif'
  for (const paragraph of paragraphs) {
    for (const line of wrap(ctx, paragraph, maxWidth)) {
      if (y > 1980) return y
      ctx.fillText(line, 56, y)
      y += 40
    }
    y += 8
  }
  return y + 10
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let line = ''
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function screenLine(info: BodyInfo): string {
  const scale = 'Дата и направление настоящие. Расстояния и размеры на экране сжаты по отдельности.'
  if (info.kind === 'moon') return `${scale} Спутник отодвинут за край шара планеты, иначе его не было бы видно.`
  if (info.kind === 'comet') return `${scale} Хвост тянется назад вдоль уже пройденного пути.`
  if (info.ring) return `${scale} Кольцо лежит в плоскости экватора.`
  return scale
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, width, height, radius)
}
