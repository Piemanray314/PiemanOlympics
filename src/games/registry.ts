import type { GameMetadata } from '../types/game.ts'
import { placeholderGames } from './placeholders.ts'
import { reactionMetadata } from './reaction-simple/metadata.ts'
import { gridMetadata } from './reaction-grid/metadata.ts'
import { circlesMetadata } from './reaction-circles/metadata.ts'
import { soundMetadata } from './reaction-sound/metadata.ts'

// Metadata only. Future game modules belong in a separate loader map using
// dynamic import(), invoked when gameplay is requested, never on the homepage.
export const gameRegistry: readonly GameMetadata[] = [reactionMetadata, gridMetadata, circlesMetadata, soundMetadata, ...placeholderGames.filter((game) => game.id !== 'reaction-placeholder')]
