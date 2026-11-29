import { Router, Request, Response } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { db, QueueRecord, ClipRecord, ChannelRecord } from '../db/index.js';
import { SchedulerService } from '../services/scheduler.js';

export const scheduleRouter = Router();

/**
 * GET /api/schedule - Get queue of scheduled, posting, posted, and failed clips
 */
scheduleRouter.get('/', async (_req: Request, res: Response) => {
  try {
    const queue = await db.all(`
      SELECT
        q.*,
        c.title as clip_title,
        c.virality_score,
        c.hook_line,
        c.thumbnail_path,
        c.video_path,
        ch.title as channel_title,
        ch.avatar_url as channel_avatar,
        ch.status as channel_status
      FROM schedule_queue q
      JOIN clips c ON q.clip_id = c.id
      JOIN channels ch ON q.channel_id = ch.id
      ORDER BY
        CASE q.status
          WHEN 'posting' THEN 1
          WHEN 'scheduled' THEN 2
          WHEN 'failed' THEN 3
          WHEN 'posted' THEN 4
        END,
        q.scheduled_time ASC
    `);

    res.json({ success: true, data: queue });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/schedule - Schedule a specific approved clip
 */
scheduleRouter.post('/', async (req: Request, res: Response) => {
  const { clip_id, channel_id, scheduled_time, ai_disclosure } = req.body;

  if (!clip_id || !channel_id || !scheduled_time) {
    return res.status(400).json({ success: false, error: 'clip_id, channel_id, and scheduled_time are required' });
  }

  // Validate clip
  const clip = await db.get<ClipRecord>('SELECT * FROM clips WHERE id = ?', clip_id);
  if (!clip) return res.status(404).json({ success: false, error: 'Clip not found' });

  // Validate channel
  const channel = await db.get<ChannelRecord>('SELECT * FROM channels WHERE id = ?', channel_id);
  if (!channel) return res.status(404).json({ success: false, error: 'Channel not found' });

  // Validate date & 07:00-22:00 IST / 3h spacing
  const dateObj = new Date(scheduled_time);
  if (isNaN(dateObj.getTime())) {
    return res.status(400).json({ success: false, error: 'Invalid scheduled_time format' });
  }
  const validation = await SchedulerService.validateScheduleSlot(channel_id, dateObj);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.reason });
  }

  const id = uuidv4();
  const now = new Date().toISOString();

  try {
    await db.transaction(async (tx) => {
      await tx.run("UPDATE clips SET status = 'approved', updated_at = ? WHERE id = ?", now, clip_id);
      await tx.run(`
        INSERT INTO schedule_queue (id, clip_id, channel_id, scheduled_time, status, retry_count, ai_disclosure, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'scheduled', 0, ?, ?, ?)
      `, id, clip_id, channel_id, dateObj.toISOString(), ai_disclosure ? 1 : 0, now, now);
    });

    const created = await db.get('SELECT * FROM schedule_queue WHERE id = ?', id);
    res.status(201).json({ success: true, data: created });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/schedule/auto - Auto-schedule all approved clips (spread 1-2 per day)
 * Supports optional project_id filter to schedule from a specific project
 */
scheduleRouter.post('/auto', async (req: Request, res: Response) => {
  const { channel_id, clips_per_day, project_id } = req.body;

  if (!channel_id) {
    return res.status(400).json({ success: false, error: 'channel_id is required' });
  }

  const channel = await db.get('SELECT * FROM channels WHERE id = ?', channel_id);
  if (!channel) {
    return res.status(404).json({ success: false, error: 'Channel not found' });
  }

  try {
    const result = await SchedulerService.autoScheduleApproved(
      channel_id,
      clips_per_day ? parseInt(clips_per_day, 10) : 2,
      project_id
    );
    res.json({
      success: true,
      message: `Auto-scheduled ${result.scheduledCount} approved clips.`,
      scheduledCount: result.scheduledCount
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/schedule/:id/retry - Immediately retry a failed upload
 */
scheduleRouter.post('/:id/retry', async (req: Request, res: Response) => {
  const id = req.params.id;

  try {
    const item = await db.get<QueueRecord & {
      video_path: string;
      thumbnail_path: string | null;
      clip_title: string;
      caption: string | null;
      hashtags: string | null;
    }>(`
      SELECT q.*, c.video_path, c.thumbnail_path, c.title as clip_title, c.caption, c.hashtags
      FROM schedule_queue q
      JOIN clips c ON q.clip_id = c.id
      WHERE q.id = ?
    `, id);

    if (!item) {
      return res.status(404).json({ success: false, error: 'Queue item not found' });
    }

    // Reset retry count and schedule immediately
    const now = new Date().toISOString();
    await db.run("UPDATE schedule_queue SET status = 'scheduled', scheduled_time = ?, retry_count = 0, error_message = null, updated_at = ? WHERE id = ?",
      now, now, id);

    // Trigger process in background immediately
    setImmediate(() => {
      SchedulerService.processDuePosts().catch(console.error);
    });

    res.json({ success: true, message: 'Upload retry triggered.' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/schedule/sync - Restore schedule queue from client vault across container redeployments
 */
scheduleRouter.post('/sync', async (req: Request, res: Response) => {
  const { queue } = req.body;
  if (!Array.isArray(queue) || queue.length === 0) {
    return res.json({ success: true, synced: 0 });
  }

  const now = new Date().toISOString();
  let synced = 0;

  for (const item of queue) {
    if (!item.id || !item.clip_id || !item.channel_id) continue;
    try {
      const existing = await db.get('SELECT id FROM schedule_queue WHERE id = ?', item.id);
      if (!existing) {
        // Ensure dummy clip exists if missing so foreign key constraint passes
        const clipExists = await db.get('SELECT id FROM clips WHERE id = ?', item.clip_id);
        if (!clipExists) {
          await db.run(`
            INSERT INTO clips (id, project_id, title, status, start_time, end_time, duration, created_at, updated_at)
            VALUES (?, 'restored', ?, 'approved', 0, 30, 30, ?, ?)
          `, item.clip_id, item.clip_title || 'Restored Clip', now, now);
        }

        await db.run(`
          INSERT INTO schedule_queue (id, clip_id, channel_id, scheduled_time, status, youtube_video_id, retry_count, error_message, posted_at, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
          item.id,
          item.clip_id,
          item.channel_id,
          item.scheduled_time || now,
          item.status || 'scheduled',
          item.youtube_video_id || null,
          item.retry_count || 0,
          item.error_message || null,
          item.posted_at || null,
          item.created_at || now,
          item.updated_at || now
        );
        synced++;
      }
    } catch (err: any) {
      console.warn('Queue sync error:', err.message);
    }
  }

  res.json({ success: true, synced });
});

/**
 * DELETE /api/schedule/:id - Cancel/remove from queue
 */
scheduleRouter.delete('/:id', async (req: Request, res: Response) => {
  try {
    await db.run('DELETE FROM schedule_queue WHERE id = ?', req.params.id);
    res.json({ success: true, message: 'Queue item deleted' });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});
