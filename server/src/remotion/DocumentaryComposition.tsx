import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { StickFigureScene, StickSceneSpec, InkFilterDefs, PaperBackdrop } from './StickFigureScenes.js';

export interface RemotionBeat {
  id: string;
  chapterIndex: number;
  chapterTitle: string;
  text: string;
  visual: {
    type: string;
    onScreenText?: string;
    localVideoUrl?: string;
    localImageUrl?: string;
    scene?: StickSceneSpec;
  };
  emphasisWords: string[];
  startSec: number;
  endSec: number;
}

export interface WordTimestamp {
  word: string;
  start: number;
  end: number;
}

export interface DocumentaryProps {
  title: string;
  theme: { bg: string; accent: string; secondary: string };
  beats: RemotionBeat[];
  words?: WordTimestamp[];
  audioUrl?: string;
  nextVideoTease?: string;
}

const WordSyncedCaption: React.FC<{
  beat: RemotionBeat;
  words?: WordTimestamp[];
  accent: string;
  isDarkBg: boolean;
}> = ({ beat, words, accent, isDarkBg }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const absTime = beat.startSec + frame / fps;

  // Match spoken Whisper words inside this beat window, showing clean 5-word windows
  const beatWords = (words || []).filter((w) => w.start >= beat.startSec - 0.15 && w.end <= beat.endSec + 0.25);

  if (beatWords.length > 0) {
    const activeIdx = Math.max(0, beatWords.findIndex((w) => absTime >= w.start && absTime <= w.end + 0.25));
    const chunkIdx = Math.floor(activeIdx / 5);
    const windowWords = beatWords.slice(chunkIdx * 5, chunkIdx * 5 + 5);

    return (
      <div style={{ position: 'absolute', bottom: 48, left: 160, right: 160, display: 'flex', justifyContent: 'center' }}>
        <div
          style={{
            background: isDarkBg ? 'rgba(15,15,18,0.86)' : 'rgba(31,28,24,0.88)',
            border: '2px solid rgba(255,255,255,0.12)',
            borderRadius: 14,
            padding: '12px 26px',
            boxShadow: '0 10px 30px rgba(0,0,0,0.22)'
          }}
        >
          <span style={{ fontSize: 32, fontWeight: 800, letterSpacing: -0.3, color: '#FAF6EE' }}>
            {windowWords.map((w, i) => {
              const isSpoken = absTime >= w.start - 0.05 && absTime <= w.end + 0.18;
              return (
                <span
                  key={i}
                  style={{
                    color: isSpoken ? '#FBBF24' : '#FAF6EE',
                    transition: 'color 0.08s'
                  }}
                >
                  {w.word}{' '}
                </span>
              );
            })}
          </span>
        </div>
      </div>
    );
  }

  // Fallback static concise caption when no word timestamps are present
  const emphSet = new Set((beat.emphasisWords || []).map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const tokens = beat.text.split(/\s+/);
  return (
    <div style={{ position: 'absolute', bottom: 48, left: 160, right: 160, display: 'flex', justifyContent: 'center' }}>
      <div
        style={{
          background: 'rgba(31,28,24,0.88)',
          borderRadius: 14,
          padding: '12px 26px',
          textAlign: 'center',
          maxWidth: 1360
        }}
      >
        <span style={{ fontSize: 30, fontWeight: 700, color: '#FAF6EE', lineHeight: 1.3 }}>
          {tokens.map((w, i) => {
            const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
            const hit = emphSet.has(clean);
            return (
              <span key={i} style={{ color: hit ? accent : '#FAF6EE', fontWeight: hit ? 900 : 700 }}>
                {w}{i < tokens.length - 1 ? ' ' : ''}
              </span>
            );
          })}
        </span>
      </div>
    </div>
  );
};

const ChapterMarker: React.FC<{ chapterTitle: string; accent: string }> = ({ chapterTitle, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slide = spring({ frame, fps, config: { damping: 15, stiffness: 130 } });
  const op = interpolate(frame, [0, 10, 95, 115], [0, 1, 1, 0], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', top: 44, left: 56, opacity: op, transform: `translateX(${(1 - slide) * -32}px)` }}>
      <div style={{ background: '#FAF6EE', border: '3px solid #1F1C18', borderLeft: `8px solid ${accent}`, padding: '10px 22px', borderRadius: 10, boxShadow: '4px 4px 0 #1F1C18' }}>
        <div style={{ color: '#1F1C18', fontSize: 22, fontWeight: 900, letterSpacing: -0.2 }}>{chapterTitle}</div>
      </div>
    </div>
  );
};

const EndCard: React.FC<{ tease: string; accent: string }> = ({ tease, accent }) => (
  <AbsoluteFill>
    <InkFilterDefs />
    <PaperBackdrop kind="cream_paper" />
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 120 }}>
      <div style={{ textAlign: 'center', maxWidth: 1260, background: '#FAF6EE', border: '5px solid #1F1C18', borderRadius: 24, padding: '64px 80px', boxShadow: '10px 10px 0 #1F1C18' }}>
        <div style={{ color: accent, fontSize: 26, fontWeight: 900, letterSpacing: 3, marginBottom: 16 }}>UP NEXT</div>
        <div style={{ color: '#1F1C18', fontSize: 60, fontWeight: 900, lineHeight: 1.15 }}>
          {tease || 'How Your Brain Quietly Decides Every Habit'}
        </div>
      </div>
    </AbsoluteFill>
  </AbsoluteFill>
);

