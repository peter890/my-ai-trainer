import type { Workout } from './schemas'

/** Czas treningu bez pauz. Dla niezakończonego treningu liczony do `now`. */
export function getWorkoutDurationMs(
  workout: Pick<Workout, 'start_time' | 'end_time' | 'paused_duration_ms'>,
  now = Date.now(),
): number {
  const end = workout.end_time ? Date.parse(workout.end_time) : now
  return Math.max(0, end - Date.parse(workout.start_time) - (workout.paused_duration_ms ?? 0))
}

export function getWorkoutDurationMinutes(
  workout: Parameters<typeof getWorkoutDurationMs>[0],
  now = Date.now(),
): number {
  return Math.max(1, Math.round(getWorkoutDurationMs(workout, now) / 60000))
}
