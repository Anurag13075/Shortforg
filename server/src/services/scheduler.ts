import cron from 'node-cron';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { db, QueueRecord, ClipRecord, ProjectRecord, LongformProjectRecord, LongformChapter } from '../db/index.js';
import { YouTubeService } from './youtube.js';
import { downloadYouTubeVideo } from './downloader.js';
import { PipelineService } from './pipeline.js';
import { LongformPipelineService } from './longformPipeline.js';
import { ObjectStorageService } from './objectStorage.js';
import { CONFIG } from '../config.js';
import { v4 as uuidv4 } from 'uuid';

export class SchedulerService {
  private static isRunning = false;

  /**
   * Start the 1-minute cron worker for YouTube Shorts auto-posting
   */
  static startScheduler() {
    // Run every minute: * * * * *
    cron.schedule('* * * * *', async () => {
      if (this.isRunning) return;
      this.isRunning = true;
      try {
        await this.processDuePosts();
        await this.processDueLongformPosts();
      } catch (err: any) {
        console.error('Error in scheduler job:', err.message);
      } finally {
        this.isRunning = false;
      }
    });

    console.log('⏰ ShortsForge YouTube upload scheduler active (every 1 min).');
  }

  /**
   * Process all clips currently due for publication
   */
  static async processDuePosts() {
    const nowIso = new Date().toISOString();

    // Query pending posts that are due
    const dueItems = await db.all<QueueRecord & {
      video_path: string;
      thumbnail_path: string | null;
      clip_title: string;
      caption: string | null;
      hashtags: string | null;
    }>(`
      SELECT q.*, c.video_path, c.thumbnail_path, c.title as clip_title, c.caption, c.hashtags
      FROM schedule_queue q
      JOIN clips c ON q.clip_id = c.id
      WHERE q.status = 'scheduled' AND q.scheduled_time <= ?
      ORDER BY q.scheduled_time ASC
      LIMIT 5
    `, nowIso);

    for (const item of dueItems) {
      await this.uploadQueueItem(item);
    }
  }

