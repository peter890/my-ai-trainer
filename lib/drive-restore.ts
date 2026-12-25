import type { IDBPDatabase } from 'idb'
import type { TrainerDatabase } from './database'
import { readProfileReplicaFromDrive, readWorkoutsReplicaFromDrive } from './google-drive'
import { importProfile, importWorkouts } from './repositories'

export async function restoreFromGoogleDrive(
  database?: IDBPDatabase<TrainerDatabase>,
): Promise<{ workoutCount: number }> {
  // Both replicas are read before the first write, so a failed download changes nothing.
  const [profile, workouts] = await Promise.all([readProfileReplicaFromDrive(), readWorkoutsReplicaFromDrive()])
  if (!profile && !workouts?.length) {
    throw new Error('Brak danych do przywrócenia w Google Drive.')
  }

  if (profile) await importProfile(profile, database)
  if (workouts) await importWorkouts(workouts, database)

  return { workoutCount: workouts?.length ?? 0 }
}
