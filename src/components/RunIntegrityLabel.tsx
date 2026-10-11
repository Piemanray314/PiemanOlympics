import { useContext, useSyncExternalStore } from 'react'
import { RunIntegrityContext } from './runIntegrityContext'

const subscribeEmpty = () => () => { }
const pure = () => false

export function RunIntegrityLabel() {
  const integrity = useContext(RunIntegrityContext)
  const impure = useSyncExternalStore(integrity?.subscribe ?? subscribeEmpty, integrity?.snapshot ?? pure, pure)
  return impure ? <span className="run-integrity-label" role="status"> · Impure</span> : null
}
