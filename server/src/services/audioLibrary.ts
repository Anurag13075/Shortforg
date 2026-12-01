import axios from 'axios';
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';
import { FFmpegService } from './ffmpeg.js';
import { transcribeAudio } from './transcriber.js';
import { NarratorService, NARRATOR_VOICES } from './narrator.js';
import type { ScriptBeat } from './scriptStudio.js';

export interface AudioLicenseEntry {
  filename: string;
  title: string;
  artist: string;
  mood?: string;
  attributionRequired: boolean;
}

export function alignBeatsToWords(
  beats: ScriptBeat[],
  words: Array<{ word: string; start: number; end: number }>
): ScriptBeat[] {
  if (!words || words.length === 0) {
    let cursor = 0;
    return beats.map((b) => {
      const dur = Math.max(2.5, Math.min(6.0, b.text.split(/\s+/).length / 2.6));
      const out = { ...b, startSec: Number(cursor.toFixed(2)), endSec: Number((cursor + dur).toFixed(2)) };
      cursor += dur;
      return out;
    });
  }

  let wordIdx = 0;
  return beats.map((beat, idx) => {
    const beatWordCount = Math.max(1, beat.text.split(/\s+/).filter(Boolean).length);
    const startWord = words[Math.min(wordIdx, words.length - 1)];
    const endWordIdx = Math.min(words.length - 1, wordIdx + beatWordCount - 1);
    const endWord = words[endWordIdx];
    wordIdx = Math.min(words.length - 1, endWordIdx + 1);

    const rawStart = startWord ? startWord.start : 0;
    const rawEnd = endWord ? endWord.end : rawStart + 3.5;
    // L-cut: let visual start 0.2s before narration (except beat 0)
    const lCutStart = idx === 0 ? 0 : Math.max(0, rawStart - 0.2);

    return {
      ...beat,
      startSec: Number(lCutStart.toFixed(2)),
      endSec: Number(Math.max(lCutStart + 1.5, rawEnd).toFixed(2))
    };
  });
}

export class AudioLibraryService {
  static getMusicDir(): string {
    return path.resolve((process.env.MUSIC_DIR || 'assets/music').trim());
  }

  static getSfxDir(): string {
    return path.resolve((process.env.SFX_DIR || 'assets/sfx').trim());
  }

