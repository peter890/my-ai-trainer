import { numberFormat } from '@/lib/format'
import type { Workout } from '@/lib/schemas'

export function AiRecommendationsList({ workout }: { workout: Workout }) {
  const names = new Map(workout.exercises.map((exercise) => [exercise.exercise_id, exercise.exercise_name]))
  const recommendations = (workout.ai_analysis?.recommendations ?? []).filter((item) => names.has(item.exercise_id))
  if (recommendations.length === 0) return null

  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">Zalecenia AI na następny trening</h3>
      <ul className="flex flex-col gap-2">
        {recommendations.map((item) => {
          const target = [
            item.next_weight_kg === undefined ? undefined : `${numberFormat.format(item.next_weight_kg)} kg`,
            item.next_reps === undefined ? undefined : `${item.next_reps} powt.`,
          ].filter(Boolean).join(' × ')
          return (
            <li key={item.exercise_id} className="rounded-xl bg-secondary/50 p-3 text-sm">
              <p className="font-medium">
                {names.get(item.exercise_id)}
                {target ? <span className="font-mono text-primary tabular-nums"> · {target}</span> : null}
              </p>
              {item.reason ? <p className="mt-0.5 text-xs text-muted-foreground">{item.reason}</p> : null}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
