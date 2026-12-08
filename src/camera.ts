import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { MathUtils, PerspectiveCamera, TOUCH, Vector3 } from 'three'

const ORIGIN = new Vector3()
const UP = new Vector3(0, 1, 0)

function smoother(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10)
}

export class CameraRig {
  readonly controls: OrbitControls
  flying = false
  follow = false
  focus: string | null = null
  dragging = false
  private flight = 0
  private readonly duration = 2.7
  private readonly fromPos = new Vector3()
  private readonly fromTarget = new Vector3()
  private readonly endPos = new Vector3()
  private readonly endTarget = new Vector3()
  private readonly offset = new Vector3(0, 80, 160)
  private readonly dir = new Vector3()
  private readonly placed = new Vector3()
  private hasPlaced = false

  constructor(
    private readonly camera: PerspectiveCamera,
    dom: HTMLElement,
    private readonly getPos: (id: string) => Vector3,
    private readonly getDistance: (id: string) => number,
    private readonly getOverview: () => Vector3,
  ) {
    this.controls = new OrbitControls(camera, dom)
    this.controls.enablePan = false
    this.controls.enableDamping = false
    this.controls.minDistance = 0.4
    this.controls.maxDistance = 3000
    this.controls.zoomSpeed = 0.75
    this.controls.rotateSpeed = window.matchMedia('(pointer: coarse)').matches ? 0.55 : 0.7
    this.controls.touches.ONE = TOUCH.ROTATE
    this.controls.touches.TWO = TOUCH.DOLLY_ROTATE
    this.controls.addEventListener('start', () => {
      this.dragging = true
      if (this.flying) this.flying = false
    })
    this.controls.addEventListener('end', () => {
      this.dragging = false
      const anchor = this.currentAnchor()
      this.offset.copy(this.camera.position).sub(anchor)
    })
  }

  flyTo(id: string): void {
    this.focus = id
    this.follow = true
    this.flying = true
    this.flight = 0
    this.fromPos.copy(this.camera.position)
    this.fromTarget.copy(this.controls.target)
  }

  matchDistance(distance: number): void {
    if (!this.follow || this.flying || !this.focus || this.focus === 'overview' || this.dragging) return
    if (this.offset.lengthSq() < 1e-8) this.offset.set(0.55, 0.34, 1)
    this.offset.setLength(distance)
  }

  finishFlight(): void {
    this.flying = false
  }

  release(): void {
    this.follow = false
    this.flying = false
    this.focus = null
  }

  orbit(dt: number): void {
    if (!this.follow || this.dragging || this.flying) return
    this.offset.applyAxisAngle(UP, dt * 0.16)
  }

  update(dt: number): void {
    if (this.hasPlaced && !this.flying && this.camera.position.distanceToSquared(this.placed) > 0.01) {
      this.offset.copy(this.camera.position).sub(this.currentAnchor())
    }
    if (!this.dragging && this.focus) {
      const anchor = this.currentAnchor()
      if (this.flying) {
        this.flight = Math.min(1, this.flight + dt / this.duration)
        const blend = smoother(this.flight)
        this.composeEnd(anchor)
        this.camera.position.lerpVectors(this.fromPos, this.endPos, blend)
        this.controls.target.lerpVectors(this.fromTarget, this.endTarget, blend)
        if (this.flight >= 1) {
          this.flying = false
          this.offset.copy(this.endPos).sub(this.endTarget)
        }
      } else if (this.follow) {
        this.controls.target.copy(anchor)
        this.camera.position.copy(anchor).add(this.offset)
      }
    }
    const distance = this.camera.position.distanceTo(this.controls.target)
    if (distance < this.controls.minDistance || distance > this.controls.maxDistance) {
      this.dir.copy(this.camera.position).sub(this.controls.target)
      if (this.dir.lengthSq() < 1e-8) this.dir.set(0, 0.4, 1)
      this.dir.normalize()
      const clamped = MathUtils.clamp(distance, this.controls.minDistance, this.controls.maxDistance)
      this.camera.position.copy(this.controls.target).addScaledVector(this.dir, clamped)
      if (this.follow) this.offset.copy(this.camera.position).sub(this.controls.target)
    }
    this.controls.update()
    this.placed.copy(this.camera.position)
    this.hasPlaced = true
  }

  private currentAnchor(): Vector3 {
    if (!this.focus || this.focus === 'overview') return ORIGIN
    return this.getPos(this.focus)
  }

