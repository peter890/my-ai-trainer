import { z } from 'zod'
import PLAN_TASK_PROMPT from '../prompts/plan-generator.md'
import TRAINER_PROMPT from '../prompts/trainer.md'
import ANALYSIS_TASK_PROMPT from '../prompts/workout-analysis.md'
import { getAiProviderAdapter } from './ai-provider-registry'
import { parseAnalysisResponse } from './ai-recommendations'
import {
  AiProviderRequestError,
  AiProviderSchema,
  type AiFetcher,
  type AiProvider,
} from './ai-provider'
import { getAiApiKey, parseAiApiKey } from './local-secrets'
import { AI_FEEDBACK_MAX_LENGTH, AiAnalysisSchema, GeneratedWorkoutPlanSchema } from './schemas'
import type { Exercise, LoggedSet, ProfileDocument, Workout } from './schemas'
import { getCardioSummary } from './cardio'
import { getWorkoutDurationMinutes } from './workout-duration'
import { createWorkoutSummary, getWeightStepKg } from './workout-summary'
import type { Exercise as ExerciseView } from './trainer-data'

const GeminiAnalysisSchema = AiAnalysisSchema.pick({ feedback_text: true, recommendations: true })

const PlanGenerationGoalSchema = z.enum(['hypertrophy', 'strength', 'weight_loss', 'endurance'])
const PlanGenerationLevelSchema = z.enum(['beginner', 'intermediate', 'advanced'])

const ANALYSIS_SYSTEM_PROMPT = `${TRAINER_PROMPT}\n${ANALYSIS_TASK_PROMPT}`
const PLAN_SYSTEM_PROMPT = `${TRAINER_PROMPT}\n${PLAN_TASK_PROMPT}`

function getProviderLabel(provider: AiProvider): string {
  return provider === 'openrouter' ? 'OpenRouter' : 'Gemini'
}

function getHttpErrorMessage(provider: AiProvider, status: number): string {
  const providerLabel = getProviderLabel(provider)
  if (status === 0) {
    return `Nie można połączyć się z ${providerLabel}. Sprawdź połączenie internetowe i spróbuj ponownie.`
  }
  if (status === 401 || status === 403) {
    return 'Dostawca AI odrzucił klucz API. Sprawdź klucz w profilu i spróbuj ponownie.'
  }
  if (status === 429) {
    return `Przekroczono limit żądań ${providerLabel}. Spróbuj ponownie za chwilę.`
  }
  if (status === 503) {
    return `Model ${providerLabel} jest chwilowo przeciążony. Spróbuj ponownie za chwilę.`
  }
  return `${providerLabel} nie odpowiedział poprawnie (HTTP ${status}).`
}

function toPromptSet(set: LoggedSet) {
  return { set_number: set.set_number, weight_kg: set.weight_kg, reps: set.reps, rir: set.rir ?? null }
}

function getValidApiKey(provider: AiProvider, apiKey?: string): string {
  const value = apiKey ?? getAiApiKey(provider)
  return parseAiApiKey(provider, value)
}

async function requestText(
  provider: AiProvider,
  apiKey: string,
  request: Parameters<ReturnType<typeof getAiProviderAdapter>['requestText']>[0],
  fetcher: AiFetcher,
): Promise<string> {
  try {
    return await getAiProviderAdapter(provider).requestText(request, apiKey, fetcher)
  } catch (cause) {
    if (cause instanceof AiProviderRequestError) {
      throw new Error(getHttpErrorMessage(cause.provider, cause.status))
    }
    if (cause instanceof z.ZodError) {
      throw new Error(`${getProviderLabel(provider)} zwrócił niepoprawną odpowiedź.`)
    }
    throw cause
  }
}

export async function testAiConnection(
  provider: AiProvider,
  apiKey: unknown,
  fetcher: AiFetcher = fetch,
): Promise<void> {
  const validProvider = AiProviderSchema.parse(provider)
  const validApiKey = getValidApiKey(validProvider, typeof apiKey === 'string' ? apiKey : undefined)
  const text = await requestText(
    validProvider,
    validApiKey,
    {
      prompt: 'Odpowiedz jednym słowem: OK.',
      maxOutputTokens: 128,
      temperature: 0,
      reasoningEffort: 'minimal',
      reasoningMaxTokens: 32,
    },
    fetcher,
  )

  if (!text) {
    throw new Error('Dostawca AI nie zwrócił tekstowej odpowiedzi testowej.')
  }
}

