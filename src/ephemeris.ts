import * as Astronomy from 'astronomy-engine'
import { Vector3 } from 'three'
import { BODY_BY_ID, type BodyInfo } from './catalog'
import {
  AU_KM,
  moonSceneDistance,
  scaleEcliptic,
  sceneDirectionFromEcliptic,
  sceneRadius,
} from './scale'

export const PLANETS: { id: string; body: Astronomy.Body }[] = [
  { id: 'mercury', body: Astronomy.Body.Mercury },
  { id: 'venus', body: Astronomy.Body.Venus },
  { id: 'earth', body: Astronomy.Body.Earth },
  { id: 'mars', body: Astronomy.Body.Mars },
  { id: 'jupiter', body: Astronomy.Body.Jupiter },
  { id: 'saturn', body: Astronomy.Body.Saturn },
  { id: 'uranus', body: Astronomy.Body.Uranus },
  { id: 'neptune', body: Astronomy.Body.Neptune },
  { id: 'pluto', body: Astronomy.Body.Pluto },
]

interface CometElements {
  id: string
  /** Julian day of the element epoch. */
  epoch: number
  a: number
  e: number
  i: number
  w: number
  node: number
  ma: number
  n: number
  /** Draw the orbit only inside this heliocentric distance, in AU. */
  arcLimit: number
}

/** JPL SBDB osculating elements, ecliptic J2000. Degrees and AU. */
const COMETS: CometElements[] = [
  {
    id: 'halley',
    epoch: 2439875.5,
    a: 17.92863504856923,
    e: 0.9679359956953211,
    i: 162.1905300439129,
    w: 112.2414314637764,
    node: 59.09894720612437,
    ma: 274.3823371366792,
    n: 0.01298324443268444,
    arcLimit: 40,
  },
  {
    id: 'encke',
    epoch: 2460704.5,
    a: 2.218240203682859,
    e: 0.8470577119924048,
    i: 11.34200233956871,
    w: 187.2810171224845,
    node: 334.0134058581984,
    ma: 138.556954783674,
    n: 0.2983260758821828,
    arcLimit: 6,
  },
  {
    id: 'halebopp',
    epoch: 2459837.5,
    a: 177.4333839117583,
    e: 0.9949810027633206,
    i: 89.28759424740302,
    w: 130.4146670659176,
    node: 282.7334213961641,
    ma: 3.878386339423241,
    n: 0.0004170144183266921,
    arcLimit: 48,
  },
]

/** Titan mean elements, SAT441, epoch 2000-01-01.5, Laplace plane. */
const TITAN = {
  epoch: 2451545.0,
  aKm: 1_221_900,
  e: 0.029,
  wDeg: 78.3,
  maDeg: 11.7,
  iDeg: 0.3,
  nodeDeg: 78.6,
  periodDays: 15.945448,
  apsisYears: 346.68,
  nodeYears: 687.37,
  poleRa: 36.4,
  poleDec: 84.0,
}

const IDS = [
  'sun',
  'mercury',
  'venus',
  'earth',
  'moon',
  'mars',
  'jupiter',
  'io',
  'europa',
  'ganymede',
  'callisto',
  'saturn',
  'titan',
  'uranus',
  'neptune',
  'pluto',
  'halley',
  'encke',
  'halebopp',
]

export function julianDate(date: Date): number {
  return date.getTime() / 86_400_000 + 2_440_587.5
}

function deg(value: number): number {
  return (value * Math.PI) / 180
}

function wrapPi(angle: number): number {
  const tau = Math.PI * 2
  let value = angle % tau
  if (value < 0) value += tau
  return value
}

function solveKepler(meanAnomaly: number, eccentricity: number): number {
  const mean = wrapPi(meanAnomaly)
  let eccentric = eccentricity > 0.8 ? Math.PI : mean + eccentricity * Math.sin(mean)
  for (let step = 0; step < 60; step += 1) {
    const sine = Math.sin(eccentric)
    const cosine = Math.cos(eccentric)
    const residual = eccentric - eccentricity * sine - mean
    const slope = 1 - eccentricity * cosine
    const curve = eccentricity * sine
    const delta = -residual / (slope - (residual * curve) / (2 * slope || 1e-12))
    eccentric += delta
    if (Math.abs(delta) < 1e-12) break
  }
  return eccentric
}

