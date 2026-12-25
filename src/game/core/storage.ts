import { HIGH_SCORE_STORAGE_KEY, HIGH_SCORE_TIME_ATTACK_STORAGE_KEY } from './constants';
import type { GameMode, StorageLike, StorageReadResult, StorageWriteResult } from './types';

export function getBestScoreStorageKey(mode: GameMode = 'classic'): string {
  return mode === 'time_attack' ? HIGH_SCORE_TIME_ATTACK_STORAGE_KEY : HIGH_SCORE_STORAGE_KEY;
}

function resolveDefaultStorage(): StorageLike | null {
  if (typeof globalThis === 'undefined' || !('localStorage' in globalThis)) {
    return null;
  }
  const candidate = globalThis.localStorage;
  if (!candidate || typeof candidate.getItem !== 'function' || typeof candidate.setItem !== 'function') {
    return null;
  }
  return candidate;
}

export function loadBestScore(
  storage: StorageLike | null = resolveDefaultStorage(),
  mode: GameMode = 'classic',
): StorageReadResult {
  if (!storage) {
    return { value: 0, status: 'unavailable', error: 'localStorage is not available in this environment' };
  }

  let raw: string | null;
  try {
    raw = storage.getItem(getBestScoreStorageKey(mode));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { value: 0, status: 'unavailable', error: `Failed to read high score: ${message}` };
  }

  if (raw === null) {
    return { value: 0, status: 'empty', error: null };
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return {
      value: 0,
      status: 'invalid',
      error: `Stored high score is not a valid non-negative integer: "${raw}"`,
    };
  }

  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return {
      value: 0,
      status: 'invalid',
      error: `Stored high score is out of safe integer range: "${raw}"`,
    };
  }

  return { value: parsed, status: 'ok', error: null };
}

export function saveBestScore(
  score: number,
  storage: StorageLike | null = resolveDefaultStorage(),
  mode: GameMode = 'classic',
): StorageWriteResult {
  if (!Number.isFinite(score) || score < 0) {
    return { ok: false, error: `Refusing to save invalid score: ${score}` };
  }
  if (!storage) {
    return { ok: false, error: 'localStorage is not available in this environment' };
  }

  const sanitized = Math.floor(score);
  try {
    storage.setItem(getBestScoreStorageKey(mode), String(sanitized));
    return { ok: true, error: null };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: `Failed to save high score: ${message}` };
  }
}
