import type { CardProgress, CharacterCard, ReviewLog, UserSettings } from '../types';
import { getStartOfLocalDay } from './db';

export interface ThrottleResult {
  effectiveNewCap: number;
  throttlePaused: boolean;
  throttleReason: 'none' | 'downshifted' | 'paused';
}

export function computeBacklogThrottle(
  overdueCount: number,
  baseCap: number,
  wasPaused: boolean
): ThrottleResult {
  if (wasPaused) {
    if (overdueCount >= 30) {
      return {
        effectiveNewCap: 0,
        throttlePaused: true,
        throttleReason: 'paused',
      };
    }
    // Resumed below 30; still check >50 threshold (impossible here since <30, so normal)
    return {
      effectiveNewCap: baseCap,
      throttlePaused: false,
      throttleReason: 'none',
    };
  }

  if (overdueCount > 80) {
    return {
      effectiveNewCap: 0,
      throttlePaused: true,
      throttleReason: 'paused',
    };
  }

  if (overdueCount > 50) {
    return {
      effectiveNewCap: Math.min(baseCap, 5),
      throttlePaused: false,
      throttleReason: 'downshifted',
    };
  }

  return {
    effectiveNewCap: baseCap,
    throttlePaused: false,
    throttleReason: 'none',
  };
}

export interface ForecastBucket {
  label: string;
  count: number;
}

export interface QueueItem {
  card: CharacterCard;
  progress: CardProgress | undefined;
  isNew: boolean;
}

export interface StudySnapshot {
  queue: QueueItem[];
  activeItem: QueueItem | null;
  remainingDue: number;
  newPending: number;
  newIntroducedToday: number;
  completedToday: number;
  effectiveNewCap: number;
  throttlePaused: boolean;
  throttleReason: 'none' | 'downshifted' | 'paused';
  maturedCount: number;
  knownCount: number;
  masteredTotal: number;
  learningCount: number;
  seenTotal: number;
  retention30d: number | null;
  forecast7d: ForecastBucket[];
  dayNumber: number;
  totalStudyDays: number;
  currentStreak: number;
  longestStreak: number;
  reviewedToday: boolean;
}

export function formatShareSummary(
  snapshot: Pick<
    StudySnapshot,
    'totalStudyDays' | 'currentStreak' | 'seenTotal' | 'masteredTotal'
  >,
  totalPoolSize: number
): string {
  return [
    `1point5acres · 📅 ${snapshot.totalStudyDays}d · 🔥 ${snapshot.currentStreak}d`,
    `Seen: ${snapshot.seenTotal.toLocaleString('en-US')} / ${totalPoolSize.toLocaleString('en-US')}`,
    `Mastered: ${snapshot.masteredTotal.toLocaleString('en-US')} / ${totalPoolSize.toLocaleString('en-US')}`,
  ].join('\n');
}

const DAY_MS = 24 * 60 * 60 * 1000;

function toLocalDayKey(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function stepLocalDayKey(dayKey: string, deltaDays: number): string {
  const [y, m, d] = dayKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return toLocalDayKey(dt.getTime());
}

export function computeStudyStreak(
  logs: ReviewLog[],
  nowMs: number = Date.now()
): {
  totalStudyDays: number;
  currentStreak: number;
  longestStreak: number;
  reviewedToday: boolean;
} {
  const activeDays = new Set<string>();
  for (const log of logs) {
    activeDays.add(toLocalDayKey(log.review_timestamp));
  }

  if (activeDays.size === 0) {
    return { totalStudyDays: 0, currentStreak: 0, longestStreak: 0, reviewedToday: false };
  }

  const todayKey = toLocalDayKey(nowMs);
  const yesterdayKey = stepLocalDayKey(todayKey, -1);
  const reviewedToday = activeDays.has(todayKey);

  let currentStreak = 0;
  let cursor = reviewedToday ? todayKey : activeDays.has(yesterdayKey) ? yesterdayKey : null;
  while (cursor && activeDays.has(cursor)) {
    currentStreak += 1;
    cursor = stepLocalDayKey(cursor, -1);
  }

  const sortedDays = Array.from(activeDays).sort();
  let longestStreak = 0;
  let run = 0;
  let prevDay: string | null = null;

  for (const day of sortedDays) {
    if (prevDay && stepLocalDayKey(prevDay, 1) === day) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longestStreak) {
      longestStreak = run;
    }
    prevDay = day;
  }

  return {
    totalStudyDays: activeDays.size,
    currentStreak,
    longestStreak,
    reviewedToday,
  };
}