  /**
   * Upload an individual queue item with retry logic (up to 3 times)
   */
  static async uploadQueueItem(item: QueueRecord & {
    video_path: string;
    thumbnail_path: string | null;
    clip_title: string;
    caption: string | null;
    hashtags: string | null;
  }) {
    const now = new Date().toISOString();

    // Mark as posting
    await db.run("UPDATE schedule_queue SET status = 'posting', updated_at = ? WHERE id = ?", now, item.id);

    try {
      let parsedHashtags: string[] = [];
      if (item.hashtags) {
        try {
          parsedHashtags = JSON.parse(item.hashtags);
        } catch {
          parsedHashtags = item.hashtags.split(',').map((s) => s.trim());
        }
      }

      let videoPath = item.video_path;
      let thumbnailPath = item.thumbnail_path;
      const tempFiles: string[] = [];

      if (ObjectStorageService.isS3Uri(videoPath)) {
        const tmpVid = path.join(os.tmpdir(), `sf_upload_${item.clip_id}_${Date.now()}.mp4`);
        await ObjectStorageService.downloadToFile(videoPath!, tmpVid);
        tempFiles.push(tmpVid);
        videoPath = tmpVid;
        if (ObjectStorageService.isS3Uri(thumbnailPath)) {
          const tmpThumb = path.join(os.tmpdir(), `sf_thumb_${item.clip_id}_${Date.now()}.jpg`);
          await ObjectStorageService.downloadToFile(thumbnailPath!, tmpThumb).catch(() => {});
          if (fs.existsSync(tmpThumb)) {
            tempFiles.push(tmpThumb);
            thumbnailPath = tmpThumb;
          } else {
            thumbnailPath = null;
          }
        }
      }

      // Auto-recover clip file if wiped by container restart/redeploy
      if (!videoPath || !fs.existsSync(videoPath)) {
        console.warn(`⚠️ Scheduled Short "${item.clip_title}" file missing on disk (${videoPath}). Attempting auto-recovery...`);
        const clip = await db.get<ClipRecord>('SELECT * FROM clips WHERE id = ?', item.clip_id);
        const project = clip ? await db.get<ProjectRecord>('SELECT * FROM projects WHERE id = ?', clip.project_id) : undefined;

        if (!clip || !project) {
          throw new Error('Clip or parent project not found in database.');
        }

        const projectDir = path.join(CONFIG.STORAGE_DIR, project.id);
        if (!fs.existsSync(projectDir)) {
          fs.mkdirSync(projectDir, { recursive: true });
        }

        // Re-download source video if also missing
        if (!project.source_video_path || !fs.existsSync(project.source_video_path)) {
          if (!project.youtube_url || project.youtube_url.startsWith('file://')) {
            throw new Error('Uploaded source video was lost on server restart. Please re-upload the video.');
          }
          console.log(`📥 Re-downloading source video for project "${project.title || project.id}" to recover scheduled Short...`);
          const dl = await downloadYouTubeVideo(project.youtube_url, projectDir);
          await db.run('UPDATE projects SET source_video_path = ?, updated_at = ? WHERE id = ?',
            dl.filePath, new Date().toISOString(), project.id);
        }

        // Re-render the clip & thumbnail
        console.log(`🎬 Re-rendering scheduled Short "${clip.title}"...`);
        const recoveredClip = await PipelineService.reRenderClip(clip.id);
        if (!recoveredClip.video_path) {
          throw new Error('Auto-recovery re-render did not produce a valid video file.');
        }
        if (ObjectStorageService.isS3Uri(recoveredClip.video_path)) {
          const tmpVid = path.join(os.tmpdir(), `sf_rec_${clip.id}_${Date.now()}.mp4`);
          await ObjectStorageService.downloadToFile(recoveredClip.video_path, tmpVid);
          tempFiles.push(tmpVid);
          videoPath = tmpVid;
          thumbnailPath = null;
          if (ObjectStorageService.isS3Uri(recoveredClip.thumbnail_path)) {
            const tmpThumb = path.join(os.tmpdir(), `sf_recthumb_${clip.id}_${Date.now()}.jpg`);
            await ObjectStorageService.downloadToFile(recoveredClip.thumbnail_path!, tmpThumb).catch(() => {});
            if (fs.existsSync(tmpThumb)) {
              tempFiles.push(tmpThumb);
              thumbnailPath = tmpThumb;
            }
          }
        } else {
          if (!fs.existsSync(recoveredClip.video_path)) {
            throw new Error('Auto-recovery re-render did not produce a valid video file.');
          }
          videoPath = recoveredClip.video_path;
          thumbnailPath = recoveredClip.thumbnail_path;
        }
      }

      console.log(`🚀 Uploading Short "${item.clip_title}" to YouTube channel ${item.channel_id}...`);

      let result: { videoId: string; videoUrl: string; privacyStatus: string; forcedPrivate: boolean };
      try {
        result = await YouTubeService.uploadShort({
          channelId: item.channel_id,
          videoPath,
          thumbnailPath,
          title: item.clip_title,
          caption: item.caption,
          hashtags: parsedHashtags,
          aiDisclosure: Boolean(item.ai_disclosure)
        });
      } finally {
        for (const f of tempFiles) {
          try { fs.unlinkSync(f); } catch {}
        }
      }

      // Mark posted and store verified privacyStatus
      await db.run(`
        UPDATE schedule_queue
        SET status = 'posted',
            youtube_video_id = ?,
            privacy_status = ?,
            posted_at = ?,
            error_message = ?,
            updated_at = ?
        WHERE id = ?
      `,
        result.videoId,
        result.privacyStatus,
        new Date().toISOString(),
        result.forcedPrivate ? 'Uploaded as PRIVATE (unverified YouTube API project — publish manually in YouTube Studio or complete Google API compliance audit).' : null,
        new Date().toISOString(),
        item.id
      );

      console.log(`✅ Successfully published Short: ${result.videoUrl} (privacy: ${result.privacyStatus})`);
    } catch (err: any) {
      const newRetryCount = (item.retry_count || 0) + 1;
      const errorMsg = err.message || 'Unknown upload failure';
      console.error(`❌ Upload failed for queue item ${item.id} (Attempt ${newRetryCount}/3): ${errorMsg}`);

      const isPermanent = /Reconnect needed|invalid_grant|Uploaded source video was lost|not found in database|quotaExceeded/i.test(errorMsg);

      if (isPermanent || newRetryCount >= 3) {
        await db.run(`
          UPDATE schedule_queue
          SET status = 'failed',
              retry_count = ?,
              error_message = ?,
              updated_at = ?
          WHERE id = ?
        `, newRetryCount, errorMsg, new Date().toISOString(), item.id);
      } else {
        const nextRetry = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        await db.run(`
          UPDATE schedule_queue
          SET status = 'scheduled',
              scheduled_time = ?,
              retry_count = ?,
              error_message = ?,
              updated_at = ?
          WHERE id = ?
        `, nextRetry, newRetryCount, errorMsg, new Date().toISOString(), item.id);
      }
    }
  }

