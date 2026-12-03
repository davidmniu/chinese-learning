import {
  createEmptyCard,
  fsrs,
  Rating,
  State,
  type Card as FsrsCard,
  type RecordLogItem,
} from 'ts-fsrs';
import type { CardProgress, CardStatus, ReviewLog } from '../types';

const scheduler = fsrs({
  enable_short_term: true,
  enable_fuzz: true,
});

function statusToFsrsState(status: CardStatus): State {
  switch (status) {
    case 'new':
      return State.New;
    case 'learning':
      return State.Learning;
    case 'review':
      return State.Review;
    case 'relearning':
      return State.Relearning;
    case 'known':
      return State.Review;
  }
}

function fsrsStateToStatus(state: State): Exclude<CardStatus, 'known'> {
  switch (state) {
    case State.New:
      return 'new';
    case State.Learning:
      return 'learning';
    case State.Review:
      return 'review';
    case State.Relearning:
      return 'relearning';
  }
}

export function createInitialProgress(cardId: string, nowMs: number = Date.now()): CardProgress {
  const empty = createEmptyCard(new Date(nowMs));
  return {
    card_id: cardId,
    status: 'new',
    known_timestamp: null,
    due_timestamp: empty.due.getTime(),
    stability: empty.stability,
    difficulty: empty.difficulty,
    reps: empty.reps,
    lapses: empty.lapses,
    last_review_timestamp: null,
    scheduled_days: empty.scheduled_days,
    elapsed_days: empty.elapsed_days,
    learning_steps: empty.learning_steps,
  };
}

export function toFsrsCard(progress: CardProgress): FsrsCard {
  return {
    due: new Date(progress.due_timestamp),
    stability: progress.stability,
    difficulty: progress.difficulty,
    elapsed_days: progress.elapsed_days,
    scheduled_days: progress.scheduled_days,
    learning_steps: progress.learning_steps,
    reps: progress.reps,
    lapses: progress.lapses,
    state: statusToFsrsState(progress.status),
    last_review: progress.last_review_timestamp
      ? new Date(progress.last_review_timestamp)
      : undefined,
  };
}

function fromFsrsRecord(cardId: string, record: RecordLogItem): CardProgress {
  const next = record.card;
  return {
    card_id: cardId,
    status: fsrsStateToStatus(next.state),
    known_timestamp: null,
    due_timestamp: next.due.getTime(),
    stability: next.stability,
    difficulty: next.difficulty,
    reps: next.reps,
    lapses: next.lapses,
    last_review_timestamp: next.last_review ? next.last_review.getTime() : Date.now(),
    scheduled_days: next.scheduled_days,
    elapsed_days: next.elapsed_days,
    learning_steps: next.learning_steps,
  };
}

export function formatInterval(dueMs: number, nowMs: number): string {
  const diffSeconds = Math.max(0, Math.round((dueMs - nowMs) / 1000));
  if (diffSeconds < 60) {
    return `${Math.max(1, diffSeconds)}s`;
  }
  const diffMinutes = Math.round(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m`;
  }
  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h`;
  }
  const diffDays = Math.round(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays}d`;
  }
  const diffMonths = Math.round(diffDays / 30);
  if (diffMonths < 12) {
    return `${diffMonths}mo`;
  }
  const diffYears = (diffDays / 365).toFixed(1).replace(/\.0$/, '');
  return `${diffYears}y`;
}

export interface RatingPreview {
  againLabel: string;
  goodLabel: string;
}

export function previewRatings(
  cardId: string,
  progress: CardProgress | undefined,
  now: Date = new Date()
): RatingPreview {
  const current = progress ?? createInitialProgress(cardId, now.getTime());
  const fsrsCard = toFsrsCard(current);
  const outcomes = scheduler.repeat(fsrsCard, now);
  const nowMs = now.getTime();
  return {
    againLabel: formatInterval(outcomes[Rating.Again].card.due.getTime(), nowMs),
    goodLabel: formatInterval(outcomes[Rating.Good].card.due.getTime(), nowMs),
  };
}

export function gradeCard(
  cardId: string,
  progress: CardProgress | undefined,
  rating: 1 | 2,
  now: Date = new Date()
): { nextProgress: CardProgress; log: ReviewLog } {
  const nowMs = now.getTime();
  const current = progress ?? createInitialProgress(cardId, nowMs);
  const wasNew = current.status === 'new';
  const fsrsCard = toFsrsCard(current);
  const outcomes = scheduler.repeat(fsrsCard, now);
  const mappedRating = rating === 1 ? Rating.Again : Rating.Good;
  const chosen = outcomes[mappedRating];

  const nextProgress = fromFsrsRecord(cardId, chosen);
  const log: ReviewLog = {
    id: `rev_${nowMs}_${Math.random().toString(36).slice(2, 8)}`,
    card_id: cardId,
    rating,
    review_timestamp: nowMs,
    elapsed_days: chosen.log.elapsed_days,
    scheduled_days: chosen.log.scheduled_days,
    was_new: wasNew,
  };

  return { nextProgress, log };
}
