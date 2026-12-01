import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { CONFIG } from '../config.js';
import { db } from '../db/index.js';
import { downloadYouTubeVideo } from './downloader.js';
import { FFmpegService } from './ffmpeg.js';
import { ObjectStorageService } from './objectStorage.js';

export interface FootageVaultItem {
  id: string;
  title: string;
  tags: string;
  source_url: string | null;
  media_type: 'video' | 'image';
  file_path: string;
  duration: number;
  created_at: string;
}

const OFFICIAL_GTA6_SOURCES = [
  { url: 'https://www.youtube.com/watch?v=QdBZY2fkU-0', tags: 'gta6 trailer1 vice city beach neon cars characters lucia' },
  { url: 'https://www.youtube.com/watch?v=VQRLujxTm3c', tags: 'gta6 trailer2 jason lucia vice city leonida action cars' }
];

function runFfmpegSlice(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args);
    let stderr = '';
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.slice(-300) || `ffmpeg exit ${code}`))));
    child.on('error', reject);
  });
}

export class FootageVaultService {
  private static vaultDir = path.join(CONFIG.STORAGE_DIR, 'vault');
  private static cacheDir = path.join(CONFIG.STORAGE_DIR, 'vault_cache');

  static async listClips(): Promise<FootageVaultItem[]> {
    return db.all<FootageVaultItem>('SELECT * FROM footage_vault ORDER BY created_at DESC');
  }

  static async deleteClip(id: string): Promise<void> {
    const row = await db.get<FootageVaultItem>('SELECT * FROM footage_vault WHERE id = ?', id);
    if (!row) return;
    if (ObjectStorageService.isS3Uri(row.file_path)) {
      await ObjectStorageService.deletePrefix(`vault/${id}`).catch(() => {});
    } else {
      const full = path.isAbsolute(row.file_path) ? row.file_path : path.join(CONFIG.STORAGE_DIR, row.file_path);
      if (fs.existsSync(full)) try { fs.unlinkSync(full); } catch {}
    }
    await db.run('DELETE FROM footage_vault WHERE id = ?', id);
  }

  /**
   * Download a YouTube trailer or gameplay video temporarily, slice it into up to 12 muted 4-second
   * transformative B-roll clips (1280x720 H.264), store in Vault/S3, and delete the full source.
   */
  static async ingestFromUrl(url: string, customTags = 'gta6 gta gameplay broll'): Promise<FootageVaultItem[]> {
    if (!fs.existsSync(this.vaultDir)) fs.mkdirSync(this.vaultDir, { recursive: true });
    const tmpDir = path.join(CONFIG.STORAGE_DIR, `vault_tmp_${Date.now()}`);
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    const created: FootageVaultItem[] = [];
    try {
      const dl = await downloadYouTubeVideo(url, tmpDir);
      const meta = await FFmpegService.getVideoMetadata(dl.filePath);
      const totalDur = Math.max(8, meta.duration || 60);
      const sliceLen = 4;
      const maxSlices = Math.min(12, Math.max(3, Math.floor((totalDur - 4) / 7)));
      const step = Math.max(5, Math.floor((totalDur - sliceLen - 2) / maxSlices));

      for (let i = 0; i < maxSlices; i++) {
        const start = 2 + i * step;
        if (start + sliceLen > totalDur) break;

        const id = uuidv4();
        const outPath = path.join(this.vaultDir, `${id}.mp4`);
        await runFfmpegSlice([
          '-y',
          '-ss', String(start),
          '-t', String(sliceLen),
          '-i', dl.filePath,
          '-an',
          '-vf', 'scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,fps=30',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '23',
          '-pix_fmt', 'yuv420p',
          '-movflags', '+faststart',
          outPath
        ]);

        if (!fs.existsSync(outPath) || fs.statSync(outPath).size < 20000) continue;

        let storedPath = path.relative(CONFIG.STORAGE_DIR, outPath).replace(/\\/g, '/');
        if (ObjectStorageService.isEnabled()) {
          try {
            storedPath = await ObjectStorageService.uploadFile(outPath, `vault/${id}.mp4`, 'video/mp4');
          } catch {}
        }

        const now = new Date().toISOString();
        const item: FootageVaultItem = {
          id,
          title: `${dl.title.slice(0, 48)} #${i + 1}`,
          tags: `${customTags} ${dl.title.toLowerCase()}`,
          source_url: url,
          media_type: 'video',
          file_path: storedPath,
          duration: sliceLen,
          created_at: now
        };
        await db.run(
          `INSERT INTO footage_vault (id, title, tags, source_url, media_type, file_path, duration, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          item.id, item.title, item.tags, item.source_url, item.media_type, item.file_path, item.duration, item.created_at
        );
        created.push(item);
      }
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }

    return created;
  }

  static async seedOfficialGta6Trailers(): Promise<FootageVaultItem[]> {
    const all: FootageVaultItem[] = [];
    for (const src of OFFICIAL_GTA6_SOURCES) {
      try {
        const items = await this.ingestFromUrl(src.url, src.tags);
        all.push(...items);
      } catch (err: any) {
        console.warn(`Vault seed warning for ${src.url}:`, err?.message || err);
      }
    }
    return all;
  }

  /**
   * Pick a matching GTA Vault clip for a beat (never repeating within 35s),
   * and ensure it is cached locally on disk for Remotion rendering.
   */
  static async pickClipForBeat(
    query: string,
    lastUsedAt: Map<string, number>,
    currentSec: number
  ): Promise<{ localPath: string; item: FootageVaultItem } | null> {
    const all = await this.listClips();
    if (all.length === 0) return null;

    const terms = query.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
    const eligible = all.filter((c) => currentSec - (lastUsedAt.get(c.id) ?? -999) >= 35);
    const pool = eligible.length > 0 ? eligible : all;

    const scored = pool.map((c) => {
      const hay = `${c.title} ${c.tags}`.toLowerCase();
      let score = Math.random() * 0.6;
      for (const t of terms) {
        if (hay.includes(t)) score += 1.5;
      }
      return { item: c, score };
    });
    scored.sort((a, b) => b.score - a.score);

    const chosen = scored[0]?.item;
    if (!chosen) return null;

    if (!fs.existsSync(this.cacheDir)) fs.mkdirSync(this.cacheDir, { recursive: true });
    const cachedFile = path.join(this.cacheDir, `${chosen.id}.mp4`);

    if (!fs.existsSync(cachedFile) || fs.statSync(cachedFile).size < 20000) {
      if (ObjectStorageService.isS3Uri(chosen.file_path)) {
        try {
          await ObjectStorageService.downloadToFile(chosen.file_path, cachedFile);
        } catch {
          return null;
        }
      } else {
        const full = path.isAbsolute(chosen.file_path) ? chosen.file_path : path.join(CONFIG.STORAGE_DIR, chosen.file_path);
        if (!fs.existsSync(full)) return null;
        fs.copyFileSync(full, cachedFile);
      }
    }

    lastUsedAt.set(chosen.id, currentSec);
    return { localPath: cachedFile, item: chosen };
  }
}
