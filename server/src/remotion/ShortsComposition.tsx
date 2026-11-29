import React from 'react';
import { AbsoluteFill, Audio, OffthreadVideo, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { RemotionBeat } from './DocumentaryComposition.js';

export interface ShortsProps {
  hookTitle: string;
  theme: { bg: string; accent: string; secondary: string };
  beats: RemotionBeat[];
  audioUrl?: string;
}

export const ShortsComposition: React.FC<ShortsProps> = ({ hookTitle, theme, beats, audioUrl }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const hookScale = spring({ frame, fps, config: { damping: 12 } });
  const hookOpacity = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: 'Inter, sans-serif' }}>
      {audioUrl && <Audio src={audioUrl} />}

      {beats.map((beat) => {
        const from = Math.max(0, Math.round(beat.startSec * fps));
        const dur = Math.max(12, Math.round((beat.endSec - beat.startSec) * fps));
        const emphSet = new Set((beat.emphasisWords || []).map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
        const words = beat.text.split(/\s+/);

        return (
          <Sequence key={beat.id} from={from} durationInFrames={dur}>
            <AbsoluteFill>
              {beat.visual.localVideoUrl ? (
                <OffthreadVideo src={beat.visual.localVideoUrl} muted style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.68) contrast(1.1)' }} />
              ) : (
                <AbsoluteFill style={{ background: `radial-gradient(circle at 50% 35%, ${theme.accent}28, ${theme.bg} 72%)` }} />
              )}

              {/* Immediate hook text in first 2 seconds */}
              {from < fps * 2 && (
                <div style={{ position: 'absolute', top: 220, left: 60, right: 140, opacity: hookOpacity, transform: `scale(${0.92 + hookScale * 0.08})` }}>
                  <div style={{ display: 'inline-block', background: theme.accent, color: '#090910', fontSize: 30, fontWeight: 900, padding: '8px 20px', borderRadius: 10, marginBottom: 14 }}>
                    {hookTitle.toUpperCase()}
                  </div>
                </div>
              )}

              {/* Captions kept clear of bottom 20% (384px) and right 12% (130px) */}
              <div style={{ position: 'absolute', bottom: 430, left: 60, right: 150, textAlign: 'center' }}>
                <div style={{ background: 'rgba(8,8,14,0.85)', borderRadius: 20, padding: '20px 26px', border: `2px solid ${theme.accent}55` }}>
                  <span style={{ fontSize: 48, fontWeight: 900, lineHeight: 1.25, color: '#FFFFFF' }}>
                    {words.map((w, i) => {
                      const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
                      const hit = emphSet.has(clean);
                      return (
                        <span key={i} style={{ color: hit ? theme.accent : '#FFFFFF' }}>
                          {w}{i < words.length - 1 ? ' ' : ''}
                        </span>
                      );
                    })}
                  </span>
                </div>
              </div>
            </AbsoluteFill>
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
