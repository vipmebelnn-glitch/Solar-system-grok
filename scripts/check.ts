import { Vector3 } from 'three'
import { Ephemeris, poleScene } from '../src/ephemeris'

const eph = new Ephemeris()
const pole = new Vector3()
poleScene(36.4, 84, pole)

function expect(name: string, value: number | undefined, min: number, max: number): void {
  if (value == null || Number.isNaN(value) || value < min || value > max) {
    console.error(`FAIL ${name}: ${value} not in [${min}, ${max}]`)
    process.exitCode = 1
    return
  }
  console.log(`ok ${name} ${value.toFixed(5)}`)
}

function separation(a: string, b: string): number {
  const left = eph.scenePos.get(a)!
  const right = eph.scenePos.get(b)!
  return left.distanceTo(right)
}

function alignment(parent: string, moon: string): number {
  const offset = eph.scenePos.get(moon)!.clone().sub(eph.scenePos.get(parent)!)
  return Math.abs(offset.normalize().dot(pole))
}

eph.update(new Date('2026-12-08T12:00:00Z'))
expect('earth au', eph.auSun.get('earth'), 0.97, 1.03)
expect('jupiter au', eph.auSun.get('jupiter'), 4.2, 5.6)
expect('moon km', (eph.auParent.get('moon') ?? 0) * 149_597_870.7, 356_000, 407_000)
expect('io km', (eph.auParent.get('io') ?? 0) * 149_597_870.7, 400_000, 430_000)
expect('titan au', eph.auParent.get('titan'), 0.0074, 0.009)
expect('encke au', eph.auSun.get('encke'), 0.25, 4.3)
expect('halley au', eph.auSun.get('halley'), 0.4, 40)
expect('moon gap', separation('earth', 'moon'), 3, 9)
expect('io gap', separation('jupiter', 'io'), 5, 16)
expect('titan gap', separation('saturn', 'titan'), 6, 16)
expect('titan plane', alignment('saturn', 'titan'), 0, 0.2)

eph.update(new Date('1997-04-01T00:00:00Z'))
expect('hale near perihelion', eph.auSun.get('halebopp'), 0.7, 3)

if (process.exitCode) console.error('ephemeris check failed')
else console.log('ephemeris check passed')
