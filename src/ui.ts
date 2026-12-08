import { CREDITS, BODIES, BODY_BY_ID, type BodyInfo } from './catalog'
import { BRIEFS, type BriefBlock } from './briefs'
import type { PresetId } from './audio'
import { daysToSlider, formatAu, formatDate, formatKm, formatPeriod, formatRotation, formatSpeed, kindLabel, parentGenitive, sliderToDays, toDateInput } from './format'

export interface Settings {
  days: number
  orbits: boolean
  labels: boolean
  volume: number
  preset: PresetId
}

export interface LiveState {
  date: Date
  paused: boolean
  days: number
  auSun: number | null
  auParent: number | null
  parentId: string | null
}

export interface UiHandlers {
  onTogglePause: () => void
  onDays: (days: number) => void
  onDate: (ms: number) => void
  onNow: () => void
  onOrbits: (on: boolean) => void
  onLabels: (on: boolean) => void
  onSelect: (id: string) => void
  onFree: () => void
  onTour: () => void
  onTourNext: () => void
  onTourStop: () => void
  onSound: () => void
  onPreset: (id: PresetId) => void
  onVolume: (unit: number) => void
  onFile: (file: File) => void
  onClearFile: () => void
  onInstall: () => void
  onVr: () => void
}

export interface Ui {
  setSelected: (id: string | null) => void
  setLive: (state: LiveState) => void
  setSound: (on: boolean, status: string) => void
  setInstallVisible: (on: boolean) => void
  setVrVisible: (on: boolean) => void
  setVrNote: (text: string) => void
  setIosHint: (on: boolean) => void
  setTour: (active: boolean, caption: string | null) => void
  setProgress: (ratio: number, label: string) => void
  hideLoader: () => void
  failLoader: (message: string) => void
  setCustomTrack: (name: string | null) => void
  markPreset: (id: PresetId) => void
}

