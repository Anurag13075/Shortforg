import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { CONFIG } from '../config.js';
import { db, JobRecord } from '../db/index.js';
import { ObjectStorageService } from './objectStorage.js';

export type JobHandler = (job: JobRecord) => Promise<void>;

const handlers = new Map<string, JobHandler>();
let workerRunning = false;
let workerLoopTimer: NodeJS.Timeout | null = null;

export class JobService {
  static registerHandler(type: JobRecord['type'], handler: JobHandler) {
    handlers.set(type, handler);
  }

  static async enqueue(
    type: JobRecord['type'],
    payload: Record<string, any>,
    initialStage: string = 'queued'
  ): Promise<JobRecord> {
    const id = uuidv4();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO jobs (id, type, stage, status, payload, attempts, progress, stage_message, logs, created_at, updated_at)
       VALUES (?, ?, ?, 'queued', ?, 0, 0, 'Queued for worker...', '[]', ?, ?)`,
      id,
      type,
      initialStage,
      JSON.stringify(payload),
      now,
      now
    );
    const job = await db.get<JobRecord>('SELECT * FROM jobs WHERE id = ?', id);
    setImmediate(() => this.tickWorker().catch(() => {}));
    return job!;
  }

  static async updateJob(
    jobId: string,
    fields: Partial<{ stage: string; status: JobRecord['status']; progress: number; stage_message: string; error: string | null }>
  ): Promise<void> {
    const sets: string[] = [];
    const values: any[] = [];
    if (fields.stage !== undefined) { sets.push('stage = ?'); values.push(fields.stage); }
    if (fields.status !== undefined) { sets.push('status = ?'); values.push(fields.status); }
    if (fields.progress !== undefined) { sets.push('progress = ?'); values.push(Math.round(fields.progress)); }
    if (fields.stage_message !== undefined) { sets.push('stage_message = ?'); values.push(fields.stage_message); }
    if (fields.error !== undefined) { sets.push('error = ?'); values.push(fields.error); }
    sets.push('updated_at = ?');
    values.push(new Date().toISOString());
    values.push(jobId);
    await db.run(`UPDATE jobs SET ${sets.join(', ')} WHERE id = ?`, ...values);
  }

  static async appendLog(jobId: string, level: 'info' | 'warn' | 'error' | 'success', message: string): Promise<void> {
    const row = await db.get<{ logs: string }>('SELECT logs FROM jobs WHERE id = ?', jobId);
    if (!row) return;
    let list: Array<{ timestamp: string; level: string; message: string }> = [];
    try { list = JSON.parse(row.logs || '[]'); } catch {}
    list.push({
      timestamp: new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false }),
      level,
      message
    });
    if (list.length > 200) list = list.slice(-200);
    await db.run('UPDATE jobs SET logs = ?, updated_at = ? WHERE id = ?', JSON.stringify(list), new Date().toISOString(), jobId);
  }

  static async getJob(jobId: string): Promise<JobRecord | undefined> {
    return db.get<JobRecord>('SELECT * FROM jobs WHERE id = ?', jobId);
  }

  static async getLatestJobForTarget(targetId: string): Promise<JobRecord | undefined> {
    const all = await db.all<JobRecord>('SELECT * FROM jobs ORDER BY created_at DESC LIMIT 50');
    return all.find((j) => {
      try {
        const p = JSON.parse(j.payload || '{}');
        return p.projectId === targetId || p.scriptProjectId === targetId || p.clipId === targetId;
      } catch {
        return false;
      }
    });
  }

  /**
   * Recover any job left in 'running' state on boot and start the concurrency-1 worker loop
   */
  static async startWorkerLoop(): Promise<void> {
    await db.run(
      "UPDATE jobs SET status = 'queued', stage_message = 'Resuming after restart...', updated_at = ? WHERE status = 'running'",
      new Date().toISOString()
    );
    if (workerLoopTimer) return;
    workerLoopTimer = setInterval(() => {
      this.tickWorker().catch((err) => console.error('Worker tick error:', err.message));
    }, 3000);
    setImmediate(() => this.tickWorker().catch(() => {}));
    console.log('⚙️ DB-backed Job Worker loop started (concurrency: 1)');
  }

  static async tickWorker(): Promise<void> {
    if (workerRunning) return;
    workerRunning = true;
    try {
      const registeredTypes = Array.from(handlers.keys());
      if (registeredTypes.length === 0) return;

      const placeholders = registeredTypes.map(() => '?').join(', ');
      const next = await db.get<JobRecord>(
        `SELECT * FROM jobs WHERE status = 'queued' AND type IN (${placeholders}) ORDER BY created_at DESC LIMIT 1`,
        ...registeredTypes
      );
      if (!next) return;

      const handler = handlers.get(next.type);
      if (!handler) {
        await db.run(
          "UPDATE jobs SET status = 'failed', error = ?, stage_message = ?, updated_at = ? WHERE id = ?",
          `No handler registered for job type: ${next.type}`,
          `Unsupported job type: ${next.type}`,
          new Date().toISOString(),
          next.id
        );
        return;
      }

      await db.run(
        "UPDATE jobs SET status = 'running', attempts = attempts + 1, error = NULL, updated_at = ? WHERE id = ?",
        new Date().toISOString(),
        next.id
      );

      try {
        await handler(next);
        await db.run(
          "UPDATE jobs SET status = 'completed', progress = 100, updated_at = ? WHERE id = ?",
          new Date().toISOString(),
          next.id
        );
      } catch (err: any) {
        await db.run(
          "UPDATE jobs SET status = 'failed', error = ?, stage_message = ?, updated_at = ? WHERE id = ?",
          err.message || 'Unknown worker error',
          `Failed: ${err.message || 'Unknown error'}`,
          new Date().toISOString(),
          next.id
        );
        await this.appendLog(next.id, 'error', err.message || 'Unknown worker error');
      }
    } finally {
      workerRunning = false;
    }
  }

  /**
   * Startup & nightly asset integrity check: marks DB rows whose video files are gone as 'asset_missing'
   */
  static async runAssetIntegrityCheck(): Promise<{ checked: number; markedMissing: number }> {
    let checked = 0;
    let markedMissing = 0;
    const now = new Date().toISOString();

    const checkPath = async (storedPath: string | null): Promise<boolean> => {
      if (!storedPath) return false;
      if (ObjectStorageService.isS3Uri(storedPath)) {
        if (!ObjectStorageService.isEnabled()) return false;
        const key = ObjectStorageService.keyFromUri(storedPath);
        return Boolean(await ObjectStorageService.headObject(key).catch(() => false));
      }
      const full = path.isAbsolute(storedPath) ? storedPath : path.join(CONFIG.STORAGE_DIR, storedPath);
      return fs.existsSync(full);
    };

    try {
      const clips = await db.all<{ id: string; video_path: string | null }>(
        "SELECT id, video_path FROM clips WHERE status IN ('rendered', 'scheduled', 'posted') AND video_path IS NOT NULL"
      );
      for (const c of clips) {
        checked++;
        if (!(await checkPath(c.video_path))) {
          await db.run("UPDATE clips SET status = 'asset_missing', updated_at = ? WHERE id = ?", now, c.id);
          markedMissing++;
        }
      }

      const lf = await db.all<{ id: string; video_path: string | null }>(
        "SELECT id, video_path FROM longform_projects WHERE status = 'completed' AND video_path IS NOT NULL"
      );
      for (const p of lf) {
        checked++;
        if (!(await checkPath(p.video_path))) {
          await db.run("UPDATE longform_projects SET status = 'asset_missing', updated_at = ? WHERE id = ?", now, p.id);
          markedMissing++;
        }
      }

      const sp = await db.all<{ id: string; video_path: string | null }>(
        "SELECT id, video_path FROM script_projects WHERE status = 'completed' AND video_path IS NOT NULL"
      );
      for (const s of sp) {
        checked++;
        if (!(await checkPath(s.video_path))) {
          await db.run("UPDATE script_projects SET status = 'asset_missing', updated_at = ? WHERE id = ?", now, s.id);
          markedMissing++;
        }
      }
    } catch (err: any) {
      console.warn('Asset integrity check warning:', err.message);
    }

    return { checked, markedMissing };
  }
}