export async function generateWorkoutAnalysis(
  workout: Workout,
  profile: ProfileDocument | undefined,
  workouts: Workout[],
  catalog: Exercise[],
  provider: AiProvider,
  apiKey?: string,
  fetcher: AiFetcher = fetch,
): Promise<z.infer<typeof GeminiAnalysisSchema>> {
  const validProvider = AiProviderSchema.parse(provider)
  const validApiKey = getValidApiKey(validProvider, apiKey)
  const recentWorkouts = workouts
    .filter((item) => item.id !== workout.id && item.status === 'completed')
    .sort((left, right) => Date.parse(right.start_time) - Date.parse(left.start_time))
    .slice(0, 3)
  const summary = createWorkoutSummary(workout, workouts, catalog)
  const progressById = new Map(summary.exercises.map((exercise) => [exercise.exerciseId, exercise]))
  const catalogById = new Map(catalog.map((exercise) => [exercise.id, exercise]))
  const bodyWeightKg = profile?.profile.weight_history.at(-1)?.weight_kg
  const recentWorkoutSummaries = recentWorkouts.map((item) => ({
    date: item.start_time.slice(0, 10),
    plan_name: item.plan_name,
    set_count: item.exercises.reduce((count, exercise) => count + exercise.sets.length, 0),
    volume_kg: item.exercises.reduce(
      (sum, exercise) =>
        sum + exercise.sets.reduce((total, set) => total + Number((set.weight_kg * set.reps).toFixed(2)), 0),
      0,
    ),
  }))
  const context = {
    user: {
      gender: profile?.profile.gender,
      age: profile?.profile.age,
      height_cm: profile?.profile.height_cm,
      current_weight_kg: profile?.profile.weight_history.at(-1)?.weight_kg,
      primary_goal: profile?.profile.primary_goal,
      experience_level: profile?.profile.experience_level,
      excluded_exercise_ids: profile?.exercise_preferences.excluded_exercise_ids ?? [],
      injuries_notes: profile?.profile.injuries_notes || undefined,
    },
    recent_workouts: recentWorkoutSummaries,
    current_workout: {
      plan_name: workout.plan_name,
      duration_minutes: getWorkoutDurationMinutes(workout),
      readiness_energy_score: workout.readiness_energy_score ?? 3,
      exercises: workout.exercises.map((exercise) => {
        const progress = progressById.get(exercise.exercise_id)
        const equipment = catalogById.get(exercise.exercise_id)?.equipment
        return {
          exercise_id: exercise.exercise_id,
          exercise_name: exercise.exercise_name,
          equipment,
          weight_step_kg: exercise.cardio ? undefined : getWeightStepKg(equipment),
          note_during_workout: exercise.note_during_workout || undefined,
          sets: exercise.sets.map(toPromptSet),
          cardio: exercise.cardio
            ? { duration_minutes: exercise.cardio.duration_minutes, ...getCardioSummary(exercise.cardio, bodyWeightKg) }
            : undefined,
          ...(progress
            ? {
                target_sets: progress.targetSets,
                target_reps: progress.targetReps,
                is_record: progress.isRecord,
                progression_hint_next_weight_kg: progress.nextWeightKg,
                previous_sessions: progress.history.map((session) => ({
                  date: session.date.slice(0, 10),
                  sets: session.sets.map(toPromptSet),
                })),
              }
            : {}),
        }
      }),
      post_workout_user_notes: workout.post_workout_user_notes ?? '',
    },
    weekly_muscle_sets: summary.weeklyMuscleSets,
  }
  const prompt = `KONTEKST JSON\n${JSON.stringify(context, null, 2)}`

  const text = await requestText(
    validProvider,
    validApiKey,
    { prompt, systemPrompt: ANALYSIS_SYSTEM_PROMPT, maxOutputTokens: 2048, temperature: 0.4, reasoningEffort: 'minimal', reasoningMaxTokens: 128 },
    fetcher,
  )
  const analysis = parseAnalysisResponse(text, workout, catalog)
  if (!analysis.feedback_text) throw new Error('AI nie zwróciło treści analizy treningu.')

  return GeminiAnalysisSchema.parse({
    ...analysis,
    feedback_text: analysis.feedback_text.slice(0, AI_FEEDBACK_MAX_LENGTH),
  })
}

