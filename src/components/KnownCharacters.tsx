import { useMemo, useState } from 'react';
import { Filter, List, RotateCcw, Search } from 'lucide-react';
import type { CardProgress, CharacterCard } from '../types';
import { KnownFilter } from './KnownFilter';

interface KnownCharactersProps {
  cards: CharacterCard[];
  progressList: CardProgress[];
  shortcutsDisabled?: boolean;
  onMarkKnown: (card: CharacterCard) => Promise<void>;
  onRestore: (cardId: string) => Promise<void>;
}

type KnownSubTab = 'filter' | 'list';

export function KnownCharacters({
  cards,
  progressList,
  shortcutsDisabled = false,
  onMarkKnown,
  onRestore,
}: KnownCharactersProps) {
  const [subTab, setSubTab] = useState<KnownSubTab>('filter');
  const [query, setQuery] = useState('');

  const knownRows = useMemo(() => {
    const cardMap = new Map(cards.map((c) => [c.id, c]));
    return progressList
      .filter((p) => p.status === 'known')
      .map((p) => ({
        progress: p,
        card: cardMap.get(p.card_id),
      }))
      .filter((row): row is { progress: CardProgress; card: CharacterCard } => Boolean(row.card))
      .sort((a, b) => (b.progress.known_timestamp ?? 0) - (a.progress.known_timestamp ?? 0));
  }, [cards, progressList]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return knownRows;
    return knownRows.filter(({ card }) => {
      return (
        card.char.includes(q) ||
        card.primary_word.hanzi.includes(q) ||
        card.primary_word.pinyin.toLowerCase().includes(q) ||
        card.primary_word.english_gloss.toLowerCase().includes(q)
      );
    });
  }, [knownRows, query]);

  return (
    <div className="mx-auto max-w-4xl rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:rounded-3xl sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-stone-900">
            Known Characters
          </h2>
          <p className="mt-0.5 text-xs text-stone-500">
            Filter out characters you already recognize or restore excluded ones.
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
            onClick={() => setSubTab('list')}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              subTab === 'list'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            <span>Known List</span>
            <span className="rounded-full bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
              {knownRows.length}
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
        <>
          <div className="mt-4">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter hanzi, pinyin, gloss..."
                className="w-full rounded-xl border border-stone-200 bg-stone-50 py-2 pr-3 pl-9 text-sm text-stone-900 placeholder:text-stone-400 focus:border-stone-400 focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {filtered.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-stone-200 py-12 text-center text-sm text-stone-500">
              {knownRows.length === 0
                ? 'No characters marked as known yet. Switch to Filter New or tap Mark known while studying.'
                : 'No known characters match your filter.'}
            </div>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="mt-4 divide-y divide-stone-100 sm:hidden">
                {filtered.map(({ card }) => (
                  <div
                    key={card.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="font-hanzi flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-xl font-bold text-stone-900">
                        {card.char}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm">
                          <span className="font-hanzi font-medium text-stone-900">
                            {card.primary_word.hanzi}
                          </span>
                          <span className="text-stone-600">{card.primary_word.pinyin}</span>
                          <span className="text-xs text-stone-400">#{card.frequency_rank}</span>
                        </div>
                        <p className="truncate text-xs text-stone-500">
                          {card.primary_word.english_gloss}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void onRestore(card.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="mt-6 hidden overflow-x-auto sm:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-stone-200 text-xs font-medium text-stone-500">
                      <th className="pb-3 pr-4">Char</th>
                      <th className="pb-3 pr-4">Primary Compound</th>
                      <th className="pb-3 pr-4">Pinyin</th>
                      <th className="pb-3 pr-4">Gloss</th>
                      <th className="pb-3 pr-4">Rank</th>
                      <th className="pb-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filtered.map(({ card }) => (
                      <tr key={card.id} className="hover:bg-stone-50/60">
                        <td className="font-hanzi py-3 pr-4 text-xl font-bold text-stone-900">
                          {card.char}
                        </td>
                        <td className="font-hanzi py-3 pr-4 text-stone-800">
                          {card.primary_word.hanzi}
                        </td>
                        <td className="py-3 pr-4 text-stone-600">
                          {card.primary_word.pinyin}
                        </td>
                        <td className="py-3 pr-4 text-stone-500">
                          {card.primary_word.english_gloss}
                        </td>
                        <td className="py-3 pr-4 text-xs text-stone-400">
                          #{card.frequency_rank}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void onRestore(card.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-medium text-stone-700 transition hover:bg-stone-100"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restore
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
