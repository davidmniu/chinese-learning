import type { CardProgress, ReviewLog, SyncOutboxItem, UserSettings } from '../types';
import { db, enqueueSyncOp, ensureDefaultSettings, type HeritageMandarinDB } from './db';
import { supabase } from './supabase';

export type SyncStatus = 'local-only' | 'idle' | 'syncing' | 'synced' | 'offline' | 'error';

interface RemoteCardProgressRow {
  user_id: string;
  card_id: string;
  status: CardProgress['status'];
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

interface RemoteReviewLogRow {
  id: string;
  user_id: string;
  card_id: string;
  rating: 1 | 2;
  review_timestamp: number;
  elapsed_days: number;
  scheduled_days: number;
  was_new: boolean;
}

interface RemoteSettingsRow {
  user_id: string;
  daily_new_cap: number;
  throttle_paused: boolean;
  start_date_timestamp: number;
}

function getActivityTimestamp(p: CardProgress): number {
  return Math.max(p.last_review_timestamp ?? 0, p.known_timestamp ?? 0);
}

export function mergeProgressRecords(
  localList: CardProgress[],
  remoteList: CardProgress[]
): {
  toWriteLocal: CardProgress[];
  toPushRemote: CardProgress[];
} {
  const localMap = new Map(localList.map((p) => [p.card_id, p]));
  const remoteMap = new Map(remoteList.map((p) => [p.card_id, p]));

  const toWriteLocal: CardProgress[] = [];
  const toPushRemote: CardProgress[] = [];

  for (const [cardId, remote] of remoteMap) {
    const local = localMap.get(cardId);
    if (!local) {
      toWriteLocal.push(remote);
      continue;
    }
    const localTs = getActivityTimestamp(local);
    const remoteTs = getActivityTimestamp(remote);
    if (remoteTs > localTs) {
      toWriteLocal.push(remote);
    } else if (localTs > remoteTs) {
      toPushRemote.push(local);
    } else if (remote.reps > local.reps) {
      toWriteLocal.push(remote);
    } else if (local.reps > remote.reps) {
      toPushRemote.push(local);
    }
  }

  for (const [cardId, local] of localMap) {
    if (!remoteMap.has(cardId)) {
      toPushRemote.push(local);
    }
  }

  return { toWriteLocal, toPushRemote };
}

export function mergeReviewLogs(
  localLogs: ReviewLog[],
  remoteLogs: ReviewLog[]
): {
  toWriteLocal: ReviewLog[];
  toPushRemote: ReviewLog[];
} {
  const localIds = new Set(localLogs.map((l) => l.id));
  const remoteIds = new Set(remoteLogs.map((l) => l.id));

  return {
    toWriteLocal: remoteLogs.filter((r) => !localIds.has(r.id)),
    toPushRemote: localLogs.filter((l) => !remoteIds.has(l.id)),
  };
}

function toRemoteProgress(userId: string, p: CardProgress): RemoteCardProgressRow {
  return {
    user_id: userId,
    card_id: p.card_id,
    status: p.status,
    known_timestamp: p.known_timestamp,
    due_timestamp: p.due_timestamp,
    stability: p.stability,
    difficulty: p.difficulty,
    reps: p.reps,
    lapses: p.lapses,
    last_review_timestamp: p.last_review_timestamp,
    scheduled_days: p.scheduled_days,
    elapsed_days: p.elapsed_days,
    learning_steps: p.learning_steps,
  };
}

function fromRemoteProgress(r: RemoteCardProgressRow): CardProgress {
  return {
    card_id: r.card_id,
    status: r.status,
    known_timestamp: r.known_timestamp,
    due_timestamp: Number(r.due_timestamp),
    stability: Number(r.stability),
    difficulty: Number(r.difficulty),
    reps: Number(r.reps),
    lapses: Number(r.lapses),
    last_review_timestamp: r.last_review_timestamp !== null ? Number(r.last_review_timestamp) : null,
    scheduled_days: Number(r.scheduled_days),
    elapsed_days: Number(r.elapsed_days),
    learning_steps: Number(r.learning_steps),
  };
}

function toRemoteLog(userId: string, l: ReviewLog): RemoteReviewLogRow {
  return {
    id: l.id,
    user_id: userId,
    card_id: l.card_id,
    rating: l.rating,
    review_timestamp: l.review_timestamp,
    elapsed_days: l.elapsed_days,
    scheduled_days: l.scheduled_days,
    was_new: l.was_new,
  };
}

function fromRemoteLog(r: RemoteReviewLogRow): ReviewLog {
  return {
    id: r.id,
    card_id: r.card_id,
    rating: r.rating,
    review_timestamp: Number(r.review_timestamp),
    elapsed_days: Number(r.elapsed_days),
    scheduled_days: Number(r.scheduled_days),
    was_new: Boolean(r.was_new),
  };
}

async function fetchAllRemoteLogs(userId: string): Promise<ReviewLog[]> {
  if (!supabase) return [];
  const pageSize = 1000;
  const results: ReviewLog[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('review_logs')
      .select('*')
      .eq('user_id', userId)
      .order('review_timestamp', { ascending: true })
      .range(offset, offset + pageSize - 1);

    if (error) throw error;
    const rows = (data ?? []) as RemoteReviewLogRow[];
    results.push(...rows.map(fromRemoteLog));
    if (rows.length < pageSize) break;
    offset += pageSize;
  }

  return results;
}

export async function flushSyncOutbox(
  userId: string,
  database: HeritageMandarinDB = db
): Promise<number> {
  if (!supabase) return 0;
  const items = await database.sync_outbox.orderBy('created_at').toArray();
  if (items.length === 0) return 0;

  const progressUpserts: RemoteCardProgressRow[] = [];
  const progressDeletes: string[] = [];
  const logUpserts: RemoteReviewLogRow[] = [];
  let pushSettings = false;
  const processedKeys: string[] = [];

  for (const item of items) {
    if (item.table_name === 'card_progress') {
      if (item.op === 'delete') {
        progressDeletes.push(item.record_id);
      } else {
        const record = await database.card_progress.get(item.record_id);
        if (record) {
          progressUpserts.push(toRemoteProgress(userId, record));
        }
      }
      processedKeys.push(item.key);
    } else if (item.table_name === 'review_logs' && item.op === 'upsert') {
      const log = await database.review_logs.get(item.record_id);
      if (log) {
        logUpserts.push(toRemoteLog(userId, log));
      }
      processedKeys.push(item.key);
    } else if (item.table_name === 'user_settings' && item.op === 'upsert') {
      pushSettings = true;
      processedKeys.push(item.key);
    }
  }

  if (progressUpserts.length > 0) {
    const { error } = await supabase
      .from('card_progress')
      .upsert(progressUpserts, { onConflict: 'user_id,card_id' });
    if (error) throw error;
  }

  if (progressDeletes.length > 0) {
    const { error } = await supabase
      .from('card_progress')
      .delete()
      .eq('user_id', userId)
      .in('card_id', progressDeletes);
    if (error) throw error;
  }

  if (logUpserts.length > 0) {
    for (let i = 0; i < logUpserts.length; i += 500) {
      const chunk = logUpserts.slice(i, i + 500);
      const { error } = await supabase
        .from('review_logs')
        .upsert(chunk, { onConflict: 'id' });
      if (error) throw error;
    }
  }

  if (pushSettings) {
    const settings = await ensureDefaultSettings(database);
    const row: RemoteSettingsRow = {
      user_id: userId,
      daily_new_cap: settings.daily_new_cap,
      throttle_paused: settings.throttle_paused,
      start_date_timestamp: settings.start_date_timestamp,
    };
    const { error } = await supabase
      .from('user_settings')
      .upsert(row, { onConflict: 'user_id' });
    if (error) throw error;
  }

  await database.sync_outbox.bulkDelete(processedKeys);
  return processedKeys.length;
}

export async function hydrateAndSyncWithCloud(
  userId: string,
  database: HeritageMandarinDB = db
): Promise<void> {
  if (!supabase) return;

  // Flush any pending local deletions/updates first so deleted local state isn't resurrected
  await flushSyncOutbox(userId, database);

  // Pull remote state
  const { data: remoteProgressData, error: progressErr } = await supabase
    .from('card_progress')
    .select('*')
    .eq('user_id', userId);
  if (progressErr) throw progressErr;

  const remoteProgress = ((remoteProgressData ?? []) as RemoteCardProgressRow[]).map(
    fromRemoteProgress
  );
  const remoteLogs = await fetchAllRemoteLogs(userId);

  const { data: remoteSettingsData, error: settingsErr } = await supabase
    .from('user_settings')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (settingsErr) throw settingsErr;

  const localProgress = await database.card_progress.toArray();
  const localLogs = await database.review_logs.toArray();
  const localSettings = await ensureDefaultSettings(database);

  const progressMerge = mergeProgressRecords(localProgress, remoteProgress);
  const logsMerge = mergeReviewLogs(localLogs, remoteLogs);

  await database.transaction(
    'rw',
    database.card_progress,
    database.review_logs,
    database.settings,
    database.sync_outbox,
    async () => {
      if (progressMerge.toWriteLocal.length > 0) {
        await database.card_progress.bulkPut(progressMerge.toWriteLocal);
      }
      if (logsMerge.toWriteLocal.length > 0) {
        await database.review_logs.bulkPut(logsMerge.toWriteLocal);
      }

      if (remoteSettingsData) {
        const rs = remoteSettingsData as RemoteSettingsRow;
        const mergedSettings: UserSettings = {
          id: 'default',
          daily_new_cap:
            localLogs.length === 0 ? rs.daily_new_cap : localSettings.daily_new_cap,
          throttle_paused:
            localLogs.length === 0 ? rs.throttle_paused : localSettings.throttle_paused,
          start_date_timestamp: Math.min(
            localSettings.start_date_timestamp,
            Number(rs.start_date_timestamp)
          ),
        };
        await database.settings.put(mergedSettings);
      } else {
        await enqueueSyncOp('user_settings', 'default', 'upsert', database);
      }

      const outboxBatch: SyncOutboxItem[] = [];
      const now = Date.now();
      for (const p of progressMerge.toPushRemote) {
        outboxBatch.push({
          key: `card_progress:${p.card_id}`,
          table_name: 'card_progress',
          record_id: p.card_id,
          op: 'upsert',
          created_at: now,
        });
      }
      for (const l of logsMerge.toPushRemote) {
        outboxBatch.push({
          key: `review_logs:${l.id}`,
          table_name: 'review_logs',
          record_id: l.id,
          op: 'upsert',
          created_at: now,
        });
      }
      if (outboxBatch.length > 0) {
        await database.sync_outbox.bulkPut(outboxBatch);
      }
    }
  );

  // Push any local-only or local-newer records back to Supabase
  await flushSyncOutbox(userId, database);
}
