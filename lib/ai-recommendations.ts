import { AiRecommendationSchema } from './schemas'
import type { AiRecommendation, Exercise, Workout } from './schemas'
import { getWeightStepKg } from './workout-summary'

const MAX_WEIGHT_STEPS_UP = 2
const MAX_RECOMMENDATIONS = 100

const fencedBlock = /```(json)?[^\n]*\n([\s\S]*?)(?:```|$)/gi
const bareJson = /\{\s*"recommendations"|\[\s*\{\s*"exercise_id"/

/** Oddziela Markdown analizy od bloku JSON z Zaleceniami AI. Blok, także uszkodzony, nie trafia do tekstu. */
export function parseAnalysisResponse(
  response: string,
  workout: Workout,
  catalog: Exercise[],
): { feedback_text: string; recommendations?: AiRecommendation[] } {
  let json = ''
  let text = response.replace(fencedBlock, (block, language: string | undefined, content: string) => {
    if (!language && !bareJson.test(content)) return block
    json = content
    return ''
  })
  const bareStart = text.search(bareJson)
  if (bareStart >= 0) {
    json = text.slice(bareStart)
    text = text.slice(0, bareStart)
  }

  const recommendations = validateRecommendations(readItems(json), workout, catalog)
  return {
    feedback_text: text.trim(),
    ...(recommendations.length > 0 ? { recommendations } : {}),
  }
}

function readItems(json: string): unknown[] {
  try {
    const parsed: unknown = JSON.parse(json.trim())
    const items = Array.isArray(parsed) ? parsed : (parsed as { recommendations?: unknown } | null)?.recommendations
    return Array.isArray(items) ? items : []
  } catch {
    return []
  }
}

function validateRecommendations(items: unknown[], workout: Workout, catalog: Exercise[]): AiRecommendation[] {
  const topWeights = new Map<string, number>()
  for (const exercise of workout.exercises) {
    if (exercise.cardio || exercise.sets.length === 0) continue
    topWeights.set(
      exercise.exercise_id,
      Math.max(topWeights.get(exercise.exercise_id) ?? 0, ...exercise.sets.map((set) => set.weight_kg)),
    )
  }

  const accepted = new Map<string, AiRecommendation>()
  for (const item of items) {
    if (!item || typeof item !== 'object') continue
    // Modele często wpisują null w pola, których nie chcą podać.
    const filled = Object.fromEntries(Object.entries(item).filter(([, value]) => value !== null))
    const { success, data } = AiRecommendationSchema.strip().safeParse(filled)
    if (!success || accepted.has(data.exercise_id)) continue
    if (data.next_weight_kg === undefined && data.next_reps === undefined && !data.reason) continue

    const topWeight = topWeights.get(data.exercise_id)
    if (topWeight === undefined) continue
    const equipment = catalog.find((exercise) => exercise.id === data.exercise_id)?.equipment
    const limit = Number((topWeight + MAX_WEIGHT_STEPS_UP * getWeightStepKg(equipment)).toFixed(2))
    if (data.next_weight_kg !== undefined && data.next_weight_kg > limit) continue

    accepted.set(data.exercise_id, data)
  }
  return [...accepted.values()].slice(0, MAX_RECOMMENDATIONS)
}
