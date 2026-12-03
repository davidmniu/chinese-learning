import type { CharacterCard, WordEntry } from '../types';

export interface PracticePrompt {
  mode: 'solo' | 'compound';
  hanzi: string;
  pinyin: string;
  gloss: string;
  relatedWords: WordEntry[];
  badgeLabel: string;
}

/**
 * Select the practice prompt for a character card based on its review count (`reps`).
 * - First exposure (reps === 0) and every 3rd review thereafter (reps % 3 === 0) show the solo character.
 * - All other reviews cycle sequentially through the character's 2-character word bank.
 */
export function getPracticePrompt(card: CharacterCard, reps: number = 0): PracticePrompt {
  const bank =
    card.word_bank && card.word_bank.length > 0 ? card.word_bank : [card.primary_word];
  const safeReps = Math.max(0, Math.floor(reps));

  if (safeReps % 3 === 0) {
    return {
      mode: 'solo',
      hanzi: card.char,
      pinyin: card.pinyin.slice(0, 3).join(' · '),
      gloss: card.char_gloss || card.primary_word.english_gloss,
      relatedWords: bank,
      badgeLabel: 'Solo Character',
    };
  }

  const compoundStep = safeReps - Math.floor(safeReps / 3) - 1;
  const wordIndex = compoundStep % bank.length;
  const activeWord = bank[wordIndex];

  return {
    mode: 'compound',
    hanzi: activeWord.hanzi,
    pinyin: activeWord.pinyin,
    gloss: activeWord.english_gloss,
    relatedWords: bank.filter((w) => w.hanzi !== activeWord.hanzi),
    badgeLabel: bank.length > 1 ? `Word ${wordIndex + 1}/${bank.length}` : 'Compound',
  };
}
