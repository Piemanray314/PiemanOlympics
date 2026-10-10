import { gameCategories, type GameCategory } from '../games/categories'

export type CategorySelection = GameCategory | 'all'

export function CategoryFilter({ value, onChange }: {
  value: CategorySelection
  onChange: (category: CategorySelection) => void
}) {
  return (
    <div className="category-filter" role="group" aria-label="Filter games by category">
      <button type="button" aria-pressed={value === 'all'} onClick={() => onChange('all')}>All games</button>
      {(Object.keys(gameCategories) as GameCategory[]).map((category) => (
        <button key={category} type="button" aria-pressed={value === category} onClick={() => onChange(category)}>
          {gameCategories[category]}
        </button>
      ))}
    </div>
  )
}
