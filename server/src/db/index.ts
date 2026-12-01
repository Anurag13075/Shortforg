import fs from 'fs';
import os from 'os';
import path from 'path';
import pg from 'pg';
import { v4 as uuidv4 } from 'uuid';
import { CONFIG } from '../config.js';

export const CONTAINER_ID = `${os.hostname()}-${process.pid}-${uuidv4().slice(0, 6)}`;

export interface DbClient {
  get<T = any>(sql: string, ...params: any[]): Promise<T | undefined>;
  all<T = any>(sql: string, ...params: any[]): Promise<T[]>;
  run(sql: string, ...params: any[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
}

/**
 * Convert SQLite-style `?` placeholders to Postgres `$1, $2, ...`
 * (skips `?` inside single-quoted string literals)
 */
function toPgParams(sql: string): string {
  let idx = 0;
  let inSingleQuote = false;
  let out = '';
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && sql[i - 1] !== '\\') {
      inSingleQuote = !inSingleQuote;
      out += ch;
    } else if (ch === '?' && !inSingleQuote) {
      idx += 1;
      out += `$${idx}`;
    } else {
      out += ch;
    }
  }
  return out;
}

let pgPool: pg.Pool | null = null;
let sqliteDb: any = null;
let usingPostgres = false;

export function isPostgresActive(): boolean {
  return usingPostgres;
}

if (CONFIG.DATABASE_URL) {
  pgPool = new pg.Pool({
    connectionString: CONFIG.DATABASE_URL,
    max: 10,
    idleTimeoutMillis: 30000
  });
  await pgPool.query('SELECT 1');
  usingPostgres = true;
  console.log(`🐘 Connected to PostgreSQL (container: ${CONTAINER_ID})`);
} else {
  const { default: Database } = await import('better-sqlite3');
  const dir = path.dirname(CONFIG.DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  sqliteDb = new Database(CONFIG.DB_PATH);
  sqliteDb.pragma('journal_mode = WAL');
  sqliteDb.pragma('foreign_keys = ON');
  console.log(`📁 Connected to local SQLite (${CONFIG.DB_PATH}, container: ${CONTAINER_ID})`);
}

function makePgClient(runner: { query: (sql: string, params?: any[]) => Promise<pg.QueryResult> }): DbClient {
  return {
    async get<T = any>(sql: string, ...params: any[]): Promise<T | undefined> {
      const res = await runner.query(toPgParams(sql), params);
      return res.rows[0] as T | undefined;
    },
    async all<T = any>(sql: string, ...params: any[]): Promise<T[]> {
      const res = await runner.query(toPgParams(sql), params);
      return res.rows as T[];
    },
    async run(sql: string, ...params: any[]): Promise<{ changes: number }> {
      const res = await runner.query(toPgParams(sql), params);
      return { changes: res.rowCount ?? 0 };
    },
    async exec(sql: string): Promise<void> {
      await runner.query(sql);
    }
  };
}

function makeSqliteClient(conn: any): DbClient {
  return {
    async get<T = any>(sql: string, ...params: any[]): Promise<T | undefined> {
      return conn.prepare(sql).get(...params) as T | undefined;
    },
    async all<T = any>(sql: string, ...params: any[]): Promise<T[]> {
      return conn.prepare(sql).all(...params) as T[];
    },
    async run(sql: string, ...params: any[]): Promise<{ changes: number }> {
      const info = conn.prepare(sql).run(...params);
      return { changes: info.changes ?? 0 };
    },
    async exec(sql: string): Promise<void> {
      conn.exec(sql);
    }
  };
}

const baseClient: DbClient = usingPostgres ? makePgClient(pgPool!) : makeSqliteClient(sqliteDb);

export const db: DbClient & {
  transaction: <T>(fn: (tx: DbClient) => Promise<T>) => Promise<T>;
} = {
  ...baseClient,
  async transaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
    if (usingPostgres && pgPool) {
      const client = await pgPool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn(makePgClient(client));
        await client.query('COMMIT');
        return result;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    } else {
      sqliteDb.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(makeSqliteClient(sqliteDb));
        sqliteDb.exec('COMMIT');
        return result;
      } catch (err) {
        sqliteDb.exec('ROLLBACK');
        throw err;
      }
    }
  }
};