function placeComet(elements: CometElements, eccentric: number, target: Vector3): void {
  const trueAnomaly = Math.atan2(
    Math.sqrt(1 - elements.e * elements.e) * Math.sin(eccentric),
    Math.cos(eccentric) - elements.e,
  )
  const radius = elements.a * (1 - elements.e * Math.cos(eccentric))
  const argument = deg(elements.w) + trueAnomaly
  const node = deg(elements.node)
  const inclination = deg(elements.i)
  const cosArg = Math.cos(argument)
  const sinArg = Math.sin(argument)
  const x = radius * (Math.cos(node) * cosArg - Math.sin(node) * sinArg * Math.cos(inclination))
  const y = radius * (Math.sin(node) * cosArg + Math.cos(node) * sinArg * Math.cos(inclination))
  const z = radius * sinArg * Math.sin(inclination)
  target.set(x, y, z)
}

function cometAt(elements: CometElements, date: Date, target: Vector3): void {
  const days = julianDate(date) - elements.epoch
  const mean = deg(elements.ma + elements.n * days)
  placeComet(elements, solveKepler(mean, elements.e), target)
}

function rodrigues(vector: Vector3, axis: Vector3, angle: number, target: Vector3): void {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dot = axis.dot(vector)
  target.copy(vector).multiplyScalar(cos)
  _cross.copy(axis).cross(vector).multiplyScalar(sin)
  target.add(_cross)
  target.addScaledVector(axis, dot * (1 - cos))
}

const _cross = new Vector3()
const _pole = new Vector3()
const _node = new Vector3()
const _tangent = new Vector3()
const _satNode = new Vector3()
const _orbitPole = new Vector3()
const _planeY = new Vector3()
const _rel = new Vector3()

const VECTOR_TIME = Astronomy.MakeTime(0)

function astroVector(x: number, y: number, z: number): Astronomy.Vector {
  return new Astronomy.Vector(x, y, z, VECTOR_TIME)
}

function titanRelativeEqj(date: Date, target: Vector3): void {
  const days = julianDate(date) - TITAN.epoch
  const w = deg(TITAN.wDeg + (360 * days) / (TITAN.apsisYears * 365.25))
  const node = deg(TITAN.nodeDeg + (360 * days) / (TITAN.nodeYears * 365.25))
  const mean = deg(TITAN.maDeg) + (Math.PI * 2 * days) / TITAN.periodDays
  const eccentric = solveKepler(mean, TITAN.e)
  const trueAnomaly = Math.atan2(
    Math.sqrt(1 - TITAN.e * TITAN.e) * Math.sin(eccentric),
    Math.cos(eccentric) - TITAN.e,
  )
  const radiusAu = (TITAN.aKm * (1 - TITAN.e * Math.cos(eccentric))) / AU_KM

  const ra = deg(TITAN.poleRa)
  const dec = deg(TITAN.poleDec)
  _pole.set(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec))
  _node.set(-_pole.y, _pole.x, 0)
  if (_node.lengthSq() < 1e-10) _node.set(1, 0, 0)
  _node.normalize()
  _tangent.copy(_pole).cross(_node).normalize()
  _satNode.copy(_node).multiplyScalar(Math.cos(node)).addScaledVector(_tangent, Math.sin(node))
  rodrigues(_pole, _satNode, deg(TITAN.iDeg), _orbitPole)
  _orbitPole.normalize()
  _planeY.copy(_orbitPole).cross(_satNode).normalize()
  const angle = w + trueAnomaly
  target
    .copy(_satNode)
    .multiplyScalar(Math.cos(angle) * radiusAu)
    .addScaledVector(_planeY, Math.sin(angle) * radiusAu)
}

export class Ephemeris {
  readonly scenePos = new Map<string, Vector3>()
  readonly auSun = new Map<string, number>()
  readonly auParent = new Map<string, number>()
  private readonly eclPos = new Map<string, Vector3>()
  private readonly rotation = Astronomy.Rotation_EQJ_ECL()
  private readonly dir = new Vector3()
  private readonly ecl = new Vector3()
  private readonly comet = new Vector3()

  constructor() {
    for (const id of IDS) {
      this.scenePos.set(id, new Vector3())
      this.eclPos.set(id, new Vector3())
      this.auSun.set(id, 0)
      this.auParent.set(id, 0)
    }
  }

