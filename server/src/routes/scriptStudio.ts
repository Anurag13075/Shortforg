import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';
import { db, ScriptProjectRecord } from '../db/index.js';
import { ScriptStudioService } from '../services/scriptStudio.js';
import { AudioLibraryService } from '../services/audioLibrary.js';
import { FootageVaultService } from '../services/footageVault.js';
import { JobService } from '../services/jobs.js';
import { ObjectStorageService } from '../services/objectStorage.js';

export const scriptStudioRouter = Router();

scriptStudioRouter.get('/', async (_req: Request, res: Response) => {
  try {
    const rows = await db.all<ScriptProjectRecord>('SELECT * FROM script_projects ORDER BY created_at DESC');
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.get('/lessons', async (_req: Request, res: Response) => {
  try {
    const rows = await db.all('SELECT * FROM learn_lessons ORDER BY created_at DESC LIMIT 50');
    res.json({ success: true, data: rows });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.get('/vault', async (_req: Request, res: Response) => {
  try {
    const clips = await FootageVaultService.listClips();
    res.json({ success: true, data: clips });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/vault/seed-gta6', async (_req: Request, res: Response) => {
  try {
    const clips = await FootageVaultService.seedOfficialGta6Trailers();
    res.json({ success: true, data: clips });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/vault/from-url', async (req: Request, res: Response) => {
  try {
    const { url, tags } = req.body || {};
    if (!url) return res.status(400).json({ success: false, error: 'YouTube URL is required' });
    const clips = await FootageVaultService.ingestFromUrl(String(url), String(tags || 'gta6 gameplay'));
    res.json({ success: true, data: clips });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.delete('/vault/:clipId', async (req: Request, res: Response) => {
  try {
    await FootageVaultService.deleteClip(String(req.params.clipId));
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.get('/:id', async (req: Request, res: Response) => {
  try {
    const proj = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', req.params.id);
    if (!proj) return res.status(404).json({ success: false, error: 'Script project not found' });
    const latestJob = await JobService.getLatestJobForTarget(proj.id);
    res.json({ success: true, data: { ...proj, latestJob } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/ideas', async (req: Request, res: Response) => {
  try {
    const { topic } = req.body;
    const result = await ScriptStudioService.generateIdeas(String(topic || ''));
    res.status(201).json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/angle', async (req: Request, res: Response) => {
  try {
    const { angle } = req.body;
    await db.run('UPDATE script_projects SET selected_angle = ?, updated_at = ? WHERE id = ?', String(angle || ''), new Date().toISOString(), req.params.id);
    const updated = await db.get('SELECT * FROM script_projects WHERE id = ?', req.params.id);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/research', async (req: Request, res: Response) => {
  try {
    const { urls, notes } = req.body;
    const result = await ScriptStudioService.runResearch(String(req.params.id), Array.isArray(urls) ? urls : [], String(notes || ''));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/auto-research', async (req: Request, res: Response) => {
  try {
    const { urls, notes } = req.body || {};
    const result = await ScriptStudioService.autoDiscoverAndResearch(
      String(req.params.id),
      Array.isArray(urls) ? urls : [],
      String(notes || '')
    );
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/auto-my-take', async (req: Request, res: Response) => {
  try {
    const result = await ScriptStudioService.generateMyTakes(String(req.params.id));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/autopilot', async (req: Request, res: Response) => {
  try {
    const { topic, projectId, urls, notes, voiceProvider, voiceId } = req.body || {};
    let targetProjectId = projectId ? String(projectId) : '';
    let proj: ScriptProjectRecord | undefined;

    if (targetProjectId) {
      proj = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', targetProjectId);
    }

    if (!proj) {
      const chosenTopic = String(topic || '').trim() || (await ScriptStudioService.autoPickTopic());
      const ideaRes = await ScriptStudioService.generateIdeas(chosenTopic);
      proj = ideaRes.project;
      targetProjectId = proj.id;
    }

    if (voiceProvider || voiceId) {
      await db.run(
        'UPDATE script_projects SET voice_provider = COALESCE(?, voice_provider), voice_id = COALESCE(?, voice_id), updated_at = ? WHERE id = ?',
        voiceProvider || null,
        voiceId || null,
        new Date().toISOString(),
        targetProjectId
      );
    }

    await db.run("UPDATE script_projects SET status = 'rendering', updated_at = ? WHERE id = ?", new Date().toISOString(), targetProjectId);
    const job = await JobService.enqueue('script_autopilot', {
      scriptProjectId: targetProjectId,
      urls: Array.isArray(urls) ? urls : [],
      notes: String(notes || '')
    }, 'queued');

    const latest = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', targetProjectId);
    res.status(202).json({ success: true, data: { project: latest, job } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/free-s3', async (_req: Request, res: Response) => {
  try {
    if (!ObjectStorageService.isEnabled()) {
      return res.json({ success: true, freed: false, message: 'S3 is not enabled.' });
    }
    // Delete legacy clips/longform S3 prefixes and old failed/cancelled script_projects
    await ObjectStorageService.deletePrefix('projects/').catch(() => {});
    await ObjectStorageService.deletePrefix('longform/').catch(() => {});
    await ObjectStorageService.deletePrefix('clips/').catch(() => {});
    const oldScripts = await db.all<{ id: string }>(
      "SELECT id FROM script_projects WHERE status != 'completed' ORDER BY created_at DESC"
    );
    for (const row of oldScripts.slice(2)) {
      await ObjectStorageService.deletePrefix(`script_projects/${row.id}/`).catch(() => {});
    }
    res.json({ success: true, freed: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/cleanup-active', async (_req: Request, res: Response) => {
  try {
    const now = new Date().toISOString();
    await db.run(
      "UPDATE jobs SET status = 'failed', stage = 'cancelled', error = 'Stopped by user', stage_message = 'Stopped by user', updated_at = ? WHERE status IN ('queued', 'running') AND type IN ('script_render', 'script_autopilot', 'longform_legacy')",
      now
    );
    await db.run(
      "UPDATE script_projects SET status = 'idea', updated_at = ? WHERE status = 'rendering'",
      now
    );
    await db.run(
      "UPDATE longform_projects SET status = 'failed', error_message = 'Stopped by user', updated_at = ? WHERE status IN ('pending', 'processing', 'rendering', 'queued')",
      now
    );
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.delete('/:id', async (req: Request, res: Response) => {
  try {
    const id = String(req.params.id);
    const job = await JobService.getLatestJobForTarget(id);
    if (job && (job.status === 'queued' || job.status === 'running')) {
      await JobService.updateJob(job.id, { status: 'failed', stage: 'cancelled', error: 'Deleted by user', stage_message: 'Deleted by user' });
    }
    const workDir = path.join(CONFIG.STORAGE_DIR, `script_${id}`);
    if (fs.existsSync(workDir)) {
      try { fs.rmSync(workDir, { recursive: true, force: true }); } catch {}
    }
    if (ObjectStorageService.isEnabled()) {
      await ObjectStorageService.deletePrefix(`script_projects/${id}/`).catch(() => {});
    }
    await db.run('DELETE FROM script_projects WHERE id = ?', id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/cancel', async (req: Request, res: Response) => {
  try {
    const job = await JobService.getLatestJobForTarget(String(req.params.id));
    if (job && (job.status === 'queued' || job.status === 'running')) {
      await JobService.updateJob(job.id, { status: 'failed', stage: 'cancelled', error: 'Cancelled by user', stage_message: 'Cancelled by user' });
    }
    await db.run("UPDATE script_projects SET status = 'idea', updated_at = ? WHERE id = ? AND status = 'rendering'", new Date().toISOString(), req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/my-take', async (req: Request, res: Response) => {
  try {
    const { takes } = req.body;
    const clean = (Array.isArray(takes) ? takes : []).map((t: any) => String(t).trim()).filter(Boolean);
    if (clean.length < 2 || clean.length > 4) {
      return res.status(400).json({ success: false, error: 'Please provide 2 to 4 personal My Take opinions.' });
    }
    await db.run("UPDATE script_projects SET my_takes_json = ?, status = 'my_take', updated_at = ? WHERE id = ?", JSON.stringify(clean), new Date().toISOString(), req.params.id);
    const updated = await db.get('SELECT * FROM script_projects WHERE id = ?', req.params.id);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/outline', async (req: Request, res: Response) => {
  try {
    const result = await ScriptStudioService.generateOutline(String(req.params.id));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/script', async (req: Request, res: Response) => {
  try {
    const result = await ScriptStudioService.generateScript(String(req.params.id));
    res.json({ success: true, data: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.patch('/:id/beats', async (req: Request, res: Response) => {
  try {
    const { beats } = req.body;
    if (!Array.isArray(beats)) return res.status(400).json({ success: false, error: 'beats array required' });
    await db.run('UPDATE script_projects SET beats_json = ?, updated_at = ? WHERE id = ?', JSON.stringify(beats), new Date().toISOString(), req.params.id);
    res.json({ success: true });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/approve', async (req: Request, res: Response) => {
  try {
    const proj = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', req.params.id);
    if (!proj) return res.status(404).json({ success: false, error: 'Project not found' });
    const beats = JSON.parse(proj.beats_json || '[]');
    const myTakeCount = beats.filter((b: any) => b.myTakeUsed).length;
    if (myTakeCount < 3) {
      return res.status(400).json({ success: false, error: `Originality gate failed: script uses ${myTakeCount} My Take beats (minimum 3 required). Mark or add My Take beats before approving.` });
    }
    const now = new Date().toISOString();
    await db.run("UPDATE script_projects SET status = 'approved', approved_at = ?, updated_at = ? WHERE id = ?", now, now, proj.id);
    const updated = await db.get('SELECT * FROM script_projects WHERE id = ?', proj.id);
    res.json({ success: true, data: updated });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/voice-preview', async (req: Request, res: Response) => {
  try {
    const proj = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', req.params.id);
    if (!proj) return res.status(404).json({ success: false, error: 'Project not found' });
    const { voiceProvider, voiceId } = req.body;
    const beats = JSON.parse(proj.beats_json || '[]');
    const preview = await AudioLibraryService.generateVoiceoverAndAlign({
      projectId: proj.id,
      beats,
      voiceProvider: voiceProvider || (proj.voice_provider as any) || 'edge_tts',
      voiceId: voiceId || proj.voice_id || 'en-US-AndrewMultilingualNeural',
      previewOnly: true
    });
    await db.run('UPDATE script_projects SET voice_provider = ?, voice_id = ?, updated_at = ? WHERE id = ?',
      voiceProvider || proj.voice_provider, voiceId || proj.voice_id, new Date().toISOString(), proj.id);
    res.json({ success: true, data: { duration: preview.duration, isDraftVoice: preview.isDraftVoice, audioUrl: `/api/script-studio/${proj.id}/voice-preview-audio` } });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.get('/:id/voice-preview-audio', (req: Request, res: Response) => {
  const file = path.join(CONFIG.STORAGE_DIR, `script_${req.params.id}`, 'voice_preview.mp3');
  if (!fs.existsSync(file)) return res.status(404).send('Preview not found');
  res.setHeader('Content-Type', 'audio/mpeg');
  fs.createReadStream(file).pipe(res);
});

scriptStudioRouter.post('/:id/render', async (req: Request, res: Response) => {
  try {
    const proj = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', req.params.id);
    if (!proj) return res.status(404).json({ success: false, error: 'Project not found' });
    if (!proj.approved_at) return res.status(400).json({ success: false, error: 'Script must be approved before rendering.' });

    const job = await JobService.enqueue('script_render', { scriptProjectId: proj.id }, 'queued');
    res.status(202).json({ success: true, data: job });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.get('/:id/video', async (req: Request, res: Response) => {
  try {
    const proj = await db.get<ScriptProjectRecord>('SELECT video_path FROM script_projects WHERE id = ?', req.params.id);
    if (!proj || !proj.video_path) return res.status(404).json({ success: false, error: 'Video not ready' });
    if (ObjectStorageService.isS3Uri(proj.video_path)) {
      await ObjectStorageService.streamVideoToResponse(proj.video_path, req, res);
      return;
    }
    const full = path.isAbsolute(proj.video_path) ? proj.video_path : path.join(CONFIG.STORAGE_DIR, proj.video_path);
    if (!fs.existsSync(full)) return res.status(404).json({ success: false, error: 'Video file missing' });
    res.sendFile(full);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.get('/:id/thumbnail/:idx', async (req: Request, res: Response) => {
  try {
    const proj = await db.get<ScriptProjectRecord>('SELECT thumbnail_variants_json FROM script_projects WHERE id = ?', req.params.id);
    const thumbs: any[] = JSON.parse(proj?.thumbnail_variants_json || '[]');
    const idx = Math.max(0, parseInt(String(req.params.idx), 10) || 0);
    const tPath = thumbs[idx]?.path;
    if (!tPath) return res.status(404).send('Thumbnail not found');
    if (ObjectStorageService.isS3Uri(tPath)) {
      await ObjectStorageService.streamImageToResponse(tPath, res);
      return;
    }
    const full = path.isAbsolute(tPath) ? tPath : path.join(CONFIG.STORAGE_DIR, tPath);
    if (!fs.existsSync(full)) return res.status(404).send('Thumbnail file missing');
    res.sendFile(full);
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

scriptStudioRouter.post('/:id/learn', async (req: Request, res: Response) => {
  try {
    const { dropTimestamp, notes } = req.body;
    const lesson = await ScriptStudioService.recordRetentionLesson(String(req.params.id), Number(dropTimestamp) || 0, String(notes || ''));
    res.json({ success: true, data: lesson });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});
