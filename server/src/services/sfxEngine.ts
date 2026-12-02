import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { CONFIG } from '../config.js';

export type SfxKind = 'pop' | 'whoosh' | 'ding' | 'boom' | 'tick';

function writeWavFile(filePath: string, samples: Float32Array, sampleRate = 48000): void {
  const numSamples = samples.length;
  const byteRate = sampleRate * 2;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(byteRate, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

export class SfxEngine {
  private static sfxDir = path.join(CONFIG.STORAGE_DIR, 'sfx_bank');

  /**
   * Ensure crisp studio-grade procedural WAV foley sounds exist on disk.
   */
  static ensureSfxBank(): Record<SfxKind, string> {
    if (!fs.existsSync(this.sfxDir)) {
      fs.mkdirSync(this.sfxDir, { recursive: true });
    }
    const sr = 48000;

    // 1. Soft wooden/ink Pop (95ms)
    const popPath = path.join(this.sfxDir, 'pop.wav');
    if (!fs.existsSync(popPath)) {
      const len = Math.floor(sr * 0.095);
      const buf = new Float32Array(len);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const freq = 260 + 380 * Math.exp(-t * 48);
        phase += (2 * Math.PI * freq) / sr;
        const env = Math.sin(Math.min(1, t / 0.008) * (Math.PI / 2)) * Math.exp(-t * 42);
        buf[i] = Math.sin(phase) * env * 0.42;
      }
      writeWavFile(popPath, buf, sr);
    }

    // 2. Soft paper/air Whoosh (340ms)
    const whooshPath = path.join(this.sfxDir, 'whoosh.wav');
    if (!fs.existsSync(whooshPath)) {
      const len = Math.floor(sr * 0.34);
      const buf = new Float32Array(len);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const white = Math.random() * 2 - 1;
        lp = lp * 0.88 + white * 0.12;
        const env = Math.sin((i / len) * Math.PI);
        buf[i] = lp * env * 0.45;
      }
      writeWavFile(whooshPath, buf, sr);
    }

    // 3. Warm Lightbulb Ding (550ms)
    const dingPath = path.join(this.sfxDir, 'ding.wav');
    if (!fs.existsSync(dingPath)) {
      const len = Math.floor(sr * 0.55);
      const buf = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 7.5);
        const s = Math.sin(2 * Math.PI * 880 * t) * 0.6 + Math.sin(2 * Math.PI * 1320 * t) * 0.25;
        buf[i] = s * env * 0.36;
      }
      writeWavFile(dingPath, buf, sr);
    }

    // 4. Low Sub Boom (480ms)
    const boomPath = path.join(this.sfxDir, 'boom.wav');
    if (!fs.existsSync(boomPath)) {
      const len = Math.floor(sr * 0.48);
      const buf = new Float32Array(len);
      let phase = 0;
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const freq = 48 + 75 * Math.exp(-t * 14);
        phase += (2 * Math.PI * freq) / sr;
        const env = Math.min(1, t / 0.015) * Math.exp(-t * 6.5);
        buf[i] = Math.sin(phase) * env * 0.65;
      }
      writeWavFile(boomPath, buf, sr);
    }

    // 5. Crisp Clock Tick (75ms)
    const tickPath = path.join(this.sfxDir, 'tick.wav');
    if (!fs.existsSync(tickPath)) {
      const len = Math.floor(sr * 0.075);
      const buf = new Float32Array(len);
      for (let i = 0; i < len; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 65);
        buf[i] = (Math.sin(2 * Math.PI * 1650 * t) + (Math.random() * 0.3 - 0.15)) * env * 0.32;
      }
      writeWavFile(tickPath, buf, sr);
    }

    return { pop: popPath, whoosh: whooshPath, ding: dingPath, boom: boomPath, tick: tickPath };
  }

  /**
   * Build a timeline-synced SFX mix track matching the documentary duration, then overlay onto mastered audio.
   */
  static async overlayTimelineSfx(params: {
    baseAudioPath: string;
    outputAudioPath: string;
    cues: Array<{ timeSec: number; kind: SfxKind }>;
  }): Promise<string> {
    const { baseAudioPath, outputAudioPath, cues } = params;
    const activeCues = cues.filter((c) => c.timeSec >= 0).slice(0, 28);
    if (activeCues.length === 0) {
      fs.copyFileSync(baseAudioPath, outputAudioPath);
      return outputAudioPath;
    }

    const bank = this.ensureSfxBank();
    const args: string[] = ['-y', '-i', baseAudioPath];
    const filterParts: string[] = [];
    const mixInputs: string[] = ['[0:a]'];

    activeCues.forEach((cue, idx) => {
      const wav = bank[cue.kind] || bank.pop;
      args.push('-i', wav);
      const inputIdx = idx + 1;
      const delayMs = Math.max(0, Math.round(cue.timeSec * 1000));
      const vol = cue.kind === 'whoosh' ? '0.28' : cue.kind === 'boom' ? '0.45' : '0.32';
      filterParts.push(
        `[${inputIdx}:a]aformat=sample_rates=48000:channel_layouts=stereo,volume=${vol},adelay=${delayMs}|${delayMs}[sfx${idx}]`
      );
      mixInputs.push(`[sfx${idx}]`);
    });

    filterParts.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:normalize=0[aout]`);
    args.push('-filter_complex', filterParts.join(';'), '-map', '[aout]', '-c:a', 'aac', '-b:a', '192k', outputAudioPath);

    await new Promise<void>((resolve, reject) => {
      const child = spawn('ffmpeg', args);
      let stderr = '';
      child.stderr.on('data', (d) => { stderr += d.toString(); });
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.slice(-300)))));
      child.on('error', reject);
    });

    return outputAudioPath;
  }
}
