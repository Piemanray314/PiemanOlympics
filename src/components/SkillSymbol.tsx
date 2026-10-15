import { categoryAppearance, type GameCategory } from '../games/categories'

export function SkillSymbol({ category }: { category: GameCategory }) {
  return (
    <span className="skill-symbol" data-category={category} aria-hidden="true">
      {categoryAppearance[category].icon.endsWith('\uFE0E') ? categoryAppearance[category].icon : `${categoryAppearance[category].icon}\uFE0E`}
    </span>
  )
}
