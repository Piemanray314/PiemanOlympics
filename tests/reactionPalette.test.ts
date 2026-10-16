import assert from 'node:assert/strict'
import test from 'node:test'
import { distractorColors } from '../src/games/reaction/shared/colors.ts'
import { standardColors } from '../src/games/shared/colors.ts'
import { generateSchedule as simple } from '../src/games/reaction/simple/schedule.ts'
import { generateSchedule as quadrant } from '../src/games/reaction/quadrant/schedule.ts'
import { generateSchedule as circles } from '../src/games/reaction/circles/schedule.ts'

test('Reaction excludes light red from every distractor pool while preserving all other shared colors', () => {
  assert.deepEqual(distractorColors, standardColors.filter(color => color !== 'light-red'))
  assert(standardColors.includes('light-red'), 'Other categories retain light red')
  for (const mode of ['normal', 'hard', 'pieman'] as const) {
    for (let i = 0; i < 100; i++) {
      assert(simple(mode).distractors.every(change => change.color !== 'light-red'))
      const quadrants = quadrant(mode)
      assert([...quadrants.redColors, ...quadrants.distractors.flatMap(change => change.colors)].every(color => color !== 'light-red'))
      assert(circles(mode, 800, 500).spawns.every(spawn => spawn.circles.every(circle => !['light-red'].includes(circle.color))))
    }
  }
})
