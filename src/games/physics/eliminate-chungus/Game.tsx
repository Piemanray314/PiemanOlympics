import EliminateGame from '../shared/EliminateGame.tsx'
import { metadata } from './metadata.ts'
import { createSetup, difficulties, points } from './logic.ts'
import { records } from './records.ts'

const definition = { metadata, createSetup, difficulties, points, records }
export default function Game() { return <EliminateGame definition={definition} /> }
