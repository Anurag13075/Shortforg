import axios from 'axios';
import fs from 'fs';
import path from 'path';
import Groq from 'groq-sdk';
import { v4 as uuidv4 } from 'uuid';
import { CONFIG } from '../config.js';
import { db, ScriptProjectRecord } from '../db/index.js';
import { ensureYtDlpBinary, getYtDlpEnv } from './downloader.js';
import { transcribeAudio } from './transcriber.js';
import { spawn } from 'child_process';
import type { StickSceneSpec } from '../remotion/StickFigureScenes.js';

export interface IdeaCandidate {
  id: string;
  question: string;
  stance: string;
  whyTinyChannelWins: string;
}

export interface FactItem {
  id: string;
  claim: string;
  sourceUrl: string;
  quote?: string;
}

export interface ScriptBeat {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  text: string;
  visual: {
    type: 'stick_scene' | 'stat_card' | 'timeline' | 'comparison' | 'diagram' | 'prop_focus' | 'chapter_title';
    query?: string;
    prompt?: string;
    onScreenText?: string;
    scene?: StickSceneSpec;
    assetPath?: string;
    startSec?: number;
    endSec?: number;
  };
  emphasisWords: string[];
  factIds: string[];
  myTakeUsed?: boolean;
  flaggedUnverified?: boolean;
  startSec?: number;
  endSec?: number;
}

export interface StyleSeed {
  theme: 'psych_warm' | 'ink_slate' | 'sage_earth' | 'midnight_study';
  layoutSet: string[];
  transitionSet: Array<'hard' | 'whip' | 'slide'>;
  hookType: 'paradox' | 'consequence' | 'number_shock' | 'myth_bust';
  chapterCountTarget: number;
}

const BANNED_PHRASES = [
  'in this video',
  'welcome back',
  "let's dive in",
  'lets dive in',
  'game-changer',
  'game changer',
  'without further ado',
  'smash that like button',
  'before we begin'
];

export const THEME_PRESETS: Record<StyleSeed['theme'], { bg: string; accent: string; secondary: string; displayFont: string; bodyFont: string }> = {
  psych_warm: { bg: '#F4EDE0', accent: '#B86B52', secondary: '#5C768D', displayFont: 'Anton', bodyFont: 'Inter' },
  ink_slate: { bg: '#EDE4D3', accent: '#5C768D', secondary: '#B86B52', displayFont: 'Anton', bodyFont: 'Inter' },
  sage_earth: { bg: '#C6D2CD', accent: '#6E7B68', secondary: '#C99E52', displayFont: 'Anton', bodyFont: 'Inter' },
  midnight_study: { bg: '#252822', accent: '#C99E52', secondary: '#93C5FD', displayFont: 'Anton', bodyFont: 'Inter' }
};

export function computeStructureSignature(seed: StyleSeed, beats: ScriptBeat[]): string {
  const chapters = new Set(beats.map((b) => b.chapterIndex)).size;
  const counts: Record<string, number> = {};
  for (const b of beats) {
    counts[b.visual.type] = (counts[b.visual.type] || 0) + 1;
  }
  const total = Math.max(1, beats.length);
  const mix = Object.keys(counts)
    .sort()
    .map((k) => `${k}:${Math.round((counts[k] / total) * 10)}`)
    .join(',');
  return `${chapters}|${seed.hookType}|${seed.transitionSet.join('-')}|${mix}`;
}

export function scoreStructureSimilarity(sigA: string, sigB: string): number {
  if (!sigA || !sigB) return 0;
  const [chA, hookA, trA, mixA] = sigA.split('|');
  const [chB, hookB, trB, mixB] = sigB.split('|');
  let score = 0;
  if (chA === chB) score += 0.25;
  if (hookA === hookB) score += 0.25;
  if (trA === trB) score += 0.2;

  const mapA = new Map((mixA || '').split(',').filter(Boolean).map((p) => p.split(':') as [string, string]));
  const mapB = new Map((mixB || '').split(',').filter(Boolean).map((p) => p.split(':') as [string, string]));
  const keys = new Set([...mapA.keys(), ...mapB.keys()]);
  let overlap = 0;
  for (const k of keys) {
    const a = Number(mapA.get(k) || 0);
    const b = Number(mapB.get(k) || 0);
    overlap += Math.min(a, b);
  }
  score += Math.min(0.3, (overlap / 10) * 0.3);
  return Number(score.toFixed(2));
}

function extractJsonString(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) return fenceMatch[1].trim();
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}

function tryParseOrRepairJson(raw: string): string {
  const extracted = extractJsonString(raw);
  try {
    JSON.parse(extracted);
    return extracted;
  } catch {
    // Salvage complete beat objects from truncated {"beats": [ ... ]} responses by tracking brace depth
    const beatsMatch = extracted.match(/"beats"\s*:\s*\[/);
    if (beatsMatch && beatsMatch.index !== undefined) {
      const arrStart = beatsMatch.index + beatsMatch[0].length;
      const validObjs: string[] = [];
      let depth = 0;
      let objStart = -1;
      let inString = false;
      let escaped = false;
      for (let i = arrStart; i < extracted.length; i++) {
        const ch = extracted[i];
        if (escaped) { escaped = false; continue; }
        if (ch === '\\' && inString) { escaped = true; continue; }
        if (ch === '"') { inString = !inString; continue; }
        if (inString) continue;
        if (ch === '{') {
          if (depth === 0) objStart = i;
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0 && objStart !== -1) {
            const candidate = extracted.slice(objStart, i + 1);
            try {
              JSON.parse(candidate);
              validObjs.push(candidate);
            } catch {}
            objStart = -1;
          }
        }
      }
      if (validObjs.length > 0) {
        return `{"beats":[${validObjs.join(',')}]}`;
      }
    }
    throw new Error('Invalid JSON from LLM');
  }
}

