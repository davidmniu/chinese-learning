import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  LayoutGrid,
  Square,
  Undo2,
} from 'lucide-react';
import type { CardProgress, CharacterCard } from '../types';
import { HighlightedWord } from './HighlightedWord';
import { SwipeableCard } from './SwipeableCard';

interface KnownFilterProps {
  cards: CharacterCard[];
  progressList: CardProgress[];
  shortcutsDisabled?: boolean;
  onMarkKnown: (card: CharacterCard) => Promise<void>;
  onRestore: (cardId: string) => Promise<void>;
}

type FilterViewMode = 'card' | 'grid';

interface TriageHistoryItem {
  cardId: string;
  action: 'skip' | 'known';
}

const RANK_BANDS = [
  { id: 'all', label: 'All (1–1500)', min: 1, max: 1500 },
  { id: '1-300', label: '1–300', min: 1, max: 300 },
  { id: '301-600', label: '301–600', min: 301, max: 600 },
  { id: '601-900', label: '601–900', min: 601, max: 900 },
  { id: '901-1200', label: '901–1200', min: 901, max: 1200 },
  { id: '1201-1500', label: '1201–1500', min: 1201, max: 1500 },
] as const;

const GRID_PAGE_SIZE = 24;

export function KnownFilter({
  cards,
  progressList,
  shortcutsDisabled = false,
  onMarkKnown,
  onRestore,
}: KnownFilterProps) {
  const [viewMode, setViewMode] = useState<FilterViewMode>('card');
  const [bandId, setBandId] = useState<string>('all');
  const [skippedIds, setSkippedIds] = useState<Set<string>>(() => new Set());
  const [history, setHistory] = useState<TriageHistoryItem[]>([]);
  const [markedCount, setMarkedCount] = useState(0);
  const [peeking, setPeeking] = useState(false);

  // Grid mode keeps a stable page of IDs so tapping tiles doesn't shift the layout
  const [gridPageIds, setGridPageIds] = useState<string[] | null>(null);

  const progressMap = useMemo(
    () => new Map(progressList.map((p) => [p.card_id, p])),
    [progressList]
  );

  const cardMap = useMemo(
    () => new Map(cards.map((c) => [c.id, c])),
    [cards]
  );

  const activeBand = useMemo(
    () => RANK_BANDS.find((b) => b.id === bandId) ?? RANK_BANDS[0],
    [bandId]
  );

  const unseenInBand = useMemo(() => {
    return cards.filter((c) => {
      if (c.frequency_rank < activeBand.min || c.frequency_rank > activeBand.max) {
        return false;
      }
      const p = progressMap.get(c.id);
      return !p || p.status === 'new';
    });
  }, [cards, activeBand, progressMap]);

  const cardQueue = useMemo(
    () => unseenInBand.filter((c) => !skippedIds.has(c.id)),
    [unseenInBand, skippedIds]
  );

  const currentCard = cardQueue[0] ?? null;

  // Reset peek and grid snapshot when band changes
  const handleSelectBand = (nextBandId: string) => {
    setBandId(nextBandId);
    setPeeking(false);
    setGridPageIds(null);
  };

  const handleLearnLater = useCallback(() => {
    if (!currentCard) return;
    setSkippedIds((prev) => new Set(prev).add(currentCard.id));
    setHistory((prev) => [...prev, { cardId: currentCard.id, action: 'skip' }]);
    setPeeking(false);
  }, [currentCard]);

  const handleKnowIt = useCallback(async () => {
    if (!currentCard) return;
    const card = currentCard;
    setHistory((prev) => [...prev, { cardId: card.id, action: 'known' }]);
    setMarkedCount((n) => n + 1);
    setPeeking(false);
    await onMarkKnown(card);
  }, [currentCard, onMarkKnown]);

  const handleStepBack = useCallback(async () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((prev) => prev.slice(0, -1));
    setPeeking(false);

    if (last.action === 'skip') {
      setSkippedIds((prev) => {
        const next = new Set(prev);
        next.delete(last.cardId);
        return next;
      });
    } else {
      setMarkedCount((n) => Math.max(0, n - 1));
      await onRestore(last.cardId);
    }
  }, [history, onRestore]);

  // Keyboard shortcuts for Card mode
  useEffect(() => {
    if (viewMode !== 'card' || shortcutsDisabled || !currentCard) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        setPeeking((p) => !p);
      } else if (event.key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        handleLearnLater();
      } else if (event.key === '2' || event.key === 'ArrowRight') {
        event.preventDefault();
        void handleKnowIt();
      } else if (event.key === 'z' || event.key === 'Z') {
        event.preventDefault();
        void handleStepBack();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    viewMode,
    shortcutsDisabled,
    currentCard,
    handleLearnLater,
    handleKnowIt,
    handleStepBack,
  ]);

  // Grid mode page cards
  const visibleGridCards = useMemo(() => {
    if (viewMode !== 'grid') return [];
    if (gridPageIds) {
      return gridPageIds
        .map((id) => cardMap.get(id))
        .filter((c): c is CharacterCard => Boolean(c));
    }
    return cardQueue.slice(0, GRID_PAGE_SIZE);
  }, [viewMode, gridPageIds, cardMap, cardQueue]);

  const handleToggleGridMode = (nextMode: FilterViewMode) => {
    setViewMode(nextMode);
    setPeeking(false);
    if (nextMode === 'grid') {
      setGridPageIds(cardQueue.slice(0, GRID_PAGE_SIZE).map((c) => c.id));
    } else {
      setGridPageIds(null);
    }
  };

  const handleNextGridBatch = () => {
    const shownSet = new Set(visibleGridCards.map((c) => c.id));
    setSkippedIds((prev) => {
      const next = new Set(prev);
      for (const card of visibleGridCards) {
        const p = progressMap.get(card.id);
        if (!p || p.status === 'new') {
          next.add(card.id);
        }
      }
      return next;
    });
    const nextBatch = unseenInBand
      .filter((c) => !skippedIds.has(c.id) && !shownSet.has(c.id))
      .slice(0, GRID_PAGE_SIZE)
      .map((c) => c.id);
    setGridPageIds(nextBatch);
  };

  const handleToggleGridTile = async (card: CharacterCard) => {
    const isKnown = progressMap.get(card.id)?.status === 'known';
    if (isKnown) {
      setMarkedCount((n) => Math.max(0, n - 1));
      await onRestore(card.id);
    } else {
      setMarkedCount((n) => n + 1);
      await onMarkKnown(card);
    }
  };

  return (
    <div className="space-y-4">
      {/* Filter Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-stone-50 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="rank-band" className="font-medium text-stone-500">
            Range
          </label>
          <select
            id="rank-band"
            value={bandId}
            onChange={(e) => handleSelectBand(e.target.value)}
            className="rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-800 focus:border-stone-400 focus:outline-none"
          >
            {RANK_BANDS.map((band) => (
              <option key={band.id} value={band.id}>
                {band.label}
              </option>
            ))}
          </select>
          <span className="text-stone-500">
            <strong className="text-stone-800">{cardQueue.length}</strong> unseen
            {markedCount > 0 && (
              <>
                {' '}· <strong className="text-emerald-700">{markedCount}</strong> known this pass
              </>
            )}
          </span>
        </div>

        <div className="inline-flex rounded-lg bg-stone-200/70 p-0.5">
          <button
            type="button"
            onClick={() => handleToggleGridMode('card')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'card'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Square className="h-3 w-3" />
            <span>Card</span>
          </button>
          <button
            type="button"
            onClick={() => handleToggleGridMode('grid')}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'grid'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <LayoutGrid className="h-3 w-3" />
            <span>Grid</span>
          </button>
        </div>
      </div>

      {/* Card Mode */}
      {viewMode === 'card' && (
        <>
          {!currentCard ? (
            <div className="rounded-2xl border border-dashed border-stone-200 py-12 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
              <p className="mt-3 text-sm font-semibold text-stone-900">
                Done filtering this range
              </p>
              <p className="mt-1 text-xs text-stone-500">
                {unseenInBand.length} unseen characters remain in {activeBand.label} for Study.
              </p>
              {skippedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSkippedIds(new Set());
                    setHistory([]);
                  }}
                  className="mt-4 rounded-xl border border-stone-200 px-3.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
                >
                  Pass through unseen again
                </button>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-md space-y-3 overflow-x-hidden px-0.5 py-0.5">
              <SwipeableCard
                key={currentCard.id}
                enabled
                leftLabel="Learn Later"
                rightLabel="Know It"
                leftTone="stone"
                onSwipeLeft={handleLearnLater}
                onSwipeRight={() => void handleKnowIt()}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs sm:p-6"
              >
                <div className="flex items-center justify-between text-xs text-stone-500">
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 font-medium text-stone-700">
                    Rank #{currentCard.frequency_rank}
                  </span>

                  <button
                    type="button"
                    onClick={() => void handleStepBack()}
                    disabled={history.length === 0}
                    className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-100 disabled:opacity-35"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>Back</span>
                  </button>
                </div>

                {/* Clickable Compound to Peek */}
                <button
                  type="button"
                  onClick={() => setPeeking((p) => !p)}
                  className="mt-4 flex min-h-[124px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-stone-200/80 bg-stone-50/40 px-4 py-5 text-center transition hover:border-stone-300 hover:bg-stone-50"
                >
                  <div className="font-hanzi flex items-center justify-center gap-1 text-5xl font-bold tracking-tight sm:text-6xl">
                    <HighlightedWord
                      hanzi={currentCard.char}
                      targetChar={currentCard.char}
                      size="lg"
                    />
                  </div>

                  {peeking ? (
                    <div className="mt-3 space-y-1.5">
                      <p className="text-base font-semibold text-stone-900">
                        {currentCard.pinyin.join(' · ')}
                      </p>
                      <p className="text-xs text-stone-600">
                        {currentCard.char_gloss}
                      </p>
                      {currentCard.readings.length > 1 ? (
                        <div className="flex flex-wrap justify-center gap-1.5 pt-0.5 text-[11px] text-stone-500">
                          {currentCard.readings.map((rg) => (
                            <span
                              key={rg.pinyin}
                              className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 ring-1 ring-stone-200"
                            >
                              <strong className="text-amber-800">{rg.pinyin}</strong>
                              <span className="font-hanzi text-stone-800">
                                {rg.words[0]?.hanzi}
                              </span>
                              <span>({rg.words[0]?.english_gloss})</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-stone-400">
                          e.g. <span className="font-hanzi text-stone-600">{currentCard.primary_word.hanzi}</span>{' '}
                          {currentCard.primary_word.pinyin} · {currentCard.primary_word.english_gloss}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="mt-3 inline-flex items-center gap-1 text-xs text-stone-400">
                      <Eye className="h-3.5 w-3.5" />
                      Tap to peek pinyin &amp; meaning
                    </span>
                  )}
                </button>

                {/* Binary Triage Actions */}
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleLearnLater}
                    className="flex items-center justify-center gap-1.5 rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3.5 text-sm font-semibold text-stone-800 transition hover:bg-stone-100 active:scale-[0.99]"
                  >
                    <ChevronLeft className="h-4 w-4 text-stone-500" />
                    <span>Learn Later</span>
                    <kbd className="hidden rounded bg-stone-200 px-1.5 py-0.5 text-[11px] font-semibold text-stone-600 sm:inline">
                      1
                    </kbd>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleKnowIt()}
                    className="flex items-center justify-center gap-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 px-3 py-3.5 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-100 active:scale-[0.99]"
                  >
                    <span>Know It</span>
                    <ChevronRight className="h-4 w-4 text-emerald-700" />
                    <kbd className="hidden rounded bg-emerald-200/80 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 sm:inline">
                      2
                    </kbd>
                  </button>
                </div>
              </SwipeableCard>

              <p className="text-center text-xs text-stone-400 sm:hidden">
                Swipe left for Learn Later · right for Know It
              </p>

              <p className="hidden text-center text-xs text-stone-400 sm:block">
                Shortcuts: <span className="font-medium text-stone-500">Space</span> peek ·{' '}
                <span className="font-medium text-stone-500">1 / ←</span> Learn Later ·{' '}
                <span className="font-medium text-stone-500">2 / →</span> Know It ·{' '}
                <span className="font-medium text-stone-500">Z</span> Back
              </p>
            </div>
          )}
        </>
      )}

      {/* Quick Grid Mode */}
      {viewMode === 'grid' && (
        <>
          {visibleGridCards.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-200 py-12 text-center text-sm text-stone-500">
              No more unseen characters in this range.
              {skippedIds.size > 0 && (
                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      setSkippedIds(new Set());
                      setGridPageIds(
                        unseenInBand.slice(0, GRID_PAGE_SIZE).map((c) => c.id)
                      );
                    }}
                    className="rounded-xl border border-stone-200 px-3.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
                  >
                    Start batch over
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs text-stone-500">
                Tap any character you already recognize to mark it known, then advance to the next batch.
              </p>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                {visibleGridCards.map((card) => {
                  const isKnown = progressMap.get(card.id)?.status === 'known';
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => void handleToggleGridTile(card)}
                      className={`relative flex flex-col items-center justify-center rounded-xl border px-2 py-3 text-center transition active:scale-[0.98] ${
                        isKnown
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                          : 'border-stone-200 bg-white text-stone-900 hover:border-stone-300 hover:bg-stone-50'
                      }`}
                    >
                      {isKnown && (
                        <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-600 text-white">
                          <Check className="h-2.5 w-2.5" />
                        </span>
                      )}
                      <div className="font-hanzi flex items-center justify-center text-2xl font-bold">
                        <HighlightedWord
                          hanzi={card.char}
                          targetChar={card.char}
                          size="sm"
                        />
                      </div>
                      <span className="mt-1 text-[10px] text-stone-400">
                        #{card.frequency_rank}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs text-stone-400">
                  Showing {visibleGridCards.length} characters
                </span>
                <button
                  type="button"
                  onClick={handleNextGridBatch}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-4 py-2 text-xs font-medium text-white transition hover:bg-stone-800"
                >
                  <span>Next {GRID_PAGE_SIZE}</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
