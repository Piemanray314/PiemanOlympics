import RAPIER from '@dimforge/rapier2d-compat'
import type { Collider, RigidBody } from '@dimforge/rapier2d-compat'
import { explosionPower, shotCost, shotDensity, validSetup, validShot, velocity } from './eliminateLogic.ts'
import type { Material, Point, Rectangle, Setup, Shot } from './eliminateLogic.ts'

let initialization: Promise<void> | undefined
export const initializePhysics = () => initialization ??= RAPIER.init()
export interface ObjectView extends Point { id: number; kind: 'block' | 'ball' | 'platform'; angle: number; width: number; height: number; radius: number; material?: Material }
interface Item { id: number; kind: ObjectView['kind']; body: RigidBody; collider: Collider; width: number; height: number; radius: number; material?: Material; explosiveCost?: number }
export interface ExplosionView extends Point { tick: number; radius: number }
export class Simulation {
  readonly world: RAPIER.World
  readonly objects = new Map<number, Item>()
  readonly definition: Setup
  tick = 0
  totalCost = 0
  cleared = 0
  private nextId = 0
  private disposed = false
  private events?: RAPIER.EventQueue
  private blasts: ExplosionView[] = []
  constructor(definition: Setup) {
    this.definition = structuredClone(definition)
    const config = definition.settings
    this.world = new RAPIER.World({ x: 0, y: config.gravity })
    this.world.timestep = config.dt
    this.world.lengthUnit = config.lengthUnit
    this.world.numSolverIterations = config.solverIterations
    for (const platform of definition.level.platforms) this.rectangle(platform, 'platform')
    for (const block of definition.level.blocks) this.rectangle(block, 'block')
  }
  private rectangle(rect: Rectangle, kind: 'platform' | 'block') {
    const description = kind === 'platform' ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic()
    const body = this.world.createRigidBody(description.setTranslation(rect.x, rect.y))
    const collider = this.world.createCollider(RAPIER.ColliderDesc.cuboid(rect.width / 2, rect.height / 2).setDensity(rect.density ?? 1).setFriction(this.definition.settings.friction).setRestitution(this.definition.settings.restitution), body)
    this.objects.set(this.nextId, { id: this.nextId++, kind, body, collider, width: rect.width, height: rect.height, radius: 0, material: rect.material })
  }
  obstructed(start: Point, radius: number) {
    const config = this.definition.settings
    if (!Number.isFinite(start.x) || !Number.isFinite(start.y) || start.x < radius || start.x > config.width - radius || start.y < radius || start.y > config.height - radius) return true
    const shape = new RAPIER.Ball(radius)
    // Direct collider queries also see bodies just created between physics steps.
    return [...this.objects.values()].some(item => item.collider.intersectsShape(shape, start, 0))
  }
  launch(shot: Shot) {
    if (this.disposed || shot.tick !== this.tick || !validShot(shot, this.definition.settings) || this.obstructed(shot.start, shot.radius)) return false
    const v = velocity(shot, this.definition.settings)
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(shot.start.x, shot.start.y).setLinvel(v.x, v.y).setCcdEnabled(true))
    const collider = this.world.createCollider(RAPIER.ColliderDesc.ball(shot.radius).setDensity(shotDensity(shot, this.definition.settings)).setFriction(this.definition.settings.friction).setRestitution(this.definition.settings.restitution), body)
    if (shot.explosive) {
      this.events ??= new RAPIER.EventQueue(true)
      collider.setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS)
    }
    this.objects.set(this.nextId, { id: this.nextId++, kind: 'ball', body, collider, width: 0, height: 0, radius: shot.radius,
      explosiveCost: shot.explosive ? shotCost(shot, this.definition.settings) : undefined })
    this.totalCost += shotCost(shot, this.definition.settings)
    return true
  }
  step() {
    if (this.disposed) return
    this.world.step(this.events)
    this.tick++
    const contacts = new Set<number>()
    this.events?.drainCollisionEvents((a, b, started) => { if (started) { contacts.add(a); contacts.add(b) } })
    // Map insertion order is the recorded creation order, independent of event order.
    const exploding = [...this.objects.values()].filter(item => item.explosiveCost !== undefined && contacts.has(item.collider.handle))
    for (const source of exploding) {
      const origin = source.body.translation()
      const power = explosionPower(source.explosiveCost!, this.definition.settings)
      this.blasts.push({ ...origin, tick: this.tick, radius: power.radius })
      for (const target of this.objects.values()) {
        if (target.kind === 'platform' || target.id === source.id) continue
        const closest = target.collider.projectPoint(origin, true)
        if (!closest) continue
        const distance = Math.sqrt((closest.point.x - origin.x) ** 2 + (closest.point.y - origin.y) ** 2)
        if (distance >= power.radius) continue
        const center = target.body.translation()
        const dx = center.x - origin.x
        const dy = center.y - origin.y
        const length = Math.sqrt(dx * dx + dy * dy)
        const impulse = power.impulse * (1 - distance / power.radius) ** 2
        target.body.applyImpulseAtPoint({ x: length ? dx / length * impulse : 0, y: length ? dy / length * impulse : -impulse }, closest.point, true)
      }
    }
    for (const source of exploding) {
      this.world.removeRigidBody(source.body)
      this.objects.delete(source.id)
    }
    this.blasts = this.blasts.filter(blast => this.tick - blast.tick < 24)
    for (const [id, item] of this.objects) {
      if (item.kind === 'platform') continue
      const p = item.body.translation()
      // A containing radius waits until the entire object is outside the field.
      const radius = item.radius || Math.sqrt(item.width ** 2 + item.height ** 2) / 2
      const config = this.definition.settings
      if (p.x + radius < 0 || p.x - radius > config.width || p.y + radius < 0 || p.y - radius > config.height) {
        if (item.kind === 'block') this.cleared++
        this.world.removeRigidBody(item.body)
        this.objects.delete(id)
      }
    }
  }
  views(): ObjectView[] {
    return [...this.objects.values()].map(item => ({ id: item.id, kind: item.kind, ...item.body.translation(), angle: item.body.rotation(), width: item.width, height: item.height, radius: item.radius, material: item.material }))
  }
  explosions(): readonly ExplosionView[] { return this.blasts }
  get remaining() { return this.definition.level.blocks.length - this.cleared }
  signature() {
    return { tick: this.tick, cost: this.totalCost, cleared: this.cleared, objects: this.views().map(o => ({ ...o })) }
  }
  free() {
    if (this.disposed) return
    this.disposed = true
    this.world.free()
    this.events?.free()
    this.objects.clear()
    this.blasts = []
  }
}
export async function replay(definition: Setup, shots: readonly Shot[], endTick: number) {
  if (!validSetup(definition)) throw new Error('Replay setup is invalid.')
  if (!Number.isSafeInteger(endTick) || endTick < 0 || endTick > 120000) throw new Error('Replay exceeds the prototype replay budget.')
  await initializePhysics()
  const simulation = new Simulation(definition)
  try {
    let next = 0
    while (simulation.tick <= endTick) {
      while (next < shots.length && shots[next].tick === simulation.tick) {
        if (!simulation.launch(shots[next++])) throw new Error('Replay contains an obstructed or invalid shot.')
      }
      if (simulation.tick === endTick) break
      if (next < shots.length && shots[next].tick < simulation.tick) throw new Error('Replay inputs are out of order.')
      simulation.step()
    }
    if (next !== shots.length) throw new Error('Replay ended before its inputs.')
    return simulation.signature()
  } finally { simulation.free() }
}
