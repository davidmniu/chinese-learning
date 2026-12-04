import Dexie, { type Table } from 'dexie';
import type {
  CardProgress,
  ReviewLog,
  SyncOutboxItem,
  SyncTableName,
  UserSettings,
} from '../types';

export class HeritageMandarinDB extends Dexie {
  card_progress!: Table<CardProgress, string>;
  review_logs!: Table<ReviewLog, string>;
  radical_progress!: Table<CardProgress, string>;
  radical_logs!: Table<ReviewLog, string>;
  settings!: Table<UserSettings, 'default'>;
  sync_outbox!: Table<SyncOutboxItem, string>;

  constructor(name = 'heritage-mandarin-srs') {
    super(name);
    this.version(1).stores({
      card_progress: 'card_id, status, due_timestamp, known_timestamp',
      review_logs: 'id, card_id, review_timestamp, rating',
      settings: 'id',
    });
    this.version(2).stores({
      card_progress: 'card_id, status, due_timestamp, known_timestamp',
      review_logs: 'id, card_id, review_timestamp, rating',
      settings: 'id',
      sync_outbox: 'key, table_name, op, created_at',
    });
    this.version(3).stores({
      card_progress: 'card_id, status, due_timestamp, known_timestamp',
      review_logs: 'id, card_id, review_timestamp, rating',
      radical_progress: 'card_id, status, due_timestamp, known_timestamp',
      radical_logs: 'id, card_id, review_timestamp, rating',
      settings: 'id',
      sync_outbox: 'key, table_name, op, created_at',
    });
  }
}

export const db = new HeritageMandarinDB();

export function getStartOfLocalDay(nowMs: number = Date.now()): number {
  const d = new Date(nowMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export async function ensureDefaultSettings(
  database: HeritageMandarinDB = db
): Promise<UserSettings> {
  const existing = await database.settings.get('default');
  if (existing) {
    if (existing.radical_daily_new_cap === undefined) {
      const updated: UserSettings = { ...existing, radical_daily_new_cap: 5 };
      await database.settings.put(updated);
      return updated;
    }
    return existing;
  }
  const initial: UserSettings = {
    id: 'default',
    daily_new_cap: 15,
    radical_daily_new_cap: 5,
    throttle_paused: false,
    start_date_timestamp: getStartOfLocalDay(),
  };
  await database.settings.put(initial);
  return initial;
}

export async function enqueueSyncOp(
  tableName: SyncTableName,
  recordId: string,
  op: 'upsert' | 'delete' = 'upsert',
  database: HeritageMandarinDB = db
): Promise<void> {
  const key = `${tableName}:${recordId}`;
  await database.sync_outbox.put({
    key,
    table_name: tableName,
    record_id: recordId,
    op,
    created_at: Date.now(),
  });
}