const BeatScene: React.FC<{
  beat: RemotionBeat;
  words?: WordTimestamp[];
  theme: { bg: string; accent: string; secondary: string };
  dur: number;
  beatIndex: number;
  isChapterStart: boolean;
}> = ({ beat, words, theme, dur, beatIndex, isChapterStart }) => {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, Math.max(15, dur)], [1, 1.04], { extrapolateRight: 'clamp' });
  const sceneSpec: StickSceneSpec = beat.visual.scene || {
    backdrop: beatIndex % 5 === 1 ? 'dark_bedroom' : beatIndex % 4 === 2 ? 'sage_horizon' : 'cream_paper',
    framing: beatIndex % 4 === 3 ? 'close_up_head' : 'medium_scene',
    pose: beatIndex % 3 === 0 ? 'thinking' : beatIndex % 3 === 1 ? 'pointing' : 'walking',
    expression: 'stressed',
    prop: beatIndex % 4 === 3 ? 'brain_scribble' : 'none',
    onScreenText: beat.visual.onScreenText
  };

  const isDarkBg = sceneSpec.backdrop === 'dark_bedroom' || Boolean(beat.visual.localVideoUrl);

  return (
    <AbsoluteFill>
      {beat.visual.localVideoUrl ? (
        <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
          <OffthreadVideo src={beat.visual.localVideoUrl} muted style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      ) : beat.visual.localImageUrl ? (
        <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
          <Img src={beat.visual.localImageUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </AbsoluteFill>
      ) : (
        <StickFigureScene scene={sceneSpec} accent={theme.accent} text={beat.text} beatIndex={beatIndex} />
      )}

      {isChapterStart && <ChapterMarker chapterTitle={beat.chapterTitle} accent={theme.accent} />}
      <WordSyncedCaption beat={beat} words={words} accent={theme.accent} isDarkBg={isDarkBg} />
    </AbsoluteFill>
  );
};

export const DocumentaryComposition: React.FC<DocumentaryProps> = ({ theme, beats, words, audioUrl, nextVideoTease }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const progressPct = Math.min(100, (frame / Math.max(1, durationInFrames)) * 100);

  return (
    <AbsoluteFill style={{ backgroundColor: '#F4EDE0', fontFamily: 'Inter, sans-serif' }}>
      {audioUrl && <Audio src={audioUrl} />}

      {beats.map((beat, idx) => {
        const from = Math.max(0, Math.round(beat.startSec * fps));
        const dur = Math.max(15, Math.round((beat.endSec - beat.startSec) * fps));
        const isChapterStart = idx === 0 || beats[idx - 1]?.chapterIndex !== beat.chapterIndex;

        return (
          <Sequence key={beat.id} from={from} durationInFrames={dur}>
            <BeatScene
              beat={beat}
              words={words}
              theme={theme}
              dur={dur}
              beatIndex={idx}
              isChapterStart={isChapterStart}
            />
          </Sequence>
        );
      })}

      {nextVideoTease && durationInFrames > 90 && (
        <Sequence from={durationInFrames - 90} durationInFrames={90}>
          <EndCard tease={nextVideoTease} accent={theme.accent} />
        </Sequence>
      )}

      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 6, background: 'rgba(31,28,24,0.12)' }}>
        <div style={{ height: '100%', width: `${progressPct}%`, background: theme.accent }} />
      </div>
    </AbsoluteFill>
  );
};
