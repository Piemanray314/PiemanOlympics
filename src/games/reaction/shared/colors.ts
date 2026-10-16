import { colorHex, colorInk, standardColors, type PrimaryColor } from '../../shared/colors.ts'

export const distractorColors = standardColors.filter(color => color !== 'light-red')
export type ReactionColor = 'blue' | 'red' | PrimaryColor
export const stimulusRed = '#e63242'

export function reactionColorHex(color: ReactionColor): string {
  return color === 'red' ? stimulusRed : color === 'blue' ? '#b7e3ff' : colorHex(color)
}

export function reactionColorInk(color: ReactionColor): string {
  return color === 'red' ? '#ffffff' : color === 'blue' ? '#173b59' : colorInk(color)
}
