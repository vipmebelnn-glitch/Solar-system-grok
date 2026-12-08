export type PresetId = 'eternity' | 'ice' | 'sun'

const TRACKS: Record<PresetId, { file: string; title: string }> = {
  eternity: { file: 'audio/jellyfish-in-space.mp3', title: 'Jellyfish in Space' },
  ice: { file: 'audio/nightdreams.mp3', title: 'Nightdreams' },
  sun: { file: 'audio/floating-cities.mp3', title: 'Floating Cities' },
}

function trackUrl(file: string): string {
  return `${import.meta.env.BASE_URL}${file}`
}

export function musicCaption(id: PresetId): string {
  return `Kevin MacLeod — ${TRACKS[id].title}`
}

export class Ambient {
  preset: PresetId = 'eternity'
  enabled = false
  private volume = 0.45
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private musicGain: GainNode | null = null
  private music: AudioBufferSourceNode | null = null
  private readonly buffers = new Map<string, AudioBuffer>()
  private customBuffer: AudioBuffer | null = null
  private usingFile = false
  private stopTimer = 0

  caption(): string {
    return musicCaption(this.preset)
  }

  setVolume(unit: number): void {
    this.volume = Math.min(1, Math.max(0, unit)) * 0.75
    if (this.master && this.enabled && this.ctx) {
      this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05)
    }
  }

  async toggle(): Promise<boolean> {
    this.ensure()
    await this.ctx!.resume()
    if (this.enabled) {
      this.enabled = false
      this.rampMaster(0)
      window.clearTimeout(this.stopTimer)
      this.stopTimer = window.setTimeout(() => {
        if (!this.enabled) this.stopMusic()
      }, 420)
      return false
    }
    await this.startCurrent()
    this.enabled = true
    this.rampMaster(this.volume)
    return true
  }

  async useFile(file: File): Promise<void> {
    this.ensure()
    await this.ctx!.resume()
    const encoded = await file.arrayBuffer()
    this.customBuffer = await this.ctx!.decodeAudioData(encoded.slice(0))
    this.usingFile = true
    this.play(this.customBuffer)
    this.enabled = true
    this.rampMaster(this.volume)
  }

  clearFile(): void {
    this.usingFile = false
    this.customBuffer = null
    if (this.enabled) void this.startCurrent()
    else this.stopMusic()
  }

  async setPreset(id: PresetId): Promise<void> {
    this.preset = id
    if (this.usingFile) {
      this.usingFile = false
      this.customBuffer = null
    }
    if (!this.enabled) return
    await this.startCurrent()
  }

  private ensure(): void {
    if (this.ctx) return
    const ctx = new AudioContext()
    this.ctx = ctx
    const master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    this.master = master
    const music = ctx.createGain()
    music.gain.value = 1
    music.connect(master)
    this.musicGain = music
  }

  private async startCurrent(): Promise<void> {
    this.ensure()
    const buffer = this.usingFile && this.customBuffer
      ? this.customBuffer
      : await this.loadTrack(this.preset)
    this.play(buffer)
  }

  private async loadTrack(id: PresetId): Promise<AudioBuffer> {
    const url = trackUrl(TRACKS[id].file)
    const cached = this.buffers.get(url)
    if (cached) return cached
    const response = await fetch(url)
    if (!response.ok) throw new Error('Не удалось загрузить музыку')
    const audio = await this.ctx!.decodeAudioData(await response.arrayBuffer())
    this.buffers.set(url, audio)
    return audio
  }

  private play(buffer: AudioBuffer): void {
    if (!this.ctx || !this.musicGain) return
    this.stopMusic()
    const source = this.ctx.createBufferSource()
    source.buffer = buffer
    source.loop = true
    source.connect(this.musicGain)
    source.start()
    this.music = source
  }

  private stopMusic(): void {
    if (!this.music) return
    try {
      this.music.stop()
    } catch {
      /* already stopped */
    }
    this.music.disconnect()
    this.music = null
  }

  private rampMaster(value: number): void {
    if (!this.master || !this.ctx) return
    this.master.gain.cancelScheduledValues(this.ctx.currentTime)
    this.master.gain.linearRampToValueAtTime(value, this.ctx.currentTime + 0.35)
  }
}
