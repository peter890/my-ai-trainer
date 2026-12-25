import { describe, expect, it } from 'vitest'
import { builtInExercises } from './built-in-exercises'
import type { Workout } from './schemas'
import { createWorkoutSummary } from './workout-summary'

type SetTuple = [weight: number, reps: number, rir?: number]

function makeWorkout(
  id: string,
  date: string,
  sets: SetTuple[],
  overrides: Partial<Workout> = {},
  target: { target_sets?: number; target_reps?: string } = { target_sets: 3, target_reps: '8-10' },
): Workout {
  return {
    id,
    start_time: `${date}T18:00:00.000Z`,
    end_time: `${date}T19:00:00.000Z`,
    status: 'completed',
    plan_id: 'push-a',
    plan_name: 'Push A',
    paused_duration_ms: 0,
    exercises: [
      {
        exercise_id: 'bench-press',
        exercise_name: 'Wyciskanie',
        sets: sets.map(([weight_kg, reps, rir], index) => ({ set_number: index + 1, weight_kg, reps, rir })),
        note_during_workout: '',
        ...target,
      },
    ],
    ...overrides,
  }
}

const summarize = (workout: Workout, others: Workout[] = []) =>
  createWorkoutSummary(workout, [...others, workout], builtInExercises)

describe('createWorkoutSummary', () => {
  it('compares each exercise with its latest earlier performance', () => {
    const older = makeWorkout('older', '2026-12-07', [[90, 8]])
    const last = makeWorkout('last', '2026-12-14', [[80, 8], [80, 8]])
    const later = makeWorkout('later', '2026-12-28', [[100, 8]])
    const current = makeWorkout('current', '2026-12-21', [[80, 9], [80, 8]])

    expect(summarize(current, [older, last, later]).exercises[0]).toMatchObject({
      oneRepMaxKg: 104,
      isRecord: false,
      previous: { date: last.start_time, trend: 'up', oneRepMaxDiffKg: 2.7, topWeightDiffKg: 0, repsDiff: 1 },
    })
  })

  it('judges bodyweight exercises by repetitions and has no comparison on first performance', () => {
    const last = makeWorkout('last', '2026-12-14', [[0, 10]])
    const current = makeWorkout('current', '2026-12-21', [[0, 8]])

    expect(summarize(current, [last]).exercises[0]?.previous?.trend).toBe('down')
    expect(summarize(current).exercises[0]?.previous).toBeUndefined()
  })

  it('suggests more weight only when every planned set tops the range with RIR in reserve', () => {
    const next = (sets: SetTuple[], target?: { target_sets?: number; target_reps?: string }) =>
      summarize(makeWorkout('current', '2026-12-21', sets, {}, target)).exercises[0]?.nextWeightKg

    expect(next([[60, 10, 1], [60, 10, 2], [60, 11, 1]])).toBe(62.5)
    expect(next([[60, 10, 1], [60, 10, 1], [60, 9, 1]])).toBeUndefined()
    expect(next([[60, 10, 1], [60, 10, 1], [60, 10, 0]])).toBeUndefined()
    expect(next([[60, 10, 1], [60, 10, 1]])).toBeUndefined()
    expect(next([[60, 10, 1]], {})).toBeUndefined()
    expect(next([[60, 10, 1]], { target_sets: 1, target_reps: 'AMRAP' })).toBeUndefined()
    expect(next([[0, 10, 2]], { target_sets: 1, target_reps: '10' })).toBeUndefined()
  })

  it('compares with the previous session of the same plan and skips free workouts', () => {
    const samePlan = makeWorkout('same', '2026-12-07', [[80, 8]])
    const otherPlan = makeWorkout('other', '2026-12-14', [[80, 8]], { plan_id: 'pull-a', plan_name: 'Pull A' })
    const current = makeWorkout('current', '2026-12-21', [[80, 8], [80, 8]], { paused_duration_ms: 600_000 })

    expect(summarize(current, [samePlan, otherPlan]).previousSession).toEqual({
      date: samePlan.start_time,
      volumeDiffKg: 640,
      setsDiff: 1,
      durationDiffMinutes: -10,
    })
    expect(summarize({ ...current, workout_mode: 'free' }, [samePlan]).previousSession).toBeUndefined()
  })

  it('counts weekly sets per muscle group up to this workout', () => {
    const lastWeek = makeWorkout('last-week', '2026-12-18', [[80, 8]])
    const monday = makeWorkout('monday', '2026-12-21', [[80, 8], [80, 8]])
    const current = makeWorkout('current', '2026-12-23', [[80, 8]])
    const friday = makeWorkout('friday', '2026-12-25', [[80, 8]])

    expect(summarize(current, [lastWeek, monday, friday]).weeklyMuscleSets).toEqual([{ muscle: 'chest', sets: 3 }])
  })
})
