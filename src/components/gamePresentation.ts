export const gameBaseline = {
  viewportWidth: 1920,
  viewportHeight: 1080,
  playWidth: 1072,
  playHeight: 640,
  fullscreenBarHeight: 48,
}

export function gamePresentation(width: number, height: number, fullscreen: boolean, availableWidth = width) {
  const valid = [width, height, availableWidth].every(value => Number.isFinite(value) && value > 0)
  const scale = valid ? Math.max(1, fullscreen
    ? Math.min(width / gameBaseline.playWidth, height / (gameBaseline.playHeight + gameBaseline.fullscreenBarHeight))
    : Math.min(width / gameBaseline.viewportWidth, height / gameBaseline.viewportHeight)) : 1
  return {
    scale,
    width: Math.min((Number.isFinite(availableWidth) && availableWidth > 0 ? availableWidth : gameBaseline.viewportWidth) / scale, fullscreen ? Infinity : gameBaseline.viewportWidth),
    height: (Number.isFinite(height) && height > 0 ? height : gameBaseline.viewportHeight) / scale,
  }
}

export function gamePointer(x: number, y: number, bounds: { left: number; top: number; width: number; height: number }, width: number, height: number) {
  return { x: (x - bounds.left) * width / bounds.width, y: (y - bounds.top) * height / bounds.height }
}

export interface GameFieldSize { width: number; height: number; displayWidth: number; displayHeight: number }
export function gameFieldSizeChanged(previous: GameFieldSize, next: GameFieldSize) {
  return previous.width !== next.width || previous.height !== next.height
    || Math.abs(previous.displayWidth - next.displayWidth) > 0.01 || Math.abs(previous.displayHeight - next.displayHeight) > 0.01
}