export function buildStudySnapshot(
  cards: CharacterCard[],
  progressList: CardProgress[],
  logs: ReviewLog[],
  settings: UserSettings,
  nowMs: number = Date.now()
): StudySnapshot {
  const progressMap = new Map<string, CardProgress>(
    progressList.map((p) => [p.card_id, p])
  );
  const cardMap = new Map<string, CharacterCard>(cards.map((c) => [c.id, c]));

  const startOfToday = getStartOfLocalDay(nowMs);
  const thirtyDaysAgo = nowMs - 30 * DAY_MS;

  // 1. Overdue / due cards (excluding known & unseen new cards), sorted by due ascending
  const dueItems: QueueItem[] = [];
  let maturedCount = 0;
  let knownCount = 0;
  let learningCount = 0;

  for (const progress of progressList) {
    if (progress.status === 'known') {
      knownCount += 1;
      continue;
    }
    if (progress.status !== 'new') {
      if (progress.stability > 21) {
        maturedCount += 1;
      } else {
        learningCount += 1;
      }
      if (progress.due_timestamp <= nowMs) {
        const card = cardMap.get(progress.card_id);
        if (card) {
          dueItems.push({ card, progress, isNew: false });
        }
      }
    }
  }

  dueItems.sort((a, b) => {
    const dueA = a.progress?.due_timestamp ?? 0;
    const dueB = b.progress?.due_timestamp ?? 0;
    return dueA - dueB;
  });

  // 2. Throttle calculation based on overdue queue
  const throttle = computeBacklogThrottle(
    dueItems.length,
    settings.daily_new_cap,
    settings.throttle_paused
  );

  // 3. Today's logs & 30d retention
  let completedToday = 0;
  let newIntroducedToday = 0;
  let reviews30d = 0;
  let good30d = 0;

  for (const log of logs) {
    if (log.review_timestamp >= startOfToday) {
      completedToday += 1;
      if (log.was_new) {
        newIntroducedToday += 1;
      }
    }
    if (log.review_timestamp >= thirtyDaysAgo) {
      reviews30d += 1;
      if (log.rating === 2) {
        good30d += 1;
      }
    }
  }

  const retention30d =
    reviews30d > 0 ? Math.round((good30d / reviews30d) * 100) : null;

  // 4. New unseen cards up to remaining daily quota, sorted by frequency_rank ascending
  const remainingNewQuota = Math.max(0, throttle.effectiveNewCap - newIntroducedToday);
  const unseenCards = cards
    .filter((card) => {
      const p = progressMap.get(card.id);
      return !p || p.status === 'new';
    })
    .sort((a, b) => a.frequency_rank - b.frequency_rank)
    .slice(0, remainingNewQuota)
    .map((card): QueueItem => ({
      card,
      progress: progressMap.get(card.id),
      isNew: true,
    }));

  const queue = [...dueItems, ...unseenCards];

  // 5. 7-day workload forecast (Today through +6d)
  const forecast7d: ForecastBucket[] = Array.from({ length: 7 }, (_, idx) => {
    const label = idx === 0 ? 'Today' : `+${idx}d`;
    return { label, count: 0 };
  });

  for (const progress of progressList) {
    if (progress.status === 'known' || progress.status === 'new') {
      continue;
    }
    if (progress.due_timestamp <= startOfToday + DAY_MS - 1) {
      forecast7d[0].count += 1;
    } else {
      const dayOffset = Math.floor((progress.due_timestamp - startOfToday) / DAY_MS);
      if (dayOffset >= 1 && dayOffset < 7) {
        forecast7d[dayOffset].count += 1;
      }
    }
  }

  const dayNumber = Math.max(
    1,
    Math.min(90, Math.floor((startOfToday - settings.start_date_timestamp) / DAY_MS) + 1)
  );
  const streak = computeStudyStreak(logs, nowMs);

  return {
    queue,
    activeItem: queue[0] ?? null,
    remainingDue: dueItems.length,
    newPending: unseenCards.length,
    newIntroducedToday,
    completedToday,
    effectiveNewCap: throttle.effectiveNewCap,
    throttlePaused: throttle.throttlePaused,
    throttleReason: throttle.throttleReason,
    maturedCount,
    knownCount,
    masteredTotal: maturedCount + knownCount,
    learningCount,
    seenTotal: learningCount + maturedCount + knownCount,
    retention30d,
    forecast7d,
    dayNumber,
    totalStudyDays: streak.totalStudyDays,
    currentStreak: streak.currentStreak,
    longestStreak: streak.longestStreak,
    reviewedToday: streak.reviewedToday,
  };
}
