import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  EyeOff,
  Flame,
  List,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { RADICAL_DECK, type RadicalEntry } from '../data/radicals';
import { getStartOfLocalDay } from '../lib/db';
import { formatInterval, previewRatings } from '../lib/scheduler';
import type { CardProgress, CharacterCard, ReviewLog } from '../types';
import { HighlightedWord } from './HighlightedWord';
import { SwipeableCard } from './SwipeableCard';

interface FunTabProps {
  cards: CharacterCard[];
  radicalProgressList: CardProgress[];
  radicalLogs: ReviewLog[];
  dailyNewCap: number;
  nowMs: number;
  shortcutsDisabled?: boolean;
  onGrade: (radical: string, rating: 1 | 2) => Promise<void>;
  onMarkKnown: (radical: string) => Promise<void>;
  onRestore: (radical: string) => Promise<void>;
  onChangeDailyNewCap: (cap: number) => void;
  onReset: () => Promise<void>;
}

interface IndexedRadical extends RadicalEntry {
  rank: number;
}

const INDEXED_RADICALS: IndexedRadical[] = RADICAL_DECK.map((entry, idx) => ({
  ...entry,
  rank: idx + 1,
}));

type FunSubTab = 'study' | 'browse';
type BrowseFilter = 'all' | 'known' | 'active' | 'new';

