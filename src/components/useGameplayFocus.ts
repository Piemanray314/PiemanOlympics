import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { useGameFullscreen } from './fullscreenContext.ts'

export function useGameplayFocus<T extends HTMLElement>(target: RefObject<T | null>, enabled: boolean) {
  const { state } = useGameFullscreen()
  useLayoutEffect(() => {
    if (enabled && !state.pending) target.current?.focus({ preventScroll: true })
  }, [target, enabled, state.pending, state.active])
}
