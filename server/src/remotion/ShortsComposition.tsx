import React from 'react';
import { AbsoluteFill, Audio, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import type { RemotionBeat, WordTimestamp } from './DocumentaryComposition.js';
import { StickFigureScene, StickSceneSpec } from './StickFigureScenes.js';

export interface ShortsProps {
  hookTitle: string;
  theme: { bg: string; accent: string; secondary: string };
  beats: RemotionBeat[];
  words?: WordTimestamp[];
  audioUrl?: string;
}

const ShortBeatScene: React.FC<{
  beat: RemotionBeat;
  words?: WordTimestamp[];
  hookTitle: string;
  theme: { bg: string; accent: string; secondary: string };
  from: number;
  beatIndex: number;
}> = ({ beat, words, hookTitle, theme, from, beatIndex }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const absTime = beat.startSec + frame / fps;
  const hookScale = spring({ frame, fps, config: { damping: 12 } });
  const hookOpacity = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });

  const sceneSpec: StickSceneSpec = beat.visual.scene || {
    backdrop: beatIndex % 2 === 0 ? 'cream_paper' : 'warm_interior',
    framing: 'medium_scene',
    pose: 'thinking',
    expression: 'shocked',
    prop: 'none',
    onScreenText: beat.visual.onScreenText
  };

  const beatWords = (words || []).filter((w) => w.start >= beat.startSec - 0.15 && w.end <= beat.endSec + 0.25);
  const activeIdx = Math.max(0, beatWords.findIndex((w) => absTime >= w.start && absTime <= w.end + 0.25));
  const chunkIdx = Math.floor(activeIdx / 3);
  const windowWords = beatWords.slice(chunkIdx * 3, chunkIdx * 3 + 3);

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: 'scale(1.12)' }}>
        <StickFigureScene scene={sceneSpec} accent={theme.accent} text={beat.text} beatIndex={beatIndex} />
      </AbsoluteFill>

      {from < fps * 2 && (
        <div style={{ position: 'absolute', top: 180, left: 60, right: 60, textAlign: 'center', opacity: hookOpacity, transform: `scale(${0.92 + hookScale * 0.08})` }}>
          <div style={{ display: 'inline-block', background: '#FAF6EE', border: '4px solid #1F1C18', color: '#1F1C18', fontSize: 34, fontWeight: 900, padding: '12px 26px', borderRadius: 14, boxShadow: '6px 6px 0 #1F1C18' }}>
            {hookTitle.toUpperCase()}
          </div>
        </div>
      )}

      <div style={{ position: 'absolute', bottom: 420, left: 60, right: 120, textAlign: 'center' }}>
        <div style={{ background: 'rgba(31,28,24,0.90)', borderRadius: 18, padding: '18px 24px', border: '3px solid #FAF6EE' }}>
          <span style={{ fontSize: 46, fontWeight: 900, lineHeight: 1.24, color: '#FAF6EE' }}>
            {windowWords.length > 0
              ? windowWords.map((w, i) => {
                  const hit = absTime >= w.start - 0.05 && absTime <= w.end + 0.18;
                  return (
                    <span key={i} style={{ color: hit ? '#FBBF24' : '#FAF6EE' }}>
                      {w.word}{' '}
                    </span>
                  );
                })
              : beat.text}
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const ShortsComposition: React.FC<ShortsProps> = ({ hookTitle, theme, beats, words, audioUrl }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const progressPct = Math.min(100, (frame / Math.max(1, durationInFrames)) * 100);

  return (
    <AbsoluteFill style={{ backgroundColor: '#F4EDE0', fontFamily: 'Inter, sans-serif' }}>
      {audioUrl && <Audio src={audioUrl} />}

      {beats.map((beat, idx) => {
        const from = Math.max(0, Math.round(beat.startSec * fps));
        const dur = Math.max(12, Math.round((beat.endSec - beat.startSec) * fps));
        return (
          <Sequence key={beat.id} from={from} durationInFrames={dur}>
            <ShortBeatScene beat={beat} words={words} hookTitle={hookTitle} theme={theme} from={from} beatIndex={idx} />
          </Sequence>
        );
      })}

      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 8, background: 'rgba(31,28,24,0.14)' }}>
        <div style={{ height: '100%', width: `${progressPct}%`, background: theme.accent }} />
      </div>
    </AbsoluteFill>
  );
};
