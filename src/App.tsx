import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { BarChart3, BookOpen, Cloud, CloudOff, Flame, Layers, Sparkles, User as UserIcon, X } from 'lucide-react';
import { db, enqueueSyncOp, ensureDefaultSettings, getStartOfLocalDay } from './lib/db';
import { buildStudySnapshot, formatShareSummary } from './lib/queue';
import { createInitialProgress, gradeCard, previewRatings } from './lib/scheduler';
import { getUserProfile, isSupabaseConfigured, signInWithGoogle, supabase, type AuthUser } from './lib/supabase';
import { flushSyncOutbox, hydrateAndSyncWithCloud, type SyncStatus } from './lib/sync';
import type { CardProgress, CharacterCard, UserSettings } from './types';
import { StudyCard } from './components/StudyCard';
import { Dashboard } from './components/Dashboard';
import { KnownCharacters } from './components/KnownCharacters';
import { UndoToast } from './components/UndoToast';
import { AuthModal } from './components/AuthModal';
import { UserAvatar } from './components/UserAvatar';
import { About } from './components/About';
import { FunTab } from './components/FunTab';

type TabView = 'study' | 'dashboard' | 'known' | 'fun' | 'about';

interface UndoState {
  cardId: string;
  char: string;
  previousProgress: CardProgress | undefined;
}

