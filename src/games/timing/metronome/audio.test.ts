import assert from 'node:assert/strict'
import test from 'node:test'
import { MetronomeAudio, outputOnset } from './audio.ts'

function harness(fetchClip?: typeof fetch) {
  let interruptions = 0, badResume = false, badDecode = false, now = 10000
  let callback: (() => void) | null = null
  let cancelled = 0
  const requests: string[] = []
  const automation: { type: string; value: number; at: number }[] = []
  const nodes: { buffer: AudioBuffer | null; at: number; stopped: boolean; disconnected: boolean; onended: (() => void) | null }[] = []
  const gain = { gain: {
    cancelScheduledValues: (at: number) => automation.push({ type: 'cancel', value: 0, at }),
    setValueAtTime: (value: number, at: number) => automation.push({ type: 'set', value, at }),
    linearRampToValueAtTime: (value: number, at: number) => automation.push({ type: 'ramp', value, at }),
  }, connect: () => { } }
  const context = {
    currentTime: 10, state: 'running', baseLatency: 0.05, onstatechange: null as (() => void) | null,
    destination: {}, createGain: () => gain,
    resume: async () => { if (badResume) throw new Error('blocked'); context.state = 'running' },
    close: async () => { context.state = 'closed' },
    decodeAudioData: async (bytes: ArrayBuffer) => { if (badDecode) throw new Error('codec'); return { length: 100, duration: 0.1, id: new Uint8Array(bytes)[0] } as unknown as AudioBuffer },
    createBufferSource: () => {
      const node = { buffer: null as AudioBuffer | null, at: 0, stopped: false, disconnected: false, onended: null as (() => void) | null,
        connect: () => { }, start: (at: number) => { node.at = at }, stop: () => { node.stopped = true }, disconnect: () => { node.disconnected = true } }
      nodes.push(node)
      return node
    },
  }
  const engine = new MetronomeAudio({ strong: ['bad', 'strong'], weak: ['weak'] }, () => interruptions++, {
    createContext: () => context as unknown as AudioContext, now: () => now,
    fetch: fetchClip ?? (async url => { requests.push(String(url)); return new Response(new Uint8Array([url === 'strong' ? 4 : 3]), { status: url === 'bad' ? 404 : 200 }) }),
    schedule: fn => { callback = fn; return () => { callback = null; cancelled++ } },
  })
  return { engine, context, nodes, requests, automation, interruptions: () => interruptions, cancelled: () => cancelled,
    advance: (seconds: number) => { context.currentTime = seconds; now = seconds * 1000; callback?.() },
    badResume: (value: boolean) => { badResume = value }, badDecode: (value: boolean) => { badDecode = value } }
}
test('Metronome schedules d4 d3 d3 d3 on the audio clock, caches clips and cancels every resource', async () => {
  const h = harness()
  await h.engine.ensureReady()
  assert.ok(h.requests.includes('strong'))
  const count = h.requests.length
  await h.engine.ensureReady()
  assert.equal(h.requests.length, count)
  assert.ok(Math.abs(h.engine.start(120, 'normal') - 10170) < 1e-9)
  for (let seconds = 10; seconds < 14; seconds += 0.05) h.advance(seconds)
  assert.deepEqual(h.nodes.slice(0, 8).map(node => (node.buffer as unknown as { id: number }).id), [4, 3, 3, 3, 4, 3, 3, 3])
  for (let i = 0; i < h.nodes.length; i++) assert.ok(Math.abs(h.nodes[i].at - (10.12 + i * 0.5)) < 1e-9)
  h.engine.stop()
  assert.ok(h.nodes.every(node => node.stopped && node.disconnected))
  const stoppedCount = h.nodes.length
  h.advance(15)
  assert.equal(h.nodes.length, stoppedCount)
  assert.equal(h.cancelled(), 1)
  h.engine.dispose()
  assert.equal(h.context.state, 'closed')
  await assert.rejects(h.engine.ensureReady())
})
test('Metronome Pieman fade uses audio-clock automation and stops scheduling audible sources at beat twelve', async () => {
  const h = harness()
  await h.engine.ensureReady()
  h.engine.start(150, 'pieman')
  assert.ok(h.automation.some(a => a.type === 'set' && a.at === 10.12 + 4 * 0.4 && a.value === 0.4))
  assert.ok(h.automation.some(a => a.type === 'ramp' && a.at === 10.12 + 12 * 0.4 && a.value === 0))
  for (let seconds = 10; seconds < 25; seconds += 0.05) h.advance(seconds)
  assert.equal(h.nodes.length, 12)
  h.engine.dispose()
})
test('Metronome suspension or a stalled scheduler interrupts once instead of bursting missed beats', async () => {
  const h = harness()
  await h.engine.ensureReady()
  h.engine.start(180, 'normal')
  h.advance(14)
  assert.equal(h.interruptions(), 1)
  assert.ok(h.nodes.every(node => node.stopped))
  await h.engine.ensureReady()
  h.engine.start(180, 'normal')
  h.context.state = 'suspended'
  h.context.onstatechange!()
  h.context.onstatechange!()
  assert.equal(h.interruptions(), 2)
  h.engine.dispose()
})
test('Metronome decode/resume failures can retry; disposing pending preparation cannot play', async () => {
  const h = harness()
  h.badDecode(true)
  await assert.rejects(h.engine.ensureReady())
  h.badDecode(false)
  h.badResume(true)
  await assert.rejects(h.engine.ensureReady())
  h.badResume(false)
  await h.engine.ensureReady()
  h.engine.start(100, 'normal')
  h.engine.dispose()
  const pending = harness()
  const loading = pending.engine.ensureReady()
  pending.engine.dispose()
  await assert.rejects(loading)
  assert.equal(pending.nodes.length, 0)
})
test('Metronome stuck audio preparation times out', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = harness()
  h.context.resume = () => new Promise<void>(() => { })
  const assertion = assert.rejects(h.engine.ensureReady(), /timed out/)
  t.mock.timers.tick(10000)
  await assertion
  h.engine.dispose()
})
test('An abandoned download cannot clear a newer preparation during retry', async () => {
  const downloads: (() => void)[] = []
  const h = harness(() => new Promise<Response>(resolve => {
    downloads.push(() => resolve(new Response(new Uint8Array([3]))))
  }))
  h.badResume(true)
  await assert.rejects(h.engine.ensureReady())
  h.badResume(false)
  const retry = h.engine.ensureReady()
  assert.equal(downloads.length, 4)
  downloads[0]()
  downloads[1]()
  for (let i = 0; i < 12; i++) await Promise.resolve()
  const sharedRetry = h.engine.ensureReady()
  const requestCount = downloads.length
  downloads.slice(2).forEach(finish => finish())
  await Promise.all([retry, sharedRetry])
  h.engine.dispose()
  assert.equal(requestCount, 4, 'The in-progress retry should be reused')
})
test('Metronome output onset respects available timestamps and latency fallback', () => {
  assert.equal(outputOnset({ currentTime: 10, baseLatency: 0.05 }, 11, 10000), 11050)
  assert.equal(outputOnset({ currentTime: 10.2, baseLatency: 0, getOutputTimestamp: () => ({ contextTime: 10.1, performanceTime: 10200 }) }, 10, 10200), 10100)
})