  update(date: Date): void {
    const sun = this.scenePos.get('sun')!
    sun.set(0, 0, 0)
    this.eclPos.get('sun')!.set(0, 0, 0)
    this.auSun.set('sun', 0)

    for (const planet of PLANETS) {
      const vector = Astronomy.HelioVector(planet.body, date)
      this.writeEqj(planet.id, vector.x, vector.y, vector.z)
    }

    const earth = Astronomy.HelioVector(Astronomy.Body.Earth, date)
    const moon = Astronomy.HelioVector(Astronomy.Body.Moon, date)
    this.writeMoon('moon', moon.x - earth.x, moon.y - earth.y, moon.z - earth.z)

    const galilean = Astronomy.JupiterMoons(date)
    this.writeMoon('io', galilean.io.x, galilean.io.y, galilean.io.z)
    this.writeMoon('europa', galilean.europa.x, galilean.europa.y, galilean.europa.z)
    this.writeMoon('ganymede', galilean.ganymede.x, galilean.ganymede.y, galilean.ganymede.z)
    this.writeMoon('callisto', galilean.callisto.x, galilean.callisto.y, galilean.callisto.z)

    titanRelativeEqj(date, _rel)
    this.writeMoon('titan', _rel.x, _rel.y, _rel.z)

    for (const comet of COMETS) {
      cometAt(comet, date, this.comet)
      this.writeEcliptic(comet.id, this.comet.x, this.comet.y, this.comet.z)
    }
  }

  private writeEqj(id: string, x: number, y: number, z: number): void {
    const ecliptic = Astronomy.RotateVector(this.rotation, astroVector(x, y, z))
    this.writeEcliptic(id, ecliptic.x, ecliptic.y, ecliptic.z)
  }

  private writeEcliptic(id: string, x: number, y: number, z: number): void {
    const ecliptic = this.eclPos.get(id)!
    ecliptic.set(x, y, z)
    this.auSun.set(id, ecliptic.length())
    scaleEcliptic(x, y, z, this.scenePos.get(id)!)
  }

  private writeMoon(id: string, x: number, y: number, z: number): void {
    const info = BODY_BY_ID.get(id)!
    const parent = BODY_BY_ID.get(info.parentId!)!
    const ecliptic = Astronomy.RotateVector(this.rotation, astroVector(x, y, z))
    const parentEcl = this.eclPos.get(parent.id)!
    this.ecl.set(parentEcl.x + ecliptic.x, parentEcl.y + ecliptic.y, parentEcl.z + ecliptic.z)
    this.eclPos.get(id)!.copy(this.ecl)
    this.auSun.set(id, this.ecl.length())
    const relAu = Math.hypot(ecliptic.x, ecliptic.y, ecliptic.z)
    this.auParent.set(id, relAu)
    sceneDirectionFromEcliptic(ecliptic.x, ecliptic.y, ecliptic.z, this.dir)
    const distance = moonSceneDistance(
      sceneRadius(parent.kind, parent.radiusKm),
      info.gap ?? 3,
      relAu * AU_KM,
      info.meanOrbitKm ?? relAu * AU_KM,
    )
    this.scenePos.get(id)!.copy(this.scenePos.get(parent.id)!).addScaledVector(this.dir, distance)
  }
}

function densify(sample: (u: number) => Vector3, closed: boolean, maxStep: number, base: number): Vector3[] {
  const times: number[] = []
  const points: Vector3[] = []
  const segments = Math.max(8, base)
  const end = closed ? segments : segments
  for (let index = 0; index < (closed ? segments : segments + 1); index += 1) {
    const u = index / end
    times.push(closed ? u : Math.min(1, u))
    points.push(sample(times[times.length - 1]))
  }
  let guard = 0
  for (let index = 0; index < points.length && guard < 2800; ) {
    const next = index + 1
    if (next === points.length && !closed) break
    const wraps = next === points.length
    const neighbor = wraps ? 0 : next
    const dist = points[index].distanceTo(points[neighbor])
    if (!Number.isFinite(dist) || dist <= maxStep) {
      if (wraps) break
      index += 1
      continue
    }
    const u = wraps ? (times[index] + 1) / 2 : (times[index] + times[neighbor]) / 2
    const unit = u >= 1 ? u - 1 : u
    times.splice(index + 1, 0, unit)
    points.splice(index + 1, 0, sample(unit))
    guard += 1
  }
  return points
}

