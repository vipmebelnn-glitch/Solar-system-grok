import { registerSW } from 'virtual:pwa-register'
import { Ambient, musicCaption, type PresetId } from './audio'
import { BODY_BY_ID } from './catalog'
import { CameraRig, TourDirector } from './camera'
import { SolarSystem } from './scene'
import { Headset } from './vr'
import { createUi, loadSettings, saveSettings, type Settings } from './ui'
import './style.css'

const MIN_MS = Date.UTC(-400, 0, 1)
const MAX_MS = Date.UTC(9000, 0, 1)

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function clampTime(ms: number): number {
  return Math.min(MAX_MS, Math.max(MIN_MS, ms))
}

async function main(): Promise<void> {
  const view = document.getElementById('view')
  if (!view) return
  const settings = loadSettings()
  const state = {
    simMs: Date.now(),
    paused: false,
    daysPerSecond: settings.days,
    orbits: settings.orbits,
    labels: settings.labels,
    volume: settings.volume,
    preset: settings.preset,
    selected: null as string | null,
  }
  let savedTiming: { days: number; paused: boolean } | null = null
  let orbitTimer = 0
  let deferredInstall: BeforeInstallPromptEvent | null = null

  const system = new SolarSystem(view)
  const ambient = new Ambient()
  ambient.setPreset(state.preset)
  ambient.setVolume(state.volume)
  const rig = new CameraRig(
    system.camera,
    system.dom,
    (id) => system.positionOf(id),
    (id) => system.focusDistance(id),
    () => system.overviewPosition(),
  )

  const persist = (): void => {
    const next: Settings = {
      days: state.daysPerSecond,
      orbits: state.orbits,
      labels: state.labels,
      volume: state.volume,
      preset: state.preset,
    }
    saveSettings(next)
  }

  const scheduleOrbits = (): void => {
    window.clearTimeout(orbitTimer)
    orbitTimer = window.setTimeout(() => system.rebuildOrbits(new Date(state.simMs)), 160)
  }

  let tour: TourDirector
  let tourCaption: string | null = null
  let enterVr = (): void => {}
  const ui = createUi(settings, {
    onTogglePause: () => {
      if (tour.active) tour.userTouchedTiming()
      state.paused = !state.paused
    },
    onDays: (days) => {
      if (tour.active) tour.userTouchedTiming()
      state.daysPerSecond = days
      persist()
    },
    onDate: (ms) => {
      state.simMs = clampTime(ms)
      scheduleOrbits()
    },
    onNow: () => {
      state.simMs = Date.now()
      scheduleOrbits()
    },
    onOrbits: (on) => {
      state.orbits = on
      system.setOrbits(on)
      persist()
    },
    onLabels: (on) => {
      state.labels = on
      system.setLabels(on)
      persist()
    },
    onSelect: (id) => choose(id),
    onFree: () => {
      tour.stop()
      rig.release()
    },
    onTour: () => {
      if (!tour.active) tour.start()
    },
    onTourNext: () => tour.next(),
    onTourStop: () => tour.stop(),
    onSound: () => {
      const turningOn = !ambient.enabled
      if (turningOn) ui.setSound(false, 'Загрузка музыки…')
      void ambient.toggle().then((on) => {
        ui.setSound(on, on ? musicCaption(state.preset) : 'Звук выключен')
      }).catch((error: unknown) => {
        ui.setSound(false, error instanceof Error ? error.message : 'Браузер не разрешил звук')
      })
    },
    onPreset: (id: PresetId) => {
      state.preset = id
      ui.markPreset(id)
      ui.setCustomTrack(null)
      if (ambient.enabled) ui.setSound(true, 'Загрузка музыки…')
      void ambient.setPreset(id).then(() => {
        ui.setSound(ambient.enabled, ambient.enabled ? musicCaption(id) : 'Трек выбран. Звук включится после нажатия')
        persist()
      }).catch((error: unknown) => {
        ui.setSound(ambient.enabled, error instanceof Error ? error.message : 'Не удалось загрузить музыку')
      })
    },
    onVolume: (unit) => {
      state.volume = unit
      ambient.setVolume(unit)
      persist()
    },
    onFile: (file) => {
      void ambient.useFile(file).then(() => {
        ui.setCustomTrack(file.name)
        ui.setSound(true, file.name)
      }).catch(() => ui.setSound(ambient.enabled, 'Не удалось прочитать этот файл'))
    },
    onClearFile: () => {
      ambient.clearFile()
      ui.setCustomTrack(null)
      ui.setSound(ambient.enabled, ambient.enabled ? musicCaption(state.preset) : 'Снова выбран эмбиент. Звук включится после нажатия')
    },
    onInstall: () => {
      if (!deferredInstall) return
      void deferredInstall.prompt().then(() => {
        deferredInstall = null
        ui.setInstallVisible(false)
      })
    },
    onVr: () => enterVr(),
  })

  const choose = (id: string): void => {
    tour.stop()
    state.selected = id
    system.setSelected(id)
    ui.setSelected(id)
    rig.flyTo(id)
  }
  system.onSelect = choose

  tour = new TourDirector(
    rig,
    {
      onCaption: (text) => {
        tourCaption = text
        ui.setTour(tour.active, text)
      },
      onVisit: (id) => {
        state.selected = id
        system.setSelected(id)
        ui.setSelected(id)
      },
      onSpeed: (days, keepCurrent) => {
        if (days == null) {
          if (keepCurrent) {
            savedTiming = null
            return
          }
          if (savedTiming) {
            state.daysPerSecond = savedTiming.days
            state.paused = savedTiming.paused
            savedTiming = null
          }
          return
        }
        if (!savedTiming) savedTiming = { days: state.daysPerSecond, paused: state.paused }
        state.daysPerSecond = days
        state.paused = false
      },
    },
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  )

  const headset = new Headset(system, rig, {
    select: (id) => choose(id),
    tour: () => {
      if (!tour.active) tour.start()
      else tour.next()
    },
    overview: () => {
      tour.stop()
      state.selected = null
      system.setSelected(null)
      ui.setSelected(null)
      rig.flyTo('overview')
    },
    caption: () => tourCaption,
  })
  enterVr = () => {
    void headset.enter().catch((error: unknown) => {
      ui.setVrNote(error instanceof Error ? error.message : 'Не удалось включить VR')
    })
  }
  if (navigator.xr) {
    void navigator.xr.isSessionSupported('immersive-vr').then((ok) => ui.setVrVisible(ok)).catch(() => ui.setVrVisible(false))
  }

  ui.markPreset(state.preset)
  system.setOrbits(state.orbits)
  system.setLabels(state.labels)

  let lastAspect = system.camera.aspect
  system.onViewResize = () => {
    const aspect = system.camera.aspect
    const jumped = Math.abs(aspect - lastAspect) > 0.18
    lastAspect = aspect
    if (rig.focus && rig.focus !== 'overview') rig.matchDistance(system.focusDistance(rig.focus))
    if (!jumped || rig.follow || rig.flying || tour.active) return
    system.camera.position.copy(system.overviewPosition())
    rig.controls.target.set(0, 0, 0)
    rig.controls.update()
  }

  let pointer: { x: number; y: number } | null = null
  system.dom.addEventListener('pointerdown', (event) => {
    if (headset.presenting) return
    pointer = { x: event.clientX, y: event.clientY }
    if (tour.active) tour.stop()
  })
  system.dom.addEventListener('pointerup', (event) => {
    if (headset.presenting) {
      pointer = null
      return
    }
    if (!pointer) return
    const moved = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y)
    pointer = null
    if (moved > 8) return
    const id = system.pick(event.clientX, event.clientY)
    if (id) choose(id)
  })
  system.dom.addEventListener('pointercancel', () => {
    pointer = null
  })

  window.addEventListener('keydown', (event) => {
    if (event.code === 'Escape') {
      tour.stop()
      return
    }
    const tag = (event.target as HTMLElement | null)?.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'LABEL') return
    if (event.code === 'Space') {
      event.preventDefault()
      if (tour.active) tour.userTouchedTiming()
      state.paused = !state.paused
    }
  })

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredInstall = event as BeforeInstallPromptEvent
    ui.setInstallVisible(true)
  })
  const apple = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  if (apple && !standalone) ui.setIosHint(true)

  if (import.meta.env.PROD) registerSW({ immediate: true })

  try {
    await system.load((ratio, label) => ui.setProgress(ratio, label))
  } catch (error) {
    ui.failLoader(error instanceof Error ? error.message : 'Не удалось запустить сцену')
    return
  }

  system.camera.position.copy(system.overviewPosition())
  rig.controls.target.set(0, 0, 0)
  rig.controls.update()
  ui.hideLoader()

  let last = performance.now()
  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!state.paused) state.simMs = clampTime(state.simMs + dt * state.daysPerSecond * 86_400_000)
    const date = new Date(state.simMs)
    const selected = state.selected ? BODY_BY_ID.get(state.selected) : undefined
    system.update(date, dt)
    tour.update(dt)
    if (headset.presenting) headset.update(dt)
    else rig.update(dt)
    ui.setLive({
      date,
      paused: state.paused,
      days: state.daysPerSecond,
      auSun: selected && selected.kind !== 'star' ? system.auSun(selected.id) : null,
      auParent: selected?.parentId ? system.auParent(selected.id) : null,
      parentId: selected?.parentId ?? null,
    })
    system.render()
  }
  system.renderer.setAnimationLoop(frame)
}

void main()
