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

const AmbientBackdrop: React.FC<{ accent: string; secondary: string; bg: string }> = ({ accent, secondary, bg }) => {
  const frame = useCurrentFrame();
  const shift = interpolate(frame, [0, 150], [0, 8], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(circle at ${22 + shift}% 25%, ${accent}26 0%, transparent 55%), radial-gradient(circle at ${82 - shift}% 78%, ${secondary}1E 0%, transparent 50%), ${bg}`
      }}
    >
      <AbsoluteFill
        style={{
          backgroundImage: 'linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          opacity: 0.45
        }}
      />
    </AbsoluteFill>
  );
};

const ChapterTitleCard: React.FC<{ title: string; subtitle?: string; accent: string; secondary: string; bg: string; hasMedia?: boolean }> = ({
  title, subtitle, accent, secondary, bg, hasMedia
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const scale = spring({ frame, fps, config: { damping: 14, stiffness: 130 } });
  const opacity = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: 'clamp' });
  const barW = interpolate(frame, [0, 18], [0, 180], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 120, opacity }}>
      {!hasMedia && <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />}
      <div style={{ position: 'relative', transform: `scale(${0.92 + scale * 0.08})`, textAlign: 'center', maxWidth: 1420 }}>
        {subtitle && (
          <div style={{ display: 'inline-block', padding: '10px 28px', borderRadius: 999, background: `${accent}20`, border: `2px solid ${accent}`, color: accent, fontSize: 26, fontWeight: 800, letterSpacing: 4, marginBottom: 26, boxShadow: `0 0 32px ${accent}33` }}>
            {subtitle.toUpperCase()}
          </div>
        )}
        <div style={{ color: '#FFFFFF', fontSize: 84, fontWeight: 900, lineHeight: 1.06, textTransform: 'uppercase', textShadow: '0 10px 36px rgba(0,0,0,0.75)' }}>
          {title}
        </div>
        <div style={{ height: 6, width: barW, background: `linear-gradient(90deg, ${accent}, ${secondary})`, borderRadius: 999, margin: '28px auto 0' }} />
      </div>
    </AbsoluteFill>
  );
};

const HudCalloutBadge: React.FC<{ badge: string; headline: string; accent: string; secondary: string }> = ({
  badge, headline, accent, secondary
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 14, stiffness: 140 } });
  return (
    <div style={{
      position: 'absolute',
      top: 150,
      left: 64,
      maxWidth: 660,
      transform: `translateX(${(1 - pop) * -36}px)`,
      opacity: pop,
      background: 'rgba(8,8,14,0.82)',
      borderLeft: `6px solid ${accent}`,
      borderTop: '1px solid rgba(255,255,255,0.12)',
      borderRight: '1px solid rgba(255,255,255,0.12)',
      borderBottom: '1px solid rgba(255,255,255,0.12)',
      borderRadius: '0 16px 16px 0',
      padding: '18px 28px',
      boxShadow: `0 16px 48px rgba(0,0,0,0.55), 0 0 24px ${accent}22`
    }}>
      <div style={{ color: secondary, fontSize: 16, fontWeight: 800, letterSpacing: 2.5, marginBottom: 6 }}>
        {badge.toUpperCase()}
      </div>
      <div style={{ color: '#FFFFFF', fontSize: 40, fontWeight: 900, lineHeight: 1.12, textTransform: 'uppercase' }}>
        {headline}
      </div>
    </div>
  );
};

const StatCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string; hasMedia?: boolean }> = ({
  label, text, accent, secondary, bg, hasMedia
}) => {
  if (hasMedia) {
    return <HudCalloutBadge badge="KEY INTEL" headline={label} accent={accent} secondary={secondary} />;
  }
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 12, stiffness: 120 } });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 110 }}>
      <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />
      <div style={{
        position: 'relative',
        transform: `translateY(${(1 - pop) * 36}px) scale(${0.94 + pop * 0.06})`,
        border: `2px solid ${accent}66`,
        background: 'rgba(12,12,20,0.90)',
        borderRadius: 28,
        padding: '60px 80px',
        maxWidth: 1380,
        width: '100%',
        boxShadow: `0 28px 90px ${accent}24`
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
          <div style={{ width: 12, height: 12, borderRadius: 999, background: accent, boxShadow: `0 0 14px ${accent}` }} />
          <div style={{ color: secondary, fontSize: 24, fontWeight: 800, letterSpacing: 3 }}>KEY INTEL / STAT</div>
        </div>
        <div style={{ color: accent, fontSize: 80, fontWeight: 900, lineHeight: 1.08, marginBottom: 20, textShadow: `0 0 28px ${accent}33` }}>{label}</div>
        <div style={{ color: '#E4E4E7', fontSize: 34, lineHeight: 1.4, fontWeight: 500 }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const TimelineCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string; hasMedia?: boolean }> = ({
  label, text, accent, secondary, bg, hasMedia
}) => {
  if (hasMedia) {
    return <HudCalloutBadge badge="TIMELINE" headline={label} accent={accent} secondary={secondary} />;
  }
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slide = spring({ frame, fps, config: { damping: 14 } });
  const lineWidth = interpolate(frame, [0, 22], [0, 100], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: 120 }}>
      <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />
      <div style={{ position: 'relative', maxWidth: 1460, transform: `translateX(${(1 - slide) * -40}px)` }}>
        <div style={{ color: accent, fontSize: 26, fontWeight: 800, letterSpacing: 3, marginBottom: 16 }}>TIMELINE SEQUENCE</div>
        <div style={{ height: 6, width: `${lineWidth}%`, background: `linear-gradient(90deg, ${accent}, ${secondary})`, borderRadius: 4, marginBottom: 36 }} />
        <div style={{ color: '#FFFFFF', fontSize: 68, fontWeight: 900, marginBottom: 20, lineHeight: 1.1 }}>{label}</div>
        <div style={{ color: '#D4D4D8', fontSize: 36, lineHeight: 1.38 }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const ComparisonCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string; hasMedia?: boolean }> = ({
  label, text, accent, secondary, bg, hasMedia
}) => {
  if (hasMedia) {
    return <HudCalloutBadge badge="HYPE VS REALITY" headline={label} accent={accent} secondary={secondary} />;
  }
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slide = spring({ frame, fps, config: { damping: 14 } });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: 100 }}>
      <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />
      <div style={{ position: 'relative', display: 'flex', gap: 36, alignItems: 'stretch', transform: `scale(${0.95 + slide * 0.05})` }}>
        <div style={{ flex: 1, background: 'rgba(14,14,22,0.88)', border: `2px solid ${accent}77`, borderRadius: 24, padding: 48, boxShadow: `0 18px 60px ${accent}18` }}>
          <div style={{ color: accent, fontSize: 24, fontWeight: 800, letterSpacing: 2, marginBottom: 14 }}>THE CLAIM / HYPE</div>
          <div style={{ color: '#FFFFFF', fontSize: 48, fontWeight: 900, lineHeight: 1.15 }}>{label}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', color: secondary, fontSize: 44, fontWeight: 900 }}>VS</div>
        <div style={{ flex: 1, background: 'rgba(14,14,22,0.88)', border: `2px solid ${secondary}77`, borderRadius: 24, padding: 48, boxShadow: `0 18px 60px ${secondary}18` }}>
          <div style={{ color: secondary, fontSize: 24, fontWeight: 800, letterSpacing: 2, marginBottom: 14 }}>REALITY CHECK</div>
          <div style={{ color: '#E4E4E7', fontSize: 32, lineHeight: 1.38 }}>{text}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const LocationCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string; hasVideo?: boolean }> = ({
  label, text, accent, secondary, bg, hasVideo
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const slide = spring({ frame, fps, config: { damping: 15 } });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: 120 }}>
      {!hasVideo && <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />}
      <div style={{ position: 'relative', borderLeft: `8px solid ${accent}`, paddingLeft: 44, background: 'rgba(10,10,16,0.68)', padding: '36px 48px', borderRadius: '0 20px 20px 0', transform: `translateX(${(1 - slide) * -35}px)`, maxWidth: 1380 }}>
        <div style={{ color: accent, fontSize: 24, fontWeight: 800, letterSpacing: 4, marginBottom: 12 }}>LOCATION / SETTING</div>
        <div style={{ color: '#FFFFFF', fontSize: 70, fontWeight: 900, marginBottom: 16, lineHeight: 1.08 }}>{label}</div>
        <div style={{ color: '#E2E8F0', fontSize: 34, lineHeight: 1.35 }}>{text}</div>
      </div>
    </AbsoluteFill>
  );
};

const ListRevealCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string; hasMedia?: boolean }> = ({
  label, text, accent, secondary, bg, hasMedia
}) => {
  if (hasMedia) {
    return <HudCalloutBadge badge="BREAKDOWN" headline={label} accent={accent} secondary={secondary} />;
  }
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const clauses = text.split(/[.;]\s+/).map((s) => s.trim()).filter(Boolean).slice(0, 3);
  return (
    <AbsoluteFill style={{ justifyContent: 'center', padding: 110 }}>
      <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />
      <div style={{ position: 'relative', maxWidth: 1400 }}>
        <div style={{ color: accent, fontSize: 24, fontWeight: 800, letterSpacing: 3, marginBottom: 14 }}>KEY BREAKDOWN</div>
        <div style={{ color: '#FFFFFF', fontSize: 58, fontWeight: 900, marginBottom: 34 }}>{label}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {(clauses.length > 0 ? clauses : [text]).map((item, i) => {
            const pop = spring({ frame: Math.max(0, frame - i * 6), fps, config: { damping: 14 } });
            return (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 22, background: 'rgba(16,16,26,0.86)', border: `1px solid ${accent}44`, borderRadius: 18, padding: '22px 30px', transform: `translateY(${(1 - pop) * 24}px)`, opacity: pop }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: accent, color: '#090910', fontSize: 22, fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  {i + 1}
                </div>
                <div style={{ color: '#F4F4F5', fontSize: 32, fontWeight: 600, lineHeight: 1.3 }}>{item}</div>
              </div>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const QuoteCard: React.FC<{ label: string; text: string; accent: string; secondary: string; bg: string; hasVideo?: boolean }> = ({
  label, text, accent, secondary, bg, hasVideo
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const scale = spring({ frame, fps, config: { damping: 14 } });
  return (
    <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 120 }}>
      {!hasVideo && <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />}
      <div style={{ position: 'relative', maxWidth: 1360, background: 'rgba(10,10,16,0.82)', border: `2px solid ${accent}55`, borderRadius: 28, padding: '54px 72px', transform: `scale(${0.94 + scale * 0.06})` }}>
        <div style={{ color: accent, fontSize: 72, fontWeight: 900, lineHeight: 0.6, marginBottom: 20 }}>“</div>
        <div style={{ color: '#FFFFFF', fontSize: 44, fontWeight: 800, lineHeight: 1.28, marginBottom: 22 }}>{text}</div>
        <div style={{ color: secondary, fontSize: 24, fontWeight: 800, letterSpacing: 2 }}>— {label.toUpperCase()}</div>
      </div>
    </AbsoluteFill>
  );
};

const KeyPhraseCaption: React.FC<{ text: string; emphasisWords: string[]; accent: string }> = ({ text, emphasisWords, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({ frame, fps, config: { damping: 16, stiffness: 160 } });
  const emphSet = new Set(emphasisWords.map((w) => w.toLowerCase().replace(/[^a-z0-9]/g, '')));
  const words = text.split(/\s+/);
  return (
    <div style={{ position: 'absolute', bottom: 72, left: 110, right: 110, display: 'flex', justifyContent: 'center', transform: `translateY(${(1 - pop) * 18}px)`, opacity: pop }}>
      <div style={{ background: 'rgba(6,6,12,0.88)', border: `1px solid ${accent}44`, borderRadius: 18, padding: '16px 30px', textAlign: 'center', maxWidth: 1520, boxShadow: '0 14px 40px rgba(0,0,0,0.65)' }}>
        <span style={{ fontSize: 34, fontWeight: 700, lineHeight: 1.32, color: '#F4F4F5' }}>
          {words.map((w, i) => {
            const clean = w.toLowerCase().replace(/[^a-z0-9]/g, '');
            const isEmph = emphSet.has(clean);
            return (
              <span key={i} style={{ color: isEmph ? accent : '#F4F4F5', fontWeight: isEmph ? 900 : 600, textShadow: isEmph ? `0 0 18px ${accent}55` : 'none' }}>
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
  const op = interpolate(frame, [0, 12, 100, 118], [0, 1, 1, 0], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', top: 52, left: 64, opacity: op, transform: `translateX(${x}px)` }}>
      <div style={{ background: 'rgba(10,10,16,0.86)', borderLeft: `6px solid ${accent}`, padding: '12px 24px', borderRadius: '0 12px 12px 0', boxShadow: '0 8px 24px rgba(0,0,0,0.45)' }}>
        <div style={{ color: accent, fontSize: 15, fontWeight: 800, letterSpacing: 2.5 }}>CHAPTER</div>
        <div style={{ color: '#FFFFFF', fontSize: 25, fontWeight: 800 }}>{chapterTitle}</div>
      </div>
    </div>
  );
};

const EndCard: React.FC<{ tease: string; accent: string; secondary: string; bg: string }> = ({ tease, accent, secondary, bg }) => (
  <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', padding: 120 }}>
    <AmbientBackdrop accent={accent} secondary={secondary} bg={bg} />
    <div style={{ position: 'relative', textAlign: 'center', maxWidth: 1320 }}>
      <div style={{ color: accent, fontSize: 28, fontWeight: 800, letterSpacing: 4, marginBottom: 20 }}>WATCH NEXT</div>
      <div style={{ color: '#FFFFFF', fontSize: 64, fontWeight: 900, lineHeight: 1.15 }}>{tease || 'More GTA 6 Deep Dives Coming Next'}</div>
    </div>
  </AbsoluteFill>
);

const BeatScene: React.FC<{
  beat: RemotionBeat;
  title: string;
  theme: { bg: string; accent: string; secondary: string };
  dur: number;
  isPatternInterrupt: boolean;
  isChapterStart: boolean;
}> = ({ beat, title, theme, dur, isPatternInterrupt, isChapterStart }) => {
  const frame = useCurrentFrame();
  const zoom = interpolate(frame, [0, Math.max(15, dur)], [isPatternInterrupt ? 1.03 : 1.0, isPatternInterrupt ? 1.09 : 1.06], {
    extrapolateRight: 'clamp'
  });
  const fadeIn = interpolate(frame, [0, 6], [0.65, 1], { extrapolateRight: 'clamp' });
  const label = beat.visual.onScreenText || beat.chapterTitle;
  const hasVideo = Boolean(beat.visual.localVideoUrl);
  const hasMedia = hasVideo || Boolean(beat.visual.localImageUrl);

  return (
    <AbsoluteFill style={{ opacity: fadeIn }}>
      {hasVideo && (
        <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
          <OffthreadVideo
            src={beat.visual.localVideoUrl!}
            muted
            style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.66) contrast(1.1) saturate(1.08)' }}
          />
          <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(6,6,12,0.45) 0%, rgba(6,6,12,0.18) 45%, rgba(6,6,12,0.82) 100%)' }} />
        </AbsoluteFill>
      )}

      {!hasVideo && beat.visual.localImageUrl && (
        <AbsoluteFill style={{ transform: `scale(${zoom})` }}>
          <Img src={beat.visual.localImageUrl} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: 'brightness(0.72) contrast(1.06)' }} />
          <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(6,6,12,0.38) 0%, rgba(6,6,12,0.15) 45%, rgba(6,6,12,0.82) 100%)' }} />
        </AbsoluteFill>
      )}

      {beat.visual.type === 'chapter_title' ? (
        <ChapterTitleCard title={label} subtitle={beat.chapterTitle} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasMedia={hasMedia} />
      ) : beat.visual.type === 'stat_card' ? (
        <StatCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasMedia={hasMedia} />
      ) : beat.visual.type === 'timeline' ? (
        <TimelineCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasMedia={hasMedia} />
      ) : beat.visual.type === 'comparison' ? (
        <ComparisonCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasMedia={hasMedia} />
      ) : beat.visual.type === 'location_card' ? (
        <LocationCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasVideo={hasMedia} />
      ) : beat.visual.type === 'list_reveal' ? (
        <ListRevealCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasMedia={hasMedia} />
      ) : beat.visual.type === 'quote_card' ? (
        <QuoteCard label={label} text={beat.text} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} hasVideo={hasMedia} />
      ) : !hasMedia ? (
        <ChapterTitleCard title={label} subtitle={title} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} />
      ) : null}

      {isChapterStart && <LowerThird chapterTitle={beat.chapterTitle} accent={theme.accent} />}
      <KeyPhraseCaption text={beat.text} emphasisWords={beat.emphasisWords || []} accent={theme.accent} />
    </AbsoluteFill>
  );
};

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
        const isPatternInterrupt = idx > 0 && idx % 4 === 0;
        const isChapterStart = idx === 0 || beats[idx - 1]?.chapterIndex !== beat.chapterIndex;

        return (
          <Sequence key={beat.id} from={from} durationInFrames={dur}>
            <BeatScene beat={beat} title={title} theme={theme} dur={dur} isPatternInterrupt={isPatternInterrupt} isChapterStart={isChapterStart} />
          </Sequence>
        );
      })}

      {nextVideoTease && durationInFrames > 90 && (
        <Sequence from={durationInFrames - 90} durationInFrames={90}>
          <EndCard tease={nextVideoTease} accent={theme.accent} secondary={theme.secondary} bg={theme.bg} />
        </Sequence>
      )}

      {/* Top documentary progress bar */}
      <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 6, background: 'rgba(255,255,255,0.12)' }}>
        <div style={{ height: '100%', width: `${progressPct}%`, background: `linear-gradient(90deg, ${theme.accent}, ${theme.secondary})` }} />
      </div>
    </AbsoluteFill>
  );
};
