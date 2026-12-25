import 'fake-indexeddb/auto'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { openDatabase } from './database'
import { restoreFromGoogleDrive } from './drive-restore'
import {
  GOOGLE_DRIVE_FILE_NAMES,
  GOOGLE_DRIVE_TOKEN_STORAGE_KEY,
  enqueueDriveSync,
  readDriveSyncQueue,
  syncDriveReplica,
} from './google-drive'
import { getProfile, getWorkouts, importWorkouts, saveWorkout } from './repositories'

let databaseName = 0
const createTestDatabase = () => openDatabase(`drive-restore-test-${databaseName++}`)

const profile = {
  version: '1.0' as const,
  updated_at: '2026-10-15T12:00:00.000Z',
  profile: {
    gender: 'female' as const,
    age: 28,
    height_cm: 170,
    weight_history: [],
    experience_level: 'beginner' as const,
    primary_goal: 'strength' as const,
    injuries_notes: '',
  },
  exercise_preferences: { excluded_exercise_ids: [], favorite_exercise_ids: [], custom_exercises: [] },
  settings: {
    rest_timer_defaults: { heavy_compound: 180, moderate_compound: 120, isolation: 60, isometric: 45 },
    rest_timer_signal: 'vibrate' as const,
  },
}

function workout(id: string, updatedAt = '2026-10-14T19:30:00.000Z', planName = 'Push') {
  return {
    id,
    plan_name: planName,
    start_time: '2026-10-14T18:30:00.000Z',
    end_time: '2026-10-14T19:30:00.000Z',
    updated_at: updatedAt,
    status: 'completed' as const,
    exercises: [],
  }
}

function createMemoryStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => void store.set(key, value),
    removeItem: (key) => void store.delete(key),
    clear: () => store.clear(),
    key: (index) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size
    },
  }
}

type Replicas = { profile?: unknown; workouts?: unknown[] }

function stubDrive(replicas: Replicas) {
  const writes: string[] = []
  let revision = 0
  const files = () =>
    (['profile', 'workouts'] as const)
      .filter((entity) => replicas[entity] !== undefined)
      .map((entity) => ({
        id: entity,
        name: GOOGLE_DRIVE_FILE_NAMES[entity],
        mimeType: 'application/json',
        modifiedTime: new Date(Date.UTC(2026, 9, 15, 12, 0, revision)).toISOString(),
      }))

  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (init?.method === 'POST' || init?.method === 'PATCH') {
      writes.push(String(init.body))
      revision += 1
      return Response.json({ id: 'written' })
    }
    const entity = url.match(/files\/(profile|workouts)\?alt=media/)?.[1] as keyof Replicas | undefined
    if (entity) {
      return Response.json({ version: '1.0', updated_at: '2026-10-15T12:00:00.000Z', data: replicas[entity] })
    }
    return Response.json({ files: files() })
  }))

  return { writes, touch: () => void (revision += 1) }
}

beforeEach(() => {
  const localStorage = createMemoryStorage()
  localStorage.setItem(
    GOOGLE_DRIVE_TOKEN_STORAGE_KEY,
    JSON.stringify({ access_token: 'test-token', expires_at: Date.now() + 3_600_000 }),
  )
  vi.stubGlobal('window', { localStorage, dispatchEvent: vi.fn() })
})

afterEach(() => vi.unstubAllGlobals())

describe('restore from Google Drive', () => {
  it('restores the profile and the history in one step on a clean device', async () => {
    const database = await createTestDatabase()
    stubDrive({ profile, workouts: [workout('a'), workout('b')] })

    await expect(restoreFromGoogleDrive(database)).resolves.toEqual({ workoutCount: 2 })
    await expect(getProfile(database)).resolves.toMatchObject({ profile: { age: 28 } })
    await expect(getWorkouts(database)).resolves.toHaveLength(2)
    expect(readDriveSyncQueue()).toHaveLength(0)
  })

  it('reports when Drive holds nothing to restore', async () => {
    stubDrive({})
    await expect(restoreFromGoogleDrive(await createTestDatabase())).rejects.toThrow('Brak danych')
  })
})

describe('importing Drive history', () => {
  it('merges by id, keeps local-only workouts and queues the merged result', async () => {
    const database = await createTestDatabase()
    await importWorkouts([workout('local'), workout('shared', '2026-10-16T00:00:00.000Z', 'Newer')], database)
    window.localStorage.removeItem('ai-trainer.drive-sync.queue')

    await importWorkouts([workout('remote'), workout('shared', '2026-10-15T00:00:00.000Z', 'Older')], database)

    const workouts = await getWorkouts(database)
    expect(workouts.map((item) => item.id)).toEqual(['local', 'remote', 'shared'])
    expect(workouts.find((item) => item.id === 'shared')?.plan_name).toBe('Newer')
    expect(readDriveSyncQueue()).toMatchObject([{ entity: 'workouts' }])
  })

  it('never deletes local workouts when the Drive history is empty', async () => {
    const database = await createTestDatabase()
    await importWorkouts([workout('local')], database)

    await importWorkouts([], database)

    await expect(getWorkouts(database)).resolves.toHaveLength(1)
  })
})

describe('protecting the Drive history', () => {
  it('does not create a Drive file for an empty history', async () => {
    const drive = stubDrive({})

    const result = await syncDriveReplica(undefined, [])

    expect(result).toMatchObject({ status: 'synced' })
    expect(result.message).toContain('nie ma historii treningów')
    expect(drive.writes).toHaveLength(0)
  })

  it('does not overwrite Drive history with an empty one despite a queued change', async () => {
    const drive = stubDrive({ workouts: [workout('remote')] })
    enqueueDriveSync('workouts', [])

    await expect(syncDriveReplica(undefined, [])).resolves.toMatchObject({
      status: 'conflict',
      entity: 'workouts',
      canRestore: true,
    })
    expect(drive.writes).toHaveLength(0)
  })

  it('does not drop unseen Drive workouts when a new device uploads its first one', async () => {
    const database = await createTestDatabase()
    const drive = stubDrive({ workouts: [workout('remote')] })
    await saveWorkout(workout('local'), database)

    const result = await syncDriveReplica(undefined, await getWorkouts(database))

    expect(result).toMatchObject({ status: 'conflict', entity: 'workouts' })
    expect(drive.writes).toHaveLength(0)
  })

  it('still uploads a deletion on a device that has seen the current Drive version', async () => {
    const replicas = { workouts: [workout('a'), workout('b')] }
    const drive = stubDrive(replicas)
    await expect(syncDriveReplica(undefined, replicas.workouts)).resolves.toMatchObject({ status: 'synced' })
    enqueueDriveSync('workouts', [])

    await expect(syncDriveReplica(undefined, [workout('a')])).resolves.toMatchObject({ status: 'synced' })
    expect(drive.writes).toHaveLength(1)
  })

  it('blocks that upload once another device has changed the Drive file', async () => {
    const replicas = { workouts: [workout('a'), workout('b')] }
    const drive = stubDrive(replicas)
    await syncDriveReplica(undefined, replicas.workouts)
    drive.touch()
    enqueueDriveSync('workouts', [])

    await expect(syncDriveReplica(undefined, [workout('a')])).resolves.toMatchObject({ status: 'conflict' })
    expect(drive.writes).toHaveLength(0)
  })
})