  /**
   * Helper to construct a UTC Date for an exact Indian Standard Time (IST, UTC+5:30) slot
   */
  static getIstSlotDate(dayOffset: number, istHour: number, istMinute: number = 0): Date {
    const now = new Date();
    const utcMs = now.getTime() + (now.getTimezoneOffset() * 60000);
    const istOffsetMs = 5.5 * 3600 * 1000;
    const istNow = new Date(utcMs + istOffsetMs);

    const targetYear = istNow.getFullYear();
    const targetMonth = istNow.getMonth();
    const targetDay = istNow.getDate() + dayOffset;

    const targetUtcMs = Date.UTC(targetYear, targetMonth, targetDay, istHour, istMinute, 0, 0) - istOffsetMs;
    return new Date(targetUtcMs);
  }

  
  static async autoScheduleApproved(channelId: string, clipsPerDay: number = 2, projectId?: string): Promise<{ scheduledCount: number }> {
    let query = `
      SELECT c.* FROM clips c
      WHERE (c.status = 'approved' OR (c.status = 'draft' AND c.video_path IS NOT NULL))
      AND c.id NOT IN (SELECT clip_id FROM schedule_queue WHERE status IN ('scheduled', 'posting', 'posted'))
    `;
    const params: any[] = [];

    if (projectId && projectId !== 'all') {
      query += ' AND c.project_id = ? ';
      params.push(projectId);
    }

    query += ' ORDER BY c.virality_score DESC ';
    const unscheduledClips = await db.all<ClipRecord>(query, ...params);

    if (unscheduledClips.length === 0) {
      return { scheduledCount: 0 };
    }

    // Peak IST slots: [Hour, Minute] (all inside 07:00-22:00 IST with >= 3h spacing)
    const istSlots: [number, number][] = clipsPerDay === 1
      ? [[18, 30]]
      : clipsPerDay === 2
      ? [[13, 30], [18, 30]]
      : clipsPerDay === 3
      ? [[9, 0], [13, 30], [18, 30]]
      : [[9, 0], [13, 30], [17, 30], [21, 0]];

    // Find the latest scheduled post to continue spacing from there
    const latestQueue = await db.get<{ scheduled_time: string }>(`
      SELECT scheduled_time FROM schedule_queue
      WHERE channel_id = ? AND status = 'scheduled'
      ORDER BY scheduled_time DESC LIMIT 1
    `, channelId);

    let dayOffset = 0;
    const now = new Date();

    if (latestQueue) {
      const latestDate = new Date(latestQueue.scheduled_time);
      const diffDays = Math.ceil((latestDate.getTime() - now.getTime()) / (24 * 3600 * 1000));
      dayOffset = Math.max(0, diffDays);
    }

    let slotIdx = 0;
    while (slotIdx < istSlots.length) {
      const candidateDate = this.getIstSlotDate(dayOffset, istSlots[slotIdx][0], istSlots[slotIdx][1]);
      if (candidateDate.getTime() > now.getTime() + 15 * 60 * 1000) {
        break;
      }
      slotIdx++;
    }
    if (slotIdx >= istSlots.length) {
      dayOffset++;
      slotIdx = 0;
    }

    const nowIso = new Date().toISOString();
    let scheduledCount = 0;

    await db.transaction(async (tx) => {
      for (const clip of unscheduledClips) {
        const [slotH, slotM] = istSlots[slotIdx];
        const targetDate = this.getIstSlotDate(dayOffset, slotH, slotM);

        await tx.run(`
          INSERT INTO schedule_queue (id, clip_id, channel_id, scheduled_time, status, retry_count, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'scheduled', 0, ?, ?)
        `, uuidv4(), clip.id, channelId, targetDate.toISOString(), nowIso, nowIso);

        await tx.run("UPDATE clips SET status = 'scheduled', assigned_channel_id = ?, updated_at = ? WHERE id = ?",
          channelId, nowIso, clip.id);

        scheduledCount++;

        slotIdx++;
        if (slotIdx >= istSlots.length) {
          slotIdx = 0;
          dayOffset++;
        }
      }
    });

    return { scheduledCount };
  }

