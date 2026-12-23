import { describe, expect, it } from 'vitest'
import { countPersonalRecords } from './personal-records'
import type { Workout } from './schemas'

function makeWorkout(id: string, day: number, sets: [weight: number, reps: number][]): Workout {
  return {
    id,
    start_time: `2026-10-${day}T18:00:00.000Z`,
    end_time: `2026-10-${day}T19:00:00.000Z`,
    status: 'completed',
    plan_name: 'Push A',
    paused_duration_ms: 0,
    exercises: [
      {
        exercise_id: 'bench_press',
        exercise_name: 'Wyciskanie',
        sets: sets.map(([weight_kg, reps], index) => ({ set_number: index + 1, weight_kg, reps })),
        note_during_workout: '',
      },
    ],
  }
}

describe('countPersonalRecords', () => {
  const earlier = makeWorkout('earlier', 10, [[80, 8]])

  it('counts a heavier weight or a higher estimated 1RM once per exercise', () => {
    const heavier = makeWorkout('heavier', 12, [[85, 1], [85, 2]])
    const moreReps = makeWorkout('more-reps', 12, [[80, 9]])

    expect(countPersonalRecords(heavier, [earlier, heavier])).toBe(1)
    expect(countPersonalRecords(moreReps, [earlier, moreReps])).toBe(1)
  })

  it('ignores equal results, first performances and later workouts', () => {
    const same = makeWorkout('same', 12, [[80, 8]])
    const later = makeWorkout('later', 14, [[100, 8]])

    expect(countPersonalRecords(same, [earlier, same, later])).toBe(0)
    expect(countPersonalRecords(earlier, [earlier, later])).toBe(0)
  })
})
