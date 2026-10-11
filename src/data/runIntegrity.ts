// A label only: scoring, ranking and each game's interruption policy stay unchanged.
const runningPhases = new Set(['ready', 'active', 'frozen', 'preparing', 'waiting', 'red', 'warmup', 'round-result'])

export class RunIntegrity {
  impure = false
  private running = false
  private listeners = new Set<() => void>()
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  snapshot = () => this.impure

  advance(previous: string, next: string) {
    if (next === 'title' || ((previous === 'title' || previous === 'final') && runningPhases.has(next))) this.setImpure(false)
    this.running = runningPhases.has(next)
  }

  loseFocus() { if (this.running) this.setImpure(true) }

  private setImpure(value: boolean) {
    if (this.impure === value) return
    this.impure = value
    this.listeners.forEach(listener => listener())
  }
}
