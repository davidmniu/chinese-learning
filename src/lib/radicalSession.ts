import { RADICAL_DECK } from '../data/radicals';

export type RadicalDeckMode = 'top60' | 'all';

export interface RadicalDeckSession {
  queue: string[];
  gotItCount: number;
  passCount: number;
}

export interface PersistedRadicalState {
  deckMode: RadicalDeckMode;
  sessions: Record<RadicalDeckMode, RadicalDeckSession>;
}

export const RADICAL_STORAGE_KEY = 'heritage-mandarin-radical-deck-v1';

function shuffleStrings(items: string[]): string[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function getRadicalsForMode(mode: RadicalDeckMode): string[] {
  const limit = mode === 'top60' ? Math.min(60, RADICAL_DECK.length) : RADICAL_DECK.length;
  return RADICAL_DECK.slice(0, limit).map((r) => r.radical);
}

export function createFreshRadicalSession(
  mode: RadicalDeckMode,
  shuffle: boolean
): RadicalDeckSession {
  const base = getRadicalsForMode(mode);
  return {
    queue: shuffle ? shuffleStrings(base) : base,
    gotItCount: 0,
    passCount: 0,
  };
}

function sanitizeSession(raw: unknown, mode: RadicalDeckMode): RadicalDeckSession {
  const validList = getRadicalsForMode(mode);
  const validSet = new Set(validList);

  if (!raw || typeof raw !== 'object') {
    return createFreshRadicalSession(mode, false);
  }

  const candidate = raw as Partial<RadicalDeckSession>;
  if (!Array.isArray(candidate.queue)) {
    return createFreshRadicalSession(mode, false);
  }

  const seen = new Set<string>();
  const cleanQueue: string[] = [];
  for (const item of candidate.queue) {
    if (typeof item === 'string' && validSet.has(item) && !seen.has(item)) {
      seen.add(item);
      cleanQueue.push(item);
    }
  }

  const gotItCount =
    typeof candidate.gotItCount === 'number' && Number.isFinite(candidate.gotItCount) && candidate.gotItCount >= 0
      ? Math.min(Math.floor(candidate.gotItCount), validList.length)
      : 0;
  const passCount =
    typeof candidate.passCount === 'number' && Number.isFinite(candidate.passCount) && candidate.passCount >= 0
      ? Math.floor(candidate.passCount)
      : gotItCount;

  // Guard against empty corrupted state claiming 0 completions
  if (cleanQueue.length === 0 && gotItCount === 0) {
    return createFreshRadicalSession(mode, false);
  }

  return {
    queue: cleanQueue,
    gotItCount,
    passCount,
  };
}

export function createDefaultRadicalState(): PersistedRadicalState {
  return {
    deckMode: 'top60',
    sessions: {
      top60: createFreshRadicalSession('top60', false),
      all: createFreshRadicalSession('all', false),
    },
  };
}

export function loadPersistedRadicalState(
  storage: Pick<Storage, 'getItem'> | undefined = typeof window !== 'undefined' ? window.localStorage : undefined
): PersistedRadicalState {
  if (!storage) {
    return createDefaultRadicalState();
  }

  try {
    const raw = storage.getItem(RADICAL_STORAGE_KEY);
    if (!raw) {
      return createDefaultRadicalState();
    }
    const parsed = JSON.parse(raw) as Partial<PersistedRadicalState>;
    const deckMode: RadicalDeckMode = parsed.deckMode === 'all' ? 'all' : 'top60';
    return {
      deckMode,
      sessions: {
        top60: sanitizeSession(parsed.sessions?.top60, 'top60'),
        all: sanitizeSession(parsed.sessions?.all, 'all'),
      },
    };
  } catch {
    return createDefaultRadicalState();
  }
}

export function savePersistedRadicalState(
  state: PersistedRadicalState,
  storage: Pick<Storage, 'setItem'> | undefined = typeof window !== 'undefined' ? window.localStorage : undefined
): void {
  if (!storage) return;
  try {
    storage.setItem(RADICAL_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private-browsing write errors
  }
}
