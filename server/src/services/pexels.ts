import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';

export interface PexelsClipResult {
  localPath: string;
  pexelsUrl: string;
  author: string;
  creditLine: string;
}

export class PexelsService {
  private static cacheDir = path.join(CONFIG.STORAGE_DIR, 'pexels_cache');

  static async searchAndDownload(query: string, fallbackQuery = 'neon city night'): Promise<PexelsClipResult | null> {
    const apiKey = (process.env.PEXELS_API_KEY || '').trim();
    if (!apiKey) return null;

    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }

    const cleanQuery = query.trim() || fallbackQuery;
    const slug = cleanQuery.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 48) || 'gaming';
    const metaFile = path.join(this.cacheDir, `${slug}.json`);
    const videoFile = path.join(this.cacheDir, `${slug}.mp4`);

    if (fs.existsSync(videoFile) && fs.existsSync(metaFile) && fs.statSync(videoFile).size > 20000) {
      try {
        return JSON.parse(fs.readFileSync(metaFile, 'utf-8')) as PexelsClipResult;
      } catch {}
    }

    try {
      const res = await axios.get('https://api.pexels.com/videos/search', {
        params: { query: cleanQuery, orientation: 'landscape', per_page: 8, size: 'medium' },
        headers: { Authorization: apiKey },
        timeout: 10000
      });

      const videos: any[] = res.data?.videos || [];
      if (videos.length === 0) {
        if (cleanQuery !== fallbackQuery) {
          return this.searchAndDownload(fallbackQuery, fallbackQuery);
        }
        return null;
      }

      const chosen = videos[Math.floor(Math.random() * Math.min(6, videos.length))];
      const files: any[] = chosen.video_files || [];
      const hd = files.find((f) => f.quality === 'hd' && f.width >= 1280) || files[0];
      if (!hd?.link) return null;

      const dl = await axios.get(hd.link, { responseType: 'arraybuffer', timeout: 30000 });
      fs.writeFileSync(videoFile, Buffer.from(dl.data));

      const author = chosen.user?.name || 'Pexels Creator';
      const pexelsUrl = chosen.url || 'https://www.pexels.com';
      const result: PexelsClipResult = {
        localPath: videoFile,
        pexelsUrl,
        author,
        creditLine: `Video by ${author} on Pexels (${pexelsUrl})`
      };
      fs.writeFileSync(metaFile, JSON.stringify(result, null, 2), 'utf-8');
      return result;
    } catch (err: any) {
      console.warn(`Pexels search failed for "${query}":`, err.message);
      return null;
    }
  }
}