export function planetOrbit(body: Astronomy.Body, periodDays: number, when: Date, steps = 192): Vector3[] {
  const rotation = Astronomy.Rotation_EQJ_ECL()
  const start = when.getTime()
  return densify((u) => {
    const date = new Date(start + u * periodDays * 86_400_000)
    const vector = Astronomy.HelioVector(body, date)
    const ecliptic = Astronomy.RotateVector(rotation, vector)
    const point = new Vector3()
    scaleEcliptic(ecliptic.x, ecliptic.y, ecliptic.z, point)
    return point
  }, true, 2.2, steps)
}

export function moonOrbit(info: BodyInfo, when: Date, steps = 140): Vector3[] {
  const rotation = Astronomy.Rotation_EQJ_ECL()
  const start = when.getTime()
  const parent = BODY_BY_ID.get(info.parentId!)!
  const parentRadius = sceneRadius(parent.kind, parent.radiusKm)
  return densify((u) => {
    const date = new Date(start + u * info.periodDays * 86_400_000)
    let rx = 0
    let ry = 0
    let rz = 0
    if (info.id === 'moon') {
      const earth = Astronomy.HelioVector(Astronomy.Body.Earth, date)
      const moon = Astronomy.HelioVector(Astronomy.Body.Moon, date)
      rx = moon.x - earth.x
      ry = moon.y - earth.y
      rz = moon.z - earth.z
    } else if (info.id === 'titan') {
      titanRelativeEqj(date, _rel)
      rx = _rel.x
      ry = _rel.y
      rz = _rel.z
    } else {
      const moon = galileanVector(date, info.id)
      rx = moon.x
      ry = moon.y
      rz = moon.z
    }
    const ecliptic = Astronomy.RotateVector(rotation, astroVector(rx, ry, rz))
    const point = new Vector3()
    const relAu = sceneDirectionFromEcliptic(ecliptic.x, ecliptic.y, ecliptic.z, point)
    const distance = moonSceneDistance(parentRadius, info.gap ?? 3, relAu * AU_KM, info.meanOrbitKm ?? 1)
    point.multiplyScalar(distance)
    return point
  }, true, 0.35, steps)
}

function galileanVector(date: Date, id: string): { x: number; y: number; z: number } {
  const moons = Astronomy.JupiterMoons(date)
  if (id === 'io') return moons.io
  if (id === 'europa') return moons.europa
  if (id === 'ganymede') return moons.ganymede
  return moons.callisto
}

const _cometEcl = new Vector3()

function cometSceneAt(elements: CometElements, eccentric: number, target: Vector3): void {
  placeComet(elements, eccentric, _cometEcl)
  scaleEcliptic(_cometEcl.x, _cometEcl.y, _cometEcl.z, target)
}

function cometArc(elements: CometElements): { start: number; end: number; closed: boolean } {
  const aphelion = elements.a * (1 + elements.e)
  if (aphelion <= elements.arcLimit) return { start: 0, end: Math.PI * 2, closed: true }
  const cosine = (1 - elements.arcLimit / elements.a) / elements.e
  const half = Math.acos(Math.min(1, Math.max(-1, cosine)))
  return { start: -half, end: half, closed: false }
}

export function cometOrbit(id: string, steps = 480): { points: Vector3[]; closed: boolean } {
  const elements = COMETS.find((comet) => comet.id === id)!
  const arc = cometArc(elements)
  const points = densify((u) => {
    const point = new Vector3()
    cometSceneAt(elements, arc.start + u * (arc.end - arc.start), point)
    return point
  }, arc.closed, 0.9, Math.min(steps, 160))
  return { points, closed: arc.closed }
}

export function cometScene(id: string, date: Date, target: Vector3): void {
  const elements = COMETS.find((comet) => comet.id === id)
  if (!elements) {
    target.set(0, 0, 0)
    return
  }
  cometAt(elements, date, _cometEcl)
  scaleEcliptic(_cometEcl.x, _cometEcl.y, _cometEcl.z, target)
}

export function poleScene(raDeg: number, decDeg: number, target: Vector3): void {
  const rotation = Astronomy.Rotation_EQJ_ECL()
  const ra = deg(raDeg)
  const dec = deg(decDeg)
  const ecliptic = Astronomy.RotateVector(
    rotation,
    astroVector(Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)),
  )
  target.set(ecliptic.x, ecliptic.z, -ecliptic.y).normalize()
}
