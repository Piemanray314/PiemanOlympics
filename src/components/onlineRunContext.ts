import { createContext, useContext } from 'react'
import type { OnlineRun } from '../data/onlineRun.ts'

export const OnlineRunContext = createContext<OnlineRun | null>(null)
export function useOnlineRun() { return useContext(OnlineRunContext) }
