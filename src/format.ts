import { BODY_BY_ID, type BodyInfo } from './catalog'
import { AU_KM } from './scale'

const MIN_LOG = Math.log(0.03)
const MAX_LOG = Math.log(800)

export function formatDate(date: Date): string {
  if (Number.isNaN(date.getTime())) return 'дата вне диапазона'
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}

export function formatRotation(hours: number): string {
  const reverse = hours < 0
  const abs = Math.abs(hours)
  const text = abs < 48
    ? `${abs.toFixed(abs < 10 ? 2 : 1).replace('.', ',')} ч`
    : `${(abs / 24).toFixed(abs / 24 < 100 ? 1 : 0).replace('.', ',')} суток`
  return reverse ? `${text}, обратно` : text
}

export function formatPeriod(days: number): string {
  if (days <= 0) return '—'
  if (days < 60) {
    const digits = days < 10 ? 2 : 1
    return `${days.toFixed(digits).replace('.', ',')} суток`
  }
  if (days < 500) return `${Math.round(days).toLocaleString('ru-RU')} суток`
  const years = days / 365.25
  const text = years < 20 ? years.toFixed(1).replace('.', ',') : Math.round(years).toLocaleString('ru-RU')
  return `${text} лет`
}

export function formatKm(km: number): string {
  return `${Math.round(km).toLocaleString('ru-RU')} км`
}

export function formatAu(au: number): string {
  if (au < 0.05) return formatKm(au * AU_KM)
  if (au < 10) return `${au.toFixed(3).replace('.', ',')} а.е.`
  return `${au.toFixed(2).replace('.', ',')} а.е.`
}

export function formatSpeed(days: number, paused: boolean): string {
  if (paused) return 'Пауза'
  if (days < 1.2) return `${days.toFixed(2).replace('.', ',')} сут/с`
  if (days < 45) return `${days.toFixed(1).replace('.', ',')} сут/с`
  if (days < 800) return `${(days / 30.437).toFixed(1).replace('.', ',')} мес/с`
  return `${(days / 365.25).toFixed(1).replace('.', ',')} лет/с`
}

export function toDateInput(date: Date): string | null {
  const year = date.getFullYear()
  if (!Number.isFinite(year) || year < 1 || year > 9999) return null
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${year}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function daysToSlider(days: number): number {
  const clamped = Math.min(800, Math.max(0.03, days))
  return Math.round(((Math.log(clamped) - MIN_LOG) / (MAX_LOG - MIN_LOG)) * 1000)
}

export function sliderToDays(value: number): number {
  return Math.exp(MIN_LOG + (MAX_LOG - MIN_LOG) * (value / 1000))
}

const PARENT_GENITIVE: Record<string, string> = {
  earth: 'Земли',
  jupiter: 'Юпитера',
  saturn: 'Сатурна',
}

export function parentGenitive(id: string): string {
  return PARENT_GENITIVE[id] ?? BODY_BY_ID.get(id)?.name ?? ''
}

export function kindLabel(info: BodyInfo): string {
  if (info.kind === 'star') return 'Звезда'
  if (info.kind === 'planet') return 'Планета'
  if (info.kind === 'dwarf') return 'Карликовая планета'
  if (info.kind === 'comet') return 'Комета'
  const parent = info.parentId ? BODY_BY_ID.get(info.parentId)?.name : ''
  return parent ? `Спутник · ${parent}` : 'Спутник'
}
