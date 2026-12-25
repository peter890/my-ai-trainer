import type { LoggedSet, Workout } from './schemas'
import { estimateEpleyOneRepMax } from './workout-progress'

type Best = { weightKg: number; oneRepMaxKg: number }

function getBest(sets: LoggedSet[]): Best {
  return sets.reduce<Best>(
    (best, set) => ({
      weightKg: Math.max(best.weightKg, set.weight_kg),
      oneRepMaxKg: Math.max(best.oneRepMaxKg, estimateEpleyOneRepMax(set.weight_kg, set.reps)),
    }),
    { weightKg: 0, oneRepMaxKg: 0 },
  )
}

/** Identyfikatory ćwiczeń z Rekordem w danym treningu względem wcześniejszych treningów. */
export function getPersonalRecordExerciseIds(workout: Workout, workouts: Workout[]): Set<string> {
  const startedAt = Date.parse(workout.start_time)
  const earlierSets = new Map<string, LoggedSet[]>()
  for (const earlier of workouts) {
    if (earlier.id === workout.id || earlier.status === 'in_progress') continue
    if (Date.parse(earlier.start_time) >= startedAt) continue
    for (const exercise of earlier.exercises) {
      earlierSets.set(exercise.exercise_id, [...(earlierSets.get(exercise.exercise_id) ?? []), ...exercise.sets])
    }
  }

  const recordExerciseIds = new Set<string>()
  for (const exercise of workout.exercises) {
    const previous = earlierSets.get(exercise.exercise_id)
    if (!previous?.length) continue
    const before = getBest(previous)
    const current = getBest(exercise.sets)
    if (current.weightKg > before.weightKg || current.oneRepMaxKg > before.oneRepMaxKg) {
      recordExerciseIds.add(exercise.exercise_id)
    }
  }
  return recordExerciseIds
}

export function countPersonalRecords(workout: Workout, workouts: Workout[]): number {
  return getPersonalRecordExerciseIds(workout, workouts).size
}