  /**
   * Validate schedule slot is inside 07:00-22:00 IST and >= 3 hours away from other scheduled posts on the channel
   */
  static async validateScheduleSlot(
    channelId: string,
    targetDate: Date,
    minHoursApart: number = 3,
    windowStartHourIst: number = 7,
    windowEndHourIst: number = 22
  ): Promise<{ valid: boolean; reason?: string }> {
    const istOffsetMs = 5.5 * 3600 * 1000;
    const istDate = new Date(targetDate.getTime() + istOffsetMs);
    const istHour = istDate.getUTCHours() + istDate.getUTCMinutes() / 60;

    if (istHour < windowStartHourIst || istHour > windowEndHourIst) {
      return {
        valid: false,
        reason: `Scheduled time must be between ${String(windowStartHourIst).padStart(2, '0')}:00 and ${String(windowEndHourIst).padStart(2, '0')}:00 IST.`
      };
    }

    const existing = await db.all<{ scheduled_time: string }>(
      "SELECT scheduled_time FROM schedule_queue WHERE channel_id = ? AND status = 'scheduled'",
      channelId
    );
    const minMs = minHoursApart * 3600 * 1000;
    for (const row of existing) {
      const diff = Math.abs(new Date(row.scheduled_time).getTime() - targetDate.getTime());
      if (diff < minMs) {
        return {
          valid: false,
          reason: `Must be at least ${minHoursApart} hours apart from existing scheduled post (${new Date(row.scheduled_time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}).`
        };
      }
    }

    return { valid: true };
  }

  /**
   * Process all long-form projects currently due for publication
   */
  static async processDueLongformPosts() {
    const nowIso = new Date().toISOString();

    const dueLongform = await db.all<LongformProjectRecord>(`
      SELECT *
      FROM longform_projects
      WHERE schedule_status = 'scheduled'
        AND scheduled_time <= ?
        AND video_path IS NOT NULL
        AND assigned_channel_id IS NOT NULL
      ORDER BY scheduled_time ASC
      LIMIT 2
    `, nowIso);

    for (const proj of dueLongform) {
      await this.uploadLongformProject(proj);
    }
  }

