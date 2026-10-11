// Shared gameplay colors. The reaction stimulus red is intentionally absent.
export const gameColors = {
  'light-red': { name: 'Light red', primary: '#fd6f7b', secondary: '#d1263a' },
  orange: { name: 'Orange', primary: '#f8c594', secondary: '#c96010' },
  yellow: { name: 'Yellow', primary: '#ffe575', secondary: '#e9db19' },
  lime: { name: 'Lime', primary: '#bce878', secondary: '#619528' },
  'sky-blue': { name: 'Blue', primary: '#62b5f3', secondary: '#1870b8' },
  purple: { name: 'Purple', primary: '#c29fee', secondary: '#6933af' },
  pink: { name: 'Pink', primary: '#fac1e2', secondary: '#b6337d' },
  white: { name: 'White', primary: '#ffffff', secondary: '#c9d2df' },
  'light-gray': { name: 'Light gray', primary: '#92969b', secondary: '#555c64' },
  'dark-gray': { name: 'Dark gray', primary: '#2f333a', secondary: '#000000' },
} as const

export type PrimaryColor = keyof typeof gameColors
export type GameColor = PrimaryColor | `${PrimaryColor}-secondary`
export const standardColors = Object.keys(gameColors) as readonly PrimaryColor[]
export const secondaryColors: readonly GameColor[] = standardColors.map((color) => `${color}-secondary` as const)

export function colorHex(color: GameColor): string {
  const secondary = color.endsWith('-secondary')
  const base = (secondary ? color.slice(0, -10) : color) as PrimaryColor
  return gameColors[base][secondary ? 'secondary' : 'primary']
}

export function colorName(color: GameColor): string {
  const secondary = color.endsWith('-secondary')
  const base = (secondary ? color.slice(0, -10) : color) as PrimaryColor
  return `${secondary ? 'Deep ' : ''}${gameColors[base].name}`
}

export function colorInk(color: GameColor): string {
  const hex = colorHex(color)
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  return luminance > 0.179 ? '#102b40' : '#ffffff'
}
