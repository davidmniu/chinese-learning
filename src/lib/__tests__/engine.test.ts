import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import charactersData from '../../../public/data/characters.json';
import { HeritageMandarinDB, enqueueSyncOp, ensureDefaultSettings, getStartOfLocalDay } from '../db';
import { buildStudySnapshot, computeBacklogThrottle, computeStudyStreak, formatShareSummary } from '../queue';
import { createInitialProgress, gradeCard, previewRatings } from '../scheduler';
import { mergeProgressRecords, mergeReviewLogs, pruneFlushedOutboxItems } from '../sync';
import { getPracticePrompt } from '../prompts';
import { getUserProfile, type AuthUser } from '../supabase';
import { evaluateSwipe } from '../../components/SwipeableCard';
import { RADICAL_DECK } from '../../data/radicals';
import type { CardProgress, CharacterCard, ReviewLog, UserSettings } from '../../types';

const CHARACTER_CARDS = charactersData as CharacterCard[];

describe('seed dataset integrity', () => {
  it('contains 1,500 unique characters with valid primary compounds', () => {
    expect(CHARACTER_CARDS.length).toBe(1500);
    const ids = new Set(CHARACTER_CARDS.map((c) => c.id));
    const chars = new Set(CHARACTER_CARDS.map((c) => c.char));
    expect(ids.size).toBe(1500);
    expect(chars.size).toBe(1500);

    for (const card of CHARACTER_CARDS) {
      expect(card.char_gloss.length).toBeGreaterThan(0);
      expect(card.word_bank.length).toBeGreaterThanOrEqual(1);
      expect(card.readings.length).toBeGreaterThanOrEqual(1);
      expect(card.readings.map((r) => r.pinyin)).toEqual(card.pinyin);
      for (const rg of card.readings) {
        expect(rg.words.length).toBeGreaterThanOrEqual(1);
      }
      expect(card.primary_word.hanzi).toHaveLength(2);
      expect(card.primary_word.hanzi).toContain(card.char);
      expect(card.primary_word.pinyin.length).toBeGreaterThan(0);
      expect(card.primary_word.english_gloss.length).toBeGreaterThan(0);
    }

    const leCard = CHARACTER_CARDS.find((c) => c.char === '乐')!;
    expect(leCard.pinyin).toEqual(['lè', 'yuè']);
    expect(leCard.readings[0].words.length).toBeGreaterThanOrEqual(1);
    expect(leCard.readings[1].words.length).toBeGreaterThanOrEqual(1);
  });

  it('cycles solo character on first exposure and every 3rd review, with word bank in between', () => {
    const xiaCard = CHARACTER_CARDS.find((c) => c.char === '下')!;
    expect(xiaCard.word_bank.length).toBe(6);

    // reps = 0 -> solo
    const p0 = getPracticePrompt(xiaCard, 0);
    expect(p0.mode).toBe('solo');
    expect(p0.hanzi).toBe('下');
    expect(p0.gloss).toBe(xiaCard.char_gloss);
    expect(p0.relatedWords).toHaveLength(6);

    // reps = 1, 2 -> word_bank[0], word_bank[1]
    const p1 = getPracticePrompt(xiaCard, 1);
    expect(p1.mode).toBe('compound');
    expect(p1.hanzi).toBe(xiaCard.word_bank[0].hanzi);

    const p2 = getPracticePrompt(xiaCard, 2);
    expect(p2.mode).toBe('compound');
    expect(p2.hanzi).toBe(xiaCard.word_bank[1].hanzi);

    // reps = 3 -> solo again
    const p3 = getPracticePrompt(xiaCard, 3);
    expect(p3.mode).toBe('solo');
    expect(p3.hanzi).toBe('下');

    // reps = 4, 5 -> word_bank[2], word_bank[3]
    expect(getPracticePrompt(xiaCard, 4).hanzi).toBe(xiaCard.word_bank[2].hanzi);
    expect(getPracticePrompt(xiaCard, 5).hanzi).toBe(xiaCard.word_bank[3].hanzi);

    // reps = 6 -> solo again
    expect(getPracticePrompt(xiaCard, 6).mode).toBe('solo');

    // reps = 7 -> word_bank[4]
    expect(getPracticePrompt(xiaCard, 7).hanzi).toBe(xiaCard.word_bank[4].hanzi);
  });
});