  static async uploadLongformProject(proj: LongformProjectRecord) {
    const now = new Date().toISOString();
    await db.run("UPDATE longform_projects SET schedule_status = 'posting', updated_at = ? WHERE id = ?", now, proj.id);

    const tempFiles: string[] = [];
    try {
      let videoFullPath = ObjectStorageService.isS3Uri(proj.video_path)
        ? proj.video_path!
        : (path.isAbsolute(proj.video_path!) ? proj.video_path! : path.join(CONFIG.STORAGE_DIR, proj.video_path!));

      let thumbFullPath: string | null = proj.thumbnail_path
        ? (ObjectStorageService.isS3Uri(proj.thumbnail_path)
            ? proj.thumbnail_path
            : (path.isAbsolute(proj.thumbnail_path) ? proj.thumbnail_path : path.join(CONFIG.STORAGE_DIR, proj.thumbnail_path)))
        : null;

      if (ObjectStorageService.isS3Uri(videoFullPath)) {
        const tmpVid = path.join(os.tmpdir(), `sf_lf_${proj.id}_${Date.now()}.mp4`);
        await ObjectStorageService.downloadToFile(videoFullPath, tmpVid);
        tempFiles.push(tmpVid);
        videoFullPath = tmpVid;
        if (ObjectStorageService.isS3Uri(thumbFullPath)) {
          const tmpThumb = path.join(os.tmpdir(), `sf_lf_thumb_${proj.id}_${Date.now()}.jpg`);
          await ObjectStorageService.downloadToFile(thumbFullPath!, tmpThumb).catch(() => {});
          if (fs.existsSync(tmpThumb)) {
            tempFiles.push(tmpThumb);
            thumbFullPath = tmpThumb;
          } else {
            thumbFullPath = null;
          }
        }
      }

      // Auto-recover longform master video if wiped by container restart
      if (!fs.existsSync(videoFullPath)) {
        console.warn(`⚠️ Scheduled Long-Form Video "${proj.title || proj.topic}" missing on disk (${videoFullPath}). Auto-recovering...`);
        await LongformPipelineService.runPipeline(proj.id);
        const refreshed = await db.get<LongformProjectRecord>('SELECT * FROM longform_projects WHERE id = ?', proj.id);
        if (!refreshed || refreshed.status !== 'completed' || !refreshed.video_path) {
          throw new Error(refreshed?.error_message || 'Auto-recovery synthesis failed');
        }
        if (ObjectStorageService.isS3Uri(refreshed.video_path)) {
          const tmpVid = path.join(os.tmpdir(), `sf_lf_rec_${proj.id}_${Date.now()}.mp4`);
          await ObjectStorageService.downloadToFile(refreshed.video_path, tmpVid);
          tempFiles.push(tmpVid);
          videoFullPath = tmpVid;
          thumbFullPath = null;
          if (ObjectStorageService.isS3Uri(refreshed.thumbnail_path)) {
            const tmpThumb = path.join(os.tmpdir(), `sf_lf_recthumb_${proj.id}_${Date.now()}.jpg`);
            await ObjectStorageService.downloadToFile(refreshed.thumbnail_path!, tmpThumb).catch(() => {});
            if (fs.existsSync(tmpThumb)) {
              tempFiles.push(tmpThumb);
              thumbFullPath = tmpThumb;
            }
          }
        } else {
          videoFullPath = path.isAbsolute(refreshed.video_path)
            ? refreshed.video_path
            : path.join(CONFIG.STORAGE_DIR, refreshed.video_path);
          thumbFullPath = refreshed.thumbnail_path
            ? (path.isAbsolute(refreshed.thumbnail_path) ? refreshed.thumbnail_path : path.join(CONFIG.STORAGE_DIR, refreshed.thumbnail_path))
            : null;
          if (!fs.existsSync(videoFullPath)) {
            throw new Error('Auto-recovery completed but master video file is still missing.');
          }
        }
      }

      // Generate description with timestamps from chapters
      let chapters: LongformChapter[] = [];
      try {
        chapters = JSON.parse(proj.chapters || '[]');
      } catch {}

      let accumulatedSeconds = 0;
      const timestampLines = chapters.map((ch) => {
        const mins = Math.floor(accumulatedSeconds / 60);
        const secs = Math.floor(accumulatedSeconds % 60);
        const stamp = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
        accumulatedSeconds += ch.duration;
        return `${stamp} - ${ch.title}`;
      });

      const autoDescription = `${proj.title || proj.topic}\n\n${proj.script_outline || ''}\n\nTIMESTAMPS:\n${timestampLines.join('\n')}\n\n#Psychology #SelfImprovement #Animation`;
      const description = proj.description && proj.description.trim().length > 0
        ? proj.description.trim()
        : autoDescription;

      console.log(`🚀 Uploading Long-Form Video "${proj.title || proj.topic}" to YouTube channel ${proj.assigned_channel_id}...`);

      const result = await YouTubeService.uploadLongformVideo({
        channelId: proj.assigned_channel_id!,
        videoPath: videoFullPath,
        thumbnailPath: thumbFullPath,
        title: proj.title || proj.topic,
        description,
        tags: ['Psychology', 'SelfImprovement', 'Animation', 'HumanBehavior', 'Mindset'],
        aiDisclosure: Boolean(proj.ai_disclosure)
      });

      await db.run(`
        UPDATE longform_projects
        SET schedule_status = 'posted',
            youtube_video_id = ?,
            privacy_status = ?,
            posted_at = ?,
            error_message = ?,
            updated_at = ?
        WHERE id = ?
      `,
        result.videoId,
        result.privacyStatus,
        new Date().toISOString(),
        result.forcedPrivate ? 'Uploaded as PRIVATE (unverified YouTube API project — publish manually in YouTube Studio or complete Google API compliance audit).' : null,
        new Date().toISOString(),
        proj.id
      );

      console.log(`✅ Long-Form Video published successfully to YouTube: ${result.videoUrl} (privacy: ${result.privacyStatus})`);
    } catch (err: any) {
      console.error(`❌ Long-Form Video upload failed for project ${proj.id}:`, err.message);
      await db.run(`
        UPDATE longform_projects
        SET schedule_status = 'failed',
            error_message = ?,
            updated_at = ?
        WHERE id = ?
      `, `Upload failed: ${err.message}`, new Date().toISOString(), proj.id);
    } finally {
      for (const f of tempFiles) {
        try { fs.unlinkSync(f); } catch {}
      }
    }
  }
}

