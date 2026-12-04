export interface WordEntry {
  hanzi: string;
  pinyin: string;
  english_gloss: string;
  audio_url?: string;
}

export interface ConfusableEntry {
  char: string;
  word: string;
  pinyin: string;
  distinction: string;
}

export interface ReadingGroup {
  pinyin: string;
  words: WordEntry[];
}

export interface CharacterCard {
  id: string;
  char: string;
  frequency_rank: number;
  pinyin: string[];
  char_gloss: string;
  readings: ReadingGroup[];
  primary_word: WordEntry;
  secondary_words: WordEntry[];
  word_bank: WordEntry[];
  confusables: ConfusableEntry[];
  components: {
    radical: string;
    phonetic_hint: string;
  };
}

export type CardStatus = 'new' | 'learning' | 'review' | 'relearning' | 'known';

export interface CardProgress {
  card_id: string;
  status: CardStatus;
  known_timestamp: number | null;
  due_timestamp: number;
  stability: number;
  difficulty: number;
  reps: number;
  lapses: number;
  last_review_timestamp: number | null;
  scheduled_days: number;
  elapsed_days: number;
  learning_steps: number;
}

export interface ReviewLog {
  id: string;
  card_id: string;
  rating: 1 | 2; // 1 = Again, 2 = Good
  review_timestamp: number;
  elapsed_days: number;
  scheduled_days: number;
  was_new: boolean;
}

export interface UserSettings {
  id: 'default';
  daily_new_cap: number; // default 15 (target 12-17/day)
  radical_daily_new_cap?: number; // default 5
  throttle_paused: boolean; // hysteresis flag for >80 until <30
  start_date_timestamp: number;
}

export type SyncTableName =
  | 'card_progress'
  | 'review_logs'
  | 'user_settings'
  | 'radical_progress'
  | 'radical_logs';

export interface SyncOutboxItem {
  key: string; // "<table_name>:<record_id>" for coalescing updates
  table_name: SyncTableName;
  record_id: string;
  op: 'upsert' | 'delete';
  created_at: number;
}