export class ScriptStudioService {
  private static async callLLM(systemPrompt: string, userPrompt: string, useLongformModel = false, jsonMode = true): Promise<string> {
    const groqKey = CONFIG.GROQ_API_KEY;
    const anthropicKey = (process.env.ANTHROPIC_API_KEY || '').trim();
    const longformModel = (process.env.LONGFORM_MODEL || '').trim();

    if (useLongformModel && anthropicKey && longformModel.startsWith('claude')) {
      const res = await axios.post(
        'https://api.anthropic.com/v1/messages',
        {
          model: longformModel,
          max_tokens: 4096,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }]
        },
        {
          headers: {
            'x-api-key': anthropicKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json'
          },
          timeout: 45000
        }
      );
      const text = res.data?.content?.[0]?.text;
      if (text) return jsonMode ? extractJsonString(text) : text;
    }

    if (!groqKey) {
      throw new Error('GROQ_API_KEY is missing in environment variables.');
    }

    const groq = new Groq({ apiKey: groqKey, timeout: 40000, maxRetries: 1 });
    const fastModel = (process.env.FAST_MODEL || 'openai/gpt-oss-120b').trim();
    const models = Array.from(
      new Set(
        (useLongformModel
          ? ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', longformModel, 'qwen/qwen3.8-27b']
          : ['openai/gpt-oss-120b', fastModel, 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b']
        ).filter(Boolean)
      )
    );

    const errors: string[] = [];
    for (const model of models) {
      const isGptOss = model.includes('gpt-oss');
      const useJsonObj = jsonMode && !isGptOss;
      const maxTokens = model.includes('qwen') ? 850 : 3000;
      const attemptModes = useJsonObj ? [true, false] : [false];

      for (const withResponseFormat of attemptModes) {
        let rateLimitRetries = 0;
        while (true) {
          try {
            const completion = await groq.chat.completions.create({
              model,
              messages: [
                { role: 'system', content: jsonMode ? `${systemPrompt}\nRespond with ONLY valid JSON.` : systemPrompt },
                { role: 'user', content: userPrompt }
              ],
              ...(withResponseFormat ? { response_format: { type: 'json_object' } } : {}),
              ...(isGptOss ? { reasoning_effort: 'low' as any } : {}),
              max_tokens: maxTokens,
              temperature: 0.4
            });
            const content = completion?.choices?.[0]?.message?.content;
            if (!content || !content.trim()) {
              throw new Error(`Empty response from ${model}`);
            }
            if (!jsonMode) return content;
            return tryParseOrRepairJson(content);
          } catch (err: any) {
            const msg = err?.message || String(err);
            errors.push(`${model}: ${msg}`);
            console.warn(`LLM model ${model} failed:`, msg);
            if (/429|rate.?limit/i.test(msg) && rateLimitRetries < 2) {
              rateLimitRetries++;
              const match = msg.match(/try again in ([\d.]+)s/i);
              const waitMs = match ? Math.min(15000, Math.ceil(parseFloat(match[1]) * 1000) + 500) : 5000;
              await new Promise((r) => setTimeout(r, waitMs));
              continue;
            }
            if (!/json_validate_failed/i.test(msg)) {
              break;
            }
            break;
          }
        }
      }
    }
    throw new Error(`LLM call failed: ${errors.join(' | ') || 'All candidate models failed'}`);
  }

  private static async fetchYouTubeAutocomplete(topic: string): Promise<string[]> {
    try {
      const res = await axios.get('https://suggestqueries.google.com/complete/search', {
        params: { client: 'youtube', ds: 'yt', q: topic },
        timeout: 4000
      });
      const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
      const jsonMatch = text.match(/\[.*\]/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed[1])) {
          return parsed[1].map((item: any) => (Array.isArray(item) ? String(item[0]) : String(item))).slice(0, 10);
        }
      }
    } catch {}
    return [];
  }

  /**
   * Stage A: Generate 10 search-first question-driven video candidates
   */
  static async generateIdeas(topic: string): Promise<{ project: ScriptProjectRecord; candidates: IdeaCandidate[]; autocomplete: string[] }> {
    const cleanTopic = topic.trim();
    if (!cleanTopic) throw new Error('Topic is required');

    const autocomplete = await this.fetchYouTubeAutocomplete(cleanTopic);
    const systemPrompt = `You are a YouTube Search-First Strategist for an animated stick-figure Psychology & Human Behavior channel (like PsychToons / Casually Explained).
A brand-new channel wins by answering specific psychological struggles, cognitive biases, and human-behavior curiosities that people search for—NEVER generic listicles ("10 Productivity Hacks").
Generate 10 candidate video concepts phrased as relatable, counterintuitive questions.
Return STRICT JSON ONLY:
{
  "candidates": [
    {
      "id": "c1",
      "question": "Specific relatable question under 65 chars?",
      "stance": "Clear, witty psychological insight or perspective",
      "whyTinyChannelWins": "Why search intent or curiosity favors this specific deep dive"
    }
  ]
}`;

    const userPrompt = `Topic: "${cleanTopic}"
YouTube Autocomplete Suggestions (if available): ${autocomplete.length ? autocomplete.join(' | ') : 'None'}
Generate 10 distinct, high-intent candidates.`;

    const raw = await this.callLLM(systemPrompt, userPrompt, false, true);
    const parsed = JSON.parse(raw);
    const candidates: IdeaCandidate[] = (parsed.candidates || []).slice(0, 10).map((c: any, idx: number) => ({
      id: String(c.id || `c${idx + 1}`),
      question: String(c.question || '').trim(),
      stance: String(c.stance || '').trim(),
      whyTinyChannelWins: String(c.whyTinyChannelWins || '').trim()
    }));

    if (candidates.length === 0) throw new Error('Failed to generate candidate video angles.');

    const themes: StyleSeed['theme'][] = ['psych_warm', 'ink_slate', 'sage_earth', 'midnight_study'];
    const hooks: StyleSeed['hookType'][] = ['paradox', 'consequence', 'number_shock', 'myth_bust'];
    const styleSeed: StyleSeed = {
      theme: themes[Math.floor(Math.random() * themes.length)],
      layoutSet: ['medium_scene', 'close_up_head', 'prop_focus', 'diagram_metaphor'],
      transitionSet: Math.random() > 0.5 ? ['hard', 'whip', 'hard'] : ['hard', 'slide', 'whip'],
      hookType: hooks[Math.floor(Math.random() * hooks.length)],
      chapterCountTarget: Math.random() > 0.5 ? 6 : 5
    };

    const id = uuidv4();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO script_projects (id, topic, candidates_json, style_seed, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'idea', ?, ?)`,
      id, cleanTopic, JSON.stringify(candidates), JSON.stringify(styleSeed), now, now
    );

    const project = (await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', id))!;
    return { project, candidates, autocomplete };
  }

  /**
   * Stage B: Research-only ingestion (articles, notes, YouTube audio-only transcript -> facts.json).
   * NEVER downloads or stores foreign creators' video files.
   */
  static async runResearch(projectId: string, urls: string[], pastedNotes: string): Promise<{ facts: FactItem[]; project: ScriptProjectRecord }> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const gatheredSources: Array<{ sourceUrl: string; text: string }> = [];
    if (pastedNotes.trim()) {
      gatheredSources.push({ sourceUrl: 'user_notes', text: pastedNotes.trim().slice(0, 12000) });
    }

    const tmpDir = path.join(CONFIG.STORAGE_DIR, `research_${projectId}`);
    if (!fs.existsSync(tmpDir)) fs.mkdirSync(tmpDir, { recursive: true });

    try {
      for (const rawUrl of urls) {
        const url = rawUrl.trim();
        if (!url) continue;

        const isYouTube = /(?:youtube\.com|youtu\.be)/i.test(url);
        if (isYouTube) {
          // Try YouTube captions first (fast, no video file), then audio-only Whisper fallback
          try {
            const cmd = await ensureYtDlpBinary();
            const env = getYtDlpEnv();
            const cookiePath = path.join(CONFIG.STORAGE_DIR, 'cookies.txt');
            const cookieArgs = fs.existsSync(cookiePath) ? ['--cookies', cookiePath] : [];
            const baseYtArgs = [
              ...cookieArgs,
              '--no-playlist',
              '--js-runtimes', `node:${process.execPath}`,
              '--remote-components', 'ejs:github'
            ];

            // 1. Try subtitles/auto-captions first
            const subPrefix = path.join(tmpDir, `yt_sub_${Date.now()}`);
            await new Promise<void>((resolve) => {
              const child = spawn(cmd, [
                ...baseYtArgs,
                '--skip-download',
                '--write-sub',
                '--write-auto-sub',
                '--sub-lang', 'en,en-US,en-GB',
                '--sub-format', 'vtt',
                '-o', subPrefix,
                url
              ], { env });
              const timer = setTimeout(() => { try { child.kill(); } catch {} resolve(); }, 25000);
              child.on('close', () => { clearTimeout(timer); resolve(); });
              child.on('error', () => { clearTimeout(timer); resolve(); });
            });

            const vttFile = fs.readdirSync(tmpDir).find((f) => f.startsWith(path.basename(subPrefix)) && f.endsWith('.vtt'));
            if (vttFile) {
              const rawVtt = fs.readFileSync(path.join(tmpDir, vttFile), 'utf-8');
              const cleanText = rawVtt
                .replace(/^WEBVTT[\s\S]*?\n\n/m, '')
                .replace(/\d{2}:\d{2}:\d{2}\.\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}\.\d{3}.*/g, '')
                .replace(/<[^>]+>/g, ' ')
                .replace(/\s+/g, ' ')
                .trim();
              if (cleanText.length > 40) {
                gatheredSources.push({ sourceUrl: url, text: cleanText.slice(0, 14000) });
                continue;
              }
            }

            // 2. Fallback: audio-only download + Groq Whisper (delete audio immediately)
            const audioOut = path.join(tmpDir, `yt_audio_${Date.now()}.mp3`);
            await new Promise<void>((resolve, reject) => {
              const child = spawn(cmd, [
                ...baseYtArgs,
                '--extract-audio',
                '--audio-format', 'mp3',
                '--audio-quality', '5',
                '-o', audioOut,
                url
              ], { env });
              const timer = setTimeout(() => { try { child.kill(); } catch {} reject(new Error('Audio fetch timed out')); }, 60000);
              child.on('close', (code) => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`yt-dlp audio exit ${code}`)); });
              child.on('error', reject);
            });

            if (fs.existsSync(audioOut)) {
              const tr = await transcribeAudio(audioOut);
              try { fs.unlinkSync(audioOut); } catch {}
              if (tr.text && tr.text.trim().length > 20) {
                gatheredSources.push({ sourceUrl: url, text: tr.text.slice(0, 14000) });
              }
            }
          } catch (err: any) {
            console.warn(`YouTube research warning for ${url}:`, err.message);
          }
        } else {
          try {
            const page = await axios.get(url, { timeout: 12000, headers: { 'User-Agent': 'Mozilla/5.0' } });
            const stripped = String(page.data || '')
              .replace(/<script[\s\S]*?<\/script>/gi, ' ')
              .replace(/<style[\s\S]*?<\/style>/gi, ' ')
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 12000);
            if (stripped.length > 50) {
              gatheredSources.push({ sourceUrl: url, text: stripped });
            }
          } catch (err: any) {
            console.warn(`Article fetch warning for ${url}:`, err.message);
          }
        }
      }
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }

    if (gatheredSources.length === 0) {
      throw new Error('Provide at least one article URL, YouTube link, or pasted research notes.');
    }

    const systemPrompt = `Extract concrete, verifiable facts from these research inputs.
Rules:
- Paraphrase every statement clearly.
- Any direct quote MUST be 15 words or fewer.
- Return STRICT JSON:
{
  "facts": [
    { "id": "F1", "claim": "Paraphrased factual statement", "sourceUrl": "exact source URL", "quote": "optional <=15 word quote" }
  ]
}`;

    const userPrompt = `Angle: ${project.selected_angle || project.topic}\n\nSources:\n${gatheredSources.map((s) => `SOURCE (${s.sourceUrl}):\n${s.text}`).join('\n\n')}`;
    const raw = await this.callLLM(systemPrompt, userPrompt, false, true);
    const parsed = JSON.parse(raw);

    const facts: FactItem[] = (parsed.facts || []).map((f: any, idx: number) => {
      const quoteWords = String(f.quote || '').trim().split(/\s+/).filter(Boolean).slice(0, 15).join(' ');
      return {
        id: String(f.id || `F${idx + 1}`),
        claim: String(f.claim || '').trim(),
        sourceUrl: String(f.sourceUrl || gatheredSources[0].sourceUrl),
        ...(quoteWords ? { quote: quoteWords } : {})
      };
    });

    if (facts.length === 0) throw new Error('No usable facts extracted from research sources.');

    const workDir = path.join(CONFIG.STORAGE_DIR, `script_${projectId}`);
    if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });
    fs.writeFileSync(path.join(workDir, 'facts.json'), JSON.stringify(facts, null, 2), 'utf-8');

    await db.run(
      "UPDATE script_projects SET facts_json = ?, status = 'research', updated_at = ? WHERE id = ?",
      JSON.stringify(facts), new Date().toISOString(), projectId
    );

    const updated = (await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId))!;
    return { facts, project: updated };
  }

  /**
   * Auto-discover high-signal web articles, Wikipedia context, and YouTube caption sources for a project.
   */
  static async autoDiscoverAndResearch(
    projectId: string,
    extraUrls: string[] = [],
    extraNotes: string = ''
  ): Promise<{ facts: FactItem[]; discoveredUrls: string[]; project: ScriptProjectRecord }> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const querySeed = (project.selected_angle || project.topic || '').split('—')[0].trim();
    const discoveredUrls: string[] = [];
    const autoNotes: string[] = [];
    if (extraNotes.trim()) autoNotes.push(extraNotes.trim());

    // 1. DuckDuckGo HTML search for authoritative articles
    try {
      const ddgRes = await axios.get('https://html.duckduckgo.com/html/', {
        params: { q: querySeed },
        headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
        timeout: 10000
      });
      const html = String(ddgRes.data || '');
      const linkMatches = [...html.matchAll(/uddg=([^&"']+)/g)];
      for (const m of linkMatches) {
        try {
          const decoded = decodeURIComponent(m[1]);
          if (/^https?:\/\//i.test(decoded) && !/duckduckgo\.com|youtube\.com|youtu\.be/i.test(decoded)) {
            if (!discoveredUrls.includes(decoded)) discoveredUrls.push(decoded);
          }
        } catch {}
        if (discoveredUrls.length >= 4) break;
      }
    } catch (err: any) {
      console.warn('Auto-research DuckDuckGo search warning:', err.message);
    }

    // 2. Wikipedia API for verified background context
    try {
      const wikiSearch = await axios.get('https://en.wikipedia.org/w/api.php', {
        params: { action: 'query', list: 'search', srsearch: querySeed, format: 'json', srlimit: 2 },
        headers: { 'User-Agent': 'ShortsForge/1.0' },
        timeout: 8000
      });
      const topTitle = wikiSearch.data?.query?.search?.[0]?.title;
      if (topTitle) {
        const wikiPage = await axios.get('https://en.wikipedia.org/w/api.php', {
          params: { action: 'query', prop: 'extracts', explaintext: 1, exchars: 5000, titles: topTitle, format: 'json' },
          headers: { 'User-Agent': 'ShortsForge/1.0' },
          timeout: 8000
        });
        const pages = wikiPage.data?.query?.pages || {};
        const firstPage: any = Object.values(pages)[0];
        if (firstPage?.extract && String(firstPage.extract).length > 100) {
          autoNotes.push(`Wikipedia (${topTitle}):\n${String(firstPage.extract).slice(0, 5000)}`);
        }
      }
    } catch (err: any) {
      console.warn('Auto-research Wikipedia warning:', err.message);
    }

    // 3. YouTube search (metadata only, captions extracted in runResearch)
    try {
      const cmd = await ensureYtDlpBinary();
      const env = getYtDlpEnv();
      const ytJson = await new Promise<string>((resolve) => {
        let out = '';
        const child = spawn(cmd, ['--dump-single-json', '--flat-playlist', `ytsearch2:${querySeed}`], { env });
        const timer = setTimeout(() => { try { child.kill(); } catch {} resolve(out); }, 15000);
        child.stdout.on('data', (d) => { out += d.toString(); });
        child.on('close', () => { clearTimeout(timer); resolve(out); });
        child.on('error', () => { clearTimeout(timer); resolve(out); });
      });
      if (ytJson.trim()) {
        const parsed = JSON.parse(ytJson);
        for (const entry of (parsed.entries || []).slice(0, 2)) {
          const vidUrl = entry.url || (entry.id ? `https://www.youtube.com/watch?v=${entry.id}` : '');
          if (vidUrl && !discoveredUrls.includes(vidUrl)) discoveredUrls.push(vidUrl);
        }
      }
    } catch (err: any) {
      console.warn('Auto-research YouTube search warning:', err.message);
    }

    const mergedUrls = Array.from(new Set([...extraUrls.filter(Boolean), ...discoveredUrls])).slice(0, 7);
    const res = await this.runResearch(projectId, mergedUrls, autoNotes.join('\n\n'));
    return { ...res, discoveredUrls: mergedUrls };
  }

  /**
   * Stage C (Auto): Generate 3 sharp, human-sounding editorial My Take opinions from the facts & angle.
   */
  static async generateMyTakes(projectId: string): Promise<{ takes: string[]; project: ScriptProjectRecord }> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const facts: FactItem[] = JSON.parse(project.facts_json || '[]');
    const systemPrompt = `You are a sharp, witty psychology & human-behavior storyteller (like PsychToons).
Given a video angle and research facts, write 3 distinct first-person "My Take" observations.
Rules:
- Each take must be 1 to 2 punchy, relatable spoken sentences in first person ("Notice how...", "Here is the quiet trap most of us fall into...", "What actually surprised me...").
- Sound human, conversational, and observant—NEVER robotic self-help clichés.
- Return STRICT JSON: { "takes": ["take 1", "take 2", "take 3"] }`;

    const userPrompt = `Angle: ${project.selected_angle || project.topic}\nFacts:\n${facts.slice(0, 15).map((f) => `- ${f.claim}`).join('\n')}`;
    const raw = await this.callLLM(systemPrompt, userPrompt, false, true);
    const parsed = JSON.parse(raw);
    const takes: string[] = (parsed.takes || []).map((t: any) => String(t).trim()).filter(Boolean).slice(0, 4);
    if (takes.length < 2) throw new Error('Failed to generate My Take opinions.');

    await db.run(
      "UPDATE script_projects SET my_takes_json = ?, status = 'my_take', updated_at = ? WHERE id = ?",
      JSON.stringify(takes), new Date().toISOString(), projectId
    );
    const updated = (await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId))!;
    return { takes, project: updated };
  }

  /**
   * Auto-pick a fresh high-intent topic if the user leaves the topic blank.
   */
  static async autoPickTopic(): Promise<string> {
    const autocomplete = await this.fetchYouTubeAutocomplete('psychology of');
    const recent = await db.all<{ topic: string }>('SELECT topic FROM script_projects ORDER BY created_at DESC LIMIT 10');
    const used = recent.map((r) => r.topic.toLowerCase());
    const fresh = autocomplete.find((q) => !used.some((u) => u.includes(q.toLowerCase()) || q.toLowerCase().includes(u)));
    if (fresh) return fresh;

    const raw = await this.callLLM(
      'Return STRICT JSON: { "topic": "One counterintuitive psychology or human-behavior YouTube video topic under 60 chars" }',
      `Avoid these already-used topics: ${used.join(', ') || 'none'}.`,
      false,
      true
    );
    const parsed = JSON.parse(raw);
    return String(parsed.topic || 'Why Your Brain Sabotages You at 2 AM').trim();
  }

  /**
   * Stage D: Generate 5-7 chapter outline (strongest moment at ~2/3, re-hooks every 2-3 min, open loops)
   */
  static async generateOutline(projectId: string): Promise<{ outline: any; project: ScriptProjectRecord }> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const facts: FactItem[] = JSON.parse(project.facts_json || '[]');
    const myTakes: string[] = JSON.parse(project.my_takes_json || '[]');
    const seed: StyleSeed = JSON.parse(project.style_seed || '{}');
    if (myTakes.length < 2) throw new Error('Add 2 to 4 personal My Take opinions before generating the outline.');

    const lessons = await db.all<{ pattern: string; lesson: string }>('SELECT pattern, lesson FROM learn_lessons ORDER BY created_at DESC LIMIT 8');

    const systemPrompt = `You are an elite YouTube Documentary Outliner.
Rules:
- Hook + ${seed.chapterCountTarget || 6} chapters (between 5 and 7).
- NO greeting, NO logo, NO self-introduction before the first payoff.
- Each chapter answers ONE specific question and ends on an OPEN LOOP into the next chapter.
- Place the single strongest revelation ~2/3 of the way through (e.g. Chapter 4 or 5).
- Include a re-hook every 2-3 minutes.
- End with a short outro teasing the next video.
- NEVER present the narrator as a human expert giving health, legal, financial, or political advice.
${lessons.length ? `\nPAST RETENTION LESSONS TO APPLY:\n${lessons.map((l) => `- ${l.pattern}: ${l.lesson}`).join('\n')}` : ''}

Return STRICT JSON:
{
  "chapters": [
    {
      "index": 1,
      "title": "Chapter title",
      "questionAnswered": "Question this chapter answers",
      "openLoopOut": "Unanswered curiosity bridge to next chapter",
      "reHook": "Optional 2-3 min re-hook line",
      "factIds": ["F1", "F2"],
      "myTakeIndex": 0
    }
  ],
  "outroTease": "Short teaser for the next video"
}`;

    const userPrompt = `Angle: ${project.selected_angle || project.topic}
My Takes (must weave in first person):
${myTakes.map((t, i) => `[Take ${i}] ${t}`).join('\n')}
Facts:
${facts.map((f) => `[${f.id}] ${f.claim}`).join('\n')}`;

    const raw = await this.callLLM(systemPrompt, userPrompt, false, true);
    const outline = JSON.parse(raw);

    await db.run(
      "UPDATE script_projects SET outline_json = ?, status = 'outline', updated_at = ? WHERE id = ?",
      JSON.stringify(outline), new Date().toISOString(), projectId
    );
    const updated = (await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId))!;
    return { outline, project: updated };
  }

  /**
   * Stage E: Generate per-chapter beats (1,300-1,600 words total), write Hook LAST, fact-check & similarity-check
   */
  static async generateScript(
    projectId: string,
    onProgress?: (msg: string, doneCount: number, totalCount: number) => Promise<void>
  ): Promise<{
    beats: ScriptBeat[];
    wordCount: number;
    myTakeCount: number;
    flaggedCount: number;
    similarityWarning: string | null;
    project: ScriptProjectRecord;
  }> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const facts: FactItem[] = JSON.parse(project.facts_json || '[]');
    const myTakes: string[] = JSON.parse(project.my_takes_json || '[]');
    const outline = JSON.parse(project.outline_json || '{}');
    const seed: StyleSeed = JSON.parse(project.style_seed || '{}');
    const chapters: any[] = outline.chapters || [];
    if (chapters.length === 0) throw new Error('Generate the outline first.');

    const allBeats: ScriptBeat[] = [];
    const allowedVisualTypes: Array<ScriptBeat['visual']['type']> = ['stick_scene', 'prop_focus', 'diagram', 'comparison', 'stat_card', 'timeline', 'chapter_title'];
    const validBackdrops = ['cream_paper', 'dark_bedroom', 'sage_horizon', 'warm_interior', 'aged_parchment'] as const;
    const validFramings = ['medium_scene', 'close_up_head', 'prop_focus', 'diagram_metaphor'] as const;
    const validPoses = ['idle', 'walking', 'thinking', 'slumped', 'pointing', 'panicking', 'lightbulb', 'phone_bed', 'climbing', 'talking_duo'] as const;
    const validExpressions = ['neutral', 'stressed', 'shocked', 'sad', 'smirk', 'happy', 'determined'] as const;
    const validProps = ['none', 'alarm_clock', 'smartphone', 'lightbulb', 'brain_scribble', 'signpost', 'tally_marks', 'three_blocks', 'balance_scale', 'arrow_callout', 'mountain_curve'] as const;
    const validSfx = ['pop', 'whoosh', 'ding', 'boom', 'tick', 'none'] as const;

    const sanitizeScene = (rawScene: any, onScreenText?: string, idx = 0): StickSceneSpec => ({
      backdrop: validBackdrops.includes(rawScene?.backdrop) ? rawScene.backdrop : (idx % 4 === 1 ? 'dark_bedroom' : idx % 3 === 2 ? 'sage_horizon' : 'cream_paper'),
      framing: validFramings.includes(rawScene?.framing) ? rawScene.framing : (idx % 4 === 3 ? 'close_up_head' : idx % 5 === 2 ? 'prop_focus' : 'medium_scene'),
      pose: validPoses.includes(rawScene?.pose) ? rawScene.pose : validPoses[idx % validPoses.length],
      expression: validExpressions.includes(rawScene?.expression) ? rawScene.expression : validExpressions[idx % validExpressions.length],
      prop: validProps.includes(rawScene?.prop) ? rawScene.prop : 'none',
      sfx: validSfx.includes(rawScene?.sfx) ? rawScene.sfx : (idx % 3 === 0 ? 'pop' : 'none'),
      onScreenText
    });

    // Generate each chapter individually (with live progress updates)
    for (let chIdx = 0; chIdx < chapters.length; chIdx++) {
      const ch = chapters[chIdx];
      if (onProgress) {
        await onProgress(`Writing & storyboarding Chapter ${chIdx + 1}/${chapters.length}: ${ch.title}...`, chIdx, chapters.length + 1);
      }
      const systemPrompt = `Write spoken PsychToons-style psychology explainer beats + stick-figure scene choreography for Chapter ${ch.index}: "${ch.title}".
Rules:
- 180 to 230 words total for this chapter.
- Conversational, vivid, relatable spoken English—concrete micro-stories ("Picture yourself at 2 AM staring at your phone..."), contractions, "but"/"therefore" turns.
- BANNED PHRASES (NEVER USE): ${BANNED_PHRASES.join(', ')}.
- Weave in the assigned "My Take" in first person if provided.
- Put matching factIds in "factIds" ONLY (NEVER put ["F1"] inside spoken "text"!).
- Break into 5 to 6 crisp beats of 2 to 5 seconds each (~12-22 words per beat).
- Vary framing, pose, expression, and prop across beats so the camera constantly shifts scale like PsychToons (medium_scene -> close_up_head -> prop_focus -> diagram_metaphor).
- Scene choices:
  - backdrop: cream_paper | dark_bedroom | sage_horizon | warm_interior | aged_parchment
  - framing: medium_scene | close_up_head | prop_focus | diagram_metaphor
  - pose: idle | walking | thinking | slumped | pointing | panicking | lightbulb | phone_bed | climbing | talking_duo
  - expression: neutral | stressed | shocked | sad | smirk | happy | determined
  - prop: none | alarm_clock | smartphone | lightbulb | brain_scribble | signpost | tally_marks | three_blocks | balance_scale | arrow_callout | mountain_curve
  - sfx: pop | whoosh | ding | boom | tick | none
- Keep "onScreenText" empty on most beats, using short 1-3 word uppercase labels ONLY for signposts/diagrams (e.g. "THE TOLL", "2:00 AM", "EFFORT").

Return STRICT JSON:
{
  "beats": [
    {
      "text": "Spoken line for this beat.",
      "visual": {
        "type": "stick_scene",
        "onScreenText": "",
        "scene": {
          "backdrop": "cream_paper",
          "framing": "medium_scene",
          "pose": "thinking",
          "expression": "stressed",
          "prop": "brain_scribble",
          "sfx": "pop"
        }
      },
      "emphasisWords": ["ONE", "WORD"],
      "factIds": ["F1"],
      "myTakeUsed": false
    }
  ]
}`;

      const assignedTake = ch.myTakeIndex !== undefined && myTakes[ch.myTakeIndex] ? myTakes[ch.myTakeIndex] : '';
      const userPrompt = `Angle: ${project.selected_angle || project.topic}
Question to answer: ${ch.questionAnswered}
Open loop at end: ${ch.openLoopOut}
${assignedTake ? `Creator's My Take to weave in first person: "${assignedTake}"` : ''}
Facts:
${facts.map((f) => `[${f.id}] ${f.claim}`).join('\n')}`;

      const raw = await this.callLLM(systemPrompt, userPrompt, true, true);
      const parsed = JSON.parse(raw);
      for (const b of parsed.beats || []) {
        let txt = String(b.text || '').trim();
        for (const banned of BANNED_PHRASES) {
          txt = txt.replace(new RegExp(banned, 'gi'), '').replace(/\s{2,}/g, ' ').trim();
        }
        if (!txt) continue;
        const factIds = Array.isArray(b.factIds) ? b.factIds.map(String) : [];
        const onScreenText = b.visual?.onScreenText ? String(b.visual.onScreenText).slice(0, 28) : undefined;
        allBeats.push({
          id: uuidv4(),
          chapterIndex: Number(ch.index),
          chapterTitle: String(ch.title),
          text: txt,
          visual: {
            type: allowedVisualTypes.includes(b.visual?.type) ? b.visual.type : 'stick_scene',
            onScreenText,
            scene: sanitizeScene(b.visual?.scene, onScreenText, allBeats.length)
          },
          emphasisWords: Array.isArray(b.emphasisWords) ? b.emphasisWords.map(String) : [],
          factIds,
          myTakeUsed: Boolean(b.myTakeUsed),
          flaggedUnverified: false
        });
      }
    }

    // Write the 0-30s Hook LAST so it promises only what the chapters actually deliver
    if (onProgress) {
      await onProgress('Writing & choreographing 0-30s Cold-Open Hook...', chapters.length, chapters.length + 1);
    }
    const hookRaw = await this.callLLM(
      `Write the 0-30s Cold-Open Hook for this completed stick-figure psychology video.
Structure:
- Beat 1 (0-10s): Vivid relatable hook scene (e.g. alarm clock / 2 AM phone / brain trap).
- Beat 2 (10-20s): Why it silently runs the viewer's day.
- Beat 3 (20-30s): One-line curiosity roadmap.
NO greeting, NO logo, NO banned phrases.
Return STRICT JSON: { "beats": [{ "text": "...", "visual": { "type": "prop_focus", "onScreenText": "...", "scene": { "backdrop": "dark_bedroom", "framing": "prop_focus", "pose": "phone_bed", "expression": "stressed", "prop": "alarm_clock", "sfx": "tick" } }, "emphasisWords": ["..."], "factIds": ["F1"] }] }`,
      `Angle: ${project.selected_angle || project.topic}\nKey takeaways delivered:\n${chapters.map((c) => `- ${c.title}: ${c.questionAnswered}`).join('\n')}`,
      true,
      true
    );
    const hookParsed = JSON.parse(hookRaw);
    const hookBeats: ScriptBeat[] = (hookParsed.beats || []).map((b: any, hIdx: number) => {
      const onScreenText = b.visual?.onScreenText ? String(b.visual.onScreenText).slice(0, 28) : undefined;
      return {
        id: uuidv4(),
        chapterIndex: 0,
        chapterTitle: 'Cold-Open Hook',
        text: String(b.text || '').trim(),
        visual: {
          type: allowedVisualTypes.includes(b.visual?.type) ? b.visual.type : 'stick_scene',
          onScreenText,
          scene: sanitizeScene(b.visual?.scene, onScreenText, hIdx)
        },
        emphasisWords: Array.isArray(b.emphasisWords) ? b.emphasisWords.map(String) : [],
        factIds: Array.isArray(b.factIds) ? b.factIds.map(String) : [],
        myTakeUsed: false,
        flaggedUnverified: false
      };
    });

    const finalBeats = [...hookBeats, ...allBeats];
    const wordCount = finalBeats.reduce((acc, b) => acc + b.text.split(/\s+/).filter(Boolean).length, 0);
    const myTakeCount = finalBeats.filter((b) => b.myTakeUsed).length;
    const flaggedCount = finalBeats.filter((b) => b.flaggedUnverified).length;

    const structureSignature = computeStructureSignature(seed, finalBeats);
    const recent = await db.all<{ id: string; title: string | null; structure_signature: string | null }>(
      'SELECT id, title, structure_signature FROM script_projects WHERE id != ? AND structure_signature IS NOT NULL ORDER BY created_at DESC LIMIT 5',
      projectId
    );
    let similarityWarning: string | null = null;
    for (const r of recent) {
      const sim = scoreStructureSimilarity(structureSignature, r.structure_signature || '');
      if (sim >= 0.8) {
        similarityWarning = `Structure is ${Math.round(sim * 100)}% similar to recent project "${r.title || r.id}". Consider varying hook/transitions.`;
        break;
      }
    }

    await db.run(
      "UPDATE script_projects SET beats_json = ?, structure_signature = ?, status = 'script', updated_at = ? WHERE id = ?",
      JSON.stringify(finalBeats), structureSignature, new Date().toISOString(), projectId
    );

    const updated = (await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId))!;
    return { beats: finalBeats, wordCount, myTakeCount, flaggedCount, similarityWarning, project: updated };
  }

  /**
   * Stage M: Packaging (5 honest titles <=60 chars, 3 distinct thumbnail concepts, description with credits)
   */
  static async generatePackaging(projectId: string, musicCredits: string[] = [], pexelsCredits: string[] = []): Promise<any> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const beats: ScriptBeat[] = JSON.parse(project.beats_json || '[]');
    const facts: FactItem[] = JSON.parse(project.facts_json || '[]');

    const raw = await this.callLLM(
      `Generate YouTube packaging strictly grounded in this psychology/human-behavior script.
Return STRICT JSON:
{
  "titles": ["5 honest curiosity titles <= 60 chars each, meaningfully different angles"],
  "thumbnailConcepts": [
    { "headline": "1-3 WORDS MAX", "sublabel": "PSYCHOLOGY", "accent": "#B86B52", "pose": "panicking", "expression": "shocked" },
    { "headline": "1-3 WORDS MAX", "sublabel": "MINDSET", "accent": "#5C768D", "pose": "thinking", "expression": "stressed" },
    { "headline": "1-3 WORDS MAX", "sublabel": "THE TRAP", "accent": "#C99E52", "pose": "lightbulb", "expression": "smirk" }
  ],
  "tags": ["psychology", "selfimprovement", "humanbehavior"],
  "pinnedComment": "Relatable question to spark viewer comments"
}`,
      `Angle: ${project.selected_angle || project.topic}\nScript summary:\n${beats.slice(0, 12).map((b) => b.text).join(' ')}`,
      false,
      true
    );

    const pkg = JSON.parse(raw);
    const titles: string[] = (pkg.titles || []).slice(0, 5).map((t: any) => String(t).slice(0, 60));

    // Chapter timestamps from beat startSec
    const seenChapters = new Set<number>();
    const timestampLines: string[] = [];
    for (const b of beats) {
      if (!seenChapters.has(b.chapterIndex)) {
        seenChapters.add(b.chapterIndex);
        const s = Math.max(0, Math.floor(b.startSec || 0));
        const stamp = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
        timestampLines.push(`${stamp} - ${b.chapterTitle}`);
      }
    }

    const sourceList = [...new Set(facts.map((f) => f.sourceUrl).filter((u) => u && u !== 'user_notes'))];
    const descriptionParts = [
      titles[0] || project.topic,
      '',
      'TIMESTAMPS:',
      ...timestampLines,
      ...(sourceList.length ? ['', 'SOURCES:', ...sourceList] : []),
      ...(pexelsCredits.length ? ['', 'STOCK VIDEO CREDITS (Pexels):', ...pexelsCredits] : []),
      ...(musicCredits.length ? ['', 'MUSIC CREDITS (YouTube Audio Library):', ...musicCredits] : [])
    ];
    const description = descriptionParts.join('\n');

    await db.run(
      'UPDATE script_projects SET title = COALESCE(title, ?), description = ?, tags_json = ?, pinned_comment = ?, thumbnail_variants_json = ?, updated_at = ? WHERE id = ?',
      titles[0] || project.topic,
      description,
      JSON.stringify(pkg.tags || []),
      pkg.pinnedComment || '',
      JSON.stringify(pkg.thumbnailConcepts || []),
      new Date().toISOString(),
      projectId
    );

    return {
      titles,
      thumbnailConcepts: pkg.thumbnailConcepts || [],
      description,
      tags: pkg.tags || [],
      pinnedComment: pkg.pinnedComment || ''
    };
  }

  /**
   * Stage N: Learn Loop — map retention drop timestamp to a script beat & store lesson in DB + lessons.json
   */
  static async recordRetentionLesson(projectId: string, dropTimestamp: number, notes: string = ''): Promise<any> {
    const project = await db.get<ScriptProjectRecord>('SELECT * FROM script_projects WHERE id = ?', projectId);
    if (!project) throw new Error('Script project not found');

    const beats: ScriptBeat[] = JSON.parse(project.beats_json || '[]');
    let beatIdx = beats.findIndex((b) => (b.startSec || 0) <= dropTimestamp && (b.endSec || 0) >= dropTimestamp);
    if (beatIdx < 0) {
      beatIdx = Math.min(beats.length - 1, Math.floor((dropTimestamp / 600) * beats.length));
    }
    const targetBeat = beats[beatIdx];

    const raw = await this.callLLM(
      `Analyze why viewers dropped off at this script beat and write a concise actionable writing rule.
Return STRICT JSON: { "pattern": "short pattern name", "lesson": "specific rewrite rule for future scripts" }`,
      `Drop at ${dropTimestamp}s. Beat text: "${targetBeat?.text || 'N/A'}" (visual: ${targetBeat?.visual?.type || 'unknown'}). Creator notes: ${notes}`,
      false,
      true
    );
    const parsed = JSON.parse(raw);

    const id = uuidv4();
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO learn_lessons (id, project_id, project_type, drop_timestamp, beat_index, pattern, lesson, metrics_json, created_at)
       VALUES (?, ?, 'script_studio', ?, ?, ?, ?, ?, ?)`,
      id, projectId, dropTimestamp, beatIdx, String(parsed.pattern || 'Pacing Drop'), String(parsed.lesson || ''), JSON.stringify({ notes }), now
    );

    const allLessons = await db.all('SELECT * FROM learn_lessons ORDER BY created_at DESC LIMIT 50');
    const lessonsFile = path.join(CONFIG.DATA_DIR, 'lessons.json');
    fs.writeFileSync(lessonsFile, JSON.stringify(allLessons, null, 2), 'utf-8');

    return { id, dropTimestamp, beatIndex: beatIdx, beatText: targetBeat?.text || '', pattern: parsed.pattern, lesson: parsed.lesson };
  }
}
