import { describe, expect, it } from 'vitest'
import { parseAnalysisResponse } from './ai-recommendations'
import type { Exercise, Workout } from './schemas'

const set = { set_number: 1, weight_kg: 60, reps: 8, rir: 2 }
const workout: Workout = {
  id: 'w1',
  start_time: '2026-10-14T18:00:00.000Z',
  end_time: '2026-10-14T19:00:00.000Z',
  status: 'pending_finalization',
  plan_name: 'Góra A',
  paused_duration_ms: 0,
  exercises: [
    { exercise_id: 'bench', exercise_name: 'Wyciskanie', sets: [set], note_during_workout: '' },
    { exercise_id: 'curl', exercise_name: 'Uginanie', sets: [{ ...set, weight_kg: 14 }], note_during_workout: '' },
    { exercise_id: 'skipped', exercise_name: 'Pominięte', sets: [], note_during_workout: '' },
    {
      exercise_id: 'run',
      exercise_name: 'Bieg',
      sets: [],
      note_during_workout: '',
      cardio: { duration_minutes: 20, segments: [] },
    },
  ],
}
const catalog = [{ id: 'curl', equipment: 'dumbbell' }] as Exercise[]

const block = (recommendations: unknown) => '```json\n' + JSON.stringify({ recommendations }) + '\n```'
const parse = (text: string) => parseAnalysisResponse(text, workout, catalog)
const recommend = (...items: unknown[]) => parse(`Dobrze.\n\n${block(items)}`).recommendations

describe('parseAnalysisResponse', () => {
  it('splits the Markdown from the recommendations block', () => {
    const item = { exercise_id: 'bench', next_weight_kg: 62.5, next_reps: 8, reason: 'Zapas.' }

    expect(parse(`## Ocena\nDobrze.\n\n${block([item])}`)).toEqual({
      feedback_text: '## Ocena\nDobrze.',
      recommendations: [item],
    })
  })

  it.each([
    ['a missing block', 'Dobrze.'],
    ['broken JSON', 'Dobrze.\n\n```json\n{"recommendations": [,]}\n```'],
    ['a truncated block', 'Dobrze.\n\n```json\n{"recommendations": [{"exercise_id": "be'],
    ['truncated JSON without a fence', 'Dobrze.\n\n{"recommendations": [{"exercise_id": "be'],
    ['an unexpected shape', 'Dobrze.\n\n```json\n{"items": []}\n```'],
  ])('keeps only the text for %s', (_case, text) => {
    expect(parse(text)).toEqual({ feedback_text: 'Dobrze.' })
  })

  it('reads an unfenced JSON object', () => {
    expect(parse('Dobrze.\n{"recommendations":[{"exercise_id":"bench","next_reps":9}]}')).toEqual({
      feedback_text: 'Dobrze.',
      recommendations: [{ exercise_id: 'bench', next_reps: 9 }],
    })
  })

  it.each([
    ['an exercise outside the workout', { exercise_id: 'squat', next_reps: 8 }],
    ['an exercise without sets', { exercise_id: 'skipped', next_reps: 8 }],
    ['a cardio exercise', { exercise_id: 'run', next_reps: 8 }],
    ['a barbell jump above 2 steps', { exercise_id: 'bench', next_weight_kg: 65.5 }],
    ['a dumbbell jump above 2 steps', { exercise_id: 'curl', next_weight_kg: 19 }],
    ['an invalid value', { exercise_id: 'bench', next_reps: 0 }],
    ['an item with nothing to show', { exercise_id: 'bench' }],
  ])('rejects %s and keeps the other items', (_case, invalid) => {
    const valid = { exercise_id: 'curl', next_reps: 10 }
    const expected = invalid.exercise_id === 'curl' ? { exercise_id: 'bench', next_reps: 10 } : valid

    expect(recommend(invalid, expected)).toEqual([expected])
  })

  it('allows exactly 2 steps up and any step down', () => {
    expect(recommend({ exercise_id: 'bench', next_weight_kg: 65 }, { exercise_id: 'curl', next_weight_kg: 4 })).toEqual([
      { exercise_id: 'bench', next_weight_kg: 65 },
      { exercise_id: 'curl', next_weight_kg: 4 },
    ])
  })

  it('keeps the first of duplicated items', () => {
    expect(recommend({ exercise_id: 'bench', next_reps: 8 }, { exercise_id: 'bench', next_reps: 12 })).toEqual([
      { exercise_id: 'bench', next_reps: 8 },
    ])
  })

  it('ignores null values and unknown fields', () => {
    expect(recommend({ exercise_id: 'bench', next_weight_kg: null, next_reps: 8, name: 'x' })).toEqual([
      { exercise_id: 'bench', next_reps: 8 },
    ])
  })
})
