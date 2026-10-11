// Deduplicate the owner's pool. FE0E requests text presentation rather than emoji.
export const gameSymbols = [...new Set(Array.from('★☆✉✈✎⌨✂☎♤♧♡♢♠♣♥♦♪♫♬♯☀☁☂☃❄☮☯☢✚❖♥♡✓✗☺☻π∞Σ∫✖⊞◇◆▲△□■○●❀✿㍿'))]
export const letterNumberSymbols = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789')
export function textSymbol(symbol: string) { return `${symbol}\uFE0E` }
