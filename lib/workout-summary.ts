import { getPersonalRecordExerciseIds } from './personal-records'
import type { Equipment, Exercise, LoggedSet, MuscleGroup, Workout } from './schemas'
import { getWorkoutDurationMinutes } from './workout-duration'
import { estimateEpleyOneRepMax } from './workout-progress'

export type Trend = 'up' | 'down' | 'same'

export type ExerciseSummary = {
  exerciseId: string
  name: string
  sets: LoggedSet[]
  /** 0 dla ćwiczeń bez dodatkowego ciężaru. */
  oneRepMaxKg: number
  isRecord: boolean
  targetSets?: number
  targetReps?: string
  /** Ostatnie sesje z tym ćwiczeniem, od najnowszej. */
  history: { date: string; sets: LoggedSet[] }[]
  previous?: {
    date: string
    sets: LoggedSet[]
    trend: Trend
    oneRepMaxDiffKg: number
    topWeightDiffKg: number
    repsDiff: number
  }
  nextWeightKg?: number
}

export type WorkoutSummary = {
  exercises: ExerciseSummary[]
  cardio: { name: string; durationMinutes: number }[]
  previousSession?: {
    date: string
    volumeDiffKg: number
    setsDiff: number
    durationDiffMinutes: number
  }
  weeklyMuscleSets: { muscle: MuscleGroup; sets: number }[]
}

const weightStepKg: Partial<Record<Equipment, number>> = { dumbbell: 2, machine: 5, cable: 5 }
const DEFAULT_WEIGHT_STEP_KG = 2.5
const HISTORY_SESSION_LIMIT = 3

export function getWeightStepKg(equipment: Equipment | undefined): number {
  return (equipment && weightStepKg[equipment]) || DEFAULT_WEIGHT_STEP_KG
}

const round = (value: number) => Number(value.toFixed(1))
const getOneRepMax = (sets: LoggedSet[]) =>
  sets.reduce((best, set) => Math.max(best, estimateEpleyOneRepMax(set.weight_kg, set.reps)), 0)
const getTopWeight = (sets: LoggedSet[]) => sets.reduce((top, set) => Math.max(top, set.weight_kg), 0)
const getReps = (sets: LoggedSet[]) => sets.reduce((sum, set) => sum + set.reps, 0)
const getSetCount = (workout: Workout) => workout.exercises.reduce((sum, entry) => sum + entry.sets.length, 0)
const getVolume = (workout: Workout) =>
  workout.exercises.reduce(
    (sum, entry) => sum + entry.sets.reduce((total, set) => total + set.weight_kg * set.reps, 0),
    0,
  )

function getSetsByExercise(workout: Workout) {
  const grouped = new Map<string, { name: string; sets: LoggedSet[]; targetSets?: number; targetReps?: string }>()
  for (const entry of workout.exercises) {
    if (entry.sets.length === 0) continue
    const current = grouped.get(entry.exercise_id)
    grouped.set(entry.exercise_id, {
      name: entry.exercise_name,
      sets: [...(current?.sets ?? []), ...entry.sets],
      targetSets: current?.targetSets ?? entry.target_sets,
      targetReps: current?.targetReps ?? entry.target_reps,
    })
  }
  return grouped
}

/** Górna granica celu „8” lub „8-10”. Cele opisowe (np. AMRAP, czas) nie mają granicy. */
function getTopOfRepRange(targetReps: string | undefined): number | undefined {
  const match = targetReps?.trim().match(/^(\d+)(?:\s*[-–]\s*(\d+))?$/)
  return match ? Number(match[2] ?? match[1]) : undefined
}

function getNextWeightKg(
  entry: { sets: LoggedSet[]; targetSets?: number; targetReps?: string },
  equipment: Equipment | undefined,
): number | undefined {
  const topReps = getTopOfRepRange(entry.targetReps)
  const topWeight = getTopWeight(entry.sets)
  if (!topReps || !topWeight || entry.sets.length < (entry.targetSets ?? 1)) return undefined
  const earned = entry.sets.every((set) => set.reps >= topReps && (set.rir ?? 0) >= 1)
  return earned ? Number((topWeight + getWeightStepKg(equipment)).toFixed(2)) : undefined
}

