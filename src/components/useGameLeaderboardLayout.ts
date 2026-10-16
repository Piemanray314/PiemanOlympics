import { useLayoutEffect, useRef } from 'react'
import { leaderboardScale } from './leaderboardSizing.ts'

export function useGameLeaderboardLayout() {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const grid = ref.current
    if (!grid) return
    let frame = 0
    let disposed = false
    const measure = () => {
      frame = 0
      const rootStyle = getComputedStyle(document.documentElement)
      const gridStyle = getComputedStyle(grid)
      const viewScale = Number(gridStyle.getPropertyValue('--game-view-scale')) || 1
      const layoutWidth = parseFloat(gridStyle.getPropertyValue('--game-layout-width')) || document.documentElement.clientWidth / viewScale
      const pixels = (name: string) => parseFloat(rootStyle.getPropertyValue(name))
      const gutter = pixels('--space-4')
      const padding = pixels('--space-5')
      const gameWidth = pixels('--content-width') - 2 * padding
      const sideWidth = (layoutWidth - 2 * gutter - gameWidth - 2 * (padding + gutter)) / 2
      const panels = [...grid.querySelectorAll<HTMLElement>('.leaderboard-panel')].map(panel => {
        // Measure at the original font size so repeated resizes cannot accumulate rounding errors.
        panel.style.setProperty('--leaderboard-row-scale', '1')
        const globalRows = [...panel.querySelectorAll<HTMLElement>('.board-row')]
        const personalRows = [...panel.querySelectorAll<HTMLElement>('.personal-rankings li')]
        const lines = panel.querySelectorAll<HTMLElement>('.leaderboard-player, .board-value, .board-row time, .personal-rankings strong, .personal-rankings time')
        const lineWidth = Math.max(0, ...[...lines].map(line => line.getBoundingClientRect().width / viewScale))
        const rankWidth = Math.max(0, ...[...panel.querySelectorAll<HTMLElement>('.board-position')].map(rank => rank.getBoundingClientRect().width / viewScale))
        const panelStyle = getComputedStyle(panel)
        const panelInsets = parseFloat(panelStyle.paddingLeft) + parseFloat(panelStyle.paddingRight)
          + parseFloat(panelStyle.borderLeftWidth) + parseFloat(panelStyle.borderRightWidth)
        const row = globalRows[0] ?? personalRows[0]
        let fixedWidth = 0
        if (globalRows[0]) {
          const style = getComputedStyle(globalRows[0])
          fixedWidth = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + 2 * parseFloat(style.columnGap)
            + globalRows[0].querySelector<HTMLElement>('.board-avatar')!.getBoundingClientRect().width / viewScale
        }
        const personalIndent = personalRows[0] ? parseFloat(getComputedStyle(panel.querySelector('.personal-rankings')!).paddingLeft) : 0
        const fit = (width: number) => leaderboardScale(width, lineWidth, rankWidth, fixedWidth, globalRows.length ? 36 : 0)
        // Keep the controls at their intended width and avoid shrinking side-panel text below 80%.
        const fitsBesideGame = sideWidth >= panelInsets + 212 && fit(sideWidth - panelInsets - personalIndent) >= 0.8
        return { panel, row, rankWidth, fit, fitsBesideGame }
      })
      const side = sideWidth >= 238 && panels.every(panel => panel.fitsBesideGame)
      grid.dataset.sideRecords = String(side)
      for (const { panel, row, rankWidth, fit } of panels) {
        const scale = row ? fit(row.getBoundingClientRect().width / viewScale) : 1
        panel.style.setProperty('--leaderboard-row-scale', String(scale))
        panel.style.setProperty('--leaderboard-rank-width', `${Math.max(36, rankWidth * scale)}px`)
      }
    }
    const schedule = () => {
      if (!disposed && !frame) frame = requestAnimationFrame(measure)
    }
    const resize = new ResizeObserver(schedule)
    resize.observe(grid)
    const content = new MutationObserver(schedule)
    // Observe leaderboard content only; gameplay clocks should not trigger layout measurements.
    for (const region of grid.querySelectorAll('.game-record-region, .game-online-region')) {
      content.observe(region, { childList: true, subtree: true, characterData: true })
    }
    window.addEventListener('resize', schedule)
    document.fonts.addEventListener('loadingdone', schedule)
    void document.fonts.ready.then(schedule)
    measure()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      resize.disconnect()
      content.disconnect()
      window.removeEventListener('resize', schedule)
      document.fonts.removeEventListener('loadingdone', schedule)
    }
  }, [])
  return ref
}
