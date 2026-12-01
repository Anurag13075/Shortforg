import axios from 'axios';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';

export interface MediaAssetResult {
  localPath: string;
  sourceUrl: string;
  creditLine: string;
  kind: 'image';
}

function isValidImageBuffer(buf: Buffer): boolean {
  if (!buf || buf.length < 12000) return false;
  // JPEG: FF D8 FF, PNG: 89 50 4E 47, WebP: RIFF....WEBP
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  const isWebp = buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  return isJpg || isPng || isWebp;
}

export class MediaFinderService {
  private static cacheDir = path.join(CONFIG.STORAGE_DIR, 'media_cache');

  private static ensureCacheDir() {
    if (!fs.existsSync(this.cacheDir)) {
      fs.mkdirSync(this.cacheDir, { recursive: true });
    }
  }

  /**
   * Search real GTA 6 / topic images via DuckDuckGo Images & Bing Images fallback.
   * Downloads and caches high-res images locally (never watermarks/hotlink failures).
   */
  static async searchTopicImage(query: string, topicHint = 'GTA 6', usedPaths?: Set<string>): Promise<MediaAssetResult | null> {
    this.ensureCacheDir();
    const fullQuery = /gta/i.test(query) ? query : `${topicHint} ${query}`.trim();
    const hash = crypto.createHash('md5').update(fullQuery.toLowerCase()).digest('hex').slice(0, 12);
    const metaFile = path.join(this.cacheDir, `img_${hash}.json`);
    const imgFile = path.join(this.cacheDir, `img_${hash}.jpg`);

    if (fs.existsSync(imgFile) && fs.existsSync(metaFile) && fs.statSync(imgFile).size > 12000 && !usedPaths?.has(imgFile)) {
      try {
        return JSON.parse(fs.readFileSync(metaFile, 'utf-8')) as MediaAssetResult;
      } catch {}
    }

    const candidateUrls: string[] = [];

    // 1. DuckDuckGo Images (via vqd token)
    try {
      const pageRes = await axios.get('https://duckduckgo.com/', {
        params: { q: fullQuery, iax: 'images', ia: 'images' },
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        timeout: 8000
      });
      const vqdMatch = String(pageRes.data || '').match(/vqd=["']?([0-9-]+)["']?/i);
      if (vqdMatch?.[1]) {
        const imgRes = await axios.get('https://duckduckgo.com/i.js', {
          params: { l: 'us-en', o: 'json', q: fullQuery, vqd: vqdMatch[1], f: ',,,size:Large,,', p: '1' },
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
            Referer: 'https://duckduckgo.com/'
          },
          timeout: 8000
        });
        for (const r of imgRes.data?.results || []) {
          if (r.image && (r.width || 0) >= 700 && !/shutterstock|gettyimages|alamy|istockphoto|dreamstime/i.test(r.image)) {
            candidateUrls.push(String(r.image));
          }
          if (candidateUrls.length >= 6) break;
        }
      }
    } catch {}

    // 2. Bing Images HTML fallback
    if (candidateUrls.length === 0) {
      try {
        const bingRes = await axios.get('https://www.bing.com/images/search', {
          params: { q: fullQuery, qft: '+filterui:imagesize-large' },
          headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
          timeout: 8000
        });
        const murls = [...String(bingRes.data || '').matchAll(/murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g)];
        for (const m of murls) {
          const u = m[1];
          if (!/shutterstock|gettyimages|alamy|istockphoto|dreamstime/i.test(u)) {
            candidateUrls.push(u);
          }
          if (candidateUrls.length >= 6) break;
        }
      } catch {}
    }

    // 3. Wikimedia Commons API fallback (never blocks server IPs)
    if (candidateUrls.length === 0) {
      try {
        const wmRes = await axios.get('https://commons.wikimedia.org/w/api.php', {
          params: {
            action: 'query',
            generator: 'search',
            gsrnamespace: 6,
            gsrsearch: fullQuery,
            gsrlimit: 5,
            prop: 'imageinfo',
            iiprop: 'url',
            format: 'json'
          },
          headers: { 'User-Agent': 'ShortsForge/1.0' },
          timeout: 8000
        });
        const pages = wmRes.data?.query?.pages || {};
        for (const p of Object.values(pages) as any[]) {
          const u = p?.imageinfo?.[0]?.url;
          if (u && /\.(jpe?g|png|webp)$/i.test(u)) {
            candidateUrls.push(u);
          }
        }
      } catch {}
    }

    for (const url of candidateUrls) {
      try {
        const dl = await axios.get(url, {
          responseType: 'arraybuffer',
          timeout: 10000,
          headers: { 'User-Agent': 'Mozilla/5.0' }
        });
        const buf = Buffer.from(dl.data);
        if (!isValidImageBuffer(buf)) continue;

        fs.writeFileSync(imgFile, buf);
        const result: MediaAssetResult = {
          localPath: imgFile,
          sourceUrl: url,
          creditLine: `Visual reference: ${url}`,
          kind: 'image'
        };
        fs.writeFileSync(metaFile, JSON.stringify(result, null, 2), 'utf-8');
        return result;
      } catch {}
    }

    return null;
  }

  /**
   * Generate custom cinematic AI scene artwork via Pollinations Flux (1280x720, no watermark).
   */
  static async generateAiScene(prompt: string, seedOffset = 0): Promise<MediaAssetResult | null> {
    this.ensureCacheDir();
    const styledPrompt = `${prompt}, GTA 6 Vice City neon Miami cinematic lighting, ultra detailed concept art, 16:9 widescreen, no text, no watermark`;
    const hash = crypto.createHash('md5').update(`${styledPrompt}_${seedOffset}`).digest('hex').slice(0, 12);
    const imgFile = path.join(this.cacheDir, `ai_${hash}.jpg`);
    const metaFile = path.join(this.cacheDir, `ai_${hash}.json`);

    if (fs.existsSync(imgFile) && fs.existsSync(metaFile) && fs.statSync(imgFile).size > 12000) {
      try {
        return JSON.parse(fs.readFileSync(metaFile, 'utf-8')) as MediaAssetResult;
      } catch {}
    }

    try {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(styledPrompt)}?width=1280&height=720&nologo=true&seed=${100 + seedOffset}`;
      const dl = await axios.get(url, { responseType: 'arraybuffer', timeout: 22000 });
      const buf = Buffer.from(dl.data);
      if (!isValidImageBuffer(buf)) return null;

      fs.writeFileSync(imgFile, buf);
      const result: MediaAssetResult = {
        localPath: imgFile,
        sourceUrl: url,
        creditLine: 'Custom AI Scene Artwork',
        kind: 'image'
      };
      fs.writeFileSync(metaFile, JSON.stringify(result, null, 2), 'utf-8');
      return result;
    } catch (err: any) {
      console.warn(`AI scene generation failed for "${prompt}":`, err.message);
      return null;
    }
  }
}