export async function generateWorkoutPlan(
  input: {
    goal: z.infer<typeof PlanGenerationGoalSchema>
    level: z.infer<typeof PlanGenerationLevelSchema>
    days_per_week: number
    session_minutes: number
    exercises: ExerciseView[]
    profile?: ProfileDocument
    recentWorkouts?: Workout[]
    prefer_favorites: boolean
  },
  provider: AiProvider,
  apiKey?: string,
  fetcher: AiFetcher = fetch,
): Promise<z.infer<typeof GeneratedWorkoutPlanSchema>> {
  const validProvider = AiProviderSchema.parse(provider)
  const validApiKey = getValidApiKey(validProvider, apiKey)
  const goal = PlanGenerationGoalSchema.parse(input.goal)
  const level = PlanGenerationLevelSchema.parse(input.level)
  const daysPerWeek = z.number().int().min(2).max(6).parse(input.days_per_week)
  const sessionMinutes = z.number().int().min(30).max(120).parse(input.session_minutes)
  const exercises = z
    .array(
      z
        .object({
          id: z.string().trim().min(1).max(100),
          name: z.string().trim().min(1).max(120),
          muscle: z.enum(['Klatka', 'Plecy', 'Barki', 'Nogi', 'Ramiona', 'Brzuch', 'Cardio']),
          equipment: z.string().trim().min(1).max(40),
          restType: z.enum(['heavy_compound', 'moderate_compound', 'isolation', 'isometric', 'cardio']),
          techniqueNote: z.string().max(2000),
          favorite: z.boolean(),
          excluded: z.boolean(),
          active: z.boolean(),
          custom: z.boolean().optional(),
          archived: z.boolean().optional(),
        })
        .strict(),
    )
    .min(1)
    .parse(input.exercises)
  const recentWorkouts = (input.recentWorkouts ?? [])
    .slice()
    .sort((left, right) => Date.parse(right.start_time) - Date.parse(left.start_time))
    .slice(0, 3)
  const recentExerciseStats = new Map<
    string,
    {
      sessions: number
      total_sets: number
      total_reps: number
      max_weight_kg: number
      latest_weight_kg: number
    }
  >()
  for (const workout of recentWorkouts) {
    for (const exercise of workout.exercises) {
      const current = recentExerciseStats.get(exercise.exercise_id) ?? {
        sessions: 0,
        total_sets: 0,
        total_reps: 0,
        max_weight_kg: 0,
        latest_weight_kg: 0,
      }
      current.sessions += 1
      current.total_sets += exercise.sets.length
      current.total_reps += exercise.sets.reduce((sum, set) => sum + set.reps, 0)
      current.max_weight_kg = Math.max(current.max_weight_kg, ...exercise.sets.map((set) => set.weight_kg))
      current.latest_weight_kg = exercise.sets.at(-1)?.weight_kg ?? current.latest_weight_kg
      recentExerciseStats.set(exercise.exercise_id, current)
    }
  }
  const recentWorkoutSummary = {
    sessions: recentWorkouts.length,
    exercises: [...recentExerciseStats.entries()]
      .sort(([, left], [, right]) => right.sessions - left.sessions || right.total_sets - left.total_sets)
      .slice(0, 12)
      .map(([exercise_id, stats]) => ({
        id: exercise_id,
        sessions: stats.sessions,
        sets: stats.total_sets,
        reps: stats.total_reps,
        max_kg: stats.max_weight_kg,
        last_kg: stats.latest_weight_kg,
      })),
  }

  const prompt = `DANE UŻYTKOWNIKA I KONTEKST (JSON)
${JSON.stringify(
    {
      goal,
      level,
      days_per_week: daysPerWeek,
      session_minutes: sessionMinutes,
      prefer_favorites: input.prefer_favorites,
      profile: input.profile
        ? {
            age: input.profile.profile.age,
            height_cm: input.profile.profile.height_cm,
            current_weight_kg: input.profile.profile.weight_history.at(-1)?.weight_kg,
            injuries_notes: input.profile.profile.injuries_notes,
          }
        : null,
      recent_workouts: recentWorkoutSummary,
      available_exercises: exercises.map((exercise) => ({
        id: exercise.id,
        name: exercise.name,
        muscle: exercise.muscle,
        equipment: exercise.equipment,
        rest_type: exercise.restType,
        ...(exercise.favorite ? { favorite: true } : {}),
        ...(exercise.excluded ? { excluded: true } : {}),
      })),
    },
    null,
  )}`

  const text = await requestText(
    validProvider,
    validApiKey,
    {
      prompt,
      systemPrompt: PLAN_SYSTEM_PROMPT,
      maxOutputTokens: 2048,
      temperature: 0.3,
      responseFormat: 'json',
      reasoningEffort: 'minimal',
      reasoningMaxTokens: 256,
    },
    fetcher,
  )
  if (!text) throw new Error('AI nie zwróciło treści planu treningowego.')

  const parsed = GeneratedWorkoutPlanSchema.parse(parseJson(extractJsonBlock(text)))
  if (parsed.days.length !== daysPerWeek) {
    throw new Error('AI zwróciło plan z nieprawidłową liczbą dni treningowych.')
  }

  const allowedExerciseIds = new Set(exercises.map((exercise) => exercise.id))
  for (const day of parsed.days) {
    const dayIds = day.exercises.map((exercise) => exercise.exercise_id)
    if (new Set(dayIds).size !== dayIds.length) {
      throw new Error(`AI zwróciło zduplikowane ćwiczenie w dniu "${day.name}".`)
    }

    for (const exercise of day.exercises) {
      if (!allowedExerciseIds.has(exercise.exercise_id)) {
        throw new Error(`AI zwróciło ćwiczenie spoza katalogu: ${exercise.exercise_id}.`)
      }
    }
  }

  return parsed
}

function extractJsonBlock(text: string): string {
  const trimmed = text.trim()
  if (trimmed.startsWith('{') && trimmed.endsWith('}')) return trimmed

  const match = trimmed.match(/\{[\s\S]*}/)
  if (!match) throw new Error('AI zwróciło odpowiedź, której nie udało się odczytać jako JSON planu.')
  return match[0]
}

function parseJson<T>(text: string): T {
  try {
    return JSON.parse(text) as T
  } catch {
    throw new Error('AI zwróciło niepoprawny JSON planu treningowego.')
  }
}