describe('FSRS binary scheduler', () => {
  it('grades new cards as Again (1) or Good (2) and previews intervals', () => {
    const now = new Date('2026-12-03T10:00:00Z');
    const preview = previewRatings('char_0001', undefined, now);
    expect(preview.againLabel).toBeTruthy();
    expect(preview.goodLabel).toBeTruthy();

    const goodRes = gradeCard('char_0001', undefined, 2, now);
    expect(goodRes.nextProgress.reps).toBe(1);
    expect(goodRes.nextProgress.lapses).toBe(0);
    expect(goodRes.nextProgress.stability).toBeGreaterThan(0);
    expect(goodRes.log.rating).toBe(2);
    expect(goodRes.log.was_new).toBe(true);

    const againRes = gradeCard('char_0002', undefined, 1, now);
    expect(againRes.nextProgress.reps).toBe(1);
    expect(againRes.log.rating).toBe(1);
    expect(againRes.nextProgress.due_timestamp).toBeLessThan(goodRes.nextProgress.due_timestamp);
  });
});

describe('queue priority, zero-quota known skip, and throttling', () => {
  it('prioritizes due cards before new cards and excludes known cards without consuming quota', () => {
    const nowMs = new Date('2026-12-03T12:00:00Z').getTime();
    const settings: UserSettings = {
      id: 'default',
      daily_new_cap: 3,
      throttle_paused: false,
      start_date_timestamp: getStartOfLocalDay(nowMs),
    };

    const progressList: CardProgress[] = [
      // char_0001 marked known (must not consume daily new quota!)
      {
        ...createInitialProgress('char_0001', nowMs),
        status: 'known',
        known_timestamp: nowMs - 1000,
      },
      // char_0005 is due now
      {
        ...createInitialProgress('char_0005', nowMs - 86_400_000),
        status: 'review',
        stability: 25,
        difficulty: 4,
        reps: 4,
        due_timestamp: nowMs - 60_000,
        last_review_timestamp: nowMs - 86_400_000,
      },
    ];
    const logs: ReviewLog[] = [];

    const snap = buildStudySnapshot(CHARACTER_CARDS, progressList, logs, settings, nowMs);
    expect(snap.remainingDue).toBe(1);
    expect(snap.newPending).toBe(3);
    expect(snap.queue.map((q) => q.card.id)).toEqual([
      'char_0005',
      'char_0002',
      'char_0003',
      'char_0004',
    ]);
    expect(snap.knownCount).toBe(1);
    expect(snap.maturedCount).toBe(1);
    expect(snap.masteredTotal).toBe(2);
  });

  it('applies backlog throttling and hysteresis rules accurately', () => {
    expect(computeBacklogThrottle(50, 15, false)).toEqual({
      effectiveNewCap: 15,
      throttlePaused: false,
      throttleReason: 'none',
    });
    expect(computeBacklogThrottle(51, 15, false)).toEqual({
      effectiveNewCap: 5,
      throttlePaused: false,
      throttleReason: 'downshifted',
    });
    expect(computeBacklogThrottle(81, 15, false)).toEqual({
      effectiveNewCap: 0,
      throttlePaused: true,
      throttleReason: 'paused',
    });
    // Hysteresis stays paused at 45 until < 30
    expect(computeBacklogThrottle(45, 15, true)).toEqual({
      effectiveNewCap: 0,
      throttlePaused: true,
      throttleReason: 'paused',
    });
    expect(computeBacklogThrottle(29, 15, true)).toEqual({
      effectiveNewCap: 15,
      throttlePaused: false,
      throttleReason: 'none',
    });
  });
});

