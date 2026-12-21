import { describe, expect, it } from 'vitest';
import { HIGH_SCORE_STORAGE_KEY } from './constants';
import { loadBestScore, saveBestScore } from './storage';
import type { StorageLike } from './types';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key, value) {
      map.set(key, value);
    },
  };
}

describe('high score storage validation', () => {
  it('returns empty status when key is absent', () => {
    const res = loadBestScore(createMemoryStorage());
    expect(res.status).toBe('empty');
    expect(res.value).toBe(0);
    expect(res.error).toBeNull();
  });

  it('loads valid non-negative integer scores', () => {
    const res = loadBestScore(createMemoryStorage({ [HIGH_SCORE_STORAGE_KEY]: '4200' }));
    expect(res.status).toBe('ok');
    expect(res.value).toBe(4200);
    expect(res.error).toBeNull();
  });

  it('flags corrupted or negative values explicitly', () => {
    const bad = loadBestScore(createMemoryStorage({ [HIGH_SCORE_STORAGE_KEY]: 'abc' }));
    expect(bad.status).toBe('invalid');
    expect(bad.value).toBe(0);
    expect(bad.error).toContain('not a valid');

    const neg = loadBestScore(createMemoryStorage({ [HIGH_SCORE_STORAGE_KEY]: '-50' }));
    expect(neg.status).toBe('invalid');
  });

  it('reports unavailable storage explicitly', () => {
    const res = loadBestScore(null);
    expect(res.status).toBe('unavailable');
    expect(res.error).not.toBeNull();
  });

  it('saves valid scores and rejects invalid inputs', () => {
    const storage = createMemoryStorage();
    expect(saveBestScore(1337.9, storage)).toEqual({ ok: true, error: null });
    expect(storage.getItem(HIGH_SCORE_STORAGE_KEY)).toBe('1337');

    const invalid = saveBestScore(-10, storage);
    expect(invalid.ok).toBe(false);
    expect(invalid.error).not.toBeNull();
  });

  it('propagates storage write exceptions explicitly', () => {
    const failing: StorageLike = {
      getItem() {
        throw new Error('blocked');
      },
      setItem() {
        throw new Error('quota exceeded');
      },
    };
    const read = loadBestScore(failing);
    expect(read.status).toBe('unavailable');
    expect(read.error).toContain('blocked');

    const write = saveBestScore(500, failing);
    expect(write.ok).toBe(false);
    expect(write.error).toContain('quota exceeded');
  });
});
