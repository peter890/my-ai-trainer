import type { ProfileDocument } from './schemas'

export type RestTimerSignal = ProfileDocument['settings']['rest_timer_signal']

export type RestSignalResult = 'disabled' | 'unsupported' | 'sent' | 'unavailable'

export function getExpiredRestSignalEnd(
  restEndsAt: number | null,
  now: number,
  lastSignaledEnd: number | null,
): number | null {
  if (restEndsAt === null || now < restEndsAt || restEndsAt === lastSignaledEnd) return null
  return restEndsAt
}

export function sendRestCompletionSignal(
  preference: RestTimerSignal,
  vibrate: (() => boolean) | undefined,
): RestSignalResult {
  if (preference === 'none') return 'disabled'
  if (!vibrate) return 'unsupported'

  try {
    return vibrate() ? 'sent' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

const BEEP_COUNT = 3
const BEEP_DURATION_S = 0.5
const BEEP_GAP_S = 0.5
const BEEP_FREQUENCY_HZ = 880
const MAX_LATE_SOUND_MS = 2000

// Time from the first beep start to the last beep end.
export const REST_SOUND_LEAD_IN_S = BEEP_COUNT * BEEP_DURATION_S + (BEEP_COUNT - 1) * BEEP_GAP_S

/**
 * Returns how many seconds from now the sound should start so that it ends exactly
 * at restEndsAt, or null when the rest ended too long ago for the sound to be useful.
 */
export function getRestSoundStartDelayS(restEndsAt: number, now: number): number | null {
  if (now - restEndsAt > MAX_LATE_SOUND_MS) return null
  return Math.max(0, (restEndsAt - now) / 1000 - REST_SOUND_LEAD_IN_S)
}

export function createRestCompletionSound(audioContext: AudioContext, startDelayS = 0): OscillatorNode[] {
  const oscillators: OscillatorNode[] = []
  const startTime = audioContext.currentTime + startDelayS

  for (let i = 0; i < BEEP_COUNT; i++) {
    const osc = audioContext.createOscillator()
    const gain = audioContext.createGain()

    osc.type = 'sine'
    osc.frequency.value = BEEP_FREQUENCY_HZ

    const beepTime = startTime + i * (BEEP_DURATION_S + BEEP_GAP_S)

    gain.gain.setValueAtTime(0, beepTime)
    gain.gain.linearRampToValueAtTime(0.3, beepTime + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.01, beepTime + BEEP_DURATION_S)

    osc.connect(gain).connect(audioContext.destination)
    osc.start(beepTime)
    osc.stop(beepTime + BEEP_DURATION_S + 0.05)

    oscillators.push(osc)
  }

  return oscillators
}

/**
 * Schedules the rest sound on the audio clock, which keeps running while JS timers are
 * throttled (screen off). Returns a function that cancels the scheduled sound.
 */
export function scheduleRestCompletionSound(audioContext: AudioContext, startDelayS: number): () => void {
  const oscillators = createRestCompletionSound(audioContext, startDelayS)
  return () => {
    for (const osc of oscillators) {
      try {
        osc.stop()
        osc.disconnect()
      } catch {
        // Already stopped
      }
    }
  }
}

/**
 * Plays an inaudible tone so the OS keeps the audio session alive while the rest sound is pending.
 * Returns a function that stops it.
 */
export function startAudioKeepAlive(audioContext: AudioContext): () => void {
  const osc = audioContext.createOscillator()
  const gain = audioContext.createGain()
  gain.gain.value = 0.00001
  osc.connect(gain).connect(audioContext.destination)
  osc.start()
  return () => {
    try {
      osc.stop()
      osc.disconnect()
    } catch {
      // Already stopped
    }
  }
}

/**
 * Checks if Web Audio API is supported in the current environment.
 */
export function isWebAudioSupported(): boolean {
  if (typeof window === 'undefined') return false
  return 'AudioContext' in window || 'webkitAudioContext' in window
}