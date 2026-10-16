export const ENGINE_VERSION = '0.21.0'
export type Difficulty = 'normal' | 'hard' | 'pieman'
export type Material = 'green' | 'yellow' | 'red'
export type Phase = 'title' | 'active' | 'final' | 'replay'
export interface PhaseState { phase: Phase; difficulty: string }
export const initialState: PhaseState = { phase: 'title', difficulty: 'normal' }
export function transition(state: PhaseState, action: { type: string; difficulty?: Difficulty }): PhaseState {
  if (action.type === 'difficulty' && state.phase === 'title' && action.difficulty) return { ...state, difficulty: action.difficulty }
  if (action.type === 'menu') return { ...initialState, difficulty: state.difficulty }
  if (action.type === 'replay' && state.phase === 'title') return { ...state, phase: 'replay' }
  if (action.type === 'start' && (state.phase === 'title' || state.phase === 'final')) return { ...state, phase: 'active' }
  if (action.type === 'finish' && state.phase === 'active') return { ...state, phase: 'final' }
  return state
}
export interface Point { x: number; y: number }
export interface Rectangle extends Point { width: number; height: number; material?: Material; density?: number }
export interface Shot { tick: number; radius: number; massIndex?: number; explosive?: boolean; start: Point; release: Point }
export const optionCosts = [1, 2, 3, 5, 8, 12, 20] as const
export const massMultipliers = [0.2, 0.5, 1, 1.5, 3, 8, 25] as const
const originalMassMultipliers = [0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8] as const
export const DEFAULT_MASS_INDEX = 2
type CostModel = 'square' | 'fibonacci' | 'size-mass'
export interface Settings {
  width: number; height: number; dt: number; gravity: number; lengthUnit: number
  friction: number; restitution: number; solverIterations: number
  maxDrag: number; launchScale: number; minRadius: number; maxRadius: number
  costModel?: CostModel; ballDensity?: number; massMultipliers?: readonly number[]; explosionModel?: 1 | 2
}
export const settings: Settings = {
  width: 150, height: 100, dt: 1 / 60, gravity: 200, lengthUnit: 10,
  friction: 0.6, restitution: 0.15, solverIterations: 4,
  maxDrag: 50, launchScale: 5, minRadius: 2, maxRadius: 8,
  costModel: 'size-mass', ballDensity: 1, massMultipliers, explosionModel: 2,
}
export type Setup = { settings: Settings; level: { id: string; platforms: Rectangle[]; blocks: Rectangle[] } }
export const precise = (p: Point): Point => ({ x: Math.round(p.x * 10000) / 10000, y: Math.round(p.y * 10000) / 10000 })
export function cost(radius: number, model: CostModel = 'size-mass') {
  if (model === 'square') return radius * radius
  if (model === 'size-mass') return optionCosts[radius - 2]
  let previous = 1
  let current = 1
  for (let size = 2; size <= radius; size++) [previous, current] = [current, previous + current]
  return current
}
export function shotCost(shot: Pick<Shot, 'radius' | 'massIndex'>, config = settings) {
  const model = config.costModel ?? 'square'
  return cost(shot.radius, model) * (model === 'size-mass' ? optionCosts[shot.massIndex!] : 1)
}
export function shotDensity(shot: Pick<Shot, 'massIndex'>, config = settings) {
  return (config.ballDensity ?? 1) * (config.costModel === 'size-mass' ? (config.massMultipliers ?? originalMassMultipliers)[shot.massIndex!] : 1)
}
// Captured models preserve original replay strength; model 2 doubles impulse only.
export function explosionPower(totalCost: number, config = settings) {
  const strength = totalCost / 35
  return { radius: 3 + 17 * Math.sqrt(strength), impulse: (config.explosionModel === 2 ? 3600 : 1800) * strength * strength }
}
export function velocity(shot: Shot, config = settings): Point {
  const x = shot.start.x - shot.release.x
  const y = shot.start.y - shot.release.y
  // Only arithmetic and sqrt influence simulation inputs; rendering may use trig.
  const length = Math.sqrt(x * x + y * y)
  const scale = config.launchScale * Math.min(1, config.maxDrag / (length || 1))
  return { x: x * scale, y: y * scale }
}
export function validShot(value: unknown, config = settings): value is Shot {
  const s = value as Shot | null
  const point = (p: Point) => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 1000 && Math.abs(p.y) <= 1000
  return !!s && Number.isSafeInteger(s.tick) && s.tick >= 0
    && Number.isInteger(s.radius) && s.radius >= config.minRadius && s.radius <= config.maxRadius
    && (config.costModel === 'size-mass' ? Number.isInteger(s.massIndex) && s.massIndex! >= 0 && s.massIndex! < massMultipliers.length : s.massIndex === undefined)
    && (s.explosive === undefined || typeof s.explosive === 'boolean' && (!s.explosive || config.explosionModel === 1 || config.explosionModel === 2))
    && !!point(s.start) && !!point(s.release)
    && s.start.x >= s.radius && s.start.x <= config.width - s.radius && s.start.y >= s.radius && s.start.y <= config.height - s.radius
    && (s.start.x !== s.release.x || s.start.y !== s.release.y)
}
export function validSetup(value: unknown): value is Setup {
  const s = value as Setup | null
  if (!s?.settings || !s.level || typeof s.level.id !== 'string') return false
  const config = s.settings
  const numericKeys = ['width', 'height', 'dt', 'gravity', 'lengthUnit', 'friction', 'restitution', 'solverIterations', 'maxDrag', 'launchScale', 'minRadius', 'maxRadius'] as const
  if (!numericKeys.every(key => Number.isFinite(config[key]))
    || config.width <= 0 || config.height <= 0 || config.width > 1000 || config.height > 1000
    || config.dt <= 0 || config.dt > 0.1 || config.lengthUnit <= 0 || config.maxDrag <= 0 || config.launchScale <= 0
    || config.friction < 0 || config.restitution < 0 || config.restitution > 1
    || !Number.isInteger(config.solverIterations) || config.solverIterations < 1 || config.solverIterations > 16
    || !Number.isInteger(config.minRadius) || !Number.isInteger(config.maxRadius) || config.minRadius <= 0 || config.maxRadius < config.minRadius
    || config.costModel !== undefined && !['square', 'fibonacci', 'size-mass'].includes(config.costModel)
    || config.costModel === 'size-mass' && (config.minRadius < 2 || config.maxRadius > 8)
    || config.ballDensity !== undefined && (!Number.isFinite(config.ballDensity) || config.ballDensity <= 0)
    || config.explosionModel !== undefined && config.explosionModel !== 1 && config.explosionModel !== 2
    || config.massMultipliers !== undefined && (!Array.isArray(config.massMultipliers) || config.massMultipliers.length !== optionCosts.length
      || !Array.from(config.massMultipliers).every(value => Number.isFinite(value) && value > 0))) return false
  const rectangle = (r: Rectangle) => r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0
    && (r.material === undefined || ['green', 'yellow', 'red'].includes(r.material)) && (r.density === undefined || Number.isFinite(r.density) && r.density > 0)
  return Array.isArray(s.level.platforms) && Array.isArray(s.level.blocks) && s.level.blocks.length > 0
    && s.level.platforms.length + s.level.blocks.length <= 2000
    && s.level.platforms.every(rectangle) && s.level.blocks.every(rectangle)
}