function attachSheet(strip: HTMLElement): { present: (on: boolean) => void } {
  const sheet = must<HTMLElement>('sheet')
  const handle = must<HTMLButtonElement>('sheet-handle')
  const body = must<HTMLElement>('sheet-body')
  const root = document.documentElement
  const peek = 76
  let progress = 0
  let suppressClick = false
  let stripH = 0

  const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value))
  const openHeight = (): number => Math.min(window.innerHeight * 0.68, 720)
  const span = (): number => Math.max(1, openHeight() - peek)
  const collapsedWidth = (): number => Math.min(300, window.innerWidth - 24)
  const expandedWidth = (): number => Math.min(560, window.innerWidth - 16)

  function measureStrip(): void {
    stripH = Math.ceil(strip.getBoundingClientRect().height)
  }

  function render(next: number, animate: boolean): void {
    progress = clamp(next, 0, 1)
    sheet.classList.toggle('is-dragging', !animate)
    root.classList.toggle('is-sheet-dragging', !animate)
    const height = peek + span() * progress
    const width = collapsedWidth() + (expandedWidth() - collapsedWidth()) * progress
    sheet.style.height = `${height}px`
    sheet.style.width = `${width}px`
    sheet.classList.toggle('is-open', progress > 0.5)
    handle.setAttribute('aria-expanded', String(progress > 0.5))
    const sheetSpace = sheet.hidden ? 0 : height
    const panelRight = 16 + Math.min(340, window.innerWidth - 32)
    const sheetLeft = (window.innerWidth - width) / 2
    const blocksPanel = !sheet.hidden && (window.innerWidth <= 800 || sheetLeft < panelRight - 8)
    root.style.setProperty('--panel-lift', `${Math.ceil(stripH + (blocksPanel ? sheetSpace : 0) + 8)}px`)
    root.style.setProperty('--caption-bottom', `${Math.ceil(stripH + sheetSpace + 12)}px`)
    root.style.setProperty('--strip-offset', `${stripH + 6}px`)
  }

  function setOpen(on: boolean): void {
    render(on ? 1 : 0, true)
  }

  let drag: { y: number; p: number; moved: boolean; pointer: number; lastY: number; lastT: number; v: number } | null = null

  handle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    suppressClick = false
    drag = {
      y: event.clientY,
      p: progress,
      moved: false,
      pointer: event.pointerId,
      lastY: event.clientY,
      lastT: performance.now(),
      v: 0,
    }
    handle.setPointerCapture(event.pointerId)
  })
  handle.addEventListener('pointermove', (event) => {
    if (!drag || event.pointerId !== drag.pointer) return
    const now = performance.now()
    drag.v = (event.clientY - drag.lastY) / Math.max(16, now - drag.lastT)
    drag.lastY = event.clientY
    drag.lastT = now
    const total = event.clientY - drag.y
    if (Math.abs(total) > 6) drag.moved = true
    render(drag.p - total / span(), false)
  })
  const endDrag = (event: PointerEvent): void => {
    if (!drag || event.pointerId !== drag.pointer) return
    const moved = drag.moved
    const velocity = drag.v
    drag = null
    if (!moved) return
    suppressClick = true
    if (velocity < -0.3) setOpen(true)
    else if (velocity > 0.3) setOpen(false)
    else setOpen(progress > 0.28)
  }
  handle.addEventListener('pointerup', endDrag)
  handle.addEventListener('pointercancel', endDrag)
  handle.addEventListener('click', (event) => {
    if (suppressClick) {
      suppressClick = false
      event.preventDefault()
      return
    }
    setOpen(progress < 0.5)
  })

  let pull: { y: number; p: number; active: boolean; pointer: number } | null = null
  body.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || progress < 0.5 || body.scrollTop > 0) return
    pull = { y: event.clientY, p: progress, active: false, pointer: event.pointerId }
  })
  body.addEventListener('pointermove', (event) => {
    if (!pull || event.pointerId !== pull.pointer) return
    const total = event.clientY - pull.y
    if (!pull.active) {
      if (total < 10) return
      if (body.scrollTop > 0) {
        pull = null
        return
      }
      pull.active = true
      body.setPointerCapture(event.pointerId)
    }
    render(pull.p - total / span(), false)
  })
  const endPull = (event: PointerEvent): void => {
    if (!pull || event.pointerId !== pull.pointer) return
    const active = pull.active
    const pulled = event.clientY - pull.y
    pull = null
    if (!active) return
    setOpen(pulled < 42)
  }
  body.addEventListener('pointerup', endPull)
  body.addEventListener('pointercancel', endPull)

  measureStrip()
  render(0, true)
  const observer = new ResizeObserver(() => {
    measureStrip()
    if (!drag && !pull) render(progress, true)
  })
  observer.observe(strip)
  window.addEventListener('resize', () => {
    measureStrip()
    if (!drag && !pull) render(progress, true)
  })

  return {
    present(on) {
      measureStrip()
      sheet.hidden = !on
      setOpen(false)
    },
  }
}

function must<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id)
  if (!element) throw new Error(`Не найден элемент ${id}`)
  return element as T
}

function readSettings(): Settings {
  const fallback: Settings = { days: 0.05, orbits: true, labels: true, volume: 0.62, preset: 'eternity' }
  try {
    const raw = localStorage.getItem('solar-settings')
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<Settings> & { pace?: number }
    const preset = parsed.preset === 'ice' || parsed.preset === 'sun' || parsed.preset === 'eternity' ? parsed.preset : fallback.preset
    const stored = typeof parsed.days === 'number' && parsed.days > 0 ? parsed.days : fallback.days
    let days = parsed.pace === 2 || parsed.pace === 3 ? stored : stored * 0.2
    if (parsed.pace === 2 && Math.abs(days - 0.2) < 1e-6) days = 0.05
    return {
      days,
      orbits: parsed.orbits !== false,
      labels: parsed.labels !== false,
      volume: typeof parsed.volume === 'number' ? Math.min(1, Math.max(0, parsed.volume)) : fallback.volume,
      preset,
    }
  } catch {
    return fallback
  }
}

export function loadSettings(): Settings {
  return readSettings()
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem('solar-settings', JSON.stringify({ ...settings, pace: 3 }))
  } catch {
    /* private mode */
  }
}