describe('Dexie persistence & sync merge', () => {
  it('stores settings/progress and coalesces outbox operations', async () => {
    const testDb = new HeritageMandarinDB(`test-db-${Date.now()}`);
    const settings = await ensureDefaultSettings(testDb);
    expect(settings.daily_new_cap).toBe(15);

    const { nextProgress, log } = gradeCard('char_0001', undefined, 2, new Date());
    await testDb.card_progress.put(nextProgress);
    await testDb.review_logs.put(log);
    await enqueueSyncOp('card_progress', 'char_0001', 'upsert', testDb);
    await enqueueSyncOp('card_progress', 'char_0001', 'upsert', testDb);

    const stored = await testDb.card_progress.get('char_0001');
    expect(stored?.reps).toBe(1);
    expect(await testDb.review_logs.count()).toBe(1);
    expect(await testDb.sync_outbox.count()).toBe(1);
    await testDb.delete();
  });

  it('merges local and remote card_progress by latest activity timestamp and unions logs', () => {
    const localOnly = createInitialProgress('char_0001', 1000);
    localOnly.status = 'known';
    localOnly.known_timestamp = 5000;

    const localOlder: CardProgress = {
      ...createInitialProgress('char_0002', 1000),
      status: 'learning',
      reps: 1,
      last_review_timestamp: 2000,
    };
    const remoteNewer: CardProgress = {
      ...createInitialProgress('char_0002', 1000),
      status: 'review',
      reps: 3,
      last_review_timestamp: 9000,
    };
    const remoteOnly: CardProgress = {
      ...createInitialProgress('char_0003', 1000),
      status: 'review',
      reps: 2,
      last_review_timestamp: 4000,
    };

    const merged = mergeProgressRecords([localOnly, localOlder], [remoteNewer, remoteOnly]);
    expect(merged.toWriteLocal.map((p) => p.card_id).sort()).toEqual(['char_0002', 'char_0003']);
    expect(merged.toPushRemote.map((p) => p.card_id)).toEqual(['char_0001']);

    const logA: ReviewLog = {
      id: 'rev_1',
      card_id: 'char_0001',
      rating: 2,
      review_timestamp: 1000,
      elapsed_days: 0,
      scheduled_days: 1,
      was_new: true,
    };
    const logB: ReviewLog = { ...logA, id: 'rev_2', card_id: 'char_0002' };
    const logMerged = mergeReviewLogs([logA], [logA, logB]);
    expect(logMerged.toWriteLocal.map((l) => l.id)).toEqual(['rev_2']);
    expect(logMerged.toPushRemote).toEqual([]);
  });

  it('extracts full name, avatar URL, and initials from Google OAuth user metadata', () => {
    const googleUser = {
      id: 'usr_1',
      email: 'david@example.com',
      user_metadata: {
        full_name: 'David Niu',
        avatar_url: 'https://lh3.googleusercontent.com/a/example',
      },
    } as unknown as AuthUser;

    expect(getUserProfile(googleUser)).toEqual({
      displayName: 'David Niu',
      email: 'david@example.com',
      avatarUrl: 'https://lh3.googleusercontent.com/a/example',
      initials: 'DN',
    });

    const magicLinkUser = {
      id: 'usr_2',
      email: 'alex@example.com',
      user_metadata: {},
    } as unknown as AuthUser;

    expect(getUserProfile(magicLinkUser)).toEqual({
      displayName: 'alex',
      email: 'alex@example.com',
      avatarUrl: null,
      initials: 'AL',
    });
  });

  it('computes current and longest study streaks across local calendar days', () => {
    const makeLog = (id: string, isoLocal: string): ReviewLog => ({
      id,
      card_id: 'char_0001',
      rating: 2,
      review_timestamp: new Date(isoLocal).getTime(),
      elapsed_days: 0,
      scheduled_days: 1,
      was_new: true,
    });

    const now = new Date('2026-12-05T14:00:00').getTime();

    // Active 2-day streak ending yesterday (pending today), plus earlier 3-day best streak
    const logsPending = [
      makeLog('1', '2026-11-10T09:00:00'),
      makeLog('2', '2026-11-11T10:00:00'),
      makeLog('3', '2026-11-12T11:00:00'),
      makeLog('4', '2026-12-03T18:00:00'),
      makeLog('5', '2026-12-04T20:00:00'),
    ];
    expect(computeStudyStreak(logsPending, now)).toEqual({
      totalStudyDays: 5,
      currentStreak: 2,
      longestStreak: 3,
      reviewedToday: false,
    });

    // Adding a review today extends current streak to 3 and sets reviewedToday = true
    const logsDoneToday = [...logsPending, makeLog('6', '2026-12-05T08:30:00')];
    expect(computeStudyStreak(logsDoneToday, now)).toEqual({
      totalStudyDays: 6,
      currentStreak: 3,
      longestStreak: 3,
      reviewedToday: true,
    });

    // Gap before today + yesterday resets current streak to 0
    expect(computeStudyStreak([makeLog('7', '2026-12-01T10:00:00')], now)).toEqual({
      totalStudyDays: 1,
      currentStreak: 0,
      longestStreak: 1,
      reviewedToday: false,
    });
  });

  it('formats shareable progress summary without URL', () => {
    const text = formatShareSummary(
      { totalStudyDays: 18, currentStreak: 12, seenTotal: 245, masteredTotal: 190 },
      1500
    );
    expect(text).toBe(
      '1point5acres · 📅 18d · 🔥 12d\nSeen: 245 / 1,500\nMastered: 190 / 1,500'
    );
  });

  it('evaluates Quizlet-style swipe distance and velocity thresholds', () => {
    expect(evaluateSwipe(90, 0.1)).toBe('right');
    expect(evaluateSwipe(-90, -0.1)).toBe('left');
    expect(evaluateSwipe(40, 0.6)).toBe('right');
    expect(evaluateSwipe(-40, -0.6)).toBe('left');
    expect(evaluateSwipe(20, 0.9)).toBeNull();
    expect(evaluateSwipe(50, 0.1)).toBeNull();
  });

  it('has unique valid radicals matching all corpus radicals', () => {
    const seen = new Set<string>();
    const corpusRadicals = new Set(CHARACTER_CARDS.map((c) => c.components.radical));
    expect(RADICAL_DECK.length).toBe(corpusRadicals.size);
    for (const entry of RADICAL_DECK) {
      expect(seen.has(entry.radical)).toBe(false);
      seen.add(entry.radical);
      expect(entry.zhName.length).toBeGreaterThan(0);
      expect(entry.pinyin.length).toBeGreaterThan(0);
      expect(entry.meaning.length).toBeGreaterThan(0);
      expect(entry.charCount).toBeGreaterThan(0);
      expect(corpusRadicals.has(entry.radical)).toBe(true);
    }
  });

  it('persists radical SRS tables, cap setting, and outbox ops separately from characters', async () => {
    const testDb = new HeritageMandarinDB(`test-radicals-${Date.now()}-${Math.random()}`);
    const settings = await ensureDefaultSettings(testDb);
    expect(settings.radical_daily_new_cap).toBe(5);

    const { nextProgress, log } = gradeCard('扌', undefined, 2, new Date());
    await testDb.radical_progress.put(nextProgress);
    await testDb.radical_logs.put(log);
    await enqueueSyncOp('radical_progress', '扌', 'upsert', testDb);
    await enqueueSyncOp('radical_logs', log.id, 'upsert', testDb);

    const savedRad = await testDb.radical_progress.get('扌');
    const savedLogs = await testDb.radical_logs.toArray();
    const outbox = await testDb.sync_outbox.toArray();
    const charLogs = await testDb.review_logs.toArray();

    expect(savedRad?.card_id).toBe('扌');
    expect(savedRad?.reps).toBe(1);
    expect(savedLogs.length).toBe(1);
    expect(charLogs.length).toBe(0);
    expect(outbox.map((o) => o.table_name).sort()).toEqual([
      'radical_logs',
      'radical_progress',
    ]);

    // Verify character study snapshot / streak ignores radical logs
    const snapshot = buildStudySnapshot(CHARACTER_CARDS.slice(0, 20), [], charLogs, settings);
    expect(snapshot.reviewedToday).toBe(false);
    expect(snapshot.currentStreak).toBe(0);

    // Verify pruneFlushedOutboxItems preserves newer coalesced writes made mid-flight
    const beforeFlush = await testDb.sync_outbox.get('radical_progress:扌');
    expect(beforeFlush).toBeDefined();
    await testDb.sync_outbox.put({
      ...beforeFlush!,
      created_at: beforeFlush!.created_at + 100,
    });
    await pruneFlushedOutboxItems(
      [{ key: beforeFlush!.key, created_at: beforeFlush!.created_at }],
      testDb
    );
    expect(await testDb.sync_outbox.get('radical_progress:扌')).toBeDefined();
    await pruneFlushedOutboxItems(
      [{ key: beforeFlush!.key, created_at: beforeFlush!.created_at + 100 }],
      testDb
    );
    expect(await testDb.sync_outbox.get('radical_progress:扌')).toBeUndefined();
  });
});