  static loadLicenses(dir: string): AudioLicenseEntry[] {
    const file = path.join(dir, 'licenses.json');
    if (!fs.existsSync(file)) return [];
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf-8'));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  static pickMusicTrack(): { path: string; creditLine?: string } | null {
    const dir = this.getMusicDir();
    if (!fs.existsSync(dir)) return null;
    const files = fs.readdirSync(dir).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f));
    if (files.length === 0) return null;

    const chosen = files[Math.floor(Math.random() * files.length)];
    const licenses = this.loadLicenses(dir);
    const meta = licenses.find((l) => l.filename === chosen);
    const creditLine = meta?.attributionRequired
      ? `${meta.title} by ${meta.artist} (YouTube Audio Library)`
      : undefined;

    return { path: path.join(dir, chosen), creditLine };
  }

  static pickTransitionSfx(): string | null {
    const dir = this.getSfxDir();
    if (!fs.existsSync(dir)) return null;
    const files = fs.readdirSync(dir).filter((f) => /\.(mp3|wav|m4a|ogg)$/i.test(f));
    if (files.length === 0) return null;
    return path.join(dir, files[Math.floor(Math.random() * files.length)]);
  }

  /**
   * Synthesize paragraph-by-paragraph voiceover (ElevenLabs with previous_text/next_text continuity, or edge-tts DRAFT VOICE)
   * with 250-450ms gaps, then transcribe with Groq whisper-large-v3 for word timestamps.
   */
  static async generateVoiceoverAndAlign(params: {
    projectId: string;
    beats: ScriptBeat[];
    voiceProvider: 'elevenlabs' | 'edge_tts' | 'user_upload';
    voiceId: string;
    previewOnly?: boolean;
    uploadedVoicePath?: string;
    onProgress?: (msg: string, pct: number) => Promise<void>;
  }): Promise<{
    audioPath: string;
    duration: number;
    words: Array<{ word: string; start: number; end: number }>;
    alignedBeats: ScriptBeat[];
    isDraftVoice: boolean;
  }> {
    const { projectId, beats, voiceProvider, voiceId, previewOnly, uploadedVoicePath, onProgress } = params;
    const workDir = path.join(CONFIG.STORAGE_DIR, `script_${projectId}`);
    if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });

    const finalVoicePath = path.join(workDir, previewOnly ? 'voice_preview.mp3' : 'voice_master.mp3');

    if (voiceProvider === 'user_upload' && uploadedVoicePath && fs.existsSync(uploadedVoicePath)) {
      fs.copyFileSync(uploadedVoicePath, finalVoicePath);
      const tr = await transcribeAudio(finalVoicePath);
      const meta = await FFmpegService.getVideoMetadata(finalVoicePath);
      return {
        audioPath: finalVoicePath,
        duration: meta.duration || 10,
        words: tr.words,
        alignedBeats: alignBeatsToWords(beats, tr.words),
        isDraftVoice: false
      };
    }

    // Group beats into paragraphs by chapterIndex (or 30s preview slice)
    const paragraphs: string[] = [];
    const grouped = new Map<number, string[]>();
    for (const b of beats) {
      if (!grouped.has(b.chapterIndex)) grouped.set(b.chapterIndex, []);
      grouped.get(b.chapterIndex)!.push(b.text);
    }
    for (const [, lines] of grouped) {
      paragraphs.push(lines.join(' '));
      if (previewOnly) break;
    }

    const segMp3s: string[] = [];
    const elevenLabsKey = CONFIG.ELEVENLABS_API_KEY;
    const elevenLabsModel = (process.env.ELEVENLABS_MODEL || 'eleven_multilingual_v2').trim();
    let useElevenLabs = Boolean(elevenLabsKey) && (voiceProvider === 'elevenlabs' || voiceProvider === 'edge_tts');
    const resolvedElevenId = NARRATOR_VOICES[voiceId]?.elevenLabsId || (/^[a-zA-Z0-9]{15,}$/.test(voiceId) ? voiceId : 'pNInz6obpgDQGcFmaJgB');

    for (let i = 0; i < paragraphs.length; i++) {
      const text = paragraphs[i].trim();
      if (!text) continue;
      if (onProgress) {
        const pct = 10 + Math.round((i / Math.max(1, paragraphs.length)) * 11);
        await onProgress(`Synthesizing voiceover chapter ${i + 1}/${paragraphs.length}...`, pct);
      }
      const segPath = path.join(workDir, `para_${previewOnly ? 'prev_' : ''}${i}.mp3`);

      let synthesized = false;
      if (useElevenLabs) {
        try {
          const res = await axios.post(
            `https://api.elevenlabs.io/v1/text-to-speech/${resolvedElevenId}`,
            {
              text,
              model_id: elevenLabsModel,
              previous_text: i > 0 ? paragraphs[i - 1].slice(-300) : undefined,
              next_text: i + 1 < paragraphs.length ? paragraphs[i + 1].slice(0, 300) : undefined,
              voice_settings: { stability: 0.5, similarity_boost: 0.78 }
            },
            {
              headers: {
                'xi-api-key': elevenLabsKey,
                'Content-Type': 'application/json',
                Accept: 'audio/mpeg'
              },
              responseType: 'arraybuffer',
              timeout: 30000
            }
          );
          fs.writeFileSync(segPath, Buffer.from(res.data));
          if (fs.existsSync(segPath) && fs.statSync(segPath).size > 500) {
            synthesized = true;
          }
        } catch (err: any) {
          const msg = err?.message || String(err);
          console.warn(`ElevenLabs TTS failed on paragraph ${i + 1}, falling back:`, msg);
          if (/401|402|403|429|quota/i.test(msg)) {
            useElevenLabs = false;
          }
        }
      }

      if (!synthesized) {
        const tts = await NarratorService.synthesizeSpeech(text, segPath, voiceId, true);
        if (!tts) {
          throw new Error(`TTS synthesis failed on paragraph ${i + 1}. Ensure edge-tts or ELEVENLABS_API_KEY is available.`);
        }
      }

      // Pad 350ms gap after each paragraph
      const paddedPath = path.join(workDir, `para_pad_${previewOnly ? 'prev_' : ''}${i}.mp3`);
      await this.runFfmpeg([
        '-y', '-i', segPath,
        '-af', 'apad=pad_dur=0.35',
        '-c:a', 'libmp3lame', '-b:a', '192k', '-ar', '48000', '-ac', '2',
        paddedPath
      ]);
      segMp3s.push(paddedPath);
    }

    if (segMp3s.length === 0) throw new Error('No voiceover segments were synthesized.');

    if (onProgress) {
      await onProgress('Merging voiceover & running Whisper word alignment...', 22);
    }
    const listFile = path.join(workDir, 'voice_concat.txt');
    fs.writeFileSync(listFile, segMp3s.map((p) => `file '${p.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n'), 'utf-8');
    await this.runFfmpeg(['-y', '-f', 'concat', '-safe', '0', '-i', listFile, '-c', 'copy', finalVoicePath]);

    let tr = { words: [] as Array<{ word: string; start: number; end: number }> };
    try {
      tr = await transcribeAudio(finalVoicePath);
    } catch (err: any) {
      console.warn('Whisper alignment warning, using proportional timing:', err?.message || err);
    }
    const meta = await FFmpegService.getVideoMetadata(finalVoicePath);
    return {
      audioPath: finalVoicePath,
      duration: meta.duration || 10,
      words: tr.words,
      alignedBeats: alignBeatsToWords(beats, tr.words),
      isDraftVoice: !useElevenLabs
    };
  }

  /**
   * Master documentary audio: 80Hz high-pass + compression + light de-ess on voice,
   * sidechain ducking (~16dB under voice, 200ms attack, 600ms release) on YouTube Audio Library music,
   * and one two-pass loudnorm at -14 LUFS, true peak -1.5 dB.
   */
  static async masterDocumentaryAudio(params: {
    voicePath: string;
    musicPath?: string | null;
    outputWavOrM4a: string;
    durationSec: number;
  }): Promise<string> {
    const { voicePath, musicPath, outputWavOrM4a, durationSec } = params;
    const tempMixed = outputWavOrM4a.replace(/\.[^.]+$/, '_premast.wav');

    const voiceChain = 'highpass=f=80,acompressor=threshold=-18dB:ratio=3:attack=15:release=150,equalizer=f=6500:t=q:w=1.5:g=-4,aformat=sample_rates=48000:channel_layouts=stereo';

    if (musicPath && fs.existsSync(musicPath)) {
      const fc = [
        `[0:a]${voiceChain},asplit=2[vmain][vsc]`,
        `[1:a]aloop=loop=-1:size=2e+09,atrim=0:${durationSec.toFixed(2)},volume=-16dB,aformat=sample_rates=48000:channel_layouts=stereo[mus]`,
        `[mus][vsc]sidechaincompress=threshold=0.02:ratio=6:attack=200:release=600[ducked]`,
        `[vmain][ducked]amix=inputs=2:duration=first:dropout_transition=0[mixed]`
      ].join(';');

      await this.runFfmpeg([
        '-y', '-i', voicePath, '-i', musicPath,
        '-filter_complex', fc, '-map', '[mixed]',
        '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
        tempMixed
      ]);
    } else {
      await this.runFfmpeg([
        '-y', '-i', voicePath,
        '-af', voiceChain,
        '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2',
        tempMixed
      ]);
    }

    // Two-pass loudnorm to -14 LUFS, TP -1.5 dB
    const pass1Stderr = await this.runFfmpegWithStderr([
      '-y', '-i', tempMixed,
      '-af', 'loudnorm=I=-14:TP=-1.5:LRA=7:print_format=json',
      '-f', 'null', '-'
    ]);

    const jsonMatch = pass1Stderr.match(/\{[\s\S]*?"input_i"[\s\S]*?\}/);
    let loudnormFilter = 'loudnorm=I=-14:TP=-1.5:LRA=7';
    if (jsonMatch) {
      try {
        const stats = JSON.parse(jsonMatch[0]);
        loudnormFilter = `loudnorm=I=-14:TP=-1.5:LRA=7:measured_I=${stats.input_i}:measured_TP=${stats.input_tp}:measured_LRA=${stats.input_lra}:measured_thresh=${stats.input_thresh}:offset=${stats.target_offset}:linear=true`;
      } catch {}
    }

    await this.runFfmpeg([
      '-y', '-i', tempMixed,
      '-af', loudnormFilter,
      '-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-ac', '2',
      outputWavOrM4a
    ]);

    try { fs.unlinkSync(tempMixed); } catch {}
    return outputWavOrM4a;
  }

  private static runFfmpeg(args: string[]): Promise<void> {
    return new Promise((resolve, reject) => {
      const child = spawn('ffmpeg', args);
      let stderr = '';
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg failed (${code}): ${stderr.slice(-300)}`))));
      child.on('error', reject);
    });
  }

  private static runFfmpegWithStderr(args: string[]): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = spawn('ffmpeg', args);
      let stderr = '';
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      child.on('close', (code) => (code === 0 ? resolve(stderr) : reject(new Error(`FFmpeg failed (${code}): ${stderr.slice(-300)}`))));
      child.on('error', reject);
    });
  }
}