export const eliminateMaterials = {
  normal: { name: 'Normal', material: 'green', density: 0.5, color: '#59b943' },
  hard: { name: 'Hard', material: 'yellow', density: 0.75, color: '#e6bf35' },
  pieman: { name: 'Pieman', material: 'red', density: 1, color: '#d94b4b' },
} as const
export function materialSetup(level: Setup['level'], difficulty: Difficulty = 'normal'): Setup {
  const mode = eliminateMaterials[difficulty]
  return { settings: { ...settings, massMultipliers: [...massMultipliers] }, level: { ...level, platforms: level.platforms.map(p => ({ ...p })), blocks: level.blocks.map(b => ({ ...b, material: b.material ?? mode.material, density: b.density ?? mode.density })) } }
}
export function scoringDifficulties(targets: Record<Difficulty, number>) {
  return {
    normal: { ...eliminateMaterials.normal, targetCost: targets.normal, maxPoints: 60 + targets.normal },
    hard: { ...eliminateMaterials.hard, targetCost: targets.hard, maxPoints: 80 + targets.hard },
    pieman: { ...eliminateMaterials.pieman, targetCost: targets.pieman, maxPoints: 100 + targets.pieman },
  }
}
// Bump when simulation behavior changes without changing the engine/settings/level.
export const PHYSICS_REVISION = 1