export function App() {
  const [cards, setCards] = useState<CharacterCard[]>([]);
  const [corpusLoading, setCorpusLoading] = useState(true);
  const [corpusError, setCorpusError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabView>('study');
  const [revealed, setRevealed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [undoState, setUndoState] = useState<UndoState | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    isSupabaseConfigured() ? 'idle' : 'local-only'
  );
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncNudgeDismissed, setSyncNudgeDismissed] = useState(() => {
    try {
      return window.localStorage.getItem('1point5acres-sync-nudge-dismissed') === '1';
    } catch {
      return false;
    }
  });
  const syncingRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const settingsWriteChainRef = useRef<Promise<void>>(Promise.resolve());
  const userRef = useRef<AuthUser | null>(null);
  const hydratedUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('/data/characters.json')
      .then((res) => {
        if (!res.ok) {
          throw new Error(`Failed to load character corpus (${res.status})`);
        }
        return res.json() as Promise<CharacterCard[]>;
      })
      .then((data) => {
        if (!cancelled) {
          setCards(data);
          setCorpusLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setCorpusError(err instanceof Error ? err.message : 'Failed to load corpus');
          setCorpusLoading(false);
        }
      });

    void ensureDefaultSettings();
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, []);

  const progressList = useLiveQuery(() => db.card_progress.toArray(), []) ?? [];
  const reviewLogs = useLiveQuery(() => db.review_logs.toArray(), []) ?? [];
  const radicalProgressList = useLiveQuery(() => db.radical_progress.toArray(), []) ?? [];
  const radicalLogs = useLiveQuery(() => db.radical_logs.toArray(), []) ?? [];
  const settingsRecord = useLiveQuery(() => db.settings.get('default'), []);
  const pendingOutboxCount = useLiveQuery(() => db.sync_outbox.count(), []) ?? 0;

  const runCloudSync = useCallback(
    async (targetUser: AuthUser | null, fullHydrate = false) => {
      if (!supabase || !targetUser) return;
      if (!navigator.onLine) {
        setSyncStatus('offline');
        return;
      }
      if (syncingRef.current) {
        pendingSyncRef.current = true;
        return;
      }
      syncingRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        if (fullHydrate) {
          await hydrateAndSyncWithCloud(targetUser.id);
        } else {
          await flushSyncOutbox(targetUser.id);
        }
        setSyncStatus('synced');
        setLastSyncedAt(Date.now());
      } catch (err) {
        setSyncStatus('error');
        setSyncError(err instanceof Error ? err.message : 'Cloud sync failed');
      } finally {
        syncingRef.current = false;
        if (pendingSyncRef.current) {
          pendingSyncRef.current = false;
          void runCloudSync(userRef.current, false);
        }
      }
    },
    []
  );

  // Supabase Auth session listener & initial cloud hydration
  useEffect(() => {
    if (!supabase) return;
    let mounted = true;

    const applySessionUser = (nextUser: AuthUser | null) => {
      if (!mounted) return;
      userRef.current = nextUser;
      setUser((prev) => {
        if (prev?.id === nextUser?.id && prev?.updated_at === nextUser?.updated_at) {
          return prev;
        }
        return nextUser;
      });

      if (nextUser) {
        if (hydratedUserIdRef.current !== nextUser.id) {
          hydratedUserIdRef.current = nextUser.id;
          void runCloudSync(nextUser, true);
        }
      } else {
        hydratedUserIdRef.current = null;
        setSyncStatus('idle');
        setLastSyncedAt(null);
      }
    };

    void supabase.auth.getSession().then(({ data }) => {
      applySessionUser(data.session?.user ?? null);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      applySessionUser(session?.user ?? null);
    });

    const handleOnline = () => {
      if (userRef.current) {
        void runCloudSync(userRef.current, true);
      }
    };
    window.addEventListener('online', handleOnline);

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
      window.removeEventListener('online', handleOnline);
    };
  }, [runCloudSync]);

  const settings: UserSettings = settingsRecord ?? {
    id: 'default',
    daily_new_cap: 15,
    radical_daily_new_cap: 5,
    throttle_paused: false,
    start_date_timestamp: nowMs,
  };

  const snapshot = useMemo(
    () => buildStudySnapshot(cards, progressList, reviewLogs, settings, nowMs),
    [cards, progressList, reviewLogs, settings, nowMs]
  );

  // Persist throttle hysteresis flag when it transitions
  useEffect(() => {
    if (settingsRecord && settingsRecord.throttle_paused !== snapshot.throttlePaused) {
      void db.transaction('rw', db.settings, db.sync_outbox, async () => {
        await db.settings.update('default', { throttle_paused: snapshot.throttlePaused });
        await enqueueSyncOp('user_settings', 'default', 'upsert');
      });
    }
  }, [settingsRecord, snapshot.throttlePaused]);

  const activeItem = snapshot.activeItem;

  const ratingPreview = useMemo(() => {
    if (!activeItem || !revealed) return null;
    return previewRatings(activeItem.card.id, activeItem.progress, new Date(nowMs));
  }, [activeItem, revealed, nowMs]);

  const clearUndoToast = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoState(null);
  }, []);

  const handleGrade = useCallback(
    async (rating: 1 | 2) => {
      if (!activeItem) return;
      const now = new Date();
      const { nextProgress, log } = gradeCard(
        activeItem.card.id,
        activeItem.progress,
        rating,
        now
      );

      await db.transaction(
        'rw',
        db.card_progress,
        db.review_logs,
        db.sync_outbox,
        async () => {
          await db.card_progress.put(nextProgress);
          await db.review_logs.put(log);
          await enqueueSyncOp('card_progress', nextProgress.card_id, 'upsert');
          await enqueueSyncOp('review_logs', log.id, 'upsert');
        }
      );

      setRevealed(false);
      setNowMs(now.getTime());
      void runCloudSync(user);
    },
    [activeItem, runCloudSync, user]
  );

  const persistKnownCard = useCallback(
    async (card: CharacterCard) => {
      const existing = await db.card_progress.get(card.id);
      const now = Date.now();

      const updated: CardProgress = existing
        ? {
            ...existing,
            status: 'known',
            known_timestamp: now,
          }
        : {
            card_id: card.id,
            status: 'known',
            known_timestamp: now,
            due_timestamp: now,
            stability: 0,
            difficulty: 0,
            reps: 0,
            lapses: 0,
            last_review_timestamp: null,
            scheduled_days: 0,
            elapsed_days: 0,
            learning_steps: 0,
          };

      await db.transaction('rw', db.card_progress, db.sync_outbox, async () => {
        await db.card_progress.put(updated);
        await enqueueSyncOp('card_progress', card.id, 'upsert');
      });
      setNowMs(now);
      void runCloudSync(user);
      return existing;
    },
    [runCloudSync, user]
  );

  const handleMarkKnown = useCallback(
    async (card: CharacterCard) => {
      const existing = await persistKnownCard(card);
      setRevealed(false);

      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoState({
        cardId: card.id,
        char: card.char,
        previousProgress: existing,
      });
      undoTimerRef.current = window.setTimeout(() => {
        setUndoState(null);
        undoTimerRef.current = null;
      }, 6000);
    },
    [persistKnownCard]
  );

  const handleMarkKnownQuiet = useCallback(
    async (card: CharacterCard) => {
      await persistKnownCard(card);
    },
    [persistKnownCard]
  );

  const handleUndoKnown = useCallback(async () => {
    if (!undoState) return;
    const { cardId, previousProgress } = undoState;
    await db.transaction('rw', db.card_progress, db.sync_outbox, async () => {
      if (previousProgress) {
        await db.card_progress.put(previousProgress);
        await enqueueSyncOp('card_progress', cardId, 'upsert');
      } else {
        await db.card_progress.delete(cardId);
        await enqueueSyncOp('card_progress', cardId, 'delete');
      }
    });
    setRevealed(false);
    setNowMs(Date.now());
    clearUndoToast();
    void runCloudSync(user);
  }, [undoState, clearUndoToast, runCloudSync, user]);

  const handleRestoreKnown = useCallback(
    async (cardId: string) => {
      const existing = await db.card_progress.get(cardId);
      if (!existing) return;
      await db.transaction('rw', db.card_progress, db.sync_outbox, async () => {
        if (existing.reps > 0) {
          await db.card_progress.put({
            ...existing,
            status: existing.stability > 0 ? 'review' : 'learning',
            known_timestamp: null,
            due_timestamp: Date.now(),
          });
          await enqueueSyncOp('card_progress', cardId, 'upsert');
        } else {
          await db.card_progress.delete(cardId);
          await enqueueSyncOp('card_progress', cardId, 'delete');
        }
      });
      setNowMs(Date.now());
      void runCloudSync(user);
    },
    [runCloudSync, user]
  );

  const updateUserSettings = useCallback(
    (patch: Partial<Pick<UserSettings, 'daily_new_cap' | 'radical_daily_new_cap'>>) => {
      settingsWriteChainRef.current = settingsWriteChainRef.current.then(async () => {
        await db.transaction('rw', db.settings, db.sync_outbox, async () => {
          const current = await ensureDefaultSettings();
          await db.settings.put({ ...current, ...patch });
          await enqueueSyncOp('user_settings', 'default', 'upsert');
        });
        setNowMs(Date.now());
        void runCloudSync(userRef.current);
      });
      return settingsWriteChainRef.current;
    },
    [runCloudSync]
  );

  const handleChangeDailyNewCap = useCallback(
    (cap: number) => updateUserSettings({ daily_new_cap: cap }),
    [updateUserSettings]
  );

  const handleResetProgress = useCallback(async () => {
    const promptMsg = user
      ? 'Reset all character FSRS progress and review logs locally and in your cloud account?'
      : 'Reset all local character FSRS progress and review logs?';
    if (!window.confirm(promptMsg)) {
      return;
    }
    const currentSettings = await ensureDefaultSettings();
    const preservedRadicalCap = currentSettings.radical_daily_new_cap ?? 5;
    await db.transaction(
      'rw',
      db.card_progress,
      db.review_logs,
      db.settings,
      db.sync_outbox,
      async () => {
        await db.card_progress.clear();
        await db.review_logs.clear();
        await db.settings.put({
          id: 'default',
          daily_new_cap: 15,
          radical_daily_new_cap: preservedRadicalCap,
          throttle_paused: false,
          start_date_timestamp: getStartOfLocalDay(),
        });
        await db.sync_outbox
          .where('table_name')
          .anyOf('card_progress', 'review_logs', 'user_settings')
          .delete();
        await enqueueSyncOp('user_settings', 'default', 'upsert');
      }
    );
    if (supabase && user) {
      await supabase.from('card_progress').delete().eq('user_id', user.id);
      await supabase.from('review_logs').delete().eq('user_id', user.id);
      await flushSyncOutbox(user.id);
      setLastSyncedAt(Date.now());
    }
    setRevealed(false);
    setNowMs(Date.now());
    clearUndoToast();
  }, [clearUndoToast, user]);

  const handleGradeRadical = useCallback(
    async (radical: string, rating: 1 | 2) => {
      const existing = await db.radical_progress.get(radical);
      const now = new Date();
      const { nextProgress, log } = gradeCard(radical, existing, rating, now);

      await db.transaction(
        'rw',
        db.radical_progress,
        db.radical_logs,
        db.sync_outbox,
        async () => {
          await db.radical_progress.put(nextProgress);
          await db.radical_logs.put(log);
          await enqueueSyncOp('radical_progress', radical, 'upsert');
          await enqueueSyncOp('radical_logs', log.id, 'upsert');
        }
      );

      setNowMs(now.getTime());
      void runCloudSync(user);
    },
    [runCloudSync, user]
  );

  const handleMarkRadicalKnown = useCallback(
    async (radical: string): Promise<void> => {
      const existing = await db.radical_progress.get(radical);
      const now = Date.now();
      const updated: CardProgress = {
        ...(existing ?? createInitialProgress(radical, now)),
        status: 'known',
        known_timestamp: now,
      };

      await db.transaction('rw', db.radical_progress, db.sync_outbox, async () => {
        await db.radical_progress.put(updated);
        await enqueueSyncOp('radical_progress', radical, 'upsert');
      });

      setNowMs(now);
      void runCloudSync(user);
    },
    [runCloudSync, user]
  );

  const handleRestoreRadical = useCallback(
    async (radical: string) => {
      const existing = await db.radical_progress.get(radical);
      if (!existing) return;
      await db.transaction('rw', db.radical_progress, db.sync_outbox, async () => {
        if (existing.reps > 0) {
          await db.radical_progress.put({
            ...existing,
            status: existing.stability > 0 ? 'review' : 'learning',
            known_timestamp: null,
            due_timestamp: Date.now(),
          });
          await enqueueSyncOp('radical_progress', radical, 'upsert');
        } else {
          await db.radical_progress.delete(radical);
          await enqueueSyncOp('radical_progress', radical, 'delete');
        }
      });
      setNowMs(Date.now());
      void runCloudSync(user);
    },
    [runCloudSync, user]
  );

  const handleChangeRadicalDailyNewCap = useCallback(
    (cap: number) => updateUserSettings({ radical_daily_new_cap: cap }),
    [updateUserSettings]
  );

  const handleResetRadicals = useCallback(async () => {
    const promptMsg = user
      ? 'Reset all radical spaced repetition progress locally and in your cloud account?'
      : 'Reset all local radical spaced repetition progress?';
    if (!window.confirm(promptMsg)) {
      return;
    }
    await db.transaction(
      'rw',
      db.radical_progress,
      db.radical_logs,
      db.sync_outbox,
      async () => {
        await db.radical_progress.clear();
        await db.radical_logs.clear();
        await db.sync_outbox
          .where('table_name')
          .anyOf('radical_progress', 'radical_logs')
          .delete();
      }
    );
    if (supabase && user) {
      await supabase.from('radical_progress').delete().eq('user_id', user.id);
      await supabase.from('radical_logs').delete().eq('user_id', user.id);
      setLastSyncedAt(Date.now());
    }
    setNowMs(Date.now());
  }, [user]);

  const handleDismissSyncNudge = useCallback(() => {
    setSyncNudgeDismissed(true);
    try {
      window.localStorage.setItem('1point5acres-sync-nudge-dismissed', '1');
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const handleDirectGoogleSignIn = useCallback(() => {
    void signInWithGoogle().catch(() => {
      setAuthModalOpen(true);
    });
  }, []);

  const localStats = useMemo(
    () => ({
      reviewedCharacters: snapshot.learningCount + snapshot.maturedCount,
      knownCharacters: snapshot.knownCount,
      radicalsTracked: radicalProgressList.filter((p) => p.status !== 'new').length,
      currentStreak: snapshot.currentStreak,
    }),
    [snapshot.learningCount, snapshot.maturedCount, snapshot.knownCount, snapshot.currentStreak, radicalProgressList]
  );

  const showStudySyncNudge =
    !user &&
    isSupabaseConfigured() &&
    !syncNudgeDismissed &&
    (snapshot.completedToday >= 5 || snapshot.seenTotal >= 5);

  const streakBadge =
    user || snapshot.currentStreak > 0 ? (
      <button
        type="button"
        onClick={() => setTab('dashboard')}
        title={
          user
            ? snapshot.reviewedToday
              ? `${snapshot.currentStreak}-day streak (reviewed today · best ${snapshot.longestStreak}d)`
              : snapshot.currentStreak > 0
                ? `${snapshot.currentStreak}-day streak — review a card today to keep it going`
                : 'Start a daily study streak today'
            : `${snapshot.currentStreak}-day streak saved on this browser only — sign in to protect it`
        }
        className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
          snapshot.reviewedToday
            ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
            : snapshot.currentStreak > 0
              ? 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50'
              : 'border-stone-200 bg-white text-stone-400 hover:bg-stone-50'
        }`}
      >
        <Flame
          className={`h-3.5 w-3.5 ${
            snapshot.reviewedToday
              ? 'fill-amber-500 text-amber-500'
              : snapshot.currentStreak > 0
                ? 'text-amber-500'
                : 'text-stone-400'
          }`}
        />
        <span>{snapshot.currentStreak}d</span>
      </button>
    ) : null;

  return (
    <div className="flex min-h-screen flex-col bg-stone-50 text-stone-900">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-4xl flex-col gap-2.5 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6 sm:py-3">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setTab('study')}
              aria-label="1point5acres home"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl transition hover:opacity-90 sm:gap-2.5"
            >
              <img
                src="/favicon.svg"
                alt="1point5acres logo"
                className="h-8 w-8 rounded-xl shadow-xs sm:h-9 sm:w-9"
              />
              <span className="text-sm font-semibold tracking-tight text-stone-900 sm:text-base">
                1point5acres
              </span>
            </button>

            <div className="flex items-center gap-2 sm:hidden">
              {streakBadge}
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label={user ? `Account (${getUserProfile(user).displayName})` : 'Sign in'}
                title={user ? getUserProfile(user).displayName : undefined}
                className={
                  user
                    ? 'relative inline-flex shrink-0 items-center justify-center rounded-full p-0.5 transition hover:ring-2 hover:ring-stone-200'
                    : 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50'
                }
              >
                {user ? (
                  <>
                    <UserAvatar user={user} size="sm" />
                    <span
                      className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                        syncStatus === 'syncing'
                          ? 'animate-pulse bg-amber-500'
                          : syncStatus === 'error'
                            ? 'bg-rose-500'
                            : syncStatus === 'offline'
                              ? 'bg-stone-400'
                              : 'bg-emerald-500'
                      }`}
                    />
                  </>
                ) : syncStatus === 'local-only' ? (
                  <>
                    <CloudOff className="h-3.5 w-3.5 text-stone-400" />
                    <span>Local</span>
                  </>
                ) : (
                  <>
                    <UserIcon className="h-3.5 w-3.5 text-stone-500" />
                    <span>Sign in</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <nav className="grid w-full grid-cols-4 gap-1 rounded-xl bg-stone-100 p-1 sm:flex sm:w-auto sm:items-center">
              <button
                type="button"
                onClick={() => setTab('study')}
                className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-xs font-medium transition sm:gap-1.5 sm:px-3 ${
                  tab === 'study'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <BookOpen className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
                <span>Study</span>
                <span className="rounded-full bg-stone-200 px-1.5 py-0.5 text-[10px] font-semibold text-stone-700">
                  {snapshot.queue.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setTab('dashboard')}
                className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-xs font-medium transition sm:gap-1.5 sm:px-3 ${
                  tab === 'dashboard'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <BarChart3 className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
                <span className="sm:hidden">Stats</span>
                <span className="hidden sm:inline">Dashboard</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('known')}
                className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-xs font-medium transition sm:gap-1.5 sm:px-3 ${
                  tab === 'known'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Layers className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
                <span>Chars</span>
              </button>

              <button
                type="button"
                onClick={() => setTab('fun')}
                className={`inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-xs font-medium transition sm:gap-1.5 sm:px-3 ${
                  tab === 'fun'
                    ? 'bg-white text-stone-900 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Sparkles className="hidden h-3.5 w-3.5 shrink-0 sm:inline" />
                <span>Fun</span>
              </button>
            </nav>

            <div className="hidden items-center gap-2 sm:flex">
              {streakBadge}
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                aria-label={user ? `Account (${getUserProfile(user).displayName})` : 'Sign in'}
                title={user ? getUserProfile(user).displayName : undefined}
                className={
                  user
                    ? 'relative inline-flex shrink-0 items-center justify-center rounded-full p-0.5 transition hover:ring-2 hover:ring-stone-200'
                    : 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50'
                }
              >
              {user ? (
                <>
                  <UserAvatar user={user} size="sm" />
                  <span
                    className={`absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full ring-2 ring-white ${
                      syncStatus === 'syncing'
                        ? 'animate-pulse bg-amber-500'
                        : syncStatus === 'error'
                          ? 'bg-rose-500'
                          : syncStatus === 'offline'
                            ? 'bg-stone-400'
                            : 'bg-emerald-500'
                    }`}
                  />
                </>
              ) : syncStatus === 'local-only' ? (
                <>
                  <CloudOff className="h-3.5 w-3.5 text-stone-400" />
                  <span>Local</span>
                </>
              ) : (
                <>
                  <UserIcon className="h-3.5 w-3.5 text-stone-500" />
                  <span>Sign in</span>
                </>
              )}
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-4 pb-12 sm:px-6 sm:pt-8">
        {corpusLoading ? (
          <div className="mx-auto max-w-xl rounded-3xl border border-stone-200 bg-white p-12 text-center text-sm text-stone-500 shadow-xs">
            Loading 1,500-character corpus...
          </div>
        ) : corpusError ? (
          <div className="mx-auto max-w-xl rounded-3xl border border-rose-200 bg-rose-50 p-8 text-center text-sm text-rose-800">
            {corpusError}
          </div>
        ) : (
          <>
            {tab === 'study' && (
              <>
                {/* Compact Session Strip */}
                <div className="mx-auto mb-3 flex max-w-xl items-center justify-between text-xs text-stone-500 sm:mb-5">
                  <div className="flex items-center gap-3">
                    <span>
                      Due: <strong className="text-stone-800">{snapshot.remainingDue}</strong>
                    </span>
                    <span>
                      New: <strong className="text-amber-700">{snapshot.newPending}</strong>
                    </span>
                    <span>
                      Done today: <strong className="text-emerald-700">{snapshot.completedToday}</strong>
                    </span>
                  </div>
                  <span>
                    Mastered: <strong className="text-stone-800">{snapshot.masteredTotal}</strong>
                  </span>
                </div>

                <StudyCard
                  item={activeItem}
                  revealed={revealed}
                  preview={ratingPreview}
                  completedToday={snapshot.completedToday}
                  dailyNewCap={snapshot.effectiveNewCap}
                  throttleReason={snapshot.throttleReason}
                  shareText={formatShareSummary(snapshot, cards.length)}
                  shortcutsDisabled={authModalOpen}
                  onReveal={() => setRevealed(true)}
                  onGrade={(r) => void handleGrade(r)}
                  onMarkKnown={(card) => void handleMarkKnown(card)}
                  onOpenDashboard={() => setTab('dashboard')}
                  showDoneSyncPrompt={!user && isSupabaseConfigured() && snapshot.completedToday > 0}
                  onGoogleSignIn={handleDirectGoogleSignIn}
                  onOpenAuthModal={() => setAuthModalOpen(true)}
                />

                {activeItem && showStudySyncNudge && (
                  <div className="mx-auto mt-5 flex max-w-xl items-start justify-between gap-3 rounded-2xl border border-amber-200/80 bg-white p-4 shadow-xs">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                        <Cloud className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-900">
                          Save your progress across devices
                        </p>
                        <p className="mt-0.5 text-xs leading-relaxed text-stone-600">
                          You have {snapshot.seenTotal} {snapshot.seenTotal === 1 ? 'character' : 'characters'} saved on this browser. Sign in to sync with your phone—your local cards merge automatically.
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={handleDirectGoogleSignIn}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-stone-800"
                          >
                            Continue with Google
                          </button>
                          <button
                            type="button"
                            onClick={() => setAuthModalOpen(true)}
                            className="rounded-xl px-2 py-1.5 text-xs font-medium text-stone-600 transition hover:text-stone-900"
                          >
                            More options
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleDismissSyncNudge}
                      aria-label="Dismiss sign-in prompt"
                      className="rounded-lg p-1 text-stone-400 transition hover:bg-stone-100 hover:text-stone-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </>
            )}

            {tab === 'dashboard' && (
              <Dashboard
                snapshot={snapshot}
                totalPoolSize={cards.length}
                dailyNewCap={settings.daily_new_cap}
                onChangeDailyNewCap={(cap) => void handleChangeDailyNewCap(cap)}
                onResetProgress={() => void handleResetProgress()}
              />
            )}

            {tab === 'known' && (
              <KnownCharacters
                cards={cards}
                progressList={progressList}
                shortcutsDisabled={authModalOpen}
                onMarkKnown={handleMarkKnownQuiet}
                onRestore={handleRestoreKnown}
              />
            )}

            {tab === 'fun' && (
              <FunTab
                cards={cards}
                radicalProgressList={radicalProgressList}
                radicalLogs={radicalLogs}
                dailyNewCap={settings.radical_daily_new_cap ?? 5}
                nowMs={nowMs}
                shortcutsDisabled={authModalOpen}
                onGrade={handleGradeRadical}
                onMarkKnown={handleMarkRadicalKnown}
                onRestore={handleRestoreRadical}
                onChangeDailyNewCap={handleChangeRadicalDailyNewCap}
                onReset={handleResetRadicals}
              />
            )}

            {tab === 'about' && (
              <About onStartStudying={() => setTab('study')} />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-stone-200/70 bg-stone-50 py-4 text-center text-xs text-stone-400">
        <div className="mx-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4">
          <span>1point5acres</span>
          <span>·</span>
          <button
            type="button"
            onClick={() => {
              setTab('about');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className={`transition hover:text-stone-700 ${
              tab === 'about' ? 'font-medium text-stone-700' : ''
            }`}
          >
            About
          </button>
          <span>·</span>
          <a href="/privacy.html" className="transition hover:text-stone-700">
            Privacy Policy
          </a>
          <span>·</span>
          <a href="/terms.html" className="transition hover:text-stone-700">
            Terms of Service
          </a>
        </div>
      </footer>

      <UndoToast
        char={undoState?.char ?? null}
        onUndo={() => void handleUndoKnown()}
        onDismiss={clearUndoToast}
      />

      <AuthModal
        open={authModalOpen}
        user={user}
        syncStatus={syncStatus}
        pendingOutboxCount={pendingOutboxCount}
        lastSyncedAt={lastSyncedAt}
        syncError={syncError}
        localStats={localStats}
        onClose={() => setAuthModalOpen(false)}
        onSyncNow={() => void runCloudSync(user, true)}
      />
    </div>
  );
}
export default App;
