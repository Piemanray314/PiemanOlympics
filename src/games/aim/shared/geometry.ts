export interface Point { x: number; y: number }
export interface Area { width: number; height: number }
export interface Circle extends Point { radius: number }

// The shorter side is always one unit; SVG rendering scales both axes equally.
export const landscape: Area = { width: 1.5, height: 1 }
export const portrait: Area = { width: 1, height: 1.5 }
export function contains(point: Point, area: Area) {
  return Number.isFinite(point.x) && Number.isFinite(point.y)
    && point.x >= 0 && point.y >= 0 && point.x <= area.width && point.y <= area.height
}
export function hits(point: Point, circle: Circle) {
  return circle.radius > 0 && Math.hypot(point.x - circle.x, point.y - circle.y) <= circle.radius
}
export function spawn(radius: number, area: Area, random: () => number = Math.random): Circle {
  return { x: radius + random() * (area.width - 2 * radius), y: radius + random() * (area.height - 2 * radius), radius }
}
export function fitArea(width: number, height: number, area: Area) {
  const scale = Math.max(0, Math.min(width / area.width, height / area.height))
  return { width: area.width * scale, height: area.height * scale }
}
