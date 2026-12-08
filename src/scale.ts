import type { BodyKind } from './catalog'

export const AU_KM = 149_597_870.7

const GAIN = 24
const EXP = 0.55

export function auToSceneDistance(au: number): number {
  return Math.pow(Math.max(au, 0), EXP) * GAIN
}

/** Ecliptic J2000, Z toward the north ecliptic pole, into a Y-up scene. Angles stay intact. */
export function scaleEcliptic(
  x: number,
  y: number,
  z: number,
  target: { set: (x: number, y: number, z: number) => void },
): void {
  const radius = Math.hypot(x, y, z)
  if (radius < 1e-10) {
    target.set(0, 0, 0)
    return
  }
  const scale = auToSceneDistance(radius) / radius
  target.set(x * scale, z * scale, -y * scale)
}

export function sceneDirectionFromEcliptic(
  x: number,
  y: number,
  z: number,
  target: { set: (x: number, y: number, z: number) => void },
): number {
  const sx = x
  const sy = z
  const sz = -y
  const radius = Math.hypot(sx, sy, sz)
  if (radius < 1e-12) {
    target.set(1, 0, 0)
    return 0
  }
  target.set(sx / radius, sy / radius, sz / radius)
  return radius
}

export function sceneRadius(kind: BodyKind, km: number): number {
  if (kind === 'star') return 6.1
  if (kind === 'comet') return 0.32
  if (kind === 'moon') return Math.max(0.24, Math.pow(km / 1737.4, 0.42) * 0.36)
  return Math.max(0.58, Math.pow(km / 6371, 0.4) * 1.15)
}

export function moonSceneDistance(parentRadius: number, gap: number, trueKm: number, meanKm: number): number {
  const squeeze = Math.min(1.18, Math.max(0.82, trueKm / Math.max(meanKm, 1)))
  return Math.max(parentRadius * 1.9, parentRadius * gap * squeeze)
}

export function systemSpan(): number {
  return auToSceneDistance(50) + 28
}
