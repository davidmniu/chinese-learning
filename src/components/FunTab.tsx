import { useCallback, useEffect, useMemo, useState } from 'react';
import { CheckCircle2, RotateCcw, Shuffle, Sparkles } from 'lucide-react';
import { RADICAL_DECK, type RadicalEntry } from '../data/radicals';
import {
  createFreshRadicalSession,
  loadPersistedRadicalState,
  savePersistedRadicalState,
  type PersistedRadicalState,
  type RadicalDeckMode,
} from '../lib/radicalSession';
import type { CharacterCard } from '../types';
import { HighlightedWord } from './HighlightedWord';
import { SwipeableCard } from './SwipeableCard';

interface FunTabProps {
  cards: CharacterCard[];
  shortcutsDisabled?: boolean;
}

const RADICAL_BY_GLYPH = new Map<string, RadicalEntry>(
  RADICAL_DECK.map((entry) => [entry.radical, entry])
);

export function FunTab({ cards, shortcutsDisabled = false }: FunTabProps) {
  const [radicalState, setRadicalState] = useState<PersistedRadicalState>(() =>
    loadPersistedRadicalState()
  );
  const [revealed, setRevealed] = useState(false);

  const deckMode = radicalState.deckMode;
  const activeSession = radicalState.sessions[deckMode];
  const { queue, gotItCount, passCount } = activeSession;

  const deckSize =
    deckMode === 'top60' ? Math.min(60, RADICAL_DECK.length) : RADICAL_DECK.length;

  useEffect(() => {
    savePersistedRadicalState(radicalState);
  }, [radicalState]);

  // Index corpus characters by radical for live counts & examples
  const corpusByRadical = useMemo(() => {
    const map = new Map<string, CharacterCard[]>();
    for (const card of cards) {
      const rad = card.components.radical;
      const list = map.get(rad);
      if (list) {
        list.push(card);
      } else {
        map.set(rad, [card]);
      }
    }
    return map;
  }, [cards]);

  const currentGlyph = queue[0] ?? null;
  const currentRadical: RadicalEntry | null =
    currentGlyph !== null ? (RADICAL_BY_GLYPH.get(currentGlyph) ?? null) : null;

  const matchingChars = useMemo(() => {
    if (!currentRadical) return [];
    return corpusByRadical.get(currentRadical.radical) ?? [];
  }, [corpusByRadical, currentRadical]);

  const handleReveal = useCallback(() => {
    setRevealed(true);
  }, []);

  const handleStudyAgain = useCallback(() => {
    setRadicalState((prev) => {
      const mode = prev.deckMode;
      const session = prev.sessions[mode];
      if (session.queue.length === 0) return prev;
      const [head, ...rest] = session.queue;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [mode]: {
            ...session,
            queue: [...rest, head],
            passCount: session.passCount + 1,
          },
        },
      };
    });
    setRevealed(false);
  }, []);

  const handleGotIt = useCallback(() => {
    setRadicalState((prev) => {
      const mode = prev.deckMode;
      const session = prev.sessions[mode];
      if (session.queue.length === 0) return prev;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [mode]: {
            queue: session.queue.slice(1),
            gotItCount: session.gotItCount + 1,
            passCount: session.passCount + 1,
          },
        },
      };
    });
    setRevealed(false);
  }, []);

  const handleRestart = useCallback((shuffle: boolean) => {
    setRadicalState((prev) => {
      const mode = prev.deckMode;
      return {
        ...prev,
        sessions: {
          ...prev.sessions,
          [mode]: createFreshRadicalSession(mode, shuffle),
        },
      };
    });
    setRevealed(false);
  }, []);

  const handleModeChange = useCallback((nextMode: RadicalDeckMode) => {
    setRadicalState((prev) => {
      if (prev.deckMode === nextMode) return prev;
      return {
        ...prev,
        deckMode: nextMode,
      };
    });
    setRevealed(false);
  }, []);

  useEffect(() => {
    if (!currentRadical || shortcutsDisabled) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space') {
        if (!revealed) {
          event.preventDefault();
          handleReveal();
        }
        return;
      }

      if (!revealed) return;

      if (event.key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        handleStudyAgain();
      } else if (event.key === '2' || event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        handleGotIt();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    currentRadical,
    shortcutsDisabled,
    revealed,
    handleReveal,
    handleStudyAgain,
    handleGotIt,
  ]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-stone-900">
            Radical Flashcards
          </h2>
          <p className="text-xs text-stone-500">
            Progress saves locally · does not affect your daily queue or streak
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleRestart(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
          >
            <Shuffle className="h-3.5 w-3.5" />
            <span>Shuffle</span>
          </button>
          <button
            type="button"
            onClick={() => handleRestart(false)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Session Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
        <div className="flex items-center gap-3">
          <span>
            Remaining: <strong className="text-stone-800">{queue.length}</strong>
          </span>
          <span>
            Got it: <strong className="text-emerald-700">{gotItCount}</strong>
          </span>
        </div>
        <div
          className="inline-flex rounded-lg bg-stone-100 p-0.5 text-xs font-medium"
          role="group"
          aria-label="Radical deck size"
        >
          <button
            type="button"
            onClick={() => handleModeChange('top60')}
            className={`rounded-md px-2 py-0.5 transition ${
              deckMode === 'top60'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            Top 60
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('all')}
            className={`rounded-md px-2 py-0.5 transition ${
              deckMode === 'all'
                ? 'bg-white text-stone-900 shadow-sm'
                : 'text-stone-500 hover:text-stone-800'
            }`}
          >
            All {RADICAL_DECK.length}
          </button>
        </div>
      </div>

      {!currentRadical ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-10 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-semibold text-stone-900">
            Completed all {deckSize} radicals!
          </h3>
          <p className="mt-2 text-sm text-stone-500">
            You finished the deck in {passCount} {passCount === 1 ? 'pass' : 'passes'}.
          </p>
          <div className="mt-6 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => handleRestart(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800"
            >
              <Shuffle className="h-4 w-4" />
              <span>Shuffle &amp; Play Again</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-hidden px-0.5 py-0.5">
          <SwipeableCard
            key={`${currentRadical.radical}-${passCount}`}
            enabled={revealed}
            leftLabel="Again"
            rightLabel="Got it"
            leftTone="stone"
            onSwipeLeft={handleStudyAgain}
            onSwipeRight={handleGotIt}
            className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-8"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                <Sparkles className="h-3 w-3" /> Radical
              </span>
              <span className="text-xs text-stone-400">
                {matchingChars.length > 0
                  ? `Used in ${matchingChars.length} ${matchingChars.length === 1 ? 'character' : 'characters'}`
                  : 'Building block'}
              </span>
            </div>

            <div
              onClick={!revealed ? handleReveal : undefined}
              className={`mt-5 flex min-h-[120px] flex-col items-center justify-center text-center sm:mt-8 sm:min-h-[152px] ${
                !revealed ? 'cursor-pointer' : ''
              }`}
            >
              <div className="font-hanzi flex items-center justify-center text-5xl font-bold sm:text-7xl">
                <HighlightedWord
                  hanzi={currentRadical.radical}
                  targetChar={currentRadical.radical}
                  size="lg"
                />
              </div>

              {!revealed ? (
                <p className="mt-4 text-sm font-medium text-stone-500 sm:mt-6">
                  What is this radical&apos;s name &amp; meaning?
                </p>
              ) : (
                <div className="mt-4 space-y-1.5">
                  <p className="text-xl font-semibold text-amber-700 sm:text-2xl">
                    <span className="font-hanzi">
                      {currentRadical.zhName}
                    </span>{' '}
                    <span className="text-base font-medium text-amber-600 sm:text-lg">
                      ({currentRadical.pinyin})
                    </span>
                  </p>
                  <p className="text-lg font-medium text-stone-900 sm:text-xl">
                    {currentRadical.meaning}
                  </p>
                  {currentRadical.note && (
                    <p className="pt-0.5 text-xs text-stone-500">
                      {currentRadical.note}
                    </p>
                  )}
                </div>
              )}
            </div>

            {!revealed ? (
              <div className="mt-6 sm:mt-8">
                <button
                  type="button"
                  onClick={handleReveal}
                  className="flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 px-6 py-3.5 text-base font-medium text-white transition hover:bg-stone-800 active:scale-[0.99] sm:py-4"
                >
                  <span>Reveal Radical</span>
                  <kbd className="hidden rounded-md bg-stone-700 px-2 py-0.5 text-xs font-semibold text-stone-200 sm:inline">
                    Space
                  </kbd>
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-4 border-t border-stone-100 pt-4 sm:mt-6 sm:pt-5">
                {matchingChars.length > 0 && (
                  <div className="space-y-2 rounded-2xl bg-stone-50 px-3 py-2.5 text-xs text-stone-600 sm:px-4 sm:py-3">
                    <span className="block font-medium text-stone-500">
                      Example characters in your deck:
                    </span>
                    <div className="flex flex-wrap gap-1.5 sm:gap-2">
                      {matchingChars.slice(0, 4).map((c) => (
                        <span
                          key={c.id}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-2.5 py-1 ring-1 ring-stone-200"
                        >
                          <span className="font-hanzi text-sm font-bold text-stone-900">
                            {c.char}
                          </span>
                          <span className="text-stone-500">{c.pinyin[0]}</span>
                          <span className="font-hanzi text-stone-700">
                            ({c.primary_word.hanzi})
                          </span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleStudyAgain}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-semibold text-stone-800 transition hover:bg-stone-100 active:scale-[0.99] sm:py-3.5"
                  >
                    <span>Study again</span>
                    <kbd className="hidden rounded bg-stone-200 px-1.5 py-0.5 text-xs font-semibold text-stone-600 sm:inline">
                      1
                    </kbd>
                  </button>

                  <button
                    type="button"
                    onClick={handleGotIt}
                    className="flex items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-100 active:scale-[0.99] sm:py-3.5"
                  >
                    <span>Got it</span>
                    <kbd className="hidden rounded bg-emerald-200/70 px-1.5 py-0.5 text-xs font-semibold text-emerald-800 sm:inline">
                      2
                    </kbd>
                  </button>
                </div>
              </div>
            )}
          </SwipeableCard>

          <p className="mt-3 text-center text-xs text-stone-400 sm:hidden">
            {revealed
              ? 'Swipe left to study again · right for Got it'
              : 'Tap card to reveal'}
          </p>

          <p className="mt-4 hidden text-center text-xs text-stone-400 sm:block">
            Shortcuts: <span className="font-medium text-stone-500">Space</span> reveal ·{' '}
            <span className="font-medium text-stone-500">1 / ←</span> Study again ·{' '}
            <span className="font-medium text-stone-500">2 / → / Enter</span> Got it
          </p>
        </div>
      )}
    </div>
  );
}
