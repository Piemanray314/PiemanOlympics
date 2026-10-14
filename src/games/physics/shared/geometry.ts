export interface Point { x: number; y: number }
export interface Area { width: number; height: number }
export const landscape: Area = { width: 1.5, height: 1 }
export const portrait: Area = { width: 1, height: 1.5 }
export function contains(point: Point, area: Area) {
  return Number.isFinite(point.x) && Number.isFinite(point.y) && point.x >= 0 && point.y >= 0 && point.x <= area.width && point.y <= area.height
}
export function fitArea(width: number, height: number, area: Area) {
  const scale = Math.max(0, Math.min(width / area.width, height / area.height))
  return { width: area.width * scale, height: area.height * scale }
}
