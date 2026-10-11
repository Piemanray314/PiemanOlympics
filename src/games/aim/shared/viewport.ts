import { landscape, portrait } from './geometry.ts'

export function screenArea() { return window.matchMedia('(max-width: 600px)').matches ? portrait : landscape }
