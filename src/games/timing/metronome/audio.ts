import { interval, beatVolume } from './logic.ts'
import type { Difficulty } from '../shared/common.ts'

export interface AudioDependencies {
  createContext: () => AudioContext
  fetch: typeof fetch
  now: () => number
  schedule: (callback: () => void) => () => void
}
async function timeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try { return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error('Audio preparation timed out. Please retry.')), ms) })]) }
  finally { clearTimeout(timer) }
}
export function outputOnset(context: Pick<AudioContext, 'currentTime' | 'baseLatency'> & { outputLatency?: number; getOutputTimestamp?: () => AudioTimestamp }, at: number, now: number) {
  const stamp = context.getOutputTimestamp?.()
  if (stamp && stamp.contextTime! > 0 && stamp.performanceTime! > 0 && Number.isFinite(stamp.contextTime) && Number.isFinite(stamp.performanceTime) && Math.abs(now - stamp.performanceTime!) < 1000)
    return stamp.performanceTime! + (at - stamp.contextTime!) * 1000
  const latency = context.outputLatency ?? context.baseLatency ?? 0
  return now + (at - context.currentTime + (Number.isFinite(latency) ? Math.max(0, latency) : 0)) * 1000
}

// Category-local, scheduled on the audio clock rather than animation frames.
export class MetronomeAudio {
  private context: AudioContext | null = null
  private buffers = new Map<'strong' | 'weak', AudioBuffer>()
  private sources = new Set<AudioBufferSourceNode>()
  private loading: Promise<void> | null = null
  private controller: AbortController | null = null
  private cancel: (() => void) | null = null
  private gain: GainNode | null = null
  private disposed = false
  private playing = false
  private urls: Record<'strong' | 'weak', readonly string[]>
  private unavailable: () => void
  private dependencies: AudioDependencies
  constructor(urls: Record<'strong' | 'weak', readonly string[]>, unavailable: () => void,
    dependencies: AudioDependencies = {
      createContext: () => {
        if (typeof AudioContext === 'undefined') throw new Error('This browser does not support Web Audio.')
        return new AudioContext({ latencyHint: 'interactive' })
      },
      fetch: (...args) => fetch(...args), now: () => performance.now(),
      schedule: callback => { const timer = setInterval(callback, 50); return () => clearInterval(timer) },
    }) { this.urls = urls; this.unavailable = unavailable; this.dependencies = dependencies }

  async ensureReady() {
    if (this.disposed) throw new Error('Audio was closed.')
    if (!this.context) {
      this.context = this.dependencies.createContext()
      this.gain = this.context.createGain()
      this.gain.connect(this.context.destination)
      this.context.onstatechange = () => {
        if (this.context?.state !== 'running' && this.playing) {
          this.stop()
          this.unavailable()
        }
      }
    }
    const context = this.context
    // Must happen synchronously within Play/Retry's user gesture.
    const resumed = timeout(context.resume(), 10000)
    if (!this.loading) {
      const controller = new AbortController()
      this.controller = controller
      const timer = setTimeout(() => controller.abort(), 15000)
      const loading = Promise.all((['strong', 'weak'] as const).map(async sound => {
        if (this.buffers.has(sound)) return
        for (const url of this.urls[sound]) {
          try {
            const response = await this.dependencies.fetch(url, { signal: controller.signal })
            if (!response.ok) throw new Error('Audio download failed.')
            const buffer = await context.decodeAudioData(await response.arrayBuffer())
            if (!buffer.length || !Number.isFinite(buffer.duration) || buffer.duration <= 0) throw new Error('Empty audio.')
            if (controller.signal.aborted || this.disposed) throw new Error('Audio loading cancelled.')
            this.buffers.set(sound, buffer)
            return
          } catch { if (controller.signal.aborted || this.disposed) throw new Error('Audio loading cancelled.') }
        }
        throw new Error('The metronome sound could not load or decode. Check your connection and retry.')
      })).then(() => { }).catch((error: unknown) => {
        controller.abort()
        if (this.loading === loading) this.loading = null
        throw error
      }).finally(() => clearTimeout(timer))
      this.loading = loading
    }
    const loading = this.loading
    const controller = this.controller
    try { await Promise.all([resumed, timeout(loading, 15000)]) }
    catch (error) {
      controller?.abort()
      if (this.loading === loading) this.loading = null
      throw error
    }
    if (this.disposed || context.state !== 'running') throw new Error('Audio is unavailable. Enable sound and retry.')
  }

  start(bpm: number, difficulty: Difficulty) {
    this.stop()
    const context = this.context
    if (!context || context.state !== 'running' || !this.gain) throw new Error('Audio is not ready.')
    const start = context.currentTime + 0.12
    const period = interval(bpm) / 1000
    let beat = 0
    this.playing = true
    this.gain.gain.cancelScheduledValues(context.currentTime)
    this.gain.gain.setValueAtTime(0.4, context.currentTime)
    if (difficulty === 'pieman') {
      this.gain.gain.setValueAtTime(0.4, start + 4 * period)
      this.gain.gain.linearRampToValueAtTime(0, start + 12 * period)
    }
    const queue = () => {
      if (!this.playing) return
      if (context.state !== 'running' || (beat > 0 && start + beat * period < context.currentTime - 0.05)) {
        this.stop()
        this.unavailable()
        return
      }
      try {
        while (start + beat * period < context.currentTime + 0.25) {
          const at = start + beat * period
          if (beatVolume(beat, difficulty) > 0) {
            const source = context.createBufferSource()
            source.buffer = this.buffers.get(beat % 4 === 0 ? 'strong' : 'weak')!
            source.connect(this.gain!)
            this.sources.add(source)
            source.onended = () => { this.sources.delete(source); source.disconnect() }
            source.start(at)
          }
          beat++
        }
      } catch {
        this.stop()
        this.unavailable()
      }
    }
    queue()
    if (!this.playing) throw new Error('Metronome playback could not start.')
    this.cancel = this.dependencies.schedule(queue)
    return outputOnset(context, start, this.dependencies.now())
  }

  stop() {
    this.playing = false
    this.cancel?.()
    this.cancel = null
    for (const source of this.sources) {
      source.onended = null
      try { source.stop() } catch { /* Already stopped. */ }
      source.disconnect()
    }
    this.sources.clear()
  }
  dispose() {
    this.disposed = true
    this.controller?.abort()
    this.stop()
    if (this.context) { this.context.onstatechange = null; void this.context.close().catch(() => { }) }
    this.buffers.clear()
  }
}
