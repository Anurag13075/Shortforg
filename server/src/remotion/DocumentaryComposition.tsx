import React from 'react';
import { AbsoluteFill, Audio, Img, OffthreadVideo, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';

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
  };
  emphasisWords: string[];
  startSec: number;
  endSec: number;
}

export interface DocumentaryProps {
  title: string;
  theme: { bg: string; accent: string; secondary: string };
  beats: RemotionBeat[];
  audioUrl?: string;
  nextVideoTease?: string;
}

const ChapterTitleCard: React.FC<{ title: string; subtitle?: string; accent: string; bg: string }> = ({ title, subtitle, accent, bg }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const scale = spring({ frame, fps, config: { damping: 14, stiffness: 120 } });
  const opacity = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ background: `radial-gradient(circle at 25% 25%, ${accent}25, ${bg} 70%)`, justifyContent: 'center', alignItems: 'center', padding: 120, opacity }}>
      <div style={{ transform: `scale(${0.92 + scale * 0.08})`, textAlign: 'center', maxWidth: 1400 }}>
        {subtitle && (
          <div style={{ display: 'inline-block', padding: '10px 26px', borderRadius: 999, background: `${accent}22`, border: `2px solid ${accent}`, color: accent, fontSize: 28, fontWeight: 800, letterSpacing: 4, marginBottom: 28 }}>
            {subtitle.toUpperCase()}
          </div>
        )}
        <div style={{ color: '#FFFFFF', fontSize: 82, fontWeight: 900, lineHeight: 1.08, textTransform: 'uppercase', textShadow: '0 8px 32px rgba(0,0,0,0.65)' }}>
          {title}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const StatCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string }> = ({ label, text, accent, secondary, bg }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12 } });
  return (
    <AbsoluteFill style={{ background: `linear-gradient(135deg, ${bg} 0%, #141422 100%)`, justifyContent: 'center', alignItems: 'center', padding: 110 }}>
      <div style={{ transform: `translateY(${(1 - pop) * 40}px) scale(${0.94 + pop * 0.06})`, border: `2px solid ${accent}55`, background: 'rgba(15,15,24,0.88)', borderRadius: 28, padding: '64px 80px', maxWidth: 1360, width: '100%', boxShadow: `0 24px 80px ${accent}20` }}>
        <div style={{ color: secondary, fontSize: 26, fontWeight: 800, letterSpacing: 3, marginBottom: 18 }}>KEY METRIC / INTEL</div>
        <div style={{ color: accent, fontSize: 78, fontWeight: 900, lineHeight: 1.1, marginBottom: 20 }}>{label}</div>
        <div style={{ color: '#E4E4E7', fontSize: 34, lineHeight: 1.4 }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const TimelineCard: React.FC<{ label: string; text: string; accent: string; bg: string }> = ({ label, text, accent, bg }) => {
  const frame = useCurrentFrame();
  const lineWidth = interpolate(frame, [0, 20], [0, 100], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: bg, justifyContent: 'center', padding: 120 }}>
      <div style={{ maxWidth: 1450 }}>
        <div style={{ color: accent, fontSize: 28, fontWeight: 800, letterSpacing: 3, marginBottom: 16 }}>TIMELINE SEQUENCE</div>
        <div style={{ height: 6, width: `${lineWidth}%`, background: accent, borderRadius: 4, marginBottom: 36 }} />
        <div style={{ color: '#FFFFFF', fontSize: 64, fontWeight: 900, marginBottom: 20 }}>{label}</div>
        <div style={{ color: '#D4D4D8', fontSize: 36, lineHeight: 1.35 }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const ComparisonCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string }> = ({ label, text, accent, secondary, bg }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slide = spring({ frame, fps, config: { damping: 14 } });
  return (
    <AbsoluteFill style={{ background: bg, justifyContent: 'center', padding: 100 }}>
      <div style={{ display: 'flex', gap: 36, alignItems: 'stretch', transform: `scale(${0.95 + slide * 0.05})` }}>
        <div style={{ flex: 1, background: 'rgba(255,255,255,0.04)', border: `2px solid ${accent}66`, borderRadius: 24, padding: 48 }}>
          <div style={{ color: accent, fontSize: 26, fontWeight: 800, marginBottom: 14 }}>ANGLE A</div>
          <div style={{ color: '#FFFFFF', fontSize: 48, fontWeight: 900 }}>{label}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', color: secondary, fontSize: 44, fontWeight: 900 }}>VS</div>
        <div style={{ flex: 1, background: 'rgba(255,255,255,0.04)', border: `2px solid ${secondary}66`, borderRadius: 24, padding: 48 }}>
          <div style={{ color: secondary, fontSize: 26, fontWeight: 800, marginBottom: 14 }}>REALITY CHECK</div>
          <div style={{ color: '#E4E4E7', fontSize: 32, lineHeight: 1.35 }}>{text}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const LocationCard: React.FC<{ label: string; text: string; accent: string; bg: string }> = ({ label, text, accent, bg }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ background: `linear-gradient(180deg, ${bg} 0%, #0d1624 100%)`, justifyContent: 'center', padding: 120, opacity }}>
      <div style={{ borderLeft: `8px solid ${accent}`, paddingLeft: 40 }}>
        <div style={{ color: accent, fontSize: 26, fontWeight: 800, letterSpacing: 4, marginBottom: 12 }}>LOCATION / SETTING</div>
        <div style={{ color: '#FFFFFF', fontSize: 70, fontWeight: 900, marginBottom: 18 }}>{label}</div>
        <div style={{ color: '#CBD5E1', fontSize: 34, maxWidth: 1300 }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const KeyPhraseCaption: React.FC<{ text: string; emphasisWords: string[]; accent: string }> = ({ text, emphasisWords, accent }) => {
  const emphSet = new Set(emphasisWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const words = text.split(/\s+/);
  return (
    <div style={{ position: 'absolute', bottom: 86, left: 120, right: 120, display: 'flex', justifyContent: 'center' }}>
      <div style={{ background: 'rgba(8,8,14,0.82)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 16, padding: '16px 28px', textAlign: 'center', maxWidth: 1480 }}>
        <span style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.3, color: '#F4F4F5' }}>
          {words.map((w, i) => {
            const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
            const isEmph = emphSet.has(clean);
            return (
              <span key={i} style={{ color: isEmph ? accent : '#F4F4F5', fontWeight: isEmph ? 900 : 600 }}>
                {w}{i < words.length - 1 ? ' ' : ''}
              </span>
            );
          })}
        </span>
      </div>
    </div>
  );
};

const LowerThird: React.FC<{ chapterTitle: string; accent: string }> = ({ chapterTitle, accent }) => {
  const frame = useCurrentFrame();
  const x = interpolate(frame, [0, 12], [-60, 0], { extrapolateRight: 'clamp' });
  const op = interpolate(frame, [0, 12, 95, 110], [0, 1, 1, 0], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', top: 54, left: 64, opacity: op, transform: `translateX(${x}px)` }}>
      <div style={{ background: 'rgba(10,10,16,0.85)', borderLeft: `6px solid ${accent}`, padding: '12px 24px', borderRadius: '0 12px 12px 0' }}>
        <div style={{ color: accent, fontSize: 16, fontWeight: 800, letterSpacing: 2 }}>CHAPTER</div>
        <div style={{ color: '#FFFFFF', fontSize: 26, fontWeight: 800 }}>{chapterTitle}</div>
      </div>
    </div>
  );
};

const EndCard: React.FC<{ tease: string; accent: string; bg: string }> = ({ tease, accent, bg }) => (
  <AbsoluteFill style={{ background: bg, justifyContent: 'center', alignItems: 'center', padding: 120 }}>
    <div style={{ textAlign: 'center', maxWidth: 1300 }}>
      <div style={{ color: accent, fontSize: 28, fontWeight: 800, letterSpacing: 4, marginBottom: 20 }}>WATCH NEXT</div>
      <div style={{ color: '#FFFFFF', fontSize: 64, fontWeight: 900, lineHeight: 1.15 }}>{tease || 'More GTA 6 Deep Dives Coming Next'}</div>
    </div>
  </AbsoluteFill>
);

export const DocumentaryComposition: React.FC<DocumentaryProps> = ({ title, theme, beats, audioUrl, nextVideoTease }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const progressPct = Math.min(100, (frame / Math.max(1, durationInFrames)) * 100);

  return (
    <AbsoluteFill style={{ backgroundColor: theme.bg, fontFamily: 'Inter, sans-serif' }}>
      {audioUrl && <Audio src={audioUrl} />}

      {beats.map((beat, idx) => {
        const from = Math.max(0, Math.round(beat.startSec * fps));
        const dur = Math.max(15, Math.round((beat.endSec - beat.startSec) * fps));
        const label = beat.visual.onScreenText || beat.chapterTitle;
        const isPatternInterrupt = idx > 0 && idx % 4 === 0;

        return (
          <Sequence key={beat.id} from={from} durationInFrames={dur}>
            <AbsoluteFill style={{ transform: isPatternInterrupt ? 'scale(1.03)' : 'scale(1)' }}>
              {beat.visual.localVideoUrl ? (
                <AbsoluteFill>
                  <OffthreadVideo src={beat.visual.localVideoUrl} muted style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.72) contrast(1.08)' }} />
                </AbsoluteFill>
              ) : beat.visual.localImageUrl ? (
                <AbsoluteFill>
                  <Img src={beat.visual.localImageUrl} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.75)' }} />
                </AbsoluteFill>
              ) : beat.visual.type === 'chapter_title' ? (
                <ChapterTitleCard title={label} subtitle={beat.chapterTitle} accent={theme.accent} bg={theme.bg} />
              ) : beat.visual.type === 'stat_card' ? (
                <StatCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} />
              ) : beat.visual.type === 'timeline' ? (
                <TimelineCard label={label} text={beat.text} accent={theme.accent} bg={theme.bg} />
              ) : beat.visual.type === 'comparison' ? (
                <ComparisonCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} />
              ) : beat.visual.type === 'location_card' ? (
                <LocationCard label={label} text={beat.text} accent={theme.accent} bg={theme.bg} />
              ) : (
                <ChapterTitleCard title={label} subtitle={title} accent={theme.accent} bg={theme.bg} />
              )}

              <LowerThird chapterTitle={beat.chapterTitle} accent={theme.accent} />
              <KeyPhraseCaption text={beat.text} emphasisWords={beat.emphasisWords || []} accent={theme.accent} />
            </AbsoluteFill>
          </Sequence>
        );
      })}

      {nextVideoTease && durationInFrames > 90 && (
        <Sequence from={durationInFrames - 90} durationInFrames={90}>
          <EndCard tease={nextVideoTease} accent={theme.accent} bg={theme.bg} />
        </Sequence>
      )}

      {/* Top subtle documentary progress bar */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 6, background: 'rgba(255,255,255,0.12)' }}>
        <div style={{ height: '100%', width: `${progressPct}%`, background: theme.accent }} />
      </div>
    </AbsoluteFill>
  );
};
