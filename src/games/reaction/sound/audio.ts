import type { TimingMethod } from './logic.ts'
import type { SoundId, SoundSchedule } from './schedule.ts'

interface AudioClock {
  currentTime: number
  outputLatency?: number
  baseLatency?: number
  getOutputTimestamp?: () => { contextTime?: number; performanceTime?: number }
}

export function estimateOnset(clock: AudioClock, targetTime: number, now: number): { onset: number; timingMethod: TimingMethod } {
  const timestamp = clock.getOutputTimestamp?.()
  if (timestamp && Number.isFinite(timestamp.contextTime) && Number.isFinite(timestamp.performanceTime)
    && timestamp.contextTime! > 0 && timestamp.performanceTime! > 0 && Math.abs(now - timestamp.performanceTime!) < 1000) {
    return { onset: timestamp.performanceTime! + (targetTime - timestamp.contextTime!) * 1000, timingMethod: 'output-timestamp' }
  }
  const latency = clock.outputLatency ?? clock.baseLatency ?? 0
  return { onset: now + (targetTime - clock.currentTime + (Number.isFinite(latency) ? Math.max(0, latency) : 0)) * 1000, timingMethod: 'estimated-output' }
}

async function withTimeout<T>(promise: Promise<T>, milliseconds: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([promise, new Promise<T>((_, reject) => { timeout = setTimeout(() => reject(new Error('Audio preparation timed out. Try again.')), milliseconds) })])
  } finally { clearTimeout(timeout) }
}

export interface AudioDependencies {
  createContext: () => AudioContext
  fetch: typeof fetch
  now: () => number
}

export class SoundAudio {
  private urls: Record<SoundId, readonly string[]>
  private unavailable: () => void
  private dependencies: AudioDependencies
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private buffers = new Map<SoundId, AudioBuffer>()
  private sources = new Set<AudioBufferSourceNode>()
  private loading: Promise<void> | null = null
  private controller: AbortController | null = null
  private disposed = false
  private targetTime: number | null = null

  constructor(urls: Record<SoundId, readonly string[]>, unavailable: () => void,
    dependencies: AudioDependencies = {
      createContext: () => {
        if (typeof AudioContext === 'undefined') throw new Error('This browser does not support Web Audio playback.')
        return new AudioContext({ latencyHint: 'interactive' })
      }, fetch: (...args) => fetch(...args), now: () => performance.now(),
    }) {
    this.urls = urls
    this.unavailable = unavailable
    this.dependencies = dependencies
  }

  async ensureReady(): Promise<void> {
    if (this.disposed) throw new Error('Audio has been closed')
    if (!this.context) {
      this.context = this.dependencies.createContext()
      this.gain = this.context.createGain()
      // These short clips can overlap. Fixed headroom avoids summing full peaks.
      this.gain.gain.value = 0.4
      this.gain.connect(this.context.destination)
      this.context.onstatechange = () => {
        if (this.context?.state !== 'running') {
          const active = this.targetTime !== null
          this.stop()
          if (active) this.unavailable()
        }
      }
    }
    const context = this.context
    // Invoke resume directly inside the originating click/tap, before awaiting IO.
    const resumed = withTimeout(context.resume(), 10000)
    if (!this.loading) {
      const controller = new AbortController()
      this.controller = controller
      const timeout = setTimeout(() => controller.abort(), 15000)
      const loading: Promise<void> = Promise.all((Object.keys(this.urls) as SoundId[]).map(async (sound) => {
        if (this.buffers.has(sound)) return
        for (const url of this.urls[sound]) {
          try {
            const response = await this.dependencies.fetch(url, { signal: controller.signal })
            if (!response.ok) throw new Error('Audio download failed')
            const buffer = await context.decodeAudioData(await response.arrayBuffer())
            if (!buffer.length || !Number.isFinite(buffer.duration) || buffer.duration <= 0) throw new Error('Empty audio clip')
            if (this.disposed || controller.signal.aborted) throw new Error('Audio loading cancelled')
            this.buffers.set(sound, buffer)
            return
          } catch {
            if (controller.signal.aborted || this.disposed) throw new Error('Audio loading cancelled')
          }
        }
        throw new Error(`Could not load or decode the ${sound} sound. Check your connection and try again.`)
      })).then(() => { }).catch((error: unknown) => {
        controller.abort()
        if (this.loading === loading) this.loading = null
        throw error
      }).finally(() => { clearTimeout(timeout) })
      this.loading = loading
    }
    const loading = this.loading
    const controller = this.controller
    try { await Promise.all([resumed, withTimeout(loading, 15000)]) }
    catch (error) {
      controller?.abort()
      if (this.loading === loading) this.loading = null
      throw error
    }
    if (this.disposed || context.state !== 'running') throw new Error('Audio playback is unavailable. Try again with sound enabled.')
  }

  private play(sound: SoundId, at: number) {
    const context = this.context
    const buffer = this.buffers.get(sound)
    if (!context || !this.gain || !buffer || context.state !== 'running') throw new Error('Audio is not ready')
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(this.gain)
    this.sources.add(source)
    source.onended = () => { this.sources.delete(source); source.disconnect() }
    source.start(at)
  }

  preview() {
    this.stop()
    this.play('pop', this.context!.currentTime)
  }

  start(schedule: SoundSchedule) {
    this.stop()
    const context = this.context
    if (!context || context.state !== 'running') throw new Error('Audio is not ready')
    const start = context.currentTime
    this.targetTime = start + schedule.events[schedule.targetIndex].atMs / 1000
    try {
      for (const event of schedule.events) this.play(event.sound, start + event.atMs / 1000)
    } catch (error) { this.stop(); throw error }
  }

  reaction() {
    if (!this.context || this.context.state !== 'running' || this.targetTime === null) throw new Error('Audio playback was interrupted')
    const now = this.dependencies.now()
    const { onset, timingMethod } = estimateOnset(this.context, this.targetTime, now)
    return { reactionMs: now - onset, timingMethod }
  }

  stop() {
    this.targetTime = null
    for (const source of this.sources) {
      source.onended = null
      try { source.stop() } catch { /* A completed node may already have stopped. */ }
      source.disconnect()
    }
    this.sources.clear()
  }

  dispose() {
    this.disposed = true
    this.controller?.abort()
    this.stop()
    if (this.context) {
      this.context.onstatechange = null
      void this.context.close().catch(() => { })
    }
    this.buffers.clear()
  }
}
