import type { CSSProperties } from 'react'
import { categoryAppearance, gameCategories, type GameCategory } from '../games/categories'
import { SkillSymbol } from './SkillSymbol'

export type CategorySelection = GameCategory | 'all'

export function CategoryFilter({ value, onChange }: {
  value: CategorySelection
  onChange: (category: CategorySelection) => void
}) {
  return (
    <div className="category-filter" role="group" aria-label="Filter games by category">
      <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')}>All games</button>
      {(Object.keys(gameCategories) as GameCategory[]).map((category) => (
        <button key={category} type="button" data-category={category}
          style={{ '--skill-accent': categoryAppearance[category].color, '--skill-ink': categoryAppearance[category].ink } as CSSProperties}
          aria-pressed={value === category} onClick={() => onChange(category)}>
          <span className="category-symbol" aria-hidden="true"><SkillSymbol category={category} /></span>
          {gameCategories[category]}
        </button>
      ))}
    </div>
  )
}
