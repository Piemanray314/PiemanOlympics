import { useQuickRetryStart } from './quickRetryContext.ts'

export function QuickRetryStart({ onPlay, prepare }: { onPlay: () => void; prepare?: () => void | Promise<unknown> }) {
  useQuickRetryStart(onPlay, prepare)
  return null
}
