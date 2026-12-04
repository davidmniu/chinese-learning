import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  EyeOff,
  Filter,
  List,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CardProgress, CharacterCard } from '../types';
import { HighlightedWord } from './HighlightedWord';
import { KnownFilter } from './KnownFilter';

interface KnownCharactersProps {
  cards: CharacterCard[];
  progressList: CardProgress[];
  shortcutsDisabled?: boolean;
  onMarkKnown: (card: CharacterCard) => Promise<void>;
  onRestore: (cardId: string) => Promise<void>;
}

type CharSubTab = 'filter' | 'browse';
type BrowseFilter = 'all' | 'known' | 'active' | 'new';

const PAGE_SIZE = 60;
const HAS_HANZI_RE = /\p{Script=Han}/u;

function stripToneMarks(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function getCardStatusMeta(progress?: CardProgress): {
  label: 'Known' | 'Mastered' | 'Learning' | 'New';
  badgeClass: string;
} {
  if (progress?.status === 'known') {
    return { label: 'Known', badgeClass: 'bg-stone-200 text-stone-700' };
  }
  if (progress && progress.status !== 'new') {
    if (progress.stability > 21) {
      return { label: 'Mastered', badgeClass: 'bg-emerald-100 text-emerald-800' };
    }
    return { label: 'Learning', badgeClass: 'bg-sky-100 text-sky-800' };
  }
  return { label: 'New', badgeClass: 'bg-amber-50 text-amber-700' };
}

export function KnownCharacters({
  cards,
  progressList,
  shortcutsDisabled = false,
  onMarkKnown,
  onRestore,
}: KnownCharactersProps) {
  const [subTab, setSubTab] = useState<CharSubTab>('filter');
  const [browseFilter, setBrowseFilter] = useState<BrowseFilter>('all');
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);

  const progressMap = useMemo(
    () => new Map(progressList.map((p) => [p.card_id, p])),
    [progressList]
  );

  const rankedCards = useMemo(
    () => [...cards].sort((a, b) => a.frequency_rank - b.frequency_rank),
    [cards]
  );

  const selectedCard = useMemo(
    () => (selectedCardId ? cards.find((c) => c.id === selectedCardId) ?? null : null),
    [cards, selectedCardId]
  );

  useEffect(() => {
    if (!selectedCard) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setSelectedCardId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCard]);

  const { knownCount, activeCount, newCount } = useMemo(() => {
    let known = 0;
    let active = 0;
    for (const card of rankedCards) {
      const p = progressMap.get(card.id);
      if (p?.status === 'known') {
        known += 1;
      } else if (p && p.status !== 'new') {
        active += 1;
      }
    }
    return {
      knownCount: known,
      activeCount: active,
      newCount: rankedCards.length - known - active,
    };
  }, [rankedCards, progressMap]);

  const trimmedQuery = query.trim();

  const filtered = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    const qNorm = stripToneMarks(q);
    const hasHanzi = HAS_HANZI_RE.test(trimmedQuery);
    const isSingleHanzi = hasHanzi && Array.from(trimmedQuery).length === 1;

    return rankedCards.filter((card) => {
      const p = progressMap.get(card.id);
      const isKnown = p?.status === 'known';
      const isActive = Boolean(p && p.status !== 'new' && p.status !== 'known');
      const isNew = !p || p.status === 'new';

      if (browseFilter === 'known' && !isKnown) return false;
      if (browseFilter === 'active' && !isActive) return false;
      if (browseFilter === 'new' && !isNew) return false;

      if (!q) return true;
      if (isSingleHanzi) {
        return card.char === trimmedQuery;
      }
      if (hasHanzi) {
        return (
          card.char.includes(trimmedQuery) ||
          card.primary_word.hanzi.includes(trimmedQuery) ||
          card.word_bank.some((w) => w.hanzi.includes(trimmedQuery))
        );
      }
      return (
        card.pinyin.some(
          (py) => py.toLowerCase().includes(q) || stripToneMarks(py).includes(qNorm)
        ) ||
        card.char_gloss.toLowerCase().includes(q) ||
        `#${card.frequency_rank}` === q
      );
    });
  }, [rankedCards, progressMap, browseFilter, trimmedQuery]);

  const visibleRows = filtered.slice(0, visibleCount);
  const remainingCount = Math.max(0, filtered.length - visibleRows.length);

  const selectedProgress = selectedCard ? progressMap.get(selectedCard.id) : undefined;
  const selectedStatus = getCardStatusMeta(selectedProgress);
  const selectedIsKnown = selectedProgress?.status === 'known';

  return (
    <div className="mx-auto max-w-4xl rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:rounded-3xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">
            Character Bank
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Search all {cards.length.toLocaleString()} ranked characters, filter new ones, or restore known exclusions.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 p-1 sm:inline-flex">
          <button
            type="button"
            onClick={() => setSubTab('filter')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'filter'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filter New</span>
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
              {cards.length}
            </span>
          </button>
        </div>
      </div>

      {subTab === 'filter' ? (
        <div className="mt-4">
          <KnownFilter
            cards={cards}
            progressList={progressList}
            shortcutsDisabled={shortcutsDisabled}
            onMarkKnown={onMarkKnown}
            onRestore={onRestore}
          />
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {/* Search Bar */}
          <div className="relative w-full sm:max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(PAGE_SIZE);
              }}
              placeholder="Search char, word (告别), pinyin, meaning, or #rank..."
              className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pr-9 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-400 focus:bg-white focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  setVisibleCount(PAGE_SIZE);
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-0.5 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: 'All', count: rankedCards.length },
                  { id: 'known', label: 'Known', count: knownCount },
                  { id: 'active', label: 'Active', count: activeCount },
                  { id: 'new', label: 'New', count: newCount },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => {
                    setBrowseFilter(pill.id);
                    setVisibleCount(PAGE_SIZE);
                  }}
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

            {query && (
              <span className="text-xs text-stone-400">
                {filtered.length} {filtered.length === 1 ? 'match' : 'matches'}
              </span>
            )}
          </div>

          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-stone-200 py-12 text-center text-sm text-stone-500">
              {browseFilter === 'known' && knownCount === 0 && !query
                ? 'No characters marked as known yet. Switch to Filter New or tap Mark known while studying.'
                : 'No characters in the top 1,500 match your search.'}
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="divide-y divide-stone-100 sm:hidden">
                {visibleRows.map((card) => {
                  const p = progressMap.get(card.id);
                  const isKnown = p?.status === 'known';
                  const status = getCardStatusMeta(p);

                  return (
                    <div
                      key={card.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedCardId(card.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCardId(card.id);
                        }
                      }}
                      className="flex cursor-pointer items-center justify-between gap-3 py-3 text-left transition hover:bg-stone-50/70"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl bg-stone-50 ring-1 ring-stone-200/80">
                          <span className="font-hanzi text-xl font-bold leading-none text-stone-900">
                            {card.char}
                          </span>
                          <span className="mt-0.5 text-[9px] font-medium text-stone-400">
                            #{card.frequency_rank}
                          </span>
                        </div>

                        <div className="min-w-0">
                          <div className="text-sm font-medium text-stone-800">
                            {card.pinyin.slice(0, 3).join(' · ')}
                          </div>
                          <p className="truncate text-xs text-stone-500">
                            {card.char_gloss}
                          </p>
                        </div>
                      </div>

                      {isKnown ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void onRestore(card.id);
                          }}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore</span>
                        </button>
                      ) : (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.badgeClass}`}
                          >
                            {status.label}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void onMarkKnown(card);
                            }}
                            title="Mark known"
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50 hover:text-stone-900"
                          >
                            <EyeOff className="h-3 w-3" />
                            <span>Known</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs font-medium text-stone-500">
                      <th className="pb-3 pr-4">Rank</th>
                      <th className="pb-3 pr-4">Char</th>
                      <th className="pb-3 pr-4">Pinyin</th>
                      <th className="pb-3 pr-4">Meaning</th>
                      <th className="pb-3 pr-4">Status</th>
                      <th className="pb-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {visibleRows.map((card) => {
                      const p = progressMap.get(card.id);
                      const isKnown = p?.status === 'known';
                      const status = getCardStatusMeta(p);

                      return (
                        <tr
                          key={card.id}
                          onClick={() => setSelectedCardId(card.id)}
                          className="cursor-pointer transition hover:bg-stone-50/80"
                        >
                          <td className="py-3 pr-4 text-xs font-medium text-stone-400">
                            #{card.frequency_rank}
                          </td>
                          <td className="font-hanzi py-3 pr-4 text-xl font-bold text-stone-900">
                            {card.char}
                          </td>
                          <td className="py-3 pr-4 text-stone-700">
                            {card.pinyin.slice(0, 3).join(' · ')}
                          </td>
                          <td className="max-w-xs truncate py-3 pr-4 text-stone-500">
                            {card.char_gloss}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${status.badgeClass}`}
                            >
                              {status.label}
                            </span>
                          </td>
                          <td className="py-3 text-right">
                            {isKnown ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onRestore(card.id);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void onMarkKnown(card);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
                              >
                                <EyeOff className="h-3 w-3" />
                                Known
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {remainingCount > 0 && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                    className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-2 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                  >
                    Show {Math.min(PAGE_SIZE, remainingCount)} more ({remainingCount} remaining)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Character Card Detail Modal */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/40 p-4 backdrop-blur-[2px]"
          onClick={() => setSelectedCardId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Character ${selectedCard.char} details`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-stone-200 bg-white p-5 shadow-xl sm:p-7"
          >
            {/* Top Bar */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">
                  <Sparkles className="h-3 w-3" /> #{selectedCard.frequency_rank}
                </span>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${selectedStatus.badgeClass}`}
                >
                  {selectedStatus.label}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {selectedIsKnown ? (
                  <button
                    type="button"
                    onClick={() => void onRestore(selectedCard.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Restore</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void onMarkKnown(selectedCard)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-50 hover:text-stone-900"
                  >
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Mark known</span>
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Close card"
                  onClick={() => setSelectedCardId(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Character Canvas */}
            <div className="mt-5 flex flex-col items-center text-center sm:mt-6">
              <div className="font-hanzi flex items-center justify-center text-6xl font-bold sm:text-7xl">
                <HighlightedWord
                  hanzi={selectedCard.char}
                  targetChar={selectedCard.char}
                  size="lg"
                />
              </div>

              <div className="mt-3 space-y-1">
                <p className="text-xl font-semibold tracking-wide text-stone-900 sm:text-2xl">
                  {selectedCard.pinyin.join(' · ')}
                </p>
                <p className="text-sm text-stone-500">
                  ({selectedCard.char_gloss})
                </p>
              </div>
            </div>

            {/* Word Bank & Components */}
            <div className="mt-5 space-y-3 rounded-2xl bg-stone-50 px-3.5 py-3 text-xs text-stone-600 sm:mt-6 sm:px-4">
              {selectedCard.readings.length > 0 ? (
                <div className="space-y-2">
                  <span className="block font-medium text-stone-500">
                    Pronunciations &amp; examples:
                  </span>
                  <div className="space-y-1.5">
                    {selectedCard.readings.map((rg) => (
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
              ) : null}

              {selectedCard.word_bank.length > 0 && (() => {
                const shown = new Set(
                  selectedCard.readings.flatMap((rg) => rg.words.map((w) => w.hanzi))
                );
                const extraWords = selectedCard.word_bank.filter((w) => !shown.has(w.hanzi));
                if (extraWords.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-medium text-stone-500">
                      {shown.size > 0 ? 'More words:' : 'Used in words:'}
                    </span>
                    {extraWords.map((w) => (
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
                );
              })()}

              <div className="text-stone-400">
                Radical{' '}
                <span className="font-hanzi font-medium text-stone-700">
                  {selectedCard.components.radical}
                </span>
                {selectedCard.components.phonetic_hint !== selectedCard.char && (
                  <>
                    {' '}
                    · Component{' '}
                    <span className="font-hanzi font-medium text-stone-700">
                      {selectedCard.components.phonetic_hint}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Lookalike / Confusables Module */}
            {selectedCard.confusables.length > 0 && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 sm:p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  <span>Lookalike Warning</span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {selectedCard.confusables.map((conf) => (
                    <div
                      key={conf.char}
                      className="flex flex-col gap-0.5 rounded-xl bg-white/80 px-2.5 py-1.5 text-sm ring-1 ring-amber-200/70 sm:flex-row sm:items-center sm:justify-between sm:gap-1 sm:px-3 sm:py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-hanzi text-base font-bold text-stone-900 sm:text-lg">
                          {selectedCard.char}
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
          </div>
        </div>
      )}
    </div>
  );
}