function compareSets(current: LoggedSet[], previous: LoggedSet[]) {
  const oneRepMaxDiffKg = round(getOneRepMax(current) - getOneRepMax(previous))
  const repsDiff = getReps(current) - getReps(previous)
  // Bez ciężaru 1RM nic nie mówi, więc o kierunku decydują powtórzenia.
  const direction = Math.sign(oneRepMaxDiffKg) || Math.sign(repsDiff)
  return {
    trend: (direction > 0 ? 'up' : direction < 0 ? 'down' : 'same') as Trend,
    oneRepMaxDiffKg,
    topWeightDiffKg: round(getTopWeight(current) - getTopWeight(previous)),
    repsDiff,
  }
}

function getWeekStartMs(isoDateTime: string): number {
  const date = new Date(isoDateTime)
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  return date.getTime()
}

function isSamePlan(left: Workout, right: Workout): boolean {
  if (left.workout_mode === 'free' || right.workout_mode === 'free') return false
  if (left.plan_id && right.plan_id) return left.plan_id === right.plan_id
  return left.plan_name === right.plan_name
}

/** Porównanie treningu z wcześniejszą historią, liczone lokalnie bez AI. */
export function createWorkoutSummary(
  workout: Workout,
  workouts: Workout[],
  catalog: Exercise[],
): WorkoutSummary {
  const startedAt = Date.parse(workout.start_time)
  const earlier = workouts
    .filter((item) => item.id !== workout.id && item.status !== 'in_progress' && Date.parse(item.start_time) < startedAt)
    .sort((left, right) => Date.parse(right.start_time) - Date.parse(left.start_time))
  const earlierSets = earlier.map((item) => ({ date: item.start_time, exercises: getSetsByExercise(item) }))
  const catalogById = new Map(catalog.map((exercise) => [exercise.id, exercise]))
  const recordIds = getPersonalRecordExerciseIds(workout, workouts)

  const exercises = [...getSetsByExercise(workout)].map(([exerciseId, entry]): ExerciseSummary => {
    const history = earlierSets
      .flatMap((item) => {
        const sets = item.exercises.get(exerciseId)?.sets
        return sets ? [{ date: item.date, sets }] : []
      })
      .slice(0, HISTORY_SESSION_LIMIT)
    const last = history[0]
    return {
      exerciseId,
      name: entry.name,
      sets: entry.sets,
      oneRepMaxKg: round(getOneRepMax(entry.sets)),
      isRecord: recordIds.has(exerciseId),
      targetSets: entry.targetSets,
      targetReps: entry.targetReps,
      history,
      previous: last ? { ...last, ...compareSets(entry.sets, last.sets) } : undefined,
      nextWeightKg: getNextWeightKg(entry, catalogById.get(exerciseId)?.equipment),
    }
  })

  const previous = earlier.find((item) => isSamePlan(item, workout))

  const weekStart = getWeekStartMs(workout.start_time)
  const muscleSets = new Map<MuscleGroup, number>()
  for (const item of [workout, ...earlier.filter((item) => getWeekStartMs(item.start_time) === weekStart)]) {
    for (const entry of item.exercises) {
      const muscle = catalogById.get(entry.exercise_id)?.category
      if (!muscle || entry.sets.length === 0) continue
      muscleSets.set(muscle, (muscleSets.get(muscle) ?? 0) + entry.sets.length)
    }
  }

  return {
    exercises,
    cardio: workout.exercises
      .filter((entry) => entry.cardio)
      .map((entry) => ({ name: entry.exercise_name, durationMinutes: entry.cardio!.duration_minutes })),
    previousSession: previous && {
      date: previous.start_time,
      volumeDiffKg: Math.round(getVolume(workout) - getVolume(previous)),
      setsDiff: getSetCount(workout) - getSetCount(previous),
      durationDiffMinutes: getWorkoutDurationMinutes(workout) - getWorkoutDurationMinutes(previous),
    },
    weeklyMuscleSets: [...muscleSets]
      .map(([muscle, sets]) => ({ muscle, sets }))
      .sort((left, right) => right.sets - left.sets),
  }
}