export async function initDatabase(): Promise<void> {
  const schemaStatements = [
    `CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      youtube_url TEXT NOT NULL,
      title TEXT,
      duration REAL DEFAULT 0,
      source_video_path TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      progress INTEGER DEFAULT 0,
      stage_message TEXT DEFAULT 'Initializing...',
      error_message TEXT,
      niche TEXT DEFAULT 'high_energy',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS channels (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      avatar_url TEXT,
      access_token TEXT NOT NULL,
      refresh_token TEXT NOT NULL,
      token_expiry BIGINT,
      status TEXT DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS clips (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      caption TEXT,
      hashtags TEXT,
      hook_line TEXT,
      virality_score INTEGER DEFAULT 0,
      reason TEXT,
      start_time REAL NOT NULL,
      end_time REAL NOT NULL,
      duration REAL NOT NULL,
      video_path TEXT,
      thumbnail_path TEXT,
      crop_offset_x REAL DEFAULT 0.5,
      caption_preset TEXT DEFAULT 'hormozi_gold',
      caption_active_color TEXT DEFAULT '#FFE600',
      caption_base_color TEXT DEFAULT '#FFFFFF',
      words_per_burst INTEGER DEFAULT 2,
      title_options TEXT,
      words_json TEXT,
      caption_options TEXT,
      layout TEXT DEFAULT 'blur_bg',
      hook_overlay INTEGER DEFAULT 1,
      error_message TEXT,
      assigned_channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS schedule_queue (
      id TEXT PRIMARY KEY,
      clip_id TEXT NOT NULL REFERENCES clips(id) ON DELETE CASCADE,
      channel_id TEXT NOT NULL REFERENCES channels(id) ON DELETE CASCADE,
      scheduled_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'scheduled',
      retry_count INTEGER DEFAULT 0,
      youtube_video_id TEXT,
      privacy_status TEXT,
      ai_disclosure INTEGER DEFAULT 0,
      error_message TEXT,
      posted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS longform_projects (
      id TEXT PRIMARY KEY,
      title TEXT,
      topic TEXT NOT NULL,
      source_urls TEXT NOT NULL,
      target_duration INTEGER DEFAULT 600,
      actual_duration REAL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      progress INTEGER DEFAULT 0,
      stage_message TEXT DEFAULT 'Initializing...',
      error_message TEXT,
      chapters TEXT,
      script_outline TEXT,
      description TEXT,
      narrator_enabled INTEGER DEFAULT 1,
      narrator_voice TEXT DEFAULT 'en-US-AndrewMultilingualNeural',
      video_path TEXT,
      thumbnail_path TEXT,
      assigned_channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
      scheduled_time TEXT,
      schedule_status TEXT DEFAULT 'none',
      youtube_video_id TEXT,
      privacy_status TEXT,
      ai_disclosure INTEGER DEFAULT 0,
      posted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL,
      stage TEXT NOT NULL DEFAULT 'queued',
      status TEXT NOT NULL DEFAULT 'queued',
      payload TEXT NOT NULL DEFAULT '{}',
      attempts INTEGER NOT NULL DEFAULT 0,
      error TEXT,
      progress INTEGER NOT NULL DEFAULT 0,
      stage_message TEXT DEFAULT 'Queued...',
      logs TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS instance_heartbeats (
      container_id TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      started_at TEXT NOT NULL,
      last_heartbeat TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS script_projects (
      id TEXT PRIMARY KEY,
      topic TEXT NOT NULL,
      selected_angle TEXT,
      candidates_json TEXT,
      facts_json TEXT,
      my_takes_json TEXT,
      outline_json TEXT,
      beats_json TEXT,
      title TEXT,
      description TEXT,
      tags_json TEXT,
      pinned_comment TEXT,
      style_seed TEXT,
      structure_signature TEXT,
      voice_provider TEXT DEFAULT 'edge_tts',
      voice_id TEXT DEFAULT 'en-US-AndrewMultilingualNeural',
      voice_audio_path TEXT,
      word_timestamps_json TEXT,
      video_path TEXT,
      thumbnail_variants_json TEXT,
      qc_report_json TEXT,
      ai_disclosure INTEGER DEFAULT 0,
      assigned_channel_id TEXT REFERENCES channels(id) ON DELETE SET NULL,
      scheduled_time TEXT,
      schedule_status TEXT DEFAULT 'none',
      youtube_video_id TEXT,
      privacy_status TEXT,
      posted_at TEXT,
      status TEXT NOT NULL DEFAULT 'idea',
      approved_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS learn_lessons (
      id TEXT PRIMARY KEY,
      project_id TEXT,
      project_type TEXT DEFAULT 'script_studio',
      drop_timestamp REAL,
      beat_index INTEGER,
      pattern TEXT NOT NULL,
      lesson TEXT NOT NULL,
      metrics_json TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS footage_vault (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      tags TEXT NOT NULL,
      source_url TEXT,
      media_type TEXT NOT NULL DEFAULT 'video',
      file_path TEXT NOT NULL,
      duration REAL DEFAULT 4,
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    )`
  ];

  for (const stmt of schemaStatements) {
    await db.exec(stmt);
  }

  // Safe additive column migrations for existing Postgres/SQLite databases
  const alterStatements = [
    "ALTER TABLE projects ADD COLUMN niche TEXT DEFAULT 'high_energy'",
    'ALTER TABLE clips ADD COLUMN words_json TEXT',
    "ALTER TABLE clips ADD COLUMN caption_preset TEXT DEFAULT 'hormozi_gold'",
    "ALTER TABLE clips ADD COLUMN caption_active_color TEXT DEFAULT '#FFE600'",
    "ALTER TABLE clips ADD COLUMN caption_base_color TEXT DEFAULT '#FFFFFF'",
    'ALTER TABLE clips ADD COLUMN words_per_burst INTEGER DEFAULT 2',
    'ALTER TABLE clips ADD COLUMN title_options TEXT',
    'ALTER TABLE clips ADD COLUMN caption_options TEXT',
    "ALTER TABLE clips ADD COLUMN layout TEXT DEFAULT 'blur_bg'",
    'ALTER TABLE clips ADD COLUMN hook_overlay INTEGER DEFAULT 1',
    'ALTER TABLE clips ADD COLUMN error_message TEXT',
    'ALTER TABLE schedule_queue ADD COLUMN privacy_status TEXT',
    'ALTER TABLE schedule_queue ADD COLUMN ai_disclosure INTEGER DEFAULT 0',
    'ALTER TABLE longform_projects ADD COLUMN scheduled_time TEXT',
    "ALTER TABLE longform_projects ADD COLUMN schedule_status TEXT DEFAULT 'none'",
    'ALTER TABLE longform_projects ADD COLUMN youtube_video_id TEXT',
    'ALTER TABLE longform_projects ADD COLUMN privacy_status TEXT',
    'ALTER TABLE longform_projects ADD COLUMN ai_disclosure INTEGER DEFAULT 0',
    'ALTER TABLE longform_projects ADD COLUMN posted_at TEXT',
    'ALTER TABLE longform_projects ADD COLUMN description TEXT',
    'ALTER TABLE longform_projects ADD COLUMN narrator_enabled INTEGER DEFAULT 1',
    "ALTER TABLE longform_projects ADD COLUMN narrator_voice TEXT DEFAULT 'en-US-AndrewMultilingualNeural'"
  ];

  for (const alter of alterStatements) {
    try {
      await db.exec(alter);
    } catch {
      // Column already exists
    }
  }

  // One-time migration from legacy app_sqlite_snapshot BYTEA table if real tables are empty
  if (usingPostgres && pgPool) {
    await migrateLegacySqliteSnapshotIfNeeded();
  }

  // Recover any mid-flight posting/rendering rows after restart
  const now = new Date().toISOString();
  try {
    await db.run("UPDATE schedule_queue SET status = 'scheduled', updated_at = ? WHERE status = 'posting'", now);
    await db.run("UPDATE longform_projects SET schedule_status = 'scheduled', updated_at = ? WHERE schedule_status = 'posting'", now);
    await db.run("UPDATE script_projects SET schedule_status = 'scheduled', updated_at = ? WHERE schedule_status = 'posting'", now);
    await db.run("UPDATE projects SET status = 'failed', error_message = 'Interrupted by server restart — click Retry to resume.', updated_at = ? WHERE status IN ('downloading', 'transcribing', 'analyzing', 'rendering')", now);
    await db.run("UPDATE longform_projects SET status = 'failed', error_message = 'Interrupted by server restart — click Retry to resume.', updated_at = ? WHERE status IN ('downloading', 'transcribing', 'scripting', 'rendering')", now);
    await db.run("UPDATE clips SET status = 'draft', updated_at = ? WHERE status = 'rendering'", now);
  } catch {}
}

