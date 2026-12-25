import { ArrowDown, ArrowRight, ArrowUp, Trophy } from 'lucide-react'
import { numberFormat } from '@/lib/format'
import type { Exercise, LoggedSet, MuscleGroup, Workout } from '@/lib/schemas'
import { createWorkoutSummary, type ExerciseSummary } from '@/lib/workout-summary'
import { cn } from '@/lib/utils'

const muscleLabels: Record<MuscleGroup, string> = {
  chest: 'Klatka',
  back: 'Plecy',
  shoulders: 'Barki',
  legs: 'Nogi',
  arms: 'Ramiona',
  abs: 'Brzuch',
  cardio: 'Cardio',
}

const trendMeta = {
  up: { Icon: ArrowUp, label: 'Lepiej', className: 'text-primary' },
  down: { Icon: ArrowDown, label: 'Słabiej', className: 'text-warning' },
  same: { Icon: ArrowRight, label: 'Bez zmian', className: 'text-muted-foreground' },
}

const formatDiff = (value: number, unit: string) =>
  `${value > 0 ? '+' : value < 0 ? '−' : '±'}${numberFormat.format(Math.abs(value))} ${unit}`

const formatDay = (isoDateTime: string) =>
  new Date(isoDateTime).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' })

function formatSets(sets: LoggedSet[]): string {
  const sameWeight = sets.every((set) => set.weight_kg === sets[0]?.weight_kg)
  if (!sameWeight) return sets.map((set) => `${numberFormat.format(set.weight_kg)} kg × ${set.reps}`).join(', ')
  const reps = sets.map((set) => set.reps).join(', ')
  const weight = sets[0]?.weight_kg
  return weight ? `${numberFormat.format(weight)} kg × ${reps}` : `${reps} powt.`
}

export function WorkoutSummaryPanel({
  workout,
  workouts,
  catalog,
}: {
  workout: Workout
  workouts: Workout[]
  catalog: Exercise[]
}) {
  const summary = createWorkoutSummary(workout, workouts, catalog)
  const previous = summary.previousSession

  return (
    <div className="flex flex-col gap-4">
      {previous ? (
        <p className="rounded-xl bg-secondary/50 p-3 text-sm">
          <span className="text-muted-foreground">Względem tego planu z {formatDay(previous.date)}: </span>
          objętość {formatDiff(previous.volumeDiffKg, 'kg')}, serie {formatDiff(previous.setsDiff, '').trim()}, czas{' '}
          {formatDiff(previous.durationDiffMinutes, 'min')}
        </p>
      ) : null}

      {summary.exercises.length > 0 || summary.cardio.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Ćwiczenia</h3>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {summary.exercises.map((exercise) => (
              <ExerciseRow key={exercise.exerciseId} exercise={exercise} />
            ))}
            {summary.cardio.map((entry, index) => (
              <li key={`${entry.name}-${index}`} className="flex justify-between gap-3 px-3 py-2.5 text-sm">
                <span>{entry.name}</span>
                <span className="font-mono text-xs tabular-nums text-muted-foreground">{entry.durationMinutes} min</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {summary.weeklyMuscleSets.length > 0 ? (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Serie w tym tygodniu, łącznie z tym treningiem</h3>
          <dl className="flex flex-wrap gap-2 text-sm">
            {summary.weeklyMuscleSets.map(({ muscle, sets }) => (
              <div key={muscle} className="flex gap-1.5 rounded-lg bg-secondary/50 px-2.5 py-1.5">
                <dt className="text-muted-foreground">{muscleLabels[muscle]}</dt>
                <dd className="font-semibold tabular-nums">{sets}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  )
}

function ExerciseRow({ exercise }: { exercise: ExerciseSummary }) {
  const { previous } = exercise
  const trend = previous ? trendMeta[previous.trend] : undefined
  const changes = previous
    ? [
        previous.oneRepMaxDiffKg ? `e1RM ${formatDiff(previous.oneRepMaxDiffKg, 'kg')}` : undefined,
        previous.topWeightDiffKg ? `ciężar ${formatDiff(previous.topWeightDiffKg, 'kg')}` : undefined,
        previous.repsDiff ? formatDiff(previous.repsDiff, 'powt.') : undefined,
      ].filter(Boolean)
    : []

  return (
    <li className="flex flex-col gap-1 px-3 py-2.5 text-sm">
      <div className="flex items-start justify-between gap-3">
        <span className="font-medium">{exercise.name}</span>
        {exercise.isRecord ? (
          <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
            <Trophy className="size-3.5" aria-hidden="true" />
            Rekord
          </span>
        ) : null}
      </div>
      <p className="font-mono text-xs tabular-nums">
        {formatSets(exercise.sets)}
        {exercise.oneRepMaxKg ? (
          <span className="text-muted-foreground"> · e1RM {numberFormat.format(exercise.oneRepMaxKg)} kg</span>
        ) : null}
      </p>
      {previous && trend ? (
        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <trend.Icon className={cn('mt-0.5 size-3.5 shrink-0', trend.className)} aria-hidden="true" />
          <span>
            <span className={cn('font-semibold', trend.className)}>{trend.label}</span>
            {changes.length > 0 ? ` (${changes.join(', ')})` : ''} · {formatDay(previous.date)}:{' '}
            {formatSets(previous.sets)}
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Pierwszy raz w historii.</p>
      )}
      {exercise.nextWeightKg ? (
        <p className="text-xs font-semibold text-primary">
          Góra zakresu z zapasem: następnym razem spróbuj {numberFormat.format(exercise.nextWeightKg)} kg.
        </p>
      ) : null}
    </li>
  )
}
