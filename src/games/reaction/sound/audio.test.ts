import assert from 'node:assert/strict'
import test from 'node:test'
import { estimateOnset, SoundAudio } from './audio.ts'
import type { SoundId } from './schedule.ts'

function harness() {
  let now = 10000, interruptions = 0, rejectResume = false, rejectDecode = false
  const requests: string[] = []
  const nodes: { at: number; stopped: boolean; disconnected: boolean; onended: (() => void) | null; buffer: AudioBuffer | null }[] = []
  const context = {
    currentTime: 10, state: 'running', onstatechange: null as (() => void) | null,
    createGain: () => ({ gain: { value: 1 }, connect: () => { } }), destination: {},
    resume: async () => { if (rejectResume) throw new Error('blocked'); context.state = 'running' },
    close: async () => { context.state = 'closed' },
    decodeAudioData: async () => { if (rejectDecode) throw new Error('unsupported codec'); return { length: 48000, duration: 1 } as AudioBuffer },
    getOutputTimestamp: () => ({ contextTime: context.currentTime - 0.1, performanceTime: now }),
    createBufferSource: () => {
      const node = {
        at: 0, stopped: false, disconnected: false, buffer: null as AudioBuffer | null, onended: null as (() => void) | null,
        connect: () => { }, disconnect: () => { node.disconnected = true }, start: (at: number) => { node.at = at }, stop: () => { node.stopped = true }
      }
      nodes.push(node)
      return node
    },
  }
  const urls = Object.fromEntries(['brew', 'door', 'piston', 'gate', 'click', 'pop'].map((key) => [key, [key]])) as Record<SoundId, string[]>
  urls.brew = ['bad', 'brew']
  const engine = new SoundAudio(urls, () => interruptions++, {
    createContext: () => context as unknown as AudioContext,
    now: () => now,
    fetch: async (url) => { requests.push(String(url)); return new Response(new Uint8Array([1]), { status: url === 'bad' ? 404 : 200 }) },
  })
  return {
    engine, context, requests, nodes, interruptions: () => interruptions,
    advance: (time: number) => { now = time * 1000; context.currentTime = time },
    rejectResume: (value: boolean) => { rejectResume = value }, rejectDecode: (value: boolean) => { rejectDecode = value }
  }
}

test('output-clock mapping includes latency; unavailable/stale timestamps use an explicit fallback', () => {
  assert.deepEqual(estimateOnset({ currentTime: 10.2, getOutputTimestamp: () => ({ contextTime: 10.1, performanceTime: 10200 }) }, 10, 10200), { onset: 10100, timingMethod: 'output-timestamp' })
  assert.deepEqual(estimateOnset({ currentTime: 10, outputLatency: 0.1 }, 11, 10000), { onset: 11100, timingMethod: 'estimated-output' })
  assert.deepEqual(estimateOnset({ currentTime: 10, baseLatency: 0.05, getOutputTimestamp: () => ({ contextTime: 0, performanceTime: 0 }) }, 11, 10000), { onset: 11050, timingMethod: 'estimated-output' })
  assert.equal(estimateOnset({ currentTime: 10, getOutputTimestamp: () => ({ contextTime: 1, performanceTime: 1 }) }, 11, 10000).timingMethod, 'estimated-output')
})

test('loading uses fallbacks, caches buffers, schedules independent overlapping sources and stops all of them', async () => {
  const h = harness()
  await h.engine.ensureReady()
  assert.ok(h.requests.includes('brew'))
  const count = h.requests.length
  await h.engine.ensureReady()
  assert.equal(h.requests.length, count)
  h.engine.preview()
  assert.equal(h.nodes.length, 1)
  h.engine.start({ events: [{ sound: 'brew', atMs: 500 }, { sound: 'pop', atMs: 1000 }], targetIndex: 1 })
  assert.equal(h.nodes[0].stopped, true)
  assert.deepEqual(h.nodes.slice(1).map((node) => node.at), [10.5, 11])
  assert.notEqual(h.nodes[1], h.nodes[2])
  h.advance(10.8)
  assert.ok(h.engine.reaction().reactionMs < 0)
  h.advance(11.2)
  assert.ok(Math.abs(h.engine.reaction().reactionMs - 100) < 1e-9)
  h.engine.stop()
  assert.ok(h.nodes.every((node) => node.stopped && node.disconnected))
  assert.throws(() => h.engine.reaction())
  h.engine.dispose()
  assert.equal(h.context.state, 'closed')
  await assert.rejects(h.engine.ensureReady())
})

test('audio suspension stops pending/playing sounds and interrupts once; resume is explicit', async () => {
  const h = harness()
  await h.engine.ensureReady()
  h.engine.start({ events: [{ sound: 'pop', atMs: 1000 }], targetIndex: 0 })
  h.context.state = 'suspended'
  h.context.onstatechange!()
  assert.equal(h.interruptions(), 1)
  assert.ok(h.nodes.every((node) => node.stopped))
  h.context.onstatechange!()
  assert.equal(h.interruptions(), 1)
  assert.throws(() => h.engine.reaction())
  await h.engine.ensureReady()
  assert.throws(() => h.engine.reaction())
  h.engine.dispose()
})

test('resume/decode failures are recoverable and disposed loads cannot start playback', async () => {
  const h = harness()
  h.rejectDecode(true)
  await assert.rejects(h.engine.ensureReady())
  h.rejectDecode(false)
  h.rejectResume(true)
  await assert.rejects(h.engine.ensureReady())
  h.rejectResume(false)
  await h.engine.ensureReady()
  h.engine.preview()
  h.engine.dispose()
  assert.ok(h.nodes.every((node) => node.stopped))
  const pending = harness()
  const load = pending.engine.ensureReady()
  pending.engine.dispose()
  await assert.rejects(load)
  assert.equal(pending.nodes.length, 0)
})

test('a stuck resume times out rather than leaving preparation blocked indefinitely', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const h = harness()
  h.context.resume = () => new Promise<void>(() => { })
  const pending = h.engine.ensureReady()
  const assertion = assert.rejects(pending, /timed out/)
  t.mock.timers.tick(10000)
  await assertion
  assert.equal(h.nodes.length, 0)
  h.engine.dispose()
})

test('a source start failure cancels previously queued and partially connected sources', async () => {
  const h = harness()
  await h.engine.ensureReady()
  const create = h.context.createBufferSource
  let count = 0
  h.context.createBufferSource = () => {
    const node = create()
    if (++count === 2) node.start = () => { throw new Error('start failed') }
    return node
  }
  assert.throws(() => h.engine.start({ events: [{ sound: 'brew', atMs: 500 }, { sound: 'pop', atMs: 1000 }], targetIndex: 1 }))
  assert.ok(h.nodes.every((node) => node.stopped && node.disconnected))
  assert.throws(() => h.engine.reaction())
  h.engine.dispose()
})
