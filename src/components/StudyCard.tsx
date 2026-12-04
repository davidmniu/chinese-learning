import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, EyeOff, RotateCcw, Sparkles } from 'lucide-react';
import type { CharacterCard } from '../types';
import type { QueueItem } from '../lib/queue';
import type { RatingPreview } from '../lib/scheduler';
import { getPracticePrompt } from '../lib/prompts';
import { HighlightedWord } from './HighlightedWord';
import { ShareProgressButton } from './ShareProgressButton';
import { SwipeableCard } from './SwipeableCard';

interface StudyCardProps {
  item: QueueItem | null;
  revealed: boolean;
  preview: RatingPreview | null;
  completedToday: number;
  dailyNewCap: number;
  throttleReason: 'none' | 'downshifted' | 'paused';
  shareText: string;
  shortcutsDisabled?: boolean;
  onReveal: () => void;
  onGrade: (rating: 1 | 2) => void;
  onMarkKnown: (card: CharacterCard) => void;
  onOpenDashboard: () => void;
  showDoneSyncPrompt?: boolean;
  onGoogleSignIn?: () => void;
  onOpenAuthModal?: () => void;
}

export function StudyCard({
  item,
  revealed,
  preview,
  completedToday,
  dailyNewCap,
  throttleReason,
  shareText,
  shortcutsDisabled = false,
  onReveal,
  onGrade,
  onMarkKnown,
  onOpenDashboard,
  showDoneSyncPrompt = false,
  onGoogleSignIn,
  onOpenAuthModal,
}: StudyCardProps) {
  useEffect(() => {
    if (!item || shortcutsDisabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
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
          onReveal();
        }
        return;
      }

      if (event.key === 'x' || event.key === 'X' || event.key === 'Backspace') {
        event.preventDefault();
        onMarkKnown(item.card);
        return;
      }

      if (!revealed) return;

      if (event.key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        onGrade(1);
      } else if (event.key === '2' || event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        onGrade(2);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [item, revealed, shortcutsDisabled, onReveal, onGrade, onMarkKnown]);

  if (!item) {
    return (
      <div className="mx-auto max-w-xl rounded-3xl border border-stone-200 bg-white p-10 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h2 className="text-2xl font-semibold tracking-tight text-stone-900">
          All caught up for now
        </h2>
        <p className="mt-2 text-sm text-stone-600">
          You have completed <span className="font-semibold text-stone-900">{completedToday}</span>{' '}
          {completedToday === 1 ? 'review' : 'reviews'} today.
          {throttleReason === 'paused'
            ? ' New cards are temporarily paused while clearing your review backlog.'
            : ` Daily new card limit is set to ${dailyNewCap}/day.`}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ShareProgressButton
            shareText={shareText}
            label="Share Progress"
            variant="solid"
          />
          <button
            type="button"
            onClick={onOpenDashboard}
            className="rounded-xl bg-stone-900 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800"
          >
            View Dashboard & Forecast
          </button>
        </div>

        {showDoneSyncPrompt && (
          <div className="mt-6 rounded-2xl border border-amber-200/80 bg-amber-50/70 p-4 text-left">
            <p className="text-sm font-semibold text-stone-900">
              Back up your streak &amp; review on your phone
            </p>
            <p className="mt-1 text-xs leading-relaxed text-stone-600">
              Your cards are only saved on this browser right now. Sign in once to sync across devices—everything you studied merges automatically.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {onGoogleSignIn && (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-medium text-stone-900 shadow-xs transition hover:bg-stone-50"
                >
                  <span>Continue with Google</span>
                </button>
              )}
              {onOpenAuthModal && (
                <button
                  type="button"
                  onClick={onOpenAuthModal}
                  className="rounded-xl px-2.5 py-2 text-xs font-medium text-stone-600 transition hover:text-stone-900"
                >
                  Other sign-in options
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  const { card, isNew } = item;
  const reps = item.progress?.reps ?? 0;
  const prompt = getPracticePrompt(card, reps);

  return (
    <div className="mx-auto max-w-xl overflow-x-hidden px-0.5 py-0.5">
      <SwipeableCard
        key={`${card.id}-${reps}`}
        enabled={revealed}
        leftLabel="Again"
        rightLabel="Good"
        leftTone="rose"
        onSwipeLeft={() => onGrade(1)}
        onSwipeRight={() => onGrade(2)}
        className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-8"
      >
        {/* Card Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={
                isNew
                  ? 'inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800'
                  : 'inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-medium text-sky-800'
              }
            >
              {isNew ? (
                <>
                  <Sparkles className="h-3 w-3" /> New · #{card.frequency_rank}
                </>
              ) : (
                <>
                  <RotateCcw className="h-3 w-3" /> Review · #{card.frequency_rank}
                </>
              )}
            </span>

            <span className="inline-flex items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600">
              {prompt.badgeLabel}
            </span>
          </div>

          <button
            type="button"
            onClick={() => onMarkKnown(card)}
            title="Mark character as permanently known (Shortcut: X or Backspace)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:border-stone-300 hover:bg-stone-50 hover:text-stone-900"
          >
            <EyeOff className="h-3.5 w-3.5" />
            <span className="sm:hidden">Mark known</span>
            <span className="hidden sm:inline">Remove from repetition set</span>
            <kbd className="hidden rounded bg-stone-100 px-1.5 py-0.5 text-[10px] font-semibold text-stone-500 sm:inline">
              X
            </kbd>
          </button>
        </div>

        {/* Main Character / Compound Canvas */}
        <div
          onClick={!revealed ? onReveal : undefined}
          className={`mt-5 flex min-h-[112px] flex-col items-center justify-center text-center sm:mt-8 sm:min-h-[152px] ${
            !revealed ? 'cursor-pointer' : ''
          }`}
        >
          <div
            className="font-hanzi flex items-center justify-center gap-1 text-5xl font-bold tracking-tight sm:text-7xl"
            aria-label={prompt.hanzi}
          >
            <HighlightedWord
              hanzi={prompt.hanzi}
              targetChar={card.char}
              size="lg"
            />
          </div>

          {!revealed ? (
            <p className="mt-4 text-sm font-medium text-stone-500 sm:mt-6">
              {prompt.mode === 'solo'
                ? 'Say the character out loud'
                : 'Say the word out loud'}
            </p>
          ) : (
            <div className="mt-3 space-y-0.5 sm:mt-4 sm:space-y-1">
              <p className="text-xl font-semibold tracking-wide text-stone-900 sm:text-2xl">
                {prompt.pinyin}
              </p>
              <p className="text-sm text-stone-500">
                ({prompt.gloss})
              </p>
              {prompt.mode === 'compound' && (
                <p className="pt-1 text-xs text-stone-600">
                  <span className="font-hanzi font-semibold text-stone-800">
                    {card.char}
                  </span>{' '}
                  <span className="text-stone-500">
                    ({card.pinyin.join(' · ')}): {card.char_gloss}
                  </span>
                </p>
              )}
            </div>
          )}
        </div>

        {/* Front Action vs Back Details + Grading */}
        {!revealed ? (
          <div className="mt-6 sm:mt-8">
            <button
              type="button"
              onClick={onReveal}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-stone-900 px-6 py-3.5 text-base font-medium text-white transition hover:bg-stone-800 active:scale-[0.99] sm:py-4"
            >
              <span>{prompt.mode === 'solo' ? 'Reveal Character' : 'Reveal Word'}</span>
              <kbd className="hidden rounded-md bg-stone-700 px-2 py-0.5 text-xs font-semibold text-stone-200 sm:inline">
                Space
              </kbd>
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3.5 border-t border-stone-100 pt-4 sm:mt-6 sm:space-y-5 sm:pt-5">
            {/* Word Bank & Components */}
            <div className="space-y-2.5 rounded-2xl bg-stone-50 px-3 py-2.5 text-xs text-stone-600 sm:px-4 sm:py-3">
              {prompt.mode === 'solo' && card.readings.length > 1 ? (
                <div className="space-y-2">
                  <span className="block font-medium text-stone-500">
                    Pronunciations &amp; examples:
                  </span>
                  <div className="space-y-1.5">
                    {card.readings.map((rg) => (
                      <div key={rg.pinyin} className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex min-w-[3rem] items-center justify-center rounded-md bg-amber-100 px-2 py-0.5 font-semibold text-amber-900">
                          {rg.pinyin}
                        </span>
                        {rg.words.map((w) => (
                          <span
                            key={w.hanzi}
                            className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 ring-1 ring-stone-200"
                          >
                            <span className="font-hanzi font-medium text-stone-900">
                              {w.hanzi}
                            </span>
                            <span className="text-stone-500">{w.pinyin}</span>
                            <span className="text-stone-400">· {w.english_gloss}</span>
                          </span>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                prompt.relatedWords.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="font-medium text-stone-500">
                      {prompt.mode === 'solo' ? 'Used in words:' : 'Also in:'}
                    </span>
                    {prompt.relatedWords.slice(0, 4).map((w) => (
                      <span
                        key={w.hanzi}
                        className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 ring-1 ring-stone-200"
                      >
                        <span className="font-hanzi font-medium text-stone-900">
                          {w.hanzi}
                        </span>
                        <span className="text-stone-500">{w.pinyin}</span>
                        <span className="text-stone-400">· {w.english_gloss}</span>
                      </span>
                    ))}
                  </div>
                )
              )}
              <div className="text-stone-400">
                Radical <span className="font-hanzi font-medium text-stone-700">{card.components.radical}</span>
                {card.components.phonetic_hint !== card.char && (
                  <>
                    {' '}· Component{' '}
                    <span className="font-hanzi font-medium text-stone-700">
                      {card.components.phonetic_hint}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Lookalike / Confusables Module */}
            {card.confusables.length > 0 && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3 sm:p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Lookalike Warning</span>
                </div>
                <div className="mt-2 space-y-1.5 sm:mt-2.5 sm:space-y-2">
                  {card.confusables.map((conf) => (
                    <div
                      key={conf.char}
                      className="flex flex-col gap-0.5 rounded-xl bg-white/80 px-2.5 py-1.5 text-sm ring-1 ring-amber-200/70 sm:flex-row sm:items-center sm:justify-between sm:gap-1 sm:px-3 sm:py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-hanzi text-base font-bold text-stone-900 sm:text-lg">
                          {card.char}
                        </span>
                        <span className="text-xs text-stone-400">vs</span>
                        <span className="font-hanzi text-base font-bold text-amber-700 sm:text-lg">
                          {conf.char}
                        </span>
                        <span className="text-xs text-stone-600">
                          (<span className="font-hanzi">{conf.word}</span> {conf.pinyin})
                        </span>
                      </div>
                      <p className="text-xs text-stone-600">{conf.distinction}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Binary Rating Buttons */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => onGrade(1)}
                className="flex flex-col items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-900 transition hover:bg-rose-100 active:scale-[0.99] sm:py-3.5"
              >
                <span className="text-xs font-semibold text-rose-600">
                  {preview?.againLabel ?? '1m'}
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-base font-semibold">
                  <span>Again</span>
                  <kbd className="hidden rounded bg-rose-200/70 px-1.5 py-0.5 text-xs font-semibold text-rose-800 sm:inline">
                    1
                  </kbd>
                </span>
              </button>

              <button
                type="button"
                onClick={() => onGrade(2)}
                className="flex flex-col items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-950 transition hover:bg-emerald-100 active:scale-[0.99] sm:py-3.5"
              >
                <span className="text-xs font-semibold text-emerald-700">
                  {preview?.goodLabel ?? '10m'}
                </span>
                <span className="mt-0.5 flex items-center gap-2 text-base font-semibold">
                  <span>Good</span>
                  <kbd className="hidden rounded bg-emerald-200/70 px-1.5 py-0.5 text-xs font-semibold text-emerald-800 sm:inline">
                    2
                  </kbd>
                </span>
              </button>
            </div>
          </div>
        )}
      </SwipeableCard>

      {/* Mobile Swipe Hint */}
      <p className="mt-3 text-center text-xs text-stone-400 sm:hidden">
        {revealed
          ? 'Swipe left for Again · right for Good'
          : 'Tap card to reveal'}
      </p>

      {/* Shortcut Footer Hint (Desktop only) */}
      <p className="mt-4 hidden text-center text-xs text-stone-400 sm:block">
        Shortcuts: <span className="font-medium text-stone-500">Space</span> reveal ·{' '}
        <span className="font-medium text-stone-500">1 / ←</span> Again ·{' '}
        <span className="font-medium text-stone-500">2 / → / Enter</span> Good ·{' '}
        <span className="font-medium text-stone-500">X</span> Mark Known
      </p>
    </div>
  );
}