function stripToneMarks(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

export function FunTab({
  cards,
  radicalProgressList,
  radicalLogs,
  dailyNewCap,
  nowMs,
  shortcutsDisabled = false,
  onGrade,
  onMarkKnown,
  onRestore,
  onChangeDailyNewCap,
  onReset,
}: FunTabProps) {
  const [subTab, setSubTab] = useState<FunSubTab>('study');
  const [browseFilter, setBrowseFilter] = useState<BrowseFilter>('all');
  const [browseQuery, setBrowseQuery] = useState('');
  const [bonusCap, setBonusCap] = useState(0);
  const [dueSoonUnlocked, setDueSoonUnlocked] = useState<string[]>([]);
  const [revealed, setRevealed] = useState(false);
  const [draftCap, setDraftCap] = useState<number | null>(null);
  const displayedDailyNewCap = draftCap ?? dailyNewCap;

  useEffect(() => {
    if (draftCap !== null && draftCap === dailyNewCap) {
      setDraftCap(null);
    }
  }, [dailyNewCap, draftCap]);

  const progressMap = useMemo(() => {
    const map: Record<string, CardProgress> = {};
    for (const p of radicalProgressList) {
      map[p.card_id] = p;
    }
    return map;
  }, [radicalProgressList]);

  const { completedToday, newIntroducedToday } = useMemo(() => {
    const startOfToday = getStartOfLocalDay(nowMs);
    let completed = 0;
    let introduced = 0;
    for (const log of radicalLogs) {
      if (log.review_timestamp >= startOfToday) {
        completed += 1;
        if (log.was_new) {
          introduced += 1;
        }
      }
    }
    return { completedToday: completed, newIntroducedToday: introduced };
  }, [radicalLogs, nowMs]);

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

  const {
    queue,
    dueCount,
    dueSoonCount,
    nextDueMs,
    knownCount,
    masteredCount,
    seenCount,
    effectiveNewCap,
  } = useMemo(() => {
    const dueList: Array<{ entry: IndexedRadical; progress: CardProgress }> = [];
    const dueSoonList: Array<{ entry: IndexedRadical; progress: CardProgress }> = [];
    const unlockedSet = new Set(dueSoonUnlocked);

    let known = 0;
    let mastered = 0;
    let seen = 0;
    let earliestFutureDue: number | null = null;

    for (const entry of INDEXED_RADICALS) {
      const p = progressMap[entry.radical];
      if (!p) continue;
      if (p.status === 'known') {
        known += 1;
        continue;
      }
      if (p.status !== 'new') {
        seen += 1;
        if (p.stability > 21) {
          mastered += 1;
        }
        if (p.due_timestamp <= nowMs || unlockedSet.has(entry.radical)) {
          dueList.push({ entry, progress: p });
        } else {
          if (earliestFutureDue === null || p.due_timestamp < earliestFutureDue) {
            earliestFutureDue = p.due_timestamp;
          }
          if (p.status === 'learning' || p.status === 'relearning') {
            dueSoonList.push({ entry, progress: p });
          }
        }
      }
    }

    dueList.sort((a, b) => a.progress.due_timestamp - b.progress.due_timestamp);

    const totalAllowance = displayedDailyNewCap + bonusCap;
    const remainingNew = Math.max(0, totalAllowance - newIntroducedToday);
    const unseenList = INDEXED_RADICALS.filter((entry) => {
      const p = progressMap[entry.radical];
      return !p || p.status === 'new';
    })
      .slice(0, remainingNew)
      .map((entry) => ({
        entry,
        progress: progressMap[entry.radical],
        isNew: true,
      }));

    const combined = [
      ...dueList.map((d) => ({ entry: d.entry, progress: d.progress, isNew: false })),
      ...unseenList,
    ];

    return {
      queue: combined,
      dueCount: dueList.length,
      dueSoonCount: dueSoonList.length,
      nextDueMs: earliestFutureDue,
      knownCount: known,
      masteredCount: mastered + known,
      seenCount: seen + known,
      effectiveNewCap: totalAllowance,
    };
  }, [progressMap, dueSoonUnlocked, nowMs, displayedDailyNewCap, bonusCap, newIntroducedToday]);

  const activeItem = queue[0] ?? null;
  const currentRadical = activeItem?.entry ?? null;
  const currentProgress = activeItem?.progress;

  const preview = useMemo(() => {
    if (!currentRadical) return null;
    return previewRatings(currentRadical.radical, currentProgress, new Date(nowMs));
  }, [currentRadical, currentProgress, nowMs]);

  const matchingChars = useMemo(() => {
    if (!currentRadical) return [];
    return corpusByRadical.get(currentRadical.radical) ?? [];
  }, [corpusByRadical, currentRadical]);

  const handleReveal = useCallback(() => {
    setRevealed(true);
  }, []);

  const handleGrade = useCallback(
    (rating: 1 | 2) => {
      if (!activeItem) return;
      const radical = activeItem.entry.radical;
      setDueSoonUnlocked((prev) => prev.filter((r) => r !== radical));
      setRevealed(false);
      void onGrade(radical, rating);
    },
    [activeItem, onGrade]
  );

  const markRadicalKnown = useCallback(
    async (radical: string) => {
      await onMarkKnown(radical);
      setDueSoonUnlocked((prev) => prev.filter((r) => r !== radical));
      setRevealed(false);
    },
    [onMarkKnown]
  );

  const handleMarkKnown = useCallback(() => {
    if (!activeItem) return;
    void markRadicalKnown(activeItem.entry.radical);
  }, [activeItem, markRadicalKnown]);

  const handleRestoreRadical = useCallback(
    (radical: string) => {
      void onRestore(radical);
    },
    [onRestore]
  );

  const handleUnlockDueSoon = useCallback(() => {
    const waiting = INDEXED_RADICALS.filter((entry) => {
      const p = progressMap[entry.radical];
      return p && (p.status === 'learning' || p.status === 'relearning') && p.due_timestamp > nowMs;
    }).map((entry) => entry.radical);
    setDueSoonUnlocked(waiting);
    setRevealed(false);
  }, [progressMap, nowMs]);

  const handlePracticeExtra = useCallback(() => {
    setBonusCap((n) => n + 5);
    setRevealed(false);
  }, []);

  const handleReset = useCallback(() => {
    void onReset().then(() => {
      setBonusCap(0);
      setDueSoonUnlocked([]);
      setRevealed(false);
    });
  }, [onReset]);

  useEffect(() => {
    if (!activeItem || shortcutsDisabled || subTab !== 'study') return;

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

      if (event.key === 'x' || event.key === 'X' || event.key === 'Backspace') {
        event.preventDefault();
        handleMarkKnown();
        return;
      }

      if (!revealed) return;

      if (event.key === '1' || event.key === 'ArrowLeft') {
        event.preventDefault();
        handleGrade(1);
      } else if (event.key === '2' || event.key === 'ArrowRight' || event.key === 'Enter') {
        event.preventDefault();
        handleGrade(2);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeItem,
    shortcutsDisabled,
    subTab,
    revealed,
    handleReveal,
    handleGrade,
    handleMarkKnown,
  ]);

  const unintroducedRemaining = INDEXED_RADICALS.length - seenCount;
  const activeCount = seenCount - knownCount;
  const unseenCount = INDEXED_RADICALS.length - seenCount;

  const filteredBrowseRadicals = useMemo(() => {
    const q = browseQuery.trim().toLowerCase();
    const qNorm = stripToneMarks(q);
    return INDEXED_RADICALS.filter((entry) => {
      const p = progressMap[entry.radical];
      const isKnown = p?.status === 'known';
      const isActive = Boolean(p && p.status !== 'new' && p.status !== 'known');
      const isNew = !p || p.status === 'new';

      if (browseFilter === 'known' && !isKnown) return false;
      if (browseFilter === 'active' && !isActive) return false;
      if (browseFilter === 'new' && !isNew) return false;

      if (!q) return true;
      return (
        entry.radical.includes(q) ||
        entry.zhName.includes(q) ||
        entry.pinyin.toLowerCase().includes(q) ||
        stripToneMarks(entry.pinyin).includes(qNorm) ||
        entry.meaning.toLowerCase().includes(q) ||
        `#${entry.rank}` === q
      );
    });
  }, [browseFilter, browseQuery, progressMap]);

  return (
    <div className="mx-auto max-w-xl space-y-4">
      {/* Header & Study / Browse Sub-Tab Switcher */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-stone-900">
            Radical Spaced Repetition
          </h2>
          <p className="text-xs text-stone-500">
            All {RADICAL_DECK.length} radical variants in the 1500 character corpus
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 sm:inline-flex">
          <button
            type="button"
            onClick={() => setSubTab('study')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'study'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Study</span>
          </button>

          <button
            type="button"
            onClick={() => setSubTab('browse')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'browse'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>Browse</span>
            <span className="rounded-full bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
              {RADICAL_DECK.length}
            </span>
          </button>
        </div>
      </div>

      {subTab === 'browse' ? (
        <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:rounded-3xl sm:p-5">
          {/* Search Input */}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={browseQuery}
              onChange={(e) => setBrowseQuery(e.target.value)}
              placeholder="Search radical, Chinese name, pinyin, or meaning..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pr-9 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-400 focus:bg-white focus:outline-none"
            />
            {browseQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setBrowseQuery('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: 'all', label: 'All', count: RADICAL_DECK.length },
                { id: 'known', label: 'Known', count: knownCount },
                { id: 'active', label: 'Active', count: activeCount },
                { id: 'new', label: 'New', count: unseenCount },
              ] as const
            ).map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => setBrowseFilter(pill.id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition ${
                  browseFilter === pill.id
                    ? 'bg-stone-900 text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200 hover:text-stone-900'
                }`}
              >
                <span>{pill.label}</span>
                <span
                  className={
                    browseFilter === pill.id ? 'text-stone-300' : 'text-stone-400'
                  }
                >
                  {pill.count}
                </span>
              </button>
            ))}
          </div>

          {/* Radical List */}
          {filteredBrowseRadicals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-200 py-10 text-center text-xs text-stone-500">
              {browseFilter === 'known' && knownCount === 0
                ? 'No radicals marked as known yet.'
                : 'No radicals match your search.'}
            </div>
          ) : (
            <div className="max-h-[60vh] divide-y divide-stone-100 overflow-y-auto pr-1">
              {filteredBrowseRadicals.map((entry) => {
                const p = progressMap[entry.radical];
                const isKnown = p?.status === 'known';
                const isMastered = Boolean(p && p.status !== 'known' && p.stability > 21);
                const isActive = Boolean(p && p.status !== 'new' && p.status !== 'known');

                return (
                  <div
                    key={entry.radical}
                    className="flex items-center justify-between gap-3 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-stone-50 ring-1 ring-stone-200/80">
                        <span className="font-hanzi text-xl font-bold leading-none text-stone-900">
                          {entry.radical}
                        </span>
                        <span className="mt-0.5 text-[9px] font-medium text-stone-400">
                          #{entry.rank}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-1.5">
                          <span className="font-hanzi text-sm font-semibold text-amber-700">
                            {entry.zhName}
                          </span>
                          <span className="text-xs text-amber-600">
                            ({entry.pinyin})
                          </span>
                        </div>
                        <p className="truncate text-xs text-stone-600">
                          {entry.meaning}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-block ${
                          isKnown
                            ? 'bg-stone-200 text-stone-700'
                            : isMastered
                              ? 'bg-emerald-100 text-emerald-800'
                              : isActive
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {isKnown
                          ? 'Known'
                          : isMastered
                            ? 'Mastered'
                            : isActive
                              ? 'Learning'
                              : 'New'}
                      </span>

                      {isKnown ? (
                        <button
                          type="button"
                          onClick={() => handleRestoreRadical(entry.radical)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void markRadicalKnown(entry.radical)}
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50 hover:text-stone-900"
                        >
                          <EyeOff className="h-3 w-3" />
                          <span>Known</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Compact Radical Progress Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Due: <strong className="text-stone-800">{dueCount}</strong>
              </span>
              <span>
                New:{' '}
                <strong className="text-stone-800">
                  {newIntroducedToday}/{effectiveNewCap}
                </strong>
              </span>
              {knownCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBrowseFilter('known');
                    setSubTab('browse');
                  }}
                  className="underline decoration-stone-300 underline-offset-2 transition hover:text-stone-900"
                >
                  Known: <strong className="text-stone-800">{knownCount}</strong>
                </button>
              )}
              <span>
                Mastered:{' '}
                <strong className="text-emerald-700">
                  {masteredCount}/{RADICAL_DECK.length}
                </strong>
              </span>
            </div>
          </div>

          {/* Daily New Radicals Slider */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white px-3 py-2 text-xs shadow-xs">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <label
                htmlFor="radical-daily-cap"
                className="inline-flex shrink-0 items-center gap-1 font-medium text-stone-600"
              >
                <Flame className="h-3.5 w-3.5 text-amber-500" />
                <span>New/day</span>
              </label>
              <input
                id="radical-daily-cap"
                type="range"
                min={1}
                max={20}
                step={1}
                value={displayedDailyNewCap}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setDraftCap(next);
                  onChangeDailyNewCap(next);
                }}
                className="min-w-0 flex-1 accent-stone-900"
              />
              <span className="w-10 shrink-0 text-right font-semibold text-stone-900">
                {displayedDailyNewCap}/d
              </span>
            </div>

            <button
              type="button"
              onClick={handleReset}
              title="Reset radical spaced repetition progress"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 px-2 py-1 font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Reset</span>
            </button>
          </div>

          {!activeItem || !currentRadical ? (
        <div className="rounded-3xl border border-stone-200 bg-white p-8 text-center shadow-sm sm:p-10">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 className="h-8 w-8" />
          </div>
          <h3 className="text-xl font-semibold tracking-tight text-stone-900 sm:text-2xl">
            All caught up for now
          </h3>
          <p className="mt-2 text-sm text-stone-600">
            You completed{' '}
            <span className="font-semibold text-stone-900">{completedToday}</span>{' '}
            {completedToday === 1 ? 'radical review' : 'radical reviews'} today. Daily new radical limit is set to {displayedDailyNewCap}/day.
          </p>

          {nextDueMs !== null && (
            <p className="mt-1.5 text-xs font-medium text-amber-700">
              Next scheduled radical due in {formatInterval(nextDueMs, nowMs)}
            </p>
          )}

          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            {dueSoonCount > 0 && (
              <button
                type="button"
                onClick={handleUnlockDueSoon}
                className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-stone-800"
              >
                <RotateCcw className="h-4 w-4" />
                <span>
                  Finish {dueSoonCount} Learning {dueSoonCount === 1 ? 'Card' : 'Cards'} Now
                </span>
              </button>
            )}

            {unintroducedRemaining > 0 && (
              <button
                type="button"
                onClick={handlePracticeExtra}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition ${
                  dueSoonCount === 0
                    ? 'bg-stone-900 text-white hover:bg-stone-800'
                    : 'border border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
                }`}
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  Learn {Math.min(5, unintroducedRemaining)} Extra Radicals
                </span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-hidden px-0.5 py-0.5">
          <SwipeableCard
            key={`${currentRadical.radical}-${completedToday}`}
            enabled={revealed}
            leftLabel="Again"
            rightLabel="Good"
            leftTone="rose"
            onSwipeLeft={() => handleGrade(1)}
            onSwipeRight={() => handleGrade(2)}
            className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:rounded-3xl sm:p-8"
          >
            {/* Card Header Row matching StudyCard */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  className={
                    activeItem.isNew
                      ? 'inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800'
                      : 'inline-flex items-center gap-1 rounded-full bg-sky-100 px-2.5 py-1 text-xs font-medium text-sky-800'
                  }
                >
                  {activeItem.isNew ? (
                    <>
                      <Sparkles className="h-3 w-3" /> New · #{currentRadical.rank}
                    </>
                  ) : (
                    <>
                      <RotateCcw className="h-3 w-3" />{' '}
                      {currentProgress?.status === 'learning' ||
                      currentProgress?.status === 'relearning'
                        ? 'Learning'
                        : 'Review'}{' '}
                      · #{currentRadical.rank}
                    </>
                  )}
                </span>

                <span className="hidden items-center rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-600 sm:inline-flex">
                  {matchingChars.length > 0
                    ? `In ${matchingChars.length} ${matchingChars.length === 1 ? 'char' : 'chars'}`
                    : 'Radical'}
                </span>
              </div>

              <button
                type="button"
                onClick={handleMarkKnown}
                title="Mark radical as permanently known (Shortcut: X or Backspace)"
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

            {/* Main Radical Canvas */}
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
                    <span className="font-hanzi">{currentRadical.zhName}</span>{' '}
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
                      Example characters in your deck ({matchingChars.length} total):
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

                {/* Binary FSRS Rating Buttons */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => handleGrade(1)}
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
                    onClick={() => handleGrade(2)}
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
      )}
        </>
      )}
    </div>
  );
}