async function migrateLegacySqliteSnapshotIfNeeded(): Promise<void> {
  if (!pgPool) return;
  try {
    const mig = await db.get<{ version: number }>('SELECT version FROM schema_migrations WHERE version = 1');
    if (mig) return;

    const snapCheck = await pgPool.query(
      "SELECT to_regclass('public.app_sqlite_snapshot') AS tbl"
    );
    if (!snapCheck.rows[0]?.tbl) {
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?) ON CONFLICT DO NOTHING', new Date().toISOString());
      return;
    }

    const existingChannels = await db.get<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM channels');
    const existingProjects = await db.get<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM projects');
    const existingLf = await db.get<{ cnt: string | number }>('SELECT COUNT(*) AS cnt FROM longform_projects');
    if (Number(existingChannels?.cnt || 0) > 0 || Number(existingProjects?.cnt || 0) > 0 || Number(existingLf?.cnt || 0) > 0) {
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?) ON CONFLICT DO NOTHING', new Date().toISOString());
      return;
    }

    const snap = await pgPool.query('SELECT db_bytes FROM app_sqlite_snapshot WHERE id = 1');
    const bytes: Buffer | undefined = snap.rows[0]?.db_bytes;
    if (!bytes || bytes.length < 100) {
      await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?) ON CONFLICT DO NOTHING', new Date().toISOString());
      return;
    }

    const tmpFile = path.join(os.tmpdir(), `sf_migrate_${Date.now()}.db`);
    fs.writeFileSync(tmpFile, bytes);
    try {
      const { default: Database } = await import('better-sqlite3');
      const legacy = new Database(tmpFile, { readonly: true });

      const copyTable = async (table: string, cols: string[]) => {
        try {
          const rows = legacy.prepare(`SELECT ${cols.join(',')} FROM ${table}`).all() as any[];
          const placeholders = cols.map(() => '?').join(',');
          for (const r of rows) {
            await db.run(
              `INSERT INTO ${table} (${cols.join(',')}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
              ...cols.map((c) => (r[c] === undefined ? null : r[c]))
            );
          }
        } catch {}
      };

      await copyTable('channels', ['id', 'title', 'avatar_url', 'access_token', 'refresh_token', 'expiry_date', 'created_at', 'updated_at']);
      await copyTable('projects', ['id', 'youtube_url', 'title', 'duration', 'source_video_path', 'status', 'progress', 'stage_message', 'error_message', 'niche', 'created_at', 'updated_at']);
      await copyTable('clips', ['id', 'project_id', 'title', 'caption', 'hashtags', 'hook_line', 'virality_score', 'reason', 'start_time', 'end_time', 'duration', 'video_path', 'thumbnail_path', 'crop_offset_x', 'words_json', 'caption_options', 'layout', 'hook_overlay', 'error_message', 'assigned_channel_id', 'status', 'created_at', 'updated_at']);
      await copyTable('schedule_queue', ['id', 'clip_id', 'channel_id', 'scheduled_time', 'status', 'youtube_video_id', 'error_message', 'posted_at', 'created_at', 'updated_at']);
      await copyTable('longform_projects', ['id', 'title', 'topic', 'source_urls', 'target_duration', 'actual_duration', 'status', 'progress', 'stage_message', 'error_message', 'chapters', 'script_outline', 'description', 'narrator_enabled', 'narrator_voice', 'video_path', 'thumbnail_path', 'assigned_channel_id', 'scheduled_time', 'schedule_status', 'youtube_video_id', 'posted_at', 'created_at', 'updated_at']);

      legacy.close();
      console.log('🐘 Migrated legacy app_sqlite_snapshot into native PostgreSQL tables!');
    } finally {
      try { fs.unlinkSync(tmpFile); } catch {}
    }

    await db.run('INSERT INTO schema_migrations (version, applied_at) VALUES (1, ?) ON CONFLICT DO NOTHING', new Date().toISOString());
  } catch (err: any) {
    console.warn('Legacy snapshot migration warning:', err.message);
  }
}

export async function registerHeartbeat(role: 'web' | 'worker'): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db.run(
      `INSERT INTO instance_heartbeats (container_id, role, started_at, last_heartbeat)
       VALUES (?, ?, ?, ?)
       ON CONFLICT (container_id) DO UPDATE SET last_heartbeat = EXCLUDED.last_heartbeat`,
      CONTAINER_ID, role, now, now
    );
  } catch {}
}

export async function getLiveInstances(withinSeconds: number = 45): Promise<Array<{ container_id: string; role: string; started_at: string; last_heartbeat: string }>> {
  const cutoff = new Date(Date.now() - withinSeconds * 1000).toISOString();
  try {
    return await db.all(
      'SELECT container_id, role, started_at, last_heartbeat FROM instance_heartbeats WHERE last_heartbeat >= ? ORDER BY last_heartbeat DESC',
      cutoff
    );
  } catch {
    return [];
  }
}

export async function hasAnotherLiveInstance(role: 'web' | 'worker'): Promise<boolean> {
  const cutoff = new Date(Date.now() - 30 * 1000).toISOString();
  try {
    const other = await db.get<{ container_id: string }>(
      'SELECT container_id FROM instance_heartbeats WHERE role = ? AND container_id != ? AND last_heartbeat >= ?',
      role, CONTAINER_ID, cutoff
    );
    return Boolean(other);
  } catch {
    return false;
  }
}

export interface ProjectRecord {
  id: string;
  youtube_url: string;
  title: string | null;
  duration: number;
  source_video_path: string | null;
  status: 'pending' | 'downloading' | 'transcribing' | 'analyzing' | 'rendering' | 'completed' | 'failed' | 'asset_missing';
  progress: number;
  stage_message: string;
  error_message: string | null;
  niche?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClipRecord {
  id: string;
  project_id: string;
  title: string;
  caption: string | null;
  hashtags: string | null;
  hook_line: string | null;
  virality_score: number;
  reason: string | null;
  start_time: number;
  end_time: number;
  duration: number;
  video_path: string | null;
  thumbnail_path: string | null;
  crop_offset_x: number;
  words_json: string | null;
  caption_options?: string | null;
  layout?: string | null;
  hook_overlay?: number;
  error_message?: string | null;
  assigned_channel_id: string | null;
  status: 'draft' | 'rendered' | 'scheduled' | 'posted' | 'failed' | 'rendering' | 'asset_missing';
  created_at: string;
  updated_at: string;
}

export interface ChannelRecord {
  id: string;
  title: string;
  avatar_url: string | null;
  access_token: string;
  refresh_token: string;
  token_expiry: number | null;
  status?: string;
  created_at: string;
  updated_at: string;
}

export interface ScheduleQueueRecord {
  id: string;
  clip_id: string;
  channel_id: string;
  scheduled_time: string;
  status: 'scheduled' | 'posting' | 'posted' | 'failed';
  retry_count?: number;
  youtube_video_id: string | null;
  privacy_status?: string | null;
  ai_disclosure?: number;
  error_message: string | null;
  posted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type QueueRecord = ScheduleQueueRecord;

export interface LongformChapter {
  id: string;
  title: string;
  source_index: number;
  source_url: string;
  source_title: string;
  start_time: number;
  end_time: number;
  duration: number;
  hook_text?: string;
  summary?: string;
  commentary?: string;
  intro_narration?: string;
  bridge_narration?: string;
  outro_narration?: string;
  order: number;
}

export interface LongformProjectRecord {
  id: string;
  title: string | null;
  topic: string;
  source_urls: string;
  target_duration: number;
  actual_duration: number;
  status: 'pending' | 'downloading' | 'transcribing' | 'scripting' | 'rendering' | 'completed' | 'failed' | 'asset_missing';
  progress: number;
  stage_message: string;
  error_message: string | null;
  chapters: string | null;
  script_outline: string | null;
  description?: string | null;
  narrator_enabled?: number;
  narrator_voice?: string | null;
  video_path: string | null;
  thumbnail_path: string | null;
  assigned_channel_id: string | null;
  scheduled_time?: string | null;
  schedule_status?: 'none' | 'scheduled' | 'posting' | 'posted' | 'failed';
  youtube_video_id?: string | null;
  privacy_status?: string | null;
  ai_disclosure?: number;
  posted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobRecord {
  id: string;
  type: 'script_render' | 'script_autopilot' | 'short_render' | 'longform_legacy' | 'shorts_project';
  stage: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  payload: string;
  attempts: number;
  error: string | null;
  progress: number;
  stage_message: string | null;
  logs: string;
  created_at: string;
  updated_at: string;
}

export interface ScriptProjectRecord {
  id: string;
  topic: string;
  selected_angle: string | null;
  candidates_json: string | null;
  facts_json: string | null;
  my_takes_json: string | null;
  outline_json: string | null;
  beats_json: string | null;
  title: string | null;
  description: string | null;
  tags_json: string | null;
  pinned_comment: string | null;
  style_seed: string | null;
  structure_signature: string | null;
  voice_provider: string;
  voice_id: string;
  voice_audio_path: string | null;
  word_timestamps_json: string | null;
  video_path: string | null;
  thumbnail_variants_json: string | null;
  qc_report_json: string | null;
  ai_disclosure: number;
  assigned_channel_id: string | null;
  scheduled_time: string | null;
  schedule_status: 'none' | 'scheduled' | 'posting' | 'posted' | 'failed';
  youtube_video_id: string | null;
  privacy_status: string | null;
  posted_at: string | null;
  status: 'idea' | 'research' | 'my_take' | 'outline' | 'script' | 'approved' | 'voice' | 'rendering' | 'qc_failed' | 'completed' | 'failed' | 'asset_missing';
  approved_at: string | null;
  created_at: string;
  updated_at: string;
}