export function createUi(initial: Settings, handlers: UiHandlers): Ui {
  const panel = must<HTMLElement>('panel')
  const panelButton = must<HTMLButtonElement>('btn-panel')
  const pause = must<HTMLButtonElement>('btn-pause')
  const speed = must<HTMLInputElement>('speed')
  const speedReadout = must<HTMLElement>('speed-readout')
  const dateInput = must<HTMLInputElement>('date-input')
  const dateReadout = must<HTMLElement>('date-readout')
  const orbits = must<HTMLButtonElement>('toggle-orbits')
  const labels = must<HTMLButtonElement>('toggle-labels')
  const tourNext = must<HTMLButtonElement>('btn-tour-next')
  const tourStop = must<HTMLButtonElement>('btn-tour-stop')
  const tourQuick = must<HTMLButtonElement>('btn-tour-quick')
  const tourSkip = must<HTMLButtonElement>('btn-tour-skip')
  const caption = must<HTMLElement>('tour-caption')
  const kicker = must<HTMLElement>('info-kicker')
  const title = must<HTMLElement>('info-title')
  const sections = must<HTMLElement>('info-sections')
  const sheetBody = must<HTMLElement>('sheet-body')
  const rowRadius = must<HTMLElement>('row-radius')
  const rowDiameter = must<HTMLElement>('row-diameter')
  const rowPeriod = must<HTMLElement>('row-period')
  const rowSpin = must<HTMLElement>('row-spin')
  const rowOrbit = must<HTMLElement>('row-orbit')
  const rowDistance = must<HTMLElement>('row-distance')
  const rowParent = must<HTMLElement>('row-parent')
  const sound = must<HTMLButtonElement>('btn-sound')
  const install = must<HTMLButtonElement>('btn-install')
  const vr = must<HTMLButtonElement>('btn-vr')
  const vrNote = must<HTMLElement>('vr-note')
  const ios = must<HTMLElement>('ios-hint')
  const status = must<HTMLElement>('audio-status')
  const volume = must<HTMLInputElement>('volume')
  const clearAudio = must<HTMLButtonElement>('btn-clear-audio')
  const loader = must<HTMLElement>('loader')
  const loaderBar = must<HTMLElement>('loader-bar')
  const loaderLabel = must<HTMLElement>('loader-label')
  const strip = must<HTMLElement>('strip')
  must<HTMLElement>('credits').textContent = CREDITS

  const narrow = window.matchMedia('(max-width: 800px)')
  if (narrow.matches) {
    panel.classList.add('is-collapsed')
    panelButton.setAttribute('aria-expanded', 'false')
  }

  speed.value = String(daysToSlider(initial.days))
  speedReadout.textContent = formatSpeed(initial.days, false)
  orbits.setAttribute('aria-pressed', String(initial.orbits))
  labels.setAttribute('aria-pressed', String(initial.labels))
  volume.value = String(Math.round(initial.volume * 100))

  const chips = new Map<string, HTMLButtonElement>()
  for (const body of BODIES) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'chip'
    button.dataset.id = body.id
    button.setAttribute('role', 'option')
    const dot = document.createElement('i')
    dot.style.background = body.color
    button.append(dot, document.createTextNode(body.name))
    button.addEventListener('click', () => handlers.onSelect(body.id))
    strip.append(button)
    chips.set(body.id, button)
  }

  const sheet = attachSheet(strip)

  const presets: PresetId[] = ['eternity', 'ice', 'sun']
  const presetButtons = new Map<PresetId, HTMLButtonElement>()
  for (const id of presets) {
    const button = must<HTMLButtonElement>(`preset-${id}`)
    presetButtons.set(id, button)
    button.addEventListener('click', () => handlers.onPreset(id))
  }

  panelButton.addEventListener('click', () => {
    const collapsed = panel.classList.toggle('is-collapsed')
    panelButton.setAttribute('aria-expanded', String(!collapsed))
  })
  pause.addEventListener('click', handlers.onTogglePause)
  must<HTMLButtonElement>('btn-day').addEventListener('click', () => handlers.onDays(0.2))
  must<HTMLButtonElement>('btn-month').addEventListener('click', () => handlers.onDays(6.087))
  must<HTMLButtonElement>('btn-year').addEventListener('click', () => handlers.onDays(73.05))
  speed.addEventListener('input', () => handlers.onDays(sliderToDays(Number(speed.value))))
  dateInput.addEventListener('input', () => {
    const parsed = new Date(dateInput.value)
    if (!Number.isNaN(parsed.getTime())) handlers.onDate(parsed.getTime())
  })
  dateInput.addEventListener('change', () => {
    const parsed = new Date(dateInput.value)
    if (!Number.isNaN(parsed.getTime())) handlers.onDate(parsed.getTime())
  })
  must<HTMLButtonElement>('btn-now').addEventListener('click', handlers.onNow)
  orbits.addEventListener('click', () => {
    const next = orbits.getAttribute('aria-pressed') !== 'true'
    orbits.setAttribute('aria-pressed', String(next))
    handlers.onOrbits(next)
  })
  labels.addEventListener('click', () => {
    const next = labels.getAttribute('aria-pressed') !== 'true'
    labels.setAttribute('aria-pressed', String(next))
    handlers.onLabels(next)
  })
  must<HTMLButtonElement>('btn-free').addEventListener('click', handlers.onFree)
  must<HTMLButtonElement>('btn-tour').addEventListener('click', handlers.onTour)
  tourNext.addEventListener('click', handlers.onTourNext)
  tourStop.addEventListener('click', handlers.onTourStop)
  tourQuick.addEventListener('click', () => {
    if (tourQuick.getAttribute('aria-pressed') === 'true') handlers.onTourStop()
    else handlers.onTour()
  })
  tourSkip.addEventListener('click', handlers.onTourNext)
  sound.addEventListener('click', handlers.onSound)
  volume.addEventListener('input', () => handlers.onVolume(Number(volume.value) / 100))
  must<HTMLInputElement>('audio-file').addEventListener('change', (event) => {
    const file = (event.target as HTMLInputElement).files?.[0]
    if (file) handlers.onFile(file)
  })
  clearAudio.addEventListener('click', handlers.onClearFile)
  install.addEventListener('click', handlers.onInstall)
  vr.addEventListener('click', handlers.onVr)

  let selected: string | null = null

  function fillRow(row: HTMLElement, value: string): void {
    const cell = row.querySelector('dd')
    if (cell) cell.textContent = value
    row.hidden = value.length === 0
  }

  function appendBlock(block: BriefBlock): void {
    const section = document.createElement('section')
    section.className = 'block'
    const heading = document.createElement('h3')
    heading.textContent = block.title
    section.append(heading)
    for (const paragraph of block.paragraphs) {
      const text = document.createElement('p')
      text.textContent = paragraph
      section.append(text)
    }
    sections.append(section)
  }

  function screenCopy(info: BodyInfo): string {
    const scale = 'Дата и направление на тело настоящие. Расстояние от Солнца на экране сжато, размеры шаров сжаты отдельно и не совпадают с масштабом орбит.'
    if (info.kind === 'moon') return `${scale} Спутник стоит в верную сторону от планеты, но отодвинут за край её шара, иначе его не было бы видно.`
    if (info.kind === 'comet') return `${scale} Хвост тянется назад вдоль уже пройденного пути и удлиняется ближе к Солнцу. Отдельные пылевой и газовый хвосты не рисуются.`
    if (info.ring) return `${scale} Кольцо лежит в плоскости экватора и берёт просветы с карты колец.`
    return scale
  }

  function showCard(id: string | null): void {
    sections.replaceChildren()
    sheetBody.scrollTop = 0
    if (!id || !BODY_BY_ID.has(id)) {
      kicker.textContent = 'Наблюдение'
      title.textContent = 'Выберите тело'
      fillRow(rowRadius, '')
      fillRow(rowDiameter, '')
      fillRow(rowPeriod, '')
      fillRow(rowSpin, '')
      fillRow(rowOrbit, '')
      fillRow(rowDistance, '')
      fillRow(rowParent, '')
      return
    }
    const info = BODY_BY_ID.get(id)!
    kicker.textContent = kindLabel(info)
    title.textContent = info.name
    const periodLabel = rowPeriod.querySelector('dt')
    if (periodLabel) periodLabel.textContent = info.kind === 'moon' ? 'Оборот вокруг планеты' : 'Оборот вокруг Солнца'
    fillRow(rowRadius, formatKm(info.radiusKm))
    fillRow(rowDiameter, formatKm(info.radiusKm * 2))
    fillRow(rowPeriod, info.kind === 'star' ? '' : formatPeriod(info.periodDays))
    fillRow(rowSpin, info.rotationHours === 0 ? '' : formatRotation(info.rotationHours))
    fillRow(rowOrbit, info.meanOrbitKm ? formatKm(info.meanOrbitKm) : '')
    fillRow(rowDistance, '')
    fillRow(rowParent, '')
    for (const block of BRIEFS[info.id] ?? [{ title: 'Коротко', paragraphs: [info.fact] }]) appendBlock(block)
    if (info.approximate) appendBlock({ title: 'Расчёт положения', paragraphs: [info.approximate] })
    appendBlock({ title: 'На экране', paragraphs: [screenCopy(info)] })
  }

  return {
    setSelected(id) {
      selected = id
      showCard(id)
      for (const [bodyId, button] of chips) {
        const on = bodyId === id
        button.classList.toggle('is-on', on)
        button.setAttribute('aria-selected', String(on))
        if (on) button.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
      }
      sheet.present(Boolean(id && BODY_BY_ID.has(id)))
    },
    setLive(state) {
      dateReadout.textContent = formatDate(state.date)
      speedReadout.textContent = formatSpeed(state.days, state.paused)
      pause.textContent = state.paused ? 'Продолжить' : 'Пауза'
      pause.setAttribute('aria-pressed', String(state.paused))
      if (document.activeElement !== speed) speed.value = String(daysToSlider(state.days))
      if (document.activeElement !== dateInput) {
        const value = toDateInput(state.date)
        if (value) dateInput.value = value
      }
      if (!selected) return
      fillRow(rowDistance, state.auSun == null ? '' : formatAu(state.auSun))
      const parentLabel = rowParent.querySelector('dt')
      if (parentLabel && state.parentId) parentLabel.textContent = `От ${parentGenitive(state.parentId)}`
      fillRow(rowParent, state.parentId && state.auParent != null ? formatAu(state.auParent) : '')
    },
    setSound(on, text) {
      sound.setAttribute('aria-pressed', String(on))
      sound.textContent = on ? 'Звук вкл' : 'Звук'
      status.textContent = text
    },
    setInstallVisible(on) {
      install.hidden = !on
    },
    setVrVisible(on) {
      vr.hidden = !on
    },
    setVrNote(text) {
      vrNote.textContent = text
    },
    setIosHint(on) {
      ios.hidden = !on
    },
    setTour(active, text) {
      tourNext.disabled = !active
      tourStop.disabled = !active
      tourQuick.setAttribute('aria-pressed', String(active))
      tourQuick.textContent = active ? 'Стоп' : 'Экскурсия'
      tourSkip.hidden = !active
      if (text) {
        caption.hidden = false
        caption.textContent = text
      } else {
        caption.hidden = true
        caption.textContent = ''
      }
    },
    setProgress(ratio, label) {
      loaderBar.style.width = `${Math.round(ratio * 100)}%`
      loaderLabel.textContent = label
    },
    hideLoader() {
      loader.classList.add('is-done')
    },
    failLoader(message) {
      loaderLabel.textContent = message
    },
    setCustomTrack(name) {
      clearAudio.hidden = !name
      if (name) status.textContent = name
    },
    markPreset(id) {
      for (const [preset, button] of presetButtons) button.setAttribute('aria-pressed', String(preset === id))
    },
  }
}