  private composeEnd(anchor: Vector3): void {
    this.endTarget.copy(anchor)
    if (this.focus === 'overview') {
      this.endPos.copy(this.getOverview())
      return
    }
    const distance = this.getDistance(this.focus ?? 'sun')
    this.dir.copy(this.fromPos).sub(anchor)
    if (this.dir.lengthSq() < 1e-6) this.dir.set(0.55, 0.34, 1)
    this.dir.normalize()
    this.dir.y = Math.max(this.dir.y, 0.16)
    this.dir.normalize()
    this.endPos.copy(anchor).addScaledVector(this.dir, distance)
  }
}

export interface TourStop {
  id: string
  caption: string
  dwell: number
}

export const TOUR: TourStop[] = [
  { id: 'overview', caption: 'Вся система на одном кадре. Углы настоящие, расстояния сжаты, чтобы были видны и близкие, и дальние.', dwell: 6.2 },
  { id: 'sun', caption: 'Солнце. Почти вся масса и весь свет, которым живут орбиты.', dwell: 5.6 },
  { id: 'mercury', caption: 'Меркурий проходит свой год за 88 суток.', dwell: 5.2 },
  { id: 'venus', caption: 'Венера. Под сплошным слоем облаков сутки длиннее года.', dwell: 5.2 },
  { id: 'earth', caption: 'Земля и Луна. Отсюда масштаб становится знакомым.', dwell: 6.4 },
  { id: 'mars', caption: 'Марс, следующая каменная планета.', dwell: 5.2 },
  { id: 'jupiter', caption: 'Юпитер и четыре спутника, которые Галилей увидел в 1610 году.', dwell: 7.4 },
  { id: 'saturn', caption: 'Сатурн. Кольца лежат в плоскости экватора.', dwell: 6.6 },
  { id: 'titan', caption: 'Титан. Оранжевая дымка, озёра и долгий оборот вокруг Сатурна.', dwell: 6.2 },
  { id: 'uranus', caption: 'Уран лежит почти на боку. Сезоны здесь длятся десятилетиями.', dwell: 5.4 },
  { id: 'neptune', caption: 'Нептун, последняя из планет.', dwell: 5.4 },
  { id: 'pluto', caption: 'Плутон. Карликовая планета на сильно наклонённой орбите.', dwell: 5.6 },
  { id: 'halley', caption: 'Комета Галлея. Хвост разгорается, когда она подходит к Солнцу.', dwell: 6.4 },
  { id: 'overview', caption: 'Можно выбрать любую дату и смотреть, где они были или только будут.', dwell: 5.4 },
]

export class TourDirector {
  active = false
  private index = 0
  private phase: 'fly' | 'dwell' = 'fly'
  private dwell = 0
  private launched = false
  private restore = true

  constructor(
    private readonly rig: CameraRig,
    private readonly hooks: {
      onCaption: (text: string | null) => void
      onVisit: (id: string | null) => void
      onSpeed: (days: number | null, keepCurrent?: boolean) => void
    },
    private readonly reduceMotion: boolean,
  ) {}

  start(): void {
    this.active = true
    this.index = 0
    this.phase = 'fly'
    this.launched = false
    this.restore = true
    this.hooks.onSpeed(0.11)
    this.hooks.onCaption(TOUR[0].caption)
  }

  userTouchedTiming(): void {
    this.restore = false
  }

  stop(): void {
    if (!this.active) return
    const restore = this.restore
    this.active = false
    this.restore = true
    this.hooks.onCaption(null)
    this.hooks.onSpeed(null, !restore)
  }

  next(): void {
    if (!this.active) return
    this.index += 1
    if (this.index >= TOUR.length) {
      this.stop()
      return
    }
    this.phase = 'fly'
    this.launched = false
  }

  update(dt: number): void {
    if (!this.active) return
    const stop = TOUR[this.index]
    if (this.phase === 'fly') {
      if (!this.launched) {
        this.launched = true
        this.hooks.onCaption(stop.caption)
        this.hooks.onVisit(stop.id === 'overview' ? null : stop.id)
        this.rig.flyTo(stop.id)
      }
      if (!this.rig.flying && this.launched) {
        this.phase = 'dwell'
        this.dwell = stop.dwell
      }
      return
    }
    if (!this.reduceMotion) this.rig.orbit(dt)
    this.dwell -= dt
    if (this.dwell <= 0) this.next()
  }
}
