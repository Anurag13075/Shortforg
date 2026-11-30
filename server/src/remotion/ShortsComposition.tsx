import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { RemotionBeat } from './DocumentaryComposition.js';

export interface ShortsProps {
  hookTitle: string;
  theme: { bg: string; accent: string; secondary: string };
  beats: RemotionBeat[];
  audioUrl?: string;
}

const ShortBeatScene: React.FC<{
  beat: RemotionBeat;
  hookTitle: string;
  theme: { bg: string; accent: string; secondary: string };
  from: number;
  dur: number;
}> = ({ beat, hookTitle, theme, from, dur }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const hookScale = spring({ frame, fps, config: { damping: 12 } });
  const hookOpacity = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
  const zoom = interpolate(frame, [0, Math.max(12, dur)], [1, 1.07], { extrapolateRight: 'clamp' });
  const capPop = spring({ frame, fps, config: { damping: 15, stiffness: 150 } });
  const emphSet = new Set((beat.emphasisWords || []).map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const words = beat.text.split(/\s+/);

  return (
    <AbsoluteFill>
      {beat.visual.localVideoUrl ? (
        <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
          <OffthreadVideo
            src={beat.visual.localVideoUrl}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.64) contrast(1.12) saturate(1.08)' }}
          />
          <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(6,6,12,0.5) 0%, rgba(6,6,12,0.18) 42%, rgba(6,6,12,0.86) 100%)' }} />
        </AbsoluteFill>
      ) : (
        <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 35%, ${theme.accent}2E, ${theme.bg} 72%)` }} />
      )}

      {from < fps * 2 && (
        <div style={{ position: 'absolute', top: 210, left: 60, right: 140, opacity: hookOpacity, transform: `scale(${0.92 + hookScale * 0.08})` }}>
          <div style={{ display: 'inline-block', background: theme.accent, color: '#090910', fontSize: 30, fontWeight: 900, padding: '10px 22px', borderRadius: 12, marginBottom: 14, boxShadow: `0 8px 28px ${theme.accent}55` }}>
            {hookTitle.toUpperCase()}
          </div>
        </div>
      )}

      <div style={{ position: 'absolute', bottom: 420, left: 60, right: 150, textAlign: 'center', transform: `scale(${0.94 + capPop * 0.06})`, opacity: capPop }}>
        <div style={{ background: 'rgba(6,6,12,0.88)', borderRadius: 22, padding: '20px 26px', border: `2px solid ${theme.accent}66`, boxShadow: '0 14px 40px rgba(0,0,0,0.65)' }}>
          <span style={{ fontSize: 48, fontWeight: 900, lineHeight: 1.24, color: '#FFFFFF' }}>
            {words.map((w, i) => {
              const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
              const hit = emphSet.has(clean);
              return (
                <span key={i} style={{ color: hit ? theme.accent : '#FFFFFF', textShadow: hit ? `0 0 18px ${theme.accent}66` : 'none' }}>
                  {w}{i < words.length - 1 ? ' ' : ''}
                </span>
              );
            })}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const ShortsComposition: React.FC<ShortsProps> = ({ hookTitle, theme, beats, audioUrl }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const progressPct = Math.min(100, (frame / Math.max(1, durationInFrames)) * 100);

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: 'Inter, sans-serif' }}>
      {audioUrl && <Audio src={audioUrl} />}

      {beats.map((beat) => {
        const from = Math.max(0, Math.round(beat.startSec * fps));
        const dur = Math.max(12, Math.round((beat.endSec - beat.startSec) * fps));
        return (
          <Sequence key={beat.id} from={from} durationInFrames={dur}>
            <ShortBeatScene beat={beat} hookTitle={hookTitle} theme={theme} from={from} dur={dur} />
          </Sequence>
        );
      })}

      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: 'rgba(255,255,255,0.14)' }}>
        <div style={{ height: '100%', width: `${progressPct}%`, background: theme.accent }} />
      </div>
    </AbsoluteFill>
  );
};
